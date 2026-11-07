# Sorties d'outils — Lecture et exploration locale

Fiche du domaine `read` `glob` `grep` `inspect_batch` `lsp` `repo_overview` `repo_clone`
`search-index` `external-directory`. Cadre obligatoire : `../IDENTITE-SORTIES-OUTILS.md` §1–4.

**Socle commun, vérifié une fois et non répété :**

- La ligne est `parts/StepLine.tsx` : `[signe] [icône] [nom d'outil] [titre] [état] [durée]` ; le
  dépliage ouvre un bloc « Input » puis un bloc « Output » (`StepLine.tsx:29-54`).
- `StepState` ne compte **que quatre valeurs** — `pending|running|executed|failed`
  (`domain/stream.ts:14`), rendues `queued|running|done|failed` (`screens/thread/model.ts:80-85`).
  Les deux cas limites du cadre **n'existent pas comme états** : `denied` arrive en `failed` (le
  refus est le message d'erreur), `empty` arrive en `executed` avec un texte (« No files found »).
  Toute fiche qui écrirait « état empty » mentirait sur le code.
- `title` et `output` viennent du serveur (`title` / `output` du résultat d'outil) ; `input` est un
  **résumé d'une ligne** produit côté webui (`domain/stream.ts:24-28`), pas la forme brute.
- Les quatre outils de lecture partagent l'icône de famille `search`
  (`model.ts#toolIcon:126` : préfixes `read|grep|glob|list|find|search`). Deux outils du domaine
  tombent dans `puzzle`, l'inconnu (`model.ts:136`) : `inspect_batch` et `lsp` — aucun préfixe de la
  table ne les couvre. C'est un fait mesuré sur la table, pas une préférence.

---

## `read`

Source : `packages/opencode/src/tool/read.ts`. Toujours enregistré (`registry.ts:392`).

### Besoin couvert
« A-t-il lu le bon fichier, et en a-t-il reçu le contenu utile ? » — vérifier la cible lue et la
fenêtre effectivement rendue.

### Présentation visuelle
- **Position** : à l'endroit de l'exécution, entre le texte qui précède et celui qui suit. Un `read`
  répété dans le même lot ne fait pas N lignes : il est agrégé dans la ligne `inspect_batch` (§4.1).
- **Icône** : `search` (via `toolIcon`). `file-text`, `file-code` et `file-code-corner` existent dans
  `ui/icons.tsx:90-99` mais ne sont pas câblées : la famille « fichier » existe, elle n'est pas
  utilisée par `read`.
- **Couleur** : neutre (`--text-2` / `--text-3`). `--danger` sur le seul échec (cadre §2.2).
- **Identité visuelle** : le titre est un **chemin relatif à la racine du projet** (`read.ts:266`),
  sans préfixe, et il porte un état. On reconnaît un `read` à « un chemin, pas un motif » — c'est ce
  qui le distingue de `glob`/`grep`, dont le titre est un motif.

### États
- `queued` : permission `read` en attente (`read.ts:280-285`).
- `running` : lecture + LSP `touchFile` en tâche de fond (`read.ts:516`).
- `done` : contenu rendu, **ou contenu retenu** — voir plus bas, ce n'est pas la même chose.
- `failed` : `File not found: <chemin>` avec suggestions (`read.ts:76-82`), `Cannot read binary file:
  <chemin>` (`:389`), `Offset N is out of range for this file (M lines)` (`:470-473`), `DOCX|PDF|VIDEO
  source size exceeds safety limit` (`:325-326`).
- `denied` : refus de la permission `read` → `failed`, message du refus tel quel.
- `empty` : fichier vide (`:491` rend `(End of file - total 0 lines)`), ou **contenu retenu** parce
  que déjà envoyé dans la session — `unchanged since last read (lines a-b)`, `identical to content
  already sent`, `unchanged since produced by write|edit|apply_patch` (`read.ts:404-451`). Ce cas est
  fréquent et doit se lire comme « rien de neuf », jamais comme une erreur.

### Donnée en entrée
Champs réels (`read.ts:40-48`) : `filePath` (obligatoire, absolu), `offset` (entier ≥ 0, 1-indexé),
`limit` (entier ≥ 0, défaut 2000).
- À afficher dans « Input » : `filePath` et, **seulement s'ils sont présents**, `offset` et `limit`.
- Inutile à la vérification : rien. Un `offset` omis ne s'affiche pas comme `offset: 1` — l'omettre
  est l'information (fenêtre automatique : le plafond d'octets est étendu une fois,
  `read.ts:26-29`, `:463-469`).

