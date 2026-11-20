import { beforeEach, describe, expect, test } from "vitest"
import { createComponent } from "solid-js"
import { render } from "solid-js/web"
import type { StreamMessage, ThreadPart } from "../../domain/stream"
import { toPart } from "../../domain/stream"
import { threadTurns, type ThreadTurn } from "../../domain/thread"
import { Turn } from "./parts/Turn"

/**
 * L0 — garde de **copie** du fil (`ADR-017` §H, `AC-8`).
 *
 * Le critère, dans les mots du besoin (`docs/NEED.md:92-95`) : « aucun texte visible n'emploie le
 * vocabulaire interne du harnais ». La liste L0 est **fermée** et vient de l'ADR :
 * `tir(s) de garde-fou`, `loaded`, `Injecting`, `step-start`, `step-finish`, `tool`, `reasoning`.
 *
 * Deux précautions, et elles décident de la forme du test :
 *
 *  - **Un nom d'outil légitime n'est pas du jargon.** `Input · bash` est permis : `bash`, `grep`,
 *    `read` nomment ce que l'outil fait. La liste vise `tool`, le **nom de type de part** — pas les
 *    valeurs de l'outil. Le scan porte donc sur des **mots entiers**, jamais sur des sous-chaînes :
 *    `\btool\b` ne mord pas sur `toolbar`, et l'assertion ne dépend pas de la casse.
 *  - **`thinking` / `thought` ne sont pas testés ici.** Ils appartiennent à `AC-13` / L6 ; les
 *    inclure mélangerait deux lots et ferait échouer ce garde pour une décision qui n'est pas la
 *    sienne. Le libellé `Reasoning` relève, lui, du lot de copie : sa présence est **enregistrée**
 *    ci-dessous en `todo` avec la valeur observée, pas convertie en échec — la règle d'exécution du
 *    lot L0 est que ce fichier sorte en `exit 0` sur HEAD.
 *
 * Le fichier est un `.ts` (exigence de l'ADR) : le rendu passe par `createComponent`, sans JSX.
 * L'échantillon est rendu par le **vrai** `Turn` — pas par une copie des chaînes de `model.ts` : ce
 * qui est mesuré est le texte que l'écran produit, pas la constante qu'il prétend utiliser.
 */

const toolPart = (extra: Partial<Extract<ThreadPart, { kind: "step" }>> = {}): ThreadPart => ({
  kind: "step",
  id: "a",
  callID: "a",
  tool: "bash",
  state: "executed",
  title: "npm test",
  input: "npm test",
  output: "42 passed",
  startedAt: 1000,
  endedAt: 1600,
  ...extra,
})

const message = (parts: StreamMessage["parts"]): StreamMessage => ({ id: "m1", role: "assistant", parts })

const turnOf = (parts: StreamMessage["parts"], now = 3000): ThreadTurn => {
  const [turn] = threadTurns([message(parts)], now)
  if (!turn) throw new Error("fixture invalide : la projection a écarté le tour")
  return turn
}

