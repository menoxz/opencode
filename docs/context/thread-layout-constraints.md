# Contraintes de layout du fil

- **Date**: 2026-11-23
- **Demandeur**: mission `thread-layout-constraints` (D-0030 à venir, aucune décision existante appliquée)
- **Périmètre lu**: `packages/webui/src/screens/thread/**` (`.tsx`, `.css`), `packages/webui/src/app.tsx`, `packages/webui/src/shell/Shell.tsx`, `packages/webui/src/shell/shell.css`, `packages/webui/src/tokens.css`, `packages/webui/src/ui/measures.css`, `packages/webui/AGENTS.md`, `git log/show/diff` sur `packages/webui/src/screens/thread`
- **État**: partiel (valeurs calculées depuis la source ; aucune mesure navigateur)

## Q1 — Chaîne de largeur du fil

| # | Fait | Preuve (chemin:ligne) | Extrait | Valeur |
|---|---|---|---|---|
| F1 | La coquille est une grille à deux colonnes : rail fixe + contenu élastique. | `packages/webui/src/shell/shell.css:29` | « grid-template-columns: var(--rail-w) minmax(0, 1fr); » | rail = 280 px (`shell.css:12`) ; contenu = `1fr` |
| F2 | `.app-main` empile header / contenu / footer et n'impose aucune largeur. | `packages/webui/src/shell/shell.css:101` | « grid-template-rows: auto minmax(0, 1fr) auto; » | `min-width: 0` (`:102`) |
| F3 | `.app-content` porte le retrait horizontal de tous les écrans. | `packages/webui/src/shell/shell.css:130` | « padding: var(--space-8) var(--space-6); » | 48 px haut/bas, 24 px gauche/droite |
| F4 | Le cadre de lecture général plafonne tout enfant direct de `.app-content`. | `packages/webui/src/shell/shell.css:143` | « max-width: var(--measure); » | 780 px (`shell.css:16`), `margin: 0 auto` (`:145`) |
| F5 | **Pour le fil seulement**, ce plafond est annulé et le padding retiré. | `packages/webui/src/screens/thread/thread.css:43` | « max-width: none; » | padding `0` (`:44`), `height: 100%` (`:45`), `min-height: 0` (`:46`) |
| F6 | `.thread` est une grille en 4 rangées qui occupe toute la place restante. | `packages/webui/src/screens/thread/thread.css:51` | « grid-template-rows: auto minmax(0, 1fr) auto auto; » | `width: 100%` (`:56`), `height: 100%` (`:57`) |
| F7 | `.thread` centre horizontalement **tous** ses enfants. | `packages/webui/src/screens/thread/thread.css:55` | « justify-items: center; » | — |
| F8 | `.thread-stage` est la colonne de lecture : largeur réglable, jamais au-delà du parent. | `packages/webui/src/screens/thread/thread.css:258` | « width: var(--thread-copy); » | `max-width: 100%` (`:259`), `justify-self: center` (`:255`) |
| F9 | La largeur de lecture par défaut est `80ch`. | `packages/webui/src/screens/thread/thread.css:13` | « --thread-copy: 80ch; » | 80ch |
| F10 | Cette valeur est réécrite en px par le réglage persistant ; plancher 320 px. | `packages/webui/src/screens/thread/width.ts:67` | « const style = () => `--thread-copy: ${width() === undefined ? "80ch" : `${width()}px`}` » | `THREAD_MIN = 320` (`width.ts:24`) ; plafond `room()` (`:61`) |
| F11 | `.thread-body` remplit la scène et porte le retrait du texte. | `packages/webui/src/screens/thread/thread.css:279` | « width: 100%; » | `min-width: 0` (`:280`), `padding: 4px 24px 16px` (`:287`) |
| F12 | Le corps ne défile **jamais** horizontalement. | `packages/webui/src/screens/thread/thread.css:292` | « overflow-x: hidden; » | vertical : `overflow-y: auto` (`:289`) |
| F13 | Chaque tour est plafonné à la largeur de lecture. | `packages/webui/src/screens/thread/thread.css:479` | « max-width: var(--thread-copy); » | 80ch (ou px réglés) |
| F14 | Un prompt utilisateur a une largeur propre, plus étroite. | `packages/webui/src/screens/thread/thread.css:502` | « width: fit-content; » | `max-width: var(--turn-user-w)` = 620 px (`:503`, `:17`) |
| F15 | Les cartes de contrôle reprennent la même largeur de lecture. | `packages/webui/src/screens/thread/thread-controls.css:15` | « max-width: var(--thread-copy); » | — |
| F16 | L'échec d'étape est borné à 32ch (donnée copiable, pas prose). | `packages/webui/src/screens/thread/thread-steps.css:213` | « max-width: 32ch; » | 32ch |