### Donnée affichée en sortie
**Primaire** — dans la ligne : le chemin relatif (titre), l'état, la durée ; et pour un fichier
tronqué, la fenêtre `lines a-b de N`. Pour un contenu retenu, la mention `unchanged` et la plage
d'origine — c'est le verdict, il ne peut pas vivre au dépliage.

**Secondaire** — au dépliage : le contenu numéroté ligne à ligne tel que rendu
(`read.ts:476-493`), la ligne de fin (`(End of file - total N lines)`, `(Showing lines a-b of N.
Use offset=… )`, `(Output capped at 50 KB. Showing lines a-b…)`), et pour un dossier la liste
d'entrées avec les répertoires suffixés `/` (`:299-308`). Pour une image ou un PDF : `Image read
successfully` / `PDF read successfully` (`:369`).

**Tertiaire** — jamais affiché, avec la raison :
- la balise `<path>` absolue en tête de sortie (`:476`) : le titre porte déjà le chemin relatif, et
  le chemin absolu est du bruit de machine (cadre §2.5) ;
- le bloc `<system-reminder>` (instructions projet réinjectées, `:403`, `:518`) : c'est du contexte
  destiné au modèle, long, et le montrer doublerait le fil ;
- les URL d'artefacts `full_text_path` / `artifact` et les pièces jointes base64 (`:331-362`,
  `:378-385`) : plusieurs Mo de données, sans valeur de lecture ;
- les compteurs internes du registre de lecture (`digest`, `mtime`, `size`, `ReadLedger`) : ce sont
  les clés du dédoublonnage, pas une information sur le fichier.

### Référence de qualité
Réussi : une ligne, un chemin relatif court, `lines 1-40 of 40` et non `lines 1-40 of 1 200` quand la
fenêtre couvre tout le fichier ; au dépliage, du code numéroté qui commence à la ligne demandée.
Techniquement correct mais illisible : un titre en chemin absolu `C:\jeanluc\…\Thread.tsx`, un état
`done` sur un contenu retenu sans le dire, ou une fenêtre `1-2000` annoncée sans dire qu'il reste
800 lignes — l'utilisateur croit alors avoir lu le fichier entier.

---

## `glob`

Source : `packages/opencode/src/tool/glob.ts`. Toujours enregistré (`registry.ts:394`).

### Besoin couvert
« Quels fichiers existent sous ce motif ? » — situer un fichier dont on connaît le nom, pas le
contenu.

### Présentation visuelle
- **Position** : à l'endroit de l'exécution. Un `glob` de repérage précède presque toujours un `read`
  et doit rester collé à lui dans le fil (deux lignes voisines, jamais fondues).
- **Icône** : `search` (famille `glob`, `model.ts:126`).
- **Couleur** : neutre.
- **Identité visuelle** : titre = **répertoire** relatif à la racine (`glob.ts:106`), alors que
  l'entrée est un motif. La ligne dit donc « où », l'Input dit « quoi » — c'est l'inverse de `grep`,
  dont le titre est le motif.

### États
- `queued` : permission `glob` en attente (`glob.ts:42-50`).
- `running` : parcours ripgrep, plafonné à 30 s (`:80-84`).
- `done` : fichiers trouvés, ou `No files found` (`:94`) — sortie vide **dite**, jamais une ligne
  muette (cadre §4.5).
- `failed` : `glob path must be a directory: <chemin>` (`:57`), `glob timed out after 30 seconds:
  <chemin>` (`:82`).
- `denied` : refus de permission → `failed`.
- `empty` : `No files found`, en `done`.

### Donnée en entrée
Champs réels (`glob.ts:21-26`) : `pattern` (obligatoire), `path` (optionnel, répertoire).
- À afficher : `pattern`, et `path` seulement s'il est fourni.
- Inutile à la vérification : un `path` égal au répertoire courant — l'omettre est le cas normal, et
  l'afficher ajouterait une ligne pour rien.

### Donnée affichée en sortie
**Primaire** : le nombre de fichiers (`metadata.count`, `glob.ts:108`) et `truncated` quand la liste
est coupée à 100 (`:68`, `:87-90`). Le titre porte le répertoire.

**Secondaire** : la liste des chemins, un par ligne, triée par date de modification décroissante
(`:91`, `:96`) — l'ordre est une information : le plus récemment touché d'abord. Et la mention
`(Results are truncated: showing first 100 results. Consider using a more specific path or pattern.)`
(`:99-101`).

**Tertiaire** :
- le préfixe absolu répété sur chaque ligne de sortie : le titre porte déjà le répertoire, donc le
  préfixe n'ajoute rien et allonge chaque ligne de 40 caractères ;
- `metadata.truncated` en plus du texte de troncature déjà présent dans la sortie : un fait, un
  endroit.

### Référence de qualité
Réussi : `12 fichiers · src/tool`, puis douze chemins courts et lisibles au dépliage. Techniquement
correct mais illisible : afficher 100 chemins absolus au repos, ou une ligne `done` sans compteur —
on ne sait pas si le motif a raté ou si la sortie est vide.

---

## `grep`

Source : `packages/opencode/src/tool/grep.ts`. Toujours enregistré (`registry.ts:395`).

### Besoin couvert
« Où ce symbole apparaît-il, et combien de fois ? » — localiser du contenu, avec le texte des lignes
touchées.

### Présentation visuelle
- **Position** : à l'endroit de l'exécution, dans la même rangée de voisinage que le `read` qu'il
  déclenche.
- **Icône** : `search` (`model.ts:126`).
- **Couleur** : neutre.
- **Identité visuelle** : titre = **le motif brut** (`grep.ts:176`), fichier et dossier regroupés en
  sortie. Le cadre §4.2 demande un verbe et un objet : la forme cible est « cherche `<motif>` » ;
  aujourd'hui la ligne affiche le motif nu, ce qui se lit comme un titre de résultat et non comme une
  action.

### États
- `queued` : permission `grep` en attente (`grep.ts:49-58`).
- `running` : recherche ripgrep, éventuellement rétrécie par l'index de trigrammes (`:84-89`).
- `done` : `Found N matches` (`:149`).
- `failed` : `pattern is required` (`:46`).
- `denied` : refus → `failed`.
- `empty` : `No files found` avec `matches: 0` (`:40-44`) — également renvoyé quand l'index prouve
  qu'aucun fichier ne peut contenir le motif (`:95-100`). L'utilisateur voit le même mot dans les deux
  cas, et c'est voulu : la cause ne change pas la conclusion.

### Donnée en entrée
Champs réels (`grep.ts:16-24`) : `pattern` (regex, obligatoire), `path` (optionnel), `include`
(optionnel, glob de fichiers).
- À afficher : `pattern` et `include` (il change le périmètre, donc le résultat).
- Inutile à la vérification : `path` quand il vaut le répertoire courant.

### Donnée affichée en sortie
**Primaire** : `Found N matches` et, si coupé, `(showing first 100)` (`:149`). Le nombre est le
verdict ; le motif est déjà le titre.

**Secondaire** : les groupes `<chemin>:` puis `  Line <n>: <texte>` (`:151-161`) ; le texte est coupé
à 2 000 caractères avec `...` (`:158-159`). Puis les deux avertissements, quand ils s'appliquent :
`(Results truncated: showing 100 of N matches (M hidden). …)` (`:163-168`) et `(Some paths were
inaccessible and skipped)` (`:170-173`) — le second est le seul signe qu'un résultat peut manquer
sans que la recherche ait échoué.

**Tertiaire** :
- le chemin absolu en tête de chaque groupe : le groupe est déjà le chemin, l'absolu n'ajoute que la
  racine de la machine ;
- `metadata.matches` quand rien n'est tronqué : égal au nombre de lignes `Line N:` visibles ;
- l'ordre interne (tri par date de modification du fichier, `:138`) : il n'est pas annoncé, donc il
  ne doit pas être présenté comme un classement de pertinence.

### Référence de qualité
Réussi : `3 matches · src/tool/read.ts`, puis trois lignes avec leur numéro, dans un fichier
identifiable. Techniquement correct mais illisible : 100 lignes dépliées d'office, ou un compteur
`1 240 matches` sans le `showing first 100` — l'utilisateur croit voir l'ensemble.

---

## `inspect_batch`

Source : `packages/opencode/src/tool/inspect-batch.ts`. Enregistré **sous condition** :
`experimentalInspectBatch` ou `experimental.batch_tool` (`registry.ts:393`).

### Besoin couvert
« Qu'a inspecté l'agent en une seule fois, et qu'est-ce qui y a échoué ? » — lire un lot de
vérifications comme un lot, avec ses échecs locaux, au lieu de N lignes indistinguables.

### Présentation visuelle
- **Position** : **remplace** les N lignes de `read`/`glob`/`grep` qu'elle contient (cadre §4.1). Le
  dépliage rend le détail par action ; c'est le seul outil du domaine dont le repli est une
  nécessité de volume et non un confort.
- **Icône** : `puzzle` — aucun préfixe de `toolIcon` ne couvre `inspect_batch` (`model.ts:124-136`).
  La famille manque : `list` (regroupement) et `search` (lecture) existent toutes deux et aucune
  n'est choisie par la table. C'est le seul point du domaine où l'icône ne dit rien de l'outil.
- **Couleur** : neutre ; `--danger` seulement si la ligne est `failed` (échec de validation du lot).
- **Identité visuelle** : un titre à quatre compteurs — `N action(s), F error(s), E empty, S skipped`
  (`:415`). On reconnaît un lot à ce qu'il annonce des **échecs partiels** alors que la ligne est
  verte : c'est l'information que N lignes séparées ne donnaient pas.

### États
- `queued` : validation et planification des tours (`:365-371`).
- `running` : exécution par vagues, concurrence 1–8 (défaut 4, `:371`).
- `done` : payload rendu. **Un lot peut être `done` avec des `error` à l'intérieur** — les erreurs
  sont locales (`status: "error"` par action, `:320`), elles ne font pas échouer la ligne.
- `failed` : validation refusée — `At least one action is required`, `At most 16 actions are
  allowed`, `Duplicate action id: X`, `Action X depends on unknown action: Y`, `Dependency cycle
  detected: X -> Y`, message Lean `… allow at most N actions` (`:96-113`, `:366-368`).
- `denied` : un refus de permission sur une action devient une erreur **de cette action** ; la ligne
  reste `done`. C'est le comportement réel et il doit être dit, sinon l'écran paraît mentir.
- `empty` : aucune action, `rounds: 0`, ou toutes les actions `empty` (`:410`, `:206`).

### Donnée en entrée
Champs réels (`inspect-batch.ts:15-55`) : `actions[]` — chaque action a `id`, `type`
(`read|glob|grep`), `dependsOn?`, plus `filePath|offset|limit` (read), `pattern|path` (glob),
`pattern|path|include` (grep) ; puis `maxConcurrency` (1–8), `maxCharsPerResult` (1 000–20 000).
- À afficher : le **nombre d'actions**, et pour chacune son type et sa cible (`filePath`, `pattern`,
  `path`) — c'est ce qui permet de vérifier que le lot visait les bons fichiers.
- Inutile à la vérification : `id` et `dependsOn` (plomberie du graphe), `maxConcurrency` et
  `maxCharsPerResult` (réglages de budget, ils n'expliquent pas un résultat mais une coupure — et
  lorsqu'ils coupent, la sortie le dit déjà).

### Donnée affichée en sortie
**Primaire** : les quatre compteurs du titre (`:415`), et le fait que le payload a été plafonné —
`capped` (`:423`) — parce qu'une coupure silencieuse se lit comme une absence de résultat.

**Secondaire** : le payload JSON déplié — `{readOnly, rounds, results[], note?}` (`:238-243`), chaque
résultat portant `id`, `type`, `status` (`success|empty|error|skipped`), `title`, `output`, `error`,
`truncated`, `aliasOf`. Plus la marque d'excerpt `... [inspect_batch result truncated]` (`:215`), le
texte d'élision (`:236`) et la note de plafond (`:267`). Les doublons ne répètent pas le contenu :
`Same inspection as <id>; use that result.` (`:190`).

**Tertiaire** :
- `readOnly: true` : constante, aucune information ;
- `id`, `dependsOn`, `rounds` : la mécanique du graphe et du planning, illisible pour qui vérifie un
  résultat ; `rounds` n'a de sens que dans la note de plafond, qui le dit déjà ;
- `metadata.truncated[]` et `metadata.capped[]` en plus des marques déjà présentes dans la sortie ;
- `aliasOf` : la sortie de l'alias porte déjà la phrase qui l'explique.

### Référence de qualité
Réussi : `inspect_batch: 6 action(s), 1 error(s), 0 empty, 0 skipped` — on voit d'un coup qu'un lot
de six lectures a buté sur un fichier, et lequel au dépliage. Techniquement correct mais illisible :
un payload de 8 000 caractères déplié d'office, ou une ligne verte sans compteur d'erreurs alors
qu'une action a échoué à l'intérieur.

---

## `lsp`

Source : `packages/opencode/src/tool/lsp.ts`. Enregistré **sous condition** : `experimentalLspTool`
(`registry.ts:426`). Sans ce drapeau, aucune ligne `lsp` n'existe dans le fil.

### Besoin couvert
« Où est défini ce symbole, qui l'appelle, que dit son type ? » — une réponse de navigation de code
que la lecture de texte ne donne pas sans parcourir tout le dépôt.

### Présentation visuelle
- **Position** : à l'endroit de l'exécution, juste après le `read` qui a fourni la position.
- **Icône** : `puzzle` — `lsp` ne correspond à aucun préfixe de `toolIcon` (`model.ts:124-136`). La
  famille manque : `file-code` existe (`ui/icons.tsx:93`) et dirait exactement « navigation dans du
  code » ; la table ne la câble pas.
- **Couleur** : neutre.
- **Identité visuelle** : titre = **opération + position relative**
  `findReferences src/tool/read.ts:120:7` (`lsp.ts:66-72`). L'opération est un verbe technique
  (`goToDefinition`) : c'est le seul titre du domaine qui nomme une intention de navigation, et sa
  position `:ligne:colonne` le rend reconnaissable sans lire.

### États
- `queued` : permission `lsp` en attente (`lsp.ts:56-61`).
- `running` : `touchFile` puis requête au serveur de langage (`:80-103`).
- `done` : résultat JSON, ou `No results found for <operation>` (`:108`).
- `failed` : `File not found: <chemin>` (`:75`), `No LSP server available for this file type.`
  (`:78`).
- `denied` : refus → `failed`.
- `empty` : `No results found for <operation>`, en `done`. Ce n'est pas un échec : aucune référence
  est une réponse valide, et le distinguer de `No LSP server available` est tout l'intérêt.

### Donnée en entrée
Champs réels (`lsp.ts:23-35`) : `operation` (neuf valeurs : `goToDefinition`, `findReferences`,
`hover`, `documentSymbol`, `workspaceSymbol`, `goToImplementation`, `prepareCallHierarchy`,
`incomingCalls`, `outgoingCalls`), `filePath`, `line` (≥ 1), `character` (≥ 1), `query` (optionnel,
`workspaceSymbol` seulement).
- À afficher : `operation`, `filePath`, `line:character` — la position est la demande, elle doit être
  vérifiable avant de lire la réponse.
- Inutile à la vérification : `query` pour `workspaceSymbol` vide (demande « tous les symboles »),
  et `character` pour `documentSymbol` et `workspaceSymbol`, que le serveur n'utilise pas
  (`lsp.ts:50-55` : `meta` les omet déjà).

### Donnée affichée en sortie
**Primaire** : le nombre de résultats (longueur du tableau) et la position visée. C'est ce qui
distingue « une définition trouvée » de « douze références ».

**Secondaire** : le JSON rendu au dépliage (`:108`) — `uri`, `range`, `contents` pour un `hover`,
hiérarchie de symboles pour `documentSymbol`. Les positions y sont **0-indexées** alors que l'entrée
est 1-indexée (`:64`) : les afficher sans conversion ferait voir un décalage d'une ligne.

**Tertiaire** :
- les URI `file:///…` : chemin absolu encodé, illisible et redondant avec le titre ;
- `metadata.result`, qui **duplique exactement** `output` (`:107-108`) — un seul des deux ;
- les champs `range.start/end` bruts quand la ligne et la colonne suffisent à situer la réponse.

