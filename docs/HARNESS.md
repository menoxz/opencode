# HARNESS.md — opencode-fork : mesures, diagnostics, recettes

**Non injecté.** Compagnon de `AGENTS.md` (racine), qui ne porte plus que des consignes. Ici :
le document d'origine du workspace, **conservé intégralement et dans son ordre**, plus les
mesures, formes exactes de réponses, recettes d'installation et échecs de base connus.

À lire quand : une ligne d'`AGENTS.md` porte `(H)`, ou avant de reproduire un diagnostic déjà
fait (webui, CDP, Vite, modèles, publication npm). La recherche par mot-clé suffit —
`rg 'Vite' docs/HARNESS.md`.

## Document d'origine (ordre conservé)

- Plugins de projet : `.opencode/plugin/*` n'est **pas auto-découvert** (ignoré par design : « ignoring auto-discovered project plugins », `packages/opencode/src/config/config.ts`) ⇒ activer uniquement par entrée explicite dans la config globale `~/.config/opencodev2/opencode.jsonc` : `["file:///C:/jeanluc/opencode-fork/.opencode/plugin/<nom>.ts", { "enabled": true }]`. Désactiver : `"enabled": false` ou retrait de l'entrée. Redémarrer le serveur après modification (pas de hot-reload de la config).
- Composant `schedule` (réveil planifié de l'agent : once / interval / cron / event) : plugin `.opencode/plugin/schedule.ts` + `schedule-lib.ts`, outil agent `schedule`, spec `specs/schedule-plugin.md`, tests `.opencode/tests/schedule*.test.ts`, store `~/.local/share/opencodev2/schedule`. Options : `enabled`, `storeDir`, `tickSeconds`, `maxSchedules`, `defaultAgent`, `allowEvents`.
- Tests sous `.opencode` : lancer **depuis `.opencode`** (`cd .opencode && bun test --timeout 30000 tests/<f>.test.ts`) — depuis la racine, `bunfig.toml` renvoie `do-not-run-tests-from-root`.
- Vérification visuelle par CDP sur l'instance isolée 9222 : **`Page.captureScreenshot` MARCHE, en captant une zone et non la page entière.** Mesuré 2026-10-13 : clip `{x:0, y:0, width:1060, height:1000, scale:1}` + `fromSurface:false` ⇒ 91 ko écrits et **lisibles**, `fromSurface:true` ⇒ 90 ko également. Les `TIMEOUT` venaient des captures **pleine page** (viewport 1440+ , 15 à 40 s). ⇒ **Toujours rogner sur la zone qui intéresse** (un panneau, une colonne) au lieu de capturer tout l'écran ; et le fichier écrit se lit ensuite avec `read`, qui joint l'image. Corollaire : ne pas conclure d'un libellé tronqué lu dans une extraction PDF — mesuré, `.wordmark` fait 102 px pour 102 px et `.nav-group-label` 208 pour 208 (**non coupés**) ; seul `.row-title` l'est (250 pour 86) par `text-overflow: ellipsis`, et c'est voulu.
- `Runtime.evaluate` peut expirer **sur toutes** ses requêtes alors que la page est saine : mesuré 2026-10-13, `document.querySelectorAll('.sheet').length` en `TIMEOUT` (trois sondes, jusqu'à 200 s) pendant que `/json/list` rendait la page (`title="opencodev2"`), que 5180 répondait 200, que 4096 était `healthy` et qu'aucun processus Chrome ne consommait de CPU ⇒ **le défaut est dans l'attachement CDP, pas dans l'UI**. Diagnostiquer dans cet ordre (`/json/list` → santé des deux serveurs → CPU des processus) **avant** de suspecter le code : sans cela on « corrige » une interface qui marche. Repli : prouver par le SDK et les tests unitaires, et **écrire la limite** au lieu de l'ignorer.
- Paramètre de chemin contenant des `/` ⇒ **encodage obligatoire** (`encodeURIComponent`). Mesuré sur `DELETE /plugin/{spec}` : un spécificateur `file:///…` envoyé brut rend **`status=200` avec du HTML** (repli SPA) — un succès apparent pour un échec total ; encodé, il rend du JSON. Le client SDK encode lui-même (vérifié par appel réel : `client.plugin.remove({ spec })` rend un objet) ⇒ le piège ne concerne que les URLs écrites à la main. Corollaire de méthode : un `200` ne prouve rien sans vérifier le **corps** (`json=true`), et un test malformé produit un faux défaut — vérifier l'URL avant d'accuser la route.
- `PATCH /config|/global/config` **fusionne** les cartes (`agent`, `provider`, `mcp`…) : un agent ajouté persiste, un agent **omis n'est pas retiré**, et `model: null` est refusé (`400`) ⇒ **aucun moyen de retirer une entrée par l'API** — seul le fichier de configuration (`~/.config/opencodev2/opencode.jsonc`) le permet, et un serveur en cours ne le relit pas (cache `Duration.infinity`, cf. §1) : vérifier le fichier **et** l'état serveur. Corollaire : « vider un champ » n'est jamais un retour au défaut, c'est un non-changement — ne pas le promettre dans l'interface.
- Écriture de configuration par le SDK : le corps est **imbriqué** — `client.global.config.update({ config: { … } })` (`{ key: "config", map: "body" }`), jamais un patch à plat. Un patch à plat fait chercher `parameters.config`, ne trouve rien et envoie un **corps vide** ⇒ `200` pour une écriture nulle : le défaut est silencieux. **Cible** : `PATCH /config` (projet) **matérialise un `config.json` à la racine du dépôt** là où il n'y en avait aucun — mesuré ; un panneau de réglages vise `/global/config`, qui ne dépose rien dans l'arbre de travail. Vérifié : `client.global.config.get()` rend `{ data, request, response }`, la config sous `.data`.
- Watcher de fichiers : **opt-in** via `OPENCODE_EXPERIMENTAL_FILEWATCHER=true` (défaut `false`, `packages/core/src/flag/flag.ts:36` ; `OPENCODE_EXPERIMENTAL` seul ne suffit pas) ; sans lui aucune écriture externe n'émet d'événement (les outils d'écriture de l'agent émettent toujours). Activé au niveau **utilisateur** sur cette machine (2026-10-10) — une session déjà lancée doit redémarrer pour le voir. Une écriture externe publie `file.watcher.updated` (jamais `file.edited` → alias géré par le composant `schedule`).
- Rechargement à chaud de la config MCP : **inopérant avant 2.4.4** — `mcp/index.ts` armait son veilleur depuis le constructeur de la couche alors que `Config.directories()` exige un `InstanceRef` actif ; l'échec partait dans un `catchCause` muet, donc aucun veilleur n'existait (mesuré : pas une seule ligne d'armement dans 12 journaux de daemon). Preuve qu'il est armé = `service=mcp ... MCP config watchers active` dans `~/.local/share/opencodev2/log/<ts>.log` ; sans elle, un changement de `mcp` n'est appliqué qu'au redémarrage. Les modules agent et skill, eux, surveillent déjà le `.opencode` d'un dépôt local (`Config.directories()` inclut les racines du projet).
- Outil natif invisible à l'agent ⇒ le chercher d'abord dans le tableau `builtin` de `packages/opencode/src/tool/registry.ts` : un outil non listé n'existe pour aucun profil. `always_tools` (`experimental.hot_path`), la carte `tools` et les permissions ne peuvent pas l'élire — ils ne filtrent qu'un catalogue déjà construit (mesuré 2026-10-10 sur `compact`, instancié mais absent de `builtin`).
- Mode plan (`plan_enter`/`plan_exit`) ≠ outil `planning` : le premier exige l'env `OPENCODE_EXPERIMENTAL_PLAN_MODE` **et** `flags.client === "cli"` (`registry.ts:427`) ⇒ jamais exposé au client `interactive-tui` ; le second (validation DAG) est gardé par `experimental.planning.enabled` (jsonc, actif). `turn_plan` est un troisième levier, gardé par `experimental.turn_plan`.
- Déploiement : un composant livré en plugin se déploie par la seule config ; **aucun rebuild** du binaire n'est requis (le binaire `opencodev2.exe` charge les plugins au démarrage) ; un changement dans `packages/opencode/src/**` exige le rebuild + redéploiement (`skill fork-build`).
- Fragments de prompt par type de tâche (`packages/opencode/src/session/prompt/task-specific/*.txt`, ex. `general.txt`, `research.txt`) : **embarqués dans le binaire** (importés par `src/prompt-composer/index.ts`) ⇒ toute édition exige rebuild + redéploiement, et un simple `git push` ne les active pas. Preuve d'embarquement = sonde textuelle A/B sur les binaires déployés (chaîne présente dans le neuf, absente du `.bak`) ; les littéraux de prompt restent lisibles dans le binaire (contrairement aux identifiants applicatifs, cf. `fork-build` v21).
- Programme de version : `docs/releases/<version>/` — `README.md` = workflow + gates, `BACKLOG.md` = spec des items, `PROGRESS.md` = **seule** autorité de statut, `BASELINE.md` = mesures de non-régression, `items/<id>.md` = fiche par item. Chantier de performance : `v2.4.0` (items `H1..H8`, tous implémentés).
- Publication npm du fork : `bun ./packages/opencode/script/publish-fork.ts` depuis la racine (token via `NPM_CONFIG_USERCONFIG`) — idempotent depuis 2.4.3 (403 `EPUBLISHCONFLICT` = « déjà publié », la relance reprend) ; ne publie que les `dist/opencode-*/` contenant un binaire ⇒ un build partiel produit une release partielle : vérifier 13 paquets (méta + 12 plateformes) sur le registre après coup. Le retag `latest` du registre met quelques minutes à propager.
- Navigateur pilote (`browser_ensure`) : profil `isolated` = `%LOCALAPPDATA%\McpBrowserProfiles\<navigateur>` (persistant, **sans** les sessions de l'utilisateur) ; profil `native` = son navigateur réel mais exige `confirmKill` (il le ferme). Sessions réellement authentifiées au 2026-10-11 : `BraveMain` (Google + WhatsApp Web), `edge` (Google) — relevé par lecture seule des bases `Cookies` (domaines/noms, valeurs jamais déchiffrées). **`browser_ensure` ignore le profil demandé dès qu'un CDP est déjà actif** : il se reconnecte au navigateur natif de l'utilisateur et répond `isolated` sans effet (mesuré 2026-10-12 : port 9223, onglets odoo/x.com de l'utilisateur). Pour un vrai bac à sable : `chrome.exe --remote-debugging-port=9222 --user-data-dir=%LOCALAPPDATA%\McpBrowserProfiles\chrome` puis `browser_use target=9222`. **⚠️ `browser_use` n'est pas exposé dans toutes les sessions** (mesuré 2026-10-12 : appel refusé, « unavailable tool »). Ne pas se rabattre pour autant sur le navigateur réel de l'utilisateur (préférence exprimée : profil isolé, et l'app y écrit son magasin de sessions). **Parade qui marche** : piloter l'instance isolée **directement par CDP**, sans le pilote MCP — `fetch http://127.0.0.1:9222/json/list` → prendre `webSocketDebuggerUrl` de l'onglet visé → WebSocket → `Runtime.evaluate` (Bun fournit `WebSocket` et `Bun.file`). Mesuré 2026-10-12 : DOM lu, onglets cliqués, fichier posé sur un `input[type=file]` et parcours d'envoi observé de bout en bout. Deux pièges : `DOM.getDocument` a été refusé ⇒ construire un `File` dans la page puis `dispatchEvent(new Event('change',{bubbles:true}))` ; et `DOM.setFileInputFiles` est inutile si l'on passe par cette voie.
- **Jamais de `window.confirm` dans du code piloté par navigateur** : le dialogue natif survit au rechargement, à `about:blank`, à `Entrée` et à `Échap`, et aucun outil disponible ne le ferme (`handle_dialog` n'est pas exposé) ⇒ onglet définitivement bloqué. Confirmation en ligne (deux clics) à la place. Vaut pour tout test e2e.
- Fork opencode : dispatch Actions en 422 « Actions has been disabled for this repository » **malgré** `actions/permissions` à `enabled: true` et un workflow `active` ⇒ restriction anti-abus GitHub sur les forks (« scale of GitHub Actions usage »), levée uniquement par le bouton « I understand my workflows, go ahead and re-enable them » de l'onglet Actions, aucun endpoint API ne la débloque, et il faut être connecté en maintainer ⇒ `browser_use target=Brave confirmKill=true` puis clic (fait le 2026-10-11 ; le run 38161487892 est alors passé vert de bout en bout, publication npm incluse).
- Tests du paquet principal : `cd packages/opencode && bun test --timeout 30000 <chemins>` — le `--timeout` est **obligatoire**, sinon échecs fantômes à 5 s ; typecheck `bun run typecheck` (`tsgo --noEmit`, jamais `tsc`). Garde rapide : tâche `perf-guard`.
- Recherche de fichiers : **jamais `Get-ChildItem -Recurse` depuis la racine** — mesuré 2026-10-12, expiration à 60 s puis 180 s (`node_modules` et artefacts de build dominent) ⇒ `glob` (indexé, millisecondes) ou chemin explicite. Face cachée du même incident : **l'expiration d'un shell tue ses enfants**, donc un serveur lancé par `Start-Process` depuis ce shell meurt avec lui ⇒ un « défaut » observé juste après peut n'être que l'outillage (cas vécu : fausse alerte de reconnexion SSE en P5, deux processus de test emportés).
- `.opencode/tasks.json` (définitions de tâches locales) est **gitignoré** ⇒ ne jamais le mettre dans un commit ; l'éditer directement ou via l'outil `tasks`.
- Après chaque vague d'implémentation : relancer **tous** les tests que les items voisins ont écrits, pas seulement la suite ciblée. Un correctif peut être annulé par un autre sans qu'aucune suite ciblée ne le voie (cas v2.4.0 : H1 a rendu actif un défaut dormant de H4, visible seulement dans `step-git-spawn.test.ts`).
- Tests du paquet `webui` : depuis `packages/webui`, `bun run test` (vitest + jsdom — Bun ne peut pas exécuter de JSX ici : `jsx: preserve` de Vite contre `react-jsx` de Bun) ⇒ le glob `src/*.test.ts` **rate** `src/*.test.tsx` : lister `src/**/*.test.{ts,tsx}` avant toute refonte de composants (mesuré 2026-10-13 : 11 tests cassés, non vus). Tâche `webui-dev` = serveur Vite port 5180, proxy vers le serveur 4096.
- Commande de tâche (`tasks`) : un chemin entre guillemets y casse pwsh (« Jeton inattendu ») ⇒ forme `cmd /d /c bun run dev`. `#force` enveloppe la commande dans `Invoke-Expression`, où le multi-lignes casse (« Accolade fermante manquante ») ⇒ découper en commandes simples.
- Interface webui : la cible est `docs/web-ui/CIBLE.md` — un écran, cinq zones ; le tiroir droit n'existe que sur une permission en attente ; le bruit de protocole (`step-start`/`step-finish`, sans aucun contenu) ne s'affiche pas (`isVisiblePart`, `view-model.ts`).
- Un composant peut **exister sans être monté** : mesuré 2026-10-14, `FolderPicker` (252 lignes, helpers purs dans `folders.ts`, doc de conception complète) n'avait **aucun** site d'appel et **aucune** règle CSS `.folder-*` — écrit, documenté, jamais relié, donc invisible ⇒ avant de conclure « ça n'existe pas », grep l'usage **et** le CSS : le composant existe peut-être déjà, il n'est simplement branché nulle part (`picker.tsx`).
- Un chiffre pris dans une **référence d'écran n'est pas une mesure** : « sept dossiers se lisent d'un coup d'œil » justifiait de se passer d'un champ de recherche — le chiffre venait de la capture, et ce serveur en connaît **26** ⇒ la référence donne la FORME, jamais les DONNÉES : mesurer le jeu réel avant de dimensionner un contrôle sur ce qu'on croit y voir.
- Comparer deux chemins de fichier **par leur texte est faux** : `GET /project` rend le même dossier tantôt `C:/Users/jeanl`, tantôt `C:\Users\jeanl` — mesuré 2026-10-14, la liste affichait **deux fois** la même entrée et « choisir » était un tirage au sort ; la même cause laissait le dossier courant **jamais** marqué ⇒ normaliser avant de comparer (séparateurs unifiés, casse abaissée, séparateur final retiré — `pathKey`, `folders.ts`), et garder le chemin **original** pour ce qu'on rend au serveur.
- Réglages webui — **liste de choix dès que l'ensemble des valeurs est connu du serveur**, jamais un champ de texte. Routes mesurées 2026-10-13 : modèles = `GET /config/providers` (**531 ko, 49 ms**, 7 fournisseurs, 696 modèles) et **pas** `GET /provider` (**6,7 Mo, 1 198 ms** — c'est lui qui gelait la feuille) ni `/api/model` (491 ko, 1 733 ms) ; agents = `GET /agent` filtré sur `mode === "primary" && hidden !== true` (le schéma exige un primaire) ; interpréteurs = `GET /pty/shells` (**353 o**, 4 shells, **absent du SDK** ⇒ `fetch` direct + `/pty` dans le proxy Vite, sinon Vite rend `index.html` en `200` et la liste reste vide sans erreur). ⚠ `/config/providers` rend **7 champs `key`/`apiKey` en clair** et `/api/model` en rend **580** : projeter aussitôt en `{value,label}`, ne jamais garder la charge brute dans un signal. Valeur d'un shell = son **nom** (`pwsh`), pas son chemin (`Shell.preferred` → `resolve` fait `which(nom)`).
- Section `Providers` de la webui : **grille cherchable puis détail** (relation 1 → n) — `providers.tsx` (`ProviderGrid`/`ProviderDetail`/`ProvidersSection`), schéma dans `settings.ts` (`providerSummary`, `catalogSummaries`, `providerModelChoices`, `scopeKey`/`scopedValues`, valeurs préfixées `id:clé` relues par `providerValuesFor(id)`). `ProviderBlock` a quitté `settings-sheet.tsx`.
- `GET /config/providers` forme exacte : `providers` = **tableau** (7), `models` = **carte** indexée par identifiant de fournisseur (122 pour `orcarouter`) ⇒ le détail s'affiche sans second appel. Écrire un fournisseur = **deux magasins** : clé par `PUT /auth/{id}` (ou `POST /auth/{id}/keys`), `baseURL` par la config (`provider.<id>.options.baseURL` dans `/global/config`) ⇒ écrire depuis l'écran exige **les deux** : la page le fait par `saveConfig` (`client.global.config.update({ config: patch })` — corps **imbriqué**) avec `providerPatch`/`modelPatch`/`discoverPatch`/`blacklistPatch` (`settings.ts`), plus `PUT /auth/{id}` pour la clé. **Aucun `DELETE` sur `/config` ni `/global/config`** (seulement `GET`/`PATCH`) ⇒ un fournisseur ajouté **n'est pas retirable par l'API** : l'écran le dit avant le clic. Un fournisseur créé n'apparaît pas dans `/config/providers` avant rechargement du serveur ⇒ la grille fusionne la config (`mergeDeclared`), sinon l'écran dirait « créé » puis ne montrerait rien. `discover` s'exécute au **chargement** des fournisseurs (`provider.ts:1570`), pas à la requête. **Ce que l'écran montre doit partir** : le brouillon de déclaration initialise le paquet npm (`newProviderDraft`) — mesuré sur l'instance isolée, un fournisseur créé sans lui est déclaré et sans adaptateur, donc inutilisable.
- Instance isolée, pour vérifier une **écriture** sans toucher à la configuration réelle : serveur `bun --conditions=browser src/index.ts serve --port 4097` lancé avec `XDG_{CONFIG,DATA,STATE,CACHE}_HOME` et `OPENCODE_TEST_HOME` sur un dossier temporaire (`core/src/global.ts:12-16` — le nom d'appli `opencodev2` s'ajoute à `xdgConfig`), puis `bun x vite --port 5181` dans `packages/webui` avec `OPENCODE_SERVER_PORT=4097` (le proxy lit cette variable, `vite.config.ts:8`). `Start-Process` exige le **chemin absolu** de `bun.exe` (`…\npm\node_modules\bun\bin\bun.exe`) : `Get-Command bun` rend un `.ps1`, refusé (« n'est pas une application Win32 valide »). **Pas** de modèle par défaut **par fournisseur** (`Config.model` est global) ⇒ le contrôle dit « Default for new sessions » et nomme sa portée.
- webui — le contrôle de choix est `picker.tsx` (`Picker`), cherchable, **jamais un `<select>` natif** : ses `<option>` arrivant après la valeur posée retombent sur la première (`domValue: ""`), et jsdom ne rejoue pas cette course ⇒ un test « monte puis vérifie » passe sur le code fautif : viser le mécanisme (simuler la sélection perdue, puis changer les options) et faire trancher le navigateur.
- Échelle typographique webui (lot 17) : quatre jetons de **taille** — `--fs-title` 16, `--fs-base` 14, `--fs-note` 13, `--fs-meta` 12 — plus `--fs-display` (1.5rem, le seul niveau au-dessus du contenu) ; trois d'**interlignage** : `--lh-tight` 1.25, `--lh-normal` 1.5, `--lh-prose` 1.6, le `1` restant **nu** pour les glyphes. Icônes du rail : **16 px, une seule valeur**. ⇒ Toute taille nouvelle passe par un jeton : l'échelle existait et était documentée, le résultat portait quand même 9 tailles et 8 interlignages — **le nombre de valeurs distinctes est ce qui se vérifie, pas l'intention du fichier** (compter : `rg -o 'font-size:\s*[^;]+' | Group-Object`).
- Un jeton CSS **référencé mais non défini** n'émet **ni erreur ni avertissement** : `var(--x)` fait **hériter** la règle, donc la taille est celle du parent, que personne n'a choisie pour elle — et elle paraît plausible à l'œil. Mesuré 2026-10-15 : `--fs-label` utilisé 2×, jamais défini ; `--font-mono` utilisé 3× alors que le jeton est `--mono` (avec liste de repli, donc « ça marchait »). ⇒ Inventorier les jetons **utilisés** contre ceux **définis**, jamais l'un des deux seuls.
- Un panneau de réglages ne range pas une **action de premier plan** : changer le dossier de travail reste au pied du rail, la complétion l'y accompagne (`GET /project`, 962 o).
- Copie d'interface webui : **en anglais** depuis 2026-10-13 (**tout** `packages/webui/src/*`, `app.tsx` et `settings*.ts(x)` inclus) ⇒ toute chaîne affichée nouvelle s'écrit en anglais et les nombres suivent la langue (`$1.20`, `$0.005`, `1.2k`, `13.9k`, `1.5 MB`, `0 B`) ; commentaires, intitulés de test et `test(...)`/`describe(...)` restent en français (prose de dev) : seule la copie affichée a changé.
- Vite lancé par `Start-Process` depuis `bun run dev` : tuer le parent `bun` **ne tue pas** l'enfant `node …/vite.js`, qui garde le port ⇒ arrêter le processus `vite` lui-même (relevé par `Get-CimInstance Win32_Process`, filtré sur le chemin du paquet), pas seulement le `bun` lancé (mesuré 2026-10-13 : port 5180 encore ouvert après l'arrêt du parent).
- Sonde CDP : **borner chaque appel** (`Promise.race` avec un délai) et journaliser étape par étape ⇒ un appel qui ne revient pas devient un `TIMEOUT` lisible au lieu d'un script muet. Mesuré 2026-10-13 : trois sondes ont expiré sans rien afficher (seul le `console.log` final existait) ; la même mesure avec délais bornés est passée du premier coup. **Fermer TOUS les onglets d'une instance Chrome isolée la ferme** (`/json/close`) ⇒ relancer `chrome.exe --remote-debugging-port=9222 --user-data-dir=…`, ou réutiliser un onglet via `/json/list` au lieu d'en créer un par mesure.
- `GET /provider` du serveur rend **6,7 Mo** (228 fournisseurs, 8 775 modèles) et `GET /agent` 1,27 Mo : ne jamais les charger pour afficher un compteur — mesuré 2026-10-13, c'est ce qui gelait la feuille de configuration de la webui.
- Le fil webui se met à jour **en place** : `/event` porte `message.part.updated` (SyncEvent publié sur ProjectBus, `sync/index.ts:350`) **et** `message.part.delta` ; `/global/event` n'en porte **aucun** (autre enveloppe, sans `type` au premier niveau) ⇒ `reduceThread` applique l'événement, le rechargement REST ne subsiste que pour un message encore inconnu de la page.
- Forme de `message.part.updated` **relevée sur le fil** : `properties` porte la partie **aplatie** + `messageID`/`sessionID`, et non `{sessionID, part, time}` comme l'annonce le schéma (`message-v2.ts:692`) ⇒ lire `properties.part` ne rend rien, et cela ne se voit pas.
- `edit.state.metadata.filediff = {file, patch, additions, deletions}` (603 mesures) est la **seule** source des ±lignes d'une écriture — `PatchPart` ne porte que `hash` et `files[]` ⇒ ne pas chercher le comptage de lignes dans le patch.
- `bash.state.output` est la sortie **complète** (`metadata.output` n'en est qu'un aperçu : 589 o contre 804 mesurés) ; tailles mesurées sur 2 410 sorties : médiane 4 lignes, p90 46, p99 191, max 1 349 ⇒ borner l'affichage à 12 lignes puis « show N more lines ».
- Le fil se lit par **étape**, pas par message (`groupTurns`/`groupSteps`, `view-model.ts`) : ~6 étapes par réponse mesuré. `step-start`/`step-finish` ne s'affichent jamais eux-mêmes, mais `step-finish.cost`/`tokens` alimentent la ligne d'étape ; `patch`, `compaction` et `retry` sont visibles (ils étaient filtrés) — `snapshot` et `step-start` restent invisibles.
- **Toute route consommée par la webui doit figurer dans `API_PREFIXES` de `packages/webui/vite.config.ts`** : sinon le proxy Vite rend `index.html` avec un **200**, le SDK croit recevoir du JSON, échoue à le parser, et le `catch` avale l'erreur — l'écran reste **vide sans aucun message**. Piège refermé 5 fois (`/command`, `/plugin`, `/pty`, `/provider/auth`, `/question`) ⇒ après avoir branché une route, la sonder **par le proxy** (`Invoke-WebRequest http://127.0.0.1:5181/<route>`) et vérifier le `content-type`, jamais seulement le status. Invisible aux tests : jsdom n'a pas de proxy.
- `question.asked` est la **seule** écriture du fil (l'agent est bloqué dessus) ; la réponse est **positionnelle** — `{ answers: string[][] }`, un tableau de libellés par question, dans l'ordre. `question.replied`/`question.rejected` retirent sur `requestID` (pas `id`).
- `edit` : un `oldString` **non vide** dont les deux extrémités sont **éloignées** dans le fichier peut matcher **tout l'intervalle** et supprimer ce qui est entre ⇒ ancrer sur un bloc **court et contigu** (une seule règle, un seul bloc), et vérifier **après** par nombre de lignes **et** grep. Mesuré 2026-10-13 : 51 lignes de `styles.css` perdues (`.boundary` + tout le bloc `.question`) en voulant insérer les règles de copie ; réparé par `git checkout -- <fichier>` puisque la révision commitée les contenait.
- Grep de vérification : `-SimpleMatch` **et** `[regex]::Escape` ensemble cherchent le backslash littéral ⇒ **tout rend 0** et on croit le fichier cassé alors qu'il est sain (mesuré : `.boundary`, `.question-option`, `.patch-files` tous à 0 après une restauration réussie) ⇒ utiliser l'un **ou** l'autre, jamais les deux.
- Vérifier un comportement qui exige une **activation utilisateur** (presse-papiers, plein écran) : `.click()` en JS **n'en donne pas** ⇒ `navigator.clipboard.writeText` refuse et l'UI affiche son échec alors que le code est bon (faux négatif mesuré 2026-10-13). Clic **fiable** = CDP `Input.dispatchMouseEvent` (`mousePressed` puis `mouseReleased`, aux coordonnées du `getBoundingClientRect`) ⇒ « copied », `secure:true`. Corollaire de conception : un bouton dont l'échec est **silencieux** rend ce faux négatif indétectable — afficher l'échec est ce qui a permis de le diagnostiquer.
- Sonde CDP d'un état **interactif** — deux faux négatifs mesurés 2026-10-13, tous deux de la sonde et non du code ⇒ (1) survoler un élément **hors viewport** ne touche rien : `getBoundingClientRect().y` valait **-70553** sur un fil long ⇒ `scrollIntoView({block:'center'})` **puis** mesurer, jamais l'inverse ; (2) une sonde qui **bascule** (déplier/replier) doit être **idempotente** ou repartir d'un rechargement, sinon un run précédent laisse l'état ouvert et le clic suivant **referme** (`liCount` 0) ; (3) une page **gardée ouverte** ne reprend pas les derniers changements — HMR incomplet — et la mesure accuse alors le code à tort : mesuré 2026-10-14, un libellé et la rotation d'un chevron restaient à l'ancien état après deux éditions pourtant bien écrites sur disque ⇒ **vérifier la source avant d'accuser la page**, et relancer le Chrome isolé (le rechargement CDP tue l'attachement, cf. ci-dessus) ; (4) **relire l'état applicatif APRÈS la DERNIÈRE sonde, pas après celle qui l'a modifié** : mesuré 2026-10-14, un dossier de travail restauré puis « confirmé » a été rechangé par une sonde ultérieure, et la restauration affirmée ne valait plus — l'hygiène d'état se constate en fin de lot.
- Le clic par **coordonnées** CDP (`Input.dispatchMouseEvent`) rate sa cible quand l'élément a bougé : `.click()` en JS sur le même élément a fonctionné là où deux clics aux coordonnées n'ont rien fait (mesuré 2026-10-14 sur une ligne de rail). Réservé à ce qui exige une **vraie** activation utilisateur (presse-papiers, plein écran) ⇒ pour sélectionner ou ouvrir, `.click()` d'abord.
- `GET /file/content` résout `path` **sous la racine du projet** et rien d'autre — mesuré 2026-10-14 : `path=AGENTS.md&directory=<projet>/packages/opencode` rend 7 291 o, `path=<chemin absolu>` rend une chaîne **vide**, un fichier **hors** projet rend un **500**. Or les injections d'instructions portent des chemins **absolus** (dont `~/.config/opencodev2/AGENTS.md`, hors projet par nature) ⇒ `relativeTo(path, worktree)` décide, et l'écran dit « not readable from here » au lieu d'une boîte vide. Piège de sonde : `EscapeDataString` encode `/` en `%2F` et le chemin ne se résout plus ⇒ un « contenu vide » accuse la sonde avant la route.
- `GET /path` rend **deux** bases distinctes : `directory` = dossier d'instance (`packages/opencode`) et `worktree` = racine du projet ⇒ pour résoudre un chemin du dépôt, la base est `worktree` (tous les fichiers du projet ne sont pas sous l'instance).
- SDK : `client.find.files(...)` (et **non** `find.file`) et `client.file.read(...)`. `GET /command` = **1,95 Mo** (tableau `{name, description, source, template, hints}`), `GET /find/file` = tableau de **chaînes** (chemins relatifs) ⇒ projeter aussitôt, lire à la demande.
- Pile de dev webui isolée (4097 `devdb-serve` + 5181 `webui-dev-5181`) : elle **meurt avec le shell** qui l'a lancée (`Start-Process`), et l'onglet affiche alors « Ce site est inaccessible » avec un rail **vide** — ce qui ressemble à un plantage du code ⇒ sonder `/json/list` puis la santé des **deux** ports **avant** de suspecter le code. Relance : `Start-Process -FilePath cmd -ArgumentList '/d','/c','bun x vite --port 5181'` (`Start-Process` refuse le shim `.ps1` de `bun`).
- Barres de défilement webui : **une seule règle globale** (`*::-webkit-scrollbar`), jamais une liste de sélecteurs — énuméré, le style laisse chaque nouveau conteneur défilant en barre native (gouttière **15 px**, claire, à flèches ; mesuré sur `.tj-main`). Et **un seul mécanisme** : `scrollbar-width`/`scrollbar-color` **désactivent** `::-webkit-scrollbar` dans Chromium dès qu'ils valent autre chose que `auto` ⇒ repli standard sous `@supports not selector(::-webkit-scrollbar)`, jamais en parallèle (mesure d'un style de barre = `getBoundingClientRect().width - clientWidth`, la gouttière).
- Implémenter une fonctionnalité sur le harnais ⇒ suivre la skill dédiée : webui `opencode-webui-feature` (cible écrite → TS pur testé → preuve CDP pile isolée → lot `PROGRESS.md` → commit `feat(webui)`) · native `opencode-fork-feature` · plugin `opencode-plugin-feature`.
- Vérifier une interface : **mesurer la composition, pas seulement les éléments**. Mesuré 2026-10-14 — un audit qui relevait largeur, hauteur et rôle de **chaque** élément du rail n'a pas vu ses deux défauts les plus visibles (quatre retraits gauches différents : 8, 10, 24, 32 ; et un pied cassé en deux lignes, dont un bouton orphelin lu comme une légende). L'œil lit l'**alignement** et le **groupement**, qu'aucune mesure par élément ne rend ⇒ relever les **valeurs distinctes** des bords gauches d'une colonne, la ligne occupée par chaque groupe, et mettre la capture côte à côte avec la référence — « est-ce que ça existe ? » ne répond pas à « est-ce que ça tient ? ».
- Un bouton qui agit et dont l'effet ne se voit pas est **pire** qu'un bouton mort : mesuré 2026-10-14, le bouton `stats` basculait bien son état mais `detailsWidth` ne donnait une largeur au tiroir que sur une permission en attente ⇒ le panneau se rendait dans une colonne à 0 px. ⇒ Devant « ce bouton ne fait rien », mesurer **l'effet** (ici la largeur rendue), pas seulement l'état : la cause est souvent en amont du contrôle.
- Une **instance Vite de longue durée peut servir un module périmé** — et c'est le **serveur**, pas le navigateur. Mesuré 2026-10-15 : la feuille servie portait `.send { width: 30px; border-radius: 50% }`, la feuille **chargée** dans l'onglet gardait `28px/8px`, et le fichier portait **déjà** la nouvelle valeur (vérifié après coup : le bloc est identique au commit et sur disque — donc la révision périmée ne venait pas du disque). Écartés avec preuve : le fichier, un proxy (aucun ; un port mort échoue bien), le cache HTTP (`setCacheDisabled`), la spécificité (une seule règle), un service worker (aucun), `reload({ignoreCache})`, la navigation versionnée, `about:blank` puis retour, et un **processus de navigateur neuf**. Ce qui **guérit** : relancer le serveur Vite (une instance neuve sert la bonne règle du premier coup). Le mécanisme exact côté Vite (veilleur mort ou cache de transformation) n'est **pas** établi — ne pas l'affirmer. ⇒ Mesurer sur **pile relancée + onglet créé par `Target.createTarget`** (`/json/new` crée un onglet invisible à `/json/list`), et lire `document.styleSheets[].cssRules[].cssText` plutôt que la seule valeur calculée — recette `verifier-une-modification-webui-sur-une-pile-neu`.
- Le harnais a **deux compositeurs** (`home-composer` pour l'accueil, `composer-inner` pour une session) au balisage dupliqué : une mesure sur l'accueil ne voit jamais celui de session et réciproquement. Mesuré 2026-10-15, une correction appliquée au mauvais a été déclarée faite alors que l'écran ne changeait pas ⇒ avant de corriger un composant du fil, **compter ses sites d'appel** (`rg -n 'class="<classe>"'`), et viser celui que la mesure montre réellement.
- Orchestrateur unique (2026-11-20) : agent `~/.config/opencodev2/agents/orchestrator.md` — workflow obligatoire en 8 étapes (lire les registres → définir → récolter → trancher dans `docs/DECISIONS.md` → spécialiser → déléguer → vérifier → clore). Entrée `/deliver <besoin>` (`.opencode/command/deliver.md`) ; `specs/agentic-coding-workflow.md` reste la référence du pipeline P0 → P9, sans agent qui le porte. Les règles de fond restent `~/.config/opencodev2/AGENTS.md` ; `swarm` reste le chemin lourd réservé aux missions ≥ 3 lots réellement indépendants.
- Flux SSE de la webui : `EventSource` ne rappelle **jamais** `onerror` quand la socket reste ouverte sans rien livrer (proxy Vite qui tient la connexion après un redémarrage du serveur, TCP à demi fermé) ⇒ mesuré 2026-10-15 sur la pile isolée 4097/5181 : serveur tué, journal figé sur ses 6 lignes, **zéro** erreur console, aucun `server.connected` de retour — la lecture seule ne suffit pas, il faut une garde. Remède : `events.ts` rend `{ stop, watchdog }` et `app.tsx` appelle `watchdog(Date.now())` au battement de 10 s du sondage de santé ; le verdict est pur (`streamSilent`, `stream-sync.ts`) et se mesure contre le battement serveur de 10 s (`server/routes/instance/httpapi/handlers/event.ts:30`) ⇒ silence > 30 s avec état « connecté » = flux remplacé + reconnexion comptée, ce qui déclenche la relecture du fil et de `GET /session/status`.
- Free tier Zen : la porte est **côté serveur** et fermée au fork. Mesuré 2026-10-15 : fournisseur `opencode` → `https://opencode.ai/inference/v1`, modèles gratuits `deepseek-v4.1-flash-free` / `deepseek-v4-flash-free` (coût 0) ; `Authorization: Bearer public` — la voie que le fork emprunte **sans credential**, `provider.ts:175-190` posant `apiKey: "public"` quand `auth.json` n'a aucune entrée `opencode` — rend **403 `FreeTierError`** (« OpenCode's free tier can only be used from within OpenCode ») pour **toutes** les variantes d'en-tête testées (`opencode/2.4.5`, `opencode/local`, `opencode/latest`, sans UA, `x-opencode-session` au format `ses_` conforme, session UUID, session vide) ⇒ ne pas chercher à débloquer le gratuit par les en-têtes : la recette des issues #49433 (User-Agent semver + session `ses_`) est morte, et ce 403 est le chemin **normal** du fork, pas une panne locale. Contre-épreuve A/B mesurée le 2026-10-15 : le client **officiel** (`%APPDATA%\npm\opencode.exe`, 1.18.58) lancé sur des XDG isolés — config vierge, `auth.json` absent — rend **exactement le même message** sur `opencode/deepseek-v4.1-flash-free` ⇒ la porte est **côté compte**, pas côté client : aucun réglage du fork (version, en-têtes, config) ne la franchit, et le seul levier restant est un credential Zen (`opencodev2 auth login`). Piège de cette contre-épreuve : le client officiel **refuse** la config globale du fork — `~/.config/opencode/opencode.json` y porte la clé `jev`, inconnue de l'amont, et il sort sur « Configuration is invalid … Unrecognized key: jev » (EXIT=1) avant tout appel réseau ⇒ isoler par `XDG_{CONFIG,DATA,STATE,CACHE}_HOME` + `OPENCODE_TEST_HOME` sur un dossier temporaire, sinon le run ne teste rien. Le canal qui répond est `opencode-go` (`https://opencode.ai/inference/go/v1`, clé `opencode-go` du coffre → 200 réel sur `deepseek-v4-flash`) ; les identifiants `*-free` y rendent 400 « Model is unavailable » (ils n'appartiennent qu'à `opencode`). La condition d'accès par modèle (`allowAnonymous`, qui décide si une clé est exigée — `packages/console/app/src/routes/zen/util/handler.ts:567-570`, `:693`) **n'est pas dans le dépôt** : le catalogue zen est assemblé à l'exécution depuis des ressources déployées (`Resource.ZEN_MODELS22..30`, `packages/console/core/src/model.ts:98-108`) et la chaîne `FreeTierError` elle-même en est absente ⇒ ne pas chercher le gate dans le code local, et ne pas conclure du seul 403 anonyme que le modèle est inaccessible à un compte Zen (voie non mesurée faute de credential `opencode` dans le coffre).
- Client officiel **v2** (mesuré 2026-10-15) : paquet npm `@opencode/cli` (2.0.29), binaire `node_modules\@opencode\cli\bin\opencode.exe` (203 Mo) posé via des **shims** `opencode`/`opencode.cmd`/`opencode.ps1` (il n'y a plus d'`opencode.exe` à la racine du préfixe npm) ; installer par `npm install -g --allow-scripts=@opencode/cli @opencode/cli` — le `postinstall` sélectionne le binaire natif et npm le **bloque par défaut**, et npm refuse d'écraser des shims résiduels (`EEXIST` sur `opencode`, `opencode.cmd`, `opencode.ps1`) qu'il faut **écarter par renommage** d'abord. Ce client lit le dossier **`opencode`**, pas `opencodev2` — `opencode debug paths` le confirme (`config=~/.config/opencode`, `data=~/.local/share/opencode`), et `opencode debug agents|config` sert à vérifier ce qu'il découvre. Il **refuse la clé `jev`** de la config du fork (`Unrecognized key: jev`, sortie immédiate) : la retirer, sauvegarde à l'appui.
- **Blocage mesuré de la v2 officielle** : avec la configuration complète, `opencode models --standalone` rend `ServiceUnavailableError: Location plugins did not finish activating` (0 modèle), alors qu'une config minimale (`$schema` + `provider`) rend **203-204 modèles en exit 0**. Isolé par variantes : ni la base v1, ni le dossier de données, ni le dossier `plugin/`, ni la clé `plugin`, ni les greffons de projet, ni la clé `provider` ne sont la cause ; chaque groupe de clés — (model/small_model/mcp/attachment), (agent/tasks/lsp), (instructions/permission/compaction/experimental) — **passe seul**, chaque **paire passe**, l'**union des trois échoue**, et retirer une clé isolée (`agent`, `lsp`, `mcp`) ne suffit pas ⇒ effet de **combinaison** (délai d'activation dépassé), pas une clé fautive. Ne pas chercher « la clé coupable » : il n'y en a pas.
- Sauvegardes de binaire : `%APPDATA%\npm\opencodev2.exe.bak.*` en compte **15** (~3,4 Go, mesuré le 2026-10-15) et **leur nom ne dit pas ce qu'elles contiennent** — `…bak.2.4.4-20261011-183327` rend **2.4.2**, `…bak.2.3.70-20261010-175019` rend **2.3.69** : deux conventions de nommage coexistent (une sauvegarde nommée d'après l'ancienne version, les plus anciennes d'après la nouvelle) ⇒ avant tout retour arrière, lancer `--version` sur **une copie portant l'extension `.exe`** (exécuter directement un nom en `.bak.…` fait bloquer la commande — mesuré : lot tué au délai de 180 s, sans erreur), jamais se fier au nom.
- Ligne de base des tests du paquet `opencode` au 2026-10-15 — échecs **antérieurs** à toute modification, établis par A/B (`git checkout <commit> -- <fichier>` puis relance) : `test/provider/provider.test.ts` → 2 échecs (`plugin config providers persist after instance dispose`, `plugin config enabled and disabled providers are honored`) ; `test/plugin/auth-override.test.ts` → 1 échec (`user plugin overrides built-in github-copilot auth`) ⇒ ne pas les imputer à une modification en cours, et rejouer l'A/B avant de conclure à une régression. Paquet `core`, même méthode (suite complète : **403 pass / 2 fail**) : `test/project.test.ts` → 1 échec (`ProjectV2.resolve > returns global for non-git directory`) et `test/effect/cross-spawn-spawner.test.ts` → 1 échec (`captures stdout via .all when no stderr`) — reproduits à l'identique avec le greffon `core/src/plugin/provider/opencode.ts` remis à sa version parente.
- Le fournisseur `opencode` (Zen) **n'avait aucune méthode d'authentification** : `ProviderAuth.methods()` ne remplit sa carte que depuis les hooks `auth` des greffons (`provider/auth.ts:117-131`) et aucun n'en déclarait pour lui ⇒ la CLI ne pouvait enregistrer aucun credential Zen. Corrigé par `packages/opencode/src/plugin/opencode.ts` (`auth.provider: "opencode"`, méthode `api`), enregistré dans `INTERNAL_PLUGINS` (`plugin/index.ts`) ; pour une méthode `api`, le CLI collecte la clé lui-même et écrit `{ type: "api", key }` sous l'identifiant du fournisseur (`cli/cmd/providers.ts:172-189`). Reste à déployer (rebuild) pour agir sur le binaire.
- Un credential d'auth **vide** ne vaut pas authentification : `provider.ts:180` exige une clé ou un jeton **non vide** (`auth.key !== ""` / `auth.access !== ""`), sinon le chargeur `opencode` retombait sur la clé anonyme `public` et n'envoyait aucun en-tête `Authorization`. Le catalogue, lui, garde son contrat : sans credential le fournisseur reste listé avec ses seuls modèles gratuits, et un catalogue **vide ferait disparaître le fournisseur** (`provider.ts:1644`, `delete providers[providerID]`) — donc ne jamais vider `input.models`. Preuve sur les artefacts (A/B mesuré le 2026-10-15, même `auth.json` isolé portant `{"opencode":{"type":"api","key":""}}`, route `/config/providers`) : le binaire **2.4.5** expose **84** modèles pour `opencode` (le credential vide passait pour une authentification) contre **10** — les seuls gratuits — pour **2.4.6** ⇒ ce compteur est la preuve de non-régression du correctif.
- Clé Zen : format `oc_sk_…` (**51** caractères) ; le console ne montre qu'une forme **masquée** (`oc_sk_0a2dfb7414c3…`) et la création ne l'affiche **qu'une fois** (« Copy this key now. It won't be shown again. ») ⇒ une clé n'est jamais relisible, il faut en créer une — page `https://opencode.ai/console/account` (section « Personal API keys », boutons `Revoke`/`Add API key`), dialogue de création = nom + expiration + permissions (boutons `Cancel`/`Create`). Rangée au coffre sous `zen-opencode-key` et dans `auth.json` (`opencode`, `type: api`).
- Une clé Zen **valide ne franchit pas la porte du gratuit**, mesuré le 2026-10-15 avec une clé créée dans le console et vérifiée **200 sur `/inference/go/v1`** : `opencode/deepseek-v4.1-flash-free` → **403 `FreeTierError`** (identique à l'anonyme), `deepseek-v4-flash` et `gpt-5.4` → **403 « Model access is disabled »**, `claude-haiku-4-5`/`grok-4.7`/`muse-spark-1.3`/`gpt-5.4-nano` → **402 « Insufficient account funds »** ⇒ le refus n'est **pas** un problème de credential : porte d'identité de client pour les gratuits, absence de fonds/droits pour les payants. Aucun modèle `opencode` n'est donc utilisable sur cet espace ; le canal qui répond reste `opencode-go`. A/B sur le binaire déployé : credential absent ou vide → **10** modèles exposés pour `opencode`, clé valide → **84** (le chargeur lit bien le credential).
- Console opencode.ai — deux pièges de pilotage mesurés le 2026-10-15 : un filtre de bouton approximatif (`/add/i`, `/create|add/i`) attrape **« Add credits »** et ouvre le dialogue de paiement (aucun débit car le libellé de confirmation ne correspondait pas), et un `document.querySelectorAll('input')` sur toute la page remplit le champ **« Your name » du compte** au lieu du champ du dialogue ⇒ viser le **libellé exact** (`"add api key"`), poser une **liste noire** (`credit|pay|billing|delete|revoke`), et **borner les sélecteurs au dialogue** (`[role="dialog"]`).
- Preuve de bout en bout d'un modèle réellement servi (2026-10-15) : `opencodev2 run -m opencode-go/deepseek-v4.1-flash "Reponds uniquement OK"` → **exit 0**, réponse `OK` ; à lancer en **HOME isolé** (`XDG_{CONFIG,DATA,STATE,CACHE}_HOME` + `OPENCODE_TEST_HOME` sur un dossier temporaire, avec `auth.json` recopié dans `<data>\opencodev2\`) — c'est ce qui le fait rendre au lieu de rester suspendu. Piège d'identifiant : `opencode-go` **expose** `deepseek-v4.1-flash` et non `deepseek-v4-flash` (`Model not found` + suggestion), alors que l'endpoint nu `/inference/go/v1/chat/completions` accepte `deepseek-v4-flash` ⇒ un identifiant validé par un appel HTTP direct **n'est pas** un identifiant de modèle du fork : prendre le nom au catalogue du fournisseur. Les deux voies divergent **sans credential**, et chacune est optimale pour son mécanisme : la v2 peut exprimer « fournisseur listé, aucun modèle offert » (`enabled: false` — `catalog.ts:281-317`, et `provider.available()` ne filtre que `provider.enabled`, `:253-256`) ; la v1 ne le peut pas — son type `Model` n'a pas d'`enabled` et un catalogue vide **supprime** le fournisseur (`provider.ts:1644`) ⇒ elle garde les modèles gratuits **tant qu'aucun credential n'est présent** (sans eux, un catalogue vide supprimerait le fournisseur, donc la saisie de clé) et les **écarte dès qu'un credential existe** — depuis 2.4.7, parce qu'un modèle qui ne peut jamais répondre ne doit pas être proposé.
- 🔴 **DEUX canaux gratuits distincts, à ne jamais confondre** (mesuré le 2026-10-15) : `opencode/*-free` (Console, endpoint `/inference/v1`) est **fermé** — 403 `FreeTierError` pour tout client non attesté, clé valide comprise ; `opencode-go/*-free` (endpoint `/inference/go/v1`) est **ouvert** et répond — `opencodev2 run -m opencode-go/longcat-2.5-preview-free` et `…/cat-jam-free` rendent **exit 0** et une réponse, avec la clé `opencode-go` ordinaire, et le catalogue du binaire les expose (`opencode-go` : 31 modèles dont 3 `free` — `longcat-2.5-preview-free`, `cat-jam-free`, `step-5-preview-free`, ce dernier rendant 429 « Endpoint is unavailable » par intermittence). La doc de `console/go` nomme ces trois-là sur `go/v1`, tandis que celle de `console/models` annonce le Console utilisable « with OpenCode **or another coding agent** » ⇒ **répondre « non » au nom de `opencode/*-free` sans avoir interrogé `opencode-go` est l'erreur à ne pas refaire** : à la question « puis-je utiliser un modèle gratuit ? », tester `go/v1` d'abord. La voie de l'**identité de compte** est fermée elle aussi, mesuré le 2026-10-15 : `POST https://opencode.ai/auth/device/code` avec le `client_id: "opencode-cli"` du fork rend **200 mais du HTML** (la page du Console — le repli SPA, donc vérifier le **corps**, pas le statut) et `/v2/auth/device/code` rend **404** ; par ailleurs `account.json` n'est qu'un magasin de credentials par fournisseur (8 entrées, `{type, key}` ou `{type, refresh, access}`), qu'aucun chemin d'inférence ne consomme — seuls `share`, `config` et `experimental` le lisent, et le greffon v2 ne s'en sert que comme signal `enabled.via === "account"`. ⇒ tout a été tenté : clé valide, anonyme, client officiel 1.18.58 non authentifié, sept variantes d'en-têtes, compte lié. La porte se franchit sur le serveur, pas ici ; le seul repli gratuit réellement servi est `opencode-go/*-free`. Et ce que le client officiel a de plus **n'est pas copiable** : ce binaire (`%APPDATA%\npm\opencode.exe`, 170 Mo) **est reconnu** par le serveur — il reçoit `429 free_tier_limit`, « Free usage exceeded, subscribe to Go », avec un rendez-vous de réessai remis à 00:00 UTC — tandis que la **même clé**, les **mêmes en-têtes relevés à la capture** (`user-agent: opencode/1.18.58 ai-sdk/provider-utils/4.0.23 runtime/bun/1.3.14`, `x-opencode-client`, `x-opencode-project`, `x-opencode-request`, `x-opencode-session`), le **même corps en flux** et les routes `/inference/v1` comme `/zen/v1` rendent tous **403 FreeTierError** — mesuré à clé constante sur 5 routes, 5 variantes d'en-têtes et 4 formes de corps, sous Node **et** sous Bun ⇒ le discriminant n'est dans **aucun contenu HTTP copiable** : il est sous la couche application (empreinte de transport, ou liaison à la distribution officielle), donc hors de portée d'un réglage du fork. Le fork, lui, n'envoie **aucun** de ces quatre en-têtes (0 occurrence dans ses sources). Contre-épreuve sur une **troisième** pile TLS : `curl.exe` (Schannel), mêmes en-têtes, même corps, même clé → **403 FreeTierError** également (Node/undici et Bun déjà mesurés) ⇒ trois moteurs indépendants échouent là où le binaire officiel passe, ce qui exclut l'empreinte fortuite d'un moteur et confirme que le discriminant est **sous** la couche application. Piège écarté au passage : les 80 occurrences de `attest` dans ce binaire sont la vérification de signatures **npm/TUF** (`createVerifier`, `TUFError`, « has attestations with keyid »), **pas** un mécanisme d'identité — ne pas y chercher la porte. Deux faits opérationnels mesurés le 2026-10-15 : ce client **accepte la configuration du fork** dès qu'on en retire la seule clé `jev` (les 14 autres conservées, démarrage effectif — `Unrecognized key: jev` n'est donc pas un obstacle de fond, et isoler par `XDG_*` + `auth.json` recopié suffit à le prouver) ; et il ne **rend pas** d'erreur sur un quota gratuit épuisé, il **programme une nouvelle tentative** à l'échéance donnée par le serveur (`delay=30165000` ms ≈ 8,4 h, remise à 00:00 UTC) ⇒ un `run` sur un modèle gratuit apparaît **suspendu** au lieu d'échouer : le tuer ou attendre l'échéance, et ne pas conclure à un blocage.
- Coexistence fork / client officiel v2 (mesuré 2026-10-16) : la v2 **ne démarre pas** si `~/.config/opencode/plugin/` contient les greffons v1 `.mjs` (`ServiceUnavailableError: Location plugins did not finish activating`, 0 modèle) — or ces fichiers sont **référencés par le fork** (`~/.config/opencodev2/opencode.jsonc:1117/1124/1131`) ⇒ ne pas les supprimer ni les déplacer, et **une jonction ne suffit pas** (le scanner la suit et retrouve les fichiers). Solution retenue : un dossier dédié `~/.config/opencode-v2/` (config du fork **moins `plugin`**, jonctions vers `skills` et `agents`, aucun `plugin/`) et le lanceur `%APPDATA%\npm\opencode-v2.cmd` qui pose `XDG_CONFIG_HOME` dessus. Vérifié : `opencode-v2 models --standalone` → **719 modèles dont 29 `opencode-go`**. **Non résolu** : `opencode-v2 run --standalone` reste **suspendu** — le client lance `serve --stdio --port 0` et n'en revient pas — y compris sans `mcp` ni `lsp` ; la cause n'est pas établie, ne pas la chercher dans une clé de configuration isolée. Précision mesurée le 2026-10-16 : le serveur enfant que `run` lance **fonctionne** — `serve --stdio --port 0` lancé seul affiche aussitôt `{"url":"http://127.0.0.1:<port>"}` sur sa sortie standard et reste vivant (comportement normal), tandis que `serve --port 4201` annonce `server listening on http://127.0.0.1:4201` en moins de 8 s ⇒ le blocage est **côté client `run`**, pas côté serveur ni dans la configuration ; le TUI (`opencode-v2` sans argument) et le mode serveur ne sont donc pas concernés. Piège de sonde au passage : en mode stdio la mise en écoute s'annonce par `{"url":…}`, **pas** par le mot « listening » — chercher « listening » rend un faux négatif. Ce que la v2 **ignore silencieusement** de la configuration du fork (relevé de son journal le 2026-10-16, 2 196 avertissements `kind=unsupported`, action « omitted unsupported legacy setting ») : **2 100** sur les modèles de `provider.command-code` (réglages `.reasoning` hérités), plus `experimental.openTelemetry`, `experimental.batch_tool` et `compaction.prune` (32 occurrences chacun) ⇒ les overrides de modèles d'un client ne suivent pas vers l'autre ; et `failed to sync GitHub Copilot models: 401` (14 occurrences) — credential Copilot expiré, fournisseur de toute façon désactivé. Ne pas « uniformiser » ces deux comportements : les aligner sur la voie v1 masquerait le fournisseur, les aligner sur la v2 changerait un contrat que deux tests de `provider.test.ts` tiennent.
- Client officiel v2 — état au 2026-10-17 : version installée **2.0.32** (mise à jour depuis 2.0.29 via `npm install -g --allow-scripts=@opencode/cli @opencode/cli@latest`, après avoir **écarté par renommage** les shims `opencode`/`opencode.cmd`/`opencode.ps1` que npm refuse d'écraser — `EEXIST`), `opencode-v2 models --standalone` rend **exit 0 / 720 modèles** et `opencode-v2 auth list` laisse voir « **OpenCode Go — API key — stored** », mais `opencode-v2 run --standalone` reste **muet** (0 octet, aucun message) : le journal montre qu'il s'arrête après la réconciliation des greffons (12) et le contrôle de version, sans jamais atteindre l'appel au modèle. Un 0 modèle avec `ServiceUnavailableError: Location plugins did not finish activating` juste après une mise à jour est un **accident de course** (deux processus v2 concurrents), pas une régression — réexécuter avant de conclure.
- Catalogue du client officiel v2 (mesuré 2026-10-17) : `models.opencode.ai` et `models.dev` servent **le même catalogue** (5 619 Ko identiques, `200` en ~1,7 s chacun — le premier est un miroir du second) et l'`ENOTFOUND models.opencode.ai` du journal v2 est **transitoire** ⇒ ne pas partir en chasse au DNS là-dessus. Piège de sonde : `Resolve-DnsName -QuickTimeout` déclare « Défaillance du serveur DNS » sur les **deux** noms alors que les téléchargements HTTP aboutissent — un faux négatif qui m'a fait croire à une panne DNS.
- `jev-1.13` / `jev-1.13-free` **ne sont pas des modèles de conversation** et n'ont rien à faire dans le catalogue : endpoint `/inference/v1/systemone` (jamais `chat/completions`), payload `{ state, questions }`, réponse typée `{answers:{…:{noul|choice|score}}}` — c'est le service de décision Jev, que le fork appelle déjà par son outil. Mesuré le 2026-10-15 avec la clé `opencode` : `jev-1.13-free` → **200** et une réponse typée (gratuit, utilisable), `jev-1.13` → **402** sur `/systemone` comme sur `/chat/completions` (reconnu, compte sans fonds) ⇒ **trois** canaux gratuits distincts : `opencode/*-free` fermé, `opencode-go/*-free` ouvert, `jev-1.13-free` ouvert sur `/systemone` mais dans son format typé.
- Le catalogue distant (`https://models.dev/api.json`) et le cache local `~/.cache/opencodev2/models.json` sont **identiques** — mesuré le 2026-10-15, 0 écart sur `opencode` (123) comme sur `opencode-go` (38) ⇒ « ajouter des modèles au catalogue » n'a pas de sens en soi ; ce qui manque à l'interface, ce sont les entrées que le catalogue marque **`deprecated`** (7 sur `opencode-go`, 39 sur `opencode`, et ce sont exactement celles qui portent un champ `status`), retirées volontairement (`provider.ts:1636` `delete provider.models[modelID]`, `:1261`, et les trois sélecteurs `dialog-model`/`dialog-vision-model`/`dialog-decision-model` filtrant `status !== "deprecated"`) ⇒ avant de conclure qu'un modèle est perdu, confronter la page officielle **et** le statut du catalogue, jamais l'une des deux seules.
- TUI — un prompt en file doit **rester rendu avec son badge `QUEUED`** : `renderInTranscript` le masquait du fil (l'invite annonce pourtant « enter queue ») et rendait le libellé QUEUED inatteignable (code mort) ⇒ le badge se décide par le statut, jamais en retirant la visibilité. Le badge `STEER` se décide par le seul `/metadata.steer`, jamais par le scan de l'ancre : celui-ci doit ignorer les messages internes au run (compaction, notification de fond) et les steers déjà servis, comme `PromptQueue.pendingUserID` — sinon un steer perd son badge dès que le tour de l'ancre s'est fermé pendant que le run continue (`pending-turn.ts`).
- TUI — `inspect_batch` se lit **sur une seule ligne repliée** (`inspect_batch · N actions ▸`), dépliée au **clic** sur l'en-tête, repliée au second clic ; l'état est **local au composant** (deux blocs du même fil se replient indépendamment) et rien ne se déplie tout seul pendant un batch ⇒ le lecteur décide. Chevron et clic n'existent que s'il y a quelque chose à révéler (au moins une ligne, ou une note) : pas de contrôle mort (`inspect-batch-tree.tsx`, `docs/inspect-batch-ui.md`).
- Vérifier **visuellement la TUI** : aucun outil ne capture son écran (le lecteur du terminal MCP est **delta** — un second `terminal_read` rend 0 ligne sans nouveau flux — et ne garde pas la trame) ⇒ `bun packages/opencode/script/tui-shot.ts --session <id> [--db <chemin>] [--cwd <dir>] [--click "<texte>" …]` lance la TUI dans un **PTY** (bun-pty), rejoue son flux ANSI dans un émulateur minimal et imprime des **trames texte** ; `--click` envoie un vrai clic souris SGR (la TUI active 1000/1002/1006), donc `--click x --click x` montre replié → déplié → replié. Compter **~15-20 s** avant la première peinture — une trame plus tôt est vide et ce n'est pas un échec. Piège de données : `bun dev` ouvre la base du **channel dev** (`opencode-dev.db`), donc `--session` sur une session réelle rend « Session not found » si la base n'est pas la sienne ⇒ `OPENCODE_DB=<chemin>` sur une **copie** (`VACUUM INTO`, jamais la vraie). Pour une session courte qui **finit** sur le bloc à voir : `opencodev2 export <id>` (binaire déployé, sa base, lecture seule), tronquer le JSON juste après le part voulu, puis `bun run --conditions=browser ./src/index.ts import <fichier>` avec `OPENCODE_DB` sur la base de test.
- `run` — l'affichage d'une exécution batch vit dans `packages/opencode/src/cli/cmd/run/` : la **commande est bornée** à sa première ligne + `· +N lines` (jamais de troncature de caractères — couper un chemin masque la cible au lieu du volume), et le **statut n'est écrit qu'en échec** (`✗ exit N · durée`, ton d'erreur) puisque le code de sortie n'existe pas quand l'en-tête est écrit. `TOOL_RULES.bash.view.final` doit donc rester `true` : à `false`, la ligne de statut existe dans le code et n'atteint jamais l'écran, et `exit 1` s'affiche exactement comme un succès (mesuré 2026-10-16, `state.status` restant `completed`). Le code de sortie se lit dans `metadata.exit` par un seul accesseur (`toolExitCode`), partagé par le texte (`scrollBashFinal`) et la couleur (`entryFailed`) pour qu'ils ne puissent pas se contredire (`docs/run-scrollback-ui.md`). La même borne s'applique au printer **non-TTY** (`runBash`, mode par défaut de `run` sans `--interactive`) ; le verdict `✗ exit N`, lui, n'existe que dans le scrollback de `--interactive` — ne pas le chercher ailleurs.
- Base de tests `run` (mesuré 2026-10-16, A/B au HEAD) : `test/cli/run/run-process.test.ts` échoue **3 fois sur 4** sur cette machine — le sous-processus `bun run src/index.ts run` ne rend jamais la main et le harnais synthétise `exit -1` après ~31 s ⇒ ne pas l'imputer à une modification, et ne pas chercher la preuve de bout en bout du `run` par cette voie : s'appuyer sur le rendu réel (`RunScrollbackStream` + `createTestRenderer`).
- TUI — opacité du fil : **deux crans dérivés du thème**, `theme.textLow` = le `text` du thème à demi opacité (alpha quantifié 128/255), calculé dans `resolveTheme` (`context/theme.tsx`) ⇒ **loud** = la prose de l'agent **et la commande bash** ; **low** = tout ce que l'agent rapporte (sortie bash et d'outil, contenu écrit ou patché, contexte de diff, en-tête de lot). Un gris figé ne suivrait pas les thèmes : garder la teinte, faire varier l'alpha. `generateSyntax`/`generateSubtleSyntax`/`selectedForeground` prennent `ResolvedThemeBase` (forme **sans** le cran) — y repasser un `Theme` fait échouer le typecheck de `run/theme.ts` (`docs/tui-transcript-opacity.md`).
- TUI — bash : la commande est bornée à sa première ligne + `· +N lines` et la sortie à **5** lignes (`Shell`, `routes/session/index.tsx`), **un même clic** déplie les deux (jamais de troncature de caractères : couper un chemin masque la cible au lieu du volume). L'en-tête de lot se lit `Explore · N read · M grep · K glob` (`util/inspect-batch-tree.ts` — `inspect_batch` n'accepte que read/grep/glob, les types inconnus sont comptés `invalid`). Les instructions injectées **reviennent dans le fil** sous le message utilisateur : `core · instructions · N sources`, spinner tant que la session est occupée, sources derrière le clic (`util/instructions-injection.ts` — la part est synthétique et ignorée, seules les sources déclarées sont montrées). Un tour de **compaction** n'en reçoit jamais : son prompt est rejoué dans un message **neuf** après le résumé, donc ce message-là reste sans sources tout en étant le dernier ⇒ l'exclure de l'état `injecting`, sinon la ligne tourne pendant la compaction **et** le tour suivant (mesuré 2026-10-20 : message utilisateur dont l'unique part est `compaction`). La ligne d'attente de compaction s'arrête au **résumé terminé** (`time.completed`), pas à sa création : sur la même session, le message du résumé apparaît 5 s après la part et se termine **59 s** plus tard (`util/compaction-row.ts`).
- Base de tests TUI (mesuré 2026-10-16, A/B au HEAD) : `test/cli/tui/plugin-loader.test.ts` échoue sur cette machine au HEAD aussi (chargement de plugin, sans rapport avec un changement d'affichage) ⇒ ne pas l'imputer à une modification.
- Retry de session (mesuré 2026-10-16) : `retryable()` réessaie aussi les statuts **408/425/429** (sans exiger le drapeau du SDK) et les motifs de **transport** (`fetch failed`, `socket hang up`, `ECONNRESET`, `stream closed`, `timed out`…) — ces erreurs coupaient la session ; un `AbortError` demandé par l'utilisateur n'est **jamais** réessayé. Plafond explicite `RETRY_MAX_ATTEMPTS = 10` (`RETRYABLE_STATUS`, `TRANSIENT_MESSAGE_PATTERNS`, `src/session/retry.ts`) : sans lui, un `retry-after` serveur de plusieurs heures retenait la session indéfiniment. Deux limites à connaître : le délai **serveur** n'est pas plafonné (un quota annoncé à 8 h attend 8 h, puis l'erreur est rendue après le plafond), et la reprise reste interdite dès qu'un contenu a été facturé (`Effect.retry({ while: () => !ctx.streamed })`, `processor.ts:1058` — rouvrir le flux re-facturerait le préfixe).

## Publication npm — le faux `.exe` et le veilleur (mesuré 2026-10-17)

### L'erreur « not a valid application for this OS platform »

Symptôme : `opencodev2` lancé dans un terminal PowerShell rendait

```
ResourceUnavailable: C:\Users\jeanl\AppData\Roaming\npm\opencodev2.ps1:14
  & "$basedir/node_modules/@lux-tech/opencode-ai/bin/opencode.exe" …
Le programme « opencode.exe » n'a pas pu s'exécuter … The specified executable is not a
valid application for this OS platform.
```

Mesures, dans cet ordre :

| mesure | valeur |
|---|---|
| `node_modules/@lux-tech/opencode-ai/bin/opencode.exe` | **346 octets**, magie `ec` (« echo … ») = le placeholder, pas un binaire |
| `@lux-tech/opencode-ai-windows-x64` installé | **non** |
| `npm config get ignore-scripts` | `false` |
| paquet de plateforme sur le registre | **publié** (`2.4.3`, `os: win32`, `cpu: x64`, 338 Mo décompressés) |

Conclusion : le paquet méta publie un **script shell nommé `.exe`** que `postinstall.mjs` doit
remplacer. Or **Bun n'exécute pas les scripts d'une dépendance non approuvée**
(`bun pm untrusted` / `bun pm trust`), pnpm non plus par défaut, et `--ignore-scripts` les supprime.
Quand ça arrive, Windows refuse le fichier avant même que son message ne s'affiche : l'utilisateur
reçoit une erreur d'OS au lieu du remède.

Correction : le point d'entrée est un **lanceur Node** (`script/opencodev2.mjs`, copié en
`bin/opencodev2.mjs`, `bin: { opencodev2: "./bin/opencodev2.mjs" }`). Il rejoue la résolution si le
binaire manque, exécute le vrai binaire sinon, et dit quoi faire (`bun pm trust …`, ou
`node node_modules/@lux-tech/opencode-ai/postinstall.mjs`) s'il ne peut pas.

Vérifié : npm génère bien `probe`, `probe.cmd`, `probe.ps1` pour un `bin` en `.mjs`, et
`probe.cmd a b` rend « probe ok a,b ».

### Ce qui a manqué pour publier, et ce qui rend le correctif suffisant (2.4.10, mesuré 2026-10-18)

Trois obstacles, tous indépendants du code du fork :

| constat | mesure |
|---|---|
| jeton npm de `~/.npmrc` | **401** à `whoami`. Corrigé en y recopiant `npm-lux-tech-publish-token` (coffre) : `whoami` → `lux-tech` |
| jetons GitHub du coffre | `github-menoxz-release-token` et `github-menoxz-workflow-token` = **401** ; `gh` est authentifié (compte `menoxz`, keyring, scope `workflow`) ⇒ dispatcher par `gh` |
| `origin/dev` | **255 commits** de retard sur `dev` ; la CI construit le ref **poussé** ⇒ un dispatch sans push republie l'ancien code |

Ce dernier point explique le registre : `gh run list -w release-fork` rend un dernier run vert sur
`headSha = 328dc107f` (= 2.4.3), alors que `package.json` était déjà à 2.4.7 → **le registre était
figé sur 2.4.3** parce que rien n'avait été poussé, pas parce que la publication échouait.

**Un publish local ne remplace pas la CI.** Le build local (`--single`) n'écrit qu'**une**
plateforme, or la méta doit lister les **12** (`optionalDependencies`), et `postinstall.mjs` rejoue
la résolution par `npm install <plateforme>@<version>` : une méta à 1 plateforme fait **échouer**
l'installation sur les autres OS, en remplaçant un `latest` qui marche.

**Le lanceur est ce qui rend le correctif suffisant : npm lui-même ne lance plus les scripts
d'installation.** Mesuré sur l'installation propre du 2.4.10 :

```
npm warn install-scripts 1 package had install scripts blocked because they are not covered
by allowScripts: @lux-tech/opencode-ai@2.4.10 (postinstall: node ./postinstall.mjs)
```

`bin/` ne contient alors que `opencodev2.mjs` — exactement le mode de défaillance d'origine. Le
premier appel répare (`opencodev2: binaire de plateforme absent, résolution…` puis `2.4.10`,
exit 0) et les appels suivants sont directs. Contrôle positif en préfixe propre : `added 2
packages`, trois shims (`opencodev2`, `.cmd`, `.ps1`), `bin/opencode.exe` = vrai PE (magie `MZ`).

Une même version peut désigner **deux binaires différents** : le build local 2.4.10 faisait 217,3 Mo,
celui de la CI 162 Mo (`--minify=false --splitting=false`, sans `--single`) — raison de plus pour ne
pas réutiliser un numéro déjà construit (2.4.8 et 2.4.9 sont restés des builds locaux).

### Le veilleur : `bun --watch` ne voit que son dossier courant

`bun --watch` avertit pour chaque module hors de son dossier de travail :

```
warn: File …\packages\llm\src\providers\openai.ts is not in the project directory and will not be watched
```

Lancé depuis `packages/opencode`, il ignore donc `packages/llm`, `packages/core`, `packages/sdk`.
Lancé depuis la racine du dépôt, il les couvre tous — et la CLI s'y résout (mesuré :
`bun packages/opencode/src/index.ts --version` → `local`).

**Piège mesuré** : rejouer les options de runtime de l'enfant avec un **autre dossier** casse la
résolution — avec `--conditions=browser` depuis la racine, `react` (importé statiquement par le TUI)
ne se résolvait plus et le serveur ne démarrait pas (`Cannot find package 'react' imported from
…/cli/cmd/tui/app.tsx`). L'enfant reprend donc l'invocation du parent telle quelle.

### Rechargement, mesuré

```
sans commande -> serve : /global/health 200, UI 200 a la racine (port 4099)
serve.ts touche         : le pid qui ecoute passe de 24628 a 38328, health repond toujours
--help                  : affiche les commandes (aucun serve force)
```

### Le défaut de commande : « aucun positional », pas « aucun jeton sans tiret » (mesuré 2026-10-17)

Le premier correctif (2.4.8) cherchait « un jeton qui ne commence pas par un tiret » pour décider
s'il fallait insérer `serve`. Le critère est faux : la **valeur** d'une option n'a pas de tiret non
plus ⇒ `opencodev2 --port 4099`, appel normal du serveur, retombait sur le TUI.

| invocation sur 2.4.8 | attendu | mesuré |
|---|---|---|
| (aucun argument) | serve | serve ✓ |
| `serve --port 4097` | serve | serve ✓ |
| `--port 4099` | serve | **TUI** ✗ |
| `--log-level ERROR --port 4098` | serve | **TUI** ✗ |

Correctif (2.4.9) : le discriminant est « **aucun positional** », avec l'**arité** des options du
serveur — `--port`/`--hostname`/`--mdns-domain`/`--cors`/`--log-level` consomment le jeton suivant,
`--mdns`/`--print-logs`/`--pure` non, `--clé=valeur` porte sa valeur dans le jeton. Décision extraite
en fonction **pure** (`packages/opencode/src/cli/default-command.ts`, `shouldDefaultToServe`) couverte
par 7 tests (`test/cli/default-command.test.ts`). Reconnaître une option **inconnue** ferait au
contraire insérer `serve` devant le TUI (`-s ses_…`, `--model …`) ⇒ la réponse est « non » par défaut.

Relevé de la décision (2.4.9) :

| invocation | décision | pourquoi |
|---|---|---|
| aucun argument, `serve --port 4097` | serve | défaut |
| `--port 4099`, `--port=4099`, `--print-logs --port 4098` | serve | aucune option ne désigne de commande |
| `--mdns`, `--log-level INFO --pure` | serve | options booléennes ou à valeur du serveur |
| `./packages`, `monprojet`, `C:\jeanluc` | non | positional = dossier de projet (TUI) |
| `serve`, `models` | non | un nom de commande garde son sens |
| `-s ses_…`, `--model x`, `--continue` | non | options propres au TUI |
| `-h`, `--help`, `-v`, `--version` | non | l'aide et la version restent intactes |

Preuve de la décision sur le binaire déployé (sonde bornée : `Start-Process -WindowStyle Hidden`
+ redirection des deux flux + `taskkill /T /F`) — le serveur écrit `listening on http://…` sur
**stdout**, le TUI `Ask anything`, l'aide `Commands:` sur **stderr**.

## Base en avance sur le code : `session_message.seq` (mesuré 2026-10-18)

Symptôme : **toute** invite échoue en `500` — `UnknownError` côté client, `SQLiteError: NOT NULL
constraint failed: session_message.seq` côté serveur — **avant tout appel de modèle**, aussi bien par
l'API (`/session/{id}/prompt_async`, `/session/{id}/message`) que par `opencodev2 cli "…"`. Le message
utilisateur n'est même pas persisté (`messages = 0`), et le premier tour de soupçon (« le prompt ne
part pas ») est faux : c'est le stockage qui refuse.

Diagnostic — comparer le DDL réellement présent à celui du dépôt :

```
sqlite3 -readonly <données>/opencodev2/opencode.db "select sql from sqlite_master where name='session_message';"
git grep -n "session_v2" -- packages/opencode/src packages/opencode/migration   # vide dans ce dépôt
```

Cas mesuré : la base portait `session_message(seq integer NOT NULL, FK → session_v2)` — créée par le
DDL **d'exécution** d'une lignée plus récente (`CREATE TABLE IF NOT EXISTS`) — alors que le dépôt crée
`session_message` **sans** `seq`, FK → `session`. Le code insère une ligne sans `seq` ⇒ contrainte
violée. Indices de chronologie utiles : les dernières écritures « forme dépôt » (table `message`) et
« forme récente » (`session_message.seq`) datent de la veille ⇒ la base a été écrite après la dernière
mise à jour du code, et `v2.4.10` a exactement le même schéma (ce n'est donc jamais la version
déployée qui a cassé, mais la base qui a avancé).

Réparation — réversible, aucune ligne perdue :

1. **Prouver sur une copie** (jamais la vraie base) :
   `sqlite3 -readonly <base> "VACUUM INTO '<temp>/opencodev2/opencode.db';"` (≈ 44 s pour 2,9 Go), puis
   copier `auth.json`, `account.json`, `.migrate-state` et lancer avec `XDG_DATA_HOME` pointant sur ce
   dossier isolé.
2. Recréer la table dans la forme du dépôt, l'ancienne gardée en `session_message_newer_backup` :

```sql
PRAGMA busy_timeout=15000;
PRAGMA foreign_keys=OFF;
BEGIN;
DROP INDEX IF EXISTS `session_message_session_seq_idx`;
DROP INDEX IF EXISTS `session_message_session_type_seq_idx`;
DROP INDEX IF EXISTS `session_message_session_time_created_id_idx`;
DROP INDEX IF EXISTS `session_message_time_created_idx`;
ALTER TABLE `session_message` RENAME TO `session_message_newer_backup`;
CREATE TABLE `session_message` (          -- DDL de migration/20260427172553_slow_nightmare
	`id` text PRIMARY KEY,
	`session_id` text NOT NULL,
	`type` text NOT NULL,
	`time_created` integer NOT NULL,
	`time_updated` integer NOT NULL,
	`data` text NOT NULL,
	CONSTRAINT `fk_session_message_session_id_session_id_fk` FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON DELETE CASCADE
);
INSERT INTO `session_message` (`id`,`session_id`,`type`,`time_created`,`time_updated`,`data`)
  SELECT `id`,`session_id`,`type`,`time_created`,`time_updated`,`data` FROM `session_message_newer_backup`;
CREATE INDEX `session_message_session_idx` ON `session_message` (`session_id`);
CREATE INDEX `session_message_session_type_idx` ON `session_message` (`session_id`,`type`);
CREATE INDEX `session_message_time_created_idx` ON `session_message` (`time_created`);
COMMIT;
```

Les index de la forme récente portent les noms de colonnes `seq` : `ALTER TABLE … DROP COLUMN seq`
échouerait sur eux, d'où la recréation complète plutôt que la suppression de colonne.

3. Contrôles : même `count(*)` avant/après (53 962 dans le cas mesuré), `PRAGMA integrity_check` = `ok`,
   `pragma_table_info('session_message')` **sans** `seq`. Preuve de bon fonctionnement : après
   réparation, l'invite **atteint le fournisseur** et la base **gagne** des lignes (`model-switched`,
   `agent-switched`) au lieu de refuser.
4. Les 552 lignes orphelines préexistantes (session absente de `session`) restent : SQLite ne valide pas
   les lignes déjà présentes, seules les insertions sont contrôlées.
5. Ce qui reste hors de la base : les échecs fournisseurs du moment — `opencode-go/*-free` (clé
   expirée), `orcarouter/*-free` (le prompt système du fork dépasse le plafond du palier gratuit),
   `opencode.ai` (DNS `ENOTFOUND`), `nvidia/*` (`Unsupported parameter(s): promptCacheKey`). Un échec de
   tour n'est donc plus un indice de stockage dès qu'un de ces messages apparaît.

---

## `session_message` : index et lookups « current » — mesuré 2026-10-18

- Base réelle (4,04 Go, 53 976 `session_message`, session la plus chargée : 1 309 assistants,
  charge utile moyenne 16,7 Ko/ligne) : `projectors-next.ts` lisait **toutes** les lignes du type
  puis choisissait en JS → 109 ms par événement projeté.
- Deux index ajoutés (migration `20261018122748_session-message-read-indexes`, ~4,1 Mo chacun) :
  `session_message(session_id,type,id)` et `session_message(session_id,time_created,id)`. Sans `id`
  dans la clé, SQLite triait toute la session par B-tree temporaire (`USE TEMP B-TREE FOR ORDER BY`).
- Mesure sur copie de la base (fichiers `.db`/`-wal`/`-shm` copiés) : `getCurrentAssistant`
  109 → 47,7 ms (le cas où **aucun** assistant n'est ouvert parcourt la session, le cas vivant
  s'arrête à la première ligne), `getCurrentCompaction` 3,16 → 0,24 ms, page `messages`
  (`time_created DESC, id DESC`) 44,2 → 3,2 ms ; plans `SEARCH … USING INDEX` sans B-tree.
- Index d'expression `json_extract(data,'$.time.completed')` : 44,7 → 0,10 ms sur le pire cas, mais
  +1,313 ms par écriture contre 0,048 ms sans (×28, `updateAssistant` sur chaque fin de texte/tool)
  → **refusé** ; l'index partiel équivalent n'est pas retenu par SQLite (prédicat `IS NULL` non reconnu).
- Équivalence ancien/nouveau vérifiée sur les trois lookups ; `type='shell'` : 0 ligne en base,
  vérifiée sur ligne synthétique.

---

## Fragments de prompt du core — langue imposée, fins de ligne mixtes — mesuré 2026-10-18

- `packages/opencode/src/session/prompt/**/*.txt` = les instructions du core, **embarquées dans le
  binaire** ⇒ toute édition exige un rebuild et un redéploiement (skill `fork-build`).
- Consigne utilisateur : **aucune instruction en français dans ces fichiers**. Anglais, notation
  dense — clés `GOAL`/`WORKFLOW`/`PRINCIPLES`, règles `X ⇒ Y`, négation `¬`, énumération `·`, aucune
  prose, aucune politesse, aucune justification. Mesure : 28 099 → 17 201 o sur les 14 fragments
  (-39 %) ; `core.txt` 6 142 → 4 312 o (plafond de `src/session/prompt-budget.test.ts` : 6 400 o).
- Contrôle d'absence de français, qui vaut preuve :
  `rg "[àâäéèêëîïôöùûüçÀÂÉÈÊËÎÏÔÖÙÛÜÇ]" packages/opencode/src/session/prompt` ⇒ **0**. Les glyphes
  `⇒ ¬ · ≤ ≥ ∧ ∨ →` sont de la notation, ¬du français.
- ⚠️ **Fins de ligne mixtes dans ce dossier** : blob **CRLF** pour `core.txt` et
  `task-specific/{architecture,bug-fix,code-review,debug,general,refactor,research}.txt` ; blob **LF**
  pour `build-switch`, `max-steps`, `plan`, `plan-mode`, `task-specific/{feature,test}.txt`. L'outil
  d'édition écrit en LF ⇒ un fichier à blob CRLF produit un diff de fichier entier (mesuré : 418
  lignes au lieu de 62). Lire `git ls-files --eol packages/opencode/src/session/prompt` **avant**
  d'éditer, puis reconvertir les fichiers à blob CRLF (Latin-1, `\n` → `\r\n`).
- Deux tests épinglent ce contenu : `src/prompt-composer/composer.test.ts` (chaque
  `task-specific/*.txt` > 50 o et contenant `<task-instruction`) et `test/session/system.test.ts`
  (« core policy » : ancres de formulation à re-baseliner dans le même commit que toute réécriture —
  c'est le signal de revue prévu par le fichier).
- Échecs **préexistants** prouvés par A/B (famille `Jev skill selection`, `test/session/system.test.ts`) :
  « a trivial prompt selects no skill once Jev is reachable » et « a relevant prompt keeps only the
  skills Jev affirms » échouent identiquement à `HEAD~1` ⇒ ne pas les imputer à une livraison.
- Piège d'outillage : les commandes contenant `Select-Object -First` sur une commande native sont
  refusées par un garde pré-vol (troncature d'un flux d'écriture) ⇒ capturer puis découper
  (`$out = <cmd>; $out | Select-Object -Last N`).

---

## En-têtes de bloc de la TUI : séparateur `:`, et les tests qui les épinglent — mesuré 2026-10-18

- Convention du fil : un en-tête de bloc sépare le **libellé** de son détail par `: ` — `✱ Explore: 2
  read 1 grep`, `core/instructions: 2 sources` (variante `: injecting`), `libellé: 12 lines · 340
  chars` pour une sortie repliée. Trois sites seulement : `util/inspect-batch-tree.ts:109` (titre du
  lot, rendu par `component/inspect-batch-tree.tsx`), `util/instructions-injection.ts:27` et `:30`,
  `component/output-disclosure.tsx:81`.
- Ce qui **n'est pas** ce séparateur et ne se change pas avec lui : le `·` interne du résumé
  (`summarizeOutput`, `N lines · M chars`) et l'en-tête `Thought: titre`
  (`routes/session/index.tsx:2250`), qui portait déjà `:`.
- **Trois fichiers de test épinglent ces chaînes** ⇒ toute retouche du libellé les casse :
  `test/cli/tui/inspect-batch-tree.test.tsx:127` et `:143`, `test/cli/tui/instructions-injection.test.ts:51`,
  `:52`, `:61`, `test/cli/tui/output-disclosure.test.tsx:77` et `:85`. Les deux dernières sont des
  **assertions de trame** (`▶ output: 12 lines`) : c'est elles qui ont attrapé la régression, parce
  qu'elles lisent la sortie peinte et non la fonction.
- Lancer `bun test` depuis la **racine** du dépôt ne teste rien : la racine refuse le balayage
  (`Failed to scan non-existent root directory for tests: …\do-not-run-tests-from-root`), sans code de
  sortie distinctif et avec une sortie vide sous filtre. Toujours lancer depuis `packages/opencode`,
  et vérifier que la sortie contient bien une ligne `Ran N tests` avant de conclure.

---

## Publication 2.4.13 : ce que la voie canonique exige vraiment — mesuré 2026-10-18

- `release-fork.yml` n'a **qu'un** déclencheur : `workflow_dispatch`. Un push de branche ne publie
  rien. `release.yml` a `push: tags: ['v*']` ⇒ c'est **le tag** qui déclenche la release GitHub
  (matrice 3 plateformes).
- Le hook git `pre-push` fait échouer tout push tant que `packages/opencode/package.json` ne
  correspond pas à un tag : `script/sync-version.ts --check` compare au tag de HEAD, sinon au tag
  atteignable le plus proche (`git describe --tags --abbrev=0 --match "v*"`). Bumper la version sans
  poser le tag `v<version>` **bloque donc le push** — la manœuvre correcte est de poser le tag, pas de
  passer `--no-verify`.
- `gh` **ne résout pas** ces deux workflows : `gh run list --workflow=release-fork.yml` et
  `gh workflow run release-fork.yml` rendent `HTTP 404 … not found on the default branch`, et l'appel
  par identifiant numérique échoue pareil — alors que les six workflows de publication sont `active`.
  Le POST direct, lui, fonctionne :
  `gh api -X POST repos/menoxz/opencode/actions/workflows/<id>/dispatches -f ref=dev`.
- `gh run list` ne retrouve pas `release-fork` par son nom : le run s'appelle **« release-fork dev »**
  (`run-name: "release-fork ${{ github.ref_name }}"`) ⇒ filtrer par préfixe, sinon le run paraît absent.
- Mesure de bout en bout : `release` = `completed|success` et `release-fork` = `completed|success` ;
  méta `@lux-tech/opencode-ai@2.4.13` servie avec ses **12** dépendances de plateforme ; 12/12 endpoints
  de version présents ; release GitHub `v2.4.13` à **15 assets**. Le registre a mis ~4 min, et un
  passage intermédiaire a rendu **0/12** : la propagation n'est pas monotone ⇒ ne jamais conclure à
  l'échec sur un seul relevé.

## Réessai : un incident réseau se lit dans le texte, pas seulement dans le statut (mesuré 2026-10-19)

- `getaddrinfo ENOTFOUND opencode.ai` n'a **ni statut HTTP ni marque de retry** du SDK ; `retryable()`
  (`session/retry.ts`) sortait par `if (!isRetryable && !transient) return undefined` ⇒ la session
  s'arrêtait au premier échec DNS, sans aucune tentative.
- Le texte est la seule trace de ces incidents ⇒ `TRANSIENT_MESSAGE_PATTERNS` porte `enotfound`,
  `getaddrinfo`, `ehostunreach`, `enetunreach`, `econnaborted`, `esockettimedout`, et
  `isTransientMessage()` sert **aussi** dans la branche `APIError` (un SDK peut envelopper une sortie
  réseau avec `isRetryable: false`).
- Le plafond reste `RETRY_MAX_ATTEMPTS = 10` avec backoff 2 s ×2 plafonné à 30 s sans en-tête ⇒ un
  incident durable rend l'erreur au client, il ne retient pas la session pour toujours.
- Test : `packages/opencode/test/session/retry-transient.test.ts` (39 pass, 0 fail sur les deux
  fichiers retry).

## TUI : un `bootstrap` ne remplace plus le magasin des sessions (mesuré 2026-10-19)

- Ajouter une clé API appelle `instance.dispose()` puis `sync.bootstrap()` (`dialog-provider.tsx`) ;
  `bootstrap` écrivait `setStore("session", reconcile(sessions))` avec la **seule** page du dossier de
  lancement ⇒ les sessions des dossiers ajoutés disparaissaient, et leurs compteurs restaient à **0**
  jusqu'au redémarrage, car `loadedDirectories` les marquait encore comme lus.
- Deux corrections indissociables : `bootstrap` **fusionne** sa page avec le magasin existant
  (`mergeSessions` de `session-scope.ts`, dédoublonnage et tri par `id`) et **efface les marques**
  (`forgetReadFolders()`) avant de réhydrater. Le retrait d'un dossier reste le travail de
  `session.refresh()` seul.
- Les bootstraps concurrents (événement `server.instance.disposed`, appel explicite du dialogue,
  reconnexion du flux) passent par `createSingleFlight` (`session-scope.ts`) : une passe en vol n'est
  jamais **réutilisée** — un appelant qui arrive après un changement d'état reçoit une passe
  **suivante**, une seule et partagée par ceux qui ont fait la queue ⇒ ni écriture dans le désordre,
  ni résultat plus ancien que l'appelant.
- Test : `src/cli/cmd/tui/context/session-scope.test.ts` ; suite TUI entière 123 pass / 0 fail.

## `opencodev2` sans commande : TUI sur un serveur détaché, et ce que « hot reload » couvre (mesuré 2026-10-19)

- Chaîne du lancement : `src/index.ts:90` `resolveDefaultMode(args, isTTY)` → `local` devant un
  terminal, `serve` sinon ; `:92-100` `ensureServer(url)` puis `args.unshift("attach", url)`, les
  options d'écoute retirées de la ligne (`:96-98`, le CLI est en `strict()`).
- Décision **pure et testée** : `cli/default-command.ts:98-101` (aucun positional + TTY) ; le port
  vient de `localServerPort` (`:104-108`, repli `DevSource.DEFAULT_PORT`) ⇒ « aucun positional », et
  non « aucun jeton sans tiret », sinon `opencodev2 --port 4099` retombait sur la TUI (mesuré
  2026-10-17).
- **Indépendance** : `cli/cmd/tui/attach.ts:40-47` — si un serveur répond déjà (`/config`), rien n'est
  démarré et la TUI s'y rattache ; sinon `:55-60` engendre `serve --port <port>` en
  `detached: true, stdio: "ignore"`, `.unref()`, puis attend la réponse jusqu'à 15 s (`:62-71`) ⇒ le
  serveur ne meurt pas avec la TUI et une seconde invocation s'y rattache.
- **Hot reload** : `src/index.ts:119-129` re-exécute la même invocation sous `bun --watch` (garde
  `OPENCODE_WATCH`) en mode source (`Installation.isLocal()`) ⇒ le serveur se relance à chaque
  modification de ses sources ; côté client, la boucle SSE (`tui/context/sdk.tsx:74-108`) se
  reconnecte indéfiniment (backoff 1 s → 30 s). Un binaire installé, lui, ne surveille rien.
  `bun --watch` ne voit que son dossier courant ⇒ lancer depuis la racine du dépôt (`:112-114`).
- Sonde bornée : `bun run packages/opencode/src/index.ts --port 4199 --print-logs` (stdin non-TTY,
  dossier temporaire) → joignable en ~1,6 s, journal `opencodev2 server listening on
  http://127.0.0.1:4199`, `version=local`, `process_role=worker`, `MCP config watchers active` ;
  port libéré après arrêt.
- **Réserve (non prouvée mesurable)** : le chemin TTY (TUI peinte, rattachement à un serveur déjà
  lancé) n'est vérifiable que par lecture (`index.ts:92-100`, `attach.ts:40-47`), pas dans un shell
  sans terminal.
- **Redémarrage dur : corrigé** (2026-10-19). Un `bun --watch` qui relance le serveur n'émet pas
  `server.instance.disposed` ; le flux rouvert le signale désormais — `tui/context/sdk.tsx` incrémente
  un compteur `reconnects` **quand le flux avait déjà servi** (la première connexion ne compte pas) —
  et `sync.tsx` relit son état via `shouldRebootstrapOnReconnect` (`session-scope.ts`). Sans cela, la
  liste des sessions restait figée jusqu'à une action de rafraîchissement.

## Après un déploiement : faire tourner le TUI sur le nouveau binaire (mesuré 2026-10-19)

- Le TUI ne démarre un serveur que si **personne** ne répond sur le port : `attach.ts:40-47` rend la
  main dès qu'un serveur répond à `/config` ⇒ un ancien serveur encore vivant est **réutilisé** et le
  TUI tourne sur l'ancien code, sans aucun message. Le port par défaut est **4096**
  (`dev/source.ts:15`, résolu par `cli/default-command.ts:107`).
- Aucune surface de commande n'arrête ce serveur (rien dans `cli/cmd/serve.ts` ni `server/server.ts`)
  ⇒ on l'arrête par son **PID de port**, et le démon à part par `opencodev2 daemon stop` (SIGTERM,
  5 s de grâce, puis SIGKILL).
- Preuve du binaire qui sert réellement : le journal de démarrage
  `%USERPROFILE%\.local\share\opencodev2\log\<YYYY-MM-DDTHHMMSS>.log` porte
  `service=default version=<version>` — **un fichier par démarrage**, nommé par l'instant du
  démarrage ⇒ le plus récent dit la version en cours (mesuré : `version=2.4.13` alors que le binaire
  installé était déjà 2.4.14).
- **La bascule est automatique au lancement** (depuis `cli/server-restart.ts`). `ensureServer` lit la
  version servie : si elle diffère du binaire lancé, il arrête le processus qui **tient le port** et
  relance un serveur neuf. Périmètre de l'arrêt : le titulaire du port uniquement (jamais « tous les
  opencodev2 » — le démon et les autres serveurs de travail survivent), son image doit être la nôtre
  (un port tenu par un autre programme n'est jamais tué, et une image illisible ne vaut pas
  autorisation), jamais un serveur engendré par la session, et l'arrêt est gracieux (SIGTERM) avant
  d'être forcé. **Conséquence assumée** : les sessions hébergées par l'ancien serveur se terminent à
  ce moment-là — un redémarrage ne les transfère pas. Si la bascule échoue, l'écart est imprimé et le
  lancement continue sur l'ancien serveur.
