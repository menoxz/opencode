# Carte RAG de workflow — références et contraintes

- **Date**: 2026-11-23
- **Demandeur**: D-0034 (à venir) · mission `subagent-map-canvas`
- **Périmètre lu**: `docs/design/subagents/proposals.md` · `docs/adr/ADR-011` · `docs/adr/ADR-013` · `docs/DECISIONS.md` (D-0026→D-0033, D-0030 inclus) · `docs/NEED.md` (`AC-6`) · `docs/GLOSSARY.md` · `packages/webui/src/screens/thread/{parts/SubagentMap.tsx,parts/SubagentNode.tsx,parts/SubagentsPanel.tsx,parts/ThreadGrip.tsx,parts/SubagentMap.test.tsx,subagents.test.tsx,width.ts,agents-state.ts,thread.css}` · `packages/webui/src/domain/subagents.ts` · `packages/webui/src/tokens.css` · `packages/webui/AGENTS.md` · `docs/web-ui/CIBLE.md` (recherche) · `docs/web-ui/CONTRAT-COMPOSANTS.md` (recherche)
- **État**: partiel — la géométrie, les données, le glissement, la persistance et les tests sont cités ; deux limites de méthode : aucun test ni build exécuté (`bash` refusé par la politique de session), et `F-QA-02` n'est pas re-mesuré.

## Q1 · Vocabulaire — « RAG », « workflow », « nœud », « lien », « récupération »

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F1 | Le document de référence s'intitule « trois propositions » pour « la carte RAG » ; il n'existe aucun autre document de définition. | `docs/design/subagents/proposals.md:1` | `# Carte RAG des sous-agents — trois propositions` | confirmé |
| F2 | Option **A** : « RAG » est lu comme **journal de récupération** agents→sources. | `docs/design/subagents/proposals.md:16` | `Journal de récupération : agents → sources (fichiers, outils, mémoire, compétences), arêtes « a récupéré / utilisé ».` | confirmé |
| F3 | Option **B** : « RAG » est lu comme **espace latent** (agents placés par similarité). | `docs/design/subagents/proposals.md:16` | `Espace latent : agents placés par similarité de mission/compétences ; proximité = recouvrement.` | confirmé |
| F4 | Option **C** : « RAG » est lu comme **graphe d'exécution** (DAG parent→enfant). | `docs/design/subagents/proposals.md:16` | `Graphe d'exécution : DAG parent→enfant, sources principales et volume de contexte posés sur chaque nœud.` | confirmé |
| F5 | **Encodage visuel A** : deux colonnes typées, nœud agent et nœud source distincts, deux styles d'arête. | `docs/design/subagents/proposals.md:17` | `Deux colonnes ; nœud agent = pastille + nom + volume ; nœud source = carré + libellé + compteur d'usages ; arête pleine = récupération` | confirmé |
| F6 | **Encodage visuel B** : nuage 2D sur quadrants, rayon = volume, arête = preuve partagée. | `docs/design/subagents/proposals.md:17` | `Nuage 2D sur quadrants (explore / build / verify / coordinate) ; rayon = volume de contexte ; arête = preuve partagée ; pas d'ordre temporel.` | confirmé |
| F7 | **Encodage visuel C** : DAG vertical, boîte compacte, 2 pastilles de sources. | `docs/design/subagents/proposals.md:17` | `DAG vertical ; nœud = boîte compacte (nom, statut, tâche, barre de contexte, 2 pastilles de sources) ; arête pleine = délégation` | confirmé |
| F8 | **Données nécessaires A** : sources dérivables, mais « récupération hors outil » et partage exact absents. | `docs/design/subagents/proposals.md:21` | `Récupération hors outil et partage exact : **à établir/absent**.` | confirmé |
| F9 | **Données nécessaires B** : aucune coordonnée n'existe côté serveur. | `docs/design/subagents/proposals.md:21` | `Positions : **absent** côté serveur (aucune route d'embedding) ; heuristique locale = éditoriale.` | confirmé |
| F10 | **Données nécessaires C** : tout est existant ou dérivable, rien n'est agrégé côté serveur. | `docs/design/subagents/proposals.md:21` | `Hiérarchie + statuts + sources dérivées + volume (somme des `step-finish`). Toutes **existantes ou dérivables**, aucune agrégée.` | confirmé |
| F11 | **Ce que A ne montre PAS** : pas d'ordre temporel, pas de qualité de preuve, pas de contexte injecté hors outil. | `docs/design/subagents/proposals.md:24` | `L'ordre temporel, la qualité d'une preuve, le contexte injecté hors appel d'outil.` | confirmé |
| F12 | **Ce que B ne montre PAS** : ni hiérarchie, ni chronologie, ni distance non calculée. | `docs/design/subagents/proposals.md:24` | `La hiérarchie, la chronologie, le volume exact ; toute distance non calculée.` | confirmé |
| F13 | **Ce que C ne montre PAS** : pas le détail source par source (2 pastilles + « +n »). | `docs/design/subagents/proposals.md:24` | `Le détail source par source (2 pastilles + « +n »), le transcript, la duplication exacte.` | confirmé |
| F14 | Le mot « RAG » n'a **aucune définition** au dépôt ; il est classé « non résolu » au lexique. | `docs/GLOSSARY.md:55` | `**carte RAG** \| **Non résolu.** Aucune définition au dépôt` | confirmé |
| F15 | La décision qui a ouvert les maquettes l'énonce comme un fait négatif. | `docs/DECISIONS.md:363` | `Le terme « RAG » n'a aucune définition au dépôt` | confirmé |
| F16 | `Q1` a été tranchée en faveur de C, décrite comme « graphe d'orchestration augmenté ». | `docs/DECISIONS.md:377` | `**`Q1` = c** — la carte est le **graphe d'orchestration augmenté** (proposition C` | confirmé |
| F17 | `Q1-c` est défini comme « l'arbre **plus** les liens de dépendance et de données ». | `docs/NEED.md:669` | `**Q1-c — graphe d'orchestration augmenté** : l'arbre *plus* les liens de dépendance et de données.` | confirmé |
| F18 | **Classification ADR-011 T2** (concepts de domaine, dessinés sur mesure) — liste close, qui ne contient ni « source », ni « nœud », ni « arête ». | `docs/adr/ADR-011-design-contract-and-icon-system.md:92-93` | `T2 — domain concepts**, bespoke, drawn to the spec above: workspace, guard, injection,` … `harness, subagent, skill, plan, todo, tool families, MCP, plugin, provider.` | confirmé |
| F19 | **ADR-011 T3 interdit** : emoji, glyphes Unicode en icône, glyphe texte tenant lieu de forme, second dessin pour un sens déjà couvert. | `docs/adr/ADR-011-design-contract-and-icon-system.md:94-95` | `T3 — forbidden**: emoji and Unicode glyphs as icons (`🛡`, `◆`, `▸`), text glyphs standing in for shapes` | confirmé |
| F20 | ADR-011 verrouille « une forme, un sens » dans une table. | `docs/adr/ADR-011-design-contract-and-icon-system.md:96` | `**One shape, one meaning**, locked in a table` | confirmé |

