# Contexte — Qualités UX agentiques de la webui : présent, partiel, absent

- **Date** : 2026-11-20
- **Demandeur** : D-0001 · mission `webui-agentic-ux-gap`
- **Périmètre lu** : `packages/webui/src/domain/*`, `packages/webui/src/transport/*`,
  `packages/webui/src/screens/thread/*` (+ `parts/*`), `packages/webui/src/ui/composer/*`,
  `packages/webui/src/shell/live.ts` (extraits), `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts`,
  `packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts` (grep),
  `packages/opencode/src/session/{status,message-v2}.ts` (grep), `packages/opencode/src/config/permission.ts`,
  `packages/sdk/js/src/v2/gen/{sdk,types}.gen.ts` (extraits).
- **État du dépôt** : `git status --porcelain -- packages/webui` → aucune sortie (arbre propre).
- **État** : partiel

## Tableau de synthèse

| # | Dimension | Verdict | Preuve principale |
|---|---|---|---|
| 1 | Cycle de vie outils et plan | `partiel` | `packages/webui/src/screens/thread/parts/StepLine.tsx:91` |
| 2 | Divulgation progressive / condensation | `partiel` | `packages/webui/src/screens/thread/parts/StepLine.tsx:57` |
| 3 | Aperçu d'intention / approbation de plan | `partiel` | `packages/webui/src/screens/thread/parts/PermissionCard.tsx:51` |
| 4 | Périmètre d'accès et consentement | `partiel` | `packages/webui/src/screens/thread/parts/PermissionCard.tsx:57` |
| 5 | Cadran d'autonomie | `absent` | `packages/webui/src/ui/composer/VariantPicker.tsx:41` |
| 6 | Interruption, annulation, reprise | `partiel` | `packages/webui/src/screens/thread/Thread.tsx:148` |
| 7 | Journal d'audit et undo | `partiel` | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:103` |
| 8 | Langage et ton | `partiel` | `packages/webui/src/screens/thread/model.ts:106` |
| 9 | Architecture de surface | `partiel` | `packages/webui/src/screens/thread/parts/TraceList.tsx:8` |

---

## 1. Cycle de vie des outils et du plan

