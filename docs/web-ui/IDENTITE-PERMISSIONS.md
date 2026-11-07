# Identité du composant de permission — référentiel par domaine

Une demande de permission n'est pas une notification : c'est une **décision** dont dépend ce que l'agent
peut faire ensuite. Le composant doit répondre à une seule question — *qu'est-ce que j'autorise, et sur
quoi ?* — et rien d'autre. Le danger d'une permission n'est pas le refus, c'est l'accord donné à un objet
qu'on n'a pas identifié : autoriser sans savoir quoi est un blanc-seing signé les yeux fermés.

## 0. Assise mesurée

| quoi | où | état |
|---|---|---|
| rendu | `packages/webui/src/screens/thread/parts/PermissionCard.tsx` | 85 lignes, 1 composant |
| identité par domaine | `screens/thread/permission-identity.ts` | 81 lignes, table `DOMAINS` + `FALLBACK` |
| type d'entrée | `domain/stream.ts:87` | 5 champs, **pas un de plus** |
| style | `screens/thread/thread-controls.css` | `.control*`, jetons uniquement |
| copie | `screens/thread/model.ts:105-108` | `Permission required` · `Allow once` · `Always allow` · `Deny` |
| réponses serveur | `packages/opencode/src/permission/index.ts:57` | `once \| always \| reject` |

Les fiches de la §2 décrivent la **cible**. Un écart avec le code actuel est marqué **⇒** ; sans ⇒, la
fiche décrit ce qui est déjà rendu aujourd'hui.

## 1. Règles communes

Ce qui ne change pas d'un domaine à l'autre. Une fiche de la §2 ne peut contredire aucune de ces règles.

### 1.1 L'ordre des trois réponses est fixe

`Allow once` · `Always allow` · `Deny`, alignés à droite (`.control-actions`), dans cet ordre. Le geste
le plus fréquent d'abord, le plus large ensuite, le refus en dernier. L'ordre n'est pas une préférence
esthétique : il place le refus là où le curseur arrive en dernier, et il rend la position du bouton
mémorisable d'une carte à l'autre — un utilisateur qui répond vingt fois par jour ne doit pas relire.

### 1.2 L'accent chromatique est muet sur toute la carte

Aucun `--danger`, `--danger-wash`, `--info`, `--warn` ni `--ok` sur ce composant (ADR-013 §1). Refuser
n'est pas une faute : `Deny` porte `.control-reply.is-quiet` — fond transparent, bordure transparente,
`--text-2`. Cette règle vaut aussi pour les domaines qui *ressemblent* à une alerte : `doom_loop` et
`external_directory` n'obtiennent pas de teinte. Une couleur d'alerte ici dirait « erreur », alors que
rien n'est cassé et que la décision est encore ouverte.

### 1.3 `patterns` et `always` ne sont pas la même chose — et c'est le cœur du composant

`patterns` est la **portée de la demande** : ce qui est en train d'être demandé. `always` est ce que
`Always allow` **inscrit durablement** (`permission/index.ts:304-310` : chaque motif de `always` devient
une règle `allow`). La carte n'affiche que `patterns`, mais le bouton engage `always`.

D'où deux classes, et une obligation de libellé :

| classe | définition | domaines mesurés | libellé du bouton |
|---|---|---|---|
| **élargissante** | `always` contient `"*"` alors que `patterns` ne l'est pas | `bash`, `read`, `edit`, `task`, `todowrite` | doit nommer l'élargissement : `Always allow — every path`, `— all commands` |
| **locale** | `always` ⊆ `patterns` | `external_directory`, `doom_loop`, `workflow_tool_approval` | libellé nu : `Always allow` |

Une carte qui affiche « 1 path » puis un bouton `Always allow` sans qualificatif promet le plus étroit et
livre le plus large. C'est le seul défaut de ce composant qui accorde silencieusement plus que ce qu'il
montre, et il est présent sur cinq des onze domaines.

### 1.4 Le refus n'est pas local

`reject` ferme aussi **toutes les autres demandes en attente de la même session**
(`permission/index.ts:288-297`). La carte ne doit donc jamais laisser croire qu'un refus ne concerne que
son propre objet : elle ne le dit pas explicitement (ce serait du bruit), mais elle n'écrit nulle part
« this request only », et son libellé de refus reste `Deny`, au singulier de l'objet montré.