### Référence de qualité
Réussi : `findReferences src/tool/read.ts:120:7 · 4 results`, et au dépliage quatre `uri` + `range`
avec le fichier et la ligne lisibles. Techniquement correct mais illisible : un `hover` déplié en
JSON complet sur douze lignes pour trois mots de type, ou `findReferences` affiché comme un fichier de
position sans dire qu'il y a douze résultats.

---

## `repo_overview`

Source : `packages/opencode/src/tool/repo_overview.ts` (fichier propre ; ce n'est pas `repo_clone.ts`).
Toujours enregistré (`registry.ts:405`).

### Besoin couvert
« Ce dépôt est-il en TypeScript ou en Go, avec quel gestionnaire de paquets, et où entre-t-on ? » —
orienter avant de lire, sans parcourir l'arbre.

### Présentation visuelle
- **Position** : à l'endroit de l'exécution, en tête d'une phase d'exploration : c'est la ligne qui
  ouvre une série de lectures.
- **Icône** : `puzzle` — aucun préfixe de `toolIcon` ne couvre `repo_overview` (`model.ts:124-136`).
  La famille manque : `folder`, `grid` et `workflow` existent (`ui/icons.tsx:67,66,107`) et
  conviendraient ; la table n'en choisit aucune.
- **Couleur** : neutre.
- **Identité visuelle** : titre = nom du dépôt, ou nom du dossier si l'entrée est un chemin
  (`repo_overview.ts:266`). L'identité ne vient pas du titre mais du **premier fait utile** :
  `Ecosystems: Node.js, Python` — c'est la seule ligne du domaine qui qualifie un dépôt au lieu de le
  parcourir.

### États
- `queued` : permission `repo_overview` (`:196-205`).
- `running` : parcours borné à `STRUCTURE_LIMIT = 200` lignes (`:48`, `:148`).
- `done` : rapport rendu, éventuellement avec `(Structure truncated)` (`:283`).
- `failed` : `Either repository or path is required` (`:128`), `Repository must be a git URL,
  host/path reference, or GitHub owner/repo shorthand` (`:131`), `Repository is not cloned: X. Use
  repo_clone first.` (`:210`), `Directory not found: X` (`:211`), `Path is not a directory: X`
  (`:213`).
- `denied` : refus → `failed`.
- `empty` : **n'existe pas** — un dossier vide rend quand même `Path:`, `Top-level structure:`
  sans ligne. C'est un cas à dire : la ligne est `done` et ne montre aucun fichier.

### Donnée en entrée
Champs réels (`repo_overview.ts:11-22`) : `repository` (optionnel), `path` (optionnel), `depth`
(optionnel, entier 1–6, défaut 1 ; une valeur absente, fractionnaire ou hors bornes retombe à 1,
`:55-58`).
- À afficher : la cible (`repository` ou `path`) et `depth` — la profondeur décide de ce que la
  sortie peut montrer, donc de ce qu'on peut conclure de son absence.
- Inutile à la vérification : rien ; mais `depth` omis ne s'écrit pas `depth: 1`, l'omission est
  l'information (vue d'orientation par défaut).