- Recette manuelle, quand la bascule automatique n'est pas applicable : quitter le TUI (`Ctrl+C`) →
  `opencodev2 daemon stop` → arrêter le détenteur du port 4096 → relancer `opencodev2`. La tâche
  `stop-old-server` fait les deux arrêts et vérifie que le port est libre. **Arrêter le serveur qui
  héberge la session en cours la termine** : ne jamais le faire depuis cette session sans l'accord de
  l'utilisateur.
- **Le client atteste la version du serveur** (depuis `server-version.ts`) : `ensureServer` lit
  `GET /global/health` (`handlers/global.ts:83` rend `{ healthy, version }`) et imprime l'écart avant
  de lancer l'interface ; le pied de la barre latérale affiche la version du serveur à côté de celle
  du binaire et signale `restart required`. Une lecture ratée vaut `unknown`, **jamais** « aligné ».
  Aucun processus n'est arrêté ni redémarré : le défaut est **rapporté**, l'ancien serveur reste
  maître de sa session — c'est le choix retenu (détection + ligne d'état).



- `AUTO_CONTINUE_INSTRUCTION` (`session/continuation.ts`) portait « If the objective is already fully
  satisfied, verify it and call complete_objective now » et était injecté **tel quel** à
  `session/prompt.ts:1932`, sans regarder l'état de l'objectif. Après une complétion, le rappel
  poussait donc à rappeler `complete_objective`, qui ne rendait qu'un « Objective already completed. »
  (`tool/goal-contract.ts:686`) : un tour brûlé, et un contresens avec la carte
  « This objective is achieved. Do not redo it. » produite à la compaction.
