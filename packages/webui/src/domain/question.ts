import type { QuestionInfo } from "./stream"

/**
 * L'état de réponse à une question de l'agent — la logique du TUI, sans rendu.
 *
 * Le TUI (`routes/session/question.tsx`) pose trois règles que le webui ignorait, et c'est ce qui
 * rendait la carte pénible :
 *
 * 1. **Choix unique = réponse immédiate.** Cliquer une option répond et ferme la carte ; il n'y a pas
 *    de bouton « Send » à trouver après un choix qui n'a qu'une issue possible.
 * 2. **Plusieurs questions = onglets.** Une question par onglet, plus un onglet « Confirm » qui montre
 *    ce qui sera envoyé. Sans ça, plusieurs questions empilées se répondaient à l'aveugle.
 * 3. **Réponse libre possible** (`custom !== false`) : une option « Type your own answer » ouvre un
 *    champ. Un agent qui propose trois choix ne prétend pas les avoir tous listés.
 *
 * Ce module ne connaît ni Solid ni le DOM : il décide, le composant affiche. Chaque fonction rend un
 * **nouvel** état (jamais de mutation), pour que le rendu puisse comparer.
 */
export type QuestionAnswers = {
  /** Les réponses retenues, indexées par question — c'est la forme du serveur (`string[][]`). */
  answers: string[][]
  /** La saisie libre en cours, par question : elle n'est une réponse qu'une fois validée. */
  custom: string[]
  /** L'onglet courant : `questions.length` désigne l'onglet de confirmation. */
  tab: number
  /** La ligne mise en évidence au clavier, dans l'onglet courant. */
  selected: number
  /** Le champ de saisie libre est-il ouvert ? */
  editing: boolean
}

export function answerState(questions: readonly QuestionInfo[]): QuestionAnswers {
  return {
    answers: questions.map(() => []),
    custom: questions.map(() => ""),
    tab: 0,
    selected: 0,
    editing: false,
  }
}

/** Une seule question à choix unique : la carte n'a ni onglet ni bouton de validation. */
export function isSingle(questions: readonly QuestionInfo[]): boolean {
  return questions.length === 1 && questions[0]?.multiple !== true
}

/** Le nombre d'onglets : une question chacun, plus « Confirm » dès qu'il y en a plusieurs. */
export function tabCount(questions: readonly QuestionInfo[]): number {
  return isSingle(questions) ? 1 : questions.length + 1
}

export function isConfirmTab(questions: readonly QuestionInfo[], state: QuestionAnswers): boolean {
  return !isSingle(questions) && state.tab >= questions.length
}

/** L'option « réponse libre » est proposée à la fin de la liste, comme dans le TUI. */
export function offersCustom(question: QuestionInfo | undefined): boolean {
  return question?.custom !== false
}

/** La ligne sélectionnée désigne-t-elle la réponse libre ? */
export function onCustomRow(question: QuestionInfo | undefined, state: QuestionAnswers): boolean {
  if (!question) return false
  return offersCustom(question) && state.selected >= question.options.length
}

export function pick(state: QuestionAnswers, tab: number, answers: string[], custom?: string): QuestionAnswers {
  const next = [...state.answers]
  next[tab] = answers
  if (custom === undefined) return { ...state, answers: next }
  const inputs = [...state.custom]
  inputs[tab] = custom
  return { ...state, answers: next, custom: inputs }
}

export function toggle(state: QuestionAnswers, tab: number, answer: string): QuestionAnswers {
  const existing = state.answers[tab] ?? []
  const next = existing.includes(answer) ? existing.filter((entry) => entry !== answer) : [...existing, answer]
  return pick(state, tab, next)
}

export function moveTab(questions: readonly QuestionInfo[], state: QuestionAnswers, delta: number): QuestionAnswers {
  const count = tabCount(questions)
  return { ...state, tab: (state.tab + delta + count) % count, selected: 0, editing: false }
}

export function moveRow(question: QuestionInfo | undefined, state: QuestionAnswers, delta: number): QuestionAnswers {
  const rows = (question?.options.length ?? 0) + (offersCustom(question) ? 1 : 0)
  if (rows === 0) return state
  return { ...state, selected: (state.selected + delta + rows) % rows }
}

export function focusRow(state: QuestionAnswers, index: number): QuestionAnswers {
  return { ...state, selected: index }
}

export function setEditing(state: QuestionAnswers, editing: boolean): QuestionAnswers {
  return { ...state, editing }
}

/**
 * La réponse à envoyer, ou `undefined` tant que tout n'est pas répondu.
 *
 * Une question sans réponse bloque l'envoi : le serveur accepte `[]`, mais l'agent reçoit alors une
 * question « passée » sans le savoir. Le TUI marque ces cas `(not answered)` en rouge dans la revue.
 */
export function answersFor(questions: readonly QuestionInfo[], state: QuestionAnswers): string[][] | undefined {
  const out = questions.map((_, index) => state.answers[index] ?? [])
  return out.every((entry) => entry.length > 0) ? out : undefined
}

/** Combien de questions ont déjà une réponse — sert à marquer les onglets. */
export function answeredCount(state: QuestionAnswers): number {
  return state.answers.filter((entry) => entry.length > 0).length
}

/** Ce qu'une touche demande de faire — le rendu décide de l'exécuter. */
export type QuestionAction =
  | { kind: "none" }
  | { kind: "reject" }
  | { kind: "submit" }
  | { kind: "choose"; label: string }
  | { kind: "edit" }
  | { kind: "move-row"; delta: number }
  | { kind: "move-tab"; delta: number }
  | { kind: "focus-row"; index: number }

/**
 * La touche pressée, traduite en intention — la partie du clavier qui n'a pas besoin du DOM.
 *
 * Extraite du composant le 2026-11-11 (il dépassait le plafond de 250 lignes) et testable seule : la
 * même table sert au clavier de la carte et à ses tests, donc les raccourcis ne peuvent pas diverger du
 * comportement annoncé.
 */
export function keyAction(
  key: string,
  shift: boolean,
  context: { confirming: boolean; options: readonly { label: string }[]; onCustomRow: boolean; customAllowed: boolean },
): QuestionAction {
  if (key === "Escape") return { kind: "reject" }
  if (key === "ArrowUp" || key === "k") return { kind: "move-row", delta: -1 }
  if (key === "ArrowDown" || key === "j") return { kind: "move-row", delta: 1 }
  if (key === "ArrowLeft") return { kind: "move-tab", delta: -1 }
  if (key === "ArrowRight") return { kind: "move-tab", delta: 1 }
  if (key === "Tab") return { kind: "move-tab", delta: shift ? -1 : 1 }
  if (key === "Enter") {
    if (context.confirming) return { kind: "submit" }
    if (context.onCustomRow) return { kind: "edit" }
    return { kind: "none" }
  }
  const digit = Number.parseInt(key, 10)
  if (!Number.isFinite(digit) || digit < 1 || digit > 9) return { kind: "none" }
  const option = context.options[digit - 1]
  if (option) return { kind: "choose", label: option.label }
  if (context.customAllowed && digit - 1 === context.options.length) return { kind: "edit" }
  return { kind: "focus-row", index: digit - 1 }
}
