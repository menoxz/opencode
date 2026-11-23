# Contexte — Ligne de feedback d'exécution (« working from X » + marge)

- **Date** : 2026-11-23
- **Demandeur** : D-0032 (à venir) · mission `session-feedback-line`
- **Périmètre lu** : `packages/webui/src/screens/thread/{parts/ThreadLive.tsx, Thread.tsx, thread.css, runtime.ts, running.ts, view.ts, model.ts, running.test.ts (repéré) }`, `packages/webui/src/domain/{stream.ts, thread.ts, archived.ts}`, `packages/webui/src/shell/live.ts`, `packages/webui/src/tokens.css`, `packages/webui/AGENTS.md`, `packages/webui/src/screens/thread/thread-ui.test.tsx`
- **État** : complet

---

## Q1 — Où la ligne est-elle rendue ?

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F1 | La ligne est un `div.thread-live` rendu par le composant `ThreadLive`, et c'est **lui** qui porte l'annonce | `packages/webui/src/screens/thread/parts/ThreadLive.tsx:31` | `<div class="thread-live" role="status" aria-live="polite">` | vérifié |
| F2 | Texte littéral actuel : « Working… », écrit **en dur** dans le JSX | `packages/webui/src/screens/thread/parts/ThreadLive.tsx:39` | `<span class="thread-live-text">Working…</span>` | vérifié |
| F3 | Condition d'affichage du texte : `props.live.working` vrai, **et** `status !== "retry"` (le `Show` retry est prioritaire via `fallback`) | `packages/webui/src/screens/thread/parts/ThreadLive.tsx:33,35` | `<Show when={props.live.status === "retry"}` / `<Show when={props.live.working}>` | vérifié |
| F4 | Variante « retry » : même classe de texte, libellé `copy.retrying` | `packages/webui/src/screens/thread/parts/ThreadLive.tsx:47` | `<span class="thread-live-text">{copy.retrying}</span>` | vérifié |
| F5 | `copy.retrying` vaut « Retrying… » | `packages/webui/src/screens/thread/model.ts:109` | `retrying: "Retrying…",` | vérifié |
| F6 | Le composant ne reçoit que `{ status, working, retry }` — **aucun horodatage** n'entre dans `ThreadLive` | `packages/webui/src/screens/thread/parts/ThreadLive.tsx:27` | `export function ThreadLive(props: { live: { status: ChatStatus; working: boolean; retry?: string } })` | vérifié |
| F7 | L'unique montage : `Thread` passe `active().busy()` comme `working` et `state().status` comme `status` | `packages/webui/src/screens/thread/Thread.tsx:228` | `<ThreadLive live={{ status: active().state().status, working: active().busy(), retry: active().state().retry }} />` | vérifié |
| F8 | Ordre DOM dans `.thread-stage` : `ThreadBody` → `SubagentsPanel` → `TodoStrip` → `ThreadLive` → `Composer` | `packages/webui/src/screens/thread/Thread.tsx:227,228,230` | `<TodoStrip sessionId={shown()} />` … `<ThreadLive live={{ … }} />` … `<Composer` | vérifié |
| F9 | Parent direct de la ligne : `div.thread-stage` (ouvert une seule fois, avant `ThreadBody`) | `packages/webui/src/screens/thread/Thread.tsx:149` | `<div class="thread-stage">` | vérifié |
| F10 | Le spinner **précède** le texte et est hors annonce | `packages/webui/src/screens/thread/parts/ThreadLive.tsx:36` | `<span class="thread-live-spin" aria-hidden="true">` | vérifié |
| F11 | Classes de la ligne : `.thread-live` (conteneur), `.thread-live-spin` (glyphe), `.thread-live-text` (mot) | `packages/webui/src/screens/thread/parts/ThreadLive.tsx:36,39` + `packages/webui/src/screens/thread/thread.css:186,207` | `.thread-live {` / `.thread-live-spin {` | vérifié |

