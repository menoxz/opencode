# Sorties d'outils — Décision, plan, mémoire

Cadre : `../IDENTITE-SORTIES-OUTILS.md` §1–4. Quatre états seulement (`pending|running|executed|failed`).

Ces sorties ne disent pas « ce qui a été exécuté » mais **ce que l'agent a décidé, promis ou retenu**.
C'est une différence de nature, et elle impose une différence de rendu : une ligne d'étape ordinaire
raconte un fait passé ; ici, la sortie engage la suite.

---

## `turn_plan`

**Besoin couvert** — « qu'est-ce que l'agent s'engage à livrer dans ce tour, et à quoi le vérifiera-t-il ? »
C'est le contrat d'un tour, posé avant l'action.

**Présentation visuelle**
- *Position* : **en tête du tour**, pas au milieu — un engagement déclaré après coup n'en est pas un.
  Le fil le place déjà dans les étapes ; la fiche demande qu'il soit la première si elle existe.
- *Icône* : `list`.
- *Couleur* : neutre. Un plan n'est ni un succès ni une alerte.
- *Identité visuelle* : deux lignes maximum — l'intention, puis le critère d'observation. On doit
  pouvoir juger la fin du tour en relisant ces deux lignes.

**États** — `executed` quand le plan est posé ; le cas « inchangé » existe réellement
(`title: turn_plan unchanged: already in force`, `metadata.declared = false`) et doit être rendu comme
un état **sans bruit** : une ligne grise, pas une nouvelle étape fausse.

**Donnée en entrée** — `intent`, `expect`, `actions[]`, `on_fail`, `stop_if`. `intent` et `expect` sont
primaires ; `actions` secondaire ; `on_fail`/`stop_if` tertiaire (ils ne servent que si le plan dérape).

**Donnée affichée en sortie**
- *Primaire* : l'intention, le critère d'observation.
- *Secondaire* : la liste des cibles touchées, le repli prévu.
- *Tertiaire* : l'identifiant du plan, la marque `declared`, le numéro de révision.

**Référence de qualité** — `plan  livre la fiche · preuve : fichier écrit`, et un verdict lisible en fin
de tour. Un plan dont le critère ne contient aucun littéral vérifiable est un plan raté, et le rendu ne
doit pas le flatter.

---

## `planning`

**Besoin couvert** — « la mission se découpe-t-elle en étapes parallélisables, et dans quel ordre ? »
Sert aux missions larges, pas aux tâches d'une ligne.

**Présentation visuelle** — icône `list`. Identité : **nombre d'étapes et nombre de groupes parallèles**
(`metadata: { steps, groups }`). Position : ligne d'étape, mais son dépliage est un graphe, pas un
journal : chaque groupe parallèle est une rangée.

**États** — `executed` (plan valide), `failed` (cycle, dépendance manquante, identifiant dupliqué — les
trois erreurs que le validateur refuse).

**Donnée en entrée** — `goal`, `complexity`, `steps[]` (id, description, agent, prompt, depends).
Secondaire ; au repos, seul le but tronqué et les compteurs comptent.

**Donnée affichée en sortie**
- *Primaire* : nombre d'étapes, nombre de groupes, complexité.
- *Secondaire* : les groupes parallèles rendus en rangées (`parallelGroups`), les dépendances.
- *Tertiaire* : les prompts complets de chaque étape (ils sont destinés aux sous-agents, pas au lecteur).

**Référence de qualité** — `plan  6 étapes · 3 groupes · modéré`, puis trois rangées lisibles. Un plan
affiché en JSON brut oblige à le recomposer mentalement — c'est exactement ce qu'un rendu doit éviter.

---

## `goal-contract`

**Besoin couvert** — « quel est l'objectif en cours, quels sont ses critères de done, et qu'est-ce qui
est hors périmètre ? » C'est l'état durable d'une tâche, pas un événement.

**Présentation visuelle** — icône `shield` (famille `question|permission|ask|confirm` — la plus proche
existante). Identité : l'**action** (`title: Contract ${action}` : créé, modifié, complété, bloqué).
Position : à l'endroit de l'appel, mais son contenu se lit comme un panneau : objectif, done, hors
périmètre.

