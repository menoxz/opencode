# Contrat des composants de la webui

**Statut : à implémenter.** Ce document est la grammaire commune ; aucun de ces composants n'existe
encore sous cette forme (inventaire mesuré ci-dessous). Il s'applique **dès le premier écran extrait**
par ADR-014.

Provenance : inventaire du 2026-11-03 sur `packages/webui/src` (59 fichiers, 18 233 lignes), référentiel
visuel `REFERENCE-DSH.md`, décisions `ADR-011` (valeurs fermées) et `ADR-014` (architecture).
`CIBLE.md` dit **l'intention produit** ; ce document dit **comment on la construit**.

## Le principe

Une primitive existe pour un **besoin structurel**, jamais pour un écran. Le test est simple : si deux
écrans ont besoin de la même chose et qu'ils l'écrivent deux fois, c'est une primitive qui manque —
et c'est un défaut, pas une préférence de style.

Corollaire, et c'est la règle qui tient la cohérence : **une surface neuve n'a pas le droit d'écrire une
classe ad hoc si la primitive existe.** Pas de « c'est juste un cas particulier » : un cas particulier
se paramètre par une prop documentée ici, ou il devient une variante nommée.

## Inventaire mesuré — ce qui existe, ce qui manque

| Besoin structurel | Aujourd'hui | Verdict |
|---|---|---|
| conteneur / panneau | aucune primitive ; des classes `.sheet*` éparses (38 déclarations CSS) | **manque** |
| feuille modale | **4 implémentations** : `SettingsSheet` (19 classes `sheet`), `PermissionSheet`, `QuestionSheet`, `FolderBrowser` | **dupliqué** → 1 primitive, 4 usages |
| tableau | **inexistant** : 0 occurrence de `.table`, `.tbl`, `.grid` | **manque** |
| sélecteur avec recherche | `Picker` (`picker.tsx:30`) et `FolderPicker` (:305), écrits pour un usage | **à extraire** dans `ui/Select` |
| infobulle | **inexistante** : 0 occurrence de `.tooltip`, `.tt-` | **manque** |
| ligne de liste | réécrite par surface (`SessionRow`, `.sheet-list`, `.pl-name`…) | **à unifier** |
| état / badge | classes dispersées, 5 teintes jusqu'au 2026-11-03 | **à unifier** sur `--info/--ok/--warn/--danger` |
| champ, bouton | styles par surface | **à unifier** |

Les 29 composants de `components.tsx` sont **tous métier** (`SessionRow`, `Turn`, `ToolLine`, `Prose`…).
Il n'existe aucune couche de primitives : c'est pour cela que quatre feuilles et deux sélecteurs ont pu
naître sans se contredire visiblement.

## Les primitives — contrat minimal

