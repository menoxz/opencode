# Sorties d'outils — Externe et diagnostic

Cadre : `../IDENTITE-SORTIES-OUTILS.md` §1–4. Quatre états seulement (`pending|running|executed|failed`).

Deux familles que tout oppose : les outils **externes**, qui rapportent le monde (et dont la sortie est
volumineuse par nature), et les outils **internes**, qui rapportent l'état du harnais (et dont la sortie
n'a presque jamais sa place dans le fil).

---

# Partie 1 — Outils visibles

## `webfetch`

**Besoin couvert** — « qu'a dit cette page, et ai-je bien lu la bonne ? » On vérifie une URL avant de
vérifier son contenu.

**Présentation visuelle**
- *Position* : ligne d'étape, à l'endroit de la lecture. Une page lue pour argumenter doit apparaître
  **avant** l'argument qui l'utilise.
- *Icône* : `globe` (famille `fetch|web|browser|http`).
- *Couleur* : neutre.
- *Identité visuelle* : le **domaine** de l'URL, pas l'URL entière — `developer.mozilla.org`, pas
  `https://developer.mozilla.org/en-US/docs/Web/CSS/…?utm_source=…`.

**États** — `queued`, `running` (un `webfetch` peut prendre plusieurs secondes), `executed` (contenu
extrait), `failed` (404, 403, DNS, or HTML illisible). La distinction 404 / 403 est primaire : elle
change le geste suivant.

**Donnée en entrée** — `url`, `format` (`markdown|text|html`), `timeout`, `content_only`. `url`
primaire (tronquée au domaine + chemin court), `format` secondaire (il explique la nature du texte lu).

**Donnée affichée en sortie**
- *Primaire* : domaine, code HTTP, taille approximative, état.
- *Secondaire* : le contenu extrait, tronqué, avec « N caractères masqués » ; le titre de la page.
- *Tertiaire* : le HTML brut quand `format=markdown` (personne ne le relit), les en-têtes HTTP, les
  paramètres de requête de tracking.

**Référence de qualité** — `lu  developer.mozilla.org · 200 · 12 ko`, puis le texte. Une bonne sortie
`webfetch` ne déplie jamais 40 000 caractères au repos : c'est le cas qui casse un fil.

---

## `websearch`

**Besoin couvert** — « quels résultats existent pour cette requête, et lequel est la source ? »

**Présentation visuelle** — icône `search`. Identité : le **nombre de résultats** et le fournisseur
(`metadata.provider`). Position : ligne d'étape, dépliage en liste ordonnée.