### Ce qui existe

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F1 | Un appel d'outil est un type dédié portant `callID`, `tool`, `state`, entrée, sortie, bornes | `packages/webui/src/domain/stream.ts:34` | « callID: string » |
| F2 | Les bornes réelles de l'appel sont projetées | `packages/webui/src/domain/stream.ts:56` | « startedAt?: number » / « endedAt?: number » (:57) |
| F3 | Quatre états d'appel sont nommés à l'écran | `packages/webui/src/screens/thread/model.ts:96` | « pending: "queued", running: "running", executed: "done", failed: "failed" » (:96-101) |
| F4 | L'état est rendu par un mot, pas par une couleur | `packages/webui/src/screens/thread/parts/StepLine.tsx:91` | « <span class="step-state">{copy.stepState[props.step.state]}</span> » |
| F5 | Entrée et sortie sont deux blocs distincts, au dépliage | `packages/webui/src/screens/thread/parts/StepLine.tsx:100` | « {copy.input} · {props.step.tool} » |
| F6 | L'échec est visible sans déplier | `packages/webui/src/screens/thread/parts/StepLine.tsx:88` | « <span class="step-failure">{failure()}</span> » |
| F7 | La durée d'une étape en cours s'actualise à l'horloge | `packages/webui/src/screens/thread/parts/StepLine.tsx:50` | « if (step.state === "running" && step.startedAt !== undefined && props.now) » |
| F8 | Un indicateur d'activité est monté pendant l'appel | `packages/webui/src/screens/thread/parts/StepLine.tsx:63` | « <Show when={props.step.state === "running" \|\| props.step.state === "pending"}> » |
| F9 | Le raisonnement est un type distinct, avec ses bornes | `packages/webui/src/domain/stream.ts:75` | « export type ReasoningPart = { » |
| F10 | La ligne de raisonnement affiche état + durée + taille | `packages/webui/src/screens/thread/parts/ReasoningLine.tsx:62` | « {running() ? copy.reasoningThinking : copy.reasoningThought} » |
| F11 | Le plan de la session est lu et affiché (une ligne + avancement, dépliable) | `packages/webui/src/screens/thread/parts/TodoStrip.tsx:38` | « <Icon name="list" size={16} /> » / « {progress().done}/{progress().total} » (:40-42) |
| F12 | Le plan est en lecture seule côté écran | `packages/webui/src/screens/thread/parts/TodoStrip.tsx:49` | « <input class="todo-check" type="checkbox" checked={isDone(todo)} disabled /> » |

### Ce qui manque

| # | Ce qui manque | Recherche | Résultat |
|---|---|---|---|
| A1 | Aucun événement de plan n'entre dans l'état du fil : l'union `StreamEvent` n'a pas de cas `todo` | lecture `packages/webui/src/domain/stream.ts:211-223` (union complète) | 0 cas `todo`/`plan` dans les 13 variantes |
| A2 | Le plan n'est lu qu'une fois par `sessionId` (pas de rafraîchissement sur événement) | `packages/webui/src/transport/todos.ts:32` | « `GET /session/${sessionId}/todo` » — seule route du fichier |
| A3 | Pas de création/édition de plan depuis l'écran | `packages/webui/src/screens/thread/parts/TodoStrip.tsx:18-20` | « le rendre actionnable promettrait une écriture qui n'existe pas côté serveur » |

### Capacité serveur/SDK

- Route plan : `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:87` — « todo: `${root}/:sessionID/todo` ».
- Événement plan déclaré côté serveur/SDK : `packages/sdk/js/src/v2/gen/types.gen.ts:2944` — « export type EventTodoUpdated = { ».
- Événements de partie de message : `packages/sdk/js/src/v2/gen/types.gen.ts:2875` — « type: "message.part.delta" » ; `packages/opencode/src/session/message-v2.ts:721` — « type: "message.part.updated", ».

---

## 2. Divulgation progressive et condensation

### Ce qui existe

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F13 | Chaque étape est une ligne compacte, détails dans un `<details>` | `packages/webui/src/screens/thread/parts/StepLine.tsx:57` | « <details class="step" classList={{ [`is-${props.step.state}`]: true }}> » |
| F14 | Trois niveaux déclarés : primaire au repos, secondaire au dépliage, échec toujours visible | `packages/webui/src/screens/thread/parts/StepLine.tsx:22` | « **primaire, au repos** : `[icône de famille] [verbe] [objet] [métrique du domaine] [état] [durée]` » |
| F15 | Le raisonnement est fermé par défaut et son texte n'est pas monté au repos | `packages/webui/src/screens/thread/parts/ReasoningLine.tsx:35` | « const [open, setOpen] = createSignal(false) » |
| F16 | Le texte du raisonnement n'est monté que si ouvert | `packages/webui/src/screens/thread/parts/ReasoningLine.tsx:70` | « <Show when={open()}> » |
| F17 | Les messages de compaction sont repliés et annoncés par leur volume | `packages/webui/src/screens/thread/parts/Turn.tsx:57` | « <span class="turn-fold-label">Context summarized</span> » |
| F18 | Le plan est replié en une ligne (tâche courante + avancement) | `packages/webui/src/screens/thread/parts/TodoStrip.tsx:37` | « <summary class="todo-head"> » |
| F19 | L'historique long est fenêtré (espaceurs, pas de rendu total) | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:181` | « <div class="turn-gap" style={{ height: `${window().before}px` }} aria-hidden="true" /> » |
| F20 | La phase en cours est visible : aperçu de l'étape qui tourne | `packages/webui/src/screens/thread/model.ts:162` | « export function runningPreview(entries: readonly TurnEntry[]): string \| undefined { » |
| F21 | Un tour terminé reçoit un nom dérivé des verbes dominants | `packages/webui/src/screens/thread/model.ts:187` | « export function turnLabel(entries: readonly TurnEntry[]): string \| undefined { » |

### Ce qui manque

| # | Ce qui manque | Recherche | Résultat |
|---|---|---|---|
| A4 | Aucun regroupement d'événements répétitifs : les entrées sont rendues à plat | `packages/webui/src/screens/thread/parts/Turn.tsx:16-18` | « Aucun tri, aucun regroupement : ce qu'on lit est ce qui s'est passé. » |
| A5 | Pas de « N appels identiques » / pliage par série : `TraceList` mappe une entrée → une ligne | `packages/webui/src/screens/thread/parts/TraceList.tsx:53-61` | un seul `Switch` à trois branches (`step`, `reasoning`, `text`) |
| A6 | Le repli de fin de tour ne couvre pas le processus complet (seule la compaction est pliée) | `packages/webui/src/screens/thread/parts/Turn.tsx:51` | condition « if (view().compaction) » — seul cas de pli global |

### Capacité serveur/SDK

- Le flux fournit l'identité stable de chaque partie pour un regroupement éventuel :
  `packages/sdk/js/src/v2/gen/types.gen.ts:2879` — « partID: string ».
- Rafale SSE groupée par frame côté client : `packages/webui/src/transport/events.ts:46-50` — « Le regroupement par trame est le correctif de fluidité du 2026-11-08. »

---

## 3. Aperçu d'intention / approbation de plan avant une action significative

### Ce qui existe

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F22 | Une demande de permission expose les motifs concrets avant l'action | `packages/webui/src/screens/thread/parts/PermissionCard.tsx:51` | « <Show when={props.request.patterns.length > 0}> » |
| F23 | La portée est résumée en clair (nombre d'unités du domaine) | `packages/webui/src/screens/thread/parts/PermissionCard.tsx:44` | « {permissionScope(props.request.permission, props.request.patterns.length)} » |
| F24 | La question posée est traduite du nom technique vers une action lisible | `packages/webui/src/screens/thread/permission-identity.ts:31` | « bash: { icon: "terminal", label: "Run a command", unit: "command" }, » |
| F25 | Les domaines `plan_enter`/`plan_exit` sont des permissions reconnues | `packages/webui/src/screens/thread/permission-identity.ts:39` | « plan_enter: { icon: "list", label: "Switch to plan mode", unit: "step" }, » |
| F26 | La demande apparaît dans le flux, après le dernier tour | `packages/webui/src/screens/thread/Thread.tsx:197` | « <For each={state().permissions}> » |

### Ce qui manque

| # | Ce qui manque | Recherche | Résultat |
|---|---|---|---|
| A7 | Aucune UI d'**approbation de plan** (valider un plan avant exécution) | `grep -rn "\bApprove\b\|approve\(" packages/webui/src` | 1 occurrence, `permission-identity.ts:41` (« Approve a workflow tool » — permission d'outil, pas de plan) |
| A8 | Aucun aperçu de l'effet d'une écriture avant exécution (pas de diff prévisionnel) | `grep -rn "preview" packages/webui/src` | occurrences dans `step-meta.ts:16-17` uniquement — « `preview` est le **début du contenu**, pas un booléen » |
| A9 | Aucun mode « montrer l'intention puis attendre » distinct de la permission par outil | union `StreamEvent` (`domain/stream.ts:211-223`) | 0 variante d'intention/plan |

### Capacité serveur/SDK

- Permissions : `packages/opencode/src/permission/index.ts:75` — « Asked: BusEvent.define("permission.asked", Request), ».
- Réponse : `packages/sdk/js/src/v2/gen/types.gen.ts:2897` — « reply: "once" \| "always" \| "reject" ».
- Règles par outil configurables côté serveur : `packages/opencode/src/config/permission.ts:26-35` — « todowrite: Schema.optional(Action), question: Schema.optional(Action), … ».

---

## 4. Périmètre d'accès et consentement

### Ce qui existe

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F27 | Trois réponses seulement, dans un ordre déclaré (fréquent → large → refus) | `packages/webui/src/screens/thread/parts/PermissionCard.tsx:10-12` | « elles sont affichées **dans cet ordre** : le geste le plus fréquent d'abord, le plus large ensuite, le refus en dernier » |
| F28 | Libellés exacts des trois boutons | `packages/webui/src/screens/thread/model.ts:114-117` | « permissionOnce: "Allow once", permissionAlways: "Always allow", permissionReject: "Deny" » |
| F29 | L'état « envoi en cours » désactive les trois boutons | `packages/webui/src/screens/thread/parts/PermissionCard.tsx:61` | « disabled={sending() !== undefined} » |
| F30 | Les motifs affichés sont bornés à 6 | `packages/webui/src/screens/thread/parts/PermissionCard.tsx:53` | « <For each={props.request.patterns.slice(0, 6)}> » |
| F31 | Le nom technique reste disponible pour le diagnostic, hors du texte | `packages/webui/src/screens/thread/parts/PermissionCard.tsx:39` | « data-permission={props.request.permission} » |
| F32 | Permission et question sont deux familles, deux routes, deux cartes | `packages/webui/src/transport/interactions.ts:12-15` | « \| permissions en attente \| `GET /permission` \| — \| » |
| F33 | Une permission en attente avant l'ouverture de la page est lue au montage | `packages/webui/src/transport/interactions.ts:18-19` | « Un agent déjà bloqué sur une permission n'apparaîtrait donc jamais à l'écran sans cette lecture. » |

### Ce qui manque

| # | Ce qui manque | Recherche | Résultat |
|---|---|---|---|
| A10 | Aucun écran de réglage des outils/autorisations | `grep -rn "Settings\|settings" packages/webui/src --include=*.tsx` | 5 occurrences : icône (`ui/icons.tsx:56,82,155`), commentaire (`ui/sheet.tsx:7`), commentaire (`shell/ServerSheet.tsx:11`) — aucun écran |
| A11 | Aucune écriture de config de permission depuis la webui | `grep -n "permission" packages/webui/src/transport/config.ts` | 0 occurrence |
| A12 | Aucun réglage de portée « à partir de maintenant » au-delà de `always` (pas de règle par motif éditable) | `packages/webui/src/screens/thread/parts/PermissionCard.tsx:57-82` | trois `<button>` fixes, aucun champ de règle |

### Capacité serveur/SDK

- Liste et réponse : `packages/sdk/js/src/v2/gen/sdk.gen.ts:3069` — « url: "/permission", » ; `:3105` — « url: "/permission/{requestID}/reply", ».
- Règles par outil + joker : `packages/opencode/src/config/permission.ts:36` — « [Schema.Record(Schema.String, Rule)], » ; identifiant public : `:56` — « ).annotate({ identifier: "PermissionConfig" }), ».
- Champ de config exposé au client : `packages/sdk/js/src/v2/gen/types.gen.ts:1084` — « permission?: PermissionConfig ».

---

## 5. Cadran d'autonomie

### Ce qui existe

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F34 | Le seul réglage gradué offert est l'effort de raisonnement, par modèle | `packages/webui/src/ui/composer/VariantPicker.tsx:41` | « aria-label="Reasoning effort" » |
| F35 | Le choix de l'agent est offert (neuf agents exposés côté serveur) | `packages/webui/src/ui/composer/AgentPicker.tsx:14` | « La recherche existe parce que le serveur en expose **neuf** » |
| F36 | Un envoi peut « entrer » dans le tour en cours (steer) au lieu d'attendre | `packages/webui/src/ui/composer/Composer.tsx:118` | « Entrée **met en file** pendant une exécution (`PromptQueue`), `Alt+S` **steer** dans le tour en » |

### Ce qui manque

| # | Ce qui manque | Recherche | Résultat |
|---|---|---|---|
| A13 | Aucun niveau d'autonomie modulable (supervisé/normal/auto) | `grep -rn "autonom\|autonomy\|supervised\|approvalMode" packages/webui/src` | 10 occurrences, toutes : effort de raisonnement (`transport/session.ts:199`, `Composer.tsx:23`, `VariantPicker`), ou nom d'agent de test (`defaults.test.ts:19` « agent("autonome", "all", ...) »), ou liste d'agents (`AgentPicker.tsx:14`) |
| A14 | Aucun lien entre un niveau d'autonomie et la réversibilité ou le rayon d'impact d'une action | `grep -rn "reversib\|impact\|blast\|radius" packages/webui/src` | 0 occurrence |
| A15 | Aucune notion de « ce coup-ci seulement / à partir de maintenant » hors la permission par outil | `packages/webui/src/screens/thread/model.ts:114-117` | trois libellés fixes, aucun cadran |

### Capacité serveur/SDK

- La granularité disponible côté serveur est par outil, pas par niveau :
  `packages/opencode/src/config/permission.ts:20-35` (glob, grep, list, bash, task, external_directory, todowrite, question, webfetch, websearch, repo_clone, repo_overview, lsp, doom_loop, skill).
- Aucune route « niveau d'autonomie » dans les chemins de session :
  `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:85-108` (24 chemins listés, aucun `autonomy`).

---

## 6. Interruption, annulation, reprise

### Ce qui existe

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F37 | Arrêt explicite de la session, avec message d'échec dédié | `packages/webui/src/screens/thread/Thread.tsx:148-149` | « const stop = () => { void abortSession(props.sessionId).catch(… `Could not stop — ` …) » |
| F38 | L'arrêt est câblé au compositeur | `packages/webui/src/screens/thread/Thread.tsx:238` | « onStop={stop} » |
| F39 | Libellés d'arrêt visibles | `packages/webui/src/screens/thread/model.ts:110-111` | « stop: "Stop", stopped: "Stopped", » |
| F40 | Statut de session à trois états, dont la reprise automatique du serveur | `packages/webui/src/domain/stream.ts:160` | « export type ChatStatus = "idle" \| "busy" \| "retry" » |
| F41 | Le message de reprise du serveur est transporté jusqu'à l'en-tête | `packages/webui/src/domain/stream.ts:188-189` | « Message de la reprise automatique du serveur (`status.type === "retry"`). » |
| F42 | « Retrying… » est rendu quand le statut est `retry` | `packages/webui/src/screens/thread/parts/ThreadHead.tsx:71-75` | « <Show when={props.status === "retry"}> … {live.retrying} » |
| F43 | La reconnexion est déléguée à `EventSource` (retente seul) | `packages/webui/src/transport/events.ts:8-9` | « **`EventSource`, natif.** Il reconnecte seul (3 s) » |
| F44 | Une erreur de flux ne ferme pas la source | `packages/webui/src/transport/events.ts:131-133` | « on **garde** la source ouverte — la fermer ici couperait la reprise automatique » |
| F45 | Un rechargement manuel du fil est offert | `packages/webui/src/screens/thread/Thread.tsx:165-168` | « onRefresh={() => { void listStreamMessages(props.sessionId).then(… hydrateChat …) » |

### Ce qui manque

| # | Ce qui manque | Recherche | Résultat |
|---|---|---|---|
| A16 | L'état de connexion n'est jamais rendu : le mot annoncé par le commentaire n'existe dans aucun rendu | `grep -rn "Reconnecting\|reconnecting" packages/webui/src/screens/thread` | 2 occurrences : `ThreadHead.tsx:13` (**commentaire**) et `runtime.test.ts:45` |
| A17 | Le champ `connected` de l'état n'est lu par aucun composant d'écran | `grep -rn "\.connected\|connected:\|onConnection" packages/webui/src` | 24 occurrences, toutes en `domain/`, `transport/`, `shell/live.ts:57-59` et tests — aucune sous `screens/` |
| A18 | Pas d'arrêt d'un seul appel d'outil : le seul abandon est celui de la session entière, aucun par `callID` | `grep -n "abort" packages/webui/src/transport/session.ts` | 3 occurrences, toutes sur la même route : `session.ts:213` « export async function abortSession(sessionId: string, signal?: AbortSignal): Promise<void> { » → `:214` « `POST /session/${…}`/abort` » |
| A19 | Pas de reprise d'un tour interrompu (aucun geste « reprendre ») | `grep -rn "resume\|Resume\|Retry\|retry" packages/webui/src --include=*.ts*` | 33 occurrences, aucune n'est une reprise de tour : `Retry` = rechargement du rail (`screens/rail/parts/NavStates.tsx:46`), `Retrying…` = reprise **automatique serveur** (`model.ts:109`), `retry` = statut (`stream.ts:160`) |

### Capacité serveur/SDK

- Route d'arrêt : `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:95` — « abort: `${root}/:sessionID/abort` ».
- Handler : `packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts:295` — « const abort = Effect.fn("SessionHttpApi.abort")(function* (ctx: { params: { sessionID: SessionID } }) ».
- SDK : `packages/sdk/js/src/v2/gen/sdk.gen.ts:3891` — « url: "/session/{sessionID}/abort" ».
- Événements d'état : `packages/opencode/src/session/status.ts:36` — « "session.status", » ; `:44` — « "session.idle", ».
- Événement d'erreur : `packages/sdk/js/src/v2/gen/types.gen.ts:2910-2912` — « export type EventSessionError = { … type: "session.error" ».

---

## 7. Journal d'audit et undo

### Ce qui existe

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F46 | Chaque appel d'outil garde un identifiant stable dans l'état projeté | `packages/webui/src/domain/stream.ts:347` | « callID: text(part.callID) ?? id, » |
| F47 | Messages et parties portent des identifiants dans le flux | `packages/webui/src/domain/stream.ts:214-216` | « { type: "part"; sessionID: string; messageID: string; part: ThreadPart } » |
| F48 | Les identifiants persistés servent de clés de rendu stables | `packages/webui/src/screens/thread/parts/TraceList.tsx:25-26` | « if (entry.kind === "step") return `step:${entry.step.id}` » |
| F49 | L'historique complet est relisible depuis le serveur | `packages/webui/src/transport/session.ts:9` | « `GET /session/{id}/message` rend `[{ info: { id, role, time }, parts: [...] }]` » |

### Ce qui manque

| # | Ce qui manque | Recherche | Résultat |
|---|---|---|---|
| A20 | Aucune UI de revert/undo de conversation ou de fichiers | `grep -rn "revert\|unrevert" packages/webui/src` | **0 occurrence** (aucun fichier) |
| A21 | Aucun identifiant visible à l'écran (ni attribut DOM, ni texte) | `grep -rn "data-call\|data-part-id\|data-message-id\|dataset\.call" packages/webui/src/screens --include=*.tsx` | **0 fichier** |
| A22 | Aucun journal d'audit consultable (pas d'écran, pas de route consommée) | `grep -rn "audit\|Audit\|journal" packages/webui/src` | 17 occurrences, aucune n'est un écran : `trailing` (CSS/DOM), titres de tests (`agents.test.ts:20` « Audit (@qa subagent) »), `goal.ts:18` (livrable « audit ») |
| A23 | Aucune consommation de `session.diff`, alors que l'événement existe | `grep -rn "session.diff" packages/webui/src` | 0 occurrence |

### Capacité serveur/SDK

- Revert : `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:103` — « revert: `${root}/:sessionID/revert` » ; `:104` — « unrevert: `${root}/:sessionID/unrevert` ».
- Handlers : `packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts:414` — « const revert = Effect.fn("SessionHttpApi.revert") » ; `:422` — « const unrevert = Effect.fn("SessionHttpApi.unrevert") ».
- SDK : `packages/sdk/js/src/v2/gen/sdk.gen.ts:4218` — « public revert » ; `:4259` — « public unrevert » ; description : `:4257` — « Restore all previously reverted messages in a session. »
- Champ de session : `packages/sdk/js/src/v2/gen/types.gen.ts:837` — « revert?: { ».
- Diff par session : `packages/sdk/js/src/v2/gen/types.gen.ts:2901-2903` — « export type EventSessionDiff = { … type: "session.diff" ».

---

## 8. Langage et ton

### Ce qui existe

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F50 | Le vocabulaire interne du harnais est interdit à l'écran, et la copie est centralisée | `packages/webui/src/screens/thread/model.ts:3` | « c'est ici qu'un test peut refuser le retour du vocabulaire interne à l'écran (`busy`, `part`, `token`…) » |
| F51 | Le raisonnement est nommé « thinking » / « thought », jamais « AI » | `packages/webui/src/screens/thread/model.ts:106-107` | « reasoningThinking: "thinking", reasoningThought: "thought", » |
| F52 | Un tour sans outil est nommé « thinks » | `packages/webui/src/screens/thread/model.ts:197` | « return calls > 0 ? "thinks" : undefined » |
| F53 | Les agents sont désignés par leur rôle, l'utilisateur n'est pas nommé « user » à l'écran | `packages/webui/src/screens/thread/model.ts:112-113` | « agent: "Agent", agentDefault: "Default agent", » |
| F54 | La question de l'agent est une phrase d'action, pas un statut | `packages/webui/src/screens/thread/model.ts:118` | « questionTitle: "The agent is asking", » |
| F55 | Les verbes d'action des outils sont dérivés (pas de nom technique) | `packages/webui/src/screens/thread/step-identity.ts:93` | « task: "delegates", » |

### Ce qui manque

| # | Ce qui manque | Recherche | Résultat |
|---|---|---|---|
| A24 | « thinking » est une affirmation de cognition affichée telle quelle pendant le stream | `packages/webui/src/screens/thread/parts/ReasoningLine.tsx:63` | `{running() ? copy.reasoningThinking : copy.reasoningThought}` — pas de reformulation en « working » / verbe |
| A25 | Aucune formulation « propose / suggests / will do » pour annoncer une action avant de la faire | `grep -rn "propose\|suggest\|will " packages/webui/src/screens/thread/model.ts` | 0 occurrence dans la copie |
| A26 | Aucun mot ne nomme l'utilisateur comme initiateur : son bloc est identifié par un attribut DOM et un fond, pas par un libellé | lecture intégrale de `packages/webui/src/screens/thread/parts/TurnUser.tsx` (35 lignes) → 0 occurrence de « You » / « you asked » | identité technique : `TurnUser.tsx:25` « <article class="turn is-user" data-role="user"> » ; pied commun : `:32` « <TurnFoot text={props.text} label={threadCopy().copyPrompt} at={props.at} /> » |

### Capacité serveur/SDK

- Rien à citer ici : la copie est entièrement locale (`model.ts`), aucun champ serveur ne porte ces libellés.
  Preuve négative : `grep -rn "synthetic" packages/webui/src/domain/stream.ts:65` — les libellés serveur ne sont pas des chaînes d'UI.

---

## 9. Architecture de surface

### Ce qui existe

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F56 | Une seule colonne de conversation, entrées rendues dans l'ordre du serveur | `packages/webui/src/screens/thread/parts/TraceList.tsx:8` | « Les entrées d'un tour, rendues **à plat et dans l'ordre du serveur** (règle du 2026-11-08). » |
| F57 | Le processus (outils, raisonnement) est replié ligne par ligne | `packages/webui/src/screens/thread/parts/Turn.tsx:20-21` | « Le raisonnement reste **fermé par défaut** : c'est un brouillon, il double la longueur du tour » |
| F58 | Un pied de tour distingue la réponse de l'exécution | `packages/webui/src/screens/thread/parts/Turn.tsx:88-89` | « <Show when={view().done && !(props.last === true && props.sessionRunning === true)}> … <TurnFoot » |
| F59 | Le plan (espace de tâche) est hors du fil, au-dessus du compositeur | `packages/webui/src/screens/thread/parts/TodoStrip.tsx:7-11` | « **au-dessus du compositeur** … Placée en haut du fil, elle aurait défilé hors de vue » |
| F60 | Les sous-agents ont un panneau séparé, monté hors du corps défilant | `packages/webui/src/screens/thread/Thread.tsx:221` | « <AgentsPanel state={subagents} /> » |

### Ce qui manque

| # | Ce qui manque | Recherche | Résultat |
|---|---|---|---|
| A27 | Aucune séparation processus/résultat au niveau du tour : tout est à plat dans le même flux | `packages/webui/src/screens/thread/parts/Turn.tsx:11-14` | « il n'y a plus de bloc de trajectoire à déplier … Raisonnements, outils et textes bruts sont affichés dans l'ordre où ils arrivent » |
| A28 | Aucun repli automatique du processus à la fin d'un tour (le pli global n'existe que pour la compaction) | `packages/webui/src/screens/thread/parts/Turn.tsx:51` | « if (view().compaction) { » — unique cas |
| A29 | Aucun espace de tâche distinct de la conversation (pas d'onglet, pas de panneau « task ») | `grep -rn "task space\|workspace panel\|taskPanel" packages/webui/src` | 0 occurrence |

### Capacité serveur/SDK

- Les sous-agents sont des sessions enfants adressables : `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:86` — « children: `${root}/:sessionID/children` ».
- Fork de session (surface alternative possible côté serveur) : `:94` — « fork: `${root}/:sessionID/fork` ».
- Diff par session : `:88` — « diff: `${root}/:sessionID/diff` » (non consommé par la webui, cf. A23).

---

## Capacités serveur/SDK (récapitulatif)

| Capacité | Présente côté serveur/SDK | Consommée par la webui | Preuve |
|---|---|---|---|
| Arrêt de session | oui | oui | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:95` · `packages/webui/src/transport/session.ts:3` (import `abortSession`) |
| Reprise après erreur du tour | oui (`retry`) | partielle (texte seul) | `packages/opencode/src/session/status.ts:36` · `packages/webui/src/screens/thread/parts/ThreadHead.tsx:71` |
| Permissions en attente + réponse | oui | oui | `groups/session.ts:105` · `packages/webui/src/transport/interactions.ts:24-38` |
| Revert / unrevert | oui | **non** | `groups/session.ts:103-104` · `grep revert packages/webui/src` → 0 |
| Plan / todo | oui (lecture) | oui (lecture) | `groups/session.ts:87` · `packages/webui/src/transport/todos.ts:32` |
| Diff de session | oui | **non** | `groups/session.ts:88` · `grep "session.diff"` → 0 |
| Suppression de message / partie | oui | **non** | `groups/session.ts:106-107` · `grep "deleteMessage"` → 0 côté webui |
| Identifiants stables | oui (`callID`, `messageID`, `partID`, `task_id`) | conservés en état, non affichés | `packages/webui/src/domain/stream.ts:34,214-216` · A21 |
| Événements SSE | `server.connected`, `server.heartbeat`, `session.status`, `session.idle`, `session.error`, `message.updated`, `message.part.updated`, `message.part.delta`, `permission.asked`, `permission.replied`, `question.asked`, `question.replied`, `question.rejected`, `session.diff`, `todo.updated` | sous-ensemble | `packages/sdk/js/src/v2/gen/types.gen.ts:2875-2944` · `packages/opencode/src/session/status.ts:36,44` · `packages/opencode/src/session/message-v2.ts:709,721` · `packages/opencode/src/permission/index.ts:75,77` |
| Champs `synthetic` / `ignored` | oui | oui (filtrés du texte affiché) | `packages/webui/src/domain/stream.ts:66-68` · `packages/webui/src/domain/thread.ts:123` |
| `task_id` | — | — | non établi : voir limites |

### Preuve du filtrage `synthetic` / `ignored`

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F61 | Les parties fabriquées par le serveur sont marquées et projetées comme telles | `packages/webui/src/domain/stream.ts:314-315` | « synthetic: part.synthetic === true, ignored: part.ignored === true, » |
| F62 | Elles sont exclues du texte du tour (ni nom de tour, ni réponse) | `packages/webui/src/domain/thread.ts:123` | « part.kind === "text" && !part.synthetic && !part.ignored ? [part.text.trim()] : [] » |
| F63 | Elles sont aussi exclues du texte de réponse | `packages/webui/src/domain/thread.ts:165` | « if (part.kind === "text" && !part.synthetic && !part.ignored) { » |

### Contradiction relevée

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F64 | L'en-tête de fil documente un mot « Reconnecting… » comme rendu | `packages/webui/src/screens/thread/parts/ThreadHead.tsx:13` | « un point plein quand le flux est ouvert, le mot « Reconnecting… » quand il est tombé » |
| F65 | Aucun rendu ne produit ce mot ni ce point : le composant n'affiche que `retry` | `packages/webui/src/screens/thread/parts/ThreadHead.tsx:71-75` | « <Show when={props.status === "retry"}> … {live.retrying} » |

---

## Absences vérifiées (récapitulatif)

| # | Ce qui est absent | Recherche | Résultat |
|---|---|---|---|
| A13 | Cadran d'autonomie | `grep -rn "autonom\|autonomy\|supervised\|approvalMode" packages/webui/src` | 10 occurrences, aucune n'est un réglage d'autonomie |
| A14 | Lien autonomie ↔ réversibilité/impact | `grep -rn "reversib\|impact\|blast\|radius" packages/webui/src` | 0 occurrence |
| A20 | UI revert/undo | `grep -rn "revert\|unrevert" packages/webui/src` | 0 occurrence |
| A21 | Identifiants visibles à l'écran | `grep -rn "data-call\|data-part-id\|data-message-id\|dataset\.call" packages/webui/src/screens --include=*.tsx` | 0 fichier |
| A23 | Consommation de `session.diff` | `grep -rn "session.diff" packages/webui/src` | 0 occurrence |
| A7 | Approbation de plan | `grep -rn "\bApprove\b\|approve\(" packages/webui/src` | 1 occurrence (permission d'outil `workflow_tool_approval`) |
| A16 | Mot « Reconnecting… » rendu | `grep -rn "Reconnecting\|reconnecting" packages/webui/src/screens/thread` | 2 occurrences : 1 commentaire + 1 test |
| A17 | Lecture de `connected` par un écran | `grep -rn "\.connected\|connected:\|onConnection" packages/webui/src` | 24 occurrences, aucune sous `screens/` hors tests |

---

## Limites du relevé

- **Aucune exécution** : relevé statique au HEAD (`git status` propre sur `packages/webui`). Aucun `bun test`, aucun rendu navigateur, aucune capture : les verdicts portent sur le code, pas sur l'écran observé.
- **Documents non lus** : `docs/web-ui/CIBLE.md`, `PROGRESS.md`, `WORKFLOW.md`, `IDENTITE-PERMISSIONS.md`, `STREAM-CONTENU.md` n'ont pas été lus (budget). Aucune intention n'est donc citée ni confrontée à l'implémentation ; seuls des commentaires de code (qui valent piste, pas preuve) apparaissent dans les extraits.
- **Inventaire des écrans incomplet** : `glob packages/webui/src/screens/*` ne rend qu'un fichier (`AGENTS.md`) ; l'absence d'écran de réglages repose sur des greps (`A10`), pas sur une énumération exhaustive des dossiers d'écran.
- **Surface `PermissionSheet` non vérifiée** : `packages/webui/src/ui/sheet.tsx:7` mentionne `PermissionSheet`, `QuestionSheet`, `SettingsSheet` dans un commentaire ; je n'ai pas établi si ces composants existent encore ou sont des noms historiques. Toute conclusion sur l'absence de feuille de réglages doit être re-vérifiée.
- **Liste d'événements SSE partielle** : `types.gen.ts` fait 8 841 lignes ; je n'ai lu que `2875-2944`. D'autres types d'événements peuvent exister (ex. compaction, LSP, MCP) et ne sont pas recensés.
- **`task_id`** : je n'ai pas cherché ce champ côté serveur ; la colonne « identifiants stables » ne l'affirme donc pas. Non établi.
- **`shell/live.ts`** : lu par grep seulement (`57-59`, `onConnection`), pas en entier ; la façon dont les événements sont coales更és et hydratés (`hydrateChat`) n'est pas citée ligne à ligne.
- **`QuestionCard` / `QuestionReview` / `answers.ts`** : non lus intégralement ; la dimension 4 « permission pendant l'exécution » et la dimension 3 « question comme intention » sont donc sous-documentées.
- **Comportement runtime de `<details>`** (repli effectif, `prefers-reduced-motion`) : non observé ; les commentaires l'affirment, ce n'est pas une mesure.

---

Note : `docs/context/webui-agentic-ux-gap.md` · Faits : 65 · Absences vérifiées : 29 · Angles morts : 9 · État : partiel
