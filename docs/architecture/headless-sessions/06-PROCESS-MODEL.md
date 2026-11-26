# 06 — Modèle de processus mesuré (2026-11-26)

> Complète `00-CONTEXT.md` (conception) par ce qui **tourne réellement** sur la machine, et
> `05-E2E.md` (preuves réseau) par les comptes de processus. Chaque ligne porte sa commande.
> Décisions et normes : `docs/adr/ADR-018-cli-server-process-surface.md`.

## 1. Les trois processus observés

| PID | Image | Commande | Parent | Port | Rôle |
|---|---|---|---|---|---|
| 16412 | `opencodev2.exe` | `serve --port 4096` | 14348 **mort** | 4096 | serveur du canal **installé** (2.4.75), survivant d'une TUI fermée |
| 17152 | `bun.exe` | `run --conditions=browser src/index.ts` | `cmd /c opencodev2-dev.cmd` | — | **TUI** du canal source (client) |
| 18336 | `bun.exe` | `--conditions=browser …\src\index.ts serve --port 4097` | 17152 (détaché) | 4097 | serveur du canal **source** (`version: "local"`) |

Ce ne sont pas trois serveurs : c'est **un client + deux serveurs de canaux différents**, dont un
dont le client a disparu — comportement voulu (`cli/cmd/tui/attach.ts` : spawn détaché).

Preuves :

- `Get-NetTCPConnection -OwningProcess 17152` → **2 connexions `Established` vers `127.0.0.1:4097`**
  (HTTP + SSE) : la TUI est un client réseau, pas un serveur embarqué ;
- `Get-NetTCPConnection -LocalPort 4096 -State Listen` → un seul propriétaire, 16412 ;
- `server.4096.spawn.lock` = `{"pid":14348,…}` : le lanceur est mort, le serveur vit.

## 2. Pourquoi « bun » dans le Gestionnaire des tâches

`(Get-Item …\opencodev2.exe).VersionInfo` sur le binaire installé :

```
FileDescription : Bun
ProductName     : Bun
FileVersion     : 1.4.2
CompanyName     : Oven
```

`bun build --compile` n'écrivait aucune identité d'application : le CLI s'annonçait comme le runtime.
Corrigé au build (`script/windows-info.ts` + `compile.windows`), voir §5.

Deux cas restent à distinguer à la lecture :

| Ligne de commande | Réalité |
|---|---|
| `opencodev2.exe …` | binaire du fork |
| `bun.exe … src/index.ts …` | canal **source** (`dev/source.ts:51-53`), pas un second produit |

## 3. Flux par commande

| Commande | Processus « opencode » | Serveur |
|---|---|---|
| `opencodev2` (terminal) | 2 : TUI + `serve` détaché | engendré si absent, puis `attach` |
| `opencodev2` (pipe/CI) | 1 : `serve` | oui, au premier plan |
| `opencodev2 serve` | 1 | oui, bloque |
| `opencodev2 attach <url>` | 1 : TUI client | non |
| `opencodev2 ps` | 1 (éphémère) | non (lecture seule) |
| `opencodev2 web` (boucle locale) | 1 (éphémère) | réutilise/engendre puis **rend la main** |
| `opencodev2 web --hostname 0.0.0.0` | 1 | oui, reste au premier plan |
| `opencodev2 run` | 1 | **s'attache** au serveur local s'il répond, sinon embarqué |
| `opencodev2 run --no-attach` | 1 | embarqué (`http://opencode.internal`) |
| `opencodev2 plugins … --url` | 1 (éphémère) | client HTTP |

## 4. Enfants du serveur : ce ne sont pas des instances opencode

Mesuré le 2026-11-26 : 18336 avait **17 enfants directs** = 3 instances × 5 serveurs MCP
(`mcp-terminal`, `chrome-devtools`, `browse`, `computer_use`, `agent-tools`) + 1 LSP pyright
+ 1 shell de session. 16412 : 10 enfants = 2 instances × 5 MCP.

