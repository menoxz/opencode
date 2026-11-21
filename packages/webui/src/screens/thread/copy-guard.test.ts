import { beforeEach, describe, expect, test } from "vitest"
import { createComponent } from "solid-js"
import { render } from "solid-js/web"
import type { StreamMessage, ThreadPart } from "../../domain/stream"
import { toPart } from "../../domain/stream"
import { threadTurns, type ThreadTurn } from "../../domain/thread"
import { DEFAULT_VARIANT, variantLabel } from "../../ui/composer/variants"
import { VariantPicker } from "../../ui/composer/VariantPicker"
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
 *  - **`thinking` / `thought` sont autorisés dans la ligne de raisonnement, et seulement là** (D-0009,
 *    arbitrage `Q1-a`) : le garde n'est pas retiré, il scanne le tour **privé** de cette ligne, et il
 *    mord toujours sur une prose qui décrirait la génération ailleurs. Le libellé `Reasoning` relève,
 *    lui, de la liste L0 : sa présence est **enregistrée** ci-dessous en `todo` avec la valeur
 *    observée, pas convertie en échec — la règle d'exécution du lot L0 est que ce fichier sorte en
 *    `exit 0` sur HEAD.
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
    // Getter, pas copie : le détail d'une étape n'est monté qu'à l'ouverture (L6), donc le texte à
    // mesurer dépend d'une action de l'utilisateur qui survient après le rendu.
    get text() {
      return (root.textContent ?? "").replace(/\s+/g, " ").trim()
    },
    html: root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

