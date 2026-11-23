import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { Turn } from "./parts/Turn"
import { QuestionCard } from "./parts/QuestionCard"
import { PermissionCard } from "./parts/PermissionCard"
import { TurnText } from "./parts/TurnText"
import { TurnUser } from "./parts/TurnUser"
import { liveKey } from "./liveness"
import { FALLBACK_HEIGHT } from "./window"
import { Thread } from "./Thread"
import { ReasoningLine } from "./parts/ReasoningLine"
import { ThreadBody } from "./parts/ThreadBody"
import { ThreadLive } from "./parts/ThreadLive"
import { toolFamily } from "./step-identity"
import type { ThreadResume } from "./sending"
import { applyEvent, emptyChatState, toStreamEvent, withInterrupted, withRevert, type StreamMessage } from "../../domain/stream"
import { threadTurns } from "../../domain/thread"
import { PermissionDrawer } from "../../shell/PermissionDrawer"
import { chatState, hydrateChat, patchChat, releaseChat } from "../../shell/live"
import { abortSession, listStreamMessages, sendPrompt } from "../../transport/session"
import { revertSession, unrevertSession } from "../../transport/revert"

/**
 * Les appels de `Thread` sont **doublés** : ce qui se vérifie ici est le montage et la bascule de vue,
 * pas une route. Sans ces doublures, monter l'écran lancerait un vrai `fetch` sous jsdom et le test
 * dépendrait du réseau — un test qui dépend du réseau finit par être désactivé.
 */
vi.mock("../../transport/session", () => ({
  abortSession: vi.fn(() => Promise.resolve()),
  fetchBusySessionIds: vi.fn(() => Promise.resolve(new Set<string>())),
  listChildSessions: vi.fn(() => Promise.resolve([])),
  listStreamMessages: vi.fn(() => Promise.resolve([])),
  sendPrompt: vi.fn(() => Promise.resolve()),
}))

/**
 * Les deux routes de reprise sont **doublées** comme le reste du transport : ce bloc vérifie la
 * séquence des gestes (quel appel, dans quel ordre, avec quel identifiant), pas le serveur.
 */
vi.mock("../../transport/revert", () => ({
  revertSession: vi.fn(() => Promise.resolve({})),
  unrevertSession: vi.fn(() => Promise.resolve({})),
}))

vi.mock("../../transport/files", () => ({ listFileNodes: vi.fn(() => Promise.resolve([])) }))
vi.mock("../../transport/agents", () => ({ listAgents: vi.fn(() => Promise.resolve([])) }))
vi.mock("../../transport/providers", () => ({ listProviders: vi.fn(() => Promise.resolve({ providers: [], fallback: {} })) }))
vi.mock("../../transport/todos", () => ({ listTodos: vi.fn(() => Promise.resolve([])) }))

vi.mock("../../transport/commands", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../transport/commands")>()),
  listCommands: vi.fn(() => Promise.resolve([])),
}))

vi.mock("../../transport/interactions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../transport/interactions")>()),
  listPermissions: vi.fn(() => Promise.resolve([])),
  listQuestions: vi.fn(() => Promise.resolve([])),
}))

/**
 * Le rendu du fil vivant, tenu par le DOM : les **quatre** états d'une étape, le bouton qui devient
 * « Stop » pendant un tour, et les deux contrôles de l'agent.
 *
 * Ces tests existent parce que jsdom peut les porter : ils vérifient des états produits par des props,
 * pas une course d'événements réseau. Ce qu'ils ne prouvent pas — la connexion réelle, la reconnexion,
 * le rendu à l'échelle — est relevé sur la page, et le rapport le dit.
 */

/** Un paragraphe de prose, un bloc de code et une liste : les trois formes qu'un message prend le plus. */
const RICH = ["Introduction.", "", "```ts", "const a = 1", "```", "", "- un", "- deux", "- trois"].join("\n")

describe("TurnText", () => {
  test("le texte passe par le parseur : paragraphe, bloc de code, liste", () => {
    const { root, dispose } = mount(() => <TurnText text={RICH} role="assistant" />)
    expect(root.querySelectorAll(".md-p").length).toBe(1)
    expect(root.querySelector(".md-pre")?.getAttribute("data-lang")).toBe("ts")
    expect(root.querySelectorAll(".md-list li").length).toBe(3)
    dispose()
  })

  test("le role est porte par le DOM, pas seulement par la classe du parent", () => {
    const { root, dispose } = mount(() => <TurnText text="bonjour" role="user" />)
    expect(root.querySelector(".turn-text")?.getAttribute("data-role")).toBe("user")
    dispose()
  })

  test("une piece jointe citee devient une pastille inerte", () => {
    const { root, dispose } = mount(() => <TurnText text="voir [[photo.png]] ici" role="user" />)
    expect(root.querySelectorAll(".md-attach").length).toBe(1)
    expect(root.querySelector(".md-attach-name")?.textContent).toBe("photo.png")
    expect(root.querySelector(".md-attach a")).toBeNull()
    dispose()
  })

  test("le balisage saisi reste du texte : aucun noeud n est interprete", () => {
    const { root, dispose } = mount(() => <TurnText text={'<img src=x onerror="alert(1)">'} role="assistant" />)
    expect(root.querySelectorAll("img").length).toBe(0)
    expect(root.textContent).toContain("<img")
    dispose()
  })
})

describe("TurnUser", () => {
  test("porte le role par le DOM, pas seulement par la classe", () => {
    const { root, dispose } = mount(() => <TurnUser id="u1" text="bonjour" at={0} />)
    const article = root.querySelector(".turn")
    expect(article?.classList.contains("is-user")).toBe(true)
    expect(article?.getAttribute("data-role")).toBe("user")
    dispose()
  })

  test("n affiche ni etapes ni raisonnement : un prompt est complet a l envoi", () => {
    const { root, dispose } = mount(() => <TurnUser id="u1" text="bonjour" at={0} />)
    expect(root.querySelector(".turn-steps")).toBeNull()
    expect(root.querySelector(".turn-reasoning")).toBeNull()
    dispose()
  })

  test("copie le texte EXACT du tour, pas le rendu markdown", async () => {
    const written: string[] = []
    Object.assign(navigator, { clipboard: { writeText: (value: string) => { written.push(value); return Promise.resolve() } } })
    const { root, dispose } = mount(() => <TurnUser id="u2" text={"**gras** et `code`"} at={0} />)
    const button = root.querySelector(".turn-action") as HTMLButtonElement
    expect(button).not.toBeNull()
    button.click()
    await Promise.resolve()
    await Promise.resolve()
    expect(written).toEqual(["**gras** et `code`"])
    dispose()
  })
})

/**
 * Un tour assistant en **échec sans aucune partie** (défaut relevé le 2026-11-11).
 *
 * Mesure : la session `ses_e37f83d5effel7UR0V5rxwnwZO` contient un message 1 `user` à 4 parties, puis un
 * message 2 `assistant` avec `parts: []` et
 * `info.error = { name: "APIError", data: { message: "You have insufficient credits…" } }`. L'écran
 * n'en montrait rien : le fil s'arrêtait sur le prompt de l'utilisateur, indéfiniment, ce qui se lit
 * comme une interface cassée. Ces tests tiennent la ligne d'erreur — et son silence quand il n'y a rien.
 */
describe("Turn — un message en échec", () => {
  /** La forme exacte reçue du serveur, une fois projetée : `parts` vide et `error` sur le message. */
  const failed = (error: NonNullable<StreamMessage["error"]>): StreamMessage => ({
    id: "m2",
    role: "assistant",
    parts: [],
    error,
  })

  test("sans aucune partie, le message de l'erreur devient une ligne lisible dans le fil", () => {
    const [turn] = threadTurns([failed({ name: "APIError", data: { message: "boom" } })])
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    const line = root.querySelector(".thread-error")
    expect(line?.textContent).toBe("boom")
    // Cette ligne est le **seul** contenu du tour : il n'y a rien d'autre à montrer de ce message.
    expect(root.querySelector(".md-p")).toBeNull()
    expect(root.querySelector(".step")).toBeNull()
    dispose()
  })

  test("le nom de l'erreur prend le relais quand le serveur ne donne aucun message", () => {
    const [turn] = threadTurns([failed({ name: "APIError" })])
    const { root, dispose } = mount(() => <Turn turn={turn} />)
    expect(root.querySelector(".thread-error")?.textContent).toBe("APIError")
    dispose()
  })

  test("un message assistant normal n'affiche aucune ligne d'erreur", () => {
    const [turn] = threadTurns([message([{ kind: "text", id: "t1", text: "Voilà." }])])
    const { root, dispose } = mount(() => <Turn turn={turn} />)
    expect(root.querySelector(".thread-error")).toBeNull()
    expect(root.textContent).toContain("Voilà.")
    dispose()
  })

  test("l'événement de flux porte l'erreur jusqu'au message", () => {
    const event = toStreamEvent({
      type: "message.updated",
      properties: {
        sessionID: "s1",
        info: {
          id: "m2",
          role: "assistant",
          time: { created: 1 },
          error: { name: "APIError", data: { message: "boom" } },
        },
      },
    })
    // Sans ce transport, la projection n'avait rien à projeter : le champ était perdu à la frontière.
    const state = applyEvent(emptyChatState("s1"), event)
    expect(state.messages["m2"]?.error).toEqual({ name: "APIError", data: { message: "boom" } })
  })
})

