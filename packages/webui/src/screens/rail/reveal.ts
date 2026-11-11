import { createEffect } from "solid-js"
import { isCollapsed, type ProjectGroup } from "./model"

/**
 * Ouvre le dossier qui reçoit une session **neuve**.
 *
 * « Scope to `<dossier>` » crée la session et insère sa ligne dans l'état du rail ; si le dossier est
 * replié, cette ligne reste invisible et le geste paraît sans effet — mesuré sur la page réelle le
 * 2026-11-11, où seule l'horloge du dossier passait à « now ».
 *
 * Deux raisons de tenir cette règle ici plutôt que dans `Rail.tsx` : le rail est au plafond de 250
 * lignes (contrat de structure, `structure.test.ts`), et la règle se vérifie alors sans monter tout
 * l'écran.
 *
 * La mémoire porte sur les identifiants **déjà vus**, pas sur un drapeau « création » : le rail n'a pas
 * à connaître l'origine de la ligne, et la comparaison est la même quelle que soit la source (geste,
 * flux, autre onglet). Le premier état prêt amorce cette mémoire sans rien ouvrir — sinon chaque
 * chargement déplierait les dossiers que l'utilisateur a fermés.
 */
export function createRevealNewSessions(config: {
  groups: () => ProjectGroup[]
  /** Faux tant que la liste n'est pas chargée : un état vide n'est pas un état de référence. */
  ready: () => boolean
  activeProjectId: () => string | undefined
  open: () => string[]
  closed: () => string[]
  apply: (next: { open: string[]; closed: string[] }) => void
}): void {
  let seen = new Set<string>()
  let primed = false

  createEffect(() => {
    const groups = config.groups()
    if (!config.ready()) return

    const ids = groups.flatMap((group) => group.sessions.map((session) => session.id))
    if (!primed) {
      primed = true
      seen = new Set(ids)
      return
    }

    const fresh = groups.find((group) => group.sessions.some((session) => !seen.has(session.id)))
    seen = new Set(ids)
    if (!fresh) return
    if (!isCollapsed(fresh, config.activeProjectId(), config.open(), config.closed())) return

    const open = [...config.open().filter((entry) => entry !== fresh.id), fresh.id]
    const closed = config.closed().filter((entry) => entry !== fresh.id)
    config.apply({ open, closed })
  })
}
