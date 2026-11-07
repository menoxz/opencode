# Sorties d'outils — Écriture et exécution

Cadre : `../IDENTITE-SORTIES-OUTILS.md` §1–4. Quatre états seulement (`pending|running|executed|failed`).

Ces sorties ont un point commun : **elles modifient quelque chose**. C'est ce qui les rend
irréversibles dans la tête de l'utilisateur, et ce qui fixe la hiérarchie : ce qui a changé passe avant
ce qui a été lu pour le faire.

---

## `write`

**Besoin couvert** — « quel fichier vient d'être créé ou écrasé, et de combien ? » On vérifie une
écriture pour deux raisons : savoir qu'elle a eu lieu, et savoir si on a écrasé quelque chose.

**Présentation visuelle**
- *Position* : ligne d'étape, à l'endroit de l'appel, entre le texte qui annonce l'intention et celui
  qui conclut.
- *Icône* : `pencil` (famille écriture, `model.ts#toolIcon` : `edit|write|patch|multiedit|apply`).
- *Couleur* : neutre. Une écriture réussie n'est pas un événement chromatique ; seule l'erreur l'est.
- *Identité visuelle* : le **chemin relatif** en titre (`title: path.relative(worktree, filepath)` dans
  `write.ts`), et un compteur de lignes en métadonnée. Un `write` se reconnaît à son chemin nu, sans
  adverbe.

**États** — `queued` (demandé), `running` (écriture), `executed` (écrit), `failed` (permission refusée
ou disque). Pas d'état « écrasé » : l'outil ne le distingue pas dans son résultat.

**Donnée en entrée** — `filePath` et `content`. Le contenu complet est secondaire, jamais primaire : un
`write` de 300 lignes ne doit pas déplier 300 lignes au repos.

**Donnée affichée en sortie**
- *Primaire* : le chemin relatif, l'état, la durée.
- *Secondaire* : le nombre de lignes écrites, et l'extrait de contenu si l'utilisateur déplie.
- *Tertiaire* : le chemin absolu (bruit : la session a déjà un répertoire de travail), l'horodatage
  interne, le contenu complet en cas de succès (il est dans le fichier, pas dans le fil).

**Référence de qualité** — `écrit  src/screens/thread/thread.css · 412 lignes · 38 ms`. On lit le
fichier touché avant le volume, et le volume avant la durée. Une bonne sortie de `write` ne dit jamais
« Successfully wrote file », qui n'apprend rien.

---

## `edit`

**Besoin couvert** — « quelle modification précise a été appliquée, et a-t-elle remplacé la bonne
chose ? » C'est la sortie la plus vérifiée du harnais : un remplacement au mauvais endroit casse tout.

**Présentation visuelle**
- *Position* : ligne d'étape, immédiatement après le texte qui décrit l'intention de correction.
- *Icône* : `pencil`.
- *Couleur* : neutre ; `--danger` si le remplacement n'a pas trouvé sa cible.
- *Identité visuelle* : chemin + **nombre de remplacements** (`replaceAll` change la lecture : un
  remplacement ou dix).

**États** — `executed` quand le remplacement a eu lieu ; `failed` quand `oldString` est introuvable,
n'est pas unique, ou quand le fichier n'existe pas. Ces trois échecs ont des messages distincts et ils
**doivent rester distincts** : ils demandent trois gestes différents.

**Donnée en entrée** — `filePath`, `oldString`, `newString`, `replaceAll`. `oldString` et `newString`
sont les données utiles au contrôle ; les afficher entiers au repos est exclu (deux blocs de code par
édition).

**Donnée affichée en sortie**
- *Primaire* : le chemin, le nombre de remplacements, l'état.
- *Secondaire* : le diff appliqué (ancien/nouveau), tronqué avec une ligne « N lignes masquées ».
- *Tertiaire* : les offsets de caractères, le contenu intégral du fichier après édition.

**Référence de qualité** — `édité  Thread.tsx · 1 remplacement · 12 ms`, et au dépliage le diff exact.
Un `edit` qui affiche « Edit applied successfully » sans chemin ni diff oblige à rouvrir le fichier,
c'est-à-dire à refaire le travail de l'outil.

---

## `apply_patch`

**Besoin couvert** — « quel ensemble cohérent de changements a été appliqué en une fois ? »

**Présentation visuelle**
- *Position* : ligne d'étape unique, même si le patch touche cinq fichiers — c'est **un** geste.
- *Icône* : `pencil`.
- *Couleur* : neutre ; `--danger` si le patch est rejeté.
- *Identité visuelle* : nombre de fichiers et de hunks. Le titre est le résumé du patch
  (`apply_patch.ts`, `title: output`).

**États** — `executed` (patch appliqué), `failed` (contexte non concordant, fichier absent). Un patch
partiellement appliqué n'existe pas : l'outil est atomique, et la fiche ne doit pas laisser croire le
contraire.

