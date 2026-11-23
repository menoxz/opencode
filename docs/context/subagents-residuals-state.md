# État des résidus — écrans sous-agents

- **Date** : 2026-11-23
- **Décisions visées** : `D-0027` (`docs/DECISIONS.md:372-389`), `D-0028` (`docs/DECISIONS.md:391-402`)
- **Périmètre lu** : `docs/DECISIONS.md`, `docs/web-ui/PROGRESS.md:4438-4477`, `packages/webui/src/screens/thread/**`,
  `packages/webui/src/domain/subagents.ts`, `packages/webui/src/domain/agents.ts`, `packages/webui/src/shell/live.ts` (absent)
- **État** : partiel (aucune exécution de test : `bash` restreint à `git log|show|diff|status`)

## Q1 — Timers : annulés ou non

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| Q1-1 | Horloge du fil : `setInterval` de 1000 ms, annulé par `onCleanup` | `packages/webui/src/screens/thread/runtime.ts:67` | « const timer = setInterval(() => setNow(Date.now()), 1000) » | absent (annulé `:68`) |
| Q1-2 | Annulation effective de l'horloge | `packages/webui/src/screens/thread/runtime.ts:68` | « onCleanup(() => clearInterval(timer)) » | absent |
| Q1-3 | Polling de la liste d'agents : `setInterval` de 4000 ms, dans un `createEffect(on(...))` | `packages/webui/src/screens/thread/agents-state.ts:53` | « const timer = setInterval(() => { » | absent (annulé `:56`) |
| Q1-4 | Annulation du polling agents | `packages/webui/src/screens/thread/agents-state.ts:56` | « onCleanup(() => clearInterval(timer)) » | absent |
| Q1-5 | Intervalle d'état « running » | `packages/webui/src/screens/thread/running.ts:42` | « const timer = window.setInterval(check, interval) » | absent (annulé `:43`) |
| Q1-6 | Annulation de l'intervalle running | `packages/webui/src/screens/thread/running.ts:43` | « onCleanup(() => window.clearInterval(timer)) » | absent |
| Q1-7 | `setTimeout` **récursif** de `ThreadBody` : poignée non stockée, aucun `clearTimeout` | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:132` | « if (left > 0) setTimeout(() => write(left - 1), 0) » | présent (non annulé) |
| Q1-8 | L'écriture différée est gardée par un drapeau de démontage, pas par une annulation de timer | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:71-72` | « onCleanup(() => { » / « disposed = true » | présent (écriture gardée) |
| Q1-9 | Mesure des hauteurs : `requestAnimationFrame` sans poignée, donc sans `cancelAnimationFrame` | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:186` | « requestAnimationFrame(() => { » | présent (non annulé) |
| Q1-10 | Frame de collage : poignée `snapFrame` | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:229` | « snapFrame = requestAnimationFrame(() => { » | absent (annulé) |
| Q1-11 | Annulation de `snapFrame` au démontage | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:207` | « if (snapFrame !== undefined) cancelAnimationFrame(snapFrame) » | absent |
| Q1-12 | Annulation de `snapFrame` au masquage | `packages/webui/src/screens/thread/parts/TurnWindow.tsx:213-214` | « if (hidden && snapFrame !== undefined) { » / « cancelAnimationFrame(snapFrame) » | absent |
| Q1-13 | Timer « copié » du pied de tour, annulé avant reprogrammation | `packages/webui/src/screens/thread/parts/TurnFoot.tsx:42` | « timer = setTimeout(() => setCopied(false), 1600) » | absent (annulé `:40`) |
| Q1-14 | Lissage du texte en flux : timer annulé à chaque frappe et à la fermeture | `packages/webui/src/screens/thread/streaming-text.ts:48` | « if (!timer) timer = setTimeout(flush, wait) » | absent (annulé `:36`, `:52`) |
| Q1-15 | Écouteur `scroll` de la carte : ajouté et retiré (pas un timer, même question de démontage) | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:100` | « scroller?.addEventListener("scroll", measure, { passive: true }) » | absent (retiré `:104`) |
| Q1-16 | Les autres `setTimeout` du périmètre sont des attentes de test, pas du code de production | `packages/webui/src/screens/thread/subagents.test.tsx:67` | « await new Promise((ready) => setTimeout(ready, 0)) » | hors production |

## Q2 — `EDGES-SHARED-EXIT-RUN`

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| Q2-1 | Une seule abscisse de gouttière est calculée pour **toutes** les arêtes, hors de la boucle des arêtes | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:67` | « Math.max(2, Math.min(...boxes.map((entry) => entry.left)) - GUTTER) : 2 » | présent |
| Q2-2 | Chaque arête est une polyligne à 4 points, partant du bas du parent vers le haut de l'enfant | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:77` | « `${parent.x},${parent.bottom}`, » | présent |
| Q2-3 | Le 2e point de toute arête est sur l'abscisse `gutter`, à la hauteur du parent | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:78` | « `${gutter},${parent.bottom}`, » | présent |
| Q2-4 | Le 3e point est sur la **même** abscisse `gutter`, à la hauteur de l'enfant | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:79` | « `${gutter},${child.top}`, » | présent |
| Q2-5 | Le segment 2→3 est donc vertical et colinéaire d'une arête à l'autre : deux arêtes dont les intervalles verticaux se recouvrent dessinent le même segment | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:78-79` | « `${gutter},${parent.bottom}`, » / « `${gutter},${child.top}`, » | présent (segment commun) |
| Q2-6 | Intention déclarée du tracé : sortie par la gouttière, aucune traversée de nœud non extrémité | `packages/webui/src/screens/thread/parts/SubagentMap.tsx:10` | « Chaque trait sort par une **gouttière gauche** avant de descendre, » | présent |
| Q2-7 | Une arête par nœud, `from` = `parentID` réel | `packages/webui/src/domain/subagents.ts:129` | « return rows.flatMap((row) => (row.parentId ? [{ from: row.parentId, to: row.id }] : [])) » | présent |
| Q2-8 | Le résidu `EDGES-SHARED-EXIT-RUN` est consigné comme non refermé | `docs/DECISIONS.md:402` | « Résidu : `EDGES-SHARED-EXIT-RUN` (segment de sortie commun, low) ; petit-enfant non observé en QA. » | présent (résidu déclaré) |
| Q2-9 | QA antérieure : 2 polylignes, 0 croisement, contraste +24 — ne teste pas le partage de segment | `docs/DECISIONS.md:389` | « carte `.map-root` + 2 `<polyline>` en gouttière avec 0 croisement et contraste +24 » | présent |

## Q3 — `AC-2` défilement

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| Q3-1 | Capture unique `remember()` : lit `scrollTop` du corps **avant** masquage, pour la session affichée | `packages/webui/src/screens/thread/Thread.tsx:68` | « const remember = () => nav.rememberScroll(shown(), body()?.scrollTop) » | prouvé par test |
| Q3-2 | Site d'appel n°1 : remplacement du corps racine | `packages/webui/src/screens/thread/Thread.tsx:153` | « nav.rememberScroll(props.sessionId, previous.scrollTop) » | prouvé par test |
| Q3-3 | Site d'appel n°2 : remplacement du corps enfant | `packages/webui/src/screens/thread/Thread.tsx:172` | « nav.rememberScroll(shown(), previous.scrollTop); child.setBody(element) » | prouvé par test |
| Q3-4 | Mémoire par session : une `Map` id→position | `packages/webui/src/screens/thread/display.ts:23` | « const scrolls = new Map<string, number>() » | prouvé par test |
| Q3-5 | Écriture gardée contre `NaN`/`Infinity` | `packages/webui/src/screens/thread/display.ts:25` | « if (typeof top === "number" && Number.isFinite(top)) scrolls.set(id, top) » | prouvé par test |
| Q3-6 | Lecture par session | `packages/webui/src/screens/thread/display.ts:27` | « const restoreScroll = (id: string) => scrolls.get(id) » | prouvé par test |
| Q3-7 | Restauration : la valeur de `Thread` prime, `savedScroll` n'est qu'un repli | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:127` | « const top = props.restore?.() ?? savedScroll » | prouvé par test |
| Q3-8 | Écriture différée, seulement quand l'élément est visible | `packages/webui/src/screens/thread/parts/ThreadBody.tsx:131` | « if (element.style.display !== "none") { element.scrollTop = top; return } » | prouvé par test |
| Q3-9 | Nom exact du test 1 | `packages/webui/src/screens/thread/subagents.test.tsx:416` | « AC-2 : le retour au parent garde les mêmes nœuds .turn et restaure son défilement » | prouvé par test |
| Q3-10 | Test 1 : position posée à 321, perte simulée sous `display:none`, retour | `packages/webui/src/screens/thread/subagents.test.tsx:428` | « const scroll = stubScroll(rootBody, 321) » | prouvé par test |
| Q3-11 | Test 1 : assertion numérique finale | `packages/webui/src/screens/thread/subagents.test.tsx:467` | « expect(scroll.value).toBe(321) » | prouvé par test |
| Q3-12 | Test 1 : discriminance déclarée dans le test | `packages/webui/src/screens/thread/subagents.test.tsx:466` | « Restauration réelle : le test échoue si l'effet de `ThreadBody` est retiré. » | prouvé par test |
| Q3-13 | Test 2 (sans geste `scroll` préalable) : la valeur ne peut venir que de la capture de `Thread` | `packages/webui/src/screens/thread/subagents.test.tsx:481` | « Aucun geste `scroll` avant l'ouverture : la valeur ne peut venir que de la capture de `Thread`. » | prouvé par test |
| Q3-14 | Test 2 : `scroll` tardif sur corps masqué neutralisé, puis 321 au retour | `packages/webui/src/screens/thread/subagents.test.tsx:503` | « expect(scroll.value).toBe(321) » | prouvé par test |
| Q3-15 | Nom exact du test 3 (bascule Logs) | `packages/webui/src/screens/thread/thread-ui.test.tsx:808` | « le defilement du fil survit a l aller-retour Logs (QA-2) » | prouvé par test |
| Q3-16 | Test 3 : 512 posé, 0 pendant le masquage, 512 au retour | `packages/webui/src/screens/thread/thread-ui.test.tsx:833` | « expect(body.scrollTop).toBe(512) » | prouvé par test |
| Q3-17 | Test 3 : la position vaut bien 0 quand le corps est masqué (le test mesure la perte) | `packages/webui/src/screens/thread/thread-ui.test.tsx:838` | « expect(body.scrollTop).toBe(0) » | prouvé par test |
| Q3-18 | A/B déjà consigné : rouge sans correctif, vert avec | `docs/web-ui/PROGRESS.md:4473` | « (rouge avant : `+0`, vert après) » | prouvé par test |
| Q3-19 | Limite : la restauration n'a pas été observée en navigateur | `docs/DECISIONS.md:389` | « scroll navigateur **non observé** (`.thread-body` 691=691) » | non observé (fixture) |

## Q4 — Traçabilité des identifiants

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| Q4-1 | `F-07` : aucune définition dans le dépôt | `grep -rn "F-07" docs/ packages/webui/src` → 0 occurrence hors agrégat `DECISIONS.md:389` | — | non défini |
| Q4-2 | `F-08` : aucune définition | `grep -rn "F-08" docs/ packages/webui/src` → 0 occurrence hors agrégat `DECISIONS.md:389` | — | non défini |
| Q4-3 | `F-12` : aucune définition | `grep -rn "F-12" docs/ packages/webui/src` → 0 occurrence hors agrégat `DECISIONS.md:389` | — | non défini |
| Q4-4 | `F-14` : aucune définition | `grep -rn "F-14" docs/ packages/webui/src` → 0 occurrence hors agrégat `DECISIONS.md:389` | — | non défini |
| Q4-5 | `F-15` : aucune définition | `grep -rn "F-15" docs/ packages/webui/src` → 0 occurrence hors agrégat `DECISIONS.md:389` | — | non défini |
| Q4-6 | `F-16` : aucune définition | `grep -rn "F-16" docs/ packages/webui/src` → 0 occurrence hors agrégat `DECISIONS.md:389` | — | non défini |
| Q4-7 | `F-17` : aucune définition | `grep -rn "F-17" docs/ packages/webui/src` → 0 occurrence hors agrégat `DECISIONS.md:389` | — | non défini |
| Q4-8 | `F-18` : aucune définition | `grep -rn "F-18" docs/ packages/webui/src` → 0 occurrence hors agrégat `DECISIONS.md:389` | — | non défini |
| Q4-9 | `F-21` : aucune définition | `grep -rn "F-21" docs/ packages/webui/src` → 0 occurrence hors agrégat `DECISIONS.md:389` | — | non défini |
| Q4-10 | `F-22` : aucune définition | `grep -rn "F-22" docs/ packages/webui/src` → 0 occurrence hors agrégat `DECISIONS.md:389` | — | non défini |
| Q4-11 | `F-34` : mentionné (jamais défini) dans le résultat de `D-0027` | `docs/DECISIONS.md:389` | « Résidus : F-34 sans test dédié, F-36 timers non annulés » | non défini (mentionné) |
| Q4-12 | `F-34` : mentionné dans le commentaire de capture du défilement | `packages/webui/src/screens/thread/Thread.tsx:67` | « Capture unique avant tout masquage : liste, carte, crumb, remplacement de corps (F-33/F-34). » | non défini (mentionné) |
| Q4-13 | `F-36` : mentionné une seule fois, sans définition | `docs/DECISIONS.md:389` | « F-36 timers non annulés » | non défini (mentionné) |
| Q4-14 | Les identifiants sans définition n'apparaissent que dans l'énumération agrégée du résultat de `D-0027` | `docs/DECISIONS.md:389` | « F-07/F-08/F-12/F-14–F-18/F-21/F-22, `UI-GRID` absent, `SESSION-BOUNCE` non reproduit. » | non défini |

## Q5 — `UI-GRID` et `SESSION-BOUNCE`

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| Q5-1 | `docs/design/UI-GRID.md` n'existe pas | `glob docs/design/UI-GRID.md` → 0 fichier | — | absent |
| Q5-2 | L'absence est déjà consignée dans le besoin | `docs/NEED.md:656` | « **Grille UI** : `docs/design/UI-GRID.md` absent du dépôt (vérifié par `glob`) » | absent (confirmé) |
| Q5-3 | L'absence est consignée dans la carte de manques | `docs/context/webui-subagents-gap.md:172` | « `docs/design/UI-GRID.md` » / « 0 fichier (le dossier n'existe pas) » | absent (confirmé) |
| Q5-4 | `SESSION-BOUNCE` : une seule occurrence dans tout le dépôt, dans `DECISIONS.md` | `docs/DECISIONS.md:389` | « `SESSION-BOUNCE` non reproduit » | 0 occurrence hors DECISIONS/PROGRESS |
| Q5-5 | Aucune occurrence dans `docs/web-ui/PROGRESS.md` ni ailleurs | `grep -rn "SESSION-BOUNCE" .` → 1 match (`docs/DECISIONS.md:389`) | — | 0 occurrence hors DECISIONS |

## Q6 — Profondeur > 1 (petit-enfant)

| # | Fait | Preuve (chemin:ligne) | Extrait | État |
|---|---|---|---|---|
| Q6-1 | L'arbre client est construit récursivement depuis `parentID` | `packages/webui/src/domain/agents.ts:68` | « const build = (parentID: string): AgentNode[] => » | présent |
| Q6-2 | La récursion descend d'un niveau par appel | `packages/webui/src/domain/agents.ts:78` | « children: build(session.id), » | présent |
| Q6-3 | Les lignes de la liste sont produites par un parcours portant `depth` et `parentId` | `packages/webui/src/domain/subagents.ts:34` | « const walk = (list: readonly AgentNode[], depth: number, parentId?: string) => { » | présent |
| Q6-4 | L'indentation est la profondeur, pas une imbrication de listes | `packages/webui/src/domain/subagents.ts:37` | « walk(node.children, depth + 1, node.id) » | présent |
| Q6-5 | La carte porte la profondeur sur le nœud | `packages/webui/src/screens/thread/parts/SubagentNode.tsx:45` | « style={{ "--sub-depth": `${props.row.depth}` }} » | présent |
| Q6-6 | L'indentation CSS est calculée depuis ce jeton | `packages/webui/src/screens/thread/thread.css:1601` | « padding-left: calc(var(--space-3) + var(--sub-depth, 0) * var(--space-5)); » | présent |
| Q6-7 | La liste est aplatie : la hiérarchie est une donnée de ligne | `packages/webui/src/screens/thread/parts/SubagentList.tsx:8` | « Une seule liste, **aplatie** : la profondeur est une donnée de la ligne » | présent |
| Q6-8 | Une arête relie chaque nœud à son `parentID` réel, donc aussi un petit-enfant | `packages/webui/src/domain/subagents.ts:127` | « Une arête par nœud : `from` est son `parentID` réel, y compris la racine qui n'est pas un nœud. » | présent |
| Q6-9 | Test liste : les profondeurs attendues sont 0/1/0 — aucun niveau 2 | `packages/webui/src/screens/thread/subagents.test.tsx:303` | « expect(rows.map((row) => row.getAttribute("data-depth"))).toEqual(["0", "1", "0"]) » | test à depth 2 absent |
| Q6-10 | Test liste : l'indentation suit la profondeur | `packages/webui/src/screens/thread/subagents.test.tsx:311` | « expect(rows.map((row) => row.style.getPropertyValue("--sub-depth"))).toEqual(["0", "1", "0"]) » | présent (depth ≤ 1) |
| Q6-11 | Fixtures de la carte : `depth` 0 et 1 seulement | `packages/webui/src/screens/thread/parts/SubagentMap.test.tsx:36-38` | « { id: "a1", agent: "qa", title: "A1", depth: 1, parentId: "a" }, » | test à depth 2 absent |
| Q6-12 | Un commentaire de test évoque l'arête du petit-enfant | `packages/webui/src/screens/thread/subagents.test.tsx:886` | « L'arête dit le parent réel du petit-enfant ; un frère d'un autre arbre n'a aucun nœud. » | mention (assertion non lue) |
| Q6-13 | La navigation empile le chemin réel, pas la session cliquée | `packages/webui/src/screens/thread/navigation.ts:19` | « On ne se contente pas d'empiler la session cliquée : ouvrir un petit-enfant depuis la liste doit » | présent |

## Angles morts

- **Aucune exécution** : `bash` n'autorise que `git log|show|diff|status` dans cette session ; les tests ne sont donc **pas** rejoués, leur état vient du code lu et des rapports `PROGRESS.md`/`DECISIONS.md`.
- **`packages/webui/src/shell/live.ts`** : le fichier n'existe pas au chemin donné (`grep` sur ce chemin → « No files found ») ; son équivalent (flux temps réel) n'a pas été cherché ailleurs, donc les timers du transport ne sont pas inventoriés.
- **`packages/webui/AGENTS.md`** non lu (hors budget de lecture atteint).
- **`docs/NEED.md` `B-0003` / `AC-1`…`AC-8`** : non lus en clair ; seuls les renvois `DECISIONS.md:375` et les libellés de tests cités, aucune définition d'`AC` n'est reproduite ici.
- **`thread-ui.test.tsx` lignes 808-857** lues par extraits de `grep` uniquement : le corps du test (montage, bascule) n'est pas cité ; seules les assertions numériques le sont.
- **`subagents.test.tsx:886`** : le commentaire est cité, l'assertion qui le suit n'a pas été lue.
- **`ThreadBody` lignes 120-140** : extraits obtenus par `grep` (le `read` a renvoyé « déjà couvert ») ; le corps de la fonction `write` n'est pas cité.
- **`thread.css`** : cité via `grep` seulement ; les règles `.map-root`/`.map-node` (géométrie, `stroke-width`) ne sont pas lues.
- **Captures / QA navigateur** : aucun relevé neuf ; les chiffres QA cités (`0 croisement`, `contraste +24`, `691=691`) proviennent de `DECISIONS.md:389`, pas d'une observation faite ici.

## Rejeu

```powershell
# Q1 — timers du périmètre
rg -n "setTimeout|setInterval|requestAnimationFrame|clearTimeout|clearInterval" packages/webui/src/screens/thread

# Q2 — routage des arêtes
rg -n "gutter|polyline|edgePairs" packages/webui/src/screens/thread/parts/SubagentMap.tsx packages/webui/src/domain/subagents.ts
rg -n "EDGES-SHARED-EXIT-RUN" .

# Q3 — défilement
rg -n "rememberScroll|restoreScroll|savedScroll" packages/webui/src/screens/thread packages/webui/src/screens/thread/parts
rg -n "AC-2|toBe\(321\)|toBe\(512\)" packages/webui/src/screens/thread/subagents.test.tsx packages/webui/src/screens/thread/thread-ui.test.tsx

# Q4 — identifiants
rg -n "F-07|F-08|F-12|F-14|F-15|F-16|F-17|F-18|F-21|F-22|F-34|F-36" docs packages/webui/src

# Q5 — UI-GRID / SESSION-BOUNCE
rg --files docs/design | rg "UI-GRID"
rg -n "SESSION-BOUNCE" .
rg -n "UI-GRID" docs

# Q6 — profondeur
rg -n "depth|--sub-depth|petit-enfant" packages/webui/src/domain packages/webui/src/screens/thread
```

## Suivi

- 2026-11-23 : R1/R2/R3 fermés par D-0029, commits `5d195731e` + `4be02b5c1` ; docs dans le commit qui porte cette ligne ; tests `870`+ (exit 0)
