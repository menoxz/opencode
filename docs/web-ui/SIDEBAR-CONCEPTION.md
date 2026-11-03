# Sidebar — analyse du besoin, conception, revue de qualité

**Statut : soumis à validation.** Aucun code écrit. Décisions ouvertes en fin de document.
Références : `ADR-015` (la coquille : le rail fait 280 px, défile seul, appartient à la coquille),
`REFERENCE-DSH.md`, `ADR-013` (barre de qualité), `packages/webui/AGENTS.md`.

---

## 1. Analyse du besoin

### 1.1 À quoi sert une barre latérale dans un outil de session

Avant d'être une navigation, c'est un **état permanent** : la liste des sessions doit rester visible
pendant qu'on lit une conversation, parce que changer de session est l'action la plus fréquente après
écrire. Une barre d'onglets ne peut pas le faire (elle casse au nombre d'écrans, cf. ADR-015 §Pourquoi).

### 1.2 Les décisions qu'on y prend

| Décision | Fréquence | Ce qu'il faut voir pour la prendre |
|---|---|---|
| « je reprends quelle session ? » | **très élevée** | titre lisible, projet d'appartenance, quand elle a bougé |
| « où sont mes projets ? » | élevée | liste des dossiers, ouverts/repliés, avec leur nombre de sessions |
| « je démarre quelque chose » | moyenne | une action unique, en haut, toujours au même endroit |
| « qu'est-ce qui tourne ? » | moyenne | une session active doit se distinguer sans couleur |
| « je cherche » | faible mais bloquante | filtre instantané, insensible à la casse et aux accents |
| « je règle l'outil » | rare | accès en pied, discret, jamais dans le flux |

### 1.3 Ce qu'on y prend **aussi**, et qui n'est pas de la navigation

Le rail de la référence porte trois blocs hétérogènes : les **outils** (plugins, tâches
automatisées), les **espaces de travail** (projets → sessions), et le **compte** (identité, réglages).
Les mélanger produit le défaut qu'on a mesuré le 2026-11-03 : tout au même poids, donc rien ne
hiérarchise. La conception les sépare en trois zones franches.

### 1.4 Contraintes qui décident à notre place

| Contrainte | Origine | Conséquence |
|---|---|---|
| **280 px** de large | ADR-015 (`--rail-w`) | 248 px utiles après rembourrage : un titre de session tient ~32 caractères |
| Défilement **de la seule colonne** | ADR-015 | le bloc « compte » doit rester ancré en bas, hors du flux défilant |
| **Un seul accent** sur du texte | ADR-013 / contrat CSS | l'état actif ne peut pas être orange : il se marque par le fond et la graisse |
| Densité | ADR-013 | une session = une ligne, pas une carte |
| Clavier complet | AGENTS.md | parcours au clavier, focus visible, pas de piège |
| Aucune valeur nue | contrat CSS | toutes les mesures viennent des jetons |

---

## 2. Conception

### 2.1 Structure en quatre zones

```
┌──────────────────────────────┐
│  marque · pastille V2        │  zone A — identité      (fixe, 56 px)
├──────────────────────────────┤
│  + New session               │  zone B — action        (fixe, 40 px)
│  Plugins      Automation     │           + outils
├──────────────────────────────┤
│  Workspaces        ⌕  ＋  ⇥  │  zone C — navigation    (défile)
│  ▸ projet A              12  │
│    · session …            2h │
│    · session …            1j │
│    Show 4 more sessions      │
│  ▾ projet B               3  │
│    · session active          │
├──────────────────────────────┤
│  ⚙ settings                  │  zone D — compte        (ancrée, 44 px)
└──────────────────────────────┘
```

**Pourquoi quatre zones et pas deux.** La référence n'en a qu'une (tout défile ensemble), ce qui oblige
à faire défiler vers le bas pour atteindre les réglages, et remonter pour changer de session. Trois
ancrages — identité, action, compte — coûtent 140 px de hauteur et suppriment ces allers-retours.

### 2.2 La ligne de session — le seul élément qui doit être parfait

| Attribut | Décision | Raison |
|---|---|---|
| Hauteur | **32 px** (`--space-8`) | 40 px pour 12 sessions = 480 px, on ne voit plus les projets |
| Contenu | titre tronqué + temps relatif à droite | c'est la décision « laquelle », rien d'autre |
| Indentation | **12 px** sous son projet, avec un filet vertical de 1 px | l'appartenance se lit sans couleur |
| Survol | fond `--wash-3`, action révélée en opacité (place réservée) | la ligne ne bouge pas |
| Actif | fond `--wash-5` + **poids 500** sur le titre | l'accent est réservé à l'erreur |
| Troncature | `text-overflow: ellipsis`, infobulle au survol | 32 caractères seulement |