### 1.5 `patterns` vide : on le dit, on n'affiche pas zéro

`patterns.length === 0` est un cas réel. Il ne signifie pas « rien n'est autorisé » mais « aucune
restriction nommée ». La carte affiche `no scope given`
(`permission-identity.ts:71-72`), supprime la liste (`Show when={length > 0}`) et ne produit **jamais**
`0 commands` : un compte à zéro se lit comme un refus.

### 1.6 Le joker `["*"]` ne s'affiche pas comme une liste

Quand `patterns` vaut exactement `["*"]`, la liste est supprimée et la portée dit `any`. Afficher `*` en
monospace est du bruit typographique : ce caractère ne nomme aucun objet et prend la place d'une
information. Les domaines concernés le déclarent dans leur fiche (`todowrite`, `plan_*` probablement).

### 1.7 Troncature au-delà de 6 : le compte ne ment jamais

`patterns.slice(0, 6)` (PermissionCard.tsx:53). Au-delà, la **portée garde le compte vrai** — 9 motifs
affichent `9 commands` et 6 lignes. Pas de ligne « and 3 more » : le nombre est déjà là, et une ligne qui
répète un compte affiché dix pixels plus haut est du remplissage. Le sixième motif est arbitraire mais
suffisant : au-delà, ce n'est plus une liste qu'on lit, c'est un lot qu'on approuve en gros — et c'est
précisément le moment où la §1.3 doit être respectée.

### 1.8 Les états du composant

La carte **n'a pas d'état de progression** : `pending|running|executed|failed` décrivent un appel d'outil,
pas une question posée. Trois états, et trois seulement :

1. **en attente** — au repos, trois boutons actifs ;
2. **engagement** — un clic est parti (`sending`), les trois boutons sont désactivés
   (`.control-reply:disabled`, `opacity: 0.5`) ; aucun spinner, aucune animation : rien n'est en progrès,
   une réponse est en vol ;
3. **close** — la demande quitte `permissions[]` et la carte disparaît, soit par sa propre réponse, soit
   par cascade d'un refus (§1.4) : dans ce second cas, la carte s'évanouit **sans que l'utilisateur l'ait
   touchée**, et aucun état visuel ne peut l'annoncer.

Il n'existe **ni** `denied` **ni** `failed` sur cette carte. Un refus se voit plus loin, dans le fil,
quand l'outil tombe en `failed` avec le message du harnais.

### 1.9 Ce que la carte ne doit jamais afficher

- `request.permission` en clair — sauf §2.11 (joker / domaine inconnu), seule exception, étroite ;
- `id` et `sessionID` : sans valeur pour la décision, et la session est déjà le contexte du fil ;
- `metadata` : **le champ n'existe pas** dans `PermissionRequest` ; tout ce qui vit côté serveur dans
  `metadata` est perdu à la projection et ne peut pas être affiché sans modifier le type ;
- un diff, un aperçu de contenu, une estimation d'impact : aucun champ ne les porte. Ne pas en simuler ;
- le mot `permission` employé comme question : c'est le nom de la mécanique, pas ce qu'on autorise ;
- un compte à zéro, un `*` en liste, une ligne « and N more » ;
- un mot interne du harnais (`ruleset`, `always`, `pattern`, `once`) dans la copie visible.

### 1.10 Petites dettes mesurées, à arbitrer une fois

- la carte demande `size={16}` alors que le registre documente 18 px comme seuil de lisibilité
  (`ui/icons.tsx:24-26`) ;
