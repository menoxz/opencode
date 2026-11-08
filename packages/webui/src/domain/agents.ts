/**
 * L'arbre des agents — qui a délégué à qui, dans quel ordre.
 *
 * **Arbre et non DAG**, et c'est une lecture de la donnée, pas un choix esthétique : sur l'instance
 * mesurée le 2026-11-08, `GET /session?roots=false` a rendu 43 sous-sessions portant chacune **un seul**
 * `parentID`. Un graphe orienté acyclique servirait à représenter un nœud partagé par deux branches —
 * ce que le serveur ne produit pas. Dessiner un DAG promettrait une structure inexistante.
 *
 * Le prix d'un arbre est connu : beaucoup de sous-agents à la même profondeur font une liste plate, et
 * c'est exactement ce qu'il faut montrer — un parent, ses enfants, et combien chacun a coûté. La
 * profondeur reste faible (l'agent peut déléguer, donc deux ou trois niveaux).
 *
 * Ce fichier ne connaît ni Solid ni le DOM : il prend des sessions, rend des nœuds. C'est ce qui permet
 * de l'éprouver sans navigateur.
 */

/** Une session telle que le transport la rend, réduite à ce que l'arbre utilise. */
export type AgentSession = {
  id: string
  parentID: string
  agent?: string
  title?: string
  created?: number
}

export type AgentNode = {
  id: string
  /** Nom de l'agent (`qa`, `web-explorer`, …), `agent` si le serveur ne le donne pas. */
  agent: string
  /** Intitulé sans le suffixe technique du serveur (`(@qa subagent)`). */
  title: string
  created: number
  children: AgentNode[]
}

/**
 * Le titre tel qu'il se lit.
 *
 * Le serveur suffixe le titre de l'agent : « Verify restored data UI (@qa subagent) ». L'agent est déjà
 * écrit à côté, donc le suffixe répète l'information en ajoutant du bruit technique. On le retire, mais
 * on **garde** un titre vide vide : en inventer un ferait croire à une description que le serveur n'a
 * pas donnée.
 */
export function agentTitle(title: string | undefined): string {
  if (!title) return ""
  return title.replace(/\s*\(@[^)]*subagent\)\s*$/i, "").trim()
}

/** Les sessions enfants **directes** d'un parent, dans l'ordre de délégation. */
export function directChildren(sessions: readonly AgentSession[], parentID: string): AgentSession[] {
  return sessions
    .filter((session) => session.parentID === parentID)
    .slice()
    .sort((a, b) => (a.created ?? 0) - (b.created ?? 0))
}

/**
 * L'arbre complet sous `rootID`.
 *
 * Les sessions dont le parent est absent de la liste sont **ignorées** : elles appartiennent à un arbre
 * qu'on n'a pas chargé, et les accrocher à la racine inventerait une délégation. Un cycle (impossible
 * côté serveur, mais une liste peut être malformée) est rompu par l'ensemble des identifiants déjà
 * visités : une récursion infinie figerait l'écran, ce qui est pire qu'un nœud manquant.
 */
export function agentTree(rootID: string, sessions: readonly AgentSession[]): AgentNode[] {
  const seen = new Set<string>([rootID])

  const build = (parentID: string): AgentNode[] =>
    directChildren(sessions, parentID).flatMap((session) => {
      if (seen.has(session.id)) return []
      seen.add(session.id)
      return [
        {
          id: session.id,
          agent: session.agent ?? "agent",
          title: agentTitle(session.title),
          created: session.created ?? 0,
          children: build(session.id),
        },
      ]
    })

  return build(rootID)
}

/** Nombre de sous-agents, tous niveaux confondus. */
export function agentCount(nodes: readonly AgentNode[]): number {
  let total = 0
  for (const node of nodes) total += 1 + agentCount(node.children)
  return total
}

/** Les nœuds à plat, parents avant enfants — l'ordre de lecture d'un arbre déplié. */
export function flattenAgents(nodes: readonly AgentNode[], depth = 0): Array<AgentNode & { depth: number }> {
  const out: Array<AgentNode & { depth: number }> = []
  for (const node of nodes) {
    out.push({ ...node, depth })
    out.push(...flattenAgents(node.children, depth + 1))
  }
  return out
}

/**
 * Une durée lisible : `3s`, `1m 20s`, `12m`.
 *
 * Rendue vide pour une durée inconnue ou négative : un « 0s » mentirait sur un agent dont on ne sait
 * rien, et c'est précisément le cas d'une session dont le serveur n'a pas donné l'heure.
 */
export function agentDuration(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return ""
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`
}
