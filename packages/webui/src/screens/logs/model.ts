import type { StepView, ThreadTurn } from "../../domain/thread"
import { formatDuration } from "../../domain/thread"

/**
 * La projection de la vue `Audit` (D-0025) — **pure**, sans Solid ni DOM.
 *
 * La vue n'est plus le journal du transport : c'est la **piste d'audit de la session**, dérivée des
 * tours que le fil affiche déjà (`domain/thread.ts`). Trois conséquences, et tout le fichier en découle :
 *
 *  - **rien à écouter** : recharger la session recharge l'audit, parce que la source est l'historique
 *    et non un tampon d'événements qui traverse les sessions ;
 *  - **des identifiants, pas des types** : `messageID` / `partID` / `callID` rattachent chaque ligne à
 *    l'objet du serveur (`AC-10`), là où un `seq` de flux ne se recoupait avec rien ;
 *  - **aucune couche basse** : ce fichier n'importe ni `transport/` ni un autre écran — `domain/` fournit
 *    les tours, et `formatDuration` évite d'inventer un second format de durée.
 */

/** Ce qu'une ligne d'audit rapporte : une action, un raisonnement, ou le texte du tour. */
export type AuditKind = "step" | "reasoning" | "text"

/**
 * L'état d'une ligne, **en mots d'écran**. Les quatre états d'un outil plus l'arrêt (`stopped`, D-0018)
 * et les deux temps du raisonnement : il n'y a pas de cinquième famille à inventer.
 */
export type AuditState =
  | "running"
  | "pending"
  | "executed"
  | "failed"
  | "stopped"
  | "thinking"
  | "thought"

export type AuditRow = {
  /** Identité de rendu : `message:kind:partie`, stable d'une projection à l'autre. */
  key: string
  kind: AuditKind
  /** Horodatage de la ligne, ms epoch ; `0` quand le serveur n'en donne pas. */
  at: number
  /** Le message du serveur qui porte la ligne — toujours renseigné, c'est la moitié du rattachement. */
  messageID: string
  partID?: string
  callID?: string
  /** Ce que la ligne **dit**, à gauche : un outil et son objet, un temps du raisonnement, un texte. */
  label: string
  /** L'état et la durée, sur la même ligne : c'est ce qui distingue deux appels du même outil. */
  detail: string
  state?: AuditState
  /** La demande et la sortie de l'outil, déjà bornées : ce que le dépliage montre. */
  payload?: string
}

/** `Actions` (défaut) ne garde que ce qui a été **fait** ; `All` ajoute le texte produit. */
export type AuditFilter = "actions" | "all"

/** Le payload déplié est borné : au-delà, ce n'est plus une inspection, c'est un dump. */
export const AUDIT_PAYLOAD_CHARS = 4096
export const AUDIT_PAYLOAD_LINES = 20

export function logsCopy(): { title: string; empty: string } {
  return { title: "Audit", empty: "No actions yet" }
}

/** Les mots d'écran d'un état d'outil. `queued` plutôt que `pending`, `done` plutôt que `executed`. */
const STEP_WORD: Record<string, string> = {
  pending: "queued",
  running: "running",
  executed: "done",
  failed: "failed",
  stopped: "stopped",
}

function stepDetail(state: AuditState, ms: number | undefined): string {
  const word = STEP_WORD[state] ?? state
  const duration = formatDuration(ms)
  return duration.length > 0 ? `${word} · ${duration}` : word
}

/** Une sortie qui n'est faite que d'espaces n'est pas une sortie : elle ne terminalise rien. */
function outputText(step: StepView): string | undefined {
  const value = step.output?.trim()
  return value && value.length > 0 ? value : undefined
}

/** Le libellé d'un pas : l'outil et son objet. `bash · bash` ne se lit pas, donc on ne le produit pas. */
function stepLabel(step: StepView): string {
  const tool = step.tool.trim()
  const title = step.title.trim()
  if (tool.length === 0) return title
  if (title.length === 0 || title === tool) return tool
  return `${tool} · ${title}`
}

/**
 * La demande et la sortie, dans cet ordre — l'un sans l'autre reste lisible : un pas `running` n'a pas
 * de sortie, et c'est justement ce que l'audit doit montrer sans laisser un bloc vide.
 */