## Q2 · Données disponibles pour un graphe agent→source

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F21 | Le nœud est une ligne typée à **cinq champs** : `id`, `agent`, `title`, `depth`, `parentId?`. | `packages/webui/src/domain/subagents.ts:17-25` | `export type SubagentRow = {` | confirmé |
| F22 | `depth` est un entier : 0 = enfant direct. | `packages/webui/src/domain/subagents.ts:21-22` | `/** 0 pour un enfant direct, 1 pour un petit-enfant, etc. */` | confirmé |
| F23 | `parentId` est **optionnel** au type mais toujours présent en pratique (le docblock le dit). | `packages/webui/src/domain/subagents.ts:23-24` | `/** Le parent dans la chaîne — `undefined` n'arrive pas : un nœud rendu en a toujours un. */` | confirmé |
| F24 | Les arêtes sont **une par nœud**, dérivées du `parentId` réel. | `packages/webui/src/domain/subagents.ts:172-173` | `return rows.flatMap((row) => (row.parentId ? [{ from: row.parentId, to: row.id }] : []))` | confirmé |
| F25 | Seuls quatre outils de lecture produisent une source ; `bash` en est exclu explicitement. | `packages/webui/src/domain/subagents.ts:191` | `const READ_TOOLS = new Set(["read", "grep", "glob", "inspect_batch"])` | confirmé |
| F26 | La source est un **couple `{ name, count }`** — pas d'identifiant, pas de type, pas de session d'origine. | `packages/webui/src/domain/subagents.ts:193` | `export type SourceCount = { name: string; count: number }` | confirmé |
| F27 | L'identité d'une source est son **titre de part**, tronqué par `trim()`. | `packages/webui/src/domain/subagents.ts:200` | `const name = part.title.trim()` | confirmé |
| F28 | La cardinalité par nœud est **2 par défaut**, paramétrée. | `packages/webui/src/domain/subagents.ts:195` | `export function dominantSources(messages: readonly StreamMessage[], limit = 2): SourceCount[] {` | confirmé |
| F29 | Le classement est stable (compteur décroissant, puis libellé). | `packages/webui/src/domain/subagents.ts:207` | `.sort((a, b) => b.count - a.count \|\| a.name.localeCompare(b.name))` | confirmé |
| F30 | Le rendu appelle `dominantSources` **sans** passer de limite → 2 sources, jamais plus. | `packages/webui/src/screens/thread/parts/SubagentNode.tsx:34` | `const sources = () => dominantSources(messages())` | confirmé |
| F31 | Le nœud affiche les pastilles de sources sans compteur de reste : le « +n » de `proposals.md:24` n'existe pas dans le rendu. | `packages/webui/src/screens/thread/parts/SubagentNode.tsx:55-63` | `{sources().map((source) => (` … `{source.name}` | contradiction avec `proposals.md:24` |
| F32 | Le volume affiché est `input + cache` du dernier message assistant, jamais `output + reasoning`. | `packages/webui/src/domain/subagents.ts:141` | `const total = (input ?? 0) + (cacheRead ?? 0) + (cacheWrite ?? 0)` | confirmé |
| F33 | Le volume est omis quand la mesure manque (`""`), et formaté sans mot interne. | `packages/webui/src/domain/subagents.ts:177-181` | `if (value === undefined \|\| !Number.isFinite(value) \|\| value <= 0) return ""` | confirmé |
| F34 | `idle` n'a **pas** de libellé (le repos ne s'annonce pas). | `packages/webui/src/domain/subagents.ts:83` | `return ""` | confirmé |
| F35 | Le statut de l'ancre racine est **calculé** dans `domain/`, pas rendu. | `packages/webui/src/domain/subagents.ts:225` | `const status = busy ? "working" : state.permissions.length > 0 \|\| state.questions.length > 0 ? "blocked" : ""` | confirmé |
| F36 | L'ancre racine a un type propre et optionnel (`agent`, `title`, `status`). | `packages/webui/src/domain/subagents.ts:212` | `export type MapRoot = { id: string; agent?: string; title?: string; status?: string }` | confirmé |
| F37 | Le titre est le seul libellé libre d'un nœud ; il retombe sur `"untitled task"`. | `packages/webui/src/screens/thread/parts/SubagentNode.tsx:53` | `<span class="map-title">{props.row.title \|\| "untitled task"}</span>` | confirmé |
| F38 | L'historique de l'enfant vient du **store partagé**, hydraté au montage du nœud — aucune route par nœud. | `packages/webui/src/screens/thread/parts/SubagentNode.tsx:30` | `onMount(() => ensureSubagentHistory(props.row.id))` | confirmé |
| F39 | Un test vérifie qu'aucune lecture de fil par enfant n'est faite pour la carte (contrôle négatif explicite). | `packages/webui/src/screens/thread/subagents.test.tsx:926` | `expect(vi.mocked(listStreamMessages).mock.calls.some((call) => [CHILD, GRAND, OTHER].includes(call[0]))).toBe(false)` | confirmé |
| A1 | Aucun compteur « +n » de sources n'est rendu dans la carte. | `grep -rn "\+n" packages/webui/src --include=*.tsx` → 0 occurrence | — | absent |
| A2 | Aucun type de nœud « source » ni arête « a récupéré » n'existe dans `domain/` : les sources sont des chaînes dans une pastille, pas des sommets. | `grep -rn "SourceCount\|dominantSources" packages/webui/src` → 4 occurrences, toutes liste/rendu de pastilles | — | absent |