- Correctif : `autoContinueInstructionFor({ objectiveClosed })` remplace la **dernière** consigne du
  rappel (le reste est inchangé) ; `prompt.ts` lit `sessions.get(sessionID).goalState?.status ===
  "completed"` avant de l'armer. Test : `session/continuation.test.ts`.
- Reste un tour évitable mais structurel : un `complete_objective` appelé avec un finding encore
  `open` est refusé (`goal-contract.ts:624`) et doit être rappelé une fois — le contrat l'annonce
  déjà dans la description de l'outil.

## Ordre d'injection du prompt : instructions en tête, guidance volatile en queue (vérifié 2026-10-20)

- `session/prompt.ts:2349` pousse `[...instructions, env.stable, preloadedSkills, toolList]` dans le
  **segment système**, donc avant tout l'historique ; chaque fichier entre sous
  `Instructions from: <chemin>` (`session/instruction.ts:54`) et le bloc est recalculé à chaque step
  du tour.
- Le volatil (date, plan de travail, capsule de sécurité, MCP indisponible) est injecté **après**
  l'historique (`provider/transform.ts:346-351`) : un octet variable dans le segment système
  re-facturerait tout le préfixe mis en cache.
- Ces blocs de queue sont des messages de rôle `user` ouvrant sur `<system-reminder>`
  (`session/prompt-methodology.ts:5`), et sont exclus du calcul de l'ancre de cache
  (`transform.ts:352-357`, `367-370`).