**Donnée en entrée** — le patch texte complet. Secondaire uniquement.

**Donnée affichée en sortie**
- *Primaire* : nombre de fichiers, nombre de hunks, état.
- *Secondaire* : la liste des fichiers touchés, puis le diff.
- *Tertiaire* : le patch brut d'entrée répété en sortie.

**Référence de qualité** — `patch  3 fichiers · 7 hunks · 41 ms`, avec la liste au dépliage.

---

## `bash` — le cas dominant

**Besoin couvert** — « qu'est-ce qui a été exécuté, est-ce que ça a marché, et qu'est-ce que ça a
dit ? » Trois questions, dans cet ordre, et la troisième est celle qui coûte cher.

**Présentation visuelle**
- *Position* : ligne d'étape, la plus fréquente du fil ; elle doit rester **une rangée** même quand la
  commande produit 4 000 lignes.
- *Icône* : `terminal`.
- *Couleur* : neutre ; `--danger` sur code de sortie non nul. Le rouge porte l'échec, pas la commande.
- *Identité visuelle* : la commande elle-même, en police monospace, tronquée à une ligne avec ellipse —
  c'est le seul titre du fil qui soit du code.

**États** — `queued`, `running` (l'anneau tourne : une commande de 40 s doit se voir), `executed`
(code 0), `failed` (code ≠ 0 **ou** refus de permission — deux cas que le message distingue).

**Donnée en entrée** — `command`, `description`, `timeout`, `workdir`. La commande est primaire (c'est
le titre) ; le `workdir` n'est utile que s'il diffère du répertoire courant — sinon tertiaire.

**Donnée affichée en sortie**
- *Primaire* : la commande, l'état, la durée, et **le code de sortie** quand il n'est pas 0.
- *Secondaire* : la sortie standard et la sortie d'erreur, tronquées à la fin (les dernières lignes
  sont celles qui expliquent l'échec), avec « N lignes masquées » cliquable.
- *Tertiaire* : le PID, l'identifiant de commande interne, les variables d'environnement d'exécution.

**Référence de qualité** — `$ bun run typecheck · exit 0 · 1,2 s`, et sur échec le message exact en
clair, sans résumé : c'est ce que l'utilisateur recopie dans une recherche. La preuve d'une bonne
sortie `bash` est qu'on n'a pas besoin de relancer la commande pour comprendre.

---

## `shell` et `terminal-output`

**`shell`** est l'outil de session de terminal persistante ; il partage le rendu de `bash` mais son état
`running` peut durer **entre deux tours**. Sa fiche se distingue sur un point : l'identité de session
(un nom de terminal) est primaire, parce que deux terminaux ouverts ne se lisent pas pareil.
`terminal-output` lit ce qui a déjà été produit : sa sortie est **toujours secondaire** (on la déplie
pour lire, elle n'a pas de verdict propre), et son état ne peut pas être `running` — lire ne dure pas.

**Tertiaire pour les deux** : le tampon complet, les séquences ANSI brutes (elles sont converties au
rendu, jamais montrées), l'identifiant interne du processus.

---

## `tasks`

**Besoin couvert** — « quelles tâches nommées existent dans ce projet, et que fait celle-ci ? »
Sortie de *définition*, pas d'exécution : elle décrit un catalogue.

**Présentation visuelle** — icône `list` (famille `todo|plan|goal`). Identité : le **nombre de tâches**
(`title: tasks: N defined`) et la liste des noms. Position : ligne d'étape ordinaire ; un `tasks run`
se lit comme un `bash` dont la commande serait un nom de tâche.

**États** — `executed` pour une lecture de catalogue, `running` pour un `run` de tâche de fond,
`failed` pour un nom inconnu (`title: tasks: missing name`).

**Donnée en entrée** — `action` (list/get/run/stop/restart/upsert/delete), `name`, `names`, `task`.
Secondaire, sauf `action=run` où le nom de la tâche devient primaire.

**Donnée affichée en sortie**
- *Primaire* : nombre de tâches définies, ou nom + état de la tâche lancée.
- *Secondaire* : la liste rendue (`renderList`), la commande associée, le fichier de log.
- *Tertiaire* : `dependsOn` résolu, PID, sortie brute d'un processus de fond (elle va dans le log).

**Référence de qualité** — `tâches  4 définies` puis, au dépliage, une ligne par tâche avec sa commande.
Un catalogue illisible est un catalogue qu'on ne réutilise pas.

---

## `tasks-store` et `truncation-dir`

Modules de **stockage**, pas des outils exposés à l'agent : ils n'apparaissent jamais comme ligne
d'étape. `tasks-store` persiste les définitions (fichier JSON du projet) ; `truncation-dir` gère le
répertoire où atterrissent les sorties tronquées. S'ils remontaient un jour, la seule donnée primaire
serait le **chemin du fichier écrit** et le nombre d'entrées — le reste est interne.
