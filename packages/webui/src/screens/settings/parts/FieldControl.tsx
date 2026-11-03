import { Show } from "solid-js"
import type { Choice, SettingSpec } from "../../../settings"

/**
 * `FieldControl` — le contrôle d'un réglage, **décidé par sa déclaration**, pas par l'écran.
 *
 * Un réglage se déclare dans `src/settings.ts` avec un `kind`, et c'est tout : ajouter un réglage ne
 * demande aucune ligne ici. L'écran précédent rendait ces trois cas dans un composant de 138 lignes
 * qui portait aussi la recherche, les groupes et l'état d'enregistrement.
 *
 * Règle de la maison : quand l'ensemble des valeurs valides est connu du serveur, le contrôle est un
 * **choix**. Le `<select>` natif est employé faute de la primitive `ui/Select` (contrat des
 * composants §4) : c'est une dette déclarée, pas un choix de style.
 */
export function FieldControl(props: {
  spec: SettingSpec
  /** La valeur en cours de saisie. */
  draft: string
  /** La valeur enregistrée, quand elle diffère de la saisie. */
  current: string
  checked: boolean
  choices: Choice[]
  busy?: boolean
  onInput: (value: string) => void
  onCommit: (value: string) => void
}) {
  const pending = () => props.draft !== props.current

  return (
    <Show when={props.spec.kind !== "toggle"} fallback={
      <button
        class="settings-toggle"
        classList={{ on: props.checked }}
        role="switch"
        aria-checked={props.checked}
        aria-label={props.spec.label}
        disabled={props.busy}
        onClick={() => props.onCommit(props.checked ? "false" : "true")}
      >
        <span class="settings-toggle-mark" />
      </button>
    }>
      <Show
        when={props.spec.kind === "select"}
        fallback={
          <input
            class="settings-input"
            type="text"
            placeholder={props.spec.placeholder ?? ""}
            value={props.draft}
            onInput={(event) => props.onInput(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") props.onCommit(props.draft)
            }}
          />
        }
      >
        <select
          class="settings-select"
          value={props.draft}
          onChange={(event) => props.onCommit(event.currentTarget.value)}
        >
          <option value="">{props.spec.placeholder ?? "server default"}</option>
          {props.choices.map((choice) => (
            <option value={choice.value}>{choice.label}</option>
          ))}
        </select>
      </Show>

      {/* Le bouton n'existe que s'il y a quelque chose à écrire : une action toujours visible qui ne
          fait rien la moitié du temps est du bruit. */}
      <Show when={props.spec.kind === "text" && pending()}>
        <button class="settings-save" disabled={props.busy} onClick={() => props.onCommit(props.draft)}>
          {props.busy ? "…" : "Save"}
        </button>
      </Show>
    </Show>
  )
}