- Conséquence de lecture : la position la plus récente du contexte est occupée par la guidance du
  harnais, pas par la question de l'utilisateur — une capsule qui contredit le message pèse donc
  autant que lui.

## Instructions : le mode par défaut tronque, discrets sont les fichiers trop longs (vérifié 2026-10-20)

- Défaut du code : `injectionInstructions: "summary"` (`session/context-rollout.ts:54`) avec
  `SUMMARY_CHAR_BUDGET = 4_000` caractères **par fichier** (`session/instruction.ts:50`) ; au-delà,
  les lignes restantes sont remplacées par « … truncated: N more lines omitted — read <chemin> ».
- Config locale : `instruction_injection.agents = "full"` (`~/.config/opencodev2/opencode.jsonc:1168`)
  ⇒ contenu intégral injecté (mesuré : 6 520 octets global + 18 138 octets projet). Si la clé
  disparaît, retour **silencieux** au mode `summary` et perte de ~78 % du fichier projet.
- Contrôle immédiat, sans instrument : la présence de `<summary>` et de « truncated: » dans le bloc
  injecté signale le mode `summary` ; leur absence, le mode `full`.
- Corollaire de diagnostic : avant d'accuser le modèle de ne pas suivre une règle, vérifier qu'elle
  est dans le bloc injecté — une règle tronquée n'est pas désobéie, elle est absente.

