import { Show, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { MENU_GAP, Menu, type MenuItem } from "../../../ui/menu"
import { Tooltip } from "../../../ui/Tooltip"
import { SESSION_RANGES, type SessionRange } from "../model"

/**
 * `RangeMenu` — la fenêtre temporelle des sessions, sur la **ligne « Workspaces »**.
 *
 * **Pourquoi ici et pas sur chaque dossier** (demande du 2026-11-08) : le filtre est global — il
 * s'applique à toutes les sessions — donc sa commande appartient au titre de la zone, pas au menu
 * d'une ligne qu'elle dépasse. Posé sur un dossier, il laissait croire à un filtre par dossier et
 * obligeait à ouvrir un menu de ligne pour changer une portée qui concerne tout le rail.
 *
 * **Pourquoi une icône et pas un libellé.** L'en-tête fait 280 px et porte déjà trois commandes : un
 * texte « Past two weeks » n'y tient pas. L'horloge dit « temps », et le libellé exact vit dans
 * l'infobulle et dans le nom accessible, où il ne coûte pas de place.
 *
 * La fenêtre en vigueur porte une coche : quatre entrées sans marque ne disent pas laquelle est
 * active, et rien n'indique comment revenir à « All time ».
 */
export function RangeMenu(props: {
  range: SessionRange
  onRange: (value: SessionRange) => void
}) {
  const [anchor, setAnchor] = createSignal<{ top: number; left: number }>()
  let trigger: HTMLButtonElement | undefined

  const current = () => SESSION_RANGES.find((option) => option.value === props.range)?.label ?? "All time"

  const items = (): MenuItem[] =>
    SESSION_RANGES.map((option) => ({
      icon: "clock",
      label: option.value === props.range ? `${option.label} ✓` : option.label,
      onSelect: () => {
        props.onRange(option.value)
        setAnchor(undefined)
      },
    }))

  /** Le panneau s'ouvre **sous** le bouton, aligné à son bord gauche : c'est la place libre sous l'en-tête. */
  const place = () => {
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    setAnchor({ top: rect.bottom + MENU_GAP, left: rect.left })
  }

  return (
    <>
      <Tooltip label={`Time window: ${current()}`} side="bottom">
        <button
          ref={trigger}
          class="rail-icon-button"
          type="button"
          aria-label={`Time window: ${current()}`}
          aria-haspopup="menu"
          aria-expanded={anchor() ? "true" : "false"}
          onClick={place}
        >
          <Icon name="clock" />
        </button>
      </Tooltip>

      <Show when={anchor()}>
        {(at) => (
          <Menu
            label="Time window"
            anchor={at()}
            trigger={trigger}
            items={items()}
            onClose={() => setAnchor(undefined)}
          />
        )}
      </Show>
    </>
  )
}
