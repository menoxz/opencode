import { getJSON } from "./client"

/**
 * Les commandes du harnais, **réduites à ce qui se cherche**.
 *
 * `GET /command` rend 209 commandes, chacune avec son `template` complet — celui de `init` fait plusieurs
 * kilo-octets de consignes — et ses `hints`. Le déclencheur `/` n'a besoin que du nom et de la
 * description : la commande s'exécute **côté serveur** quand on envoie `/nom`, le gabarit n'a pas à
 * traverser le réseau une seconde fois.
 *
 * Le `source` est conservé : il distingue les commandes livrées (`command`) de celles du projet, et
 * c'est ce qui permet de les grouper sans les confondre.
 */
export type CommandView = { name: string; description: string; source: string }

/**
 * Le filtre du déclencheur `/`.
 *
 * Le nom d'abord, la description ensuite : taper `/comp` doit trouver `compact` avant une commande dont
 * la description mentionne « compaction ». L'ordre est stable et alphabétique, sinon la liste saute sous
 * le curseur à chaque frappe.
 */
export function commandMatches(commands: CommandView[], query: string): CommandView[] {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return commands
  const byName = commands.filter((command) => command.name.toLowerCase().includes(needle))
  const byDescription = commands.filter(
    (command) => !byName.includes(command) && command.description.toLowerCase().includes(needle),
  )
  return [...byName, ...byDescription]
}

export async function listCommands(signal?: AbortSignal): Promise<CommandView[]> {
  const raw = await getJSON<unknown>("/command", signal)
  if (!Array.isArray(raw)) return []

  const commands: CommandView[] = []
  for (const entry of raw as Array<{ name?: unknown; description?: unknown; source?: unknown }>) {
    if (typeof entry.name !== "string" || entry.name.length === 0) continue
    commands.push({
      name: entry.name,
      // Une commande sans description existe : on affiche son nom seul plutôt qu'un vide.
      description: typeof entry.description === "string" ? entry.description : "",
      source: typeof entry.source === "string" ? entry.source : "command",
    })
  }

  return commands.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Les commandes groupees par categorie, telles que le serveur les distingue.
 *
 * Mesure du 2026-11-04 sur GET /command : 209 entrees, source valant command (12) ou skill (197).
 * Il n existe PAS de source instruction : les AGENTS.md ne sont pas des commandes, donc une
 * categorie instructions serait une liste vide - un mensonge d interface.
 *
 * L ordre est stable et explicite : les commandes d abord (elles agissent sur le depot), les skills
 * ensuite (elles chargent une methode). A l interieur, l ordre alphabetique recu du serveur.
 */
export type CommandGroup = { kind: string; label: string; commands: CommandView[] }

export function commandGroups(commands: CommandView[]): CommandGroup[] {
  const labels: Record<string, string> = { command: "Commands", skill: "Skills" }
  const order = ["command", "skill"]
  const groups: CommandGroup[] = []

  for (const kind of order) {
    const bucket = commands.filter((command) => command.source === kind)
    if (bucket.length > 0) groups.push({ kind, label: labels[kind] ?? kind, commands: bucket })
  }

  // Une source inconnue - un plugin peut en ajouter une - ne disparait pas en silence.
  const unknown = commands.filter((command) => !order.includes(command.source))
  if (unknown.length > 0) groups.push({ kind: "other", label: "Other", commands: unknown })

  return groups
}