/** Ouvre la première ligne d'action : sans cela, ni l'entrée ni la sortie ne sont dans le DOM. */
const openFirstStep = async (html: HTMLElement) => {
  const details = html.querySelector("details.step") as HTMLDetailsElement | null
  if (!details) throw new Error("aucune ligne d'action à ouvrir")
  details.open = true
  details.dispatchEvent(new Event("toggle"))
  await Promise.resolve()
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
  { id: "reasoning", pattern: /\breasoning\b/i },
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

  test("le nom d'outil légitime est permis, le nom de type de part ne l'est pas", async () => {
    const view = renderedText(turnOf([toolPart({ tool: "bash", input: "npm test" })]))
    await openFirstStep(view.html)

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

  test("le libellé d'entrée porte le nom d'outil, jamais le type de part", async () => {
    const view = renderedText(turnOf([toolPart({ tool: "glob", input: "src/**/*.ts" })]))
    await openFirstStep(view.html)
    const labels = [...view.html.querySelectorAll(".step-block-label")].map((node) => node.textContent)
    expect(labels[0]).toBe("Input · glob")
    expect(labels[1]).toBe("Output")
    view.dispose()
  })
})

/**
 * L6 / D-0009 — la ligne de raisonnement a été intitulée du **nom du type de part** (`Reasoning`),
 * puis d'un mot d'atelier (`Analysis`). D-0009 tranche : `Thinking` pendant l'écriture, `Thought`
 * après (arbitrage `Q1-a`).
 *
 * `COGNITION` reste le garde, et il reste **mordant** : les deux mots sont permis dans la ligne de
 * raisonnement et nulle part ailleurs. Le scan porte donc sur le texte du tour **privé** de cette
 * ligne — sinon il ne mesurerait plus rien — et un contrôle négatif rend une prose qui dirait
 * « thinking » ailleurs.
 */
const COGNITION = /\b(?:thinking|thought|thinks|understands?)\b/i

/** Le texte du tour, la ligne de raisonnement retirée : ce que la règle interdit **ailleurs**. */
const textOutsideReasoning = (root: HTMLElement): string => {
  const clone = root.cloneNode(true) as HTMLElement
  for (const line of [...clone.querySelectorAll(".turn-reasoning")]) line.remove()
  return (clone.textContent ?? "").replace(/\s+/g, " ").trim()
}

describe("copie — le raisonnement dit Thinking puis Thought, et ces mots ne sortent pas de sa ligne (AC-8, AC-13, D-0009)", () => {
  const reasoningTurn = (streaming = false): ThreadTurn =>
    turnOf([
      {
        kind: "reasoning",
        id: "r1",
        text: "je lis le fichier",
        startedAt: 1000,
        ...(streaming ? {} : { endedAt: 2000 }),
      },
      { kind: "text", id: "t1", text: "Voilà." },
    ])

  test("en cours, la ligne de raisonnement dit Thinking — jamais Analysis", () => {
    const view = renderedText(reasoningTurn(true))
    expect(view.html.querySelector(".turn-reasoning")?.className).toContain("is-running")
    expect(view.html.querySelector(".turn-reasoning-label")?.textContent).toBe("Thinking")
    expect(view.text).not.toMatch(/\banalysis\b/i)
    view.dispose()
  })

  test("terminée, elle dit Thought, et le fil ne dit Analysis nulle part", () => {
    const view = renderedText(reasoningTurn())
    expect(view.html.querySelector(".turn-reasoning")?.className).not.toContain("is-running")
    expect(view.html.querySelector(".turn-reasoning-label")?.textContent).toBe("Thought")
    expect(view.text).not.toMatch(/\banalysis\b/i)
    expect(view.text).not.toMatch(/\breasoning\b/i)
    expect(hits(view.text)).toEqual([])
    view.dispose()
  })

  test("hors de la ligne, aucun libellé ne décrit une génération par « pense » (AC-13)", () => {
    const view = renderedText(reasoningTurn())
    expect(textOutsideReasoning(view.html)).toBe("Voilà.")
    expect(textOutsideReasoning(view.html)).not.toMatch(COGNITION)

    // Contrôles négatifs : une prose qui décrirait la génération fait rougir le garde.
    const prose = (text: string): string => {
      const rendered = renderedText(turnOf([{ kind: "text", id: "t1", text }]))
      const outside = textOutsideReasoning(rendered.html)
      rendered.dispose()
      return outside
    }
    expect(prose("the model is thinking")).toMatch(COGNITION)
    expect(prose("thought for 3s")).toMatch(COGNITION)
    expect(prose("it understands the file")).toMatch(COGNITION)
    // Et il ne mord pas sur le libellé que l'écran affiche dans sa propre ligne.
    expect(COGNITION.test("Thinking")).toBe(true)
    expect(textOutsideReasoning(view.html)).not.toMatch(/\bfile\b/i)
    view.dispose()
  })
})

/**
 * QA-3 — **le compositeur aussi** porte de la copie (`AC-8`).
 *
 * Le garde L0 ne mesurait que le fil ; la pastille de variante affichait `Reasoning` au repos, sur
 * l'accueil comme dans le fil, et deux `aria-label` le répétaient. Un `aria-label` n'est pas du texte :
 * il faut donc scanner les **attributs** en plus du `textContent`, sinon le contrôle passerait en
 * laissant le mot dans l'arbre d'accessibilité.
 */
describe("copie — le compositeur ne nomme pas le raisonnement par son type (AC-8, QA-3)", () => {
  const jargon = /\breasoning\b/i

  test("la pastille s'intitule Analysis et aucun libellé du sélecteur ne dit « Reasoning »", () => {
    const root = document.createElement("div")
    document.body.appendChild(root)
    const dispose = render(
      () =>
        createComponent(VariantPicker, {
          options: [DEFAULT_VARIANT, "high"],
          value: DEFAULT_VARIANT,
          onVariant: () => undefined,
        }),
      root,
    )

    // Le contrôle positif : la pastille est bien rendue, avec le libellé attendu.
    const chip = root.querySelector(".start-chip-label")
    expect(chip?.textContent).toBe("Analysis")
    expect(root.textContent).not.toMatch(jargon)

    // Le menu est fermé au repos : on l'ouvre pour mesurer ses deux `aria-label`.
    ;(root.querySelector(".start-chip") as HTMLButtonElement).click()
    const labels = [...root.querySelectorAll("[aria-label]")].map((node) => node.getAttribute("aria-label") ?? "")
    expect(labels).toContain("Analysis effort")
    expect(labels).toContain("Analysis variants")
    for (const label of labels) expect(label).not.toMatch(jargon)

    // Contrôle négatif : le scan mord là où il doit mordre, et pas sur ce qui est rendu.
    expect(jargon.test("Reasoning variants")).toBe(true)
    expect(jargon.test(variantLabel(DEFAULT_VARIANT))).toBe(false)

    dispose()
    root.remove()
  })
})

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