- `unit` singulier du `FALLBACK` vaut `item`, mot neutre assumé pour un domaine inconnu (§2.11) ;
- deux domaines partagent une icône avec un autre sens : `question` → `shield` (= icône de l'inconnu) et
  `plan_enter`/`plan_exit` → `list` (= icône de `todowrite`). Corrigé par les fiches §2.8 et §2.9.

## 2. Fiches par domaine

Onze fiches, douze valeurs de `permission` (`plan_enter` et `plan_exit` sont groupés : même décision,
signe opposé).

### 2.1 `bash`

**Besoin couvert** — Savoir quelle commande va s'exécuter avant qu'elle tourne. C'est la seule permission
dont l'objet est du code arbitraire : aucune autre n'a un périmètre aussi ouvert.

**Présentation visuelle**
- *Position* — carte pleine largeur dans le fil, sous le tour qui la demande, avant le résultat de
  l'outil. C'est une décision bloquante : rien ne progresse tant qu'elle est ouverte.
- *Icône* — `terminal` (`Terminal`, présent).
- *Couleur* — icône et libellé neutres (`--text-1` sur la question via `.control-question-text`,
  `--text-3` sur les motifs en `--mono`). Aucun accent : une commande n'est pas une faute.
- *Identité visuelle* — du monospace dans une carte qui ne contient presque que ça. On doit reconnaître
  « du shell » avant de lire un mot.

**États** — Les trois de la §1.8. Un `bash` refusé ne laisse aucune trace sur la carte : l'appel tombe en
`failed` dans le fil, avec le message du harnais.

**Donnée en entrée** — `patterns` = les **commandes** (mesuré : `demo.ts:806-808`, `patterns: [command]`) ;
`always` = `["*"]` ⇒ classe **élargissante** ; `permission` = `bash` ; `id` et `sessionID` non affichés.

**Donnée affichée en sortie**
- *Primaire* — l'icône, `Run a command`, et **la première commande elle-même**. Une commande tient sur une
  ligne et c'est elle qu'on juge : la réduire à son compte oblige à ouvrir un pli pour savoir de quoi on
  parle. ⇒ aujourd'hui la commande est déjà dans la liste, mais après le libellé, donc au même rang que
  les suivantes ; la cible la promeut en primaire.
- *Secondaire* — les commandes 2 à 6, en monospace `--text-3`, tronquées à l'ellipsis
  (`.control-pattern` : `white-space: nowrap`, `text-overflow: ellipsis`).
- *Tertiaire* — `id`, `sessionID` : aucun rôle dans la décision, et l'identité de session est portée par
  le contexte du fil. La portée réelle de `always` (`*`) est tertiaire **dans la liste** mais doit être
  dite dans le libellé du bouton (§1.3).

**Référence de qualité** — `Run a command` puis `bun test packages/webui` : on reconnaît le geste et sa
portée d'un regard, et `Always allow — all commands` empêche de croire qu'on n'autorise que celle-ci.
Contre-exemple : `1 command` sans la commande.

### 2.2 `read`

**Besoin couvert** — Savoir quel fichier va être ouvert. Une lecture ne modifie rien : le risque est la
fuite (secret, `.env`, clé), pas la casse — la décision est donc rapide, mais elle doit être possible.

**Présentation visuelle**
- *Position* — même place que les autres cartes ; c'est la plus fréquente, elle doit rester la plus basse
  possible au repos (en-tête + chemins + trois boutons).
- *Icône* — `search` (`Search`, présent). Convention de **famille d'outils** (la famille lecture porte
  `search` dans `step-identity`), pas un pictogramme littéral de livre : le même outil doit garder le même
  dessin dans le fil et dans sa permission.
- *Couleur* — neutre. Pas de `--danger` même pour un chemin sensible : la couleur ne sait pas ce qui est
  sensible, et teinter certains chemins demanderait une liste de motifs que le type ne porte pas.
- *Identité visuelle* — un chemin relatif, court, en monospace, sous un pictogramme de recherche.

**États** — Les trois de la §1.8. Haute fréquence ⇒ l'engagement doit être immédiat : un clic désactive
les trois boutons sans changer la hauteur de la carte.

**Donnée en entrée** — `patterns` = des **chemins relatifs au worktree** (mesuré : `read.ts:282`,
`path.relative(instance.worktree, filepath)`) ; `always` = `["*"]` (`read.ts:283`) ⇒ classe
**élargissante**. C'est le point le plus important de cette fiche : `Always allow` accorde **toutes** les
lectures, pas ce fichier. Rien dans la carte ne le dit aujourd'hui ⇒.

**Donnée affichée en sortie**
- *Primaire* — icône, `Read a file`, compte de portée (`1 path`, `permission-identity.ts:71-76`).
- *Secondaire* — les chemins, en monospace tronqué.
- *Tertiaire* — `always` : jamais listé comme une liste (ce serait un second `<ul>` pour un champ
  technique), mais son effet appartient au libellé du bouton : `Always allow — every path`. C'est la
  seule façon d'afficher ce champ sans ajouter de bruit visuel.

**Référence de qualité** — `1 path` + `src/index.ts`, et un bouton qui dit `Always allow — every path`.
Une carte qui affiche un chemin et promet `Always allow` nu est un piège, même correcte au pixel.

