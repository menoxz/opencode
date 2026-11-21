# Contexte — contrat de `revert` / `unrevert` et état d'interruption de la webui

- **Date**: 2026-11-20
- **Demandeur**: D-0003 · ADR-017 §H L4 (lignes 387-397) · mission `revert-api`
- **Périmètre lu**: `packages/opencode/src/session/revert.ts`, `packages/opencode/src/session/session.ts`,
  `packages/opencode/src/session/prompt.ts` (grep), `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts`,
  `.../handlers/session.ts`, `packages/sdk/js/src/v2/gen/{sdk,types}.gen.ts`,
  `packages/webui/src/transport/{session,client}.ts`, `packages/webui/src/domain/{stream,thread}.ts`,
  `packages/webui/src/screens/thread/{Thread.tsx,model.ts,sending.ts,parts/*}`.
- **État**: partiel (voir §7 — tests et services `Snapshot`/`SessionRunState` non lus, aucun test exécuté)

## 1. Tableau du contrat

| Action | Méthode | Chemin exact | Corps exact | Réponse exacte | Réf |
|---|---|---|---|---|---|
| `revert` | `POST` | `/session/{sessionID}/revert` | `{ messageID: string; partID?: string }` | `200` → `Session` (`"Updated session"`) · erreurs `400`/`404`/`409` | `groups/session.ts:103`, `:373`, `types.gen.ts:7487` |
| `unrevert` | `POST` | `/session/{sessionID}/unrevert` | aucun (`body?: never`) | `200` → `Session` (`"Updated session"`) · erreurs `400`/`404`/`409` | `groups/session.ts:104`, `:387`, `types.gen.ts:7528` |
| `abort` (contexte) | `POST` | `/session/{sessionID}/abort` | aucun | `200` → `Boolean` (`"Aborted session"`) · erreur `400` | `groups/session.ts:95`, `:257` |

- **F1** · Les deux chemins sont construits sur la même racine `${root}/:sessionID/...` · `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:103` · « revert: `${root}/:sessionID/revert`, »
- **F2** · Le corps de `revert` est le schéma d'entrée du service privé de `sessionID` · `.../groups/session.ts:77` · « export const RevertPayload = Schema.Struct(Struct.omit(SessionRevert.RevertInput.fields, ["sessionID"])) »
- **F3** · Le corps transmis est `{ messageID, partID? }` · `packages/sdk/js/src/v2/gen/types.gen.ts:7487` · « body?: { messageID: string / partID?: string } »
- **F4** · L'URL SDK confirme le chemin (pas de préfixe supplémentaire) · `packages/sdk/js/src/v2/gen/types.gen.ts:7498` · « url: "/session/{sessionID}/revert" »
- **F5** · `unrevert` n'a aucun corps · `packages/sdk/js/src/v2/gen/types.gen.ts:7528` · « body?: never »
- **F6** · Les deux requêtes acceptent `directory` et `workspace` en query · `.../types.gen.ts:7494` · « query?: { directory?: string / workspace?: string } »
- **F7** · La réponse `200` est la session mise à jour, pas un booléen · `.../groups/session.ts:377` · « success: described(Session.Info, "Updated session"), »
- **F8** · Les erreurs déclarées sont `BadRequest`, `NotFound`, `SessionBusyError` · `.../groups/session.ts:378` · « error: [HttpApiError.BadRequest, ApiNotFoundError, SessionBusyError], »
- **F9** · Le handler mappe l'erreur de service en `SessionBusyError` · `.../handlers/session.ts:419` · « return yield* SessionError.mapBusy(revertSvc.revert({ sessionID: ctx.params.sessionID, ...ctx.payload })) »
- **F10** · `unrevert` ne prend que `sessionID` au handler · `.../handlers/session.ts:424` · « return yield* SessionError.mapBusy(revertSvc.unrevert({ sessionID: ctx.params.sessionID })) »
- **F11** · `abort` répond un booléen, pas une session · `.../groups/session.ts:260` · « success: described(Schema.Boolean, "Aborted session"), »

## 2. Sémantique serveur

### 2.1 `revert` — deux chemins distincts, décidés à l'exécution

