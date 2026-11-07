import { For, Show, createResource } from "solid-js"
import { currentTodo, isDone, todoProgress } from "../../../domain/todo"
import { listTodos } from "../../../transport/todos"
import { Icon } from "../../../ui/icons"

/**
 * `TodoStrip` — la liste de tâches de la session, **au-dessus du compositeur**.
 *
 * Position : c'est là que l'utilisateur regarde quand il attend une réponse. Placée en haut du fil,
 * elle aurait défilé hors de vue dès que l'agent produit du texte — exactement au moment où savoir
 * « où en est-il ? » devient utile.
 *
 * Deux niveaux, et c'est la demande :
 *  - **replié**, une seule ligne : la tâche en cours (`currentTodo`) et l'avancement (`2/4`). Un bloc
 *    de dix tâches ne doit pas manger la place du fil ;
 *  - **déplié**, la liste entière avec sa case à cocher par tâche.
 *
 * La case est un `input[type=checkbox]` **désactivé** : son rôle est de montrer l'état, pas d'être
 * cliquée. L'utilisateur ne coche pas le travail de l'agent — le rendre actionnable promettrait une
 * écriture qui n'existe pas côté serveur (`GET /session/:id/todo` est en lecture seule).
 *
 * Le bloc disparaît quand la session n'a aucune tâche : un cadre vide au-dessus du champ de saisie
 * occuperait la place la plus regardée de l'écran pour ne rien dire.
 */
export function TodoStrip(props: { sessionId: string }) {
  const [todos] = createResource(
    () => props.sessionId,
    (id) => listTodos(id),
  )

  const items = () => todos() ?? []
  const progress = () => todoProgress(items())

  return (
    <Show when={items().length > 0}>
      <details class="todo-strip">
        <summary class="todo-head">
          <Icon name="list" size={16} />
          <span class="todo-current">{currentTodo(items())?.content ?? ""}</span>
          <span class="todo-count">
            {progress().done}/{progress().total}
          </span>
        </summary>

        <ul class="todo-list">
          <For each={items()}>
            {(todo) => (
              <li class="todo-item" data-status={todo.status}>
                <input class="todo-check" type="checkbox" checked={isDone(todo)} disabled />
                <span class="todo-text">{todo.content}</span>
              </li>
            )}
          </For>
        </ul>
      </details>
    </Show>
  )
}
