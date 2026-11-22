# Contexte — Gestion des sous-agents de session : présent, partiel, absent

- **Date** : 2026-11-22
- **Demandeur** : D-0026 · mission `webui-subagents-gap`
- **Périmètre lu** : `packages/opencode/src/session/session.ts` (grep + extraits),
  `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts`,
  `.../handlers/session.ts` (grep), `packages/opencode/src/tool/task.ts` (extraits),
  `packages/webui/src/{app.tsx,transport/session.ts,shell/live.ts,domain/{agents,stream}.ts}`,
  `packages/webui/src/screens/thread/{Thread.tsx,agents-state.ts,parts/{AgentsPanel,AgentTree,AgentChat,ThreadHead}.tsx}`,
  `packages/webui/{AGENTS.md,vite.config.ts}`, `docs/web-ui/sorties/agents.md`,
  `docs/adr/ADR-012*`, `docs/adr/ADR-017*` (grep).
- **État du dépôt** : HEAD `e3917f291` — « chore(release): 2.4.75 » (2026-11-22).
- **État** : complet (relevé statique, aucun rendu observé)

---

## A. Hiérarchie parent/enfant

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F1 | Le lien de parenté est persisté en colonne `parent_id` | `packages/opencode/src/session/session.ts:125` | « parent_id: info.parentID, » |
| F2 | Il est relu vers `parentID` à la lecture d'une ligne | `packages/opencode/src/session/session.ts:84` | « parentID: row.parent_id ?? undefined, » |
| F3 | `parentID` est un champ optionnel du type `Session.Info` | `packages/opencode/src/session/session.ts:253` | « parentID: Schema.optional(SessionID), » |
| F4 | La liste des enfants est une méthode du service de session | `packages/opencode/src/session/session.ts:490` | « readonly children: (parentID: SessionID) => Effect.Effect<Info[]> » |
| F5 | Son implémentation est nommée `Session.children` | `packages/opencode/src/session/session.ts:614` | « const children = Effect.fn("Session.children")(function* (parentID: SessionID) { » |
| F6 | Le seul prédicat est l'égalité stricte `parent_id = parentID` : un niveau, pas de récursion | `packages/opencode/src/session/session.ts:619` | « .where(and(eq(SessionTable.parent_id, parentID))) » |
| F7 | La route existe et est déclarée dans les chemins | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:86` | « children: `${root}/:sessionID/children`, » |
| F8 | La réponse est un tableau d'objets `Session.Info` complet | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:151` | « success: described(Schema.Array(Session.Info), "List of children"), » |
| F9 | Le handler est nommé `SessionHttpApi.children` | `packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts:110` | « const children = Effect.fn("SessionHttpApi.children")(function* (ctx: { params: { sessionID: SessionID } }) { » |
| F10 | Le handler délègue au service, sans transformation | `packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts:112` | « return yield* session.children(ctx.params.sessionID) » |
| F11 | Le handler est branché sur l'endpoint | `packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts:482` | « .handle("children", children) » |
| F12 | Le filtre « racines seulement » est un paramètre optionnel de la liste | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:32` | « roots: Schema.optional(QueryBoolean), » |
| F13 | Les sessions enfants ne sont exclues que si `roots` est vrai | `packages/opencode/src/session/session.ts:1020` | « conditions.push(isNull(SessionTable.parent_id)) » |
| F14 | Le même filtre existe dans le second constructeur de liste | `packages/opencode/src/session/session.ts:1059` | « if (input?.roots) { » |
| F15 | La webui liste les sous-sessions par `?roots=false`, pas par la route `children` | `packages/webui/src/transport/session.ts:235` | « const raw = await getJSON<unknown>("/session?roots=false", signal) » |
| F16 | Volume mesuré de ce relevé, et conséquence de lecture | `packages/webui/src/transport/session.ts:219` | « `GET /session?roots=false` a rendu 100 sessions dont **43 avec un `parentID`**, chacune portant » |
| F17 | L'arbre est reconstruit côté client, récursivement | `packages/webui/src/domain/agents.ts:68` | « const build = (parentID: string): AgentNode[] => » |
| F18 | Les enfants directs sont filtrés par `parentID` égal | `packages/webui/src/domain/agents.ts:50` | « export function directChildren(sessions: readonly AgentSession[], parentID: string): AgentSession[] { » |
| F19 | Le comptage descend dans les petits-enfants | `packages/webui/src/domain/agents.ts:89` | « for (const node of nodes) total += 1 + agentCount(node.children) » |

### Contradiction datée

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F20 | ADR-012 affirme que les sessions enfants sont exclues de `GET /session` « par construction » | `docs/adr/ADR-012-session-liveness-and-subagent-visibility.md:24` | « Child sessions are **excluded** from `GET /session` … A subagent session never appears in the rail, by construction » |
| F21 | Le code du HEAD conditionne cette exclusion à `roots` (cf. F12–F14) : sans le paramètre, les enfants sont rendus | `packages/opencode/src/session/session.ts:1019` | « if (input.roots) { » |

---

## B. Accès au chat d'une session

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F22 | La lecture des messages est adressable par `sessionID` | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:89` | « messages: `${root}/:sessionID/message`, » |
| F23 | Un message unique est adressable par `messageID` | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:90` | « message: `${root}/:sessionID/message/:messageID`, » |
| F24 | L'envoi d'un prompt est `POST` sur la même adresse, paramétré par `sessionID` | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:99` | « prompt: `${root}/:sessionID/message`, » |
| F25 | Une variante asynchrone existe | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:100` | « promptAsync: `${root}/:sessionID/prompt_async`, » |
| F26 | L'arrêt est adressable par `sessionID` | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:95` | « abort: `${root}/:sessionID/abort`, » |
| F27 | Le statut est rendu pour **toutes** les sessions en une carte | `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:52` | « export const StatusMap = Schema.Record(Schema.String, SessionStatus.Info) » |
| F28 | Le client sait lire les messages d'un identifiant quelconque | `packages/webui/src/transport/session.ts:122` | « export async function listStreamMessages(sessionId: string, signal?: AbortSignal): Promise<StreamMessage[]> { » |
| F29 | Le client sait envoyer un prompt à un identifiant quelconque | `packages/webui/src/transport/session.ts:179` | « export async function sendPrompt( » |
| F30 | Le client sait arrêter un identifiant quelconque | `packages/webui/src/transport/session.ts:213` | « export async function abortSession(sessionId: string, signal?: AbortSignal): Promise<void> { » |
| F31 | L'outil `task` crée la session enfant avec `parentID` = session appelante | `packages/opencode/src/tool/task.ts:545` | « parentID: ctx.sessionID, » |
| F32 | Le titre de l'enfant est suffixé du nom d'agent | `packages/opencode/src/tool/task.ts:546` | « title: params.description + ` (@${next.name} subagent)`, » |
| F33 | La métadonnée de l'appel porte l'identifiant de la session enfant | `packages/opencode/src/tool/task.ts:571` | « sessionId: nextSession.id, » |
| F34 | Cette métadonnée est attachée à la partie d'outil | `packages/opencode/src/tool/task.ts:639` | « yield* ctx.metadata({ » |
| F35 | La sortie texte de l'outil porte l'identifiant enfant dans une balise | `packages/opencode/src/tool/task.ts:125` | « `<task id="${sessionID}" state="completed">`, » |
| F36 | Le transcript complet est déclaré conservé dans cette session | `packages/opencode/src/tool/task.ts:157` | « Its full transcript is preserved in session ${sessionID}. » |
| F37 | La reprise se fait par `task_id` | `packages/opencode/src/tool/task.ts:87` | « task_id: Schema.optional(Schema.String).annotate({ » |
| F38 | La cible de `task_id` est validée comme enfant de la session appelante | `packages/opencode/src/tool/task.ts:393` | « if (!child || child.parentID !== ctx.sessionID) » |
| F39 | Le suivi porte `parentSessionId` et `sessionId` | `packages/opencode/src/tool/task.ts:454` | « const followUpMetadata: { parentSessionId: SessionID; sessionId: SessionID; background?: boolean } = { » |
| F40 | Le type de partie `subtask` est déclaré mécanique interne, donc hors du fil | `packages/webui/src/domain/stream.ts:358` | « `subtask` (mécanique interne), `patch` (déjà dans la sortie de l'éditeur), `retry` » |
| F41 | `ADR-012` documente `children` comme rendant `Info[]` avec `parentID` | `docs/adr/ADR-012-session-liveness-and-subagent-visibility.md:121` | « `GET /session/{id}/children` → child `Info[]`, including `parentID`. » |

---

## C. Webui — panneau, fil, compositeur, flux

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F42 | `Thread` reçoit `sessionId` et un retour | `packages/webui/src/screens/thread/Thread.tsx:44` | « sessionId: string » (+ `:46` « onBack: () => void ») |
| F43 | L'état des sous-agents est créé à partir de l'identifiant du fil | `packages/webui/src/screens/thread/Thread.tsx:88` | « const subagents = createAgentsState(() => props.sessionId) » |
| F44 | Le panneau est monté une seule fois, hors du corps défilant | `packages/webui/src/screens/thread/Thread.tsx:225` | « <AgentsPanel state={subagents} /> » |
| F45 | La source de la liste est une ressource REST, sans événement | `packages/webui/src/screens/thread/agents-state.ts:30` | « const [sessions, { refetch }] = createResource(async () => listChildSessions()) » |
| F46 | Le rafraîchissement est un sondage de 4 s, panneau ouvert | `packages/webui/src/screens/thread/agents-state.ts:42` | « const timer = setInterval(() => void refetch(), 4000) » |
| F47 | Le commentaire nomme l'absence d'événement « un enfant est né » | `packages/webui/src/screens/thread/agents-state.ts:15` | « Il n'existe pas d'événement serveur documenté pour » |
| F48 | Le statut vivant est tenu par identifiant, un abonnement par agent | `packages/webui/src/screens/thread/agents-state.ts:53` | « const ids = flatIds(nodes()) » (+ `:56` « subscribeChat(id, (state) => ») |
| F49 | L'activité du panneau est dérivée : un seul `busy` pour tous | `packages/webui/src/screens/thread/agents-state.ts:34` | « const busy = createMemo(() => Object.values(statuses()).some((status) => status === "busy")) » |
| F50 | L'arbre est projeté depuis l'identifiant racine | `packages/webui/src/screens/thread/agents-state.ts:32` | « const nodes = createMemo(() => agentTree(rootId(), sessions() ?? [])) » |
| F51 | Le panneau n'est monté que s'il est ouvert | `packages/webui/src/screens/thread/parts/AgentsPanel.tsx:34` | « <Show when={props.state.open()}> » |
| F52 | Un retour « tous les agents » existe dans l'en-tête du panneau | `packages/webui/src/screens/thread/parts/AgentsPanel.tsx:57` | « <button type="button" class="agents-back" onClick={() => setSelected(undefined)}> » |
| F53 | La liste est un arbre cliquable ; la sélection est locale au panneau | `packages/webui/src/screens/thread/parts/AgentsPanel.tsx:74` | « <AgentTree nodes={props.state.nodes()} statuses={props.state.statuses} onOpen={setSelected} /> » |
| F54 | La vue sélectionnée est le chat de l'agent | `packages/webui/src/screens/thread/parts/AgentsPanel.tsx:78` | « {(id) => <AgentChat id={id()} />} » |
| F55 | `AgentChat` reçoit un identifiant seul | `packages/webui/src/screens/thread/parts/AgentChat.tsx:21` | « export function AgentChat(props: { id: string }) { » |
| F56 | Il lit l'historique par REST pour cet identifiant | `packages/webui/src/screens/thread/parts/AgentChat.tsx:26` | « const messages = await listStreamMessages(id) » |
| F57 | Il s'abonne au flux de cet identifiant | `packages/webui/src/screens/thread/parts/AgentChat.tsx:37` | « const stop = subscribeChat(props.id, project) » |
| F58 | Il rend les tours avec le même composant que le fil principal | `packages/webui/src/screens/thread/parts/AgentChat.tsx:53` | « <For each={turns()}>{(turn) => <Turn turn={() => turn} />}</For> » |
| F59 | L'état « working » est projeté depuis le statut de la session suivie | `packages/webui/src/screens/thread/parts/AgentChat.tsx:42` | « const running = createMemo(() => chatState(props.id).status !== "idle") » |
| F60 | Le bouton d'ouverture vit dans la barre de navigation du fil | `packages/webui/src/screens/thread/parts/ThreadHead.tsx:70` | « aria-label={`Sub-agents (${props.agents?.count})`} » |
| F61 | Le mot affiché est « Sub-agents », avec le compte | `packages/webui/src/screens/thread/parts/ThreadHead.tsx:74` | « <span class="thread-agent-label">Sub-agents</span> » |
| F62 | Le fil est monté par le shell avec la session active et un retour accueil | `packages/webui/src/app.tsx:646` | « <Thread » (+ `:649` « onBack={() => go({ name: "home" })} ») |
| F63 | Le changement de session ne démonte pas le fil : il réabonne et recharge | `packages/webui/src/app.tsx:642` | « `Thread` est désormais réactif à son `sessionId` (`createEffect` interne), donc il » |
| F64 | L'état de chat est un magasin indexé par session | `packages/webui/src/shell/live.ts:65` | « export function chatState(sessionId: string): ChatState { » |
| F65 | L'abonnement accepte n'importe quel identifiant et rend un désabonnement | `packages/webui/src/shell/live.ts:74` | « export function subscribeChat(sessionId: string, listener: Listener): () => void { » |
| F66 | L'hydratation REST fusionne dans le magasin de la session | `packages/webui/src/shell/live.ts:100` | « export function hydrateChat(sessionId: string, history: StreamMessage[]): void { » |
| F67 | Une seule connexion de flux pour toute la coquille | `packages/webui/src/shell/live.ts:7` | « Un `EventSource` par écran serait ouvert et refermé à chaque changement de session » |
| F68 | Les événements du flux portent `sessionID` | `packages/webui/src/domain/stream.ts:274` | « | { type: "message"; sessionID: string; id: string; role: "user" | "assistant"; » |
| F69 | Les parties de message sont deux variantes d'événement distinctes | `packages/webui/src/domain/stream.ts:519` | « case "message.part.updated": { » (+ `:528` « case "message.part.delta": { ») |
| F70 | Le statut de chat est une union à trois états | `packages/webui/src/domain/stream.ts:160` | « export type ChatStatus = "idle" | "busy" | "retry" » |
| F71 | La route `children` est documentée comme la voie d'accès aux sous-agents dans le rail | `docs/web-ui/sorties/agents.md:35` | « *Tertiaire* : l'identifiant de session enfant, le transcript complet, le paquet de preuves » |

---

## D. Contraintes d'écriture

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F72 | Plafond de 250 lignes par fichier | `packages/webui/AGENTS.md:38` | « Plafond **250 lignes** ; un » |
| F73 | Aucune valeur littérale : couleurs, rayons, tailles, espacements passent par un jeton | `packages/webui/AGENTS.md:51` | « **Aucune valeur nue** : couleur, rayon, taille de police, espacement passent par un jeton. » |
| F74 | Un test garde l'échelle des espacements et des rayons | `packages/webui/AGENTS.md:102` | « | `src/tokens.test.ts` | espacement et rayon hors échelle ; jeton d'espacement qui ne vaut pas son nom | » |
| F75 | Un test garde l'absence de couleur/rayon/taille littérale hors `:root` | `packages/webui/AGENTS.md:103` | « | `src/styles.contract.test.ts` | couleur, rayon ou taille littérale hors `:root` ; jeton référencé non défini ; teinte de famille sur du texte | » |
| F76 | La vérification est vitest + jsdom, typecheck tsgo, build | `packages/webui/AGENTS.md:144` | « `bun run test` (vitest + jsdom) · `bun run typecheck` (tsgo) · `bun run build`. » |
| F77 | Le garde « fichier > 250 lignes » est listé comme **à venir**, donc non automatisé | `packages/webui/AGENTS.md:104` | « | à venir (ADR-014) | fichier > 250 lignes ; … import interdit entre couches | » |
| F78 | Le préfixe `/session` est déjà proxifié par Vite | `packages/webui/vite.config.ts:14` | « "/session", » |
| F79 | L'ADR de supervision nomme la cible : enfants avec état propre, transcript ouvert, chemin de retour | `docs/adr/ADR-012-session-liveness-and-subagent-visibility.md:172` | « children with their own state; opening one shows its transcript with a way back. » |
| F80 | La même ADR constate que la route `children` n'était appelée par personne | `docs/adr/ADR-012-session-liveness-and-subagent-visibility.md:25` | « The subagent list is one call away and nothing calls it » |

---

## E. Verdicts par capacité

| # | Capacité | Verdict | Preuve |
|---|---|---|---|
| V1 | Lister les enfants | `présent` | `packages/webui/src/transport/session.ts:235` · `packages/webui/src/screens/thread/agents-state.ts:30` |
| V2 | Hiérarchie récursive | `présent` côté client · `partiel` côté serveur (un niveau) | `packages/webui/src/domain/agents.ts:68` · `packages/opencode/src/session/session.ts:619` |
| V3 | Statut vivant par enfant | `présent` (dérivé du flux client, pas d'un champ serveur dédié) | `packages/webui/src/screens/thread/agents-state.ts:56` · `:34` |
| V4 | Ouvrir le transcript d'un enfant | `présent` (dans le panneau, pas dans le fil) | `packages/webui/src/screens/thread/parts/AgentsPanel.tsx:78` · `parts/AgentChat.tsx:26` |
| V5 | Envoyer un prompt à un enfant | `absent` | A3, A6 · capacité serveur : `groups/session.ts:99`, `transport/session.ts:179` |
| V6 | Streamer les événements d'un enfant | `présent` | `packages/webui/src/shell/live.ts:74` · `packages/webui/src/domain/stream.ts:274` |
| V7 | Lien parent→enfant depuis une ligne `task` | `absent` | A5 · métadonnée disponible : `packages/opencode/src/tool/task.ts:571` |
| V8 | Navigation retour | `partiel` (retour panneau et retour accueil ; pas depuis un transcript enfant vers son parent) | `parts/AgentsPanel.tsx:57` · `packages/webui/src/app.tsx:649` |
| V9 | Réutiliser le composer | `absent` | A3 · `packages/webui/src/screens/thread/parts/AgentChat.tsx:21` (props = `{ id }` seulement) |

---

## F. Capacités manquantes — route ou composant concerné

Cadrage : la colonne « point de câblage » nomme ce qui existe déjà et n'est pas joint ; aucune
implémentation n'est prescrite.

| # | Capacité manquante | Ce qui existe déjà | Point de câblage / objet à créer | Preuve |
|---|---|---|---|---|
| M1 | Envoyer un prompt à une session enfant depuis son transcript | `POST /session/:id/message` accepte tout `sessionID` ; `sendPrompt(sessionId, …)` est générique | compositeur absent de `AgentChat` (qui ne reçoit que `{ id }`) | `groups/session.ts:99` · `transport/session.ts:179` · `parts/AgentChat.tsx:21` |
| M2 | Lien d'une ligne `task` vers le transcript de l'enfant | la métadonnée d'appel porte `sessionId` ; la sortie porte `<task id=…>` | aucun point d'entrée de sélection hors `AgentTree` | `tool/task.ts:571` · `tool/task.ts:125` · `parts/AgentsPanel.tsx:74` |
| M3 | Consommation de la route dédiée aux enfants | `GET /session/:id/children` rend `Info[]` | client utilise `?roots=false` à la place | `groups/session.ts:86` · `transport/session.ts:235` |
| M4 | Descendants sur plus d'un niveau côté serveur | `Session.children` = enfants directs | paramètre ou route « descendants » (0 occurrence mesurée) | `session.ts:619` · A2 |
| M5 | Notification d'apparition d'un enfant | sondage 4 s panneau ouvert | événement serveur ou canal existant à brancher | `agents-state.ts:42` · `:15` |
| M6 | Statut par enfant issu du serveur | `GET /session/status` rend déjà toutes les sessions | carte `StatusMap` non consommée pour les enfants (statut dérivé de `subscribeChat`) | `groups/session.ts:52` · `agents-state.ts:56` |
| M7 | Ouverture d'un enfant dans le fil principal (et retour) | `Thread` accepte n'importe quel `sessionId` ; `onBack` existe | aucun appel ne monte `Thread` avec un id d'enfant | `app.tsx:646` · `Thread.tsx:44` |
| M8 | Arrêt d'un enfant depuis l'écran | `abortSession(sessionId)` est générique | aucun appel avec un id d'enfant (panneau sans contrôle d'arrêt) | `transport/session.ts:213` · `parts/AgentChat.tsx:44-58` |
| M9 | Surface de conception `UI-GRID` | — | document absent du dépôt | A4 |

---

## Absences vérifiées

| # | Ce qui est absent | Recherche | Résultat |
|---|---|---|---|
| A1 | Consommation de la route `/session/:sessionID/children` | `grep -rn "/children" packages/webui/src` | 1 occurrence — `domain/agents.ts:78` (« children: build(session.id) »), un champ de nœud, aucune URL |
| A2 | Route ou paramètre « descendants » / récursif côté serveur | `grep -rn "descend\|recurs" packages/opencode/src/server/routes/instance/httpapi` | 1 occurrence — `middleware/schema-error.ts:9`, commentaire sur le formateur Effect ; 0 route |
| A3 | Compositeur dans le transcript d'un agent | `grep -n "Composer\|onSend" packages/webui/src/screens/thread/parts/AgentChat.tsx` | 0 occurrence |
| A4 | `docs/design/UI-GRID.md` | `glob docs/design/**` | 0 fichier (le dossier n'existe pas) |
| A5 | Ligne de fil ouvrant un enfant | `grep -rn "setSelected\|<AgentsPanel\|onOpen=" packages/webui/src` | 7 occurrences ; la sélection n'est alimentée que par `AgentTree` (`AgentsPanel.tsx:74`, `AgentTree.tsx:51`) ; `AgentsPanel` monté une fois (`Thread.tsx:225`) |
| A6 | Envoi de prompt ciblant un enfant | `grep -rn "sendPrompt\(" packages/webui/src` | 3 occurrences : déclaration `transport/session.ts:179`, appels `app.tsx:630` (`session.id`) et `sending.ts:52` (`options.sessionId` du fil) — aucun id d'enfant |
| A7 | Projection typée de `subtask` | `grep -rn "subtask\|HIDDEN_TYPES" packages/webui/src` | 1 occurrence — commentaire `domain/stream.ts:358` ; aucun type ni rendu |

---

## Angles morts

- **Aucune exécution** : relevé statique au HEAD `e3917f291`. Aucun `bun test`, aucun `typecheck`,
  aucun rendu navigateur, aucune capture : les verdicts portent sur le code, pas sur l'écran observé.
  Les commandes `rg`/`Test-Path` n'ont pas pu être lancées (profil de permissions : `bash` refusé hors
  `git log|show|diff|status`) ; les comptes ci-dessus viennent de l'outil de recherche, pas d'un shell.
- **Rail** : je n'ai pas lu `listSessions` côté webui ; je ne sais donc pas si le rail inclut les
  sessions enfants malgré `roots` absent par défaut (F12–F14). Non établi.
- **Liste d'événements SSE** : non énumérée exhaustivement. L'absence d'événement « un enfant est né »
  (F47) est un **commentaire de code**, pas une énumération du contrat d'événements. `types.gen.ts`
  n'a pas été parcouru pour un type d'événement enfant.
- **Héritage des permissions** : les handlers `prompt` et `abort` n'ont pas été lus ; je n'établis pas
  si une session enfant hérite, à l'écriture, des règles de son parent.
- **`AgentTree.tsx`** : lu par grep seulement (`:5`, `:19`, `:48`, `:51`) ; le rendu d'une ligne
  (état, profondeur, affordance) n'est pas cité ligne à ligne.
- **`docs/adr/ADR-013`** : parcouru sans extrait retenu ; aucune ligne pertinente pour ce relevé.
- **`docs/adr/ADR-014`** (architecture webui) non lu ; la règle « 250 lignes » est citée depuis
  `packages/webui/AGENTS.md`, et son garde est déclaré « à venir » (F77) — non vérifié par test.
- **`docs/web-ui/sorties/agents.md`** : lu partiellement (lignes 1–47) ; la fiche `subagent` qui suit
  n'est pas citée.
- **Coût réel du sondage 4 s** : non mesuré ; aucun profil, aucune observation réseau.

---

## Preuve du relevé

| Élément | Valeur |
|---|---|
| Fichier | `docs/context/webui-subagents-gap.md` |
| Faits cités | 80 (F1–F80) |
| Absences vérifiées | 7 (A1–A7) |
| Verdicts | 9 (V1–V9) |
| Capacités manquantes | 9 (M1–M9) |
| Contradictions | 2 (F20/F21) |
| Angles morts | 8 |
| État | complet (statique) |

Rejeu des mesures (mêmes motifs, mêmes périmètres) :

```
rg -n "parentID|parent_id" packages/opencode/src/session/session.ts
rg -n "children|parentID" packages/opencode/src/server/routes/instance/httpapi/groups/session.ts
rg -n "/children" packages/webui/src
rg -n "sendPrompt\(" packages/webui/src
rg -n "Composer|onSend" packages/webui/src/screens/thread/parts/AgentChat.tsx
rg -n "subtask|HIDDEN_TYPES" packages/webui/src
```