function mount(node: () => unknown) {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(node as () => never, root)

  /**
   * Depuis le 2026-11-08, la trajectoire d'un message est repliée **et paresseuse** : ses lignes
   * n'existent pas dans le DOM avant le dépliage (c'est ce qui permet d'afficher 468 messages sans
   * payer 8 200 lignes). Les tests qui inspectent une étape ou un raisonnement doivent donc ouvrir ce
   * pli : c'est le milieu du rendu, pas une commodité de test.
   *
   * Les plis **internes** (une étape, un raisonnement) restent fermés — plusieurs tests vérifient
   * justement qu'ils le sont au repos.
   */
  const trace = root.querySelector("details.turn-trace") as HTMLDetailsElement | null
  if (trace) {
    trace.open = true
    trace.dispatchEvent(new Event("toggle"))
  }

  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

const step = (id: string, state: "pending" | "running" | "executed" | "failed") => ({
  kind: "step" as const,
  id,
  callID: id,
  tool: "bash",
  state,
  title: "npm test",
  startedAt: 1000,
  endedAt: state === "running" || state === "pending" ? undefined : 1600,
})

const message = (parts: StreamMessage["parts"]): StreamMessage => ({ id: "m1", role: "assistant", parts })

beforeEach(() => {
  document.body.innerHTML = ""
})

describe("Turn — les états d'exécution", () => {
  test("chaque état a sa classe et son mot, et la durée d'un pas fini est affichée", () => {
    const [turn] = threadTurns([message([step("a", "pending"), step("b", "running"), step("c", "executed"), step("d", "failed")])], 2200)
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    const classes = [...root.querySelectorAll(".step")].map((node) => node.className)
    expect(classes[0]).toContain("is-pending")
    expect(classes[1]).toContain("is-running")
    expect(classes[2]).toContain("is-executed")
    expect(classes[3]).toContain("is-failed")

    const states = [...root.querySelectorAll(".step-state")].map((node) => node.textContent)
    expect(states).toEqual(["queued", "running", "done", "failed"])

    // Une étape finie dit sa durée (600 ms) ; une étape en cours ou en attente dit le temps écoulé
    // depuis `now` (2 200 − 1 000 = 1 200 ms, donc « 1s »).
    const times = [...root.querySelectorAll(".step-time")].map((node) => node.textContent)
    // Sous la seconde, l'unité est la milliseconde : `0.6s` ne distinguait pas 600 ms de 640 ms.
    expect(times).toEqual(["1s", "1s", "600ms", "600ms"])
    dispose()
  })

  test("un tour en cours porte la pastille de direct, un tour fini non", () => {
    const running = threadTurns([message([step("a", "running")])], 2000)[0]
    const done = threadTurns([message([step("b", "executed")])], 2000)[0]

    const live = mount(() => <Turn turn={running} />)
    expect(live.root.querySelector(".turn-live")).not.toBeNull()
    live.dispose()

    const settled = mount(() => <Turn turn={done} />)
    expect(settled.root.querySelector(".turn-live")).toBeNull()
    settled.dispose()
  })

  test("l'entrée et la sortie ne sont montées qu'à l'ouverture du <details>", async () => {
    const [turn] = threadTurns(
      [
        {
          ...message([step("a", "executed")]),
          parts: [{ ...step("a", "executed"), input: "npm test", output: "42 passed" }],
        },
      ],
      2000,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} />)
    const details = root.querySelector("details.step") as HTMLDetailsElement
    expect(details.open).toBe(false)
    // Au repos, le détail n'est **pas** dans le DOM (ADR-017 §H L6, `AC-12`) : une part d'outil = une
    // ligne, et la sortie d'un `bash` ne coûte rien tant que personne ne l'a ouverte.
    expect(root.querySelector(".step-blocks")).toBeNull()
    expect(root.querySelectorAll(".step-block").length).toBe(0)

    details.open = true
    details.dispatchEvent(new Event("toggle"))
    await Promise.resolve()

    const blocks = [...root.querySelectorAll(".step-block")]
    expect(blocks.map((node) => node.className)).toEqual(["step-block is-input", "step-block is-output"])
    expect(root.querySelector(".step-block.is-input .step-block-body")?.textContent).toBe("npm test")
    expect(root.querySelector(".step-block.is-output .step-block-body")?.textContent).toBe("42 passed")
    // Le nom technique de l'outil vit dans l'étiquette du bloc d'entrée : il sert au diagnostic sans
    // disputer la place du sens dans la ligne (`IDENTITE-SORTIES-OUTILS.md` §4.2).
    expect([...root.querySelectorAll(".step-block-label")].map((node) => node.textContent)).toEqual([
      "Input · bash",
      "Output",
    ])
    dispose()
  })

  test("une sortie en échec prend le ton de l'erreur, une sortie normale non", async () => {
    const failed = threadTurns([{ ...message([step("a", "failed")]), parts: [{ ...step("a", "failed"), input: "npm test", output: "1 failed" }] }], 2000)[0]
    const { root, dispose } = mount(() => <Turn turn={failed} />)
    const details = root.querySelector("details.step") as HTMLDetailsElement
    details.open = true
    details.dispatchEvent(new Event("toggle"))
    await Promise.resolve()
    expect(root.querySelector(".step-block.is-output")?.className).toContain("is-failed")
    dispose()
  })

  test("l'échec porte son message exact en ligne, sans déplier", () => {
    const failed = threadTurns(
      [
        {
          ...message([step("a", "failed")]),
          parts: [{ ...step("a", "failed"), input: "bun test", output: "TypeError: x is not a function\n    at y.ts:12" }],
        },
      ],
      2000,
    )[0]
    const { root, dispose } = mount(() => <Turn turn={failed} />)
    // La première ligne du message, à l'écran, sans ouvrir le détail (règle 4 des fiches).
    const line = root.querySelector(".step-failure")
    expect(line?.textContent).toBe("TypeError: x is not a function")
    expect((root.querySelector("details.step") as HTMLDetailsElement).open).toBe(false)
    dispose()
  })

  test("une sortie vide se dit au lieu de disparaître", async () => {
    const [empty] = threadTurns(
      [{ ...message([step("a", "executed")]), parts: [{ ...step("a", "executed"), input: "motif", output: "" }] }],
      2000,
    )
    const { root, dispose } = mount(() => <Turn turn={empty} />)
    const details = root.querySelector("details.step") as HTMLDetailsElement
    details.open = true
    details.dispatchEvent(new Event("toggle"))
    await Promise.resolve()
    // Une ligne silencieuse se lit comme un bug : l'absence de résultat est une information (règle 5).
    const body = root.querySelector(".step-block.is-output .step-block-body")
    expect(body?.textContent).toBe("runs nothing")
    expect(body?.className).toContain("is-empty")
    dispose()
  })

  test("la métrique du domaine se lit au repos, entre l'objet et l'état", () => {
    const [turn] = threadTurns(
      [
        {
          ...message([step("a", "executed")]),
          parts: [{ ...step("a", "executed"), tool: "glob", title: "src/**/*.ts", meta: { count: 100 } }],
        },
      ],
      2000,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} />)
    const metric = root.querySelector(".step-metric")
    expect(metric?.textContent).toBe("100 files")
    // Le dépliage n'est pas nécessaire : c'est le point du niveau primaire.
    expect((root.querySelector("details.step") as HTMLDetailsElement).open).toBe(false)
    dispose()
  })

  test("un domaine sans compteur n'affiche pas de métrique vide", () => {
    const [turn] = threadTurns(
      [{ ...message([step("a", "executed")]), parts: [{ ...step("a", "executed"), tool: "read", meta: { count: 1 } }] }],
      2000,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} />)
    expect(root.querySelector(".step-metric")).toBeNull()
    dispose()
  })

  test("le raisonnement montre son état, sa durée, sa taille et une icône propre", () => {
    const [turn] = threadTurns(
      [
        {
          ...message([
            // Bornes réelles : le serveur envoie `part.time = {start, end}` (mesuré le 2026-11-07).
            { kind: "reasoning", id: "r1", text: "il faut d'abord lire le fichier", startedAt: 1000, endedAt: 4200 },
            { kind: "text", id: "t1", text: "Voilà." },
          ]),
          role: "assistant",
        },
      ],
      9000,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    // Une icône propre : la famille `brain`, pas une famille d'outil.
    const head = root.querySelector(".turn-reasoning-head")
    expect(head?.querySelector("svg")).not.toBeNull()
    expect(root.querySelector(".turn-reasoning.is-running")).toBeNull()
    expect(root.querySelector(".turn-reasoning-label")?.textContent).toBe("Thought")
    expect(root.querySelector(".turn-reasoning-time")?.textContent).toBe("3s")
    expect(root.querySelector(".turn-reasoning-size")?.textContent).toBe("31 characters")
    dispose()
  })

  test("un raisonnement encore ouvert dit qu'il réfléchit", () => {
    const [turn] = threadTurns(
      [
        {
          ...message([{ kind: "reasoning", id: "r1", text: "j'y réfléchis", startedAt: 1000 }]),
          role: "assistant",
        },
      ],
      4000,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} />)
    expect(root.querySelector(".turn-reasoning")?.className).toContain("is-running")
    expect(root.querySelector(".turn-reasoning-label")?.textContent).toBe("Thinking")
    // Le temps écoulé se mesure même sans borne de fin : c'est `now` qui ferme le calcul.
    expect(root.querySelector(".turn-reasoning-time")?.textContent).toBe("3s")
    dispose()
  })

  test("le raisonnement garde un bloc par appel, avec sa propre durée", () => {
    const [turn] = threadTurns(
      [
        {
          ...message([
            { kind: "reasoning", id: "r1", text: "premier", startedAt: 1000, endedAt: 2000 },
            { kind: "reasoning", id: "r2", text: "second", startedAt: 5000, endedAt: 6500 },
            { kind: "text", id: "t1", text: "fini" },
          ]),
          role: "assistant",
        },
      ],
      9000,
    )
    // Deux appels au modèle : deux entrées distinctes dans la séquence, jamais une chaîne jointe
    // (mesure du 2026-11-08 : 3 079 parties pour 460 blocs rendus, les cinq sixièmes disparaissaient).
    const blocks = (turn?.entries ?? []).flatMap((entry) => (entry.kind === "reasoning" ? [entry.block] : []))
    expect(blocks.map((block) => block.text)).toEqual(["premier", "second"])
    expect(blocks.map((block) => block.ms)).toEqual([1000, 1500])
    expect(blocks.every((block) => block.streaming === false)).toBe(true)
  })

  test("le raisonnement est replié et n'occupe qu'une ligne au repos", async () => {
    const [turn] = threadTurns(
      [
        {
          ...message([{ kind: "reasoning", id: "r1", text: "il faut d'abord lire le fichier" }, { kind: "text", id: "t1", text: "Voilà." }]),
          role: "assistant",
        },
      ],
      2000,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} />)
    const details = root.querySelector("details.turn-reasoning") as HTMLDetailsElement
    expect(details.open).toBe(false)
    // La ligne porte désormais trois informations distinctes ; comparer le `summary` en bloc
    // reviendrait à figer leur ordre de concaténation, qui n'est pas un contrat.
    expect(details.querySelector(".turn-reasoning-label")?.textContent).toBe("Thought")
    expect(details.querySelector(".turn-reasoning-size")?.textContent).toBe("31 characters")
    // Le contenu n'est **pas monté** tant que c'est fermé : c'est ce qui permet de garder les 3 079
    // raisonnements d'une session réelle sans payer leur DOM au repos.
    expect(details.querySelector(".turn-reasoning-body")).toBeNull()

    details.open = true
    details.dispatchEvent(new Event("toggle"))
    await Promise.resolve()

    expect(details.querySelector(".turn-reasoning-body")?.textContent).toBe("il faut d'abord lire le fichier")
    dispose()
  })

  test("un outil en cours s'affiche directement, sans en-tete pour une ligne", () => {
    // Demande du 2026-11-08 : une trajectoire d'**une seule ligne** n'a pas d'en-tête. La ligne
    // s'affiche telle quelle, avec son verbe et son objet — pas de pli « 1 step » à déplier pour voir
    // cette unique ligne.
    const [running] = threadTurns([{ ...message([step("a", "running")]), role: "assistant" }], 2000)
    const live = mount(() => <Turn turn={running} />)
    expect(live.root.querySelector("details.turn-trace")).toBeNull()
    expect(live.root.querySelector(".step-verb")?.textContent).toContain("runs")
    expect(live.root.querySelector(".step-title")?.textContent).toContain("npm test")
    live.dispose()
  })
})

describe("contrôles de l'agent", () => {
  test("une question à choix unique répond au clic, sans étape de validation", () => {
    const onReply = vi.fn()
    const { root, dispose } = mount(() => (
      <QuestionCard
        request={{
          id: "q1",
          sessionID: "s1",
          questions: [{ question: "Quel dossier ?", multiple: false, options: [{ label: "a" }, { label: "b" }] }],
        }}
        onReply={onReply}
        onReject={vi.fn()}
      />
    ))

    // Les options portent leur numéro (raccourci clavier) et la réponse libre ferme la liste.
    const labels = [...root.querySelectorAll(".question-label")].map((node) => node.textContent?.trim())
    expect(labels).toEqual(["a", "b", "Type your own answer"])

    // Choix unique : un clic répond, il n y a pas de bouton d envoi à trouver ensuite (règle du TUI).
    const answer = [...root.querySelectorAll("button")].find((node) => node.textContent?.trim() === "Answer")
    expect(answer).toBeUndefined()

    const options = [...root.querySelectorAll(".control-option")]
    ;(options[1] as HTMLButtonElement).click()
    expect(onReply).toHaveBeenCalledWith("q1", [["b"]])
    dispose()
  })

  test("plusieurs questions passent par les onglets et la revue avant l envoi", () => {
    const onReply = vi.fn()
    const { root, dispose } = mount(() => (
      <QuestionCard
        request={{
          id: "q2",
          sessionID: "s1",
          questions: [
            { question: "Quel dossier ?", multiple: false, options: [{ label: "a" }, { label: "b" }] },
            { question: "Quelle cible ?", multiple: false, options: [{ label: "web" }] },
          ],
        }}
        onReply={onReply}
        onReject={vi.fn()}
      />
    ))

    const tabs = [...root.querySelectorAll(".question-tab")].map((node) => node.textContent?.trim())
    expect(tabs).toEqual(["Question 1", "Question 2", "Review"])

    // La revue nomme ce qui manque au lieu de laisser un envoi grisé sans explication.
    ;([...root.querySelectorAll(".question-tab")].at(-1) as HTMLButtonElement).click()
    expect([...root.querySelectorAll(".question-review-missing")].length).toBe(2)
    dispose()
  })

  test("une permission montre sa portée et renvoie once / always / reject", () => {
    const onReply = vi.fn()
    const { root, dispose } = mount(() => (
      <PermissionCard
        request={{ id: "p1", sessionID: "s1", permission: "bash", patterns: ["rm -rf build"], always: [] }}
        onReply={onReply}
      />
    ))

    // Le nom technique ne tient plus lieu de question : la carte demande « Run a command », et `bash`
  // reste dans `data-permission` pour le diagnostic (demande du 2026-11-07).
  expect(root.querySelector(".control-question-text")?.textContent).toBe("Run a command")
  expect(root.querySelector(".control-permission")?.getAttribute("data-permission")).toBe("bash")
    expect([...root.querySelectorAll(".control-pattern")].map((node) => node.textContent)).toEqual(["rm -rf build"])

    const replies = [...root.querySelectorAll(".control-reply")] as HTMLButtonElement[]
    expect(replies.map((node) => node.textContent?.trim())).toEqual(["Allow once", "Always allow", "Deny"])

    replies[2].click()
    expect(onReply).toHaveBeenCalledWith("p1", "reject")
    dispose()
  })
})

describe("TurnUser — pied de message", () => {
  test("l heure d envoi et la copie sont dans le pied, pas a cote du role", () => {
    const at = new Date("2026-11-07T09:30:00Z").getTime()
    const { root, dispose } = mount(() => <TurnUser id="u3" text="bonjour" at={at} />)
    const foot = root.querySelector(".turn-foot")
    expect(foot).not.toBeNull()
    expect(foot?.querySelector(".turn-time")?.textContent?.trim()).toMatch(/\d{1,2}[:h]\d{2}/)
    expect(foot?.querySelector("button.turn-action")).not.toBeNull()
    expect(root.querySelector(".turn-head button")).toBeNull()
    dispose()
  })

  test("sans horodatage serveur, aucune heure inventee", () => {
    const { root, dispose } = mount(() => <TurnUser id="u1" text="bonjour" at={0} />)
    expect(root.querySelector(".turn-time")).toBeNull()
    dispose()
  })
})

