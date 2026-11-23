# Identité de rangée des sous-agents

- **Date**: 2026-11-23
- **Demandeur**: D-0031 (à venir) · mission `subagent-row-identity`
- **Périmètre lu**: `packages/webui/src/screens/thread/parts/SubagentRow.tsx`, `SubagentList.tsx`, `SubagentNode.tsx`, `SubagentMap.tsx`, `packages/webui/src/domain/subagents.ts`, `packages/webui/src/screens/thread/subagent-state.ts`, `packages/webui/src/screens/thread/step-identity.ts`, `packages/webui/src/screens/thread/thread.css`, `packages/webui/src/tokens.css`, `packages/webui/src/ui/icons.tsx`, `packages/webui/src/ui/row.tsx`, `packages/webui/src/transport/agents.ts`, `packages/webui/src/styles.contract.test.ts`, `packages/webui/AGENTS.md`, `docs/adr/ADR-011-design-contract-and-icon-system.md`, `docs/web-ui/CIBLE.md`, `docs/web-ui/CONTRAT-COMPOSANTS.md`, `packages/opencode/src/config/agent.ts`, `packages/opencode/src/agent/agent.ts`, `packages/opencode/src/session/session.ts`, `packages/opencode/src/server/routes/instance/httpapi/{groups,handlers}/instance.ts`
- **État**: complet

## Faits

### Q1 — Rangée actuelle (`SubagentRow`)

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F1 | La rangée est un `<button>` racine portant `agent-row` **et** `subagent-row` | `packages/webui/src/screens/thread/parts/SubagentRow.tsx:27` | `<button type="button" class="agent-row subagent-row"` | CONFIRMÉ |
| F2 | Ordre DOM exact : `span.agent-dot` → `span.agent-name` → `span.agent-task` → `span.agent-state` (conditionnel) | `SubagentRow.tsx:36-41` | `<span class="agent-dot" aria-hidden="true" />` … `<span class="agent-task">{props.row.title \|\| "untitled task"}</span>` | CONFIRMÉ |
| F3 | Aucun élément icône n'est rendu : la rangée n'importe ni `Icon` ni `ui/` | `SubagentRow.tsx:1-3` | `import { Show } from "solid-js"` · `import { useSubagentState } from "../subagent-state"` | ABSENT |
| F4 | La rangée elle-même porte `color: var(--text-2)` en `--fs-base` | `packages/webui/src/screens/thread/thread.css:1562-1563` | `color: var(--text-2);` | CONFIRMÉ |
| F5 | `.agent-name` est en `--text-3` et `--fs-meta` (plus petit et plus terne que la tâche) | `thread.css:1641-1645` | `.agent-name { flex: 0 0 auto; color: var(--text-3); font-size: var(--fs-meta); }` | CONFIRMÉ |
| F6 | `.agent-task` prend toute la place restante et tronque ; il hérite donc de `--text-2` | `thread.css:1647-1652` | `.agent-task { flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis;` | CONFIRMÉ |
| F7 | `.agent-state` est en `--text-3` et `--fs-meta` | `thread.css:1604-1607` | `.agent-state { flex: 0 0 auto; color: var(--text-3); font-size: var(--fs-meta); }` | CONFIRMÉ |
| F8 | Le seul élément coloré de la rangée est la pastille de 5 px (gris, vert si `is-busy`, orange si `is-blocked`) | `thread.css:1573-1589` | `.agent-dot { … width: 5px; height: 5px; … background: var(--text-3); }` · `.agent-row.is-busy .agent-dot { background: var(--ok); }` | CONFIRMÉ |
| F9 | La ligne courante se distingue par `--wash-2` + `--text-1`, pas par un accent | `thread.css:1592-1595` | `.agent-row.is-current { background: var(--wash-2); color: var(--text-1); }` | CONFIRMÉ |
| F10 | Le titre est un **fallback anglais** `"untitled task"` quand `row.title` est vide | `SubagentRow.tsx:38` | `{props.row.title \|\| "untitled task"}` | CONFIRMÉ |

Ce qui manque à la rangée pour la règle « la gauche parle » : une icône en tête (F3), une couleur d'agent sur le nom (F5 = teinte neutre `--text-3`, identique pour tous les agents), et un spinner d'état qui remplacerait cette icône (aucun spinner, cf. F41-F43).