### Donnée affichée en sortie
**Primaire** : le nom, `Ecosystems`, `Package manager`, et le fait que la structure est tronquée
(`:273-274`, `:283`). Ces trois éléments répondent seuls à la question d'orientation.

**Secondaire** : `Branch` et `HEAD` (préfixe court), `Dependency files`, `Likely entrypoints:`
(`main:`, `module:`, `types:`, `bin:`, `exports:` puis `file:` — `:224-237`, `:278-280`), et
`Top-level structure:` rendue à deux espaces par niveau, répertoires suffixés `/`, répertoires
d'abord puis ordre alphabétique (`:168`, `:178`).

**Tertiaire** :
- la ligne `Path:` absolue (`:269`) : le titre porte déjà le nom, et le chemin de cache du dépôt
  (`repositoryCachePath`) n'est pas une information de lecture ;
- le SHA complet de `HEAD` (`:249-250`) : 40 caractères dont 7 suffisent à identifier une version ;
- `metadata.depth` et `metadata.truncated` en plus des faits déjà rendus dans le corps.

### Référence de qualité
Réussi : `outillage · Node.js · bun`, puis l'arbre sur une profondeur 1 et six points d'entrée. La
sortie qui trompe : `Top-level structure:` à profondeur 1 sans `(Structure truncated)`, ou un
`Ecosystems` vide quand `package.json` existe mais illisible — le lecteur conclut « pas de projet
Node » là où le fichier n'a simplement pas été lu (le code retombe silencieusement sur `{}`,
`:219-222`).