**Réponse à la question posée (Q2)** : le client peut afficher un graphe agent→source **sans route serveur nouvelle** pour la partie « qui a lu quoi » (dérivée des parts `read`/`grep`/`glob`/`inspect_batch`, F25-F30), mais **pas** pour (a) le partage exact par contenu (F8), (b) des sommets sources identifiés et dédoublonnés (F26/F27 : le libellé est un titre de part, non un chemin normalisé), (c) plus de deux sources par agent (F28/F30).

## Q3 · Géométrie actuelle

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F40 | Trois constantes pilotent toute la géométrie verticale. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:15-17` | `const ROW = 56` / `const NODE = 48` / `const GUTTER = 12` | confirmé |
| F41 | La mesure DOM est un `getBoundingClientRect()` sur le **calque** (repli : la carte) et sur chaque `[data-session]`. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:32-38` | `const frame = (layer ?? map).getBoundingClientRect?.()` … `map.querySelectorAll<HTMLElement>("[data-session]")` | confirmé |
| F42 | L'abscisse d'un nœud est **son centre** mesuré, relativement au calque. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:56` | `x: measured.left - origin.left + measured.width / 2,` | confirmé |
| F43 | Sans mesure (jsdom), un repli déterministe existe : racine en haut, chaque ligne à `12 + ROW + position*ROW`. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:44-48` | `const top = 12 + ROW + position * ROW` | confirmé |
| F44 | La gouttière est à **12 px à gauche** de la boîte la plus à gauche, plancher 2. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:67` | `const gutter = boxes.length > 0 ? Math.max(2, Math.min(...boxes.map((entry) => entry.left)) - GUTTER) : 2` | confirmé |
| F45 | Le couloir s'arrête **2 px** avant la boîte la plus à gauche. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:77` | `const corridor = boxes.length > 0 ? Math.min(...boxes.map((entry) => entry.left)) - 2 : gutter` | confirmé |
| F46 | Les voies verticales se répartissent uniformément dans ce couloir, une par arête. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:78` | `const laneStep = edges.length > 1 ? Math.max(0, corridor - gutter) / (edges.length - 1) : 0` | confirmé |
| F47 | Chaque arête est une **polyligne à 4 points** : sortie horizontale, descente, entrée horizontale. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:85-90` | `` `${parent.x},${parent.bottom}` `` … `` `${child.x},${child.top}` `` | confirmé |
| F48 | Le `viewBox` est celui de la taille mesurée ; largeur 320 et hauteur dérivée en repli. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:95-98` | `height: origin.height \|\| props.rows.length * ROW + NODE * 2 + 24,` | confirmé |
| F49 | Le `viewBox` est écrit tel quel : `0 0 width height`. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:126` | `viewBox={\`0 0 ${size().width} ${size().height}\`}` | confirmé |
| F50 | Le SVG occupe 100 % du calque, qui est superposé et inerte. | `packages/webui/src/screens/thread/thread.css:1900-1917` | `.map-edges-layer {` … `pointer-events: none;` | confirmé |
| F51 | La carte est une colonne flex avec `gap` et un `padding` de jeton. | `packages/webui/src/screens/thread/thread.css:1803-1810` | `display: flex;` / `flex-direction: column;` / `padding: var(--space-3);` | confirmé |
| F52 | La profondeur n'est **que** la marge gauche du nœud. | `packages/webui/src/screens/thread/thread.css:1820` | `margin: 0 0 0 calc(var(--sub-depth) * var(--space-5));` | confirmé |
| F53 | `--space-3` = 8 px, `--space-5` = 16 px : le retrait par niveau est de 16 px, le padding de carte de 8 px. | `packages/webui/src/tokens.css:115,117` | `--space-3: 8px;` / `--space-5: 16px;` | confirmé |
| F54 | La hauteur du conteneur n'est pas fixée : le corps du panneau est `flex: 1 1 auto; overflow-y: auto`. | `packages/webui/src/screens/thread/thread.css:1512-1516` | `.agents-body {` … `overflow-y: auto;` | confirmé |
| F55 | Le panneau, lui, est fixé aux quatre bords. | `packages/webui/src/screens/thread/thread.css:1440-1445` | `position: fixed;` / `top: 0;` / `right: 0;` / `bottom: 0;` | confirmé |
| F56 | **Pourquoi 4 px** : avec le padding 8 px (F53) la boîte la plus à gauche est à `left = 8` ; `gutter = max(2, 8-12) = 2`, `corridor = 8-2 = 6`, donc `laneStep = (6-2)/(edges-1)`. À **2 arêtes** (cas QA de `D-0028`) les deux voies tombent à `x=2` et `x=6` → 4 px d'écart. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:67,77,78` + `tokens.css:115` | calcul depuis F44-F46, F53 | calcul, non mesuré |
| F57 | Le résidu est enregistré comme non re-mesuré, à ce chiffre exact. | `docs/DECISIONS.md:437` | `Résidus déclarés : `F-QA-02` arêtes de carte dans un couloir de 4 px (non re-mesuré)` | confirmé |
| F58 | Un second résidu de voie est déclaré : le pas tombe à 0 si la boîte la plus à gauche est à ≤ 4 px. | `docs/DECISIONS.md:421` | ``D29-R2-DEGENERATE-LANE` (si la boîte la plus à gauche tombe à ≤ 4 px, le pas de voie vaut 0) | confirmé |

## Q4 · Précédent de glissement pointeur dans la webui

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F59 | **Un seul** composant utilise `setPointerCapture` dans tout `packages/webui/src` : la largeur du fil. | `packages/webui/src/screens/thread/width.ts:102` | `handle.setPointerCapture(event.pointerId)` | confirmé |
| F60 | Le motif complet : `preventDefault`, mémorisation de `clientX`, capture, écouteurs posés **sur la poignée**, delta arrondi. | `packages/webui/src/screens/thread/width.ts:93-106` | `const startX = event.clientX` … `const delta = Math.round(moveEvent.clientX - startX)` | confirmé |
| F61 | Le calcul se fait **au delta**, jamais en position absolue. | `packages/webui/src/screens/thread/width.ts:15-16` | `Le calcul se fait **au delta**, jamais en position absolue` | confirmé |
| F62 | Le clamp est centralisé dans un `commit` (min, max de la place disponible, arrondi). | `packages/webui/src/screens/thread/width.ts:60-64` | `const next = Math.max(THREAD_MIN, Math.min(Math.round(value), room()))` | confirmé |
| F63 | Le plancher est une constante exportée. | `packages/webui/src/screens/thread/width.ts:24` | `export const THREAD_MIN = 320` | confirmé |
| F64 | La fin de geste **retire les trois écouteurs** (`pointermove`, `pointerup`, `pointercancel`) et persiste. | `packages/webui/src/screens/thread/width.ts:110-120` | `handle.removeEventListener("pointercancel", stop)` | confirmé |
| F65 | Le `pointerdown` est posé sur l'élément, remonte au parent par callback — jamais un écouteur global au départ. | `packages/webui/src/screens/thread/parts/ThreadGrip.tsx:29` | `onPointerDown={(event) => props.onDrag(event, props.side)}` | confirmé |
| F66 | **Second précédent, plus faible** : le bord du panneau glisse par écouteurs `window` (pas de capture, pas de persistance). | `packages/webui/src/screens/thread/agents-state.ts:105-118` | `window.addEventListener("pointermove", move)` | confirmé |
| F67 | Ce second précédent borne explicitement par deux constantes. | `packages/webui/src/screens/thread/agents-state.ts:22-23` | `export const AGENTS_MIN = 260` / `export const AGENTS_MAX = 640` | confirmé |
| F68 | Un test rejoue le geste par événements `pointerdown`/`pointermove` sur la poignée — le motif est donc testable en jsdom. | `packages/webui/src/screens/thread/width.test.ts:144-145` | `grip?.dispatchEvent(new MouseEvent("pointerdown", base))` | confirmé |
| F69 | Il existe **deux** précédents de glissement, un seul avec `setPointerCapture` ; aucun ne déplace un élément en deux dimensions. | `grep -rn "draggable\|pointermove\|setPointerCapture\|onPointerDown\|pointerdown" packages/webui/src` → 22 occurrences, 2 sites de glissement (`width.ts`, `agents-state.ts`) | — | confirmé |
| A3 | Aucun attribut HTML `draggable` n'est utilisé dans la webui. | `grep -rn "draggable" packages/webui/src` → 0 occurrence | — | absent |

**Motif à réutiliser** : `event.preventDefault()` → `startX/startY = clientX/clientY` → `handle.setPointerCapture(event.pointerId)` → trois écouteurs sur la poignée → `delta = client - start` → `clamp(start + delta)` → `removeEventListener` ×3 + persistance (F59-F64).

## Q5 · Persistance d'une préférence de vue

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F70 | La clé est un littéral de module. | `packages/webui/src/screens/thread/width.ts:21` | `const KEY = "webui:thread-width"` | confirmé |
| F71 | La lecture est **validée** : entier, fini, ≥ plancher ; sinon `undefined`. | `packages/webui/src/screens/thread/width.ts:29-38` | `return Number.isFinite(value) && value >= THREAD_MIN ? value : undefined` | confirmé |
| F72 | Toute erreur de stockage est avalée : un réglage perdu vaut mieux qu'un écran cassé. | `packages/webui/src/screens/thread/width.ts:35-38` | `// Un stockage refusé (mode privé, quota) ou une valeur abîmée ne doit pas empêcher le fil de s'afficher.` | confirmé |
| F73 | L'écriture arrondit ; `undefined` **supprime** la clé (retour au défaut CSS). | `packages/webui/src/screens/thread/width.ts:41-44` | `if (width === undefined) window.localStorage.removeItem(KEY)` | confirmé |
| F74 | Le reset est un double-clic sur la poignée. | `packages/webui/src/screens/thread/parts/ThreadGrip.tsx:30-31` | `// Double-clic : retour au défaut de la feuille de style, des deux côtés.` | confirmé |
| F75 | Le reset vide l'état **et** le stockage. | `packages/webui/src/screens/thread/width.ts:77-80` | `setWidth(undefined)` / `saveThreadWidth(undefined)` | confirmé |
| F76 | Le défaut n'est pas recopié dans le JS : il reste dans la feuille. | `packages/webui/src/screens/thread/width.ts:71-72` | `le repli est celui de la feuille (`:root { --thread-copy: 80ch }`, `thread.css:13`), une seule source` | confirmé |
| F77 | La valeur peinte passe par une **variable CSS inline**, pas par une propriété de layout. | `packages/webui/src/screens/thread/width.ts:74-75` | `width() === undefined ? {} : { "--thread-copy": `${width()}px` }` | confirmé |
| F78 | Une autre préférence est persistée (état du rail), par un module dédié clé/valeur. | `packages/webui/src/screens/rail/persist.ts:102-110` | `globalThis.localStorage?.setItem(RAIL_STORAGE_KEY, serializeRailState(state))` | confirmé |
| A4 | **Aucune position** (de nœud, de carte ou de panneau) n'est persistée : les 17 occurrences de `localStorage` du paquet se répartissent entre `webui:thread-width`, `RAIL_STORAGE_KEY` et l'état d'archive. | `grep -rn "localStorage\|sessionStorage" packages/webui/src` → 17 occurrences | — | absent |
| F79 | La largeur du panneau sous-agents a une **constante de défaut** mais aucun `localStorage`. | `packages/webui/src/screens/thread/agents-state.ts:24-25` | `export const AGENTS_DEFAULT = 560` | confirmé |

