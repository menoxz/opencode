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
 * L6 — le libellé de raisonnement était le **nom du type de part** (`Reasoning`), c'est-à-dire
 * exactement ce que `AC-8` refuse. Le `todo` de L0 enregistrait la valeur observée ; le lot de copie
 * est passé, donc l'assertion est bloquante : un retour en arrière fait rougir la suite.
 */
const COGNITION = /\b(?:thinking|thought|thinks|understands?)\b/i

describe("copie — le raisonnement n'est pas nommé par son type de part (AC-8, AC-13)", () => {
  const reasoningTurn = () =>
    turnOf([
      { kind: "reasoning", id: "r1", text: "je lis le fichier", startedAt: 1000, endedAt: 2000 },
      { kind: "text", id: "t1", text: "Voilà." },
    ])

  test("la ligne de raisonnement s'intitule Analysis, jamais Reasoning", () => {
    const view = renderedText(reasoningTurn())
    expect(view.html.querySelector(".turn-reasoning-label")?.textContent).toBe("Analysis")
    expect(view.text).not.toMatch(/\breasoning\b/i)
    expect(hits(view.text)).toEqual([])
    view.dispose()
  })

  test("aucun libellé ne décrit une génération par « pense » / « comprend » (AC-13)", () => {
    const view = renderedText(reasoningTurn())
    expect(view.text).not.toMatch(COGNITION)
    // Contrôle négatif : le scan mord là où il doit mordre, sinon il ne garde rien.
    expect(COGNITION.test("the model is thinking")).toBe(true)
    expect(COGNITION.test("thought for 3s")).toBe(true)
    expect(COGNITION.test("it understands the file")).toBe(true)
    // Et il ne mord pas sur ce que l'écran dit réellement.
    expect(COGNITION.test("Analysis processed 17 characters")).toBe(false)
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