---

## `repo_clone`

Source : `packages/opencode/src/tool/repo_clone.ts`. Enregistré **sous condition** :
`experimentalScout` (`registry.ts:406`).

### Besoin couvert
« Le dépôt distant est-il disponible localement, à quelle version, et faut-il le rafraîchir ? » —
savoir si l'on peut inspecter sans réseau.

### Présentation visuelle
- **Position** : à l'endroit de l'exécution, avant tout `repo_overview` du même dépôt. C'est la ligne
  qui **explique l'attente** : le premier clone est le seul du domaine qui dure des dizaines de
  secondes.
- **Icône** : `puzzle` — aucun préfixe de `toolIcon` ne couvre `repo_clone` (`model.ts:124-136`).
  La famille manque : `folder-plus` et `archive` existent (`ui/icons.tsx:68,79`) ; la table n'en
  choisit aucune.
- **Couleur** : neutre, `--danger` sur échec seulement.
- **Identité visuelle** : titre = le libellé du dépôt (`repo_clone.ts:61`) et un **statut de trois
  mots** — `cached`, `cloned`, `refreshed` (`:65`). C'est ce mot, plus que le nom, qui rend la ligne
  reconnaissable : il dit si quelque chose a été téléchargé ou non.

### États
- `queued` : permission `repo_clone`, avec `repository`, `remote`, `path`, `refresh`, `branch`
  (`:46-57`).
