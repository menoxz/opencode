# Contenu du flux du harnais — catégories, et affichage décidé

- Date : 2026-11-03
- Méthode : recensement **par le code**, pas par la documentation. Deux commandes, sorties citées.
- Portée : ce que la webui affiche du flux. Ne traite pas de ce qui appartient au rail.

## 1. Recensement — ce que le backend publie réellement

```
rg -U -o 'BusEvent\.define\(\s*"([a-z0-9._-]+)"' -r '$1' packages/opencode/src   # 33 noms
rg -U -o 'SyncEvent\.define\(\{[^}]*?type:\s*"([a-z0-9._-]+)"' -r '$1' …        # 14 noms
⇒ 47 types d'événements distincts
rg -o 'type: Schema\.Literal\("([a-z-]+)"\)' …/session/message-v2.ts
⇒ 14 types de parties : agent, compaction, file, patch, reasoning, resource,
   retry, snapshot, step-finish, step-start, subtask, symbol, text, tool
```

Les 47 événements, groupés par propriétaire :

| Groupe | Événements |
|---|---|
| Session (fil) | `session.created`, `session.updated`, `session.deleted`, `session.status`, `session.idle`, `session.error`, `session.compacted`, `session.diff` |
| Message | `message.updated`, `message.removed`, `message.part.updated`, `message.part.delta`, `message.part.removed` |
| Contrôles de l'agent | `permission.asked`, `permission.replied`, `question.asked`, `question.replied`, `question.rejected` |
| Travail du harnais | `todo.updated`, `command.executed`, `file.edited`, `file.watcher.updated`, `vcs.branch.updated`, `lsp.updated`, `lsp.client.diagnostics`, `mcp.tools.changed`, `mcp.browser.open.failed` |
| Processus | `pty.created`, `pty.updated`, `pty.deleted`, `pty.exited` |
| Infrastructure | `server.connected`, `server.instance.disposed`, `global.disposed`, `installation.updated`, `installation.update-available`, `ide.installed`, `project.updated`, `workspace.status`, `workspace.ready`, `workspace.failed`, `worktree.ready`, `worktree.failed` |
| TUI (autre client) | `tui.command.execute`, `tui.prompt.append`, `tui.session.select`, `tui.toast.show` |

## 2. Catégories — utile à l'utilisateur, ou non

Règle de tri, une seule : **est-ce que ça change une décision de l'utilisateur dans cette
conversation ?** Si la réponse est « non, mais ça explique une mécanique », ce n'est pas utile au
point de prendre une ligne au repos.

### 2.1 Utile, affiché

| Contenu | Pourquoi c'est utile | Où |
|---|---|---|
| `text` (assistant) | la réponse ; le produit du tour | fil, en clair |
| `text` (utilisateur) | ce qui a été demandé ; sans lui, la réponse flotte | fil, fond `--wash-3` |
| `tool` | **ce que le harnais exécute** : la seule chose qui rend un tour long compréhensible | étape, 4 états, **entrée et sortie séparées** |
| `patch` | ce qui a changé dans les fichiers — une décision (relire, annuler) repose dessus | étape, sortie de l'outil d'édition |
| `file` | une pièce jointe envoyée : elle fait partie de la demande | fil, puce de pièce jointe |
| `reasoning` | **replié, jamais au repos** : brouillon du modèle, mais parfois la seule explication d'une impasse | fil, `details` fermé, une ligne |
| `session.status` (busy/retry/idle) | dit si l'agent travaille, et s'il réessaie | en-tête |
| `permission.asked` / `replied` | une décision bloquante, avec sa portée | carte dans le fil |
| `question.asked` / `replied` / `rejected` | une décision bloquante | carte dans le fil |
| `session.error` | un tour a échoué : c'est la seule information qui dit « relance » | dans le fil, ton d'erreur |
| `session.compacted` | le contexte a été résumé : explique une perte apparente de mémoire | une ligne discrète |
| `todo.updated` | l'agent a changé son plan : dit où il en est | ligne de progression repliée |
| `server.connected` / heartbeat | l'abonnement vit ; sans ça un fil muet se lit comme un fil fini | en-tête |

### 2.2 Non utile, ignoré (et pourquoi)

