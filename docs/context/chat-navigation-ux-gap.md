# Contexte — état réel de la webui : scroll du fil, sélecteur d'agent, animations d'outils, libellés du raisonnement

- **Date**: 2026-11-21
- **Demandeur**: décision `D-0009` (à préparer, aucune tranchée)
- **Périmètre lu**: `packages/webui/src/screens/thread/**`, `packages/webui/src/ui/composer/**`, `packages/webui/src/ui/popover.ts`, `packages/webui/src/screens/home/home.css`, `packages/webui/src/ui/row.css`, `packages/webui/src/tokens.css`, `packages/webui/src/tokens.test.ts`, `packages/webui/src/styles.contract.test.ts`
- **État**: partiel (aucune commande de test exécutée : `bash` refusé par les règles de permission de la session ; `task` interdit par la mission)

## 1. Tableau de synthèse

| Objet | Verdict | Preuve principale |
|---|---|---|
| Scroll du fil | `présent` | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:107` + `packages/webui/src/screens/thread/thread.css:141` |
| Sélecteur d'agent | `partiel` | `packages/webui/src/ui/composer/AgentPicker.tsx:64` + `packages/webui/src/screens/home/home.css:458` |
| Animations des lignes d'outils | `présent` | `packages/webui/src/screens/thread/thread.css:496` |
| Libellés du raisonnement | `présent` | `packages/webui/src/screens/thread/model.ts:105` |
| Jetons de mouvement `--motion-*` | `absent` | `tokens.css` : 0 occurrence (voir A5) |

## 2. Scroll du fil

### 2.1 Rendu et masquage

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F1 | Le fil est rendu dans un conteneur `div.thread-body`, masqué par `display:none` quand la vue Logs est active | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:97,107` | `class="thread-body"` · `style={{ display: props.hidden ? "none" : undefined }}` |
| F2 | Le masquage n'est pas un démontage : `hidden` est une propriété du composant | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:21,26` | `à la conversation sans rechargement ni saut de défilement. `hidden` est donc une propriété, et` · `hidden: boolean` |
| F3 | Le corps masqué porte aussi `aria-hidden` | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:108` | `aria-hidden={props.hidden ? "true" : undefined}` |
| F4 | Les tours sont rendus par `TurnWindow`, pas directement par `ThreadBody` | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:10,124` | `import { TurnWindow } from "./TurnWindow"` · `<TurnWindow` |
| F5 | Les questions en attente sont rendues après le fil, dans un `For` distinct | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:148,150` | `<For each={props.questions}>` |

### 2.2 Position mémorisée / restaurée

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F6 | Lecture de `scrollTop` en `createRenderEffect`, avant peinture, au moment du masquage | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:76,80` | `createRenderEffect(` · `if (hidden && element) savedScroll = element.scrollTop` |
| F7 | Restauration en `createEffect` uniquement sur la transition `true → false` | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:88,90` | `(hidden, previous) => {` · `if (!hidden && previous && element) element.scrollTop = savedScroll` |
| F8 | La raison des deux phases est documentée : un élément masqué répond `scrollTop = 0` | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:52` | `**Deux phases, et c'est le correctif de QA-2** : un élément masqué répond `scrollTop = 0` et ignore` |
| F9 | Le collage au bas écrit `scrollTop` directement, dans une microtâche | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:173` | `body.scrollTop = body.scrollHeight` |
| F10 | La position d'ancrage est ré-enregistrée après collage | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:179` | `anchoredAt = body.scrollTop` |
| F11 | Le relâchement du collage se fait sous un seuil de 40 px | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:71` | `if (body.scrollTop < anchoredAt - 40) sticky = false` |
| F12 | Détection de proximité du bas dans le module runtime | `packages/webui/src/screens/thread/runtime.ts:83` | `return body.scrollHeight - body.scrollTop - body.clientHeight < margin` |
| F13 | Saut explicite début/fin (`start` → 0, sinon fin) | `packages/webui/src/screens/thread/runtime.ts:132` | `body.scrollTo({ top: where === "start" ? 0 : body.scrollHeight })` |
| F14 | Un `scrollTop` local pilote la fenêtre de rendu | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:35,128` | `const [scrollTop, setScrollTop] = createSignal(0)` · `return turnWindow(ids(), heights, scrollTop(), viewport() \|\| 800, OVERSCAN, fallbackHeight())` |
| F15 | La fenêtre est calculée par `turnWindow`, avec bornes `ceiling`/`floor` | `packages/webui/src/screens/thread/window.ts:90,91` | `const ceiling = Math.max(0, scrollTop - overscan)` · `const floor = scrollTop + Math.max(0, viewport) + overscan` |

### 2.3 Fenêtrage : espaceurs en `height`, pas de `content-visibility`

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F16 | Les tours hors fenêtre sont remplacés par deux div `turn-gap` dont la hauteur est en style inline | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:185,187` | `<div class="turn-gap" style={{ height: `${window().before}px` }} aria-hidden="true" />` · `<div class="turn-gap" style={{ height: `${window().after}px` }} aria-hidden="true" />` |
| F17 | Le fenêtrage s'appuie sur `overflow-anchor` du navigateur, sans le déclarer en CSS | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:20,21` | `défilé*, donc ajouter la variation de l'espaceur au `scrollTop` doublerait le mouvement. Le navigateur` · `ancre déjà le contenu au-dessus du viewport (`overflow-anchor`, actif par défaut), ce qui suffit pour` |
| F18 | Hauteurs mesurées par `getBoundingClientRect`, mémoïsées par identifiant de tour | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:144,148` | `const height = node.getBoundingClientRect().height` · `heights.set(id, height)` |
| F19 | Une hauteur de repli est figée quand aucune mesure n'existe | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:120,121` | `if (heights.size === 0) return FALLBACK_HEIGHT` · `frozenFallback = estimateHeight(heights)` |

### 2.4 Propriétés CSS du conteneur de fil

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F20 | `.thread-body` est le conteneur défilant vertical | `packages/webui/src/screens/thread/thread.css:127,141` | `.thread-body {` · `overflow-y: auto;` |
| F21 | Le débordement horizontal est coupé | `packages/webui/src/screens/thread/thread.css:144` | `overflow-x: hidden;` |
| F22 | `.thread-body` est un enfant flexible qui grandit | `packages/webui/src/screens/thread/thread.css:130` | `flex: 1 1 auto;` |
| F23 | `.thread-stage` est positionné, parent du corps | `packages/webui/src/screens/thread/thread.css:115,116` | `.thread-stage {` · `position: relative;` |
| F24 | `.thread-resize` et ses pseudo-éléments sont en `position: absolute` | `packages/webui/src/screens/thread/thread.css:153,154,166,169` | `.thread-resize {` · `position: absolute;` · `.thread-resize::before,` · `position: absolute;` |
| F25 | Les seuls `transform` du fil sont dans les images clés d'entrée | `packages/webui/src/screens/thread/thread.css:473,503` | `transform: translateY(4px);` · `transform: translateY(2px);` |
| F26 | `contain`, `content-visibility`, `will-change` n'apparaissent pas dans `thread.css` | `packages/webui/src/screens/thread/thread.css` (grep, voir A1/A2/A3) | 0 occurrence |
| F27 | Le seul `will-change` du paquet `webui` est hors du fil | `packages/webui/src/ui/row.css:123` | `will-change: transform;` |

## 3. Sélecteur d'agent

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F28 | Le composant est `AgentPicker`, monté par `Composer` | `packages/webui/src/ui/composer/Composer.tsx:12,152` | `import { AgentPicker } from "./AgentPicker"` · `<AgentPicker` |
| F29 | L'ouverture est un `Show` piloté par un signal local | `packages/webui/src/ui/composer/AgentPicker.tsx:27,63` | `const { open, setOpen, ref: popoverRef } = usePopover()` · `<Show when={open()}>` |
| F30 | Le déclencheur est un bouton `aria-haspopup="listbox"` dans l'hôte du popover | `packages/webui/src/ui/composer/AgentPicker.tsx:50,52,54` | `<div class="start-picker" ref={popoverRef}>` · `class="start-chip"` · `aria-haspopup="listbox"` |
| F31 | Le panneau est `div.start-menu` en `role="dialog"`, la liste `ul.start-list` en `role="listbox"` | `packages/webui/src/ui/composer/AgentPicker.tsx:64,66` | `<div class="start-menu" role="dialog" aria-label="Choose an agent">` · `<ul class="start-list" role="listbox" aria-label="Agents">` |
| F32 | Les options sont rendues par un `For` sur la liste filtrée, plus une entrée « Default agent » fixe | `packages/webui/src/ui/composer/AgentPicker.tsx:76,80` | `<span class="start-option-name">Default agent</span>` · `<For each={filtered()}>` |
| F33 | Le menu s'ouvre **sous** le déclencheur : `top: calc(100% + …)`, `left: 0` | `packages/webui/src/screens/home/home.css:458,460,461` | `.start-menu {` · `top: calc(100% + var(--space-2));` · `left: 0;` |
| F34 | Le panneau est `position: absolute` par rapport à `.start-picker` en `position: relative` | `packages/webui/src/screens/home/home.css:454,455,459` | `.start-picker {` · `position: relative;` · `position: absolute;` |
| F35 | Le `z-index` du panneau est 30 | `packages/webui/src/screens/home/home.css:462` | `z-index: 30;` |
| F36 | Le panneau a une largeur fixe de 280 px | `packages/webui/src/screens/home/home.css:466` | `width: 280px;` |
| F37 | La liste défile : `max-height: 260px` + `overflow-y: auto` | `packages/webui/src/screens/home/home.css:549,553,556` | `.start-list {` · `max-height: 260px;` · `overflow-y: auto;` |
| F38 | Seuls les pickers **modèle** et **variante** inversent le panneau vers le haut ; l'agent n'a pas de variante de classe | `packages/webui/src/screens/home/home.css:478,479,480,487,488,489` | `.start-picker-model .start-menu {` · `top: auto;` · `bottom: calc(100% + var(--space-2));` · `.start-picker-variant .start-menu {` |
| F39 | Le popover ne contient aucune logique de position : signal `open`, fermeture sur `pointerdown` en capture et `Échap` | `packages/webui/src/ui/popover.ts:20,21,24` | `export function usePopover() {` · `const [open, setOpen] = createSignal(false)` · `const close = () => setOpen(false)` |
| F40 | Le seul `scrollIntoView` du périmètre est dans `ModelPicker`, sur navigation clavier | `packages/webui/src/ui/composer/ModelPicker.tsx:84` | `target?.scrollIntoView({ block: "center" })` |
| F41 | `AgentPicker` ne touche ni `scrollTop`, ni `scrollTo`, ni `scrollIntoView` | `packages/webui/src/ui/composer/AgentPicker.tsx` (grep, voir A7) | 0 occurrence |

## 4. Lignes d'outils

### 4.1 Structure

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F42 | Une étape est un `details.step` dont la classe porte l'état | `packages/webui/src/screens/thread/parts/StepLine.tsx:99,100` | `class="step"` · `classList={{ [`is-${props.step.state}`]: true }}` |
| F43 | L'en-tête est un `summary.step-head` | `packages/webui/src/screens/thread/parts/StepLine.tsx:107` | `<summary class="step-head">` |
| F44 | Le spinner de ligne est `GlyphSpinner` en classe `step-live`, monté sous `Show` | `packages/webui/src/screens/thread/parts/StepLine.tsx:112,113` | `<Show when={spinner()}>` · `<GlyphSpinner class="step-live" />` |
| F45 | Le prédicat du spinner couvre `running` et `pending` | `packages/webui/src/screens/thread/parts/StepLine.tsx:90,91` | `const spinner = () => {` · `const active = props.step.state === "running" \|\| props.step.state === "pending"` |
| F46 | `TraceList` aiguille par clé stable et injecte `liveId` aux deux lignes | `packages/webui/src/screens/thread/parts/TraceList.tsx:44,56,57` | `<For each={keys()}>` · `<StepLine step={value().step} now={props.now} liveId={props.liveId} />` · `<ReasoningLine block={value().block} liveId={props.liveId} />` |
| F47 | `.step-live` ne règle que la place dans la ligne | `packages/webui/src/screens/thread/thread-steps.css:141,144` | `.step-live {` · `flex: 0 0 auto;` |
| F48 | `.turn-trace-live` ne règle que la place dans l'en-tête de trajectoire | `packages/webui/src/screens/thread/thread-steps.css:150,151` | `.turn-trace-live {` · `flex: 0 0 auto;` |
| F49 | Le tour porte un `span.turn-live` décoratif | `packages/webui/src/screens/thread/parts/Turn.tsx:91` | `<span class="turn-live" aria-hidden="true" />` |
| F50 | `.turn-live` n'a **aucune** règle CSS dans `packages/webui/src` | voir A6 | 0 occurrence |
| F51 | La classe d'état vivant du tour est `is-live` | `packages/webui/src/screens/thread/parts/Turn.tsx:82` | `classList={{ "is-live": streaming(), "is-reverted": marked() }}` |

### 4.2 Combien d'indicateurs simultanés

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F52 | `activeLive` retourne **un seul** indicateur : `step` prioritaire, sinon `reasoning` | `packages/webui/src/screens/thread/liveness.ts:50,51,64` | `let step: LiveIndicator \| undefined` · `let reasoning: LiveIndicator \| undefined` · `return step ?? reasoning` |
| F53 | Le dernier step actif écrase le précédent dans la boucle | `packages/webui/src/screens/thread/liveness.ts:54,56,57` | `if (entry.kind === "step") {` · `if ((state === "running" \|\| state === "pending") && entry.step.id) {` · `step = { kind: "step", id: entry.step.id }` |
| F54 | Un raisonnement n'est candidat que s'il est `streaming` | `packages/webui/src/screens/thread/liveness.ts:59,60` | `} else if (entry.kind === "reasoning" && entry.block.streaming && entry.block.id) {` · `reasoning = { kind: "reasoning", id: entry.block.id }` |
| F55 | La règle « au plus un indicateur » est motivée par deux `GlyphSpinner` et deux minuteurs de 80 ms simultanés | `packages/webui/src/screens/thread/liveness.ts:9,10,11` | `*  - **au plus un indicateur par session** (`activeLive`). Une étape d'outil en cours et un` · `*    raisonnement en cours montaient chacun leur `GlyphSpinner` : deux animations simultanées pour un` |

### 4.3 Animations et transitions existantes

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F56 | Animation d'arrivée d'un tour : `turn-in`, 160 ms, `ease-out`, `both`, sous `no-preference` | `packages/webui/src/screens/thread/thread.css:464,466` | `@media (prefers-reduced-motion: no-preference) {` · `animation: turn-in 160ms ease-out both;` |
| F57 | Images clés `turn-in` : opacité 0→1 et `translateY(4px)`→`none` | `packages/webui/src/screens/thread/thread.css:470,472,473` | `@keyframes turn-in {` · `opacity: 0;` · `transform: translateY(4px);` |
| F58 | Animation d'arrivée des **lignes** : `line-in` 160 ms `ease-out` sur `.step`, `.turn-reasoning`, et le texte des tours non vivants | `packages/webui/src/screens/thread/thread.css:492,493,494,495,496` | `@media (prefers-reduced-motion: no-preference) {` · `.step,` · `.turn-reasoning,` · `.turn:not(.is-live) .turn-text {` · `animation: line-in 160ms ease-out both;` |
| F59 | Images clés `line-in` : `translateY(2px)` | `packages/webui/src/screens/thread/thread.css:500,503` | `@keyframes line-in {` · `transform: translateY(2px);` |
| F60 | Animation mot par mot : `word-in` 220 ms `ease-out` sur `.turn-text-tail .word` | `packages/webui/src/screens/thread/thread.css:681,683` | `@media (prefers-reduced-motion: no-preference) {` · `animation: word-in 220ms ease-out both;` |
| F61 | Animation d'attente de l'écran : `thread-loading-spin` 1,1 s `linear` infinie | `packages/webui/src/screens/thread/thread.css:281` | `animation: thread-loading-spin 1.1s linear infinite;` |
| F62 | Cette attente est coupée sous `prefers-reduced-motion: reduce` | `packages/webui/src/screens/thread/thread.css:308,310` | `@media (prefers-reduced-motion: reduce) {` · `animation: none;` |
| F63 | Le spinner de ligne réutilise `ui-spinner` (900 ms selon le commentaire) | `packages/webui/src/screens/thread/parts/StepLine.tsx:110` | `réutilise `ui-spinner` (900 ms, coupée sous `prefers-reduced-motion`) : rien de nouveau à` |
| F64 | Il n'existe **aucune** `transition` dans `thread.css` ni `thread-steps.css` | `packages/webui/src/screens/thread/thread.css:200` (prose) + grep (A8) | `Pas de transition : le fil n'anime rien (ADR-013). La bascule est nette, et comme elle ne joue que` |
| F65 | Le texte en cours est exclu de `line-in` pour éviter le rejeu par delta | `packages/webui/src/screens/thread/thread.css:486,495` | `- le texte **en cours** est exclu (`.turn:not(.is-live)`) : `ui/Markdown` recrée ses nœuds à chaque` |
| F66 | Le marquee de `row.css` (`ui-marquee` 6 s) existe hors du fil | `packages/webui/src/ui/row.css:141,152` | `animation: ui-marquee 6s ease-in-out infinite alternate;` · `@keyframes ui-marquee {` |

## 5. Libellés du raisonnement

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F67 | Le contrat de copie déclare trois champs de raisonnement | `packages/webui/src/screens/thread/model.ts:68,70,72` | `reasoningLabel: string` · `reasoningThinking: string` · `reasoningThought: string` |
| F68 | Valeurs : libellé `Analysis`, état en cours `processing`, état fini `processed` | `packages/webui/src/screens/thread/model.ts:105,106,107` | `reasoningLabel: "Analysis",` · `reasoningThinking: "processing",` · `reasoningThought: "processed",` |
| F69 | La ligne de raisonnement compose libellé + état | `packages/webui/src/screens/thread/parts/ReasoningLine.tsx:87,89` | `<span class="turn-reasoning-label">{copy.reasoningLabel}</span>` · `{running() ? copy.reasoningThinking : copy.reasoningThought}` |
| F70 | Une variante de raisonnement par défaut s'appelle aussi « Analysis » | `packages/webui/src/ui/composer/variants.ts:17,19` | `/** Le libellé d'une variante : `default` se dit « Analysis » sur la pastille, jamais « défaut ». */` · `return variant === DEFAULT_VARIANT ? "Analysis" : variant` |
| F71 | Les libellés d'accessibilité du picker de variante disent « Analysis effort » / « Analysis variants » | `packages/webui/src/ui/composer/VariantPicker.tsx:42,51` | `aria-label="Analysis effort"` · `<div class="start-list" role="listbox" aria-label="Analysis variants">` |
| F72 | Le texte de raisonnement à taille connue est `Analysis · N characters` | `packages/webui/src/screens/thread/model.ts:104` | `reasoning: (chars) => `Analysis · ${chars} characters`,` |
| F73 | Le mot `thinking`/`thought` est scanné par une expression dédiée | `packages/webui/src/screens/thread/copy-guard.test.ts:167` | `const COGNITION = /\b(?:thinking\|thought\|thinks\|understands?)\b/i` |
| F74 | Le test interdit la cognition dans le texte rendu | `packages/webui/src/screens/thread/copy-guard.test.ts:186` | `expect(view.text).not.toMatch(COGNITION)` |
| F75 | Le test vérifie que le scan mord (contrôle négatif) | `packages/webui/src/screens/thread/copy-guard.test.ts:188,189,190` | `expect(COGNITION.test("the model is thinking")).toBe(true)` · `expect(COGNITION.test("thought for 3s")).toBe(true)` |
| F76 | Le test vérifie que la copie réelle ne mord pas (contrôle positif) | `packages/webui/src/screens/thread/copy-guard.test.ts:192` | `expect(COGNITION.test("Analysis processed 17 characters")).toBe(false)` |
| F77 | L'en-tête du fichier dit que `thinking`/`thought` ne sont **pas** dans la liste `JARGON` mais relèvent d'`AC-13`/L6 | `packages/webui/src/screens/thread/copy-guard.test.ts:24` | `*  - **`thinking` / `thought` ne sont pas testés ici.** Ils appartiennent à `AC-13` / L6 ; les` |
| F78 | La liste `JARGON` elle-même interdit `loaded`, `Injecting`, `step-start`, `step-finish`, `tool`, `reasoning` | `packages/webui/src/screens/thread/copy-guard.test.ts:91,92,93,95,96` | `{ id: "loaded", pattern: /\bloaded\b/i },` · `{ id: "tool", pattern: /\btool\b/i },` · `{ id: "reasoning", pattern: /\breasoning\b/i },` |
| F79 | Un cas reste non implémenté dans le fichier de garde | `packages/webui/src/screens/thread/copy-guard.test.ts:255` | `test.todo("un pas sans nom d'outil ne doit pas afficher le type de part — observed=\"Input · tool\"")` |

## 6. Motion system

| # | Fait | Preuve | Extrait |
|---|---|---|---|
| F80 | `tokens.css` ne contient aucun jeton de mouvement (ni durée, ni courbe) | `packages/webui/src/tokens.css` (grep, A5) | 0 occurrence de `motion`/`duration`/`ease` |
| F81 | Les durées sont donc des littéraux, dispersés par feuille | `packages/webui/src/screens/thread/thread.css:466,683` · `packages/webui/src/ui/row.css:141` | `animation: turn-in 160ms ease-out both;` · `animation: word-in 220ms ease-out both;` · `animation: ui-marquee 6s ease-in-out infinite alternate;` |
| F82 | `prefers-reduced-motion` est traité par média, deux formes coexistent : `no-preference` (animation conditionnelle) et `reduce` (animation coupée) | `packages/webui/src/screens/thread/thread.css:464,308` | `@media (prefers-reduced-motion: no-preference) {` · `@media (prefers-reduced-motion: reduce) {` |
| F83 | Couverture `prefers-reduced-motion` hors fil | `packages/webui/src/ui/row.css:138` · `packages/webui/src/screens/rail/rail-row.css:80` · `packages/webui/src/ui/measures.css:76` · `packages/webui/src/shell/shell.css:42` · `packages/webui/src/ui/tooltip.css:44` | `@media (prefers-reduced-motion: no-preference) {` (5 feuilles) |
| F84 | Le contrat de styles ne teste que couleurs, rayons, tailles de police et jetons définis | `packages/webui/src/styles.contract.test.ts:75,88,95,106` | `test("aucune couleur littérale hors de :root", () => {` · `test("aucun rayon littéral hors de :root", () => {` · `test("tout jeton référencé est défini", () => {` |
| F85 | Le contrat de jetons ne teste que les échelles d'espacement et de rayon | `packages/webui/src/tokens.test.ts:47,55,67,75` | `test("aucun espacement hors échelle", () => {` · `test("aucun rayon hors échelle", () => {` |
| F86 | Aucune assertion de ces deux fichiers ne porte sur une durée ou une animation | `packages/webui/src/styles.contract.test.ts` · `packages/webui/src/tokens.test.ts` (grep `motion\|animation\|keyframes\|duration`) | 0 match dans les deux fichiers |

## 7. Tests existants qui contraignent un changement

| # | Assertion exacte | Preuve | Effet contraignant (factuel) |
|---|---|---|---|
| F87 | « au repos, aucun indicateur, même si une étape est restée running » : `expect(activeLive(turns, "idle")).toBeUndefined()` | `packages/webui/src/screens/thread/liveness.test.ts:48,50,51` | tout indicateur doit rester muet hors `busy`/`retry` |
| F88 | « deux étapes en cours : une seule, la dernière » : `toEqual({ kind: "step", id: "b" })` | `packages/webui/src/screens/thread/liveness.test.ts:54,61` | un second spinner simultané casse ce test |
| F89 | Le dernier step est cherché dans tous les tours | `packages/webui/src/screens/thread/liveness.test.ts:64,69` | la sélection ne peut pas se limiter au dernier tour |
| F90 | `expect(view.text).not.toMatch(COGNITION)` + contrôle positif `"Analysis processed 17 characters"` → `false` | `packages/webui/src/screens/thread/copy-guard.test.ts:186,192` | `thinking`/`thought` interdits à l'écran |
| F91 | « K parts tool rendent exactement K lignes d'action » : `toBe(parts.length)` puis `toBe(3)` | `packages/webui/src/screens/thread/density.test.tsx:80,86,87` | un outil = une ligne, pas de ligne agrégée |
| F92 | Une part non-outil n'ajoute aucune ligne : `toBe(1)` | `packages/webui/src/screens/thread/density.test.tsx:116,124` | pas de ligne décorative pour les parts non-outil |
| F93 | Au repos zéro bruit : `NOISE = '[class*="badge"], [class*="pill"], [class*="count"], .turn-live'` → `toBe(0)` | `packages/webui/src/screens/thread/density.test.tsx:73,134,149` | `.turn-live` doit rester absent au repos |
| F94 | Contrôle positif du bruit : `.turn-live` présent une fois en vivant | `packages/webui/src/screens/thread/density.test.tsx:142,143` | `.turn-live` doit exister exactement une fois quand ça travaille |
| F95 | Le test de bruit *n'est pas* satisfait par une absence totale : il exige les deux états | `packages/webui/src/screens/thread/density.test.tsx:138,148` | supprimer `.turn-live` casserait le test positif |
| F96 | « le defilement du fil survit a l aller-retour Logs (QA-2) » ; `expect(body.scrollTop).toBe(512)` au retour | `packages/webui/src/screens/thread/thread-ui.test.tsx:777,812` | toute nouvelle logique de scroll doit préserver ce retour |
| F97 | Le corps ne doit pas être démonté : `expect(root.querySelectorAll(".turn").length).toBe(1)` et aucun appel REST | `packages/webui/src/screens/thread/thread-ui.test.tsx:814,815` | remonter les tours à la bascule casse ce test |
| F98 | Le test simule le navigateur : `display: none` ⇒ `scrollTop` lu à 0 et écriture ignorée | `packages/webui/src/screens/thread/thread-ui.test.tsx:791,793,795` | la lecture doit rester en `createRenderEffect` avant masquage |
| F99 | Le nombre de nœuds d'une ligne est plafonné | `packages/webui/src/screens/thread/density.test.tsx:209,210` | ajouter un nœud par ligne entre dans ce budget |

## 8. Absences vérifiées

| # | Ce qui est absent | Recherche | Résultat |
|---|---|---|---|
| A1 | `content-visibility` | `grep -n "content-visibility\|overflow-anchor\|scroll-behavior\|will-change\|contain:\|scrollIntoView\|virtual"` dans `packages/webui/src` (`*.css`) | 1 match, `ui/row.css:123` (`will-change`) ; 0 `content-visibility` |
| A2 | `overflow-anchor` déclaré en CSS | même recherche, `*.css` + `*.tsx` | 0 en CSS ; 1 mention en prose `parts/TurnWindow.tsx:21` |
| A3 | `scroll-behavior` | même recherche, `*.css` | 0 occurrence |
| A4 | `virtual` / virtuel nommé | même recherche, `*.css` et `*.tsx` | 0 occurrence (le fenêtrage s'appelle `turnWindow`) |
| A5 | Jetons `--motion-*`, durées, courbes dans `tokens.css` | `grep -n "motion\|duration\|ease\|spinner"` dans `packages/webui/src/tokens.css` | 0 occurrence |
| A6 | Règle CSS pour `.turn-live` | `grep -n "turn-live"` dans `packages/webui/src` (`*.css`) | 0 occurrence |
| A7 | Défilement programmé côté `AgentPicker` | `grep -n "scrollIntoView\|scrollTop\|scrollTo"` dans `packages/webui/src/ui/composer` | 1 match, `ModelPicker.tsx:84` ; 0 dans `AgentPicker.tsx` |
| A8 | `transition` dans le fil | `grep -n "transition"` dans `screens/thread/thread.css` et `thread-steps.css` | 0 occurrence (une phrase de prose `thread.css:200` dit qu'il n'y en a pas) |
| A9 | Classe de variante `start-picker-agent` / `start-menu-agent` | `grep -n "start-menu\|start-picker"` dans `packages/webui/src` (`*.css`) | 0 `agent` ; seules `-model` et `-variant` existent |
| A10 | `flip` / `autoPlacement` dans les pickers du compositeur | `grep -n "flip\|autoPlacement\|absolute\|bottom-\|max-height\|z-index"` dans `packages/webui/src/ui/composer` (`*.tsx`) | 0 `flip`, 0 `autoPlacement` ; 1 match (`Composer.tsx:111`, prose) |
| A11 | `@keyframes`/`animation` dans `thread-steps.css` | `grep -n "animation\|transition\|@keyframes"` dans `screens/thread/thread-steps.css` | 0 règle ; 3 mentions de commentaire (`138`, `142`, `148`) |

## 9. Limites du relevé

- **Aucune commande de test n'a été exécutée.** Le shell est refusé par la configuration de permissions de la session (seules `git log|show|diff|status` sont autorisées ; l'appel a été rejeté deux fois). Les affirmations sur les tests portent sur leur **source**, pas sur un résultat vert ou rouge.
- **Aucun navigateur.** Je n'ai pas observé : le saut de défilement réel au retour de Logs, le débordement du menu agent quand le compositeur est près du bas de la fenêtre, ni le repaint produit par `turn-in`/`line-in` sur une liste fenêtrée.
- `ThreadBody.tsx` a été lu de façon partielle (lignes 1–153 non restituées intégralement par l'outil) : les faits cités viennent de relevés ligne à ligne, pas d'une lecture continue. Les lignes 11–50 (déclaration des props) ne sont **pas** couvertes.
- `TurnWindow.tsx` n'est couvert que par ses lignes citées (20–21, 35, 40, 47, 56, 61, 69, 71, 79, 114, 120–128, 144–148, 173, 176, 179, 185, 187) ; les lignes intermédiaires ne sont pas rapportées.
- `model.ts` n'est lu qu'à partir de la ligne 50 ; `domain/stream.ts` n'est couvert que par grep (21 occurrences, aucune de défilement) — pas de lecture continue.
- `packages/ui` (bibliothèque de composants séparée, `popover.tsx`/`popover.css`) est hors périmètre : le placement du popover de la **webui** vient de `ui/popover.ts`, qui ne positionne rien.
- Le composant `ui/glyph-spinner` n'a pas été lu : la durée de 900 ms est citée depuis un commentaire (`StepLine.tsx:110`), pas depuis sa règle.
- La ligne 24 de `copy-guard.test.ts` (« `thinking`/`thought` ne sont pas testés ici ») et les lignes 167–192 (qui les testent) ne se contredisent pas dans les faits relevés : la première parle de la liste `JARGON`, la seconde d'une expression `COGNITION` distincte. Je n'ai pas lu le fichier entier pour établir qu'aucune troisième règle n'existe.

relevé complet : **non** — les points incertains sont (a) l'existence d'un `flip` de menu hors `packages/webui` (non cherché), (b) le comportement réel du défilement sans navigateur, (c) l'absence de troisième scan de jargon dans `copy-guard.test.ts`, (d) la durée exacte de `ui-spinner`.