## Skill créée en cours de session : le reload ne l'indexe pas (mesuré 2026-10-20)

- Six `SKILL.md` écrits sous `.opencode/skills/fork-*/`, puis `service=skill count=196 revision=274
  reload` dans le log **après** les écritures : le compteur ne bouge pas et `skill_search` répond
  « 5 of 199 installed skills ».
- Test fonctionnel : `skill({ name: "fork-tests" })` → `Skill "fork-tests" not found`, alors que la
  liste des skills disponibles ne contient aucune des six.
- ⇒ Une skill créée en cours de session n'est **pas** chargeable par l'outil ; elle existe sur
  disque, elle sera indexée au démarrage suivant. Repli immédiat : lire le fichier
  `.opencode/skills/<nom>/SKILL.md` (le contenu est injecté comme texte, sans passer par le
  catalogue).

## Permission : l'ordre des clés décide (vérifié 2026-10-20)

- `evaluate()` résout par `findLast` sur la concaténation des rulesets (`packages/core/src/permission.ts:25`)
  ⇒ dans une carte `bash`, un motif spécifique ne gagne que s'il est écrit **après** `"*"`.
- Preuve sans redémarrage : script qui reconstruit le ruleset depuis `permission.bash` (ordre
  d'insertion conservé) et appelle le vrai `evaluate()` en important le `.ts` via `bun` — 9/9 cas
  conformes : `git push*`, `--force*`, `--amend*`, `rm -rf*`, `Remove-Item*-Recurse*` → `ask` ;
  `bun test`, `git status`, `git commit -m` → `allow`.
- Un serveur en cours ne relit pas la config : la garde est écrite et prouvée, elle s'arme au
  démarrage suivant. Prouver la **résolution** ne demande donc pas de redémarrage ; prouver
  l'**armement** si.

## Le contenu d'un binaire compilé ne se vérifie pas par scan de chaînes (mesuré 2026-10-20)

- Sur `dist\bin\opencode.exe` (218 Mo, build vert, smoke test passé), `rg -a -F` ne trouve **aucun**
  de ces témoins dont la présence est certaine dans les sources : `system-reminder`,
  `instruction_injection`, `OPENCODE_EXPERIMENTAL`. `skill_search` est trouvé 3 fois.
- ⇒ Le source embarqué n'est pas en clair (compressé/bytecode) : un scan de chaînes n'est ni
  nécessaire ni suffisant. Un marqueur absent **ne prouve pas** que le code manque, et un marqueur
  trouvé ne prouve pas que tout est là.
- Preuve valable du contenu : comportementale — lancer le binaire et observer la ligne de journal
  attendue (`service=guard …`, `service=skill reload`), pas une recherche dans le fichier.
- Corollaire : « build exit 0 + horodatage » prouve que le build a réussi, pas que le binaire
  contient le dernier commit. Ne pas l'écrire comme une équivalence.

## Déploiement du binaire : cible réelle et vérification (mesuré 2026-10-20)

- La commande `opencodev2` est un **shim npm** (`%APPDATA%\npm\opencodev2.ps1`) : le binaire exécuté
  est `%APPDATA%\npm\node_modules\@lux-tech\opencode-ai\bin\opencode.exe`.
- **Trois** copies à remplacer, pas une : celle du parent, puis
  `node_modules\@lux-tech\opencode-ai-windows-x64\bin\opencode.exe` et
  `…-windows-x64-baseline\bin\opencode.exe`. Les copies imbriquées sont celles que le lanceur peut
  résoudre selon la plateforme.
- Le fichier est **verrouillé** par le daemon en cours : `Copy-Item` par-dessus échoue. Séquence qui
  marche : `Copy-Item` vers `.bak-<horodatage>`, `Move-Item` de l'original vers `.old-<horodatage>`
  (un renommage est permis sur un exécutable en cours), puis `Copy-Item` du nouveau.
- Le remplacement **ne tue pas** le daemon : les processus continuent d'exécuter le fichier renommé
  `.old` ; le nouveau binaire n'agit qu'au redémarrage suivant.
- Deux vérifications, et elles ne se remplacent pas :
  1. **résolution** — `opencodev2 --version` doit annoncer la nouvelle version (le shim pouvait
     pointer ailleurs) ;
  2. **intégrité** — `Get-FileHash -Algorithm SHA256` identique entre `dist\bin\opencode.exe` et
     chaque copie déployée. C'est la seule preuve que l'artefact déployé est celui qui a été testé.
- Un scan de chaînes dans le binaire ne prouve rien (voir la section précédente) : ne pas s'en servir
  comme contrôle de déploiement.

### Pièges de version et d'écrasement (mesuré 2026-10-22)

- `build.ts` force `OPENCODE_VERSION` depuis `packages/opencode/package.json` : un correctif posé
  après une release **hérite de son estampille**. Mesuré : deux binaires différents annonçaient tous
  deux 2.4.20 (`bak-…091616` → 2.4.20, `bak-…061343` → 2.4.17).
- ⇒ Le numéro de version ne prouve pas la présence d'un correctif ; seule l'empreinte SHA-256 du
  fichier déployé comparée au build le prouve.
- `sync-version --fix` aligne la version sur le **dernier tag git** (`git describe`), pas sur « +1 » :
  mesuré, il aurait fait 2.4.20 → v2.4.18, donc **descendu** la version. ⇒ pour un bump local,
  éditer `package.json` à la main ; ne pas lancer `--fix`.
- `postinstall.mjs` recopie le binaire du paquet de plateforme **épinglé** dans les
  `optionalDependencies` de la méta, après un `unlinkSync` de la cible, et `verifyBinary()` ne
  contrôle que le **code de sortie** de `--version` (jamais la version). ⇒ `npm install`/`npm update`
  de la méta remplace un build local corrigé par la version publiée, sans erreur ni message.
- Les copies de plateforme (`-windows-x64`, `-windows-x64-baseline`) sont la **source** de ce
  postinstall, pas seulement des doublons de la cible : les laisser en arrière les rend capables de
  réinjecter l'ancien binaire à la première réinstallation.
- `opencode` ≠ `opencodev2` : `opencode` résout `node_modules\@opencode\cli\bin\opencode.exe`, l'amont
  officiel (mesuré `opencode v2.0.32`) ; le fork se lance par `opencodev2`. ⇒ mesurer avec la
  mauvaise commande ne mesure jamais le fork.

## Garde-fous : premier tir réel et rechargement à chaud (mesuré 2026-10-21)

Session `ses_ea62ef80…`, binaire 2.4.18 déployé, six gardes sur disque.

- **Rechargement à chaud d'un dossier de gardes** — trois `.md` écrits dans `.opencode/guards/` en
  cours de session : `service=guard count=3 → 5 → 6`, `revision=1 → 2 → 3`, chaque reload suivi de
  `dirs=3 hot-reload watchers active`. Deux événements regroupés par le debounce de 300 ms, un seul
  reload par paire de fichiers. Aucun redémarrage.
- **Injection réelle** — deux lignes dans le même step :
  `service=session.prompt name=delegate-before-diving reasons=tool_calls_in_turn>=8 (11) step=7 chars=228 guard injected`
  et `name=proof-before-claim reasons=tool_calls_in_turn>=6 (11) chars=259 guard injected`.
  Les blocs `[garde-fou: <nom>]` correspondants sont arrivés dans le contexte du modèle.
- **Budget vérifié sur un cas réel** : 228 + 259 = 487 caractères ≤ 600, et 2 gardes = `max_per_step`
  par défaut. Les deux gardes ont été évaluées sur le même état (11 appels), la plus prioritaire
  consommant son budget d'abord.
- **Conséquence de méthode** : la ligne de journal porte la **raison et la valeur observée**, pas
  seulement le nom — c'est ce qui permet de distinguer un tir à bon escient d'un tir au hasard.
- Non mesuré à ce jour : tirs sur `repeat_action`, `error_streak`, `after_compaction` et
  `context_ratio` (le dry-run les déclare non simulables ; seul le journal du service les verra).

### Mesurer le budget des gardes dans le journal — deux pièges (2026-10-21)

- **Ne pas grouper par `step` seul** : chaque run (un prompt utilisateur) renumérote ses steps à
  partir de 1, donc deux runs fusionnés donnent `4 tirs / 974 caractères` là où il y a en réalité
  deux steps de `2 tirs / 487`. Grouper par `(horodatage, step)`. Mesure correcte :
  `VIOLATIONS_TIRS=0`, `VIOLATIONS_CHARS=0` sur 8 steps réels.
- **Filtrer les lignes de `permission`** : une commande de recherche contenant `guard injected`
  produit sa propre ligne de journal, comptée comme un tir (`step=-1`, `chars=0`). Exiger un motif
  qui ancre la ligne sur `service=session.prompt`.

## Rechargement à chaud : une seule famille suit la config (mesuré 2026-10-20)

- `tasks` : entrée ajoutée dans `opencode.jsonc` en cours de session ⇒ `tasks get <nom>` la lit
  aussitôt (`source: config`), **sans** redémarrage.
- `permission` : config lue au démarrage ⇒ une garde écrite et prouvée par `evaluate()` n'est **pas**
  armée dans le processus en cours.
- Skills : un `SKILL.md` créé en cours de session n'entre pas dans le catalogue (`skill` →
  `not found`), même après un `reload` journalisé.