**Où le contenu cesse de s'étendre** : à la colonne `.thread-stage`, jamais au-delà.

```
available = viewport − 280 (rail) − 48 (padding .app-content)
W_stage   = min(80ch, available)            // puis min(px réglé, room())
W_texte   = W_stage − 48                     // padding .thread-body 24 + 24
écart bord droit = 24 + (available − W_stage) / 2
```

Le fil ne s'élargit **pas** avec la fenêtre dès que `available ≥ 80ch` : le bloc reste centré et l'écart au bord droit croît de la moitié du surplus.

## Q2 — Coquille : comment la colonne du fil est dimensionnée

| # | Fait | Preuve (chemin:ligne) | Extrait | Valeur |
|---|---|---|---|---|
| F17 | `app.tsx` monte `<Shell>` puis `<Thread>` comme enfant de la coquille ; aucune largeur n'est passée. | `packages/webui/src/app.tsx:462` | « <Shell » | `<Thread …>` à `app.tsx:646`, props = `sessionId/title/onBack/onActivity` seulement |
| F18 | Le contenu de la coquille est un `<main class="app-content">`. | `packages/webui/src/shell/Shell.tsx:49` | « <main class="app-content">{props.children}</main> » | — |
| F19 | La colonne vient de la grille `.app`, pas d'un composant. | `packages/webui/src/shell/shell.css:29` | « grid-template-columns: var(--rail-w) minmax(0, 1fr); » | 280 px + 1fr |
| F20 | Le `max-width` de lecture (~780 px) existe mais vise les écrans qui ne l'annulent pas. | `packages/webui/src/shell/shell.css:143` | « max-width: var(--measure); » | 780 px ; annulé pour le fil par F5 |
| F21 | La vraie largeur fixe du fil est `--thread-copy`, pas `--measure`. | `packages/webui/src/screens/thread/thread.css:13` | « --thread-copy: 80ch; » | 80ch ≈ largeur de lecture de la prose |

Pas de grille à colonnes fixes pour le fil : une seule colonne élastique (`1fr`), dont l'enfant `.thread-stage` s'auto-plafonne à `--thread-copy`.

## Q3 — Vue sous-agents