## Q6 · Contraintes qui interdisent aujourd'hui le mouvement

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F80 | La feuille de style **interdit explicitement** placement, zoom et mouvement, avec sa raison. | `packages/webui/src/screens/thread/thread.css:1801-1802` | `couche verticale, et le rail gauche dit l'arête parent→enfant. Aucun placement, aucun zoom, aucun` … `mouvement : une carte qui bouge sans que la donnée change serait du bruit.` | confirmé |
| F81 | Le cadre des maquettes borne le mouvement, dès l'en-tête. | `docs/design/subagents/proposals.md:5` | `pas de chrome permanent au repos ; largeur de lecture ~80 ch ; jetons `tokens.css` ; mouvement borné.` | confirmé |
| F82 | L'option B est la seule à nommer l'interdiction : « pas de drag, pas de zoom ». | `docs/design/subagents/proposals.md:18` | `clic = fiche ; **Open chat** ; pas de drag, pas de zoom (mouvement borné).` | confirmé |
| F83 | Le cadre commun interdit toute animation de force. | `docs/design/subagents/proposals.md:37` | `Aucune animation de force : seuls les fondus` | confirmé |
| F84 | `AC-6` impose **un nœud par sous-agent** — un sommet source supplémentaire par agent changerait le compte. | `docs/NEED.md:589` | `l'écran ; la vue Carte rend **un nœud par sous-agent**, un clic sur un nœud ouvre le chat de cet` | confirmé |
| F85 | `AC-6` est réfuté si le compte de nœuds diffère du compte d'enfants. | `docs/NEED.md:592` | `— réfuté si (a) la bascule change d'écran ou recharge le fil ; (b) le compte de nœuds diffère du` | confirmé |
| F86 | `D-0028` refuse qu'un second registre transforme la carte en tableau. | `docs/DECISIONS.md:398` | `si la carte devient un tableau, la densité est perdue` | confirmé |
| F87 | `D-0028` a fixé l'ancre **hors** du compte de nœuds, ce qui est le mécanisme par lequel un sommet non-agent peut exister sans violer `AC-6(b)`. | `docs/DECISIONS.md:396` | `AC-6(b) « compte de nœuds = compte d'enfants » — l'ancre est hors `.map-node`` | confirmé |
| F88 | `D-0029` ne contient **aucune** contrainte de mouvement : son objet est la fermeture de résidus (R1 handles, R2 voies, R3 profondeur 2). | `docs/DECISIONS.md:408-421` | `**Classement** : `F-07`, `F-08`, … sont **non actionnables**` | confirmé |
| A5 | Aucune occurrence de « drag », « zoom », « mouvement », « déplaçable » ou « canvas » dans `docs/DECISIONS.md`, hors une phrase sans rapport (`:163`). | `grep -n "mouvement\|drag\|zoom\|déplaç\|canvas\|flèche" docs/DECISIONS.md` → 1 occurrence (`:163`) | — | absent |
| A6 | Aucun test ne vérifie « pas de mouvement » : les tests de la carte assertent des comptes, des arêtes et des coordonnées (voir Q9), pas une immobilité. | `grep -rn "animation\|@keyframes" packages/webui/src --include=*.tsx` → 34 occurrences, aucune dans `SubagentMap*` | — | absent |
| F89 | La doctrine de densité du paquet : un cadre, un fond, une bordure se **justifient**. | `packages/webui/AGENTS.md:45` | `- **Densité par défaut : une ligne.**` … `Un cadre, un fond ou une bordure doivent être justifiés, pas décoratifs.` | confirmé |
| F90 | Le silence au repos est une règle, pas un goût. | `packages/webui/AGENTS.md:49` | `- **Silence au repos** : rien n'anime quand rien ne se passe ; une animation est liée à un état qui` | confirmé |
| F91 | ADR-013 érige le silence en état et lie toute animation à une transition qui doit finir. | `docs/adr/ADR-013-liveness-feedback-quality-bar.md:38` | `5. **Silence is a state.** Nothing animates at rest.` | confirmé |