- ⇒ De méthode : une tâche nommée est le seul levier de config modifiable en cours de session ; pour
  valider un changement de permission ou une skill nouvelle, il faut redémarrer.

## `$LASTEXITCODE` après un pipe mesure le pipe, pas la commande (mesuré 2026-10-20)

- `bun run typecheck 2>&1 | Select-Object -Last 5` puis `$LASTEXITCODE` rend le code de
  `Select-Object` : un typecheck **rouge** s'affiche alors comme vert (6 erreurs TS annoncées
  « exit 0 » dans cette session).
- Méthode juste : rediriger vers un fichier, lire le code **immédiatement**, puis filtrer le log.
  `bun run typecheck *> "$env:TEMP\tc.log"; $code=$LASTEXITCODE; Get-Content … | Where-Object …`.
- Même piège pour toute commande native : le code doit être capturé sur la ligne de la commande, pas
  après un pipeline PowerShell.

## Skills : les deux trous de rechargement, corrigés (mesuré 2026-10-20)

- **Racines figées** : `discoverSkills` lisait `config.directories()`, mis en cache dans l'état
  d'instance au boot (`config.ts:768`) ⇒ un `.opencode` apparu ensuite n'était jamais scanné. Fix :
  la découverte ajoute les racines `.opencode` de l'instance et du worktree (`5f8ee05d2`).
- **Veilleurs armés pour une seule instance** : `_started/_watchers/_timers` étaient au scope du
  layer alors que `setupWatchers` lit `InstanceState.context` ⇒ seule la première instance armait un
  veilleur, les autres ne rechargeaient jamais. Fix : registre et compteur de révision dans
  `InstanceState` (`c7dedab05`).
- Tests de non-régression : `test/skill/skill.test.ts` — « created after boot » (échoue sur le code
  d'avant) et « arms watchers for a second instance » (échoue aussi sur le code d'avant).
- Vérification de zone : `test/skill` en entier = 34 pass, suites voisines (`jev/skills`,
  `tool/registry`, `skill/select`) = 33 pass, typecheck exit 0.

## Gardes : baseline des tirs réels avant redémarrage (mesuré 2026-10-21)

- Agrégat sur **12 fichiers de log** : 141 tirs, mais **deux gardes seulement** —
  `proof-before-claim` = 71 (`tool_calls_in_turn>=6 (11)`), `delegate-before-diving` = 70
  (`tool_calls_in_turn>=8 (11)`). Les neuf autres n'ont jamais tiré.
- Cause, et ce n'est pas un défaut du dispositif mais du binaire qui tournait : le daemon avait
  démarré avant `bb6dd7e52` (compteur de jetons par garde) et `ba0d2655b` (fenêtre de contexte
  réelle). Donc `interpret-request` (12 000 jetons) était affamée par le compteur partagé, remis à
  zéro à chaque tir de `proof-before-claim`, et `compaction-due` avait `context_ratio = 0` par
  construction.
- **Piège de mesure** : le fichier de log le plus récent avait tourné (11:54) et ne contenait aucun
  tir — mesurer sur le seul log courant donnait `TIRS=0`. Il faut agréger **tous** les `*.log` du
  répertoire, et filtrer sur `service=session.prompt` pour ne pas compter les lignes `permission`
  qui reprennent le motif recherché.
- À comparer après redémarrage : on attend **au moins trois gardes distinctes** tirent, dont
  `interpret-request` sur les tours longs, et `compaction-due` dès que le ratio passe 0,65. Si le
  compte reste à deux, le correctif de starvation n'est pas actif.

## Glyphes du TUI : les Dingbats basculent en police emoji sous Windows (mesuré 2026-10-22)

- Symptôme rapporté : un carré **vert** apparaît derrière l'icône de la ligne d'instructions, alors
  qu'aucun style de fond n'est posé par le code.
- Cause : `✳` est U+2733, dans le bloc **Dingbats** (U+2700–U+27BF). Windows Terminal le résout via
  Segoe UI Emoji, qui le dessine en étoile blanche **sur carré vert**. Ce n'est pas un `bg` de style,
  c'est la police qui prend le relais — donc invisible dans le code et dans le typecheck.
- Preuve ANSI sur le rendu réel (client attaché à un serveur de dev, séquence dumpée) :
  `[38;2;228;228;228m [48;2;24;24;24m ※ …` — premier plan blanc cassé, fond `24;24;24`, aucun
  `48;2;…` vert. Le glyphe affiché par l'utilisateur n'était donc pas celui du code courant.
- Deuxième cause cumulée, à vérifier **avant** de corriger : le client TUI était plus ancien que le
  dernier commit. `git log --date=format:'%H:%M:%S'` sur les fichiers d'icônes contre
  `Get-Process bun,node | Select StartTime` : client démarré 10:21:45, commit qui introduisait `✳`
  à 10:21:44, retour à `※` à 10:27:36 ⇒ le client affichait une version intermédiaire.
- Règle : un glyphe de statut doit rester **hors** des plages emoji et double largeur —
  `0x1F300–0x1F9FF` (double cellule, cf. `script/tui-shot.ts:62`) et `0x2700–0x27BF` (fallback emoji).
  `※` (U+203B) et `↯` (U+21AF) sont stables ; `😀`-like et `✳` ne le sont pas.
- Corollaire de méthode : devant un rendu inattendu, comparer l'heure de démarrage du client à celle
  des commits touchant les fichiers de rendu avant de suspecter le code.

## Regroupement des appels outils : le levier est le périmètre, pas la relance (mesuré 2026-10-22)

Question posée : les boucles à un seul appel gaspillent des tours, faut-il relancer l'agent pendant
le run ou poser le périmètre dès la demande ?

- Base mesurée (devdb, 51 640 steps) : 50,8 % des steps émettent **exactement 1** appel outil, 56,1 %
  en émettent ≤1, moyenne 1,74, médiane 1. Le gaspillage est donc réel et majoritaire.
- Relance runtime (`<system-reminder>` injecté par `prepareStep`, `src/session/loop-counter.ts`) :
  **ne marche pas**. Deux A/B sur serveurs jumeaux, même code, même base, seule différence
  `OPENCODE_LOOP_COUNTER` :
  - tâche « lire 6 fichiers », 7 runs/bras : 2,07 appels/step avec relance contre 1,79 sans, 4,14
    steps contre 4,57 — écart dans le bruit ;
  - tâche « un fichier par tour », 3 sessions de 3 tours/bras : 8,33 steps et 6,00 appels avec
    relance contre 6,67 et 5,00 sans, 92 % de steps ≤1 appel contre 80 % — la relance fait faire
    **plus** de steps. Le compteur est donc livré **éteint** (`98b64c78a`), activable par
    `OPENCODE_LOOP_COUNTER=1`.
- Périmètre énuméré dans la demande : **marche**. Même tâche, deux formulations, compteur éteint,
  t1 = « comment builder et tester ce package » (4 runs/bras), t2 = « inventaire des tests »
  (vague n=3, scoped n=4) :

  | | steps | appels | fichiers du périmètre réellement ouverts |
  |---|---|---|---|
  | t1 vague | 6,75 | 12,25 | 2,00 / 6 |
  | t1 scoped | **5,00** | **11,00** | **5,50 / 6** |
  | t2 vague | 15,67 | 19,67 | 0,00 / 3 |
  | t2 scoped | **11,50** | **12,75** | **1,00 / 3** |

  t1 scoped est stable (5,5,5,5 steps) là où vague varie (5,8,8,6) : le périmètre supprime la
  variance, pas seulement la moyenne. t2 reste bruité des deux côtés (vague 23/12/12, scoped
  5/16/18/7) — un échantillon de 3-4 ne conclut pas sur t2 seul.
- Mécanisme du gaspillage, visible dans les traces : le bras vague dépense son budget en `bash`
  (16, 27, 14, 10 appels) au lieu de `read`/`glob`, et ne touche que 2,0 à 4,5 chemins distincts.
  Le périmètre ne fait pas « travailler plus vite », il fait choisir le bon outil.
- Piège de mesure à ne pas refaire : la couverture calculée sur le **texte de la réponse** est
  truquée — le bras scoped reçoit la liste des fichiers dans son prompt et n'a qu'à la recopier
  (6/6 « couvert » pour 3 réponses sur 4). Il faut compter les fichiers **réellement ouverts**, lus
  dans `state.input` des parts `tool` (`filePath`, `pattern`).
- Deux incidents de banc à connaître : un lot de runs dépasse le plafond shell de 900 s (lancer en
  détaché, par petits paquets) ; si le serveur tombe en cours de lot, le run reste `OPEN` (dernière
  step sans `step-finish`) et doit être **exclu** de l'agrégat, sinon ses steps partiels comptent
  comme un run fini.

## Couche 1 — actions nommées dans le turn_plan (mesuré 2026-10-23)

Hypothèse : le modèle oublie en cours de run la consigne « regroupe tes appels ». La relance runtime
étant mesurée inopérante, on teste une consigne **déclarative** : nommer les cibles du lot dans le
plan de tour, et les restituer au tour suivant comme contenu.

- Implémentation : champ `actions` optionnel sur `turn_plan` (8 max, 120 cara max), restitué par
  `renderCommitment`, prescrit par `instruction()`. Porte `OPENCODE_TURN_PLAN_ACTIONS=0`.
- Critère décidé **avant** de voir les résultats : retenue si moins de steps **et** couverture
  effective non dégradée ; rejetée sinon.
- A/B séquentiel, même base, même commit, même tâche (t1 vague : « comment builder et tester ce
  package »). Deux passes, parce que la première n'avait aucune marge de bruit :

  | passe | modèle | n/bras | steps ON / OFF | couverture ON / OFF | verdict |
  |---|---|---|---|---|---|
  | 1 | payant | 4 | 5,50 / 6,50 | 3,00 / 1,50 | « retenue » — **trompeur** |
  | 2 | gratuit `commandcode/inclusionai/ling-3.1-flash` | 10 | **3,40 / 3,60** | **1,90 / 1,90** | écarté |

- Passe 2, chiffres décisifs : delta steps = −0,20, erreur-type 0,31, **t = −0,64**, intervalle 95 %
  [−0,81 ; +0,41] ; delta couverture = 0,00, **t = 0,00**. Les deux métriques sont dans le bruit, la
  couverture est strictement identique.
