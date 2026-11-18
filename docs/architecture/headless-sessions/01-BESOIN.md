# 01 — Besoin redéfini : sessions headless, TUI client, hot reload unifié

> Statut : à valider par l'architecture (02) puis par l'agent risques (03).
> Date : 2026-11-18. Portée : `C:\jeanluc\opencode-fork` (opencodev2, binaire 2.4.72 installé).

## 1. Ce que l'utilisateur a demandé, mot pour mot

1. « les sessions tournent en headless »
2. « lorsqu'on démarre le TUI avec la commande `opencodev2`, le TUI se connecte à la session qui s'exécute en background »
3. « hot reload beaucoup plus simple à gérer »

## 2. Décisions prises (réponses fermées, 2026-11-18)

| Question | Décision |
|---|---|
| Portée du headless | **Session partagée + reprise** : le serveur détaché détient toutes les sessions ; `opencodev2` s'y rattache et reprend la session active ; fermer/rouvrir le TUI ne stoppe ni n'interrompt la génération. Comportement du binaire déployé inclus. |
| Cible du hot reload | **Config du harnais** : skills, agents, plugins, instructions, serveurs MCP rechargés sans redémarrage. Le rechargement du code serveur en mode source est hors priorité (il existe déjà, non demandé). |

## 3. Constat vérifié qui définit l'écart (détail et preuves : `00-CONTEXT.md`)

- **Bare `opencodev2` en TTY suit déjà la cible** : `resolveDefaultMode` renvoie `local`, `ensureServer` engendre un `serve` détaché, puis la ligne est réécrite en `attach http://127.0.0.1:4096`. Le TUI est alors un pur client HTTP/SSE.
- **Toute invocation qui porte une option de session ou un dossier retombe sur le mode « worker embarqué »** (`TuiThreadCommand`, `$0`) : le serveur naît *dans* le processus TUI (`worker.ts` appelle `Server.listen`). Conséquences : la session meurt avec le TUI, l'instance n'est pas celle du serveur headless, et c'est précisément le chemin de la reprise (`-c`, `-s`, `--model`, `--agent`, `--prompt`, dossier projet) qui casse.
- **Rien ne reprend la session active par défaut** : sans `-c`/`-s`, le TUI ouvre l'écran d'accueil. `-c` existe mais passe par le mode embarqué cassé.
- **Trois familles de rechargement coexistent** : (a) respawn `bun --watch` de tout le processus en mode source ; (b) un service `HotReload` (`src/hotreload/index.ts`) et des `fs.watch` posés directement dans chaque registre (`skill/index.ts`, `agent/agent.ts`, `mcp/index.ts`) ; (c) le file-watcher du daemon (`@parcel/watcher`) qui, lui, écrit des *tâches* pour l'agent. Le rechargement de config n'a donc pas un seul propriétaire.

## 4. Besoin redéfini (falsifiable)

**B1 — Une seule autorité de session.** Toute exécution d'agent (génération, outils, permissions) se produit dans le processus serveur headless. Aucun processus TUI n'héberge de serveur ni ne détient l'état d'une session.

**B2 — Le TUI est un client, jamais un hôte.** `opencodev2` et toutes ses variantes de session (`-c`, `-s`, `--model`, `--agent`, `--prompt`, dossier projet) produisent le même chemin : garantir un serveur headless joignable, puis s'y attacher. Le mode « worker embarqué » ne doit plus être atteignable par le lancement nominal.

**B3 — Reprise de la session active.** Sans option explicite, `opencodev2` reprend la session active du projet courant, définie comme la session dont la génération tourne, sinon la plus récemment mise à jour. `-s` garde la priorité absolue ; `-c` devient un alias du comportement par défaut. Le choix de la session doit être déterministe et affiché (l'utilisateur voit sur quelle session il est).

**B4 — Survie et rattachement.** Fermer le TUI ne stoppe ni n'interrompt la génération ; rouvrir le TUI rattache l'écran à l'état courant (messages, statut, permissions en attente) sans rejeu ni doublon.

**B5 — Un propriétaire unique du rechargement de config.** Un seul composant observe les fichiers de config du harnais (skills, agents, plugins, instructions, `opencode.json*`, MCP) et invalide les caches correspondants. Les watchers ad hoc des registres et le service `HotReload` ne doivent pas doubler ce rôle.

**B6 — Rechargement observable.** Un rechargement réussi est visible (journal/événement) et ne nécessite ni redémarrage du serveur, ni fermeture du TUI, ni `mcp_reload` manuel pour les cas couverts.

## 5. Critères d'acceptation (chacun rejouable)

| # | Critère | Preuve attendue |
|---|---|---|
| CA1 | `opencodev2` (TTY, aucun argument) n'ouvre aucun serveur dans le processus TUI | arbre de processus : un `serve` détaché, le TUI n'écoute sur aucun port applicatif ; `Server.listen` absent du chemin TUI |
| CA2 | `opencodev2 -c`, `-s <id>`, `--model x/y`, `<dossier>` suivent tous le chemin `attach` | trace de la ligne réécrite en `attach <url>` pour chaque variante, et un seul serveur sur le port |
| CA3 | Une génération lancée depuis le TUI survit à la fermeture du TUI | fermer la fenêtre pendant la génération ; la session atteint son terme côté serveur (statut et messages en base) |
| CA4 | Rouvrir `opencodev2` rattache la session active du projet | aucune génération dupliquée, aucun rejeu de prompt, écran identique à l'état serveur |
| CA5 | Sans `-s`, la session reprise est déterministe (en cours, sinon la plus récente du projet) | deux lancements successifs reprennent la même session ; une session d'un autre projet n'est jamais choisie |
| CA6 | Modifier un `SKILL.md`, un `AGENTS.md`/agent, ou `opencode.json` prend effet sans redémarrer le serveur ni le TUI | effet observé (catalogue de skills, agent listé, config appliquée) avant/après, sans redémarrage |
| CA7 | Il existe un seul point d'observation/invalidation du rechargement de config | inventaire : un propriétaire + ses abonnés ; les watchers concurrents supprimés ou explicitement délégués |
| CA8 | Typecheck + tests ciblés verts, aucune régression sur les suites existantes touchées | commande + exit code + compte pass/fail comparé à la référence connue |

## 6. Non-objectifs

- Rechargement à chaud du **code** serveur en production (mode source `bun --watch` conservé tel quel).
- Refonte visuelle du TUI, du keymap ou des routes hors attachement/reprise.
- Publication npm / release, push, remplacement du binaire global (accord explicite requis, plus tard).
- Nouveaux outils ou agents sans lien avec B1–B6.

## 7. Risques connus à traiter par l'architecture

1. **Double serveur** : `ensureServer` + une variante qui spawn encore ; deux processus sur le même port ou sur deux ports → deux bases d'état.
2. **Course au démarrage** : attacher avant que le serveur écoute (fenêtre de boot) ; verrou de spawn existant à réutiliser.
3. **Reprise ambiguë** : plusieurs sessions actives (sous-agents, sessions d'autres dossiers) ; la règle « en cours sinon plus récente » doit être restreinte au projet courant (routage `x-opencode-directory`).
4. **Permissions en attente** au moment du rattachement : une demande de permission émise sans client doit rester répondable après rattachement, sinon la session se bloque en silence.
5. **Rechargement qui casse une génération en cours** : invalider un cache au milieu d'un tour ne doit pas changer le prompt déjà envoyé.
6. **Windows/pwsh** : EOL, verrou de fichier sur le binaire, `git.exe push`, `taskkill` — voir `docs/HARNESS.md`.