Le journal nomme les dossiers ouverts (`service=project directory=… fromDirectory`) : chaque dossier
adressé par la TUI devient une instance, et **chaque instance connecte ses MCP**. Un serveur unique
peut donc posséder une dizaine de processus enfants sans qu'aucun ne soit un second opencodev2.

## 5. Preuves des changements du 2026-11-26

| Contrôle | Commande | Résultat observé |
|---|---|---|
| `ps` humain | `opencodev2-dev ps` | 4096 `served/installed/2.4.75/16412`, 4097 `served/source/local/18336`, verrou `14348 (stale)`, daemon `stopped pid 19432 (stale)`, exit 0 |
| `ps` machine | `opencodev2-dev ps --json` | JSON stable, `generatedAt`, `daemon`, `servers[]`, exit 0 |
| `web` attache | `opencodev2-dev web --port 4097 --no-open` | `Web interface: http://127.0.0.1:4097`, exit 0 en 5,1 s, **compte de processus inchangé (3)** |
| `run` attache | `opencodev2-dev run "" --print-logs` | **0** ligne `fromDirectory` (instance non chargée) |
| `run` embarqué | `opencodev2-dev run "" --no-attach --print-logs` | **1** ligne `fromDirectory` |
| WebUI source | `bun … src/index.ts serve --port 4111` (XDG isolés), `GET /` | `{"healthy":true,"version":"local"}` ; `GET /` → 1128 o, `<title>opencodev2</title>`, `lang="fr"`, assets `/assets/index-CqrRdZws.js` (avant : proxy `app.opencode.ai`, `index-BcdZTERJ.js`) |
| Nettoyage | `Get-NetTCPConnection -LocalPort 4111` après annulation | port fermé, compte revenu à 3 |
| Types | `bun run typecheck` | aucune erreur introduite ; **erreur préexistante** `test/session/injection-format.test.ts` (module `webui/src/injections` absent, fichier non modifié) |
| Lint | `oxlint` sur les fichiers neufs/modifiés | 0 erreur, 0 avertissement sur le code neuf |
| Suite CLI complète | `bun test` (110 fichiers) | 674 pass / 10 fail au premier passage ; les 10 échecs sont **reproduits sans les changements** (`git stash` puis même commande) — fixtures Windows `EBUSY`, pas une régression. Le snapshot d'aide, propre aux changements, est régénéré et vert. Après correction des fixtures (`killTree`) : serve **2/2** (0/2 avant), acp **2/2** (0/2), acp-next **7/7**, TUI **293/295** (1 test de plugin préexistant) ; restent 3 échecs `run` sur le chemin `AppProcess`, préexistants |
| Build | `bun run build --single --reuse-web-ui --skip-install` | voir ci-dessous |

### Identité du binaire produit

Build du 2026-11-26, `bun run build --single --reuse-web-ui --skip-install` → exit 0, smoke test
`--version` = 2.4.75. `VersionInfo` du binaire produit (`dist/bin/opencode.exe`) :

```
FileDescription : opencodev2 - AI-powered development tool
ProductName     : opencodev2
FileVersion     : 2.4.75.0
ProductVersion  : 2.4.75.0
CompanyName     : Lux Tech
```

Icône : `ExtractAssociatedIcon` du binaire produit rend un 32×32 **identique au pixel** à la frame
32×32 de `packages/desktop/resources/icons/icon.ico` (`ImageChops.difference` → aucune différence) ;
l'ancien binaire installé rend une icône différente (celle de Bun).

## 6. Limites connues

- **La sonde de `ps` dépend de `netstat`/`lsof`** pour le PID et l'image. Sans eux, l'état HTTP reste
  exact ; PID/image manquent (`-`).
- **Aucun inventaire des clients attachés** : il faudrait une route serveur, c'est-à-dire une
  nouvelle autorité. Reporté, pas oublié (ADR-018 §3, alternative rejetée).
- **Le serveur n'est pas supervisé** : il survit par conception ; `ps` le rend visible, ne l'arrête
  pas. Aucun kill automatique n'a été ajouté.
- **L'écran de la TUI reste non automatisable** (`05-E2E.md` §Limite déclarée) : les preuves
  ci-dessus sont réseau/processus, pas visuelles.