- **F12** · `revert` relit d'abord tous les messages de la session · `packages/opencode/src/session/revert.ts:71` · « const all = yield* sessions.messages({ sessionID: input.sessionID }).pipe(Effect.orDie) »
- **F13** · L'état « occupé » est lu depuis l'état d'exécution, pas depuis un drapeau · `revert.ts:79` · « const busy = yield* state.assertNotBusy(input.sessionID).pipe( »
- **F14** · Si `partID` est absent et que la cible est un prompt retirable, l'appel devient une **suppression** · `revert.ts:82` · « if (input.partID === undefined && PromptQueue.withdrawableUserID(all, input.messageID, busy)) { »
- **F15** · Cette suppression emporte tout message d'id supérieur ou égal à la cible · `revert.ts:57` · « const remove = input.all.filter((msg) => msg.info.id >= input.messageID) »
- **F16** · Elle émet un événement `Removed` par message supprimé · `revert.ts:59` · « yield* sync.run(MessageV2.Event.Removed, { sessionID: input.session.id, messageID: msg.info.id }) »
- **F17** · Ce chemin est explicitement une suppression, sans snapshot ni restauration de fichiers · `revert.ts:49` · « // anyway. Deletion, not revert: no snapshot, no file restore, and everything »
- **F18** · Hors ce cas, l'occupation est refusée strictement · `revert.ts:85` · « yield* state.assertNotBusy(input.sessionID) »

### 2.2 Ce que `revert` écrit — un marqueur, pas une suppression

- **F19** · La cible est marquée partie par partie, dans l'ordre du message · `revert.ts:100` · « if ((msg.info.id === input.messageID && !input.partID) || part.id === input.partID) { »
- **F20** · `partID` n'est conservé que si des parties `text`/`tool` subsistent avant la cible · `revert.ts:101` · « const partID = remaining.some((item) => ["text", "tool"].includes(item.type)) ? input.partID : undefined »
- **F21** · Sans `partID`, le message marqué recule jusqu'au dernier message utilisateur · `revert.ts:103` · « messageID: !partID && lastUser ? lastUser.id : msg.info.id, »
- **F22** · Une cible introuvable ne modifie rien et rend la session inchangée · `revert.ts:127` · « return session » (après le `log.warn("revert target not found"` de `:113`)
- **F23** · Un snapshot est pris s'il n'en existe pas déjà un ; sinon l'ancien est restauré avant · `revert.ts:130` · « rev.snapshot = session.revert?.snapshot ?? (yield* snap.track()) »
- **F24** · Les parties `patch` situées après la cible sont rejouées en arrière · `revert.ts:138` · « yield* snap.revert(patches) »
- **F25** · Le diff est calculé sur les messages d'id supérieur ou égal à la cible · `revert.ts:140` · « const range = all.filter((msg) => msg.info.id >= rev.messageID) »
- **F26** · Le diff est persisté sous `session_diff` puis publié sur le bus · `revert.ts:159` · « yield* storage.write(["session_diff", input.sessionID], diffs).pipe(Effect.ignore) » / `:160` · « yield* bus.publish(Session.Event.Diff, ...) »
- **F27** · Le marqueur est écrit par `setRevert` avec les totaux de diff · `revert.ts:161` · « yield* sessions.setRevert({ sessionID: input.sessionID, revert: rev, summary: summaryTotals }) »

