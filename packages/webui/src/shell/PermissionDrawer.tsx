import { For, Show, createEffect, createSignal, onCleanup } from "solid-js"
import type { ChatState, PermissionRequest } from "../domain/stream"
import { replyPermission } from "../transport/interactions"
import { chatState, patchChat, subscribeChat } from "./live"
import { Button } from "../ui/button"
import { Drawer } from "../ui/drawer"
import { Icon } from "../ui/icons"
import { streamCopy } from "../screens/thread/model"
import { permissionIcon, permissionScope } from "../screens/thread/permission-identity"
import { permissionSummary } from "../screens/thread/permission-summary"

type Reply = "once" | "always" | "reject"

/**
 * `PermissionDrawer` — la décision de permission, **hors du fil**, dans un tiroir qui ne se ferme pas.
 *
 * Trois raisons, dans l'ordre de l'ADR-017 §H L3 :
 *  - une demande non résolue est un **blocage** : elle ne doit pas pouvoir être escamotée (`Échap`
 *    sans effet), sinon l'agent attend une réponse que l'écran ne montre plus ;
 *  - le fil redevient de la conversation : il ne porte plus de carte de décision, et la question
 *    reste visible même quand on lit un tour ancien ;
 *  - la demande s'affiche là où le regard est déjà — le bord droit, au-dessus de tout.
 *
 * **Pas de retrait optimiste** : la demande n'est retirée de l'état qu'**après** un `replyPermission`
 * réussi. Un bouton qui disparaît avant la confirmation transforme un échec réseau en « la décision a
 * été prise » ; ici un échec laisse le tiroir ouvert et affiche le message exact.
 *
 * Ce que le composant lit : la **première** permission en attente de la session. Résolue ailleurs (un
 * autre client, le TUI), elle sort de la liste et le tiroir se ferme ; plusieurs demandes s'enchaînent
 * dans l'ordre d'arrivée.
 */
export function PermissionDrawer(props: { sessionId?: string }) {
  const copy = streamCopy()
  const [state, setState] = createSignal<ChatState>()
  const [sending, setSending] = createSignal<Reply>()
  const [failure, setFailure] = createSignal<string>()

  createEffect(() => {
    const id = props.sessionId
    if (!id) {
      setState(undefined)
      return
    }
    setState(chatState(id))
    // Le flux et la résolution optimiste passent par le même chemin : une réponse venue d'ailleurs
    // retire la demande ici aussi, sans que ce composant ait à sonder le serveur.
    onCleanup(subscribeChat(id, (next) => setState(next)))
  })

  const request = (): PermissionRequest | undefined => state()?.permissions[0]

  // Un échec appartient à la demande qui l'a produit : une autre demande ne l'hérite pas.
  let shownId: string | undefined
  createEffect(() => {
    const id = request()?.id
    if (id === shownId) return
    shownId = id
    setFailure()
  })

  const answer = async (reply: Reply) => {
    const sessionId = props.sessionId
    const pending = request()
    if (!sessionId || !pending || sending()) return

    setSending(reply)
    setFailure()
    try {
      await replyPermission(pending.id, reply)
      patchChat(sessionId, (current) => ({
        ...current,
        permissions: current.permissions.filter((entry) => entry.id !== pending.id),
      }))
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSending()
    }
  }

  return (
    <Show when={request()}>
      {(pending) => (
        <Drawer
          open
          title={copy.permissionTitle}
          onClose={() => undefined}
          dismissable={false}
          footer={
            <>
              <Button disabled={sending() !== undefined} onClick={() => void answer("once")}>
                {copy.permissionOnce}
              </Button>
              <Button variant="quiet" disabled={sending() !== undefined} onClick={() => void answer("always")}>
                {copy.permissionAlways}
              </Button>
              <Button variant="quiet" disabled={sending() !== undefined} onClick={() => void answer("reject")}>
                Reject
              </Button>
            </>
          }
        >
          <div data-permission={pending().permission}>
            <div class="ui-drawer-meta">
              <Icon name={permissionIcon(pending().permission)} size={16} />
              <span>{permissionScope(pending().permission, pending().patterns.length)}</span>
            </div>

            <Show when={failure()}>
              <p class="ui-drawer-error" role="alert">
                {failure()}
              </p>
            </Show>

            <p class="ui-drawer-text">{permissionSummary(pending())}</p>

            <Show when={pending().patterns.length > 0}>
              <ul class="ui-drawer-list">
                <For each={pending().patterns.slice(0, 6)}>{(pattern) => <li>{pattern}</li>}</For>
              </ul>
            </Show>
          </div>
        </Drawer>
      )}
    </Show>
  )
}
