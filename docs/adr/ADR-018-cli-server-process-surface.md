# ADR-018 — Surface processus du CLI : `ps`, attache par défaut, WebUI locale

- **Statut** : accepté
- **Date** : 2026-11-26
- **Portée** : `packages/opencode/src/cli`, `packages/opencode/src/server`, `packages/opencode/script/build.ts`
- **Contexte mesuré** : `docs/architecture/headless-sessions/06-PROCESS-MODEL.md`

## 1. Contexte

Le 2026-11-26, la machine portait trois processus `opencodev2`/`bun` vivants et aucun moyen de dire
lequel détenait quoi :

| PID | Image | Commande | Parent | Port |
|---|---|---|---|---|
| 16412 | `opencodev2.exe` | `serve --port 4096` | 14348 **mort** | 4096 |
| 17152 | `bun.exe` | `run … src/index.ts` | `cmd /c opencodev2-dev.cmd` | — |
| 18336 | `bun.exe` | `… src/index.ts serve --port 4097` | 17152 (détaché) | 4097 |

Trois causes distinctes, toutes vérifiées :

1. **Le binaire s'annonce « Bun ».** Ressources Windows du binaire installé :
   `FileDescription = Bun`, `ProductName = Bun`, `CompanyName = Oven`, `FileVersion = 1.4.2`.
   Tout outil qui lit la description affiche donc « Bun » pour `opencodev2.exe`.
2. **Le serveur survit volontairement à son client** (`cli/cmd/tui/attach.ts`, spawn détaché), et le
   mode source engendre **deux `bun.exe`** : le TUI et son serveur (`dev/source.ts:51-53`). Le
   serveur 4096 était l'orphelin d'une TUI fermée ; son verrou `server.4096.spawn.lock` nommait
   encore le PID mort 14348.
3. **Le CLI `run` n'était pas un client.** Sans `--attach`, il fabriquait un SDK dont le `fetch`
   appelait `Server.Default().app.fetch()` **en mémoire** (`cli/cmd/run.ts:954-964`) : deuxième
   moteur, deuxième accès à la base, pour un objectif affiché « clients attachés au serveur ».

## 2. Normes appliquées (et leur source)

Chaque décision ci-dessous est jugée contre ces règles. Une règle sans source n'entre pas ici.

### 2.1 Architecture — un seul propriétaire, des clients

| Norme | Source |
|---|---|
| Le serveur est le propriétaire unique des sessions/instances ; un client ne doit pas en héberger un | `docs/architecture/headless-sessions/02-ARCHITECTURE.md`, `00-CONTEXT.md` §2-3 |
| Une décision de routage est **pure et testée**, jamais enfouie dans un handler | `cli/default-command.ts` (précédent), `AGENTS.md` invariants |
| Un état se lit dans l'autorité qui le détient (santé HTTP = serveur), pas dans une déduction locale | `server-port.ts` (lire, jamais agir), `05-E2E.md` |
| Aucun arrêt de processus décidé par un client | `server-port.ts` en-tête, `CHANGELOG` 2.4.16 |

### 2.2 Écriture du code

| Norme | Source |
|---|---|
| Exports plats + auto-reexport `export * as X from "./x"` | `packages/opencode/AGENTS.md` §Module shape |
| Décision pure séparée de l'IO ; l'IO injectable pour les tests | `cli/default-command.ts`, `cli/server-lock.ts` |
| Aucune dépendance nouvelle quand la plateforme suffit | `Bun.build` expose déjà `compile.windows` (`build.ts:263`), Bun 1.4.2 documente `--windows-*` |
| Un commentaire dit **pourquoi**, pas ce que fait la ligne | `packages/webui/AGENTS.md` §Conventions |
| Une fonction asynchrone de décision doit être **mémoïsée** si deux appelants doivent voir la même réponse | nouveau `cli/run-target.ts` |

### 2.3 UI/UX (sortie terminal et WebUI)