/** Monte le vrai `Turn` et rend son `textContent` — la surface que lit l'utilisateur. */
const renderedText = (turn: ThreadTurn): { text: string; html: HTMLElement; dispose: () => void } => {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(() => createComponent(Turn, { turn }), root)
  return {
    text: (root.textContent ?? "").replace(/\s+/g, " ").trim(),
    html: root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

/**
 * Les termes L0, en mots entiers et sans casse. `step-start` / `step-finish` sont des jetons
 * techniques : une frontière de mot devant suffit, et l'assertion reste stricte sur le reste du jeton.
 */
const JARGON = [
  { id: "tir de garde-fou", pattern: /\btirs? de garde[- ]?fou\b/i },
  { id: "loaded", pattern: /\bloaded\b/i },
  { id: "Injecting", pattern: /\binjecting\b/i },
  { id: "step-start", pattern: /\bstep-start\b/i },
  { id: "step-finish", pattern: /\bstep-finish\b/i },
  { id: "tool", pattern: /\btool\b/i },
] as const

const hits = (text: string) => JARGON.filter((term) => term.pattern.test(text)).map((term) => term.id)

beforeEach(() => {
  document.body.innerHTML = ""
})

describe("copie — aucun jargon de la liste L0 dans le texte rendu (AC-8)", () => {
  test("un tour prose + outil ne contient aucun terme de la liste", () => {
    const view = renderedText(
      turnOf([
        { kind: "text", id: "t1", text: "Voilà le résultat." },
        toolPart(),
      ]),
    )

    // Le tour est bien rendu : sans ce contrôle, un `Turn` qui n'affiche rien passerait le scan.
    expect(view.text).toContain("Voilà le résultat.")
    expect(view.text).toContain("npm test")
    expect(hits(view.text)).toEqual([])
    view.dispose()
  })

  test("le nom d'outil légitime est permis, le nom de type de part ne l'est pas", () => {
    const view = renderedText(turnOf([toolPart({ tool: "bash", input: "npm test" })]))

    // `Input · bash` : le libellé et le nom d'outil sont acceptés (`NEED.md:38` définit le jargon
    // comme le vocabulaire *du harnais*, pas les noms des outils qu'il appelle).
    expect(view.text).toContain("Input · bash")
    expect(view.text).not.toMatch(/\btool\b/i)
    // Contrôle négatif du scan : il mord là où il doit mordre.
    expect(hits("Input · tool")).toEqual(["tool"])
    expect(hits("loaded 3 guards")).toEqual(["loaded"])
    view.dispose()
  })

  test("les libellés de phase serveur n'atteignent jamais le texte", () => {
    const view = renderedText(turnOf([toolPart({ state: "running", endedAt: undefined })]))
    expect(view.text).toContain("running")
    expect(hits(view.text)).toEqual([])
    view.dispose()
  })
})

describe("copie — libellés du fil", () => {
  test("l'état d'une étape est un mot d'usage, pas le statut serveur", () => {
    const view = renderedText(turnOf([toolPart({ state: "executed" })]))
    // `executed` est le vocabulaire du serveur ; `done` est ce que l'écran dit (ADR-016 décision 4).
    expect(view.html.querySelector(".step-state")?.textContent).toBe("done")
    expect(view.text).not.toContain("executed")
    view.dispose()
  })

  test("le libellé d'entrée porte le nom d'outil, jamais le type de part", () => {
    const view = renderedText(turnOf([toolPart({ tool: "glob", input: "src/**/*.ts" })]))
    const labels = [...view.html.querySelectorAll(".step-block-label")].map((node) => node.textContent)
    expect(labels[0]).toBe("Input · glob")
    expect(labels[1]).toBe("Output")
    view.dispose()
  })
})

/**
 * Violation **observée** de la liste L0, non convertie en échec (règle d'exécution du lot).
 *
 * La ligne de raisonnement affiche le libellé `Reasoning` (`model.ts#streamCopy.reasoningLabel`),
 * c'est-à-dire le nom du type de part tel quel. `AC-8` le cite dans sa liste de refus ; le lot de
 * copie qui le renommera n'est pas passé. Le `todo` garde la valeur mesurée pour que ce lot-là ait
 * une cible chiffrée, sans faire rougir L0.
 */
test.todo("le libellé de raisonnement ne doit pas être le nom du type de part — observed=\"Reasoning\"")

/**
 * Risque latent, mesuré sur la projection et non à l'écran : `toPart` retombe sur la chaîne `tool`
 * quand le serveur n'envoie pas de nom d'outil (`domain/stream.ts:352`), et `StepLine` concatène ce
 * champ dans son étiquette. Un tel pas afficherait `Input · tool` — le jeton interdit, en clair.
 * Non atteignable sur une session normale (le champ est toujours présent) : d'où le `todo`, adossé à
 * une assertion bloquante sur le repli lui-même.
 */
test("le repli de la projection sur le nom d'outil est mesuré", () => {
  const projected = toPart({ type: "tool", id: "p1", state: { status: "completed" } }, "s1", "m1")
  expect(projected?.kind).toBe("step")
  expect(projected?.kind === "step" ? projected.tool : undefined).toBe("tool")
})

test.todo("un pas sans nom d'outil ne doit pas afficher le type de part — observed=\"Input · tool\"")