### Q2 — Différence liste / carte

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F11 | La carte rend un autre composant racine, `map-node`, pas `agent-row` : aucune classe partagée avec la rangée de liste | `packages/webui/src/screens/thread/parts/SubagentNode.tsx:39` | `class="map-node"` | CONFIRMÉ |
| F12 | Ordre carte : `map-head` (`map-agent` + `map-state`) → `map-title` → `map-context` → `map-sources` | `SubagentNode.tsx:49-63` | `<span class="map-head">` · `<span class="map-agent">{props.row.agent}</span>` · `<span class="map-title">` | CONFIRMÉ |
| F13 | Le nom d'agent de la carte est en `--text-1` ; le statut en `--text-3` | `thread.css:1841-1850` | `.map-agent { color: var(--text-1); font-size: var(--fs-meta); }` · `.map-state, .map-context { color: var(--text-3);` | CONFIRMÉ |
| F14 | Le titre de la carte est en `--text-1` — plus contrasté que la tâche de la liste (`--text-2`) | `thread.css:1852-1857` | `.map-title { overflow: hidden; color: var(--text-1);` | CONFIRMÉ |
| F15 | La carte n'a ni pastille ni icône : `SubagentNode` ne rend que des `span` de texte | `SubagentNode.tsx:49-63` | `<span class="map-head">` … `</span>` (aucun `svg`) | ABSENT |
| F16 | L'en-tête carte aligne agent à gauche et statut à droite (`space-between`) : le statut n'est pas en fin de flux comme dans la liste | `thread.css:1834-1839` | `.map-head { display: flex; align-items: baseline; justify-content: space-between;` | CONFIRMÉ |
| F17 | Les deux vues partagent l'**état** (même store) mais pas le rendu : `useSubagentState` est appelé par la ligne et par le nœud | `SubagentNode.tsx:29` · `SubagentRow.tsx:22` · `subagent-state.ts:8-9` | `Deux vues le consomment (liste et carte) : le statut vient du même endroit` | CONFIRMÉ |

Divergence à trancher : la carte colore déjà le nom en `--text-1` et le titre en `--text-1` ; la liste les met en `--text-3`/`--text-2`. Appliquer « nom d'agent dans sa couleur de configuration » à une seule vue produirait deux identités pour le même agent.

### Q3 — Icônes disponibles

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F18 | Le composant unique est `Icon(props: { name: IconName; size?: number })` | `packages/webui/src/ui/icons.tsx:234` | `export function Icon(props: { name: IconName; size?: number })` | CONFIRMÉ |
| F19 | `IconName` est une union fermée de noms **produit** ; imports par icône depuis `lucide-solid/icons/<nom>` | `icons.tsx:67-68` · `icons.tsx:10-12` | `export type IconName = \| "brain" \| "sparkles" \| "new-session"` · `lucide-solid/icons/<nom>` | CONFIRMÉ |
| F20 | Les noms pertinents existent bien dans l'union | `icons.tsx:68-121` | `"square-terminal"` (94) · `"search"` (76) · `"bot"` (96) · `"sparkles"` (69) · `"brain"` (68) · `"file-code"` (103) · `"workflow"` (117) | CONFIRMÉ |
| F21 | La table `GLYPHS: Record<IconName, LucideIcon>` fait le lien nom → dessin | `icons.tsx:134` · `icons.tsx:206` | `const GLYPHS: Record<IconName, LucideIcon> = {` · `"square-terminal": SquareTerminal,` | CONFIRMÉ |
| F22 | La couleur de l'icône vient toujours de la ligne porteuse (`currentColor`), jamais du dessin | `icons.tsx:19-20` · `icons.tsx:240` | `` - `color: currentColor` : la couleur vient de la ligne qui porte l'icône `` · `class="ui-icon"` | CONFIRMÉ |
| F23 | Il existe une cartographie **outil → icône** réutilisable : `toolFamily(tool): IconName` | `packages/webui/src/screens/thread/step-identity.ts:59` | `export function toolFamily(tool: string): IconName {` | CONFIRMÉ |
| F24 | Cette cartographie route déjà les outils d'agent vers `"bot"` (préfixes `subagent`/`agent`/`delegate`) | `step-identity.ts:54` | `[["subagent", "agent", "delegate"], "bot"],` | CONFIRMÉ |
| F25 | Elle est indexée sur le **nom d'outil**, pas sur le nom d'agent : aucune table agent → icône n'existe | `step-identity.ts:59-67` | `const name = tool.toLowerCase()` … `return "puzzle"` | ABSENT |
| F26 | ADR-011 classe « subagent » dans les concepts de domaine (T2, dessin bespoke), et interdit glyph/emoji comme icône | `docs/adr/ADR-011-design-contract-and-icon-system.md:92-94` | `- **T2 — domain concepts**, bespoke, drawn to the spec above: … harness, subagent, skill, plan, todo, tool families` · `- **T3 — forbidden**: emoji and Unicode glyphs as icons` | CONFIRMÉ |
| F27 | La primitive de ligne `ui/Row` possède déjà un emplacement d'icône de tête (`leading`) et un spinner d'état | `packages/webui/src/ui/row.tsx:23` · `row.tsx:203-205` | `leading?: JSX.Element` · `<GlyphSpinner class="ui-row-live" label={`${props.label} — in progress`} />` | CONFIRMÉ |