**États** — `executed` (contrat posé/modifié), `failed` (complétion refusée faute de preuve — cas réel
et important), plus l'état métier porté par la sortie : `completed`, `blocked`, `open`.

**Donnée en entrée** — `objective`, `dod[]`, `outOfScope[]`, `evidence[]`, `summary`, `outcome`.
Les trois premiers sont primaires au dépliage ; `evidence` secondaire ; le reste tertiaire.

**Donnée affichée en sortie**
- *Primaire* : l'action et l'objectif, en une ligne.
- *Secondaire* : les critères de done avec, pour chacun, la preuve qui le couvre (ou son absence).
- *Tertiaire* : le JSON complet du contrat.

**Référence de qualité** — `contrat  créé · 4 critères`, et au dépliage une ligne par critère avec sa
preuve. La valeur d'un contrat est de rendre visible **ce qui n'est pas prouvé** ; un rendu qui masque
les critères non couverts annule l'outil.

---

## `todo`

**Besoin couvert** — « où en est la liste de travail, et qu'est-ce qui a changé depuis la dernière fois ? »

**Présentation visuelle** — icône `list`. Identité : le **delta**, pas l'inventaire complet
(`renderTodoDelta`). Position : ligne d'étape ; le dépliage montre l'état courant, pas l'historique.

**États** — `executed` (lecture ou écriture de liste). Une liste vide n'est pas un échec : c'est
`0 active todos`, qui est une information.

**Donnée en entrée** — `todos[]` (content, status, priority), `revision`, `updates[]`, `action`.
Secondaire : au repos, seuls les compteurs comptent.

**Donnée affichée en sortie**
- *Primaire* : nombre d'éléments actifs, et ce qui a changé (ajouté / terminé / annulé).
- *Secondaire* : la liste avec statut et priorité.
- *Tertiaire* : la révision interne, les identifiants positionnels (`t0`, `t1`), les suggestions de
  skills.

**Référence de qualité** — `todos  3 actifs · 1 terminé`, puis les lignes dans l'ordre de travail. Le
piège est d'afficher deux fois la même liste à deux tours : c'est du bruit, pas une étape.

---

## `todo-output`

Module de **rendu** du précédent (`renderTodoSnapshot`, `renderTodoDelta`), pas un outil exposé : il ne
produit pas de ligne d'étape. Sa seule exigence est la forme : trois états lisibles (`pending`,
`in_progress`, `completed`), un seul `in_progress` à la fois, et l'ordre préservé du plan.

---

## `question`

**Besoin couvert** — « qu'est-ce qui a été demandé à l'utilisateur, et qu'a-t-il répondu ? »

**Présentation visuelle** — icône `shield`. Identité : la question elle-même, et le fait qu'elle attend
une réponse — une `question` en attente **arrête le tour**, elle ne peut pas ressembler à une ligne
inerte. Position : à l'endroit de l'appel, avec la réponse rattachée juste en dessous.

**États** — `running` pendant l'attente (état réel et durable), `executed` après réponse, `failed` si
l'utilisateur n'a pas répondu ou si l'appel est rejeté.

**Donnée en entrée** — `questions[]` (question, header, options, multiple). Primaire : la question et
les options ; les en-têtes sont secondaires.

**Donnée affichée en sortie**
- *Primaire* : la question, puis les réponses choisies.
- *Secondaire* : les options proposées et celles qui n'ont pas été retenues.
- *Tertiaire* : le préfixe de réponse (`User has answered your questions:`) — c'est une formule
  destinée au modèle, pas à l'utilisateur.

**Référence de qualité** — question lisible seule, sans son contexte technique, et réponse mise en
évidence sans reformulation. Un `question` en échec doit montrer le **message exact** du refus.

---

## `jev`

**Besoin couvert** — « le modèle de décision a-t-il répondu, avec quelle confiance, et sur quels faits ? »

**Présentation visuelle** — icône `bot` (famille `task|subagent|agent|delegate` — la plus proche). Identité :
le **niveau de confiance** et le type de réponse (`noul`, `choice`, `score`). Position : ligne d'étape,
dépliage court.

**États** — `executed` (réponse), `failed` (indisponible : `title: Jev decision unavailable`,
`metadata.error._tag`). L'indisponibilité est fréquente (clé absente) et doit se lire comme un **repli**,
pas comme une panne du fil.