/**
 * Le repli de **fin de tour** (demande du 2026-11-08, second passage).
 *
 * La règle qui compte est la première : replier un tour déjà terminé au montage replierait
 * l'historique sous les yeux à chaque re-rendu. Seule la **transition** en-cours → fini replie — sinon
 * les trajectoires restaient ouvertes indéfiniment (mesuré : 2 ouvertes sur 496, dont une de 966 px
 * hors écran).
 */

/**
 * ADR-017 §H L3 — la décision de permission **sort du fil**.
 *
 * Le contrôle positif (le tiroir porte les trois issues) est vérifié au DOM. Le contrôle négatif est
 * double : le fil ne monte plus la carte (contrôle de source — `Thread` ne peut pas être monté sous
 * jsdom sans le flux vivant), et une permission en attente ne produit **aucun** `.control-permission`.
 */
describe("L3 — la décision de permission vit dans le tiroir", () => {
  test("Thread ne monte plus de carte et ne lit plus la liste des permissions", () => {
    const source = readFileSync(resolve(process.cwd(), "src/screens/thread/Thread.tsx"), "utf8")

    expect(source).not.toContain("PermissionCard")
    expect(source).not.toContain("state().permissions")
  })

  test("une permission en attente ne produit aucun .control-permission, le tiroir porte les trois issues", async () => {
    const session = "ses_l3_thread"
    patchChat(session, (current) => ({
      ...current,
      permissions: [{ id: "p1", sessionID: session, permission: "bash", patterns: ["npm test"], always: [] }],
    }))

    const { root, dispose } = mount(() => <PermissionDrawer sessionId={session} />)
    await new Promise((ready) => setTimeout(ready, 0))

    expect(document.querySelectorAll(".control-permission").length).toBe(0)

    const dialog = root.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    const issues = [...(dialog?.querySelectorAll(".ui-drawer-foot .ui-button-label") ?? [])].map((node) => node.textContent)
    expect(issues).toEqual(["Allow once", "Always allow", "Reject"])

    dispose()
    releaseChat()
  })
})
/**
 * L2 — la vue `Logs` remplace le panneau principal du fil (ADR-017 §H L2, `AC-10`b, `AC-10`c).
 *
 * Ce qui est tenu ici, et qui ne peut pas l'être dans `model.test.ts` : **ce qui est monté**. Un test
 * de projection prouve qu'une ligne se compose ; il ne prouve pas qu'aucun journal n'existe au repos,
 * ni que revenir à la conversation ne relit pas la session. Les trois assertions de ce bloc sont donc
 * des assertions de DOM et d'appel :
 *
 *  - hors de la vue, aucun `.logs` : le journal n'est pas un panneau permanent ;
 *  - cliquer `Logs` monte le journal **et masque** les tours, sans les démonter ;
 *  - revenir ne rejoue **aucune** lecture REST (`listStreamMessages` n'est pas rappelé) : c'est la
 *    définition d'« on ne recharge pas », et c'est ce qui distingue une vue d'une navigation.
 */
const VIEW_SESSION = "ses_l2_view"

/**
 * Un pas réel de la session : c'est lui que la piste d'audit doit montrer, avec ses identifiants
 * (D-0025). Aucun événement de transport n'entre plus dans la vue.
 */
const auditedTurn = {
  id: "msg_l2",
  role: "assistant" as const,
  parts: [
    {
      kind: "step" as const,
      id: "prt_l2",
      callID: "call_l2",
      tool: "bash",
      state: "executed" as const,
      title: "npm test",
      output: "1 passed",
      startedAt: 1000,
      endedAt: 1600,
    },
  ],
}

const settle = async () => {
  await new Promise((ready) => setTimeout(ready, 0))
  await new Promise((ready) => setTimeout(ready, 0))
}

function mountThread() {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(
    () => <Thread sessionId={VIEW_SESSION} title="Session" onBack={() => undefined} />,
    root,
  )
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

/** Le bouton de la porte de vue, par son libellé visible — pas par un index de DOM. */
const viewButton = (root: HTMLElement, label: string) =>
  [...root.querySelectorAll(".thread-views button")].find((node) => node.textContent?.trim() === label) as
    | HTMLButtonElement
    | undefined

describe("L2 — la vue Logs remplace le panneau principal", () => {
  /**
   * jsdom n'a ni `ResizeObserver` ni `Element.scrollTo`. Les deux manques sont dans le **milieu de
   * rendu** de l'écran (largeur réglable, suivi du bas), pas dans ce que ce bloc mesure : on les comble
   * ici plutôt que d'affaiblir `Thread` pour un environnement de test. Ce sont des no-ops assumés, pas
   * des simulations.
   */
  beforeAll(() => {
    const scope = globalThis as unknown as { ResizeObserver?: unknown }
    if (typeof scope.ResizeObserver !== "function") {
      scope.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (typeof Element.prototype.scrollTo !== "function") {
      Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo
    }
  })

  beforeEach(() => {
    releaseChat()
    document.body.innerHTML = ""
    vi.clearAllMocks()
    vi.mocked(listStreamMessages).mockResolvedValue([])
    // Un tour déjà là : c'est ce qui doit rester intact après l'aller-retour.
    hydrateChat(VIEW_SESSION, [{ id: "m1", role: "user", parts: [{ kind: "text", id: "p1", text: "hello" }] }])
  })

  test("au repos, aucun journal n est monte et la vue est Chat", async () => {
    const { root, dispose } = mountThread()
    await settle()

    expect(root.querySelector(".logs")).toBeNull()
    expect(viewButton(root, "Chat")?.getAttribute("aria-pressed")).toBe("true")
    expect(viewButton(root, "Audit")?.getAttribute("aria-pressed")).toBe("false")

    dispose()
    releaseChat()
  })

  test("cliquer Audit monte la piste et masque la conversation sans la demonter", async () => {
    hydrateChat(VIEW_SESSION, [
      { id: "m1", role: "user", parts: [{ kind: "text", id: "p1", text: "hello" }] },
      auditedTurn,
    ])
    const { root, dispose } = mountThread()
    await settle()

    viewButton(root, "Audit")?.click()
    await settle()

    const logs = root.querySelector(".logs")
    expect(logs).not.toBeNull()
    expect(viewButton(root, "Audit")?.getAttribute("aria-pressed")).toBe("true")

    // Le pas de la session apparaît, avec ses identifiants d'audit — et rien du transport.
    const row = logs?.querySelector('.logs-row[data-call="call_l2"]')
    expect(row).not.toBeNull()
    expect(row?.getAttribute("data-part")).toBe("prt_l2")
    expect(row?.getAttribute("data-message")).toBe("msg_l2")
    expect(row?.textContent).toContain("bash · npm test")
    expect(row?.textContent).toContain("done")
    expect(logs?.querySelector("[data-event]")).toBeNull()
    expect(logs?.textContent).not.toContain("Connection")
    expect(logs?.textContent).not.toContain("Streaming text")

    // La conversation est **masquée** (`display: none`), pas démontée : son contenu est encore là.
    const body = root.querySelector(".thread-body") as HTMLElement | null
    expect(body?.style.display).toBe("none")
    expect(body?.getAttribute("aria-hidden")).toBe("true")
    expect(root.querySelector(".turn")).not.toBeNull()

    dispose()
    releaseChat()
  })

  test("revenir a la conversation retire le journal, garde les tours et ne recharge rien", async () => {
    const { root, dispose } = mountThread()
    await settle()

    viewButton(root, "Audit")?.click()
    await settle()
    vi.mocked(listStreamMessages).mockClear()

    viewButton(root, "Chat")?.click()
    await settle()

    expect(root.querySelector(".logs")).toBeNull()
    expect(viewButton(root, "Chat")?.getAttribute("aria-pressed")).toBe("true")
    expect((root.querySelector(".thread-body") as HTMLElement | null)?.style.display).toBe("")

    // Les tours n'ont pas bougé : même tour, même texte, et aucune lecture REST supplémentaire.
    expect(root.querySelectorAll(".turn").length).toBe(1)
    expect(root.querySelector(".turn")?.textContent).toContain("hello")
    expect(vi.mocked(listStreamMessages)).not.toHaveBeenCalled()

    dispose()
    releaseChat()
  })

  test("le defilement du fil survit a l aller-retour Logs (QA-2)", async () => {
    const { root, dispose } = mountThread()
    await settle()

    const body = root.querySelector(".thread-body") as HTMLElement
    expect(body).not.toBeNull()

    /**
     * jsdom ne calcule aucune mise en page : `scrollTop` y vaut toujours 0 et l'écriture est ignorée.
     * On simule donc ce que fait un navigateur — une position réelle quand l'élément est rendu, `0`
     * en lecture **et aucune écriture** quand il est en `display: none` — sans quoi le test passerait
     * sur la version fautive (`ThreadBody` lisait `scrollTop` après le masquage et retenait 0).
     */
    let scroll = 0
    Object.defineProperty(body, "scrollTop", {
      configurable: true,
      get: () => (body.style.display === "none" ? 0 : scroll),
      set: (value: number) => {
        if (body.style.display !== "none") scroll = value
      },
    })
    body.scrollTop = 512
    // Un vrai geste de défilement : `ThreadBody` retient la position pendant le `scroll`, pas seulement
    // au masquage (sinon la capture dépendait de l'ordre des effets sous charge).
    body.dispatchEvent(new Event("scroll"))
    expect(body.scrollTop).toBe(512)

    viewButton(root, "Audit")?.click()
    await settle()
    expect(body.style.display).toBe("none")
    expect(body.scrollTop).toBe(0)
    // Un `scroll` peut arriver **après** le masquage : il lit `0` et ne doit pas écraser la capture
    // faite par `Thread` avant de masquer (F-27).
    body.dispatchEvent(new Event("scroll"))
    // La mesure porte sur le **retour** : ce qui s'est passé avant n'est pas ce qu'on juge ici.
    vi.mocked(listStreamMessages).mockClear()

    viewButton(root, "Chat")?.click()
    await settle()

    expect(body.style.display).toBe("")
    expect(body.scrollTop).toBe(512)
    // Le corps n'a pas été démonté : même tour, même nombre, aucune relecture REST.
    expect(root.querySelectorAll(".turn").length).toBe(1)
    expect(vi.mocked(listStreamMessages)).not.toHaveBeenCalled()

    dispose()
    releaseChat()
  })

  /**
   * `R1` (`D-0029`) : les reprises différées. Deux poignées existent dans le corps — une reprise de
   * restitution (`setTimeout` récursif) et une frame de mesure. Sans annulation, elles survivent au
   * démontage : l'une planifie encore un tour, l'autre lit un corps détaché.
   *
   * La course est **rejouée**, pas contournée : le `style.display` du corps répond `none` pendant que
   * la restitution s'exécute, ce qui est la condition même pour laquelle la boucle existe (QA-2).
   * Sans cela `write` réussit du premier coup, aucune poignée n'existe, et le test ne prouverait rien :
   * d'où les contrôles positifs, un par poignée — une reprise **réellement** planifiée, une frame de
   * mesure **réellement** demandée. Retirer l'annulation correspondante rend le test rouge (A/B consigné
   * dans `docs/web-ui/PROGRESS.md`).
   */
  test("R1 : le masquage et le demontage annulent la restitution differee et les frames en vol", async () => {
    const { root, dispose } = mountThread()
    await settle()

    const body = root.querySelector(".thread-body") as HTMLElement
    expect(body).not.toBeNull()

    // (1) Tant que la restitution tourne, le style n'est pas encore appliqué : elle réessaie.
    Object.defineProperty(body.style, "display", {
      configurable: true,
      get: () => "none",
      set: () => undefined,
    })
    // (2) Une écriture après le démontage serait une écriture dans un élément détaché.
    let writes = 0
    Object.defineProperty(body, "scrollTop", {
      configurable: true,
      get: () => 0,
      set: () => {
        writes += 1
      },
    })

    const nativeSetTimeout = globalThis.setTimeout
    const nativeClearTimeout = globalThis.clearTimeout
    const scheduled: number[] = []
    const cancelled: number[] = []
    const setTimer = vi.spyOn(globalThis, "setTimeout").mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...rest: unknown[]
    ) => {
      const handle = nativeSetTimeout(handler, timeout, ...rest)
      scheduled.push(handle)
      return handle
    }) as typeof setTimeout)
    const clearTimer = vi.spyOn(globalThis, "clearTimeout").mockImplementation(((
      handle?: number,
    ) => {
      if (handle !== undefined) cancelled.push(handle)
      nativeClearTimeout(handle)
    }) as typeof clearTimeout)

    const frames = new Map<number, FrameRequestCallback>()
    let nextFrame = 0
    const frame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      nextFrame += 1
      frames.set(nextFrame, callback)
      return nextFrame
    })
    const unframe = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((handle) => {
      frames.delete(handle)
    })

    const inFlight = (since: number) => [...frames.keys()].filter((handle) => handle > since)

    try {
      viewButton(root, "Audit")?.click()
      let timersBefore = scheduled.length
      let framesBefore = nextFrame

      viewButton(root, "Chat")?.click()
      // Aucun `await` : la reprise ne doit pas avoir le temps d'aboutir avant le démontage.
      let restore = scheduled.slice(timersBefore)
      // Contrôle positif des deux poignées : une reprise est planifiée, une frame de mesure est demandée.
      expect(restore.length).toBeGreaterThan(0)
      expect(nextFrame).toBeGreaterThan(framesBefore)
      expect(writes).toBe(0)

      // Masquage : la poignée en vol **et** les frames sont annulées, sinon la reprise écrirait une
      // position périmée au retour (clause « annulés au démontage **et** au masquage »).
      viewButton(root, "Audit")?.click()
      expect(restore.some((handle) => cancelled.includes(handle))).toBe(true)
      expect(inFlight(framesBefore)).toEqual([])

      // Le retour réarme la restitution : l'annulation au masquage ne la supprime pas.
      timersBefore = scheduled.length
      framesBefore = nextFrame
      viewButton(root, "Chat")?.click()
      restore = scheduled.slice(timersBefore)
      expect(restore.length).toBeGreaterThan(0)
      expect(nextFrame).toBeGreaterThan(framesBefore)

      dispose()

      // Démontage : la poignée en vol est annulée, et aucune frame du corps démonté ne reste planifiée.
      expect(restore.some((handle) => cancelled.includes(handle))).toBe(true)
      expect(inFlight(framesBefore)).toEqual([])

      // Avancer l'horloge ne réveille plus rien : ni écriture, ni callback de frame.
      await new Promise((ready) => nativeSetTimeout(ready, 0))
      await new Promise((ready) => nativeSetTimeout(ready, 0))
      expect(writes).toBe(0)
      expect(inFlight(framesBefore)).toEqual([])
    } finally {
      setTimer.mockRestore()
      clearTimer.mockRestore()
      frame.mockRestore()
      unframe.mockRestore()
    }
  })

  test("la vue est un etat d ecran, pas une route", () => {
    const source = readFileSync(resolve(process.cwd(), "src/screens/thread/Thread.tsx"), "utf8")
    // `domain/route.ts` n'est pas touché et aucune route de vue n'existe : la bascule est un signal.
    expect(source).not.toContain("domain/route")
    expect(source).toContain("createSignal<ThreadView>")
    // Le journal n'est monté que sous condition : hors de la vue, aucun panneau.
    expect(source).toContain('view() === "logs"')
    // D-0025 : la piste d'audit reçoit les tours de la session, plus un journal du transport.
    expect(source).toContain("<Logs turns={active().turns()} />")
    expect(source).not.toContain("props.events")
  })

  test("la barre de navigation ne porte plus que les vues, le goal est ailleurs (D-0013, D-0015)", async () => {
    const { root, dispose } = mountThread()
    await settle()

    const nav = root.querySelector(".thread-nav")
    expect(nav).not.toBeNull()
    expect(nav?.getAttribute("aria-label")).toBe("Thread navigation")
    // D-0013 : le retour a quitté la barre pour ouvrir l'en-tête. D-0015 : le goal l'a quittée à son
    // tour — la barre ne garde que ce qui change **ce que l'écran montre**.
    const items = [...(nav?.querySelectorAll(".thread-nav-item") ?? [])].map((node) => node.textContent?.trim())
    expect(items).toEqual(["Chat", "Audit"])
    expect(nav?.textContent ?? "").not.toContain("Home")
    expect(nav?.querySelector(".goal-trigger")).toBeNull()
    // Le titre reste un repère hors de la barre : elle ne contient que des commandes.
    expect(nav?.querySelector(".thread-title")).toBeNull()

    dispose()
    releaseChat()
  })

  test("Home ouvre l'en-tête, avant le titre (D-0013, icône seule D-0020)", async () => {
    const { root, dispose } = mountThread()
    await settle()

    const head = root.querySelector(".thread-head") as HTMLElement | null
    expect(head).not.toBeNull()

    // Premier enfant : le geste de sortie se lit avant tout le reste, y compris avant le titre.
    const first = head?.firstElementChild as HTMLElement
    expect(first.classList.contains("ui-tip-host")).toBe(true)
    const home = first.querySelector("button.thread-nav-item") as HTMLButtonElement | null
    expect(home).not.toBeNull()
    expect(home?.querySelector("svg")).not.toBeNull()
    // D-0020 : l'icône seule. Aucun texte visible, le nom reste porté par `aria-label` et l'infobulle.
    // D-0021 : la maison nomme le geste — « Back to sessions » disait d'où l'on vient, `Home` dit où
    // l'on va, et le dessin doit suivre le nom : `house`, pas la flèche `back`.
    expect(home?.textContent?.trim()).toBe("")
    expect(home?.getAttribute("aria-label")).toBe("Home")
    expect(home?.querySelector('[data-icon="house"]')).not.toBeNull()
    expect(home?.querySelector('[data-icon="back"]')).toBeNull()

    // L'ordre du document, mesuré sur les deux seules formes qui le composent. D-0016 : le libellé de
    // la vue est « Chat » ; le goal et Home restent sans texte — d'où la chaîne vide.
    const order = [...(head?.querySelectorAll(".thread-nav-item, .thread-title") ?? [])].map((node) =>
      node.classList.contains("thread-title") ? "title" : (node.textContent?.trim() ?? ""),
    )
    expect(order).toEqual(["", "title", "Chat", "Audit", ""])

    // D-0016 : le goal est le dernier `.thread-nav-item`, en icône seule, avec le pictogramme « goal ».
    const navItems = [...(head?.querySelectorAll(".thread-nav-item") ?? [])] as HTMLElement[]
    const goal = navItems[navItems.length - 1]
    expect(goal.classList.contains("goal-trigger")).toBe(true)
    expect(goal.classList.contains("is-icon")).toBe(true)
    expect(goal.textContent?.trim()).toBe("")
    expect(goal.querySelector('[data-icon="goal"]')).not.toBeNull()
    expect(goal.getAttribute("aria-label")).toBe("Goal definition")
    // D-0020 : plus de `title=` natif — la bulle est `ui/Tooltip`, la même partout.
    expect(goal.getAttribute("title")).toBeNull()
    expect(goal.closest(".ui-tip-host")).not.toBeNull()

    // D-0016 : Reload ferme l'en-tête, après le goal — l'enveloppe de l'infobulle est le dernier enfant.
    const tail = head?.lastElementChild as HTMLElement
    const reload = tail.querySelector("button.thread-nav-icon") as HTMLButtonElement | null
    expect(reload).not.toBeNull()
    expect(reload?.getAttribute("aria-label")).toBe("Reload messages")
    expect(reload?.querySelector('[data-icon="refresh"]')).not.toBeNull()

    dispose()
    releaseChat()
  })

  test("la largeur de lecture par defaut vaut 80ch (CSS et repli du reglage, D-0016)", () => {
    // D-0030 : le repli n'est plus une valeur **du code**, c'est le jeton de la feuille — une seule
    // source. Le réglage ne pose donc rien en ligne tant qu'aucune largeur n'est choisie, et `reset()`
    // y revient en retirant la propriété (`width.test.ts`, AC-3).
    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    expect(css).toContain("--thread-copy: 80ch;")
    const width = readFileSync(resolve(process.cwd(), "src/screens/thread/width.ts"), "utf8")
    expect(width).toContain("width() === undefined ? {} :")
    // L'ancien repli de chaîne a disparu : le défaut de lecture vit dans la feuille seule.
    expect(width).not.toContain('? "80ch" :')
  })

  test("cliquer Audit dans la barre bascule la vue et monte la piste", async () => {
    const { root, dispose } = mountThread()
    await settle()

    const navLogs = [...root.querySelectorAll(".thread-nav button")].find(
      (node) => node.textContent?.trim() === "Audit",
    ) as HTMLButtonElement | undefined
    navLogs?.click()
    await settle()

    expect(navLogs?.getAttribute("aria-pressed")).toBe("true")
    expect(root.querySelector(".logs")).not.toBeNull()

    dispose()
    releaseChat()
  })
})

