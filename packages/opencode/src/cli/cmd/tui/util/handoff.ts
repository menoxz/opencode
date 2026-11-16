/**
 * Texte de reprise d'un travail dans une session neuve.
 *
 * Mesuré le 2026-11-16 sur deux sessions réelles : 1 166 et 2 374 parts (3,2 et 5,0 Mo) après
 * quelques heures ; l'assemblage du contexte sur ces volumes bloque le thread principal du harnais
 * (steps de 8 à 161 s, dont un `web-browser_take_screenshot` jamais rendu) et laisse des tours
 * inachevés (5 messages assistant restés ouverts, le plus ancien vieux de 5 h 30). Une reprise ne
 * transporte donc **pas** l'historique : elle transporte l'objectif, le dernier état, les fichiers
 * touchés, les outils du dernier step et les todos ouvertes.
 *
 * Fonction pure et bornée : tout est tronqué à `limit` caractères, donc la session neuve démarre
 * avec quelques kilo-octets de contexte au lieu de plusieurs mégaoctets.
 */

export type HandoffTool = {
  tool: string
  status: string
  output?: string
}

export type HandoffFile = {
  file?: string
  additions: number
  deletions: number
}

export type HandoffTodo = {
  content: string
  status: string
}

export type HandoffInput = {
  sourceID: string
  sourceTitle?: string
  directory?: string
  goal?: string
  lastUser?: string
  lastAssistant?: string
  tools?: HandoffTool[]
  files?: HandoffFile[]
  todos?: HandoffTodo[]
  /** Budget total du texte produit, en caractères. */
  limit?: number
}

const DEFAULT_LIMIT = 8_000
const USER_CHARS = 1_500
const ASSISTANT_CHARS = 3_000
const TOOL_OUTPUT_CHARS = 240
const MAX_TOOLS = 8
const MAX_FILES = 12
const MAX_TODOS = 12

function clip(value: string | undefined, max: number): string {
  if (!value) return ""
  const text = value.replace(/\r\n?/g, "\n").trim()
  if (text.length <= max) return text
  return `${text.slice(0, max).trimEnd()}\n…[tronqué]`
}

function section(title: string, body: string): string {
  const trimmed = body.trim()
  return trimmed ? `## ${title}\n${trimmed}` : ""
}

export function buildHandoff(input: HandoffInput): string {
  const limit = input.limit && input.limit > 0 ? input.limit : DEFAULT_LIMIT
  const origin = [`Session d'origine : ${input.sourceID}`]
  if (input.sourceTitle) origin.push(`Titre : « ${input.sourceTitle} »`)
  if (input.directory) origin.push(`Projet : ${input.directory}`)

  const tools = (input.tools ?? []).slice(0, MAX_TOOLS).map((tool) => {
    const rendered = tool.output ? ` — ${clip(tool.output, TOOL_OUTPUT_CHARS).replace(/\n/g, " ")}` : ""
    const state =
      tool.status === "completed"
        ? "terminé"
        : tool.status === "running" || tool.status === "pending"
          ? "interrompu (jamais rendu)"
          : tool.status
    return `- ${tool.tool} (${state})${rendered}`
  })

  const files = (input.files ?? [])
    .slice(0, MAX_FILES)
    .filter((file) => file.file)
    .map((file) => `- ${file.file} (+${file.additions}/-${file.deletions})`)

  const todos = (input.todos ?? [])
    .slice(0, MAX_TODOS)
    .map((todo) => `- [${todo.status === "completed" ? "x" : " "}] ${clip(todo.content, 160)}`)

  const blocks = [
    "# Reprise de session",
    origin.join("\n"),
    section("Objectif", clip(input.goal, 600)),
    section("Dernière demande de l'opérateur", clip(input.lastUser, USER_CHARS)),
    section("Dernier état du travail", clip(input.lastAssistant, ASSISTANT_CHARS)),
    section("Fichiers touchés au dernier tour", files.join("\n")),
    section("Outils du dernier step", tools.join("\n")),
    section("Todos ouvertes", todos.join("\n")),
    section(
      "Consigne",
      [
        "Tu reprends ce travail dans une session neuve, volontairement sans l'historique complet.",
        "Avant d'agir, vérifie l'état réel des fichiers (git status, lecture ciblée) : le dernier tour a pu être interrompu.",
        "Reprends au premier point non terminé, sans rejouer les étapes déjà faites.",
        "Si une information manque, redemande-la au lieu de la supposer.",
      ].join("\n"),
    ),
  ]

  const text = blocks.filter(Boolean).join("\n\n")
  if (text.length <= limit) return text
  return `${text.slice(0, limit).trimEnd()}\n…[reprise tronquée à ${limit} caractères]`
}
