import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { threadTurns } from "../../domain/thread"
import { AUDIT_PAYLOAD_LINES, auditRows, auditTime, filterAudit, logsCopy } from "./model"

/**
 * La projection de la vue `Audit` (D-0025).
 *
 * Ce qui se prouve ici, et nulle part ailleurs : la piste d'audit **dérive des tours de la session**,
 * elle porte les identifiants du serveur (`AC-10`), elle n'affiche **ni `connection` ni `delta`**, et un
 * abandon terminalise la dernière étape de *son* tour seulement. Les tours sont construits par la vraie
 * projection du fil (`threadTurns`) : un faux tour écrit à la main prouverait que la fonction lit un
 * objet, pas qu'elle lit ce que le fil produit.
 */

type StepInput = {
  id: string
  callID?: string
  tool?: string
  state?: "pending" | "running" | "executed" | "failed"
  title?: string
  input?: string
  output?: string
  startedAt?: number
  endedAt?: number
}

const step = (options: StepInput) => ({
  kind: "step" as const,
  id: options.id,
  callID: options.callID ?? `call_${options.id}`,
  tool: options.tool ?? "bash",
  state: options.state ?? ("executed" as const),
  title: options.title ?? "npm test",
  input: options.input,
  output: options.output,
  startedAt: options.startedAt,
  endedAt: options.endedAt,
})

/** Le tour de référence : une action, un raisonnement, un texte — trois lignes, deux sous `Actions`. */
function referenceTurn() {
  const [turn] = threadTurns(
    [
      {
        id: "msg_1",
        role: "assistant",
        parts: [
          step({
            id: "prt_step",
            callID: "call_step",
            input: "npm test",
            output: "1 passed",
            startedAt: 1000,
            endedAt: 1600,
          }),
          { kind: "reasoning", id: "prt_think", text: "je reflechis" },
          { kind: "text", id: "prt_text", text: "voila" },
        ],
      },
    ],
    2200,
  )
  return turn
}

describe("auditRows — la piste d'audit dérive des tours", () => {
  test("un pas, un raisonnement et un texte donnent trois lignes, dans l ordre du serveur", () => {
    const rows = auditRows([referenceTurn()])
    expect(rows.map((row) => row.kind)).toEqual(["step", "reasoning", "text"])
    // L'ordre est celui des entrées du tour, jamais un tri sur l'heure : c'est la trajectoire réelle.
    expect(rows.map((row) => row.key)).toEqual([
      "msg_1:step:prt_step",
      "msg_1:reasoning:prt_think",
      "msg_1:text:2",
    ])
  })

  test("les identifiants sont ceux du serveur, et le pas porte les trois registres", () => {
    const [row] = auditRows([referenceTurn()])
    expect(row.messageID).toBe("msg_1")
    expect(row.partID).toBe("prt_step")
    expect(row.callID).toBe("call_step")
  })

  test("un raisonnement n a pas d appel, un texte n a pas de partie", () => {
    const rows = auditRows([referenceTurn()])
    expect(rows[1].partID).toBe("prt_think")
    expect(rows[1].callID).toBeUndefined()
    // Un texte n'a pas d'identifiant propre : le rattachement s'arrête au message, rien n'est inventé.
    expect(rows[2].messageID).toBe("msg_1")
    expect(rows[2].partID).toBeUndefined()
    expect(rows[2].callID).toBeUndefined()
  })

  test("un identifiant vide ne devient pas un identifiant", () => {
    const [turn] = threadTurns(
      [{ id: "msg_v", role: "assistant", parts: [step({ id: "", callID: "" })] }],
      2200,
    )
    const [row] = auditRows([turn])
    expect(row.partID).toBeUndefined()
    expect(row.callID).toBeUndefined()
  })

  test("un pas executed dit son etat et sa duree, la ligne porte la fin reelle", () => {
    const [row] = auditRows([referenceTurn()])
    expect(row.detail).toBe("done · 600ms")
    expect(row.at).toBe(1600)
    expect(row.state).toBe("executed")
  })

  test("un pas en cours dit running et son temps ecoule, horodate de son debut", () => {
    const [turn] = threadTurns(
      [{ id: "msg_r", role: "assistant", parts: [step({ id: "prt_r", state: "running", startedAt: 1000 })] }],
      2200,
    )
    const [row] = auditRows([turn])
    expect(row.state).toBe("running")
    expect(row.detail).toBe("running · 1s")
    expect(row.at).toBe(1000)
  })
})