`SubagentRow` n'utilise pas `ui/Row` : il réimplémente sa rangée en `<button>` (F1). L'emplacement `leading` (F27) existe donc mais n'est pas branché sur cette liste.

### Q4 — Couleur d'agent

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F28 | La configuration accepte `color` avec deux formes : hex `#RRGGBB` **ou** un littéral de thème | `packages/opencode/src/config/agent.ts:16-19` | `const Color = Schema.Union([ Schema.String.check(Schema.isPattern(/^#[0-9a-fA-F]{6}$/)), Schema.Literals(["primary", "secondary", "accent", "success", "warning", "error", "info"]), ])` | CONFIRMÉ |
| F29 | Le champ est déclaré dans le schéma d'agent | `config/agent.ts:60-62` | `color: Schema.optional(Color).annotate({ description: "Hex color code (e.g., #FF5733) or theme color (e.g., primary)", })` | CONFIRMÉ |
| F30 | `color` est dans la liste des clés connues (donc pas rejeté comme inconnu) | `config/agent.ts:83` | `"color",` | CONFIRMÉ |
| F31 | `Agent.Info` (ce que sert `GET /agent`) porte la couleur, en `string` libre | `packages/opencode/src/agent/agent.ts:41` | `color: Schema.optional(Schema.String),` | CONFIRMÉ |
| F32 | `Session.Info` — le résumé de session servi — ne porte **que le nom** de l'agent, pas sa couleur | `packages/opencode/src/session/session.ts:228` | `agent: optionalOmitUndefined(Schema.String),` | ABSENT |
| F33 | La route `GET /agent` existe et renvoie `agent.list()` | `packages/opencode/src/server/routes/instance/httpapi/groups/instance.ts:52` · `.../handlers/instance.ts:80-81` | `agent: "/agent",` · `return yield* agent.list()` | CONFIRMÉ |
| F34 | La webui **jette** la couleur : `AgentSummary` ne déclare que nom, description, mode, modèle | `packages/webui/src/transport/agents.ts:19-26` | `export type AgentSummary = { name: string; description: string; mode: string; model?: {...} }` | CONFIRMÉ |
| F35 | `narrow()` reconstruit l'objet et ne recopie pas `color` (il recopie même `model`, ajouté après coup) | `transport/agents.ts:34-43` | `return { name, description: …, mode: …, model: parseModel(value.model), }` | CONFIRMÉ |
| F36 | `SubagentRow` (type domaine) n'a aucun champ couleur | `packages/webui/src/domain/subagents.ts:15-22` | `export type SubagentRow = { id: string; agent: string; title: string; … depth: number; … parentId?: string }` | ABSENT |
| F37 | La seule occurrence de « color » dans `domain/` est un commentaire, pas une lecture | `domain/subagents.ts:174` | `l'écran ne doit pas relire `permissions`/`questions` pour colorer une ancre` | CONFIRMÉ |
| F38 | La carte ne lit pas non plus de couleur d'agent : `MapRoot` porte `agent?: string`, sans couleur | `domain/subagents.ts:168` | `export type MapRoot = { id: string; agent?: string; title?: string; status?: string }` | ABSENT |

