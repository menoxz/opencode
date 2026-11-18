# 00 — Contexte vérifié : serveur headless, sessions, TUI, daemon, hot reload

> But : matériau de conception. Chaque affirmation porte sa preuve `chemin:ligne`.
> Méthode : lecture du code du dépôt + une sonde runtime. Aucune affirmation non contrôlée.
> Date : 2026-11-18. Branche `dev`, HEAD `b2a125bb3`. Binaire installé : `opencodev2 2.4.72`.

## 0. Sonde runtime

| Observation | Résultat |
|---|---|
| Version du binaire déployé | `opencodev2 --version` → `2.4.72` |
| Rien n'écoute sur `127.0.0.1:4096` au repos | `Test-NetConnection 127.0.0.1:4096` → `False` (aucun serveur résident en permanence) |
| Processus `bun` présents | 3 (session d'agent en cours), aucun `opencode serve` résident |

Conséquence : le serveur headless n'est pas un démon permanent ; il est engendré à la demande par le premier client et meurt avec la machine ou un `taskkill`.

## 1. Ce que fait `opencodev2` sans argument

| Fait | Preuve |
|---|---|
| Le mode par défaut est calculé avant yargs (fonction pure, TTY en entrée) | `packages/opencode/src/index.ts:90` |
| `resolveDefaultMode(argv, tty)` → `local` \| `serve` \| `command` | `packages/opencode/src/cli/default-command.ts:98` |
| Mode `serve` (pas de TTY) : `args.unshift("serve")` — sert en tête-à-tête | `packages/opencode/src/index.ts:91` |
| Mode `local` (TTY) : `ensureServer(url, …)` puis la ligne est réécrite en `attach <url>` | `packages/opencode/src/index.ts:93-99` |
| URL locale = `http://127.0.0.1:<port>` (défaut 4096) | `packages/opencode/src/cli/default-command.ts:100-112`, `packages/opencode/src/dev/source.ts` (`DEFAULT_PORT = 4096`) |
| Les options d'écoute (`--hostname`, `--mdns`, `--cors`…) sont retirées de la ligne d'attache car yargs est en `strict()` | `packages/opencode/src/cli/default-command.ts:121-136` |
| Le serveur engendré est **détaché**, `stdio: "ignore"`, `unref()` | `packages/opencode/src/cli/cmd/tui/attach.ts:48-58` |
| En mode source, le binaire relancé est l'entrée TypeScript du dépôt, pas le binaire installé | `packages/opencode/src/cli/cmd/tui/attach.ts:34-46` |

**Conclusion 1** : le chemin nominal `opencodev2` (TTY, aucun argument) est *déjà* « serveur headless + TUI client ». Ce n'est pas la cible à construire, c'est la cible à généraliser.

## 2. Le mode « serveur embarqué » existe encore et capte les invocations de session

| Fait | Preuve |
|---|---|
| `TuiThreadCommand` est enregistrée comme commande `$0` (défaut yargs) | `packages/opencode/src/index.ts:236` |
| `resolveDefaultMode` renvoie `command` dès qu'un jeton n'est pas une option serveur connue (`-c`, `-s`, `--model`, `--agent`, `--prompt`, un dossier projet…) | `packages/opencode/src/cli/default-command.ts:96-100` (liste `OPTIONS` restreinte) |
| Ce mode crée un `new Worker(...)` dans le processus TUI | `packages/opencode/src/cli/cmd/tui/thread.ts:151` |
| Le worker appelle `Server.listen(...)` : **le serveur vit dans le processus TUI** | `packages/opencode/src/cli/cmd/tui/worker.ts:75` |
| Le TUI parle à ce serveur par RPC (fetch et flux d'événements réécrits), pas par HTTP réseau | `packages/opencode/src/cli/cmd/tui/thread.ts:32-70` |
| Le worker est arrêté à la fermeture du TUI (`finally { await stop() }`) | `packages/opencode/src/cli/cmd/tui/thread.ts:232-236` |

**Conclusion 2** : toute invocation qui demande *une session précise* quitte le chemin headless et héberge son propre serveur. C'est là que « le TUI se connecte à la session qui tourne en background » se casse, et c'est aussi le chemin de la reprise.

## 3. Reprise de session

| Fait | Preuve |
|---|---|
| Sans `-c`/`-s`, aucun écran de session n'est ouvert : le TUI démarre sur l'accueil | `packages/opencode/src/cli/cmd/tui/app.tsx:404-431` (navigation uniquement si `args.sessionID` ou `args.continue`) |
| `--continue` résout « la session la plus récente » côté client (`sync`), pas côté serveur | `packages/opencode/src/cli/cmd/tui/app.tsx:413-431` |
| `-s <id>` est seulement validé par un `session.get` avant ouverture | `packages/opencode/src/cli/cmd/tui/validate-session.ts:21-28` |
| Les options `-c`, `-s`, `--fork`, `--prompt`, `--agent`, `--model` sont déclarées sur `$0` (mode embarqué) | `packages/opencode/src/cli/cmd/tui/thread.ts:97-140` |
| La commande `attach` déclare aussi ces options | `packages/opencode/src/cli/cmd/tui/attach.ts` (`Continue`, `Session`, `Fork`, `Prompt`, `Agent`, `Model`) |

**Conclusion 3** : la reprise existe fonctionnellement mais (a) n'est pas le comportement par défaut, (b) passe par le mode embarqué, (c) la règle « session active » est calculée dans le TUI, pas dans l'autorité qu'est le serveur.

## 4. Daemon vs serveur

| Fait | Preuve |
|---|---|
| `ensureDaemonStarted()` est fire-and-forget, appelé par `serve`, `attach`, `thread`, `run`, `web`, `watch` | `packages/opencode/src/daemon/autostart.ts:104-118` ; appels : `serve.ts`, `attach.ts`, `thread.ts:124` |
| Opt-out par environnement `OPENCODE_NO_DAEMON_AUTOSTART` | `packages/opencode/src/daemon/autostart.ts:12-22` |
| Verrou de spawn avec TTL 30 s pour éviter deux démons | `packages/opencode/src/daemon/autostart.ts:16` |
| Le démon est lancé détaché (`opencodev2 daemon start`) | `packages/opencode/src/daemon/autostart.ts:78-100` |
| Le démon porte des tâches planifiées (triggers, consolidation mémoire, évals, MCP) et un file-watcher | `packages/opencode/src/cli/cmd/watch.ts:4-12` |
| Le serveur, lui, n'est pas un démon : `serve` bloque sur `Effect.never` | `packages/opencode/src/cli/cmd/serve.ts:20-24` |

**Conclusion 4** : il y a **deux** processus d'arrière-plan aux rôles distincts — le démon (tâches) et le serveur (sessions/HTTP). Aucun des deux n'est aujourd'hui « le propriétaire unique des sessions » du point de vue du TUI, puisque le mode embarqué peut en créer un troisième.

## 5. Hot reload : trois familles, aucune propriétaire

| Mécanisme | Ce qu'il recharge | Preuve |
|---|---|---|
| Respawn `bun --watch` de **tout le processus** en mode source | le code TypeScript, donc tout le harnais, par redémarrage complet | `packages/opencode/src/index.ts:119-131` |
| Service `HotReload` (`Effect` + `fs.FSWatcher`, debounce 300 ms, `watch`/`onChange`/`onPattern`) | rien : **aucun consommateur** dans `src` | `packages/opencode/src/hotreload/index.ts:1-124` ; `rg "HotReload\.(use|Service|watch|onPattern)"` → 0 résultat |
| `fs.watch` posé directement dans chaque registre | skills | `packages/opencode/src/skill/index.ts:454` |
| idem | agents (récursif) | `packages/opencode/src/agent/agent.ts:456` |
| idem | MCP / config | `packages/opencode/src/mcp/index.ts:1138` |
| Prédicats partagés (seul usage réel de `hotreload/`) | décider si un chemin doit invalider | `packages/opencode/src/skill/index.ts:19,56` ; `agent.ts:31,460` ; `mcp/index.ts:36,1129` |
| File-watcher du **démon** (`@parcel/watcher`, cooldown 5 s) | écrit une **tâche** pour l'agent, ne recharge aucun cache | `packages/opencode/src/daemon/file-watcher.ts:64-150` |
| Rechargement du worker TUI sur `SIGUSR2` | uniquement en mode embarqué | `packages/opencode/src/cli/cmd/tui/thread.ts:169-186` |
| Outils `mcp_reload` / `mcp_connect` / `mcp_disconnect` | MCP, à la main, depuis une session | outils enregistrés côté serveur (voir `packages/opencode/src/server/routes/instance/httpapi/handlers/v2`) |

**Conclusion 5** : le rechargement de config n'a pas un propriétaire. Un service complet (`hotreload/`) est mort, trois registres posent leurs propres `fs.watch`, et un quatrième watcher (démon) observe les mêmes fichiers pour un usage différent. « Beaucoup plus simple » = un seul propriétaire + des abonnés, pas trois implémentations.

## 6. Ce que le TUI reçoit du serveur

| Fait | Preuve |
|---|---|
| Le TUI tient un client SDK construit sur une `url` + un `fetch` + un `EventSource` injectables | `packages/opencode/src/cli/cmd/tui/context/sdk.tsx` |
| En mode attach, `fetch`/`events` par défaut (HTTP + SSE réels) ; en mode thread, ils sont réécrits en RPC | `packages/opencode/src/cli/cmd/tui/thread.ts:32-70`, `attach.ts` |
| Le dossier de travail est porté par requête (`x-opencode-directory`), l'instance est résolue par middleware | `packages/opencode/src/server/routes/instance/httpapi/middleware/workspace-routing.ts`, `instance-context.ts` |
| L'authentification serveur est par mot de passe (`ServerAuth.headers`) | `packages/opencode/src/server/auth.ts`, `attach.ts` |

**Conclusion 6** : le contrat TUI↔serveur est déjà un contrat réseau complet ; le mode embarqué est un cas particulier qui simule ce contrat en mémoire. Le supprimer du chemin nominal ne demande pas de nouveau protocole.

## 7. Ce qui n'a pas pu être établi (à trancher en architecture, par conception ou par mesure)

1. **Comportement exact d'une génération sans client** : le code de `session/prompt.ts` ne montre pas de dépendance explicite au flux HTTP du client, mais aucune mesure n'a été faite ici (aucune session longue lancée puis TUI fermé). À prouver par CA3.
2. **Permissions en attente** : une demande de permission émise alors qu'aucun TUI n'écoute — file d'attente, expiration, ou blocage ? Non établi.
3. **Coût du rattachement** : rejouer l'historique complet à l'ouverture vs s'abonner à partir de l'état courant. Non mesuré.
4. **`mcp_reload` vs watcher de config** : deux chemins pour le même effet quand `opencode.json` change ; l'architecture doit dire lequel reste.
5. **Portabilité** : `fs.watch` récursif (agents) a un comportement différent sous Windows ; non mesuré ici.
