# Changelog

Toutes les modifications notables de ce projet sont documentées dans ce fichier.

Le format est basé sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/),
et ce projet adhère au [Semantic Versioning](https://semver.org/lang/fr/).

## [Non publié] - 2026-11-26

### Added — messagerie entre agents (norme ACM/1)
- **`message`** : un agent adresse un acte FIPA (`request`, `query`, `propose`, `inform`, `agree`, `refuse`, `cancel`, `failure`, `not-understood`) à son parent, ses enfants, une session connue ou un groupe. `request`/`query`/`propose`/`cancel` atteignent un agent **actif au pas suivant** (steer, sans ouvrir de tour) et **réveillent** un agent au repos ; `inform` & co. sont déposés et lus au prochain tour — jamais un réveil.
- **`message_read`** : relire sa boîte, avec `since` pour rattraper un groupe après une période d'inactivité.
- **Groupes** : `group_create` (membres = enfants directs par défaut), `group_add`, `group_remove`, `group_list` ; diffusion à tous les membres sauf l'émetteur, ou unicast à un membre.
- **Garde-fous** : `hoplimit` décrémenté à chaque réponse (une conversation s'arrête au lieu de boucler), 20 messages/minute par émetteur, 200 par conversation, 64 Kio en ligne (au-delà : partie `file`), expiration par `replyby`, déduplication sur (`source`, `id`).
- **Activation** : `OPENCODE_EXPERIMENTAL_AGENT_MESSAGING=true` (off par défaut, non activable par `OPENCODE_EXPERIMENTAL`). Norme et plan : `docs/agent-messaging.md` ; décision : `D-0038`.

### Added — `opencodev2 ps` : voir les serveurs, les verrous et le démon
- **`ps`** (alias `status`) est en **lecture seule** : ports 4096/4097, `--port`, `OPENCODE_SERVER_URL` et tout port découvert par un verrou `server.<port>.spawn.lock` ; état `served`/`booting`/`foreign`/`free`, canal (installé/source), version, PID, image, verrou (avec `stale`), démon. Table sur stdout, `--json` stable. Un programme étranger est nommé, jamais classé opencodev2, et rien n'est arrêté.
- Motif mesuré : trois processus `opencodev2`/`bun` vivants, aucun moyen de dire lequel détenait quoi ; le serveur 4096 était l'orphelin voulu d'une TUI fermée, avec un verrou nommant un PID mort.

### Changed — le CLI s'attache au serveur, `web` le réutilise, la WebUI vient des sources
- **`run`/`cli`** : sans `--attach`, le CLI **s'attache au serveur local s'il répond** (`/global/health`, sonde bornée à 400 ms, mémoïsée) ; `--no-attach` ou `OPENCODE_NO_AUTO_ATTACH=1` restaure le serveur embarqué. La décision est prise **avant** le bootstrap d'instance (`effect-cmd.ts` accepte une fonction d'instance asynchrone). Mesuré : 0 bootstrap d'instance en attache, 1 avec `--no-attach`.
- **`web`** : en boucle locale, réutilise/engendre le serveur détaché puis ouvre le navigateur et **rend la main** — plus de processus supplémentaire. `--no-open` (négation de `open`) pour les scripts. En mode source, le port par défaut suit le canal (4097), plus 4096.
- **WebUI en mode source** : si `packages/webui/dist/index.html` existe, le serveur sert ce bundle au lieu de proxier `app.opencode.ai`. `OPENCODE_WEB_UI_DIR` reste prioritaire ; le bundle embarqué du binaire n'est pas touché.

### Fixed — le binaire ne s'annonce plus « Bun » sous Windows
- `compile.windows` reçoit `ProductName=opencodev2`, `FileDescription=opencodev2 - AI-powered development tool`, `CompanyName=Lux Tech`, `FileVersion=2.4.75.0` et l'icône versionnée de l'application de bureau. Avant : `ProductName=Bun`, `CompanyName=Oven`, `FileVersion=1.4.2` — d'où l'affichage « Bun » dans le Gestionnaire des tâches pour `opencodev2.exe`.

### Mesuré (2026-11-26)
- `opencodev2-dev ps` : 4096 `served/installed/2.4.75/16412` (verrou `14348 (stale)`), 4097 `served/source/local/18336`, démon `stopped pid 19432 (stale)`.
- `opencodev2-dev web --port 4097 --no-open` : exit 0 en 5,1 s, compte de processus inchangé (3).
- Serveur source isolé (port 4111) : `GET /` → 1 128 o, titre `opencodev2`, `lang="fr"`, assets locaux (avant : HTML/asset `index-BcdZTERJ.js` d'`app.opencode.ai`).
- Build `--single` : exit 0, smoke test 2.4.75, `VersionInfo` ci-dessus, icône 32×32 identique au pixel à l'asset desktop.
- `bun test` des 4 nouveaux fichiers + tests CLI adjacents : 56–58 pass, 0 fail. Suite CLI complète : 674 pass / 10 fail, les 10 échecs étant **reproduits sur HEAD** (`git stash`) — fixtures Windows `EBUSY`, pas une régression. Snapshots d'aide régénérés (`ps`, `web --open`, `run --attach`) et verts.
- **Fixtures CLI : plus d'arbres `bun --watch` orphelins.** `killTree` (taskkill `/T` sur Windows) remplace le kill du seul fils direct : en mode source `serve` se relance sous `bun --watch`, et une exécution de la suite laissait six arbres `serve --port 0` tenir six ports (mesuré). Résultat : `serve` 2/2 (0/2 avant), `acp` 2/2 (0/2), `acp-next` 7/7 ; plus aucun orphelin après les tests.
- `typecheck` : aucune erreur introduite ; une erreur **préexistante** demeure (`test/session/injection-format.test.ts`, module `webui/src/injections` absent). `oxlint` : 0 erreur, 0 avertissement sur le code neuf.

## [Non publié] - 2026-11-19

### Added — pipeline de sous-agents séquencé (`task(steps, after)`)
- **`task`** accepte `steps=[{id, subagent_type, prompt, after?, access?}]` : plusieurs sous-agents dans un seul appel, vagues topologiques, dépendants sautés sur échec, rapport `<pipeline>` avec l'état et la session de chaque étape. Un enchaînement connu (audit → correctif → vérification) ne coûte plus N tours.
- **Sûreté** : une vague n'est parallèle que si **toutes** ses étapes déclarent `access:"read"` ; le défaut `write` occupe seul sa vague, donc aucune écriture concurrente — pas besoin des verrous de chemins qui gardent le DAG parallèle éteint.
- **Activation** : `OPENCODE_EXPERIMENTAL_TASK_PIPELINE=true` (défaut off, non activable par `OPENCODE_EXPERIMENTAL=true`). Flag éteint ⇒ erreur explicite, jamais un no-op.
- **Doctrine** : `task_id` réservé au même artefact ; un rôle récurrent sur un artefact différent passe par `docs/REVIEWS.md`, pas par la transcription.

### Fixed — la base ne grossit plus sans borne, et on peut enfin la mesurer
- **`opencode db census`** (lecture seule, rien n'est supprimé) : mesure ce qu'une fenêtre de rétention couvrirait — parts `tool` par type, lignes `session_message`, payload `$.summary`, tables de réparation `*_newer_backup`, stockage JSON déjà migré. Un message de log renvoyait déjà vers `opencode db census` alors que la commande n'existait pas.
- **`opencode db cleanup`** (dry-run par défaut) : retire le stockage JSON pré-SQLite et les tables `*_newer_backup` ; sur demande (`--summaries-older-than`, `--session-messages-older-than`) le payload `$.summary` des messages anciens et le journal v2 ; `--apply` puis `--vacuum` rendent l'espace au disque.
- **Rétention v2** : `OPENCODE_SESSION_MESSAGE_RETENTION_DAYS` purge le journal `session_message` — le transcript v1 (`message`/`part`) reste intact. La duplication v1/v2 mesurée (2,3 Go) décroît donc avec la fenêtre choisie au lieu de croître indéfiniment ; rien n'est supprimé sans la variable.
- **Plafond `message.summary`** : `Session.updateMessage` fait passer tout message par `leanSummary` avant persistance, donc plus aucun appelant ne peut stocker un patch complet dans une ligne de message (mesuré : jusqu'à 34,8 Mo pour une seule ligne).

### Mesuré (2026-11-19, base réelle) — `opencode.db` 5 077,6 Mo → 2 512,2 Mo
- Drop de la table de réparation `session_message_newer_backup` (**880 Mo**, 53 962 lignes identiques à `session_message`) ; purge des parts `tool` > 30 j (99 959 parts) et du payload `summary` > 30 j (**883 Mo** sur 3 424 messages) ; `VACUUM` en 328 s. `quick_check` et `integrity_check` : `ok`.
- Stockage JSON mort supprimé : **1 016 Mo** (24 183 fichiers, dernière écriture 2026-03-09) plus `snapshot/` 349 Mo.

## [v2.4.67] - 2026-11-18

### Changed — fenêtrage proportionnel à la vue (suite de 2.4.66)
- **Le budget de parts montées suit la hauteur du terminal** (6 parts par ligne visible, plancher 240) au lieu d'un 600 fixe : monter des composants que l'écran ne peut pas afficher ne sert à rien. Clic sur l'en-tête pour élargir de 300 parts.
- **Re-parse du markdown adaptatif** : la période de rafraîchissement d'un bloc en stream passe de 100 ms à 150 ms au-delà de 4 000 caractères, 250 ms au-delà de 12 000. Le coût d'un re-parse suit la longueur du texte, pas le delta ; la fin du stream applique toujours le texte complet immédiatement.

### Constat de mesure (2.4.66)
- TUI pendant un stream : **134 % CPU avant fenêtrage → 36 % avec fenêtrage** ; serveur à 0 % (le rame restant est purement client).
- `viewportCulling` est **déjà actif par défaut** dans opentui (vérifié dans `ScrollBox` : `viewportCulling = true`) : la peinture des enfants hors viewport était déjà coupée, le coût venait du montage/layout des composants — d'où l'approche par budget de parts plutôt qu'une virtualisation à hauteurs estimées (qui aurait introduit des sauts de scroll).
## [v2.4.66] - 2026-11-18

### Fixed — TUI à plus d'un cœur pendant un stream
- **Fenêtrage du fil de session.** Mesure sur la session foires (2 267 parts / 95 messages) : la TUI consommait **134 % CPU** en continu (deux threads actifs) pendant que la session travaillait ; elle montait tous les messages, donc tous les composants, et chaque frame (deltas SSE ~1,6/s + animations de spinners ~12,5 fps) parcourait cet arbre entier.
- Seuls les **derniers messages** sont montés, à hauteur d'un budget de **600 parts** (élargi par paliers de 400). Une ligne d'en-tête `… N message(s) plus anciens masqués — cliquer pour les afficher` permet de charger la suite ; l'historique reste chargé côté client, rien n'est perdu, seulement non monté. Attendus : ~4× moins de composants pour la session mesurée.

### À savoir
- Immédiatement, sans redémarrage : la palette de commandes propose **« Disable animations »** (`animations_enabled`) — les spinners passent en glyphe statique et suppriment ~12,5 rendus/seconde.
## [v2.4.65] - 2026-11-17

### Changed — ouverture de session dans la TUI
- **Payload « liste » (`lean=true`) pour `GET /session/:id/message`.** Mesure sur la session « Portage GO du service foires internationales » : 5,9 Mo / 2 267 parts, dont 1 781 Ko de `state.metadata` (snapshots/diffs) invisibles à l'affichage. La projection retire ces métadonnées (objet vide, schéma oblige), coupe les sorties d'outil à 8 Ko, les entrées à 2 Ko, le raisonnement à 2 Ko, le texte assistant à 32 Ko et les patchs à 4 Ko, avec marqueur explicite. Résultat mesuré : **6 031 Ko → 3 513 Ko** et **1 150 ms → 435 ms** côté serveur. La TUI demande `lean: true` ; la donnée complète reste disponible sans ce drapeau.
- La session débloquée la veille reste servie par le plafond de diff (`/session/:id/diff` : 34,8 Mo → 662 Ko).

### Fixed — premier prompt après démarrage
- **Connexion des serveurs MCP en parallèle** (was: boucle séquentielle). Mesure à froid : mcp-terminal 2 572 ms, agent-tools 3 216, computer-use 4 113, browse 4 535, secret-vault 7 840, llm-memory-tool 8 603 — soit **8,6 s de poignées de main cumulées** avant le premier appel LLM. Désormais les six `create` partent ensemble : **reload complet 4,1 s**, borné par le serveur le plus lent (browse 4 083 ms). Les connexions sont lancées en parallèle, puis publiées séquentiellement dans l'état partagé.

### Mesure de l'assemblage (probe instrumenté, instance fraîche)
`toolResolution` 8 991 ms (MCP, à froid), `handleProcess` 7 482 ms (appel modèle), `skills` 113 ms, `daemon` 169 ms, `instructions` 16 284 octets / 0 ms, conversion messages 3 ms ; total du step 18 993 ms. Le reste du délai perçu est le TTFT du fournisseur.

### Mesure
- `test/session/lean-diff.test.ts` : **6 pass / 0 fail** (dont `leanParts`).
- Typecheck : exit 2 avec uniquement les 2 erreurs préexistantes.
- Build 2.4.65 : smoke test OK.
## [v2.4.64] - 2026-11-17

### Fixed
- **Indice de troncature corrigé** : le marqueur disait `relancer avec full=1`, or la querybooléenne n'accepte que `full=true` (vérifié : `full=1` → HTTP 400). Contrôle positif sur le blob réel de 34 Mo : réponse par défaut **662 Ko** avec marqueur, `?full=true` **34 805 Ko**. Correctif cosmétique, aucune logique modifiée.
## [v2.4.63] - 2026-11-17

### Fixed — une session ne chargeait plus dans la TUI
- **Le diff de session est plafonné à la lecture.** Mesure sur la session « Portage GO du service foires internationales » : `GET /session/<id>/diff` servait **34,8 Mo** (753 fichiers, patchs complets, blob `storage/session_diff/*.json` de 34 Mo) à **chaque ouverture** ; la TUI le parsait et gonflait à **1,5 Go** avant de vider l'écran, sans possibilité d'envoyer un prompt. Le patch est désormais coupé sur une frontière de ligne (8 Ko par fichier, 512 Ko au total), avec un marqueur explicite `... [diff tronqué : N octets omis, relancer avec full=1 …]` ; `?full=1` rend l'intégralité pour un export. Un blob démesuré peut toujours être régénéré, il ne part plus au client.
- Les compteurs (`additions`/`deletions`/`status`/`file`) restent intacts : la ligne de résumé de la TUI et le comptage de fichiers sont inchangés.

### Unblock immédiat (données)
- Blob `storage/session_diff/ses_e16eae3bdffe87raXkE8IS3rj1.json` (34 Mo) mis en quarantaine (`*.quarantine-2026-11-17`) : l'endpoint répond en **49 ms / 0 Ko** au lieu de 368 ms / 34,8 Mo. Donnée dérivée, réversible.

### Mesure
- `test/session/lean-diff.test.ts` : **5 pass / 0 fail** (dont « caps per-file and total patch volume »).

## [v2.4.62] - 2026-11-17

### Fixed — fuites de processus mesurées sur une instance de 9 h
- **Les shells résidents sont recyclés.** Un shell est gardé par session (`tool/shell/session.ts`) pour éviter un spawn par commande, mais **rien ne le refermait** : mesure du 2026-11-17, **35 `pwsh` accumulés (827 Mo, jusqu'à 9 h d'âge)** sous un serveur de 9 h. Après **10 min sans commande**, le shell est refermé (timer détaché qui s'annule si une autre commande l'a réutilisé) ; la commande suivante en respawn un. Les 31 shells de plus de 2 h ont été arrêtés : 500 Mo rendus.
- **Les serveurs MCP stdio ne survivent plus à leur harnais.** Sous Windows, les enfants vivaient après la mort du parent (mesure : deux enfants orphelins d'un serveur mort). Les PID sont mémorisés à la connexion et `taskkill /T` est exécuté à la sortie du processus — même garde-fou que pour les shells.

### Analyse de latence (mesurée, instance 2.4.61)
- CPU : serve **59 %**, TUI **47 %**, pyright LSP **31 %** d'un cœur (~1,4 cœur saturé).
- Latences à chaud : health 13-45 ms, config 147 ms, sessions 112 ms, MCP 34 ms ; **chargement d'historique 658 ms pour 4,7 Mo / 1671 parts** (pire session du dossier : 6652 parts / 18 Mo).
- Stream : 37 `message.part.delta` + 10 `message.part.updated` en 10 s → re-render TUI continu.
- Serveurs MCP eux-mêmes : 3-5 s de CPU, inactifs — **pas** la cause ; browse n'utilise que 0-1 s.
- `pyright` désactivé par configuration (`lsp.pyright.disabled`) : renderait 31 % d'un cœur sur un projet sans Python.

## [v2.4.61] - 2026-11-17

### Removed
- **Le chien de garde « 5 minutes avant provider » est supprimé** (`session/stall-watch.ts`, son test, et l'armement dans la boucle). Sa justification ne tenait pas : il se déclenchait sur des sessions qui attendaient simplement leurs sous-agents, appelait `SessionRunState.cancel` sur le parent — donc la cascade arrêtait **tous** les sous-agents en plein travail — et faisait passer le parent en « interrompu » sans aucune action de l'opérateur. Mesuré le 2026-11-17, trois sessions : `WARN step stalled before provider; releasing session` puis arrêt de l'arbre entier.

### Changed
- **Un tour ne se ferme plus sous les pieds de ses sous-agents.** Quand la réponse se termine (`result === "stop"`) et qu'il reste des sous-agents d'arrière-plan en cours, le run ne se ferme pas : il attend (vérification toutes les 2 s, sans aucun appel modèle), puis repart pour traiter leurs rapports. Le parent ne repasse donc plus `idle`/interrompu pendant que l'arbre travaille, et rien ne le coupe puisque le chien de garde a disparu.
- Conservé : la cascade sur un **arrêt explicite** (exigence de l'opérateur), la cause nommée dans les rapports d'annulation, et la fenêtre de 10 s qui empêche ces rapports de réarmer un run pendant l'arrêt (fini les messages fantômes « Aborted »).

### Mesure
- `bun typecheck` : exit 2 avec uniquement les 2 erreurs préexistantes hors périmètre.
- `test/tool/task.test.ts` + `cancel-cause` + `message-v2` + `test/guard/` : **172 pass / 0 fail**.
- Base propre (HEAD) : `prompt.test.ts` **5 fail**, `overflow.test.ts` **6 fail**, `llm-native-recorded` **2 fail** — échecs **préexistants**, vérifiés par `git stash` avant/après.

## [v2.4.60] - 2026-11-17

### Fixed
- **Une part `ignored` de message assistant ne part plus au modèle.** La conversion `toModelMessages` filtrait `ignored` côté **utilisateur** (`!part.ignored`) mais **pas côté assistant** : toute part `ignored` y était rejouée. La trace des gardes, déplacée sur le message assistant en 2.4.58 avec `synthetic: true, ignored: true` et `metadata: { injection, firings }`, partait donc au modèle avec ses métadonnées en `providerMetadata` — et la passerelle opencode-go rejetait la requête : **« Invalid prompt: The messages do not match the ModelMessage[] schema »**. Mesure du 2026-11-17 : 6 sessions cassées à 10:10-10:12, à la seconde où une part de garde assistant entrait dans leur historique. La règle est maintenant symétrique : une part `ignored` est une trace d'affichage, jamais du contexte.

### Mesure
- `bun typecheck` : exit 2 avec uniquement les 2 erreurs préexistantes hors périmètre.
- `test/session/message-v2.test.ts` : **63 pass / 0 fail**, dont « an ignored assistant text part is never replayed to the model ».

## [v2.4.59] - 2026-11-17

### Fixed
- **Un sous-agent termine ou annulé réveille enfin son parent.** Le rapport était déposé avec `noReply: true` (« never turn each child completion into another model run ») : le parent closait son tour en disant « j'attends les sous-agents » et le résultat n'arrivait qu'au **prochain message de l'opérateur**. Et une **annulation** n'était notifiée par **aucun** chemin : l'ancien code filtrait `Cause.hasInterruptsOnly` en `Effect.void`. Mesure du 2026-11-17 : 4 sous-agents d'arrière-plan annulés en cascade, zéro notification, travail arrêté sans trace. Le rapport part maintenant comme message réel (mis en file si le parent travaille déjà) et l'interruption produit un rapport `cancelled` avec sa cause.
- **La cause de l'arrêt est nommée.** Nouveau registre `session/cancel-cause.ts` (TTL 5 min, lecture consommatrice) : `SessionRunState.cancel(sessionID, cause?)` y dépose la raison, la cascade l'écrit pour chaque descendant (`cancelled because its parent session … was stopped`), le processeur la lit au moment de construire l'`AbortedError`, et `fromError` l'utilise comme message. Fini le `"Aborted"` nu : le transcript de l'enfant et le rapport au parent disent pourquoi.

### Changed
- **Cascade conservée, volontairement** : arrêter un agent arrête ses sous-agents (exigence explicite de l'opérateur). Elle est désormais nommée, pas supprimée.
- **Aucune limite de temps ni de tours sur les sous-agents.** `withBudget` (budget `budget_minutes`/`OPENCODE_TASK_BUDGET_MINUTES`) est retiré des deux chemins, arrière-plan **et** premier plan ; `maxSteps` est ignoré pour une session enfant (`session.parentID`), donc un `agent.steps` configuré ne coupe plus un sous-agent en plein travail. Le seul plafond reste le parent, qui l'arrête.

### Mesure
- `bun typecheck` : exit 2 avec uniquement les 2 erreurs préexistantes hors périmètre.
- `test/session/cancel-cause.test.ts` + `message-v2.test.ts` : **66 pass / 0 fail**, dont « names the abort with the cause » et « a stale cause cannot label a later abort ».

## [v2.4.58] - 2026-11-17

### Fixed
- **`context_ratio` mesure enfin la taille du prompt, pas les jetons frais.** Le signal valait `tokens.input / fenêtre` : mesuré sur un step réel, un contexte de **233 770 tokens** donnait **0,0013** au lieu de **0,234** (seuls 1 340 tokens étaient des cache-miss). `compaction-due` (`>= 0,65`) ne pouvait donc jamais tirer — **0 tir en 7 jours** sur la base réelle. Le signal utilise désormais `tokenCount` (total du dernier step).
- **Nouveau signal `session_calls` : les appels cumulés de la session.** `step` et `steps_in_turn` sont remis à zéro à chaque run, donc une garde « la session a dépassé 100 appels » ne pouvait jamais tirer (0 tir en 7 jours). Le compteur est calculé sur les messages retenus avant bornage au run.
- **`turn` n'est plus codé en dur à 1** (valeur fabriquée qui rendait toute garde dépendante de `turn` structurellement morte) : c'est le nombre réel de tours de la session.
- **`after_compaction`, `turns_since_injection` et `phase` sont fournis.** `after_compaction` = le step qui suit immédiatement un `summary` de compaction. `turns_since_injection` est mesuré **par garde** (`turnsSinceGuard`), avec repli global : un compteur global restait collé à 0 puisque `delegate-before-diving` et `proof-before-claim` tirent presque chaque tour. `phase` vient de la capsule de phase quand le drapeau expérimental est actif, et reste déclaré manquant sinon.

### Changed — UX
- **Les gardes s'affichent à leur place chronologique.** La trace était une part synthétique unique attachée au message utilisateur du tour et réécrite à chaque tir : le journal grossissait sous le prompt, ce qui donnait l'impression qu'il n'apparaissait qu'au tour suivant. Elle est maintenant écrite **une part par step, sur le message assistant du step où la garde a tiré**, et le TUI la rend comme la ligne `※ guards` à cet endroit. Part toujours synthétique et ignorée (jamais renvoyée au modèle), `metadata.injection = "guard"` conservé pour la traçabilité. Les sessions anciennes gardent leur bloc accumulé sous le prompt (compatibilité).
- **`guards/session-length.md`** (hors dépôt) passe de `step: ">= 100"` à `session_calls: ">= 100"` + `turns_since_injection: ">= 5"`, pour ne plus être muette ni harceler à chaque tour.

### Mesure
- `bun typecheck` : exit 2 avec uniquement les 2 erreurs préexistantes hors périmètre.
- `test/guard/` : **68 pass / 0 fail** (dont `session_calls` et le compteur par garde) ; `test/cli/tui/` + `reconcile` + `prompt-queue` : **399 pass / 1 fail** — l'échec (`plugin-loader : does not retry permanent file plugin load errors`) est **isolé** et sans rapport avec ces fichiers.

## [v2.4.57] - 2026-11-17

### Fixed
- **Le parent réconcilie une session enfant morte avant de rapporter son état.** `task action=check|wait|cancel` lit d'abord le job : s'il est absent ou terminal alors que l'enfant garde des tours ouverts, la session enfant est réconciliée (parts d'outil `running`/`pending` → `error` explicite, message porteur clos). C'était le trou laissé par 2.4.56 : **25 des 32 parts d'outil sans état terminal** appartiennent à des messages sans `finish` dans des sessions enfants qui ne tournent plus jamais, et la réconciliation de début de run ne s'exécute que dans **leur** session. Le parent voit désormais un état terminal et peut relancer la tâche.
- **`task action=wait` ne bloque plus aveuglément sur un sous-agent qui n'écrit plus.** L'attente est découpée en tranches de 60 s ; si l'enfant n'a produit aucun nouveau part pendant **8 minutes**, la main est rendue avec un rapport `partial` et une ligne explicite (`no progress for 8 minutes: … action=check to inspect, action=cancel to stop it`). Mesure : un `task wait` sur un enfant mort depuis 5 h 20 attendait son `timeout_minutes` complet (20 min) sans rendre la main, et le parent restait « en cours » dans le TUI.

### Changed
- **La réconciliation est extraite dans `session/reconcile.ts`**, seule implémentation partagée par la boucle de prompt et par l'outil `task` : une seule règle (`PromptQueue.staleAssistantsAtRunStart`) au lieu de deux copies.

### Mesure
- `bun typecheck` : exit 2 avec uniquement les 2 erreurs préexistantes hors périmètre.
- `test/session/reconcile.test.ts` : **5 pass / 0 fail** (clôture d'un step `tool-calls`, outil `completed` jamais touché, tour clos intact, session illisible = no-op).
- `test/session/prompt-queue.test.ts` : **29 pass / 0 fail**.

### Reste ouvert
- **Réconciliation au démarrage du serveur** pour les sessions enfants qu'aucun parent n'interroge plus : elle demanderait d'injecter `Session.Service` dans le bootstrap d'instance (risque de cycle) et de borner la passe (une base de 4,9 Go ne se balaie pas entièrement à chaque lancement). Non implémenté.

## [v2.4.56] - 2026-11-17

### Fixed
- **Un outil interrompu entre la fin du step et son exécution ne reste plus `running` pour toujours.** `finish: "tool-calls"` signale un step arrêté parce que des outils attendaient d'être exécutés : le message n'est clos qu'après. Un processus qui meurt dans cette fenêtre laisse `finish` posé, `completed` absent et les parts d'outil en `running` ; la réconciliation de début de run exigeait `finish === undefined` et les ignorait donc définitivement. La condition accepte désormais aussi `finish === "tool-calls"`. Mesure sur une base réelle (32 parts d'outil sans état terminal) : **7 étaient dans cette forme exacte** (5 `bash`, 2 `task`), visibles « en cours » dans le TUI à travers les redémarrages et impossibles à relancer puisque l'outil n'avait jamais rendu la main. Les 7 sont désormais clos en erreur explicite (`interrupted`) et le message porteur est clos au premier run suivant de sa session.

### Note — cas restants, non couverts par ce correctif
- **25 parts sur 32** appartiennent à des messages **sans `finish`** dans des sessions de sous-agents qui ne tournent plus jamais : la réconciliation ne s'exécute qu'au démarrage d'un run de cette session, lequel n'arrive pas pour une session enfant morte. Elles resteront « en cours » tant que ce run n'a pas lieu.
- `task action=wait` n'a **aucun contrôle de vivacité** : sur une tâche dont l'enfant ne progresse plus, le parent attend son `timeout_minutes` complet (mesuré : 20 min) sans état intermédiaire.
- Les parts très anciennes (septembre : `write`, `question`, `skill`) datent de versions antérieures et relèvent du même trou historique.

### Mesure
- `bun typecheck` : exit 2 avec uniquement les 2 erreurs préexistantes hors périmètre.
- `test/session/prompt-queue.test.ts` : **29 pass / 0 fail**, dont « a step that ended on tool-calls without closing is stale too ».

## [v2.4.55] - 2026-11-17

### Fixed
- **Plus de lignes d'injection orphelines dans le TUI quand un sous-agent tourne.** Un message utilisateur purement synthétique (« Continue if you have next steps… », rappel de queue) n'affiche aucun texte dans le fil, mais ses lignes `core/instructions: injecting` et `Guards fired` étaient rendues **hors** du bloc qui exige du texte : elles flottaient seules sous l'erreur, pendant toute l'exécution des sous-agents (la session reste `busy`). Mesure sur une session réelle : message `msg_1e672dc2f…` créé le 2026-11-16 à 22:20:49, unique part `text` synthétique, aucun enfant assistant, aucune part d'instructions → deux lignes orphelines. Le prédicat `instructionsInjecting` reçoit désormais `hasContent` (un message sans texte visible n'annonce jamais d'injection) et le bloc `Guards` est rendu sous la même condition. La part qui porte les sources reste consultable quand elle existe.

### Changed
- **Chien de garde d'inactivité du stream désarmé** (variable d'environnement `OPENCODE_EXPERIMENTAL_STREAM_TIMEOUT_MS` retirée). Mesuré : il tuait des tours sains pendant l'exécution de sous-agents avec `stream produced no event within 600000ms`. Le code reste disponible en opt-in explicite, désactivé par défaut ; les outils sont toujours bornés par le plafond MCP absolu de 10 minutes. Contrepartie assumée : un flux fournisseur qui ne se ferme jamais peut de nouveau figer un tour.

### Mesure
- `bun typecheck` : exit 2 avec uniquement les 2 erreurs préexistantes hors périmètre.
- `test/cli/tui/instructions-injection.test.ts` : **10 pass / 0 fail**, dont « a message with no visible text never announces an injection ».

## [v2.4.54] - 2026-11-16

### Fixed
- **La session de reprise naît dans le dossier de la session d'origine.** `session.create` était appelé sans `directory` : la nouvelle session atterrissait dans le projet de l'instance TUI courante, pas dans celui de la session reprise (le TUI peut afficher une session d'un autre projet). Le champ est désormais transmis depuis la session source. Vérifié sur un serveur réel : `POST /session?directory=C:\jeanluc\intégrationATD\integration-atd` renvoie `directory = C:\jeanluc\intégrationATD\integration-atd` (et le bon `projectID`), alors que le serveur tournait dans `C:\jeanluc\boutikV2`.
- **Le handoff ne coupe plus le dernier état du travail.** Mesure : le plus long texte assistant final des deux sessions auditées fait **17 838 caractères**, alors que le budget était de 3 000 — la coupe tombait en pleine phrase et emportait le bloc « In Progress », exactement ce qu'une reprise doit conserver. Budgets relevés d'après la donnée réelle : dernier état 20 000 car. (couvre le maximum mesuré, donc plus aucune coupe), demande opérateur 6 000, sortie d'outil 400, 12 outils, 20 fichiers, total 40 000 car. (≈10k tokens, contre 3–5 Mo de session source).

### Changed
- **Deux règles de coupe au lieu d'une.** Le début et la fin ne portent pas la même information : l'objectif, la demande et la liste de fichiers gardent leur **début** ; le dernier état du travail garde sa **fin** (les constats les plus récents) avec un marqueur explicite `…[N characters omitted]`. Toutes les coupes tombent sur une frontière de ligne, donc un bloc markdown ou une commande shell n'est jamais coupé en deux.
- **Les outils les plus récents gagnent.** Quand un step contient plus d'appels que le budget, la liste garde sa fin (les derniers appels) au lieu de son début.
- **Un budget serré n'ampute plus la consigne.** Les sections élastiques (état, sorties d'outils, listes) sont réduites par demi-tours ; si le document dépasse encore, la coupe finale préserve le bloc `## How to continue`, sans quoi la reprise ne serait qu'un vidage sans mode d'emploi.

### Mesure
- `bun typecheck` : exit 2 avec uniquement les 2 erreurs préexistantes hors périmètre.
- `test/cli/tui/handoff.test.ts` : **9 pass / 0 fail**, dont « a 17 838-character last state is kept whole », « when the last state exceeds the budget, its end survives », « the most recent tools win » et « a tight limit squeezes the elastic sections but keeps the contract ».

## [v2.4.53] - 2026-11-16

### Changed
- **« Resume in a new session » est entièrement en anglais.** Les libellés du dialogue de message (`Resume in a new session`, `start from a clean session with the last step's context`, `New session: creation refused`) et **tout le document produit** (`# Session handoff`, `## Goal`, `## Last operator request`, `## Last working state`, `## Files touched in the last turn`, `## Last step tools`, `## Open todos`, `## How to continue`, `completed`, `interrupted (never returned)`, `…[truncated]`) passent en anglais : ce texte atterrit dans un prompt et dans l'interface, tous deux en anglais. Un test interdit désormais toute régression (aucune chaîne française ne doit apparaître dans le document produit).

### Mesure
- `bun typecheck` : exit 2 avec uniquement les 2 erreurs préexistantes hors périmètre.
- `test/cli/tui/handoff.test.ts` : **5 pass / 0 fail**, dont le garde-fou « no French UI text leaks ».

## [v2.4.52] - 2026-11-16

### Added
- **« Reprendre dans une session neuve » : le contexte du dernier step vers une session propre.** Mesure du 2026-11-16 sur deux sessions réelles : 1 179 et 2 382 parts (3,23 et 5,00 Mo), des steps de 8 à 161 s, et **5 messages assistant restés ouverts** (le plus ancien vieux de 5 h 30) — la session s'encrasse à chaque outil qui pend et le contexte grossit sans fin. Le dialogue de message offre désormais une reprise qui transporte l'objectif, la dernière demande significative, le dernier état du travail, les fichiers touchés, les outils du dernier step et les todos ouvertes : **2,4 Ko et 0,9 Ko produits** au lieu de 3,23 et 5,00 Mo rejoués. Le texte est déposé dans l'éditeur de la nouvelle session (relecture avant envoi), la session reprend l'agent et le modèle de l'originale. Un outil jamais rendu est signalé « interrompu (jamais rendu) » et jamais présenté comme un succès.

### Note
- Les deux sessions mesurées n'étaient **pas corrompues** (JSON valide, zéro part orpheline). Leur lenteur vient d'outils navigateur en échec en boucle (`MCP error -32001: Request timed out`) : chaque tentative coûte un step de 8 à 161 s et laisse un tour inachevé.

### Mesure
- `bun typecheck` : exit 2 avec uniquement les 2 erreurs préexistantes hors périmètre.
- `test/cli/tui/handoff.test.ts` + `test/cli/tui/stream-render.test.ts` : **7 pass / 0 fail**.

## [v2.4.51] - 2026-11-16

### Fixed
- **Les patches de diff ne sont plus stockés ni renvoyés dans les messages.** `SessionSummary.summarize` écrivait le patch git complet du tour dans `message.summary.diffs` : mesuré sur une base réelle de 4,9 Go, **4 249 messages portent 1 360 Mo de patches**, jusqu'à 6,0 Mo dans un seul message et 14,6 Mo dans une session. L'API v1 qui alimente le TUI servait donc **20 712 671 octets** à chaque ouverture de session. Le message ne garde plus que fichier + additions/suppressions (`session/lean-diff.ts`), coupure faite **à la lecture** (`message-v2.ts`, `info`) en plus de l'écriture (`summary.ts`), donc les messages déjà écrits cessent aussi d'être renvoyés avec leurs patches. Le patch complet reste dans `session_diff` (Storage), que lit le visualiseur. A/B mesuré : 0,64 s sur un serveur sain, 142,5 s sur le serveur chargé — c'est cette charge qui faisait « du mal à charger » les sessions.
- **Le timer de rendu du TUI ne survit plus au stream.** La borne de 2.4.46 créait un `setInterval` de 100 ms par `TextPart` au montage et le laissait vivre jusqu'au démontage : mesuré, une session de **332 blocs de texte gardait 332 timers** (~3 300 réveils/s, TUI à 15 % de CPU au repos, 681 Mo). Le timer n'existe plus que pendant le stream du bloc (`time.start` sans `time.end`) ; un bloc fini ou synthétique n'en crée aucun (`tui/util/stream-render.ts`).
- **Un appel d'outil MCP a désormais un plafond absolu de 10 minutes.** Le délai du SDK est remis à zéro par chaque notification de progression (`resetTimeoutOnProgress`), donc un outil qui progresse sans finir n'avait aucune borne : mesuré, un `web-browser_click` bloqué a tenu **9 944 s (2,7 h)** et immobilisé le tour, ce qui a laissé expirer le cache fournisseur (step suivant repayé 190 000 tokens au prix plein). Plafond réglable par `OPENCODE_MCP_TOOL_MAX_MS` (`mcp/tool-cap.ts`), six fois la marge du plus lent appel légitime mesuré (126 s).

### Changed
- **Chien de garde d'inactivité du stream réarmé à 10 minutes** (variables d'environnement : `OPENCODE_EXPERIMENTAL_STREAM_TIMEOUT_MS=600000`, `OPENCODE_DISABLE_STREAM_TIMEOUT` retirée). Mesuré : un tour au stream fournisseur jamais clos est resté figé 25 min en brûlant **97-99 % d'un cœur**, et toutes les requêtes coûteuses du serveur étaient ralenties d'un facteur ~220 (même payload : 0,64 s contre 142,5 s). Le garde-fou ne s'arme qu'après le premier événement du stream ; une réponse humaine de plus de 10 minutes à une question posée reste la seule fausse alerte possible.

### Mesure
- `bun typecheck` : exit 2 avec **uniquement** les 2 erreurs préexistantes hors périmètre (`test/session/injection-format.test.ts`).
- Tests ciblés : **9 pass / 0 fail** (`test/session/lean-diff.test.ts`, `test/cli/tui/stream-render.test.ts`, `test/mcp/tool-cap.test.ts`), **63 pass / 0 fail** (`test/session/message-v2.test.ts`, `test/tool/mcp.test.ts`), **16 pass / 0 fail** (`test/server/httpapi-session.test.ts`, marge de temps car la machine portait un serveur saturé).

## [v2.4.50] - 2026-11-16

### Added
- **Un step refacturé au prix plein devient attribuable.** Mesure : sur 48 steps de cette session, 94 % des tokens d'entrée sont servis au cache (8 247 808 cached contre 480 582 frais), mais **deux steps ont payé 191 685 et 193 821 tokens au prix plein** avec seulement ~41 000 en cache — 50× le coût d'un step normal pour le même travail. L'hypothèse « pause ⇒ expiration du cache » est réfutée par la mesure : ces steps avaient 1 235 s et 168 s d'écart avec le précédent, tandis qu'un step après 28 832 s était intégralement en cache. Le diff de snapshots n'a pas tranché non plus : `OPENCODE_CONTEXT_FILE` est partagé entre sessions, donc deux snapshots consécutifs peuvent venir de deux sessions différentes. `request prepared` journalise désormais `systemHash` (sha1 tronqué du prompt système) et `systemChars` : même empreinte d'un step à l'autre = le préfixe n'a pas bougé côté harnais, la refacturation vient du fournisseur ; empreinte différente = c'est nous, et le bloc fautif est dans le prompt système. Coût : un sha1 sur ~20 000 caractères.

### Note
- Les deux mécanismes demandés étaient **déjà en place** : les blocs dynamiques sont attachés **après** l'historique (`llm/request.ts:325` `WorkingState.attach(messages, injectedTail)`) et un rappel identique n'est jamais réémis (`session/reminders.ts:42` `hasReminder` → `skippedDuplicate`). La ré-injection du prompt système à chaque appel n'est pas un défaut : les API sont sans état, et le préfixe est facturé au tarif cache (2 % de l'entrée).

## [v2.4.49] - 2026-11-16

### Fixed
- **Le fusible de sortie s'applique enfin à tous les steps.** En 2.4.48, le journal d'un processus réel montrait `maxOutputTokens=384000` alors que le fusible venait d'être relevé à 128 000 : `clampOutput(requested, remainder)` faisait `min(requested, remainder)`, et sur le **premier step** `requested` valait `model.limit.output` (384 000) avec un `remainder` de ~785 000 — le minimum était donc 384 000. Le fusible n'était appliqué qu'aux continuations, exactement le cas d'emballement non borné (~31 min, $0,23) que la limite est censée couvrir. Le premier step demande désormais `min(128 000, place libre)` comme les autres ; `firstStep` ne relève plus le plafond (le champ reste transmis, sans effet sur la capacité). Mesure : `bun typecheck` exit 2 avec **uniquement** les 2 erreurs préexistantes hors périmètre, `src/session/overflow.test.ts` **6 pass / 0 fail**. La vérification de bout en bout est la ligne `request prepared` du journal, champ `maxOutputTokens` — attendu 128000, contre 384000 mesuré en 2.4.48.

## [v2.4.48] - 2026-11-16

### Fixed
- **Le fusible de sortie de 128 000 tokens est réellement disponible, plus ramené à 49 000 par la borne pire-cas.** En 2.4.47, `max_tokens` était borné par `guaranteedRemainder` (5 % de la fenêtre, soit 49 000) faute de connaître la place occupée par le prompt : le fusible relevé ne servait donc à rien. Le nombre de tokens du prompt est maintenant remonté la chaîne — `prompt.ts` lit `tokens.total` du dernier message assistant (la même source que `Overflow.isOverflow`), le transmet par `StreamInput` jusqu'à `LLMRequestPrep.prepare`, et `overflow.availableForOutput` rend `usable − reserved − promptTokens`. Plafond effectif sur `deepseek-v4.1-flash` (usable 980 000, reserved 20 000) : **128 000** de 0 à ~600 000 tokens de prompt, puis dégressif (60 000 à 900 000), donc la borne ne mord plus qu'en fin de fenêtre, là où elle sert. Mesure : `bun typecheck` exit 2 avec **uniquement** les 2 erreurs préexistantes hors périmètre, `src/session/overflow.test.ts` **6 pass / 0 fail**.

## [v2.4.47] - 2026-11-16

### Changed
- **La limite de sortie ne décide plus de la fenêtre utile, et elle est bornée par ce qui reste.** Trois corrections liées, mesurées sur `deepseek-v4.1-flash` (context 1 000 000, `limit.output` 384 000). (1) `usable` soustrayait `maxOutput` : la fenêtre utile tombait à **616 000** au lieu de **980 000**, soit 364 000 tokens perdus pour un chiffre qui ne décrit aucune réponse réelle. `reserved` (`min(20 000, maxOutput)`) est désormais le seul prélèvement. (2) Le fusible de sortie passe de **32 000 à 128 000** tokens : à 4 caractères par token, 32 000 valaient 96 Ko de charge d'outil, donc un `write`/`edit` plus gros échouait après une continuation et sa sortie était jetée puis repayée ; 128 000 en tiennent 512 Ko. Ce n'est pas une optimisation de coût — plafonner découpe les tokens, il ne les réduit pas, et un step de plus coûte ~10× la sortie qu'il produit (mesuré : $0,00102/step contre 10,1 % du coût en sortie sur 150 steps) — c'est un limiteur de dégâts : 384 000 tokens = ~31 min et $0,230 en un step, avec un chien de garde d'inactivité désactivé par défaut. (3) `max_tokens` est maintenant borné par `guaranteedRemainder` (la fenêtre que la compaction garantit libre, `usable × (1 − seuil)`), y compris au **premier step** qui demandait `model.limit.output` sans aucun contrôle. Conséquence assumée : sur un modèle à 1 M de contexte, le plafond effectif devient **49 000** tokens (5 % de 980 000). Mesure : `bun typecheck` exit 2 avec **uniquement** les 2 erreurs préexistantes hors périmètre, `src/session/overflow.test.ts` **6 pass / 0 fail**.

## [v2.4.46] - 2026-11-16

### Fixed
- **Le texte en cours de stream n'est plus ré-analysé à chaque delta.** `TextPart` poussait `props.part.text.trim()` au composant `<markdown>` à chaque contenu reçu : le bloc entier était donc re-copié puis re-analysé, et le coût d'un delta suivait la longueur déjà écrite. Mesure sur 2.4.45 : processus TUI à **0,65 s de CPU par fenêtre de 0,5 s** (~130 % d'un cœur), mémoire de 1158 à **2443 Mo**, 100 % des fenêtres au-dessus de 0,4 s, alors que le serveur suivait son cours. Pendant le stream, le contenu est maintenant poussé au markdown au plus toutes les 100 ms ; à `time.end`, le texte complet est appliqué immédiatement. Retard d'affichage ≤ 100 ms, texte final identique. Mesure : `bun typecheck` exit 2 avec **uniquement** les 2 erreurs préexistantes hors périmètre (`test/session/injection-format.test.ts`).

## [v2.4.45] - 2026-11-15

### Fixed
- **Le store du TUI ne matérialise plus les sessions qu'il n'affiche pas.** Mesure : la session affichée pesait 7,02 Mo pour 38 messages quand une session de fond en pesait 71,27 Mo pour 180 messages, et le TUI appliquait les événements des deux — trois parcours `O(taille de session)` par événement pour une session que personne ne regarde. Après le regroupement de 2.4.44, le coût par fenêtre restait à ~70 % d'un cœur : borner le débit ne change pas le coût *par* événement. Les événements `session.next.*` d'une autre session sont maintenant écartés, et la session rouverte se resynchronise (`v2.session.messages`). Mesure : `bun typecheck` inchangé (mêmes 2 erreurs préexistantes hors périmètre).

## [v2.4.44] - 2026-11-15

### Fixed
- **Le TUI ne tient plus un cœur pour afficher une réponse.** Après 2.4.43, la mesure restait mauvaise : le processus TUI tenait **21,69 s de CPU sur 20 s de temps réel** — ~108 % d'un cœur dans **chaque** fenêtre de 500 ms — pendant qu'une réponse défilait, alors que le serveur suivait son cours. Chaque delta reçu traversait tout le store et redessinait le message entier : borner l'écriture à la clé de la session ne suffisait donc pas, le coût restait par delta. `sync-v2.tsx` accumule maintenant les événements et les rejoue au plus toutes les 50 ms dans un `batch` : texte final identique, ordre préservé, nombre de redessins divisé d'autant. Mesure : `bun typecheck` inchangé (mêmes 2 erreurs préexistantes hors périmètre).

## [v2.4.43] - 2026-11-15

### Fixed
- **Le TUI ne se bloque plus quand une autre session travaille.** `sync-v2.tsx` appliquait chaque événement du bus en écrivant sur le dictionnaire `messages` **entier** : Solid notifiait donc les abonnés de toutes les sessions, et le coût d'un simple delta suivait le nombre de sessions ouvertes au lieu de sa taille. Mesure : en lançant un prompt dans une autre session que celle affichée, le processus TUI montait à **120-136 % d'un cœur** avec **±700 Mo alloués toutes les 2 s** (1544 → 2085 → 1362 → 1708 → 1356 Mo), pendant que le serveur, lui, continuait d'exécuter normalement — l'exécution avançait, seul l'affichage se bloquait. L'écriture porte désormais sur la seule clé de la session concernée, donc les abonnés des autres sessions ne sont plus notifiés et le coût d'un événement ne dépend plus d'elles. Mesure : `bun typecheck` inchangé (mêmes 2 erreurs préexistantes hors périmètre, `test/session/injection-format.test.ts`).

## [v2.4.42] - 2026-11-15

### Fixed
- **Le TUI ne gèle plus pendant qu'une autre session répond.** Deux coûts silencieux s'additionnaient sur le processus serveur, celui qui sert aussi l'interface. (1) Chaque delta de texte d'une réponse franchissait le bus entier : `InstanceState.get`, deux `PubSub.publish`, puis un `GlobalBus.emit` **synchrone** — donc un `JSON.stringify` et un envoi IPC par événement vers le TUI, plus chaque hook `event()` de plugin, plus un `JSON.stringify` par client SSE, sur des files `unbounded` que le TUI gelé ne drainait plus. Mesure pendant une réponse de la session BPMN : 2,28 s de CPU par fenêtre de 400 ms, 9,69 s sur 15 s, **1379 ms de latence sur un `GET /config` trivial**, +200 Mo de mémoire en 6 s, **zéro ligne de journal** — alors que le process TUI, lui, était inactif (0,04 s) : il paraissait gelé parce que la boucle d'événements du serveur était bloquée. Les deltas d'un même part sont désormais accumulés et publiés au plus toutes les 40 ms ; `updatePart` vide le reliquat, donc texte final et ordre sont inchangés (le client concaténait déjà les deltas reçus). (2) `resolveTools` repayait la conversion des schémas des 133 outils locaux à chaque oscillation de la clé de catalogue — `registryVersion` oscille 1↔2 et `mcpVersion` saute à chaque reconnexion MCP (mesuré : `registry=1 mcp=1`, `registry=2 mcp=1`, `registry=1 mcp=3`… en alternance). Mesure : 1480, 1157 et 331 ms aux miss, contre 22-78 ms en cache. Les outils locaux ne dépendant pas de la version MCP, les deux couches ont maintenant deux cachets distincts : une reconnexion MCP ne recoûte plus que la poignée d'outils MCP. Mesure : `bun typecheck` inchangé (2 erreurs préexistantes hors périmètre), `tool-catalog` + `-reliability` + `tools-allowlist` **34 pass / 0 fail**, suite `test/session` en A/B contre HEAD sans régression (l'écart de deux tests est un flake d'isolation, vérifié test par test).

## [v2.4.41] - 2026-11-15

### Fixed
- **Le délai avant le premier token ne vient plus du catalogue de skills.** Deux portes se cumulaient sur le chemin qui mène au fournisseur. (1) `Skill.reload` traitait un événement du système de fichiers comme « le catalogue a changé » : 9619 rechargements en 19 h sur cette machine (493 en 30 min), chacun rescan des racines et relecture de ~200 `SKILL.md`, et surtout un bump de `revision` — or `revision` entre dans la clé du cache d'injection du prompt. La section « skills » était donc reconstruite à **chaque step de chaque session** : `"cached":false` 175 fois sur 175 steps, 124 s de CPU cumulées avant l'appel au fournisseur, 5,3 s sur le pire step — dans le processus qui dessine le TUI, d'où des gels aléatoires. `reload` compare désormais l'empreinte `chemin|taille|mtime` des fichiers du catalogue et n'invalide l'état, ni ne bump la révision, que si elle a bougé. (2) Le sélecteur JEV des skills était **attendu** : ~10 requêtes par lots pour 206 candidats, en tête du premier appel au fournisseur de chaque step. Mesure : 176 sélections, 174 abstentions, 87,6 s de tenue cumulée, 4,9 s au pire — et le classement déterministe produisait de toute façon le même catalogue. Le verdict est maintenant lu dans un cache et rafraîchi par une fibre détachée, comme le sélecteur LLM vingt lignes plus bas ; une abstention est retenue 5 min au lieu d'être retentée à chaque step. Mesure : `src/skill/watcher.test.ts` **9 pass / 0 fail** (dont 4 tests neufs sur l'empreinte : catalogue inchangé → empreinte stable, édition → empreinte changée, fichier supprimé → empreinte changée, ordre du scan indifférent), `bun typecheck` inchangé (les 2 erreurs restantes sont préexistantes, dans `test/session/injection-format.test.ts`), suite `test/skill` en A/B contre HEAD : 13 pass/21 fail → 14/20, aucun échec nouveau.

## [v2.4.40] - 2026-11-11

### Changed
- **Quatre sessions par dossier avant « Read more », et l'étiquette dit ce qui reste caché.** La fenêtre par défaut montrait dix sessions ; à l'écran, dix lignes de session plus leurs blancs et l'en-tête de dossier dépassent la trame de la barre, donc la ligne « Read more » sortait du cadre et le reste du dossier devenait inatteignable — l'affichage par défaut était le vrai défaut. `NAV_SESSION_LIMIT` passe à 4, et chaque clic en révèle quatre. Corollaire trouvé par les tests de rendu : la ligne de repli portait `expanded: extra > 0`, donc un dossier à moitié révélé affichait « Read less » **tout en cachant encore des sessions** — l'affordance du reste disparaissait. La ligne lit maintenant « Read more (+N) » tant qu'il reste des sessions cachées, et « Read less » seulement quand la révélation est complète. Mesure : `session-nav.test.ts` + `session-nav.view.test.tsx` **107 pass / 0 fail**, dont les deux clics successifs (4 → 8 → 12) et le retour à « Read more (+8) ».

## [v2.4.39] - 2026-11-11

### Fixed
- **Le refus de clôture ne réclame plus une preuve pour un fragment ou pour un fichier écrit par un autre process.** Deux classes de faux positifs rendaient la liste **insatisfiable**, mesurées sur une session réelle : (a) des fragments de ligne de commande chargés comme chemins — `316` (positionnel de `Select-Object`), `bpmn_validation_status=valid` (valeur de `-Value`, retournée par le repli positionnel de `New-Item`) — donc des fichiers qu'aucune preuve ne pouvait nommer ; (b) des fichiers `mcp-servers/shared/supervisor-state-*.json` que `git status` voit changer mais qu'écrivent les superviseurs du harnais, jamais la session. Correctifs : `looksLikePath` (`session/workspace-debt.ts`) refuse drapeau, affectation `key=value`, nombre nu et URL, et `classifyCommand` ne retient une cible que si elle y répond ; `attributeDebt` sépare l'observation — un fichier **suivi** modifié reste une dette, quel qu'en soit l'auteur, car c'est le cas du script opaque que l'observation existe pour attraper ; un fichier **non suivi** n'est une dette que si la session a nommé son chemin ou son dossier, et les autres sont signalés dans le refus (jamais bloquants) pour qu'une exclusion silencieuse ne cache pas une écriture réelle. Mesure : `workspace-debt.test.ts` + `shell-writes.test.ts` **19 pass / 0 fail**, `tsgo --noEmit` sans erreur sur les fichiers touchés.

## [v2.4.38] - 2026-11-10

### Changed
- **La barre de sessions du TUI liste tout l'historique, dix sessions à la fois.** Deux bornes la cachaient, et aucune n'était réversible : `SESSION_MAX_AGE_DAYS = 7` ne demandait au serveur que la dernière semaine (`session-scope.ts`), et `NAV_SESSION_LIMIT = 3` ne montrait que trois sessions par dossier, le « Read more » déversant ensuite le dossier entier d'un coup. La borne d'âge disparaît — `sessionAgeCutoff` rend `0`, que le serveur lit comme « pas de `start` », donc chaque dossier est lu en entier — et le repli devient un **pas** : `revealed` n'est plus une liste de dossiers mais un compte par dossier (`revealMore`/`revealLess`), dix sessions de plus par clic, `Read more (+N)` recalculé sur ce qui reste caché, et `Read less` une fois tout révélé. Mesure : `session-nav.test.ts` + `session-scope.test.ts` **84 pass / 0 fail**, `test/cli/tui/session-nav.view.test.tsx` **35 pass / 0 fail** (deux fixtures passées de 10 à 12 sessions et un terminal de test à 40 lignes, parce que dix lignes de session plus leurs blancs ne tiennent plus dans une trame de 24), `tsgo --noEmit` inchangé.

### Added
- **Le plancher de qualite vient du depot, plus d'un critere de l'utilisateur.** A la cloture, les fichiers du diff sont croises avec les tests qui les mentionnent (`rg -l --glob *.test.ts --glob *.test.tsx <basename>`) et ces tests doivent passer : une seule commande pour tout le changement, plafonnee a 8 fichiers de test, donc un diff large ne peut pas transformer une tentative de cloture en suite complete. Echec ⇒ refus qui nomme le fichier, ses tests et la fin de la sortie. C'est la specification implicite du depot qui sert de critere — aucun cadrage de la part de l'utilisateur n'est necessaire pour obtenir ce niveau de detail. Desactivable par `OPENCODE_DERIVED_CHECKS=0` (les suites du harnais s'en servent pour ne pas recurrer). Mesure : 7 tests unitaires sur le planificateur, typecheck inchange.
- **Regle de demande falsifiable, et plafond declare.** `ask ⇔ 2 lectures ⇒ fichiers modifies disjoints` remplace le declencheur « flou » : une demande n'est pas ambigue parce qu'elle est courte, elle l'est si deux lectures produisent des ensembles de fichiers qui ne se recouvrent pas. Et chaque rapport porte une ligne « vise X, ¬Y », parce qu'aucun mecanisme ne peut deviner un niveau d'exigence : il peut seulement le rendre auditable.

## [v2.4.37] - 2026-11-10

### Added
- **Une dette d'ecriture ne se contourne plus par `bash`.** Le gate de cloture voyait les fichiers passes par `edit`/`write`/`apply_patch` ; il voyait aussi ce que les commandes shell *declarent* ecrire (`src/tool/shell-writes.ts` : verbes en liste blanche, redirections, `sed -i`, `tee`, `cp|mv|rm`, cmdlets PowerShell `Set-Content`/`Out-File`/`New-Item`…) **et** ce que l'arbre de travail contient reellement (`src/session/workspace-debt.ts` : `git status --porcelain=v1 -uall`, filtre sur le `mtime` posterieur au debut de session). Quand les deux se contredisent, l'observation gagne : une commande est une declaration d'intention, le disque est le fait. Un script opaque qui ecrit sans nommer de cible est invisible au classifieur et evident pour `git status`.
- **JEV n'est pas utilise, et la mesure dit pourquoi.** Echantillon de 4 000 commandes `bash` reelles classees : 25,9 % lecture seule, 32,7 % ecriture avec cible nommee, 41,4 % inconnu — et le seau inconnu est fait d'executeurs opaques (`python` 204, `bun run` 318, substitutions et here-docs 649) plus du staging git. Sur ces cas la bonne reponse est deja connue sans modele : inconnu n'efface rien, il faut observer le disque. Un modele ajouterait latence et un nouveau mode d'echec (un « lecture seule » confiant et faux) sans changer l'action ; il n'aurait classe que du bruit de parseur (`$o`, `$i++`, `if` — corriges depuis par une regle de statement).
- `scripts/shell-bucket-probe.ts` rejoue la mesure sur `opencode.db` (lecture seule) pour trancher a nouveau sur un autre corpus.

## [v2.4.36] - 2026-11-10

### Added
- **La dette de preuve est derivee du transcript, plus du recit.** Une cloture est refusee si un fichier que la session a ecrit — `edit`, `write`, ou les cibles `*** Update File:` d'`apply_patch` — n'est nomme par aucune preuve valide. `touchedFiles` lit les appels d'outils eux-memes, `namesFile` exige le chemin ou le nom de base (un `a.test.ts` ne nomme pas `a.ts`), et la dette est recalculee a chaque tentative : rien n'est stocke, donc rien ne peut etre oublie, reformule ou perimer, et cela ne consomme aucun budget de prompt — l'injection de gardes est plafonnee a 2 gardes et 600 caracteres, un rappel de plus n'y aurait pas tenu. Un objectif qui n'a rien ecrit ne doit rien. Mesure : 10 tests unitaires sur les trois fonctions, 14 tests d'integration sur le chemin complet du refus (exit 0), typecheck inchange.
- **`scripts/gain-probe.ts` — un controle qui reste vert sur une mutation ne prouve rien.** Le script inverse un jeton sur une ligne, lance la commande, restaure le fichier dans tous les chemins de sortie, et rend un verdict : `GAIN` (rouge sur la mutation, exit 0) ou `NO GAIN` (vert, exit 1). Ce qui manquait a tous les mecanismes de preuve du harnais : la preuve que la verification discrimine. Auto-test des deux bras : mutation de `a == b` en `a !== b` avec `findstr` → `GAIN: the check went red on the mutation (exit 1, 55 ms)` ; controle avec une commande qui ignore le fichier → `NO GAIN ... it proves nothing about this line` ; fichier restaure dans les deux cas.

### Changed
- **Le refus de cloture cite le fichier orphelin, pas une consigne generale.** `No proof names: <path>` remplace l'invitation a « ajouter des preuves », pour que le refus enseigne la forme de l'artefact attendu.

## [v2.4.35] - 2026-11-10

### Fixed
- **La porte de preuve du contrat d'objectif ne peut plus passer sur une assertion.** `proofIsSubstantive` acceptait toute preuve contenant un chiffre, une barre oblique ou le mot « test » : `tests pass`, `voir plus haut, la mesure du 12 est bonne`, `as I said above, the 3 files are correct` et `proof is in the previous message, we ran it 3 times` fermaient un item de DoD sans rien prouver. Mesure A/B sur 15 preuves (7 artefacts legitimes, 8 assertions), ancienne version contre nouvelle : **11 acceptees / 4 refusees, 4 faux positifs** avant, **7 / 8, 0 faux positif et 0 faux refus** apres. Le predicat exige desormais un ancrage de forme finie — commande + code de sortie (`exit N` avec une commande devant), `fichier:ligne`, valeur mesuree avec son unite, empreinte, URL — et refuse les renvois au discours anterieur (`voir plus haut`, `as I said above`) ainsi que les champs remplis par le nom du champ (`<chemin>`, `n/a`).
- **Le refus dit quelle ancre manque, par item.** La consigne « add evidence » apprenait au modele a reformuler sa claim dans le vocabulaire de la preuve ; le refus cite maintenant l'item, la preuve fournie et le motif (`an approval word, not a proof`, `points at earlier words, not at an artifact`, `names no re-observable anchor (...)`). La copie locale du predicat dans `tool/goal-contract.ts` disparait : une seule definition, dans `session/goal-evidence.ts`, partagee par la porte de DoD et la cloture des findings.
- **A/B vivant, meme invite et meme preuve, deux binaires, modele `opencode-go/deepseek-v4.1-flash`.** Preuve soumise dans les deux bras : `the 6 changed files look right`. Binaire 2.4.33 : `Objective marked as completed (evidence-gated)` — un item de DoD ferme sur une phrase. Binaire 2.4.35 : `status: "error"`, `Completion refused: the DoD is not backed by verifiable evidence`, puis `Unproven DoD item "les fichiers sont relus": "the 6 changed files look right"` avec le motif. Les deux bras sortent en `EXIT_0`, sans blocage.

## [v2.4.34] - 2026-11-10

### Added
- **Un `read` qui recoupe une lecture precedente ne renvoie plus que les lignes manquantes.** Le registre ne comparait que des cles exactes (fichier + offset + limite) : mesure sur l'API reelle, `[1-100]` repondait HIT mais `[50-150]`, `[10-20]` et `[1-200]` repondaient tous MISS, donc le meme contenu repartait des que la fenetre bougeait d'une ligne. `read-ledger.ts` enregistre desormais une couverture de lignes par fichier et par version (`mtime`, taille), fusionne les intervalles qui se recoupent ou se touchent, et `read` n'envoie que les spans non couverts en marquant chaque span deja tenu a sa position exacte, pour que la numerotation reste celle du fichier. Fenetre entierement couverte : stub `<covered>` qui nomme les lignes deja dans le contexte. Une seule economie par version de fichier, puis service complet ; une couverture enregistree sur une autre version est jetee, jamais suivie.
- **Une lecture dont les octets ont ete elagues repond par ce qui en a ete conclu.** Le prune effacait les sorties de `read` au-dela de 40 000 tokens gardes verbatim sans conserver ce que la lecture avait servi a produire. `derivedNotes` (`session/compaction.ts`) prend, pour chaque `read` elague, la phrase visible que l'assistant a ecrite juste apres, et `ReadLedger.recordDerived` l'accroche a la fenetre lue avec la version du fichier. Un `read` sur cette fenetre repond `<derived>` : les lignes, la conclusion telle quelle, et l'avertissement que c'est une note et non le texte. Une seule prestation par note ; une note d'une autre version est ignoree ; un write ou une compaction l'efface. Le raisonnement n'alimente jamais une note (`reasoningKeepRecent: 1`), et une lecture suivie de silence n'en produit aucune.

### Fixed
- **Le scan d'injection ne signale plus le rappel d'instructions du harnais.** `read` ajoute les fichiers d'instructions de l'operateur dans une enveloppe `<system-reminder>` ; ce texte est une provenance de confiance, pas une donnee ramenee par l'outil, mais le scanner le traitait comme du contenu hostile : l'enveloppe elle-meme matchait `role-tags` (le `\b` tombait entre `system` et `-`) et un `AGENTS.md` plein de « you must » matchait `tool-directive`. Les hits etant un etat de session sans decroissance, le bloc `[jev untrusted]` restait dans chaque prompt et le modele y repondait par un avertissement a chaque tour (mesure : 299 parts assistant dans une session). `stripHarnessReminder` retire l'enveloppe terminale qui porte la ligne `Instructions from:` du harnais, et seulement celle-la ; `role-tags` termine sur `(?:\s|>)`.
- **Les trois ecritures d'une lecture atteignent le disque ensemble.** Elles partagent la fenetre de 250 ms du snapshot, donc seule la premiere etait persistee et un redemarrage reprenait une lecture partielle. Le lot est flushe apres ecriture.

## [v2.4.33] - 2026-11-02

### Added
- **Banc A/B reproductible de `turn_plan` en headless** (`scripts/ab-headless-turn-plan.ts`) : un bras par run en alternance, une copie de config par bras (l'env seule ne suffit pas, `TurnPlan.enabled()` fait un OU avec la config globale), artefact vérifié indépendamment du dire de l'agent, et exclusion puis rejeu des runs sans verdict (« Upstream model provider is temporarily unavailable ») — les compter comme des échecs fabriquait un écart à partir de la disponibilité du fournisseur.

### Fixed
- **`run --headless` ne bloque plus indéfiniment.** La commande lisait stdin dès qu'il n'était pas un TTY (`await Bun.stdin.text()`), donc attendait un EOF qui n'arrivait jamais quand le parent laissait le pipe ouvert : aucune session créée, aucune sortie, tué par le timeout (mesuré : 180 s, 0 session). Or `resolveRunInput` ne fait que concaténer stdin au message, si bien que cette lecture n'apportait rien dès qu'un message était fourni. `shouldReadPipedStdin` ne lit désormais que s'il n'y a aucun message. Mesure après correctif : exit 0, `headless_result` émis, 1 session, 50 s.

### Changed
- **Une expectation de `turn_plan` ne se confirme que sur un littéral présent dans son contexte.** Le comparateur validait la moitié de ses mots longs présents n'importe où : `expect: "tests pass"` se confirmait sur n'importe quel « pass », puis la réconciliation invitait à traiter le travail comme fait. Il faut maintenant chaque littéral nommé (nombre, chemin, `fichier.ext`, `snake_case`), borné aux mots et à son contexte ; la prose et le littéral hors contexte donnent une troisième issue, `unclear`, qui ne ferme pas le tour sans le refaire croire fait. Mesuré sur 16 557 réconciliations réelles : 7,05 % → 0,70 % de confirmations, dont 1 130 fermetures retirées et 78 ajoutées.

### Performance
- **Le protocole de `turn_plan` vit dans le schéma de l'outil, plus dans la queue.** Il était réinjecté à chaque step (378 tokens × 70,5 steps = 26 616 tokens/session) dans la queue volatile, que `applyCaching` exclut explicitement du cache de préfixe (`while (end > 0 && injectedGuidance(msgs[end - 1]!)) end--`) : il était donc repayé plein tarif à chaque step, alors que le schéma de l'outil porte déjà la consigne et réside dans le préfixe caché (vérifié actif : `cache.read` = 26 340 avec `input` à 859-954).

## [v2.4.32] - 2026-10-29

### Added
- **Garde `agents-md-recall`** (`~/.config/opencodev2/guards/`), déclenchée à `step: "= 1"` : elle remet `AGENTS.md` devant l'agent au premier step de chaque tour, avec les quatre questions de pré-vol et l'interdiction d'affirmer sans mesure.

### Fixed
- **Une clé API écrite s'applique sans redémarrage.** `Provider` lit `auth.json` une fois, à la construction de l'instance, et garde les clients SDK dérivés de ces clés : écrire une clé via `/auth/{providerID}` ne changeait rien, la requête suivante repartait avec l'ancienne, et une clé valide collée dans `/connect` ressemblait à un rejet du fournisseur jusqu'au redémarrage. `Provider.invalidate()` expose la chute de cet état et `ProviderRefresh` la déclenche sur chaque instance vivante, pour les quatre routes de credentials et le callback OAuth. Le TUI ne dispose plus l'instance après coup : le cache était corrigé en détruisant LSP et le file-watcher.
- **Un texte collé reste dans le prompt, donc éditable.** Le seuil de résumé valait 3 lignes ou 150 caractères : un collage de 4 lignes devenait `[Pasted ~4 lines]`, le tampon ne contenait plus que le badge et le texte vivait dans une part, si bien que le prompt n'était plus éditable du tout — seulement supprimable et re-collé. `pasteSummaryBadge()` porte la décision et devient testable : inline jusqu'à 400 lignes ou 40 000 caractères, bornes sur la taille de l'éditeur. Le compteur affiche le nombre exact.
- **`tok/s` ne divise plus par le nombre d'étapes.** `processor.ts` écrase les tokens du message à chaque `step-finish` alors qu'il cumule le coût ; la vitesse divisait donc les tokens de la **dernière** étape par les fenêtres de génération de **toutes** les étapes. Mesuré sur six messages réels, même modèle : 175,8 tok/s à une étape contre 7,8-16,2 tok/s sur 6-8 étapes. `generationTokensPerSecond` somme désormais les tokens des `step-finish`, donc numérateur et dénominateur décrivent la même durée (310,9 / 217,1 / 184,4 / 187,7 / 177,4 / 291,9 sur les mêmes messages).
- **Le coût affiché inclut les sous-agents.** La ligne ne montrait que la session courante : mesuré, un parent à 1,98 $ portait 1,32 $ d'enfants. `sessionCostTree` agrège les descendants, `formatCost` marque le total d'un `≈` dès qu'il agrège quelque chose — le prix vient d'une table de tarifs, jamais d'une facture.
- **L'état des gardes vit le tour, pas le step.** `guardFired`, `guardTokens`, `guardLastStep`, `guardTokensByName`, `guardMissingLogged` et `guardFiringPartID` étaient déclarés dans le corps de la boucle de step et repartaient de zéro à chaque appel : `limits.min_steps_between` ne pouvait jamais mordre, `limits.max_per_turn` valait un par step, et `since_last_tokens` ne cumulait rien — `long-turn-recheck` (40 000 jetons) ne pouvait pas tirer. Déclarés au-dessus de `while (true)`, à côté de `carried` et `idleContinues` qui avaient déjà le bon scope.

Vérifié : `bun typecheck` exit 0 (core et opencode) ; 18 pass sur `httpapi-sdk.test.ts` (dont le nouveau test de parité « une clé écrite après le démarrage s'applique »), 13 sur `auth`+`discovery`, 8 sur `token-speed`, 8 sur `prompt-usage`, 5 sur `prompt-paste`, 64 sur `test/guard`, 72 sur `test/cli/cmd/tui` ; A/B du correctif d'auth (sans l'appel de rafraîchissement le test échoue `Expected "sk-written-late" / Received undefined`) ; preuve de bout en bout dans un binaire 2.4.32 isolé : `PUT /auth/probe` → `GET /config/providers` rend la clé, et le journal porte `name=agents-md-recall reasons=step=1 (1) step=1 chars=421 guard injected`.

## [v2.4.31] - 2026-10-25

### Changed
- **`turn_plan` n'est plus un step à lui seul.** Mesuré sur la base vivante (943 sessions, 106 505 appels d'outils, 2026-09-08 → 2026-10-25) : `turn_plan` pèse **19,7 % de tous les appels d'outils** pour **5,9 % du texte**, et **2 279 steps** ne contiennent rien d'autre que cette déclaration — un aller-retour modèle complet pour un reçu. La cause est le protocole, qui réclamait une déclaration à **chaque** tour ; le bookkeeping est passé de 6,2 % des steps sur l'ancien harnais à **18,9 %** sur celui-ci. Trois changements : `declare()` ne réinitialise plus l'état `reminded` quand la déclaration est identique (sinon le plan ne pouvait plus jamais atteindre `settle`), un `samePlan()` compare les deux plans champ par champ, et l'outil répond `turn_plan unchanged: already in force` sans rien enregistrer. Le protocole demande désormais une déclaration **seulement quand le lot change**, dans le **même message** que les appels qu'elle nomme, et interdit explicitement la re-déclaration.
- **`inspect_batch` plafonne la charge qu'il rend.** C'était le **3ᵉ producteur de texte** du harnais — 4 726 appels, **39,4 M caractères**, **8 328 caractères par appel** — avec un plafond *par résultat* mais **aucun plafond sur la vague**, et sa sortie est re-envoyée à chaque step suivant de la session (coût amplifié mesuré ×161 sur l'ensemble des outils). La charge sérialisée est maintenant bornée à **8 000 caractères** : le résultat le plus long est raccourci d'abord, marqué `truncated`, et une note donne le pointeur de continuation (`Continue with a single target using offset= and limit=`). Si des extraits au plancher de 400 caractères ne suffisent pas, des résultats entiers sont élidés — dans l'ordre de taille — pour que le JSON reste **sous** le plafond et parcourable par l'arbre TUI ; aucun résultat n'est retiré de la structure.

### Fixed
- Une re-déclaration identique de `turn_plan` renvoyait la même confirmation qu'une vraie déclaration, ce qui rendait le doublon indistinguable d'un enregistrement : elle répond désormais `unchanged` avec un `metadata.unchanged` explicite.
- La sortie de `inspect_batch` pouvait dépasser 20 000 caractères malgré `maxCharsPerResult` (16 actions × 4 000), et rien ne bornait la somme : le plafond de payload la borne désormais quel que soit le nombre d'actions.

Vérifié : `bun typecheck` exit 0 ; 52 tests passent sur `inspect-batch.test.ts` et `turn-plan.test.ts` (dont quatre nouveaux sur le plafond de payload et trois sur la re-déclaration).

## [v2.4.30] - 2026-10-24

### Fixed
- **Le TTL du catalogue d'outils court désormais depuis le dernier usage, pas depuis sa construction.** Vérifié sur une session réelle en cours (« Pull et validation des composants Pstudio », 65 résolutions de l'agent `build`) : **52 hits (80 %)** à 26 ms médians, mais **13 misses** à 162 ms médians, dont **11 avec une clé strictement identique** à la résolution précédente et à ~11 minutes d'intervalle — signature d'une expiration, pas d'un changement de clé ni d'un long silence. La fenêtre était fixe : un catalogue construit à 06:40 expirait à 06:50 même s'il servait toutes les deux minutes. Le TTL est maintenant **glissant** (remis à zéro à chaque hit) : une entrée ne périme qu'après dix minutes d'**inactivité**, la validité réelle restant portée par la clé (modèle, agent, permissions, versions registre/MCP) et par la disposition d'instance. Test de non-régression ajouté (`le TTL court depuis le dernier usage…`) : 23 pass / 0 fail sur `tool-catalog*.test.ts`, `tsgo --noEmit` exit 0.

## [v2.4.29] - 2026-10-23

### Fixed
- **Le cache du catalogue d'outils durait moins longtemps que l'espacement réel entre deux prompts.** Le TTL de 30 s garantissait un miss à chaque tour dans l'usage normal : vérifié sur une session « Greeting » en cours, **quatre tours** espacés de 1 à 27 minutes, **quatre clés strictement identiques** (`…:interactive-tui:write:1:1:all-tools`, longueur identique) et **quatre `cacheHit=false`**. Ce n'était donc ni la clé ni l'unicité de l'entrée, mais l'expiration. La fraîcheur n'a pas besoin de ce filet : la clé porte le modèle, l'agent, ses permissions, l'allowlist stricte, la version du registre (compteur monotone `++catalogSequence`, donc toute reconstruction — rechargement de plugin compris — change la clé) et la version du catalogue MCP (incrémentée à chaque connexion/déconnexion/rechargement), et la disposition des instances vide de toute façon ce cache. TTL porté à **10 minutes**. Mesure avant/après, même session, deux prompts espacés de 45 s (au-delà de l'ancien TTL) : avant `cacheHit=false` (58 ms), après **`cacheHit=true`, 20 ms**, et la résolution passe de 154 à **21 ms**. `tsgo --noEmit` exit 0, 22 tests du catalogue passent.

## [v2.4.28] - 2026-10-23

### Fixed
- **Le cache du catalogue d'outils ne jette plus la version précédente.** Le cache gardait **une seule** entrée (`entries.clear()` à chaque construction), donc **alterner deux agents ou deux modèles repayait la construction à chaque tour**. Mesuré le 2026-10-23 sur une session alternant `build` / `plan` : quatre tours, **quatre `cacheHit=false`**, 61 à 77 ms de sélection puis 61-77 ms de résolution à chaque fois. Le cache conserve désormais jusqu'à quatre versions en LRU ; les clés étant déjà discriminantes (agent, permissions, modèle, versions du registre et du catalogue MCP) et le TTL de 30 s bornant la fraîcheur, seules des clés identiques sont servies. Même mesure après correctif : `cacheHit=false, false, true, true` — les tours 3 et 4 tombent à **30 et 24 ms** de résolution (`cacheHit=true`). Les outils ne sont résolus qu'**une fois par tour** : le surcoût entre deux appels modèle reste de quelques millisecondes hors modèle. Preuve : test de non-régression ajouté (`keeps several versions instead of dropping the previous one`, éviction LRU comprise), 22 pass / 0 fail sur `tool-catalog*.test.ts`, `tsgo --noEmit` exit 0.

## [v2.4.27] - 2026-10-23

### Changed
- **Les serveurs MCP démarrent à l'ouverture d'une session, plus au premier prompt.** L'assemblage du prompt est dominé par une seule section : `toolResolution`, elle-même bloquée par le démarrage des serveurs MCP. Mesuré sur cette machine (logs du TUI, `durationMs` de la section) : **5 695 à 11 160 ms à froid** contre **118 à 282 ms à chaud**, alors que toutes les autres sections (messageFiltering, goal, reminders, core, env, instructions, conversion) restent **sous 6 ms**. Sur un tour réel, `toolResolution` = **7 198 ms** sur 17,9 s de latence totale avant réponse. La cause : `MCP.status()` ne crée aucun client (il ne lit que l'état), donc rien ne préchauffait réellement MCP ; et les serveurs les plus lents (`web-browser` 5,6 s, `computer-use` 4,1 s, `agent-tools` 2,6 s) sont déjà connectés en parallèle, le plancher étant le plus lent. Le préchauffage est désormais déclenché par la **lecture du transcript** (`SessionHttpApi.messages`), une fois par instance, en tâche de fond : le coût tombe pendant que l'utilisateur lit la session, pas au début de son tour. `tsgo --noEmit` exit 0 ; mesure avant/après sur le même serveur et la même session.

## [v2.4.26] - 2026-10-23

### Fixed
- **Un revert dont la cible a disparu ne vide plus le transcript, et ne détruit plus le tour suivant.** Le TUI masque tout message dont l'id est supérieur ou égal à `revert.messageID` : quand la cible n'existe plus, **tout** est masqué et le panneau reste vide alors que la session a bien tourné. Mesuré le 2026-10-23 : une demande de revert arrivée pendant la purge d'une demande précédente a ré-armé une cible déjà supprimée (`msg_169b2c6df…` à 16:58:49, 30 ms après la purge), et le tour réussi qui suivait (`hi` → réponse, `finish=stop`, 38 923 tokens facturés) restait invisible. Pire, `revert.cleanup` aurait ensuite supprimé **ce tour et tous les suivants**, puisque tous les messages ont un id supérieur à la cible. Deux correctifs : côté serveur, `cleanup` détecte une cible absente et se contente d'effacer le revert (`revert target missing, clearing without removing`), sans rien supprimer ; côté TUI, un revert sans cible n'est plus considéré comme actif, donc rien n'est masqué. Vérifié de bout en bout : session à 2 messages, revert fantôme injecté, second prompt → **4 messages conservés**, `revert = null`, ligne de log attendue ; `tsgo --noEmit` exit 0.

## [v2.4.25] - 2026-10-23

### Fixed
- **Le préchauffage des clients MCP n'est plus payé par instance** (opt-in `OPENCODE_EXPERIMENTAL_MCP_WARMUP`). Chaque instance créée lançait tous les serveurs MCP pour « cacher » les 3,2 s de la première résolution d'outils. Or le TUI crée une instance **par dossier ajouté** à la liste de sessions, pour n'en lire que les sessions : mesuré le 2026-10-23 sur une instance réelle, **6 instances → 36 clients MCP** (6 par serveur), 12 sockets ouverts, **324 rechargements de skills** et le processus à **95 % de CPU** en continu, serveur HTTP injoignable — le harnais était inutilisable. Les clients se matérialisent de toute façon au premier usage : la chauffe redevient opt-in, et la même instance mesure désormais **0 à 6 clients MCP** selon qu'elle liste des sessions ou exécute un tour, 0 rechargement et **1 à 2 % de CPU**. Vérifié : `opencodev2 run` termine en 5,1 s (`error=false`, 1 instance → 6 clients, pas 36) ; TUI lancé sans argument : 18 lignes de log, 1 % de CPU ; `tsgo --noEmit` exit 0.

## [v2.4.24] - 2026-10-23

### Fixed
- **Le rechargement à chaud des skills ne boucle plus.** `setupWatchers()` fermait puis recréait tous les `fs.watch` à chaque rechargement. Or une cible « container » (un dossier `skills`) traduit **tout** événement en rechargement : recréer un watcher sur un dossier déjà surveillé émet un événement, donc un rechargement, donc un nouveau re-armement. Mesure : **324 rechargements** dans le log d'une session, serveur à **100 % CPU** et TUI à **87 %** pendant que l'utilisateur travaillait, sans aucune écriture dans les dossiers de skills (donc aucune cause externe). Le re-armement est désormais incrémental : on ne démonte que les répertoires disparus ou changés de nature, et on n'arme que les nouveaux. Le harnais redevient utilisable, et un vrai changement de skill déclenche toujours exactement un rechargement.

## [v2.4.23] - 2026-10-23

### Fixed
- **L'auto-update n'installe plus une version antérieure à celle qui tourne.** `Installation.latest()` rend le dist-tag du registre npm, et le paquet publié de ce fork retarde sur le binaire déployé (2.4.17 contre 2.4.22). `upgrade()` ne comparait que `InstallationVersion !== latest`, puis classait l'écart avec `getReleaseType` : `getReleaseType("2.4.22", "2.4.17")` → `"patch"`, donc l'auto-update du TUI (`worker.checkUpgrade`) lançait `npm install -g @lux-tech/opencode-ai@2.4.17` à chaque démarrage. Trace dans les logs npm : `npm list --global --depth 0` puis `npm install --global …@2.4.17` à 11:17 puis 11:33 le 23/10. La conséquence n'était pas cosmétique : 2.4.17 précède quatre correctifs du pivot Queue/Steer (`e136005e6`, `5cac915f7`, `2827e5e3f`, `1931b5bd4`), donc l'application se rétrogradait elle-même vers un binaire aux badges faux et à la session qui ne progresse pas. `Installation.isNewer(candidate, current)` n'accepte plus qu'un vrai `semver.gt` — une version non analysable (`local`) n'est jamais « plus récente », donc un build de dev n'est jamais remplacé par le paquet publié — et la garde de `upgrade()` passe dessus. Preuve : `bun test test/installation/installation.test.ts` 14 pass / 0 fail, dont les contrôles négatifs `2.4.17` contre `2.4.22` et `getReleaseType("2.4.22", "2.4.17") === "patch"` ; `tsgo --noEmit` exit 0.

### Added
- **Contrôle des lanceurs `opencodev2`.** `scripts/check-opencodev2-launcher.ps1` compare la version rendue par la commande nue **et** par l'exécutable à `packages/opencode/package.json`, et sort en code 1 avec `LAUNCHER-STALE` ou `EXE-DESYNC` sinon. PowerShell résout `.ps1` avant `.exe`, donc chaque `npm install -g` réécrit l'aiguillage vers le paquet npm : la commande nue peut annoncer une vieille version sans que rien ne le signale. Contre-épreuve jouée : un faux shim en tête de `PATH` rend bien `LAUNCHER-STALE` (exit 1), donc le contrôle détecte la panne au lieu de toujours répondre OK.

- **La CI de release ne compile plus de binding natif inutile.** `tree-sitter-powershell` déclare un script `install: node-gyp-build`, mais le paquet ne livre pas de dossier `prebuilds/` : la CI le compilait donc depuis les sources et échouait sur `spawn node-gyp ENOENT` (run `39951457274`, étape `setup-bun`). Or `src/tool/shell.ts` ne charge que les `.wasm` livrés dans le paquet — le binding natif n'a jamais été importé. Le paquet est retiré de `trustedDependencies` : ses scripts d'installation ne tournent plus, le `.wasm` reste disponible puisqu'il fait partie du tarball. `tree-sitter-bash` garde son entrée : il livre des `prebuilds/` et ne compile pas.

## [v2.4.22] - 2026-10-22

### Added
- **Compteur de boucles (rappels de regroupement), livré éteint.** `prepareStep` sait désormais combien d'appels outils la boucle précédente a émis, dans l'invocation en cours **et** sur le tour précédent (`previousTurnToolCalls`), et peut injecter un `<system-reminder>` invitant à regrouper lectures, recherches et éditions au lieu d'une boucle par appel. Mesure avant écriture (devdb, 51 640 steps) : 50,8 % des steps émettent exactement un appel, 56,1 % au plus un, moyenne 1,74 — le gaspillage est réel. Mesure après : **le rappel ne le corrige pas.** Deux A/B sur serveurs jumeaux, même code, même base, seule différence `OPENCODE_LOOP_COUNTER` : sur une tâche groupable (7 runs/bras) 2,07 appels/step avec rappel contre 1,79 sans, écart dans le bruit ; sur une tâche où l'appel unique est légitime (3 sessions de 3 tours/bras) 8,33 steps et 6,00 appels avec rappel contre 6,67 et 5,00 sans, et 92 % de steps à ≤1 appel contre 80 % — le rappel fait faire **plus** de steps. Le défaut est donc **éteint** ; `OPENCODE_LOOP_COUNTER=1` l'active pour qui veut l'essayer.

### Changed
- **Le bloc de compaction tient sur une ligne encadrée, sans flèche de pliage.** Il affichait deux lignes concurrentes — un spinner sous le prompt précédent, puis le titre dépliable — parce que les deux venaient de messages différents. Le libellé est désormais centré entre deux filets (`───── Compacted context ─────`), le fond de survol ne couvre que le libellé (les filets disent où commence le bloc, le fond où l'on clique), et l'état d'attente (`Compacting context`) partage la même forme sur le message de compaction lui-même, donc plus de ligne orpheline et plus de saut à l'arrivée du résumé. Preuve : trame de rendu réelle sur 60 colonnes, `bun test session-v2-compaction.view.test.ts` 5 pass, fond au survol vérifié au niveau des cellules (`captureSpans` + `mouse.moveTo`) et non par la trame texte, qui est identique avec ou sans fond.

### Fixed
- **Un steer déjà injecté ne s'affiche plus dans le transcript.** Il apparaissait en fin de tour, après la réponse. L'intercaler au bon endroit n'est pas fiable côté client : la position dépend de frontières de steps provider invisibles, et le prompt reste dans la liste des messages. Décision : une fois livré, il ne s'affiche nulle part — il n'est pas un tour (le run l'a consommé dans un tour déjà ouvert) et le montrer duplique un prompt déjà lu. Tant qu'il est en attente, le badge STEER fait le retour. `isInlineSteer` devient `isDeliveredSteer`, branché sur un rendu vide placé avant la branche utilisateur ; le composant `InlineSteer` et le calcul `inlineSteers` disparaissent (18 insertions, 66 suppressions). Preuve visuelle : capture TUI sur un run réel, 10 lignes `Read` rendues et 0 occurrence du marqueur du steer.
- **66 tests de `test/session` étaient bloqués par un trou du harnais, pas par un défaut du produit.** `SessionPrompt.layer` capture `Guard.Service` à sa construction (`prompt.ts:367`) ; les compositions de test ne fournissaient pas ce service, donc chaque prompt échouait en `Service not found: @opencode/Guard` — 142 erreurs sur 77 tests. Une couche inerte (`test/fixture/guard.ts`) est injectée dans les six compositions concernées. Mesure A/B, même suite, même drapeau `--timeout 30000`, seuls les patchs changent : **556 pass / 77 fail** sans eux (142 erreurs Guard), **622 pass / 11 fail** avec (0 erreur Guard). Le drapeau `--timeout` n'y est pour presque rien (554/79 sans lui, 556/77 avec) : le gain vient entièrement du stub. Les 11 échecs résiduels sont antérieurs et sans rapport (subtask metadata, sélection de skills Jev, working-state, snapshot race).

## [v2.4.21] - 2026-10-22

### Fixed
- **Le panneau de permission ne répondait plus à aucun de ses trois boutons (`Allow once`, `Allow always`, `Reject`).** Le panneau est alimenté par le flux d'événements **global**, qui porte les demandes de toutes les instances, alors que le `reply` était routé côté serveur par **un seul** dossier : celui du client. Un TUI lancé sans `--dir` n'en envoyait aucun (`attach.ts` renvoyait `undefined`), donc le POST tombait sur l'instance du cwd du serveur — `C:\jeanluc` au lieu de `C:\jeanluc\opencode-fork` — et répondait `404 PermissionNotFoundError`, que le `void` du client avalait en silence : l'écran restait identique quel que soit le choix. Mesure : `GET /permission` sans dossier → `[]` ; avec `?directory=C:\jeanluc\opencode-fork` → la demande pendante ; le même `POST …/reply` sans dossier → 404, avec le dossier → 200. Correctif en trois points : le serveur cherche le `reply` dans l'instance ambiante puis dans les autres instances vivantes (`replyAnywhere`, sans charger d'instance) avant de renvoyer 404 ; le panneau vise le dossier de la session concernée et affiche l'échec au lieu de le perdre ; `attach.ts` transmet le cwd au serveur **local** (un serveur distant garde `undefined`, son système de fichiers n'étant pas celui du client). Preuve : `bun typecheck` exit 0 ; 8 pass / 0 fail (routage du panneau, touches, `replyAnywhere`) ; 2 pass sur les routes de permission.
- **Le binaire installé annonçait la même version que celle du build, alors qu'il ne contenait pas le correctif.** `build.ts` force la version depuis `packages/opencode/package.json`, resté à 2.4.20 après la release ; deux binaires différents revendiquaient donc 2.4.20 et le numéro ne disait plus si le correctif était dedans. Mesuré : le binaire en place avant déploiement (`bin/opencode.exe.bak-…091616`) annonçait **déjà** 2.4.20, tandis que celui posé par npm à 06:13 (`…061343`) valait 2.4.17. Version portée à **2.4.21** pour donner au correctif sa propre identité. ⚠️ `sync-version --fix` **ne convient pas ici** : il aligne `package.json` sur le dernier tag Git (`v2.4.18`), donc il *descendrait* la version. Le registre reste à `latest = 2.4.17`, donc aucune collision. ⚠️ `postinstall.mjs` copie le binaire de plateforme épinglé (`optionalDependencies = 2.4.17`) après un `unlinkSync` de la cible et ne vérifie que le code de sortie de `--version` : un `npm install`/`npm update` de la méta écraserait ce build corrigé par le 2.4.17 publié — la publication d'une version corrigée reste nécessaire.

## [v2.4.20] - 2026-10-21

### Fixed
- **La régression du prompt est revenue par le bloc d'affichage des gardes (`Sending the prompt failed`), et cette fois le typecheck ne pouvait pas la voir.** Les commits d'affichage des tirs écrivaient `yield* (yield* Guard.Service).summary()` **dans le corps de `runLoop`** : le service était donc redemandé à l'exécution, dans le contexte du handler serveur qui ne fournit pas `Guard` ⇒ 500 `Service not found: @opencode/Guard` (err_f6c706d7), soit exactement la panne de la veille (err_fd391ce8) réintroduite autrement. Mesure du trou de typage : `const probe: Effect.Effect<A> = runLoop(...)` **compile** alors que `runLoop` exige `Guard.Service` — un `yield*` de service dans un corps d'`Effect.fn` est invisible au typecheck, donc seul l'exécution le révèle. Correctif : le bloc lit la capture `guard` faite à la construction du layer (`yield* guard.summary()`), et un test de câblage (`test/guard/wiring.test.ts`) verrouille la forme — une seule occurrence de `yield* Guard.Service` dans `src/session/prompt.ts`, à la construction. A/B sur les binaires : build du 17:33 (`err_f6c706d7`) exit 1 sans réponse ; 2.4.20 exit 0, « OK », `service=guard count=3 errors=0 validated=true init`.
- **L'installation globale restaurée après un `npm install -g @lux-tech/opencode-ai@2.4.17`.** Mesuré : l'installation du 2026-10-21 17:43 a remplacé le paquet par la version publiée 2.4.17, bloqué le `postinstall` (allow-scripts) et laissé `bin/opencode.exe` **absent** ; le lanceur n'aurait réparé qu'avec un 2.4.17 sans garde-fous. Réinstallé depuis le build 2.4.20 sur les trois copies (parent + `-windows-x64` + `-windows-x64-baseline`), SHA-256 identique partout. ⚠️ Un `npm install -g` du paquet **publié** (2.4.17) réécrit ces trois copies : la publication d'une version corrigée reste nécessaire pour que la distribution ne régresse pas.

## [v2.4.19] - 2026-10-20

### Fixed
- **Plus aucun prompt n'est rejeté par le serveur (`Sending the prompt failed. Open console for more details.`)** : l'injection des garde-fous (v2.4.18) lisait `Guard.Service` **dans le corps de la boucle** de `SessionPrompt` au lieu de la construction du layer ; la dépendance était donc effacée par le cast `runLoop(...) as Effect.Effect<…>` du site d'appel, le typecheck restait vert alors que `SessionPrompt.defaultLayer` ne composait pas `Guard.defaultLayer`. Le serveur — qui fournit `SessionPrompt.defaultLayer` sans passer par `AppLayer` — répondait à chaque prompt un 500 opaque `Unexpected server error (ref err_fd391ce8)` (cause journalisée : `Service not found: @opencode/Guard`), donc l'agent ne démarrait jamais. Correctif en trois points : `Guard.Service` est résolu à la construction du layer comme les autres services, `Guard.defaultLayer` entre dans la composition de `SessionPrompt.defaultLayer`, et le cast du site d'appel est retiré — le typecheck redevient le contrôle : avec la mutation (retrait de `Guard.defaultLayer`), `bun run typecheck` échoue bien sur `server.ts(210)` au lieu de passer. Vérifié de bout en bout sur le binaire reconstruit : `run --agent lean` rend « OK », exit 0, journal `service=guard count=3 errors=0 validated=true init` (auparavant exit 1 et le 500). Référence : `err_fd391ce8`, binaire déployé 2.4.18 du 2026-10-20 23:01.

## [v2.4.18] - 2026-10-20

### Fixed
- **La ligne d'injections ne s'annonce plus sur un tour de compaction.** Le message utilisateur qui déclenche une compaction ne reçoit jamais la part qui porte les sources : son prompt est rejoué dans un message **neuf** après le résumé. Comme la session reste occupée pendant tout ce temps, la ligne restait sur `core/instructions: injecting` pendant la compaction **et** le tour suivant. Le tour de compaction est désormais exclu de cet état, et la garde est un test. Mesure sur une session réelle (`ses_ea96c0057ffe…`, 2026-10-20) : message dont l'unique part est `compaction`, zéro source ⇒ l'ancien verdict annonçait une injection, le nouveau non.
- **L'attente de compaction dure jusqu'au résumé terminé, et non jusqu'à son début.** `summaryAfter` prenait le message du résumé pour preuve dès qu'il existait, soit 5 s après la part de compaction, alors que ce message est écrit avant d'être rempli : la ligne « Compacting context » s'effaçait presque aussitôt, laissant un fil muet devant un bloc `Compacted context` encore vide. Elle exige désormais `time.completed`. Mesuré sur la même session : message du résumé créé à 11:03:06, terminé à 11:04:05 — 59 s pendant lesquelles l'écran ne disait plus rien.
- **Le bloc `core/instructions` respire au-dessus du prompt.** Collé au panneau du message utilisateur, il se lisait comme sa dernière ligne. Une ligne vide l'en sépare (`marginTop`), vérifié par capture A/B de la TUI sur une session importée : instructions en ligne 9 sans le correctif, en ligne 10 avec.

## [v2.4.17] - 2026-10-19

### Changed
- **Le serveur détaché est remplacé au lancement quand sa version diffère.** Après un déploiement, l'ancien serveur répond toujours sur le port et la mise à jour restait sans effet : la 2.4.16 le signalait, mais laissait la remise en cohérence à une recette manuelle qu'aucune commande n'exposait vraiment. `ensureServer` arrête désormais le processus qui **tient le port** et relance un serveur neuf depuis le binaire lancé, puis attend qu'il réponde. Périmètre de l'arrêt étroit à dessein : le titulaire du port uniquement — jamais « tous les opencodev2 », sinon le démon et les autres serveurs de travail tombent —, seulement si son image est la nôtre (un port tenu par un autre programme n'est jamais tué, et une image illisible ne vaut pas autorisation), jamais un serveur engendré par la session, et gracieux (SIGTERM) avant d'être forcé. Les sessions hébergées par l'ancien serveur se terminent à cet instant : un redémarrage ne les transfère pas. Si la bascule échoue, l'écart est imprimé et le lancement continue sur l'ancien serveur.

## [v2.4.16] - 2026-10-19

### Added
- **Le client atteste la version du serveur qui le sert.** Après un déploiement, l'ancien serveur détaché répond toujours et `ensureServer` le réutilisait sans regarder ce qu'il sert : la mise à jour restait **sans effet, en silence**. Le serveur publie pourtant sa version (`GET /global/health` rend `{ healthy, version }`), que le client lit désormais (`cli/cmd/tui/server-version.ts`) : l'écart est imprimé avant le démarrage de l'interface, et le pied de la barre latérale affiche la version du serveur à côté de celle du binaire, en `warning` avec `restart required` quand elles diffèrent. La valeur est relue à chaque ouverture du flux, donc un serveur relancé entre deux connexions se voit sans relancer la TUI. Une lecture ratée — injoignable, auth, corps illisible, champ absent — vaut `unknown`, **jamais** « aligné ». Aucun processus n'est arrêté ni redémarré : le défaut est **rapporté**, l'ancien serveur reste maître de sa session.

## [v2.4.15] - 2026-10-19

### Fixed
- **Un bootstrap demandé pendant une passe en vol n'est plus servi par cette passe.** Les bootstraps concurrents de la TUI (événement `server.instance.disposed`, appel explicite du dialogue, reconnexion du flux) partageaient une promesse de module : un appelant qui arrivait **après** un changement d'état recevait la passe déjà commencée, donc un magasin de sessions lu avant cet état. Ils passent par un `createSingleFlight` (`session-scope.ts`) : la passe en vol n'est jamais réutilisée, un appelant en attente obtient **une** passe suivante, partagée par tous ceux qui ont fait la queue, et une passe en échec ne bloque plus les appels ultérieurs. Le magasin n'est toujours jamais écrit dans le désordre.

## [v2.4.14] - 2026-10-19

### Fixed
- **Une erreur réseau ou DNS est réessayée.** `getaddrinfo ENOTFOUND opencode.ai` n'a ni statut HTTP ni marque de retry du SDK : `retryable()` sortait sur `if (!isRetryable && !transient)`, donc la session s'arrêtait au premier incident au lieu de réessayer. Les motifs de transport sont lus dans le texte **aussi** dans la branche `APIError` (un SDK peut envelopper une sortie réseau avec `isRetryable: false`), et la liste s'étend à `enotfound`, `getaddrinfo`, `ehostunreach`, `enetunreach`, `econnaborted`, `esockettimedout`. Le plafond reste 10 tentatives, backoff 2 s ×2 plafonné à 30 s.
- **Ajouter une clé API à un fournisseur ne vide plus la liste des sessions.** Le dialogue enregistre la clé, appelle `instance.dispose()` puis `sync.bootstrap()`, et `bootstrap` écrivait `setStore("session", reconcile(sessions))` avec la **seule** page du dossier de lancement : les sessions des dossiers ajoutés disparaissaient, et leurs compteurs restaient à **0** jusqu'au redémarrage, car `loadedDirectories` les marquait encore comme lus. `bootstrap` **fusionne** désormais sa page avec le magasin existant (`mergeSessions`, dédoublonnage et tri par `id`) et efface les marques de lecture avant de réhydrater ; le retrait d'un dossier reste le travail de `session.refresh()`, et les deux bootstraps concurrents (événement de disposal + appel du dialogue) sont sérialisés.
- **La TUI relit son état après un redémarrage dur du serveur.** Un `bun --watch` qui relance le serveur n'émet pas `server.instance.disposed` : la TUI se reconnectait au flux sans jamais relire, et la liste des sessions restait figée jusqu'à une action de rafraîchissement. Le flux rouvert le signale maintenant — compteur `reconnects` incrémenté **seulement si le flux avait déjà servi**, pour que la première connexion ne paie pas un second `bootstrap` — et la synchronisation relit son état (`shouldRebootstrapOnReconnect`).
- **Le rappel d'auto-continuation ne pousse plus à clore un objectif déjà clos.** La consigne « verify it and call complete_objective now » était injectée sans regarder l'état de l'objectif : après une complétion, le modèle rappelait l'outil, qui ne rendait qu'un « Objective already completed. » — un tour brûlé, en contresens avec la carte « This objective is achieved. Do not redo it. ». La dernière consigne du rappel dépend désormais du statut réel (`goalState.status === "completed"`).

### Changed
- **Les suivis de sous-agent ont une vraie icône.** « Waiting/Checking/Stopping subagent… » était préfixé par l'icône `│` du bloc `task`, qui se lisait comme un `|` égaré. Chaque action a son glyphe (`◷` attente, `⌕` vérification, `■` arrêt), une délégation ordinaire garde `⇢`, et la ligne terminée dit le résultat (« Subagent finished / checked / stopped ») au lieu de répéter l'action.
- **Le bloc d'injections quitte `◆` pour `≡`,** et le glyphe s'efface pendant l'injection : la ligne affiche alors le **spinner seul**, puis `≡ core/instructions: N sources ▸` une fois posé, au lieu de porter les deux.
- **Le fragment core interdit la narration et n'exige qu'un rapport final** (`session/prompt/core.txt`, version 8) : pas de commentaire de plan, d'intention, de progression ni du pas suivant entre les actions, et un unique rapport en fin de session — résultat d'abord, puis ce qui a changé, ce qui a été vérifié, ce qui reste. Le raisonnement qui n'est pas un livrable ne se produit plus.

## [v2.4.11] - 2026-10-18

### Changed
- **`opencodev2` lancé sans commande démarre le serveur *et* ouvre la TUI attachée à lui.** Le défaut servait seul : on obtenait bien le rechargement à chaud, mais aucune interface. Désormais, devant un **terminal**, le CLI engendre le serveur (**détaché** — il garde ses veilleurs armés pendant que la TUI tourne, survit à sa fermeture, et une seconde invocation s'y rattache au lieu d'en démarrer un autre), puis attache la TUI à son adresse ; les options d'écoute de la ligne (`--hostname`, `--mdns`, `--mdns-domain`, `--cors`) sont transmises au serveur engendré, et `--port` lu pour l'URL d'attache. **Sans terminal** (pipe, script, CI), une TUI ne peut pas s'afficher : le CLI sert en tête-à-tête, comme avant. La règle reste **pure et testée** (`resolveDefaultMode` prend le TTY **en entrée**, `cli/default-command.ts`) ; un nom de commande, un dossier de projet et les options du TUI (`-s`, `--model`…) gardent leur sens. L'aide du défaut (`start opencodev2 tui`) annonçait l'inverse de ce que faisait la ligne de commande : elle dit maintenant `start the server and the tui`.

### Fixed
- **Modifier une skill sur le disque recharge enfin le catalogue — y compris sur le binaire installé.** Cause racine mesurée le 2026-10-18 : `fs.watch(racine, { recursive: true })` armé **dans le processus du harnais** ne livre qu'un **premier niveau** — créer `skills/zz-sonde/SKILL.md` n'arrivait au rappel que comme l'entrée nue `skills`, qu'aucun filtre ne retient (`isSkillFile` = `/[/\\]SKILL\.md$/i`), donc `revision` ne bougeait jamais et `count` restait figé ; la même sonde exécutée seule livrait bien le nom imbriqué, ce qui a écarté tour à tour le runtime (bun embarqué 1.4.2, identique au local), les filtres, les racines et un binaire périmé. Les veilleurs sont maintenant **non récursifs** et armés sur les racines, sur chaque **conteneur** de skills (`skill`, `skills` de chaque racine et de chaque `skills.paths` configuré) et sur **le dossier de chaque skill** — un changement à l'intérieur d'une skill ne change pas l'entrée de son parent, il fallait donc la surveiller elle ; la classification de l'événement (« l'entrée nue d'un conteneur = recharger », les fichiers de configuration, les écritures sans rapport comme les `-wal` SQLite) est extraite en fonction pure `watchEventKey`, avec 6 tests. Vérifié en mode source sur un serveur neuf : 197 skills, **207 veilleurs armés en 146 ms, 0 échec** d'armement, puis création d'une skill → `revision=1`, **édition d'un `SKILL.md` → `revision=2` (cassé avant)**, édition d'`opencode.jsonc` → `revision=4` (non régressé), suppression → `revision=5` et `count` 197 → 196.
- **Une skill dont le frontmatter n'est pas du YAML valide ne disparaît plus du catalogue au rechargement.** gray-matter 4.0.3 tient un cache de processus indexé par le **texte source** et le remplit **avant** de parser : quand le YAML est invalide — une valeur contenant « : », ce que `fallbackSanitization` sait rattraper — l'objet brut reste en cache, et **le parse suivant rend `{}` au lieu de lever**. Le repli ne s'exécute donc jamais et le fichier est lu comme s'il n'avait pas de frontmatter. Mesure : le serveur 2.4.10 démarre à **199** skills et n'en garde que **196 dès le premier rechargement**, puis reste à 196 (journal `count=199 init` puis `count=196 init` / `revision=1 reload`) ; les trois perdus (`opencode-native-tool`, `windows-app-wont-start`, `windows-spawn-forensics`) existent sur le disque, le scan les voit (199 correspondances, vérifié hors service), et ils se parsent **sans erreur** au démarrage — d'où l'A/B décisif : trois appels au `parse` du même fichier rendent successivement le nom, le nom, puis vide. `ConfigMarkdown.parse` passe désormais des options explicites, ce qui **écarte le cache** de la bibliothèque (résultat identique sur six fichiers de contrôle : mêmes clés, même contenu, même extrait). Tests : re-parsing du même fichier (`test/config/markdown.test.ts`) et skill à valeur contenant « : » qui survit à `Skill.reload()` (`test/skill/skill.test.ts`) — les deux **échouent sans le correctif**.
- **Un `SKILL.md` écarté faute de nom se dit enfin.** Le chargeur sautait sans un mot tout fichier dont le frontmatter n'a pas de `name` : huit skills de ce poste restaient invisibles dans le catalogue sans aucune trace nulle part. Chaque saut est maintenant journalisé avec son chemin.

## [v2.4.10] - 2026-10-18

### Fixed
- **`opencodev2` lancé sans commande sert désormais, même accompagné des options du serveur.** Le critère qui décidait d'insérer `serve` cherchait « un jeton qui ne commence pas par un tiret » : la **valeur** d'une option n'en a pas, donc `opencodev2 --port 4099` — un appel normal du serveur — était pris pour une commande et démarrait le **TUI** (mesuré le 2026-10-17 sur le binaire déployé : `--port 4099` rendait le TUI, `serve --port 4097` servait). Le discriminant est désormais « **aucun positional** », avec l'arité des options du serveur (`--port`/`--hostname`/`--mdns-domain`/`--cors`/`--log-level` consomment le jeton suivant, `--mdns`/`--print-logs`/`--pure` non, `--clé=valeur` porte sa valeur). Décision extraite en fonction pure testable (`cli/default-command.ts`, 7 tests) ; l'aide, la version, un nom de commande, un dossier de projet et les options du TUI gardent leur sens. Compter sur le serveur par défaut, c'est aussi compter sur le **hot reload** de ce qu'il sert — skills, agents, plugins, instructions — qu'une session TUI ne recharge pas.
- **Le paquet npm installe un lanceur Node au lieu d'un faux `.exe`.** Le point d'entrée `bin/opencode.exe` était un **script shell de 346 octets** que `postinstall` devait remplacer ; quand le gestionnaire n'exécute pas les scripts d'installation (Bun sans approbation, pnpm par défaut, `--ignore-scripts`), Windows refusait le fichier avant tout message : « The specified executable is not a valid application for this OS platform ». Le point d'entrée est maintenant `bin/opencodev2.mjs`, portable, qui **répare** (rejoue la résolution du postinstall), **exécute**, et **dit quoi faire** s'il ne peut pas.

> Les versions 2.4.8 et 2.4.9 n'ont été que des builds locaux de vérification : elles n'ont été ni taguées ni publiées, et leurs correctifs sont repris ici.

## [v2.4.7] - 2026-10-15

### Fixed
- **Le fork ne propose plus les modèles du palier gratuit d'`opencode`, qui ne peuvent pas répondre.** Le sélecteur offrait `opencode/deepseek-v4.1-flash-free`, et l'utilisateur tombait dessus pour recevoir un refus. Ce palier est fermé côté serveur pour tout client autre que le client officiel — refus mesuré trois fois : sans credential, avec une clé Zen créée sur le compte, et par le client officiel 1.18.58 sur une configuration isolée, tous rendant `403 FreeTierError` (un quatrième modèle gratuit, `ling-3.0-flash-fin-free`, rend `400 Model is unavailable`). Le chargeur `opencode` écarte désormais les modèles à coût nul **dès qu'un credential est présent**, et garde les modèles payants — ceux-là répondent dès que le compte est approvisionné (`402 Insufficient account funds` en attendant). Sans credential, le comportement est inchangé : le fournisseur reste listé, car c'est par lui qu'on atteint la saisie de clé. Mesure sur le binaire déployé, avec la clé réelle : `opencode` expose 74 modèles, dont **0** `-free`.

## [v2.4.6] - 2026-10-15

### Added
- **Le fournisseur `opencode` (Zen) a enfin une méthode d'authentification.** `ProviderAuth.methods()` ne remplit sa carte que depuis les hooks `auth` des greffons, et aucun n'en déclarait pour lui : la commande d'authentification ne pouvait donc enregistrer aucun credential Zen, et le fournisseur restait cloué à la clé anonyme. Nouveau greffon `plugin/opencode.ts` (méthode `api`, `label: "API key"`), enregistré dans `INTERNAL_PLUGINS`. Vérifié en bout de chaîne sur le binaire déployé : `/provider/auth` rend `opencode -> {"type":"api","label":"API key"}`.

### Fixed
- **Un credential d'authentification vide ne vaut plus authentification.** Le chargeur `opencode` comptait n'importe quelle entrée de `auth.json` comme valide : avec une clé vide, le fournisseur était réputé configuré et la requête partait **sans aucun en-tête `Authorization`** — le défaut était silencieux. La condition exige désormais une clé ou un jeton non vide. Le catalogue garde son contrat : sans credential le fournisseur reste listé avec ses seuls modèles gratuits, un catalogue vide le supprimant de la liste.
- **La voie catalogue (v2) n'expose plus de modèles inservables sans credential.** Le greffon `core/src/plugin/provider/opencode.ts` ne désactivait que les modèles payants et laissait les modèles gratuits activés ; or le palier anonyme est fermé côté serveur — mesuré le 2026-10-15 : `Bearer public` rend 403 `FreeTierError` pour toutes les variantes d'en-tête essayées, et le client officiel 1.18.58 sur une configuration isolée reçoit le même refus. Sans credential, tous les modèles sont donc désactivés ; le fournisseur, lui, reste listé (le catalogue ne filtre les fournisseurs que sur leur propre `enabled`).

## [v2.4.5] - 2026-10-12

### Fixed
- **Une compaction demandée par l'agent ne termine plus son propre tour.** L'outil `compact` créait sa part avec `auto: false`, et `session/compaction.ts` n'émettait le message de reprise synthétique (`compaction_continue`) que si `result === "continue" && input.auto`. Un agent qui compactait son contexte en plein chantier abandonnait donc le tour qu'il venait de protéger, et la session restait inerte jusqu'à une saisie humaine — mesuré le 2026-10-11 : résumé écrit à 00:05:16, session vide jusqu'à 00:06:45. Un flag `autocontinue` est désormais porté par `MessageV2.CompactionPart`, propagé `create()` → part → `prompt.ts` → `process()`, où il est traité comme équivalent à `auto` pour l'émission de la reprise. Une compaction demandée par l'utilisateur ou déclenchée par le seuil reste `auto: false` et attend toujours l'utilisateur.

### Added
- Deux tests de régression dans `test/session/compaction.test.ts` : `autocontinue` relance le tour même avec `auto: false`, et une compaction sans ce flag n'émet toujours aucun message de reprise.

## [v2.4.4] - 2026-10-11

### Fixed
- **Modifier `opencode.jsonc` recharge les serveurs MCP sans redémarrer le daemon.** Le veilleur de configuration MCP était armé depuis le constructeur de la couche, mais ses racines venaient de `Config.directories()`, qui exige un `InstanceRef` actif : l'appel échouait, `catchCause` avalait l'échec, et **aucun veilleur n'existait**. Mesuré sur les 12 journaux de daemon de la journée : pas une seule ligne « MCP config watchers active », et l'entrée `mcp` ajoutée à `opencode.jsonc` n'était prise en compte qu'après un redémarrage complet (le serveur `agent-tools` est apparu ainsi, jamais rechargé à chaud). Les racines incluent désormais `Global.Path.config`, un échec d'armement est journalisé au lieu d'être tu, et l'armement est **paresseux** — re-tenté au premier usage réel et ré-armé quand le jeu de racines change — exactement le motif des modules agent et skill, ce qui explique que leur rechargement à chaud fonctionnait déjà, `.opencode` d'un dépôt local compris.

### Added
- Test de régression dans `test/mcp/lifecycle.test.ts` : un serveur **ajouté** au fichier de configuration est connecté après rechargement, sans redémarrage. Seul le cas « serveur existant modifié » était couvert.

## [v2.4.3] - 2026-10-11

### Fixed
- **La publication npm du fork n'est plus partielle sous Windows.** `script/build.ts` faisait `rename(src → dist/bin/opencode.exe)` pour la rotation : le binaire de la plateforme hôte quittait `dist/<paquet>/bin/`, et `publish-fork.ts` saute alors ce paquet (garde `binExists`) — d'où la release 2.4.2 publiée à 11/13 le 2026-10-11 (`windows-x64` et `-baseline` manquants, méta `latest` alors inutilisable sur Windows x64 : `script/postinstall.mjs:129` lit `optionalDependencies[name]` et sort si absent). La rotation sauvegarde l'ancien binaire puis **copie** (jamais déplace) le nouveau. Unix utilisait déjà `copyFile`, la CI n'était donc pas affectée.
- **`publish-fork.ts` reprend après une interruption au lieu d'échouer.** `npm publish` refuse de republier une version existante (403 `EPUBLISHCONFLICT`) ; le script traite désormais ce cas comme « déjà publié » et poursuit la boucle, au lieu de l'abandonner. Une relance après coupure réseau ou dépassement du délai du terminal termine la publication (cas réel : 8/13 publiés, relance ⇒ 13/13).

### Changed
- Version 2.4.3. `latest` de `@lux-tech/opencode-ai` pointe dessus (la méta 2.4.2, incomplète, n'est plus servie par défaut). Contrôle positif : installation dans un préfixe propre, binaire 243 Mo résolu par `postinstall.mjs`, `opencodev2 --version` → `2.4.3`.

## [v2.4.2] - 2026-10-11

### Changed
- **La règle « recherche web d'abord » du prompt général devient conditionnelle.** `session/prompt/task-specific/general.txt` portait une règle absolue (`critical="true"` : « ABSOLUTE RULE: Before writing code, modifying a file, or answering a technical question, you MUST first search online ») qu'un agent généraliste ne peut pas suivre sans gaspiller : elle s'applique même quand la réponse est connue, locale ou d'opinion — et elle portait déjà ses propres exceptions, donc elle se contredisait. Remplacée par une politique conditionnelle : chercher le web **seulement** quand le fait est vérifiable, externe et incertain (versions, prix, API, lois, actualité), jamais quand le dépôt local est la source de vérité. Le workflow passe à `mandatory="false"` (lire les artefacts locaux et charger les compétences d'abord, valider par test/mesure à la fin) et la règle n'est plus `critical`. `research.txt` (type de tâche « research ») reste inchangé : y chercher le web est le métier de la tâche. Preuve de déploiement : sonde A/B sur les binaires 2.4.1/2.4.2 (`VERIFY WHEN CHECKABLE` : présent/absent ; `ABSOLUTE RULE` : absent/présent).

## [v2.4.1] - 2026-10-11

### Fixed
- **Le watchdog d'inactivité de stream ne tue plus un tour sain pendant qu'une question attend la réponse de l'opérateur.** Livré en 2.4.0 **armé par défaut** (300 000 ms, mesuré à partir du premier événement), il supposait que l'attente d'un humain se produit « avant le premier événement ». C'est faux : l'appel d'outil `question` est lui-même un événement du stream, donc le temps de réflexion qui suit est un trou inter-chunk comme un autre — constaté ici, un tour sain est mort sur `stream produced no event within 300000ms` pendant que l'opérateur répondait. La borne ne peut pas distinguer « attend l'utilisateur » de « fournisseur bloqué » : le watchdog est désormais **opt-in** (`OPENCODE_EXPERIMENTAL_STREAM_TIMEOUT_MS`), et `OPENCODE_DISABLE_STREAM_TIMEOUT` reste le coupe-circuit absolu. **Impact : une borne explicitement voulue doit maintenant être armée à la main.** C'est exactement le risque que l'objection `H8-O1` des verdicts v2.4.0 annonçait.
- **`packages/enterprise/src/custom-elements.d.ts` ne bloque plus le hook `pre-push` sur un clone Windows.** Le fichier était versionné en **symlink** (mode 120000) ; quand `core.symlinks=false`, git le matérialise en fichier texte contenant le chemin cible, d'où `TS1128` et l'échec de `bun typecheck` dans `pre-push` — tout `git push` sans `--no-verify` était refusé depuis ce poste. Remplacé par une référence portable (`/// <reference path>` + `export {}`), équivalente pour le typage.

## [v2.4.0] - 2026-10-11

### Changed
- **Performance d'exécution du harnais — 8 goulots indépendants de la vitesse du modèle.** Programme `docs/releases/v2.4.0/`, items `H1..H8`, chacun spécifié, validé par un verdict indépendant, implémenté et mesuré.
  - **H1 — un seul appel provider par round d'outils.** `session/llm.ts` passe désormais `stopWhen: stepCountIs(n)` au SDK ; la boucle native enchaîne les rounds d'un même tour au lieu de relancer un `streamText` complet à chaque round. Mesuré : `1` invocation pour `N` rounds (contre `N`), `llm.calls` 3→2 et 4→2 ; une seule invocation produit un seul message assistant. `session/processor.ts` et `session/prompt.ts` suivent le budget global au tour (`carrier.steps`, `hasToolCalls` ne compte plus que les parts d'outil non terminées).
  - **H2 — cache de prompt explicite pour la famille openai-compatible.** `provider/transform.ts` émet un point de cache pour le provider réellement servi (le modèle en service, `opencode-go/deepseek-v4.1-flash`, n'en recevait aucun : `applyCaching` ne couvrait qu'Anthropic/Claude/Alibaba). Le rejeu live contre l'API distante reste à exécuter par l'opérateur (aucun credential `opencode-go` local) — voir `items/H2.md` §7.2.
  - **H3 — préfixe système stable, donc cacheable.** L'horodatage (`session/system.ts`) et l'état de santé MCP (`session/prompt.ts`) sortent du segment système mis en cache et rejoignent le segment `volatile`. Vérifié : préfixe **octet-identique** entre deux tours tant qu'aucun fichier d'instruction ne change ; une bascule de santé MCP ne réécrit plus le préfixe.
  - **H4 — un seul spawn git par étape.** Le porteur de snapshot est transmis entre étapes au lieu d'être recréé : captures `write-tree` ~2N → **≤ N+1** par tour, revert/undo préservés.
  - **H5 — découverte des fichiers d'instruction mémoïsée.** `session/instruction.ts` mémoïse les chemins découverts et étend la sentinelle à `~/.claude/CLAUDE.md` et aux hôtes de `config.instructions`. Appels disque de découverte **160 → 76**, avec invalidation prouvée par test (un fichier ajouté en cours de session est vu au step suivant).
  - **H6 — session shell persistante.** Le prompt annonçait « persistent shell session » alors qu'un interpréteur neuf était démarré à chaque commande (~273 ms de `pwsh` par appel sous Windows). Une session shell gardée fait tomber une rafale de 5 commandes de **1966 ms à 75,6 ms**. `cwd` hors de la clé de session (repositionnement à chaque commande), respawn sur changement de `shell`/`env` ou process mort.
  - **H7 — injections de contexte dédupliquées.** L'objectif et la DoD n'étaient injectés qu'une fois chacun, contrairement au diagnostic initial ; la redondance réelle (capsule de rétention doublée, surface de working-state dupliquée) est supprimée : `holdings-capsule.ts` fusionne dans `context-ledger.ts`.
  - **H8 — retry non destructif et timeout d'inactivité de stream.** Un stream ayant déjà émis du texte n'est plus relancé depuis zéro (`ctx.streamed` + `Effect.retry({ while: () => !ctx.streamed })`) : plus de re-facturation du travail streamé. Un timeout d'inactivité est armé **après le premier événement** (défaut 300 000 ms, débrayable par `OPENCODE_DISABLE_STREAM_TIMEOUT`), jamais pendant le raisonnement initial.

### Fixed
- **Les modèles de décision JEV sont enfin sélectionnables.** `GET /global/jev/models` (nouveau : `groups/global.ts`, `handlers/global.ts`) sert le catalogue System One de l'hôte Jev configuré — la liste `/v1/models` de l'hôte quand il répond, les modèles documentés du preset sinon, avec la raison dans `error` quand l'hôte n'a pas répondu (`src/jev/catalogue.ts`). Le sélecteur `/decision-model` ouvre une section « Jev decision models (…, System One) » avant les modèles de chat : choisir un modèle System One épingle `jev.provider`/`jev.model` et **vide** `jev.decision_model`, c'est-à-dire le seul état où JEV est réellement interrogé. Mesuré le 2026-10-11 avec la clé Codiv : `POST /v1/systemone` + `openjev-latest` ⇒ HTTP 200 (`openjev-0.1`), là où `POST /v1/chat/completions` + `openjev-latest` ⇒ HTTP 404 (« Available: diffusiongemma-26b ») — un hôte Jev n'est pas un provider de chat, donc `provider.list` ne pouvait structurellement pas le montrer.
- **Un modèle de chat choisi remplace JEV : confirmation explicite.** Quand un hôte Jev est authentifié, sélectionner un modèle de chat demande confirmation (`DialogConfirm`) au lieu d'écarter le transport System One en silence ; et un hôte sans clé affiche une ligne « Jev (System One): no key in CODIV_API_KEY » sélectionnable, au lieu du repli silencieux qui a masqué un endpoint mort pendant des semaines.

### Fixed
- **Définir le modèle de décision ne démonte plus le harnais.** `PATCH /global/config` appelait `disposeAllInstances` pour tout changement : les instances étaient reconstruites, le tour en cours avorté (`error=Aborted process`, journal du 2026-10-11 à 10:07:59) et la liste des sessions vidée. Un patch qui ne touche que `jev` (`Config.hotReloadablePatch`) invalide désormais le cache de config de chaque instance en place (`InstanceStore.directories()` + `Config.invalidate`), ce qui suffit — chaque décision relit `Config.get()`. Aucun autre chemin ne change.
- **La liste des sessions ne se vide plus après un `server.instance.disposed`.** `context/sync.tsx` : `loadedDirectories` n'était jamais vidé, donc `hydrateAddedDirectories` sautait les dossiers déjà lus alors que `bootstrap` venait de remplacer le store par le seul dossier de lancement. Mesuré : `+/opencode-fork 0` dans la barre alors que `opencodev2 session list` en listait 82, et le panneau vide pour la session reprise.
- **Un `decision_model` vidé est supprimé du fichier, pas laissé vide.** `ConfigJev.writableDecisionModel` transforme `""` en suppression (`patchJsonc` retire la clé), comme `shell` le fait déjà.

## [v2.3.74] - 2026-10-10

### Fixed
- **L'audit JEV d'une compaction ne tronque plus le résumé (faux positifs `missing=`).** `session/compaction.ts` construisait l'état soumis à Jev par `clampState([jevDigest, "SUMMARY:\n" + summary])`, avec un plafond unique de 8 000 caractères. Sur une session longue le digest seul atteint ce plafond (mesuré : digest 13 363 caractères tronqué à 8 000), donc le résumé était entièrement coupé de l'état et Jev réfutait les 12 ancres alors qu'il ne les voyait pas — `anchors=12 missing=[c1..c12]` dans le journal. Mesure en base après compaction réelle : le résumé conservait en fait 18 des 20 ancres et les 12 sections du gabarit. Nouveau helper `JevCompaction.auditState(summary, digest)` : le résumé — l'objet sous test — passe en tête et n'est jamais tronqué, seul le digest (contexte) est plafonné à son propre budget. 4 tests ajoutés dans `test/jev/compaction.test.ts`.

## [v2.3.73] - 2026-10-10

### Added
- **OpenCode Zen rejoint les hôtes Jev sélectionnables, avec le modèle gratuit `jev-1.13-free`.** `jev/client.ts` : troisième preset (`base_url` `https://opencode.ai/zen`, modèle `jev-1.13-free`, clé `OPENCODE_GO_API_KEY`), donc `jev.provider: "opencode-zen"` suffit à faire tourner les hooks Jev (skills, tools, guard, relevance, intake, review, route, plan, compaction, untrusted) sans abonnement tiers. Zen n'expose pas ce modèle dans son catalogue de chat — il est absent de models.dev, donc `opencode models` ne le liste jamais — mais l'API System One le sert : appel réel mesuré le 2026-10-10 (`{"model":"jev-1.13-free","answers":{"is_urgent":{"type":"noul","noul":0.95}},"usage":{"input_tokens":286,"output_tokens":23}}`, HTTP 200).

## [v2.3.72] - 2026-10-10

### Fixed
- **L'outil `compact` n'était enregistré dans aucun profil.** `tool/registry.ts` : `CompactTool` était instancié mais absent du tableau `builtin`, donc l'outil n'entrait jamais dans le catalogue résolu (mesuré sur la session réelle : `catalogTools=123 selectedTools=37` sans `compact`, alors que la permission `compact: allow` était bien résolue). L'agent ne pouvait donc pas piloter sa compaction — seul le seuil automatique agissait. Le déclarer dans `always_tools` ou l'autoriser par permission restait sans effet : `always_tools` n'élit qu'un outil déjà présent au catalogue.

## [v2.3.71] - 2026-10-10

### Changed
- **Un obstacle dont la remédiation est évidente doit être corrigé, pas rapporté.** `session/prompt/core.txt` : la puce de périmètre précise qu'un obstacle dont le correctif est évident, réversible et peu coûteux s'applique au lieu d'être présenté comme une limite — rapporter un obstacle qu'on pouvait lever est un échec d'initiative ; la phrase redondante de l'identité est retirée (compression : 1 606 → 1 536 tokens, sous le plafond de 1 600). Dans la configuration, `agents/lean.md` reçoit le bloc `<obstacles>` équivalent **et** l'exposition de l'outil natif `compact` (`tools: { compact: true }`), dont ce profil était privé — obstacle à remédiation évidente, corrigé plutôt que documenté.

## [v2.3.70] - 2026-10-10

### Added
- **Un seul modèle de décision, choisi dans le TUI, pour toutes les fonctionnalités qui demandent un avis à un modèle.** `src/decision/model.ts` devient le point de résolution unique : `jev.decision_model` (un id de modèle du harnais, forme `providerID/modelID`) gagne, puis l'override du site d'appel, puis le meilleur modèle gratuit auto-choisi — ce dernier préservant le comportement antérieur à l'octet près quand rien n'est configuré. Tous les hooks Jev (skills, tools, guard, relevance, intake, review, next action, compaction, route, plan, complexity, untrusted) et toutes les passes de scoring du harnais (sélection de skills, extraction mémoire, synthèse épisodique, réflexion) passent par lui. Nouveau `src/jev/harness.ts` : quand un modèle de décision est configuré, les questions System One sont rendues en une requête de chat et les réponses reparsées dans le même `JevSchema.Response`, donc aucun endpoint, aucune clé ni provider System One n'est requis ; sans modèle configuré, le transport System One reste inchangé. Nouvelle commande TUI `/decision-model` (`decision.model`, catégorie Agent) : `provider.list` → sélection, persistée via l'API de config globale pour prendre effet à chaud. Borne partagée `DEFAULT_HOOK_TIMEOUT_MS = 15 s` (dimensionnée pour un modèle de chat) et lots de questions en une seule vague (`MAX_CONCURRENT_CALLS = 10`).

### Fixed
- **Les sessions d'un dossier ajouté apparaissent au démarrage, quel que soit le dossier de lancement du binaire.** Depuis `77ae24463` (`perf(startup)`), `sync.listSessions` ne lisait plus que le dossier de lancement : un dossier ajouté à la liste n'était qu'une ligne vide à ouvrir, et ses sessions n'arrivaient qu'à l'ouverture — ou par les événements quand l'une d'elles travaillait, ce qui faisait apparaître le dossier occupé et laissait les autres vides (constaté en lançant depuis `C:\jeanluc` : 74 sessions dans `integration-atd` et 129 dans `jeanluc` visibles, `auxiflow` et `boutik` à zéro alors que leurs sessions existaient). `hydrateAddedDirectories` relit désormais en tâche de fond chaque dossier ajouté persisté, un par un après le premier rendu, en ignorant un dossier disparu du disque et sans qu'un échec emporte les autres. `refresh` relit les dossiers réellement affichés au lieu de retomber sur le seul dossier de lancement — retirer un dossier n'efface donc plus les autres — et une lecture en vol pour un dossier retiré entre-temps n'est plus fusionnée. La barre et le modèle de lignes du routeur reçoivent la même liste de dossiers ajoutés (curseur, ouverture et suppression ne se décalent plus), et ces dossiers restent marqués « + », désormais teintés, donc distinguables de ceux du dossier de lancement.
- **Une étape ne peut plus etre retenue par la selection de skills par LLM.** Le selecteur choisissait automatiquement le « meilleur modele gratuit » du catalogue ; mesure sur une session de 258 messages, ce modele appartenait a un provider que l'installation ne peut pas servir, et l'appel bloquait l'etape **227 s** en saturant un coeur entier - le `Effect.timeout(20 s)` ne pouvait pas se declencher puisque le thread sature n'executait plus les timers. L'etape n'atteignait donc jamais le provider, les watchdogs arrivaient en retard et le clavier du TUI n'etait plus traite (`ESC`/`Ctrl+C` inoperants). Le selecteur n'utilise desormais qu'un modele **choisi par l'utilisateur** (`/decision-model`, `jev.decision_model`) ; sans modele configure, le classement deterministe s'applique - ce que fait upstream, qui n'a aucune selection de skills par LLM. Et le verdict est devenu **indicatif et non bloquant** : lu dans un cache, rafraichi en arriere-plan en vol unique, applique a l'etape suivante.
- **Le sélecteur de skills Jev ne peut plus immobiliser une étape, et l'endpoint peut de nouveau répondre.** Les deux sélecteurs (`skills`, `tools`) et le criblage post-outil (`JevHooks.post`, y compris la confirmation `untrusted` et l'intake séparé) appelaient `JevClient.decide` sans aucune borne : `Effect.catch` transformait un échec en repli, mais une requête qui ne répond pas — ou que le transport ambiant parque — retenait le résultat de l'outil, donc l'étape entière. Ils passent désormais par `./jev/decide` (timeout 5 s par défaut, surchargeable par `jev.skills.timeout_ms` / `jev.tools.timeout_ms`, disjoncteur à 3 échecs / 30 s), comme le faisaient déjà `guard` et `relevance`. Mesuré : un endpoint qui répond HTTP 400 en 539 ms rendait la main en 539 ms au lieu de 285 s sur l'installation réelle. Les lots de questions partent en parallèle (`MAX_CONCURRENT_CALLS = 5`) : sérialisés, 194 candidats contre un endpoint sain coûtaient 8,1 s, au-delà de la borne, ce qui aurait désactivé en silence le sélecteur qu'elle protège (mesuré après : 1,9–2,9 s).
- **Le transport Jev est construit explicitement, plus hérité du contexte.** `system.ts` et `tools.ts` réutilisaient `HttpClient.HttpClient` ambiant quand il existait (`serviceOption`), et ne retombaient sur `FetchHttpClient` qu'en son absence — c'est cette branche qui a été mesurée à 285 s pendant que le même appel, sur le transport dédié, répondait en 126 ms. Le transport dédié est désormais toujours utilisé ; au passage, le garde/relevance/intake ne sont plus silencieusement sautés quand le contexte n'expose aucun client.
- **Deux presets Jev sont sélectionnables, chacun pinned hôte + modèle + variable de clé.** `api.typesafe.ai` reste refusé (clé mesurée HTTP 401 sur les deux hôtes), mais `openjev` (`https://api.codiv.ai`, `openjev-latest`, clé `CODIV_API_KEY`) l'est désormais au même titre que `command-code`. Nommer un hôte sélectionne aussi son modèle : un hôte ne peut plus être appelé avec l'identifiant de modèle d'un autre. Vérifié en direct : `provider: "openjev"` + clé Codiv ⇒ HTTP 200, 194 candidats arbitrés en 1,9 s.

### Changed
- **Le prompt système encourage l'initiative et inscrit l'amélioration du harnais dans le périmètre de l'agent.** `session/prompt/core.txt` : l'identité déclare que le harnais est l'environnement propre de l'agent et que son amélioration (agents, skills, instructions, le fork lui-même) relève de son périmètre ; le style de travail demande de corriger aussi ce qui est manifestement cassé, ambigu ou mort, quand le correctif est réversible et peu coûteux — une proposition qui n'a que des avantages est du travail, pas une question — l'expansion réelle (nouvelles fonctionnalités, refontes, nouveaux sous-systèmes) restant hors périmètre ; la section des questions passe à « défaut = agir », la question étant réservée à l'irréversible, l'externe et l'impactant, y compris terminer la session en cours. `skill/prompt/customize-opencode.md` (référence embarquée) : la section Plugins renvoie désormais vers les skills de construction (`opencode-plugin-feature` pour un plugin, `opencode-fork-feature` pour une fonctionnalité native) au lieu de laisser l'ambiguïté avec la configuration générale.

## [v2.3.62] - 2026-10-08

### Fixed
- **Le pied de la barre latérale affiche la branche git du dossier réellement affiché, plus celle du dossier de lancement.** Le dossier montré était celui de la session choisie mais la branche accolée venait du workspace de lancement du TUI (`state.vcs`) : une session vivant dans un dossier ajouté au workspace (un autre worktree git) affichait donc une branche étrangère, souvent la branche par défaut. La branche est désormais résolue pour le dossier affiché via un `vcs.get` porté sur ce dossier (`{ directory }`), avec repli sur la branche du workspace uniquement lorsque le dossier affiché est celui de lancement ; aucun dépôt ⇒ aucune branche affichée.

## [v2.3.60] - 2026-10-07

### Added
- **Trois décisions de la boucle agent passent par un verdict calibré, chacune avec un repli sûr.** `src/jev/decide.ts` devient le point d'extension unique (timeout borné, budget, disjoncteur à 3 échecs et 30 s, repli typé en quatre causes : désactivé, circuit ouvert, timeout, erreur — distinctes d'une abstention du modèle, qui n'ouvre pas le disjoncteur). **Complexité de tâche** : le verdict remplace le classifieur par mots-clés au gate d'auto-plan, au moyen de deux questions `noul` (`choice` ne réussit sur des candidats adjacents qu'à 1/2 sur 6, `noul` est juste 29/29, Brier 0,0197) ; le classifieur reste le repli, il renvoyait `complex` sur 16 prompts réels sur 20 et `simple` jamais. **Garde pré-outil** : filtre déterministe ne soumettant au modèle que les commandes porteuses d'un motif destructif (1,6 % des appels shell sur 400 sessions réelles), repli fail-closed — une panne escalade au lieu d'autoriser en silence, et cette escalade n'est pas mémorisée pour ne pas condamner le reste de la session. **Pertinence** : filtre sur les cibles déjà observées avec similarité par frontière de mot, repli fail-open — un appel redondant coûte du contexte, jamais des dégâts. Budget cible ~6 256 tokens/session, soit 9,5 % des 65 644 tokens de contexte outils mesurés.
- **Dossiers ajoutés à la liste des sessions.** Les dossiers ouverts à la main (sélecteur « New session in folder ») sont suivis et listés à côté du dossier courant, marqués « + » et retirables individuellement ; l'ensemble survit aux redémarrages (`session_extra_directories`).

### Changed
- **La barre de sessions montre constamment le dossier courant et les dossiers ajoutés.** Le libellé de portée « this dir / this dir +N / all dirs » et le clic sur l'en-tête « Sessions » qui basculait la liste sont supprimés : plus de listing machine-wide, plus de clé de portée (`session_directory_scope_v2`). La fenêtre d'ancienneté de 7 jours reste appliquée.

### Removed
- **Exigence `causedBy` sur les mutations Lean supprimée.** Le champ `causedBy` obligatoire après une première mutation (`edit`/`write`/`apply_patch` sous `experimentalLeanOutputBudget`) est retiré : il n'apportait pas la valeur attendue. Les trois outils, le paramètre de schéma et le helper `requiresMutationCause` (`lean-output-policy`) sont nettoyés, tests inclus.
- Portée mémorisée de la liste (`session_directory_scope_v2`, `DEFAULT_DIRECTORY_SCOPE`), commande palette `app.toggle.session_directory_filter`, et listing cross-projet via `experimental.session.list({ roots: true })`.

### Fixed
- **Mot-symbole « OpenCodev2 » rendu dans sa casse exacte.** Les trois footers TUI (sidebar session, footer sidebar, footer home) et le dialogue de mise à jour l'affichaient tout en capitales (« OPENCODEV2 ») ; ils écrivent désormais « OpenCodev2 » — bichromie conservée (`OPEN` atténué, `CODEV2` accentué) — y compris le titre de terminal et le message « Successfully updated to OpenCodev2 v… ».
- **`EPERM: operation not permitted, uv_spawn 'git'` — cause racine réellement corrigée.** Sous Windows, `git` se résout vers un petit lanceur (`Git\cmd\git.exe` ou `Git\bin\git.exe`) qui relance le vrai binaire dans un second processus ; ce sous-lancement échoue par intermittence (mesuré : 1 échec sur 80 démarrages par lanceur, 0 pour le vrai binaire) et un lancement refusé dans un processus qu'opencode n'a pas créé échappe au retry de lancement. `@opencode-ai/core/process` expose `gitCommand()`, qui résout `git` vers le vrai binaire et supprime le second lancement ; tous les appels git l'utilisent (cœur `git`, `project`, `snapshot`, `worktree`, daemon `auto-commit`/`idle`). La première version ne sondait que `Git\mingw64\bin\git.exe` : sur les installations récentes le vrai binaire vit sous une autre architecture (`ucrt64`, `clang64`, `clangarm64`), le sondage échouait et la fonction retombait sur le lanceur — l'EPERM persistait. `realGitBinary` sonde désormais toutes les architectures connues et ne retient le lanceur que si aucune n'aboutit.
- **Le panneau des commandes « / » ne recouvre plus la sortie de l'agent.** `panel-original-geometry` documentait la géométrie fautive ; le correctif (v2.3.45) avait été annulé (revert), laissant le panneau se dessiner AU-DESSUS du prompt, sur le transcript, dès qu'un en-tête (navbar de session) surplombait le prompt. La hauteur était plafonnée avec `anchor().y`, une coordonnée ABSOLUE à l'écran, puis soustraite de `position().y`, qui est RELATIVE au parent : les deux origines différaient et `top` devenait négatif. Le plafond de hauteur partage maintenant l'origine du parent (`position().y`) et `top` est borné à 0 ; le panneau reste juste au-dessus du prompt.
- **Une session d'un dossier ajouté est servie depuis son propre dossier (AGENTS.md et worktree corrects).** Une session créée dans un dossier AJOUTÉ au workspace (ex. `C:\jeanluc`) lisait les instructions (`AGENTS.md`/`CLAUDE.md`) et le worktree/git root du dossier de DÉMARRAGE du TUI (ex. `C:\jeanluc\opencode-fork`) : les requêtes scellées à la session ne portaient pas de répertoire et l'instance locale retombait sur le `cwd` du binaire. Le routage d'instance résout désormais le répertoire de la session (`resolveInstanceDirectory`) — dossier résolu par le `session.directory` chargé dans le middleware — et sert la requête depuis celui-ci ; un dossier de requête non renseigné reste le repli pour les routes sans session (liste, création) et pour une session de dossier inconnu.
- **La soumission et l'annulation d'une question (`ask`) atteignent enfin l'instance de la session.** Une question posée dans une session d'un dossier AJOUTÉ au workspace vit dans l'instance de ce dossier, or le TUI appelait `question.reply`/`question.reject` sans répertoire : le serveur routait l'appel vers l'instance du dossier de DÉMARRAGE, qui répondait `reply for unknown request` (31 occurrences dans le journal live) — Entrée et Échap ne produisaient donc rien, alors que la requête partait bien. Le prompt reçoit désormais le répertoire de la session (`session.directory`, résolu par le routeur de session) et le passe en en-tête `x-opencode-directory` via `directoryRequestOptions`, exactement comme `session.create` ; les trois chemins (valider, annuler, sélection unique) sont couverts. Test de régression ajouté (`test/cli/tui/question-directory-routing.test.tsx`) qui vérifie que `/question/:id/reply|reject` porte bien l'en-tête du répertoire de la session.
- **La soumission et l'annulation d'une question (`ask`) fonctionnent de nouveau.** Les touches Entrée (valider) et Échap (annuler) du prompt de question étaient liées à un mode dédié (`question`) poussé sur la pile de modes partagée du keymap. Or cette pile n'active que le mode du dessus : dès qu'un overlay poussait un autre mode (un dialogue → `modal`, l'autocomplete → `autocomplete`, un plugin → le sien), la couche du prompt devenait inactive et les deux touches cessaient de répondre — les options restaient cliquables à la souris, mais Entrée ne déclenchait plus `POST /question/:id/reply` et Échap plus `POST /question/:id/reject`. La couche est désormais liée sans mode, à une priorité juste sous les dialogues (`priority: 1`, dialogues remontés à `2`), donc elle survit à tout overlay ; le `push` de mode est supprimé. Test de régression ajouté (`test/cli/tui/question-mode-shadow.test.tsx`) qui pilote de vraies touches avec et sans mode concurrent.

## [v2.3.52] - 2026-10-04

### Fixed
- **Une cible de redirection shell passe désormais par la permission `external_directory`.** Les cibles de redirection (`>`, `2>`, `>>`) n'étaient jamais soumises au contrôle d'accès des arguments fichier : la boucle de collecte ne résolvait `argPath` que pour les arguments de commandes à fichier (lecture, copie…), si bien que rediriger la sortie vers un chemin hors projet ne déclenchait pas la demande de permission. Les deux grammaires d'AST sont couvertes (`file_redirect` pour bash/cmd, `redirection` pour pwsh/powershell), les descripteurs de fichier (`2>&1`) et les heredocs sont ignorés. Test de régression ajouté, rouge sous mutation puis vert restauré.
- **Les serveurs MCP écartés du catalogue sont annoncés dans le prompt.** Un serveur connecté mais écarté du catalogue (échecs de santé sous le seuil de déconnexion) disparaissait silencieusement : l'agent ne voyait ni ses outils, ni la raison de leur absence. Une ligne `<unavailable_tools>` nomme désormais les serveurs concernés, lue en direct depuis l'état de santé plutôt que figée dans le cache du prompt.

## [v2.3.44] - 2026-10-02

### Changed
- **Le repli de sélection des skills passe du classement lexical BM25 à un appel LLM.** Quand Jev n'est pas activé, la sélection retombait sur BM25 : un appariement de mots, alors que les noms et descriptions de skills sont en anglais et que la requête peut être dans une autre langue. Le filtre manquait donc les skills pertinents (mots différents) et en injectait jusqu'à 30 non pertinents, payés à chaque tour. Un petit modèle gratuit (`resolveFreeLanguageModel`) juge désormais chaque description par le sens et ne retient que les skills réellement nécessaires, quelle que soit la langue ; il peut n'en retenir aucun. BM25 ne subsiste que comme filet déterministe de dernier recours si aucun modèle n'est résolvable, et l'appel échoue toujours en silence vers ce filet sans interrompre le tour.

### Fixed
- **Échec silencieux du sélecteur Jev de skills désormais journalisé.** Une clé, un `base_url` ou un runtime invalides faisaient tomber Jev sans trace : la sélection retombait sur le tri lexical et le catalogue complet était réinjecté comme si tout allait bien. L'échec est maintenant tracé (cause, URL de base, clé résolue) et chaque tour consigne la décision de sélection (`outcome`), donc une configuration erronée ne peut plus se cacher derrière le repli.

## [v2.3.40] - 2026-10-02

### Fixed
- **Badge « Queue » affiché à tort sur le prompt en cours d'exécution.** `servingUserID` ancrait le tour servi sur le plus ancien tour resté ouvert. Un tour laissé ouvert par une exécution interrompue — chaque étape arrêtée à `tool-calls`, aucune étape terminale, aucune compaction — est ouvert exactement comme le tour servi, donc l'ordre seul ne les distinguait pas et chaque envoi ultérieur était badgé « Queue ». Le tour réellement servi est celui dont une étape est en cours (pas encore de `finish`) ; il est désormais préféré quand les deux sont en concurrence.

## [v2.3.39] - 2026-10-02

### Fixed
- **Navbar : dossiers vides ou dupliqués au démarrage.** La barre regroupait les sessions par leur chaîne de dossier brute ; les deux graphies qu'un même dossier reçoit sous Windows (casse différente, ou séparateur `\` contre `/`) formaient donc deux entrées ne montrant chacune qu'une partie des sessions. Un dossier ajouté dont la graphie différait de celle des sessions n'était pas reconnu non plus et apparaissait en doublon vide. Une identité de dossier unique (`folderKey` : trim, séparateurs unifiés, casse repliée) sert désormais au regroupement et à la dé-duplication, la première graphie vue étant conservée pour le libellé et l'état de pliage.

## [v2.3.38] - 2026-10-02

### Fixed
- **Sélecteurs JEV de skills et `tool_search` inertes : le catalogue complet restait injecté.** Le runtime de session n'expose jamais `HttpClient.HttpClient` — chaque `FetchHttpClient.layer` de la composition est attaché via `Layer.provide`, dont la sortie masque le client, et `Effect.serviceOption` n'ajoute rien à `R`, donc aucun layer n'est forcé de l'exposer. Les branches JEV de `skills()` et de `tool_search` voyaient donc toujours `None` et retombaient silencieusement sur leur tri lexical (top 30), qui réinjectait tout le catalogue sur un prompt trivial comme `.`. Le transport JEV est désormais construit sur place depuis `FetchHttpClient.layer`, indépendamment du contexte appelant.

## [v2.3.37] - 2026-10-02

### Added
- **Jev décide des skills injectés.** Le filtre lexical (BM25, top 30 fixe) est remplacé par une question fermée `noul` par skill candidat — « cette requête nécessite-t-elle ce skill ? » — quand Jev est activé et joignable. Aucun plafond : Jev peut n'injecter aucun skill, quelques-uns, ou tous, selon la requête. Fail-open : Jev désactivé, sans clé, en erreur, en délai ou en réponse illisible conserve le classement déterministe. Opt-in via `jev.skills.enabled` ; seuil `jev.skills.threshold` (défaut 0.5).
- **Jev décide des outils remontés par `tool_search`.** Le pendant outil du sélecteur de skills : le pool lexical de `tool_search` est filtré par une question fermée par candidat — « cette requête nécessite-t-elle cet outil ? » — pour qu'un outil sémantiquement faible ne remonte pas sur un simple mot partagé. Même provider que les autres hooks ; aucun plafond. Opt-in via `jev.tools.enabled` ; seuil `jev.tools.threshold`.
- **Provider Jev `command-code`** (Command Code GOAT Provider API, `typesafe/jev`), aux côtés de `typesafe` et `openjev`, avec sa propre clé `COMMAND_CODE_API_KEY`. Un preset `provider` fixe `base_url` et `model` ensemble.

### Changed
- **Guidage d'usage des outils déplacé du prompt système vers les définitions d'outils.** La règle de portabilité inter-shells vit désormais dans la description de l'outil shell et la liste des tâches dans la description dynamique de l'outil `tasks` (patron `describeTask`/`describeSkill`), au lieu d'être injectée à chaque agent.

### Fixed
- **Watchdog de flux LLM compilable.** `streamTimeoutMs` référençait `StreamTimeoutError`, non défini : le paquet ne typait pas. Le type est ajouté et le flag capturé dans une variable locale pour le narrowing.

## [v2.3.36] - 2026-10-02

### Fixed
- **Badge « Queue » bloqué sur le prompt qui ouvre le run.** L'ancre du run était le plus ancien tour encore ouvert ; un tour de tête laissé ouvert par un run interrompu (toutes ses étapes terminées `tool-calls`, aucune terminale) l'épinglait indéfiniment, si bien que tout prompt soumis ensuite était badgé QUEUED. L'ancre est désormais bornée par la frontière FIFO (le tour fermé le plus récent que le run a déjà dépassé) en plus de la coupe de compaction.
- **Contexte injecté tronqué dans les logs.** La section `instructions` (jusqu'à ~20 ko) était coupée par une limite de 8000 caractères ; la limite passe à 1 000 000 pour stocker le contenu complet, la taille réelle et l'indicateur de troncature restant reportés séparément.

### Added
- **Page Logs web autonome `GET /logs`.** Document HTML unique, indépendant de l'UI embarquée, qui lit l'API publique (`GET /session`, `GET /session/{id}/message`) et rend la trajectoire brute (toutes les parties, y compris synthétiques masquées par le transcript) et le contexte injecté avec provenance (sources d'instructions, sections core/env/instructions/skills avec taille et troncature). Sections dépliées par défaut ; sélection d'une session via `?session=<id>`.

## [v2.3.33] - 2026-10-01

### Added
- **Injections d'instructions dans la vue Logs.** Le panneau Logs affiche desormais les injections d'instructions (AGENTS.md, config) avec leur provenance : le prompt persiste un porteur texte ignored+synthetic (metadata.injection) par message utilisateur, et la trajectoire rend le type et les fichiers sources.
- **Version web de la vue Logs.** L'onglet Trajectory de la Web UI affiche ces injections comme enregistrements dedies (INJECT, injected / instructions) avec leur contenu (Instruction injections - N source(s)) et la liste des fichiers injectes (Instructions from:).

### Fixed
- **Home/End defilent a nouveau le transcript.** Les bindings de deplacement du buffer ne revendiquent plus home/end nus, donc session.first/session.last redeviennent atteignables.
- **Historique non borne.** La synchronisation recupere tous les messages (plus de plafond a 100), permettant d'atteindre le premier message.
- **Alignement du bloc inspect_batch.** La gouttiere paddingLeft est appliquee au niveau de la route (comme le texte simple), au lieu du composant dont le root faisait s'effondrer les lignes.

## [v2.3.32] - 2026-09-30

### Fixed
- **Panneau de commandes "/" : fond opaque.** La boite externe de l'autocompletion (position absolue, zIndex 100) portait ses bordures gauche/droite sans peindre de fond : la conversation, ou les panneaux Config/Logs affiches derriere, ressortait dans ces colonnes et le panneau se confondait avec son arriere-plan. Elle peint desormais `backgroundMenu`, donc toutes ses cellules (bordures comprises) sont opaques. Couvert par un test de rendu qui superpose le panneau a un fond a fort contraste et refuse toute fuite de couleur.

## [v2.3.31] - 2026-09-30

### Changed
- **Sorties pliables dans la vue Logs.** Les sorties volumineuses (entree d'outil, resultat d'outil, raisonnement) sont repliees par defaut derriere une ligne de resume `> label . N lignes . M chars`. `entree`/`espace` deplie ou replie une sortie (souris egalement) ; `e` deplie tout, `z` replie tout via un signal partage. Le contenu deplie est integral, sans troncature ; les sorties courtes restent affichees en ligne.
## [v2.3.30] - 2026-09-30

### Fixed
- **Indentation du bloc inspect_batch supprim�e.** L'encadrement ne porte plus de `paddingLeft` et l'espaceur de t�te de deux espaces a �t� retir� : le titre et chaque ligne d'action commencent d�sormais � la premi�re colonne. Le slot d'�tat (largeur 2) pr�c�de toujours l'argument, donc l'alignement ic�ne/texte est conserv� et les 16 lignes longues restent empil�es � 40 colonnes (v�rifi� par test de rendu).
## [v2.3.29] - 2026-09-30

### Changed
- **Config et Logs s'affichent dans la zone de sortie de l'agent.** Les vues n'ouvrent plus de route plein �cran : elles remplacent uniquement la zone de transcript de la session, qui reste mont�e avec son prompt et sa sidebar visibles. Un signal core `sessionPanel` s�lectionne la vue (\session\ | \config\ | \logs\).
- **Menu � Session � dans la navbar.** La navbar de session devient `Session | Config | Logs` ; l'entr�e active est un bloc plein contrast�. Chaque panneau est servi par un slot h�te d�di� (\session_config\, \session_logs\), et aucune route n'est plus enregistr�e pour Config/Logs.
- **Trajectoire li�e � la session.** Le panneau Logs capture la session sur laquelle il a �t� ouvert plut�t que de suivre une navigation ult�rieure ; la priorit� de r�solution reste `override ? session captur�e ? route courante ? dernier observ�`.
## [v2.3.28] - 2026-09-30

### Fixed
- **Puce retir�e devant les appels d'outils.** La puce initiale (.) rendue devant chaque ligne d'action d'un inspect_batch dans le transcript a �t� supprim�e. Le noeud texte de t�te est conserv� mais rendu invisible (espaceur de deux espaces) : sa suppression compl�te replie toutes les lignes enfants sur une seule ligne aux largeurs �troites, comportement verrouill� par le test de vue. Les assertions du test s�lectionnent d�sormais les lignes par leur contenu et leur glyphe d'�tat au lieu de la puce.
## [v2.3.27] - 2026-09-30

### Added
- **Trajectoire de session (menu Logs).** Le menu � logs � devient une vue plein �cran d�pendant de la session s�lectionn�e dans le TUI, permettant de retracer l'int�gralit� du d�roul� sans troncature : prompts utilisateur, texte assistant, raisonnement, appels d'outils avec entr�e (JSON) ET sortie/erreur compl�tes, fronti�res d'�tapes (tokens in/out/reasoning, cache, co�t), sous-t�ches (agent, description, command, prompt), fichiers, patches, snapshots, retries et compaction. La vue suit la session courante via un signal vivant publi� par la navbar (selectedSessionID) et retombe sur la session du routeur, puis sur la derni�re observ�e.

### Changed
- **Barre de navigation relocalis�e dans la colonne des messages.** Elle n'occupe plus toute la largeur du terminal : un slot h�te session_top est rendu uniquement au-dessus de la liste des messages de l'agent. Le logo � opencodev2 �, la version et l'entr�e � home � ont �t� retir�s ; les entr�es restantes (Config, Logs) sont des pastilles � fort contraste, l'entr�e active sur fond plein.
- **�diteur de configuration agrandi.** Le composant d'�dition d'une valeur (DialogPrompt) accepte une taille xlarge et une hauteur calcul�e d'apr�s le terminal, affichant davantage d'information sans d�filement.

### Tests
- 	est/cli/tui/navbar.test.ts : navbar (slot session_top, commandes config.editor/session.logs, items = Config, Logs) ; liaison de la trajectoire � la session s�lectionn�e (pr�c�dence override > session live > session m�moris�e) ; masquage des cl�s sensibles ; troncature d'aper�u ; classification des valeurs ; r�sum� des fragments.
## [v2.3.26] - 2026-09-29

### Added
- **Barre de navigation sup�rieure avec menus Config et Logs.** Le TUI n'avait aucun slot sup�rieur persistant : un slot d'h�te pp_top est d�sormais rendu au-dessus de toutes les routes, et le plugin interne 
avbar y affiche des entr�es cliquables home/config/logs (une entr�e active est surlign�e). Le menu **config** ouvre un �diteur plein �cran (config.editor) : liste des cl�s tri�es, port�e globale ou projet (bascule Tab, d�faut global), �dition d'une valeur pars�e en JSON, �criture par les endpoints de merge non destructifs existants (config.update / global.config.update) - le JSONC et les commentaires sont pr�serv�s, et les cl�s de type piKey/	oken/secret/password sont masqu�es � l'affichage. Un overlay local imm�diat compense le fait que sync.data.config n'est relu qu'au d�marrage. Le menu **logs** ouvre l'historique par tour de la session courante (session.logs) : un bloc par message (r�le, agent, mod�le, tokens, co�t, erreur, statut en cours) avec ses fragments. Les deux vues sont aussi atteignables par la palette et les commandes slash /config et /logs.

### Tests
- 	est/cli/tui/navbar.test.ts : la navbar enregistre bien le slot pp_top et les commandes config.editor/session.logs ; les deux menus pointent vers des routes r�ellement enregistr�es par leurs plugins ; ITEMS = [home, config.editor, session.logs] ; masquage des cl�s sensibles ; troncature de l'aper�u ; classification des valeurs ; r�solution du sessionID courant ; r�sum� des fragments.
## [v2.3.25] - 2026-09-29

### Added
- **Un dossier ajouté se distingue du dossier d'origine et peut être retiré.** La ligne de dossier d'un dossier ajouté porte un marqueur `+` (`/dossier` pour l'origine, `+/dossier` pour un dossier ajouté) ; le curseur posé sur une telle ligne la retire avec la touche `del` — geste jusque-là mort sur une ligne de dossier — et la commande `Remove added folder from session list` fait de même depuis la palette. Le dossier d'origine du workspace n'est ni marqué, ni retirable : la garde `removableDirKey` ne rend un dossier que si sa ligne est marquée ajoutée, donc l'origine est refusée quelle que soit la façon dont le curseur l'a atteinte. `removableDirectories` filtre l'origine, les entrées vides et les doublons insensibles à la casse (les chemins viennent d'un système de fichiers insensible à la casse) ; `addDirectory`/`removeDirectory` persistent le changement, et un dossier ajouté sans session récente reste listé, sans quoi il serait invisible et donc irretirable.

### Tests
- `session-nav.test.ts` : marqueur `+` sur la ligne de dossier, marquage limité aux dossiers ajoutés, dossier ajouté sans session listé, origine jamais comptée comme ajoutée, et garde qui ne rend qu'un dossier ajouté (origine, ligne de session et séparateur refusés).
- `session-nav.view.test.tsx` : la trame réellement rendue montre `+/extra` et `/repo` côte à côte ; le banc de rendu expose `added`/`origin`.
## [v2.3.24] - 2026-09-29

### Changed
- **Interligne uniforme dans la liste de sessions** : une ligne vide sépare désormais deux lignes de contenu quelconques — deux dossiers, un dossier et ses sessions, deux sessions, ou une session et sa ligne « Read more » ; la v2.3.23 ne séparait que les groupes. Le séparateur reste une vraie ligne du modèle (`kind: "gap"`), produit par une règle unique : `navRows` insère un `gap` entre chaque paire de lignes de contenu, jamais en tête ni en fin de liste. Le curseur le franchit (`moveSelectionRows`) et la sélection y est recadrée.

### Fixed
- **Un dossier ajouté survit désormais au redémarrage.** Créer une session dans un dossier choisi par le sélecteur ne l'enregistrait nulle part : `listSessions()` ne surveillait que le dossier courant, donc le dossier `/jeanluc` et sa session disparaissaient de la liste à la relance sans `-s`, alors que la session restait en base. Le dossier choisi est maintenant enregistré (`session_extra_directories`) dès que la session est créée, via la décision extraite `pickSessionFolder` : rien n'est enregistré si la création échoue ou si le modèle manque.

### Tests
- `session-nav.test.ts` : l'invariant complet de l'interligne (contenu, vide, contenu…), l'écart de 2 lignes entre deux sessions voisines, la séparation avant « Read more », et l'absence de vide en tête et en fin de liste.
- `session-nav.view.test.tsx` : la trame réelle montre un blanc entre deux sessions et avant « Read more » ; `pickSessionFolder` enregistre le dossier quand la session est créée, et rien quand la création échoue ou que le modèle manque.
## [v2.3.23] - 2026-09-28

### Changed
- **Espacement conventionnel dans la barre de navigation** : chaque dossier est séparé du précédent, et de sa première session, par une ligne vide, pour que les groupes se lisent d'un coup d'œil. Le séparateur est une **vraie ligne du modèle** (`kind: "gap"`) et non une marge : il reste dans la zone de défilement, donc le décompte de hauteur, l'offset de défilement et la barre de défilement le voient, au lieu d'une marge poussant les dernières lignes hors du cadre. Le curseur le franchit au lieu de s'y arrêter (`moveSelectionRows`) et la sélection initiale y est recadrée. Jamais de séparateur en tête ni en fin de liste, et un dossier replié n'en ajoute aucun.

### Tests
- `session-nav.test.ts` : adjacence dossier → séparateur → session, absence de double séparateur et de séparateur final, curseur qui saute les séparateurs sans jamais s'y poser.
- `session-nav.view.test.tsx` : la trame réellement rendue montre l'en-tête de dossier, une ligne vide, puis la première session.

## [v2.3.22] - 2026-09-28

### Fixed
- **La recherche de la barre filtre désormais la liste sur l'écran d'accueil aussi.** La v2.3.21 n'avait corrigé que le point d'appel de la route session ; or l'écran d'accueil rend la barre par son panneau (`SessionNavPanel`), qui continuait de lui passer la liste brute — la requête réduisait le curseur du panneau sans retirer une seule ligne affichée. La barre filtre maintenant elle-même ses lignes (`rows()` applique `filterNavSessions(props.sessions, props.searchQuery ?? "")`), donc tout point d'appel, présent ou futur, est filtré ; le panneau lui passe en plus la liste filtrée.

### Tests
- `session-nav.view.test.tsx` : la barre, rendue avec la liste **brute** et une requête, n'affiche plus que la session correspondante — test de régression qui échouait avant ce correctif (le rendu affichait toute la liste).

## [v2.3.21] - 2026-09-28

### Fixed
- **Le champ de recherche de la barre de navigation filtre désormais réellement la liste des sessions.** La barre recevait la liste complète et se contentait d'ouvrir les dossiers pliés : une recherche ne retirait aucune ligne, et seul le curseur suivait la liste filtrée. Le filtrage est maintenant appliqué au point d'appel, comme le fait déjà le panneau latéral — les sessions affichées sont celles qui correspondent à la requête (titre, nom du dossier ou chemin), et une session trouvée reste sous son propre dossier même si un autre dossier est actif.

### Tests
- `session-nav.test.ts` : la composition filtre puis groupement garde la session trouvée sous son dossier et écarte les autres.
- `session-nav.view.test.tsx` : une recherche sans résultat nomme la requête (`No session matches "…"`) au lieu de l'ancien libellé, et une recherche qui trouve une session l'affiche sous son en-tête de dossier sans ses voisines.

## [v2.3.20] - 2026-09-28

### Fixed
- **Plus de fenêtre de console pour les serveurs MCP locaux.** Le SDK MCP ne masque la console Windows que dans Electron (`windowsHide: process.platform === "win32" && isElectron()`) : hors Electron, chaque serveur MCP lancé recevait sa propre console, donc une fenêtre — une par connexion d'instance et une par reconnexion, ce qui produisait des fenêtres répétées pendant l'usage. Le SDK est désormais patché (`patchedDependencies`) pour masquer la console sur Windows quel que soit l'hôte : le correctif est appliqué à l'installation et embarqué dans le binaire au build.

### Tests
- `src/mcp/sdk-patch.test.ts` lit le SDK effectivement résolu et exige que les deux copies du transport stdio (ESM et CJS) ne gatent plus `windowsHide` sur Electron : le test échoue si le patch est retiré, si le SDK est mis à jour sans lui, ou si l'installation cesse de l'appliquer.

## [v2.3.19] - 2026-09-28

### Fixed
- **Régression de la 2.3.18 : une session travaillait dans une instance que le TUI n'observait pas.** Router chaque appel vers l'instance du dossier de la session faisait perdre le suivi d'exécution : le TUI n'accepte que les événements de son propre projet (`event.ts:19`), donc une session d'un dossier ajouté s'exécutait sans jamais remonter ni statut ni messages — elle paraissait ne jamais démarrer. Le même routage chargeait une instance étrangère **par requête**, ce qui relançait ses serveurs MCP à chaque fois (fenêtres de terminal en série). Le routage d'exécution est retiré : l'exécution suit de nouveau l'instance du TUI, et les relances disparaissent avec les chargements répétés.
- **La cohérence affiché/exécuté est obtenue autrement** : la création d'une session est épinglée sur le dossier de travail du TUI (une requête unique, sur l'instance déjà vivante), de sorte que le dossier stocké — celui qui s'affiche — soit celui où l'exécution a lieu. Sans cet épinglage, le serveur retombait sur son propre `cwd` et une session pouvait afficher un dossier tout en travaillant dans un autre.

### Tests
- Le test de bout en bout qui encodait le routage de la 2.3.18 est remplacé par l'invariant correct : la création épingle le dossier du client, et l'écart entre dossier stocké et dossier de travail est explicitement traité comme la régression à empêcher.

## [v2.3.18] - 2026-09-28

### Fixed
- **Une session travaille désormais dans le dossier qu'elle affiche.** Le dossier était résolu deux fois, indépendamment : la session était *stockée* sous le dossier courant du client, tandis que chaque requête était *exécutée* par l'instance que l'en-tête `x-opencode-directory` du client désignait — c'est-à-dire le dossier de lancement, jamais celui de la session. Une session créée dans un dossier ajouté affichait donc ce dossier tout en travaillant dans celui du serveur, journal de messages à l'appui. Chaque appel lié à une session — création, prompt, commande, shell, abandon, synthèse, annulation, rétablissement, suppression — porte maintenant le dossier de la session, qui l'emporte sur celui du client (`mergeHeaders` du SDK applique l'en-tête d'appel après celui du client).
- **Le chemin transmis n'est pas pré-encodé.** Pour GET/HEAD, le client déplace l'en-tête en paramètre `?directory=` en l'encodant une fois ; pré-encoder produisait un double encodage (`C%253A%255C…`) et le serveur cherchait un dossier littéralement nommé `C%3A\…`.

### Tests
- `session-directory.test.ts` : le noyau (valeur transmise, options de requête, résolution du dossier d'une session) et une preuve de bout en bout sur un client réel — un appel routé porte le dossier de la session, une lecture le voit réécrit en paramètre de requête, et le même appel **non routé** porte le dossier de lancement, ce qui reproduit le défaut corrigé.
- Mesure live sur le serveur : une commande `pwd` exécutée avec l'en-tête du dossier de la session journalise ce dossier comme `cwd` ; la même commande sans en-tête journalise le `cwd` du serveur.

## [v2.3.17] - 2026-09-28

### Changed
- **Les lignes de session n'affichent plus l'heure** : la barre n'y montre qu'une date — `26/09`, et `26/09/25` lorsque l'année n'est pas la courante. L'heure consommait des colonnes utiles au titre sans rien dire au premier coup d'œil, alors que la date suffit à situer une session.
- **Présentation du bloc task contract reprise** : les critères et le hors-périmètre sont désormais en retrait suspendu — la puce est séparée du texte par une espace et les lignes repliées se poursuivent sous les mots de l'élément, plus en colonne zéro — chaque groupe (objectif, détails, DoD, OOS) étant séparé par une ligne de respiration. Les lignes sont bornées par la largeur de la colonne, sans débordement de la boîte.

### Tests
- Les tests d'horodatage exigent désormais l'absence de l'heure, dans la fonction (`navStamp`) comme dans la trame rendue : c'est exactement ce qui échoue si l'ancien format revient. Un test de rendu prouve le retrait suspendu (puce en tête de ligne, continuation sans puce, aucune ligne au-delà de la largeur de la colonne).

## [v2.3.16] - 2026-09-28

### Fixed
- **La portée par défaut était ignorée sur toute installation existante** : une version antérieure avait mémorisé `"project"` dans le kv sous `session_directory_scope`, et `kv.get` rend la valeur stockée avant tout défaut — la barre continuait donc de lister les sessions de tout le poste. La portée est désormais lue sous une **clé neuve** (`session_directory_scope_v2`), ce qui rend la valeur héritée inerte : le dossier du workspace courant redevient la portée par défaut, sans rien effacer dans le kv de l'utilisateur.
- **La liste débordait de la barre de navigation** : les deux hôtes passaient la hauteur du **terminal** comme hauteur de liste, alors que la barre n'occupe qu'une partie de l'écran ; le contenu dépassait la boîte et poussait le pied (« new … del … ren … ») hors de la vue. La liste prend maintenant la place réellement laissée par l'en-tête, la recherche et le pied, et le défilement suit la hauteur mesurée du conteneur.

### Changed
- **Fenêtre d'affichage ramenée de 30 jours à une semaine** : seules les sessions mises à jour dans les 7 derniers jours sont listées, borne toujours déclarée à un seul endroit.

### Tests
- Un test de bord épingle la fenêtre d'une semaine (session à la limite conservée, une milliseconde au-delà exclue) et vérifie que la clé de portée n'est pas celle qu'écrivait la version précédente ; le test d'intégration amorce un kv hérité valant `"project"` et prouve que la barre l'ignore (dossier courant demandé, endpoint machine-wide jamais appelé) ; un test de rendu prouve que la liste ne pousse plus le pied hors de la barre, en comptant les lignes dessinées contre la hauteur du conteneur.

## [v2.3.15] - 2026-09-28

### Changed
- **La barre de sessions s'ouvre sur le dossier courant, plus sur tout le poste** : le listing machine-wide introduit en v2.3.13 est **abandonné** — divergence assumée. Il listait les sessions de tous les projets du poste, si bien que la barre ne montrait plus le travail en cours. Par défaut, elle couvre donc le dossier de travail, et la bascule « all dirs » reste disponible pour élargir explicitement au poste entier.

### Added
- **Ajout d'un dossier à la liste affichée** : un dossier choisi rejoint la barre et y reste d'une session à l'autre (persisté dans le kv), et peut en être retiré ; le nombre de dossiers ajoutés s'affiche dans l'en-tête de la barre, et les deux commandes sont accessibles depuis la palette.
- **Limite d'ancienneté des sessions listées** : seules les sessions mises à jour dans les 30 derniers jours sont listées. La borne est déclarée à un seul endroit, transmise au serveur (`start`) et appliquée aussi au listing machine-wide, qui n'en avait aucune.

### Tests
- Le test de portée est réécrit pour le nouveau contrat : le défaut est prouvé par le comportement (la barre demande le dossier courant et n'appelle jamais l'endpoint machine-wide), l'ajout puis le retrait d'un dossier sont vérifiés de bout en bout, et une session de 400 jours est exclue. Un test de bord fixe la borne d'ancienneté (session à la borne conservée, une milliseconde au-delà exclue). 94 pass / 0 fail sur les cinq suites concernées, `tsgo --noEmit` = 0.

## [v2.3.14] - 2026-09-28

### Fixed
- **La ligne « Read more » d'un dossier se lit comme les sessions qu'elle masque** : elle était collée au bord du cadre, sans le retrait des sessions, et se confondait avec un titre de section. Elle porte désormais la même indentation et un glyphe aligné sur leur colonne, et reste cliquable pour révéler les lignes cachées.
- **La barre de sessions défile au lieu d'être tronquée** : les lignes masquées n'étaient atteignables que par un indicateur « N more » figé, sans molette ni déplacement de vue. La liste vit maintenant dans un conteneur défilable (molette, et défilement automatique qui garde la ligne sélectionnée visible), ce qui rend **toutes** les lignes accessibles : sur un terminal de 24 lignes, 19 lignes étaient atteignables, la totalité l'est désormais.

### Changed
- **Le raccourci Steer quitte Alt+Entrée** : cette combinaison insère un retour à la ligne (`input.newline`), donc y placer Steer la rendait inopérante. Steer passe sur **Alt+S**, une combinaison Alt+lettre que le terminal transmet telle quelle, sans la consommer ; l'insertion de retour à la ligne reste sur Entrée, Maj+Entrée, Ctrl+Entrée et Ctrl+J.

### Tests
- Deux tests de rendu ajoutés sur la barre (indentation et clic de la ligne « Read more »), la règle de défilement extraite en fonction pure et testée (maintien de la sélection dans la vue), plus un test de garde qui échoue si un raccourci par défaut entre en collision — c'est exactement la collision Alt+Entrée qui était passée inaperçue. 118 pass / 0 fail sur les suites concernées, `tsgo --noEmit` = 0.

## [v2.3.13] - 2026-09-28

### Fixed
- **Ouvrir une session ne referme plus un dossier de la barre de sessions** : le repli d'un dossier était modélisé comme un basculement relatif au dossier de la session active, si bien qu'un dossier ouvert à la main se refermait dès qu'une session y entrait. L'état est désormais explicite (un dossier est replié ou non, et le choix de l'utilisateur prime), donc stable quelle que soit la session ouverte.
- **La portée « all dirs » liste réellement toutes les sessions de tous les dossiers** : elle était servie par la liste filtrée sur le projet courant, puis réduite par une fenêtre de 30 jours, la limite serveur de 100 et le filtre « racines ». Elle passe par la liste machine-wide (`/experimental/session`), sans borne temporelle et paginée jusqu'au bout.

### Added
- **Choix explicite entre Queue et Steer à la soumission** : `enter` met le prompt en file (il part à la fin du tour en cours) et `alt+enter` l'injecte dans le tour en cours ; l'indicateur du composeur affiche les deux options pendant un tour actif.

### Tests
- Trois tests de portée ajoutés côté sync (machine-wide paginé vs dossier courant), deux tests de non-régression du repli pinné et trois tests du sélecteur Queue/Steer : 128 pass / 0 fail sur les 9 fichiers concernés, `tsgo --noEmit` = 0.

## [v2.3.12] - 2026-09-28

### Fixed
- **La limite de trois entrées avec « Read more » s'applique désormais aux sessions de chaque dossier**, et non aux dossiers eux-mêmes : chaque dossier ouvert plafonne ses propres sessions à trois et porte sa propre ligne « Read more » ; les dossiers ne sont plus plafonnés, chacun contribue toujours son en-tête.
- L'état de révélation suit la même forme que les replis (`revealed`, liste de dossiers concernés) au lieu d'un booléen global, donc les deux survivent à une frappe.

### Tests
- Tests unitaires et de rendu mis à jour (sessions plafonnées à trois dans chaque dossier via `navRows`, dossiers non plafonnés, « Read more » par dossier) : 80 pass / 0 fail, `tsgo --noEmit` = 0. Le calcul de hauteur de v2.3.11 est conservé, donc une longue liste défile toujours au lieu de déborder.

## [v2.3.11] - 2026-09-27

### Fixed
- **La barre de sessions ne déborde plus** quand la liste dépasse la hauteur disponible : la fenêtre de lignes réserve désormais tout le chrome réellement dessiné (padding du cadre, en-tête « Sessions », champ de recherche, indicateurs de défilement, ligne de raccourcis), donc le calcul ne peut plus excéder d'une ligne. Le `gap` inter-lignes du cadre — qui poussait les dernières lignes hors du cadre sans être compté — a été retiré.
- **La limite de trois dossiers par défaut et le bouton « Read more » sont de nouveau effectifs** : `navRows` honore à nouveau son drapeau `expanded` (il recevait `true` en dur, ce qui levait toujours le plafond) ; une recherche continue de tout déplier.

### Tests
- Deux tests de rendu ajoutés (liste bornée par la hauteur réellement disponible ; plafond à trois dossiers + « Read more ») et un test d'invariant liant `NAV_CHROME_ROWS` aux lignes réellement dessinées par la barre : `session-nav.test.ts` + `session-nav.view.test.tsx` verts (78 tests), `tsgo --noEmit` à 0.

## [v2.3.10] - 2026-09-27

### Changed
- **Seul le dossier de la session active s'ouvre** dans la barre de sessions : les autres dossiers sont pliés par défaut et ne montrent plus que leur en-tête. La bascule manuelle d'un dossier (action sur son en-tête) reste prioritaire sur ce défaut.
- Une **recherche déplie tous les dossiers** le temps de la requête, pour qu'aucune session correspondante ne reste cachée derrière un pli.

### Removed
- Le **séparateur de compaction** (ligne horizontale intitulée « Compaction ») affiché avant chaque compaction dans la vue de session.

### Tests
- `session-nav.test.ts` et `session-nav.view.test.tsx` migrés au nouveau contrat (repli par défaut, révélation à la recherche) : 54 tests unitaires et 22 tests de rendu verts, `tsgo --noEmit` à 0.

## [v2.3.9] - 2026-09-27

### Added
- **Barre de sessions de la TUI** : sessions regroupées par dossier (en-tête `/dossier` avec compteur), sélection au clavier, création (`alt+n`), suppression en deux temps (`ctrl+d`), renommage (`ctrl+r`), repli/dépli par dossier et défilement. La barre est également montée sur l'écran d'accueil.
- **Recherche dans la barre** : le champ filtre les sessions sur le titre, le dossier et le chemin ; `/` ouvre le champ, `↑`/`↓` parcourent les résultats, `Entrée` ouvre la session, `Échap` annule.
- **Choix du dossier de travail** à la création d'une session, via un modal de sélection de dossier.
- **Rendu `inspect_batch` en checklist** : une ligne par appel d'outil, précédée d'une puce et d'un glyphe d'état (spinner braille pendant l'exécution, `✓` vert, `✗` rouge, `−` ignoré, `?` indisponible), au lieu d'un arbre indenté.

### Changed
- **La liste des sessions est de portée projet par défaut** : toutes les sessions du dépôt sont visibles, tous dossiers confondus. La portée est portée par la clé `session_directory_scope` (`project` | `directory`) ; la bascule « filtrer sur ce dossier » reste disponible (raccourci et palette), et le nom de commande existant est conservé.
- Largeur de la barre réduite (52 → 36 colonnes) et pied de barre compacté ; les horodatages de session restent lisibles sous des titres longs.

### Fixed
- **Le retour arrière était sans effet dans le champ de recherche** : la barre écoutait le flux brut `keypress`, alors que le composeur focalisé détient la liaison `input.backspace` et qu'une liaison liée arrête la propagation — la frappe (non liée) passait, la suppression non. La recherche prend désormais le clavier (composeur mis en retrait pendant la recherche, restauré à la sortie) et un retour arrière sur requête vide n'est plus une touche morte.
- **Le pied de la barre affichait le mauvais dossier** : il suit désormais le dossier de la session affichée.
- La barre n'était pas visible sur l'écran d'accueil.

### Tests
- `session-nav.test.ts`, `session-nav.view.test.tsx`, `session-nav-keybind.test.tsx`, `inspect-batch-tree.test.tsx`, `sync.test.tsx` : 87 tests verts, dont capture terminal réelle et injection clavier (`pressKey`, `pressBackspace`) prouvant la frappe **et** la suppression. `tsgo --noEmit` : exit 0.

## [v2.3.4] - 2026-09-27

### Added
- **Gestion des plugins à chaud en production (HTTP + SDK + CLI)** : un serveur qui tourne peut désormais dire quels plugins il sert, être relu depuis le disque, et recevoir un ajout ou un retrait d'origine — **sans redémarrage**. Surface : `GET /plugin`, `POST /plugin/reload`, `POST /plugin` (`{spec}`), `DELETE /plugin/:spec`, plus la commande `opencodev2 plugins list|reload|add|remove --url`, adossée au SDK régénéré depuis la spec OpenAPI vivante. Le compteur de génération (`version`) est renvoyé par chaque appel, ce qui rend un swap observable côté client.

### Fixed
- **Le « hot reload » des plugins ne rechargeait pas le code des plugins** : `PluginLoader` ré-importait la **même** URL de fichier, et le cache ESM de Bun (qui n'est pas non plus contourné par un `?v=<ts>`, mesuré : `queryBusted=v1`) servait l'ancien module. Les entrées de plugin sont maintenant matérialisées en **artefact content-hashé** (`Global.Path.cache/plugin-artifacts/<hash>`) et importées depuis ce chemin, donc une édition du plugin prend effet au rechargement sans redémarrer le process (`HOTRELOAD first=["v1"] second=["v2"]`, `LOADER_OBSERVATION {"first":"v1","second":"v2"}`).
- **Le catalogue d'outils ne voyait pas un outil ajouté ou retiré par un plugin** : le catalogue (`ToolRegistry`) est construit à partir des plugins mais n'enregistrait pas la génération qui l'a produit, si bien qu'un `all()` servait encore les outils de la génération précédente. La génération plugin fait désormais partie de la validité du catalogue, qui est reconstruit dès qu'elle change.
- **Un plugin défaillant pouvait casser une session en cours** : `Plugin.reload` remplaçait la liste des hooks par celle d'une génération incomplète. Le rechargement est désormais **atomique** : chaque échec de chargement est enregistré par son spec, et si la génération est incomplète l'ancienne génération **reste servie** et les specs fautifs sont mis en quarantaine (`RELOAD_ROLLBACK_OBSERVATION first=["v1"] afterBreak=["v1"] afterRepair=["v3"]`).
- **Commentaire trompeur** dans `src/plugin/index.ts` sur `ensureWatching` : il promettait un effet que la mesure démentait.

### Tests
- `test/plugin/hot-reload.test.ts` : contrat de rechargement du code (assertions inversées en rouge→vert par le correctif), `test/plugin/reload-rollback.test.ts` : atomicité (génération conservée sur plugin cassé, swap après réparation), `test/tool/registry.test.ts` : reconstruction du catalogue sur changement d'outils d'un plugin. `tsgo --noEmit` : exit 0.

## [v2.3.3] - 2026-09-26

### Fixed
- **Crash de composition du prompt causé par la forme des diffs d'un learning (`Sending the prompt failed`)** : la tâche d'éval du daemon écrivait une entrée de learning dont les diffs portaient la forme du payload `session.diff` (`status`/`patch`, `Snapshot.FileDiff`) au lieu de celle attendue par `LearningEntry` (`type`/`diff`). `formatLearningsSection` passait alors `type: undefined` à `xmlEscape()`, dont le `TypeError` faisait échouer **chaque** prompt de la session (incident 2026-09-26, refs `err_67cb811f` / `err_a93a94f2`). Correction en trois points : `parseHeadlessResult` mappe désormais le payload sur la forme `DiffInfo` (`toDiffInfo`), `sanitizeLearning` normalise **à la lecture** toute entrée écrite par un autre processus ou une autre version (`status` → `type`, `patch` → `diff`, coercition des champs manquants) et répare donc aussi les fichiers déjà sur disque, et `readUnacknowledgedLearnings` / `readLatestLearning` / `findLearningsByTaskId` passent tous par ce nettoyage. Test de non-régression `test/daemon/learnings-shape.test.ts` (5 cas, dont un learning legacy rendu sans lever).

## [v2.3.2] - 2026-09-26

### Added
- **Boucle eval du daemon rendue opt-out (`OPENCODE_NO_DAEMON_EVAL`)** : le daemon enregistrait la suite `sanity` horaire sans condition (`sanity-eval`, `every_1h`, `src/cli/cmd/watch.ts` L84) et chaque run en échec contre la baseline **agrégée** ré-enfilait la tâche `eval-regression-sanity`. Mesuré sur ce poste : run courant 0,667 contre baseline 1,0 → sévérité `major` et nouvelle tâche **toutes les heures**, chacune lançant un `opencodev2 run --headless` (~0,5 Go de mémoire privée) **et** un second serveur `chrome-devtools-mcp`. `OPENCODE_NO_DAEMON_EVAL=1` saute désormais l'enregistrement de `sanity-eval` et la variable forcée `OPENCODE_DAEMON_EVAL_REAL` ; le défaut est inchangé.
- **Tâches terminales : un démarrage en arrière-plan honore désormais `dependsOn`** : ⚠️ changement de comportement. La branche `background` ressortait **avant** la résolution des dépendances, si bien qu'un serveur lancé en arrière-plan démarrait sans ses prérequis — un serveur contre une base non migrée démarre, *paraît* fonctionner, et échoue plus tard : la pire classe de bug. La résolution `order` (DFS, garde de cycle) est remontée au-dessus des deux chemins, et un démarrage en arrière-plan exécute désormais ses prérequis en premier plan, attendus : **si l'un échoue, le processus n'est pas détaché du tout** et l'étape fautive est rapportée (`Dependency 'seed' failed (exit 1), so 'app' was NOT started`), avec les prérequis réussis listés en cas de succès. Sémantique alignée sur l'exécution en premier plan, qui s'arrête déjà à la première étape en échec. Décision explicite et documentée : **`restart` continue de NE PAS rejouer `dependsOn`** (rejouer une migration ou un seed à chaque redémarrage serait faux — les prérequis d'un processus déjà lancé sont acquis) ; c'est désormais écrit dans la description de l'outil et commenté dans le code pour ne pas être « corrigé » par erreur. Défaut découvert en vérifiant la correction : un `dependsOn` déclaré dans un **`tasks.json`** était **silencieusement ignoré** — `ConfigTasks.fromVscode` mappait `command`, `description`, `cwd`, `env`, `shell` et `group`, mais ni le schéma `VscodeTask` ni le mappage ne portaient `dependsOn`, alors que le fichier est présenté comme l'équivalent de la clé de config qui, elle, le supporte. Les deux formes VSCode sont désormais honorées (liste de libellés ou objets `{ label }`).
- **Intake : les sorties d'outils ne sont plus élaguées, le filtre est restreint à la réflexion** : ⚠️ changement de comportement. Le filtre extractif décidait par bloc entier (jusqu'à `MAX_BLOCK_CHARS = 600`) et le retirait en totalité (`apply`, `src/jev/intake.ts` L150-166) : il ne pouvait donc pas conserver « les trois lignes utiles » d'un fichier de 400 sans emporter aussi le contexte qui les rend lisibles — c'est la cause des `[intake: pruned 10L]` qui ont fait perdre du contenu pendant le développement. Une compaction par plages de lignes guidée par l'intention de l'agent a été construite puis évaluée (`src/jev/compact.ts` : fenêtres, prompt portant `input.intent`, parse validé, restauration déterministe des lignes ancrées, `data=true` pour les sorties de données précises). **Évaluation sur 15 sorties d'outils réelles (467 821 chars) et 3 essais de LLM réels** : la construction tient ses garanties (ancres 604/604 conservées, données 15/15 octet pour octet, 72,5 % de réduction sur un plan réaliste), mais la **sélection du modèle n'est pas fiable** — les trois essais ont rendu des plans vides ou quasi vides (0, puis 1, puis 4 lignes sur une sortie de 504 lignes), y compris avec le modèle et le prompt de production (`{"keep":[],"data":false}`), pour un coût de 131 k tokens de prompt par compaction (rentable seulement après 2 tours rejoués). Décision : la compaction LLM n'est **pas activée**. `JevIntake.intakeApplies()` renvoie toujours `false` (garde testée, pour qu'aucune configuration ne puisse réactiver l'élagage) et les sorties d'outils traversent l'intake intactes ; le module est conservé avec ses tests, prêt à être réévalué sur un modèle à meilleure sélection.
- **Tâches terminales nommées : registre persistant + catalogue d'outils complet** : l'outil `tasks` ne connaissait que `list` et `run`, donc l'agent devait réécrire la même commande à chaque appel. Il accepte désormais `get` (une ou plusieurs, avec source et état d'exécution), `upsert` (créer/modifier une tâche du store agent, `command` requis à la création), `delete` (une ou plusieurs), `stop`/`restart`, et `run background=true` pour un processus long. Les définitions viennent de trois sources hiérarchisées — config `tasks` > `tasks.json` / `.vscode/tasks.json` > store agent `.opencode/tasks.json` (autorité la plus basse) — et l'outil refuse d'écrire dans une tâche qu'il ne possède pas. Le store est fusionné dans la carte utilisée par `list`/`run`, sans quoi une tâche créée resterait inerte. 🔒 Sécurité : aucun élévation ni terminal nommé ; le nom de tâche ne peut pas s'échapper du dossier de logs (assaini) et `stop` ne signale **jamais** que le PID enregistré par ce serveur (`taskkill /T` sur Windows, groupe de processus sur POSIX), donc aucun processus préexistant n'est tué. 🔎 **Économie mesurée sur la base réelle (1 037 043 parts, 78 804 appels porteurs d'une commande)** : 3 796 commandes distinctes ont été réexécutées, soit **1 720 687 chars réécrits** ; net du coût d'une référence par nom (50 chars/appel), l'économie est de **1 055 487 chars ≈ 264 k tokens**. Le cas d'usage est concret : la commande de garde de pré-vol apparaît 84, 81, 70 et 68 fois. Tests 8/8, typecheck OK.
- **Pas de frontière de résumé configurable + summarizer non tronqué** : `experimental.context_rollout.summary_boundary_step` (défaut 20, constante `SUMMARY_BOUNDARY_STEP`) — les entrées d'outils historiques ne sont élidées que sur les blocs qui se ferment à un multiple de ce pas, donc un pas plus petit élide davantage d'historique. Câblage : `config → session/context-rollout (Info/DEFAULTS/resolve) → options de message-v2 → envoi (prompt ×2) et estimateur (compaction ×2)`. En complément, le **summarizer lit désormais le raisonnement non tronqué** (`reasoningMaxChars: 0`) : une chaîne de pensée pré-tronquée ne peut pas être réécrite fidèlement, or c'est justement le « pourquoi » que la compaction doit préserver. ⚠️ **Mesuré sur la session « Upload fichier difficile pour agent navigateur » : le levier est réel mais marginal — step=3 élide 1 355 chars de plus, soit ≈346 tokens (~0,6 % des arguments d'outils)** — parce que l'essentiel du poids (~190 k des 217 k chars) est porté par `write`/`bash`/`edit`, non éligibles à l'élision (payloads reproduits verbatim). Le vrai levier restant est la réécriture LLM de ces payloads. Tests 68/68, typecheck OK.
- **Élision des entrées d'outils d'état du harnais** : `turn_plan` et `edit_objective` rejoignent `SUMMARIZABLE_TOOL_INPUTS` (`src/session/message-v2.ts`), donc leurs entrées anciennes — celles qui sont au-delà de la frontière de résumé — sont remplacées par `{ omitted: true, tool_input: "historical" }` au lieu d'être rejouées verbatim. Ces deux outils ne portent aucun payload que le modèle reproduit : le harnais réinjecte le plan vivant et le contrat de tâche à chaque tour. `todowrite` est volontairement **exclu** — le test existant exige son verbatim, et le chemin `supersededTodo` réduit déjà les listes périmées. Mesuré sur la session « Upload fichier difficile pour agent navigateur » : **25 852 chars élidés sur 60 appels** au-delà de la frontière (sur 27 776 au total pour ces deux outils, soit 93 % de cette famille), ≈6,6 k tokens par requête ; le poste « arguments d'outils » passe de 227 539 à 217 191 chars. Tests 59/59. Les scripts de mesure (`measure-r*.ts`) sont des artefacts de session, gardés hors du dépôt.
- **Compaction du raisonnement rejoué** : `experimental.context_rollout.reasoning_max_chars` et `reasoning_keep_recent` bornent le chain-of-thought renvoyé au modèle pour les tours anciens (tête+queue conservées, marqueur), sans jamais supprimer le champ `reasoning_content` que DeepSeek exige sous peine de 400. Les tours récents restent verbatim, le raisonnement complet reste en base (transformation à la volée, fail-open). Activé par le profil `measured`, désactivé par défaut. Mesuré sur la session « Instabilité serveur MCP web browser » : 19 tours rejoués, 166 844 chars, ~147 738 chars (≈88 %) supprimés par requête au budget 1000, soit ≈42 k tokens.
- **Intake JEV guidé par l'intention** : en mode `jev.intake.intent`, la question posée à JEV est cadrée par l'intention courante de l'agent (objectif actif + dernière demande), de sorte qu'une lecture de fichier ne conserve que les lignes qui servent la tâche au lieu de toutes les lignes « plausibles ». Mesuré sur une lecture réelle (849 lignes, 42 229 caractères) avec la même intention : mode générique **−16,6 %**, mode intention **−83,1 %** (after 7 130). En mode intention les blocs à ancres sont interrogés aussi et peuvent être supprimés, mais seulement sous `anchor_threshold` (plus strict, défaut = moitié de `threshold`) ; le brut reste récupérable dans le ledger, fail-open, net-positif. Config : `jev.intake.{intent,anchor_threshold}`, désactivé par défaut.
- **Filtre d'admission extractif du contexte (JEV intake)** : avant qu'un résultat d'outil n'entre dans le contexte du modèle, JEV le découpe en blocs et marque ceux qui ne sont **pas** porteurs ; le harness supprime **exactement** ces blocs et garde le reste **octet pour octet** — jamais de réécriture, donc un chemin, un nombre ou un message d'erreur ne peut pas être altéré. Un bloc contenant une **ancre** (chemin, commande, identifiant, erreur, exit code) n'est **jamais** interrogé ni supprimé (garde-fou déterministe via `candidatesFromText`), et un bloc sans réponse est **conservé** (fail-open) : une mauvaise réponse JEV ne peut pas retirer d'information porteuse. Les questions fusionnent dans l'aller-retour `post` déjà payé (aucun appel supplémentaire), ou partent dans leur propre requête si `jev.intake.model` (ou `base_url`/`endpoint`) pointe le filtre vers un autre modèle System One. La coupe n'est appliquée que si elle **réduit** réellement le résultat (jamais d'inflation par marqueur). Le ledger conserve en outre l'output brut borné par slot (`ContextLedger.MAX_RAW_CHARS`, activation par `setRawRetention`), donc un span supprimé reste récupérable via `slotFor(...).raw` sans ré-exécuter l'outil. Config : `jev.intake.{enabled,threshold,max_blocks,min_chars,model,base_url,endpoint}`, **désactivé par défaut**, shadow-aware, fail-open. Preuve live (binaire déployé 2.2.41) : `tool=bash before=51286 after=4585`, `tool=complete_objective before=621 after=535`.
- **Découverte dynamique des modèles d'un provider OpenAI-compatible** : un provider peut déclarer `discover: true` dans `opencode.json` ; au démarrage, opencode interroge `GET {baseURL}/models` et fusionne les modèles absents de `models` (métadonnées dérivées de l'API : `name`, `context_length`, `limit.output` par défaut), les modèles déclarés gardant la priorité et `whitelist`/`blacklist` s'appliquant aussi aux modèles découverts. Résout le cas `command-code` : les nouveaux modèles du provider (ex. `claude-opus-5-5`) apparaissent sans éditer la config. La boucle d'application des *discovery loaders* (auparavant codée en dur pour gitlab) est désormais générique ; toute erreur réseau est *fail-open* (aucun modèle, démarrage préservé).

## [v2.3.1] - 2026-09-26

### Added
- **Preset d'activation JEV `profile: "safe"`** : une clé unique active d'un coup les hooks JEV à risque nul ou faible — `route`, `plan`, `relevance`, `review`, `next_action` et `intake` — sans changer le défaut, qui reste opt-in. Un `enabled` explicite gagne toujours : `enabled: false` à côté du profil reste éteint. `guard` (risque élevé), `untrusted` et `compaction` (risque moyen) ne sont jamais impliqués par un profil et s'activent individuellement. L'expansion est une fonction pure (`ConfigJev.resolve`), appliquée au **seul chemin de lecture** de la config (`loadInstanceState`), donc les écritures (`update`) conservent le profil brut. Rappel : activer `intake` n'élague rien — `intakeApplies()` renvoie toujours `false` depuis `34a56c749`, les sorties d'outils traversent l'intake intactes.

### Fixed
- **Tests `intake-hooks` alignés sur le contrat « never prune »** : deux cas assertaient le comportement de fusion/élagage retiré par `34a56c749` ; ils vérifient désormais `kept === undefined` et l'absence de requête intake supplémentaire (une seule requête `post`). Suite JEV : 180 pass / 0 fail, `tsgo --noEmit` exit 0.

## [v2.2.38] - 2026-09-24

### Added
- **L'agent lean reçoit une orientation du workspace dès le premier tour** : `repo_overview` était enregistré uniquement sous `flags.experimentalScout` et refusé par défaut (`repo_overview: "deny"`), donc invisible pour l'agent lean qui devait le découvrir via `tool_search`. Il est désormais enregistré inconditionnellement dans le catalogue builtin, autorisé, et épinglé dans `LEAN_CORE_TOOLS` — donc présent dès le premier tour. Le niveau de détail suit une divulgation progressive (`depth` par défaut **1**, à escalader vers 2 puis 3 seulement si l'architecture reste ambiguë) et sa sortie est bornée par `lean-output-policy` (6 000 caractères / 200 lignes).

### Fixed
- **Un plafond d'outils Lean trop court rejetait le tour entier** : `src/session/tools.ts` calculait `requiredCount` (noyau obligatoire ∪ `always_tools`, restreint au catalogue visible) puis **échouait** (`Effect.fail(cap.reason)`) dès que `max_tools` ne couvrait pas `requiredCount + 6` (marge dynamique). Or ce noyau dépend de la session : un objectif actif épingle deux outils de cycle de vie, et la politique mémoire cinq outils MCP — le même `max_tools=28` suffisait donc à une session neuve et échouait sur une session vivante. Comme le handler transforme **toute** erreur en `BadRequest({})` vide, la cause restait invisible et la session devenait définitivement incapable d'envoyer un prompt. La garde journalise désormais les nombres (`configuredMax`, `requiredCount`, `minimum`, `core`) et **élève le plafond effectif au minimum** au lieu de rejeter le tour : le noyau obligatoire tient toujours, la marge dynamique est préservée.
- **`turn_plan` enregistré par la config mais jamais instruit** : `src/tool/registry.ts` acceptait `flags.experimentalTurnPlan || cfg.experimental?.turn_plan === true`, alors que les deux sites d'injection du prompt (`src/session/prompt.ts`) ne testaient que le **flag d'environnement**. Avec `experimental.turn_plan: true` et sans `OPENCODE_EXPERIMENTAL_TURN_PLAN`, l'outil était donc offert au modèle **sans** le bloc `<turn_plan_protocol>`, sans capsule de rappel et sans capsule de réconciliation : mesuré **0 appel `turn_plan` sur 1634 parts** dans `ses_f372ec0d6ffemLCCs1Z7DrXgxv`, et `declaredIntent` — seul signal du plan vers la décision de boucle — restait vide. Les sites partagent maintenant le prédicat unique `TurnPlan.enabled({ flag, config })`. L'instruction demande en outre un plan **à chaque tour** (et non plus seulement « avant de terminer un tour laissant du travail ouvert ») et interdit de le restituer dans la réponse visible : le plan reste dans le raisonnement, sans coût d'historique.
- **Un correctif déclaré mais jamais câblé** : le commit `76779719b` (v2.2.31) a introduit la constante `gitTimeout = Duration.seconds(60)` et son commentaire dans `src/snapshot/index.ts`, et son message affirmait « Every snapshot git call now passes timeout: 60s » — mais son diff n'ajoute **aucun** `timeout:` aux appels `appProcess.run`. Les commandes git du snapshot restaient donc **sans échéance** : le mode d'échec que v2.2.31 prétendait corriger (un enfant qui ne sort jamais parke le tour) était toujours possible.
- Les deux sites de spawn git du snapshot (le helper `git()` — qui couvre aussi `check-ignore` — et le lot `cat-file --batch`) passent désormais `timeout: gitTimeout`. `RunOptions.timeout` est honoré par `Effect.timeoutOrElse` (`packages/core/src/process.ts:168`), qui **tue** l'enfant ; l'appel échoue alors dans le chemin d'erreur déjà en place (résultat `code 1`) : la capture dégrade et se journalise au lieu de bloquer la phase pré-provider.
- **Le corps d'erreur ne jette plus la cause** : les handlers d'instance (`handlers/session.ts`, `handlers/workspace.ts`, `handlers/mcp.ts`) convertissaient **toute** erreur en `HttpApiError.BadRequest({})` / `HttpApiError.InternalServerError({})`. Or le payload de ces erreurs est `{ _tag }` **seulement** (vérifié dans `effect@4.0.0-beta.66`, `unstable/httpapi/HttpApiError.d.ts`) : la cause était structurellement inexpressible, côté client comme côté log — c'est précisément ce qui a rendu l'incident du plafond d'outils Lean (23/09) illisible. Les 13 sites passent par `ApiError.badRequest(cause)` / `ApiError.internalError(cause)` (`src/server/routes/instance/httpapi/errors.ts`), qui transportent `InvalidRequestError` (400) et `UnknownError` (500) — **statuts strictement inchangés**. La raison est **bornée** (300 caractères) et **masquée** : chemins absolus → `<path>`, affectations sensibles (`token=`, `apiKey:`, `authorization`…) → `<redacted>`. `InvalidRequestError` étant déjà déclaré sur tout endpoint d'instance par `SchemaErrorMiddleware`, seuls les deux 500 (`share`/`unshare`) ont dû être déclarés.
- **`SessionShare.share` échouait en *défaut*, donc le mapping ne s'exécutait jamais** : `src/share/session.ts` faisait `throw` au lieu de produire un échec typé. Le défaut était intercepté par `middleware/error.ts`, qui le remplaçait par « Unexpected server error (ref err_…). Check the server log for details. » — le message du service n'atteignait donc jamais le handler. Il échoue désormais typé (`yield* Effect.fail(...)`), conforme à son canal d'erreur déclaré (`Effect<…, unknown>`) : le mapping devient effectif **et** le `Effect.ignore` de l'auto-share (l. 45) devient réellement effectif, un défaut n'étant pas rattrapé par `Effect.ignore`.

### Fixed
- **`turn_plan` cadrait le tour comme *une* action, ce qui n'économisait aucun tour** : protocole (`src/session/turn-plan.ts`, `instruction()`), capsule de rappel (« Take that action now »), capsule de réconciliation et description de l'outil (`src/tool/turn-plan.ts`) demandaient « the **ONE** action you will take next ». Le tour est désormais cadré comme un **lot** — `intent` = l'objectif borné que le tour livre (les actions indépendantes à grouper/en parallèle), `expect` = la preuve que ce lot est livré — **sans** perdre l'exigence du plan **à chaque tour** acquise en v2.2.35. ⚠️ **Mesure honnête (n=6 par côté)** : sur un scénario à 3 écritures indépendantes + 1 listing, le nombre de tours est **identique** (médiane 5 vs 5 ; ancien 5,6,8,5,5,5 contre nouveau 5,5,6,5,6,5). La cause est ailleurs : le modèle **groupe déjà** les trois écritures dans le **même** tour 0 (3 résultats `← Write` sous un seul step), et les tours suivants se consomment **après** le travail — l'`expect` déclaré (« then list the directory ») n'étant jamais livré, `declaredIntent='execute'` maintient la boucle jusqu'au budget idle. Le cadrage « one action » n'était donc pas le facteur limitant de l'économie de tours.
- **L'exécution de `turn_plan` polluait la transcription TUI** : l'outil tombait dans le rendu générique (`GenericTool`) des deux renderers (`routes/session/index.tsx`, `feature-plugins/system/session-v2.tsx`), soit une ligne `# turn_plan …` à chaque tour. Un prédicat partagé `isHiddenTool` (`cli/cmd/tui/util/hidden-tools.ts`) l'exclut du rendu **et** des décomptes `hasTools` (qui gouvernent footer et durée) : via `shouldHide` côté v1, via une garde au montage d'`AssistantTool` côté v2, plus la liste d'outils du composant `Task`. La partie reste **en session** (le modèle garde son résultat) et `sync-v2.latestTool` n'est **pas** filtré — il met à jour l'état depuis le flux, il n'affiche rien.

### Tests
- `bun test --timeout 30000 src/session/turn-plan.test.ts src/cli/cmd/tui/util/hidden-tools.test.ts src/session/continuation.test.ts` : **37 pass / 0 fail** — le protocole nomme le lot (« BATCH this turn delivers », « parallel tool calls »), n'énonce plus « the ONE action » et **conserve** « On every turn » ; plus le prédicat `isHiddenTool` et une garde de câblage vérifiant que les deux renderers le consultent. `tsgo --noEmit` : **exit 0**.
- A/B mesuré sur binaires déployés, marqueurs d'octets à l'appui : ancien `E309A5BE…` (2.2.36, `the ONE action`) contre `F73D4298…` (2.2.37, `BATCH`) — 6 runs par côté (`opencodev2 run --print-logs --log-level INFO`), tours = `max(step)+1`, travail par tour = lignes de résultat d'outil par step. Limite : en mode `run` l'auto-continue est **désactivé** (`reason=autocontinue-disabled`), l'essai ne reproduit donc pas l'économie de la TUI interactive.
- `bun test src/session/turn-plan.test.ts` : **23 pass / 0 fail**, dont trois cas sur `TurnPlan.enabled` (chemin config-seule qui était cassé, flag seul, ni l'un ni l'autre) et deux sur le libellé du protocole (« On every turn » / « Keep the plan out of your visible answer »).
- `bun test src/session/tools-allowlist.test.ts src/tool/lean-output-policy.test.ts` : **19 pass / 0 fail** ; `tsgo --noEmit` : **exit 0**.
- Reproduction du défaut de cap : `opencodev2 run --format json --agent lean --session ses_f372ec0d6ffemLCCs1Z7DrXgxv` (2.2.34) → `{"type":"error","sessionID":"ses_f372ec0d6ffemLCCs1Z7DrXgxv","error":{"_tag":"BadRequest"}}`, `RUN_EXIT=1` en 16 s.
- `bun test --timeout 30000 test/server/httpapi-error-reason.test.ts` : **8 pass / 0 fail** — raison bornée (plafond de longueur), masquage chemin absolu + sentinelle secrète **absente** du résultat, préservation littérale des nombres du plafond (`configuredMax/requiredCount/minimum`), plus deux épreuves de bout en bout sur le vrai serveur : `GET /session/:id/message?before=abc` → **400** `{"_tag":"InvalidRequestError","message":"\"before\" requires \"limit\""}` (le handler produit l'erreur, pas le décodage du schéma) et `POST /session/:id/share` avec `share: "disabled"` → **500** `{"_tag":"UnknownError","message":"Sharing is disabled in configuration"}` (auparavant « Unexpected server error (ref …) »). Le fichier fixe `setDefaultTimeout(30_000)`, la commande canonique du paquet étant déjà `bun test --timeout 30000`.
- Note d'environnement : sans `--timeout`, le fichier échoue sur `afterEach hook timed out` (5 s) — le fichier voisin `httpapi-schema-error-body.test.ts`, **non modifié**, échoue à l'identique ; ce n'est donc pas un effet du correctif. `resetDatabase()` appelle déjà `disposeAllInstances()`, la double invocation doublait inutilement le travail de démontage.

### Contexte
- Symptôme : « Sending the prompt failed. Open console for more details. » sur l'agent Lean, après l'ajout de `turn_plan` à `experimental.hot_path.always_tools`.
- ⚠️ **Correction (v2.2.35) — la conclusion « la config n'est pas en cause » était fausse.** L'essai d'alors portait sur une **session neuve**, dont le `requiredCount` diffère de la session en cause : avec `environment_state: true`, un objectif actif et `{jev, turn_plan}` dans `always_tools`, `requiredCount` ≈ 23-24, donc `minimum = requiredCount + 6 = 30 > 28`. Le cap **est** atteint, et c'est bien l'ajout de `turn_plan` qui a fait franchir le seuil — exactement le diagnostic initial de l'utilisateur. La réfutation reposait sur une généralisation abusive d'un run sur session neuve ; elle est retirée.
- Cause réelle du blocage **pré-provider** (v2.2.34, distincte du cap) : session `ses_f33215a58ffeDPjknlXcYvigus`, log `service=snapshot … error launching git: Accès refusé` puis `service=session.prompt … step stalled before provider; releasing session` à +299355 ms (`src/session/prompt.ts:1779`). `snapshot.track()` est attendu **avant le stream LLM** (`src/session/processor.ts:144`) et un refus de lancement est rejoué par `retryTransientLaunch` (8 tentatives) : sur cet hôte un spawn refusé coûte des dizaines de secondes (`add()` mesuré à 153 s), donc `track()` peut dépasser le budget pré-provider et faire libérer la session.

## [v2.2.31] - 2026-09-22

### Fixed
- Une attente auxiliaire non bornée ne peut plus parquer un tour. Le helper `git()` du snapshot (`src/snapshot/index.ts`) appelait `appProcess.run` **sans délai** : un enfant qui ne se termine jamais — observé sur cet hôte, un `git check-ignore --no-index --stdin -z` resté vivant 17 minutes après la mort de son parent — laissait l'appel en attente indéfiniment, après le `step-finish`, sans erreur, sans ligne de log et sans watchdog pour le libérer. Toutes les commandes git du snapshot passent désormais un `timeout` de 60 s (option déjà honorée par `RunOptions.timeout`, `packages/core/src/process.ts`) : un enfant qui ne sort pas fait échouer l'appel dans le chemin d'erreur déjà en place (résultat `code 1`), donc la capture dégrade et se journalise au lieu de bloquer le tour.
- Preuve du défaut : session `ses_f3fcaddb3ffeNxfk9iqKZxqeN6`, dernier message `msg_0c86aab5d001H6ZSmyrWH1Qm0X` (09:20:29) resté coincé entre son `step-finish` (09:20:41) et l'itération suivante — aucune ligne `step=21 loop`, aucun part, aucun log pendant 16 minutes — et libéré **uniquement** par l'annulation manuelle de l'utilisateur à 09:36:25 (`service=session.prompt … cancel`, puis `error=Aborted process`, puis `cleanup` en 1,2 s avec `patchFiles=0`).

### Tests
- `packages/core/test/process/run-timeout.test.ts` : un enfant qui démarre et ne se termine jamais (spawner injecté, aucun processus réel) fait échouer `AppProcess.run` **et** est tué, pour qu'il ne s'accumule pas en orphelin ; sans le délai, bun tue le test sur son propre timeout, ce qui est le discriminant. Le test est déterministe (attente bornée du kill), contrairement à une assertion synchrone sur le finalizer.
- `bun test test/process` : **30 pass / 0 fail** (deux exécutions consécutives) ; `bun typecheck` (tsgo) `packages/core` et `packages/opencode` **exit 0**.

### Mesure
- Portée honnête : la correction borne l'attente **auxiliaire** prouvée (git de snapshot). L'évidence ne permet **pas** de trancher, pour le park observé, entre cette attente et celle du flux du modèle : la durée `duration=954338` du flux mesure la portée du `Stream.scoped` tenue ouverte par le consommateur (`src/session/llm.ts:442-501`), pas une attente du fournisseur. La cause amont du non-EOF du git n'est pas établie non plus. Binaire `2.2.31` installé (`%APPDATA%\npm\opencodev2.exe`, `--version` → 2.2.31, SHA-256 identique au build, écrit 09:36:22) ; l'hôte `PID 33408` exécute encore 2.2.30 jusqu'à son redémarrage.

## [v2.2.30] - 2026-09-22

### Fixed
- Le retour de l'`EPERM` après 2.2.29 n'est pas nié : la reprise par **site d'appel** avait un budget trop court. Mesure : l'ancien budget (`Effect.retry` `times: 4`, `Schedule.exponential(50 ms)`) autorisait **5 tentatives ≈ 750 ms**, alors que les refus arrivent **en rafales** — `git checkout` a été refusé **6 fois de suite** dans la session du constat, et un refus `pwsh` supplémentaire a été capturé pendant la vérification. La reprise vit désormais au **point de passage unique** du spawner (`packages/core/src/cross-spawn-spawner.ts`), traversé par **tout** appelant (`git`, `pwsh`, ripgrep, snapshot, worktree, provider), avec un budget de **8 tentatives ≈ 6,35 s** (`packages/core/src/launch-retry.ts` : 50/100/200/400/800/1600/3200 ms). Le refus n'est rejoué que si **rien n'a démarré** : un échec survenu après un vrai démarrage n'est jamais rejoué, l'enfant ayant pu agir.
- La capture de snapshot ne peut plus bloquer un tour. Dans `src/session/processor.ts`, `snapshot.track()` (capture initiale, `step-start`, `step-finish`) laissait remonter un refus de lancement git en **erreur de message** (`UnknownError {"message":"EPERM ... uv_spawn 'git'"}`), ce qui avortait le pas — c'est le chemin exact de l'erreur de 08:52:15. La capture est désormais non fatale et journalisée : un hôte qui la refuse perd le diff enregistré, pas la progression du tour.

### Tests
- `packages/core/test/process/spawner-launch-retry.test.ts` (2 verts) : le spawner reçoit un lanceur injecté qui refuse deux fois puis démarre ; un appelant **sans aucune reprise locale** (`AppProcess.run`) aboutit et compte 3 lancements ; un échec réel (`ENOENT`) n'est **pas** rejoué (1 lancement, échec restitué). Preuve par mutation : sans la reprise du point de passage, le premier refus fait échouer l'appelant. Aucun processus réel n'est lancé, donc le test reste déterministe sur cet hôte.
- `packages/core/test/process/git-launch-retry.test.ts` (6 verts) inchangé. `bun typecheck` (tsgo) : `packages/core` et `packages/opencode` exit 0.

### Mesure
- Budgets comparés à l'exécution : ancien **5 tentatives / 750 ms**, `BUDGET_OLD_COVERS_BURST6=False` ; nouveau **8 tentatives / 6350 ms**, couvre la rafale de 6. En direct : `pwsh: RAW launchRefusals=1/10 … RETRIED surfaced=0/10` — le refus capturé est absorbé par la reprise ; `git: RAW 0/40` (le refus est en rafales, pas en boucle serrée).
- Portée honnête : la cause du refus n'est **pas** identifiée avec certitude (protection temps réel de l'hôte, attribution non prouvée). Ce correctif rend le refus **surmontable et non bloquant**, il ne prétend pas supprimer la cause. Le binaire `2.2.30` est installé (`%APPDATA%\npm\opencodev2.exe`, `--version` → 2.2.30) ; les processus déjà lancés continuent d'exécuter l'ancien code jusqu'à leur redémarrage.

## [v2.2.29] - 2026-09-22

### Fixed
- La création de processus refusée par intermittence sur l'hôte (`EPERM: operation not permitted, uv_spawn 'git'` / `'pwsh.EXE'`, `error launching git: Accès refusé.`) n'atteint plus l'agent : la politique de reprise des lancements transitoires, déjà appliquée aux spawns git du snapshot/worktree/project, est branchée sur les chemins qui font face à l'utilisateur — le shell de l'agent (`src/tool/shell.ts`), la recherche ripgrep (`src/file/ripgrep.ts`) et le spawn du provider (`src/session/prompt.ts`) — et une variante synchrone (`retryTransientLaunchSync`) couvre les helpers `execSync` du démon (`src/daemon/auto-commit.ts`). Le classifieur (`isTransientLaunchFailure`, `packages/core/src/process.ts`) reconnaît le refus sous toutes ses formes observées : `EPERM|EACCES|EBUSY` sur `code`, tag `PermissionDenied`/`Busy` sur `_tag`, texte du wrapper git, et `reason`/`cause` d'un `PlatformError` même lorsque son propre message est vide. Une reprise consommée sans succès restitue l'échec réel, jamais un succès fabriqué.
- L'interruption « Sending the prompt failed. Open console for more details. » de la session « Intégration Pstudio authentification de société » (`ses_f3fcaddb3ffeNxfk9iqKZxqeN6`) est la face TUI du blocage pré-provider déjà corrigé (watchdog `6b0050546`) : cause commune = lancement de processus refusé/cassé, traitée par le même correctif.

### Tests
- `packages/core/test/process/git-launch-retry.test.ts` (6 verts) : classement des refus mesurés sur ce poste, y compris à travers `AppProcessError` (dont le message est vide) et un `PlatformError` de tag `Unknown` dont la cause porte `EPERM` ; reprise d'un effet refusé puis arrêt sur le premier échec réel ; reprise synchrone. Le test à spawn réel a été retiré : sur cet hôte il échoue de façon non déterministe (`Received: 5`).
- `packages/opencode/test/tool/shell-launch-retry.test.ts` (1 vert) : discrimination prouvée par mutation — le spawner injecté refuse le lancement et `starts.count` doit atteindre le budget de reprise ; sans le câblage de `shell.ts`, le test échoue (`Expected: >= 5, Received: 1`), avec lui il passe. Aucun processus réel n'est lancé, donc le test reste déterministe.

### Mesure
- Avant/après sur le spawner réel (`git` 40 itérations, `pwsh` 10) : aucun refus de lancement en boucle serrée (0/40, 0/10) — le refus est **en rafales** : `git checkout` refusé 6 fois de suite pendant la session, `pwsh.EXE` refusé via l'exécuteur, `node → git` refusé (`EPERM`, errno `-4048`). Le discriminant déterministe est donc le test de mutation ci-dessus, pas un comptage de spawns (impossible à garantir sur cet hôte).

## [v2.2.27] - 2026-09-21

### Added
- Allocation de contexte par cible, déterministe et active par défaut (désactivable par `experimental.hot_path.context_slots`) : `src/session/context-ledger.ts` alloue un slot canonique par fichier, URL, commande ou requête, rafraîchi sur place au lieu d'être recopié, de sorte qu'une longue session porte une ligne bornée par cible au lieu d'une série de copies. La fraîcheur est décidée et jamais devinée : tout appel classé mutant avance une époque de session, une observation reste valable tant que l'époque n'a pas bougé et que son TTL (120 s par défaut) n'a pas expiré, et le classement est conservateur — hors liste blanche de lecture seule, un appel est mutant ; `|`, `;`, `&`, backticks, `$(...)` et redirection disqualifient une commande, et un nom de lanceur ne prouve rien (`bun --version` observe, `bun add` installe). Un appel de lecture seule prouvé inchangé est désormais répondu depuis le slot par un avis `[present]` au lieu d'être exécuté : ni aller-retour d'outil, ni seconde copie dans le contexte. Les slots de fichier enregistrent l'union des plages de lignes déjà détenues. La capsule `<context_slots>` — une ligne canonique par cible courante, les cibles périmées étant nommées et non citées — est injectée au prompt à côté de la capsule de progression et reconstruite à chaque tour. Une compaction invalide tous les slots, car seule la synthèse peut avoir fait disparaître l'observation que l'avis promettait. `read` et `inspect_batch` sont exemptés et gardent leur propre compte rendu.
- Juge de pertinence JEV (`src/jev/relevance.ts`, `jev.relevance.enabled`, seuils `threshold` 0.25 et `ambiguous_threshold` 0.6) pour le seul cas que les octets ne tranchent pas : un appel de lecture seule qui ressemble à un quasi-doublon de ce qui est déjà détenu. Il ne refuse jamais un appel, ne demande jamais de permission et ne touche jamais un appel mutant ; sous `jev.shadow` il annote au lieu d'agir ; il est mémoïsé par (outil, arguments, surface observée, seuils) et fail-open.
- Sélecteur de prochaine action JEV (`src/jev/next-action.ts`, `jev.next_action.enabled`) : un choix fermé — continue, reobserve, switch_strategy, verify, answer, blocked — rendu comme une ligne de guidance à côté du résultat. La question est fusionnée dans la requête déjà émise pour la revue, donc un pas coûte au plus un aller-retour JEV quel que soit le nombre de hooks activés, et aucun quand les deux sont éteints.

### Fixed
- Le préfixe de prompt est de nouveau cachable sur toute sa longueur. `applyCaching()` (`src/provider/transform.ts`) ne posait ses deux points d'ancrage glissants que sur les deux derniers messages : le corps de l'historique, réécrit de tour en tour dans le segment `system` par les blocs volatils (working-state, environment_state, goal_reminder, progress_state, avis), était donc refacturé au plein tarif à chaque tour. Les blocs volatils sont désormais sortis du segment `system` et injectés en queue, marqués `<system-reminder>` — reconstruits, jamais persistés, jamais reproduits à l'octet près par le réseau — et le point d'ancrage couvre la fin du tour précédent plus les derniers messages réutilisables, dans la limite de quatre, le plafond du fournisseur. Mesuré sur la session auditée (`ses_f3fcaddb3ffeNxfk9iqKZxqeN6`, 876 pas, `deepseek/deepseek-v4.1-flash`, agent `lean`) : taux de lecture en cache 44,5 % → 90,7 %, coût prompt contrefactuel 1,4325 $ contre 8,2116 $ réellement facturés — environ 70 % du coût de session. Le bloc `skillsList`, stable pour tout le tour et potentiellement volumineux, avait suivi ce déplacement : il appartient au préfixe caché, à côté des instructions et de l'environnement stable, et reste donc dans le segment `system` — seuls les blocs reconstruits à chaque pas vont en queue.
- `Overflow.trigger()` (`src/session/overflow.ts`) devient la source unique du seuil de compaction, et `session_info` publie `limits` (context, usable, reserved, maxOutput, trigger) : la valeur rapportée est celle qui est appliquée, plus une valeur recalculée à côté. Le sondage de la passerelle tranche la question de la fenêtre : `GET /provider/v1/models` annonce `context_length: 1000000` pour `deepseek-v4.1-flash`, la config était donc déjà alignée, et le pivot observé à 160 000 vient de `compaction.absolute_trigger: 160000` (avec `threshold: 0.6` sur 968 000 utilisables), pas d'une fenêtre de 200 k. Le déclenchement anticipé `read_heavy_trigger` ne s'arme plus quand le fournisseur facture la lecture en cache (`cost.cache.read > 0`) : compacter plus tôt jette un préfixe déjà payé et coûte plus que les jetons qu'il économise ; une valeur explicite de l'opérateur reste prioritaire.
- Le harnais contraint le lotissement. Un appel de lecture seule répété dans la même étape est coalescé dans le premier (`ContextLedger.coalesces`, `src/session/context-ledger.ts`, branché dans `src/session/tools.ts` sur l'identifiant du message assistant) au lieu de payer un second aller-retour et d'ajouter une seconde copie des mêmes octets ; un appel mutant n'est jamais coalescé et une revendication ne survit pas à l'étape. Une lecture bornée dit désormais comment continuer : pointeur `offset=` **et** suggestion `grep` (`src/tool/read.ts`), parce que parcourir un long fichier séquentiellement est la façon coûteuse d'atteindre un symbole. Les écritures d'état, elles, sont déjà coalescées : le ledger rafraîchit le slot en place et une seule carte de working-state est ajoutée par étape.

### Tests
- `test/session/overflow.test.ts` (8 verts) : le pivot de la session auditée — contexte 1 000 000 sondé sur la passerelle, `threshold` 0,6, `absolute_trigger` 160 000 → `usable` 968 000, `proportional` 580 800, trigger **160 000**, exactement la valeur observée dans la session auditée (dernier pas sous le seuil 159 967, six pas au-dessus, maximum 161 715) ; bascule faux/vrai à la valeur près ; `read_heavy_trigger` inerte en présence de cache, armé sans cache, prioritaire lorsqu'il est explicite.
- `test/tool/session-info.test.ts` (2 verts) : sortie observée de l'outil — `limits.context` 1 000 000, `usable` 968 000, `trigger` 160 000 — et absence de `limits` lorsqu'aucun modèle ne se résout.
- `src/session/context-ledger.test.ts` (24 verts) : coalescence par étape — cible identique coalescée, cible distincte intacte, revendication jamais reportée à l'étape suivante, appel mutant jamais coalescé, avis `[coalesced]` sans recopie des octets.
- `test/tool/read.test.ts` (56 verts) : un fichier de 2 500 lignes rend `Showing lines 1-2000 of 2500`, `Use offset=2001 to continue` **et** la suggestion `grep`, la ligne 2 500 n'étant pas citée ; un petit fichier conserve `End of file`.
- `test/provider/cache-anchor.test.ts` (4 verts) : ancrage du point d'ancrage ([0,9,10,11]), guidance volatile non cachée ([0,6,7]), budget ≤ 4, préfixe stable quand seule la queue volatile change. `test/provider/transform.test.ts` (224 verts) et `src/session/working-state*.test.ts` inchangés au vert.
- `test/session/context-budget.test.ts` (2 verts) : la couche de test ne fournissait pas `FetchHttpClient` — même besoin non satisfait que dans `prompt.test.ts` (`Service not found: effect/HttpClient`, 0 vert et 2 rouges à HEAD, reproduit par stash puis `git stash pop`). Une fois la couche fournie, le test a désigné le défaut de cacheabilité du bloc `skillsList` décrit ci-dessus, désormais corrigé. Rouges préexistants restants, reproduits sans ces changements : `test/tool/registry.test.ts > hides task background parameter unless experimental background subagents are enabled` (`Received: undefined`, déjà rouge le 2026-09-12 dans le journal de pannes du fork) et les trois tests de références configurées de `test/session/prompt.test.ts`, échouant à l'identique dans l'état entièrement pré-P0 (`git checkout bc4b8df7a -- src/session/prompt.ts test/session/prompt.test.ts`). `bun typecheck` (tsgo) exit 0.
- `src/session/context-ledger.test.ts`, `test/jev/relevance.test.ts`, `test/jev/next-action.test.ts` : 37 tests au vert (classement lecture seule/mutant, fraîcheur par époque et TTL, fusion des plages de lignes, avis de présence, capsule, invalidation par compaction, bandes de pertinence, mémoïsation, fusion en un seul aller-retour). `src/session`, `src/tool` et `test/jev` dans leur ensemble : 356 tests au vert, `bun typecheck` (tsgo) exit 0.
- `test/session/prompt.test.ts` : la couche de test ne fournissait `FetchHttpClient` qu'au registre d'outils, alors que `SessionCompaction.layer` exige `HttpClient` (`src/session/compaction.ts`) ; le besoin non satisfait remontait jusqu'à l'environnement de `SessionPrompt`, et **toute** la suite échouait déjà à HEAD — 0 vert, 14 ignorés, 59 rouges, tous sur `Service not found: effect/HttpClient`. Le fournisseur est désormais passé aussi à la couche `SessionPrompt` : 52 verts mesurés à HEAD (production d'origine) et 53-54 avec ces changements, dont le nouveau test d'intégration « answers a repeated read-only call from the context slot ». Les 8 rouges restants (52 verts) sont préexistants : cinq dépassements de délais internes (3 s, 5 s, 30 s) sur les sous-tâches — `concurrent loop callers all receive same error result` dépasse son propre délai de 3 s à HEAD comme ici (`[3002.00ms] ^ this test timed out after 3000ms`) — et trois tests de références configurées (`Expected: 2, Received: 4` deux fois, `received value must be a non-null object` une fois), reproduits à l'identique avec `prompt.ts` **et** `prompt.test.ts` remis à l'état pré-P0 (`bc4b8df7a`), donc indépendants de ces changements.

## [v2.2.26] - 2026-09-19

### Changed
- Un verdict de garde-fou mémoïsé dont la décision est `allow` est désormais tracé (`jev guard memoised`) : le gain du cache était invisible en production, la décision `allow` — le cas majoritaire — n'émettant aucun log. Le log est additif ; la voie de refus est inchangée.

## [v2.2.25] - 2026-09-19

### Fixed
- Le plan JEV n'est plus tiré pour les requêtes utilitaires : l'agent de génération de titre (`small: true`) traversait le même chemin de préparation et écrasait le plan de la session, gaspillant un aller-retour JEV et injectant un plan calculé pour un prompt que le modèle ne reçoit jamais comme tâche. Mesuré en direct : deux décisions de plan par tour en 2.2.24, une seule en 2.2.25.

## [v2.2.24] - 2026-09-19

### Added
- Trois leviers JEV de réduction du contexte et du nombre de tours, tous additifs et fail-open : (1) compaction — les paires d'appels d'outil les plus lourdes de la tête de compaction sont soumises à JEV, un résultat réfuté est remplacé par un marqueur et un appel réfuté est retiré du transcript, et un échec de JEV renvoie la tête inchangée ; (2) garde-fou — le verdict d'un appel (outil + arguments) est mémoïsé par session et réutilisé sans nouvel appel JEV, invalidé par tout changement d'arguments, de tour, de seuil ou par un nouveau marqueur d'injection ; (3) plan — JEV rend une checklist typée (forme de la réponse attendue + phases requises) injectée dans le contexte de session.

### Tests
- `test/jev/` : 112 tests au vert (compaction, mémoïsation, plan, garde-fou, client, routage, revue).

## [v2.2.23] - 2026-09-19

### Fixed
- Un appel d'outil explicitement demandé par l'utilisateur n'est plus refusé sans recours : la branche `deny` du garde-fou se déclenchait sur le seul niveau de risque, sans consulter la demande utilisateur, contrairement à la branche `ask`. `deny` reste réservé aux appels non demandés ; un refus fondé sur une provenance non fiable reste absolu.

## [v2.2.19] - 2026-09-19

### Fixed
- Harnais d'évaluation : une commande de validation dont l'enfant n'a pas pu démarrer (refus de création de processus Windows — `uv_spawn` EPERM, `cmd.exe` tué sans statut, ou sortie `5` = `ERROR_ACCESS_DENIED`) était comptée comme un **échec de l'artefact**, transformant un démarrage d'enfant intermittent en régression fantôme. `validate()` ne retente désormais qu'une tentative qui n'a produit **aucun verdict** ; un code de sortie réellement émis par la commande est renvoyé tel quel et n'est jamais masqué.

### Tests
- `src/eval` : 86 tests au vert, aucune régression introduite ; les cas auparavant intermittents passent en isolation. Le refus de spawn résiduel qui remonte via `cmd.exe` (sortie `1`) reste hors du prédicat sûr et est documenté comme limite connue.

## [v2.2.18] - 2026-09-19

### Fixed
- Régression de l'auto-démarrage du démon : le démon étant lancé **détaché** (`detached: true` ⇒ `DETACHED_PROCESS`), il n'a plus de console ; ses enfants console (`git`, `bun typecheck`, `cmd`) allouaient donc chacun une **nouvelle fenêtre de terminal visible**, ouverte puis fermée en boucle par la patrouille d'inactivité — l'ordinateur devenait inutilisable. Les 6 sites de spawn non gardés passent désormais `windowsHide: true` (`idle.ts` ×2, `auto-commit.ts` ×2, `auto-pr.ts` ×2) ; les 4 sites déjà gardés (`autostart.ts`, `auto-executor.ts` ×3) le restent.

### Tests
- Nouvelle suite `test/daemon/console-visibility.test.ts` : échoue si un site de spawn de `src/daemon` cesse de déclarer `windowsHide: true` (garde-fou vérifié par mutation : le retrait d'un `windowsHide` fait échouer le test avec le fichier et la ligne fautifs).

## [v2.2.17] - 2026-09-18

### Added
- Auto-démarrage du démon `opencodev2` : toute commande **active** (`tui`, `attach`, `run`, `serve`, `web`) garantit désormais un démon unique en arrière-plan, lancé par une vraie voie de spawn détaché (`spawnDaemonDetached`) et non plus par un simple `daemon start`. Les commandes non actives (`models`, `tasks list`, …) ne démarrent aucun démon. Le démarrage est idempotent — un second appel constate le démon vivant et n'en crée pas un second —, non bloquant, et ne peut jamais faire échouer la commande appelante : `ensureDaemonStarted()` est enveloppé d'un try/catch. L'opt-out `OPENCODE_NO_DAEMON_AUTOSTART=1` est documenté dans `opencodev2 daemon --help`.

### Fixed
- Course au démarrage à froid entre commandes concurrentes : deux commandes actives lancées simultanément pouvaient créer **deux** démons, le contrôle par PID ne voyant rien pendant les plusieurs secondes que prend l'amorçage d'un processus froid. Le démarrage est désormais sérialisé par un verrou fichier (`acquireSpawnLock` : création exclusive `wx`, TTL 30 s, vol du verrou périmé, relâchement par l'enfant après l'écriture du PID) ; deux `serve` simultanés aboutissent à un démon unique, prouvé en exécution réelle.
- `opencodev2 daemon start --detach` est désormais réellement non bloquant (retour ~5 s) et **signale** l'échec de lancement par un code de sortie `1` lorsqu'aucun PID vivant n'apparaît dans les 20 s, au lieu de se terminer silencieusement avec succès.

### Tests
- Nouvelle suite `test/daemon/autostart.test.ts` (8 tests) : prédicat d'auto-démarrage, écriture/lecture du fichier PID, acquisition, expiration et relâchement du verrou de spawn.

## [v2.2.15] - 2026-09-18

### Fixed
- Le retry des lancements `git` refusés par le système (`EPERM`/`EACCES`) livré en v2.2.13 ne se déclenchait **jamais** en production : `AppProcessError` porte un `message` vide, si bien qu'un prédicat qui ne lisait que `error.message` ne reconnaissait jamais un refus réel — le refus ne survit que dans `cause`/`stderr`. Le prédicat (`isTransientLaunchFailure`) est désormais conscient de `cause`/`stderr`, et le retry (`retryTransientLaunch`) est centralisé dans `packages/core/src/process.ts` puis appliqué à **chaque** site de lancement git : snapshot (`git` et `cat-file --batch`), git, worktree, project et core git. Le retry reste limité à l'échec d'AMORÇAGE (processus jamais créé) : il ne peut ni dupliquer une opération ni masquer un code de sortie rendu par git.

## [v2.2.14] - 2026-09-18

### Fixed
- La carte `<working-state>` et le bloc `<task-contract>` injecté dans le prompt divergeaient sur un tour qui relance une mission (`new_topic`) : la carte exigeait que l'ancre du contrat (`anchorUserID`) soit l'utilisateur du tour, alors que l'injection dans le prompt n'applique pas ce filtre. Un contrat actif restait donc injecté dans le prompt tout en étant annoncé « unavailable or stale » sur la carte (`goal: ""`, todo « unanchored »). L'ancre ne filtre plus que les états terminaux : un contrat en cours est désormais visible sur tous les types de tour, tandis qu'un contrat terminé hors ancre (`completed`/`blocked`) et un contrat `skipped` restent masqués sur la carte.

## [v2.2.13] - 2026-09-18

### Fixed
- Un serveur MCP dont la connexion est perdue annonçait « it reconnects automatically in the background — retry shortly » alors que la reconnexion automatique était désactivée (`experimental.mcp_autoreconnect: false`) : le message promettait un retour qui ne pouvait pas se produire. Le texte dépend désormais de la politique réellement active, et distingue la perte survenue en cours d'appel d'outil (résultat perdu, à rejouer) d'un serveur simplement indisponible. Les outils de mémoire durable redeviennent visibles dès que la reconnexion est autorisée.
- Un lancement de `git` refusé par le système (`EPERM`/`EACCES`, « Accès refusé » sur le wrapper `cmd\git.exe`) faisait échouer la commande alors que le processus n'avait jamais démarré. Le lancement est maintenant retenté jusqu'à 4 fois avec une attente exponentielle jitterée. Le retry ne peut pas dupliquer une opération : il ne couvre que l'échec d'AMORÇAGE (le processus n'existe pas), jamais un code de sortie rendu par git.

## [v2.2.12] - 2026-09-18

### Added
- Déduplication des lectures par digest de contenu : un `read` qui redemande exactement les octets d'une lecture précédente de la session reçoit un stub `<duplicate>` au lieu du contenu. L'état est tenu par un ledger persistant par session (`src/tool/read-ledger.ts`), appliqué au moment de l'ÉCRITURE du résultat : aucun message passé n'est réécrit, le préfixe du prompt reste identique octet pour octet et le cache fournisseur n'est donc pas invalidé. Un même digest n'est retenu qu'une fois par époque de compaction — la demande suivante reçoit les octets — et le ledger est borné (512 lectures, 512 contenus, 64 sessions) avec écriture atomique (fichier temporaire puis renommage, `OPENCODE_READ_LEDGER_DIR` pour l'isolation).
- Troisième axe de déduplication, « produced » : un fichier qu'un `write`, `edit` ou `apply_patch` de la session vient d'écrire n'est pas renvoyé en entier par le `read` suivant, le modèle détenant déjà ces octets pour les avoir envoyés comme arguments de son propre appel d'outil. Un stub `<produced>` les remplace ; la preuve est la paire `(mtime, taille)` relevée après l'écriture. La retenue a lieu au plus une fois par version produite et par époque, elle est annulée dès que le fichier bouge ou que la session change, et un horodatage inexploitable (mtime nul) ne sert jamais de preuve.

### Changed
- Le versionnement devient obligatoire : tout changement de code cohérent et vérifié doit être commité, sans attendre une demande explicite de l'utilisateur. La nouvelle formulation est portée par les descriptions d'outils `src/tool/shell/shell.txt` et `src/tool/todowrite.txt`, ainsi que par le texte du todo `[CLOSE]` injecté dans `src/tool/todo.ts`. `push`, `amend` d'un commit déjà poussé, `rebase`, `force-push` et la création de PR restent subordonnés à une demande explicite, car ils engagent l'historique partagé.
- Enregistrer une écriture ajoute un `stat` au chemin de succès : coût mesuré à 0,08 ms en moyenne, contre une médiane de 4,65 ms pour l'exécution d'un `write`, soit environ 1,7 %.

> **Conséquence opérationnelle** — ces descriptions sont importées statiquement au build (`import DESCRIPTION from "./shell.txt"` dans `shell/prompt.ts`, `import DESCRIPTION_WRITE from "./todowrite.txt"` dans `todo.ts`) : elles sont donc **figées dans le binaire**. Après édition, la règle n'atteint le canal embarqué qu'après reconstruction et redéploiement du binaire. Le canal effectif immédiat, sans rebuild, reste `AGENTS.md` (global et projet) et les skills, relus à chaud. Un binaire installé portant encore l'ancienne règle doit être reconstruit avant d'être considéré à jour.

### Tests
- 40 tests unitaires du ledger (suites `produced` et `producedStub` incluses) et 5 tests de bout en bout `tool.read produced-content dedup` : stub après `write`, `edit` et `apply_patch`, octets rendus lorsque le fichier a changé depuis l'écriture, octets rendus après une compaction, et retenue non répétée à la demande suivante (anti-livelock).

## [v2.2.11] - 2026-09-16

> Première version publiée depuis `v2.2.3` : elle agrège les travaux non publiés des versions intermédiaires.

### Added
- Plans de travail de session : chaque modification de tâche persiste le plan complet dans `.opencode/plans/<session>.md` (ou le répertoire de données global hors dépôt git) et ne réinjecte à chaque tour qu'une référence virtuelle `AGENTS.md` compacte — compteurs de progression et phase active — le plan restant lisible sur disque sans consommer de contexte.
- Garde-fous QA pour les vérifications autonomes longues : budgets configurables (étapes, minutes, coût), disjoncteur navigateur, périmètre d'outils et diagnostic de fin, afin d'arrêter une dérive avec une raison observable au lieu d'un échec silencieux.
- Démarrage du worker TUI sous Bun 1.4.0 : le worker émet `worker.ready` après `Rpc.listen` et le parent attend cet événement (échec ou délai de 30 s → arrêt du worker), car une requête RPC émise avant l'installation de `onmessage` était définitivement perdue et `SyncProvider` attendait indéfiniment.
- Résumé de compaction replié par défaut dans le TUI, dépliable au clavier et à la souris.

### Fixed
- Supprime automatiquement un `index.lock` git obsolète (plus de 60 s) avant chaque opération de snapshot (`track`, `patch`, `diff`). Un lock laissé par un processus git tué bloquait encore toutes les captures suivantes (`fatal: Unable to create '.../index.lock': File exists`) et déclenchait des `EPIPE` en cascade (136 erreurs et 131 avertissements dans une seule session).
- Le smoke test de build n'échoue plus sur l'`EPERM` transitoire de spawn du binaire Windows fraîchement lié : retry borné au lieu d'un simple `sleep` fixe.

### Changed
- Réduit le bruit de journal : le `stderr` des serveurs MCP (health-checks du navigateur), les démarrages `tool.registry` et les publications du bus passent d'INFO à DEBUG. Environ 16 000 lignes de log par jour en moins sur une session de travail.

### Tests
- Deux tests de snapshot déterministes : un lock périmé est supprimé et la capture reprend ; un lock frais appartenant à un git concurrent est conservé.

## [v2.2.8] - 2026-09-14

### Changed
- Stabilise le préfixe du prompt système et conserve ses fragments afin d'améliorer la réutilisation du cache fournisseur.
- Impose la localisation préalable des zones pertinentes, les lectures et sorties bornées, ainsi que des critères explicites de délégation.
- Déclenche la compaction à 100 000 tokens, ou dès 80 000 lorsque les sorties de lecture accumulées deviennent importantes.
- Replie par défaut les résumés de compaction dans le TUI, avec expansion accessible au clavier et à la souris.

### Tests
- Couvre la stabilité du préfixe, la politique système, les seuils de compaction et le rendu replié du TUI.

## [v2.2.7] - 2026-09-14

### Fixed
- L’annulation d’un sous-agent attend désormais l’arrêt réel de son runner et de tous ses descendants avant d’afficher l’état terminal `cancelled`; l’état transitoire `cancelling` évite les faux arrêts.
- Corrige l'écran noir avec Bun 1.4.0 : attente explicite du worker après installation de son gestionnaire RPC, avant envoi des requêtes de démarrage. Les messages envoyés pendant ses imports asynchrones pouvaient être perdus.
- Erreur explicite et arrêt du worker en cas d'échec ou après 30 secondes sans confirmation.

### Tests
- Quatre tests avec de vrais workers : imports asynchrones, démarrage immédiat, timeout et erreur.

## [v2.2.6] - 2026-09-14

### Changed
- Reconstruction avec Bun 1.4.0 et alignement du runtime local sur le runtime épinglé. Cette version ne corrigeait pas l'écran noir au démarrage ; le correctif est en 2.2.7.

## [v2.2.5] - 2026-09-14

### Fixed
- Les binaires autonomes Windows sont désormais construits avec Bun 1.4.0 minimum, qui remplace le trampoline TinyCC de `bun:ffi` responsable des segmentation faults après une utilisation TUI prolongée (`oven-sh/bun#31941`, corrigé par `oven-sh/bun#35246`).
- Les recherches `glob` sont interrompues après 30 secondes au lieu de laisser un tour actif indéfiniment, et la réserve configurée déclenche correctement la compaction pour les modèles sans limite d'entrée explicite.

### Tests
- Le build refuse explicitement une cible Windows sous Bun 1.4.0 ; les régressions ciblées couvrent le timeout `glob` et la réserve de compaction.

## [v2.2.4] - 2026-09-14

### Changed
- La continuité autonome dépend désormais d'une prochaine action exécutable plutôt que de la seule présence d'un objectif ou de todos ouverts ; les attentes utilisateur et rapports terminaux ne relancent plus l'agent en boucle.
- Les travaux non triviaux disposent d'un plan de session persistant référencé de façon compacte dans le contexte AGENTS, avec une projection todo bornée autour de la phase active.

### Fixed
- Les questions identiques déjà pendantes sont coalescées afin d'éviter les demandes répétées sans changement d'état.

### Tests
- Couverture ciblée de la décision de continuation, de la persistance/référence du plan, de la projection compacte des todos et de la déduplication des questions.

## [v2.2.3] - 2026-09-13

### Added
- **Fiabilisation de `tool_search`** (`session/tool-catalog.ts`, `session/tools.ts`, `mcp/index.ts`) : la récupération d'outil passe par un ordre de correspondance explicite (`exact_id` > `normalized_id` > `id_token` > `lexical`), un `resolveExact` déterministe (id exact puis normalisé `[\s_-]+`/casse, ambiguïté signalée) et un mode `browse` paginé par id stable, filtrable par `source`/`server` (métadonnées `PreparedTool.source/server`, `MCP.sanitize` exporté).
- **`tool_search` à trois modes** (`search`/`browse`/`activate`) avec états structurés (`already_available`, `reserved`, `capacity_exceeded`, `not_available`, `ambiguous`) et capacité réelle (`max`/`mandatory`/`dynamic`). Les réservations sont plafonnées aux emplacements dynamiques effectivement exposables par la sélection suivante.

### Fixed
- Un identifiant exact contenant `_` (ex. `browser_snapshot`) n'est plus manqué : la normalisation était asymétrique (le `_` n'était réécrit que dans l'index, pas dans la requête). Le classement est désormais indépendant de l'ordre d'enregistrement du catalogue.
- `tool_search` ne sur-promet plus l'exposition : au-delà du budget dynamique réel, la réponse est `capacity_exceeded` au lieu d'un `reserved` voué à être évincé.

### Tests
- `test/session/tool-catalog-reliability.test.ts` : id exact `_`, `write` vs `write_file` (ordre du catalogue), ambiguïté normalisée, pagination/filtres `browse`.
- `test/session/tool-search-benchmark.test.ts` + `script/bench-tool-search.ts` : identity 8/8, lexical 10/10, plafond paraphrase mesuré.
- Suites impactées : 48 pass / 0 fail (catalogue + fournisseur + allowlist + lean policy), 3 pass MCP, `bun typecheck` = 0.
- Documentation : `docs/tool-search-reliability.md`.

## [v2.2.2] - 2026-09-12

### Fixed
- **Lot 6 inclus dans le binaire** : `formatGoalStatusBadge` accepte désormais `Pick<GoalState, "status">` et le test `src/session/goal-status-badge.test.ts` (les 7 états d'objectif, libellés distincts) est livré. Le binaire 2.2.1 avait été construit avant ce changement ; ce build réaligne source et artefact déployé.

## [v2.2.1] - 2026-09-12

### Fixed
- **Clôture pendant un travail asynchrone** (`tool/goal-contract.ts`, lot 5) : `complete_objective` refuse désormais de clôturer tant qu'un job `BackgroundJob` **démarré par cette session** est `running` (filtre `sessionRunningJobs` sur `metadata.parentSessionId`). Un sous-agent en arrière-plan est du travail non résolu, pas une mission terminée : il faut l'attendre (`task action=wait`), collecter son résultat ou l'annuler — ou déclarer `outcome: "blocked"` pour une tâche réellement bloquée. `BackgroundJob` est résolu via `Effect.serviceOption` afin de rester inerte dans les contextes (tests) qui ne le fournissent pas.
- Tests : `src/tool/goal-residual.test.ts` couvre la propriété du job (session étrangère, job fini, job sans métadonnées).

## [v2.2.0] - 2026-09-12

### Added
- **Contrôleur de fin de mission (lots 1–4 du plan)** :
  - `session/tools.ts` — `edit_objective` et `complete_objective` sont désormais **épinglés dans le noyau** dès qu'un objectif est actif, donc accessibles même quand `tool_search` ne trouve rien ou que le plafond d'outils est saturé. C'était la cause racine observée : le modèle ne pouvait clôturer qu'en prose (« complete_objective n'est pas exposé »), ce qui produisait des réponses finales répétées.
  - `session/goal-state.ts` — nouveau champ `deliverable` (`answer | audit | plan | implementation`) inféré par `inferDeliverable()` (verbes d'action vs plan vs audit), pour adapter les règles de clôture à la nature de la mission.
  - `tool/goal-contract.ts` — `blockingResidualFindings()` : pour un objectif `implementation`, un constat `high`/`critical` laissé `residual` **refuse la clôture** (il doit être fermé avec preuve, passé `out_of_scope` par décision explicite, ou l'objectif déclaré `blocked`). Les audits, plans et réponses restent libres de documenter un défaut, conformément au besoin métier.

### Tests
- `src/session/tools-allowlist.test.ts` : pinning des outils de cycle de vie + plafond.
- `src/session/goal-deliverable.test.ts` : inférence de livrable (FR/EN).
- `src/tool/goal-residual.test.ts` : règle residual (bloque en implémentation, jamais en audit/plan/réponse).
- Suites affectées : typecheck 0 ; les 3 échecs `create_objectif`/`edit_objectif` de `goal-contract` sont la baseline préexistante, inchangée.

## [v2.1.0] - 2026-09-12

### Added
- **Redémarrage des serveurs MCP distants** (`config/mcp.ts`, `mcp/index.ts`, `daemon/mcp-control.ts`) : un serveur `type: "remote"` peut déclarer une commande `restart` (tableau de chaînes). OpenCode ne lance pas les serveurs distants ; lorsque la configuration effective d'un serveur change, lors d'un `mcp_reload` forcé, ou via l'action `restart` de `mcp-control`, la commande est exécutée (spawn détaché du scope Effect, attente bornée à 30 s) avant la reconnexion. Une commande lente n'est jamais tuée : l'autoreconnect reprend le relais. L'action `restart` de `mcp-control` exécute désormais la commande au lieu d'un simple disconnect/connect.

### Fixed
- **Hot reload des skills** (`skill/index.ts`, `session/system.ts`, `session/prompt.ts`) : le watcher ne surveillait que le dossier de configuration global. Il couvre désormais toutes les racines de découverte — dossiers de configuration (projet/global/`OPENCODE_CONFIG_DIR`), `.claude`/`.agents` global et remontée projet, et `skills.paths` — avec debounce 300 ms, rechargement complet sur `filename` nul (débordement Windows) et fermeture des watchers au teardown de la couche. Une édition de même longueur n'est plus servie depuis un cache obsolète : le cache de classement est clé par hash du contenu, et le compteur `revision()` incrémenté à chaque reload invalide le cache d'injection du prompt pendant l'exécution.
- Tests : `test/skill/skill.test.ts` (révision + relecture de contenu) et `test/mcp/lifecycle.test.ts` (commande de redémarrage distante sur `restart` et sur reload forcé).

## [v2.0.1] - 2026-09-12

### Changed
- **TUI — erreurs d'outils masquées** : les erreurs d'exécution d'outils (arguments invalides, appel répété bloqué, échec de schéma…) ne sont plus imprimées dans la conversation. Un appel d'outil échoué est seulement marqué d'une croix rouge `✗` — sur la ligne inline (`InlineTool`), sur le titre du bloc (`BlockTool`) et par action dans l'arbre `inspect_batch` — sans exposer le texte destiné à l'agent. Les refus de permission conservent leur barré.

## [v2.0.0] - 2026-09-12

### Added
- **Mission continuity** (`session/turn-intent.ts`, `ensureGoalState`): a turn is now classified as `continuation`, `intervention` (steering) or `new_topic`. An active mission survives lots — a continuation ("ok", "lot 2", "étape suivante", "poursuis") or a steering message re-anchors the objective to the current turn instead of leaving it bound to an older message id, which is exactly what silently disabled auto-continue between lots. Only a substantial new prompt starts a new objective; a terminal objective (completed/skipped/blocked) is still never resurrected by a short reply. Classification is accent- and case-insensitive.
- **Unified stop decision** (`session/continuation.ts` `decideRunDecision`, wired in `session/prompt.ts`): the loop no longer decides to stop from the objective alone. One pure function crosses the objective state, the session todo list, pending tool calls, the step limit and the autocontinue gate, and returns `continue` / `wait` / `stop` with a named reason (`open-objective`, `pending-todos`, `objective-complete`, `objective-blocked`, `awaiting-user`, `mission-skipped`, `no-objective`, `idle-budget`, `step-limit`, `autocontinue-disabled`). Open todos can now keep an autonomous run alive even without a formal contract, and every exit is logged with its reason instead of a bare `exiting loop`.
- **Strict closure** (`tool/goal-contract.ts`): `complete_objective` now takes an `outcome` (`completed` default, or `blocked`). An `unverified` required DoD item no longer counts as done — it keeps the objective open, so a locally fixable gap is more work, not a silent success. A genuine external obstacle is recorded through `outcome: "blocked"`, which requires a reasoned blocker per unproven item and sets the new terminal `blocked` status (badge "bloqué"); a vague or undeclared blocker is refused. The goal reminder and the tool descriptions state the same rule.
- Tests: `session/turn-intent.test.ts` and the new `decideRunDecision` cases in `session/continuation.test.ts`; strict-closure and blocked tests in `test/tool/goal-contract.test.ts`; two end-to-end autonomy tests in `test/session/prompt.test.ts` (a mission kept alive across lots, and an immediate stop on a completed objective). The generated JS SDK was regenerated so the `GoalState` union includes `blocked`.

## [v1.19.30] - 2026-09-12

### Lot 1 — Observation d'environnement
- A per-session **environment observation ledger** (`session/environment.ts`) normalizes what the tools actually saw instead of asking the model to remember it. Every MCP result is recorded with its source, inferred scope (explicit `scope`/`url`/`window`/`tab`/`app` argument, otherwise the tool name), timestamp, attachment count and truth: `observed` for a payload, `error` for a clean MCP `isError`, and `unknown` for a thrown/disconnected call whose action may or may not have happened. Wired into the MCP path in `session/tools.ts`.
- New `environment` native tool: `state` returns the compact current state, `observe` records a structured observation derived from a screenshot or tool result, and `anchor` checks whether an earlier observation id is still current before acting on it. This covers the case where an MCP result is only an image.
- **Superseding and anchoring**: a newer observation of the same scope invalidates the older ones, so acting from a stale screen is detectable. The capsule marks old state `STALE` and reports `last action → truth`.
- A compact `<environment_state>` capsule is injected into the prompt, so a weak model never has to reconstruct where it is, what is fresh, or what is still unknown. Non-environment MCP calls (memory, search) are recorded but excluded from the capsule, while anomalies (`error`/`unknown`) always surface. The capsule is bounded by scope count and character budget.
- Gated by `experimental.hot_path.environment_state` (native tool + lean-core exposure) and `agent.environment_state` (capsule injection), default off, so existing behaviour and the shipped `max_tools` cap are unchanged. Unit tests live in `session/environment.test.ts`.

### Lot 2 — Contrôleur de progression
- New `session/progress.ts` controller: an expectation can be declared before an action (`expect`), the outcome after it is classified (`expected` / `progress` / `different` / `no-progress` / `failed` / `unknown`), an anti-repetition guard warns then blocks, recovery is bounded, and stagnation is counted. Deterministic bookkeeping stays in the harness; planning stays with the model.
- Wired into the MCP path in `session/tools.ts`: before each environment-relevant call the guard runs (`warn` on a repeat, `block` after `MAX_IDENTICAL_REPEATS` repeats with no progress), and after it the verdict is recorded from the normalized observation. A thrown call is recorded as `unknown`, so the next identical retry is warned instead of silently doubling the effect.
- Exposed to the model: `<progress_state>` is injected into the prompt and returned by the `environment` tool `state` action, alongside the Lot 1 capsule. The tool gains an `expect` action and now reports both states.
- Unit tests in `session/progress.test.ts`; end-to-end coverage in `test/tool/registry.test.ts` proves the `environment` tool is registered only when the gate is on, is absent by default, and returns a non-empty capsule after a normalized observation.

### Lot 3 — Adaptateurs et recettes
- New `session/adapters.ts`: explicit descriptors classify an environment call as `browser`, `desktop`, `mobile` or `generic`, replacing the Lot 1 single-regex heuristic. Built-ins cover the servers actually in use (`browser_*` / `web_browser_*` / `chrome-devtools`, Windows-MCP PascalCase plus `dump_ui` / `list_windows` / `press_key`, `mobile_*` / Android / iOS / Appium), and configuration can register overrides ahead of them. Each adapter exposes its own target keys (`url`, `window`, `device`), so scope inference is adapter-aware; observations carry their adapter kind and the capsule shows it.
- New `session/recipes.ts`: reusable recipes (objective, preconditions, steps, verification) with a `draft` / `validated` / `failed` verdict. A recipe is validated only after an observed success and is invalidated by a failure, so a broken path is not replayed. Matching selects the best recipe for the current objective, preferring the active adapter and validated recipes.
- Exposed through the existing gate: the `environment` tool gains `recipes`, `recipe_save` and `recipe_validate` actions, and its `state` now returns the environment, progress and recipe capsules. The prompt injects the recipe matched to the anchored objective and the most recent adapter.
- Unit tests in `session/adapters.test.ts` and `session/recipes.test.ts`; the end-to-end registry test also proves recipe exposure.

## [v1.19.29] - 2026-09-12

### Added
- The session run keeps working after a text-only assistant stop while its anchored objective is still open, instead of treating every reply as the end of the task. Enabled by `agent.autocontinue` (defaults to the lean profile) and bounded to 4 consecutive text-only stops without a tool call, so it cannot loop forever.
- A prompt submitted while a run is already active is delivered to that run at its next step (the TUI marks it `steer`), so the agent can answer the intervention and then resume its task without a new prompt. If the active run settled before consuming it, it falls back to a normal queued turn instead of being lost.

### Fixed
- Delegated subagent follow-ups (`task` action `check`/`wait`/`cancel`) carried no description and rendered as `~ Delegating...` or a bare spinner. They now get explicit labels ("Waiting for/Checking/Stopping subagent"), and the per-message "view subagents" hint is only shown for an actual launch instead of being repeated after every poll.
- `MemoryStore.search` crashed with SQLite `Expression tree is too large (maximum depth 1000)` on long prompts: it built one `LIKE` per word in a flat `OR` chain. Conditions are now deduplicated and folded into a balanced tree (depth O(log n)).
- A failed prompt submission was swallowed by `.catch(() => {})`, making a large or rejected prompt look like it silently "did not start". The error is now logged and surfaced in a toast.

## [v1.19.28] - 2026-09-11

### Fixed
- MCP `prompts()`/`resources()` asked every connected server for its prompts and resources, including servers that never advertised those capabilities. Those servers answer `-32601 Method not found`, which was logged as an error on every enumeration. The client now filters by the capabilities negotiated during `initialize`.

## [v1.19.27] - 2026-09-11

### Fixed
- A stream that emits an extra `reasoning-start` can persist a zero-length reasoning part. Replayed, it became an empty reasoning block, and DeepSeek thinking mode with tools rejected the whole request with HTTP 400 "The `reasoning_content` in the thinking mode must be passed back to the API". Empty reasoning parts without provider metadata are now dropped from replayed context; signed/encrypted reasoning (Anthropic signature, OpenAI item id) is preserved even when empty.

## [v1.19.26] - 2026-09-10

### Fixed
- The `attachment` model capability is honored again: it was stored but never read, so a model declaring image attachments (config or models.dev) was treated as text-only and every image went through the vision fallback, adding a full extra model round-trip of latency. Both the models.dev and config-merge mappings now derive image input from it.
- Multi-image vision fallback analyses run concurrently instead of one after another, so N images no longer cost N sequential model round-trips.

## [v1.19.25] - 2026-09-10

### Fixed
- Token speed no longer reports exaggerated values on tool-heavy turns. Tool-call argument generation is completion output that had no text/reasoning window, so it is now timed and counted, overlapping parallel tool windows are merged, tool execution gaps stay excluded, and an implausible buffered sample is hidden instead of shown.
- `inspect_batch` status icons sit immediately after each action's argument instead of floating in a far-right column, removing the large empty gap on short rows while still reserving the icon on narrow terminals.

## [v1.19.24] - 2026-09-10

### Added
- The lean catalog exposes the full memory lifecycle (store, update, delete, consolidate) next to retrieval, so durable memory is reachable instead of silently missing.

### Changed
- Collapsible "Details" labels in the Context (last call) and Task Contract sidebar sections use the section color instead of the muted tone for readability.

### Fixed
- Token speed is measured over the actual text/reasoning generation windows instead of the assistant turn wall-clock, which mixed in prefill, network, tool execution and permission waits and understated throughput.
- Reasoning replay is forced on for providers that round-trip `reasoning_content` (DeepSeek thinking mode), preventing the HTTP 400 "reasoning_content ... must be passed back to the API" when the measured rollout profile disables replay and the request carries tools.

## [v1.19.21] - 2026-09-09

### Added
- Sidebar distinguishes last-call context/cost, loaded processed tokens, cache ratios, selected-session cost and known descendant costs, with explicit partial-data indicators.
- Opt-in private cache-prefix diagnostics compare structural changes without logging prompt content or duplicating native request preparation.

### Changed
- Default inspection excerpts are bounded outside Lean too; duplicate actions share content and batch JSON is compact.
- Inspection and delegation guidance discourages redundant reads and overlapping parent/child audits while preserving targeted verification.

### Fixed
- Truncation markers fit within inspection excerpt limits without splitting Unicode surrogate pairs.

## [v1.19.20] - 2026-09-08

### Security
- Preserve permissions, ownership and access-control lists when updating existing files. New files are created exclusively with owner-only permissions by default. Existing-file writes deliberately preserve the inode rather than providing atomic replacement.

### Fixed
- Support empty file creation and truncation through the permission-preserving writer.

## [v1.19.19] - 2026-09-07

### Changed
- Compact inspect_batch rows show tool and target first, inline offset/limit/include and dependencies, and a trailing status icon; empty dependency notices and technical IDs are hidden.

### Fixed
- OpenAI/Azure Responses no longer confuse the local tool_search function with hosted tool search, preserving arguments and replay results through a provider-boundary alias.

## [v1.19.18] - 2026-09-07

### Added
- Bounded, request-local attention cards refresh current working state near the end of model requests without accumulating in session history.
- Readable inspect_batch action trees in both terminal session renderers.
- Parent-scoped background subagent cancellation with generation-safe cleanup and resume coordination.

### Changed
- Agent and shell instructions prefer decision-focused terminal output and targeted diagnostics instead of default stack-trace dumps.

## [v1.19.17] - 2026-09-05

### Changed
- Compact terminal results preserve failure evidence, operational controls and received-output journals; terminal polling and historical replay reduce repeated text.
- TODO updates return compact deltas, avoid repeated skill suggestions, and support revision-checked targeted updates while retaining full UI state.

### Fixed
- TODO replay respects serialized snapshot order for parallel calls and recognizes both CLOSE and CLOSURE markers.
- Terminal compaction never opens tool-supplied journal references or lets printed JSON override executor failure status.

## [v1.19.14] - 2026-09-04

### Fixed
- Agent MCP controls now return observed connection state and discovered tool counts, fail instead of reporting false connection success, and force a fresh reconnect/tool discovery on reload.
- MCP transport startup no longer performs a strict duplicate `tools/list` call before the tolerant tool-schema fallback can run.

## [v1.19.3] - 2026-08-27

### Added
- Lean-only dynamic tool catalogs with `off` / `shadow` / `enforce` modes, phase-aware compact cores, strict caps, permission-filtered deferred discovery, and sticky `tool_search` activation for the next model step.

### Changed
- Dynamic tool ranking no longer requires business-domain words to match tool descriptions in Lean enforce mode; non-Lean and legacy `jit_tools` behavior remains unchanged.

## [v1.19.2] - 2026-08-26

### Fixed
- `inspect_batch` now localizes defects emitted by wrapped read tools as well as typed failures, so offsets beyond EOF produce `status: empty` instead of failing the entire batch.

## [v1.19.1] - 2026-08-26

### Fixed
- TypeScript `.ts` files reported by Windows as `video/mp2t` are treated as text instead of being routed to `ffprobe`; video detection now uses an explicit MIME/container allowlist.

## [v1.19.0] - 2026-08-26

### Added
- Native `read` support for DOCX, text/scanned PDF and video: structured text, page provenance, embedded images, bounded keyframes, normalized audio and content-addressed artifacts.
- File and data-URL attachments use the same extraction pipeline; DOCX/video uploads are accepted by the web client with pre-base64 size limits.
- Artifact bytes are persisted by SHA-256 and hydrated only at the provider boundary, keeping binary payloads out of session SQLite rows.

### Security
- OOXML archive traversal/expanded-size limits, PDF page/asset limits, video size/duration/dimension/stream limits, absolute executable discovery, local-only FFmpeg protocols and process timeouts.

## [v1.18.110] - 2026-08-26

### Changed
- Lean `inspect_batch` waves accept up to 16 actions instead of 8 while retaining the 16k total context budget.

## [v1.18.109] - 2026-08-26

### Fixed
- `inspect_batch` classifies a read offset beyond EOF as an `empty` discovery result rather than an error; dependent inspections may continue while genuine read failures remain errors.

## [v1.18.108] - 2026-08-22

### Fixed
- GitHub Copilot streaming accepts models such as Claude Fable that update `reasoning_opaque` multiple times in one response; the latest continuation token is retained instead of failing the turn.

## [v1.18.107] - 2026-08-22

### Fixed
- Post-restart task follow-ups now recover the complete persisted child transcript instead of only the last three text blocks and 4,000 characters.

## [v1.18.106] - 2026-08-22

### Changed
- Subagent reports are no longer truncated for Lean or experimental bounded-result parents; foreground, background notifications, and task follow-ups return the complete child result.
- Lean child prompts still request proportional causal reports, but the runtime no longer discards report content.

## [v1.18.105] - 2026-08-21

### Security
- `workspace_handoff` requests external-directory approval before reading or creating a target outside the current worktree.

## [v1.18.104] - 2026-08-21

### Added
- `workspace_handoff` creates a new root session in another project directory and transfers a bounded redacted objective/findings capsule while preserving the source session.

### Security
- Workspace handoff rejects roots, `.git` and `node_modules`, requires edit/external-directory approval, reports dirty source/target worktrees, and is hidden in non-interactive eval mode.

## [v1.18.103] - 2026-08-21

### Fixed
- Lean mutation causality is scoped to the same artifact for `edit`/`write`, allowing independent evidence reports while still guarding repeated rewrites.
- Browser and integrated Git tool outputs are capped at 8k context characters with full output retained as an artifact.

## [v1.18.102] - 2026-08-20

### Fixed
- `inspect_batch` accepts positive numeric strings from less strict models and localizes synchronous action failures instead of aborting the whole batch.
- Lean mutation causality now covers `edit` and `write` in addition to `apply_patch`.
- Both TUI subagent panels size to their list and display at most five subagents before scrolling; page navigation follows the five-row viewport.

## [v1.18.101] - 2026-08-20

### Added
- Experimental Lean output budget: inspect waves are limited to 8 actions and 16k total; terminal outputs spill full logs and keep a 4k context tail.
- Evidence packets carry workspace fingerprints and report freshness for safe proof reuse.
- Subsequent Lean patches require `causedBy` with the failed check or new observation that justifies the correction.

### Fixed
- Delivery-only DoD wording such as a concise final report no longer causes repeated evidence-gate failures; real business report artifacts remain gated.

## [v1.18.100] - 2026-08-20

### Fixed
- TUI no longer shows a replied or aborted user message as QUEUED when the local time.completed event is stale; finish/error now close the pending marker consistently with the server queue.

## [v1.18.99] - 2026-08-20

### Fixed
- Expose the named 	asks workflow tool so qa:run and project workflows are actually callable by agents.

## [v1.18.98] - 2026-08-20

### Added
- Lean child contract with batching and bounded causal evidence.
- Per-agent step and wall-clock budgets with durable partial states.
- Bounded TaskTool evidence packets merged into parent sticky findings.
- Deterministic qa:run workflow with unconditional reset.
- Per-agent child cost and token metrics in session_info.

### Changed
- Lean prefers planning and workflows for independent read-only branches; writers remain sequential or isolated.

## [v1.18.97] - 2026-08-19

### Added
- Persistance monotone des preuves de completion et findings dans `GoalState`; un finding OPEN bloque la clôture, et sa fermeture exige une preuve indépendante. Les résiduels restent visibles après compaction et via le SDK.
- Advisories structurels du plan-engine pour dépendance optionnelle, fan-out et parallélisme mutatif sans scope; les plans de cache sont désormais revalidés.

### Fixed
- `inspect_batch` déduplique les opérations canoniquement identiques et est annoté read-only par le runtime natif.
- Les sessions DAG deny-all exposent maintenant une allowlist stricte : outils custom et MCP non autorisés disparaissent du catalogue.
- Les notifications terminales de sous-agents portent une clé stable et ne sont plus réinjectées après reprise/callback dupliqué; les résultats bornés restent récupérables dans le transcript enfant.

## [v1.18.96] - 2026-08-19

### Added
- Efficacité Lean opt-in et sûre : `inspect_batch` read-only avec DAG borné, dépendances explicites, permissions par action, sorties plafonnées et erreurs locales ; résumés causaux de sous-agents bornés avec findings sticky ; télémétrie `PhaseCapsule` shadow ; chemin QA et planificateur de risque advisory.

### Changed
- Les contrats goal identiques sont idempotents et ne réécrivent plus la session. Un flag peut masquer les alias français redondants tout en conservant leur compatibilité interne.
- L'orchestrateur DAG exige désormais deux opt-ins et reste strictement read-only ; les écritures sont indisponibles tant que les path locks n'existent pas, et les graphes invalides sont rejetés avant création de sessions.

## [v1.18.95] - 2026-08-19

### Fixed
- File FIFO des prompts : un run frais répond désormais toujours au vrai message utilisateur qui l'a ancré, même si des notifications internes de sous-agents plus récentes restent visibles dans le contexte. Les prompts envoyés pendant un run sont drainés dans l'ordre, chacun reçoit son propre assistant, et les messages suivants ne restent plus bloqués derrière un prompt orphelin.

## [v1.18.94] - 2026-08-18

### Fixed
- Résilience MCP : une session Streamable HTTP expirée (`-32600 Session not found`) déclenche désormais une reconnexion immédiate avant une unique nouvelle tentative, et le client ne capture plus une référence de transport périmée.
- Le health-check MCP exige trois échecs consécutifs avant de déclarer un serveur mort, remet le compteur à zéro après un succès et sérialise les reconnexions concurrentes. Cela évite qu’une pointe de latence de trois secondes coupe un serveur encore sain.

## [v1.18.91] - 2026-08-18

### Fixed
- Rétrocompatibilité des notifications de sous-agents : 1.18.90 marque les nouveaux rapports `background_notification`, mais une session existante peut contenir des rapports synthétiques créés par les versions antérieures sans métadonnée. `ses_feba0c26…` en contenait exactement 12 ; relancer un prompt a donc ressuscité la même file FIFO malgré le correctif, et chaque ancien rapport a de nouveau déclenché un tour. `PromptQueue` reconnaît désormais l’enveloppe synthétique historique `<task …><summary>Background task …` — uniquement quand `synthetic === true`, de sorte qu’un humain collant un texte ressemblant ne soit jamais ignoré — et la traite comme une notification interne visible mais non exécutable.

## [v1.18.90] - 2026-08-18

### Fixed
- Une fin de sous-agent arrière-plan ne réarme plus automatiquement la session parente. Chaque rapport était persisté comme un nouveau message utilisateur *et* lançait `SessionPrompt.loop` : avec 21 enfants, la session devait donc répondre séparément à toute la file FIFO, même des heures après avoir intégré le travail et clos son objectif. Mesuré sur `ses_feba0c26…` : 12 rapports synthétiques datés de 10:54–11:54 ont provoqué 12 nouveaux tours entre 13:21 et 13:22, retardant l’instruction humaine « lancer le Lot 0.4 » ; Stop n’annulait que le run courant, puis le rapport suivant le relançait. Les rapports sont désormais persistés avec `noReply: true` et le marqueur `background_notification` : ils restent visibles au run actif ou au prochain vrai tour, mais sont exclus de la file des prompts et ne déclenchent jamais un appel modèle à eux seuls.

## [v1.18.89] - 2026-08-18

### Changed
- Widget sous-agents : la liste dépliée est désormais scrollable (hauteur bornée) au lieu d'être tronquée par un « +N more », et trie les sous-agents en cours d'exécution en premier.

### Fixed
- Crash fatal du TUI (`TextNodeRenderable only accepts strings`). La cause : le modèle a recopié le marqueur d'élision structurel `{__elided: "string", head: "…"}` comme s'il s'agissait d'un vrai motif de `grep`, ce qui a produit un argument objet là où l'outil attend une chaîne — l'outil a échoué, puis le TUI a planté en insérant cet objet dans un nœud de texte. Double correctif : les entrées des outils en lecture seule ne sont plus du tout rejouées dans le contexte (aucun contenu partiel à recopier — c'est la deuxième fois que le modèle reproduit une élision, d'abord la chaîne tronquée, puis le marqueur lui-même) ; et le TUI affiche désormais les arguments non-chaîne via `JSON.stringify` au lieu de planter, de sorte qu'une entrée malformée ne puisse plus jamais faire tomber l'interface.

### Removed

## [v1.18.88] - 2026-08-17

### Added
- Widget « Subagents » dans le TUI, juste au-dessus du prompt dès qu'une session a des enfants. **Plié par défaut, il n'occupe qu'une seule ligne** : « ▸ Subagents · 2 working · 6 total ». Un clic sur l'en-tête le déplie et affiche une ligne par sous-agent — spinner s'il travaille, tâche, agent, durée et coût — puis **un clic sur une ligne ouvre la session du sous-agent**. L'état plié/déplié est mémorisé entre les redémarrages. Un sous-agent lancé en arrière-plan n'était jusqu'ici visible que par une ligne enfouie dans la transcription — donc facile à oublier et à relancer en double.
- `task` accepte deux actions de suivi sur un `task_id` existant : `action=check` rend compte de l'avancement et renvoie ce que le sous-agent a écrit jusqu'ici sans le déranger, `action=wait` bloque jusqu'à la fin et renvoie son résultat (`timeout_minutes` optionnel). L'agent principal n'a donc plus à choisir entre rester bloqué sur un enfant et l'abandonner : il lance en arrière-plan, continue son travail, consulte quand il veut et reste notifié à la fin.
- Le mode arrière-plan n'est plus derrière `OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS` : il est disponible par défaut, c'est lui qui rend l'indépendance possible.

### Removed
- Plafond de temps de 15 minutes sur les sous-agents. Il coupait du travail réel pour résoudre un problème d'attente — or le parent n'attend plus. `OPENCODE_TASK_BUDGET_MINUTES` permet de le rétablir si besoin.


### Changed
- Seuil de compaction automatique remonté de 85 % à **95 %** de la fenêtre utilisable. Le seuil bas avait été choisi en supposant que les tokens de contexte coûtent plein tarif — ce qui n'était vrai que parce que le cache du fournisseur était cassé par la synthèse glissante. Une compaction réécrit tout le préfixe (donc jette le cache) *et* dépense un appel de résumé qui relit le contexte entier : de l'ordre de 2,50 $ pour un contexte de 256 k, contre ~0,06 $/tour économisés en portant un contexte plus petit. Le retour sur investissement n'arrive qu'après une quarantaine de tours. `compaction.threshold` reste réglable pour les fournisseurs sans cache de prompt.

## [v1.18.85] - 2026-08-17

### Changed
- Synthèse figée : la frontière de résumé du contexte n'est plus glissante, elle avance par blocs de 20 tours d'outils. Un cache de prompt ne vaut que si le préfixe est identique octet pour octet, et les points de cache du fournisseur sont posés sur les derniers messages — exactement là où la fenêtre glissante réécrivait l'historique. Chaque tour invalidait donc le bloc que le tour précédent venait de mettre en cache. Mesuré sur une session réelle : 134 tours facturés à plus de 100 k tokens d'entrée fraîche pour **106,35 $**, avec seulement 54 046 tokens (le prompt système, invariant) touchant le cache ; les 15 tours qui ont réellement touché le cache ont coûté 1,67 $ à eux tous. Les mêmes 25 M de tokens lus en cache auraient coûté 19,80 $ au lieu de 132,50 $.
- Entre deux sauts de frontière, tout message se rend à l'identique : le préfixe mis en cache s'accumule, un tour sur 20 paie une réécriture, et une session plus courte que le bloc ne résume rien du tout. Même règle appliquée aux entrées d'outils, qui glissaient de la même façon.
- L'épinglage introduit en v1.18.84 ne pinne plus une copie déjà couverte en entier par la queue récente, et ne s'applique qu'au mode `summary` : le mode `off` reste un vrai `off`.

## [v1.18.84] - 2026-08-17

### Fixed
- Livelock de relecture : le rejeu résumé des sorties d'outils évinçait un fichier sur lequel le modèle travaillait encore, qui le redemandait aussitôt — ce qui évinçait le précédent. Mesuré sur un sous-agent `explore` : **167 appels d'outils en 15 minutes pour 57 sorties distinctes**, une même sortie rapatriée 74 fois, en cycle parfait sur 3 fichiers. Comme opencode écrit un message assistant par étape, la fenêtre « 2 derniers tours » valait en pratique « les 2 derniers appels », soit moins que l'ensemble de travail du modèle. La sortie la plus récente de chaque référence distincte (8 au maximum) est désormais conservée en entier quel que soit son âge ; l'économie est prise sur les copies périmées, qui sont précisément le gaspillage que le résumé visait.
- Le stub `<unchanged>` du registre de lecture affirmait « le contenu est déjà dans ton contexte, remonte » alors que le rejeu résumé venait de l'effacer. C'est ce mensonge qui a poussé le modèle à contourner `read` par `bash Get-Content` — hors de portée du registre comme du frein de répétition, qui exige des arguments byte-identiques (163 signatures distinctes pour 167 appels). L'épinglage rend la promesse vraie, et le stub indique désormais la sortie de secours : relire la plage précise avec `offset`/`limit` plutôt que le fichier entier par le shell.

## [v1.18.83] - 2026-08-17

Suite de l'audit de coût : le contexte rejoué ne doit ni mentir au modèle ni le brider.

### Changed
- Le plafond implicite de 50 étapes de la boucle d'agent est supprimé. Il coupait silencieusement un run autonome long alors que rien ne l'avait demandé ; seul un `agent.steps` explicitement configuré arrête désormais la boucle (`reachedStepLimit`). Un agent sans budget déclaré tourne jusqu'à ce que le modèle cesse d'appeler des outils.
- La compaction automatique se déclenche à 85 % de la fenêtre utilisable au lieu de 100 %, réglable via `compaction.threshold` (borné à [0.1, 1]). Compacter seulement à saturation fait payer plein tarif à chaque étape précédente pour un contexte déjà périmé.

### Fixed
- Rejeu du contexte : les arguments des outils porteurs de charge utile (`bash`, `apply_patch`, `edit`, `write`, `todowrite`, `task`, outils MCP) ne sont plus élidés dans l'historique renvoyé au modèle. Le modèle réémettait la troncature qu'il lisait de ses propres appels : sur une session mesurée, 31 des 48 erreurs d'outils venaient de là — 28 patchs `missing Begin/End markers`, 3 `todowrite` invalides, des commandes PowerShell coupées en plein milieu, et deux sous-agents démarrés sur un brief amputé de 96 %.
- Les élisions restantes (outils en lecture seule) sont émises comme objets structurels (`{ __elided: "string", chars: N, head }`) au lieu de chaînes ressemblant à un argument valide, donc inimitables comme corps de patch ou ligne de commande.
- `task` refuse un prompt terminé par un marqueur d'élision : un sous-agent ne voit que ce prompt et n'a aucun moyen de détecter qu'il en manque la majeure partie.
- Garde-fou de frontière dans `session/tools.ts` : tout appel d'outil, local ou MCP, dont un argument se termine par un marqueur d'élision est refusé avant exécution avec un message demandant la réémission complète, au lieu d'exécuter une commande ou un patch tronqué.

## [v1.18.81] - 2026-08-16

### Fixed
- Maintenance SQLite : le checkpoint ajouté en v1.18.80 ne s'exécutait jamais sur une commande courte. `storage/db.ts::close()` n'est appelé nulle part dans le code, et le timer de 5 min n'est pas atteint par un process CLI de quelques secondes — vérifié sur l'installation réelle : après un `debug info` complet en 1.18.80, le WAL restait à 4 621 Mo. Un checkpoint est désormais posé sur la sortie du process (`checkpointOnExit`), déclenché uniquement au-delà de 64 Mo de WAL pour ne pas ralentir les commandes courantes. Mécanisme mesuré sur la base réelle : 4 621 Mo → 0 Mo, sans perte.

## [v1.18.80] - 2026-08-16

Garde-fous issus de l'audit de coût mesuré (`AUDIT-opencodev2.md`) : un plafond, un frein, une sonnette.

### Added
- Frein de cycle sur les appels d'outils (`tool/repetition.ts`), branché dans le point de passage unique `Tool.wrap`. Refuse un appel déjà prouvé improductif : 3 échecs identiques (outil + arguments), ou 3 sorties byte-identiques consécutives. Un appel répété dont la sortie change n'est jamais bloqué. La session auditée avait enchaîné 129 `edit` identiques (127 en erreur) sur 98 tours pour zéro fichier modifié.
- Registre de lecture par session (`tool/read-ledger.ts`) : une relecture dont le contenu est prouvé identique (mtime + taille, ou digest) renvoie un résumé court au lieu du fichier. 71 % des 15 816 `read` mesurés étaient des relectures, soit 91,2 Mo réinjectés en contexte. Le registre est purgé à la compaction, sinon le résumé renverrait vers des octets disparus du contexte.
- Classement des skills piloté par l'usage réel (`skill/usage.ts`) + plafond inconditionnel du catalogue. La branche BM25 existante était contournée quand le tour ne portait pas de texte utilisateur : les 189 skills partaient alors en entier (~13 500 tokens/tour au lieu de ~2 200). 10 places sont réservées aux skills jamais chargés pour préserver la découverte.
- Test de budget de prompt en CI (`session/prompt-budget.test.ts`) : cliquet qui échoue si le catalogue redevient non borné (contrôle positif inclus — la version non plafonnée dépasse 10 000 tokens).
- Détection de régression eval persistante (`eval/regression.ts`), comparée à la médiane historique, et alarme visible dans `opencodev2 eval watch`.
- Budget de temps des sous-agents `task` (15 min par défaut, `OPENCODE_TASK_BUDGET_MINUTES`), en premier plan et en arrière-plan, avec restitution du travail partiel au lieu d'une perte sèche. Le p90 mesuré était de 56 minutes sans aucun timeout.
- Maintenance SQLite périodique (`storage/maintenance.ts`) : checkpoint WAL `TRUNCATE` toutes les 5 min et à la fermeture, étendu aux bases secondaires `memory` et `eval`. Rétention des `part` anciens optionnelle via `OPENCODE_PART_RETENTION_DAYS` (désactivée par défaut, limitée aux parts `tool`, throttlée à 6 h).
- Index `part_time_created_idx` sur `part(time_created)` (migration `20260816133346`), sans lequel une passe de rétention scanne toute la table.

### Fixed
- Régression eval invisible : `detectRegression` comparait chaque run au run *précédent*. Une suite uniformément cassée produit un delta nul, ce qui a laissé passer 36 runs consécutifs à 33 % pendant 58 h en affichant « No regression detected ».
- MCP : l'outil capturait le client par valeur, si bien qu'après une reconnexion automatique réussie il continuait d'appeler le transport mort (`Not connected`) jusqu'à la fin de la session. Le client est désormais résolu à chaque appel, avec une reprise unique sur coupure de transport (les timeouts ne sont pas rejoués).

## [v1.18.79] - 2026-08-15

### Fixed
- IDs: l'espace d'identifiants ascendants (timestamp * 0x1000 tronque a 48 bits) reboucle tous les 795 jours et a reboucle le 2026-08-14T11:19:55Z. Un id frappe apres ce rebouclage trie avant tous ceux ecrits avant : le message disparaissait de toute recherche du "plus recent" (filterCompacted, latest, prompts en file), et le run sortait sur le tour precedent deja clos sans jamais appeler le modele. Les messages sont desormais frappes au-dessus du plus grand id de leur session (`MessageV2.nextID`), ce qui repare les sessions anterieures au rebouclage et neutralise le prochain (2028-10-17).
- Signale en amont : https://github.com/anomalyco/opencode/issues/42798

## [v1.18.78] - 2026-08-15

### Fixed
- Session: un prompt mis en file qu'un run precedent n'a jamais servi est desormais traite par un run frais. Avant, la sortie de boucle le croyait deja repondu (il est plus ancien que les assistants ecrits ensuite par le tour precedent), le run frais sortait sans rien ecrire et l'appelant re-armait indefiniment : boucle serree relisant la session a chaque passe, statut busy/idle qui bascule en continu (TUI bloque sur "esc interrupt" avec spinner qui scintille, 13% de CPU pendant des heures) et tout prompt ulterieur affame derriere lui.

## [v1.18.77] - 2026-08-15

### Fixed
- Session: le run s'arrete a son budget de steps (defaut 50) au lieu de boucler sans fin ; un prompt mis en file n'est plus affame indefiniment.
- Session: un tour tronque par la limite de tokens (finish=length) ou avec une raison non mappee (finish=unknown) continue au lieu d'exiger un "continue" manuel ; un tour en erreur s'arrete toujours.
- Shell: le timeout demande par le modele est plafonne a 15 min (240 appels demandaient 10-30 min ; une commande a bloque une session 5h30).
- Tools: write/edit/apply_patch ne persistent plus toute la carte de diagnostics LSP du projet dans le metadata (parts jusqu'a 11 Mo observees).

## [v1.18.76] - 2026-08-14

### Added
- Daemon: generation auto de skills (24h).

### Fixed
- Daemon: evals reels actives (OPENCODE_DAEMON_EVAL_REAL).
- Eval: timeouts sanity 60s -> 180s (ETIMEDOUT).
- Eval: toolCalls exposent l'action write des diffs.

## [v1.18.73] - 2026-08-03

### Fixed
- **Reprise d'une base au schéma complet mais sans comptabilité de migrations (complète la v1.18.72)** : la v1.18.72 jugeait chaque migration isolément face au schéma final, or une migration ancienne peut avoir été défaite par une plus récente — seules 6 des 23 étaient reconnues et le démarrage échouait toujours. Le palier réellement atteint est désormais déterminé comme le fait un *baseline* : on cherche en partant de la fin la migration la plus récente que la base reflète entièrement (analyse instruction par instruction : `CREATE`, `DROP`, `ALTER ADD/DROP COLUMN`), et tout ce qui la précède est enregistré comme appliqué — les migrations étant appliquées dans l'ordre. Une migration purement destructive ne peut pas fixer ce palier à elle seule. Ce qui suit reste appliqué normalement par drizzle. Test sur le vrai jeu de 23 migrations : `test/storage/db-migrations.test.ts`.

## [v1.18.72] - 2026-08-03

### Fixed
- **Base de données au schéma complet mais sans comptabilité de migrations : démarrage impossible et définitif** — une première exécution interrompue en pleine migration, une copie prise sans son WAL ou une base importée depuis une autre installation laissent les tables en place alors que `__drizzle_migrations` a disparu. Drizzle rejouait alors la migration n°1, `CREATE TABLE \`project\`` échouait puisque la table existait déjà, et les quatre requêtes de démarrage répondaient « Unexpected server error » — à chaque lancement, sans jamais se rétablir. Les migrations dont tous les objets créés existent déjà sont désormais enregistrées comme appliquées (ce sont des non-opérations démontrables sur cette base) ; celles qui modifient ou suppriment restent confiées à drizzle, donc un changement réellement en attente s'applique toujours. Reproduit sous Linux avant/après. Tests : `test/storage/db-migrations.test.ts`.

## [v1.18.71] - 2026-08-03

### Fixed
- **Un `auth.json` illisible rendait le démarrage impossible** (cause la plus fréquente des `4 of 5 requests failed`) : `FileSystem.readJson` appelait `JSON.parse` en synchrone, donc un contenu corrompu devenait un *defect* Effect — et un defect traverse les gardes `Effect.orElseSucceed` / `Effect.option` des appelants. Un `auth.json` tronqué ou rempli d'espaces (écriture interrompue par Ctrl+C, fermeture du terminal, extinction) faisait donc échouer tout le bootstrap, sans issue possible puisque `auth login` exige que l'application démarre. `readJson` échoue désormais avec une erreur typée : un fichier illisible dégrade vers « aucune credential » au lieu de bloquer. Reproduit sous Linux (Docker) avant/après. Tests : `packages/core/test/filesystem` et `test/auth/auth.test.ts` (4 formes de corruption + récupération).
- **Écriture non atomique de `auth.json`** : `writeJson` écrivait directement dans le fichier cible, laissant un contenu partiel si le processus était tué pendant l'écriture — c'est l'origine même de la corruption ci-dessus. L'écriture passe maintenant par un fichier temporaire suivi d'un `rename` (atomique sous POSIX comme sous Windows) : une interruption laisse l'ancien fichier intact.
- **« Unexpected server error. Check server logs for details. » sans autre indication** : le message ne nommait ni l'erreur, ni le fichier, ni l'emplacement du log. Il porte désormais la cause réelle (`nom: message`) et le chemin du fichier de log.

## [v1.18.70] - 2026-08-03

### Fixed
- **Démarrage impossible à cause d'une clé de commentaire `"//"`** : JSON n'ayant pas de commentaires, `"//": "…"` est la convention usuelle (popularisée par package.json) et se retrouve naturellement dans `opencode.json`. Le schéma la traitait comme une clé inconnue et invalidait toute la configuration : le TUI ne démarrait plus (`4 of 5 requests failed`). Les clés préfixées `//` sont désormais ignorées à la validation (les vrais commentaires JSONC restaient déjà acceptés) ; toute autre clé inconnue est toujours signalée. Tests : `test/config/parse.test.ts`.
- **Erreur de configuration masquée par un 500 générique** : une configuration invalide remontait comme *defect* et le middleware HTTP la remplaçait par « Unexpected server error. Check server logs for details. », affiché par le TUI sur les 4 requêtes de démarrage — sans jamais nommer le fichier ni la clé fautive. `ConfigInvalidError` et `ConfigJsonError` sont maintenant renvoyées telles quelles en HTTP 400 ; les clients savent déjà les formater (`FormatError`), donc le TUI affiche désormais le chemin du fichier et la clé en cause.

## [v1.18.69] - 2026-08-03

### Added
- **Logo `opencodev2` dans les README** : nouveaux assets `logo-ornate-v2-light.svg` / `logo-ornate-v2-dark.svg` (mot-symbole `OPENCODEV2`, bichromie `OPEN` atténué + `CODEV2` accentué, V pleine hauteur et 2 segmenté conformes au logo TTY validé). Les 22 README (anglais + 21 traductions) pointent désormais dessus ; les assets `logo-ornate-*` d'origine restent inchangés pour l'UI console/stats.

### Fixed
- **Fallback vision ignoré pour les résultats d'outils** : une image retournée par un outil (`read`, `webfetch`) arrive comme pièce jointe de résultat d'outil, jamais comme part `file` de message — or seul ce second chemin était traité. Avec un modèle sans entrée image, `read` sur une image produisait donc « Image read successfully » et aucun contenu exploitable. L'analyse du modèle de vision configuré (`attachment.image.vision_model`) est maintenant repliée dans le texte de sortie de l'outil et le média inutilisable est retiré. Test de non-régression : `test/session/vision-fallback.test.ts`.
- **Paquet npm `@lux-tech/opencode-ai` incomplet** : le tarball publié ne contenait que 4 fichiers, sans README — la page npm s'affichait donc vide (`readmeFilename: ""`). `publish-fork.ts` copie désormais le README du dépôt dans le méta-paquet et génère un `package.json` complet (`description`, `keywords`, `homepage`, `repository`, `bugs`, `files`, `engines`).

## [v1.18.68] - 2026-08-02

### Changed
- `tui` : le contexte courant (ex. `128k/1.0M (13%)`) s'affiche désormais sur la ligne agent · modèle · fournisseur · variante ; la ligne de statut du prompt n'utilise plus de séparateurs ` . ` (remplacés par des espaces).

### Fixed
- `agent` : le rapport final du mode swarm ne liste plus les points non traités — seuls les vrais bloqueurs sont documentés, avec la raison et la prochaine étape exacte.

## [v1.18.67] - 2026-08-02

### Fixed
- **Logo terminal OPENCODEV2 lisible** : les glyphes officiels `OPEN|CODE` sont conservés strictement ; le suffixe validé utilise un V agrandi sur cinq colonnes et toute la hauteur, sans tronc central pouvant évoquer un Y, ainsi qu'un 2 segmenté. Les rendus TTY et non-TTY sont désormais dérivés d'une source unique et protégés par des tests ciblés.

## [v1.18.66] - 2026-08-02

### Added
- **File d'attente de prompts correcte** : un prompt soumis pendant qu'un agent travaille est désormais exécuté par un **run frais** après que le run courant s'est entièrement terminé (idle) — il n'est plus absorbé dans le tour suivant du même run. Chaque run s'ancre au plus ancien prompt non traité (FIFO) et ignore les prompts plus récents via une vue bornée (`src/session/prompt-queue.ts` : `pendingUserID`/`boundToRun`/`turnClosed`) ; la compaction auto et les subtasks restent fonctionnels. Tests unitaires + test d'intégration « the run settles idle before the queued prompt runs ».
- **Snapshot de contexte fidèle** (`OPENCODE_CONTEXT_FILE`) : le fichier reçoit le payload réellement envoyé au LLM — `system` et `messages` verbatim (parts texte tels quels, autres parts en JSON sans perte) **plus les définitions d'outils** (`prepared.tools`, `execute` exclu) — sans troncature (plafond de 2000 caractères supprimé) et avec un en-tête réduit à une ligne machine-parseable. Objectif : évaluer la qualité du context builder d'opencodev2.
- **Hot-reload des plugins serveur** : les plugins chargés depuis la config globale ou une origine `file://` sont re-initialisés automatiquement quand leur fichier change (watcher @parcel/watcher, debounce 300 ms, erreurs par étape install/compatibilité/entrée publiées via `publishPluginError`).
- **Logo OPENCODEV2** : le logo ASCII (`cli/logo.ts`) et le wordmark non-TTY (`cli/ui.ts`) passent de 8 à 10 glyphes et lisent désormais OPENCODEV2 (V et 2 dessinés dans le même style) ; les zones TUI affichant la version du binaire (home footer, sidebar footer, sidebar session, toast de mise à jour) affichent « OPENCODEV2 + version ».

### Changed
- **Références utilisateur → `opencodev2`** : le message Continue de sortie de session (`opencodev2 -s <id>`), les tips du TUI, l'aide yargs, les messages d'erreur et les prompts utilisateur référencent la commande `opencodev2` ; fixes fonctionnels des chemins d'auto-invocation (`cli/cmd/pr.ts`, `eval/real-runner.ts`, `temporary.ts`).
- **Mode swarm orchestré par l'outil `task`** : le mode agent `swarm` décompose désormais le but en appels `task` parallèles (vagues topologiques) au lieu de l'outil `swarm` dédié — chaque sous-agent s'affiche nativement dans le TUI.
- README traduits resynchronisés sur l'identité opencodev2 ; progression affichée pendant l'import du wizard de migration première-exécution.

### Fixed
- **Blocage indéfini de l'outil shell** : une commande lançant un processus d'arrière-plan long (ex. `opencodev2 serve`) ne terminait jamais — le spawner résolvait sur l'événement `close` (jamais émis quand un petit-fils hérite des handles via `Start-Process -RedirectStandardOutput`) ; il résout désormais sur `exit` (avec drain borné de 200 ms), aligné sur le comportement platform-node.

### Removed
- **Tool `swarm` supprimé** (`src/tool/swarm.ts`, enregistrement dans `tool/registry.ts`) : suringénierie et boîte noire côté TUI. Le mode agent `swarm` (`--agent swarm`, flag `OPENCODE_EXPERIMENTAL_SWARM`) reste et orchestre désormais via l'outil `task` existant — il décompose le but, émet des appels `task` parallèles (même message pour la vague 1, messages suivants pour les dépendances), puis synthétise les résultats `<task>`. Chaque sous-agent s'affiche nativement dans le TUI (footer tabs avec statut en direct, "view subagents", navigation Parent/Prev/Next) car ce sont de vrais appels `task`. Tests swarm du tool retirés ; le mode swarm est conservé dans `test/agent/agent.test.ts` (2 tests) ; `experimentalSwarm` reste dans runtime-flags.

## [v1.18.59] - 2026-08-01

### Added
- **Wizard de migration première-exécution** (`src/cli/migrate.ts`) : au premier lancement interactif, `opencodev2` détecte les données d'une installation opencode existante (config, `auth.json`, sessions) et propose de les importer — copie de `~/.config/opencode` et `~/.local/share/opencode` (DB + WAL/SHM + storage) vers les répertoires `opencodev2`, sans jamais modifier l'original. Options : Importer (recommandé) / Plus tard / Jamais ; marqueur `.migrate-state` (une seule demande) ; override headless `OPENCODEV2_MIGRATE=copy|skip` ; gardes TTY + commandes headless. Tests : `test/cli/migrate.test.ts` (5 tests).

### Changed
- **Identité du fork → `opencodev2`** : le binaire/commande npm est renommé `opencodev2` (clé `bin` de `publish-fork.ts`) et le fork utilise ses propres répertoires de données (`~/.local/share/opencodev2`, `~/.config/opencodev2`, `~/.local/state/opencodev2`, `~/.cache/opencodev2`, `%LOCALAPPDATA%\opencodev2`, `%ProgramData%\opencodev2`) — coexistence complète avec l'opencode officiel, sans conflit de binaire ni de base SQLite.
  - `packages/core/src/global.ts` : `app = "opencodev2"` (chemins Global.Path).
  - Chemins codés en dur renommés : memory/eval/self-improve (`opencodev2/memory.sqlite`, `eval.sqlite`), daemon (pid/log/service/tasks/learnings/notifications/reports/triggers), config managée (`/etc/opencodev2`, `ProgramData\opencodev2`).
  - Auto-invocation (attach, daemon, auto-executor, pr import) et uninstall (`@lux-tech/opencode-ai`) adaptés ; `scriptName("opencodev2")`.
- README racine : sections Installation + Coexistence réécrites pour la coexistence native et le wizard de migration.

### Fixed

### Removed

## [v1.18.58] - 2026-08-01

### Added
- **Agent Swarm mode (natif)** : nouveau mode agent qui décompose une mission en tâches indépendantes, les exécute en vagues parallèles in-process et agrège les résultats.
  - Outil `swarm` (`src/tool/swarm.ts`) : planification topologique des vagues (`planSwarm`), exécution concurrente (`concurrency`), dépendances `depends`, tâches `optional`, isolation des échecs (dépendants skipés avec raison), sessions enfants sous le parent, permissions dérivées du type de sous-agent, annulation des enfants à l'abort, rapport agrégé `<swarm>` échappé, événements bus `swarm.started`/`swarm.task`/`swarm.completed`, mode background (job + injection du rapport dans le parent).
  - Agent natif `swarm` (mode primary) avec prompt d'orchestration `src/agent/prompt/swarm.txt` (arbre de décision prompt → swarm → résultat, règles de décomposition/agrégation/sécurité).
  - Activation : `OPENCODE_EXPERIMENTAL_SWARM=true` (ou `OPENCODE_EXPERIMENTAL=true`) ; l'agent et l'outil sont masqués sans le flag.
  - Tests : `test/tool/swarm.test.ts` (21 tests : vagues, parallélisme prouvé par gates, échecs/skips, échappement, permissions, abort, background) + tests agent dans `test/agent/agent.test.ts`.
  - Doc : `docs/agent-swarm.md` documente le mode natif (recommandé) et l'implémentation config-level existante.
- **Budget de contexte instrumenté** : nouveau test `test/session/context-budget.test.ts` qui capture la requête LLM réelle (TestLLMServer), découpe le system prompt en sections (core/env/instructions/skills/goal/reminder) et mesure chaque point d'entrée du contexte avec budgets anti-régression
- **contextSummary honnête** : les fragments fixes du system prompt (PROMPT_CORE, env, instructions AGENTS.md) sont désormais tracés dans le log « prompt context summary » — le `totalSize` couvre le système complet au lieu des seules sections variables

### Changed
- **Skills list plus légère** : les descriptions des skills sont clippées à 200 chars dans la liste injectée (modes verbose/summary/caveman). Le texte complet reste utilisé pour le ranking BM25 et le tool `skill` — la découverte est inchangée. Mesure réelle : 13 362 → 8 724 chars (-35 %) par tour
- README réécrit pour le fork : installation/mise à jour/désinstallation via `@lux-tech/opencode-ai`, tableau des 12 binaires par plateforme, et section cohabitation avec l'opencode original (conflit de binaire `opencode`, options npx / renommage, vérification du binaire actif)
- 21 README traduits (ar, bn, br, bs, da, de, es, fr, gr, it, ja, ko, no, pl, ru, th, tr, uk, vi, zh, zht) resynchronisés sur la version fork : installation `@lux-tech/opencode-ai`, coexistence fork/original, badges du fork ; suppression des références à l'installation upstream (`opencode.ai/install`, `opencode-ai@latest`, section Desktop App, badge anomalyco)

### Fixed
- **config.instructions perdues silencieusement** : les patterns relatifs (`"./rules.md"`) déclarés dans le fichier de config global étaient résolus uniquement dans l'arbre projet et jamais trouvés. Fallback vers le répertoire de config — les instructions configurées sont maintenant injectées (3 fichiers récupérés dans la config réelle)
- **doublons skill** : avertissement `duplicate skill name` quand plusieurs SKILL.md partagent le même `name` (docx vs word-design-pro) — comportement conservé, uniquement observé

### Removed

## [v1.18.56] - 2026-08-01

### Added
- Auto-reconnexion MCP : un serveur MCP dont le processus meurt ou dont le transport se ferme est détecté (événements `onclose`/`onerror` + health-check périodique par ping JSON-RPC) puis reconnecté automatiquement avec backoff exponentiel (1s → 30s), au lieu de rester affiché « connected » avec des appels en échec
- Options `experimental.mcp_health_interval_ms` (intervalle du health-check, défaut 5000, 0 = désactivé) et `experimental.mcp_autoreconnect` (défaut true)
- Test d'intégration `src/mcp/reconnect.test.ts` + fixture `test/fixtures/dummy-mcp-server.mjs` : tue le processus serveur et vérifie la reconnexion automatique (nouveau pid + outils de nouveau disponibles)

### Fixed
- Le statut MCP restait figé à « connected » après la mort du processus serveur : `mcp_list` affiche désormais `failed` avec la raison dès la détection
- Événements `ToolsChanged` publiés lors d'une déconnexion/reconnexion pour que les clients attach voient les outils revenir

## [v1.18.55] - 2026-08-01

### Added
- Build CI multi-plateforme : workflow `.github/workflows/release-fork.yml` (workflow_dispatch, runner ubuntu, 12 cibles linux/darwin/windows) avec publication npm et création de la release GitHub automatiques
- Script `packages/opencode/script/publish-fork.ts` : publie uniquement les dossiers contenant un binaire et construit le wrapper méta `@lux-tech/opencode-ai`

### Changed
- Publication npm sous le scope `@lux-tech` : wrapper `@lux-tech/opencode-ai` + 12 binaires `@lux-tech/opencode-ai-<plateforme>-<arch>` (13 packages)

### Fixed
- `postinstall.mjs` : résolution du binaire par plateforme/architecture corrigée pour le scope `@lux-tech`
- `installation/index.ts` : `NPM_PACKAGE_NAME` pointe vers `@lux-tech/opencode-ai` (détection latest + upgrade npm/pnpm/bun)

## [v1.18.54] - 2026-07-31

### Changed
- Publication npm initiale du fork sous le scope `@lux-tech/opencode-ai`

### Fixed
- Binaire `dist/opencode-windows-x64/bin/opencode.exe` périmé (v1.15.13) détecté avant publication, remplacé par le build 1.18.54

## [v1.18.52] - 2026-07-30

### Added
- `opencode attach <url>` : démarrage automatique du serveur (`opencode serve`) s'il n'est pas joignable (`ensureServer()` dans `src/cli/cmd/tui/attach.ts`)

### Changed
- Optimisation multi-session : `serve` + `attach` au lieu de N sessions autonomes (RAM divisée par ~2,4 : 3,9 Go → ~1,6 Go)

## [v1.18.51] - 2026-07-28

### Added
- Fallback vision pour les pièces jointes d'images

[Unreleased]: https://github.com/menoxz/opencode/compare/v1.18.58...dev
[v1.18.58]: https://github.com/menoxz/opencode/compare/v1.18.56...v1.18.58
[v1.18.56]: https://github.com/menoxz/opencode/compare/v1.18.55...v1.18.56
[v1.18.55]: https://github.com/menoxz/opencode/compare/v1.18.54...v1.18.55
[v1.18.54]: https://github.com/menoxz/opencode/compare/v1.18.52...v1.18.54
[v1.18.52]: https://github.com/menoxz/opencode/compare/v1.18.51...v1.18.52
[v1.18.51]: https://github.com/menoxz/opencode/releases/tag/v1.18.51