**Conséquence vérifiable** : à l'appel de `revert`, aucun message n'est supprimé (F19–F27 n'écrivent que `revert`, `summary`, un fichier de diff et un événement). La purge est ailleurs.

### 2.3 `cleanup` — où les messages disparaissent réellement

- **F28** · `cleanup` est appelé par le service de prompt quand une session porte un `revert` · `packages/opencode/src/session/prompt.ts:902` · « if (session.revert) { » / `:903` · « yield* revert.cleanup(session) »
- **F29** · Il sort immédiatement si la session n'a pas de marqueur · `revert.ts:197` · « if (!session.revert) return »
- **F30** · Une cible disparue annule le marqueur **sans rien supprimer** · `revert.ts:207` · « if (!msgs.some((msg) => msg.info.id === messageID)) { » puis `:214` · « yield* sessions.clearRevert(sessionID) »
- **F31** · Les messages d'id strictement supérieur à la cible sont mis dans la liste à supprimer · `revert.ts:222` · « if (msg.info.id > messageID) { remove.push(msg) continue } »
- **F32** · Le message cible lui-même est supprimé s'il n'y a pas de `partID` · `revert.ts:226` · « if (session.revert.partID) { target = msg / continue } » puis `:230` · « remove.push(msg) »
- **F33** · Chaque suppression de message émet `MessageV2.Event.Removed` · `revert.ts:233` · « yield* sync.run(MessageV2.Event.Removed, { sessionID, messageID: msg.info.id }) »
- **F34** · Avec `partID`, les parties sont coupées **à partir de l'index** de la partie cible (inclus) · `revert.ts:242` · « const removeParts = target.parts.slice(idx) » / `:243` · « target.parts = target.parts.slice(0, idx) »
- **F35** · Chaque partie coupée émet `PartRemoved` · `revert.ts:245` · « yield* sync.run(MessageV2.Event.PartRemoved, { sessionID, messageID: target.info.id, partID: part.id }) »
- **F36** · `cleanup` efface le marqueur à la fin · `revert.ts:286` · « yield* sessions.clearRevert(sessionID) »

### 2.4 `unrevert` — restaure les fichiers, pas les messages

- **F37** · `unrevert` refuse une session occupée · `revert.ts:171` · « yield* state.assertNotBusy(input.sessionID) »
- **F38** · Sans marqueur actif, il rend la session inchangée · `revert.ts:173` · « if (!session.revert) { » puis `:175` · « return session »
- **F39** · Il restaure le snapshot de fichiers s'il existe · `revert.ts:184` · « yield* snap.restore(session.revert.snapshot) »
- **F40** · Sans snapshot, il journalise un avertissement et continue · `revert.ts:186` · « log.warn("unrevert has no snapshot to restore", { »
- **F41** · Puis il efface le marqueur et rend la session · `revert.ts:192` · « yield* sessions.clearRevert(input.sessionID) »
- **F42** · Le corps de `unrevert` (lignes 169-194) ne contient aucune création de message : il ne rappelle ni `updateMessage`, ni un ajout de partie · `revert.ts:169` à `:194` · la fonction n'appelle que `assertNotBusy`, `sessions.get`, `snap.restore`, `clearRevert`

**Conséquence vérifiable** : si `cleanup` a déjà purgé les messages, `unrevert` restaure les fichiers et efface le marqueur, mais ne remet pas les messages supprimés dans le fil (F41, F42).

### 2.5 Identifiants requis

- **F43** · Le schéma d'entrée exige `messageID` et rend `partID` optionnel · `packages/opencode/src/session/revert.ts:20` · « export const RevertInput = Schema.Struct({ sessionID, messageID: MessageID, partID: Schema.optional(PartID) }) »
- **F44** · Aucun autre identifiant n'est accepté par `revert` · `.../groups/session.ts:77` (F2) et `revert.ts:20` (F43)
- **F45** · `unrevert` n'exige que `sessionID` · `revert.ts:29` · « readonly unrevert: (input: { sessionID: SessionID }) => Effect.Effect<Session.Info, Session.BusyError> »

### 2.6 Forme du marqueur sur le fil (ce qui survit au rechargement)

- **F46** · `Session.Info` porte un champ `revert` optionnel · `packages/opencode/src/session/session.ts:234` · « revert: optionalOmitUndefined(Revert), »
- **F47** · Ce champ a exactement quatre sous-champs · `packages/opencode/src/session/session.ts:202` · « const Revert = Schema.Struct({ messageID, partID?, snapshot?, diff? }) »
- **F48** · `clearRevert` écrit `revert: null`, donc l'absence de reprise est un état explicite · `session.ts:816` · « yield* patch(sessionID, { time: { updated: Date.now() }, revert: null }) »
- **F49** · `setRevert` réécrit aussi le résumé et l'horodatage · `session.ts:812` · « yield* patch(input.sessionID, { summary: input.summary, time: { updated: Date.now() }, revert: input.revert }) »

## 3. SDK

- **F50** · Signature `revert` : quatre paramètres optionnels côté client · `packages/sdk/js/src/v2/gen/sdk.gen.ts:4219` · « sessionID: string / directory?: string / workspace?: string / messageID?: string / partID?: string »
- **F51** · `messageID` et `partID` partent en **body**, pas en query · `sdk.gen.ts:4236` · « { in: "body", key: "messageID" }, / { in: "body", key: "partID" }, »
- **F52** · La méthode générée s'appelle `revert` sur le client `Session` · `sdk.gen.ts:4218` · « public revert<ThrowOnError extends boolean = false>( »
- **F53** · Elle émet un `POST` sur `/session/{sessionID}/revert` · `sdk.gen.ts:4243` · « url: "/session/{sessionID}/revert", »
- **F54** · Signature `unrevert` : trois paramètres, aucun corps · `sdk.gen.ts:4259` · « public unrevert<ThrowOnError extends boolean = false>( »
- **F55** · Elle émet un `POST` sur `/session/{sessionID}/unrevert` · `sdk.gen.ts:4280` · « url: "/session/{sessionID}/unrevert", »
- **F56** · Types de réponse : `SessionRevertResponses` / `SessionUnrevertResponses`, tous deux `200: Session` · `types.gen.ts:7518` · « export type SessionRevertResponses = { » / `:7522` · « 200: Session »
- **F57** · Types d'erreur : `400`, `404`, `409` · `types.gen.ts:7501` · « export type SessionRevertErrors = { » / `:7513` · « 409: SessionBusyError »
- **F58** · JSDoc SDK de `revert` · `sdk.gen.ts:4216` · « Revert a specific message in a session, undoing its effects and restoring the previous state. »
- **F59** · JSDoc SDK de `unrevert` · `sdk.gen.ts:4257` · « Restore all previously reverted messages in a session. »
- **F60** · **Contradiction constatée** : le SDK déclare `messageID?: string` optionnel (`sdk.gen.ts:4223`) alors que le schéma serveur le déclare requis (`revert.ts:22`) ; un appel sans `messageID` compile côté client et échoue en `400` côté serveur (F8).

## 4. État webui

- **F61** · `abortSession` est défini dans le transport et appelle `POST /session/{id}/abort` · `packages/webui/src/transport/session.ts:213` · « export async function abortSession(sessionId: string, signal?: AbortSignal): Promise<void> { »
- **F62** · Le corps envoyé est un objet vide · `transport/session.ts:214` · « await postJSON<unknown>(`/session/${encodeURIComponent(sessionId)}/abort`, {}, signal) »
- **F63** · Un seul appelant dans tout `packages/webui/src` : l'intention `stop()` de l'écran · `screens/thread/sending.ts:40` · « void abortSession(options.sessionId).catch((cause: unknown) => options.fail(`Could not stop — ${reason(cause)}`)) »
- **F64** · `stop()` ne touche à aucun état local : il n'écrit ni statut, ni message, ni `error` · `screens/thread/sending.ts:39` · « stop(): void { » (corps = `:39`–`:41`, une seule instruction)
- **F65** · `ChatState` n'a ni champ `revert`, ni champ `aborted`, ni champ `interrupted` · `packages/webui/src/domain/stream.ts:183` · « export type ChatState = { sessionId, order, messages, status: ChatStatus, retry?, connected, permissions, questions } »
- **F66** · Le statut local est `ChatStatus`, initialisé à `idle` · `domain/stream.ts:200` · « status: "idle", » (dans `emptyChatState`, `:195`)
- **F67** · `retry` est le seul champ de reprise, et il vient du serveur · `domain/stream.ts:188` · « /** Message de la reprise automatique du serveur (`status.type === "retry"`). */ »
- **F68** · Côté serveur, une interruption écrit `error` avec `aborted: true` et date la fin · `packages/opencode/src/session/prompt.ts:2204` · « msg.error ??= MessageV2.fromError(new DOMException("Aborted", "AbortError"), { providerID: msg.providerID, aborted: true, }) »
- **F69** · Cette écriture a lieu à l'interruption du processeur, et seulement si le message n'est pas déjà terminé · `prompt.ts:2202` · « const finalizeInterruptedAssistant = Effect.gen(function* () { » / `:2203` · « if (msg.time.completed) return »
- **F70** · La fin est horodatée puis persistée · `prompt.ts:2208` · « msg.time.completed = Date.now() » / `:2209` · « yield* sessions.updateMessage(msg) »
- **F71** · Au rechargement, `listStreamMessages` reprojette `info.error` dans `StreamMessage.error` · `packages/webui/src/transport/session.ts:149` · « // Relevé du 2026-11-11 : un message assistant en échec arrive avec `parts: []` et » / `:151` · « error: streamError(message.info?.error), »
- **F72** · `time.completed` est également reprojeté · `transport/session.ts:162` · « completed: typeof message.info?.time?.completed === "number" ? message.info.time.completed : undefined, »
- **F73** · Un libellé « Stopped » existe dans le modèle de l'écran · `packages/webui/src/screens/thread/model.ts:111` · « stopped: "Stopped", » (champ déclaré `:77` · « stopped: string »)
- **F74** · Le test d'écran mocke `abortSession` mais n'observe que son appel · `screens/thread/thread-ui.test.tsx:23` · « abortSession: vi.fn(() => Promise.resolve()), »

**Reconnaissance d'une interruption après rechargement** : le seul marqueur stable établi est **`SessionMessage.info.error` avec `aborted: true`** (F68), reprojeté côté webui en `StreamMessage.error` (F71), accompagné de `time.completed` renseigné (F70, F72). `ChatState` ne porte aucun champ dédié (F65) et `stop()` n'écrit rien localement (F64). Le marqueur de reprise `Session.info.revert` (F46, F47) est un champ **distinct**, propre à `revert`, et absent de `ChatState` (F65).

## 5. Structure du fil

- **F75** · Le type d'un tour s'appelle `ThreadTurn` — **aucun type `TurnView` n'existe** · `packages/webui/src/domain/thread.ts:28` · « export type ThreadTurn = { »
- **F76** · Sa clé est l'identifiant du message serveur · `domain/thread.ts:225` · « out.push({ » / `:226` · « id: message.id, »
- **F77** · Un tour porte `role`, `text`, `entries`, `at`, `done`, `streaming` · `domain/thread.ts:29` · « id: string / role: "user" | "assistant" / text: string / entries: TurnEntry[] / at: number / done: boolean / streaming: boolean »
- **F78** · `done` se déduit de la datation serveur, seule source admise pour le pied de tour · `domain/thread.ts:49` · « Le tour est **terminé**, au sens du serveur : il a daté sa fin (`info.time.completed`). »
- **F79** · `entries` est une liste ordonnée de trois formes · `domain/thread.ts:79` · « export type TurnEntry = / | { kind: "reasoning"; block: ReasoningBlock } / | { kind: "step"; step: StepView } / | { kind: "text"; text: string } »
- **F80** · Une étape porte le `messageID` serveur qui la contient, en plus de son propre id · `domain/thread.ts:14` · « export type StepView = StepPart & { elapsedMs?: number / messageID?: string } »
- **F81** · La projection qui produit les tours est `threadTurns(messages, now)` · `domain/thread.ts:125` · « export function threadTurns(messages: readonly StreamMessage[], now = Date.now()): ThreadTurn[] { »
- **F82** · L'écran ne monte qu'une tranche de tours : deux espaceurs remplacent les tours non rendus · `screens/thread/parts/TurnWindow.tsx:8` · « `TurnWindow` — ne monte que les tours qui touchent la zone visible. »
- **F83** · `TurnWindow` reçoit la liste complète et le conteneur défilant · `TurnWindow.tsx:24` · « export function TurnWindow(props: { turns: readonly ThreadTurn[]; now?: () => number; sessionRunning?: boolean; body: () => HTMLElement | undefined }) »
- **F84** · Le rendu des tours est délégué à `TurnList` · `TurnWindow.tsx:5` · « import { TurnList } from "./TurnList" »
- **F85** · Le pied de tour reçoit trois valeurs et rien d'autre · `screens/thread/parts/TurnFoot.tsx:26` · « export function TurnFoot(props: { text: string; label: string; at: number }) »

**Où monter une frontière après le dernier tour** : `TurnWindow` reçoit la liste ordonnée complète (F83) et délègue à `TurnList` (F84) ; les identifiants manipulables sont `ThreadTurn.id` = `message.id` (F76) et `StepView.messageID` (F80). **Marquer une ligne « reverted » sans la supprimer** exigerait un champ sur `ThreadTurn`/`TurnEntry` : aucun n'existe aujourd'hui (F77, F79) — `ThreadTurn` ne porte que `done`/`streaming` comme états, tous deux dérivés du serveur (F78).

## 6. Absences vérifiées

| # | Ce qui est absent | Recherche | Résultat |
|---|---|---|---|
| A1 | Toute consommation de `revert`/`unrevert` par la webui | `grep -n "revert\|unrevert"` dans `packages/webui/src` (récursif) | **0 fichier** — « No files found ». L'affirmation de l'ADR (« 0 ») est confirmée |
| A2 | Un marqueur d'interruption nommé dans la webui | `grep -n "abortSession\|abort\|interrupt\|stopped"` dans `packages/webui/src` | **19 occurrences**, aucune ne concerne `revert` : `sending.ts:1,40` (appel), `session.ts:213,214` (définition), `thread-ui.test.tsx:23` (mock), `model.ts:77,111` (libellé « Stopped »), le reste = `AbortSignal`/`controller.abort()` du transport et des feuilles (`app.tsx:49,54`, `client.ts:71`, `AccessSheet.tsx:62,70,73,84`, `permission-config.ts:208`, `access-model.ts:113`) |
| A3 | Un champ `revert`/`aborted` dans l'état de chat | lecture de `ChatState` · `domain/stream.ts:183`–`:193` | aucun des deux ; seuls `status`, `retry`, `connected` |
| A4 | Un chemin de code qui réinsère des messages dans `unrevert` | lecture de `revert.ts:169`–`:194` | aucune création de message ; uniquement `assertNotBusy`, `get`, `snap.restore`, `clearRevert` |
| A5 | Une écriture d'état local dans `stop()` | lecture de `screens/thread/sending.ts:39`–`:41` | une seule instruction : `abortSession(...).catch(...)` |
| A6 | Un type `TurnView` | `grep -n "TurnView"` dans `packages/webui/src` | 0 occurrence (le type est `ThreadTurn`) |

Comptes bruts (périmètre, motif, résultat) :
- `grep "revert"` dans `packages/opencode/src` (`*.ts`) → **124 occurrences** (100 affichées), réparties sur `session/revert.ts`, `session/session.ts`, `session/prompt.ts`, `server/routes/.../session.ts`, `config/config.ts`, `tool/task.ts`.
- `grep "abort"` dans `.../groups/session.ts` → **3 occurrences** (`:95` chemin, `:257` endpoint, `:264` identifiant).
- `grep "abort\|Abort"` dans `packages/opencode/src/session/prompt.ts` → **14 occurrences**, dont `:2204` (écriture de `aborted: true`) et `:1045` (`Cause.hasInterruptsOnly`).

## 7. Limites du relevé

- **L1** · `SessionRunState.assertNotBusy` n'a pas été lu : la définition exacte de « occupé » (et donc la frontière entre retrait de prompt et `revert` classique) n'est pas établie.
- **L2** · `Snapshot.track` / `restore` / `revert` / `diff` n'ont pas été lus : la portée exacte de la restauration de fichiers (quels fichiers, quel instantané) reste non vérifiée.
- **L3** · `streamError` (projection de `info.error` vers `StreamMessage.error`) n'a pas été lu : je ne sais pas si le drapeau `aborted: true` **survit** à cette projection, ni sous quel nom il apparaît côté webui. C'est le champ incertain n°1 pour la reconnaissance d'une interruption.
- **L4** · `SessionMessage.info.error` n'a pas été lu dans `message-v2.ts` : la forme sérialisée exacte (`data.aborted` vs `name: "AbortError"`) n'est pas citée.
- **L5** · `packages/webui/src/transport/session.test.ts` n'a pas été lu (le périmètre de la mission le demandait) : je ne peux pas dire ce que les tests existants couvrent sur `abort`/historique.
- **L6** · `TurnList.tsx` et `parts/Turn.tsx` n'ont pas été lus au-delà de leur existence : le point d'insertion exact d'une frontière visuelle entre deux tours n'est pas localisé.
- **L7** · Aucun test n'a été exécuté : l'environnement de cette session n'autorise que `git log|show|diff|status` pour les commandes, tout le reste passe par les outils de lecture. Les faits ci-dessus sont des lectures de source, pas des mesures d'exécution.
- **L8** · Le comportement de `revert` vis-à-vis du champ `summary` et de `session_diff` n'a été lu que jusqu'à `revert.ts:166` ; l'exploitation en aval (TUI, compaction) n'est pas vérifiée.

---

**contrat complet : non** — le contrat HTTP, la sémantique de `revert`/`unrevert`/`cleanup` et les signatures SDK sont établis ; restent non établis la définition de « occupé » (L1), la portée du snapshot (L2) et surtout la **forme sérialisée du marqueur d'interruption après projection** (L3, L4).

**Champs incertains** : `info.error.data.aborted` (survit-il à `streamError` ?) · `info.error.name === "AbortError"` · `ChatStatus` après un `abort` serveur (aucune écriture locale, l'état vient-il uniquement du flux SSE ?) · comportement de `revert` quand `partID` désigne une partie non `text`/`tool` (`revert.ts:101`).