| # | Fait | Preuve (chemin:ligne) | Extrait | Valeur |
|---|---|---|---|---|
| F22 | Le panneau est une surface fixée au bord droit, largeur pilotée par un jeton. | `packages/webui/src/screens/thread/thread.css:1440` | « width: var(--agents-width); » | `position: fixed; top/right/bottom: 0` (`:1433-1436`) |
| F23 | Le jeton par défaut vaut 560 px. | `packages/webui/src/tokens.css:21` | « --agents-width: 560px; » | 560 px |
| F24 | La valeur réelle vient de l'état, posée en style inline. | `packages/webui/src/screens/thread/parts/SubagentsPanel.tsx:40` | « style={{ "--agents-width": `${props.state.width()}px` }} » | — |
| F25 | Bornes du réglage : 260–640 px, défaut 560. | `packages/webui/src/screens/thread/agents-state.ts:20` | « export const AGENTS_MIN = 260 » | `AGENTS_MAX = 640` (`:21`), `AGENTS_DEFAULT = 560` (`:23`), clamp `:83` |
| F26 | Ouvrir le panneau réserve sa largeur à droite du fil. | `packages/webui/src/screens/thread/thread.css:1381` | « padding-right: var(--agents-width); » | sélecteur `.thread.is-agents-open` (`:1380`) |
| F27 | Le corps de la feuille ajoute 8 px de retrait horizontal et défile. | `packages/webui/src/screens/thread/thread.css:1506` | « padding: var(--space-2) var(--space-3); » | 4px / 8px ; `overflow-y: auto` (`:1507`) |
| F28 | `.subagents-map` n'a **aucune** règle de largeur : il remplit son parent, avec 8 px de padding. | `packages/webui/src/screens/thread/thread.css:1786` | « padding: var(--space-3); » | `display: flex; flex-direction: column; gap: 4px` (`:1782-1784`) |
| F29 | Chaque nœud s'indente vers la droite de 16 px par niveau. | `packages/webui/src/screens/thread/thread.css:1797` | « margin: 0 0 0 calc(var(--sub-depth) * var(--space-5)); » | `--space-5` = 16 px (`tokens.css:117`) |
| F30 | Constantes géométriques de la carte. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:15` | « const ROW = 56 » | `NODE = 48` (`:16`), `GUTTER = 12` (`:17`) |
| F31 | La gouttière gauche est bornée à 2 px minimum. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:67` | « const gutter = boxes.length > 0 ? Math.max(2, Math.min(...boxes.map((entry) => entry.left)) - GUTTER) : 2 » | `gutter = max(2, min(left) − 12)` |
| F32 | Le couloir s'arrête 2 px avant la boîte la plus à gauche. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:77` | « const corridor = boxes.length > 0 ? Math.min(...boxes.map((entry) => entry.left)) - 2 : gutter » | `corridor = min(left) − 2` |
| F33 | Le pas de voie est nul pour une seule arête. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:78` | « const laneStep = edges.length > 1 ? Math.max(0, corridor - gutter) / (edges.length - 1) : 0 » | `laneStep = max(0, corridor−gutter)/(n−1)`, sinon `0` |
| F34 | Chaque arête descend sur son abscisse de voie. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:82` | « const laneX = gutter + lane * laneStep » | — |

Valeurs dérivées (formules) :
- largeur de la carte = 560 − 2×8 (`agents-body`) = **544 px** ; contenu = 544 − 2×8 (`subagents-map`) = **528 px** ;
- largeur d'un nœud = **528 − 16 × depth** ;
- avec un nœud de profondeur 0, `min(left) = 8` ⇒ `gutter = max(2, −4) = 2`, `corridor = 6`, `laneStep = 4/(n−1)` ;
- `laneStep = 0` ⇔ `n ≤ 1` **ou** `corridor ≤ gutter` (clamp `max(0, …)`), soit `min(left) − 2 ≤ gutter`, réalisé pour `min(left) ≤ 4`.

## Q4 — Hauteur du fil

