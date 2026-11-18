# 02 — Architecture : serveur headless propriétaire des sessions, TUI client, rechargement de config unifié

> Statut : proposition d'architecture, à contrer par `03-RISQUES`.
> Entrées : `00-CONTEXT.md` (faits `chemin:ligne`), `01-BESOIN.md` (B1–B6, CA1–CA8).
> Portée : `C:\jeanluc\opencode-fork`, TypeScript/Bun, Windows en premier.
> Règle de lecture : une affirmation sur le code porte sa référence ; ce qui n'a pas été relu est marqué **hypothèse à vérifier** avec la commande qui la tranche.

---

## 1. Décisions

Chaque décision tient en une ligne, suivie de sa raison. Les six points imposés sont D1–D6 ; D7–D9 tranchent des choix qui conditionnent les six autres.

**D1 — Sort du mode « serveur embarqué »**
`TuiThreadCommand` (`$0`), `cli/cmd/tui/thread.ts`, `worker.ts` et `worker-ready.ts` sont **supprimés** ; toute invocation portant une option de session ou un dossier projet se résout en mode `local`, donc en `attach`.
*Raison* : garder le worker, même « en secours », laisse un second hôte de serveur atteignable et re-crée deux états de session — ce que B1 interdit ; le rollback est un `git revert`, pas un drapeau runtime.

Mécanisme exact, une seule fonction pure (`cli/default-command.ts`) :

| Entrée | Décision | Preuve actuelle du contraire |
|---|---|---|
| aucun jeton, ou uniquement options serveur, TTY | `local` | `default-command.ts:98-101`, `index.ts:92-100` |
| aucun jeton, ou uniquement options serveur, sans TTY | `serve` | idem, `index.ts:91` |
| options d'attache seules (`-c`, `-s <id>`, `--fork`, `--model/-m`, `--agent`, `--prompt`, `--dir`, `-p`, `-u`, `--new/-n`), TTY | `local` | aujourd'hui `command` → worker : `default-command.ts:30-39`, `index.ts:236` |
| un positional unique qui est un dossier existant | `local` (traduit en `--dir <abs>`) | aujourd'hui `command` → `thread.ts:75-79` |
| autre chose (nom de commande, option inconnue) | `command` (yargs tranche, `strict()`) | `index.ts:278` |