| Norme | Source |
|---|---|
| Un écran/un état est un instrument : chaque ligne répond à « quelle décision se prend ? » | `packages/webui/AGENTS.md` §Un écran est un instrument |
| Pas d'état porté par la couleur seule ; des mots lisibles à voix haute | `packages/webui/AGENTS.md` §Un seul accent, §Densité |
| La donnée va sur **stdout**, le bavardage sur stderr ; pas de glyphes décoratifs dans un tableau | `cli/ui.ts` (stderr), décision consignée ici |
| Une option d'aide dit ce qui se passe réellement (pas l'inverse du comportement) | `CHANGELOG` 2.4.75 (aide du défaut corrigée) |
| Aucune modification visuelle de la WebUI sans capture lue | `packages/webui/AGENTS.md` §Barre de qualité visuelle |

La WebUI n'est **pas** modifiée par cet ADR : elle est seulement servie depuis les sources quand son
bundle existe. Aucune capture n'est donc requise — et aucune n'est revendiquée.

### 2.4 Conception

| Norme | Source |
|---|---|
| Le plus petit changement réversible ; le repli est le comportement d'avant | `lean-agent`, `AGENTS.md` §Invariants |
| Pas de nouvelle autorité : `ps` lit, ne décide pas | `server-port.ts` en-tête |
| Pas d'action irréversible automatique (arrêt de processus) | `AGENTS.md` §Invariants |
| Deux canaux = deux ports, jamais un port partagé | `dev/source.ts:14-22`, `default-command.ts:178-180` |
| L'identité d'un artefact se stampe au build, pas dans un README | constat « Bun » ci-dessus |

### 2.5 QA — la preuve avant l'affirmation

| Norme | Source |
|---|---|
| Toute règle pure a un test unitaire ; toute affirmation porte une commande + exit | `AGENTS.md` §Invariants, `fork-tests` (mesure avant seuil) |
| Le test E2E prouve le contrat réseau, pas l'écran (pas de PTY exploitable) | `05-E2E.md` §Limite déclarée |
| Le binaire déployé se vérifie sur ses octets/ressources, pas sur une intention | `docs/HARNESS.md` §Le contenu d'un binaire compilé… |
| Une régression de typecheck préexistante se déclare, elle ne se masque pas | `AGENTS.md` §Vérifier avant d'affirmer |

## 3. Décisions

### D1 — `opencodev2 ps` (alias `status`), lecture seule

- Trois sources : `/global/health` (preuve de service + canal par la version), titulaire du port
  (`netstat`/`lsof`), verrou `server.<port>.spawn.lock` (lancement en cours, PID).
- Ports étudiés : `--port` répétable, `OPENCODE_SERVER_URL`, les deux canaux (4096/4097), **plus**
  tout port découvert par un verrou — sinon un `--port 4111` oublié resterait invisible.
- États : `served`, `booting`, `foreign`, `free`. Un programme étranger est **nommé**, jamais classé
  opencodev2 ; un verrou plus vieux que le TTL est périmé même si son PID vit.
- Sortie table sur stdout, `--json` stable sur stdout. Aucun kill, aucun verrou pris.

**Alternatives rejetées** : lister les processus par nom d'image (un `bun.exe` peut être autre
chose ; le mode source est indistinguable) ; ajouter une route serveur d'inventaire (nouvelle
autorité et nouvelle surface d'API pour une information déjà observable) ; tuer les orphelins
automatiquement (irréversible, et un serveur peut détenir une session).

### D2 — `run`/`cli` s'attachent au serveur local quand il répond

