import { createResource, createSignal } from "solid-js"
import { nextGoal, type GoalDraft } from "../../../domain/goal"
import { readGoal, writeGoal } from "../../../transport/goal"
import { Icon } from "../../../ui/icons"
import { GoalSheet } from "./GoalSheet"

/**
 * `GoalControl` — le bouton du goal sur la ligne d'en-tête du fil, et la feuille qu'il ouvre.
 *
 * Pourquoi ici : le goal pilote le travail de l'agent, il doit être atteignable **sans quitter le
 * fil**. La ligne d'en-tête est le seul endroit de l'écran toujours visible — le haut du fil défile,
 * le compositeur est occupé par l'écriture.
 *
 * L'écriture passe par `PATCH /session/:id` (`transport/goal.ts`), la même route que la TUI
 * `/goal-edit` et l'outil `goal-contract` — mesuré le 2026-11-07. Aucun contournement : si la route
 * manquait, le composant devrait le dire, pas simuler un enregistrement local.
 */
export function GoalControl(props: {
  sessionId: string
  /**
   * Dans la barre de navigation unifiée (D-0012) : le bouton devient un **item** de la barre, avec le
   * libellé court `Goal`. Le nom accessible reste « Goal definition » — le mot seul ne dit pas qu'une
   * feuille s'ouvre.
   */
  nav?: boolean
}) {
  const [open, setOpen] = createSignal(false)
  const [saving, setSaving] = createSignal(false)
  const [failure, setFailure] = createSignal<string>()
  const [goal, { refetch }] = createResource(
    () => props.sessionId,
    (id) => readGoal(id),
  )

  const save = async (draft: GoalDraft) => {
    setSaving(true)
    setFailure()
    try {
      await writeGoal(props.sessionId, nextGoal(goal() ?? null, draft))
      setOpen(false)
      // On relit plutôt que de faire confiance à l'objet envoyé : le serveur incrémente et normalise.
      void refetch()
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      {/* Le libellé accompagne l'icône (demande du 2026-11-07) : seule, une icône de bouclier ne dit
          pas qu'elle ouvre un contrat d'objectif. `.thread-icon` est carré (24 × 24), donc le bouton
          prend sa propre classe, dimensionnée par son contenu. */}
      <button
        class="goal-trigger"
        classList={{ "thread-nav-item": props.nav === true }}
        type="button"
        aria-label="Goal definition"
        title={failure() ?? "Goal definition"}
        onClick={() => setOpen(true)}
      >
        <Icon name="shield" size={16} />
        <span>{props.nav ? "Goal" : "Goal definition"}</span>
      </button>

      <GoalSheet
        open={open()}
        base={goal() ?? null}
        saving={saving()}
        onClose={() => setOpen(false)}
        onSave={(draft) => void save(draft)}
      />
    </>
  )
}
