# Carte des sous-agents — hauteur du canevas (D-0034, AC-6)

## Cause

`.subagents-map` ne déclarait **aucune hauteur**, et tous ses sommets sont en `position: absolute`
(`.map-root`, `.map-node`, `.map-source`), donc hors flux. Un conteneur sans hauteur propre et sans
enfant dans le flux vaut `0`, et il porte `overflow: auto` : tout le canevas est découpé, aucun nœud
n'est atteint par le pointeur, et un geste sur le fond fait défiler le conteneur au lieu de déplacer
un nœud.

Mesuré en QA le 2026-11-23 sur une session à 20 sous-agents :

| Relevé | Avant |
|---|---|
| `.subagents-map` | `w=521 h=0`, `clientHeight=0`, `scrollHeight=2176` |
| `elementFromPoint` au centre et aux coins des nœuds | `DIV.agents-body` pour **0/20** nœuds |
| glissement (+40, +24) | **tous** les nœuds translatés de +274 px (défilement du conteneur, pas du nœud) |
| après `Ctrl+R` | feuille Map vide alors que `.map-node` reste à 20 dans le DOM (même cause) |

## Correctif

1. **Hauteur déclarée** — `SubagentMap.tsx` pose `style={{ height: `${size().height}px` }}` sur le
   canevas. `size()` est `canvasSize(positions(), boxes())`, la même géométrie que celle des arêtes :
   la valeur est juste au **premier** rendu, sans mesure post-mount ni `ResizeObserver` — c'est ce qui
   la rend valable après un rechargement, avant toute interaction.
2. **Plancher** — `thread.css` ajoute `min-height: var(--map-min-h)` sur `.subagents-map`, avec
   `--map-min-h: 200px` dans `:root` (= `MAP_MIN.height` de `map-layout.ts`). Un canevas sans nœud
   garde une aire réelle au lieu de retomber à `0`.
3. **Empilement conservé** — sommets `position: absolute` avec `z-index: 1`, calque d'arêtes
   `z-index: 0` et `pointer-events: none`, `overflow: auto` sur le canevas : le défilement deux axes
   fonctionne et les nœuds restent les seules cibles.

## Mesure

| Relevé | Valeur |
|---|---|
| `canvasSize()` canevas de test (4 sommets : racine + 3 agents) | `{width: 320, height: 384}` → `style.height = "384px"` |
| `canvasSize({}, {})` (aucun nœud) | `{width: 320, height: 200}` → `"200px"` |
| avant correctif, même fixture (jsdom) | `style.height = ""` → les deux tests de hauteur échouent |

A/B rejoué : propriété `style` retirée → 2 tests rouges sur 16 ; restaurée → 16/16 verts.

**Limite non prouvable en jsdom** : jsdom n'applique aucune mise en page, donc `clientHeight` y vaut
`0` par construction — la correction de `clientHeight`/`scrollHeight` (et le hit-test 20/20 après
`Ctrl+R`) ne se mesure que dans un navigateur. Le test jsdom vérifie la **cause** (hauteur déclarée,
non nulle, identique au modèle) et, si `clientHeight` devenait calculé, sa cohérence avec elle.