**Ce qu'une nouvelle décision doit remplacer explicitement** : F80 (commentaire CSS qui dit « aucun placement, aucun zoom, aucun mouvement »), F81/F82/F83 (cadre des maquettes et option B), F84/F85 (compte de nœuds d'`AC-6`, si des sommets sources sont ajoutés — l'ancre de `D-0028` fournit déjà le précédent d'un sommet hors compte, F87).

## Q7 · Contraintes de forme

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F92 | Largeur par défaut de la feuille : 560 px, en jeton. | `packages/webui/src/tokens.css:21` | `--agents-width: 560px;` | confirmé |
| F93 | La même valeur est répétée en constante TS, avec sa justification mesurée. | `packages/webui/src/screens/thread/agents-state.ts:24` | `/** 560 px : la carte C tient sa hiérarchie et sa prose courte sans devenir un tableau (`proposals.md` §5). */` | confirmé |
| F94 | Bornes de largeur : 260 → 640 px. | `packages/webui/src/screens/thread/agents-state.ts:22-23` | `export const AGENTS_MIN = 260` / `export const AGENTS_MAX = 640` | confirmé |
| F95 | Largeur utile de la carte = 560 − 2×8 = **544 px** au défaut. | `packages/webui/src/screens/thread/thread.css:1809` + `tokens.css:115` | `padding: var(--space-3);` + `--space-3: 8px;` | calcul |
| F96 | `proposals.md` fixe la cible à 560 px et la borne haute à 640. | `docs/design/subagents/proposals.md:20` | `en Map, largeur 560 px (≤ 640 admis)` | confirmé |
| F97 | **Maximum observé en QA : 11 nœuds**, sans SVG visible — observation datée qui contredit le code actuel (le calque SVG existe depuis `D-0028`). | `docs/DECISIONS.md:465` | `carte inchangée (11 `.map-node`, aucun `svg`, aucune teinte)` | contradiction |
| F98 | La première QA n'avait que 2 nœuds et 2 polylignes. | `docs/DECISIONS.md:389` | `carte `.map-root` + 2 `<polyline>` en gouttière avec 0 croisement et contraste +24` | confirmé |
| F99 | Hauteur disponible : celle de la fenêtre moins l'en-tête, la carte défilant dans `.agents-body`. | `packages/webui/src/screens/thread/thread.css:1512-1516` | `flex: 1 1 auto;` / `overflow-y: auto;` | confirmé |
| F100 | Une animation n'entre au dépôt que liée à un état qui doit finir ; les durées sont des jetons. | `packages/webui/src/tokens.css:141-143` | `--motion-fast: 160ms;` / `--motion-line: 260ms;` / `--motion-slow: 220ms;` | confirmé |