**Donnée en entrée** — `state`, `questions{type, instructions, criteria}`. Secondaire, sauf `instructions`
qui est primaire (c'est la question posée).

**Donnée affichée en sortie**
- *Primaire* : la question, la réponse choisie, la probabilité.
- *Secondaire* : les options et leurs probabilités respectives.
- *Tertiaire* : l'état complet fourni au modèle, le nom du modèle interrogé.

**Référence de qualité** — `jev  choice · 0,87` puis la réponse en clair. Un rendu qui montre « Jev »
sans la réponse n'apprend rien.

---

## `compact`

**Besoin couvert** — « le contexte a-t-il été compacté, et qu'a-t-on décidé de garder ? » Un événement
rare mais qui change ce que l'agent sait encore.

**Présentation visuelle** — icône `puzzle` aujourd'hui (aucune famille ne le couvre : ni `terminal`,
ni `search`, ni `pencil`, ni `globe`, ni `bot`, ni `list`, ni `shield`). Identité : le déclencheur et
la version. Position : ligne d'étape **repère**, qui coupe le fil en deux.

**États** — `executed` (compaction faite), `failed` (impossible : contexte déjà minimal).

**Donnée en entrée** — `focus`, `mustKeep[]`, `reason`, `compact`. Secondaire.

**Donnée affichée en sortie**
- *Primaire* : « contexte compacté », et le déclencheur (`metadata.triggered`).
- *Secondaire* : ce qui a été gardé en priorité (`mustKeep`).
- *Tertiaire* : le résumé produit intégralement (il est réinjecté, pas relu), la version interne.

**Référence de qualité** — une ligne qui se voit sans dominer : `contexte compacté · 40 % de la fenêtre`.
Au-delà de deux lignes au repos, l'événement prend la place du travail.

---

## `session-info`

**Besoin couvert** — « où en est cette session : modèle, contexte consommé, coût, version ? »

**Présentation visuelle** — icône `search` (famille `read|grep|glob|list|find|search`). Identité :
une **jauge de contexte** (pourcentage) plus que le détail des compteurs. Position : ligne d'étape, mais
sa sortie est une **table**, pas un texte.

**États** — `executed` seulement. Un échec de `session-info` signifie session introuvable.

**Donnée en entrée** — aucune (outil sans paramètre).

**Donnée affichée en sortie**
- *Primaire* : modèle, pourcentage de contexte utilisé, coût cumulé.
- *Secondaire* : tokens par catégorie, durée, PID, mémoire, sous-agents ouverts.
- *Tertiaire* : chemins de la base, identifiants de processus, réglages de compaction internes.

**Référence de qualité** — `contexte  62 % · 124 k / 200 k`, le reste derrière un clic. C'est un
instrument de bord, pas un rapport.

---

## `environment`

**Besoin couvert** — « qu'a observé l'agent, et les observations antérieures tiennent-elles encore ? »
Ledger d'observations pour le computer-use.

**Présentation visuelle** — icône `puzzle` (aucune famille existante). Identité : l'**action**
(`state`, `observe`, `anchor`, `expect`, `recipes`) et, pour `anchor`, si l'observation est encore
valide. Position : ligne d'étape.

**États** — `executed` (observation enregistrée, ancre vérifiée), `failed` (argument manquant :
`title: environment observe needs a summary` — cas réel, la sortie est un message d'aide).

**Donnée en entrée** — `action`, `summary`, `scope`, `truth`, `detail`, `id`, `tool`.
`summary` et `truth` primaires pour `observe` ; `id` primaire pour `anchor`.

**Donnée affichée en sortie**
- *Primaire* : l'action et son verdict (`à jour` / `périmé` / `inconnu`).
- *Secondaire* : le résumé de l'observation, sa portée, sa certitude.
- *Tertiaire* : le ledger complet, les recettes enregistrées, les identifiants de révision.

**Référence de qualité** — `observation enregistrée · portée : onglet formio · observé`, et pour un
`anchor` : `courante` ou `remplacée par obs-38`. La valeur de cet outil est de dire quand une
observation **n'est plus vraie** ; le rendu doit rendre ce verdict évident.