Appel existant qui **porte déjà** la couleur : `GET /agent` (F31, F33). Celui qui porte l'identité de la rangée (`GET /session`, résumé) ne la porte pas (F32), et le client la supprime même là où elle arrive (F34-F35).

### Q5 — Jetons de couleur utilisables

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F39 | Douze teintes de famille existent, dont une dédiée au sous-agent | `packages/webui/src/tokens.css:148-159` | `--fam-read: #4d7cfe;` … `--fam-subagent: #2dd4bf;` … `--fam-generic: #6f7a92;` | CONFIRMÉ |
| F40 | Quatre rôles d'état sont dérivés des familles / d'une valeur propre | `tokens.css:181-183` · `tokens.css:92` | `--info: var(--fam-read);` · `--ok: var(--fam-shell);` · `--warn: var(--attention);` · `--danger: #f25a5a;` | CONFIRMÉ |
| F41 | Trois niveaux de texte existent, tous neutres | `tokens.css:87-89` | `--text-1: var(--bluish-50);` · `--text-2: var(--bluish-400);` · `--text-3: var(--bluish-650);` | CONFIRMÉ |
| F42 | La règle du dépôt interdit une teinte de famille sur du **texte** : les familles teintent des icônes | `packages/webui/AGENTS.md:47-48` | `**Un seul accent** : une couleur chromatique sur du texte — l'erreur. Les familles d'outils teintent des icônes, jamais des mots.` | CONFIRMÉ |
| F43 | La règle « aucune valeur nue » impose le jeton pour toute couleur | `packages/webui/AGENTS.md:51` | `**Aucune valeur nue** : couleur, rayon, taille de police, espacement passent par un jeton.` | CONFIRMÉ |
| F44 | Un test refuse mécaniquement `color: var(--fam-*)` | `packages/webui/src/styles.contract.test.ts:119-124` | `test("les teintes de famille ne touchent jamais un texte", () => {` · `matchAll(/^\s*color\s*:\s*var\(\s*--fam-[a-z]+\s*\);/gm)` | CONFIRMÉ |
| F45 | Le test accepte en revanche une couleur littérale nulle part ailleurs qu'en `:root` | `packages/webui/AGENTS.md:103` | `couleur, rayon ou taille littérale hors `:root` ; jeton référencé non défini ; teinte de famille sur du texte` | CONFIRMÉ |

Conséquence factuelle : mettre le nom d'agent « dans sa couleur de configuration » (hex arbitraire ou `primary`) sur du **texte** heurte F42/F44 ; une teinte de famille sur le texte est refusée par le test (F44).

### Q6 — Contrastes

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F46 | Le seuil est écrit au dépôt : tout texte passe 4,5:1 sur les trois fonds | `docs/web-ui/CIBLE.md:473` | `Tout texte passe **4,5:1** sur les trois fonds.` | CONFIRMÉ |
| F47 | Le seuil est répété pour une ligne d'outil | `docs/web-ui/CONTRAT-COMPOSANTS.md:143` | `lisible (contraste ≥ 4,5:1) ; le libellé est un verbe.` | CONFIRMÉ |
| F48 | Aucun ratio mesuré n'est documenté pour `--text-3` (ni `--text-2`) posé sur `--wash-2` | `grep -rn "4\.5\|contraste\|contrast\|WCAG" docs/web-ui` → seuils seulement, aucune table de ratios par jeton | `Tout texte passe **4,5:1**` (seuil) | NON DOCUMENTÉ |
| F49 | Le seul chiffre historique de ratio concerne une autre source, pas nos jetons | `docs/web-ui/PROGRESS.md:821` | `DSH a mesuré que **son propre** texte tertiaire échouait au WCAG AA (3,55:1)` | CONFIRMÉ |

Aucune valeur de contraste n'est documentée **pour nos jetons** : la réponse honnête est « non documenté », pas « ça tient ». `--text-3: var(--bluish-650)` sur `--wash-2: #ffffff08` doit être mesuré dans le navigateur (cf. angles morts).