- Ordre : `--attach <url>` > `--no-attach` > `OPENCODE_NO_AUTO_ATTACH=1` > sonde `/global/health`
  (400 ms) > repli **serveur embarqué** (comportement d'avant).
- La décision est prise **avant** le bootstrap d'instance, via une fonction d'instance asynchrone
  (`effect-cmd.ts`) ; la sonde est mémoïsée pour que les deux appels voient la même réponse.
- `--no-attach` n'est pas une option déclarée : yargs lit `--no-attach` comme la négation de
  `--attach` (`attach === false`) — mesuré le 2026-11-26, même en déclarant `no-attach`.

**Alternatives rejetées** : attacher sans échappatoire (casserait les scripts qui comptent sur un
moteur autonome) ; sonde non bornée (ajouterait l'attente d'un serveur froid à chaque `run`).

### D3 — `web` réutilise le serveur au lieu d'en créer un troisième

- En boucle locale : `ensureServer` puis ouverture du navigateur, et **la commande rend la main**
  (le serveur détaché continue de servir). Le port par défaut suit le canal (4096 installé, 4097
  source) au lieu de viser 4096 en mode source.
- En adresse non locale (`--hostname 0.0.0.0`) : `Server.listen` reste, car `ensureServer` refuse
  volontairement les URL non locales.
- `--no-open` fonctionne parce que l'option déclarée est `open` (défaut `true`) : yargs n'accepte la
  négation que d'une option déclarée — mesuré le 2026-11-26 (`Unknown argument`, aide, exit 0).

**Alternatives rejetées** : rendre `web` silencieusement bloquant (garde un processus de plus pour
un serveur qui vit déjà) ; changer la configuration globale du parseur pour accepter `no-open`
(affecterait toutes les options `--no-*` du CLI).

### D4 — la WebUI du fork est servie depuis les sources

- `OPENCODE_WEB_UI_DIR` reste prioritaire ; sinon, si `DevSource.root()` existe **et** que
  `packages/webui/dist/index.html` existe, ce dossier est servi. Sinon : proxy upstream, comme avant.
- Le bundle embarqué du binaire de release n'est pas touché (`script/build.ts`).

**Alternatives rejetées** : servir `packages/app` (surface héritée, décision de build contraire) ;
ériger `OPENCODE_WEB_UI_DIR` en obligation (un clone sans build casserait le proxy de secours).

### D5 — identité Windows du binaire

- `Bun.build({ compile: { windows } })` reçoit `title`, `description`, `publisher`, `version`,
  `icon` — valeurs de `script/windows-info.ts` ; icône = asset versionné de l'application de bureau
  (`packages/desktop/resources/icons/icon.ico`), éditeur = portée npm du fork.
- `version` est convertie en quatre entiers (`2.4.75` → `2.4.75.0`), bornée à 65535.

**Alternatives rejetées** : ajouter `rcedit`/`resedit` (dépendance et étape externe pour une
capacité native de Bun) ; générer une icône (aucune source raster versionnée ; l'asset desktop
existe et est déjà maintenu).

### D6 — Documentation et mesures

- `06-PROCESS-MODEL.md` porte le modèle mesuré, les commandes et les comptes attendus ;
- cet ADR porte les normes et les alternatives.

## 4. Conséquences

**Positives** : un seul endroit pour voir l'état (`ps`) ; le CLI devient un vrai client par défaut ;
`web` n'ajoute plus de processus en boucle locale ; la WebUI vue en développement est celle du fork ;
le binaire ne s'annonce plus « Bun ».

**Négatives / risques assumés** :
- `run` paie jusqu'à 400 ms de sonde quand aucun serveur ne répond (repli) ;
- `web` rend la main : un utilisateur qui attendait des logs de serveur doit utiliser `serve` ;
- `ps` dépend de `netstat`/`lsof` pour le PID : sans ces outils, l'état reste correct (santé HTTP),
  le PID et l'image manquent ;
- `compile.windows` dépend des champs acceptés par Bun 1.4.2 : le build doit rester la preuve.

## 5. Plan QA (et preuves)

| Contrôle | Commande | Attendu |
|---|---|---|
| Décisions pures | `bun test test/cli/process-status.test.ts test/cli/run-target.test.ts test/cli/windows-info.test.ts test/server/web-ui-dir.test.ts` | 0 échec |
| Non-régression CLI | `bun test test/cli/default-command.test.ts test/cli/effect-cmd-instance-als.test.ts` | 0 échec |
| Types | `bun run typecheck` | aucune erreur **introduite** ; une erreur préexistante est déclarée |
| `ps` en source | `opencodev2-dev ps` / `--json` | deux serveurs, canal, PID, verrou périmé |
| `web` en source | `opencodev2-dev web --port 4097 --no-open` | URL, exit 0, **aucun processus de plus** |
| `run` attach | `opencodev2-dev run "" --print-logs` vs `--no-attach` | 0 vs 1 bootstrap d'instance |
| WebUI source | serveur temporaire isolé sur 4111, `GET /` | `lang="fr"`, titre `opencodev2`, asset local |
| Identité Windows | build `--single`, `VersionInfo` du binaire produit | `ProductName = opencodev2` |

Les preuves obtenues sont consignées dans `06-PROCESS-MODEL.md` §5.
