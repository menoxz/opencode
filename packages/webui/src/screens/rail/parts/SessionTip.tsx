import { formatAgo, type SessionEntry } from "../model"

/**
 * `SessionTip` — le contenu de l'infobulle d'une session.
 *
 * Ce qu'elle montre, et pourquoi ce n'est pas une répétition de la ligne : la ligne porte **ce qui
 * tient en une ligne** (titre tronqué, âge). L'infobulle porte **ce qui ne tient pas** — le titre
 * complet, l'âge en clair, l'état, et l'identifiant court qui sert à retrouver la session dans un
 * autre outil. Une infobulle qui répète la ligne ne rend service à personne.
 *
 * Rien de coloré : l'accent reste réservé à l'erreur (ADR-013) ; l'état « occupé » se dit par le mot.
 */
export function SessionTip(props: { session: SessionEntry; now: number }) {
  return (
    <div class="rail-tip">
      <p class="rail-tip-title">{props.session.title}</p>
      <dl class="rail-tip-facts">
        <dt>Updated</dt>
        <dd>{formatAgo(props.now, props.session.updatedAt)} ago</dd>
        <dt>Status</dt>
        <dd>{props.session.busy ? "In progress" : "Idle"}</dd>
        <dt>ID</dt>
        <dd class="rail-tip-id">{props.session.id}</dd>
      </dl>
    </div>
  )
}
