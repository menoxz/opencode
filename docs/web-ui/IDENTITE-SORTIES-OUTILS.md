# Identité des sorties d'outils — cadre commun

Référentiel de conception : **ce que chaque sortie d'outil montre, à quel niveau, et sous quelle forme**.
Ce fichier porte les règles partagées ; les fiches par domaine sont dans `sorties/`.

## 0. Évaluation de complexité et délégation (demande explicite du 2026-11-07)

| critère | mesure |
|---|---|
| outils au registre | **52** fichiers `packages/opencode/src/tool/*.ts` (hors tests) |
| sorties visibles dans le fil | **~26** (les 26 autres sont internes : registry, cache, truncate, schema…) |
| rubriques par sortie | **6** (besoin, présentation, états, entrée, sortie P/S/T, référence) |
| lignes de code concernées par le rendu | 1 composant (`StepLine.tsx`), 1 table d'icônes (`toolIcon`), 1 bloc CSS `.step*` |

**Complexité : élevée.** Non par la difficulté d'une fiche, mais par le volume et par le risque de
divergence de forme entre 26 fiches rédigées séparément.

**Décision de délégation : oui, 5 sous-agents en parallèle**, un par domaine d'exécution, chacun
écrivant son propre fichier pour qu'aucune écriture ne se croise. Le cadre ci-dessous est le contrat
qu'ils reçoivent ; il ne se délègue pas, sans quoi cinq grammaires visuelles apparaîtraient.

## 1. Le rendu existant — ce dont les fiches héritent

Une sortie d'outil n'est pas une carte : c'est une **ligne d'étape** dans le tour de l'assistant.
`parts/StepLine.tsx` :

```
[signe] [icône] [nom d'outil] [titre] [état] [durée]
  4 px   16 px   technique      verbe    mot     « 1,2 s »
  └─ au repos : une rangée, repliée. Dépliée : un bloc « Input », un bloc « Output ».
```

Contraintes déjà tranchées, qu'aucune fiche ne peut contredire :

- **l'état est un signe, jamais une couleur** — quatre signes (`queued`, `running`, `done`, `failed`),
  parce que l'accent chromatique est réservé à l'erreur (ADR-013 §1) ;
- **la durée est dite** : 40 s et 40 ms ne se lisent pas pareil ;
- **le détail est replié au repos** : une sortie `bash` fait quarante lignes, elle est derrière un clic ;
- **l'icône est celle d'une famille, pas d'un outil** (`model.ts#toolIcon`) : sept familles
  (`terminal`, `search`, `pencil`, `globe`, `bot`, `list`, `shield`) et `puzzle` pour l'inconnu ;
- **entrée et sortie sont deux blocs distincts** : on vérifie d'abord *ce qui a été demandé*, ensuite
  *ce qui a été rendu* (correction du 2026-11-03).

## 2. Grammaire commune — les six rubriques, définies une fois

Chaque fiche répond aux mêmes six questions, dans cet ordre.

### 2.1 Besoin couvert
La question de l'utilisateur à laquelle cette sortie répond, en une phrase. C'est le critère qui
tranche les désaccords ensuite : une donnée qui ne sert aucune de ces questions n'est pas affichée.

### 2.2 Présentation visuelle
- **Position** : où la ligne apparaît dans le tour (à l'endroit de l'exécution, entre le texte qui
  précède et celui qui suit) et ce qu'elle remplace visuellement.
- **Icône** : nom pris dans `ui/icons.tsx` ; si la famille n'existe pas, on le dit plutôt que d'inventer.
- **Couleur** : par défaut neutre (`--text-2`, `--text-3`). Une couleur de domaine n'est admise que si
  elle porte une information *déjà* portée par l'icône — donc jamais. Seule exception : `--danger` sur
  l'échec.
- **Identité visuelle** : ce qui rend la sortie reconnaissable en un dixième de seconde, sans lire.

### 2.3 États
**Quatre états, et quatre seulement** : `pending` · `running` · `executed` · `failed` dans
`domain/stream.ts:14`, rendus `queued` · `running` · `done` · `failed` par
`screens/thread/model.ts:80-85`. Il n'existe **ni** `denied` **ni** `empty` : un refus de permission
arrive en `failed` avec le message du harnais, une sortie vide arrive en `executed` avec le texte de
l'outil (« No files found »). Une fiche qui inventerait ces deux états mentirait sur le code —
constaté le 2026-11-07 en rédigeant `sorties/lecture.md`.

### 2.4 Donnée en entrée
Ce que l'agent a demandé, tel qu'il s'affiche dans le bloc « Input » : les champs réels de l'outil, pas
une reformulation. Si un argument est inutile à la vérification, on le dit.

### 2.5 Donnée affichée en sortie
Trois niveaux, et c'est la rubrique décisive :
- **primaire** — affiché au repos, dans la ligne (titre, compteur, verdict) ;
- **secondaire** — visible au dépliage (contenu, extrait, code retour) ;
- **tertiaire** — jamais affiché, et on dit *pourquoi* (identifiant de session, jeton, chemin absolu,
  bruit de progression).

### 2.6 Référence de qualité
À quoi ressemble une sortie *réussie* sur cet outil, concrètement, et ce qui distingue une bonne sortie
d'une sortie techniquement correcte mais illisible.

## 3. Domaines et fiches

| domaine | outils | fiche |
|---|---|---|
| Lecture et exploration locale | `read` `glob` `grep` `inspect_batch` `lsp` `repo_overview` `repo_clone` `search-index` `external-directory` | `sorties/lecture.md` |
| Écriture et exécution | `write` `edit` `apply_patch` `bash` `shell` `terminal-output` `tasks` `tasks-store` `truncation-dir` | `sorties/ecriture-execution.md` |
| Décision, plan, mémoire | `turn_plan` `planning` `goal-contract` `todo` `todo-output` `question` `jev` `compact` `session-info` `environment` | `sorties/decision.md` |
| Délégation et agents | `task` `subagent` `subagent-summary` `workspace-handoff` `skill` `skill_search` | `sorties/agents.md` |
| Externe et diagnostic | `webfetch` `websearch` `mcp-websearch` `mcp` et les internes (`cache` `registry` `schema` `json-schema` `invalid` `protocol-dedupe` `read-ledger` `repetition` `security` `tool` `truncate` `lean-output-policy` `tasks-notification`) | `sorties/externe-diagnostic.md` |

## 4. Règles transversales (s'appliquent à toutes les fiches)

1. **Une ligne = une exécution.** Vingt `read` successifs ne font pas vingt lignes si l'agent les a
   lancés ensemble : c'est un lot (`inspect_batch`) ou un groupe replié.
2. **Le titre est un verbe et un objet** (« lit `Thread.tsx` », « exécute `bun test` »), jamais le nom
   brut de l'outil seul — le nom technique reste, mais en second.
3. **Ce qui coûte cher à lire ne s'affiche pas au repos** : code source, diff, journal.
4. **L'échec garde son message exact** : pas de résumé, pas de reformulation. C'est la donnée que
   l'utilisateur recopie dans une recherche.
5. **La sortie vide se dit** (« aucun résultat », « 0 fichier ») : une ligne silencieuse se lit comme
   un bug.
6. **Rien d'inventé** : chaque champ cité existe dans `packages/opencode/src/tool/<outil>.ts`. Un champ
   absent du code ne figure pas dans la fiche.
