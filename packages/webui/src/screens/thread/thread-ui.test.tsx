import { beforeEach, describe, expect, test, vi } from "vitest"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { Turn } from "./parts/Turn"
import { QuestionCard } from "./parts/QuestionCard"
import { PermissionCard } from "./parts/PermissionCard"
import { TurnText } from "./parts/TurnText"
import { TurnUser } from "./parts/TurnUser"
import type { StreamMessage } from "../../domain/stream"
import { threadTurns } from "../../domain/thread"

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
    const { root, dispose } = mount(() => <TurnUser text="bonjour" at={0} />)
    const article = root.querySelector(".turn")
    expect(article?.classList.contains("is-user")).toBe(true)
    expect(article?.getAttribute("data-role")).toBe("user")
    dispose()
  })

  test("n affiche ni etapes ni raisonnement : un prompt est complet a l envoi", () => {
    const { root, dispose } = mount(() => <TurnUser text="bonjour" at={0} />)
    expect(root.querySelector(".turn-steps")).toBeNull()
    expect(root.querySelector(".turn-reasoning")).toBeNull()
    dispose()
  })

  test("copie le texte EXACT du tour, pas le rendu markdown", async () => {
    const written: string[] = []
    Object.assign(navigator, { clipboard: { writeText: (value: string) => { written.push(value); return Promise.resolve() } } })
    const { root, dispose } = mount(() => <TurnUser text={"**gras** et `code`"} at={0} />)
    const button = root.querySelector(".turn-action") as HTMLButtonElement
    expect(button).not.toBeNull()
    button.click()
    await Promise.resolve()
    await Promise.resolve()
    expect(written).toEqual(["**gras** et `code`"])
    dispose()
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

  test("l'entrée et la sortie sont deux blocs distincts, repliés dans le <details>", () => {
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

  test("une sortie en échec prend le ton de l'erreur, une sortie normale non", () => {
    const failed = threadTurns([{ ...message([step("a", "failed")]), parts: [{ ...step("a", "failed"), input: "npm test", output: "1 failed" }] }], 2000)[0]
    const { root, dispose } = mount(() => <Turn turn={failed} />)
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

  test("une sortie vide se dit au lieu de disparaître", () => {
    const [empty] = threadTurns(
      [{ ...message([step("a", "executed")]), parts: [{ ...step("a", "executed"), input: "motif", output: "" }] }],
      2000,
    )
    const { root, dispose } = mount(() => <Turn turn={empty} />)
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
    expect(root.querySelector(".turn-reasoning-state")?.textContent).toBe("thought")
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
    expect(root.querySelector(".turn-reasoning-state")?.textContent).toBe("thinking")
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
    expect(details.querySelector(".turn-reasoning-label")?.textContent).toBe("Reasoning")
    expect(details.querySelector(".turn-reasoning-state")?.textContent).toBe("thought")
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
  test("une question rend ses options et renvoie les réponses indexées", () => {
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

    const options = [...root.querySelectorAll(".control-option")]
    expect(options.map((node) => node.textContent?.trim())).toEqual(["a", "b"])

    // Rien de coché : l'action est refusée tant qu'une réponse manque.
    const submit = [...root.querySelectorAll("button")].find((node) => node.textContent?.trim() === "Answer") as HTMLButtonElement
    expect(submit.disabled).toBe(true)

    ;(options[1] as HTMLButtonElement).click()
    expect(submit.disabled).toBe(false)
    submit.click()
    expect(onReply).toHaveBeenCalledWith("q1", [["b"]])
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
    const { root, dispose } = mount(() => <TurnUser text="bonjour" at={at} />)
    const foot = root.querySelector(".turn-foot")
    expect(foot).not.toBeNull()
    expect(foot?.querySelector(".turn-time")?.textContent?.trim()).toMatch(/\d{1,2}[:h]\d{2}/)
    expect(foot?.querySelector("button.turn-action")).not.toBeNull()
    expect(root.querySelector(".turn-head button")).toBeNull()
    dispose()
  })

  test("sans horodatage serveur, aucune heure inventee", () => {
    const { root, dispose } = mount(() => <TurnUser text="bonjour" at={0} />)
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
describe("Turn — repli en fin de tour", () => {
  const turn = (streaming: boolean) => ({
    id: "t1",
    role: "assistant" as const,
    text: "réponse",
    at: 0,
    streaming,
    entries: [
      { kind: "reasoning" as const, block: { id: "r0", text: "je réfléchis", streaming: false } },
      { kind: "step" as const, step: { ...step("s1", "executed") } },
    ],
  })

  /** Le `mount` du fichier **ouvre** le pli pour inspecter son contenu : ici c'est justement l'état
   *  du pli qui est mesuré, donc on monte sans le toucher. */
  const raw = (node: () => unknown) => {
    const root = document.createElement("div")
    document.body.appendChild(root)
    const dispose = render(node as () => never, root)
    return {
      root,
      dispose: () => {
        dispose()
        root.remove()
      },
    }
  }

  const isOpen = (root: HTMLElement) => (root.querySelector("details.turn-trace") as HTMLDetailsElement).open

  test("un tour deja fini au montage reste ferme", () => {
    const { root, dispose } = raw(() => <Turn turn={turn(false)} />)
    expect(isOpen(root)).toBe(false)
    dispose()
  })

  test("un tour en cours est ouvert", () => {
    const { root, dispose } = raw(() => <Turn turn={turn(true)} />)
    expect(isOpen(root)).toBe(true)
    dispose()
  })

  test("le passage en-cours vers fini referme le pli", () => {
    const [streaming, setStreaming] = createSignal(true)
    const { root, dispose } = raw(() => <Turn turn={turn(streaming())} />)
    expect(isOpen(root)).toBe(true)
    setStreaming(false)
    expect(isOpen(root)).toBe(false)
    dispose()
  })

  /**
   * Relevé du 2026-11-08 : « quand je le ferme il se réouvre encore ».
   *
   * Cause : l'effet dépendait d'une lecture sur l'objet du tour, recréé à chaque événement du flux ;
   * il rejouait donc à chaque token et rappelait `setOpen(true)`. Ici on simule exactement ça — une
   * **nouvelle projection** (objet neuf, mêmes valeurs) pendant que le tour streame — et le pli doit
   * rester fermé parce que l'utilisateur l'a fermé.
   */
  test("fermer a la main tient face a une nouvelle projection", () => {
    const [current, setCurrent] = createSignal(turn(true))
    const { root, dispose } = raw(() => <Turn turn={current()} />)
    const details = root.querySelector("details.turn-trace") as HTMLDetailsElement
    expect(details.open).toBe(true)

    // Fermeture volontaire, comme le ferait un clic sur le résumé.
    details.open = false
    details.dispatchEvent(new Event("toggle"))

    // Nouvelle projection en cours d'exécution : objet neuf, mêmes valeurs.
    setCurrent(turn(true))
    expect(details.open).toBe(false)
    dispose()
  })

  /**
   * Relevé du 2026-11-08 : « le bloc n'apparaît pas quand il n'y a que le raisonnement ».
   *
   * La projection portait bien une entrée `reasoning`, mais l'en-tête restait **muet** : le nom était
   * masqué pendant le stream et aucun outil ne tournait. Un nom et un arc doivent donc s'y trouver.
   */
  test("un tour qui ne fait que reflechir affiche sa ligne directement, fermee et animee", () => {
    const reasoning = {
      id: "t1",
      role: "assistant" as const,
      text: "",
      at: 0,
      streaming: true,
      entries: [
        { kind: "reasoning" as const, block: { id: "r1", text: "je réfléchis", streaming: true } },
      ],
    }
    const { root, dispose } = raw(() => <Turn turn={reasoning} />)
    // Une seule ligne : pas d'en-tête de trajectoire à déplier (demande du 2026-11-08).
    expect(root.querySelector("details.turn-trace")).toBeNull()
    const line = root.querySelector("details.turn-reasoning") as HTMLDetailsElement
    expect(line).not.toBeNull()
    // Fermée par défaut (demande du 2026-11-08), mais l'état et l'arc disent que ça tourne.
    expect(line.open).toBe(false)
    expect(root.querySelector(".turn-reasoning-state")?.textContent).toBe("thinking")
    expect(root.querySelector(".turn-trace-live")).not.toBeNull()
    dispose()
  })
})
