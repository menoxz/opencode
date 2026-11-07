/**
 * La **liste de tâches** d'une session — la forme vient du serveur, pas d'une supposition :
 * `session/todo.ts:20-27` (schéma `Info`) et `GET /session/:id/todo`, mesurés le 2026-11-07.
 *
 * Ce module ne rend rien : il décide **quelle tâche montrer** quand le bloc est replié, et à quoi
 * ressemble l'avancement. Le rendu vit dans `screens/thread/parts/TodoStrip.tsx`.
 */

export type TodoStatus = "pending" | "in_progress" | "completed" | "cancelled"

/** Les priorités que le serveur émet réellement (`high`, `medium`, `low`). */
export type TodoPriority = "high" | "medium" | "low"

export type Todo = {
  content: string
  status: TodoStatus
  priority: TodoPriority
}

/**
 * La ligne qu'on affiche replié : **la tâche en cours**.
 *
 * L'ordre de préférence n'est pas cosmétique. `in_progress` est ce que l'agent fait maintenant, donc
 * ce que l'utilisateur veut voir. À défaut, la **première `pending`** — c'est la suivante. À défaut
 * encore, la dernière `completed` : sur une liste entièrement finie, montrer « rien en cours » cache
 * le fait que le travail est terminé, ce qui est l'information utile à ce moment-là.
 *
 * `cancelled` n'est jamais choisie : une tâche abandonnée n'est ni en cours ni à venir, l'afficher
 * laisserait croire qu'elle compte encore.
 */
export function currentTodo(todos: readonly Todo[]): Todo | undefined {
  return (
    todos.find((todo) => todo.status === "in_progress") ??
    todos.find((todo) => todo.status === "pending") ??
    [...todos].reverse().find((todo) => todo.status === "completed")
  )
}

/** Deux nombres suffisent à lire l'avancement : faites, et total retenu. */
export function todoProgress(todos: readonly Todo[]): { done: number; total: number } {
  return {
    done: todos.filter((todo) => todo.status === "completed").length,
    total: todos.length,
  }
}

/** Une tâche cochée ? `cancelled` n'est pas cochée : elle n'a pas été faite, elle a été abandonnée. */
export function isDone(todo: Todo): boolean {
  return todo.status === "completed"
}