| # | Fait | Preuve (chemin:ligne) | Extrait | Valeur |
|---|---|---|---|---|
| F35 | La hauteur de ligne du harnais est un jeton unique. | `packages/webui/src/ui/measures.css:20` | « --row-h: 40px; » | 40 px (`--control-h: 40px`, `:16`) |
| F36 | Le corps du fil occupe la rangée élastique du fil. | `packages/webui/src/screens/thread/thread.css:51` | « grid-template-rows: auto minmax(0, 1fr) auto auto; » | seule la rangée 2 est flexible |
| F37 | Les vues de la scène héritent d'une hauteur pleine et ne dépassent pas. | `packages/webui/src/screens/thread/thread.css:269` | « .thread-stage > :not(.thread-resize) » | `flex: 1 1 auto; min-height: 0; height: 100%` (`:270-272`) |
| F38 | Le corps est un conteneur flex à hauteur bornée qui défile. | `packages/webui/src/screens/thread/thread.css:288` | « min-height: 0; » | `overflow-y: auto` (`:289`) |
| F39 | Masqué (vue enfant active ou `Logs`), le corps est en `display: none` — donc de hauteur nulle. | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:201` | « style={{ display: props.hidden ? "none" : undefined }} » | `class="thread-body"` à `:191` ; `hidden` en prop (`:26`) |
| F40 | Les tours non montés sont remplacés par des espaceurs de hauteur estimée figée. | `packages/webui/src/screens/thread/window.ts:19` | « export const FALLBACK_HEIGHT = 160 » | `OVERSCAN = 600` (`:22`) |
| F41 | Le bandeau de la feuille a la hauteur d'une ligne du rail. | `packages/webui/src/screens/thread/thread.css:1465` | « min-height: var(--row-h); » | 40 px |
| F42 | Le corps de la feuille partage la hauteur restante et défile. | `packages/webui/src/screens/thread/thread.css:1505` | « flex: 1 1 auto; » | `overflow-y: auto` (`:1507`) |

Ce qui **fige la hauteur** : `.thread-body` reçoit `height: 100%` de la scène (F37) et `overflow-y: auto` (F38) ; il ne grandit donc jamais avec son contenu — il défile. `min-height: 0` sur le fil (`thread.css:58`), la scène (`:260`) et le corps (`:288`) empêche toute expansion par le contenu (min-content).

## Q5 — A/B historique (depuis `3875d9d45`)

| # | Fait | Preuve | Extrait | Avant → après |
|---|---|---|---|---|
| F43 | Trois commits touchent le dossier ; aucun ne modifie un `.css`. | `git show --stat 4be02b5c1` ; `5d195731e` ; `3875d9d45` | « ThreadBody.tsx \| 9 +++++- », « SubagentMap.tsx \| 39 +++++---- », « Thread.tsx \| 19 +++++--- » | fichiers touchés : `.tsx` + tests seulement |
| F44 | Le diff cumulé depuis `3875d9d45` ne contient aucune règle de largeur/hauteur. | `git diff --stat 3875d9d45..HEAD -- packages/webui/src/screens/thread` | « 6 files changed, 299 insertions(+), 35 deletions(-) » | 6 fichiers `.tsx`/`test.tsx`, aucun `.css` |
| F45 | Seule propriété horizontale changée : l'abscisse des segments verticaux de la carte. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:82` + `git show 5d195731e` | « const laneX = gutter + lane * laneStep » | avant : `${gutter},${parent.bottom}` pour toutes les arêtes ; après : `laneX` par arête (commit `5d195731e`) |
| F46 | Le commit de voie déclare explicitement que gouttière, boîtes et trait sont inchangés. | `git show 5d195731e` | « the gutter, the node boxes and the --line-2 stroke are unchanged » | — |

**Réponse** : aucune propriété de largeur CSS n'a changé depuis `3875d9d45`. La seule propriété de position horizontale modifiée est `laneX` (abscisse de descente des arêtes), dans `5d195731e`.

## Q6 — Causes candidates

Classement des contraintes qui peuvent produire à l'écran « contenu figé sur sa marge, plus extensible », de la plus englobante à la plus locale. Aucune n'est un correctif proposé : ce sont des conditions calculables depuis le code.

