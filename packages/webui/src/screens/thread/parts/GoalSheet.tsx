import { For, Show, createEffect, createSignal, on } from "solid-js"
import { canSave, draftFrom, type Goal, type GoalDeliverable, type GoalDraft } from "../../../domain/goal"
import { Sheet } from "../../../ui/sheet"

/**
 * `GoalSheet` — l'édition du goal, dans la feuille du contrat (`ui/sheet.tsx` : en-tête, corps, pied).
 *
 * Trois parties, et chacune a une raison d'être séparée :
 *  - **en-tête** : le titre de la feuille dit ce qu'on édite (« Goal »), et la version courante ;
 *  - **corps** : l'objectif (un champ long), les critères de done et le hors-périmètre, chacun en
 *    liste éditable. Une liste plutôt qu'un champ « une ligne par critère » : on ajoute et on retire
 *    une ligne **sans** inventer un séparateur, et un critère peut donc contenir une virgule ;
 *  - **pied** : `Cancel` / `Save`, avec `Save` désactivé tant que l'objectif est vide.
 *
 * Le brouillon est **local** : tant qu'on n'a pas enregistré, l'état du serveur n'est pas touché. Un
 * formulaire qui écrit à chaque frappe rendrait le contrat instable pendant la saisie, alors que
 * c'est lui qui pilote le travail de l'agent.
 */
export function GoalSheet(props: {
  open: boolean
  base: Goal | null
  saving: boolean
  onClose: () => void
  onSave: (draft: GoalDraft) => void
}) {
  const [draft, setDraft] = createSignal<GoalDraft>(draftFrom(props.base))

  // À chaque ouverture, on repart de l'état réel : un brouillon abandonné ne doit pas resurgir.
  createEffect(
    on(
      () => props.open,
      (open) => {
        if (open) setDraft(draftFrom(props.base))
      },
    ),
  )

  const patch = (next: Partial<GoalDraft>) => setDraft((current) => ({ ...current, ...next }))

  const list = (key: "dod" | "outOfScope") => ({
    values: () => draft()[key],
    set: (values: string[]) => patch({ [key]: values } as Partial<GoalDraft>),
  })

  const deliveries: GoalDeliverable[] = ["answer", "audit", "plan", "implementation"]

  return (
    <Sheet
      open={props.open}
      title={props.base ? `Goal · v${props.base.version}` : "Goal"}
      onClose={props.onClose}
      size="md"
      footer={
        <div class="goal-foot">
          <button class="goal-button" type="button" onClick={() => props.onClose()}>
            Cancel
          </button>
          <button
            class="goal-button is-primary"
            type="button"
            disabled={!canSave(draft()) || props.saving}
            onClick={() => props.onSave(draft())}
          >
            {props.saving ? "Saving…" : "Save"}
          </button>
        </div>
      }
    >
      <div class="goal-form">
        <label class="goal-label" for="goal-objective">
          Objective
        </label>
        <textarea
          id="goal-objective"
          class="goal-input"
          rows="3"
          value={draft().goal}
          onInput={(event) => patch({ goal: event.currentTarget.value })}
        />

        <GoalList label="Definition of done" list={list("dod")} placeholder="What must be true when done" />
        <GoalList label="Out of scope" list={list("outOfScope")} placeholder="What this mission does not cover" />

        <label class="goal-label" for="goal-deliverable">
          Deliverable
        </label>
        <select
          id="goal-deliverable"
          class="goal-input"
          value={draft().deliverable ?? ""}
          onChange={(event) =>
            patch({ deliverable: (event.currentTarget.value || undefined) as GoalDraft["deliverable"] })
          }
        >
          <option value="">Not specified</option>
          <For each={deliveries}>{(value) => <option value={value}>{value}</option>}</For>
        </select>
      </div>
    </Sheet>
  )
}

/** Une liste éditable : une ligne par entrée, plus une ligne vide pour ajouter. */
function GoalList(props: {
  label: string
  list: { values: () => string[]; set: (values: string[]) => void }
  placeholder: string
}) {
  const update = (index: number, value: string) => {
    const next = [...props.list.values()]
    next[index] = value
    props.list.set(next)
  }
  const remove = (index: number) =>
    props.list.set(props.list.values().filter((_, position) => position !== index))

  return (
    <div class="goal-group">
      <span class="goal-label">{props.label}</span>
      <For each={props.list.values()}>
        {(value, index) => (
          <div class="goal-row">
            <input
              class="goal-input"
              value={value}
              placeholder={props.placeholder}
              onInput={(event) => update(index(), event.currentTarget.value)}
            />
            <button
              class="goal-remove"
              type="button"
              aria-label="Remove"
              onClick={() => remove(index())}
            >
              ×
            </button>
          </div>
        )}
      </For>
      <button class="goal-add" type="button" onClick={() => props.list.set([...props.list.values(), ""])}>
        + Add
      </button>
      <Show when={props.list.values().length === 0}>
        <p class="goal-hint">{props.placeholder} — none yet.</p>
      </Show>
    </div>
  )
}