Trois conséquences à implémenter ensemble, sinon le CLI casse :
1. `attach` déclare les options manquantes (`--model`, `--agent`, `--prompt`, `--new`) en plus de `--dir`, `-c`, `-s`, `--fork`, `-p`, `-u` (`attach.ts:150-184` n'a aujourd'hui que les six dernières).
2. `attachArgs(argv)` convertit le positional dossier en `--dir <abs>` (la commande `attach <url>` n'a pas de positional dossier) et retire toujours les options d'écoute (`default-command.ts:132-136`).
3. Sans TTY, une invocation d'attache **échoue avec un message** au lieu de servir : `opencodev2: -c requires a terminal; run the server with `opencodev2 serve``. Le mode `serve` sans TTY pour une invocation nue est conservé tel quel (non-régression CI).

**D2 — Loi de résolution de la session active**
La session active est calculée **par le serveur** et exposée par une nouvelle route `GET /session/active` ; le TUI ne fait que l'afficher et la suivre.
*Raison* : le client ne voit qu'une page de sessions (`session.list` borne à 100 par défaut, `session/session.ts:1011`) et un statut séparé ; seule la même autorité voit les deux.

Définition exacte (fonction pure `selectActiveSession`, module `src/session/active.ts`) :
1. Candidats = sessions dont `directory` égale le dossier projet de la requête, `parentID == null`, non archivées.
2. Si au moins une candidate est `busy` ou `retry` dans `SessionStatus` (`session/status.ts:8-31`) → la plus grande `time.updated`, puis la plus grande `id`.
3. Sinon → la plus grande `time.updated`, puis la plus grande `id`.
4. Aucune candidate → `{ sessionID: null, reason: "none" }`.

Réponse : `{ sessionID, reason: "busy" | "recent" | "none", status, title }`. Le dossier est résolu par le middleware existant (`workspace-routing.ts:86-88` : `?directory=` puis `x-opencode-directory` puis `process.cwd()`), donc la route est instance-scopée comme les autres.

Visibilité pour l'utilisateur, sans refonte visuelle : `attach` imprime une ligne avant d'ouvrir le TUI — `resuming ses_… (titre) — running` / `— most recent` / `new session` — et le titre de terminal continue de porter le titre de session (`app.tsx:373-383`).

**D3 — Nouvelle session vs reprise**
Par défaut : reprendre la session active ; si `reason: "none"`, ouvrir l'accueil sans créer de session ; `--new/-n` force l'accueil ; `-s` garde la priorité absolue.
*Raison* : créer une session vide à chaque lancement fabrique des lignes orphelines, alors que le premier prompt crée la session au bon moment.

Ordre de priorité, sans exception : `-s <id>` (validé par `session.get`, `validate-session.ts:21-28`) > `--fork` (exige `-c` ou `-s`, `attach.ts:193-197`) > `-c` (alias du défaut, conservé) > défaut (route D2) > accueil. Combinaisons refusées avec code 1 : `-s` + `--new`, `--fork` + `--new`, `--fork` seul. Non-régression : `-c --fork` continue de forker la session reprise (`app.tsx:413-434`) et `-s --fork` attend `sync.status === "complete"` avant de forker (`app.tsx:436-450`) — ce délai reste, sinon la réconciliation écrase la session forkee.

**D4 — Propriétaire unique du rechargement de config**
`HotReload` (`src/hotreload/index.ts`) est **ressuscité** comme propriétaire unique, réimplémenté sur le service `FileWatcher` (`src/file/watcher.ts`, `@parcel/watcher`) ; les quatre watchers ad hoc deviennent des **abonnés** et les trois `fs.watch` de registre sont supprimés.
*Raison* : il y a aujourd'hui quatre observation parallèles du même fichier (skill `skill/index.ts:454`, agent `agent/agent.ts:456`, MCP `mcp/index.ts:1138`, plugin `plugin/index.ts:279-335`) plus un service mort et un watcher de démon — un seul propriétaire, un debounce, une ligne de journal.

**D5 — Serveur headless, démon, verrou de spawn**
Le port 4096 appartient au seul processus `serve`, engendré détaché par `ensureServer`, protégé par un verrou de spawn dédié ; le démon n'écoute sur rien.
*Raison* : c'est déjà la topologie réelle (`attach.ts:49-58`, `serve.ts:17-24`, `DEFAULT_PORT = 4096` dans `dev/source.ts:15`) ; ce qui manque est l'exclusivité du lancement, pas un nouveau processus.

**D6 — État récupéré au rattachement**
Le TUI se réconcilie par **relecture d'état** (bootstrap), jamais par rejeu d'événements : le flux `/global/event` est une diffusion vive sans historique (`handlers/global.ts:39-62` : `Stream.callback` + `GlobalBus.on`, aucune mémoire).
*Raison* : un TUI fermé pendant 10 minutes ne peut pas recevoir ce qu'il n'a pas écouté ; la seule source de vérité rejouable est l'état serveur, et deux ajouts suffisent (`permission.list`, `question.list`).

**D7 — Le rechargement n'attend pas la fin des générations, mais ne réécrit pas un prompt parti**
Les abonnés invalident immédiatement leurs caches ; le prompt déjà construit n'est jamais relu, et les règles de permission rechargées s'appliquent à la **demande suivante**.
*Raison* : le prompt est une valeur passée à l'appel provider ; les permissions sont évaluées à chaque `ask` (`permission/index.ts:228-245`), donc une règle plus restrictive prend effet au prochain outil sans casser le tour en cours.

**D8 — Identité du serveur = le port**
Un serveur est identifié par le port qu'il tient, jamais par son nom d'image seul ; la bascule de version existante est conservée telle quelle, et un port tenu par un programme étranger devient une erreur explicite au lieu d'un timeout.
*Raison* : `decideServerRestart` encode déjà les trois gardes (pas de titulaire lisible, image étrangère, enfant de cette session : `server-restart.ts:27-46`) ; il manque seulement le message actionnable quand rien ne peut être fait.

**D9 — Aucun nouveau drapeau de compatibilité**
Pas de `OPENCODE_LEGACY_EMBEDDED`, pas de double chemin d'exécution : la compatibilité se fait par version de serveur (route absente → repli client), pas par mode d'exécution.
*Raison* : un drapeau qui garde le worker vivant annule B1 en pratique, et son retrait coûterait une seconde migration.

---

## 2. Vue des processus et des flux

```
                        terminal de l'utilisateur
                                  │
      opencodev2 [-c|-s ID|--model P/M|--agent A|--prompt T|<dossier>]
                                  │
                    resolveDefaultMode(argv, isTTY, isDirectory)
                                  │  "local"
                                  ▼
                 ┌────────── processus CLI (parent, éphémère) ──────────┐
                 │ ensureServer(url, listenerArgs)                      │
                 │   verrou <data>/server-4096.lock  (TTL 30 s)         │
                 │   spawn détaché : opencodev2 serve --port 4096 ...   │
                 │ réécrit la ligne : attach http://127.0.0.1:4096 ...  │
                 └───────────────────────┬──────────────────────────────┘
                                         │ exec dans le même process
                                         ▼
   ┌──────────────── opencodev2 serve (détaché, 127.0.0.1:4096) ───────────────┐
   │ SEUL propriétaire : sessions, instances, caches, générations, permissions │
   │                                                                           │
   │  SQLite <data>/opencode.db  (sessions, messages, approvals)               │
   │  par instance (x-opencode-directory) : Config, Skill, Agent, MCP, Plugin,  │
   │                                        Permission, SessionStatus, Session  │
   │  HotReload  ── abonnés : Config · Skill · Agent · MCP · Plugin             │
   │  HTTP : /session  /session/active  /session/status  /session/:id/message   │
   │         /permission  /question  /event  /global/event  /global/health      │
   └───────────────▲───────────────────────────────▲───────────────────────────┘
                   │ SSE /global/event             │ HTTP (fetch + SSE)
                   │                               │
   ┌───────────────┴───────────────┐   ┌───────────┴───────────────────────────┐
   │ TUI client (aucun port)       │   │ clients secondaires : webui, desktop, │
   │ bootstrap → état, puis deltas │   │ scripts, `opencodev2 attach <url>`     │
   └───────────────────────────────┘   └───────────────────────────────────────┘

   ┌──────────────── démon (aucun port HTTP) ────────────────────────────────┐
   │ PID <data>/daemon/daemon.pid · verrou spawn TTL 30 s                     │
   │ @parcel/watcher sur le workspace → écrit des TÂCHES (trigger-handler)    │
   │ n'invalide aucun cache de config ; ignore les chemins possédés par       │
   │ HotReload (opencode.json*, SKILL.md, agent(s)/**/*.md, plugins/**)       │
   └──────────────────────────────────────────────────────────────────────────┘
```

Survie : le TUI meurt avec son terminal ; le serveur survit au TUI (détaché, `stdio: "ignore"`, `unref()` — `attach.ts:49-58`) ; le démon survit aux deux ; `daemon stop` n'arrête pas le serveur (modules et fichiers PID distincts, `daemon/paths.ts` vs port).

---

## 3. Fichiers : chemin → responsabilité

### À créer

| Chemin | Responsabilité |
|---|---|
| `packages/opencode/src/session/active.ts` | Loi D2 : `selectActiveSession(input)` pure + schéma de réponse. Aucune I/O. |
| `packages/opencode/src/cli/server-lock.ts` | Verrou de spawn du serveur, calqué sur `daemon/autostart.ts:47-74` (`shouldSpawn`, `acquire`, `release`, TTL 30 s, vol d'un verrou périmé). |
| `packages/opencode/src/hotreload/subscribers.ts` | Registre d'abonnés : `register({ id, roots, predicate, reload })`, classification d'un chemin → classes (`config`, `skill`, `agent`, `mcp`, `plugin`), coalescence par lot. |
| `packages/opencode/src/cli/cmd/tui/context/event-buffer.ts` | D6 : tampon d'événements SSE entre l'ouverture du flux et la fin du bootstrap, application avec déduplication par identité. |
| `packages/opencode/test/session/active.test.ts` | Table de cas D2 (busy, égalité, autre dossier, sous-agent, aucune). |
| `packages/opencode/test/cli/server-lock.test.ts` | Exclusion mutuelle, vol après TTL, libération en `finally`. |
| `packages/opencode/test/hotreload/single-owner.test.ts` | CA7 : un seul fichier source pose un watcher (`file/watcher.ts`) + `hotreload/` ; aucun `fs.watch(` ailleurs. |
| `packages/opencode/test/hotreload/dispatch.test.ts` | Un fichier modifié → une classe, un abonné appelé une fois, un lot pour plusieurs écritures. |
| `packages/opencode/test/cli/tui/event-buffer.test.ts` | Evenement pendant bootstrap appliqué après, sans doublon ; `permission.asked` en double = une entrée. |
| `packages/opencode/test/e2e/headless-attach.e2e.test.ts` | CA1/CA2/CA3/CA4/CA5 bout en bout (gated `OPENCODE_E2E=1`). |
| `packages/opencode/test/e2e/hotreload.e2e.test.ts` | CA6 bout en bout (skill, agent, `opencode.json`) sans redémarrage. |

### À modifier

| Chemin | Responsabilité |
|---|---|
| `packages/opencode/src/cli/default-command.ts` | Table d'options d'attache avec arité, positional dossier, prédicat `isDirectory` injecté, règle non-TTY (D1). |
| `packages/opencode/src/index.ts` | Retrait de l'import et de `.command(TuiThreadCommand)` (`:28`, `:236`) ; le chemin `local` reste un appel unique à `ensureServer` puis réécriture `attach`. |
| `packages/opencode/src/cli/cmd/tui/attach.ts` | Options `--model/--agent/--prompt/--new`, dossier, verrou, erreur port étranger, reprise D2/D3, ligne « resuming ». |
| `packages/opencode/src/cli/cmd/tui/app.tsx` | Retrait du calcul client de la session (`:413-434`) au profit de `args.sessionID` résolu par `attach` ; conservation des deux chemins `--fork` (`:436-450`). |
| `packages/opencode/src/cli/cmd/tui/context/sync.tsx` | `permission.list` + `question.list` dans le lot bloquant (`:579-586`), buffer d'événements (`:294`), ordre flux → bootstrap → application. |
| `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts` | `SessionPaths.active = "/session/active"` + endpoint `active` (query `WorkspaceRoutingQuery`). |
| `packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts` | Handler `active` : `session.list` roots/limit + `statusSvc.list()` → `selectActiveSession`. |
| `packages/opencode/src/hotreload/index.ts` | Propriétaire : construit sur `FileWatcher`, debounce 300 ms par chemin + coalescence 500 ms par lot, journal et événement `hotreload.applied`. |
| `packages/opencode/src/skill/index.ts` | Suppression du `fs.watch` (`:454`) et de l'état `armed` (`:129-138`) ; abonnement `{ classes: ["skill"], reload }`. Le prédicat `isSkillFile` reste importé de `@/hotreload` (`:19`). |
| `packages/opencode/src/agent/agent.ts` | Suppression du watcher récursif (`:436-478`) ; abonnement `{ classes: ["agent"], reload }` (`reload` inchangé, `:430-432`). |
| `packages/opencode/src/mcp/index.ts` | Suppression de `setupMcpWatchers` (`:1119-1168`) ; abonnement `{ classes: ["config"], reload }`. `reload` inchangé (`:1179-1189`). |
| `packages/opencode/src/plugin/index.ts` | Suppression du watcher `@parcel/watcher` (`:279-335`) ; abonnement `{ classes: ["plugin"], reload }` (`:66`). |
| `packages/opencode/src/daemon/file-watcher.ts` | Liste d'exclusion des chemins de config du harnais (`:146-158`) : le démon produit des tâches, il n'invalide pas de cache. |
| `packages/opencode/src/cli/server-restart.ts` | Message actionnable quand le port est tenu par un programme étranger (aucun changement de la décision `:27-46`). |
| `packages/opencode/script/build.ts` | Retrait de `OPENCODE_WORKER_PATH` et du point d'entrée worker (`:241`, `:273`). |
| `packages/opencode/package.json` | Retrait du script `dev:temporary` (`:21`) si `temporary.ts` disparaît. |
| `packages/opencode/test/cli/default-command.test.ts` | Extension : variantes `-c`, `-s`, `--model`, `--agent`, `--prompt`, dossier, non-TTY. |
| `packages/opencode/test/cli/server-restart.test.ts` | Cas « port tenu par un programme étranger → erreur » et « verrou » (tests existants conservés). |
| `packages/sdk/js/src/gen/*.gen.ts` | Régénération après ajout de la route (`@hey-api/openapi-ts`, `packages/sdk/js/package.json:25`) — commande exacte : hypothèse H5. |

### À supprimer

| Chemin | Raison |
|---|---|
| `packages/opencode/src/cli/cmd/tui/thread.ts` | Second hôte de serveur (B1). Contient les options de session (`:81-116`) qui migrent vers `attach`. |
| `packages/opencode/src/cli/cmd/tui/worker.ts` | `Server.listen` dans le processus TUI (`:73-77`). |
| `packages/opencode/src/cli/cmd/tui/worker-ready.ts` | N'a de sens qu'avec le worker (utilisé par `thread.ts:24`, testé par `test/cli/tui/worker-ready.test.ts`). |
| `packages/opencode/src/temporary.ts` | Enregistre `TuiThreadCommand` (`:2`, `:32`) ; entrypoint de dev sans autre consommateur que `package.json:21`. |
| `packages/opencode/test/cli/tui/thread.test.ts` | Teste `resolveThreadDirectory`, qui disparaît avec `thread.ts`. |
| `packages/opencode/test/cli/tui/worker-ready.test.ts` | Teste un module supprimé. |

---

## 4. Séquence de démarrage de `opencodev2`, pas à pas

| # | Étape | Code | Échec possible | Traitement décidé |
|---|---|---|---|---|
| 1 | Parsing de la ligne, `Log.init`, migration JSON une fois | `index.ts:163-231` | base en migration / verrou SQLite | le parent migre **avant** de spawner ; le marqueur `<data>/opencode.db` (`:195-196`) rend l'étape idempotente ; un échec sort en code 1 avec le chemin de log (`:326`). Deux processus simultanés : le verrou SQLite sérialise — **hypothèse H1** (`JsonMigration.run` idempotent), à prouver par CA8 + deux lancements concurrents. |
| 2 | `resolveDefaultMode(argv, isTTY, isDirectory)` | `index.ts:90` | positional qui n'existe pas | traité comme commande → yargs `strict()` affiche l'aide (comportement actuel) |
| 3 | URL locale (port demandé ou 4096) | `default-command.ts:104-113` | port non numérique | `Number.isFinite` retombe sur 4096 (`:107`) |
| 4 | `ensureServer(url, undefined, listenerArgs)` | `index.ts:93-95` | serveur absent | spawn détaché + attente de version 15 s (`attach.ts:135-144`) |
| 5 | — même étape | | port tenu par un **programme étranger** | erreur explicite `port 4096 held by <image> (pid <n>) — set --port or free it`, code 1, **aucun spawn** (D8) |
| 6 | — même étape | | port tenu par un **serveur d'une autre version** | `decideServerRestart` (`server-restart.ts:27-46`) : arrêt ciblé + relance si image opencode/bun et pas notre enfant ; sinon notice et attache sur l'ancien serveur (`attach.ts:108-126`) |
| 7 | — même étape | | **verrou tenu** par un autre lanceur | ne pas spawner : attendre `/global/health` jusqu'à 15 s puis attacher ; verrou volé après 30 s (`autostart.ts:16`) |
| 8 | — même étape | | serveur spawné mais muet | timeout 15 s → `Timed out waiting for the server at <url> — check that port <n> is free` + dernier log serveur ; code 1 |
| 9 | Réécriture de la ligne | `index.ts:96-99` | option d'écoute laissée dans la ligne | `attachArgs` les retire (`default-command.ts:132-136`) — sinon `strict()` refuse |
| 10 | `attach` : démon, dossier, auth, `TuiConfig` | `attach.ts:190-217` | daemon absent | `ensureDaemonStarted()` est fire-and-forget et n'échoue jamais (`autostart.ts:104-118`) |
| 11 | `ensureServer` (garde idempotente) | `attach.ts:220` | serveur disparu entre 4 et 10 | re-spawn sous verrou |
| 12 | `validateSession` si `-s` | `attach.ts:223-233` | id inconnu / invalide | message + code 1, aucun TUI |
| 13 | Sélection D2 si ni `-s` ni `--new` | `attach.ts` (nouveau) → `GET /session/active` | route absente (serveur antérieur) | repli : règle actuelle sur `sync.data.session` (`app.tsx:413-434`) + journal `active-session: fallback` |
| 14 | Impression « resuming … » | `attach.ts` (nouveau) | — | — |
| 15 | TUI : flux SSE puis bootstrap | `sync.tsx:294`, `:561-676`, buffer | endpoint bloquant en échec | `aggregateFailures` nomme l'endpoint fautif (`:588-595`) ; sortie avec le message |
| 16 | Génération | serveur (`SessionPrompt`) | permission en attente | reste en attente, listée par `GET /permission`, répondable après rattachement (D6) |

---

## 5. Contrat de reprise

### 5.1 Règle

`GET /session/active?directory=<abs>` (ou en-tête `x-opencode-directory`) → `{ sessionID, reason, status, title }` selon D2. Le serveur est l'autorité ; aucun tri côté client sur le chemin nominal.

Requêtes utilisées :

| Besoin | Route | Preuve d'existence |
|---|---|---|
| session active | `GET /session/active` (nouvelle) | à créer ; sœur de `GET /session/status` (`groups/session.ts:125-135`) |
| statut (busy/retry) | `GET /session/status` → `Record<SessionID, Info>` | `groups/session.ts:125-135`, `handlers/session.ts:98-100` ; seules les entrées non-idle existent (`session/status.ts:125-131`) |
| liste de repli | `GET /session?roots=1&limit=1` (dossier porté par le routage) | `groups/session.ts:28-36`, `session/session.ts:996-1019` |
| validation `-s` | `GET /session/:id` | `validate-session.ts:21-28` |
| messages | `GET /session/:id/message?lean=1` | `handlers/session.ts:131-153` |
| permissions en attente | `GET /permission` | `handlers/permission.ts:37-39` |
| questions en attente | `GET /question` | `groups/question.ts:22` |

### 5.2 Cas ambigus, tranchés

| Cas | Règle |
|---|---|
| Deux sessions `busy` dans le même dossier | la plus grande `time.updated`, puis la plus grande `id` — déterministe, testé. |
| Session `busy` dans un **autre** dossier | ignorée : le filtre `directory` vient du routage d'instance (`workspace-routing.ts:86-88`, `:197`). |
| Session de **sous-agent** (`parentID` non nul) | exclue (`roots`) — `session/session.ts:1001-1003` ; sans ça, un sous-agent serait « la session la plus récente ». |
| Session d'un dossier ajouté au workspace | elle n'est candidate que si la requête porte **son** dossier ; le TUI peut afficher plusieurs dossiers (`sync.tsx:626-636`), la reprise reste sur le dossier de lancement. |
| Plus de 100 sessions dans le projet | sans effet : on cherche le maximum, pas une page ; le tri serveur est `desc(time_updated)` (`session/session.ts:1018`). |
| Espacement/forme du chemin (`C:\a\b` vs `C:/a/b`) | normaliser par `Filesystem.resolve` des deux côtés avant comparaison ; **hypothèse H2** : les lignes existantes sont déjà normalisées — vérifier par `SELECT DISTINCT directory FROM session LIMIT 50;` sur la base réelle. |
| Serveur sans la route (version antérieure) | repli client explicite (étape 13), journalisé une fois. |
| `reason: "none"` | accueil, aucune session créée. |

### 5.3 Non-duplication au rattachement

- Aucun rejeu de prompt : `--prompt` **amorce le champ de saisie** (`home.tsx:52-64`), il n'envoie rien ; avec une session reprise, le texte n'est pas soumis automatiquement (décision, pour qu'un simple rattachement ne renvoie pas un tour).
- Le seul écrit au démarrage est `--fork` (explicite), protégé par l'attente de bootstrap (`app.tsx:436-450`).
- Les lectures de bootstrap sont idempotentes ; l'ordre flux → bootstrap → application du tampon empêche un `permission.list` tardif d'écraser un `permission.asked` plus récent (`event-buffer.ts`).

---

## 6. Architecture du rechargement de config

### 6.1 Propriétaire et abonnés

```
FileWatcher (@parcel/watcher, src/file/watcher.ts)
        │  événements add/change/unlink, ignores de config  (file/watcher.ts:61-167)
        ▼
HotReload (src/hotreload/index.ts)  ── seul propriétaire ──
        │  classification : config | skill | agent | mcp | plugin   (subscribers.ts)
        │  debounce 300 ms par chemin, coalescence 500 ms par lot
        ▼
subscribers.ts : un abonné par domaine, un appel maximum par lot
   ├─ Config  : Config.invalidate()                    (config/config.ts:1000-1008)
   ├─ Skill   : Skill.reload()                         (skill/index.ts:513-544)
   ├─ Agent   : Agent.reload() → Config.invalidate()    (agent/agent.ts:430-432)
   ├─ MCP     : MCP.reload() → cfg.invalidate + reconnexion (mcp/index.ts:1179-1189)
   └─ Plugin  : Plugin.reload()                        (plugin/index.ts:66)
```

Racines surveillées = racines globales (`Config.directories()`, déjà utilisé par `mcp/index.ts:1112-1116`) ∪ racines de chaque instance vivante ; abonnement au chargement d'instance, désabonnement à sa libération (même cycle de vie que `InstanceState`).

### 6.2 Déclencheurs

| Déclencheur | Classes | Effet |
|---|---|---|
| `SKILL.md` créé/modifié/supprimé | `skill` | catalogue + `revision++` |
| fichier sous `agent/` ou `agents/` (`*.md`) | `agent` | liste d'agents + règles |
| `opencode.json`, `opencode.jsonc` | `config` | `Config` puis `MCP`, `Plugin`, `Agent`, `Skill` (le fichier porte tout) |
| fichier sous un dossier de plugins | `plugin` | réimport par artefact haché (`plugin/index.ts:301-335`) |
| outil manuel de rechargement MCP (`src/tool/mcp.ts`, enregistré `src/tool/registry.ts`) | — | appelle `MCP.reload()`, **pas** un watcher ; devient idempotent avec le lot |
| watcher du démon | — | **aucune** invalidation : il écrit des tâches (`daemon/file-watcher.ts:123-141`) et ignore les chemins ci-dessus |

### 6.3 Caches nommés (ce que l'invalidation doit atteindre)

| Cache | Où | Invalidé par |
|---|---|---|
| `cachedGlobal` + état d'instance de config | `config/config.ts:627`, `:1000-1008` | `Config.invalidate()` |
| `discovered`, `state`, `revision` des skills | `skill/index.ts:167-168`, `:513-544` | `Skill.reload()` |
| cache de sélection/texte de skills du prompt système | `session/system.ts:90-160` (clé = révision de skills) | `Skill.reload()` (révision) |
| `State` des agents | `agent/agent.ts:430-432` | `Agent.reload()` |
| config + clients MCP | `mcp/index.ts:1179-1189` | `MCP.reload()` |
| artefact/module de plugin | `plugin/index.ts:66`, `:301-335` | `Plugin.reload()` |
| lectures d'instructions par signature | `session/instruction.ts:164-167` | **aucune** : la signature change, la lecture se refait — documenté pour qu'aucun cinquième cache n'apparaisse |

### 6.4 Debounce et comportement pendant une génération

- Debounce par chemin 300 ms (valeur déjà utilisée partout : `hotreload/index.ts:37`, `skill/index.ts`, `mcp/index.ts:1126`) puis coalescence 500 ms par lot : une écriture d'éditeur (rename + write) produit **un** lot.
- Pendant une génération : invalidation immédiate des caches ; prompt déjà parti = inchangé (D7) ; permissions rechargées = appliquées à la demande suivante. Un rechargement ne peut donc pas changer le prompt d'un tour en cours, et ne peut pas non plus annuler une permission déjà accordée (les `always` sont persistés en base, `permission/index.ts:207-213`).

### 6.5 Journal observable (CA6/CA7)

Deux traces, toutes deux rejouables :

```
INFO  hotreload  batch files=2 classes=[skill,config] subscribers=[skill,mcp,agent]
INFO  hotreload  applied skill revision=13 in=41ms
```

et un événement de bus `hotreload.applied { files, classes, revisions }` publié sur `GlobalBus` (même canal que `file.watcher.updated`, `file/watcher.ts:24-31`), donc visible par tout client abonné à `/global/event` — c'est la preuve « rechargement observable » de B6 sans redémarrage ni outil manuel.

---

## 7. Plan de migration (étapes atomiques, chacune commitable et testable seule)

Ordre choisi pour que le CLI ne soit **jamais** cassé : on ajoute le routage avant de retirer l'ancien chemin.

| Étape | Contenu | Preuve de sortie (commande) |
|---|---|---|
| 1 | Surface d'options : `attach` accepte `--model/--agent/--prompt/--new` ; `default-command.ts` route les options d'attache et le dossier vers `local` ; `attachArgs` mappe le positional en `--dir`. `$0` reste enregistré (filet pour les jetons inconnus). | `bun test test/cli/default-command.test.ts` vert ; `opencodev2 -c --print-logs` journalise `args: ["attach","http://127.0.0.1:4096","-c"]` (log `index.ts:184-189`) |
| 2 | `server-lock.ts` + câblage dans `ensureServer` (verrou, attente, libération). | `bun test test/cli/server-lock.test.ts` ; deux lancements simultanés → un seul `serve` |
| 3 | `session/active.ts` + route + handler + régénération SDK ; `attach` consomme la route avec repli client. | `bun test test/session/active.test.ts` ; `curl /session/active?directory=<dossier>` → `reason` attendu |
| 4 | Bootstrap réconcilié : `permission.list`, `question.list`, `event-buffer.ts`. | `bun test test/cli/tui/event-buffer.test.ts` ; rattachement avec permission en attente → panneau présent |
| 5 | Suppression du mode embarqué : `$0`, `thread.ts`, `worker.ts`, `worker-ready.ts`, `temporary.ts`, scripts et tests associés. | `bun typecheck` ; `bun test test/cli/default-command.test.ts test/cli/server-restart.test.ts` ; E2E CA1/CA2 |
| 6a | `HotReload` reconstruit sur `FileWatcher` + `subscribers.ts`, **sans** toucher aux watchers existants. | `bun test test/hotreload/dispatch.test.ts` ; deux abonnés factices appelés une fois par lot |
| 6b | Skill : watcher retiré, abonné branché. | `bun test test/skill/*.test.ts` + E2E CA6 (skill) |
| 6c | Agent : watcher retiré, abonné branché. | E2E CA6 (agent) |
| 6d | MCP + Plugin : watchers retirés, abonnés branchés. | E2E CA6 (`opencode.json`) ; `bun test test/hotreload/single-owner.test.ts` |
| 7 | Démon : liste d'exclusion des chemins de config. | `bun test test/daemon/*.test.ts` ; modifier `opencode.json` → aucune tâche `file-watcher` créée |
| 8 | Documentation : mettre à jour `00-CONTEXT.md` (le mode embarqué n'existe plus) et pointer ce document depuis `PROGRESS.md`. | `git log -1 --format=%s` sur le commit de doc |

Contrainte de séquence : 6b–6d ne peuvent passer qu'après 6a (sinon un fichier modifié a deux propriétaires) ; 5 ne peut passer qu'après 1 (sinon les variantes n'ont plus de chemin).

---

## 8. Plan de test mappé CA1–CA8

Conventions du dépôt : tests `*.test.ts` exécutés par `bun test --timeout 30000` (script `test` de `packages/opencode/package.json`), typecheck `tsgo --noEmit`. Les tests unitaires de CLI vivent sous `packages/opencode/test/cli/` (ex. `test/cli/default-command.test.ts`, `test/cli/server-restart.test.ts`), les tests de contexte TUI à côté de leur source (`src/cli/cmd/tui/context/*.test.ts`). Les E2E sont gatés par `OPENCODE_E2E=1` pour ne pas peser sur `bun test` par défaut.

Toutes les commandes s'exécutent depuis `packages/opencode`.

| CA | Test | Fichier | Commande exacte | Preuve attendue |
|---|---|---|---|---|
| CA1 | Unitaire (routage) + E2E (processus) | `test/cli/default-command.test.ts`, `test/e2e/headless-attach.e2e.test.ts` | `bun test test/cli/default-command.test.ts` puis `$env:OPENCODE_E2E="1"; bun test test/e2e/headless-attach.e2e.test.ts` | table `local` pour toutes les variantes ; E2E : le PID du TUI n'a **aucune** socket LISTENING (`Get-NetTCPConnection -OwningProcess <pid>`), un seul `serve` détaché, `GET /global/health` = 200 |
| CA2 | Unitaire (table d'argv) + E2E | `test/cli/default-command.test.ts`, `test/e2e/headless-attach.e2e.test.ts` | idem CA1 | pour chaque variante `-c`, `-s <id>`, `--model`, `--agent`, `--prompt`, `<dossier>` : journal `args: ["attach","http://127.0.0.1:4096", …]` (`index.ts:184-189`), un seul port en écoute, aucune occurrence `worker` dans les journaux |
| CA3 | E2E | `test/e2e/headless-attach.e2e.test.ts` | `$env:OPENCODE_E2E="1"; bun test test/e2e/headless-attach.e2e.test.ts` | lancer un tour, fermer le TUI (kill du PID client), attendre : `GET /session/:id/message` contient le message assistant final, `GET /session/status` ne liste plus la session (idle), le PID `serve` est inchangé |
| CA4 | E2E + unitaire | `test/e2e/headless-attach.e2e.test.ts`, `test/cli/tui/event-buffer.test.ts` | idem + `bun test test/cli/tui/event-buffer.test.ts` | rattachement : `GET /session/active` rend l'id attendu ; nombre de messages identique avant/après ; aucun nouveau message user ; une permission en attente est présente dans le panneau (bootstrap `permission.list`) |
| CA5 | Unitaire + E2E | `test/session/active.test.ts`, `test/e2e/headless-attach.e2e.test.ts` | `bun test test/session/active.test.ts` | busy prioritaire ; égalité départagée par `id` ; session d'un autre dossier jamais choisie ; deux lancements successifs → même `sessionID` |
| CA6 | E2E + unitaire | `test/e2e/hotreload.e2e.test.ts`, `test/hotreload/dispatch.test.ts` | `$env:OPENCODE_E2E="1"; bun test test/e2e/hotreload.e2e.test.ts` | créer `SKILL.md` → `GET /skill` la liste sans redémarrage ; créer un agent → `GET /agent` le liste ; modifier `opencode.json` (règle `permission`) → la config servie change ; journal `hotreload applied` ; PID serveur inchangé |
| CA7 | Unitaire (inventaire de source) | `test/hotreload/single-owner.test.ts` | `bun test test/hotreload/single-owner.test.ts` et `rg -n "fs\.watch\(" src` | `rg` ne rend que `src/file/watcher.ts` (ou rien) ; aucune occurrence dans `skill/`, `agent/`, `mcp/`, `plugin/` ; le test échoue si un fichier réintroduit un watcher |
| CA8 | Typecheck + suites ciblées | — | `bun typecheck` puis `bun test test/cli test/session test/hotreload test/daemon` | exit 0 pour `typecheck` ; compte pass/fail comparé à celui inscrit dans `docs/releases/v2.4.0/BASELINE.md` (relire le fichier, ne pas reprendre un chiffre de mémoire) ; aucune suite nouvellement rouge |

Contrôle négatif obligatoire pour CA3 (sinon le test ne prouve rien) : lancer le même tour avec le mode embarqué supprimé mais le serveur tué pendant la génération → le tour doit échouer ; c'est ce contraste qui atteste que la survie vient du processus serveur, pas du hasard du test.

---

## 9. Risques et mitigations

| # | Risque | Mitigation | Preuve de contrôle |
|---|---|---|---|
| R1 | **Double serveur** (deux ports, deux bases d'état) | un seul spawner (`ensureServer`), verrou `server-4096.lock` TTL 30 s, attente de `/global/health` avant de spawner, identité par port | deux lancements simultanés → un seul `serve` (étape 2) |
| R2 | **Course au démarrage** (attacher avant que le serveur écoute) | `serverReachable` puis attente de version 15 s (`attach.ts:60-67`, `:84-92`) ; `401` compte comme « debout » (déjà codé) | E2E CA1/CA2 répété 5 fois |
| R3 | **Rechargement pendant une génération** | invalidation immédiate, prompt immuable, permissions au prochain `ask` (D7) | test unitaire : un abonné qui relit la config ne change pas l'objet prompt déjà construit |
| R4 | **Windows `fs.watch` récursif** (agents) | suppression du `fs.watch` récursif au profit de `@parcel/watcher`, qui porte aussi le backend natif et les ignores | `single-owner.test.ts` + E2E CA6 sur Windows ; si le binding natif manque, `hasNativeBinding()` (`file/watcher.ts:59`) rend `false` et le journal le dit |
| R5 | **Sessions d'autres projets** reprises par erreur | filtre `directory` par le routage d'instance + `roots` ; normalisation `Filesystem.resolve` | cas unitaires CA5 ; requête `DISTINCT directory` sur la base réelle (H2) |
| R6 | **Régression `serve` sans TTY / CI** | `resolveDefaultMode` conserve `serve` pour une invocation nue sans TTY ; les options d'attache sans TTY échouent explicitement au lieu de servir | `bun test test/cli/default-command.test.ts` (cas non-TTY) + `opencodev2 serve --port 0` en CI |
| R7 | **Client ancien / serveur neuf** (route `active` absente) | repli client journalisé une fois ; aucune erreur bloquante | test unitaire du repli ; E2E avec un serveur dont la route est retirée (mock) |
| R8 | **Verrou périmé** (boot > 30 s, machine lente) | vol après TTL puis échec de bind géré : le serveur perdant n'écoute pas, `ensureServer` voit le port répondant et attache | test `server-lock.test.ts` (vol) + test `server-restart.test.ts` (port occupé) |
| R9 | **Perte des permissions en attente** au redémarrage du serveur | assumé : le finalizer rejette les demandes (`permission/index.ts:215-222`) ; documenté comme limite de B4, pas contourné par un timeout silencieux | test unitaire Permission (rejet à la libération) |
| R10 | **Double effet config** (démon + HotReload sur le même fichier) | liste d'exclusion du démon (étape 7) ; le démon reste producteur de tâches | modifier `opencode.json` → une ligne `hotreload applied`, zéro tâche `file-watcher` |

---

## 10. Hors périmètre explicite

1. Rechargement à chaud du **code** serveur (`bun --watch`, `index.ts:119-131`) : conservé tel quel, non prioritaire (non-objectif de `01-BESOIN.md`).
2. Refonte visuelle, keymap, thème du TUI : seule la ligne « resuming … » et le titre déjà existant changent.
3. `webui`, desktop et clients tiers : ils consomment les mêmes routes et ne sont pas modifiés ; leur rattachement bénéficiera de D6 sans travail dédié.
4. Multi-machine, workspaces distants, `--hostname`/`--mdns` au-delà du passage d'options déjà en place (`default-command.ts:121-125`).
5. Publication npm, remplacement du binaire global, push : accord explicite requis, traités par `fork-release-npm` plus tard.
6. Migration de données de session : schéma inchangé.
7. Authentification serveur (mot de passe, `ServerAuth`) : inchangée.
8. Nouveaux outils, agents ou commandes sans lien avec B1–B6.
9. Réduction du coût de démarrage des instances (MCP à froid, `warmMcp` de `handlers/session.ts:66-83`) : mesuré ailleurs, non traité ici.

---

## Annexe A — Hypothèses restantes et comment les lever

| # | Hypothèse | Commande de vérification |
|---|---|---|
| H1 | `JsonMigration.run` est idempotent sous deux processus concurrents (verrou SQLite suffisant) | lancer deux `opencodev2 serve --port 4096/4097` sur une base fraîche, comparer le nombre de lignes et l'absence d'erreur `SQLITE_BUSY` |
| H2 | Les `session.directory` existants sont normalisés (`Filesystem.resolve`) | `bun -e` ou `sqlite3 <data>/opencode.db "SELECT DISTINCT directory FROM session LIMIT 50"` puis comparer à `process.cwd()` |
| H3 | `serve` affiche un message explicite quand le port est déjà pris | `opencodev2 serve --port <port occupé>` et lire la sortie |
| H4 | `home.tsx` amorce le champ `--prompt` sans l'envoyer (donc pas de double envoi au rattachement) | lire `home.tsx:45-70` et un lancement `--prompt "test"` sur une session existante : aucun message user ne doit apparaître en base |
| H5 | La commande de régénération du client SDK est disponible après ajout de route | `rg -n "openapi-ts\|sdk/js" packages/opencode/script script` puis lancer la commande trouvée ; le diff doit toucher `packages/sdk/js/src/gen/sdk.gen.ts` |
| H6 | `GET /session/active` est atteignable via le client v2 sans casse de typage | après régénération, `bun typecheck` dans `packages/opencode` et `packages/sdk/js` |

---

## 11. Révision 2 — corrections exigées par `03-REVUE-RISQUES.md`

Cette section **prévaut** sur toute formulation contradictoire des §1 à §10. Elle a été écrite après vérification directe des quatre bloquants dans le code.

### 11.1 Bloquant B1 — le build casse si `worker.ts` disparaît seul

Vérifié : `packages/opencode/script/build.ts:267` contient `entrypoints: ["./src/index.ts", parserWorker, workerPath, ...]` et `:275` `OPENCODE_WORKER_PATH: workerPath`.

Correction : l'étape 5 retire **trois** choses ensemble — `workerPath` de `entrypoints`, la clé `OPENCODE_WORKER_PATH` de `define`, et la constante `workerPath` elle-même. `parserWorker` reste (il sert le rendu). Preuve de sortie de l'étape 5, en plus du typecheck : `bun run script/build.ts` puis le binaire produit répond `--version`. Sans ces deux preuves, l'étape 5 ne peut pas être déclarée terminée.

### 11.2 Bloquant B2 — CA3 peut passer pour la mauvaise raison

Vérifié : `packages/opencode/src/index.ts:99` réécrit argv **en mémoire** (`args.unshift("attach", url)`), sans `exec` : le processus TUI est le processus CLI, et il est le père du `serve` détaché (`attach.ts:51-58`).

Correction du protocole E2E de CA3 :
1. relever le PID du `serve` (`Get-CimInstance Win32_Process -Filter "Name='opencode.exe'"` ou le PID écrit par `server-lock`) et le PID du client TUI ;
2. arrêter **le client seul** : `taskkill /PID <pid_client> /F` — jamais `/T`, jamais sur le groupe ;
3. assert : PID du `serve` **inchangé**, `GET /global/health` = 200, et la génération atteint son terme (statut `idle` et message final en base) ;
4. contrôle négatif : refaire le même parcours avec `serve` arrêté avant la fermeture du client ⇒ la génération doit s'arrêter. Si les deux cas donnent le même résultat, le test ne prouve rien.

### 11.3 Bloquant B3 — collision de route

Vérifié : `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:85` déclare `get: ${root}/:sessionID`. Un `GET /session/active` serait capté par ce paramètre si l'ordre d'enregistrement est défavorable.

Correction : la route de résolution est declarée **avant** `get` dans le groupe, avec un test de route dédié qui prouve les deux branches :
- `GET /session/active?directory=<d>` → handler de résolution (corps avec `reason`) ;
- `GET /session/<id-valide>` → handler `get` inchangé ;
- `GET /session/active` sans `directory` → 400 explicite, jamais une erreur d'identifiant de session.
Si le routeur ne garantit pas la précédence, la route est déplacée sous un préfixe non ambigu (`/session-resolve/active`) plutôt que de dépendre d'un ordre implicite.

### 11.4 Bloquant B4 — un propriétaire par instance ne peut pas observer au repos

Vérifié : `packages/opencode/src/file/watcher.ts:73` monte l'état dans `InstanceState.make`, et `:76` le désactive sous `Flag.OPENCODE_EXPERIMENTAL_DISABLE_FILEWATCHER`. Sans instance vivante — serveur au repos, aucun TUI, exactement le cas headless — aucune souscription n'existe.

Correction : le propriétaire du rechargement (`src/hotreload/owner.ts`) **ne dépend pas d'`InstanceState`**. Il démarre au boot du serveur, possède ses propres souscriptions `@parcel/watcher` sur (a) les racines globales (`~/.config/opencodev2`, `~/.config/opencode`) et (b) les racines des projets **connus** (ouvertes à la demande, jamais fermées tant que le serveur vit), et il notifie des abonnés par type d'artefact. Il a son propre drapeau (`OPENCODE_DISABLE_HOTRELOAD`) et ne dépend pas du drapeau du file-watcher d'instance. Test CA6 variante « serveur au repos » : aucun client, aucun TUI, serveur lancé, `SKILL.md` modifié ⇒ journal de rechargement présent et cache invalidé à la requête suivante.

### 11.5 Corrections des défauts majeurs

| Réf. 03 | Correction intégrée |
|---|---|
| 5 (D2, limite 100) | La sélection ne passe **pas** par `session.list` (vérifié `session/session.ts:1011` : `limit ?? 100`, tri `time_updated`). Nouvelle lecture dédiée `SessionStore.active(directory)`: `WHERE directory = ? AND parent_id IS NULL ORDER BY time_updated DESC LIMIT 1`, plus une lecture d'état busy. La règle « en cours » est un **recoupement**, pas une page. |
| 6 (D7, permission) | Vérifié `permission/index.ts:228-243` : le `ruleset` vient de l'**entrée** de `ask`, pas d'un cache global. Donc un rechargement s'applique à l'`ask` **suivant**, jamais à une décision déjà rendue. Le prompt déjà construit reste immuable (lu avant l'appel). |
| 7 (D9, repli) | Le repli client ne se déclenche que sur **404** de la route de résolution — pas sur timeout ni 500 — et envoie `continue: true` pour rester sur l'ancien comportement. |
| 11 (TTL verrou) | Le TTL de 30 s n'est pas repris par analogie : il est **mesuré** (démarrage à froid du `serve` depuis les sources) avant d'être gravé, et la valeur retenue est consignée dans le commentaire du module avec sa mesure. |
| 12 (CA4) | Vérifié `permission/index.ts:214-222` : un finalizer échoue les `pending` à la libération de l'instance. Donc une permission en attente **ne survit pas** à la mort de l'instance : au rattachement, le TUI ne peut pas « retrouver » une permission vivante, il doit la **redemander**. CA4 est reformulé : « rattachement ⇒ la session reprend et, si une demande de permission avait été émise sans client, la demande est ré-émise ou la génération est relancée sans blocage silencieux ». |
| 9 (positional) | La base de résolution du positional dossier est `Filesystem.resolve(process.env.PWD ?? process.cwd())`, comme `resolveThreadDirectory` aujourd'hui ; un dossier inexistant est une erreur explicite, jamais un `--dir` silencieux. |
| 10 (verrou) | Le verrou est pris dans un `try` et libéré dans un `finally` **dès que le serveur répond** (pas à la fin de la vie du client). |

### 11.6 Défauts mineurs intégrés

`--new` est déclaré sur `attach` **et** couvert par un test de routage. Les options d'attache deviennent : `-c/--continue`, `-s/--session`, `--fork`, `-m/--model`, `--agent`, `--prompt`, `--new`, `--dir`. `-p` reste le mot de passe serveur (vérifié : `$0` n'expose aujourd'hui que `-m`, `-c`, `-s`). CA8 se mesure contre la référence connue **86 pass / 8 fail sur 94 tests** (`docs/releases/v2.4.0/BASELINE.md:31`).

### 11.7 Hypothèses levées ou reclassées

| # | Statut après vérification |
|---|---|
| H5 (génération SDK) | **Levée** : `packages/sdk/js/package.json:9` → `bun ./script/build.ts`, qui fait `bun dev generate` puis `@hey-api/openapi-ts` (`packages/sdk/js/script/build.ts:4-30`). Commande : `cd packages/sdk/js && bun run build`. Prérequis de l'étape 3, pas hypothèse. |
| H2 (normalisation `directory`) | À mesurer avant l'étape 3 : `SELECT DISTINCT directory FROM session LIMIT 50` sur la base réelle, comparé à `process.cwd()`. Si non normalisé, la sélection compare des chemins normalisés à la lecture, sans migration. |
| H1, H3, H4, H6 | Restent à lever pendant l'implémentation, avec la commande déjà écrite en annexe A. |

### 11.8 Ordre de migration amendé

L'étape 5 devient : (a) retrait des options de session de `$0` déjà migrées en 1, (b) suppression de `thread.ts`, `worker.ts`, `worker-ready.ts`, `temporary.ts`, (c) retrait de `workerPath`/`OPENCODE_WORKER_PATH` du build, (d) `bun typecheck`, (e) `bun run script/build.ts` + `--version`, (f) E2E CA1/CA2. Aucune autre étape ne change.

---

## 12. Amendement A/B/C — les fermetures de TUI du 2026-11-18

Section ajoutée en cours d'implémentation, sur **décision utilisateur explicite** (« reprend le travail de la session, puis applique A, B, C »). Elle prévaut sur les formulations contraires des §1-§11.

### 12.0 Constat mesuré

| Fait | Preuve |
|---|---|
| Deux lancements de la TUI quittent sur un bootstrap en échec | `~/.local/share/opencodev2/log/2026-11-18T170439.log` (17:04:39→17:08:37) et `…T184403.log` (18:44:03→18:46:06) : `4 of 5 requests failed: Unable to connect`, `tui bootstrap failed` ; `sync.tsx:664-671` appelle `exit(e)` quand `fatal` (défaut) |
| Le `serve` engendré meurt sur le port occupé | `…T184400.log:13` : `ServeError … Failed to start server. Is port 4096 in use?` |
| Le mode source relançait la TUI, pas le serveur | `index.ts:121-132` ré-exécutait **toute** invocation sous `bun --watch` ; arbre observé : `attach.ts` écrit à 18:45:59 → TUI relancée à 18:46:00 ; le `serve` engendré héritait `OPENCODE_WATCH=1`, donc n'était **pas** surveillé (inversion de l'intention) |
| Deux canaux se tuaient mutuellement le serveur | serveur source `{"version":"local"}` sur 4096, binaire 2.4.72 : écart de version ⇒ `server-restart.ts` SIGTERM/SIGKILL du titulaire ; la TUI attachée au serveur tué se ferme |

### 12.1 A — le watcher surveille le serveur, jamais le client

- `cli/dev-watch.ts` (pur, testé) : seules `serve` et `daemon` sont supervisées sous `bun --watch` ; `index.ts` applique `watches(args)`.
- `attach.ts:spawnServer` pose `OPENCODE_WATCH=1` : le serveur engendré par une TUI n'ajoute pas de superviseur — sinon chaque édition des sources couperait le client en pleine session.
- Rechargement du code serveur en dev : `opencodev2-dev serve` explicite. Mesuré : la chaîne `bun run … serve --port 4118` contient bien `bun --watch … serve --port 4118`.

### 12.2 B — un port par canal, refus explicite au lieu d'un arrêt

- `DevSource.DEFAULT_PORT = 4096` (binaire installé) et `DevSource.DEV_PORT = 4097` (source) ; `defaultServerPort(local)` (`cli/default-command.ts`) choisit le port, `--port` reste prioritaire.
- `cli/server-startup.ts` (pur, testé) : port tenu par un programme étranger ⇒ `refuse` nommant image + pid + `--port`, **aucun spawn** ; port tenu par notre serveur qui ne répond pas encore ⇒ `wait` (fin du double `serve` qui échouait sur « Is port X in use? »).

### 12.3 C — le client n'arrête jamais un serveur

- `ensureServer` ne contient plus aucun chemin d'arrêt : il s'attache à un serveur de version différente et **rapporte** l'écart (`attachNotice`, avec le PID), conformément à `cmd/tui/server-version.ts`. `server-restart.ts` (décision d'arrêt, `SIGTERM`/`SIGKILL`, `restartLocalServer`) est supprimé ; il ne reste que la lecture du titulaire (`cli/server-port.ts`, aucun signal).
- Attente de boot portée à 60 s (mesure : 12 473 ms à froid depuis les sources, cf. `server-lock.ts`) au lieu de 15 s.
- Preuve runtime : un serveur factice répondant `9.9.9` est attaché avec le message d'écart et son PID, et reste vivant ; un port tenu par `python.exe` rend `Port 4122 is held by python.exe (pid …) — set --port or free it.` sans rien engendrer.

### 12.4 Impact sur l'ordre de migration

L'étape 2 (verrou de spawn) est livrée. Les étapes 3 (`/session/active`), 5 (retrait du mode embarqué) et 6 (propriétaire HotReload) restent à faire. Aucun contrat B1-B6 / CA1-CA8 n'est affaibli : A/B/C supprime des fermetures de client, il n'en ajoute pas.
