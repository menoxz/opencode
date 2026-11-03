import { FieldRow } from "./FieldRow"

/**
 * `ServerBlock` — l'adresse et les identifiants du serveur auquel parle cet onglet.
 *
 * Frontière : ce bloc ne vit que dans la page `general`, parce que c'est la seule qui porte autre
 * chose que des clés de configuration. Un souvenir d'identifiants change les en-têtes de **tous** les
 * appels, y compris le flux d'événements déjà ouvert — d'où le rechargement à l'enregistrement, qui
 * n'est pas un défaut mais la seule façon d'appliquer un en-tête à un client déjà bâti.
 */
export function ServerBlock(props: {
  address?: string
  username: string
  password: string
  stored: boolean
  onChange: (field: "username" | "password", value: string) => void
  onSave: () => void
  onForget: () => void
}) {
  return (
    <section class="settings-block">
      <h3 class="settings-block-title">Server</h3>

      <FieldRow label="Address" desc="the server this browser talks to">
        <span class="settings-readonly">{props.address ?? "same origin"}</span>
      </FieldRow>

      <FieldRow label="Username" desc="stored in this browser only">
        <input
          class="settings-input"
          type="text"
          autocomplete="username"
          value={props.username}
          onInput={(event) => props.onChange("username", event.currentTarget.value)}
        />
      </FieldRow>

      <FieldRow label="Password" desc="kept for this session, or remembered on request">
        <input
          class="settings-input"
          type="password"
          autocomplete="current-password"
          value={props.password}
          onInput={(event) => props.onChange("password", event.currentTarget.value)}
        />
      </FieldRow>

      {/* Une action destructive ne se propose pas au même poids qu'une action normale : `ghost`,
          et seulement quand il y a quelque chose à oublier. */}
      <FieldRow label="Remember" desc="reloads the page so the new headers apply">
        <button class="settings-save" onClick={() => props.onSave()}>
          Save &amp; reload
        </button>
        {props.stored ? (
          <button class="settings-ghost" onClick={() => props.onForget()}>
            Forget
          </button>
        ) : null}
      </FieldRow>
    </section>
  )
}
