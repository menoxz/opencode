# État des lieux de la webui — 2026-11-03

Mesuré sur la pile dev (`vite` 5180 → serveur 4096, `2.4.33`), fenêtre **1440×900**, après
chargement réel. Chaque note est adossée à un chiffre relevé dans le DOM vivant, pas à une
impression. Captures : `docs/web-ui/captures/2026-11-03/`.

## La grille

Cinq critères, **0-3 chacun**, 15 au maximum. Ce sont les règles qui font un outil plutôt qu'une
démo ; aucune ne dépend du goût.

| # | Critère | Mesure |
|---|---|---|
| 1 | **Hiérarchie** — une seule chose domine, la suite s'efface | une dominante identifiable, combien d'éléments la concurrencent |
| 2 | **Densité** — chaque élément affiché sert une décision | éléments visibles, nœuds de texte |
| 3 | **Pas de 8 px** | part des espacements hors 8/16/24, tailles fractionnaires |
| 4 | **Un seul accent** | nombre de teintes chromatiques simultanées |
| 5 | **État lisible** — vide, en cours, erreur, terminé se distinguent | animations au repos, signaux d'état présents |

## Résultats

| Écran | Hiérarchie | Densité | Pas 8 px | Un accent | État | **Total** |
|---|---|---|---|---|---|---|
| Fil de conversation (session active) | 2 | 2 | 1 | 1 | 2 | **8 / 15** |
| Trajectoire / journal | 1 | 1 | 1 | 2 | 2 | **7 / 15** |
| Réglages (modale) | 3 | 3 | 2 | 2 | 2 | **12 / 15** |
| Accueil (session vide) | 3 | 3 | 2 | 1 | 2 | **11 / 15** |
| Planche d'icônes `/icons` (dev) | — | — | 1 | 2 | — | hors note |
| **Produit, pondéré par usage** | | | | | | **≈ 8,4 / 15** |

Pondération : fil 70 %, réglages 15 %, accueil 5 %, trajectoire 10 % (vue d'inspection, pas d'usage
quotidien).

## Ce que disent les chiffres

### Fil de conversation — 8/15

- **4 878 éléments visibles, 1 669 nœuds de texte** dans une seule fenêtre. C'est la mesure de
  densité qui compte : un écran de lecture confortable tourne autour de quelques centaines.
  4878 vient du fait que chaque jeton de code, chaque badge, chaque puce est un élément et un
  style propres.
- **Six tailles de police** : 13 px (3028), 14 px (1338), 12 px (323), **12,6 px** (162), 16 px (26),
  **11,7 px** (1). Les deux tailles fractionnaires sont la trace d'une échelle en `rem` qui n'a
  jamais été fermée. Une échelle professionnelle en compte trois.
- **Cinq rayons** : 0 (4231), 8 (452), 4 (174), **12 (18)**, 50 % (3). Le 12 px est un intrus.
- **Cinq accents chromatiques simultanés** : orange `rgb(247,173,49)`, vert `rgb(63,185,80)`,
  rouge `rgb(242,90,90)`, bleu `rgb(77,124,254)`, gris-bleu `rgb(111,122,146)` — plus trois gris de
  texte (`249,250,251` / `173,178,184` / `140,150,151`). Rien ne hiérarchise : tout est coloré, donc
  rien n'appelle le regard.
- **Le pas de 8 existe mais ne tient pas** : 1526 espacements à 8, mais **916 à 2 ou 4**, soit une
  granularité réelle de 2 px. Hors pas également : `rail-head` à 46,4 px de haut, poignée de
  redimensionnement à 6 px, wordmark à 17 px.
- **Une seule pièce est juste** : la largeur du rail, 280 px = 35 × 8, et **zéro animation au repos**
  (ADR-013 §5 tenu : rien ne bouge quand rien ne se passe).
- Le pied de page affiche six métriques (`27 turns · 179 steps · 128 tok/s · 26.1M tok · 92% cached ·
  20% context`) : aucune ne change une décision en cours de frappe.

### Trajectoire — 7/15

- **3 791 éléments, 2 481 nœuds de texte**, dominés par **12 px sur 3 246 éléments** : ce n'est plus
  une vue, c'est un dump. Deux accents seulement (vert 820, bleu 716) — c'est le seul point juste.
- Cette vue est présentée comme un **pair** du fil (deux onglets de même poids), alors que c'est un
  outil de diagnostic. Un écran d'inspection doit s'annoncer comme tel, pas concurrencer le contenu
  principal.

### Réglages — 12/15, le meilleur écran du produit

- Une section à la fois, libellé à gauche / contrôle à droite / description dessous, 8 sections
  nommées, aucun jargon. C'est **exactement le standard à étendre** au reste.
- Deux réserves : le pas de 8 px n'y est pas tenu non plus, et l'état « modifié mais non enregistré »
  n'est pas visible (chaque section a son propre `Save`).

### Accueil vide — 11/15

- 136 éléments, 21 nœuds de texte, **aucun accent chromatique** : le champ de saisie, qui est la
  seule action possible, ne se distingue pas du reste. Un écran vide doit avoir un point d'entrée
  évident.

## Conclusion honnête