1. **Colonne de lecture fixe** — `.thread-stage { width: var(--thread-copy) }` + `max-width: 100%` (F8, F9). Le fil ne s'élargit plus dès que `available ≥ 80ch` ; l'écart au bord droit vaut `24 + (available − 80ch)/2` et ne dépend plus que de la fenêtre, pas du contenu. C'est la contrainte qui « fige » le plus visiblement. Seul le geste de poignée la change (`width.ts`), borné à `[320, room()]`.
2. **Réservation du panneau** — `.thread.is-agents-open { padding-right: var(--agents-width) }` (F26). Panneau ouvert, la largeur disponible du fil devient `available − 560` ; si `available − 560 < 80ch`, la scène est réduite par `max-width: 100%` (F8) et le contenu se cale à 560 px du bord droit — figé sur la marge du panneau, sans que le contenu y soit pour rien.
3. **Padding + découpe horizontale** — `.thread-body { padding: 0 24px; overflow-x: hidden }` (F11, F12). Tout enfant plus large que `W_stage − 48` est **coupé** à 24 px du bord de la colonne, jamais défilable : le contenu ne peut pas s'étendre au-delà de sa marge, il disparaît.
4. **Indentation de la carte** — `.map-node { margin-left: calc(var(--sub-depth) * 16px) }` (F29). Largeur d'un nœud = `528 − 16 × depth` : à `depth = 32`, la boîte est nulle. Condition de disparition : `16 × depth ≥ 528`, soit `depth ≥ 33`.
5. **Pas de voie nul** — `laneStep = 0` si `edges.length ≤ 1` ou `corridor ≤ gutter` (F33). Alors toutes les descentes partagent l'abscisse `gutter` (= 2 px quand `min(left) ≤ 14`), c'est-à-dire **figées sur la gouttière** : condition exacte `min(left) − 2 ≤ gutter`.
6. **Hauteur bornée** (variante verticale du symptôme) — `.thread-stage > :not(.thread-resize) { height: 100% }` + `.thread-body { overflow-y: auto }` (F37, F38). Le corps ne grandit plus avec son contenu ; il défile. Condition : contenu > hauteur de la rangée `1fr`, et `hidden = true` annule même la mesure (F39).

Non retenu comme cause pour le fil : `--measure: 780px` sur `.app-content > *` (F4/F20) — annulé par `.app-content > .thread { max-width: none }` (F5). Il ne mord que sur les autres écrans.

## Absences vérifiées

| # | Ce qui est absent | Recherche | Résultat |
|---|---|---|---|
| A1 | Aucun `max-width`/`width` propre sur `.subagents-map` | `grep -n "subagents-map" packages/webui/src/screens/thread/thread.css` puis lecture 1780-1788 | 1 occurrence (1780), bloc sans `width`/`max-width` : la carte remplit son parent |
| A2 | Aucun fichier `AgentsPanel.tsx` ni `SubagentsView*.tsx` | `glob packages/webui/src/**/AgentsPanel.tsx` · `glob packages/webui/src/**/Subagent*.tsx` | 0 fichier `AgentsPanel.tsx` ; les vues sont `SubagentList.tsx`, `SubagentMap.tsx`, `SubagentNode.tsx`, `SubagentRow.tsx`, `SubagentsPanel.tsx` |
| A3 | Aucun plafond de largeur sur `.thread` lui-même | `grep -n "max-width" packages/webui/src/screens/thread/thread.css` (lignes 43, 199, 259, 479, 503, 558, 1223, 1723) | aucun ne vise `.thread` ; seul `.app-content > .thread` porte `max-width: none` (`:43`) |
| A4 | Aucun changement de largeur/hauteur CSS dans les 3 derniers commits du dossier | `git diff --stat 3875d9d45..HEAD -- packages/webui/src/screens/thread` | 0 fichier `.css` dans les 6 fichiers modifiés |

## Angles morts

- **Aucune mesure navigateur** : toutes les valeurs sont dérivées de la source. `80ch` dépend de la police effective ; `min(left)` de la carte dépend du rendu réel des boîtes (lueur/bordure 1 px).
- **`packages/webui/src/screens/thread/parts/ThreadBody.tsx`** n'a pas été lu intégralement (seules les lignes de style/scroll/hidden ont été relevées) : la logique de restauration de défilement n'a pas été auditée, seules ses conséquences de hauteur.
- **`home.css`, `logs.css`, `drawer.css`, `sheet.css`, `panel.css`** non lus : hors du fil, sauf `--start-w`/`--attach-name-w` (utilisés par le composeur, cités indirectement via `thread.css:897` et `:1223` sans lecture de `home.css`).
- **La cause racine du symptôme n'est pas tranchée** : six contraintes candidates de nature différente (largeur de lecture, réservation du panneau, découpe, indentation, voie, hauteur). Aucune observation d'écran ne permet de dire laquelle s'est manifestée.

## Ce qui manque pour trancher