describe("auditRows — le filtre de lecture", () => {
  test("Actions garde ce qui a ete fait, All ajoute le texte", () => {
    const rows = auditRows([referenceTurn()])
    const actions = filterAudit(rows, "actions")
    const all = filterAudit(rows, "all")
    expect(actions.map((row) => row.kind)).toEqual(["step", "reasoning"])
    expect(actions).toHaveLength(2)
    expect(all).toHaveLength(3)
    expect(all.some((row) => row.kind === "text")).toBe(true)
  })

  test("le filtre ne touche ni les lignes ni leur ordre", () => {
    const rows = auditRows([referenceTurn()])
    const keys = rows.map((row) => row.key)
    expect(filterAudit(rows, "all").map((row) => row.key)).toEqual(keys)
    expect(rows.map((row) => row.key)).toEqual(keys)
    expect(filterAudit(rows, "actions")).not.toBe(rows)
  })
})

describe("auditRows — un abandon terminalise la derniere etape de son tour (D-0018)", () => {
  const aborted = { name: "MessageAbortedError", message: "stopped by the operator" }

  test("la derniere etape qui n a rien rendu devient stopped", () => {
    const [turn] = threadTurns(
      [
        {
          id: "msg_a",
          role: "assistant",
          parts: [
            step({ id: "prt_ok", output: "1 passed", startedAt: 1000, endedAt: 1200 }),
            step({ id: "prt_cut", startedAt: 1300 }),
          ],
          error: aborted,
        },
      ],
      2200,
    )
    const rows = auditRows([turn])
    expect(rows.map((row) => row.state)).toEqual(["executed", "stopped"])
    // L'étape coupée garde le temps qu'elle a couru (2200 − 1300) : `stopped` remplace l'état, pas la durée.
    expect(rows[1].detail).toBe("stopped · 900ms")
    expect(rows[1].partID).toBe("prt_cut")
  })

  test("une etape avec une sortie reelle reste executed, meme coupee", () => {
    const [turn] = threadTurns(
      [
        {
          id: "msg_b",
          role: "assistant",
          parts: [step({ id: "prt_done", output: "1 passed", startedAt: 1000, endedAt: 1200 })],
          error: aborted,
        },
      ],
      2200,
    )
    const [row] = auditRows([turn])
    expect(row.state).toBe("executed")
    expect(row.detail).toContain("done")
  })

  test("un abandon ne touche pas les autres tours de la session", () => {
    const turns = threadTurns(
      [
        // Tour 1 : un pas sans sortie, mais **aucun** abandon — il reste `executed`.
        { id: "msg_1", role: "assistant", parts: [step({ id: "prt_1", startedAt: 1000, endedAt: 1100 })] },
        { id: "msg_u", role: "user", parts: [{ kind: "text", id: "prt_u", text: "encore" }] },
        // Tour 2 : le même pas, abandonné — seule sa dernière étape est terminalisée.
        {
          id: "msg_2",
          role: "assistant",
          parts: [step({ id: "prt_2", startedAt: 1200 })],
          error: aborted,
        },
      ],
      2200,
    )
    const rows = auditRows(turns)
    expect(rows.filter((row) => row.kind === "step").map((row) => row.state)).toEqual([
      "executed",
      "stopped",
    ])
  })

  test("un raisonnement encore ecrit dans un tour coupe dit Stopped, pas Thinking", () => {
    const [turn] = threadTurns(
      [
        {
          id: "msg_c",
          role: "assistant",
          parts: [{ kind: "reasoning", id: "prt_t", text: "je reflechis", startedAt: 2000 }],
          error: aborted,
        },
      ],
      2200,
    )
    const [row] = auditRows([turn])
    expect(row.label).toBe("Stopped")
    expect(row.state).toBe("stopped")
  })

  test("un raisonnement en cours dit Thinking, un raisonnement fini dit Thought", () => {
    const [streaming] = threadTurns(
      [{ id: "msg_d", role: "assistant", parts: [{ kind: "reasoning", id: "prt_s", text: "je reflechis", startedAt: 2000 }] }],
      2200,
    )
    const [done] = threadTurns(
      [
        {
          id: "msg_e",
          role: "assistant",
          parts: [{ kind: "reasoning", id: "prt_f", text: "je reflechis", startedAt: 1000, endedAt: 1500 }],
        },
      ],
      2200,
    )
    expect(auditRows([streaming])[0]).toMatchObject({ label: "Thinking", state: "thinking" })
    expect(auditRows([done])[0]).toMatchObject({ label: "Thought", state: "thought" })
    expect(auditRows([done])[0].detail).toBe("12 characters")
  })
})

