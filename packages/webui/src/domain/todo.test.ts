import { describe, expect, test } from "vitest"
import { currentTodo, isDone, todoProgress, type Todo } from "./todo"

/**
 * La tâche montrée quand le bloc est replié. C'est la seule décision non triviale du module : le reste
 * est du comptage. Les statuts sont ceux du serveur (`session/todo.ts:22`).
 */
function todo(content: string, status: Todo["status"], priority: Todo["priority"] = "medium"): Todo {
  return { content, status, priority }
}

describe("currentTodo", () => {
  test("la tache en cours passe avant tout le reste", () => {
    const list = [todo("a", "completed"), todo("b", "pending"), todo("c", "in_progress")]
    expect(currentTodo(list)?.content).toBe("c")
  })

  test("sans tache en cours, la premiere a faire", () => {
    const list = [todo("a", "completed"), todo("b", "pending"), todo("c", "pending")]
    expect(currentTodo(list)?.content).toBe("b")
  })

  test("liste entierement finie : la derniere faite, pas rien du tout", () => {
    // Montrer un vide ici cacherait que le travail est termine — l'information utile a ce moment.
    const list = [todo("a", "completed"), todo("b", "completed")]
    expect(currentTodo(list)?.content).toBe("b")
  })

  test("une tache abandonnee n est jamais choisie", () => {
    // `cancelled` n'est ni en cours ni a venir : l'afficher laisserait croire qu'elle compte encore.
    expect(currentTodo([todo("a", "cancelled")])).toBeUndefined()
    expect(currentTodo([todo("a", "cancelled"), todo("b", "pending")])?.content).toBe("b")
  })

  test("liste vide : aucune tache", () => {
    expect(currentTodo([])).toBeUndefined()
  })
})

describe("todoProgress", () => {
  test("compte les faites sur le total retenu", () => {
    const list = [todo("a", "completed"), todo("b", "pending"), todo("c", "in_progress")]
    expect(todoProgress(list)).toEqual({ done: 1, total: 3 })
  })

  test("une tache abandonnee compte dans le total mais pas dans les faites", () => {
    const list = [todo("a", "completed"), todo("b", "cancelled")]
    expect(todoProgress(list)).toEqual({ done: 1, total: 2 })
  })

  test("liste vide : zero sur zero", () => {
    expect(todoProgress([])).toEqual({ done: 0, total: 0 })
  })
})

describe("isDone", () => {
  test("seule une tache faite est cochee", () => {
    expect(isDone(todo("a", "completed"))).toBe(true)
    expect(isDone(todo("a", "in_progress"))).toBe(false)
    expect(isDone(todo("a", "pending"))).toBe(false)
    // Abandonnee n'est pas faite : la cocher mentirait sur le travail accompli.
    expect(isDone(todo("a", "cancelled"))).toBe(false)
  })
})
