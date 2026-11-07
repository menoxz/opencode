import { threadCopy } from "../model"

/**
 * `ThreadLoading` — l'attente pendant qu'une session froide se charge.
 *
 * **Ce qu'il remplace.** Un paragraphe gris « Loading the session… » posé en haut du corps : il ne se
 * distinguait pas d'une ligne de contenu déjà arrivée, ne disait pas que la page travaillait encore, et
 * laissait le regard sur un fil vide sans repère. Un chargement doit se lire **comme un état**, pas
 * comme une phrase (demande du 2026-11-07).
 *
 * **Ce qu'il montre.** La marque opencode — l'identité du produit, pas une décoration — puis un rail
 * qui balaie, puis la note. Rien d'autre : pas de pourcentage, pas de temps estimé, aucune donnée que
 * le serveur n'a pas donnée.
 *
 * **Ce qu'il tait.** Aucune animation ne survit à son état (ADR-013 §1) : le bloc n'existe que tant que
 * `ready()` est faux, il disparaît avec lui. Sous `prefers-reduced-motion`, tout est figé — le rail
 * reste plein, la marque garde son opacité de repos.
 *
 * `role="status"` + `aria-live="polite"` : l'attente est annoncée une fois, sans interrompre la
 * lecture en cours.
 */
export function ThreadLoading() {
  const copy = threadCopy()

  return (
    <div class="thread-loading" role="status" aria-live="polite">
      <img
        class="thread-loading-mark"
        src="/brand/opencode.svg"
        alt="opencode"
        width="101"
        height="18"
      />
      <span class="thread-loading-rail" aria-hidden="true">
        <span class="thread-loading-sweep" />
      </span>
      <span class="thread-loading-note">{copy.loadingSession}</span>
    </div>
  )
}
