import { Mark } from "../../../ui/mark"
import { threadCopy } from "../model"

/**
 * `ThreadLoading` — l'attente pendant qu'une session froide se charge.
 *
 * **Ce qu'il remplace.** Un paragraphe gris « Loading the session… » posé en haut du corps : il ne se
 * distinguait pas d'une ligne de contenu déjà arrivée, ne disait pas que la page travaillait encore, et
 * laissait le regard sur un fil vide sans repère. Un chargement doit se lire **comme un état**, pas
 * comme une phrase (demande du 2026-11-07).
 *
 * **Ce qu'il montre.** La marque — le « O » carré du rail, pas une image inventée pour l'occasion — et
 * autour d'elle un anneau qui tourne. L'anneau est le seul mouvement : il dit « ça travaille » sans
 * barre de progression, sans pourcentage, sans temps estimé, donc sans rien promettre que le serveur
 * n'ait dit. Puis la note, en dernier, comme une légende.
 *
 * **Pourquoi l'anneau tourne et non la marque.** Un logo qui pivote se lit comme un logo cassé ; un
 * anneau qui tourne autour d'un logo immobile se lit comme une attente. La marque reste droite.
 *
 * **Ce qu'il tait.** Aucune animation ne survit à son état (ADR-013 §1) : le bloc n'existe que tant que
 * `ready()` est faux, il disparaît avec lui. Sous `prefers-reduced-motion`, l'anneau se fige en arc
 * partiel — l'attente reste visible, mais rien ne bouge.
 *
 * `role="status"` + `aria-live="polite"` : l'attente est annoncée une fois, sans interrompre la
 * lecture en cours. Le dessin est décoratif ; c'est la note qui porte le nom.
 */
export function ThreadLoading() {
  const copy = threadCopy()

  return (
    <div class="thread-loading" role="status" aria-live="polite">
      <span class="thread-loading-badge">
        <Mark size={28} />
        <svg class="thread-loading-ring" viewBox="0 0 64 64" aria-hidden="true">
          <circle class="thread-loading-arc" cx="32" cy="32" r="28" />
        </svg>
      </span>
      <span class="thread-loading-note">{copy.loadingSession}</span>
    </div>
  )
}