/**
 * L1 — les identifiants d'audit sur les lignes du fil (`AC-10`a, ADR-017 §H L1).
 *
 * Ce qui se prouve ici et nulle part ailleurs : la ligne **rendue** porte ses identifiants, l'infobulle
 * les redit, et **aucun** d'eux n'apparaît dans le texte. Un test de projection dirait qu'un objet a des
 * champs ; il ne dirait pas qu'ils atteignent le DOM sans coûter un caractère visible — c'est pourtant
 * tout le critère.
 *
 * Deux constats de jsdom, assumés plutôt que contournés : il ne calcule aucune mise en page (la bulle a
 * donc besoin d'un rectangle simulé pour s'ouvrir) et il n'évalue pas `:focus-visible` (le clavier est
 * donc simulé sur le `summary`, ce que le navigateur confirme par ailleurs : mesuré le 2026-11-20,
 * `summary.matches(':focus-visible')` vaut `true` et `details` `false`, et un `summary` déplacé hors de
 * son `details` ne déplie plus la ligne).
 */
const AUDIT_MESSAGE = "msg_01J"
const AUDIT_PART = "prt_01J"
const AUDIT_CALL = "call_01J"

const auditedStep = () => ({
  kind: "step" as const,
  id: AUDIT_PART,
  callID: AUDIT_CALL,
  tool: "bash",
  state: "executed" as const,
  title: "npm test",
  startedAt: 1000,
  endedAt: 1600,
})

/** Un rectangle non nul : sans lui, `Tooltip` refuse d'ouvrir — jsdom n'a pas de mise en page. */
function stubRect(): () => void {
  const original = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ top: 10, left: 10, right: 110, bottom: 30, width: 100, height: 20, x: 10, y: 10, toJSON: () => ({}) }) as DOMRect
  return () => {
    HTMLElement.prototype.getBoundingClientRect = original
  }
}

/** Ouvre la bulle par le survol, comme le ferait une souris, et rend son texte. */
function bubble(root: HTMLElement): string | null | undefined {
  const host = root.querySelector(".ui-tip-host") as HTMLElement | null
  host?.dispatchEvent(new MouseEvent("mouseenter"))
  vi.advanceTimersByTime(400)
  return document.querySelector('[role="tooltip"]')?.textContent
}

/**
 * `ui/overlay` fait taire les bulles pendant 500 ms après une **restitution de focus** (fermeture d'un
 * tiroir). Or le bloc L3 de ce fichier ferme un tiroir juste avant celui-ci : sans avancer l'horloge
 * simulée, toutes les bulles de ce bloc seraient muettes pour une raison qui n'a rien à voir avec les
 * identifiants — un faux négatif, pas une règle.
 */
function clearFocusRestoreWindow() {
  vi.setSystemTime(Date.now() + 5_000)
}

describe("L1 — les identifiants d'audit sont dans le DOM, jamais dans le texte", () => {
  test("un pas reel expose data-message, data-part et data-call sur details.step", () => {
    const [turn] = threadTurns([{ id: AUDIT_MESSAGE, role: "assistant", parts: [auditedStep()] }], 2200)
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    const line = root.querySelector("details.step")
    expect(line?.getAttribute("data-message")).toBe(AUDIT_MESSAGE)
    expect(line?.getAttribute("data-part")).toBe(AUDIT_PART)
    expect(line?.getAttribute("data-call")).toBe(AUDIT_CALL)

    dispose()
  })

  test("le texte de la ligne ne contient aucun identifiant", () => {
    const [turn] = threadTurns([{ id: AUDIT_MESSAGE, role: "assistant", parts: [auditedStep()] }], 2200)
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    const text = root.querySelector("details.step")?.textContent ?? ""
    // Ce que la ligne dit : le verbe, l'objet, l'état. Rien de plus.
    expect(text).toContain("npm test")
    expect(text).toContain("done")
    expect(text).not.toContain("msg_")
    expect(text).not.toContain("prt_")
    expect(text).not.toContain("call_")

    dispose()
  })

  test("l infobulle d un pas porte l appel et la partie", () => {
    vi.useFakeTimers()
    clearFocusRestoreWindow()
    const restore = stubRect()
    try {
      const [turn] = threadTurns([{ id: AUDIT_MESSAGE, role: "assistant", parts: [auditedStep()] }], 2200)
      const { root, dispose } = mount(() => <Turn turn={turn} />)

      const label = bubble(root)
      expect(label).toContain(AUDIT_CALL)
      expect(label).toContain(AUDIT_PART)
      expect(label).toContain(AUDIT_MESSAGE)

      dispose()
    } finally {
      restore()
      vi.useRealTimers()
    }
  })

  test("l infobulle est atteignable au clavier et le summary reste le controle de depliage", () => {
    vi.useFakeTimers()
    clearFocusRestoreWindow()
    const restore = stubRect()
    try {
      const [turn] = threadTurns([{ id: AUDIT_MESSAGE, role: "assistant", parts: [auditedStep()] }], 2200)
      const { root, dispose } = mount(() => <Turn turn={turn} />)

      const details = root.querySelector("details.step") as HTMLDetailsElement
      const summary = details.firstElementChild as HTMLElement
      // Le pli natif : le `summary` est **enfant direct** du `details`. C'est ce que l'infobulle ne doit
      // pas déplacer, sous peine de retirer le dépliage et le focus à la ligne.
      expect(summary.tagName).toBe("SUMMARY")
      expect(details.open).toBe(false)

      // jsdom n'évalue pas `:focus-visible` : on répond ce que le navigateur répond sur ce `summary`.
      summary.matches = () => true
      summary.dispatchEvent(new FocusEvent("focusin", { bubbles: true }))
      vi.advanceTimersByTime(400)
      expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(AUDIT_CALL)

      dispose()
    } finally {
      restore()
      vi.useRealTimers()
    }
  })

  test("un raisonnement expose data-message et data-part, sans data-call", () => {
    vi.useFakeTimers()
    clearFocusRestoreWindow()
    const restore = stubRect()
    try {
      const [turn] = threadTurns(
        [{ id: AUDIT_MESSAGE, role: "assistant", parts: [{ kind: "reasoning", id: AUDIT_PART, text: "je reflechis" }] }],
        2200,
      )
      const { root, dispose } = mount(() => <Turn turn={turn} />)

      const line = root.querySelector("details.turn-reasoning")
      expect(line?.getAttribute("data-message")).toBe(AUDIT_MESSAGE)
      expect(line?.getAttribute("data-part")).toBe(AUDIT_PART)
      expect(line?.hasAttribute("data-call")).toBe(false)

      const label = bubble(root)
      expect(label).toContain(AUDIT_PART)
      expect(label).not.toContain("call")

      dispose()
    } finally {
      restore()
      vi.useRealTimers()
    }
  })

  test("une partie sans identifiant ne produit aucun attribut, et la ligne reste rendue", () => {
    // `id` vide : la partie n'est pas rattachable. L'action a bien eu lieu — on ne l'efface pas.
    const [turn] = threadTurns([{ id: AUDIT_MESSAGE, role: "assistant", parts: [{ ...auditedStep(), id: "" }] }], 2200)
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    const line = root.querySelector("details.step")
    expect(line).not.toBeNull()
    expect(line?.hasAttribute("data-part")).toBe(false)
    expect(line?.hasAttribute("data-message")).toBe(false)
    expect(line?.hasAttribute("data-call")).toBe(false)
    // Sans identifiant, aucune bulle : une infobulle vide serait un bruit de plus.
    expect(root.querySelector(".ui-tip-host")).toBeNull()

    dispose()
  })
})