### 2.3 `edit`

**Besoin couvert** — Savoir quels fichiers vont être **modifiés**. Le domaine est partagé par `write`,
`edit` et `apply_patch` : la question est « qu'est-ce qui change sur le disque », jamais « quel outil ».

**Présentation visuelle**
- *Position* — même place ; peut suivre une permission `read` sur le même fichier — les deux ne doivent
  pas se confondre (lire n'est pas écrire).
- *Icône* — `pencil` (`Pencil`, présent).
- *Couleur* — neutre. Une écriture n'est pas une faute ; c'est pourtant la tentation la plus forte du jeu.
- *Identité visuelle* — un chemin en monospace et un verbe d'écriture. Le libellé proposé est
  `Modify a file` plutôt que `Edit a file` : le domaine couvre un outil qui écrit des fichiers entiers et
  un qui applique un patch multi-fichiers ; « edit » sous-dit ce que le domaine autorise.

**États** — Les trois de la §1.8. Un refus ne laisse rien ici : l'écriture échoue dans le fil.

**Donnée en entrée** — `patterns` = des **chemins** (`write.ts:59`, relatif au worktree) ; cas particulier
mesuré : `workspace-handoff.ts:127` envoie `patterns: [targetDirectory]` — un **répertoire** peut donc
apparaître là où on attend un fichier ⇒ la carte ne doit pas supposer que chaque motif est un fichier ni
afficher une extension. `always` = `["*"]` (`write.ts:60`) ⇒ **élargissante** : accorde l'écriture sur
tous les chemins.

**Donnée affichée en sortie**
- *Primaire* — icône, `Modify a file`, compte.
- *Secondaire* — les chemins.
- *Tertiaire* — le **contenu du changement**. Il n'existe aucun champ qui le porte : `PermissionRequest`
  n'a que cinq propriétés. Une carte de permission `edit` ne peut donc pas montrer de diff, et il ne faut
  pas en simuler un : la vérification appartient à la sortie de l'outil, après coup
  (`IDENTITE-SORTIES-OUTILS.md` §2.5).

**Référence de qualité** — trois fichiers touchés ⇒ trois chemins lisibles, ou le compte le dit et les six
premiers suffisent. Contre-exemple : un chemin qui ne nomme qu'un répertoire, sans que la carte signale
que la portée est plus large qu'un fichier.

### 2.4 `task`

**Besoin couvert** — Savoir quel sous-agent va être lancé. Le risque n'est pas l'écriture mais la
délégation : un sous-agent travaille dans son propre tour, avec son propre jeu de permissions, et
l'utilisateur ne verra pas ses étapes.

**Présentation visuelle**
- *Position* — avant le lancement du sous-agent ; après l'accord, la carte disparaît et le résultat
  condensé du sous-agent apparaît dans le fil.
- *Icône* — `bot` (`Bot`, présent) : la même que la famille « agents » du fil.
- *Couleur* — neutre.
- *Identité visuelle* — un nom de type de sous-agent, court, en monospace : `explore`, `general`.

**États** — Les trois de la §1.8. Particularité : l'accord ouvre une **zone où l'utilisateur ne voit
plus les décisions** prises par le sous-agent ; c'est le seul domaine où le coût d'un accord est différé.

**Donnée en entrée** — `patterns` = `[params.subagent_type]` (mesuré : `task.ts:414-417`, ex. `explore`
dans `demo.ts:849`) ; `always` = `["*"]` ⇒ **élargissante** : accorde **tous** les types de sous-agent.

**Donnée affichée en sortie**
- *Primaire* — icône, `Start a sub-agent`, et le type.
- *Secondaire* — rien : `patterns` ne porte qu'un motif, aucune liste à déplier.
- *Tertiaire* — la **tâche confiée** au sous-agent. Elle n'est pas dans `patterns`, et `metadata` n'est
  pas projeté ⇒ la carte ne peut pas dire ce que le sous-agent va faire. À ne pas inventer : c'est une
  limite du type, pas un oubli de rendu.

**Référence de qualité** — `Start a sub-agent` + `explore` + `Always allow — every sub-agent`. Sans le
type, la carte demande d'accorder un blanc-seing à un agent qu'on ne nomme pas.

### 2.5 `todowrite`

**Besoin couvert** — Autoriser l'agent à réécrire la liste de tâches de la session. Décision bon marché et
fréquente ; le pire défaut serait de la rendre plus lourde qu'elle n'est.

**Présentation visuelle**
- *Position* — même place ; c'est généralement la carte la plus courte du fil.
- *Icône* — `list` (`ListTodo`, présent).
- *Couleur* — neutre ; carte la plus silencieuse des onze.
- *Identité visuelle* — le libellé seul. Il n'y a rien à regarder : c'est une autorisation de forme, pas
  une autorisation d'objet.

**États** — Les trois de la §1.8, sans particularité. C'est la carte qui doit répondre le plus vite :
deux boutons utiles, une ligne.

**Donnée en entrée** — `patterns` = `["*"]` (`todo.ts:113-116`) — le **joker**, pas une liste de tâches ;
`always` = `["*"]`. ⇒ `patterns == ["*"]` déclenche la §1.6 : liste supprimée, portée `any`, sinon la
carte affiche un `*` en monospace qui ne nomme rien.

**Donnée affichée en sortie**
- *Primaire* — icône + `Update the task list`. Pas de compte : `1 list` sur un joker est un artefact de
  comptage, pas une information.
- *Secondaire* — aucun.
- *Tertiaire* — le **contenu** de la liste : absent du type, et visible dans le fil immédiatement après.
  L'afficher ici doublerait une information déjà présente — un fait, un endroit.

**Référence de qualité** — une ligne, `Update the task list`, deux boutons, aucun `*`. `Always allow` nu
est acceptable : la portée est interne à la session et l'élargissement (`*`) ne change rien à ce que la
demande désigne déjà.

### 2.6 `external_directory`

**Besoin couvert** — Savoir **hors de quel dossier** l'agent veut aller. C'est la seule permission dont
l'objet est une frontière et non une action : la décider, c'est décider si le workspace reste le périmètre.

**Présentation visuelle**
- *Position* — même place, mais c'est la carte qui mérite le plus d'attention : elle peut apparaître avant
  n'importe quel outil de fichiers.
- *Icône* — `folder` (`Folder`, présent). Le dossier dit « chemin », ce que le motif est réellement.
- *Couleur* — neutre, et c'est une décision assumée : la tentation du `--danger` est maximale ici, et elle
  est refusée. Aucun jeton chromatique ne distingue « hors workspace » aujourd'hui ; introduire un second
  accent pour ce cas contredirait ADR-013 pour un gain que la portée affichée donne déjà. Si un jour la
  distinction devient indispensable, elle passe par la forme (un cadre, un préfixe de libellé), jamais par
  la teinte.
- *Identité visuelle* — un glob de répertoire en monospace, plus long que les autres motifs : c'est la
  carte où la troncature à l'ellipsis est la plus dommageable. ⇒ `.control-pattern` est en `nowrap` +
  ellipsis ; pour ce domaine, le motif doit pouvoir occuper deux lignes ou passer en primaire, parce qu'un
  chemin coupé au milieu ne se vérifie pas.

**États** — Les trois de la §1.8.

**Donnée en entrée** — `patterns` = des **répertoires/globs** (mesuré : `external-directory.ts:36-39`,
`patterns: [glob]` ; `shell.ts:420` ; `demo.ts:874` `${dir}/**`) ; `always` = `[glob]` ⇒ classe
**locale** : `Always allow` n'ouvre que ce glob, pas tout le disque. C'est la seule permission de fichiers
dont l'accord permanent est étroit, et c'est ce qui rend le libellé nu légitime.

**Donnée affichée en sortie**
- *Primaire* — icône, `Reach outside the workspace`, et le glob lui-même (il est la décision).
- *Secondaire* — les autres globs, ≤ 6.
- *Tertiaire* — la **raison**. `workspace-handoff.ts:119` envoie `metadata: { targetDirectory, reason }`,
  mais `PermissionRequest` ne porte pas `metadata` : la raison existe côté serveur et se perd à la
  projection. L'afficher demanderait d'ajouter le champ au type — hors de ce document.

**Référence de qualité** — le glob exact, lisible en entier, sans coupure : l'utilisateur doit pouvoir
dire « oui, ce dossier-là » sans deviner. Contre-exemple : `1 directory`, qui ne dit pas laquelle.

### 2.7 `doom_loop`

**Besoin couvert** — Dire qu'un outil vient d'être appelé plusieurs fois à l'identique, et demander s'il
faut continuer. Ce n'est pas une erreur : c'est un soupçon de boucle, et la décision est « j'interromps ou
je laisse tourner ».

**Présentation visuelle**
- *Position* — même place ; apparaît en cours de tour, quand la répétition est détectée.
- *Icône* — `refresh` (`RefreshCw`, présent sous le **nom produit** `refresh`). Écrire `refresh-cw` dans
  le code ne compile pas : c'est le nom de la bibliothèque, pas celui du registre (`icons.tsx:63-113`).
- *Couleur* — neutre, strictement. La carte ressemble à une alerte et n'en est pas une : l'accent est
  réservé à l'erreur (ADR-013), et rien n'est cassé. C'est le domaine où la §1.2 est la plus difficile à
  tenir, donc celui où elle compte le plus.
- *Identité visuelle* — la répétition, et le nom de l'outil répété.

**États** — Les trois de la §1.8. Déclencheur mesuré : `DOOM_LOOP_THRESHOLD = 3` (`processor.ts:38`) et
trois parties consécutives de même outil avec une entrée identique (`processor.ts:571-585`). La carte
n'expose pas ce seuil : c'est une constante du serveur, la recopier en dur dans la copie de l'UI créerait
une seconde vérité.

**Donnée en entrée** — `patterns` = `[value.name]`, le **nom de l'outil répété**) (`processor.ts:590`) ;
`always` = `[value.name]` ⇒ classe **locale** : n'accorde que cet outil.

**Donnée affichée en sortie**
- *Primaire* — icône, `Repeat an action`, et le nom de l'outil. Pas de compte : `1 tool` n'apprend rien
  quand `patterns` ne porte qu'un motif.
- *Secondaire* — aucun.
- *Tertiaire* — l'**entrée répétée** (`metadata.input`, `processor.ts:592`) et le nombre de répétitions :
  ni l'un ni l'autre n'est dans le type ⇒ la carte peut dire *avec quel outil* ça se répète, jamais *ce
  qui* se répète. C'est une limite du type, à ne pas compenser par une affirmation inventée.

**Référence de qualité** — `Repeat an action` + `bash` : on comprend que refuser interrompt la boucle, pas
l'outil en général. Contre-exemple : une carte rouge, qui ferait croire à un échec alors que la décision
est ouverte.

### 2.8 `question`

**Besoin couvert** — Autoriser l'agent à poser une question. Le geste autorisé n'est pas une action sur le
disque, c'est une **interruption** : la carte autorise l'agent à prendre la parole.

**Présentation visuelle**
- *Position* — même place ; elle précède souvent la carte de question qui suit l'accord.
- *Icône* — aucune icône juste n'est disponible aujourd'hui : la carte utilise `shield`, qui est déjà
  l'identité de l'inconnu (`FALLBACK`, `permission-identity.ts:49`) — deux sens pour un dessin. Cible :
  `message-circle` (`MessageCircle`), présent dans `lucide-solid` mais **absent d'`icons.tsx`** ⇒ à
  ajouter. Pas de pictogramme à point d'interrogation : `circle-help`, `help-circle`, `circle-question`,
  `message-circle-question` et `message-square-question` n'existent pas dans `lucide-solid/dist/cjs/icons`
  (vérifié) ; le point d'interrogation doit venir du libellé, pas du dessin.
- *Couleur* — neutre.
- *Identité visuelle* — une bulle ; le libellé fait tout le travail.

**États** — Les trois de la §1.8, avec une particularité : **accorder ne termine pas la décision**. Cela
ouvre la carte de question, qui attend une réponse. La carte de permission est donc un **seuil**, pas une
question : un accord ici ne répond à rien.

**Donnée en entrée** — `permission` = `question`. Les `patterns` ne sont **pas observés à un site
d'appel** : la seule occurrence mesurée est une règle `deny` avec `pattern: "*"` (`run.ts:396-412`).
**Hypothèse à vérifier** avant d'écrire un format : le motif porte probablement le texte ou le libellé de
la question posée.

**Donnée affichée en sortie**
- *Primaire* — icône + `Let the agent ask a question`. `Answer the agent` décrit la conséquence et non la
  permission : on n'autorise pas une réponse, on autorise une question.
- *Secondaire* — le motif, si la mesure ci-dessus confirme qu'il porte un texte.
- *Tertiaire* — `id`, `sessionID`.

**Référence de qualité** — on comprend qu'on autorise une interruption, et qu'on n'y a pas encore répondu.
Contre-exemple : `Answer the agent`, qui laisse croire que le clic vaut réponse.

### 2.9 `plan_enter` / `plan_exit`

**Besoin couvert** — Autoriser un changement de mode : entrer en mode plan (l'agent n'écrit plus, il
propose) ou en sortir (il reprend l'exécution). Les deux sont la même décision avec un signe opposé, et
c'est pourquoi elles partagent une fiche : leur identité doit différer par la direction, pas par la
famille.

**Présentation visuelle**
- *Position* — même place. Deux cartes de ce groupe peuvent se suivre dans le même tour (entrée puis
  sortie) : elles doivent rester distinguables au premier regard.
- *Icône* — aujourd'hui `list` pour les **deux** ⇒ collision avec `todowrite` et indistinction des deux
  directions. Cible : `arrow-right` (`ArrowRight`) pour `plan_enter`, `arrow-left` (`ArrowLeft`) pour
  `plan_exit` — tous deux présents dans `lucide-solid`, absents d'`icons.tsx` ⇒ à ajouter. `ArrowLeft`
  est déjà importé pour `back` (`icons.tsx:30`) : le second nom produit ne coûte aucune dépendance.
- *Couleur* — neutre. Sortir du mode plan n'est pas plus risqué qu'y entrer : deux états, pas deux
  niveaux de danger.
- *Identité visuelle* — la **direction**. Même dessin de famille, flèche opposée, libellé explicite.

**États** — Les trois de la §1.8. Particularité : l'ordre des deux cartes porte du sens (on entre avant de
sortir) ; aucune animation de transition entre elles, conformément à la §1.8.

**Donnée en entrée** — `permission` = `plan_enter` | `plan_exit`. Les `patterns` ne sont **pas observés à
un site d'appel** (règles `deny` `pattern: "*"`, `run.ts:413-422`). **Hypothèse à vérifier** : `["*"]`,
aucune portée n'étant nommable pour un changement de mode.

**Donnée affichée en sortie**
- *Primaire* — icône + `Switch to plan mode` / `Leave plan mode`, avec la direction.
- *Secondaire* — aucun, si l'hypothèse `["*"]` se confirme (§1.6).
- *Tertiaire* — `sessionID` : le mode est une propriété de la session, déjà visible ailleurs dans l'écran
  — un fait, un endroit.

**Référence de qualité** — deux cartes qui ne se lisent jamais comme la même, y compris à 0,1 s et sans
lire le libellé en entier.

### 2.10 `workflow_tool_approval`

**Besoin couvert** — Approuver en un geste un **lot** d'outils qu'un workflow veut utiliser avant de
démarrer. La décision porte sur un ensemble, pas sur un appel.

**Présentation visuelle**
- *Position* — même place ; précède le démarrage du workflow, donc souvent la première carte d'un tour.
- *Icône* — aujourd'hui `grid` (`LayoutGrid`, grille d'applications, sans rapport avec la décision).
  Cible : `workflow` (`Workflow`), qui **existe déjà** dans `IconName` (`icons.tsx:109`) via
  `file-glyphs.ts` ⇒ aucune dépendance à ajouter. À noter : ce dessin vit dans la famille des glyphes de
  fichiers, où il est un peu étranger — le déplacer serait un nettoyage, pas une correction.
