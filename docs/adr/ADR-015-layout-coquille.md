# ADR-015: la coquille — le layout qui héberge tous les écrans

## Statut
**Accepté** — 2026-11-03. Précède la réécriture des écrans : sans coquille, chaque écran réinvente ses
marges, sa largeur et sa place, et c'est exactement ce qui a produit l'interface supprimée.

## Décision

L'application est une **grille à zones nommées**, et chaque écran occupe une seule zone. Rien d'autre
n'est décidé dans un écran : ni la largeur, ni le fond, ni le défilement.

```
┌─────────────┬──────────────────────────────────────────────┐
│             │  header        titre · état · actions        │  48 px, filet bas
│  rail       ├──────────────────────────────────────────────┤
│  280 px     │                                              │
│  fixe       │  content       ← **l'écran se monte ici**     │  défile seul
│  défile     │                 largeur de lecture 780 px     │
│  seul       │                                              │
│             ├──────────────────────────────────────────────┤
│             │  composer      saisie · état · envoi         │  auto, filet haut
└─────────────┴──────────────────────────────────────────────┘
                              overlay : feuilles (ui/Sheet), au-dessus de tout
```

| Zone | Propriétaire | Rôle | Mesure |
|---|---|---|---|
| `rail` | coquille | navigation : projets, sessions, outils, réglages | **280 px** (35 × 8), fixe, défile seul |
| `header` | coquille, **rempli par l'écran** | où l'on est, ce qui est actif, actions de l'écran | 48 px (6 × 8) |
| `content` | **l'écran** | le contenu | largeur de lecture **780 px** centrée dans la zone |
| `composer` | coquille, **rempli par l'écran** | l'action principale, quand l'écran en a une | hauteur libre |
| `overlay` | `ui/Sheet` | décision qui interrompt | au-dessus de tout, `z-index` réservé |

## Pourquoi cette forme, et pas une autre

**Comparaison des deux formes plausibles.**

| | Barre latérale + contenu (retenu) | Navigation par onglets en haut |
|---|---|---|
| Comportement à 3 écrans | identique | identique |
| Comportement à 12 écrans | le rail défile, la liste reste lisible | les onglets débordent, puis se replient en menu — deux fois plus de code |
| Coût d'un écran | nul : la coquille ne change pas | chaque écran ajoute une entrée et sa règle d'affichage |
| Densité | le rail est hors du champ de lecture | la barre mange la hauteur du contenu |
| Ce que l'outil doit montrer en permanence | **les sessions** (c'est le sujet) | rien d'équivalent |

Le rail gagne parce que le sujet de l'outil est la **liste des sessions** : elle doit rester visible
pendant qu'on lit une conversation. Une barre d'onglets ne peut pas le faire, et elle casse au nombre
d'écrans — c'est le motif documenté dans `CIBLE.md` §13.

## Le contrat d'un écran envers la coquille

Un écran ne reçoit que ces quatre choses, et ne peut rien supposer d'autre :

```ts
type ScreenProps = {
  header?: JSX.Element      // titres, état, actions — posés dans la zone header
  footer?: JSX.Element      // composer, barre d'état — posés dans la zone footer
  children: JSX.Element     // le contenu
}
```

Ce que la coquille garantit, et qu'aucun écran ne redéfinit : le fond, la largeur de lecture, le
défilement, les filets, la hauteur du header, la position des feuilles. Ajouter un écran = ajouter un
composant qui remplit `content` ; il n'ajoute **aucune** marge ni fond.

## Ce que ce layout rend facile ensuite

- **Définir les écrans** : chaque case du rail est un écran à écrire, avec ses entrées et sorties déjà
  bornées par `src/screens/AGENTS.md`. Un écran sans `footer` n'a pas d'action principale — visible
  d'un coup d'œil dans la structure.
- **Adapter à l'UX** : les dimensions sont des jetons, donc une décision de largeur ou de densité se
  prend **une fois** dans `shell.css`, pas écran par écran.
- **Composer** : la zone `content` accepte n'importe quel écran sans le connaître ; la coquille ne
  dépend d'aucun.

## Limites connues, assumées

- **Pas de responsive** dans ce lot. À 900 px de large, le rail reste à 280 px et le contenu se
  rétrécit. C'est acceptable pour un outil local mono-utilisateur ; le jour où ce n'est plus le cas,
  le seuil et le repli du rail se décident dans ce fichier.
- **`header` et `footer` remplis par l'écran, pas par la coquille** : c'est le seul endroit où un écran
  peut agir sur le cadre. Alternative écartée pour l'instant — une coquille qui ne connaît pas l'écran
  ne peut pas deviner de quoi il a besoin.
- **Une seule zone de contenu** : pas d'écran dans un écran. Un besoin de vue parallèle (le fil + la
  trajectoire) se règle par une feuille ou un onglet de l'écran, pas par la coquille.

## Conséquences

- `src/shell/` est créé : `Shell.tsx` (les zones) et `shell.css` (la grille et ses jetons).
- `app.tsx` monte la coquille, seul point de composition.
- Chaque écran futur déclare ses `header` / `footer` ; la coquille ne les connaît pas.
- Le contrat de structure s'applique à `shell/` comme à `screens/` et `ui/` (fichiers ≤ 250 lignes,
  aucune dépendance vers un écran).