Chaque fiche donne : le rôle, la frontière (quand ne pas l'utiliser), l'anatomie, les états
obligatoires, les jetons autorisés, et les **critères d'acceptation testables**.

### 1. `Panel` — conteneur de zone

- **Rôle** : délimiter une zone de contenu (une carte de document, un bloc de résultat, une section).
- **Jamais** : pour espacer (c'est le rôle de `gap`), ni pour encadrer un élément unique.
- **Anatomie** : en-tête optionnel (titre + action à droite) · corps · pied optionnel.
- **Props** : `title?`, `actions?`, `dense?` (une ligne), `tone?` (`surface` par défaut).
- **Jetons** : `--radius-panel`, `--line-1`, `--bg-1`, `--space-4/5`.
- **États** : normal, survol (filet plus clair uniquement), désactivé.
- **Acceptation** : aucun `border-radius` littéral ; le panneau ne fixe jamais sa largeur en `px` ;
  un seul niveau de filet visible sur ses bords.

### 2. `Sheet` — feuille modale (le remplacement des quatre)

- **Rôle** : une décision qui interrompt (permission, question, réglages), ou un parcours court.
- **Jamais** : pour du contenu qu'on peut lire en place (une infobulle, un détail replié).
- **Anatomie** : voile (`scrim`) · panneau centré ou latéral · titre · corps défilant · pied d'actions.
- **Props** : `open`, `onClose`, `title`, `footer?`, `size?` (`sm` 480 · `md` 640 · `lg` 880).
- **États obligatoires** : ouverture, fermeture, **contenu plus haut que l'écran** (corps seul défile),
  erreur dans le corps (`.sheet-err`), action en cours (bouton primaire désactivé + libellé d'attente).
- **Clavier / a11y** : `role="dialog"`, `aria-modal="true"`, focus posé sur le premier contrôle,
  `Échap` ferme, **tabulation piégée tant que la feuille est ouverte**, focus rendu à l'ouvreur.
- **Acceptation** : 4 surfaces migrent sans changer leur contenu ; aucun `window.confirm` ; la feuille
  ne dépasse jamais la hauteur de la fenêtre et ne déplace pas le contenu derrière elle.

### 3. `Table` — série de faits comparables

- **Rôle** : au moins trois lignes, au moins deux colonnes **qui se comparent** (nombres alignés,
  états, dates). C'est un tableau parce que la comparaison verticale est le but.
- **Jamais** pour une liste d'objets hétérogènes : c'est `Row`. Jamais pour deux valeurs : c'est du texte.
- **Anatomie** : en-tête (libellé, tri optionnel) · lignes · état vide · pied optionnel (total).
- **Props** : `columns: { key, label, align?, width?, sortable? }[]`, `rows`, `onSort?`, `empty`.
- **Densité** : hauteur de ligne `--space-8` (48 px) par défaut, `dense` à `--space-7` (32 px).
  Une cellule = une ligne de texte, tronquée avec infobulle si dépassement.
- **États** : vide (message qui dit l'action possible) · filtré sans résultat (« aucun résultat pour
  X », distinct de « rien à afficher ») · en chargement (squelette de lignes, **sans animation**).
- **Alignement** : nombres et dates à droite, `font-variant-numeric: tabular-nums` ; texte à gauche.
- **Acceptation** : jetons uniquement ; l'en-tête ne défile pas avec le corps ; le tri est annoncé
  (`aria-sort`) ; aucun tableau pour moins de trois lignes.

### 4. `Select` — choix avec recherche

- **Rôle** : choisir parmi plus de ~8 options, ou parmi une liste qu'on ne connaît pas par cœur
  (modèle, agent, dossier, shell). La recherche est **intégrée**, pas un second champ.
- **Jamais** : `<select>` natif (couleur imposée par le système, recherche impossible) ; moins de
  8 options → boutons radio ou menu simple.
- **Anatomie** : déclencheur (valeur courante + chevron) · panneau · champ de recherche · liste
  filtrée · option sélectionnée marquée · option désactivée avec sa raison.
- **Props** : `value`, `options: { value, label, hint?, disabled? }[]`, `onChange`, `placeholder`,
  `searchable?` (vrai au-delà de 8 options).
- **Clavier** : `↓/↑` déplace, `Entrée` choisit, `Échap` ferme sans changer, la frappe filtre
  immédiatement. Le focus reste dans le panneau tant qu'il est ouvert.
- **États** : fermé · ouvert · filtré sans résultat (« aucun résultat pour X ») · option désactivée ·
  valeur absente de la liste (affichée telle quelle, sans planter).
- **Acceptation** : `Picker` et `FolderPicker` migrent sur cette primitive ; la recherche est
  insensible à la casse et aux accents ; aucune requête réseau par frappe.

### 5. `Tooltip` — le complément, jamais l'information

- **Rôle** : expliquer un contrôle sans texte, ou révéler ce qui a été tronqué. Il **ajoute** au
  visible, il ne le remplace pas.
- **Jamais** : pour une information nécessaire à la décision (elle doit être lisible sans survol) ;
  jamais un outil qui ne s'atteint pas au clavier.
- **Anatomie** : déclencheur · bulle (une ligne, deux au plus) · flèche optionnelle.
- **Props** : `label`, `side?`, `delay?` (400 ms par défaut).
- **Règles** : survol **et** focus clavier ; se ferme sur `Échap` et à la sortie ; ne recouvre jamais
  son déclencheur ; texte ≤ 80 caractères, sinon c'est un panneau.
- **Acceptation** : une seule bulle ouverte à la fois sur l'écran ; aucune bulle dans une feuille
  ouverte (le `z-index` de la feuille gagne) ; le contenu tronqué est lisible en entier dans la bulle.

### 6. `Row` — une ligne de liste

- **Rôle** : une liste d'objets **hétérogènes** : sessions, plugins, fichiers, serveurs.
- **Anatomie** : icône optionnelle · libellé (tronqué) · métadonnée alignée à droite · action révélée
  au survol, **place réservée en opacité** (jamais `display`, sinon la ligne bouge).
- **États** : repos · survol · focus · actif (session ouverte) · désactivé.
- **Acceptation** : la hauteur ne change pas entre repos et survol (mesure sur deux captures) ; le
  libellé tronqué a une infobulle ; une seule action directe par ligne.

### 7. `Chip` — un état, pas une décoration

- **Rôle** : nommer un état court (`running`, `failed`, `2 fichiers`, un rôle).
- **Jamais** : pour un compteur qui ne change aucune décision.
- **Variantes fermées** : `neutral` (défaut) · `ok` (`--ok`) · `warn` (`--warn`) · `danger`
  (`--danger`) · `info` (`--info`). Aucune autre teinte n'est admise.
- **Acceptation** : toute couleur de `Chip` vient d'un de ces cinq rôles — vérifiable par le test des
  valeurs littérales ; une seule puce colorée par zone.

### 8. `Field` — un libellé et son contrôle

- **Rôle** : la disposition **libellé à gauche, contrôle à droite, description dessous**, déjà validée
  par l'écran de réglages (12/15, le meilleur du produit).
- **Props** : `label`, `desc?`, `children`, `wide?` (le contrôle passe sous le libellé).
- **Acceptation** : l'ordre visuel est identique dans tous les écrans ; la description ne dépasse
  jamais une ligne de `--fs-meta`.

### 9. `Button` — trois niveaux, pas plus

- `primary` (une seule par écran, l'action qui fait avancer) · `ghost` (action secondaire, révélée au
  survol quand elle est rare) · `danger` (destructif, jamais primaire).
- **Acceptation** : jamais deux `primary` visibles en même temps ; un `primary` désactivé reste
  lisible (contraste ≥ 4,5:1) ; le libellé est un verbe.

## Règles transverses

- **Jetons seulement** : couleur, rayon, taille, espacement. Le test `styles.contract.test.ts` le
  vérifie déjà sur le CSS ; les props de primitive n'acceptent donc aucune valeur libre.
- **Un fait, un endroit** : un état s'affiche là où l'utilisateur choisit, pas aussi là où il lit.
- **Un seul accent par zone** : `Button.primary` **ou** `Chip` coloré, jamais les deux au même endroit.
- **Aucune animation au repos** ; une animation est liée à un état qui doit finir.
- **Le silence est un état** : vide, chargement et erreur sont trois rendus distincts, jamais un
  espace blanc.
- **Rien d'irréversible sans confirmation dans la feuille**, jamais dans un `confirm` natif.

## Ordre d'implémentation

| # | Primitive | Pourquoi d'abord |
|---|---|---|
| 1 | `Sheet` | 4 implémentations existent déjà : c'est la duplication la plus coûteuse |
| 2 | `Panel`, `Row`, `Field` | ils composent le fil et les réglages, et remplacent du CSS épars |
| 3 | `Select` | `Picker` et `FolderPicker` fournissent la matière, dont la recherche |
| 4 | `Table` | nécessaire aux réglages (MCP, plugins) et à la trajectoire — **aucun tableau n'existe** |
| 5 | `Tooltip`, `Chip`, `Button` | petites, mais elles seules empêchent les teintes et les tailles libres |

Chaque primitive arrive avec **son fichier dans `ui/`, son test, et une migration d'au moins un usage
existant**. Une primitive sans usage migré est du code mort déguisé en progrès.

## Ce que ce contrat ne couvre pas

Les composants **métier** — `Turn`, `ToolLine`, `Prose`, `Markdown`, `TrajectoryPanel` — ne sont pas des
primitives : ils appartiennent à un écran et vivent dans `screens/<écran>/parts/`. Leur cohérence vient
de leur usage des primitives ci-dessus, plus des règles de densité (`../AGENTS.md`).