- *Couleur* — neutre. Approuver un lot n'est ni une erreur ni un succès à ce stade.
- *Identité visuelle* — une liste de couples « outil : titre » en monospace : un plan de travail, pas un
  appel.

**États** — Les trois de la §1.8. Particularité non affichée : l'accord vaut pour la **session**
(`workflowModel.sessionPreapprovedTools`, `llm.ts:323-324`).

**Donnée en entrée** — `patterns` = des couples `"<outil>: <titre>"` **dédupliqués** (`llm.ts:302-311`),
le titre venant de `args.title ?? args.name` ; `metadata.tools` porte le détail structuré mais **n'est pas
projeté** ; `always` = les mêmes motifs ⇒ classe **locale**.

**Donnée affichée en sortie**
- *Primaire* — icône, `Approve a workflow tool`, et le compte (`4 tools`).
- *Secondaire* — les couples « outil : titre », ≤ 6, en monospace.
- *Tertiaire* — `metadata.tools` : absent du type, et redondant avec les motifs déjà affichés.

**Référence de qualité** — voir la liste des outils, pas seulement leur nombre. `1 tool` pour un lot de un
est correct ; `4 tools` avec quatre lignes lisibles est la bonne forme.

### 2.11 Le joker `*` (et tout domaine inconnu)