/**
 * L4b — la frontiere de reprise, visible **dans** le fil (ADR-017 §H L4b, `AC-11`, decision D-0003).
 *
 * Ce que ce bloc prouve, et que rien d'autre ne prouve : la frontiere existe apres un arret, elle ne
 * coute aucune ligne au fil, et les trois gestes appellent les bonnes routes **dans le bon ordre**.
 * L'ordre n'est pas un detail : `unrevert` doit passer avant le prompt de reprise, sinon le prochain
 * prompt purge les messages que l'utilisateur vient de restaurer (`docs/context/revert-api.md` F41-F42).
 *
 * Comme pour L2, jsdom n'a ni `ResizeObserver` ni `Element.scrollTo` : ces deux manques sont dans le
 * milieu de rendu de `Thread`, pas dans ce qui est mesure ici.
 */
const RESUME_SESSION = "ses_l4b_resume"

const seedResume = (options: { interrupted?: string; revert?: { messageID: string }; busy?: boolean } = {}) => {
  hydrateChat(RESUME_SESSION, [
    { id: "m1", role: "user", parts: [{ kind: "text", id: "p1", text: "write the report" }] },
    { id: "m2", role: "assistant", parts: [{ kind: "text", id: "p2", text: "partial answer" }] },
  ])
  if (options.interrupted) patchChat(RESUME_SESSION, (state) => withInterrupted(state, options.interrupted))
  if (options.revert) patchChat(RESUME_SESSION, (state) => withRevert(state, options.revert))
  if (options.busy) patchChat(RESUME_SESSION, (state) => ({ ...state, status: "busy" as const }))
}

