/**
 * Plafond **absolu** d'un appel d'outil MCP : 10 minutes, réglable par `OPENCODE_MCP_TOOL_MAX_MS`.
 *
 * Le délai du SDK (`callTool(..., { timeout })`) est remis à zéro à chaque notification de
 * progression (`resetTimeoutOnProgress: true`). Un outil qui progresse sans jamais se terminer
 * n'avait donc aucune borne : mesuré le 2026-11-16, un `web-browser_click` bloqué a tenu 9 944 s
 * (2,7 h) et immobilisé le tour ; le cache fournisseur a expiré pendant l'attente et le step suivant
 * a repayé 190 000 tokens au prix plein. Le plafond laisse six fois la marge du plus lent appel
 * légitime mesuré (capture d'écran MCP à 126 s) tout en garantissant qu'un tour ne peut plus rester
 * figé indéfiniment.
 */
export const TOOL_CALL_CAP_MS = 10 * 60_000

export function toolCallCapMs(env: Record<string, string | undefined> = process.env): number {
  const raw = Number(env["OPENCODE_MCP_TOOL_MAX_MS"])
  return Number.isFinite(raw) && raw > 0 ? raw : TOOL_CALL_CAP_MS
}