**Besoin couvert** — Donner une identité à ce qui n'a pas de domaine nommé : un domaine absent de la
table, ou une permission accordée en bloc. Une carte sans identité se lit comme un défaut de rendu — au
pire moment, puisqu'on est en train d'accorder un droit.

**Présentation visuelle**
- *Position* — même place.
- *Icône* — `shield` (`Shield`, présent). C'est le `FALLBACK` (`permission-identity.ts:49`) : il n'a pas
  à être joli, il doit dire « je ne sais pas lequel, mais c'est une permission ».
- *Couleur* — neutre, strictement.
- *Identité visuelle* — c'est la **seule carte où le nom technique est l'identité** (§1.9). Partout
  ailleurs afficher `request.permission` est interdit ; ici `*` est la seule vérité disponible, et la
  masquer rendrait la demande indéchiffrable. L'exception est étroite : `permission === "*"`, ou nom hors
  table.

**États** — Les trois de la §1.8. La carte doit fonctionner avec n'importe quel couple
`patterns`/`always`, y compris vide (§1.5) : aucune hypothèse de forme.

**Donnée en entrée** — `permission` = `"*"` (le joker du ruleset : `Wildcard.match(request.permission,
rule.permission)`, `permission/index.ts:238`) ou un nom hors table ; `patterns` et `always` quelconques.

