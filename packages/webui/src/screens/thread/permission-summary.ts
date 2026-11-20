import type { PermissionRequest } from "../../domain/stream"
import { permissionLabel } from "./permission-identity"

/**
 * `permissionSummary` — une demande de permission rendue **en une phrase d'intention**.
 *
 * Pourquoi ce module : la carte, puis le tiroir, doivent dire *ce que l'agent demande de faire*.
 * Afficher `request.permission` donne `bash` ou `edit` — le nom technique tient lieu de question, et
 * l'utilisateur doit le traduire avant de décider. C'est exactement le moment où une permission
 * devient un clic à l'aveugle. La phrase nomme donc l'**action** (`permissionLabel`, par domaine) et
 * son **objet** (le premier motif).
 *
 * Deux formes seulement, et aucune ne peut coïncider avec le nom d'outil ni avec le JSON des
 * arguments : le libellé du domaine est une phrase anglaise (« Run a command »), et l'objet est un
 * motif lisible, jamais `{"command":"…"}`.
 *
 * Les motifs multiples tiennent en un compte : le premier est cité, le reste est résumé par
 * « and N more » — la liste complète vit dans le tiroir, pas dans la phrase.
 */
export function permissionSummary(request: PermissionRequest): string {
  const action = permissionLabel(request.permission)
  const patterns = request.patterns.map((pattern) => pattern.trim()).filter((pattern) => pattern.length > 0)
  if (patterns.length === 0) return action

  const [first, ...rest] = patterns
  if (rest.length === 0) return `${action}: ${first}`
  return `${action}: ${first} and ${rest.length} more`
}