| Contenu | Raison du rejet |
|---|---|
| `step-start`, `step-finish` | comptabilité de découpage : ne change aucune décision, et une ligne par étape suffit déjà |
| `snapshot`, `compaction`, `retry`, `resource`, `symbol`, `agent`, `subtask` (parties) | mécanique interne d'un tour ; `subtask` est déjà lisible comme un appel d'outil |
| `message.removed`, `message.part.removed`, `message.part.delta` **hors texte** | effet technique d'une réécriture ; seul le delta de `text` est un contenu |
| `file.edited`, `file.watcher.updated`, `vcs.branch.updated` | l'outil d'édition **dit déjà** ce qu'il a écrit ; doubler l'information la contredit |
| `lsp.*`, `mcp.tools.changed`, `mcp.browser.open.failed`, `ide.installed` | état d'outillage, pas de conversation |
| `pty.*`, `installation.*`, `workspace.*`, `worktree.*`, `project.updated`, `session.created/deleted/updated/diff` | appartient au rail ou à l'administration |
| `tui.*` | adressé à l'autre client (terminal) ; l'ignorer est la seule façon de ne pas piloter deux interfaces depuis une |
| `global.disposed`, `server.instance.disposed` | fin de vie du processus, pas un contenu |

## 3. Affichage de ce qui est utile

### 3.1 Une étape d'outil : entrée et sortie séparées

**Le défaut à corriger** : la sortie d'un outil était un seul champ `detail` (sortie **ou** erreur),
donc un `edit` et un `bash` se ressemblaient, et l'entrée — ce qu'on a demandé — n'était pas lisible.
Un utilisateur qui veut vérifier un agent a besoin des deux, dans cet ordre :

```
[icône] bash            npm test                    running   12s
   Input   › npm test
   Output  › 42 passed (3.4s)
```

- **Entrée** : une ligne, tronquée, en monospace. La forme brute est inutile : `{command: "npm test"}`
  se lit comme un objet, pas comme un ordre. Un résumé par outil (`command`, `filePath`, `pattern`,
  `url`, `description`) est calculé dans `domain/stream.ts`.
- **Sortie** : repliée, `max-height`, monospace ; **toujours distincte visuellement** de l'entrée
  (entrée = `--wash-2`, sortie = `--bg-2` + filet). C'est la règle qui répond à la demande : deux
  blocs, deux étiquettes, jamais un seul flux de texte.

### 3.2 Icône par famille d'outil

| Famille | Outils | Icône |
|---|---|---|
| shell | `bash`, `shell`, `pty` | `terminal` |
| lecture | `read`, `glob`, `grep`, `list` | `search` |
| écriture | `edit`, `write`, `patch`, `multiedit` | `pencil` |
| réseau | `webfetch`, `websearch` | `globe` |
| délégation | `task`, `subagent` | `bot` |
| plan | `todowrite`, `todoread`, `plan` | `list` |
| interaction | `question`, `permission`, `ask` | `help` |
| défaut | tout le reste | `puzzle` |

### 3.3 Les états, et leur signe

Demandé : trois états. Il y en a **quatre** : `error` existe côté serveur
(`message-v2.ts:467`), et un échec affiché comme un succès est le seul mensonge qui empêche de
décider s'il faut relancer.

| État | Signe | Animation | Mot |
|---|---|---|---|
| `pending` | point creux | aucune | queued |
| `running` | anneau incomplet | rotation 900 ms, **liée à l'état** | running |
| `executed` | point plein | aucune | done |
| `failed` | point barré en `--danger` | aucune | failed |

Rien d'autre ne bouge : la règle « silence au repos » (ADR-013 §1) tient toujours.

### 3.4 Le reste, en une ligne chacun

| Contenu | Rendu |
|---|---|
| `reasoning` | `details` fermé : « Reasoning · N chars », déplié en texte gris |
| `patch` | dans la sortie de l'outil, en monospace ; jamais un second bloc |
| `file` | puce `file-text` + nom, dans le tour utilisateur |
| `session.error` | ligne en `--danger`, sous le tour concerné |
| `session.compacted` | ligne grise « Context compacted » |
| `todo.updated` | ligne grise « N of M steps » dépliable |
| `permission` / `question` | cartes existantes (`PermissionCard`, `QuestionCard`) |
| connexion | `Live` / `Reconnecting…` dans l'en-tête |

## 4. Conséquences pour le code

1. `domain/stream.ts` : `StepPart` gagne `input` (résumé) et `output` (texte), `detail` disparaît ;
   `toPart` lit `state.input` / `state.output` / `state.error` et produit le résumé.
2. `screens/thread/parts/StepLine.tsx` : deux blocs étiquetés, icône de famille, état signé.
3. `screens/thread/model.ts` : `toolIcon()` et la copie (`Input`, `Output`, `Reasoning`).
4. `thread.css` (496 lignes, au-delà du plafond) se coupe : `thread.css` (structure, fil, saisie) et
   `thread-steps.css` (étapes, contrôles, états).