### 2.3 Les états obligatoires

| État | Rendu |
|---|---|
| **Aucun projet** | un texte d'une ligne + l'action « ouvrir un dossier » |
| **Projet sans session** | le projet reste, avec une ligne « no session yet » en `--text-3` |
| **Filtre sans résultat** | « nothing matches “x” » **distinct** de « rien à afficher » |
| **Chargement** | squelettes de 3 lignes, **aucune animation** (ADR-013) |
| **Erreur de chargement** | une ligne en `--danger` + un bouton « retry » |

### 2.4 Composants à construire

| Composant | Rôle | Primitives `ui/` nécessaires | Existe ? |
|---|---|---|---|
| `Sidebar` | assembleur de la zone 4 | — | non |
| `Brand` | marque + pastille | — | **oui** |
| `NewSessionButton` | action principale | `Button.primary` | non |
| `ToolsGroup` | plugins, tâches | `Row` | non |
| `WorkspaceHeader` | nom, compteur, plier/déplier, recherche | `Row`, `Field`, `Icon` | non |
| `SessionRow` | une session | `Row` | non |
| `ShowMore` | « Show N more sessions » | `Button.ghost` | non |
| `SidebarFooter` | compte, réglages | `Row` | non |

Une seule primitive nouvelle est **structurellement** nécessaire ici : **`Row`** (contrat §6). Le reste
se compose avec `Row` + `Button` + `Field`. C'est le test du contrat : si la sidebar demande autre
chose, c'est la sidebar qui est mal découpée.

### 2.5 Mesures fermées

| Élément | Valeur | Jeton |
|---|---|---|
| Largeur du rail | 280 px | `--rail-w` |
| Rembourrage latéral | 8 px | `--space-2` |
| Zone identité | 56 px de haut | `--space-6` + `--space-3` |
| Ligne de session | 32 px | `--space-8` |
| Ligne d'outil | 32 px | `--space-8` |
| Zone compte | 44 px | `--space-7` |
| Indentation de session | 12 px | `--space-3` |
| Rayon de survol | 4 px | `--radius-chip` |

---

## 3. Ma revue de qualité — avant de vous la soumettre

### 3.1 Critères énoncés d'abord (règle de `packages/webui/AGENTS.md`)

1. **Chaîne de décision** : chaque élément répond à une décision du §1.2, sinon il disparaît.
2. **Hiérarchie** : trois niveaux au plus (projet > session > métadonnée), lisibles sans couleur.
3. **Alignement** : tout sur le pas de 8, y compris les hauteurs de ligne.
4. **Un seul accent** : aucun chromatique hors erreur.
5. **Densité** : 12 sessions visibles à 917 px de haut, projets compris.
6. **États** : les cinq du §2.3 distincts.
7. **Cohérence** : aucune primitive inventée hors `Row`.

### 3.2 Verdict, critère par critère

| # | Verdict | Observation |
|---|---|---|
| 1 | **pass** | les six décisions du §1.2 sont adressées ; le bloc « qu'est-ce qui tourne » est le plus faible : je n'ai pas d'indicateur d'état par session, volontairement, mais c'est un manque assumé |
| 2 | **pass** | trois niveaux, et l'actif se marque par le poids, pas par la teinte |
| 3 | **pass** | 56 / 32 / 44 / 12 : tous multiples de 4, la plupart de 8 |
| 4 | **pass** | aucune couleur chromatique hors `--danger` |
| 5 | **pass, de justesse** | 917 px = 56 + 40 + 44 = 140 px d'ancrages, reste 777 px ≈ **24 lignes** de 32 px ; avec un projet déplié et 12 sessions, on voit aussi le projet suivant |
| 6 | **pass** | cinq états nommés, dont le cas « filtré sans résultat » séparé du vide |
| 7 | **pass, mais cher** | `Row` porte à la fois une session, un outil et le compte : une primitive, trois densités — à surveiller |

### 3.3 Ce qui me gêne encore, et que je ne veux pas vous cacher

1. **Le compteur sur un projet replié** (« ▸ projet A 12 ») peut se lire comme 12 sessions ou 12
   notifications. Je propose **12 sans unité mais en `--text-3`**, et rien quand le projet est ouvert.