## Q8 · Accessibilité et interactions déjà en place

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F101 | **Oui** : chaque nœud est un `<button type="button">` focusable. | `packages/webui/src/screens/thread/parts/SubagentNode.tsx:37-39` | `<button` / `type="button"` / `class="map-node"` | confirmé |
| F102 | Le clic ouvre le chat de l'enfant (intention remontée, pas un `fetch`). | `packages/webui/src/screens/thread/parts/SubagentNode.tsx:47` | `onClick={() => props.onOpen(props.row.id)}` | confirmé |
| F103 | Le nœud courant porte `aria-current`. | `packages/webui/src/screens/thread/parts/SubagentNode.tsx:46` | `aria-current={props.current ? "true" : undefined}` | confirmé |
| F104 | **Oui** : le calque d'arêtes est `aria-hidden`. | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:121` | `<li class="map-edges-layer" aria-hidden="true" ref={layer}>` | confirmé |
| F105 | Le calque est aussi inerte au pointeur, les nœuds restent cliquables au-dessus (`z-index: 1`). | `packages/webui/src/screens/thread/thread.css:1816` + `:1909` | `z-index: 1;` + `pointer-events: none;` | confirmé |
| F106 | Les maquettes prescrivent déjà bouton + focus visible + Entrée/Espace pour les nœuds. | `docs/design/subagents/proposals.md:36` | `nœuds agents cliquables (`button`, focus visible, Entrée/Entrée espace)` | confirmé |
| F107 | **Précédent clavier de déplacement** : la poignée de largeur est `role="separator"`, `tabIndex={0}`, et traite `ArrowLeft`/`ArrowRight`. | `packages/webui/src/screens/thread/parts/ThreadGrip.tsx:24-34` | `role="separator"` … `if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return` | confirmé |
| F108 | Le pas clavier est une constante, et la flèche persiste comme le glissement. | `packages/webui/src/screens/thread/width.ts:27,124-128` | `const STEP = 24` … `saveThreadWidth(commit(base + (side === "right" ? 1 : -1) * direction * STEP))` | confirmé |
| F109 | L'orientation de la poignée est déclarée, pas déduite. | `packages/webui/src/screens/thread/parts/ThreadGrip.tsx:25` | `aria-orientation="vertical"` | confirmé |
| A7 | Aucun nœud de carte n'est déplaçable au clavier aujourd'hui : aucun gestionnaire de flèches dans `SubagentNode.tsx`/`SubagentMap.tsx`. | `grep -rn "ArrowLeft\|ArrowRight\|ArrowUp\|ArrowDown" packages/webui/src --include=*.tsx` → aucune occurrence dans `parts/Subagent*` | — | absent |