describe("auditRows — le payload deplie", () => {
  test("le payload porte la demande puis la sortie", () => {
    const [row] = auditRows([referenceTurn()])
    expect(row.payload).toContain("Input\nnpm test")
    expect(row.payload).toContain("Output\n1 passed")
  })

  test("un pas sans demande ni sortie n a pas de payload, donc rien a deplier", () => {
    const [turn] = threadTurns([{ id: "msg_p", role: "assistant", parts: [step({ id: "prt_p" })] }], 2200)
    expect(auditRows([turn])[0].payload).toBeUndefined()
  })

  test("un payload enorme est borne plutot que rendu entier", () => {
    const [turn] = threadTurns(
      [
        {
          id: "msg_l",
          role: "assistant",
          parts: [
            step({
              id: "prt_l",
              output: Array.from({ length: 400 }, (_, index) => `ligne ${index}`).join("\n"),
              startedAt: 1000,
              endedAt: 1100,
            }),
          ],
        },
      ],
      2200,
    )
    const lines = (auditRows([turn])[0].payload ?? "").split("\n")
    expect(lines.length).toBeLessThanOrEqual(AUDIT_PAYLOAD_LINES + 1)
    expect(lines.at(-1)).toBe("…")
  })
})

describe("la piste d audit n est plus un journal de transport", () => {
  test("aucune ligne n a la forme d un evenement de flux", () => {
    const rows = auditRows([referenceTurn()])
    for (const row of rows) {
      expect(["step", "reasoning", "text"]).toContain(row.kind)
      expect(row.label).not.toMatch(/connection|delta|streaming text/i)
    }
    expect(rows.some((row) => ["connection", "delta"].includes(row.kind))).toBe(false)
  })

  test("le modele n importe ni transport ni un autre ecran", () => {
    const source = readFileSync(resolve(process.cwd(), "src/screens/logs/model.ts"), "utf8")
    const imports = source.split("\n").filter((line) => line.trimStart().startsWith("import"))
    expect(imports.length).toBeGreaterThan(0)
    expect(imports.some((line) => line.includes("transport/"))).toBe(false)
    expect(imports.some((line) => line.includes("screens/"))).toBe(false)
    expect(source).not.toContain("LogInput")
  })
})

describe("la copie et l heure", () => {
  test("le titre et l etat vide disent ce que la vue est devenue", () => {
    expect(logsCopy()).toEqual({ title: "Audit", empty: "No actions yet" })
  })

  test("l heure est lisible en HH:MM:SS, et vide quand il n y en a pas", () => {
    expect(auditTime(new Date(2026, 10, 20, 9, 5, 3).getTime())).toBe("09:05:03")
    expect(auditTime(0)).toBe("")
    expect(auditTime(Number.NaN)).toBe("")
  })
})