- **Conclusion : le champ `actions` ne produit aucun effet mesurable.** Il est livré **éteint**
  (`OPENCODE_TURN_PLAN_ACTIONS=1` pour l'activer), commit `3b54cea3a`.
- Faute de conception à ne pas refaire : le critère de la passe 1 comparait des moyennes sans marge,
  donc il déclarait « retenue » dès que le signe était favorable. Le −1,00 step de n=4 était de la
  variance (écart-type 1,73 dans le bras ON). **Tout critère d'acceptation doit inclure l'erreur-type
  et un intervalle**, sinon il ne mesure que le hasard.
- Ce que la passe 2 a appris au passage : le modèle gratuit est plus rapide et **moins variable**
  (écart-type 0,52 contre 1,73), à steps moyens plus bas (3,4 contre 5,5). Un modèle plus faible
  bâcle davantage mais dérive moins — utile à savoir pour choisir un banc de mesure.
- Autre résultat, inchangé : `appels/step` était identique dans les deux bras (1,77 puis 2,21 vs
  2,25). Le champ n'a jamais fait regrouper davantage par boucle. L'hypothèse « l'agent oublie de
  regrouper » n'est donc pas soutenue par les données.
- Pistes fermées par cette mesure : la relance runtime (inopérante, A/B), le champ `actions` du plan
  (sans effet, A/B n=10). Reste ouvert et **mesuré comme efficace** : énumérer le périmètre dans la
  demande elle-même (6,75 → 5,00 boucles sur t1, couverture réelle 2,00/6 → 5,50/6).

## Garde de réconciliation durcie + A/B rejoué (mesuré 2026-11-02)

Origine : HarnessMM (arXiv 2610.32813) — « une garde ne vaut que ce que vaut son ancre ». Le
comparateur `expectationMatches` validait une expectation sur la **majorité de ses mots longs**
présents n'importe où dans la sortie : `expect: "tests pass"` se confirmait sur n'importe quel
« pass », puis `render()` disait « treat the declared action as done ».

- Nouvelle règle (`progress.ts`, `judgeExpectation`) : `confirmed` ⇔ **chaque littéral** nommé est
  présent **avec son contexte déclaré** (2 mots de tête, tolérant aux séparateurs `exit=code: 0`,
  borné aux mots : `code 0` ne matche pas `code 10`) ; `missed` si un littéral est absent ;
  `unclear` sinon. Un littéral = nombre, chemin, `fichier.ext`, `snake_case`. La prose n'en contient
  aucun ⇒ elle **s'abstient** au lieu d'être créditée. `unclear` route vers `execute` (le tour
  continue) : l'abstention coûte un tour, jamais un faux succès ; bornée par `AUTO_CONTINUE_LIMIT=4`.
- A/B **rejoué**, pas simulé : 16 556 réconciliations réelles (417 sessions de `opencode.db`,
  déclaration → sorties du message suivant, exactement le point de `settle`).

  | | ancienne règle | nouvelle règle |
  |---|---|---|
  | confirmé (le tour peut s'arrêter) | 857 (5,2 %) | 111 (0,7 %) |
  | non confirmé | 15 699 (94,8 %) | 16 445 (99,3 %) |
  | dont `missed` / `unclear` | — | 13 547 (81,8 %) / 2 898 (17,5 %) |

- Fermetures **perdues** 826 (5,0 %), **gagnées** 80 (0,5 %) ; accord 31 (0,2 %). Coût net
  **+746 steps** sur 417 sessions = +1,79 step/session ; à 24 710 tokens/step (moyenne mesurée,
  médiane 9 428, n = 27 897 messages) ⇒ **+44 206 tokens/session**, soit ~22 300 tokens par faux
  « c'est fait » évité.
- **Conclusion : le dispositif est un garde-fou, pas une économie.** Même l'ancienne règle ne
  confirmait que 5,2 % : la réconciliation ne ferme quasi jamais un tour, donc aucune économie de
  steps ne peut venir d'elle. Le 87,93 % de HarnessMM n'est pas atteignable par ce design — il
  exige de supprimer des appels modèle, pas de juger leur résultat.
- Ce qui est réellement repris du papier : la **branche d'abstention** (preuve non supportée ⇒ on ne
  conclut pas) et la discipline de mesure coût **et** succès ensemble.
- Non mesuré, à ne pas prétendre : l'effet **bout-en-bout** (le modèle réagit au verdict). Le run
  headless est indisponible sur cet hôte — `run --headless` lancé depuis les sources puis depuis le
  binaire construit ne crée **aucune session** (DB de sonde vide, 180 s, aucune sortie), donc aucun
  agent n'a tourné. Un A/B vivant reste à faire ailleurs ; celui-ci mesure la **décision du harnais**
  sur des observations réelles, pas l'adaptation du modèle.
- Le taux de `missed` à 81,8 % est le vrai signal à instruire : les `expect` déclarés sont
  majoritairement absents de la sortie suivante — soit trop ambitieux (écrits avant le travail), soit
  jugés sur la mauvaise sortie. Piste ouverte, non instruite.
- **Hypothèse testée et refutée** (2026-11-02, même corpus) : « le `missed` est un artefact de
  mesure — on compare une expectation d'artefact à un *reçu* d'écriture (`Wrote file successfully`),
  qui ne contient jamais l'artefact ». Répartition de la matière de preuve sur les 13 776 `missed` :
  `edit-only` **994 (7,2 %)**, `bash-only` 4 518 (32,8 %), `read-only` 2 310 (16,8 %), mixte 5 954
  (43,2 %) ⇒ **92,8 % des `missed` sont jugés sur une matière qui pouvait porter un littéral**. Le
  taux est donc réel, pas un biais du comparateur ; l'erreur serait de le corriger dans la garde.
- Piège de banc : `bash` n'est pas un reçu. L'avoir classé avec `write`/`edit` gonfle l'artefact de
  mesure (66 % au lieu de 7,2 %). Une sortie shell porte exit code et littéraux ⇒ c'est une preuve.
- Piège de mesure : tronquer `state.output` à 1 500 cara sous-compte les confirmations (99 au lieu
  de 111 sur le même corpus). Tronquer avant de juger ≠ juger puis tronquer.
- **Leçon de processus (transposition RSI)** : le papier mesure → sélectionne par validation →
  déploie ; ici on a commité puis mesuré. Un correctif de harnais qui revendique un gain se mesure
  **avant** le commit, sinon la validation ne sélectionne rien.

## turn_plan ne se rembourse pas — et la seule ligne rentable (mesuré 2026-11-02)

Question posée après l'A/B de la garde : le dispositif paie-t-il seulement son coût ? Chiffrage sur
les mêmes 431 sessions réelles. Estimation tokens à ~4 cara/token (texte anglais court) — c'est une
**estimation**, pas un compte de tokenizer.

| poste | tokens/session |
|---|---|
| protocole réinjecté à chaque step (378 tk × 70,5 steps) | **26 616** |
| capsules commitment + réconciliation | 11 755 |
| garde durcie (steps en plus) | 60 313 |
| **total coût** | **~98 700** |
| valeur (0,269 fermeture/session × 24 710 tk) | 6 650 |
| **net** | **−92 034** |

- Équilibre exigé : **3,99 fermetures/session**. Livré : **0,27**. Le dispositif est un garde-fou
  payant, pas une optimisation — conclusion cohérente avec les 0,7 % de confirmation.
- **Seule ligne rentable trouvée : le protocole réinjecté chaque step.** `applyCaching`
  (`provider/transform.ts`) met le cache sur « tools and the whole system segment » et **exclut
  explicitement la queue guidée** (`while (end > 0 && injectedGuidance(msgs[end - 1]!)) end--`). Les
  capsules vont en queue par conception ⇒ payées plein tarif à chaque step. Or le schéma d'outil
  `turn_plan` porte déjà la consigne et vit, lui, dans le préfixe caché.
- Correctif : `instruction()` déplacé du tail vers la `description` de l'outil ; injection par step
  supprimée. Gain **26 616 tokens/session** (arithmétique sur deux mesures : 1 510 cara de
  protocole et 70,5 steps/session). Commit `perf(turn-plan): le protocole vit dans le schema d'outil`.
- **Mécanisme vérifié, pas supposé** : (1) `wrapInjectedGuidance` (`prompt-methodology.ts:13`)
  enveloppe toute la queue avec `<system-reminder>`, et `applyCaching` (`transform.ts:369`) sort ces
  messages par `while (end > 0 && injectedGuidance(msgs[end-1]!)) end--` ⇒ **la queue n'est jamais
  cachée**, elle est repayée plein tarif à chaque step. (2) Le cache de préfixe est réellement actif
  sur ce trafic : `cache.read` = 26 340 avec `input` à 859–954 sur de vrais messages de
  `opencode.db` ⇒ le préfixe (tools + système) est bien servi par le cache.
- Nuance à ne pas surcharger : le texte n'est pas *supprimé*, il est **déplacé vers la zone cachée**.
  Économie réelle ≈ 90 % de 26 616 (tarif cache-read), pas 100 %. Et **nulle** chez un fournisseur
  sans cache de préfixe — le gain est conditionné à (2).
- Non tenté, car mesuré comme non rentable : rendre `unclear` inerte ne récupère que les `unclear`
  de **prose** (117 closures sur 16 557 règlements) = 0,27 step/session = ~6 700 tk, soit **0,4 %**
  du coût. Les 342 autres `unclear` portent un littéral hors contexte : continuer y est légitime.
- **Piège de mesure majeur, à ne pas refaire** : trois dumps du même corpus, trois réponses — 483 /
  826 / 1 005 fermetures perdues à 1,5k / 4k / 8k de troncature. L'ancienne règle crédite des mots
  dispersés, donc **plus l'observation est longue, plus elle confirme** : tronquer change le résultat
  mesuré (7,05 % de confirmations en texte intégral contre 5,2 % tronqué). `settle` lit
  `state.output` **en entier** ⇒ toute mesure de cette garde doit être non tronquée, et le seuil de
  troncature doit être déclaré avec le chiffre.
- Chiffres de référence en texte intégral (16 557 règlements, 432 sessions) : ancienne règle
  **7,05 %** confirmé, nouvelle **0,70 %**, pertes 1 130 (`unclear` 459 / `missed` 671), gains 78,
  soit **+2,44 step/session** de coût causal (le rejeu surestime : un `continue` rejoué aurait pu
  survenir de toute façon).

## `run --headless` pendait à l'infini — cause et correctif (mesuré 2026-11-02)

- Symptôme : `opencode run --headless "<message>"` lancé par un parent qui laisse le pipe stdin
  **ouvert sans écrire ni fermer** ne produit rien — aucune session créée, aucune sortie, tué par le
  timeout. Mesure : 180 s, **0 session** dans la DB de sonde, zéro ligne stdout/stderr.
- Cause : `run.ts` lisait stdin **inconditionnellement** dès que ce n'était pas un TTY
  (`await Bun.stdin.text()`), donc attendait un EOF qui n'arrivait jamais. Or `resolveRunInput`
  ne fait que **concaténer** stdin au message : quand un message est déjà fourni, cette lecture
  n'apporte rien et ne peut que bloquer.
- Correctif : `shouldReadPipedStdin` (`cli/cmd/run/runtime.stdin.ts`) ⇒ lire seulement si
  **aucun message** n'a été fourni. Preuve : même commande, même binaire rebuildé → **exit 0**,
  `headless_result` émis, **1 session** en base, 50 s. Tests : `test/cli/run/runtime.stdin.test.ts`
  gagne 4 cas, **8 pass / 0 fail**.
- Piège de banc : `Start-Process` sans `-RedirectStandardInput` reproduit exactement la panne (pipe
  jamais fermé) ; `Bun.spawn` avec `stdin: "ignore"` la contourne. Les deux chemins sont donc
  utilisables, mais un banc qui ne fixe pas stdin mesure le timeout, pas l'agent.

## A/B vivant de turn_plan : aucun effet mesurable (mesuré 2026-11-02)

Harnais reproductible : `scripts/ab-headless-turn-plan.ts`. Un bras par run, alternance stricte,
même binaire, même tâche, artefact vérifié indépendamment du dire de l'agent. Isolation : une copie
de config par bras, parce que `TurnPlan.enabled()` fait un **OU** avec `experimental.turn_plan = true`
de la config globale — l'env seule laissait le témoin utiliser la fonctionnalité.

- 40 runs, **14 valides (ON 8 / OFF 6)**, **26 exclus** : `Upstream model provider is temporarily
  unavailable` (modèle gratuit). Ces runs n'émettent aucun verdict d'agent ⇒ exclus puis rejoués,
  comme `real-runner.ts` traite une erreur transitoire.
- **Piège commis puis corrigé** : la première synthèse comptait les runs sans verdict comme des
  échecs et annonçait « succès ON 3/8, OFF 2/8 » — un écart fabriqué à partir de la disponibilité
  du fournisseur. Sur les runs valides : **ON 8/8, OFF 6/6**. Aucune dégradation.

  | métrique | ON (n=8) | OFF (n=6) | delta | t |
  |---|---|---|---|---|
  | tokens (hors cache) | 3 219 ±372 | 7 239 ±4 822 | −4 019 | **−0,83** |
  | cache read | 54 368 ±5 548 | 48 949 ±5 311 | +5 419 | 0,71 |
  | steps | 1 ±0 | 1 ±0 | 0 | 0 |
  | appels `turn_plan` | 0,6/run | 0 | — | — |

- **Aucun effet mesurable** selon le critère pré-enregistré (|t| < 2). Le delta −4 019 tokens est
  porté par **un seul** run OFF à 31 344 tokens ; sans lui OFF ≈ 2 478, indistinguable de ON. Le
  `cacheRead` plus haut côté ON est cohérent avec le protocole désormais dans le préfixe caché, pas
  significatif non plus.
- **Le résultat structurel, qui invalidait le banc par construction** : `steps = 1` sur **les 40
  runs**. La continuation multi-step du SDK renvoie les résultats d'outils **dans le même appel
  provider**, donc une tâche entière tient en une itération de la boucle externe. Or turn_plan agit
  aux frontières de la boucle externe : en headless one-shot il **n'a aucune surface**. Ce banc
  pouvait seulement montrer qu'il ne nuit pas — c'est ce qu'il montre.
- Dilution supplémentaire : turn_plan appelé dans **5 sessions sur ~21** du bras ON. Le bras ON a
  donc rarement engagé le protocole ; l'écart mesuré porte sur un dispositif peu utilisé.
- Conséquence pour l'économie déjà chiffrée : les 70,5 steps/session et le coût ~98 700 tokens viennent
  de sessions **interactives**, où la boucle externe itère. C'est là que turn_plan doit être jugé ; ce
  banc ne peut ni confirmer ni infirmer ce chiffrage.

## Bruit CRLF : 2003 fichiers sales pour zéro changement (mesuré 2026-10-23)

- Symptôme : `git status` annonce 2003 fichiers modifiés, alors que
  `git diff --ignore-cr-at-eol --name-only` en retourne **0**. Aucun contenu ne diffère : tout est
  fins de ligne. Un `git add .` dans cet état embarque 2003 fichiers sous un message sans rapport
  (déjà arrivé sur `.config/opencodev2/AGENTS.md`, où 84 lignes sont parties sous un message qui en
  annonçait 2 ; historique local réécrit pour le scinder).
- Direction, donnée par l'outil autoritaire `git ls-files --eol` : **`i/lf` en index, `w/crlf` sur
  le disque**, et `attr/` vide ⇒ aucune règle `.gitattributes`, `core.autocrlf=false` ⇒ git ne
  convertit pas. C'est donc un outil externe (éditeur) qui a écrit les CRLF, pas git.
- Piège de mesure : compter les CRLF après un passage dans le pipeline texte PowerShell
  (`| Out-String`) est faux — le décodage normalise. `git ls-files --eol` est la seule source.
- Correctif, sûr car zéro contenu ne diffère : `git restore .` (l'index porte le LF, le disque
  revient à l'identique de HEAD). Résultat mesuré : `git status --short` → **0 ligne**.
- **Ne pas poser de règle globale `* text=auto eol=lf`** : l'index contient 4357 fichiers LF, mais
  aussi **169 CRLF, 31 mixed, 328 `-text`, 1092 binaires**. La règle forcerait la renormalisation de
  200 fichiers — un churn de contenu bien plus coûteux que le bruit qu'elle évite. Si un jour on
  veut cette politique, c'est une décision explicite avec `git add --renormalize .` et un commit
  dédié, pas un effet de bord.
- Réflexe : avant tout `git add`, vérifier `git diff --ignore-cr-at-eol --name-only` ; s'il est vide
  alors que `git status` est bruyant, c'est ce bruit, et `git restore .` le traite.
- Piège de banc corrigé en route : la première porte ne coupait que le protocole et la restitution,
  pas l'écho du tool ni le stockage — 2 des 4 runs du bras témoin remplissaient le champ et
  bénéficiaient de l'écho. Un témoin qui utilise la fonctionnalité ne mesure rien : la porte agit
  maintenant sur les trois points (`normalize`, `renderCommitment`, `instruction`, écho).
- Piège de typage rencontré : dériver le schéma du paramètre de la porte
  (`...(enabled ? { actions } : {})`) casse Effect (`DecodingServices` devient `unknown`). Le schéma
  reste donc statique ; la porte agit en aval.




## L'auto-update rétrogradait le binaire, et `npm install -g` réécrivait les lanceurs (constaté 4×)

Deux défauts distincts, mesurés le 2026-10-23 à ~11:35, qui se cumulaient pour faire tourner du
vieux code sans que rien ne le signale.

1. **L'app se rétrogradait elle-même.** `Installation.latest()` rend le dist-tag du registre npm ;
   pour ce fork le paquet publié retarde sur le binaire déployé (2.4.17 vs 2.4.22). `upgrade()` ne
   comparait que `InstallationVersion !== latest`, puis classait l'écart via `getReleaseType` :
   `getReleaseType("2.4.22", "2.4.17")` → `"patch"`, donc l'auto-update du TUI
   (`worker.checkUpgrade` → `cli/upgrade.ts`) lançait `npm install -g @lux-tech/opencode-ai@2.4.17`
   à chaque démarrage. Trace : `_logs` npm, `npm list --global --depth 0` puis
   `npm install --global …@2.4.17` à **11:17** puis **11:33** le même jour. Correctif :
   `Installation.isNewer(candidate, current)` (seul un vrai `semver.gt` compte, une version non
   analysable comme `local` n'est jamais « plus récente ») et la garde de `upgrade()` passe dessus.
   Mesure d'urgence sans rebuild : `"autoupdate": false` dans le config global coupe la boucle.
2. **PowerShell résout `.ps1` avant `.exe`.** Le shim `%APPDATA%\npm\opencodev2.ps1` pointe vers
   `node_modules/@lux-tech/opencode-ai/bin/opencodev2.mjs` ; chaque `npm install -g` le recrée. Le
   binaire déployé n'est jamais touché, seul l'aiguillage l'est. Symptôme : `opencodev2 --version`
   annonce une **vieille** version (2.4.3, 2.4.21, puis 2.4.17 les 20, 22 et 23/10) alors que `.exe`
   répond la bonne. Message typique au passage : `opencodev2: binaire de plateforme absent, résolution…`.

**Dégât observé** (2026-10-23) : la commande nue résolvait **2.4.17**, qui précède quatre correctifs
du pivot Queue/Steer — `e136005e6` (le steer chevauche le tour en cours, plus de ligne d'injection
fantôme, auto-continue opt-in), `5cac915f7` (le badge STEER disparaît dès que le run a lu le prompt),
`2827e5e3f`, `1931b5bd4`. D'où les deux symptômes rapportés : badges faux et session qui ne progresse
pas. Preuve que le binaire déployé est sain : `git diff v2.4.22..HEAD -- pending-turn.ts index.tsx
instructions-injection.ts prompt-queue.ts` est **vide**, et `a9714bf67` porte bien le tag `v2.4.22`.

- Réparation : renommer les trois shims (`opencodev2.ps1`, `.cmd`, sans extension) en
  `.stale-<version>-<ts>.bak` — jamais les supprimer — puis les remplacer par des lanceurs d'une
  ligne visant `opencodev2.exe` (le `.ps1` passe par `$PSScriptRoot`, `exec` en sh,
  `"%dp0%opencodev2.exe" %*` en cmd).
- Contrôle, pour que la règle ne dérive pas : `scripts/check-opencodev2-launcher.ps1` (tâche
  `check-opencodev2-launcher`), qui compare la version rendue par la commande nue **et** par l'.exe à
  `packages/opencode/package.json` et sort en code 1 avec `LAUNCHER-STALE` ou `EXE-DESYNC` sinon.
  Contre-épreuve jouée : un faux shim en tête de PATH rend bien `LAUNCHER-STALE` (exit 1), donc le
  contrôle détecte la panne au lieu de toujours répondre OK. Lancer avant d'annoncer une version déployée.
- Le pansement ne tient pas indéfiniment : le paquet publié reste en 2.4.17, donc toute
  réinstallation le recrée et **publier** reste la vraie sortie. Depuis le correctif `isNewer`,
  l'app ne se rétrograde plus d'elle-même : réparer ne fait plus que repousser le shim, et le shim
  réparé est idempotent.

## Compaction : un seuil proportionnel seul ne compacte jamais (mesuré 2026-10-23)

- Symptôme : une session longue « ne progresse pas » — tours de 80 à 295 s, l'utilisateur appuie sur
  Échap, le run est annulé (`Aborted process`), la file enchaîne le prompt suivant et la boucle
  recommence.
- Cause : `compaction.threshold = 0.98` **sans** `absolute_trigger`. `overflow.ts:102-114` calcule
  `min(proportionnel, absolu)` ; sans clé absolue `absolu = proportionnel`, donc le seuil vaut
  0,98 × fenêtre utilisable = **960 400 tokens** sur une fenêtre de 1 M (sortie 32 k). La session
  mesurée était à ~319 000 tokens : aucune compaction, 169 messages, 4 140 parts, 26 h de vie, une
  seule compaction, 114 runs terminés.
- Correctif : `"absolute_trigger": 200000` (déjà présent dans `~/.config/opencode/opencode.json`,
  absent de `~/.config/opencodev2/opencode.jsonc`). Mesure après, en appelant `trigger()` avec la
  vraie config : seuil effectif **200 000** au lieu de 960 400 — la session repasse sous le seuil au
  tour suivant.
- Le coût réel est le **temps**, pas l'argent : 21 runs annulés = 2,68 M tokens de contexte
  ≈ **0,02 $**, contre 80-295 s d'attente par tour. Le catalogue de skills (196 entrées,
  7 842 caractères ≈ 1 960 tokens par requête) n'est pas le coût dominant.
- Ne pas confondre avec un défaut de rendu : sur les données réelles `queuedUserStatus` ne produit
  aucun badge et `instructionsInjecting` n'anime rien (mesuré sur 36 prompts) — les badges « faux »
  reflétaient un tour jamais clos.

## Base `opencodev2` : schéma d'une lignée de migrations interrompue (mesuré 2026-10-23)

- Symptôme, à chaque démarrage : `failed to run data migrations` (SQLITE_ERROR) et
  `no such column: workspace.project_id`.
- Cause : la base porte le schéma d'une **autre lignée**. Le registre `migration` compte **51**
  entrées (dont des migrations absentes du dépôt) et `__drizzle_migrations` **26** pour **25**
  dossiers : les migrations du dépôt sont donc toutes marquées appliquées et ne rejouent rien. Deux
  objets divergent — `data_migration` **absente** alors que sa migration est dite appliquée, et
  `workspace` avec `provider/binding/created_at/last_used_at` au lieu de
  `type/name/branch/directory/extra/project_id/time_used`.
- Dégât : la migration `session_usage_from_messages` échouait à chaque démarrage, et les routes
  serveur qui lisent `workspace.project_id` renvoyaient une erreur.
- Réparation : `bun scripts/repair-opencodev2-db.ts` (DDL d'origine sauvegardé à côté de la base,
  refus si `workspace` n'est pas vide). Vérifié : `pragma integrity_check` = ok ; 2ᵉ exécution =
  « dérive : aucune » (idempotent) ; serveur temporaire démarré **sans aucune erreur** et migration
  terminée en **20 s**, ligne `data_migration` écrite — elle ne se rejouera plus.
- Préflight qui autorise l'opération : `workspace` vide (0 ligne), aucune `session.workspace_id`
  renseignée, **0 JSON invalide** sur 53 995 messages et 323 789 parts.

## Une version par lot, pas un build par micro-correctif (mesuré 2026-10-23)

- Ce que la journée a produit : **neuf versions** (2.4.21 → 2.4.29) pour neuf symptômes, chacune
  avec un build de ~4 min, un redéploiement et une vérification. Les quatre derniers gains de perf
  valaient quelques dizaines de millisecondes par tour — moins que le coût du cycle lui-même.
- Règle qui en sort (posée dans `AGENTS.md`) : grouper les correctifs cohérents, puis publier une
  fois. Le déclencheur d'un build reste un changement **vérifié**, pas une mesure qui vient d'être
  lue.
- Le vrai risque de la journée n'était pas la perf mais **la divergence** : binaire déployé en
  2.4.29, paquet npm resté en 2.4.23 pendant six versions. Un `npm install -g` réinstallait donc un
  binaire sans le correctif du revert (qui pouvait supprimer un tour entier) et réécrivait les
  lanceurs. **Publier fait partie du correctif**, pas de la finition.
- Dette de filet laissée ouverte le même jour, à traiter avant le prochain refactor de ces zones :
  aucun test ne couvre `revert.cleanup` avec une cible disparue, le re-armement incrémental des
  watchers de skills, ni le préchauffage MCP par instance. Seul le cache du catalogue d'outils a
  son test (LRU + TTL).

## Base `opencodev2` : 5,08 Go → 2,51 Go, et les trois pièges du nettoyage (mesuré 2026-11-19)

Contexte : `~/.local/share/opencodev2/opencode.db` pesait **5 077,6 Mo** pour 1 263 sessions, dans
une installation à **9,4 Go** (base 5,08 + `storage/` 3,92 + `snapshot/` 0,35). `VACUUM` seul ne
rendait rien : `freelist_count = 0`, donc 100 % des pages étaient vivantes. Le poids était :

| Zone | Taille | Nature |
|---|---|---|
| `part` | 1 464 Mo | dont 1 009 Mo de sorties d'outils |
| `message` | 1 385 Mo | dont **1 361 Mo de `$.summary`** = diffs unifiés, jusqu'à 34,8 Mo dans une ligne |
| `session_message` | 880 Mo | journal v2 ; **duplique** `message`+`part` (même conversation, deux projections) |
| `session_message_newer_backup` | 880 Mo | résidu de la réparation du 2026-10-18 : 53 962 lignes **toutes identiques** à `session_message`, gelées le 17/10 |
| `storage/{message,part,project,session,todo}` | 1 016 Mo | JSON pré-SQLite, 24 183 fichiers, dernière écriture **2026-03-09** |
| `snapshot/` | 349 Mo | objets git des états de fichiers |

Nettoyage appliqué (copie de sûreté `VACUUM INTO` d'abord, 5 055,6 Mo, `quick_check ok`) :
drop de la table de réparation, purge des parts `tool` > 30 j (99 959), suppression de
`$.summary` > 30 j (3 424 messages, 883 Mo), puis `VACUUM` (328 s). Résultat :
**5 077,6 → 2 512,2 Mo**, `quick_check` / `integrity_check` `ok`, `freelist_count = 0`.

Trois pièges mesurés, à ne pas répéter :

1. **`storage/` n'est pas entièrement mort.** `session_diff/` (2,9 Go, 6 118 fichiers) est toujours
   écrit par `SessionSummary.summarize` — dernière écriture pendant l'opération. Seuls
   `message/`, `part/`, `project/`, `session/`, `todo/` sont morts (2026-03-09) et supprimables.
2. **`snapshot/` n'est pas mort non plus.** Il était daté du 19/09, puis un fichier y a été écrit à
   **17:20:46 pendant le `VACUUM`** (session active) : la supprimer casse le diff/`revert` des
   sessions dont les arbres git venaient d'y être réécrits. Ne supprimer que sous application
   arrêtée, et jamais en se fiant à la date du dossier.
3. **`opencode db path` dépend du canal** : depuis les sources c'est `opencode-local.db`, depuis le
   binaire publié `opencode.db`. Un census sur une base absente échoue en
   `unable to open database file` (attendu, pas un bug).

Correctifs durables livrés : `opencode db census` (le log y renvoyait sans que la commande existe),
`opencode db cleanup` (dry-run par défaut, `--apply` puis `--vacuum`), rétention
`OPENCODE_SESSION_MESSAGE_RETENTION_DAYS` pour le journal v2, et plafond `leanSummary` sur
`Session.updateMessage`. Le doublon v1/v2 reste structurel (la TUI lit `message`/`part`, les routes
`/v2` lisent `session_message`) : la fenêtre de rétention le borne, elle ne le supprime pas.


## Service géré et chargement : mesures, pièges (2026-12-02)

- **Modèle livré** : `opencodev2 service start|stop|restart|status|logs|get|set` (`src/cli/cmd/service.ts`),
  superviseur `src/service/manager.ts` (décisions pures dans `src/service/service.ts`, testées par
  `test/cli/service.test.ts`). Le TUI n'engendre plus le serveur lui-même : `attach.ts` appelle
  `Manager.start` (verrou, spawn détaché, attente, état `service.json` dans `%LOCALAPPDATA%\opencodev2`).
- **`stop` ne tue qu'un PID possédé et cohérent** : l'état nomme le PID, le titulaire du port doit être
  le même, et un serveur trouvé sans état est **refusé** (« not started by opencodev2 service »).
  Conséquence assumée : un serveur détaché d'une version antérieure, sans état, ne s'arrête pas par
  `service stop` — le nommer avec `ps`, puis le tuer explicitement après accord.
- **Arrêter le service termine les sessions qu'il héberge** : ne jamais le faire sur une session en
  cours sans accord de l'utilisateur (même règle que l'arrêt du port 4096).
- Ports : binaire installé **4096**, sources **4097** (`dev/source.ts`) ; `service set port <n>` écrit
  `service.config.json`. Attente de boot : `pollDelay` = 50 ms puis backoff jusqu'à 400 ms, budget 60 s
  (remplace l'attente fixe de 400 ms de `attach.ts`).

Mesures A/B du 2026-12-02 (même hôte Windows, PTY 120×40, état isolé neuf ; officiel en
`--standalone`) :

| Métrique | Officiel 2.4.3 | Fork 2.4.78 |
|---|---|---|
| Première peinture TUI (p50) | 747 / 812 ms | 1349–1411 ms (3644 ms au premier lancement à froid) |
| Latence de frappe (médiane) | 11–12 ms | 9–12 ms |
| `GET /config` p50 / p95 (n=45) | 1,16 / 2,0 ms | 2,60 / **13,4** ms |
| `GET /session` p50 / p95 | 0,99 / 1,3 ms | 2,65 / **8,4** ms |
| Boot serveur à froid | supervisé (non mesuré) | **2 160 ms** |

Reproduction (mêmes scripts pour les deux binaires) :

```
bun run packages/opencode/script/bench/rpc.ts --url http://127.0.0.1:4096 --n 45
bun run packages/opencode/script/bench/pty-boot.ts --exe <binaire> [--arg --standalone]
```

Pièges mesurés :

1. **Le warm-up MCP n'est pas sur `/config`** : `warmMcp` n'est branché que sur la lecture du transcript
   (`handlers/session.ts:137`) ⇒ l'hypothèse « la queue p95 de `/config` vient de MCP » est **fausse** ;
   la cause de la queue reste à mesurer (trace Effect sur le serveur déployé).
2. **`serve` depuis les sources échoue au HEAD** : `bun run --conditions=browser ./src/index.ts serve`
   meurt sur `Method 'POST' already declared for route '/session/:/message'`, reproduit **avec et sans**
   les changements de cette itération (vérifié par `git stash`) ⇒ antérieur, non causé par le service.
   Le canal source ne démarre donc aucun serveur et `service start` y épuise son budget ; le binaire
   installé 2.4.78 n'est pas affecté. Ne pas conclure d'un `service start` en source qui expire à une
   régression du superviseur : lire `service.log` d'abord.
3. Un écart de version reste **rapporté**, jamais corrigé par un arrêt : `stop` est une action
   explicite de l'utilisateur, pas une conséquence d'un attachement.

Correctifs et constats du 2026-12-02 (suite) :

- **Collision de route corrigée** : `messaging.send` déclarait `POST /session/:id/message`, déjà pris par
  `session.prompt` ⇒ tout démarrage depuis les sources échouait sur `Method 'POST' already declared`.
  L'envoi passe sur `POST /session/:id/mailbox` (même collection que le GET) ; le transport webui suit, et
  `test/server/httpapi-boot.test.ts` construit le vrai arbre de routes — vérifié par mutation (rouge avec
  l'ancien chemin, vert avec le nouveau).
- **Pas de cache de config à ajouter** : `Config.get` est déjà mémoïsé par instance
  (`InstanceState.make`, `config/config.ts:1034-1042`) et reconstruit par `invalidate` / `PATCH /config`.
  La lecture ne reparse donc pas les fichiers à chaque requête.
- **Coût réel d'une requête d'instance** (serveur source, 60 requêtes, état isolé) : `/global/health`
  (sans middleware d'instance) p50 **0,27 ms** ; `/config` p50 **2,37 ms** (p95 5,59) pour **20 532 octets** ;
  `/session` p50 **2,94 ms** (p95 5,60) pour **2 octets** ⇒ ~2,1 ms fixes par requête d'instance,
  **indépendants de la charge utile** : ni un cache de config ni une compression ne les suppriment.
- Mesure **bruitée** : le même `/config` est repassé de p50 2,37 à 3,95 ms selon le run (machine partagée) ;
  ne pas conclure d'un seul échantillon, préférer p95 et répétition.

- **TIME_WAIT pris pour un titulaire** (corrigé le 2026-12-02) : `parsePortOccupants` lisait
  `netstat -ano` sans la colonne d'état ; après l'arrêt d'un serveur, la ligne `TIME_WAIT … 0` faisait
  refuser tout démarrage (« Port 4096 is held by System Idle Process (pid 0) »). Seul `LISTENING`
  compte désormais, et le test le prouve par mutation (une ligne `ESTABLISHED` sur le port avec un PID
  vivant doit être ignorée).
- **Décomposition du premier écran** (PTY, état isolé, binaire 2.4.79) : ligne d'attache à
  **1,16–1,55 s** — ce sont les imports statiques du CLI, avant tout handler —, serveur prêt à
  **+2,2–3,1 s**, première peinture **4,0–5,9 s** sous charge (1,8 s avec serveur chaud). Le coût
  n'est ni la config ni la session : ~1,2 s d'imports + 1,6–3 s de boot serveur. Démarrer le serveur
  avant l'import du renderer (`attach.ts`) supprime la sérialisation mais ne change pas le total tant
  que le boot domine ; à re-mesurer sur machine au repos.
- **Conséquence d'architecture** : le seul levier durable sur le premier écran est un serveur **déjà
  chaud** (`service start` au login, autostart), pas une micro-optimisation des RPC (~2 ms).

## Déploiement 2.4.79 (2026-12-02)

- Binaire construit par `bun run --cwd packages/opencode build` (smoke 2.4.79), déployé en
  `%APPDATA%\npm\opencodev2.exe` après sauvegarde `opencodev2.exe.bak.20261202-192139`. Aucun processus
  `opencodev2` ne tournait avant la copie (le service officiel `opencode.exe` PID 8728 n'est pas touché).
- Vérification sur l'artefact déployé : `opencodev2 --version` → **2.4.79** ; `service start` → `served`,
  `/global/health` = 2.4.79 ; `service stop` → `stopped`, port 4096 fermé.
- Vérification du chemin réel : un lancement TUI (`pty-boot`, 120×40) peint en **3,43 s** à froid sous
  charge, laisse un serveur **possédé** (PID 19892) ; `service stop` l'arrête, le port se ferme et
  `service.json` est effacé ⇒ la propriété du serveur survit bien à la fermeture du client.
- Le premier écran à froid reste dominé par ~1,2 s d'imports CLI + ~1,6 s de boot serveur : le gain
  durable attendu vient de `service start` au login (serveur chaud), pas des RPC.

## Autostart au login (2026-12-02)

- `service install|uninstall` écrit/retire `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\opencodev2-service-<port>.cmd`.
  `schtasks /SC ONLOGON` a été **mesuré refusé sans élévation** (« Accès refusé ») sur cette machine : le
  dossier Démarrage est per-utilisateur, visible et réversible, sans privilège.
- `service status --json` expose `autostart: installed|absent`.
- Vérifié sur l'artefact **2.4.80** : entrée réelle installée puis exécutée à la main →
  `service is running … version 2.4.80`, `/global/health` 200, `service stop` → port fermé, **entrée
  conservée** pour le prochain login.
- Coût assumé : un serveur démarre à chaque session utilisateur (port du canal) ; le premier écran
  paie un attachement au lieu d'un boot serveur (~1,6 s à froid). Le retrait se fait par
  `opencodev2 service uninstall`.

## Rendu des outils perdu à la réouverture d'une session (corrigé 2026-12-02)

- Cause : `sync.tsx:842` demande `lean: true` ; `leanParts` remplaçait `state.metadata` par `{}`. Or
  `Shell` ne rend le bloc que si `metadata.output !== undefined` (`routes/session/index.tsx:2806`) :
  une session rouverte retombait sur `InlineTool` (commande brute, sortie perdue), alors que le flux
  SSE gardait les métadonnées complètes — d'où « ça ne s'affiche qu'en direct ».
- Même classe pour `write` (`metadata.diagnostics`), `edit` (`metadata.diff`), `glob`/`grep`
  (`count`/`matches`/`loaded`), `todowrite` (`todos`) et `question` (`answers`).
- Correctif : la projection lean **conserve les champs que la TUI rend, bornés** (output 8 ko, diff
  4 ko, diagnostics 50 × 500, files 100, todos 200, réponses 100 × 2 ko) ; les métadonnées invisibles
  (snapshots, gros fichiers) restent retirées.
- Preuve A/B sur les **637 parts `bash` complétées** de 12 sessions réelles (même base, deux serveurs) :
  **2.4.80 → 0/637** avec `metadata.output` ; **2.4.81 → 637/637**.
- Déploiement : binaire 2.4.81 construit ; remplacement bloqué tant qu'une TUI `opencodev2` tourne
  (fichier verrouillé) — PIDs constatés 23812 (TUI) et 14984 (serveur).

- **Mise à jour du 2026-12-03** : binaire 2.4.81 déployé en `%APPDATA%\npm\opencodev2.exe`
  (sauvegarde `opencodev2.exe.bak.20261203-050331`), après arrêt du serveur 2.4.80 resté orphelin
  (PID 14984, la TUI 23812 avait été fermée). Vérifié sur l'artefact déployé : `--version` = 2.4.81,
  `service start` → `served` 2.4.81, puis la même requête lean sur les 12 sessions rend
  **637/637** parts bash avec `metadata.output` (contre 0/637 en 2.4.80) ; `service stop` → port fermé.
  L'entrée d'autostart au login reste installée.

## Deux défauts d'affichage TUI (2026-12-03, 2.4.82)

- **Double marge au-dessus du bloc inspect** : le site d'appel (`routes/session/index.tsx`, `marginTop={1}`)
  et le composant `InspectBatchTree` (`marginTop={1}`) empilaient deux marges ⇒ deux lignes vides.
  Un seul `marginTop` subsiste (celui du composant, même règle que `BlockTool`). Précision : aucun
  outil `inspect_path` n'existe dans la base (requête `json_extract(data,'$.tool')`) ni dans le
  dépôt ; le seul outil `inspect*` est `inspect_batch` (452 parts) — c'est lui qui est corrigé.
- **Pending figé** : `InlineTool` rendait `~ executing / writing…` statique pour tout outil en attente.
  Il rend désormais le `Spinner` commun (glyphe animé par l'horloge d'animation unique), dans la vue
  standard et dans la vue v2 ; l'état d'erreur (`✗`) est conservé.

## Retrait de la troncature d'affichage (2026-12-03, 2.4.83)

- Le correctif 2.4.81 bornait les métadonnées rendues : **c'était une erreur**. Un diff coupé au
  milieu d'un hunk n'est plus un diff — la TUI affichait
  `Error parsing diff: Hunk at line 5 contained invalid line … [tronqué pour l'affichage : 2142 caractères]`
  (capture du 2026-12-03, fichier DECISIONS.md).
- Les champs rendus (`output`, `diff`, `diagnostics`, `files`, `todos`, `answers`, compteurs) sont
  désormais servis **tels quels** ; seules les métadonnées invisibles (snapshots) restent retirées.
- Vérifié sur l'artefact déployé 2.4.83 : le diff exact de la capture (5 638 caractères) est servi
  **à l'identique** (5 638/5 638, `equal: true`, aucun marqueur) ; les 637 parts bash restent servies
  avec leur sortie.

## Messagerie : destination unique et consigne système (2026-12-03, 2.4.84)

- La route humaine `POST /session/:id/mailbox` prenait `to` pour un identifiant **littéral** :
  `to:"parent"` depuis une session racine était stocké pour un destinataire nommé « parent » (200).
  La règle de l'outil `message` est extraite dans `session/message-target.ts` et **partagée** :
  parent réel, enfants directs, co-membre d'un groupe ; un mot-clé sans cible, un identifiant hors
  arbre et un envoi à soi-même sont refusés (400). 9 tests dédiés.
- Preuve sur l'artefact 2.4.84 (instance isolée) : `to` hors arbre → **400**, `to:"parent"` racine →
  **400**, `to:self` → **400** ; envoi à un groupe réel → message **stocké** (`group=grp_…`) et visible
  dans la boîte du destinataire. La livraison exige un provider : en instance isolée elle rend 500
  `ProviderNoProvidersError` après stockage — attendu, pas un défaut de la messagerie.
- Consigne système : `AGENT_MESSAGING_GUIDANCE` est ajoutée au segment **stable** du prompt (donc mise
  en cache avec les instructions), uniquement si `OPENCODE_EXPERIMENTAL_AGENT_MESSAGING` est actif.
  Elle nomme `group_create`, `grp_id` et `message_read` : un agent sait que les groupes existent
  sans avoir à le deviner.

## Superviser le serveur : sortie, redémarrage, watchers (2026-12-03, 2.4.87)

- Constat : un serveur 2.4.84 a vécu 4 h puis disparu **sans une ligne** (ni exception JS, ni événement
  Windows, ni dump WER) ; la TUI est restée sur « Unable to connect. Is the computer able to access
  the url? » parce que rien ne relançait le processus.
- **Journal de vie** (`serve-lifecycle.ts`) : `serve started`, un battement toutes les 5 min
  (uptime + RSS + heap) et `serve exiting` quand la sortie est observable (exit, signaux POSIX).
  Sous Windows, un `TerminateProcess` externe ne laisse aucun handler à la victime : `service stop`
  écrit donc sa demande (pid, port) dans `service.log` avant le signal.
- **Supervision TUI** (`server-supervisor.ts`) : sonde `/global/health` toutes les 15 s, deux échecs
  consécutifs ⇒ `Manager.ensure` sous cooldown de 30 s. Le bootstrap ne sort plus la TUI sur une
  erreur **transitoire** : il réessaie, sinon la supervision n'avait jamais le temps d'agir.
  E2E 2.4.87 : serveur 22028 tué à l'extérieur → TUI vivante, nouveau serveur 22712 en **28,6 s**,
  `service.json` réécrit, ligne « Server stopped answering — restarting it… » affichée.
- **Watchers bornés** : `owner.ts` compte les références (`release`), plafonne à 512 avec un
  avertissement nommé, et ne journalise qu'un **changement** de taille (avant : 10 lignes identiques
  par minute, 250 Ko de journal en 4 h). Les registres agent et MCP libèrent leurs dossiers à la
  disposition de l'instance.
- Reproduire le test de supervision : lancer la TUI, tuer le processus qui écoute 4096, attendre
  ~30 s ; le serveur doit revenir avec un **nouveau** PID et `service status` doit le refléter.

- **Mise à jour 2.4.88 (2026-12-03)** : l'armement automatique d'un sous-dossier est restreint aux
  conteneurs de harnais (`skill/`, `agent/`, `plugin/`) — un arbre de projet ne peut plus monter à
  512 `fs.watch` (constaté : plafond atteint sur `rapport-validations`). Plafond abaissé à **256**,
  avec la liste des dossiers refusés. Supervision ramenée à une sonde **toutes les 5 s** (reprise
  mesurée **6,5 s** contre 28,6 s), et chaque événement (unhealthy/restart/restart-failed) est écrit
  dans `%LOCALAPPDATA%\opencodev2\supervisor.log` — le trou de 4 min du 12:14 devient diagnosticable.