- `running` : `cache.ensure` — clone ou fetch réseau. **La durée est ici l'information principale** :
  `cloned` en 40 s et `cached` en 40 ms ne se lisent pas pareil (cadre §1).
- `done` : dépôt prêt (`:63-69`).
- `failed` : toute erreur du cache de dépôts est convertie en message (`:71-74`) — URL invalide,
  branche invalide (`validateBranch`, `:40`), échec réseau.
- `denied` : refus → `failed`.
- `empty` : sans objet — une sortie vide n'a pas de sens ici ; `cached` **est** le cas « rien à
  faire », et il doit se dire, pas se taire.

### Donnée en entrée
Champs réels (`repo_clone.ts:7-17`) : `repository` (obligatoire : URL git, référence `hôte/chemin`,
ou raccourci GitHub `propriétaire/dépôt`), `refresh` (booléen optionnel), `branch` (optionnel).
- À afficher : `repository`, `branch` et `refresh` — `refresh: true` change la nature de l'action
  (réseau) et donc la durée attendue.
- Inutile à la vérification : `refresh: false`, qui est l'omission.

### Donnée affichée en sortie
**Primaire** : le statut (`cached|cloned|refreshed`) et la durée. Le statut est le verdict :
« rien n'a bougé » ou « j'ai téléchargé ».