**Le produit n'est pas chaotique — il est inégal.** Il possède déjà un système (rayons, gris, silence
au repos, rail au pas) et une preuve qu'il sait être juste : l'écran de réglages. Ce qui manque n'est
pas une refonte, c'est **l'application du standard des réglages à l'écran qui sert 70 % du temps** —
et la fermeture de trois échelles : **tailles de police, accents, pas d'espacement**.

Trois chantiers, dans cet ordre, chacun mesurable sur les chiffres ci-dessus :

1. **Fermer les échelles** — 3 tailles de police, 1 accent + 3 gris + les deux couleurs sémantiques
   (vert = fait, rouge = échec), 4 rayons, pas de 8. Se vérifie sur les relevés de cette page.
2. **Alléger le fil** — supprimer ce qui n'aide aucune décision (les six métriques du pied, les
   badges décoratifs, les puces redondantes). Objectif chiffré : moins de 2 000 éléments visibles.
3. **Séparer l'inspection du contenu** — la trajectoire sort des onglets, s'ouvre sur demande.

## Correction du 2026-11-03 — le diagnostic était partiellement faux

Ce document a été écrit en lisant le **DOM rendu** de la page. C'est la bonne méthode pour noter un
écran, et la mauvaise pour désigner une cause. Vérification faite dans `styles.css` (134 832 octets,
4 681 lignes, **76 jetons déclarés**) : le système que je disais absent **existe déjà**, et il est
celui de DSH.

Présent dans le fichier, contrairement à ce que j'ai écrit :

- La **palette DSH relevée telle quelle** — `--bluish-50` à `--bluish-950` (11 pas), avec la mention
  « Échelle `neutral-bluish` de DSH, relevée telle quelle ». Ce sont exactement les familles du
  système embarqué dans `app.asar`.
- Les **rôles** et non des couleurs nues : `--bg-0/1/2`, `--bg-rail`, `--text-1/2/3`, `--line-1/2`
  (blanc translucide, comme DSH), `--danger`, `--attention`. Contrastes AA calculés en commentaire.
- Une **échelle typographique fermée** en 5 pas (`--fs-title/base/note/meta/display`), en `rem`
  **volontairement** pour que le réglage de taille du navigateur soit respecté.
- Une **échelle d'espacement fermée** en 9 pas (`--space-0` à `--space-8`, base 4 px) et **4 rayons**
  (`--radius-chip/control/panel/pill`), tenues par `src/tokens.test.ts` — c'est l'ADR-011.
- **777 usages** de `var(--…)` contre **102** littéraux hexadécimaux.

### Les trois fuites réelles, situées à la ligne

Ce ne sont pas des systèmes manquants, ce sont des valeurs qui contournent le système :

| Fuite | Où | Effet mesuré |
|---|---|---|
| `font-size: 0.9em` | `styles.css:5155` (une seule déclaration) | les **12,6 px (×162)** et **11,7 px (×1)** relevés — `0,9 × 14` et `0,9 × 13`. Une ligne produit les deux valeurs fractionnaires. |
| Deuxième famille chromatique, déclarée **hors `:root`** | `styles.css:4287-4298` : `--fam-read #4d7cfe` (bleu), `--fam-shell #3fb950` (vert), `--fam-todo`/`--fam-generic #6f7a92` (gris-bleu) | les 5 teintes relevées viennent de là, plus `--attention`/`--danger` |
| Doublons de teintes et de filets | `#f85149` ×7 (un second rouge, distinct de `--danger #f25a5a`), `#4c8dff` ×2 (un second bleu), et 44 filets en `#ffffff0a/08/0f/14/12/05` écrits à la main au lieu de `--line-1/--line-2` | bruit chromatique et filets incohérents d'un bloc à l'autre |

S'y ajoutent **61 rayons littéraux** (47 × `8px`, 14 × `4px`) là où `var(--radius-control)` et
`var(--radius-chip)` existent : le contrat ADR-011 tient les **déclarations de jetons**, pas encore
les valeurs écrites en dur dans les règles. C'est un défaut du test, pas du système.

### Ce que cela change pour le travail

Les lots 1 et 2 que j'avais proposés (« nommer les couleurs », « fermer l'échelle ») sont **déjà
faits à 90 %**. Il reste une ligne à corriger, une famille à rapatrier dans `:root`, une teinte à
unifier, un test à durcir. Ce n'est pas un chantier, c'est une heure.

Le vrai écart avec DSH est donc celui que la comparaison d'écran a montré, et lui seul :

- **la hiérarchie du fil** — DSH distingue ce qui s'est passé (gris, une ligne, tronqué) de ce qui en
  résulte (blanc) ; la webui encadre les deux au même poids ;
- **la densité** — 4 878 éléments visibles contre quelques centaines chez DSH ;
- **le composeur** — carte flottante chez DSH, barre collée chez nous ;
- **le rail** — 15 % de la largeur chez DSH, 19,4 % chez nous.

## Non inspecté, et pourquoi

Ces surfaces existent mais ne s'ouvrent qu'avec un déclencheur que l'état actuel ne produit pas sans
écrire dans la base réelle (`4096` = base de production) : **feuille de permission**, **feuille de
question**, **parcours de dossiers** (`folder-browser`), **fournisseurs / MCP / agents** (sections de
la modale de réglages, ouvertes une par une). Elles relèveront du même relevé au prochain passage.