- Une observation d'écran nommant l'élément qui s'arrête (fil, prompt, nœud de carte) et sa distance mesurée au bord droit, comparée aux six formules ci-dessus.
- Le viewport réel (largeur fenêtre, rail replié ou non, panneau ouvert ou non) au moment du constat.

---

# Ajout 2026-11-23 — Q7 (réglage de largeur)

## Q7 — Réglage de largeur (poignée)

| # | Fait | Preuve (chemin:ligne) | Extrait | Valeur |
|---|---|---|---|---|
| G1 | L'état de largeur est un signal `number \| undefined` ; `undefined` = « valeur de la feuille ». | `packages/webui/src/screens/thread/width.ts:57` | « const [width, setWidth] = createSignal<number \| undefined>(readThreadWidth()) » | — |
| G2 | La persistance est un `localStorage` sous une clé unique, en px entiers. | `packages/webui/src/screens/thread/width.ts:21` | « const KEY = "webui:thread-width" » | lecture `:31`, écriture `:44` |
| G3 | Une valeur persistée n'est acceptée qu'au-dessus du plancher. | `packages/webui/src/screens/thread/width.ts:34` | « return Number.isFinite(value) && value >= THREAD_MIN ? value : undefined » | sinon `undefined` ⇒ repli feuille |
| G4 | Le plancher du réglage vaut 320 px. | `packages/webui/src/screens/thread/width.ts:24` | « export const THREAD_MIN = 320 » | 320 px |
| G5 | Le pas des flèches vaut 24 px. | `packages/webui/src/screens/thread/width.ts:27` | « const STEP = 24 » | 24 px |
| G6 | Le plafond est `room()` et le plancher `THREAD_MIN`, appliqués à chaque écriture. | `packages/webui/src/screens/thread/width.ts:61` | « const next = Math.max(THREAD_MIN, Math.min(Math.round(value), room())) » | `next = clamp(value, 320, room())` |
| G7 | `room()` est une fonction (relue à chaque geste), pas une valeur de montage. | `packages/webui/src/screens/thread/width.ts:53` | « la place disponible dépend de la fenêtre **au moment du geste** » | — |
| G8 | La valeur transmise au CSS est une **chaîne** `--thread-copy: …`. | `packages/webui/src/screens/thread/width.ts:67` | « const style = () => `--thread-copy: ${width() === undefined ? "80ch" : `${width()}px`}` » | type `string` |
| G9 | `room()` mesure `.thread` (grand-parent du corps), pas la scène. | `packages/webui/src/screens/thread/Thread.tsx:84` | « () => body()?.parentElement?.parentElement?.clientWidth ?? window.innerWidth » | `body` = `.thread-body` → parent `.thread-stage` → grand-parent `.thread` |
| G10 | `room()` vaut donc la largeur du fil entier, qui s'étire avec la fenêtre. | `packages/webui/src/screens/thread/thread.css:56` | « width: 100%; » | 928 px à 1256 ; 1568 px à 1896 (= mes. QA) |
| G11 | `.thread` n'est pas plafonné : le `max-width: 780px` de la coquille est annulé pour lui. | `packages/webui/src/screens/thread/thread.css:43` | « max-width: none; » | — |
| G12 | La poignée est un `div.thread-resize` focusable, rôle `separator` vertical. | `packages/webui/src/screens/thread/parts/ThreadGrip.tsx:22` | « class="thread-resize" » | `role="separator"` `:24`, `tabIndex={0}` `:27` |
| G13 | Le glissement démarre sur `pointerdown` et remonte au parent. | `packages/webui/src/screens/thread/parts/ThreadGrip.tsx:29` | « onPointerDown={(event) => props.onDrag(event, props.side)} » | `pointermove`/`pointerup` posés par `width.ts:106-107` |
| G14 | Le double-clic remet la valeur de la feuille. | `packages/webui/src/screens/thread/parts/ThreadGrip.tsx:31` | « onDblClick={props.onReset} » | `reset` = `setWidth(undefined)` (`width.ts:71`) |
| G15 | Les flèches élargissent par pas de 24 px, même clamp. | `packages/webui/src/screens/thread/parts/ThreadGrip.tsx:33` | « if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return » | `nudge` → `commit(base ± 24)` (`width.ts:115`) |
| G16 | Le glissement part de la largeur **mesurée** du corps et applique le double du déplacement. | `packages/webui/src/screens/thread/width.ts:89` | « const startWidth = Math.round(rect.width) » | `commit(startWidth + (±1) * delta * 2)` (`:96`) |
| G17 | La poignée est montée **dans** `.thread-stage`, hors de toute condition. | `packages/webui/src/screens/thread/Thread.tsx:197` | « <ThreadGrip » | deux instances `:197-210`, dans `<div class="thread-stage">` `:148` |
| G18 | Elle n'est ni dans `<Show when={isChild()}>` ni dans `<Show when={view()==="logs"}>`. | `packages/webui/src/screens/thread/Thread.tsx:169` | « <Show when={isChild()}> » | `Show` logs `:191` ; les poignées sont après `:210` |
| G19 | Aucune règle CSS ne masque la poignée quand le panneau est ouvert. | `packages/webui/src/screens/thread/thread.css:1380` | « .thread.is-agents-open { » | seul `padding-right: var(--agents-width)` (`:1381`) ; aucune règle `.thread-resize` sous ce sélecteur |
| G20 | La bande est collée au bord du cadre : `left: 0` ou `right: 0`. | `packages/webui/src/screens/thread/thread.css:380` | « .thread-resize-left { » | `left: 0` (`:381`) ; `right: 0` (`:385`) |
| G21 | **Le style fusionné sur `.thread` part d'une chaîne, pas d'un objet.** | `packages/webui/src/screens/thread/Thread.tsx:123` | « style={Object.assign({}, threadWidth.style(), { "--agents-width": `${subagents.width()}px` })} » | `threadWidth.style()` est un `string` (G8) |
| G22 | `Object.assign({}, <chaîne>)` produit une table d'index de caractères, sans clé `--thread-copy`. | `packages/webui/src/screens/thread/Thread.tsx:123` | idem G21 | `{"0":"-","1":"-","2":"t",…}` ; `--agents-width` reste la seule clé nommée |
| G23 | La largeur de la scène ne dépend donc que du repli CSS `80ch` de `:root`. | `packages/webui/src/screens/thread/thread.css:13` | « --thread-copy: 80ch; » | 80ch = 706,562 px (mes. QA) |
| G24 | Aucun commit ne touche `width.ts` ni `ThreadGrip.tsx` depuis `3875d9d45`. | `git log --oneline 3875d9d45..HEAD -- …/width.ts …/ThreadGrip.tsx` | sortie vide, exit 0 | formule de `room()` et clamp inchangés |
| G25 | La dernière modification de `width.ts` est antérieure à `3875d9d45`. | `git log --oneline -3 -- …/width.ts` | « f459ffecd feat(webui): icone goal, chat, reload et largeur » | — |
| G26 | La fusion `Object.assign` a été introduite par un commit antérieur à `3875d9d45`. | `git log -S"Object.assign({}, threadWidth.style()" --oneline -- …/Thread.tsx` | « e91589cf2 feat(webui): subagent list, child thread and shared composer » | la régression n'est pas dans la fenêtre D-0029 |

Valeurs dérivées (formules) :
- `room()` = `.thread` `clientWidth` = `viewport − 280 − 48` ⇒ **928** à 1256 px, **1568** à 1896 px (conforme aux mesures QA) ;
- `startWidth` = largeur mesurée de `.thread-body` = **706,562** aux deux viewports ;
- `commit(startWidth + 2·delta)` produit bien une valeur > 706,562 (ex. delta 100 ⇒ 906,6) et `room()` (928) ne la refuse pas ;
- largeur de scène réellement peinte = `min(var(--thread-copy) effectif, 100 % de .thread)` ; `--thread-copy` effectif = `80ch` faute de clé inline ⇒ **706,562** dès que `available ≥ 706,562`, soit `viewport ≥ 1034,562` (706,562 + 280 + 48) ;
- `px/ch = 706,562 / 80 = 8,832025` (dépend de la police, voir angles morts).

Plausibilité croisée avec Q3 : `--agents-width` passe par la **même** expression mais sous forme de clé nommée (`"--agents-width"`), donc elle fonctionne — c'est le contraste qui rend G22 lisible : la clé littérale survit, la chaîne concaténée meurt.

## Q7 — verdict

1. **La poignée existe** : deux instances (`ThreadGrip` gauche et droite), montées inconditionnellement dans `.thread-stage` (`Thread.tsx:197-210`), focusables, avec `pointerdown`, flèches (±24 px), double-clic de remise au défaut (`ThreadGrip.tsx:29-39`). Elle n'est retirée ni par la vue enfant (`Thread.tsx:169`) ni par `Logs` (`:191`), et aucune règle CSS ne la masque quand le panneau sous-agents est ouvert (G19).

2. **Au HEAD, elle ne permet pas d'étendre au-delà de 706,6 px par le canal prévu.** Tout l'état et le calcul existent et aboutissent : `width()` reçoit bien une valeur > 706,562 (`commit(startWidth + 2·delta)`, `width.ts:96`), la valeur est persistée (`width.ts:44`), et `room()` ne l'interdit pas (`928` à 1256 px, `1568` à 1896 px). Ce qui manque est le **transport de la valeur vers le CSS** : `threadWidth.style()` renvoie une chaîne (G8) que `Object.assign({}, …)` convertit en index de caractères (G21-G22), donc aucune propriété `--thread-copy` n'est posée en ligne ; `.thread-stage` retombe sur `:root { --thread-copy: 80ch }` (G23).

3. **Ligne exacte** : `packages/webui/src/screens/thread/Thread.tsx:123`
 `style={Object.assign({}, threadWidth.style(), { "--agents-width": `${subagents.width()}px` })}`
 **Condition numérique** : la scène reste à `min(80ch, 100 %)` ; elle vaut `706,562 px` **si et seulement si** `available ≥ 706,562 px`, c'est-à-dire `viewport ≥ 1034,562 px`. En dessous, c'est la fenêtre qui la réduit (et là le symptôme serait « suit la fenêtre », pas « figé »). Les deux mesures QA (1256 et 1896 px) sont au-dessus du seuil : elles doivent donner exactement la même valeur, et c'est le cas.
 Le clamp n'est **pas** la cause : `Math.min(value, room())` avec `room() = 928/1568` (G6, G9, G10) laisse passer toute valeur jusqu'à la largeur du fil. La piste « `room()` mesure un conteneur déjà rétréci » est réfutée par G9-G11 : `room()` lit `.thread` (928 → 1568, mesuré), pas `.thread-stage` plafonné.

4. **Non prouvé sans navigateur** :
 - que le moteur de rendu ignore effectivement les clés numériques de l'objet `style` (déduction de la sémantique `Object.assign` + `CSSStyleDeclaration`, non observée ici) ;
 - qu'aucun style inline `--thread-copy` résiduel d'un build antérieur ne subsiste dans l'onglet mesuré ;
 - la valeur de `1ch` dans la police effective (`8,832025 px` ici) — donc le seuil `1034,562 px` est lui aussi dépendant de la police ;
 - le comportement au glissement sur un corps masqué : `startWidth` y vaut `0` (`ThreadBody.tsx:201` met `display: none`, `width.ts:89` mesure `rect.width`), donc `commit(0 + 2·delta)` part de 0 et se clampe à 320 — effet non observé, seulement déduit.

## Suivi 2026-11-23 — D-0030 appliquée

`G8`/`G21`/`G22` fermés : `style()` rend désormais un objet et `Thread.tsx` le fusionne par spread (`width.test.ts`, `AC-1` rouge avant correctif) ; `G9`/`G16` corrigés : le glissement mesure `.thread-stage` (visible) avec repli `room()`, plus `.thread-body` masqué (mesure 0 ⇒ 320 px, `AC-4`). `G10`/`G23` inchangés ; la valeur **peinte** après réglage reste non mesurée en navigateur.