function mountResume() {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(() => <Thread sessionId={RESUME_SESSION} title="Session" onBack={() => undefined} />, root)
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

/** La frontiere, par sa classe — son `data-resume` dit quel message les gestes visent. */
const boundary = (root: HTMLElement) => root.querySelector(".resume-boundary") as HTMLElement | null

/** Un geste, par son libelle visible — jamais par un index de DOM. */
const resumeButton = (root: HTMLElement, label: string) =>
  [...root.querySelectorAll(".resume-boundary button")].find((node) => node.textContent?.trim() === label) as
    | HTMLButtonElement
    | undefined

/** Le bouton d'arret du compositeur, qui n'existe que pendant un tour. */
const stopButton = (root: HTMLElement) => root.querySelector('button.start-send[aria-label="Stop"]') as HTMLButtonElement | null

/** Laisse passer les promesses enchainees d'un geste (appel, reponse, ecriture d'etat). */
const flush = async () => {
  await settle()
  await settle()
}

describe("L4b — la frontiere de reprise", () => {
  beforeAll(() => {
    const scope = globalThis as unknown as { ResizeObserver?: unknown }
    if (typeof scope.ResizeObserver !== "function") {
      scope.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (typeof Element.prototype.scrollTo !== "function") {
      Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo
    }
  })

  beforeEach(() => {
    releaseChat()
    document.body.innerHTML = ""
    vi.clearAllMocks()
    vi.mocked(listStreamMessages).mockResolvedValue([])
    vi.mocked(sendPrompt).mockResolvedValue(undefined)
    vi.mocked(abortSession).mockResolvedValue(undefined)
    vi.mocked(revertSession).mockResolvedValue({} as never)
    vi.mocked(unrevertSession).mockResolvedValue({} as never)
  })

  test("au repos, aucune frontiere n est montee", async () => {
    seedResume()
    const { root, dispose } = mountResume()
    await flush()

    expect(boundary(root)).toBeNull()
    expect(root.querySelectorAll(".turn").length).toBe(2)

    dispose()
    releaseChat()
  })

  test("un arret reussi pose la frontiere, garde la sortie partielle et ne marque aucun tour", async () => {
    seedResume({ busy: true })
    const { root, dispose } = mountResume()
    await flush()

    stopButton(root)?.click()
    await flush()

    expect(vi.mocked(abortSession)).toHaveBeenCalledWith(RESUME_SESSION)
    // Le point vise le **prompt** : c'est ce que `revertSession` attend quand `partID` est absent.
    expect(boundary(root)?.getAttribute("data-resume")).toBe("m1")
    expect(boundary(root)?.getAttribute("role")).toBe("status")
    // La sortie partielle est toujours la, et aucune ligne n'a ete retiree ni marquee.
    expect(root.textContent).toContain("partial answer")
    expect(root.querySelectorAll(".turn").length).toBe(2)
    expect(root.querySelectorAll(".turn.is-reverted").length).toBe(0)

    dispose()
    releaseChat()
  })

  test("Continuer sans retour arriere envoie Continue dans la meme session, puis efface la frontiere", async () => {
    seedResume({ interrupted: "m2" })
    const { root, dispose } = mountResume()
    await flush()

    expect(boundary(root)).not.toBeNull()
    resumeButton(root, "Continue")?.click()
    await flush()

    const [sessionId, parts] = vi.mocked(sendPrompt).mock.calls[0]
    expect(sessionId).toBe(RESUME_SESSION)
    expect((parts[0] as { text?: string } | undefined)?.text).toBe("Continue")
    expect(vi.mocked(unrevertSession)).not.toHaveBeenCalled()
    expect(chatState(RESUME_SESSION).interruptedAt).toBeUndefined()
    expect(boundary(root)).toBeNull()

    dispose()
    releaseChat()
  })

  test("Continuer avec un retour arriere restaure d abord, puis envoie une seule requete de chaque", async () => {
    seedResume({ revert: { messageID: "m1" } })
    const { root, dispose } = mountResume()
    await flush()

    resumeButton(root, "Continue")?.click()
    await flush()

    expect(vi.mocked(unrevertSession)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendPrompt)).toHaveBeenCalledTimes(1)
    // L'ordre est le correctif : restaurer avant d'ecrire le prochain prompt.
    expect(vi.mocked(unrevertSession).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(sendPrompt).mock.invocationCallOrder[0],
    )
    expect(chatState(RESUME_SESSION).revert).toBeUndefined()
    expect(boundary(root)).toBeNull()

    dispose()
    releaseChat()
  })

  test("Undo marque les tours au point de reprise sans en retirer un seul", async () => {
    seedResume({ interrupted: "m2" })
    const { root, dispose } = mountResume()
    await flush()

    const before = root.querySelectorAll(".turn").length
    resumeButton(root, "Undo")?.click()
    await flush()

    expect(vi.mocked(revertSession)).toHaveBeenCalledWith(RESUME_SESSION, "m1")
    // Le fil garde toutes ses lignes : la frontiere marque, elle n'efface pas.
    expect(root.querySelectorAll(".turn").length).toBe(before)
    expect(root.querySelectorAll(".turn.is-reverted").length).toBe(2)
    expect(root.textContent).toContain("partial answer")
    // La frontiere devient un retour arriere : on peut restaurer, plus revenir en arriere.
    expect(boundary(root)?.textContent).toContain("Reverted")
    expect(resumeButton(root, "Restore")).not.toBeUndefined()
    expect(resumeButton(root, "Undo")).toBeUndefined()
    expect(root.querySelector('[role="alert"]')).toBeNull()

    dispose()
    releaseChat()
  })

  test("un Undo refuse (409) affiche le message exact, ne marque rien et laisse la frontiere", async () => {
    vi.mocked(revertSession).mockRejectedValueOnce(new Error("Session is busy"))
    seedResume({ interrupted: "m2" })
    const { root, dispose } = mountResume()
    await flush()

    resumeButton(root, "Undo")?.click()
    await flush()

    expect(root.querySelector(".thread-error")?.textContent).toContain("Session is busy")
    expect(root.querySelectorAll(".turn.is-reverted").length).toBe(0)
    expect(boundary(root)).not.toBeNull()
    expect(chatState(RESUME_SESSION).revert).toBeUndefined()

    dispose()
    releaseChat()
  })

  test("Restore efface les marques et la frontiere", async () => {
    seedResume({ revert: { messageID: "m1" } })
    const { root, dispose } = mountResume()
    await flush()

    expect(root.querySelectorAll(".turn.is-reverted").length).toBe(2)
    resumeButton(root, "Restore")?.click()
    await flush()

    expect(vi.mocked(unrevertSession)).toHaveBeenCalledTimes(1)
    expect(root.querySelectorAll(".turn.is-reverted").length).toBe(0)
    expect(boundary(root)).toBeNull()
    expect(root.querySelectorAll(".turn").length).toBe(2)

    dispose()
    releaseChat()
  })
})

/**
 * L7 — la vivacité bornée (ADR-017 §H L7, `AC-2`, `AC-5`, `AC-7`).
 *
 * Ce que ce bloc prouve et que `liveness.test.ts` ne peut pas prouver : la **sélection atteint le
 * DOM**. `activeLive` peut rendre un indicateur unique sans qu'aucune ligne ne le lise — le fil
 * afficherait alors deux animations avec une règle pure parfaitement correcte. On compte donc les
 * indicateurs réellement montés (`.ui-spinner`, la primitive qui porte le glyphe braille), on vérifie
 * qu'il y en a un par pas en cours (`D-0009` M3) et aucun au repos, et on contrôle que rien n'est
 * retiré du fil entre deux états.
 *
 * Le compteur ne dépend d'aucun texte : le glyphe braille change de caractère toutes les 80 ms, un
 * test qui lirait son contenu serait un test qui dépend de l'instant où il tourne.
 */
const LIVE_SESSION = "ses_l7_live"

/** Une étape telle que la projection la reçoit : `startedAt` sans `endedAt` = en cours. */
const liveStepPart = (id: string, state: "running" | "pending" = "running") => ({
  kind: "step" as const,
  id,
  callID: id,
  tool: "bash",
  state,
  title: "npm test",
  startedAt: 1_000,
})

/** Un appel au modèle encore ouvert : `startedAt` sans `endedAt`. */
const liveReasoningPart = (id: string) => ({
  kind: "reasoning" as const,
  id,
  text: "je réfléchis",
  startedAt: 1_000,
})

/**
 * Le fil de référence, et son **état de tour** (D-0035) : une session au repos a reçu son
 * `time.completed`, puisque la ligne d'état se ferme sur ce fait et plus sur `busy`. Un `idle` dont le
 * message assistant resterait ouvert décrirait un flux interrompu, pas le repos.
 */
function seedLive(status: "idle" | "busy" | "retry", parts: StreamMessage["parts"]) {
  hydrateChat(LIVE_SESSION, [
    { id: "m1", role: "user", parts: [{ kind: "text", id: "p1", text: "go" }] },
    { id: "m2", role: "assistant", parts, ...(status === "idle" ? { completed: 2_000 } : {}) },
  ])
  patchChat(LIVE_SESSION, (state) => ({ ...state, status }))
}

function mountLive() {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(() => <Thread sessionId={LIVE_SESSION} title="Session" onBack={() => undefined} />, root)
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

/** Les indicateurs **de la conversation** : le compositeur n'en porte pas, et ne doit pas peser ici. */
const indicators = (root: HTMLElement) => root.querySelectorAll(".thread-body .ui-spinner").length

describe("L7 — la vivacité est bornée", () => {
  beforeAll(() => {
    const scope = globalThis as unknown as { ResizeObserver?: unknown }
    if (typeof scope.ResizeObserver !== "function") {
      scope.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (typeof Element.prototype.scrollTo !== "function") {
      Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo
    }
  })

  beforeEach(() => {
    releaseChat()
    document.body.innerHTML = ""
    vi.clearAllMocks()
    vi.mocked(listStreamMessages).mockResolvedValue([])
  })

  test("session busy avec deux étapes : chaque étape anime, une fois chacune", async () => {
    seedLive("busy", [liveStepPart("a"), liveStepPart("b")])
    const { root, dispose } = mountLive()
    await settle()

    // `D-0009` M3 : deux outils simultanés sont **deux** travaux. La vivacité est celle de la session ;
    // ce qui anime se lit ensuite sur l'état de chaque pas.
    expect(indicators(root)).toBe(2)

    const lines = [...root.querySelectorAll(".thread-body details.step")]
    expect(lines.length).toBe(2)
    expect(lines[0].querySelector(".step-live")).not.toBeNull()
    expect(lines[1].querySelector(".step-live")).not.toBeNull()
    // L'action d'arrêt accompagne le travail ; elle n'est pas un second état de session.
    expect(root.querySelector('button.start-send[aria-label="Stop"]')).not.toBeNull()

    dispose()
    releaseChat()
  })

  test("session retry : elle travaille, donc elle anime — une fois", async () => {
    seedLive("retry", [liveStepPart("a")])
    const { root, dispose } = mountLive()
    await settle()

    expect(indicators(root)).toBe(1)
    const live = root.querySelector(".thread-live")?.textContent ?? ""
    expect(live).toContain("Retrying…")
    // Priorité de l'état le plus précis : un retry travaille, mais la ligne ne dit pas les deux.
    expect(live).not.toContain("Working")
    // L'en-tête est une barre de navigation depuis D-0012 : il ne porte plus l'état du travail.
    expect(root.querySelector(".thread-head")?.textContent ?? "").not.toContain("Retrying…")

    dispose()
    releaseChat()
  })

  test("session idle avec une étape restée running : elle garde son indicateur (D-0015)", async () => {
    seedLive("idle", [liveStepPart("a")])
    const { root, dispose } = mountLive()
    await settle()

    // D-0015 inverse D-0009 M3 sur ce seul point : l'état du pas est la donnée, la vivacité de la
    // session ne l'efface pas. Un pas qui se dit `running` s'anime, sinon l'écran se contredit —
    // c'était le défaut mesuré (un `running` affiché, aucune animation, et l'en-tête muet).
    expect(indicators(root)).toBe(1)
    expect(root.querySelectorAll(".thread-body details.step").length).toBe(1)
    expect(root.querySelectorAll(".thread-body details.step .step-live").length).toBe(1)
    expect(root.querySelector(".step-state")?.textContent).toBe("running")
    // La ligne d'état de session, elle, reste muette : le repos ne s'annonce pas.
    expect(root.querySelector(".thread-live")?.textContent ?? "").not.toContain("Working")

    dispose()
    releaseChat()
  })

  test("session idle avec un raisonnement resté ouvert : il anime tant qu il streame (D-0015)", async () => {
    seedLive("idle", [liveReasoningPart("r1")])
    const { root, dispose } = mountLive()
    await settle()

    // Le spinner suit `streaming`, pas le statut de session : le texte arrive encore, donc la ligne
    // travaille. Le glyphe est celui du fil (`.turn-reasoning-spin`), et il est masqué aux AT pour ne
    // pas doubler le mot `Thinking`.
    expect(root.querySelectorAll(".turn-reasoning .ui-spinner").length).toBe(1)
    expect(root.querySelector(".turn-reasoning-spin")).not.toBeNull()
    expect(root.querySelector(".turn-reasoning-spin")?.closest("[aria-hidden=\"true\"]")).not.toBeNull()
    expect(root.querySelector(".turn-reasoning-label")?.textContent).toBe("Thinking")

    dispose()
    releaseChat()
  })

  test("l en-tête nomme l état de session, une seule fois, et le compositeur ne le répète pas", async () => {
    seedLive("busy", [liveStepPart("a")])
    const { root, dispose } = mountLive()
    await settle()

    expect(root.querySelector(".thread-live")?.textContent ?? "").toContain("Working")
    // D-0012 : le mot a quitté l'en-tête pour la ligne entre le fil et la saisie.
    expect(root.querySelector(".thread-head")?.textContent ?? "").not.toContain("Working")
    // « Un fait, un endroit » : le compositeur porte l'action, pas le libellé d'état.
    expect(root.querySelector(".start")?.textContent ?? "").not.toContain("Working")

    dispose()
    releaseChat()
  })

  test("un envoi parti avant tout statut serveur montre Working… (QA-1)", async () => {
    // Le défaut : `ThreadHead` lisait `state().status` seul. Un envoi dont le flux n'a pas encore dit
    // `busy` laissait donc l'en-tête muet alors que le compositeur, lui, savait (bouton Stop visible).
    // `sendPrompt` ne résout jamais : `activity.run` reste ouvert, exactement comme pendant un tour.
    vi.mocked(sendPrompt).mockImplementationOnce(() => new Promise<void>(() => undefined))
    seedLive("idle", [liveStepPart("a")])
    const { root, dispose } = mountLive()
    await settle()

    expect(root.querySelector(".thread-live")?.textContent ?? "").not.toContain("Working")

    const field = root.querySelector(".start-input") as HTMLElement
    field.textContent = "go"
    field.dispatchEvent(new Event("input", { bubbles: true }))
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    await settle()

    // Le flux n'a rien dit : le statut est toujours `idle`, et c'est bien le geste qui décide.
    expect(chatState(LIVE_SESSION).status).toBe("idle")
    expect(root.querySelector(".thread-live")?.textContent ?? "").toContain("Working")
    expect(root.querySelector(".thread-live")?.textContent ?? "").not.toContain("Retrying…")

    dispose()
    releaseChat()
  })

  test("au repos, l en-tête est muet et l action primaire est l envoi", async () => {
    seedLive("idle", [liveStepPart("a")])
    const { root, dispose } = mountLive()
    await settle()

    const live = root.querySelector(".thread-live")?.textContent ?? ""
    expect(live).not.toContain("Working")
    // Aucun des deux libellés : le repos ne s'annonce pas.
    expect(live).not.toContain("Retrying…")
    // L'arrêt n'existe que si le tour travaille : au repos, seule l'action d'envoi est rendue.
    expect(root.querySelector('button.start-send[aria-label="Stop"]')).toBeNull()
    expect(root.querySelector('button.start-send[aria-label="Send"]')).not.toBeNull()

    dispose()
    releaseChat()
  })

  test("passer au repos n éteint plus l indicateur d un pas resté running, et ne retire aucun tour", async () => {
    seedLive("busy", [liveStepPart("a")])
    const { root, dispose } = mountLive()
    await settle()

    const before = root.querySelectorAll(".turn").length
    expect(before).toBe(2)
    expect(indicators(root)).toBe(1)

    // Le serveur date la fin du tour en même temps qu'il repasse `idle` (`info.time.completed`) : c'est
    // ce fait, et non le statut, qui ferme la ligne d'état depuis D-0035.
    patchChat(LIVE_SESSION, (state) => ({
      ...state,
      status: "idle",
      messages: { ...state.messages, m2: { ...state.messages.m2, completed: 2_000 } },
    }))
    await settle()

    // D-0015 : le pas est toujours `running` côté flux ; son animation ne dépend plus du statut de
    // session, donc elle reste. Ce qui s'éteint, c'est le mot de la ligne d'état — pas le travail.
    expect(root.querySelectorAll(".turn").length).toBe(before)
    expect(indicators(root)).toBe(1)
    expect(root.querySelector(".thread-live")?.textContent ?? "").not.toContain("Working")

    dispose()
    releaseChat()
  })
})

/**
 * D-0012 — l'état du travail a quitté l'en-tête, et le raisonnement porte les étincelles.
 *
 * Deux preuves que le DOM seul peut donner : la ligne d'état est **montée** même au repos (sa hauteur
 * est réservée, sinon le compositeur saute), et le pictogramme du raisonnement est bien celui du
 * produit — `data-icon` nomme le dessin sans dépendre du fournisseur.
 */
describe("D-0012 / D-0014 — état du travail et pictogramme du raisonnement", () => {
  test("ThreadLive nomme le travail, la reprise, et se tait au repos sans se démonter", () => {
    const busy = mount(() => <ThreadLive live={{ status: "busy", working: true }} />)
    expect(busy.root.querySelector(".thread-live-text")?.textContent).toBe("Working…")
    // D-0014 : le glyphe braille du TUI précède le mot, et il anime.
    expect(busy.root.querySelectorAll(".thread-live .ui-spinner").length).toBe(1)
    // Le spinner est hors de l'annonce : le conteneur `role="status"` reste le seul à parler.
    expect(busy.root.querySelector(".thread-live-spin")?.getAttribute("aria-hidden")).toBe("true")
    // Un seul mot, et il est dans la ligne : jamais deux versions de l'état.
    expect(busy.root.querySelectorAll(".thread-live-text").length).toBe(1)
    busy.dispose()

    const retry = mount(() => <ThreadLive live={{ status: "retry", working: true, retry: "rate limited" }} />)
    expect(retry.root.querySelector(".thread-live-text")?.textContent).toBe("Retrying…")
    expect(retry.root.querySelectorAll(".thread-live .ui-spinner").length).toBe(1)
    // Priorité de l'état le plus précis : un retry travaille, mais la ligne ne dit pas les deux.
    expect(retry.root.querySelectorAll(".thread-live-text").length).toBe(1)
    retry.dispose()

    const idle = mount(() => <ThreadLive live={{ status: "idle", working: false }} />)
    expect(idle.root.querySelector(".thread-live")).not.toBeNull()
    expect(idle.root.querySelector(".thread-live")?.textContent).toBe("")
    // Au repos : aucun indicateur, aucun mot — le silence est une décision, pas un oubli.
    expect(idle.root.querySelectorAll(".thread-live .ui-spinner").length).toBe(0)
    // Une région vivante polie : le changement s'annonce sans voler le focus.
    expect(idle.root.querySelector('.thread-live[role="status"]')?.getAttribute("aria-live")).toBe("polite")
    idle.dispose()
  })

  test("le raisonnement remplace ses étincelles par le spinner pendant le stream (D-0020)", () => {
    // D-0020 renverse D-0012/D-0015 sur ce seul point : l'état vivant **remplace** le pictogramme et se
    // lit à l'extrémité gauche, comme sur les lignes d'outil. Deux dessins à la fois (étincelles puis
    // spinner après le mot) faisaient changer la ligne de forme en cours de route.
    const live = mount(() => <ReasoningLine block={{ id: "r1", text: "réfléchit", streaming: true }} />)

    expect(live.root.querySelector('[data-icon="sparkles"]')).toBeNull()
    expect(live.root.querySelector('[data-icon="brain"]')).toBeNull()
    expect(live.root.querySelector(".turn-reasoning-label")?.textContent).toBe("Thinking")
    expect(live.root.querySelectorAll(".turn-reasoning .ui-spinner").length).toBe(1)
    // Le spinner est le **premier** élément de la ligne : le wrapper `aria-hidden` ouvre le `summary`.
    const head = live.root.querySelector(".turn-reasoning-head") as HTMLElement
    expect(head.firstElementChild?.getAttribute("aria-hidden")).toBe("true")
    expect(head.firstElementChild?.querySelector(".turn-reasoning-spin")).not.toBeNull()
    expect(head.querySelector(".turn-reasoning-label")?.previousElementSibling?.getAttribute("aria-hidden")).toBe("true")

    live.dispose()

    const done = mount(() => <ReasoningLine block={{ id: "r1", text: "réfléchit", streaming: false }} />)
    expect(done.root.querySelector('[data-icon="sparkles"]')).not.toBeNull()
    expect(done.root.querySelector(".turn-reasoning-label")?.textContent).toBe("Thought")
    // Fini : plus aucune animation dans la ligne, et les étincelles reprennent leur place.
    expect(done.root.querySelectorAll(".turn-reasoning .ui-spinner").length).toBe(0)
    expect(done.root.querySelector(".turn-reasoning-head")?.firstElementChild?.getAttribute("data-icon")).toBe("sparkles")

    done.dispose()
  })
})

/**
 * D-0013 / D-0014 — la feuille porte la décision, pas seulement le commentaire.
 *
 * jsdom n'applique pas `thread.css` : remettre un cadre sur `.thread-nav` ou rendre `justify-self:
 * center` à `.thread-live` ne casserait aucun test de comportement. On relit donc la feuille, comme le
 * font les autres tests de contrat du dépôt (`density.test.tsx`).
 */
describe("D-0013 / D-0014 — l en-tête et la ligne d état, relus dans la feuille", () => {
  const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
  /** Le corps d'une règle, ancrée en début de ligne : `.thread-nav {` n'attrape pas `.thread-nav-item`. */
  const rule = (selector: string) => {
    const start = css.indexOf(`\n${selector} {`)
    if (start < 0) throw new Error(`règle absente du CSS : ${selector}`)
    const open = css.indexOf("{", start)
    const close = css.indexOf("}", open)
    return css.slice(open, close)
  }

  test("la barre de navigation n est plus une boîte", () => {
    const nav = rule(".thread-nav")
    expect(nav).not.toContain("background")
    expect(nav).not.toContain("border")
    expect(nav).toContain("padding: 0")
  })

  test("la ligne d état prend la largeur du fil et s y aligne (D-0015)", () => {
    const live = rule(".thread-live")
    // D-0015 : `stretch` + `padding: 0 var(--space-6)` posaient le mot à x≈345 pour un fil à x≈824.
    // La ligne prend désormais la largeur de `.thread-stage` et le même axe centré.
    expect(live).toContain("justify-self: center")
    expect(live).toContain("justify-content: flex-start")
    expect(live).toContain("width: var(--thread-copy)")
    expect(live).toContain("max-width: 100%")
    expect(live).toContain("padding: 0")
    expect(rule(".thread-live-spin")).toContain("display: inline-flex")
  })
})

describe("L7 — une durée ne s affiche que si elle existe", () => {
  test("une étape bornée affiche sa durée", () => {
    const [turn] = threadTurns([message([step("a", "executed")])], 2200)
    const { root, dispose } = mount(() => <Turn turn={turn} />)
    expect(root.querySelector(".step-time")?.textContent).toBe("600ms")
    dispose()
  })

  test("une étape non bornée n a pas de durée, et surtout pas 0s", () => {
    // Aucune borne de début : le serveur n'a rien daté. « On ne sait pas » ne s'écrit pas « 0s ».
    const undated = { kind: "step" as const, id: "u", callID: "u", tool: "bash", state: "running" as const, title: "npm test" }
    const [turn] = threadTurns([message([undated])], 2200)
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    expect(root.querySelector(".step-time")).toBeNull()
    expect(root.querySelector("details.step")?.textContent ?? "").not.toContain("0s")

    dispose()
  })

  test("deux étapes en cours : chacune anime, l'indicateur d'en-tête n'élit plus une ligne", () => {
    const [turn] = threadTurns([message([step("a", "running"), step("b", "running")])], 2200)
    const { root, dispose } = mount(() => <Turn turn={turn} liveId={liveKey({ kind: "step", id: "b" })} />)

    const lines = [...root.querySelectorAll("details.step")]
    expect(lines[0].querySelector(".step-live")).not.toBeNull()
    expect(lines[1].querySelector(".step-live")).not.toBeNull()
    expect(root.querySelectorAll(".step-live").length).toBe(2)

    dispose()
  })

  test("session au repos : les lignes qui travaillent encore gardent leur animation (D-0015)", () => {
    const [turn] = threadTurns(
      [message([step("a", "running"), { kind: "reasoning", id: "r1", text: "je réfléchis", startedAt: 1000 }])],
      2200,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} liveId="" />)

    // D-0015 : ce test affirmait `0`. Un pas `running` et un raisonnement qui streame sont deux
    // travaux en cours ; les priver d'animation alors que le mot dit « running » / « Thinking » était
    // la contradiction mesurée. Deux glyphes, donc : un par ligne qui travaille.
    expect(root.querySelectorAll(".ui-spinner").length).toBe(2)
    expect(root.querySelectorAll(".step-live").length).toBe(1)
    expect(root.querySelectorAll(".turn-reasoning .ui-spinner").length).toBe(1)
    // L'état reste dit par le mot : rien n'est caché, et depuis D-0020 le spinner remplace le
    // pictogramme au lieu de le suivre.
    expect(root.querySelector(".step-state")?.textContent).toBe("running")
    expect(root.querySelector(".turn-reasoning .turn-reasoning-label")?.textContent).toBe("Thinking")
    expect(root.querySelector(".turn-reasoning svg")).toBeNull()

    dispose()
  })
})

/**
 * `D-0011` — au fond d'un fil long, un message envoyé entre dans le fil sans reload.
 *
 * Ce que ce bloc peut tenir ici, et ce qu'il ne peut pas : jsdom ne calcule aucune mise en page, donc
 * `scrollHeight` reste `0`, `nearBottomAt` est toujours vrai et le corps rend tout le fil au montage.
 * L'intervalle ne se referme jamais (D-0010) : ce montage ne peut donc pas reproduire la **fenêtre
 * partielle** du défaut — c'est `density.test.tsx` qui la démontre, corps déjà au fond avant le premier
 * rendu. Ce qui est mesuré ici est le trajet complet : le tour envoyé arrive par le flux, porte son
 * identifiant de mesure (un prompt n'en avait aucun) et n'entraîne aucune relecture REST.
 */
const LONG_EXCHANGE = 30

function longExchange(count: number): StreamMessage[] {
  return Array.from({ length: count }, (_, index) => [
    { id: `u${index}`, role: "user" as const, parts: [{ kind: "text" as const, id: `q${index}`, text: "demande" }] },
    { id: `m${index}`, role: "assistant" as const, parts: [{ kind: "text" as const, id: `t${index}`, text: "réponse" }] },
  ]).flat()
}

describe("D-0011 — un message envoyé au fond d un fil long entre dans le fil", () => {
  beforeAll(() => {
    const scope = globalThis as unknown as { ResizeObserver?: unknown }
    if (typeof scope.ResizeObserver !== "function") {
      scope.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (typeof Element.prototype.scrollTo !== "function") {
      Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo
    }
  })

  beforeEach(() => {
    releaseChat()
    document.body.innerHTML = ""
    vi.clearAllMocks()
    vi.mocked(listStreamMessages).mockResolvedValue([])
    vi.mocked(sendPrompt).mockResolvedValue(undefined)
  })

  test("le prompt envoyé porte son identifiant de tour, et rien n est relu", async () => {
    hydrateChat(LIVE_SESSION, longExchange(LONG_EXCHANGE))
    const { root, dispose } = mountLive()
    await settle()

    const body = root.querySelector(".thread-body") as HTMLElement
    /**
     * Une position **au fond** d'un fil de 60 tours : la condition du geste. Les accesseurs sont posés
     * après le montage parce que jsdom n'en fournit aucun — le fil est déjà entièrement rendu, et il le
     * reste (c'est la propriété de D-0010, pas un contournement).
     */
    let scroll = LONG_EXCHANGE * 2 * FALLBACK_HEIGHT - 400
    Object.defineProperty(body, "clientHeight", { configurable: true, get: () => 400 })
    Object.defineProperty(body, "scrollHeight", {
      configurable: true,
      get: () => LONG_EXCHANGE * 2 * FALLBACK_HEIGHT,
    })
    Object.defineProperty(body, "scrollTop", {
      configurable: true,
      get: () => scroll,
      set: (value: number) => {
        scroll = value
      },
    })
    body.dispatchEvent(new Event("scroll"))

    vi.mocked(listStreamMessages).mockClear()

    const field = root.querySelector(".start-input") as HTMLElement
    field.textContent = "encore une demande"
    field.dispatchEvent(new Event("input", { bubbles: true }))
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    await settle()
    expect(vi.mocked(sendPrompt)).toHaveBeenCalled()

    // Le serveur renvoie le message envoyé : c'est lui qui fait apparaître le tour, pas l'écran.
    patchChat(LIVE_SESSION, (state) => ({
      ...state,
      order: [...state.order, "u30"],
      messages: {
        ...state.messages,
        u30: { id: "u30", role: "user", parts: [{ kind: "text", id: "q30", text: "encore une demande" }] },
      },
    }))
    await settle()

    const prompt = root.querySelector('[data-turn-id="u30"]')
    expect(prompt).not.toBeNull()
    expect(prompt?.getAttribute("data-role")).toBe("user")
    expect(prompt?.textContent ?? "").toContain("encore une demande")
    // Aucun rechargement : le tour vient du flux, et la position de lecture n'a pas demandé de relecture.
    expect(vi.mocked(listStreamMessages)).not.toHaveBeenCalled()

    dispose()
    releaseChat()
  })
})

/**
 * D-0017 — une ligne encore en cours quand la session est interrompue.
 *
 * Ce que ce bloc prouve, et que la projection seule ne peut pas prouver : une **part** restée `running`
 * ou `streaming` côté serveur cesse d'animer quand le message qui la porte a été coupé. Le bug
 * utilisateur du 2026-11-22 était exactement cela — l'arrêt effaçait le tour, mais la ligne continuait
 * de tourner alors que plus rien ne produisait. Ce qui est mesuré : aucun glyphe animé, le mot `Stopped`
 * à la place de l'état d'exécution, et **la part déjà finie intacte** — une interruption n'est pas une
 * réécriture de l'histoire.
 */
const INTERRUPT_SESSION = "ses_d0017_interrupt"

/** Un tour assistant coupé. */
type InterruptTail = "step" | "reasoning" | "empty" | "unknown" | "output"

/**
 * `tail` nomme **l'élément en dernière position** — et, depuis D-0018, seule cette ligne peut porter la
 * marque d'interruption : chaque scénario place donc la sienne en fin de tour.
 *
 * Le tour contient toujours un pas déjà terminé **avec une vraie sortie** (`s2`) : c'est le témoin qui
 * prouve qu'une coupure ne réécrit pas le passé, et que `done` reste `done`.
 */
function seedInterrupt(interruptedAt?: string, tail: InterruptTail = "step") {
  const finished = {
    kind: "step" as const,
    id: "s2",
    callID: "s2",
    tool: "bash",
    state: "executed" as const,
    title: "npm test",
    startedAt: 1_000,
    endedAt: 1_600,
    output: "4 tests passed",
  }
  /** Ce que la coupure a laissé : le serveur le **terminalise**, avec ou sans résultat (D-0018). */
  const cut = (output?: string) => ({
    kind: "step" as const,
    id: "s3",
    callID: "s3",
    tool: "bash",
    state: "executed" as const,
    title: "bun test",
    startedAt: 1_000,
    endedAt: 1_600,
    ...(output === undefined ? {} : { output }),
  })
  const parts: StreamMessage["parts"] =
    tail === "step"
      ? [finished, liveReasoningPart("r1"), liveStepPart("s1")]
      : tail === "reasoning"
        ? [finished, liveStepPart("s1"), liveReasoningPart("r1")]
        : tail === "empty"
          ? [finished, cut()]
          : tail === "unknown"
            ? [finished, cut("exit unknown")]
            : [finished, cut("4 tests passed")]
  hydrateChat(INTERRUPT_SESSION, [
    { id: "u1", role: "user", parts: [{ kind: "text", id: "p1", text: "go" }] },
    { id: "m2", role: "assistant", parts },
  ])
  patchChat(INTERRUPT_SESSION, (state) => withInterrupted(state, interruptedAt))
}

function mountInterrupt() {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(
    () => <Thread sessionId={INTERRUPT_SESSION} title="Session" onBack={() => undefined} />,
    root,
  )
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

describe("D-0017 — une ligne en cours quand la session est interrompue", () => {
  beforeAll(() => {
    const scope = globalThis as unknown as { ResizeObserver?: unknown }
    if (typeof scope.ResizeObserver !== "function") {
      scope.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (typeof Element.prototype.scrollTo !== "function") {
      Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo
    }
  })

  beforeEach(() => {
    releaseChat()
    document.body.innerHTML = ""
    vi.clearAllMocks()
    vi.mocked(listStreamMessages).mockResolvedValue([])
  })

  test("le pas en cours dit Stopped quand il ferme le tour", async () => {
    seedInterrupt("m2", "step")
    const { root, dispose } = mountInterrupt()
    await settle()

    // Aucun glyphe animé sur la ligne coupée, et le tour lui-même ne se dit plus vivant.
    expect(root.querySelectorAll(".step-live").length).toBe(0)
    expect(root.querySelector(".turn.is-live")).toBeNull()

    // L'état est dit par le mot, à la place de `running`.
    expect(root.querySelector(".step.is-running .step-state")?.textContent).toBe("Stopped")
    expect(root.querySelector(".step.is-running.is-interrupted")).not.toBeNull()

    // La part déjà terminée garde son état réel : une interruption ne réécrit pas le passé.
    expect(root.querySelector(".step.is-executed.is-interrupted")).toBeNull()
    expect(root.querySelector(".step.is-executed .step-state")?.textContent).toBe("done")

    dispose()
    releaseChat()
  })

  test("l appel au modele en cours dit Stopped quand il ferme le tour", async () => {
    seedInterrupt("m2", "reasoning")
    const { root, dispose } = mountInterrupt()
    await settle()

    // Le raisonnement encore ouvert n'anime plus et dit `Stopped`, à la place de `Thinking`.
    expect(root.querySelectorAll(".turn-reasoning .ui-spinner").length).toBe(0)
    expect(root.querySelector(".turn-reasoning-label")?.textContent).toBe("Stopped")
    expect(root.querySelector(".turn-reasoning.is-interrupted")).not.toBeNull()

    dispose()
    releaseChat()
  })

  test("effacer l interruption rend l animation au pas resté en cours", async () => {
    seedInterrupt("m2")
    const first = mountInterrupt()
    await settle()
    expect(first.root.querySelectorAll(".step-live").length).toBe(0)
    first.dispose()

    // Le geste réel : reprendre efface la frontière (`withInterrupted(state, undefined)`).
    patchChat(INTERRUPT_SESSION, (state) => withInterrupted(state, undefined))

    const second = mountInterrupt()
    await settle()

    expect(second.root.querySelectorAll(".step.is-interrupted").length).toBe(0)
    expect(second.root.querySelector(".step.is-running .step-state")?.textContent).toBe("running")
    expect(second.root.querySelectorAll(".step-live").length).toBe(1)
    expect(second.root.querySelectorAll(".turn-reasoning .ui-spinner").length).toBe(1)

    second.dispose()
    releaseChat()
  })

  /**
   * D-0018 — la ligne que le serveur a **terminalisée**.
   *
   * Le serveur ne laisse pas une partie `running` derrière lui quand la session est coupée : il la ferme.
   * Le `bash` interrompu revient donc `executed`, sans sortie ou avec `exit unknown`. L'ancienne règle ne
   * regardait que `running`/`pending` et affichait `done` sur cette ligne — le seul résultat qui n'a
   * jamais eu lieu, au moment précis où l'on vient d'appuyer sur Stop.
   */
  test("le pas terminalisé sans sortie dit Stopped", async () => {
    seedInterrupt("m2", "empty")
    const { root, dispose } = mountInterrupt()
    await settle()

    expect(root.querySelectorAll(".step-live").length).toBe(0)
    expect(root.querySelector('[data-part="s3"]')?.classList.contains("is-interrupted")).toBe(true)
    expect(root.querySelector('[data-part="s3"] .step-state')?.textContent).toBe("Stopped")

    // Le pas antérieur, lui, a un vrai résultat : `done`, et aucune marque.
    expect(root.querySelector('[data-part="s2"]')?.classList.contains("is-interrupted")).toBe(false)
    expect(root.querySelector('[data-part="s2"] .step-state')?.textContent).toBe("done")

    dispose()
    releaseChat()
  })

  test("le pas terminalisé sur exit unknown dit Stopped", async () => {
    seedInterrupt("m2", "unknown")
    const { root, dispose } = mountInterrupt()
    await settle()

    expect(root.querySelectorAll(".step-live").length).toBe(0)
    expect(root.querySelector('[data-part="s3"]')?.classList.contains("is-interrupted")).toBe(true)
    expect(root.querySelector('[data-part="s3"] .step-state')?.textContent).toBe("Stopped")

    dispose()
    releaseChat()
  })

  test("le pas terminalisé avec une vraie sortie reste done", async () => {
    seedInterrupt("m2", "output")
    const { root, dispose } = mountInterrupt()
    await settle()

    // Une sortie réelle est un résultat : la coupure ne le transforme pas en `Stopped`.
    expect(root.querySelector('[data-part="s3"]')?.classList.contains("is-interrupted")).toBe(false)
    expect(root.querySelector('[data-part="s3"] .step-state')?.textContent).toBe("done")
    expect(root.querySelectorAll(".step.is-interrupted").length).toBe(0)

    dispose()
    releaseChat()
  })

  test("la marque d interruption est écrite dans la feuille, sans animation", () => {
    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    expect(css).toContain(".step.is-interrupted .step-state")
    expect(css).toContain(".turn-reasoning.is-interrupted .turn-reasoning-label")
  })

  test("les fichiers touches par la chaine restent sous le plafond de 250 lignes", () => {
    for (const file of ["Thread.tsx", "parts/TurnWindow.tsx"]) {
      const text = readFileSync(resolve(process.cwd(), "src/screens/thread", file), "utf8")
      expect(text.trimEnd().split("\n").length).toBeLessThanOrEqual(250)
    }
  })
})

/**
 * D-0019 — l'abandon du tour **survit au rechargement**.
 *
 * Après un refetch, `interruptedAt` n'existe plus : il vivait dans l'état de session, pas dans
 * l'historique. Le message, lui, porte encore `MessageAbortedError`. Ce qui est donc monté ici est un
 * tour projeté **sans aucun signal local** — exactement ce que l'écran reçoit au rechargement. La
 * seule chose qui puisse le dire `Stopped` est l'abandon lu sur le message.
 */
describe("D-0019 — l'abandon du tour survit au rechargement", () => {
  const ABORT = { name: "MessageAbortedError", message: "stopped by the operator" }
  /** La part que le serveur a **terminalisée** à l'arrêt : `executed`, sans aucune sortie (D-0018). */
  const cut = step("s3", "executed")

  test("rechargé sans interruptedAt, la part terminalisée dit Stopped et rien ne s'anime", () => {
    const [turn] = threadTurns(
      [{ id: "m2", role: "assistant", completed: 2100, error: ABORT, parts: [step("s1", "executed"), cut] }],
      2200,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    expect(root.querySelector('[data-part="s3"] .step-state')?.textContent).toBe("Stopped")
    expect(root.querySelectorAll(".step-live").length).toBe(0)
    expect(root.querySelector(".turn.is-live")).toBeNull()
    // Un abandon n'est pas un échec : rien n'a raté, le tour a été coupé sur ordre.
    expect(root.querySelector(".thread-error")).toBeNull()
    // Le pas déjà terminé avant la coupe garde son état réel : une interruption ne réécrit pas le passé.
    expect(root.querySelector('[data-part="s1"] .step-state')?.textContent).toBe("done")

    dispose()
  })

  test("une part restée running dans un tour abandonné n'anime plus et dit Stopped", () => {
    const [turn] = threadTurns(
      [{ id: "m2", role: "assistant", error: ABORT, parts: [step("s1", "executed"), step("s9", "running")] }],
      2200,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    expect(root.querySelector('[data-part="s9"] .step-state')?.textContent).toBe("Stopped")
    expect(root.querySelectorAll(".step-live").length).toBe(0)
    // La vivacité du tour exclut l'abandon : ni en-tête vivant, ni classe `is-live`, même si une part
    // se dit encore `running` côté serveur.
    expect(root.querySelector(".turn.is-live")).toBeNull()
    expect(root.querySelector(".turn-head")).toBeNull()

    dispose()
  })

  test("un tour abandonné n'a pas de pied : la reponse n'est pas finie", () => {
    const [turn] = threadTurns(
      [
        {
          id: "m2",
          role: "assistant",
          created: 1000,
          completed: 2100,
          error: ABORT,
          parts: [{ kind: "text", id: "t1", text: "réponse partielle" }],
        },
      ],
      2200,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    // Le tour est bien daté fini : c'est l'abandon, pas `done`, qui retire la copie du texte tronqué.
    expect(turn.done).toBe(true)
    expect(root.querySelector(".turn-foot")).toBeNull()
    expect(root.textContent).toContain("réponse partielle")

    dispose()
  })

  test("une erreur generique reste une erreur : la ligne s'affiche, rien ne dit Stopped", () => {
    const [turn] = threadTurns(
      [
        {
          id: "m2",
          role: "assistant",
          error: { name: "APIError", data: { message: "no credits" } },
          parts: [step("s1", "executed")],
        },
      ],
      2200,
    )
    const { root, dispose } = mount(() => <Turn turn={turn} />)

    expect(root.querySelector(".thread-error")?.textContent).toBe("no credits")
    expect(root.querySelector(".step-state")?.textContent).toBe("done")
    expect(root.textContent).not.toContain("Stopped")

    dispose()
  })
})

/**
 * D-0020 — les six retours UI du chat, chacun avec la preuve que jsdom peut porter.
 *
 * Ce que ce bloc ne peut pas prouver : la géométrie réelle (jsdom ne calcule aucune mise en page) et
 * l'aspect. Le vide todo/compositeur est donc vérifié **dans la feuille** — les trois contributions qui
 * le composaient sont lues une par une — et non par une mesure de pixels. Aucune capture n'était
 * possible pour ce lot : c'est un résidu déclaré, pas une preuve implicite.
 */
describe("D-0020 — retours UI du chat", () => {
  const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
  const tokens = readFileSync(resolve(process.cwd(), "src/tokens.css"), "utf8")
  /** Le corps d'une règle, ancrée en début de ligne : `.composer {` n'attrape pas `.composer-input`. */
  const rule = (selector: string) => {
    const start = css.indexOf(`\n${selector} {`)
    if (start < 0) throw new Error(`règle absente du CSS : ${selector}`)
    const open = css.indexOf("{", start)
    const close = css.indexOf("}", open)
    return css.slice(open, close)
  }

  test("bash porte le carré à invite, le terminal générique ne le prend pas", () => {
    // La famille décide du dessin ; `terminal` reste pour ce qui n'est pas une commande.
    expect(toolFamily("bash")).toBe("square-terminal")
    expect(toolFamily("shell")).toBe("square-terminal")
    expect(toolFamily("pty")).toBe("terminal")
    expect(toolFamily("terminal-output")).toBe("terminal")

    const [turn] = threadTurns([message([step("a", "executed")])], 2200)
    const { root, dispose } = mount(() => <Turn turn={turn} />)
    expect(root.querySelector('[data-icon="square-terminal"]')).not.toBeNull()
    expect(root.querySelector('[data-icon="terminal"]')).toBeNull()

    dispose()
  })

  test("le vide entre le bloc de tâches et la saisie tient en un jeton (feuille lue)", () => {
    // Avant : `--space-2` (4 px) de marge bas + `--space-6` (24 px) réservés par la ligne d'état +
    // `--space-3` (8 px) de padding du compositeur = 36 px. Chaque contribution est lue ici.
    expect(rule(".todo-strip")).toContain("margin: 0 auto;")
    expect(rule(".todo-strip")).not.toMatch(/margin:[^;]*var\(--space-2\)/)
    expect(rule(".thread-live:empty")).toContain("min-height: 0")
    expect(rule(".composer")).toContain("padding-top: var(--space-3)")
    // Le jeton vaut 8 px : la distance qui reste vaut donc `--space-3` au plus, et c'est la mesure.
    expect(tokens).toContain("--space-3: 8px;")
    // La bande de 24 px n'est plus dans le compte : elle vaut 0 quand elle est vide.
    expect(rule(".todo-strip")).not.toContain("var(--space-6)")
    expect(rule(".composer")).not.toContain("margin-top")
  })

  test("D-0032 — la marge de la ligne d'état n'existe que non vide (feuille lue)", () => {
    // Au repos, la ligne ne prend aucune marge : c'est le vide de D-0020 qu'une marge
    // inconditionnelle recréerait. Le corps de la règle de base n'en porte donc aucune.
    expect(rule(".thread-live")).not.toContain("margin")
    expect(rule(".thread-live:empty")).toContain("min-height: 0")
    expect(rule(".thread-live:empty")).not.toContain("margin")
    // Non vide, elle porte un jeton entier — 8 px, la valeur verrouillée juste en dessous.
    expect(rule(".thread-live:not(:empty)")).toContain("margin-bottom: var(--space-3)")
    expect(rule(".thread-live:not(:empty)")).not.toContain("px")
    expect(tokens).toContain("--space-3: 8px;")
  })

  test("le fil s'ouvre en bas au premier ready, une seule fois", async () => {
    const [ready, setReady] = createSignal(false)
    let body: HTMLDivElement | undefined
    const resume = {
      reverted: () => new Set<string>(),
      boundary: () => undefined,
      busy: () => false,
      resume: () => Promise.resolve(),
      undo: () => Promise.resolve(),
      restore: () => Promise.resolve(),
    } as unknown as ThreadResume

    const { dispose } = mount(() => (
      <ThreadBody
        hidden={false}
        onRef={(element) => {
          body = element
        }}
        ready={ready()}
        turns={[]}
        now={() => 2200}
        sessionRunning={false}
        status="idle"
        body={() => body}
        questions={[]}
        onAnswer={() => undefined}
        onDismiss={() => undefined}
        resume={resume}
      />
    ))

    // jsdom n'a pas de mise en page : les hauteurs sont posées, et `scrollTop` est observé par un
    // accesseur explicite — c'est la valeur **écrite** par l'écran qui est jugée, pas un rendu. Le
    // journal des écritures est nécessaire : la fenêtre de tours colle au bas elle aussi, et c'est la
    // valeur `scrollHeight - clientHeight` qui distingue l'ouverture en bas d'un simple collage.
    const writes: number[] = []
    Object.defineProperty(body!, "scrollHeight", { configurable: true, get: () => 2000 })
    Object.defineProperty(body!, "clientHeight", { configurable: true, get: () => 600 })
    let written = -1
    Object.defineProperty(body!, "scrollTop", {
      configurable: true,
      get: () => written,
      set: (value: number) => {
        written = value
        writes.push(value)
      },
    })

    setReady(true)
    await settle()
    // 2000 de contenu, 600 de fenêtre : le bas du fil, pas le haut.
    expect(writes.filter((value) => value === 1400).length).toBe(1)

    // L'utilisateur remonte lire : un rendu, un delta, un retour de vue ne le ramènent pas de force.
    written = 200
    writes.length = 0
    setReady(false)
    setReady(true)
    await settle()
    expect(writes).not.toContain(1400)

    dispose()
  })
})