**Réponse à Q8** : les nœuds sont des boutons focusables et activables (F101-F103) ; les arêtes sont décoratives et exclues de l'arbre d'accessibilité (F104). Un nœud déplaçable **peut** rester activable si le déplacement utilise une touche modificatrice ou des flèches distinctes du `click`/`Enter` — le seul précédent clavier du dépôt est `ThreadGrip` (F107-F109), qui déplace par flèches et **n'est pas** activable autrement (pas de `click`).

## Q9 · Tests existants de la carte

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F110 | Comptes : un `.map-root`, un `.map-node` par sous-agent, calque enfant de la carte. | `packages/webui/src/screens/thread/parts/SubagentMap.test.tsx:100-107` | `expect(host.querySelectorAll(".map-node").length).toBe(3)` | confirmé |
| F111 | Ancre : racine unique, agent/titre/statut, **sans** `data-session`. | `packages/webui/src/screens/thread/parts/SubagentMap.test.tsx:109-113` | `expect(anchor.hasAttribute("data-session")).toBe(false)` | confirmé |
| F112 | Arêtes : égalité **ordonnée** de la liste des couples, et **exactement 8 nombres** par polyligne. | `packages/webui/src/screens/thread/parts/SubagentMap.test.tsx:128-140` | `expect(values.length).toBe(8)` | confirmé |
| F113 | Géométrie : coordonnées **exactes** attendues depuis des rectangles mockés (`58/70/150/8/170`). | `packages/webui/src/screens/thread/parts/SubagentMap.test.tsx:165-171` | `expect([rootToA[1], rootToA[5], rootToA[7]]).toEqual([58, 70, 70])` | confirmé |
| F114 | Non-croisement : aucune arête ne traverse la boîte d'un nœud non extrémité. | `packages/webui/src/screens/thread/parts/SubagentMap.test.tsx:174-179` | `expect(crosses(points(edge("root", "b")), boxA)).toBe(false)` | confirmé |
| F115 | R2 : aucune paire de segments **verticaux colinéaires** ne se recouvre. | `packages/webui/src/screens/thread/parts/SubagentMap.test.tsx:245,249-254` | `expect(shared).toEqual([])` / `expect(lane.x).toBeLessThan(40)` | confirmé |
| F116 | Recalcul : un `scroll` du panneau déplace la coordonnée de l'arête. | `packages/webui/src/screens/thread/parts/SubagentMap.test.tsx:272-276` | `expect(points(edge())[7]).toBe(250)` | confirmé |
| F117 | Contraste : `stroke: var(--line-2)`, aucun `rgba` littéral. | `packages/webui/src/screens/thread/parts/SubagentMap.test.tsx:279-283` | `expect(rule).toContain("stroke: var(--line-2)")` | confirmé |
| F118 | `AC-6` bout en bout : nœuds, volume (`800 context`), sources (`a.ts`, `b.ts`), clic → fil enfant. | `packages/webui/src/screens/thread/subagents.test.tsx:857-932` | `expect(child?.querySelector(".map-context")?.textContent).toBe("800 context")` | confirmé |
| F119 | `R3` : profondeur 2, `--sub-depth: 2`, arête `D1→D2` et **pas** `ROOT→D2`. | `packages/webui/src/screens/thread/subagents.test.tsx:1043-1053` | `expect(edges).not.toContain(`${ROOT}→${D2}`)` | confirmé |
| F120 | Bascule List/Map : ne change pas de session, ne relit pas le fil. | `packages/webui/src/screens/thread/subagents.test.tsx:1059-1071` | `expect(root.querySelector(".agents-list")).toBeNull()` | confirmé |