**États** — `executed` (résultats), `executed` + message explicite quand il n'y en a aucun
(`No search results found. Please try a different query.` — ce n'est **pas** un échec), `failed`
(fournisseur injoignable, clé absente).

**Donnée en entrée** — `query`, `numResults`, `type`, `livecrawl`. `query` primaire.

**Donnée affichée en sortie**
- *Primaire* : la requête, le nombre de résultats.
- *Secondaire* : titre, domaine et extrait de chaque résultat, dans l'ordre du moteur.
- *Tertiaire* : les scores de pertinence internes, les URL de redirection du fournisseur.

**Référence de qualité** — `recherche  « opencode permission » · 5 résultats`, puis des titres lisibles.
Un résultat sans domaine oblige à cliquer pour savoir d'où il vient : c'est le défaut à éviter.

---

## `mcp-websearch`

Adaptateur de recherche adossé à un serveur MCP. Il ne doit **pas** avoir de rendu propre : il produit
la même forme que `websearch`, et deux rendus pour la même question créeraient deux lectures. Sa seule
particularité à afficher : le **nom du serveur MCP** qui a répondu, en secondaire, parce que la panne
d'un serveur se diagnostique par son nom.

---

## `mcp`

**Besoin couvert** — « quels serveurs MCP sont configurés, lesquels répondent, et que fait celui-ci ? »
Deux usages très différents (état des serveurs, appel d'un outil MCP) qui partagent un seul nom : le
rendu doit les distinguer par leur titre, pas par leur icône.

**Présentation visuelle**
- *Position* : ligne d'étape.
- *Icône* : `puzzle` — **aucune famille existante ne couvre MCP** (`terminal`, `search`, `pencil`,
  `globe`, `bot`, `list`, `shield` n'ont aucun préfixe correspondant). C'est une famille manquante à
  ajouter, pas un cas à laisser en « inconnu ».
- *Couleur* : neutre ; `--danger` si un serveur est en échec.
- *Identité visuelle* : `serveur.outil` (par exemple `formio.create_form`) quand c'est un appel ;
  `MCP · 4 serveurs` quand c'est un état.

**États** — `executed`, `failed` (serveur injoignable, outil inconnu, schéma refusé), et un état
**dégradé** qui existe dans la réalité du harnais : serveur listé mais non connecté. Il doit être visible
comme tel, pas confondu avec un échec d'appel.

**Donnée en entrée** — `action`, `name`, `tool`, `args`. `name` + `tool` primaires pour un appel ;
`action` primaire pour l'état.

**Donnée affichée en sortie**
- *Primaire* : serveur, outil, état, durée.
- *Secondaire* : le résultat de l'outil MCP (texte ou JSON tronqué), le nombre d'outils exposés par un
  serveur.
- *Tertiaire* : la sortie brute du protocole, les identifiants de requête JSON-RPC, la configuration.

**Référence de qualité** — `MCP  formio.create_form · terminé`, et au dépliage la réponse de l'outil. Un
appel MCP affiché comme « mcp » sans nom de serveur ni d'outil est illisible dès qu'on en utilise deux.

---

# Partie 2 — Outils internes

Ces sorties existent dans le registre mais **n'ont pas de ligne d'étape** dans la lecture normale du
fil : elles servent le harnais, pas le récit. La fiche de chacune dit pourquoi, et ce qu'il faudrait
montrer si elles remontaient un jour — parce qu'un jour de diagnostic, elles remontent.

| outil | pourquoi il n'apparaît presque jamais | s'il apparaissait : primaire / secondaire / tertiaire |
|---|---|---|
| `cache` | gestion d'un cache interne, jamais appelée par l'agent en usage normal | chemin du cache / nombre d'entrées purgées / clés |
| `registry` | enregistrement des outils et agents au démarrage | nombre d'outils et d'agents enregistrés / noms / ordre d'enregistrement |
| `schema` | conversion de schémas pour les fournisseurs | format cible / validité / contenu du schéma |
| `json-schema` | utilitaire de validation, appelé en interne | verdict valide/invalide / erreur de validation / arbre du schéma |
| `invalid` | sortie produite quand un appel d'outil est refusé **avant** exécution | le message d'erreur exact (`The arguments provided to the tool are invalid: …`) / l'outil visé / la trace |
| `protocol-dedupe` | déduplication de messages dans le protocole | nombre de doublons retirés / identifiants dédupliqués / contenu |
| `read-ledger` | registre des lectures faites dans la session | nombre de lectures / fichiers déjà lus / chemins |
| `repetition` | détection d'appels répétés | nombre de répétitions détectées / appels concernés / historique |
| `security` | contrôles de sécurité sur les entrées | verdict / règle déclenchée / la charge inspectée |
| `tool` | cadre commun de tous les outils, pas un outil de l'agent | nom de l'outil enveloppé / état / sortie brute |
| `truncate` | troncature des sorties longues | taille avant/après / nombre de lignes masquées / contenu retiré |
| `lean-output-policy` | politique de réduction des sorties d'outils | mode actif (off/on) / ce qui a été coupé / règles |
| `tasks-notification` | notification de fin de tâche de fond, événement plus qu'outil | quel processus a fini, code de sortie / durée / sortie du processus |

**Règle commune à cette partie** : une sortie interne qui apparaît dans le fil est un **signal de
diagnostic**, pas une étape de travail. Elle se rend discrètement (gris, une ligne) et ne doit jamais
prendre la place d'une sortie métier. En revanche, quand elle est en échec, elle garde son message exact :
c'est précisément ce qu'on cherchera.