### Q7 — État vivant (statut, spinner)

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F50 | L'état de ligne est un type à quatre valeurs `ChatStatus \| "blocked"` | `packages/webui/src/domain/subagents.ts:70` | `export type RowState = ChatStatus \| "blocked"` | CONFIRMÉ |
| F51 | « blocked » prime : une permission ou une question en attente l'emporte sur le statut de flux | `domain/subagents.ts:72-73` | `return blocked ? "blocked" : status` | CONFIRMÉ |
| F52 | Le libellé de statut est produit par `rowStateLabel`, pas par le composant | `domain/subagents.ts:77` · `subagent-state.ts:24` | `export function rowStateLabel(state: RowState): string` · `label: () => rowStateLabel(status())` | CONFIRMÉ |
| F53 | Le statut sort sur trois canaux dans la rangée : attribut `data-status`, classes `is-busy`/`is-blocked`, et `span.agent-state` si libellé | `SubagentRow.tsx:28,31,39-41` | `data-status={agent.status()}` · `classList={{ "is-current": …, "is-busy": agent.status() === "busy", "is-blocked": agent.blocked() }}` | CONFIRMÉ |
| F54 | Aucun spinner n'existe dans la rangée : l'état vivant est une **couleur de pastille** | `thread.css:1581-1583` | `.agent-row.is-busy .agent-dot { background: var(--ok); }` | ABSENT |
| F55 | `SubagentRow.tsx` n'importe aucun composant d'animation | `SubagentRow.tsx:1-3` | `import { Show } from "solid-js"` (seul import de rendu) | ABSENT |
| F56 | La règle impose que le spinner **remplace** l'icône, sans s'ajouter | `packages/webui/AGENTS.md:79-80` | `Une ligne commence par une icône qui donne du volume (`square-terminal` pour `bash`) ; l'état vivant (spinner) **remplace** cette icône pendant `running`, il ne s'ajoute pas.` | CONFIRMÉ |
| F57 | Le spinner existe ailleurs et peut être réutilisé : `GlyphSpinner` | `packages/webui/src/ui/glyph-spinner.tsx:22` · `ui/row.tsx:204` | `export function GlyphSpinner(props: { class?: string; label?: string })` | CONFIRMÉ |

Il n'y a donc aujourd'hui **ni icône à remplacer ni spinner** dans la rangée : la règle `AGENTS.md:79-80` n'est pas applicable en l'état et le devient dès qu'une icône est ajoutée.

### Q8 — Tests existants de la rangée

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| F58 | `AC-1` vérifie le contenu de la rangée : nom, tâche, statut, absence de statut au repos | `packages/webui/src/screens/thread/subagents.test.tsx:305-309` | `expect(rows[0].querySelector(".agent-name")?.textContent).toBe("qa")` · `expect(rows[0].getAttribute("data-status")).toBe("idle")` · `expect(rows[0].querySelector(".agent-state")).toBeNull()` | CONFIRMÉ |
| F59 | `AC-8` vérifie la densité et la copie : 3 `.agent-row[data-session]`, `min-height: var(--row-h)`, indentation `--sub-depth`, hauteur ≤ 2 × line-height | `subagents.test.tsx:805-847` | `expect(panel?.querySelectorAll(".agent-row").length).toBe(3)` · `expect(rule(".agent-row")).toContain("min-height: var(--row-h)")` · `expect(rowHeight).toBeLessThanOrEqual(2 * lineHeight)` | CONFIRMÉ |
| F60 | `AC-8` interdit aussi les mots internes dans le texte visible de la feuille | `subagents.test.tsx:813-815` | `for (const internal of ["parentID", "subtask", "HIDDEN_TYPES", "step-start", "step-finish"]) { expect(text).not.toContain(internal) }` | CONFIRMÉ |
| F61 | La carte a son propre test d'identité : `map-agent` textContent | `packages/webui/src/screens/thread/parts/SubagentMap.test.tsx:110` | `expect(anchor.querySelector(".map-agent")?.textContent).toBe("general")` | CONFIRMÉ |
| F62 | Le test « outil inconnu garde une icône » porte sur les **lignes d'outil**, pas sur les rangées d'agent | `packages/webui/src/screens/thread/density.test.tsx:287-290` | `expect(root.querySelector("details.step svg")).not.toBeNull()` | CONFIRMÉ |
| F63 | Aucun test n'asserte une icône de tête dans `.agent-row` | `grep -n "agent-row" packages/webui/src/screens/thread/*.test.tsx` → `subagents.test.tsx:830,831,833` seulement (comptage + CSS), jamais un `svg` | `querySelectorAll(".agent-row")` | ABSENT |

