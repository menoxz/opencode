/**
 * Résolution d'une destination de message — **une seule règle**, partagée par l'outil `message` et
 * la route humaine (`POST /session/:id/mailbox`).
 *
 * Pourquoi : la route humaine prenait `to` pour un identifiant littéral, donc `to:"parent"` depuis
 * une session racine était stocké puis livré à un destinataire nommé « parent » (mesuré le
 * 2026-12-03 : 200 au lieu d'un refus). Une destination n'existe que si elle est le parent, un
 * enfant, ou un co-membre d'un groupe — jamais un mot-clé ni un identifiant arbitraire.
 */

export interface TargetGroup {
  id: string
  owner: string
  members: readonly string[]
}

export interface TargetInput {
  source: string
  target: string
  parentID?: string
  children: readonly string[]
  /** Groupes connus de la source, plus le groupe visé s'il est nommé directement. */
  groups: readonly TargetGroup[]
}

export interface Resolution {
  receivers: string[]
  group?: string
}

function isMember(group: TargetGroup, id: string): boolean {
  return group.owner === id || group.members.includes(id)
}

export function resolveMessageTarget(input: TargetInput): Resolution | undefined {
  const target = input.target.trim()
  if (!target) return undefined

  if (target.startsWith("grp_")) {
    const group = input.groups.find((candidate) => candidate.id === target)
    if (!group || !isMember(group, input.source)) return undefined
    const receivers = group.members.filter((member) => member !== input.source)
    return receivers.length > 0 ? { receivers, group: group.id } : undefined
  }

  if (target === "parent") {
    return input.parentID ? { receivers: [input.parentID] } : undefined
  }

  if (target === "children") {
    return input.children.length > 0 ? { receivers: [...input.children] } : undefined
  }

  if (target === input.source) return undefined
  const direct =
    input.parentID === target ||
    input.children.includes(target) ||
    input.groups.some((group) => isMember(group, input.source) && isMember(group, target))
  return direct ? { receivers: [target] } : undefined
}

export * as MessageTarget from "./message-target"