2. **Pas d'indicateur « en cours »** : une session qui tourne ne se distingue pas d'une session
   terminée. La référence le fait par un point ; ce serait un second accent. À trancher (§4.1).
3. **« Show N more »** ajoute une ligne cliquable dans la liste des sessions — elle ressemble à une
   session. Il faut la sortir visuellement (indentation alignée, graisse 400, `--text-3`).
4. **La zone B mélange une action et deux outils.** C'est le compromis pour tenir 280 px ; l'alternative
   est de déplacer les outils dans la zone D, au prix d'un aller-retour pour les atteindre.

---

## 4. Ce que je vous soumets

### 4.1 Décision 1 — l'état d'une session en cours

- **A** : aucune indication dans le rail. L'état se lit dans le fil. *Densité maximale, zéro accent
  supplémentaire.*
- **B** : un point de 6 px en `--text-2` (gris, pas chromatique) à droite du titre, seulement quand ça
  tourne. *Lisible, un seul point par rail, aucun accent chromatique.*
- **C** : poids 600 sur le titre de la session en cours. *Gratuit, mais concurrence l'actif qui est
  déjà en poids 500.*

Je recommande **B** : c'est ce que fait la référence, et le gris n'entre pas dans le budget d'accent.

### 4.2 Décision 2 — les outils (plugins, tâches) : zone B ou zone D ?

- **A** : en zone B, sous l'action (comme sur la maquette). *Vus à chaque ouverture, sans défilement.*
- **B** : en zone D, avec le compte. *Rail plus calme en haut, mais il faut aller en bas pour les
  atteindre.*

Je recommande **A** : ce sont des surfaces qu'on ouvre, pas des réglages.

### 4.3 Décision 3 — le pliage par défaut des projets

- **A** : tous repliés, sauf le dernier actif. *Rail court, une action pour voir le reste.*
- **B** : tous ouverts. *Tout visible, mais 40 lignes dès qu'il y a 5 projets.*
- **C** : l'état est mémorisé par projet (persisté). *Juste, mais c'est de l'état à stocker et à migrer.*

Je recommande **A** pour la première version, **C** plus tard si le besoin est confirmé.

### 4.4 Décision 4 — la recherche de workspace

- **A** : intégrée à l'en-tête de zone, filtre au vol, `⌘K` pour s'y poser. *Une ligne de plus, filtre
  puissant.*
- **B** : pas de recherche tant que la liste tient à l'écran.

Je recommande **A** : c'est l'action qui manque le plus souvent quand on a 8 projets.

---

**Rien ne sera implémenté avant votre réponse sur ces quatre points.** Dès qu'ils sont tranchés, je
construis `ui/Row` avec son test, puis la sidebar écran par écran (zones A → D), avec capture lue et
revue de qualité à chaque étape.

---

## 5. Décisions validées — 2026-11-03

Les quatre points du §4 sont tranchés par l'utilisateur :

| # | Décision retenue | Conséquence sur la conception |
|---|---|---|
| 1 | **Spinner** pour « en cours » (et non un point) — « c'est ce qui est visuellement le plus attaché au principe d'une action en cours » | le mouvement porte l'information ; `ui/Spinner` remplace le point gris prévu au §4.1-B |
| 2 | **A** — outils en zone B, sous l'action | la zone D ne porte que le compte et les réglages |
| 3 | **A** — projets repliés sauf le dernier actif | pas d'état persisté en v1 ; à revoir (§4.3-C) si le besoin se confirme |
| 4 | **A** — recherche intégrée, filtre au vol, `⌘K` | `ui/Field` requis dans l'en-tête de la zone C |

Conséquence corrigée au §2.3 : l'état « en cours » n'est pas un point de 6 px mais un `Spinner` de
12 px, monté uniquement pendant l'action (ADR-013 §1 : une animation est liée à un état qui doit finir).

---

## 6. État d'implémentation

| Pièce | État | Preuve |
|---|---|---|
| `ui/Spinner` | **fait** | `src/ui/spinner.tsx`, testé (état accessible, dessin masqué, mouvement lié à l'état) |
| `ui/Row` | **fait** | `src/ui/row.tsx`, 8 tests : libellé/méta/tête, rôle bouton, clic + Entrée + Espace, désactivé, actif, spinner, créneau d'action réservé, indentation |
| `Sidebar` (zone A→D) | **non commencé** | dépend de `ui/Field` pour la recherche (décision 4) |

Vérification au moment de l'écriture : `tsgo --noEmit` 0, `vitest` **5 fichiers / 31 tests**, `build` 0.