**Ce qui casserait si les positions devenaient libres** :
- **Casse** : F112 (8 nombres), F113 (coordonnées exactes), F115 (`lane.x < 40` et « un seul segment vertical par arête »), F116 (une ordonnée précise). Soit 4 tests de `SubagentMap.test.tsx`.
- **Survit** : F110, F111, F114 (non-croisement, si le rendu continue de router hors des boîtes), F118, F119, F120 — ils assertent des comptes et des **ensembles** d'arêtes, pas des positions.

## Angles morts

- **Aucune commande exécutée** : `bash` est refusé par la politique de session (`git log`, `bun test`, `bun run typecheck` indisponibles) ⇒ aucune date de commit citée, aucun test relancé, aucune mesure. Tout ce qui suit est de la lecture.
- **Maquettes HTML non lues** (`a-context-flow.html`, `b-semantic-map.html`, `c-augmented-orchestration.html`) : seule leur table `proposals.md` est citée. Un encodage visuel réel (positions, tailles, styles de trait) peut différer du texte.
- **`docs/web-ui/CIBLE.md` et `CONTRAT-COMPOSANTS.md` lus par `grep` seulement** : aucune occurrence « carte / RAG / graphe / drag » propre à la carte sous-agents ⇒ ces deux documents ne portent pas la cible de cette vue (constat de recherche, pas une lecture).
- **Non relus** : `docs/context/webui-subagents-gap.md` (référencé par `D-0026`, 225 l.), `ADR-012/014/015/017`, `thread-ui.test.tsx` et `density.test.tsx` (cités par `grep` uniquement) — les assertions CSS qui pourraient contraindre la carte y sont peut-être, mais elles n'ont pas été cherchées par nom.
- **`F-QA-02` non re-mesuré** : le chiffre de 4 px est expliqué par calcul (F56), pas observé au HEAD.

## Correspondance demande ↔ option

- « vrai RAG » → le seul sens de « récupération » au dépôt est celui de A : `Journal de récupération : agents → sources (fichiers, outils, mémoire, compétences), arêtes « a récupéré / utilisé »` (`docs/design/subagents/proposals.md:16`).
- « format workflow », « nœuds reliés » → C : `DAG vertical ; nœud = boîte compacte (nom, statut, tâche, barre de contexte, 2 pastilles de sources) ; arête pleine = délégation` (`proposals.md:17`), déjà retenu par `Q1=c` (`docs/DECISIONS.md:377`) et élargi par `Q1-c` à « l'arbre *plus* les liens de dépendance et de données » (`docs/NEED.md:669`).
- « nœuds déplaçables » → **aucune option** ne le propose : B l'interdit mot pour mot (`pas de drag, pas de zoom`, `proposals.md:18`), A et C n'en parlent pas (absence A5). C'est donc un ajout, pas une lecture d'une option existante.
- Le seul précédent d'un sommet non-agent (« source ») toléré par `AC-6` est l'ancre `.map-root`, explicitement hors compte (`docs/DECISIONS.md:396`).

## Ce qui manque pour décider

1. **Mesure de `F-QA-02`** : le couloir de 4 px est un calcul (F56), pas une mesure ; il faut une capture au HEAD avec ≥ 3 arêtes pour savoir si le chiffre tient encore.
2. **Le libellé `aucun svg` de `D-0031`** (F97) contredit le code ; il faut trancher si la QA a observé une autre vue ou une régression du calque.
3. **Identité d'une source** : aucun identifiant stable (F26/F27) — sans elle, un sommet source ne peut pas être déplacé ni fusionné entre deux agents sans inventer une clé.
4. **Cardinalité** : 2 sources par nœud (F28/F30) ; le nombre de sommets sources attendu à 11 agents n'est mesuré nulle part.
5. **Contrainte `AC-6(b)`** (F84/F85) : si les sources deviennent des sommets, il faut une règle de compte aussi explicite que celle de `D-0028` pour l'ancre (F87).
6. **Accessibilité d'un nœud déplaçable** : aucun test, aucun précédent à deux dimensions (A7, F69) ; `ThreadGrip` ne déplace que sur un axe et n'a pas de `click`.
7. **Persistance** : aucune position n'est persistée (A4) ; la forme retenue pour la largeur (clé littérale, lecture validée, reset double-clic, F70-F75) est le seul modèle disponible.
8. **Ce qui remplace l'interdit CSS** (F80) : tant que le commentaire de `thread.css:1801-1802` n'est pas amendé par une décision nommée, il contredit le code.

## Suivi

- 2026-11-23 · D-0034 exécutée : canevas RAG (nœuds agents et sources libres, positions par session, arêtes de délégation et de récupération depuis les centres réels) — preuve `SubagentMap.test.tsx` 13/13, `bun run test` 901 passés exit 0, A/B 11 rouges au HEAD.