**Secondaire** : `Branch:` et `HEAD:` quand ils existent (`:67-68`), et `Local path:` — le seul
moyen pour l'utilisateur de savoir où le dépôt a atterri.

**Tertiaire** :
- `remote` (`Metadata.remote`, `:21-22`) : il peut contenir un identifiant ou un jeton dans l'URL,
  et il est déjà résumé par le libellé du titre — jamais affiché (cadre §4, secrets) ;
- `host` : redondant avec le libellé `hôte/chemin` ;
- le préfixe absolu du chemin de cache dans `Local path` : seule la partie relative au cache est
  utile, le reste est l'arborescence de la machine.

### Référence de qualité
Réussi : `opencode-fork · cached · 38 ms`, puis `Branch: main`, `HEAD: 4a1c9e2`. Ce qui trompe :
`cloned` affiché sans durée (on ne sait pas si c'était un clone de 3 s ou de 90 s), ou `cached` sans
le dire alors que l'utilisateur attendait une mise à jour — `refresh: false` est un choix, et l'écran
doit le montrer.

---

## `search-index` — pas une ligne d'étape

Source : `packages/opencode/src/tool/search-index.ts`. **Ce n'est pas un outil** : le fichier n'appelle
jamais `Tool.define`, ne demande aucune permission, et n'est enregistré que comme service
(`registry.ts:592`, `SearchIndexService.defaultLayer`). Il ne peut donc jamais produire de ligne dans
le fil : les rubriques « Présentation visuelle », « États », « Donnée en entrée » et « Donnée affichée
en sortie » sont **sans objet** pour lui.

### Besoin couvert
Aucun besoin d'utilisateur : c'est un **index de trigrammes** interne qui réduit l'ensemble de
fichiers que `grep` fait parcourir (`search-index.ts:1-33`). Son effet visible est la **durée** de la
ligne `grep`, et rien d'autre.

### Ce qui reste à dire, et qui a du sens
- Le contrat réel est `queryCandidates(cwd, pattern) → string[] | null`, où `null` signifie « aucune
  restriction sûre possible » ou « index pas prêt », et où l'appelant **retombe** sur la recherche
  non restreinte (`grep.ts:84-89`, `search-index.ts:158-177`). Échec et succès sont donc
  indistinguables à l'écran, et c'est correct : aucun résultat ne peut être faux à cause de l'index
  (`:22-32`).
- Toute velléité de badge (« index utilisé », « index absent ») se heurterait au fait que le service
  peut être désactivé silencieusement si `Ripgrep` ou `AppFileSystem` manquent (`:194-203`), et qu'un
  badge qui apparaît et disparaît sans action de l'utilisateur est du bruit de progression, donc
  tertiaire par nature.
- **Décision** : rien à afficher. Si un indicateur devient nécessaire, il appartient à la ligne
  `grep` (mention discrète au dépliage), jamais à une ligne propre — il n'y a pas d'exécution à
  raconter.

---

## `external-directory` — pas une ligne d'étape

Source : `packages/opencode/src/tool/external-directory.ts`. **Ce n'est pas un outil** : le fichier
n'exporte que `assertExternalDirectoryEffect` / `assertExternalDirectory`, appelés **par** `read`,
`glob`, `grep`, `lsp`, `repo_overview`, `write`, `edit`, `apply_patch`. Aucun `Tool.define`, donc
aucune ligne d'étape : les rubriques de sortie sont **sans objet**.

### Besoin couvert
« Cet accès sort-il du périmètre du projet, et dois-je l'autoriser ? » — c'est une **demande de
permission**, pas un résultat d'outil.

### Ce qui s'affiche réellement (vérifiable)
- La demande utilise `permission: "external_directory"`, `patterns: [<dir>/*]` (normalisé `win32`) et
  `metadata: { filepath, parentDir }` (`external-directory.ts:36-44`) ; `always` porte le même motif,
  ce qui rend « Always allow » possible pour ce dossier précis.
- Elle est ignorée quand la cible est dans l'espace de travail ou déjà couverte par une référence
  (`:21-28`), donc **la plupart des lectures ne la déclenchent jamais**.
- Le rendu n'est pas une `StepLine` : c'est le panneau de permission, dont les libellés existent dans
  `screens/thread/model.ts:96-100` — `Permission required`, `1 path` / `N paths`, `Allow once`,
  `Always allow`, `Deny`.
- L'icône de la famille permission est `shield` (`model.ts:131`), et elle existe dans
  `ui/icons.tsx:192`. Elle vaut pour l'entrée de permission, pas pour une ligne d'outil.

### Ce qu'il faut afficher, en une phrase
Le **dossier demandé** (relatif à la racine quand il est sous la racine, absolu sinon — c'est le seul
cas où un chemin absolu est légitime, puisqu'il dit justement que l'on sort), le **nombre de motifs**
(`1 path` / `N paths`) et la durée de validité implicite de `always` : pas de résumé, l'utilisateur
décide sur le chemin exact.

---

## Récapitulatif des manques constatés

| Outil | Manque | Référence |
|---|---|---|
| `inspect_batch` | icône `puzzle` : aucun préfixe de `toolIcon` | `model.ts:124-136` |
| `lsp` | icône `puzzle` : idem, alors que `file-code` existe | `model.ts:124-136`, `icons.tsx:93` |
| `repo_overview` | icône `puzzle` : idem, alors que `folder`/`grid` existent | `icons.tsx:66-67` |
| `repo_clone` | icône `puzzle` : idem, alors que `folder-plus` existe | `icons.tsx:68` |
| `read` | famille « fichier » non câblée (`search` à la place) | `icons.tsx:90-99` |
| `grep` | titre = motif brut, sans verbe (cadre §4.2) | `grep.ts:176` |
| tout le domaine | `denied` et `empty` ne sont pas des états de `StepState` | `domain/stream.ts:14` |
| `search-index`, `external-directory` | jamais de ligne d'étape : ni outil, ni sortie | `search-index.ts`, `external-directory.ts` |
