import type { PermissionAction, PermissionRule } from "./permission-config"

/**
 * Une règle ramenée à ce qu'elle dit : l'action qui s'applique à toute cible non nommée — le joker
 * `*` — et les motifs nommés.
 *
 * Les deux formes sont mesurées sur le même serveur : `GET /config` rend `bash: "ask"` pour un outil
 * écrit depuis cette feuille, et `bash: { "*": "allow", "git push*": "ask", … }` quand la règle vient
 * d'un fichier. Le schéma normalise le raccourci en `{ "*": action }` (`config/permission.ts:45-46`) ;
 * comparer les formes brutes ferait donc échouer une écriture pourtant gardée, et laisserait une
 * ligne de la feuille sans valeur alors qu'elle en a une.
 */
export interface NormalizedRule {
  /** L'action des cibles non nommées. Absente quand la table n'a pas de `*`. */
  star?: PermissionAction
  /** Les motifs nommés, `*` exclu : leur ordre de fichier n'entre pas dans la comparaison. */
  patterns: Record<string, PermissionAction>
}

export function normalizeRule(rule: PermissionRule | undefined): NormalizedRule {
  if (typeof rule === "string") return { star: rule, patterns: {} }
  if (rule === undefined) return { patterns: {} }
  const patterns: Record<string, PermissionAction> = {}
  let star: PermissionAction | undefined
  for (const [target, action] of Object.entries(rule)) {
    if (target === "*") star = action
    else patterns[target] = action
  }
  return star === undefined ? { patterns } : { star, patterns }
}

/** Deux règles disent la même chose quand leur joker et leurs motifs coïncident. */
export function sameRule(a: PermissionRule | undefined, b: PermissionRule | undefined): boolean {
  const left = normalizeRule(a)
  const right = normalizeRule(b)
  if (left.star !== right.star) return false
  const targets = Object.keys(left.patterns)
  if (targets.length !== Object.keys(right.patterns).length) return false
  return targets.every((target) => left.patterns[target] === right.patterns[target])
}
