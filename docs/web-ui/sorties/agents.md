# Sorties d'outils — Délégation et agents

Cadre : `../IDENTITE-SORTIES-OUTILS.md` §1–4. Quatre états seulement (`pending|running|executed|failed`).

Une délégation est le seul cas du fil où **une ligne d'étape contient un autre travail entier**. C'est ce
qui impose sa forme : elle doit dire qui travaille, sur quoi, et où en est ce travail — sans déverser le
transcript de l'enfant dans celui du parent.

---

## `task`

**Besoin couvert** — « quel sous-agent a été lancé, pour quoi faire, et a-t-il fini ? » L'utilisateur
veut savoir si l'agent principal attend quelque chose.

**Présentation visuelle**
- *Position* : ligne d'étape à l'endroit de l'appel. Pendant l'exécution, elle est **la dernière ligne
  vivante** du tour : c'est elle qui explique le silence.
- *Icône* : `bot`.
- *Couleur* : neutre. Un sous-agent qui travaille n'est pas une alerte ; un sous-agent en échec l'est.
- *Identité visuelle* : la **description courte** de la tâche (`title: params.description ?? "… task"`)
  plus le type d'agent. Deux délégations simultanées doivent être distinguables sans lire leur prompt.

**États** — `queued` (dispatché), `running` (l'enfant travaille : l'anneau tourne, il peut tourner
longtemps), `executed` (résultat rendu), `failed` (enfant en erreur, ou tâche annulée). L'état
`running` durable est le cas normal, pas l'exception.

**Donnée en entrée** — `description`, `prompt`, `subagent_type`, `background`, `task_id`, `action`.
`description` primaire (elle sert de titre) ; `subagent_type` secondaire ; `prompt` secondaire au
dépliage ; `task_id` tertiaire (identifiant interne, sauf pour une relance).

**Donnée affichée en sortie**
- *Primaire* : description, type d'agent, état, durée.
- *Secondaire* : le résumé rendu par l'enfant (son dernier message), et la liste de ses fichiers touchés.
- *Tertiaire* : l'identifiant de session enfant, le transcript complet, le paquet de preuves
  (`evidencePacket`) — tout cela sert au diagnostic, pas à la lecture du fil.

**Référence de qualité** — `tâche  fiche sorties agents · général · 2 min 14 s`, et au dépliage le
résumé de l'enfant en quelques lignes. Une délégation qui n'affiche que « task completed » oblige à
ouvrir la session enfant pour savoir ce qui a été fait — c'est-à-dire à perdre le bénéfice de la
délégation.

---

## `subagent`

**Besoin couvert** — « quels sous-agents existent pour cette session, et lequel tourne encore ? »
C'est un **inventaire**, pas une exécution.

**Présentation visuelle** — icône `bot`. Identité : le **nombre** (`title: 0 sub-agents`,
`title: child.title` par enfant) et l'état de chacun, avec le temps écoulé. Position : ligne d'étape,
dépliage en tableau d'une ligne par enfant.

**États** — `executed` (liste rendue), `failed` (session inconnue). Aucun état par enfant ne remonte
comme état de l'appel : le rendu doit le dire, sinon on croit que la liste est en cours de chargement.

**Donnée en entrée** — aucune (énumère les enfants de la session courante).

**Donnée affichée en sortie**
- *Primaire* : nombre d'enfants et, par enfant, description + état.
- *Secondaire* : agent utilisé, temps écoulé, tâche en cours.
- *Tertiaire* : identifiants de session enfants, transcript, arborescence des petits-enfants (le
  harnais ne les liste pas).

**Référence de qualité** — `sous-agents  3 · 1 en cours` puis trois lignes. Quand la liste est vide, la
sortie le dit (`No sub-agents found`) : une ligne vide se lit comme un bug.

---

## `subagent-summary`

Outil de **synthèse de fin d'enfant**, pas d'inventaire : il produit le résumé renvoyé au parent. Il
n'apparaît pas comme ligne d'étape propre — son contenu est ce que `task` affiche en secondaire. Sa
seule exigence de rendu : ne pas être confondu avec un message de l'assistant principal (marque
d'origine obligatoire si un jour il est affiché).

---

## `workspace-handoff`

**Besoin couvert** — « vers quel répertoire la session a-t-elle été transférée, et pourquoi ? »

**Présentation visuelle** — icône `bot` (aucune famille « transfert » n'existe). Identité : le **nom du
répertoire cible** (`title: Handoff → ${path.basename(targetDirectory)}`). Position : ligne d'étape
**repère** — elle marque un changement de contexte, donc de sujet.

**États** — `executed` (transfert effectué), `failed` (chemin inexistant sans `createIfMissing`,
permission).

**Donnée en entrée** — `path`, `reason`, `title`, `instructions`, `agent`, `createIfMissing`. `path` et
`reason` primaires ; `instructions` secondaire ; `agent` secondaire.

**Donnée affichée en sortie**
- *Primaire* : répertoire cible, raison du transfert.
- *Secondaire* : identifiant de la nouvelle session, agent utilisé, instructions de continuation.
- *Tertiaire* : la capsule d'objectif redactée, les secrets retirés, le chemin absolu complet.

**Référence de qualité** — `transfert → integration-atd · hors périmètre du dépôt courant`. Le lecteur
doit comprendre en une ligne pourquoi il ne voit plus le même projet.

---

## `skill`

**Besoin couvert** — « quelle procédure spécialisée vient d'être chargée dans le contexte ? » Ce n'est
pas une action sur le monde : c'est un changement de ce que l'agent sait faire.

**Présentation visuelle** — icône `list` (famille `todo|plan|goal`). Identité : le **nom de la skill**
(`title: Loaded skill: ${info.name}`) et son domaine. Position : ligne d'étape discrète, au moment du
chargement.

**États** — `executed` (chargée), `failed` (skill inconnue, ou contenu illisible).

**Donnée en entrée** — `name`. Primaire : c'est le titre.

**Donnée affichée en sortie**
- *Primaire* : nom de la skill, état.
- *Secondaire* : le début des instructions chargées (pour vérifier qu'on a pris la bonne procédure).
- *Tertiaire* : le corps complet de la skill (il est déjà injecté dans le contexte ; le réafficher
  double le bruit).

**Référence de qualité** — `skill  instruction-compression`, avec au dépliage les deux premières lignes
des instructions. On doit pouvoir dire « ce n'est pas la skill que je voulais » sans rouvrir de fichier.

---

## `skill_search`

**Besoin couvert** — « la recherche de skills a-t-elle trouvé quelque chose, et quoi ? » C'est le
**classement**, pas la liste complète, qui intéresse.

**Présentation visuelle** — icône `search`. Identité : le **ratio** (`title: skill_search: 3/197 matched`)
— il dit d'un coup d'œil si la requête est trop large ou trop étroite. Position : ligne d'étape.

**États** — `executed` (résultats, y compris zéro), `failed` (index indisponible).

**Donnée en entrée** — `query`, `limit`. `query` primaire (c'est la question posée).

**Donnée affichée en sortie**
- *Primaire* : la requête, le ratio trouvé/total.
- *Secondaire* : les noms classés dans l'ordre, avec leur score si le serveur le donne.
- *Tertiaire* : le contenu des skills trouvées, le total du catalogue quand il dépasse la fenêtre.

**Référence de qualité** — `skills  3/197 · instruction-compression, fork-tests, fork-release-npm`. Un
résultat de recherche sans ordre visible est inutilisable : le premier doit être évidemment le premier.
