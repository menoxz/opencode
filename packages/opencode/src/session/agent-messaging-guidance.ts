/**
 * Consigne système : la messagerie de groupe existe.
 *
 * Les descriptions d'outils ne suffisent pas — un agent ne lit que les outils qu'on lui présente et
 * n'en déduit pas qu'un groupe est le bon véhicule pour une information partagée. Cette phrase est
 * injectée dans le segment système **stable** (donc mise en cache avec le préfixe) uniquement quand
 * le drapeau `OPENCODE_EXPERIMENTAL_AGENT_MESSAGING` est actif.
 */
export const AGENT_MESSAGING_GUIDANCE = [
  "Agent groups exist: the `message` tool creates one with `action: group_create` (members default to your direct children),",
  "adjusts it with `group_add`/`group_remove`, and `to: <grp_id>` reaches every member except you; `message_read` drains your own inbox.",
  "Prefer a group when several subagents must hear the same finding once, instead of repeating the same message to each of them.",
].join("\n")