## Q2 — Conteneur qui porte le margin-bottom

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F12 | `.thread-live` a une hauteur minimale d'un jeton, **aucune marge** | `packages/webui/src/screens/thread/thread.css:197` | `min-height: var(--space-6);` | vérifié |
| F13 | Corps complet de la règle : `justify-self`, `justify-content`, `gap`, `min-height`, `width`, `padding: 0`, couleur, `font-size` — ni `margin` ni `margin-bottom` | `packages/webui/src/screens/thread/thread.css:186-203` | `justify-self: center;` … `font-size: var(--fs-note);` | vérifié |
| F14 | Au repos la hauteur réservée est annulée (D-0020) | `packages/webui/src/screens/thread/thread.css:218-219` | `.thread-live:empty {` / `min-height: 0;` | vérifié |
| F15 | Aucune règle `margin-bottom` du fichier ne vise `.thread-live` (4 occurrences, autres sélecteurs) | `packages/webui/src/screens/thread/thread.css:489,1327,1779` (+ commentaire 898) | `margin-bottom: var(--space-5);` (`.turn.is-user`) | vérifié |
| F16 | `.thread-stage` place ses enfants en **colonne**, sans `gap` déclaré dans son corps | `packages/webui/src/screens/thread/thread.css:247,253` | `display: flex;` … `flex-direction: column;` | vérifié |
| F17 | L'élément **suivant** la ligne est le compositeur, dernier enfant de `.thread-stage` | `packages/webui/src/screens/thread/Thread.tsx:230` | `<Composer` | vérifié |
| F18 | Un test de contrat relit la règle `.thread-live` dans la feuille (jsdom n'applique pas le CSS) | `packages/webui/src/screens/thread/thread-ui.test.tsx:1802,1809` | `const live = rule(".thread-live")` … `expect(live).toContain("padding: 0")` | vérifié |

**Candidats, et lequel « contient cette ligne » :**

| Candidat (sélecteur) | Rôle | Contient la ligne ? |
|---|---|---|
| `.thread-live` (`div` de `ThreadLive.tsx:31`) | la ligne elle-même : spinner + mot, `min-height: var(--space-6)`, `padding: 0` | **oui** — c'est le parent direct du texte et du spinner, et le seul élément dont une marge déplacerait le mot vers le bas |
| `.thread-stage` (`div` de `Thread.tsx:149`) | la scène : `flex` colonne, largeur `var(--thread-copy)`, enfants `ThreadBody`/`SubagentsPanel`/`TodoStrip`/`ThreadLive`/`Composer` | non — il **place** la ligne, il ne la contient pas seule (une marge ici éloignerait tout le bloc du conteneur parent) |
| `Composer` / `.start` (`Thread.tsx:230`) | le champ de saisie, élément **suivant** ; porte l'espace bas de la chaîne | non — il reçoit le vide, il ne le crée pas |

## Q3 — Données de temps disponibles pour dater le début du run

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F19 | `StreamMessage` porte `created` (création du message) et `completed` (fin du tour) | `packages/webui/src/domain/stream.ts:93,95` | `created?: number` / `completed?: number` | vérifié |
| F20 | Le statut de session est une énumération à trois valeurs, sans date | `packages/webui/src/domain/stream.ts:182,218` | `export type ChatStatus = "idle" \| "busy" \| "retry"` / `status: ChatStatus` | vérifié |
| F21 | `ChatState` **ne contient aucun champ d'instant** : `sessionId, order, messages, status, retry, revert, interruptedAt, connected, permissions, questions` | `packages/webui/src/domain/stream.ts:215-242` | `status: ChatStatus` … `connected: boolean` … `questions: QuestionRequest[]` | vérifié |
| F22 | Chaque `StepPart` porte `startedAt`/`endedAt` optionnels | `packages/webui/src/domain/stream.ts:56,57` | `startedAt?: number` / `endedAt?: number` | vérifié |
| F23 | Un **ticker à la seconde existe déjà** : `createThreadClock`, qui rend un accesseur `now` | `packages/webui/src/screens/thread/runtime.ts:61,62` | `export function createThreadClock(state: () => ChatState): () => number {` / `const [now, setNow] = createSignal(Date.now())` | vérifié |
| F24 | Il ne bat **que tant qu'une étape est `running`/`pending`** — sinon l'intervalle n'est jamais créé | `packages/webui/src/screens/thread/runtime.ts:63,67` | `const running = createMemo(() => anyRunning(orderedMessages(state())))` / `setInterval(() => setNow(Date.now()), 1000)` | vérifié |
| F25 | `anyRunning` ne regarde que les parts `kind === "step"` (ni texte, ni raisonnement, ni simple `busy` de session) | `packages/webui/src/screens/thread/runtime.ts:45` | `(part) => part.kind === "step" && (part.state === "running" \|\| part.state === "pending"),` | vérifié |
| F26 | Le ticker est créé par la vue et **passé au fil**, pas à la ligne d'état | `packages/webui/src/screens/thread/view.ts:32,90` + `packages/webui/src/screens/thread/Thread.tsx:158` | `const clock = createThreadClock(state)` / `now={root.clock}` | vérifié |
| F27 | Usage existant d'un `startedAt` + `now` : la durée d'une étape est `(endedAt ?? now) - startedAt` | `packages/webui/src/domain/thread.ts:135` | `return Math.max(0, (step.endedAt ?? now) - step.startedAt)` | vérifié |
| F28 | `threadTurns` reçoit `now` en paramètre (projection pure, défaut `Date.now()`) | `packages/webui/src/domain/thread.ts:148` | `export function threadTurns(messages: readonly StreamMessage[], now = Date.now()): ThreadTurn[] {` | vérifié |
| F29 | La source de `working` est un **sondage 2 s** qui n'expose qu'un booléen, sans instant de début | `packages/webui/src/screens/thread/running.ts:17,42,48` | `export function createSessionRunning(… interval = 2000)` / `window.setInterval(check, interval)` / `running: () => polled() \|\| sending(),` | vérifié |
| F30 | Le store de chat (`shell/live.ts`) conserve `ChatState` par session et le remplace par `patchChat`, sans annoter l'instant du passage à `busy` | `packages/webui/src/shell/live.ts:108,111` | `export function patchChat(sessionId: string, change: (state: ChatState) => ChatState): void {` / `states.set(sessionId, next)` | vérifié |

**Conséquence factuelle (pas une recommandation)** : la ligne s'affiche sur `busy()` (F7, F29) alors que le seul ticker bat sur `anyRunning` (F24/F25). Un run sans part `step` en cours — envoi parti, avant le premier pas — affiche la ligne avec une horloge **figée**.

## Q4 — Formateur de durée existant

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F31 | `formatDuration(ms)` existe : `0.4s`-style rendu en `ms` sous 1 s, `12s` sous 60 s, `1m 04s` au-delà | `packages/webui/src/domain/thread.ts:385,391,393,396` | `if (ms < 1000) return \`${Math.round(ms)}ms\`` … `return \`${minutes}m ${String(rest).padStart(2, "0")}s\`` | vérifié |
| F32 | Il est déjà consommé par un écran, avec le commentaire « pas d'invention d'un second format de durée » | `packages/webui/src/screens/logs/model.ts:2,75` | `import { formatDuration } from "../../domain/thread"` / `const duration = formatDuration(ms)` | vérifié |
| F33 | Un formateur relatif **passé** existe aussi (`X minutes ago`), pour l'archive | `packages/webui/src/domain/archived.ts:117,118,129` | `function ago(value: number, unit: string): string {` / `return \`${value} ${unit}${value === 1 ? "" : "s"} ago\`` / `if (minutes < 60) return ago(minutes, "minute")` | vérifié |
| F34 | Ce formateur relatif est employé par le rail | `packages/webui/src/screens/rail/parts/SessionTip.tsx:19` | `<dd>{formatAgo(props.now, props.session.updatedAt)} ago</dd>` | vérifié |

**Absence** : aucun formateur ne produit la formule « from … » (durée écoulée depuis un début, au format `mm:ss` ou `1m 04s`) pour un run en cours.

| # | Ce qui est absent | Recherche | Résultat |
|---|---|---|---|
| A1 | Un formateur « working from X » / `mm:ss` / elapsed-since | `grep -rn "mm:ss\|formatRelative\|timeAgo\|durationLabel" packages/webui/src` | 0 occurrence de `mm:ss` ; les seuls formateurs relatifs sont `formatSpan`/`ago` (passé, `domain/archived.ts`) |
| A2 | Un libellé `working` dans `streamCopy()` | `grep -rn "Working" packages/webui/src` | 0 occurrence dans `screens/thread/model.ts` ; la seule copie rendue est `ThreadLive.tsx:39` |
| A3 | Une règle CSS pour `.thread-live-text` | `grep -n "thread-live-text" packages/webui/src/screens/thread/thread.css` | 0 occurrence |

## Q5 — Règles de copie du paquet

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F35 | Copie en anglais, **aucun mot interne du harnais** à l'écran, avec liste explicite | `packages/webui/AGENTS.md:52,53` | `**Copie en anglais** (interface), nombres au format de la langue, **aucun mot interne du harnais** à l'écran (\`busy\`, \`part\`, \`tokens\`, \`guard\`, \`injection\`).` | vérifié |
| F36 | La copie d'un écran appartient à `model.ts` (ou `domain/`), pas au composant | `packages/webui/AGENTS.md:71` | `3. **Texte / donnée** — quelle copie, quel champ ? (\`model.ts\`, \`domain/\`)` | vérifié |
| F37 | `streamCopy()` est le point unique des libellés de fil | `packages/webui/src/screens/thread/model.ts:95` | `export function streamCopy(): StreamCopy {` | vérifié |
| F38 | « Un fait, un endroit » : l'état d'une session ne s'affiche pas deux fois | `packages/webui/AGENTS.md` (conventions) | `- **Un fait, un endroit** : l'état d'une session ne s'affiche pas deux fois.` | vérifié |
| F39 | Densité par défaut : une ligne ; ce qui s'est passé est gris, tronqué, silencieux | `packages/webui/AGENTS.md` (conventions) | `- **Densité par défaut : une ligne.**` | vérifié |

## Q6 — Tests qui touchent la ligne

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F40 | Assertion **exacte** sur le texte — casse dès que la chaîne change | `packages/webui/src/screens/thread/thread-ui.test.tsx:1721` | `expect(busy.root.querySelector(".thread-live-text")?.textContent).toBe("Working…")` | vérifié |
| F41 | Deux assertions `toContain("Working…")` sur la ligne — cassent aussi (« Working from 0s » ne contient pas « Working… ») | `packages/webui/src/screens/thread/thread-ui.test.tsx:1635,1664` | `expect(root.querySelector(".thread-live")?.textContent ?? "").toContain("Working…")` | vérifié |
| F42 | Cinq assertions `not.toContain("Working…")` (repos, retry, avant envoi) — **ne cassent pas**, mais cessent de garder | `packages/webui/src/screens/thread/thread-ui.test.tsx:1586,1607,1654,1677,1704` | `expect(live).not.toContain("Working…")` | vérifié |
| F43 | Test nommé qui décrit le comportement d'envoi optimiste | `packages/webui/src/screens/thread/thread-ui.test.tsx:1645` | `test("un envoi parti avant tout statut serveur montre Working… (QA-1)", async () => {` | vérifié |
| F44 | Le repos doit rester **strictement vide** | `packages/webui/src/screens/thread/thread-ui.test.tsx:1739` | `expect(idle.root.querySelector(".thread-live")?.textContent).toBe("")` | vérifié |
| F45 | Un seul `.thread-live-text` est admis (pas deux versions de l'état) | `packages/webui/src/screens/thread/thread-ui.test.tsx:1727` | `expect(busy.root.querySelectorAll(".thread-live-text").length).toBe(1)` | vérifié |
| F46 | Contrat de feuille : `justify-self: center`, `justify-content: flex-start`, `width: var(--thread-copy)`, `max-width: 100%`, `padding: 0` | `packages/webui/src/screens/thread/thread-ui.test.tsx:1805-1809` | `expect(live).toContain("justify-self: center")` … `expect(live).toContain("padding: 0")` | vérifié |
| F47 | Contrat de jeton d'espace (valeur littérale verrouillée) | `packages/webui/src/screens/thread/thread-ui.test.tsx:2330` | `expect(tokens).toContain("--space-3: 8px;")` | vérifié |
| F48 | Contrat `:empty` | `packages/webui/src/screens/thread/thread-ui.test.tsx:2327` | `expect(rule(".thread-live:empty")).toContain("min-height: 0")` | vérifié |

**Tests qui casseraient si le texte devient « Working from … »** : `thread-ui.test.tsx:1721` (égalité exacte), `:1635`, `:1664` (sous-chaîne). Les cinq `not.toContain` (F42) resteraient verts.

## Q7 — Accessibilité

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F49 | La ligne **est annoncée** : `role="status"` + `aria-live="polite"` sur le conteneur | `packages/webui/src/screens/thread/parts/ThreadLive.tsx:31` | `<div class="thread-live" role="status" aria-live="polite">` | vérifié |
| F50 | Le spinner est explicitement **hors** de l'annonce, pour ne pas doubler le même état | `packages/webui/src/screens/thread/parts/ThreadLive.tsx:17,36` | `son wrapper est \`aria-hidden\`, le conteneur \`role="status"\` reste le seul à parler` / `<span class="thread-live-spin" aria-hidden="true">` | vérifié |
| F51 | Le CSS documente la même règle : l'annonce reste celle du conteneur | `packages/webui/src/screens/thread/thread.css:206` | `l'annonce reste celle du conteneur \`role="status"\` (le spinner est \`aria-hidden\` dans son wrapper). */` | vérifié |
| F52 | Un test verrouille `aria-live="polite"` | `packages/webui/src/screens/thread/thread-ui.test.tsx:1743` | `expect(idle.root.querySelector('.thread-live[role="status"]')?.getAttribute("aria-live")).toBe("polite")` | vérifié |
| F53 | Le test de D-0014 vérifie que le wrapper du spinner est `aria-hidden="true"` | `packages/webui/src/screens/thread/thread-ui.test.tsx:1725` | `expect(busy.root.querySelector(".thread-live-spin")?.getAttribute("aria-hidden")).toBe("true")` | vérifié |

## Q8 — Jetons d'espacement

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F54 | Échelle complète, 4 px de base | `packages/webui/src/tokens.css:112-120` | `--space-0: 0px;` `--space-1: 2px;` `--space-2: 4px;` `--space-3: 8px;` `--space-4: 12px;` `--space-5: 16px;` `--space-6: 24px;` `--space-7: 32px;` `--space-8: 48px;` | vérifié |
| F55 | La doctrine du bas d'échelle : `2` réservé aux retraits optiques internes, rien entre 32 et 48 | `packages/webui/src/tokens.css:109,110` | `Échelle d'espacement : 4 px de base. \`2\` existe pour les retraits optiques à l'intérieur d'un contrôle` … `Rien entre \`32\` et \`48\`` | vérifié |
| F56 | Deux contrôles liés se touchent à **un** jeton ; un grand vide est un défaut de densité | `packages/webui/AGENTS.md:88` | `- **Pas de vide entre deux contrôles liés.** Un \`TodoStrip\` et son compositeur se touchent à un jeton d'espace ; un grand vide entre eux est un défaut de densité, pas de l'air.` | vérifié |
| F57 | Précédent explicite : un `margin-bottom: var(--space-2)` a été **retiré** du `TodoStrip` parce qu'il produisait 36 px de vide avec la ligne d'état et le compositeur | `packages/webui/src/screens/thread/thread.css:898,899,901` | `` D-0020, mesuré : `margin-bottom: var(--space-2)` + la ligne d'état réservée (`--space-6`) + le `padding-top: var(--space-3)` du compositeur faisaient **36 px** de vide `` / `margin: 0 auto;` | vérifié |
| F58 | La ligne a déjà un `gap: var(--space-2)` en interne (spinner ↔ mot) | `packages/webui/src/screens/thread/thread.css:196` | `gap: var(--space-2);` | vérifié |
| F59 | Un test verrouille la valeur littérale du jeton | `packages/webui/src/screens/thread/thread-ui.test.tsx:2330` | `expect(tokens).toContain("--space-3: 8px;")` | vérifié |

**Échelle, du plus petit au plus grand, et candidats pour « un peu plus bas » depuis l'état actuel (`margin: 0` sur `.thread-live`, F13)** :

| Jeton | Valeur | Candidat « un peu plus bas » ? |
|---|---|---|
| `--space-0` | 0 px | état actuel (aucune marge) |
| `--space-1` | 2 px | premier cran possible ; doctrine : retrait optique interne (F55) |
| `--space-2` | 4 px | cran suivant ; c'est la valeur que D-0020 a **retirée** du `TodoStrip` (F57) |
| `--space-3` | 8 px | un jeton entier ; c'est ce que le compositeur ajoute déjà en `padding-top` selon le commentaire D-0020 (F57) |
| `--space-4` | 12 px | au-delà du « un peu » |
| `--space-5` | 16 px | marge d'un tour utilisateur (`.turn.is-user`, F15) |
| `--space-6` | 24 px | respiration de section ; déjà la `min-height` de la ligne (F12) |
| `--space-7` | 32 px | section |
| `--space-8` | 48 px | section |

## Ce qui manque pour décider

- **Ancrage du départ** : `StreamMessage.created` du dernier message assistant (F19) n'existe qu'une fois le message arrivé ; `StepPart.startedAt` (F22) n'existe qu'au premier pas ; l'instant du passage à `busy` n'est stocké **nulle part** (`ChatState` sans champ d'instant, F21 ; `createSessionRunning` ne rend qu'un booléen, F29). Ces trois sources ne donnent pas la même origine, et une seule doit être retenue.
- **Battement pendant un run sans `step`** : réutiliser `createThreadClock` (F23) ne suffit que si une étape tourne (F24/F25) ; la ligne, elle, s'affiche sur `busy()` (F7). Il faut trancher si l'horloge doit battre sur `busy` ou sur `anyRunning`.
- **Amplitude exacte de la marge** : la note donne l'échelle (F54) et le précédent D-0020 (F57), pas la valeur choisie ; `--space-2` a déjà été retiré à cet endroit de la chaîne.
- **Sort des cinq assertions `not.toContain("Working…")`** (F42) : elles ne cassent pas, donc plus rien ne garantira l'absence du mot au repos (F44 seul reste).

## Angles morts

- Le style du compositeur (`ui/composer/*.css`) n'a pas été localisé : le `padding-top: var(--space-3)` cité par le commentaire D-0020 (`thread.css:899`) n'a **pas** été vérifié dans sa règle source ; le `grep` sur `ui/` n'a rendu aucun `padding-top: var(--space…)` hors `ui/panel.css:60`.
- `.thread-stage` n'a été lu que jusqu'à la ligne 261 : un `gap` déclaré plus bas dans la règle n'est pas exclu (le corps lu s'arrête à `min-height: 0`).
- Aucun rendu réel observé (ni capture, ni mesure de position) : uniquement la feuille CSS et le DOM de test — les x/y ne sont pas constatés.
- `thread-ui.test.tsx` au-delà de la ligne 1820 (contrats de densité et de durée) non lu.
- Le chemin serveur qui émet `step-start`/`step-finish` (`domain/stream.ts:379,417,438`) a été repéré mais pas suivi jusqu'à `transport/` : la forme exacte du payload n'est pas vérifiée ici.

## Suivi

- 2026-11-23 — D-0032 appliquée : `workingSince` (`domain/thread.ts`) + `createLiveClock`/`createLiveFeed` (`runtime.ts`), copie `working`/`workingFor` dans `streamCopy()`, marge `.thread-live:not(:empty) { margin-bottom: var(--space-3) }`.