**Donnée affichée en sortie**
- *Primaire* — icône, `Permission required`, le nom technique.
- *Secondaire* — les motifs (≤ 6) **tels quels**, sans unité inventée ; `unit: "item"` est le pis-aller
  assumé du `FALLBACK` pour le compte.
- *Tertiaire* — `id`, `sessionID`, et rien d'autre : on ne peut pas qualifier ce qu'on ne connaît pas.

**Référence de qualité** — une carte d'inconnu doit dire qu'elle ne sait pas. `no scope given` quand il
n'y a pas de motif est une information, pas un vide.

## 3. Table récapitulative

L'UI est en anglais ; les libellés ci-dessous sont la **cible**, à substituer à `permission-identity.ts`.
La colonne « nom produit » est celle qu'on écrit dans `icons.tsx` — à ne pas confondre avec le composant
lucide.

| domaine | icône (composant lucide) | nom produit dans `icons.tsx` | libellé proposé (anglais) | donnée primaire |
|---|---|---|---|---|
| `bash` | `Terminal` | `terminal` ✓ | Run a command | la première commande + son compte |
| `read` | `Search` | `search` ✓ | Read a file | le chemin + le compte (`1 path`) |
| `edit` | `Pencil` | `pencil` ✓ | Modify a file | les chemins modifiés |
| `task` | `Bot` | `bot` ✓ | Start a sub-agent | le type de sous-agent |
| `todowrite` | `ListTodo` | `list` ✓ | Update the task list | le libellé seul (joker masqué) |
| `external_directory` | `Folder` | `folder` ✓ | Reach outside the workspace | le glob de répertoire, en entier |
| `doom_loop` | `RefreshCw` | `refresh` ✓ | Repeat an action | le nom de l'outil répété |
| `question` | `MessageCircle` | `message-circle` **à ajouter** | Let the agent ask a question | le libellé (motif à confirmer) |
| `plan_enter` | `ArrowRight` | `arrow-right` **à ajouter** | Switch to plan mode | la direction + le mode |
| `plan_exit` | `ArrowLeft` | `arrow-left` **à ajouter** | Leave plan mode | la direction + le mode |
| `workflow_tool_approval` | `Workflow` | `workflow` ✓ (usage à corriger : `grid`) | Approve a workflow tool | la liste « outil : titre » + le compte |
| `*` (et inconnu) | `Shield` | `shield` ✓ | Permission required | le nom technique |

**Icônes manquantes au registre** : `message-circle`, `arrow-right`, `arrow-left` — les trois composants
lucide existent dans `lucide-solid/dist/cjs/icons`, seul le nom produit manque dans `ui/icons.tsx`.