## Absences vérifiées

| # | Ce qui est absent | Recherche | Résultat |
|---|---|---|---|
| A1 | Élément/icône dans la rangée | lecture intégrale de `SubagentRow.tsx` (44 lignes) → aucun `Icon`, aucun `svg` | 0 occurrence |
| A2 | Spinner dans la rangée | `grep -n "Spinner\|GlyphSpinner" packages/webui/src/screens/thread/parts/SubagentRow.tsx` | 0 occurrence |
| A3 | Couleur d'agent côté client | `grep -n "color" packages/webui/src/domain/` | 1 occurrence, un commentaire (`subagents.ts:174`) |
| A4 | Couleur dans le résumé servi | `Session.Info` (`session/session.ts:215-235`) : `agent` est une `String` (nom) | 0 champ couleur |
| A5 | Table agent → icône | `grep -n "agentFamily\|agentIcon\|AGENT_FAMILY" packages/webui/src` | 0 occurrence |
| A6 | Ratio de contraste documenté par jeton | `grep -rn "4\.5\|contraste\|WCAG" docs/web-ui` | seuils présents, valeurs par jeton absentes |
| A7 | Test d'icône de rangée | `grep -n "agent-row"` sur les tests de l'écran thread | assertions de comptage/CSS uniquement |

## Angles morts

- **Contraste non mesuré** : aucune capture ni calcul pour `--text-3` / `--text-2` sur `--wash-2` ; la règle 4,5:1 est écrite (F46) mais non vérifiée pour ces jetons.
- `SubagentMap.tsx` lu jusqu'à la ligne 140 (géométrie des arêtes) ; la fin du fichier (rendu `.map-root`, lignes 140-…) n'a pas été relue.
- `SubagentsPanel.tsx` et `subagent-history.ts` non lus : l'enveloppe de la liste et l'hydratation n'ont pas été inspectées.
- Le côté serveur n'a pas été parcouru au-delà de `config/agent.ts`, `agent/agent.ts`, `session/session.ts` et du groupe de routes `instance` : la question « comment `color` arrive au client » est tranchée pour `/agent` et `/session`, pas pour `PATCH /config` ni pour un éventuel événement SSE d'agent.
- Aucune vérification qu'un agent réel du dépôt porte effectivement un `color` (les `.opencode/agent/*.md` n'ont pas été lus) : on sait que le champ est **accepté**, pas qu'il est **renseigné**.
- ADR-011 classe « subagent » en T2 mais je n'ai pas confirmé qu'un dessin dédié existe dans `GLYPHS` sous ce nom ; l'union `IconName` ne contient pas `"subagent"` (F19-F20), seulement `"bot"`.

## Ce qui manque pour décider

- **Source de l'icône** : aucune table `agent → IconName` n'existe (A5) ; `toolFamily` est indexée sur l'outil (F23-F25). Il faut choisir entre une nouvelle table d'agent et une famille unique `"bot"` pour tous.
- **Chemin de la couleur** : `Agent.Info.color` existe (F31) et `/agent` le sert (F33), mais `Session.Info` ne le porte pas (F32) et `transport/agents.ts` le jette (F34-F35). Il faut désigner l'appel qui doit le porter et si `SubagentRow` gagne un champ.
- **Contrat de couleur** : la valeur configurée est un hex arbitraire ou un littéral de thème (F28), alors que le dépôt interdit une couleur littérale hors `:root` et une teinte de famille sur du texte (F42-F44). Il faut décider de la conversion (famille/état autorisé) avant d'écrire le CSS.
- **Comportement quand `color` est absent** : aucun défaut n'est documenté pour la couleur d'agent ; il faut nommer le jeton de repli.
- **Sémantique état/icône** : aujourd'hui l'état est une couleur de pastille (F54) ; la règle « le spinner remplace l'icône » (F56) n'est satisfaite que si l'icône et le spinner occupent le même emplacement.
## Suivi

- 2026-11-23 — D-0031 livré : gentIcon/gentHue (pur), AgentSummary.color + listAgentColors (lecture unique, sous-agents compris), rangée icône → nom → libellé → pastille → statut, inline --agent-hue seulement pour un hex ; tests subagent-row.test.tsx (9), A/B rouge 9/9 puis vert 34/34.