function stepPayload(step: StepView): string | undefined {
  const parts: string[] = []
  const input = step.input?.trim()
  if (input) parts.push(`Input\n${input}`)
  const output = outputText(step)
  if (output) parts.push(`Output\n${output}`)
  if (parts.length === 0) return undefined

  const joined = parts.join("\n\n")
  const clipped =
    joined.length > AUDIT_PAYLOAD_CHARS ? `${joined.slice(0, AUDIT_PAYLOAD_CHARS)}\n…` : joined
  const lines = clipped.split("\n")
  return lines.length <= AUDIT_PAYLOAD_LINES
    ? clipped
    : [...lines.slice(0, AUDIT_PAYLOAD_LINES), "…"].join("\n")
}

/** L'index de la **dernière** étape du tour : seule elle peut être terminalisée par un abandon (D-0018). */
function lastStepIndex(turn: ThreadTurn): number {
  for (let index = turn.entries.length - 1; index >= 0; index -= 1) {
    if (turn.entries[index].kind === "step") return index
  }
  return -1
}

/**
 * Un tour **abandonné** terminalise sa dernière étape, si elle n'a rien rendu : la ligne dit `stopped`
 * au lieu de rester `running` ou de se lire `done` (même règle que D-0018 dans le fil). Une étape qui a
 * une sortie réelle reste `executed` — elle a bel et bien abouti avant l'arrêt.
 */
function stepState(turn: ThreadTurn, step: StepView, index: number, last: number): AuditState {
  const terminal =
    turn.aborted === true &&
    index === last &&
    (step.state === "running" || step.state === "pending" || step.state === "executed") &&
    outputText(step) === undefined
  return terminal ? "stopped" : step.state
}

/**
 * Les tours → les lignes d'audit, dans l'ordre du serveur.
 *
 * L'ordre est celui des entrées du tour, jamais un tri : c'est la trajectoire réelle (réfléchir → agir →
 * lire). Deux tours ne se mélangent pas — un abandon n'affecte que le tour qui le porte.
 */
export function auditRows(turns: readonly ThreadTurn[]): AuditRow[] {
  const rows: AuditRow[] = []

  for (const turn of turns) {
    const last = lastStepIndex(turn)

    for (let index = 0; index < turn.entries.length; index += 1) {
      const entry = turn.entries[index]

      if (entry.kind === "step") {
        const step = entry.step
        const messageID = step.messageID ?? turn.id
        const partID = step.id.trim().length > 0 ? step.id : undefined
        const callID = step.callID.trim().length > 0 ? step.callID : undefined
        const state = stepState(turn, step, index, last)
        rows.push({
          key: `${messageID}:step:${partID ?? index}`,
          kind: "step",
          at: step.endedAt ?? step.startedAt ?? turn.at,
          messageID,
          partID,
          callID,
          label: stepLabel(step),
          detail: stepDetail(state, step.elapsedMs),
          state,
          payload: stepPayload(step),
        })
        continue
      }

      if (entry.kind === "reasoning") {
        const block = entry.block
        const messageID = block.messageID ?? turn.id
        const partID = block.id.trim().length > 0 ? block.id : undefined
        // Un bloc encore écrit dans un tour coupé s'arrête : `Thinking` deviendrait un mensonge.
        const state: AuditState = block.streaming ? (turn.aborted ? "stopped" : "thinking") : "thought"
        rows.push({
          key: `${messageID}:reasoning:${partID ?? index}`,
          kind: "reasoning",
          at: turn.at,
          messageID,
          partID,
          label: block.streaming ? (turn.aborted ? "Stopped" : "Thinking") : "Thought",
          detail: `${block.text.length} characters`,
          state,
        })
        continue
      }

      // Un texte n'a pas d'identifiant propre : `turn.id` et l'index font la clé, et le rattachement
      // s'arrête au message — c'est le seul registre où il existe.
      rows.push({
        key: `${turn.id}:text:${index}`,
        kind: "text",
        at: turn.at,
        messageID: turn.id,
        label: turn.role === "user" ? "Prompt text" : "Assistant text",
        detail: `${entry.text.length} characters`,
      })
    }
  }

  return rows
}

export function filterAudit(rows: readonly AuditRow[], filter: AuditFilter): AuditRow[] {
  return filter === "all" ? rows.slice() : rows.filter((row) => row.kind !== "text")
}

/** L'heure de la ligne, en `HH:MM:SS` local — l'unité qui distingue deux rafales voisines. */
export function auditTime(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return ""
  const date = new Date(at)
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}
