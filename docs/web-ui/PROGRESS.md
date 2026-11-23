# PROGRESS — version web opencodev2

Seule autorité de statut du programme. `WORKFLOW.md` décrit, ce fichier constate.
Convention héritée de `docs/releases/v2.4.0/`.

État au 2026-10-13. L'écran a été reconstruit après un constat d'échec de conception : voir la
dernière section.

---

## Statut par phase

| phase | statut | gate | preuve |
|---|---|---|---|
| **P0** cadrage & surface API | **FAIT** | G0 ✅ | surface gelée ci-dessous |
| **P1** runtime sans build | **FAIT** (A1-A3 faits) | G1 ✅ | `RUNTIME-ARTIFACTS.md` §1-§3 |
| **P2** squelette UI | **FAIT** | G2 ✅ | `packages/webui`, preuve navigateur ci-dessous |
| **P3** sessions & projets | **FAIT** | G3 ✅ | `packages/webui/src/app.tsx` ; suppression vérifiée par CDP |
| **P4** outils & permissions | **FAIT** | G4 ✅ | rendu testé ; aller-retour live observé en P5 |
| **P5** poids & robustesse | **FAIT** | G5 ✅ | mesures et verdict de reconnexion ci-dessous |
| **P6** livraison | **FAIT** | G6 ✅ | commande unique + mode hors checkout vérifié |

---

## P0 — surface API gelée (G0 ✅)

Mesurée sur le serveur réel le 2026-10-12, port 4702, aucun build préalable.

| endpoint | statut | taille | usage UI |
|---|---|---|---|
| `GET /global/health` | 200 | 34 o | pastille de statut |
| `GET /global/config` | 200 | 19 080 o | préférences globales |
| `GET /global/event` | 200 | `text/event-stream` | événements globaux |
| `GET /event` | 200 | `text/event-stream` | événements d'instance |
| `GET /agent` | 200 | 1 272 853 o | catalogue d'agents |
| `GET /config` | 200 | 156 041 o | config projet + agents |
| `GET /session` | 200 | 22 931 o | liste des sessions |
| `GET /path` | 200 | 211 o | racine / cwd |
| `GET /mode` | 200 | 2 884 o | modes de permission |

Ancrage : `groups/global.ts:63-65,74,83,92,112` · `groups/event.ts:5-19` ·
`sdk/js/src/v2/client.ts:47-89`.

Deux réserves qui pèsent sur la conception de l'UI :

1. **`version: "local"`** en mode source (le versionnement est fixé au build par
   `script/build.ts:19-20`). L'UI ne doit pas afficher la version serveur comme un identifiant
   de build.
2. **`/agent` pèse 1,27 Mo** non compressés. C'est le principal poste de poids du budget P5 :
   la compression HTTP et un chargement paresseux ne sont pas optionnels.

---

## P1 — runtime sans build (G1 partiellement franchie)

**Acquis** : `bun --conditions=browser packages/opencode/src/index.ts serve --port 4702` démarre
sans build et sert l'API. SSE `/event` et `/global/event` deliver `text/event-stream` avec
l'événement `server.connected`. Détail et réserves : `RUNTIME-ARTIFACTS.md`.

**Bloquant découvert et confirmé (A1 fait)** : `packages/sdk/js/package.json:20-22` déclare
`"files": ["dist"]` alors que ses `exports` pointent vers `./src/*.ts`. Mesuré par
`bun pm pack --dry-run` dans `packages/sdk/js` (exit 0) : **7 fichiers, tous sous `dist/`,
aucun `src/`**. Le client que l'UI utilisera ne serait donc pas résolvable une fois installé.
Défaut antérieur à l'initiative web ; il bloque M2 tant qu'il n'est pas tranché.

**Migration de la base vérifiée (A2 fait)** : démarrage source avec `OPENCODE_DB` sur une base
neuve, puis lecture par `bun:sqlite` (exit 0) : **24 migrations appliquées**, 19 tables créées,
de `20260127222353_familiar_lady_ursula` à `20260816133346_part-time-created-index`. Les
migrations sont lues **depuis le disque** au runtime (`storage/db.ts:223-241`, `:268`), 24
fichiers pour 12 032 octets — un paquet de sources sans `migration/**` démarrerait « sain » avec
une base vide. Piège associé : le fichier `.db` ne fait que 4096 o à l'arrêt, tout le schéma
étant dans le `-wal` ; seule la lecture de la base fait preuve.

### Actions ouvertes

| # | action | phase | statut |
|---|---|---|---|
| A1 | ✅ **Fait et corrigé** — `files` inclut `src` ; import vérifié hors dépôt | P1 | **fait** |
| A2 | ✅ **Fait** — base neuve : 24 migrations appliquées, 19 tables créées | P1 | **fait** |
| A3 | ✅ **Fait** — documenté : M2 exige un `bun install` complet, les wasm viennent de `node_modules` | P1 | **fait** |
| A4 | ✅ **Résolu par conception** — l'UI n'importe pas `@opencode-ai/ui` ; M2 livre tout le workspace, donc les imports audio TUI restent intacts | P2 | **fait** |
| A5 | ✅ **Résolu** — la « mort » du serveur était le shell expiré qui emportait son arbre de processus, pas un défaut serveur (confirmé en P5) | P3 | **fait** |

---

## P2 — squelette UI (G2 ✅)

Nouveau package `packages/webui` : Vite + SolidJS, client du SDK uniquement. Aucun import de
`@opencode-ai/ui` ni de `packages/app` — c'est la garde anti-dérive annoncée dans
`WORKFLOW.md` §7, et elle résout **A4** par conception : la question du sort des imports audio
de `@opencode-ai/ui` ne se pose pas, ce package n'est pas une dépendance de l'UI.

| fichier | rôle |
|---|---|
| `vite.config.ts` | proxy dev vers le backend, **pas** d'appel direct |
| `src/client.ts` | `createOpencodeClient`, résolution de l'URL serveur (env → localStorage → même origine) |
| `src/events.ts` | abonnement SSE `/event` via `EventSource`, état connecté/reconnexions |
| `src/app.tsx` | 3 zones : sessions, fil, flux d'événements |
| `src/styles.css` | thème sombre, tokens locaux |

**Choix structurant — proxy plutôt que CORS.** Le CORS du serveur est opt-in
(`server/cors.ts:19`, `opts?.cors?.includes(origin)`), donc une UI servie sur un autre port
serait refusée. Plutôt que d'ajouter une origine autorisée côté serveur — ce qui ferait entrer
l'UI dans la config du backend, contrairement à `WORKFLOW.md` §2 — le dev passe par un proxy
Vite : le navigateur ne parle qu'à `127.0.0.1:5180`, et le backend ignore l'existence de l'UI.

**Preuve G2 (navigateur, 2026-10-12)** — serveur source sur `4096`, UI dev sur `5180` :

- la page se charge, `#root` présent, `src/index.tsx` servi (200, 1561 o) ;
- `/global/health` **à travers le proxy** renvoie `{"healthy":true,"version":"local"}` ;
- l'UI affiche « SSE connecté », et le flux reçoit `server.connected` ;
- clic sur « Nouvelle session » : la session `ses_ecf758ef` apparaît dans la liste **et** le flux
  enregistre en direct `session.created` puis `session.updated` portant cet identifiant, avec des
  `server.heartbeat` intercalés — **sans rechargement de page**.

Le tour synthétique de G2 est donc franchi : les données viennent du SDK et les mises à jour
arrivent par SSE. Le composer s'affiche une fois une session sélectionnée.

**Réserves P2** :

- `EventSource` ne peut pas porter d'en-têtes : un serveur authentifié
  (`OPENCODE_SERVER_PASSWORD`) n'est pas supporté. Limite assumée, à traiter avant P6.
- Les types du SDK v2 sont aplatis (`{ sessionID, parts }`, pas de `path`/`body`) : trois appels
  ont dû être corrigés après le premier typecheck. À retenir pour P3/P4.
- Aucun test automatisé dans ce package : la vérification est manuelle et navigateur.

---

## P3 — sessions & projets (G3 ✅, avec réserve)

Quatre opérations ajoutées à `packages/webui/src/app.tsx` : recherche, renommage, suppression,
changement de répertoire de travail.

**Point d'architecture favorable** : chaque méthode du SDK accepte `directory` en paramètre de
requête (`sdk.gen.ts:3329,3371,3455,3519`) — changer de répertoire ne demande donc **pas** de
reconstruire le client. Le scope est passé à chaque appel (`scope()`), ce qui évite le piège
classique du client figé sur une origine.

### Preuves navigateur (serveur 4096, UI 5180)

| opération | preuve |
|---|---|
| création | session `ses_ecf6e0d4` apparaît dans la liste ; flux : `session.created` + `session.updated` |
| renommage | titre passé à « P3 renommage verifie », visible dans la liste ; flux : `session.updated` |
| recherche | `search=renommage` ne laisse qu'**une** ligne sur 17 — filtrage côté serveur |

### Preuves API (mêmes endpoints que l'UI)

Le bouton de suppression n'a **pas** pu être vérifié au navigateur — voir la réserve ci-dessous —
donc le chemin est prouvé sur l'API, que l'UI appelle à l'identique :

```
GET  /session/ses_ecf6e0d4…          -> titre="P3 renommage verifie"   (le renommage a persisté)
GET  /session?directory=C%3A%5Cjeanluc%5Copencode-fork -> 4 sessions   (le paramètre agit)
DELETE /session/ses_ecf6e0d4…        -> 200
GET  /session/ses_ecf6e0d4…          -> absente
GET  /session?search=renommage       -> 0 résultat
```

### Réserve : `window.confirm` bloquait l'automatisation

La première version demandait confirmation par `window.confirm`. Le clic a ouvert un dialogue
natif que l'outil de pilotage n'a pas pu fermer (`handle_dialog` n'était pas exposé dans cette
session) : l'onglet est resté **bloqué**, y compris après rechargement, navigation vers
`about:blank`, `Entrée` et `Échap`. Le dialogue survit au changement de page.

Correctif appliqué : confirmation **en ligne** (deux clics sur la ligne : « ✕ » puis
« confirmer » / « annuler »), sans dialogue natif. Ce n'est pas un contournement de test, c'est
le bon choix d'interface : un modal natif ne se style pas, ne s'internationalise pas et bloque
tout pilotage automatisé — y compris les tests e2e de P5.

**Conséquence à l'époque** : le parcours de suppression de bout en bout au navigateur n'avait pas
été observé ; il était vérifié au niveau API seulement.

**Vérifié depuis, par CDP** (voir la section « Vérifications par CDP » plus bas) : le parcours
complet est observé, et il confirme que le dialogue natif n'existe plus.

### Vérifications par CDP — méthode

Le pilote navigateur du harnais se connecte au CDP **déjà actif**, c'est-à-dire au navigateur réel
de l'utilisateur, et `browser_use` — l'outil qui permettrait de le basculer sur une instance
isolée — n'est pas exposé dans toutes les sessions. Plutôt que de renoncer ou de polluer le
navigateur de l'utilisateur, l'instance isolée est pilotée **directement par le protocole CDP** :
`fetch http://127.0.0.1:9222/json/list` → `webSocketDebuggerUrl` de l'onglet → WebSocket →
`Runtime.evaluate`. Consigné dans `AGENTS.md`.

Deux pièges rencontrés : `DOM.getDocument` est refusé par cette instance (⇒ construire un `File`
dans la page et déclencher `change`), et le composeur n'existe qu'une fois une session sélectionnée
(⇒ sélectionner d'abord, sinon `composerPresent: false`).

### Parcours de suppression de session — observé (dernier point de P3 fermé)

Session de test créée avec un titre identifiable, puis parcours rejoué dans le navigateur :

| étape | observation |
|---|---|
| liste chargée | la session de test y figure (20 lignes) |
| clic sur la ligne | sélection effectuée |
| **clic sur ✕** | **aucun dialogue natif** ; les boutons `confirmer` et `annuler` apparaissent en ligne |
| clic sur « confirmer » | session retirée : 20 → 19 lignes, `stillThere: false`, aucune erreur |
| contrôle serveur | `GET /session/{id}` → absente |

**Le blocage de P3 est définitivement levé** : ce qui bloquait n'était pas la suppression mais le
dialogue natif, et la confirmation en ligne le remplace sans perte d'ergonomie. Aucune réserve ne
subsiste sur ce parcours.

---

## P4 — outils & permissions (G4 ✅)

Deux ajouts : le rendu des appels d'outils dans le fil, et le panneau d'accord/refus de
permission.

### Contrat réel, relevé et non supposé

| élément | source | forme |
|---|---|---|
| `ToolState` | `types.gen.ts:574-629` | 4 statuts : `pending`, `running`, `completed`, `error` |
| `PermissionRequest` | `types.gen.ts:178-191` | `id`, `sessionID`, `permission`, `patterns[]`, `always[]`, `metadata` |
| événements | `types.gen.ts:2885-2897` | `permission.asked` (properties = `PermissionRequest`), `permission.replied` (properties = `{sessionID, requestID, reply}`) |
| réponse | `sdk.gen.ts:3080` | `permission.reply({ requestID, reply: "once" \| "always" \| "reject" })` |

Détail qui compte : `permission.asked` porte `id`, mais `permission.replied` porte `requestID`.
Le retrait se fait donc sur `requestID`, pas sur `id` — une erreur facile à ne pas voir.

### Décision structurante : extraire la logique en TypeScript pur

`src/view-model.ts` contient les décisions (libellé et titre d'état, contenu du panneau de
détail, réducteur de permissions, actions proposées) ; `app.tsx` ne fait que les afficher.

Raison, et c'est un obstacle réel rencontré : **Bun exige `jsx: "react-jsx"` pour exécuter un
fichier contenant du JSX, Vite exige `jsx: "preserve"`** (c'est `vite-plugin-solid` qui compile).
Les deux ne peuvent pas cohabiter dans un même `tsconfig.json`. Plutôt que de tordre la config de
build pour faire passer un test, tout ce qui mérite d'être vérifié vit en TypeScript sans JSX.

Bénéfice secondaire : les composants deviennent minces, et P5 hérite d'une base testable.

### Preuves

```
bun test   -> 10 pass, 0 fail, 24 expect() calls
bun run typecheck -> exit 0
```

Les tests couvrent : les 4 libellés d'état, le titre présent seulement pour `running`/`completed`,
le panneau de détail qui n'affiche jamais de bloc vide, l'ajout/non-duplication/retrait des
permissions, l'ignorance d'un événement malformé, et l'absence du bouton « toujours » quand le
serveur n'a proposé aucun motif.

Contre-épreuve sur données réelles : la session `ses_f1df9427cffez2wIJPDPTdwZVH` contient
7 parties outil dont un `question` en `error` et un `turn_plan` en `completed` — le cas mixte
visé par le rendu.

### État au moment de P4 — et sa résolution

**Au moment de P4, l'aller-retour live d'une permission (demande affichée → refus → accord) n'avait
pas été observé.** La base ne contenait aucune permission en attente (`GET /permission` → 0), et le
navigateur de pilotage était **bloqué par le dialogue natif** laissé par le code P3 :
`navigate`, `press_key` et `take_snapshot` échouaient tous avec « A dialog is open ».

Ce qui était établi alors : le contrat des événements, la logique de décision (par test), et le
rendu des outils sur des données réelles (par l'API).

**Résolu en P5** — l'aller-retour complet a été observé sur navigateur isolé, refus puis accord,
avec propagation dans le fil. Voir la section « G4 — l'aller-retour de permission, enfin observé ».
Ce paragraphe est conservé comme trace de l'état initial, pas comme réserve ouverte.

**G4 est désormais franchie** : l'aller-retour live a été observé en P5, sur un navigateur
isolé (voir la section P5). Ce qui suit décrit l'état au moment de P4 et la cause du blocage.

**Cause du blocage, levée en P5** : `browser_ensure` réutilisait un CDP déjà actif — celui du
navigateur **natif** de l'utilisateur, pollué par le dialogue de P3 — et ignorait le profil
`isolated` demandé. La parade a été de lancer une instance Chrome dédiée sur un port CDP libre
(9222) puis de basculer le pilote avec `browser_use target=9222`.

---

## P5 — poids & robustesse (G5 ✅)

### Poids, mesuré et non estimé

`bun run --cwd packages/webui build` (vite 7.1.4), exit 0 :

| fichier | brut | gzip |
|---|---|---|
| `index.html` | 0,4 ko | 0,26 ko |
| `assets/index-*.css` | 5,2 ko | 1,50 ko |
| `assets/index-*.js` | 67,4 ko | 16,45 ko |
| **total utile** | **73,0 ko** | **18,2 ko** |

Budget de `WORKFLOW.md` §4 : premier rendu utile < 150 ko compressés, bundle total < 400 ko.
**Respecté avec une marge d'un facteur 8** (18,2 ko contre 150 ko).

**Défaut trouvé et corrigé** : le build produisait une sourcemap de **392 ko** — six fois le
poids du bundle — destinée à être expédiée en production. `vite.config.ts` passe désormais
`sourcemap: mode !== "production"`. Vérifié après correction : `maps: 0`.

### Robustesse — le test a révélé un vrai défaut

Protocole : UI saine, puis arrêt **du seul backend** (Vite laissé vivant), puis redémarrage.

| étape | observation |
|---|---|
| backend tué, +12 s | pastille santé → « serveur injoignable » (sonde 10 s) ; **pastille SSE restait « SSE connecté »** |
| backend redémarré | la pastille SSE restait « connecté » mais **aucun événement neuf n'arrivait plus** |
| permission demandée pendant cette fenêtre | **panneau invisible**, alors que `GET /permission` renvoyait 1 |
| rechargement manuel | panneau affiché aussitôt (le montage relit `/permission`) |

**Défaut** : après une coupure, l'UI se déclarait connectée tout en étant sourde, et une
permission demandée pendant l'interruption ne remontait jamais — un échec silencieux sur un
mécanisme bloquant. Cause : l'UI ne s'abonnait qu'aux événements, sans resynchroniser à la
reconnexion ; le proxy Vite masquait en outre la rupture côté `EventSource`.

**Correctif** : sur transition déconnecté → connecté, l'UI relit `/permission` et la liste des
sessions (`app.tsx`, handler `onState`). Un événement manqué pendant la coupure est ainsi rattrapé.

**Vérifié en P6** : le scénario coupure → reconnexion automatique a été rejoué après le correctif,
sur le serveur unique (l'UI est servie par le serveur, plus de proxy). Serveur tué → « SSE
déconnecté » et « serveur injoignable » ; serveur redémarré → « SSE connecté » avec un **nouvel**
événement `server.connected`, sans rechargement. La réserve est levée ; détail en section P6.

### G4 — l'aller-retour de permission, enfin observé

Sur navigateur isolé, avec un fichier sonde inerte `tmp-perm-test.env` (aucun secret réel) et la
règle serveur `read: {"*.env": "ask"}` :

| étape | preuve |
|---|---|
| demande live | panneau affiché **sans rechargement** ; flux : `permission.asked` `per_130b3d05a001…`, motif `packages\webui\tmp-perm-test.env`, `always: ["*"]` |
| **refus** | `GET /permission` → 0 ; l'outil `read` passe en `error` avec « The user rejected permission to use this specific tool call. » |
| **accord** | panneau affiché par SSE ; clic « Autoriser une fois » → l'outil `read` passe en `completed` et sa sortie contient le contenu du fichier |

**G4 est franchie** : « une permission refusée puis accordée s'affiche dans le fil ».

### Réserve navigateur, désormais documentée

`browser_ensure` **ignore le profil demandé** dès qu'un CDP est déjà actif : il s'est connecté au
navigateur natif de l'utilisateur (port 9223) et a répondu `isolated` sans effet. Parade qui
fonctionne : lancer une instance dédiée
(`chrome.exe --remote-debugging-port=9222 --user-data-dir=%LOCALAPPDATA%\McpBrowserProfiles\chrome`)
puis `browser_use target=9222`.

**Piège à retenir** : ne jamais laisser un `window.confirm` dans du code destiné à être piloté ;
le dialogue a survécu au rechargement, à `about:blank`, à `Entrée` et à `Échap`, et n'était
fermable par aucun outil disponible.

### Couverture de test — réserve levée

La réserve initiale était : les tests couvraient `view-model.ts` mais **pas les composants**.
Elle est levée. État final : **22 tests, 2 fichiers, exit 0** — 10 sur la logique de décision,
12 sur le rendu réel des composants (montage dans un DOM jsdom).

Deux obstacles ont dû être franchis, et les deux sont mesurés :

**1. Bun ne peut pas exécuter de JSX ici.** Bun exige `jsx: "react-jsx"`, Vite exige
`jsx: "preserve"` ; les deux ne partagent pas un `tsconfig`. J'ai tenté
`bun test --tsconfig-override tsconfig.test.json`, deux fois, avec un fichier en `extends` puis
autonome : Bun signale un « directory mismatch » sur l'override et continue de résoudre
`react/jsx-dev-runtime`. **Bun ignore donc l'override pour le source JSX.** D'où le passage à
**Vitest**, qui réutilise le transform JSX de Vite et fait disparaître le conflit par
construction — c'est aussi l'outil standard pour un projet Vite.

**2. `vite-plugin-solid` seul casse la suite.** Bissection : config minimale → 10 tests passent ;
même config **plus `plugins: [solid()]`** → échec sur
`Cannot find module '@testing-library/jest-dom/vitest'`, **même pour un fichier sans JSX ni DOM**.
Le plugin attend ce paquet : l'installer satisfait l'import (`@testing-library/jest-dom@7.0.1`),
et fournit au passage les matchers DOM.

**3. Le HMR de Solid casse le rendu.** Une fois le point 2 réglé :
`TypeError: … Received 'file:///@solid-refresh'` — solid-refresh injecte un module que le runner
ne peut pas résoudre comme nom de fichier. Corrigé par `solid({ hot: mode !== "test" })` :
le rafraîchissement à chaud reste actif en développement, désactivé sous Vitest.

Les composants ont été extraits dans `src/components.tsx` (`ToolCall`, `PermissionPanel`) —
présentationnels, sans accès au client ni aux signaux — précisément pour être testables.
`app.tsx` ne fait plus que les câbler.

---

## P6 — livraison (G6 ✅)

### Ce qui a été construit

Le serveur ne savait servir que les assets embarqués au build ou **un proxy vers `UI_UPSTREAM`**
(`ui.ts:78-108`) : aucun moyen de servir une UI locale. Trois ajouts :

| fichier | ajout |
|---|---|
| `src/effect/runtime-flags.ts` | drapeau `webUiDir` ← `OPENCODE_WEB_UI_DIR` |
| `src/server/shared/ui.ts` | `serveDirectoryUIEffect` + `resolveWithinRoot` |
| `src/server/routes/instance/httpapi/server.ts:188` | passe `webUiDir` à `serveUIEffect` |
| `script/web.ts` | lanceur : construit l'UI si absente, puis démarre le serveur |
| `package.json` | `bun run web` (et `--rebuild`) |

Précédence : dossier explicite > assets embarqués > proxy. Un dossier demandé est une intention
explicite de l'opérateur ; il ne doit pas être silencieusement ignoré.

### Preuves

```
GET /                        -> 200  text/html      393 o   (#root présent)
GET /assets/index-*.js       -> 200  text/javascript 68 996 o
GET /une/route/inconnue      -> 200  index.html     (repli SPA)
GET /assets                  -> 200  index.html     (un dossier n'est pas un fichier)
```

Traversée de chemin, trois formes encodées, testées avec `curl --path-as-is` :

```
/%2e%2e%2f%2e%2e%2fWindows/win.ini -> 200 393 o | fuite=False
/..%2f..%2fWindows%2fwin.ini       -> 200 393 o | fuite=False
/%2e%2e/%2e%2e/Windows/win.ini     -> 200 393 o | fuite=False
```

Les trois retombent sur `index.html` : la traversée est refusée, et le contenu de `win.ini`
n'apparaît jamais. Le 200 est le repli SPA, pas une fuite — c'est vérifié sur le corps, pas sur
le code de statut.

### Bug trouvé et corrigé pendant la livraison

Première version : `GET /` renvoyait **500 sans corps ni trace**. Cause : pour `/`, le chemin
résolu est le dossier `dist` lui-même ; `existsSafe` renvoie vrai (un dossier existe), puis
`readFile` sur un dossier produit un défaut non typé. Corrigé en traitant les dossiers comme
« pas un fichier » et en garantissant qu'aucune lecture ne peut plus remonter en 500 : toute
lecture impossible retombe sur `index.html`, et un `index.html` illisible donne un 404.

### Réserve de P5 levée : reconnexion SSE observée

Scénario rejoué, serveur unique (l'UI est servie par le serveur, plus de proxy) :

| étape | observation |
|---|---|
| serveur tué, +15 s | « SSE déconnecté », « serveur injoignable », « connexion perdue, nouvelle tentative… » |
| serveur redémarré, +20 s | **« SSE connecté »** et un **nouvel** `server.connected` dans le flux, sans rechargement |

L'UI se réabonne seule et resynchronise. La réserve de P5 est levée.

### A1 — corrigé, et la correction est prouvée

`packages/sdk/js/package.json` déclarait `"files": ["dist"]` alors que ses `exports` pointent vers
`./src/*.ts` : le tarball publié ne contenait pas ce que ses propres `exports` annonçaient.

Correction : `files` inclut désormais `src`. Vérifié que `src` est autonome — aucun import vers
`@opencode-ai/*` ni remontée hors de `src` (seule dépendance externe : `cross-spawn`, déclarée).

Preuve, par `bun pm pack` puis installation **hors du dépôt** :

```
Total files: 46  (src/** inclus)      Packed size: 112,33 KB
$ bun add opencode-ai-sdk-1.15.10.tgz --cwd <temp>
installed @opencode-ai/sdk@…tgz — 7 packages installed
$ bun run probe.ts
IMPORT OK, createOpencodeClient = function
```

Avant la correction, cet import échouait. Le défaut était antérieur à l'initiative web.

### A1 — correction d'une affirmation trop rapide sur la publication

J'ai d'abord écrit que « tant que le paquet SDK n'est pas republié sur npm, un consommateur externe
installera l'ancienne version cassée », en laissant entendre que le fork disposait d'un chemin de
publication pour ce paquet. **C'est faux, et la lecture le montre.**

`packages/opencode/script/publish-fork.ts` publie exclusivement le scope `@lux-tech/opencode-ai` :

| ce qu'il publie | source |
|---|---|
| `@lux-tech/opencode-ai-<plateforme>` | `dist/opencode-*/` contenant un binaire (lignes 27-70) |
| `@lux-tech/opencode-ai` (méta) | `dist/opencode/` (lignes 72-126) |

Les seuls `npm publish` du dépôt sont à ses lignes 59 et 115, tous deux dans ce scope. Le SDK
s'appelle `@opencode-ai/sdk` — **un autre scope**, jamais mentionné par le script, consommé
uniquement en `workspace:*` par `packages/opencode`, `packages/webui` et la racine.

**Conséquence, en trois points :**

1. **A1 n'a jamais affecté la publication de ce fork** : le défaut était réel dans le dépôt
   (le paquet était incohérent avec ses propres `exports`), mais aucun flux de ce dépôt ne
   publiait ce paquet.
2. **La correction n'exige donc aucune action de publication de notre part.** Il n'y a pas de
   « republier le SDK » à attendre : ce dépôt ne l'a jamais publié.
3. **Ce qui reste hors de notre contrôle** : si `@opencode-ai/sdk` est publié, c'est en amont,
   par le projet d'origine. Notre correction est locale à ce dépôt.

**Ce que cela change pour l'initiative web** : rien sur le fond — M2 passe par une copie de
sources, pas par le SDK publié. Le tableau de bord est simplement plus exact : il n'y a pas de
dette de publication à traiter ici.

### M2 — le mode hors checkout, vérifié

`WORKFLOW.md` §3 supposait qu'un paquet de sources suffirait. **C'est faux, et c'est mesuré** :
`packages/opencode` est `"private": true` et dépend de six paquets internes en `workspace:*`
(`core`, `llm`, `plugin`, `sdk`, `ui`, `script`). Le publier seul est impossible — aucun de ces
paquets n'est publié. M2 passe donc par une **copie complète des sources**, pas par un paquet.

Procédure vérifiée de bout en bout, hors du dépôt git :

```
robocopy <dépôt> <cible> /E /XD node_modules .git dist .artifacts
bun install --cwd <cible>      -> 2305 packages installed, exit 0, 153 s
bun run script/web.ts          -> construit l'UI sur place, puis sert
```

Résultat observé sur la copie (port 4097) :

```
HEALTH M2 OK {"healthy":true,"version":"local"}
[web] interface servie depuis …\opencode-web-m2\packages\webui\dist
GET / => 200  text/html  393 o   (#root présent)
```

Le serveur démarre et sert l'UI **sans dépôt git** : c'est le critère de G6. Coût mesuré : 153 s
d'installation, ~3,1 Go pour la copie complète — à savoir avant de promettre M2 comme léger.

**G6 est franchie.** Ce qui suit décrit l'état antérieur, conservé pour la trace.

### Historique — pourquoi M2 était bloqué

A1 rendait le SDK inutilisable une fois publié, donc tout paquet qui en dépendait. Traiter A1
était le préalable ; c'est fait, et M2 est livré par copie de sources.

---

## Non-régression large — vérifiée, échecs antérieurs prouvés

`AGENTS.md` impose de relancer **toutes** les suites voisines après une vague d'implémentation, pas
seulement la suite ciblée (précédent v2.4.0 : H1 avait rendu actif un défaut dormant de H4, visible
seulement dans `step-git-spawn.test.ts`). Ce chantier avait modifié `server/shared/ui.ts`,
`effect/runtime-flags.ts` et le routeur httpapi ; je n'avais lancé que `httpapi-ui.test.ts`.

### Mesure

```
bun test --timeout 30000 test/server test/flag
-> 288 tests, 256 pass, 17 skip, 15 fail   (165 s)
```

### Les échecs ne sont pas de ce chantier — prouvé, pas supposé

Les 15 échecs touchaient le middleware d'autorisation, le middleware d'erreur, mcp, provider et
`project.initGit` — aucun fichier que j'ai modifié. Une impression ne suffit pas, donc :

1. **Relance isolée** des 4 fichiers concernés : les échecs persistent hors parallélisme
   (7 échecs ; les 8 autres du lot étaient donc des effets d'ordonnancement).
2. **Retour temporaire** de mes trois fichiers serveur au commit parent `3929a26eb`
   (`git checkout 3929a26eb -- <fichiers>`), puis relance des mêmes 4 fichiers :

| fichier | avec mes modifications | sans mes modifications |
|---|---|---|
| `httpapi-authorization.test.ts` | 8 pass / 1 fail | **8 pass / 1 fail** |
| `httpapi-error-middleware.test.ts` | 0 pass / 4 fail | **0 pass / 4 fail** |
| `httpapi-instance-context.test.ts` | 7 pass / 1 fail | **7 pass / 1 fail** |
| `project-init-git.test.ts` | 1 pass / 1 fail | **1 pass / 1 fail** |

**Comptes identiques.** Les modifications ont ensuite été restaurées (`git checkout HEAD --`),
arbre de travail propre. Conclusion : **aucune régression introduite par ce chantier.**

### Ce que sont ces échecs antérieurs

Ils sont **dépendants de l'environnement**, pas du code. Indice net relevé dans
`project-init-git.test.ts` : l'endpoint renvoie `worktree: "C:\Users\jeanl"` et `id: "global"`
là où le test attend un bac à sable temporaire et un identifiant dérivé — l'isolation du test ne
tient pas dans cet environnement. `httpapi-error-middleware.test.ts` échoue 4 fois sur 4, ce qui
suggère une dépendance structurelle du même ordre.

**Ils ne sont pas traités ici** : ce sont des défauts préexistants du dépôt, hors du périmètre de
l'initiative web, et les corriger demanderait de comprendre leur dépendance d'environnement. Ils
sont signalés pour qu'ils ne soient pas attribués à ce chantier plus tard.

---

## Lot suivant — pièces jointes (livré)

Le manque identifié pour qu'un agent généraliste soit utilisable au quotidien. Contrat **relevé**,
pas inventé : une pièce est une partie de message `{ type: "file", mime, filename, url }`
(`packages/sdk/js/src/v2/gen/types.gen.ts:2126`), et `url` porte une **data URL** — c'est ce que
fait l'app existante (`packages/app/src/components/prompt-input/build-request-parts.ts:188-192`,
`url: attachment.dataUrl`, construite par `FileReader.readAsDataURL`).

### Ce qui a été livré

| fichier | rôle |
|---|---|
| `src/attachments.ts` | décisions **pures** : bornes par type, validation, libellés de taille, construction de la partie |
| `src/attachments.test.ts` | 16 cas sur ces décisions |
| `src/app.tsx` | lecture des fichiers (`FileReader`), liste des pièces en attente, retrait, envoi, rendu dans le fil |
| `src/styles.css` | vignettes, tailles, input fichier masqué |

**Choix de conception** : la partie pure est isolée du DOM, comme `view-model.ts` en P4. `FileReader`
reste dans le composant ; tout ce qui décide (borne applicable, refus, libellé) est testable sans
navigateur.

**Détail qui aurait cassé un test** : l'input fichier est masqué par une **classe** (`.hidden-input`)
et non par un attribut `style="display:none"`. Un input absent du rendu n'est pas remplissable par
un outil de pilotage — c'est exactement le piège qui avait bloqué P4 avec `window.confirm`.

**Autre détail** : `input.value` est remis à zéro après chaque sélection, sinon attacher deux fois
le même fichier ne déclenche aucun `change` et la seconde pièce n'apparaît jamais.

### Preuve

```
vitest run     -> 4 fichiers, 52 tests, exit 0   (+16 pour ce lot)
tsgo --noEmit  -> exit 0
vite build     -> exit 0
```

Poids après ce lot : **74,15 ko brut / 18,32 ko compressés** pour le JS, 1,74 ko pour le CSS —
soit **20,1 ko compressés** au total, contre un budget de 150 ko. Le lot coûte ~1,9 ko compressés.

### Vérification du contrat contre le serveur réel (faite)

Le contrat est la partie que j'avais **déduite en lisant le code** — donc la plus susceptible
d'être fausse. Vérifiée contre le serveur réel, session de test créée puis supprimée :

```
POST /session                                    -> 204 session créée
POST /session/{id}/prompt_async
  parts = [ {type:"text",…}, {type:"file", mime:"image/png",
             filename:"pj-test.png", url:"data:image/png;base64,…"} ]
                                                 -> 204
GET  /session/{id}/message
  partie stockée : type=file mime=image/png filename=pj-test.png
                   url commence par « data:image/png;base64, » : True
                   url longueur 118 (préservée à l'octet près)
                   id attribué par le SERVEUR : prt_1311fb3b9001UuGi66PWN0m10T
```

**Le serveur accepte la partie et l'attribue lui-même son `id`** — ce qui confirme que le choix de
ne pas en envoyer côté client était le bon, et pas seulement plausible.

### Vérification du parcours d'envoi — observée par CDP (réserve levée)

**Le parcours complet a été observé dans un vrai navigateur**, sur le Chrome isolé, en pilotant
l'instance **directement par le protocole CDP** (`Runtime.evaluate` sur le WebSocket de l'onglet) —
le pilote MCP du harnais restant verrouillé sur le navigateur réel de l'utilisateur, et
`browser_use` n'étant pas exposé dans cette session. Le détour par CDP est consigné dans
`AGENTS.md`.

| étape | observation |
|---|---|
| sélection d'une session | le composeur apparaît : `composerPresent: true`, `attachInputPresent: true`, `attachLabelPresent: true`, bouton Envoyer désactivé (rien à envoyer) |
| pose du fichier | `File` construit dans la page puis `change` déclenché |
| liste en attente | `pendingCount: 1`, texte « pj-probe.png 70 o », **vignette présente**, aucune erreur, **bouton Envoyer désormais actif** |
| envoi | clic effectué |
| fil | `pendingCount: 0` (liste vidée), **`filePartsInThread: ["pj-probe.png"]`**, aucune erreur |

**Un détail qui confirme le code** : l'étape de pose rapporte `0 élément(s)` dans `input.files`.
Ce n'est pas un échec — c'est **mon handler qui remet `input.value` à zéro** pour permettre de
rattacher deux fois le même fichier, ce qui vide `.files`. La liste en attente prouve que le
fichier avait bien été capturé avant.

**Ce qui n'est pas exercé** : le sélecteur de fichiers natif du navigateur. Le `File` est construit
dans la page ; tout le code applicatif (`onChange` → validation → `FileReader` → liste → envoi) est
exercé, mais le dialogue natif ne l'est pas — et il n'est pas notre code.

**Effet de bord, nettoyé** : l'envoi a injecté un message de test dans une session réelle. Le tour
qu'il a déclenché a été interrompu (`abort`), le message utilisateur et la réponse partielle
supprimés (`DELETE` 200), la session rendue à **0 message**. Le refus initial (409
`SessionBusyError`) est ce qui a imposé l'interruption préalable.

---

## Lot suivant — surface « Statut » et panneaux à onglets (livré)

Deux manques comblés d'un coup, et ils venaient du même endroit.

**1. La charte prévoyait cinq surfaces, quatre existaient.** La cinquième —
« Statut : modèles/providers, MCP, watchers, santé serveur — visible en un clic » — n'avait jamais
été construite. Elle est livrée.

**2. La disposition demandée par l'utilisateur prévoit *plusieurs* panneaux à droite** ; il n'y
avait qu'un flux d'événements occupant toute la colonne. Le panneau de droite est désormais à
**onglets** : Événements · Permissions · Statut.

### Contrat relevé pour la surface Statut

| élément | source | forme |
|---|---|---|
| statut MCP | `types.gen.ts:1976-2002` | 5 états : `connected`, `disabled`, `failed`, `needs_auth`, `needs_client_registration` |
| appel | `sdk.gen.ts:2255` | `client.mcp.status({ directory? })` |
| config | `sdk.gen.ts:751` | `client.config.get({ directory? })` — porte `model`, `agent`, `mcp` |

### Ce qui a été livré

| fichier | rôle |
|---|---|
| `src/status.ts` | décisions **pures** : libellés, tonalités, comptages, composition des lignes |
| `src/status.test.ts` | 22 cas |
| `src/components.tsx` | `StatusPanel` (présentationnel) |
| `src/app.tsx` | onglets, chargement du statut, bascule automatique |
| `src/styles.css` | onglets, lignes de statut, liste MCP |

**Décision de conception qui compte** : un serveur MCP `disabled` a la tonalité `off` et **non**
`error`. Un serveur volontairement désactivé n'est pas une panne ; les confondre ferait crier
l'interface pour rien, et une interface qui crie pour rien n'est plus lue.

**Une permission en attente devient une ligne du statut, et elle vient en second** — juste après le
serveur. C'est bloquant, donc ça se voit même depuis un autre onglet.

**La demande de permission ouvre son onglet automatiquement.** Le panneau complet a été **retiré du
fil** (le chat reste au milieu, comme demandé) ; sans cette bascule, une demande bloquante aurait pu
attendre dans un onglet fermé. Le compteur reste visible sur l'onglet et dans la barre supérieure.

### Preuve

```
vitest run     -> 5 fichiers, 74 tests, exit 0   (+22 pour ce lot)
tsgo --noEmit  -> exit 0
vite build     -> exit 0
```

Poids : **78,20 ko brut / 19,51 ko compressés** (JS) + 1,99 ko (CSS) = **21,5 ko compressés**,
contre un budget de 150 ko. Ce lot coûte ~1,4 ko compressés.

### Vérification du rendu — observée par CDP (réserve levée)

Le DOM a été lu dans le Chrome isolé, par le protocole CDP (voir la section du lot précédent pour
la méthode). Résultat brut :

```
onglet cible : http://127.0.0.1:4096/ | opencodev2
--- état initial ---
{"title":"opencodev2","tabs":["Événements","Permissions","Statut"],"activeTab":"Événements",
 "sse":"SSE connecté","composerPresent":false,"attachInputPresent":false,
 "sessionRows":19,"errorText":null}
--- clic sur l'onglet Statut ---
{"activeTab":"Statut",
 "statusLines":["Serveurjoignable (local)","Modèleopencode-go/deepseek-v4.1-flash",
                "Agents29","MCP6/7 connectés"],
 "mcpRows":["agent-toolsconnecté","computer-useconnecté","llm-memory-toolconnecté",
            "mcp-terminalconnecté","sandboxdésactivé","secret-vaultconnecté",
            "web-browserconnecté"]}
--- onglet Permissions ---
{"activeTab":"Permissions","body":"Aucune permission en attente."}
```

**Ce que cela établit** : les trois onglets existent et le clic bascule bien (`activeTab` suit) ;
le panneau Statut affiche les **vraies** valeurs — serveur joignable, modèle résolu depuis la
config, **29 agents déclarés**, **6 serveurs MCP sur 7 connectés** — et la liste MCP nomme chaque
serveur avec son état. `sandbox` apparaît **désactivé** en tonalité neutre, ce qui est précisément
la distinction voulue : un serveur désactivé n'est pas une panne.

**Ce que cela confirme aussi** : le composeur est absent tant qu'aucune session n'est sélectionnée
(`composerPresent: false`), ce qui est le comportement attendu — et c'est ce qui a imposé de
sélectionner une session pour vérifier les pièces jointes.

**Non exercé** : l'onglet Permissions avec une demande réellement en attente (il n'y en avait
aucune) ; seul son état vide est observé.

---

## Surface « Conversation » vérifiée sur données réelles (par CDP)

C'était la surface la plus importante et la moins vérifiée : la liste des sessions, les onglets, le
panneau Statut, l'attachement et la suppression l'étaient, mais **qu'un fil réel s'affiche** ne
l'était pas — alors que c'est précisément ce sur quoi porte l'arbitrage.

Session réelle sélectionnée dans l'interface (`ses_f1df9427…`, celle qui contient un appel d'outil
en erreur et un abouti), puis lecture du DOM :

```
messageCount : 8
roles        : user, assistant, user, user, assistant, user, assistant, user
textParts    : 6
toolParts    : 2
toolNames    : question, turn_plan
toolBadges   : erreur, terminé
toolClasses  : "tool error", "tool completed"
composerPresent : true
emptyMessage : null
```

Puis dépliage du premier appel d'outil :

```
details   : 1
preBlocks : 2      (entrée + erreur)
chevron   : ▾      (l'état replié était ▸)
```

**Ce que cela établit** : les messages se rendent avec leurs rôles, le texte s'affiche, les appels
d'outils apparaissent **avec le bon badge d'état** — `erreur` sur un `question` en échec, `terminé`
sur un `turn_plan` abouti, la classe CSS suivant le statut — et le panneau de détail s'ouvre au
clic avec ses blocs. C'est le contrat de P4 vérifié non plus par test unitaire mais **sur des
données réelles, dans le navigateur**.

**Note de méthode** : le relevé contient `error: "questionerreur▸"`. Ce n'est **pas** une erreur du
fil — mon sélecteur `.thread .error` a matché l'élément `.badge.error` de l'outil en échec. Le
sélecteur est trop large, pas l'affichage fautif.

---

## Refonte visuelle — système de design repris de DSH (livré)

Demande de l'utilisateur : « recopie ou inspire-toi de celui de dsh, actuellement en local ».
DSH = **DeepSeek Harness**, présent localement dans `C:\jeanluc\` : `dsh-anchored-standard` (dépôt),
`dsh-plugins` (`dsh-identite`, `dsh-ux`, `DSH-better-sidebar`, `dsh-TUI`…), et trois artefacts de
design directement exploitables.

### Sources relevées

| artefact | ce qu'il contient |
|---|---|
| `dsh-identite-visuelle.html` | le système complet : jetons, typographies, composants (barre de titre, sidebar, onglets, carte modèle) |
| `dsh-sidebar-proposition.html` | la structure de sidebar : arborescence workspace → sessions, pastille d'état, compteurs |
| `dsh-plugins/dsh-identite/design-2026-08/RECOMMANDATIONS.md` | la refonte **validée** : « bord à bord », et une correction de contraste WCAG chiffrée |

### Trois décisions reprises

**1. Les jetons DSH, à l'identique** — palette bleu-nuit (`#06070b` → `#141926`), marque indigo
`#4d7cfe` → violet `#7c5cff`, accent cyan `#22d3ee`, dégradés `--grad-brand` / `--grad-active`.
Typographies Space Grotesk / Inter / JetBrains Mono, chargées comme DSH le fait.

**2. « Bord à bord »** — `RECOMMANDATIONS.md` rejette explicitement les « cartes flottantes »
(gouttière 8 px, rayon 10 px, bordure en verre) au profit de panneaux occupant toute leur piste,
séparés par un filet d'1 px. Appliqué : `--radius-panel: 0px` sur sidebar, conversation et
panneaux ; les commandes gardent leur arrondi.

**3. La leçon de contraste, PAS la valeur.** C'est le point qui compte, et je ne l'ai pas recopié
à l'aveugle : DSH a mesuré que **son propre** texte tertiaire échouait au WCAG AA (3,55:1) et l'a
relevé à 4,73:1. Sa valeur d'origine, `--text-3: #5d6679`, donne **3,41:1 sur `--bg-1`** — donc
insuffisante. Reprendre la valeur aurait reproduit le défaut que DSH documente comme corrigé.
La valeur retenue est `#6f7a92`, calculée à **4,54:1** sur `--bg-1`.

### Vérification — styles calculés, pas présence dans le fichier

Un jeton peut être déclaré et écrasé ; une règle peut ne matcher aucun élément. Le contrôle porte
donc sur le style **calculé**, lu par CDP :

```
--bg-0: #06070b   --brand-1: #4d7cfe   --brand-3: #22d3ee
--text-1: #e9edf6  --text-3: #6f7a92   --radius-panel: 0px
--grad-active: linear-gradient(90deg, rgba(77,124,254,.16), rgba(124,92,255,.07))

rayon calculé : sidebar 0px | panels 0px | thread 0px
charpente     : 264px 615px 320px          (264px = largeur de sidebar DSH)
polices       : Inter / Space Grotesk / JetBrains Mono, toutes trois chargées (font.check)
halo d'ambiance : radial-gradient présent sur body
session active : dégradé horizontal + filet 2px #4d7cfe + titre blanc
```

### Ce que la refonte ne fait pas

Elle ne change **aucune structure** : les classes, le composant et la logique sont intacts —
`styles.css` et `index.html` seulement. Les 74 tests passent sans modification, ce qui est le
signe que rien de fonctionnel n'a bougé.

### Réserve

Les **typographies viennent de Google Fonts**, donc d'un accès réseau. C'est ce que fait DSH, mais
pour un outil local c'est une dépendance à assumer : hors ligne, les piles de repli déclarées
(system-ui, Segoe UI, Consolas) prennent le relais sans casser la mise en page. À arbitrer si
l'interface doit fonctionner en réseau coupé.

**Le rendu n'a pas été jugé à l'œil** — il a été mesuré. Les valeurs sont conformes aux jetons
DSH, mais l'appréciation esthétique appartient à l'utilisateur, qui a la fenêtre ouverte.

---

## Reproduction des composants DSH (livré)

Correction d'une erreur de ma part, signalée par l'utilisateur : « la consigne n'était pas juste de
recopier les valeurs mais aussi de reproduire les composantes de l'interface ». Le lot précédent
avait repris le **vocabulaire** (les jetons) sans la **grammaire** (les composants). C'est réparé.

### Ce qui a été reproduit, et d'où

Chaque composant correspond à une classe du balisage de référence — `dsh-identite-visuelle.html`
et `dsh-sidebar-proposition.html` — pour que la structure suive la même grammaire, pas seulement
la même palette.

| composant | source | structure reproduite |
|---|---|---|
| `TitleBar` | `.titlebar` | 3 feux, logo SVG à dégradé, produit, badge de version, séparateur, contexte |
| pastille d'environnement | `.env` + `.pulse` | LED colorée selon l'état (connecté / interrompu / injoignable) |
| `Brand` | `.brand` + `.brand-name small` | logo, nom, signature courte en capitales espacées |
| `SectionLabel` | `.sectionHeader` | libellé capitalisé + filet qui court jusqu'au bord |
| `FolderRow` | `.folderRow` | chevron rotatif, écusson dossier SVG, nom, compteur |
| `SessionRow` | `.sessionRow` | pastille d'état, titre, **temps relatif**, actions au survol |
| guide d'arborescence | `.tree-a .sessions::before` | filet vertical 1px en dégradé + tirets par ligne |
| `ModelCard` | `.model-card` | LED, nom du modèle, sous-ligne d'informations |
| `ChatMessage` | `.chat-msg` + `.avatar` + `.bubble` | avatar, bulle, rôle porté par la classe |
| `StatusBar` | `.statusbar` + `.s-item` + `.s-right` | éléments à gauche, poussés à droite |
| charpente | `.app` | 3 rangées : barre de titre / contenu / barre d'état |
| motif signature | `motif: 'node-grid'` | grille de nœuds en fond de conversation |

### Un composant a dû être construit, pas copié

Les **temps relatifs** (« now », « 23h », « 1d ») n'existaient pas dans le code. `src/time.ts`,
pur et testé (9 cas). Un défaut y a été trouvé **par le test** : à exactement 7 jours, ma condition
`<` renvoyait une date alors que le commentaire disait « au-delà d'une semaine ». Corrigé dans le
code, pas dans le test — le test avait raison.

### Vérification — rendu dans le DOM, pas présence dans le CSS

Un sélecteur peut exister dans la feuille de style sans qu'aucun élément ne le porte. Le contrôle
porte donc sur le DOM, lu par CDP :

```
barre de titre : titlebar=true, feux=3, logo=true, produit="opencodev2",
                 version="local", separateur="—", contexte="opencode-fork",
                 pastille="session locale · connecté", LED=true
sidebar        : brand=true, signature="agent généraliste",
                 newSession="+ Nouvelle session", sectionLabel="Sessions 19",
                 folderRow=true (chevron, écusson SVG, "opencode-fork", count=19),
                 sessionRow=19, première : pastille + « 6h »
guide          : ::before → width 1px, linear-gradient(…)      ← l'arborescence est dessinée
carte modèle   : "opencode-go/deepseek-v4.1-flash" / "mcp 6/7 · agents 29", LED=true
fil            : 8 bulles, avatars ["MOI","OC",…], 2 outils, badges ["erreur","terminé"]
barre de saisie: ci-model="opencode-go/deepseek-v4.1-flash", textarea, joindre, "Envoyer"
barre d'état   : présente, éléments gauche et droite
charpente      : rows "46px 519px 26px", areas "top top top" / "side thread panels" / "status status status"
```

### Fausse alerte, signalée

Le premier relevé donnait `bulles: 0`. J'ai failli conclure que les bulles ne se rendaient pas —
en réalité j'avais cliqué **la session que j'avais vidée** lors du nettoyage du test de pièces
jointes. Vérifié sur une session avec du contenu : 8 bulles. C'est la seconde fois dans la session
qu'une cible mal choisie produit un faux négatif ; c'est exactement le genre d'erreur qui fait
« corriger » ce qui marche.

### Non reproduit, et pourquoi

Les composants de DSH sans équivalent ici : barre d'onglets de fichiers, bloc de code colorisé,
et les cartes de sa « boîte à outils » (palette, typographie, principes) — ces dernières sont des
planches de présentation, pas des composants d'application.

---

## Réserves ouvertes

Une seule, ouverte par la refonte de l'écran. Les trois réserves précédentes sont closes, chacune
par une mesure :

- **F1** (P1, medium) — « hypothèse sources publiées exécutables non vérifiée pour M2 » :
  **close**. M2 a été exécuté de bout en bout hors du dépôt git (copie des sources, `bun install`
  2 305 paquets en 153 s, serveur démarré, UI servie). L'hypothèse du workflow était d'ailleurs
  fausse : ce n'est pas un paquet mais une copie qui fonctionne. Voir la section P6.
- **F2** (P5, low) — « budget de poids non mesuré » : **close**. Mesuré : 73 ko brut,
  **18,2 ko compressés** (JS + CSS + HTML), contre un budget de 150 ko. `/agent` (1,27 Mo) est un
  souci serveur, pas client : l'UI ne l'appelle pas.
- **F3** (P3, low) — « cause de la mort du serveur après sonde SSE » : **close**. L'expiration du
  shell emporte son arbre de processus ; un serveur lancé par `Start-Process` depuis ce shell meurt
  avec lui. Ce n'était pas un défaut du serveur. Consigné dans `AGENTS.md`.
- **F4** (refonte, medium) — « la cible de l'écran n'est pas validée par l'utilisateur » : **close**.
  La cible a été revue **section par section** avec l'utilisateur, qui en a validé la structure (7
  sections, normatives) et tranché deux points : la cible se purge des comptes rendus de lot, et
  `packages/webui` remplace `packages/app` comme interface embarquée. Ce qui subsiste n'est plus une
  réserve de conception mais une appréciation : **le rendu n'a pas encore été jugé à l'œil** par
  l'utilisateur — les captures ont servi à ma vérification, pas à la sienne.

---

## Lot suivant — authentification du serveur (livré)

**La limite déclarée en P2 est levée.** Elle disait : « `EventSource` ne peut pas porter
d'en-têtes, donc un serveur authentifié n'est pas supporté ». C'était vrai du canal, pas de la
capacité — le serveur prévoit un repli.

### Contrat relevé

| élément | source | fait |
|---|---|---|
| exigence | `server/auth.ts:24-25` | authentification requise ssi `OPENCODE_SERVER_PASSWORD` est défini et non vide |
| vérification | `server/auth.ts:28-32` | `username` (défaut `opencode`) **et** mot de passe doivent correspondre |
| format | `server/auth.ts:41` | `Basic ${base64(username:password)}` |
| canal principal | `authorization.ts:78-79` | en-tête `Authorization: Basic …` |
| **repli** | `authorization.ts:74-83` | `?auth_token=<base64>` — commentaire du code : « the query fallback exists for clients that cannot set headers (app bootstrap, PTY WebSocket) » |

Le repli par requête est exactement prévu pour `EventSource`. Il est employé **pour le SSE
uniquement** : un identifiant en paramètre d'URL finit dans les journaux d'accès, ce n'est pas un
canal à généraliser.

### Ce qui a été livré

`src/auth.ts` — helpers purs : `toBase64`, `basicToken`, `hasCredentials`, `authHeaders`,
`withAuthToken`. `client.ts` passe les en-têtes au SDK et à la sonde de santé ; `events.ts` ajoute
`auth_token` à l'URL du flux ; l'UI expose un formulaire d'identifiants dans la barre supérieure.

**Piège traité** : `btoa` seul lève une `InvalidCharacterError` dès qu'un caractère sort de
Latin-1 — un mot de passe accentué aurait cassé l'authentification sans message clair. `toBase64`
encode donc en UTF-8 avant `btoa`, et un test vérifie que `é` produit bien les octets `0xC3 0xA9`.

**Choix assumé** : enregistrer des identifiants recharge la page. Le client SDK et la connexion
SSE sont tous deux construits au démarrage avec ces valeurs ; un rechargement est plus honnête et
plus simple que reconstruire deux connexions vivantes en place.

### Preuve

```
vitest run  -> 3 fichiers, 36 tests, exit 0   (14 sur l'authentification)
tsgo --noEmit -> exit 0
```

### Vérification contre un serveur réel (réserve levée)

Serveur lancé avec `OPENCODE_SERVER_PASSWORD=secret` et `OPENCODE_SERVER_USERNAME=tester`,
sur le port 4098. Mesures :

| requête | statut |
|---|---|
| `GET /global/health` sans identifiants | **401** |
| `GET /global/health` en-tête Basic correct | **200** |
| `GET /global/health` mauvais mot de passe | **401** |
| `GET /global/health?auth_token=…` | **200** |
| `GET /event` sans jeton | **401** |
| `GET /event` avec en-tête Basic | **200 `text/event-stream`** |
| `GET /event?auth_token=…` | **200 `text/event-stream`** |
| `GET /` (UI) sans identifiants | **401** |
| `GET /` (UI) avec identifiants | **200** |
| `GET /assets/index-*.js` sans identifiants | **401** |

Le 401 porte `www-authenticate: Basic realm="Secure Area"` : c'est bien le serveur qui le pose.

### Ce que cette mesure apprend — et qui n'était pas anticipé

**1. Le flux SSE accepte aussi l'en-tête Basic.** Le repli `auth_token` n'est donc pas le seul
canal pour le flux. Il reste nécessaire dans un cas précis, voir ci-dessous.

**2. La page de l'UI elle-même exige l'authentification** — `GET /` et les assets renvoient 401.
Conséquence directe : le formulaire d'identifiants **de l'UI n'est pas atteignable** quand le
serveur est authentifié, puisqu'il faut déjà être authentifié pour charger la page qui le contient.
Le navigateur, lui, affiche sa propre invite Basic en voyant le 401 (le `realm` est posé), et met
ensuite les identifiants en cache pour l'origine : c'est le chemin réel en même origine.

**3. Le formulaire sert donc le cas inter-origines**, qui est le seul où il est atteignable et le
seul où il est indispensable : UI servie depuis une origine A, backend visé sur une origine B via
`VITE_OPENCODE_SERVER_URL` ou le champ « même origine ». Là, l'invite Basic du navigateur ne se
déclenche jamais pour B, et les deux canaux du code deviennent nécessaires — l'en-tête pour le SDK,
le jeton pour le SSE, puisque `EventSource` ne peut pas porter d'en-tête.

**Le code était donc juste, mais pour une raison que la documentation ne disait pas.** C'est
maintenant écrit.

### Vérification inter-origines dans un navigateur (dernier point ouvert, fermé)

Montage : backend **4098** avec `OPENCODE_SERVER_PASSWORD=secret`, `OPENCODE_SERVER_USERNAME=tester`
et `--cors http://127.0.0.1:5180` ; UI servie par Vite sur **5180** avec
`VITE_OPENCODE_SERVER_URL=http://127.0.0.1:4098`. Le navigateur parle donc au backend en
inter-origines, sans passer par le proxy de développement.

| étape | observation |
|---|---|
| UI chargée, aucun identifiant | « SSE déconnecté », « serveur injoignable », « connexion perdue » |
| préflight CORS depuis 5180 | `204`, `access-control-allow-origin: http://127.0.0.1:5180`, `access-control-allow-headers: authorization` |
| formulaire `auth` rempli (`tester` / `secret`) puis « appliquer » | rechargement |
| après rechargement | **« SSE connecté »**, **« serveur joignable »**, **« auth ✓ »**, **19 sessions** listées, `server.connected` dans le flux |

**Conclusion** : les deux canaux fonctionnent en inter-origines — l'en-tête `Basic` pour le client
SDK (les 19 sessions), le jeton `auth_token` pour le flux SSE. C'est le cas qui rend le formulaire
nécessaire, et il est vérifié.

Point de configuration à retenir : le CORS du serveur est une **correspondance exacte d'origine**
(`cors.ts:19`, `opts?.cors?.includes(input)`) — pas de joker. L'origine de l'UI doit être listée
telle quelle, sinon le préflight échoue et l'UI reste sur « serveur injoignable ».

---

## Refonte de l'écran — cinq zones pour un agent généraliste (livré)

**Le constat, et sa cause.** L'interface livrée jusque-là a été jugée non livrable : composants
inutiles, indicateurs partout, aucune pensée d'usage. La cause n'était pas un manque de finition mais
un manque de **cible** : « inspiré de DSH » désigne une référence — d'où venir — pas une destination.
Faute de destination, l'espace a été rempli.

**La cible est écrite, pas devinée.** `CIBLE.md` : un écran, la conversation ; cinq zones ; une liste
de soustraction ; une règle de doute (« on enlève »). C'est un document de cible, pas de statut.

### Ce qui a été retiré, et pourquoi

| élément retiré | raison |
|---|---|
| barre de titre | décor de fenêtre : feux `traffic`, version, contexte, badge `env` avec texte |
| barre de statut | sept indicateurs permanents, aucun ne change une décision |
| panneau « Statut » et ses onglets (événements, permissions, statut) | le journal d'événements est un outil de mise au point |
| carte modèle | information sans usage dans l'écran |
| `.badge` (6 tonalités), `.pill`, `.dot`, compteurs | l'état s'écrit là où il sert, ou ne s'écrit pas |
| `status.ts` + `status.test.ts` | devenus morts par la soustraction — supprimés, pas laissés « au cas où » |

### Ce qui reste

Quatre zones permanentes, plus un bandeau conditionnel :

1. **rail des sessions** — recherche, nouvelle session, renommer/supprimer, dossier de travail, identifiants ;
2. **fil** — le tour de l'utilisateur est une surface, celui de l'agent du texte nu ;
3. **saisie** — Entrée envoie, `Maj+Entrée` passe à la ligne, pièces jointes ;
4. **tiroir droit** — **n'existe que si une permission est en attente** (piste à `0px` sinon) ;
5. bandeau de notice — **conditionnel** : n'apparaît que si le serveur est injoignable ou le flux rompu.

Renommages : `ToolCall` → `ToolLine` (une ligne, pas une carte), `PermissionPanel` →
`PermissionSheet`. Le nom décrit la forme, pas la fonction.

Règles tenues dans le CSS : monochrome, une seule couleur d'attention (`#f7ad31`) réservée à une
demande d'accord, une seule couleur d'échec (`#f25a5a`) ; **ce qui est sain ne s'affiche pas** ;
bord à bord.

### Preuve

```
vitest run      -> 6 fichiers, 80 tests, exit 0
tsgo --noEmit   -> exit 0
vite build      -> 76,49 ko brut / 19,22 ko compressés
```

Mesures par CDP, profil isolé, 1440×900, serveur 4096 :

| mesure | valeur |
|---|---|
| `grid-template-columns` | `280px 1145px 0px` — tiroir fermé quand rien n'est attendu |
| éléments interdits présents | `[]` — `statusbar`, `badge`, `pill`, `modelCard`, `tabs`, `sessionRow`, `chatMsg`, `folderRow`, `titlebar`, `brand`, `sectionLabel` |
| fond | `rgb(21, 21, 23)` = `--bluish-950` |
| session « Test 4 étapes avec erreurs injectées » | **7 tours** (1 utilisateur, 6 agent), **5 appels d'outil**, 19 parties, aucune erreur |

### Deux défauts trouvés par la mesure, corrigés

1. **Filet de 1px au bord droit alors que le tiroir est fermé.** La piste vaut `0px`, mais
   `border-left` dessinait quand même — mesuré : `.side` large de **1px** pour une piste à `0px`.
   Corrigé : le filet passe par `.side.open`.
2. **Onze tests de composants cassés par les renommages.** Cause de la casse : un glob
   `src/*.test.ts` avait manqué `components.test.tsx`. Les tests ont été adaptés au nouveau
   vocabulaire, pas supprimés.

### Une fausse alerte, signalée comme telle

La première sonde a conclu « le fil ne se rend pas : 0 tour ». C'était faux : la sonde cliquait la
**première** session de la liste, qui n'a aucun message (vérifié : `legacy=0`). Sur 19 sessions,
**14 ont un transcript**. Le défaut n'existait pas. Les deux chemins ont été relevés au passage :
`/session/:id/message` (legacy, celui qu'appelle le SDK) et `/api/session/:id/message` (v2, qui rend
`{cursor, items}` d'événements de session).

### Ce que cette refonte ne fait pas

- `CIBLE.md` est une **proposition** : le code la suit, donc si elle est fausse, le code l'est aussi
  (réserve **F4**).
- Le rendu n'a pas été jugé par l'utilisateur.
- L'arbitrage « ce que le binaire embarque » (`build.ts` servait `packages/app/dist`, pas `webui`)
  a été tranché depuis : **la webui remplace `packages/app`** comme interface embarquée.

---

## Lot suivant — le rail en trois parties (livré)

Demande de l'utilisateur : « une barre de sessions séparée en plusieurs parties avec différentes
responsabilités » — les menus principaux d'un côté, les workspaces et leurs sessions de l'autre,
avec des icônes plus intuitives, des sessions indentées, un interlignage plus petit et **un survol
qui ne déplace pas la liste**.

Le rail n'avait qu'une responsabilité de fait : lister des sessions. Il en porte trois.

### Contrat relevé, pas supposé

| endpoint | forme mesurée | usage |
|---|---|---|
| `GET /command` | **tableau de 210** entrées `{ name, description, source, template, hints }` | menus, groupés par provenance |
| `GET /plugin` | **objet** `{ version, runtime, origins, hooks }`, 4 origines `{ spec, scope }` | liste des plugins |
| `POST /session/{id}/command` | `{ sessionID, command, arguments?, agent?, model?, parts? }` | exécuter une entrée |

Provenances réelles dans les 210 entrées : `command` **12**, `skill` **198**. Plus **4** plugins.

### Les trois parties

| # | partie | question | contenu | défilement |
|---|---|---|---|---|
| A | Menus | « que peut faire le harnais, hors session ? » | menus par provenance, plugins | non |
| B | Workspaces | « où ai-je travaillé, et sur quoi ? » | dossiers repliables + sessions | **oui, seule** |
| C | Pied | « où est-ce que je travaille ? » | dossier de travail | non |

**A — les menus.** Groupés par provenance (`commandes`, `compétences`, `plugins`), repliés par
défaut. Une entrée s'exécute sur la session active ; sans session active elle est **inerte et le
dit**, plutôt que de créer une session dans le dos de l'utilisateur.

**B — les workspaces.** Icônes en **primitives SVG** (dossier, session, chevron) au lieu de glyphes
`▾`/`▸` dont le rendu dépend de la police du système. Sessions **indentées de 16px** sous leur
dossier ; interlignage `16,25px` pour `12,5px` de corps.

**C — le pied.** Il **définit** ce que B affiche ; c'est le seul endroit où l'on écrit un chemin.

### Le défaut de survol, nommé et corrigé

C'est la demande explicite de l'utilisateur, et le défaut était réel : `.row-actions` passait de
`display: none` à `display: flex` au survol. Cela **change la grille**, donc la colonne du titre se
rétrécit — toute la ligne bouge au moment précis où l'on vise un bouton. Même chose pour le chevron
du détail.

Corrigé : les deux occupent leur place **en permanence** et se révèlent par l'`opacity`.

### Quatre écarts trouvés par la mesure, corrigés

1. **La section menus restait vide, sans erreur.** `/command` et `/plugin` étaient absents de
   `API_PREFIXES` (`vite.config.ts`) : Vite servait `index.html` avec un **status 200**, le SDK
   croyait recevoir du JSON, échouait à le parser, et le `.catch()` avalait tout. Corrigé : les deux
   routes sont proxifiées.
2. **`/command` pèse 736 669 octets gzip** (1,99 Mo décodé). Chargé au montage, c'était 719 ko pour
   une section repliée. Chargé désormais au **premier dépliage** — même règle que `/provider`
   (6,7 Mo), à une autre échelle. Conséquence assumée : avant le premier clic, la section n'affiche
   pas de compte — un nombre qu'on ne connaît pas ne s'invente pas.
3. **La partie menus n'était pas plafonnée.** Mesuré : repliée elle fait 139 px et laisse 617 px aux
   sessions ; un groupe ouvert la porte à 379 px (sessions à 377 px) ; **deux groupes ouverts la
   porteraient à ~619 px et ne laisseraient que ~190 px aux workspaces** — la liste qu'on vient
   consulter, écrasée par le menu. Corrigé : `.rail-nav` est plafonnée à **45 %** du rail et défile
   en interne (`overflow-y`), son en-tête restant `sticky`. Mesure après correction, deux groupes
   ouverts : nav **405 px** pour un contenu de 618 px (donc elle défile), workspaces **405 px**,
   liste **351 px**, 210 entrées et 19 sessions toujours rendues.
4. **Une entrée grisée était muette, alors que la cible promettait qu'elle « le dit ».** Écart entre
   le document et le code, trouvé en mesurant l'infobulle : elle ne portait que la description de la
   commande. Or une entrée grisée sans explication fait croire à une panne ou à un droit manquant,
   alors qu'il manque seulement une session. Corrigé : `inertReason()` (pure, testée) porte la
   phrase, `NavItem` l'ajoute à l'infobulle quand l'entrée est désactivée. Mesure : sans session,
   12 commandes sur 12 désactivées et l'infobulle dit « … — ouvrez une session pour exécuter » ;
   avec une session, `désactivées: 0` et l'infobulle redevient la description seule.

### Preuve

```
vitest run      -> 11 fichiers, 159 tests, exit 0   (+15 pour ce lot : nav.test.ts)
tsgo --noEmit   -> exit 0
vite build      -> 96,07 ko brut / 25,25 ko compressés
```

Mesures par CDP, profil isolé, 1440×1000, serveur 4096 :

| mesure | valeur |
|---|---|
| parties présentes | `rail-nav=1`, `rail-workspaces=1`, `rail-foot=1` |
| avant chargement des menus | `["menus charger"]` |
| après un clic | `["commandes 12", "compétences 198", "plugins 4"]` — 12 + 198 = **210**, le total mesuré |
| entrées du premier groupe | 12 ; libellés `init`, `review`, `qa proof`, `translate`, `swarm` |
| entrée sans session active | `disabled = true` |
| workspaces | `["opencode-fork", "packages/opencode"]` |
| sessions | 19 lignes, **19 icônes de session**, indent `16px` |
| survol | titre **83px avant / 83px après** — rien ne bouge |

### Réserve

La **capture d'écran a expiré** (deux tentatives, 15 s puis 40 s) : `Page.captureScreenshot` n'est
pas revenue sur cette instance. Les preuves ci-dessus sont des **mesures du DOM**, pas une image.
Le rendu n'a donc toujours pas été jugé à l'œil — c'est la réserve **F4** qui persiste, et elle ne se
lève que par l'utilisateur.

---

## Lot suivant — rail réordonné et réglages qui gèrent (livré)

Une critique de l'utilisateur, qui corrige **la façon de décider quoi afficher** — pas seulement le
dessin. Trois règles en sont sorties, consignées dans `AGENTS.md` §4 :

- **L'API n'est pas la cible.** Une donnée qui existe côté serveur n'est pas une raison de
  l'afficher ; la seule question est « l'utilisateur fait-il ça au quotidien ? ».
- **Relevé partiel ≠ absence.** « Aucun point d'écriture de configuration » était **faux** : je
  n'avais regardé que les routes GET que je consommais.
- **La lisibilité prime sur l'affordance.** Le libellé est l'information ; les actions sont
  secondaires.

### Le rail, réordonné par fréquence d'usage

| ordre | partie | contenu |
|---|---|---|
| 1 | Nouvelle session | un bouton, toujours visible |
| 2 | Plugins | un bouton par plugin — **rien** s'il n'y en a aucun |
| 3 | Workspaces | dossiers + sessions, **4 visibles** puis « voir plus » |
| 4 | Pied | dossier de travail + accès configuration |

**Retiré** : la section « menus » et sa lecture de `GET /command` (736 669 octets gzip). Elle
n'existait que parce que la route existait. Un skill ne se consulte pas, il s'injecte.

**Lisibilité du libellé.** Les actions se posent en `position: absolute` **par-dessus** le nom au
survol — elles ne consomment plus de colonne de la grille, donc le titre garde toute sa largeur.
L'infobulle porte le nom complet **et** l'activité (agent, modèle, jetons, coût, fichiers).
Indentation portée de 16 à **22 px** : dossiers et sessions se confondaient.

### Les réglages : un composant qui gère

| route | corps | usage |
|---|---|---|
| `PATCH /config` | `Config` (37 clés) | configuration du projet |
| `PUT /auth/{providerID}` | `Auth` = `OAuth \| ApiAuth \| WellKnownAuth` | identifiants |
| `POST` / `DELETE /plugin/{spec}` | `{ spec }` | plugins |

`GET /provider/auth` rend, pour **8 fournisseurs**, leurs méthodes **réelles** avec leurs champs.
Les formulaires se déduisent de cette réponse : on n'invente pas les champs. Une méthode `oauth` ne
se remplit pas — elle se connecte, et le composant le dit au lieu de montrer un champ inerte.

**Une section ne charge ses données qu'à sa sélection.** `GET /provider` (6,7 Mo) n'est **jamais**
appelé ; `GET /agent` (1,27 Mo) n'est lu que si l'on ouvre « agents ».

### Le défaut refait, et cette fois nommé

La section « fournisseurs » s'affichait **vide et sans erreur** : `/provider` était absent de
`API_PREFIXES` (`vite.config.ts`), donc Vite servait `index.html` avec un **status 200**. C'est
**exactement** le défaut déjà corrigé pour `/command` et `/plugin` — refait. Corrigé : `/provider`
et `/auth` sont proxifiés, avec le motif écrit dans le fichier pour qu'il ne soit pas refait une
troisième fois.

### Preuve

```
vitest run      -> 12 fichiers, 172 tests, exit 0   (+14 sur settings.test.ts)
tsgo --noEmit   -> exit 0
vite build      -> 102,54 ko brut / 27,16 ko compressés
```

Mesures par CDP, profil isolé, serveur 4096 :

| mesure | valeur |
|---|---|
| ordre du rail | `rail-head · rail-new · rail-plugins · rail-workspaces · rail-foot` |
| plugins | `failure-journal`, `preflight-guard`, `mcp-readiness`, `schedule` |
| plafond de sessions | `opencode-fork` 3 · `packages/opencode` **4** + « voir plus · 12 » |
| indentation | `margin-left: 22px` |
| actions | `position: absolute`, largeur 74 px — aucune colonne consommée |
| infobulle | `[nom, agent : build, modèle : deepseek-v4.1-flash, …]` |
| onglets des réglages | `général · fournisseurs · agents · serveurs MCP · plugins` |
| fournisseurs | **8** — `azure, cloudflare-ai-gateway, cloudflare-workers-ai, digitalocean, gitlab, openai, poe, xai` |
| champs réels | `e.g. my-models`, `e.g. 1234567890abcdef…`, `clé d'API` — déclarés par le serveur |

### Note de méthode

Le pilote CDP isolé (port 9222) s'est **fermé** en cours de lot — le piège déjà consigné (fermer tous
les onglets ferme l'instance). Relancé par
`chrome.exe --remote-debugging-port=9222 --user-data-dir=%LOCALAPPDATA%\McpBrowserProfiles\chrome`.

**Nom du produit** : `opencodev2` évoque un agent de codage, pas un généraliste. « open agent » a été
proposé. Décision utilisateur ; rien n'est changé tant qu'elle n'est pas prise.

---

## Lot suivant — configurer les agents (livré)

Dernier point de la critique non traité : « configurer les provider, les modèles, **les type
d'agents** ». La section « agents » **listait** ; elle configure désormais.

### Le point qui décide de tout

`Config.agent` est une carte `Record<nom, AgentConfig>`. La question est : un `PATCH` **fusionne**-t-il
ou **remplace**-t-il cette carte ? Je ne le suppose pas — la parade est la même dans les deux cas :
**envoyer la carte entière**, modifiée. Un patch partiel serait destructeur si le serveur remplace.

Mesuré : la carte porte **4 entrées** (`build`, `explore`, `orchestrator`, `plan`), pas 34 — les
autres agents sont des valeurs par défaut du serveur. Forme réelle d'une entrée :
`plan: { model, variant, description, options, color, permission }`.

### Ce qui est livré

- `agentModel(entry)`, `agentDisabled(entry)`, `agentPatch(current, name, changes)` — purs, 8 cas.
- `agentPatch` **ne mute pas** son entrée : un patch mutant ne déclencherait aucun rendu SolidJS.
- Un modèle vidé **retire la clé** au lieu d'écrire un modèle nommé `""`.
- Dans le composant : un champ modèle par agent, et un bouton désactiver/activer. Le bouton
  « enregistrer » **n'existe que si un brouillon est saisi** — 34 lignes couvertes de boutons
  inutiles seraient du bruit.

### Preuve — et sa limite, assumée

```
vitest run      -> 12 fichiers, 180 tests, exit 0   (+8 sur la configuration des agents)
tsgo --noEmit   -> exit 0
vite build      -> 104,79 ko brut / 27,87 ko compressés
```

Par le SDK, sur la carte **réelle** envoyée telle quelle (no-op strict) :

| mesure | valeur |
|---|---|
| corps `{ config: { agent: … } }` | **accepté** (`ok = true`) |
| agents avant / après | `[build, explore, orchestrator, plan]` — identiques |
| contenu | **inchangé** (`contenu_inchange = true`) |
| fichier déposé dans le dépôt | **aucun** |

**Limite** : le clic « désactiver » dans le navigateur n'a **pas** été observé — deux sondes CDP ont
expiré (200 s). Ce qui est prouvé : la fonction pure (8 tests), l'acceptation du corps par le
serveur, et le chemin `{ config: { … } }` de bout en bout par l'aller-retour du `username` décrit
plus haut. Ce qui ne l'est pas : le clic lui-même. À rejouer quand l'instance isolée sera stable.

### Bug trouvé en vérifiant par l'interface

`saveConfig` posait la notice de succès **puis** rechargeait la section — or le rechargement commence
par effacer les messages. **La notice ne pouvait jamais être vue.** Corrigé en rechargeant d'abord.

---

## Lot suivant — le panneau de réglages comme composant (livré)

Deux reproches, dont un de méthode : « **tu as exposé ce qui pouvait être exposé sans pouvoir
expliquer pourquoi c'est exposé et comment c'est stylisé** », et « **as-tu mis une navigation
horizontale, pourquoi ?** ».

### L'échec de méthode, nommé

J'avais appris quatre principes — l'API n'est pas la cible, on enlève, la lisibilité prime, le
fréquent passe devant — et je les avais appliqués **au rail**, le composant dont l'utilisateur
parlait. Puis j'ai recommencé l'erreur exacte dans les réglages, **parce qu'il n'en avait pas parlé**.

⇒ **Un principe appris vaut pour tout l'écran, pas pour le composant où il a été appris** (`AGENTS.md`
§13). Le non-dit ne porte pas sur le contenu, il porte sur le composant entier.

### Ce qui était faux

| défaut | pourquoi |
|---|---|
| navigation **horizontale** (`flex-wrap`) | prise par défaut, pas décidée. Tient à 5 sections, **casse à 12** |
| contenu = ce que l'API rend, dans son ordre | 2 réglages exposés sur les **37** clés du schéma |
| **six** tailles de police ad-hoc | aucune échelle, donc aucune hiérarchie |
| 8 fournisseurs ouverts d'un coup, 34 agents listés | aucun repli, aucune recherche |

### Ce qui est fait

- **Navigation verticale** en colonne (184 px), feuille portée à **760 px** : deux colonnes ne
  tenaient pas dans 560. Convention des panneaux de réglages (Réglages Système, VS Code, GitHub,
  Linear, Notion), et seule forme qui ne change pas quand une section s'ajoute.
- **Les réglages sont déclarés comme données** (`SETTING_SPECS`) : clé, libellé d'écran, raison d'être,
  contrôle. Le composant ne fait que rendre — ajouter un réglage, c'est ajouter une entrée.
- **Le contrôle suit la nature** : booléen → interrupteur, énumération → liste de choix (libellés
  d'écran : « demander avant », jamais `manual`), chaîne → champ.
- **Trois jetons typographiques** (`--fs-label`, `--fs-note`, `--fs-meta`) au lieu de six tailles
  écrites à la main.
- Fournisseurs **repliables** (un seul ouvert), agents **cherchables**.
- `generalLines()` et son `<dl>` **supprimés** : une ligne qui redit un champ affiché juste au-dessus
  ne dit rien.

### Preuve

```
vitest run      -> 12 fichiers, 189 tests, exit 0
tsgo --noEmit   -> exit 0
vite build      -> 107,94 ko brut / 28,80 ko compressés
```

Géométrie mesurée par CDP sur l'écran réel, 1440×1000 :

| mesure | valeur |
|---|---|
| largeur de la feuille | **760 px** |
| `.sheet-nav` | `flex-direction: column`, **184 px** |
| `.sheet-main` | grille **184px 574px** — deux colonnes |
| onglets | **8** : modèles · général · comportement · outils · fournisseurs · agents · serveurs MCP · plugins |
| tailles de police | label **12,5** · description **11,5** · titre **12** — trois, pas six |
| une ligne | grille **348px 178px** (libellé / contrôle) |
| contrôles par nature | **2 interrupteurs** (`autoshare`, `snapshot`), **2 listes de choix** (`share`, `autoupdate`) |
| libellés de comportement | partage des sessions · partage automatique · mise à jour · instantanés |

**Limite** : ces preuves sont des **mesures du DOM**, jamais une image — `Page.captureScreenshot`
reste inatteignable. Le rendu est vérifié en géométrie, pas à l'œil.

### Faute de méthode corrigée

Le commit `6e98b8f34` est passé avec un **typecheck en échec** : le garde testait `$LASTEXITCODE`
après le build, donc le code du build, pas celui du typecheck. Corrigé (`82f090956`), et le garde
vérifie désormais **les trois codes**. Même classe de défaut que ceux qu'on traque : un contrôle qui
ne contrôle pas ce qu'il prétend.

---

## Lot suivant — l'échelle typographique (livré)

Reproche : « les tailles de police sont trop petites, as-tu pensé au choix de taille **par rapport à
la taille de la page** ? »

### Le défaut, mesuré

`body` était en `14px`, mais presque tout le contenu était **en dessous** : base de fait **12,5 px**
(17 occurrences), plus petit texte **10,5 px**, **8** valeurs `px` distinctes sur **56** déclarations,
**zéro** `rem`. Ce n'était pas une échelle trop petite, c'était **l'absence d'échelle** — et tout
était en `px` fixes, donc le réglage de taille de police du navigateur était ignoré partout.

### La question, retournée

Faire grossir le texte avec la largeur (`vw`) est un **contre-modèle** pour une interface dense : le
même outil doit se lire pareil en 1440 et en 2560. Le mécanisme correct est **`rem`**, qui suit le
réglage de l'utilisateur.

### L'échelle posée

`--fs-title 1rem` · `--fs-base 0.875rem` · `--fs-note 0.8125rem` · `--fs-meta 0.75rem`.
**Le contenu primaire vaut exactement la taille du `body`.** Les 43 déclarations converties ont été
attribuées par **rôle**, pas par valeur — une substitution mécanique aurait rendu un nom d'agent en
secondaire et un compteur en primaire. La redéfinition locale des jetons dans le panneau (en `px`)
est supprimée : une échelle locale est une échelle qui diverge.

### Preuve

```
vitest run      -> 12 fichiers, 189 tests, exit 0
tsgo --noEmit   -> exit 0
vite build      -> 107,94 ko brut / 28,80 ko compressés
```

| mesure | valeur | jeton |
|---|---|---|
| racine par défaut | 16 px | — |
| **fenêtre 1440 px** | corps 14 · onglet 14 · libellé 14 · description 13 · titre 16 | — |
| **fenêtre 2560 px** | **identique** | la taille ne dépend pas de la largeur |
| **racine portée à 20 px** | libellé **17,5 px** (×1,25 exact) | elle suit le réglage du navigateur |
| corps, nom de session, dossier, ligne plugin, nouveau | **14 px** | `--fs-base` |
| heure de session | **13 px** | `--fs-note` |
| étiquette en capitales | **12 px** | `--fs-meta` |
| nom du produit, titre de feuille | **16 px** | `--fs-title` |

### Incident extérieur, diagnostiqué puis levé

En rejouant la mesure, le rail est venu **vide** : quatre sélecteurs en `ABSENT`. Ce n'était pas la
typographie.

| route | avant | après redémarrage |
|---|---|---|
| `/session`, `/session?directory`, `/session/{id}` | **499**, 0 octet | **200**, 23 319 octets, 19 sessions |
| `/agent` | **499**, 0 octet | **200**, 34 agents |
| `/mcp`, `/find` | **499**, 0 octet | — |
| `/global/config`, `/global/health` | 200 | 200 |

⇒ Toutes les routes **scopées à l'instance** échouaient ; les routes **globales** marchaient. Le
journal du serveur ne contenait **aucune erreur** pour ces requêtes, et `499` signifie « le client a
coupé » : la requête n'atteignait aucun gestionnaire. Redémarrage du serveur ⇒ tout est revenu.

**Méthode** : devant un état vide, ne pas suspecter son interface — vérifier `route par route`, puis
la santé des deux serveurs. Une mesure à zéro qui ressemble à un défaut de rendu peut être une panne
de service, et « corriger » une interface qui marche coûte un commit de plus.

## Lot suivant — le texte tertiaire passe le seuil AA (livré)

Défaut trouvé en mesurant la couleur **calculée** du texte tertiaire, pas sa déclaration : `--text-3`
pointait sur `bluish-600 #81858c`, la valeur relevée chez DSH.

### Le défaut, mesuré

| texte | bg-0 | bg-1 | bg-2 | AA (4,5:1) |
|---|---|---|---|---|
| `text-1` `#f9fafb` | 17,45 | 15,03 | 13,34 | passe |
| `text-2` `#adb2b8` | 8,54 | 7,36 | 6,53 | passe |
| `text-3` `#81858c` (avant) | 4,92 | **4,24** | **3,76** | **échec** |
| `text-3` `#8c9697` (après) | 6,01 | 5,18 | **4,60** | passe |

Le seuil de 3:1 (grand texte) ne s'applique nulle part : **aucun texte de l'interface n'atteint 24 px**.

### Le même piège, une seconde fois

`PROGRESS.md` consigne déjà, en « décision 3 » du lot de refonte, que **la leçon de contraste, PAS la
valeur** : DSH avait lui-même mesuré son texte tertiaire à 3,55:1 et l'avait relevé à 4,73:1 ; sa
valeur d'origine donnait 3,41:1 sur son `--bg-1`. La webui a recopié la valeur **après** correction de
DSH, donc sur un fond différent du sien — et l'a raté à son tour. **Copier un jeton corrigé chez un
autre ne dispense pas de le remesurer sur ses propres fonds.**

`bluish-650 #8c9697` est un pas interpolé dans la **même famille** bleu-gris (entre `bluish-600`
`#81858c` et `bluish-700` `#61666b`) : la correction ne change pas de famille, elle change de valeur.
`--bluish-600` reste déclaré, avec sa valeur relevée, pour rester comparable.

### Preuve

```
vitest run -> 12 fichiers, 189 tests, exit 0
tsgo --noEmit -> exit 0
vite build  -> 107,94 ko brut / 28,80 ko compressés, exit 0

CDP, styles calculés :  --text-3 #8c9697 | --bg-1 #232324 | --bg-2 #2c2c2e
éléments dont color == rgb(140,150,151) : 6 (rail-label, sheet-tab, empty, new-session-plus…)
capture webui-21-contraste.png, clip 1060x700, 68 ko
```

**Méthode** : un jeton qui passe le contraste sur le fond d'origine ne le passe pas sur un autre fond.
La mesure se fait sur les **trois** fonds de l'interface, pas sur celui de la source.
## Lot suivant — la webui devient l'interface embarquée (livré)

Décision de l'utilisateur : « **elle remplace `packages/app`** ». L'arbitrage était ouvert depuis le
lot de refonte de l'écran ; il n'était pas une incertitude technique, c'est une décision de produit.

### Ce que le code disait

`build.ts` s'appelle `createEmbeddedWebUIBundle` mais pointait sur `../../app` :

```
build.ts:77   const appDir = path.join(import.meta.dirname, "../../app")
```

⇒ le binaire embarquait et servait **`packages/app`**. La webui, seize commits plus tard, n'était
atteignable que par le serveur Vite de dev. Une seule ligne était en cause : `build.ts:77` est le seul
endroit du dépôt qui référence `packages/app` comme source du bundle (le reste n'en parle que dans un
commentaire, `app-server.ts:4`).

### La chaîne, lue avant de changer

Le chemin d'exécution n'est pas qu'un dossier à pointer ; il faut savoir ce que le serveur fait du
fichier une fois embarqué (`src/server/shared/ui.ts`) :

| étape | ligne | comportement |
|---|---|---|
| import dynamique du module généré | `ui.ts:49` | `import("opencode-web-ui.gen.ts")`, `.catch(() => null)` ⇒ **silencieux si absent** |
| réponse d'un asset embarqué | `ui.ts:70` | `embeddedUI[chemin]`, sinon repli sur `index.html` (route cliente) |
| CSP appliquée au HTML | `ui.ts:60` | `cspForHtml` : `script-src 'self'` |
| dossier explicite qui gagne | `ui.ts:143` | `OPENCODE_WEB_UI_DIR` (`runtime-flags.ts:29`) bat le bundle embarqué |

Le build émet `dist/opencode-<plateforme>/` contenant un binaire : un build partiel produit une
release partielle — c'est pourquoi `--skip-embed-web-ui` et `--reuse-web-ui` existent et doivent rester
des options, pas des valeurs par défaut.

### Preuve

Le chemin d'exécution a été proved **avant** le changement, parce que `webUiDir` sert le même code que
le bundle embarqué (`serveDirectoryUIEffect`) : le prouver par le dossier prouve le lecteur, pas
seulement le dossier.

```
serve --port 4099 avec OPENCODE_WEB_UI_DIR=packages/webui/dist

GET /                     -> 200  text/html        1 107 octets   title "opencodev2"
GET /assets/index-*.js    -> 200  text/javascript  107 940 octets
GET /assets/index-*.css   -> 200                    19 001 octets
```

Layout du build webui compatible avec le mapping embarqué : `index.html` + `assets/**`, sans `.map`,
ce que `createEmbeddedWebUIBundle` exige.

### Ce qui reste

La substitution de `appDir` est écrite et prouvée sur le **lecteur**. L'embarquage lui-même (bun
`--compile` multi-cible) n'a pas été rejoué : il demande un build complet, et le premier build après ce
changement est celui qui publiera la release.

**Méthode** : quand un chemin d'exécution est partagé par deux sources (bundle embarqué et dossier
explicite), prouver le lecteur une fois prouve les deux — au lieu de payer un build complet pour une
ligne de chemin.

## Lot suivant — le cadre des réglages appartient à la fenêtre (livré)

Demande de l'utilisateur : « une taille nettement plus grande pour le panneau *settings* ». Le
non-dit, lui, était dans la capture : la feuille **changeait de taille à chaque changement de
section**.

### Les deux défauts, mesurés

| mesure | avant | après |
|---|---|---|
| feuille | `760 × 380` | `1120 × 813` |
| colonne de contenu | `574 large` | `934 large` |
| hauteur | celle du contenu, plafonnée à `min(78vh, 720px)` | fixe, `min(86vh, 880px)` |

`max-height` ne fixe rien : la feuille prenait la hauteur de la section affichée. « modèles » tient en
trois lignes, « fournisseurs » en porte 228 — la fenêtre se redimensionnait donc sous le curseur au
moment même où l'on changeait de section. C'est le **même défaut que la navigation horizontale**
(CIBLE §4 : « une disposition qui tient à cinq sections et casse à douze n'est pas finie »), appliqué à
l'autre axe : le cadre d'un panneau de réglages appartient à la fenêtre, pas à la section.

La `height` est écrite en `vh` et non en `rem` : la règle du `rem` porte sur les **tailles de texte**
(CIBLE §5, décision 3) ; une dimension de mise en page suit la fenêtre, comme le `78vh` qu'elle
remplace.

### Preuve

```
vitest run -> 12 fichiers, 189 tests, exit 0

CDP, getBoundingClientRect : viewport 1920×945
  .sheet.settings 1120 × 813 | .sheet-nav 184 | .sheet-body 934 × 753
capture settings-big.png, clip 1180×860, 141 ko
```

### Ce qui reste

La feuille est centrée à taille fixe ; elle ne se réordonne pas à 1024 px de large (le contenu passe
sous la navigation avant que le média-query ne s'applique) — non observé, non mesuré.

## Lot suivant — la page General, les icônes de section, et l'interface en anglais (livré)

Quatre demandes : une icône par entrée du menu, une page `General`, **tout ce qui est dans Models mis
dans General**, et l'interface en anglais. Plus la consigne qui décide du reste — « penser à tout ce
que je n'ai pas dit ».

### Ce que le non-dit a ajouté, et pourquoi

| ajout | ce qu'il évite |
|---|---|
| blocs nommés `Defaults` / `Workspace` / `Identity` / `Environment` | cinq réglages de trois natures empilés se lisent comme une liste, pas comme une page |
| le dossier de travail **étiqueté**, dans `General` | il n'existait qu'en champ **sans libellé** au pied du rail ; un dossier inconnu rend un rail vide **sans erreur** (200, zéro session) et rien ne le disait |
| complétion par `GET /project` (962 octets) | une liste déroulante occuperait la place en permanence pour une information qu'on ne lit qu'en écrivant |
| pied de page : `written to …opencode.jsonc · server local` | « enregistré » sans dire **où** ; le `.jsonc` gagne sur le `.json` quel que soit le mtime |
| une icône par section | sept libellés se retrouvent en relisant la colonne ; sept formes se reconnaissent sans être lues |

### La décision qui n'était pas dans la demande

`Models` n'est plus une section. Ce n'était pas une catégorie mais un **objet** : `model`,
`small_model` et `default_agent` ne règlent pas « les modèles », ils règlent **ce qu'une nouvelle
session prend par défaut**. Une section nommée d'après la chose range le réglage à côté de la question
qu'il répond. La clé `models` a donc disparu du type, de la liste, de la branche de chargement et des
tests — pas seulement de l'écran.

### Mesures

```
sections : 8 -> 7 ; clés de `SETTINGS_SPECS` : behavior, general, models, tools -> behavior, general, tools
GENERAL_SETTINGS : 2 réglages -> 5, en 3 blocs (Defaults 3 · Identity 1 · Environment 1)
feuille : 760 x 380 -> 1120 x 813 (viewport 1920x945) ; nav 184 ; corps 934 x 753
icônes : 7, toutes distinctes ; `GET /project` 962 octets, 6 projets -> 5 après retrait de `/`
```

### Preuve

```
vitest run -> 13 fichiers, 203 tests, exit 0
tsgo --noEmit -> exit 0
git show --stat 3fcea21a1 -> 17 fichiers, copie d'interface en anglais

CDP, onglet 5180 : .sheet.settings 1120x813 ; 7 .sheet-tab dont 7 .glyph
  h2 des blocs : Defaults | Workspace | Identity | Environment
  pied : "written to C:\Users\jeanl\.config\opencodev2\opencode.jsonc · server local"
  capture general2.png, clip 1180x880, 130 ko
```

### Limite, écrite

`formatCost(0.0123)` rend `$0.01` et non `$0.0123` : le seuil de quatre décimales est à **0,01**, et
le déplacer aurait changé le comportement. La traduction n'a touché que la langue du format, pas son
seuil.

**Méthode** : une section porte le nom du **moment**, pas celui de l'objet qu'elle règle. Le reste du
non-dit s'est déduit d'un seul geste — chercher, pour chaque réglage, ce qui n'était dit nulle part
ailleurs dans l'interface.

## Correction du lot précédent — des listes de choix, et le dossier rendu au rail (livré)

Retour de l'utilisateur, deux phrases : « la plus part des configuration ont des données existantes
bien definis à selectionner, pourquoi ne pas avoir mis des dropdowns ? » et « la section workspace
pour changer de chemin de dir, où la pertinence si l'utilisateur doit aller dans les settings pour
ça alors que c'est une action évidente et prioritaire […] il peut déjà ajouter des dossiers dans la
bar de navigation ». Les deux sont justes.

### Défaut 1 — des champs de texte pour des ensembles finis

`model`, `small_model`, `default_agent` et `shell` étaient des `input` : l'interface connaissait la
réponse et la faisait porter au clavier. Ce sont maintenant quatre `select` alimentés par le serveur.

**La source, choisie sur mesure, pas sur intuition.** `GET /provider` rend déjà tout — et pèse
**6,7 Mo en 1 198 ms** : c'est lui qui gelait la feuille. La surface entière (`GET /doc`, 119 routes)
en donne d'autres :

| route | poids | ms | contenu |
|---|---|---|---|
| `/provider` | 6,7 Mo | 1 198 | 228 fournisseurs, 8 775 modèles — **écarté** |
| `/config/providers` | 531 ko | **49** | 7 fournisseurs, 696 modèles — **retenu** |
| `/api/model` | 491 ko | 1 733 | 697 modèles — non retenu (plus lent) |
| `/agent` | 1,27 Mo | 37 | 34 agents → 6 primaires retenus |
| `/pty/shells` | **353 o** | 110 | 4 interpréteurs |

`/pty/shells` n'est **pas dans le SDK** (« Request is not supported by this version of OpenCode
Server », mesuré) : appel en `fetch` direct, et `/pty` ajouté au proxy Vite — sans quoi Vite rend
`index.html` avec un `200` et la liste reste **vide sans erreur**.

La valeur d'un interpréteur est le **nom** (`pwsh`), pas le chemin : `Shell.preferred` → `resolve`
essaie un chemin enraciné, et `which(nom)` sinon ; le nom survit à une réinstallation.

### Défaut 2 — une action de premier plan rangée dans un panneau

Le bloc `Workspace` a été **retiré** de `General` : on change de dépôt plusieurs fois par jour et le
pied du rail porte déjà le geste. Ce qui manquait n'était pas un second endroit mais ce qui
**accompagne** le geste — le champ du rail ne disait ni ce qu'on y écrit, ni qu'un dossier inconnu
rend un rail vide **sans erreur**. Il a gagné une infobulle qui dit sa conséquence, et la complétion
(`GET /project`, 962 octets) y est revenue. Une leçon, écrite dans `CIBLE.md` : *un panneau de
réglages est l'endroit de ce qui n'a pas besoin d'être au premier plan ; y ranger une action
quotidienne ne la range pas, il l'enterre.*

### Défaut 3 — trouvé en vérifiant, pas en écrivant

La capture de vérification a montré les quatre listes sur « server default », alors que `Config`
porte un modèle. Mesuré au CDP : `domValue: ""` et `selectedIndex: 0` sur les quatre, alors que le
modèle configuré figurait bien parmi les 697 options.

Un `<select>` à qui l'on donne une valeur qu'aucune `<option>` ne porte **encore** retombe sur la
première, et n'y revient plus — c'est exactement la séquence réelle : `Config` arrive, les listes
49 ms plus tard. L'écran affichait donc « server default » sur une configuration renseignée, c'est-à-
dire un mensonge, et précisément sur ce qu'on venait d'ajouter. Corrigé en posant la valeur dans un
effet qui **lit aussi les choix** : quand les options changent, la valeur est réappliquée.

**Le test n'a rien vu.** Écrit d'abord comme un simple « monte et vérifie », il **passait sur le code
fautif** : jsdom insère les options avant que la valeur soit posée, il ne rejoue pas la course. Il a
fallu le réécrire pour viser le **mécanisme** — simuler la sélection perdue, puis laisser les options
changer — pour qu'il échoue (`expected '' to be 'opencode-go/kimi-k2'`), et c'est le navigateur qui a
tranché. Leçon : quand un défaut vient d'un **ordre d'arrivée**, jsdom ne peut pas l'attraper, et un
test vert sur du code fautif est pire qu'aucun test.

### Défaut 4 — deux modèles, un seul libellé

Trouvé sur la capture de vérification du défaut 3. `Default model` et `Small model` étaient deux
valeurs différentes — `command-code/deepseek/deepseek-v4.1-flash` et
`opencode-go/deepseek-v4.1-flash` — et les deux s'affichaient « DeepSeek V4.1 Flash ».

Mesure : **696 modèles pour 509 libellés distincts** ; 141 libellés sont portés par plusieurs modèles
(187 options en trop), et les deux modèles configurés partageaient tous deux leur libellé avec trois
autres. Fermé, un `<select>` n'affiche que le libellé : cinq valeurs s'écrivaient pareil.

Le libellé est désormais `Nom · Fournisseur`, toujours, et la liste est plate. Mesure après :
« DeepSeek V4.1 Flash · Command Code GOAT » et « DeepSeek V4.1 Flash · OpenCode Go », 697 options,
**0** `optgroup`, `select` à 440 px — la partie qui lève l'ambiguïté n'est pas la première coupée.

### Ce que la projection évite, et ce qu'elle ne peut pas éviter

`GET /config/providers` **rend les clés des fournisseurs en clair** : 7 champs `key`/`apiKey`,
6 chaînes `sk-…`. `/api/model` en rend **580**. La route « sans secrets » n'existe pas — c'est une
limite du serveur. La projection ne lit que `name`, `id` et le libellé d'un modèle ; le reste est
abandonné avant d'entrer dans un signal, et un test l'assure (`modelCatalog` sur une charge piégée).
**Le correctif de fond reste côté serveur** : une route qui ne renvoie pas les clés.

### Mesures

```
General : 2 réglages -> 5 ; 4 `select` alimentés + 1 champ (`Username`)
  select rendus : 4/4 (CDP) | fournisseurs groupés : 7 | modèles : 696 | interpréteurs : 4
  option vide « server default » présente ; valeur hors liste affichée quand même
blocs : Defaults · Identity · Environment (Workspace retiré)
```

### Preuve

```
vitest run -> 13 fichiers, 220 tests, exit 0
tsgo --noEmit -> exit 0

CDP, onglet 5180 : .set-control SELECT|SELECT|SELECT|INPUT|SELECT
  optgroups : Command Code GOAT, DeepSeek, Nvidia, OpenCode, OpenCode Go, OpenRouter, OrcaRouter
  modèles (3 premiers) : command-code/claude-fable-5 …
  interpréteurs : bash, cmd, powershell, pwsh
  capture general3.png, clip 1180x880, 102 ko
```

### Ce qui reste

Les clés en clair restent dans la réponse du serveur, sur le réseau local — hors du périmètre de l'UI.
Autrement dit : **la liste des modèles ne se paie plus qu'une fois par session** (voir le lot suivant),
mais elle se paie toujours 531 ko, et le correctif de fond des clés reste côté serveur.

## Lot suivant — les identifiants descendent, les listes se cachent (livré)

Deux décisions, posées ensemble parce qu'elles se décidaient pareil — et **prises par l'utilisateur**,
pas par moi : elles portent sur son écran, et le raisonnement seul ne tranche pas où mettre quelque
chose qu'il voit tous les jours.

### L'audit du premier plan, dans les deux sens

La règle apprise au lot précédent — *une action de premier plan ne se range pas dans un panneau* — a
été retournée sur le pied du rail. Il portait trois choses : le dossier de travail (action
quotidienne : sa place), `settings` (l'entrée du panneau : sa place), et un bouton `credentials` avec
un badge permanent « identifiants ✓ », pour un réglage qu'on touche **une fois par serveur**. Un badge
qui ne change jamais ne dit rien ; il occupe.

Le bloc `Server` de `General` porte désormais l'adresse, le nom, le mot de passe, et `Forget` — qui
n'apparaît que s'il y a quelque chose à oublier. Ce que la popover ne montrait pas, la page le montre :
elle **lit** l'adresse du serveur et le nom déjà enregistré, sans les réécrire pour les voir.
L'adresse est en lecture seule : elle vient de `location.origin` ou d'une variable de build, donc un
champ de saisie donnerait l'illusion d'un effet.

### Le cache, et son point d'invalidation

`General` relisait **1,8 Mo** à chaque ouverture : 531 ko de modèles (`/config/providers`) et 1,27 Mo
d'agents (`/agent`) — pour deux listes qui ne changent que si l'on écrit quelque chose. Elles ne sont
plus relues que si elles sont absentes, et l'invalidation est **nommée chez le seul writer qui peut
les changer** : `saveProvider` (authentifier un fournisseur change les modèles qu'il propose) et
`saveAgent`. Les interpréteurs ne sont pas cachés : 353 octets, il n'y a rien à économiser.

### Incident de méthode — une édition qui a supprimé un fichier

En voulant retirer le CSS devenu mort (`.auth-form`, `.auth-row`), j'ai appelé l'outil d'édition avec
un `oldString` **vide**. Le remplacement s'est appliqué à tout le fichier : **1 725 lignes de
`styles.css` supprimées**, dont les changements non commités du lot (`.set-value`). Réparé par
`git checkout` depuis le dernier commit, puis les deux changements réappliqués par des éditions
ciblées. Vérifié par le nombre de lignes et par grep de six jetons attendus (`--bluish-950`,
`--fs-title`, `.sheet-tab`, `.set-row`, `.switch-track`, `.provider-head`).

**La leçon** : un `oldString` vide n'est pas « tout remplacer » anodin — c'est une suppression de
fichier déguisée en édition. Et la réparation n'a coûté que les changements **non commités** : le
commit du lot précédent les portait déjà.

### Preuve

```
vitest run -> 13 fichiers, 226 tests, exit 0
tsgo --noEmit -> exit 0
styles.css : 1 467 lignes restaurées, 6 jetons de contrôle présents

CDP, onglet 5180, page General :
  railFoot      "⌂ settings"                        (plus de bouton credentials)
  blocks        Defaults | Identity | Environment | Server
  addressShown  "same origin"  |  passwordField true
```

### Ce qui reste

Trois résidus, inchangés : les clés des fournisseurs en clair dans la réponse du serveur (correctif
côté serveur) ; une liste d'interpréteurs fermée aux quatre que le serveur cherche lui-même (`nu`,
`fish`, WSL) ; et le cache, qui vit **le temps de la page** — un rechargement le vide, ce qui est le
comportement voulu mais n'est pas écrit à l'écran comme tel.

## Lot suivant — la page Providers : la collection se cherche, le détail se règle (livré)

La règle était écrite dans `CIBLE.md` **avant** le premier appel d'API, et c'est ce qui a tenu : un
écran de réglages décompose sa donnée en **1 → n**. La collection est une grille qu'on cherche, un
élément est une page qu'on règle. Jamais sept formulaires empilés — c'est-à-dire jamais un catalogue
qui prend la place du réglage.

### L'API n'a pas décidé l'écran

Le sondage a suivi la cible, pas l'inverse. Quatre verdicts, dont un qui tombe :

- **R1 tenu** — `models` est une **carte** dans `/config/providers` (122 entrées pour `orcarouter`),
  pas une liste par fournisseur : le détail s'affiche sans second appel.
- **R2 tenu, mais deux magasins** — une clé s'écrit par l'authentification (`PUT /auth/{providerID}`,
  `POST /auth/{id}/keys`), une `baseURL` par la configuration (`provider.<id>.options.baseURL` dans
  `/global/config`). **Correction, mesurée après livraison** : l'écran n'écrit pas les deux. Seul `PUT /auth/{id}` est
appelé — ni création de fournisseur, ni `baseURL`, ni `models`, ni `discover`. La page livrée affiche
et pose une clé, et seulement pour les **8** fournisseurs que `/provider/auth` déclare (`openai`,
`gitlab`, `poe`, `cloudflare-workers-ai`, `cloudflare-ai-gateway`, `azure`, `digitalocean`, `xai`).
Les 7 fournisseurs configurés n'y sont presque pas — `orcarouter` non — donc pour eux le panneau
d'identifiants ne rendait **rien du tout**, pas même la note de repli : elle vit à l'intérieur du `For`,
qui ne parcourt qu'une liste vide.
- **R3 tombe** — il n'existe pas de modèle par défaut **par fournisseur** : `Config.model` est global.
  Le contrôle s'appelle donc « Default for new sessions » et nomme sa portée, au lieu de promettre un
  défaut par fournisseur que le serveur n'a pas.
- **R4 tenu** — `whitelist`/`blacklist` et les surcharges `models.<id>` passent par `/global/config`,
  et `PATCH /config` matérialise un `config.json` à la racine du dépôt (mesuré) : un panneau de
  réglages vise `/global/config`, qui ne dépose rien dans l'arbre de travail.

`ProviderBlock` disparaît de `settings-sheet.tsx` : la section `Providers` porte désormais
`providers.tsx` (`ProviderGrid`, `ProviderDetail`, `ProvidersSection`), et le schéma de l'écran vit
dans `settings.ts` (`providerSummary`, `catalogSummaries`, `providerModelChoices`, `scopeKey`,
`scopedValues`) — les valeurs saisies sont préfixées `id:clé` et relues par `providerValuesFor(id)`.

### Le contrôle de choix, une fois pour toutes

Les quatre listes de `General` avaient chacune leur `<select>` natif — et un défaut mesuré : quand les
`<option>` arrivent **après** la valeur posée par le code, le select retombe sur sa première option et
n'y revient plus (`domValue: ""`, `selectedIndex: 0`). Un mensonge à l'écran, que jsdom ne rejoue pas —
un test « monte puis vérifie » passe sur le code fautif.

Le `<select>` est donc remplacé partout par `picker.tsx` : un contrôle cherchable, une popup en
`position: fixed`, avec sa propre barre de défilement (un `<select>` natif ne peut pas obéir : sa liste
est dessinée par le système). Mesuré au CDP : 697 entrées, filtre focalisé à l'ouverture — la `ref`
Solid étant appelée **avant** l'insertion du nœud, le focus est posé dans un `queueMicrotask`.

### Preuve

```
vitest run    -> 14 fichiers, 242 tests, exit 0
tsgo --noEmit -> exit 0

CDP, onglet 5180, section Providers :
  grille   7 tuiles  |  count "7 of yours"  |  première tuile "OrcaRouter"
  détail   titres ["OrcaRouter ready", "122 models"]  |  122 lignes de modèles
           filtre présent  |  libellé "Default for new sessions"  |  état "ready"
  retour   "← Providers / OrcaRouter"  ->  grille de nouveau, détail disparu
```

### Ce qui reste

Deux résidus du lot : la page relit `/config/providers` (531 ko) à chaque sélection, et l'écriture
d'une clé n'est pas vérifiée de bout en bout — la vérification CDP s'est arrêtée avant d'écrire quoi
que ce soit côté serveur, volontairement (le fournisseur ouvert était déjà `ready`, donc aucun
formulaire de méthode à l'écran). Restent aussi les trois résidus du lot précédent, inchangés.

## Lot suivant — la page Providers écrit (livré ; vérification navigateur bloquée)

La critique était juste, et elle a coûté une livraison pour rien : livrer un écran qui **affiche** un
fournisseur et ses modèles ne sert à rien si l'on ne peut ni en déclarer un, ni le régler, ni lui
donner des modèles. La page écrit désormais ce qui manquait.

### Ce que l'écriture a exigé de savoir

- **Le schéma accepte n'importe quel identifiant** : `provider` est une carte libre (`config.ts:241`,
  `Schema.Record(String, ConfigProvider.Info)`) ⇒ une passerelle maison est déclarable. Il lui faut un
  `npm` — l'adaptateur qui parle — et une `options.baseURL` — à qui.
- **L'ajout est sans retour** : sur `/config` comme sur `/global/config` il n'existe qu'un `GET` et un
  `PATCH` qui **fusionne** — aucun `PUT`, aucun `DELETE`. Un fournisseur ajouté par l'écran ne se
  retire que dans le fichier. C'est écrit à côté du bouton, avant le clic.
- **Il n'existe pas de statut « désactivé »** : `ModelStatus` vaut `alpha|beta|deprecated|active`. Le
  seul levier d'exclusion est `blacklist`, et un tableau est **remplacé**, jamais concaténé ⇒ on écrit
  la liste entière, recalculée depuis celle qu'on vient de lire.
- **`discover` agit au chargement, pas à la requête** (`provider.ts:1570`) : cocher la case ne fait pas
  apparaître les modèles dans la seconde. La note le dit — sinon on cherche le défaut ailleurs.
- **Un fournisseur créé n'apparaît pas tout de suite** dans `/config/providers` : la grille fusionne la
  configuration (`mergeDeclared`), sans quoi l'écran dirait « créé » puis ne montrerait rien.

### Ce qui a été ajouté

`settings.ts` : six constructeurs purs (`providerId`, `providerPatch`, `modelPatch`, `discoverPatch`,
`blacklistPatch`, `toggleModel`) plus `mergeDeclared`. Deux règles qu'un `...spread` ne tenait pas :
**un champ vide ne s'écrit pas** (`config.ts:513` retire la clé quand la valeur est une chaîne vide :
écrire `""` **efface**), et le patch partiel **fusionne sans retirer**.

`providers.tsx` : un bouton `+ add provider` sur la grille, replié au repos ; un panneau `Connection`
(baseURL, paquet npm, case de découverte) ; un panneau `Models` qui ajoute un modèle à la main et
exclut/restaure chaque ligne ; et une note là où les 220 autres fournisseurs déclarent une méthode —
le panneau restait **muet**, la note de repli vivant à l'intérieur de la boucle.

`app.tsx` : cinq handlers (`createProvider`, `saveConnection`, `setDiscover`, `addModel`,
`excludeModel`) écrits par `saveConfig` vers `/global/config`, plus `providerEntry`/`connectionFor`/
`excludedFor`/`modelsFor` et la grille fusionnée.

### Preuve

```
vitest run -> 16 fichiers, 263 tests, exit 0   (9 tests d'écriture + 12 tests d'écran ajoutés ici)
tsgo --noEmit -> exit 0
```

L'espion de `fetch` posé dans le navigateur **prouve** que l'interception fonctionne : les appels
réels de la page ont été relevés (`GET /pty/shells`, `GET /global/config`, `GET /config/providers`,
`GET /agent?directory=tester`, `GET /provider/auth?directory=tester`) et `/global/config` est bien
refusée quand l'espion la coupe.

### Ce qui n'est **pas** prouvé

Le parcours de clic complet n'a pas été observé : l'attachement CDP a expiré quatre fois, dont sur un
onglet neuf, après que les trois ports et la liste des onglets eurent répondu. Les sondes précédentes
regardaient par ailleurs **le détail** d'un fournisseur — ce qui explique un `tiles: 0` et l'absence
du bouton de recherche, et rien d'autre.

Surtout : je n'ai **pas** écrit dans la configuration de l'utilisateur pour prouver l'aller-retour. Un
fournisseur d'essai serait resté dans son fichier, et l'API ne sait pas le retirer. La preuve d'une
écriture réelle demande son accord.

### L'aller-retour réel, prouvé sur une instance isolée

L'utilisateur a tranché : **serveur isolé**. Un second couple a été monté — serveur sur **4097** avec
ses propres dossiers XDG (`…\Temp\opencodev2\iso`), webui Vite sur **5181** pointée dessus par
`OPENCODE_SERVER_PORT` (le proxy lit cette variable, `vite.config.ts:8`). L'écran de `General` a
confirmé l'isolation de lui-même : « written to …\iso\config\opencodev2\opencode.jsonc ».

Les quatre gestes ont été faits au clic, et le fichier les porte tous :

```json
"iso2": {
  "npm": "@ai-sdk/openai-compatible",
  "options": { "baseURL": "https://iso2.test/v1" },
  "discover": true,
  "models": { "kimi-k2": { "name": "kimi-k2" } },
  "blacklist": ["kimi-k2"]
}
```

…et la grille est passée de « 2 of yours » à « 3 of yours » avec la tuile `iso 0 models no key` : la
fusion `mergeDeclared` fait donc son travail — sans elle, l'écran aurait dit « créé » puis n'aurait
rien montré.

**Un défaut réel, trouvé par cette preuve et invisible aux tests** : le premier fournisseur créé
(`iso`) n'a reçu **aucun `npm`**. Le champ affichait `@ai-sdk/openai-compatible` — une valeur montrée
et jamais envoyée, parce que le brouillon ne portait que `id` et `baseURL`. Un fournisseur déclaré et
sans adaptateur, donc inutilisable. Corrigé par `newProviderDraft()` : ce que l'écran montre part.
Le test qui manquait est écrit, et `iso2` — créé après le correctif — porte bien son `npm`.

---

## Lot suivant — le fil de conversation, refondu autour de l'étape (livré)

Constat de départ, mesuré et non supposé : **le texte ne pèse que 10,6 % de ce qui défile**. Relevé
sur 4 conversations réelles de la copie de la base (273 messages, **7 782 parts**) :

| part | nombre | avant ce lot |
|---|---|---|
| `tool` | 2 262 | rendu — une ligne, mais sans son titre |
| `step-start` | 1 447 | **filtré** |
| `step-finish` | 1 440 | **filtré** — porte `cost`, `tokens`, `reason` |
| `reasoning` | 1 404 | rendu, replié, sans durée |
| `text` | 823 (10,6 %) | rendu |
| `patch` | 400 | **filtré** |

Champs présents et jamais lus avant ce lot : `tool.state.title` (2 242), `tool.state.time` (2 262),
`stepFinish.cost`/`tokens` (1 440), `msg.cost`/`tokens` (230). Concevoir le fil comme une
conversation de prose cachait donc **90 % du contenu** — puis on s'étonnait de ne pas suivre ce que
fait l'agent.

### Décisions

- **L'unité de lecture est l'étape**, pas le message (`groupTurns` puis `groupSteps`,
  `view-model.ts`) : ~6 appels au modèle par réponse. La ligne d'étape s'écrit
  « `step 3 · 12 actions · 8.4s · $0.123 · 31k tokens` » — le prix est une donnée de **lecture**,
  pas de comptabilité.
- **La prose se lit, le travail se vérifie.** Prose de l'agent au corps de lecture, en texte nu ;
  outils, raisonnement et patches en **une ligne** chacun, dépliables sur place. Une étape replie son
  travail, jamais sa prose.
- **Le fil est append-only à l'affichage.** Il était rechargé **en entier** par REST à chaque
  événement citant l'identifiant de session — cause directe du saut de défilement et du clignotement.
  `reduceThread` applique l'événement ; le rechargement ne subsiste que pour un message encore
  inconnu de la page.
- **Le suivi du bas est conditionnel** : rien ne se déplace si l'on a remonté le fil. Le suivi
  inconditionnel rendait la lecture impossible.
- **Bornes** : une sortie longue s'affiche sur 12 lignes puis « show N more lines » ; un patch
  nomme 8 fichiers puis « show N more files ». Le volume d'une sortie n'apparaît **que** s'il y a
  quelque chose à révéler (§3.8).
- `patch`, `compaction` et `retry` deviennent **visibles** : les filtrer faisait mentir le fil sur ce
  qui s'est passé. `step-start`, `snapshot` et `agent` restent invisibles — aucun contenu propre.
- `text.synthetic` (73) et `text.ignored` (70) sont **étiquetés** : un texte injecté, ou écarté,
  n'est pas ce que l'agent a dit.

### Contrats relevés — la partie qui aurait pu être fausse

| fait | preuve |
|---|---|
| `/event` porte `message.part.updated` **et** `message.part.delta` | sonde live sur un tour réel : 17 et 12 occurrences |
| `/global/event` n'en porte **aucun** | même sonde : 88 trames, aucune de ces deux types, autre enveloppe sans `type` au premier niveau |
| `properties` porte la partie **aplatie** + `messageID`/`sessionID` | relevé sur le fil — le schéma (`message-v2.ts:692`) annonce `{sessionID, part, time}` |
| ±lignes d'une écriture = `state.metadata.filediff` | 603 occurrences de `{file, patch, additions, deletions}` |
| `PatchPart` ne compte pas les lignes | il ne porte que `hash` et `files[]` |
| `bash.state.output` = sortie complète | 804 o, contre 589 o pour `metadata.output` |
| tailles de sortie | médiane 4 lignes, p90 46, p99 191, max 1 349 (2 410 mesures) |

### Preuve

```
vitest run     -> 16 fichiers, 306 tests, exit 0   (+42 pour ce lot)
tsgo --noEmit  -> exit 0
vite build     -> exit 0
```

Poids après ce lot, mesuré (`bun run build`, vite 7.1.4) :

| fichier | brut | gzip |
|---|---|---|
| `index.html` | 1,11 ko | 0,61 ko |
| `assets/index-*.css` | 24,33 ko | 4,66 ko |
| `assets/index-*.js` | 139,36 ko | 38,02 ko |
| **total utile** | **164,8 ko** | **43,3 ko** |

Budget de `WORKFLOW.md` §4 : premier rendu utile < 150 ko compressés, bundle total < 400 ko.
**Respecté** — 43,3 ko compressés, soit un facteur 3,5 de marge. À noter pour la suite : le JS est
passé de 78 à 139 ko brut depuis le lot « surface Statut », l'essentiel venant des lots `Providers`
et de celui-ci ; la marge reste confortable mais elle se réduit, et c'est le seul chiffre du
chantier qui va dans ce sens.

Vérifié au navigateur sur l'**instance isolée** (Chrome 9222 → webui 5181 → serveur de dev 4097
lisant la copie de la base), DOM lu par CDP :

```
.step = 33   .turn = 6   .patch = 7   .prose = 2
stepHeads = ["step 1 · 2 actions · 2.9s · $0.007 · 45.1k tokens",
             "step 3 · 6 actions · 2.8s · $0.0008 · 48.6k tokens", …]
tool-diff = ["+1 −1", "+9 −9", "+4 −4", …]
noms de type de protocole affichés = 0
```

**Le seul écart entre l'intention et le rendu** portait sur la source des ±lignes : la conception les
supposait dans le patch, ils sont dans `metadata.filediff`. C'est la sonde qui l'a montré, pas la
lecture du schéma — et le supposer aurait produit une ligne d'écriture muette.

### Réserve

Ce lot n'ajoute pas de champ de saisie dans le fil : la seule écriture qui y reste est la réponse à
`question.asked`, conformément à §3.1. La vérification porte sur les conversations existantes de la
copie, pas sur un tour en cours d'écriture — le comportement append-only est prouvé par la sonde live
et par les tests du réducteur, pas observé « à l'œil » pendant une génération.

---

## Lot suivant — la question de l'agent, la seule écriture du fil (livré)

**Ce lot vient d'un audit, pas d'une demande.** §3.1 et §3.9 du document de conception faisaient de
`question.asked` **le seul contrôle du fil**, en le motivant : « quand l'agent pose une question, il
est **bloqué** dessus — ne pas répondre arrête la conversation ». Le lot précédent avait implémenté
deux des quatre interactions listées en §3.9, dont celle-là. Vérification faite dans le code : les
événements `question.asked`/`replied`/`rejected` existaient bien (`question/index.ts:90-92`), les
routes aussi (`groups/question.ts:27,40,52`), et la webui n'en traitait **rien** — les seules
occurrences du mot « question » dans `packages/webui/src` étaient des commentaires en français et une
entrée d'icône d'outil.

Autrement dit : **une session dont l'agent posait une question n'avait aucune sortie à l'écran.** Le
fil ne l'affichait pas, et rien d'autre ne le faisait.

### Contrat relevé

| élément | forme |
|---|---|
| `question.asked` | `{ id, sessionID, questions[{ question, header, options[{label, description}], multiple?, custom? }], tool? }` |
| `question.replied` | `{ sessionID, requestID, answers[] }` |
| `question.rejected` | `{ sessionID, requestID }` |
| réponse | `POST /question/:requestID/reply` — `{ answers: string[][] }` |
| rejet | `POST /question/:requestID/reject` |
| retrait | sur **`requestID`**, pas sur `id` — même piège que les permissions |

**La réponse est positionnelle.** `answers` est un tableau de libellés **par question, dans l'ordre
des questions posées** : l'index est le contrat, et une réponse décalée d'un cran répondrait à la
mauvaise question. C'est ce qui a dicté la forme du brouillon (`emptyAnswers`) et le fait qu'aucun
affichage ne réordonne les questions reçues.

Deux règles de saisie qui découlent du contrat, pas du goût : en choix **unique**, cocher
**remplace** (sinon le serveur reçoit deux libellés pour une question qui n'en attend qu'un) ; un
texte libre **est** la réponse de sa question, il ne s'ajoute pas aux libellés cochés.

### Le défaut que ce lot a révélé — quatrième fois le même piège

La feuille ne s'affichait **pas**, alors que tout était correct côté serveur. Cause, mesurée :

```
GET http://127.0.0.1:5181/question  -> 200  content-type: text/html     (index.html)
GET http://127.0.0.1:5181/permission -> 200  content-type: application/json
```

`/question` **manquait dans `API_PREFIXES`** de `vite.config.ts`. Le proxy Vite rendait donc
`index.html` avec un `200`, le SDK croyait recevoir du JSON, échouait à le parser, et le `catch`
avalait l'erreur : `questions()` restait vide, la feuille ne s'affichait jamais, **sans le moindre
message**. C'est le piège que le fichier de config documente déjà trois fois (`/command`, `/plugin`,
`/pty`, `/provider/auth`) — et il s'est refermé une quatrième fois sur une route que j'avais
branchée moi-même dans le même lot.

Deux leçons, toutes deux consignées dans `AGENTS.md` :

1. **Toute route consommée par la webui doit être dans `API_PREFIXES`**, et le contrôle se fait
   **par le proxy**, sur le `content-type`, jamais sur le status seul.
2. **Invisible aux tests** : jsdom n'a pas de proxy, donc les 23 tests de ce lot passaient tous
   pendant que l'écran était vide. C'est la vérification navigateur qui l'a trouvé — et seulement
   parce qu'elle a été faite sur le **vrai** serveur, avec une vraie question en attente.

### Preuve

```
vitest run     -> 16 fichiers, 327 tests, exit 0   (+21 pour ce lot)
tsgo --noEmit  -> exit 0
```

**Bout en bout, par l'API** (la charge exacte que l'UI envoie) :

```
GET  /question                -> 1 en attente : que_136d4d859001LySbaHxT1T2Fqo
POST /question/{id}/reply  { answers: [["Blue (the calm one)"]] }   -> 200 true
/event                        -> question.replied = 1
                                 { requestID, answers: [["Blue (the calm one)"]] }
GET  /question                -> 0
après la réponse              -> 2 parties émises, dernier message finish="tool-calls"
```

**L'agent se débloque** : c'est le point qui compte, et il est mesuré, pas supposé.

**Vérifié au navigateur** (Chrome isolé 9222 → webui 5181 → serveur 4097 sur la copie), sur une
vraie question en attente, DOM lu par CDP :

```
5181/question -> 200  content-type: application/json      ← le correctif, prouvé par le proxy
foundAt: 0  questionPresent: true
header: "Couleur"   text: "Quelle couleur veux-tu utiliser ?"
options: ["Blue (the calm one)…", "Red (the loud one)…"]
answerDisabled: true      (rien de coché : répondre reste impossible)
customField: true
```

### Ce que ce lot a coûté en méthode

Le premier essai de déclenchement a **expiré sans rien afficher**, et c'était une information :
j'avais utilisé la route **bloquante** `POST /session/{id}/message`, qui ne rend la main qu'à la fin
du tour — or le tour ne finit pas, il attend la réponse. La requête ne revenait donc jamais. C'est
une confirmation indépendante de la prémisse de §3.1 : la question bloque vraiment. Corrigé en ne
l'attendant pas (`void fetch(...)`).

Second coût, à consigner : l'expiration d'un shell **emporte son arbre de processus**. Le serveur de
dev (4097) et le serveur Vite (5181) lancés depuis un shell de cette session sont morts avec lui.
Les deux tournent désormais comme **tâches gérées** (`devdb-serve`, `webui-dev-5181`), qui survivent
aux shells. Piège déjà connu (F3), mais il s'est repayé ici.

### Réserve — close par la mesure

Le rejet (`Dismiss`) n'était pas vérifié de bout en bout ; il l'est désormais, sur une vraie question
en attente, avec la charge exacte du bouton (`POST /question/{id}/reject`, sans corps) :

```
GET  /question                       -> 1 en attente : que_136d7b062001UA70LSLJR4HYIs
POST /question/{id}/reject           -> 200 true
/event                               -> question.rejected = 1
                                        { sessionID, requestID: "que_136d7b062001UA70LSLJR4HYIs" }
GET  /question                       -> 0
trace de l'outil question            -> status "error", « The user dismissed this question »
session                              -> session.idle (l'agent est débloqué)
```

Le message d'erreur de l'outil est celui de `RejectedError` (`question/index.ts:96-98`) : le refus
remonte donc jusqu'à l'agent, qui sait **pourquoi** il a été débloqué et non seulement qu'il l'est.
Aucune réserve ne subsiste sur ce lot.

**Note de méthode** : cette vérification a aussi servi de nettoyage — la question utilisée était
celle laissée en attente par la vérification navigateur, donc le bac à sable est revenu à **0
question en attente**. Une vérification qui laisse l'environnement plus propre qu'elle ne l'a trouvé
vaut mieux qu'un nettoyage séparé.

---

## Lot suivant — copier, la seule action de lecture du fil (livré)

Dernier point de §3.9 : « copier une commande, un chemin, un bloc ». Vérifié dans le code avant de le
croire fait : **aucune** fonction de copie n'existait (`clipboard`, `writeText`, `onCopy` — zéro
occurrence dans `packages/webui/src`). Les quatre interactions de §3.9 sont donc désormais couvertes.

### Ce qu'on copie — la valeur, jamais le libellé

C'est la décision qui compte, et l'écart n'est pas cosmétique. La ligne d'un `bash` affiche son
**titre** — « Git status and diff stat » — qui ne sert à rien une fois recollé ; ce qu'on veut
recoller est la commande. Mesuré : `tool.state.title` est présent 2 242 fois sur 2 262 outils, et il
est une **description** pour un `bash`, un **chemin** pour `read`/`write`/`edit`. D'où deux règles
distinctes (`copyableText`) plutôt qu'une seule devinette — et rien à copier pour un outil dont le
titre est une phrase (`turn_plan`, `question`).

**Et l'on copie la sortie complète, jamais l'aperçu borné.** Copier les 12 lignes affichées quand
l'outil en a produit 412 donnerait un résultat tronqué **qui a l'air complet** : c'est le pire des
cas, et c'est pour ça que `copyableOutput` lit `state.output` et non l'aperçu.

### Où, et pourquoi là

§3.8 interdit un bouton au repos, et `AGENTS.md` impose que l'action se révèle **au survol de
l'élément qui porte l'information** — jamais dans une colonne à côté, où elle prendrait la place du
texte qu'on vient lire. D'où :

| emplacement | révélation |
|---|---|
| les chemins d'un patch | au survol de **la ligne qui porte le chemin** |
| la commande et la sortie, dans le détail d'un outil | visibles d'emblée — le panneau **est** déjà le dépli |

### Preuve

```
vitest run     -> 16 fichiers, 339 tests, exit 0   (+12 pour ce lot)
tsgo --noEmit  -> exit 0
```

Vérifié au navigateur sur l'instance isolée : le bouton apparaît dans le détail déplié avec son
libellé (« Copy output »), et un **clic fiable** (CDP `Input.dispatchMouseEvent`, pas un `.click()`
JS) rend `{"text":"copied","classes":"copy done","secure":true,"hasClipboard":true}`.

**Un faux négatif, et ce qui l'a rendu diagnosticable.** Le premier essai, par `.click()` en JS,
affichait **« failed »**. Ce n'était pas un défaut : `.click()` ne donne pas d'activation utilisateur,
donc `navigator.clipboard.writeText` refuse — et le repli `execCommand` échoue pour la même raison.
Ce qui a permis de le voir, c'est que le bouton **dit** son échec. S'il avait affiché « copié »
d'optimisme, j'aurais conclu que le presse-papiers marchait. La leçon est consignée dans `AGENTS.md`,
avec la méthode du clic fiable.

### Un dégât, et sa réparation

En insérant les règles CSS de ce lot, l'édition a **supprimé 51 lignes** de `styles.css` : mon
`oldString` avait ses deux extrémités éloignées dans le fichier, et le remplacement a couvert tout
l'intervalle — emportant `.boundary` et l'intégralité du bloc `.question` du lot précédent. Réparé par
`git checkout -- packages/webui/src/styles.css` (la révision commitée les contenait), puis réappliqué
avec des ancres **courtes et contiguës**, et vérifié par nombre de lignes **et** grep.

Second piège rencontré dans la foulée : `-SimpleMatch` **avec** `[regex]::Escape` cherche le backslash
littéral, donc **tous les compteurs rendaient 0** — j'ai failli croire la restauration ratée alors que
le fichier était sain. Les deux leçons sont dans `AGENTS.md`.

### Réserve — close par la mesure

Le clic fiable n'avait été observé que sur un bouton (« Copy output »), la révélation au survol des
chemins de patch restant non vérifiée. Elle l'est : sur une session réelle (101 patchs), ligne
ramenée au centre puis survol **fiable** par CDP :

```
au repos          -> opacité calculée "0"      (le bouton n'existe pas au repos, §3.8)
après survol      -> opacité calculée "1", li:hover = true
```

Les deux moitiés de la règle sont donc vérifiées : **rien au repos**, **révélé au survol de la ligne
qui porte le chemin**.

**Deux faux négatifs traversés pour y arriver, tous deux consignés dans `AGENTS.md`** — et tous deux
de mon fait, pas du code :

1. **Survol hors viewport.** Le fil est long : la ligne visée était à `y = -70553`, donc le survol
   ne touchait rien. Corrigé par `scrollIntoView({block:'center'})` **avant** de mesurer le rectangle.
2. **Sonde qui bascule.** Déplier un patch est un **basculement** : le run précédent l'avait laissé
   ouvert, donc le clic suivant l'a **refermé** (`liCount` 0). Corrigé en rechargeant pour partir d'un
   état propre et en rendant le dépliage **idempotent**.

Aucune réserve ne subsiste sur ce lot.

---

## Lot — densité, couleur, markdown, médias et statistiques (livré)

Quatre demandes, et un principe qui les tient ensemble : **par défaut rien de technique, et la
richesse n'apparaît que quand elle porte du contenu**.

### 1. La densité — révisée deux fois, la seconde par l'usage

Le fil ne pèse que **10,6 % de texte** (823 parts sur 7 782) : le lire tel quel, c'est lire 90 % de
matériel de vérification.

**Première tentative, rejetée.** Replier tout le travail derrière un contrôle unique « work ».
Verdict de l'intéressé : *« tu as fait en sorte d'afficher peu mais au final tu n'affiches rien du
tout »*. Le repli n'allégeait pas le fil, il le **vidait**. Et la **bordure gauche** ajoutée aux
lignes d'action a été rejetée dans le même mouvement : une bordure par ligne transforme la liste en
colonne de bandes.

**Version retenue — le flux.** Le travail défile **en continu, une ligne par fait**, toujours visible,
dans l'ordre des faits ; le détail se déplie sur **l'entrée elle-même**. Ce qui allège n'est pas de
cacher, c'est de **tenir en une ligne** — et le travail *était déjà* une ligne : le repli n'ajoutait
rien qu'une disparition. C'est la leçon la plus utile de ce lot, et elle est écrite dans §9.2.

### 2. Les statistiques déménagent — §9.3

`stepSummary` (« step 3 · 6 actions · 2.8s · $0.0008 · 48.6k tokens ») **quitte le fil**. Tout le
registre — nombre de tours, temps, jetons, coût — vit dans **le tiroir droit, onglet « Session »**,
ouvert par un bouton `stats` **toujours présent** dans le pied du rail. La ligne d'étape rejetée du
fil **est** le contenu de cette section.

Distinction qui gouverne le tri : `+12 −3` décrit le fichier (**reste**), `$0.0008` décrit la facture
(**part**).

### 3. La couleur — une grammaire, pas une décoration — §11

Les **douze familles** de `tool-icons.ts` reçoivent chacune une teinte, appliquée à l'**icône**
seulement : `fam-read` bleu, `fam-write` ambre, `fam-shell` vert, `fam-search` cyan, `fam-web` violet,
`fam-subagent` turquoise, `fam-ask` indigo, `fam-plan` ardoise, `fam-skill` rose, `fam-goal` orange,
`fam-todo` gris-bleu, `fam-generic` gris. La couleur ne peut pas diverger de l'icône : même source.
Une erreur reste rouge — la famille dit ce que fait l'outil, pas s'il a échoué.

### 4. Markdown, médias, documents — §12

- **Markdown** rendu par un analyseur **maison** (`markdown.ts`) qui produit un **arbre**, jamais du
  HTML : titres, listes, code clôturé avec sa langue, citations, tableaux, filets, et en ligne code /
  gras / italique / liens / images. **Sûr par construction** : tout le texte passe par Solid, donc il
  est échappé ; un `<img onerror=…>` dans une réponse reste du texte. Les destinations sont filtrées
  (`safeHref`) : `javascript:`, `data:text/html`, `vbscript:`, `file:` sont refusés ; les adresses
  relatives passent, et une `data:image/…` n'est acceptée **que** pour une image.
- **Médias** : « on rend quand on a les octets, on nomme quand on ne les a pas ». Les parties qui
  portent une **data URL** s'affichent (images, vidéos) — `state.attachments` en porte 25, mesuré.
  Un **chemin** seul ne peut pas s'afficher, et c'est une **limite mesurée** : `GET /file/content`
  rend `{"type":"text","content":""}` sur une image — il lit du texte, il ne sert pas d'octets.
- **Documents** : à la fin du dernier step de la dernière réponse, les fichiers des patches et des
  écritures (`metadata.filediff`), avec leurs ±lignes et la copie du chemin. Vide ⇒ il n'existe pas.

### Preuve

```
vitest run     -> 17 fichiers, 389 tests, exit 0
tsgo --noEmit  -> exit 0
vite build     -> exit 0
```

Navigateur (Chrome isolé → webui 5181 → serveur 4097 sur la copie), DOM lu par CDP :

```
sessions portant un media rendable : 29, dans 6 sessions (mesure sur 60 sessions, 20 309 parties)
markdown rendu                     : 1 108 paragraphes sur une session
familles appliquées                : fam-plan, fam-goal, fam-shell, fam-read (24 lignes d'action)
documents rendus                   : .docs = 1
densité et bordure (après révision):
  toolLinesAtRest    = 2          workToggles = 0
  toolLineBorderLeft = "0px none" toolHostBorderLeft = "0px"
  statsInThread      = false
```

### Réserves, exactement

1. **Les médias ne sont pas observés au navigateur.** 29 parties rendables existent (mesuré), mais
   aucune session scannée — 26 sessions, tous replis ouverts, 100 lignes de rail — ne les a rendues,
   et **créer une session d'essai échoue** : une partie `file` dans un message utilisateur **ne
   persiste pas** (`messages: 0`, deux routes essayées, `prompt_async` compris). Le chemin est donc
   couvert par les tests et par la forme mesurée, pas par une observation d'écran.
2. **Le rendu n'a pas été jugé par l'utilisateur** après la révision : les mesures ci-dessus disent
   que le travail est visible et que la bordure est partie, pas que le résultat plaît.

---

## Lot — l'interligne du flux (livré)

Demande : *« réduit les interlignes entre les appels d'outil, cela occupe de la place inutilement »*.

L'espace venait de **trois** endroits, et un seul n'était pas évident :

| source | avant | après |
|---|---|---|
| `padding` vertical d'une ligne d'action (`padding: 3px`) | 3 + 3 px | `padding: 1px` → 1 + 1 px |
| `padding` vertical d'une ligne de réflexion | 3 + 3 px | 1 + 1 px |
| `gap` de l'étape (entre items d'un même travail) | 2 px | 0 |
| **`gap` du tour** (entre deux étapes voisines) | 8 px | **6 px, puis 0** |

Le quatrième était le vrai coupable : après avoir resserré les trois autres, la mesure donnait encore
**30,4 px** entre deux lignes pour une hauteur de ligne de **24,4 px** — donc 6 px d'air venus du
`gap` du tour, qui sépare les étapes. Or ce `gap` servait **aussi** à séparer la prose du travail.

**La solution n'est pas de supprimer l'air, mais de le déplacer.** La prose (`.prose`) et les
documents (`.docs`) portent déjà leurs propres marges ⇒ le tour peut passer à `gap: 0` : les appels
d'outil se touchent, la prose respire, et rien n'a été perdu.

**Mesure avant/après, sur une même session** (795 appels d'outil ; l'ancienne feuille servie depuis
`183c26855`, puis `HEAD`, même session, même sonde — le CSS étant versionné, la comparaison se fait
sans rien reconstruire) :

```
                        AVANT (183c26855)   APRÈS (HEAD)
hauteur d'une ligne     28,4 px             24,4 px
écart entre 2 appels    36,4 px             24,4 px
padding vertical        3 px                1 px
hauteur de la pile      70 475 px           55 719 px
deltasPremiers          [36.4, 36.4, 71.2]  [24.4, 24.4, 47.2]
```

**14 756 px libérés sur cette session.** L'écart entre deux appels consécutifs vaut maintenant
**exactement** la hauteur d'une ligne : l'air ajouté est nul.

**Une estimation fausse, corrigée par la mesure.** J'avais d'abord annoncé « ~4 800 px » à partir
d'une **reconstruction** des anciennes valeurs — trois fois trop peu. L'erreur : j'avais supposé que
la hauteur de ligne ne changeait pas, alors qu'elle baisse aussi de 28,4 à 24,4 px (4 px × 795 = 3 180 px,
en plus des écarts). Leçon : quand les deux états existent dans l'historique, **mesurer les deux** au
lieu de reconstruire l'un depuis l'autre — c'est moins cher que l'erreur qu'on publie.

`vite build` exit 0, `tsgo --noEmit` exit 0, 389 tests. Au passage, `.work-body` — CSS mort du repli
retiré au lot précédent — est supprimé.

**Leçon de méthode** : un `gap` sur un conteneur de flux ne sépare pas « les blocs » comme on le croit,
il sépare **chaque enfant**. Quand un conteneur mêle des blocs et des lignes, la séparation doit être
portée par les blocs, pas par le conteneur.

---

## Lot — le markdown du prompt, aux deux bouts (livré)

Deux demandes : mettre le prompt en markdown **dans le fil** et **à la saisie**, et prendre modèle sur
une capture d'inspiration pour les liens, la mise en forme, les documents et le compositeur.

### 1. Le markdown au prompt — et ce qu'il ne fallait pas perdre

Le prompt passe par le **même** moteur que la prose de l'agent (§12.1) : un prompt s'écrit en markdown,
le montrer en texte brut obligeait à lire des `**` et des `#`.

**Un point de correction, repéré avant d'écrire** : le fil affichait le prompt avec ses retours à la
ligne (`white-space: pre-wrap`). Or le markdown **écrase** les retours simples ⇒ le rendre sans rien
aurait **retiré** une chose que le lecteur avait. D'où les **sauts durs** (`  ` ou `\` en fin de ligne,
du markdown standard) : la coupure marquée par l'auteur survit, les autres se rejoignent.

Corollaire : `pre-wrap` sur `.prompt` est devenu **faux** — il doublerait les coupures déjà rendues.
Retiré.

### 2. La coloration à la saisie — un calque, pas un rendu

**Un `textarea` ne peut pas rendre du markdown bloc** : un titre, une liste ou un bloc de code changent
la mise en page, donc le curseur décroche. La parade n'est pas de renoncer mais de **séparer** :

- le champ reste un `textarea` — le seul contrôle qui garde un curseur, une sélection et le
  copier-coller du système ;
- un **calque** posé **dessous** , à métriques identiques, colore la syntaxe, et le texte du champ est
  rendu **transparent**.

**Trois règles, et la deuxième a failli être manquée** :

1. Le calque **ne change que la couleur** — rien qui touche à la largeur ou à la hauteur.
2. **Les deux couches déclarent la même police, explicitement.** Un `textarea` n'hérite pas la police
   de l'application : sans déclaration il prend celle du **navigateur**, alors que le calque, lui, en
   hérite. Ce piège a été vu **en lisant le CSS** — `.composer textarea` ne déclarait aucune police —
   pas en le constatant à l'écran.
3. **La concaténation des segments rend la source, caractère pour caractère** : c'est la propriété qui
   protège le curseur, et elle est testée sur **21 entrées** couvrant chaque forme reconnue, plus des
   cas tordus (marqueur non fermé, lien cassé, `snake_case_name`).

Les marqueurs restent **visibles**, simplement atténués : on **écrit** dans ce champ, on ne le lit pas.

### 3. Les documents — des cartes à badge de type

Un badge porte les lettres de l'extension, teinté par **nature** de fichier (code, données, style,
documentation, script, média) — la teinte dit la nature, **pas le langage**. Deux cas que la devinette
raterait : un fichier **sans** extension n'a pas de lettres à montrer, et un **point en tête**
(`.env`) est un nom, pas une extension — d'où le test `dot > 0` et non `>= 0`.

### Preuve

```
vitest run     -> 17 fichiers, 413 tests, exit 0
tsgo --noEmit  -> exit 0
vite build     -> exit 0   (CSS 32,21 ko / 6,15 ko gzip, JS 159,09 ko / 44,30 ko gzip)
```

### Deux erreurs d'outillage, à consigner

1. **Validation lancée depuis la racine du dépôt** : `bun test` y est **volontairement bloqué**
   (`do not run tests from root`) et le script `build` n'y existe pas. Le « test exit=1 » que j'ai lu
   n'était donc **pas** un échec de test — j'ai failli corriger un défaut inexistant. Les commandes du
   paquet se lancent depuis `packages/webui`.
2. **Deux tours consécutifs ont produit une action mal formée** (appel d'outil tronqué), donc deux
   corrections écrites mais **non appliquées** — dont celle d'un test. Détecté en vérifiant l'état
   réel du fichier avant de conclure, pas en me fiant à ce que je croyais avoir envoyé.

---

## Lot 8 — l'espacement, la copie, la saisie, les statistiques et les injections

Huit demandes d'un seul tenant, du plus petit (un cran d'air) au plus structurant (le clavier de la
saisie). CIBLE.md §10.1 et §13.3–13.5 sont écrits **pour** ce lot.

### 1. L'air — au-dessus de ce qui ouvre un bloc

`6516a67d2` (le pas entre deux tours : `.transcript { gap }` 22 → **26 px**) et `0c471ecdc` (un
thinking **ouvre** un bloc ⇒ `.reasoning { margin-top: 8px }`). La règle est écrite en §3.7 : l'air se
met **au-dessus de ce qui ouvre un bloc**, jamais entre deux lignes du même bloc — deux appels d'outil
qui se suivent restent au ras. Vérifié au navigateur : **209 blocs**, tous à `marginTop: 8px`.

### 2. La copie — une action vit **sous** la carte, pas dessus

`eb1ff694f`. Le bouton posé dans le coin de la carte mordait le texte : il est passé **sous** elle
(`.prompt-block > .prompt-foot`), réduit à une **icône** à trois états (copier / fait / échoué)
remplaçant le dessin dans la même boîte, sans jamais un mot. Vérifié : `.prompt-foot .copy-icon svg`
= 1, `gap: 4`, aligné à droite.

### 3. La barre de défilement — mesurer **le bon** composant

`23dfe6458`. Le premier correctif visait `.tool-detail pre` — **faux** : le bloc de la capture était un
bloc de code **markdown** (`.md-block > .md-lang` + `.md-pre`). Le piège mérite d'être consigné : un
« bloc commande » à l'écran n'est pas forcément `.tool-detail pre`, et `.tool-detail pre` replie donc
son `scrollW == clientW`. Corrigé sur `.md-pre`, plus `scrollbar-width: thin` pour Firefox et
`.md-block { overflow: hidden }` pour rogner la barre sous les coins arrondis.

### 4. La saisie — les deux choix, l'envoi en icône

`dc4af6115`. Modèle et agent se choisissent dans la barre du champ et partent avec le message
(`promptAsync` accepte `model` et `agent`) — donc rien n'est écrit dans la configuration. Amorcés par
**ce que la session a utilisé** (`providerID`/`modelID`/`agent` de la dernière réponse ; la
configuration ne donne qu'un défaut global). Le bouton *Send* devient une **flèche**. Vérifié :
2 déclencheurs (« DeepSeek V4.1 Flash · OpenCode Go », « build »), `.send` = 28 px, **1 svg**.

### 5. Les statistiques — sous le champ

`dc4af6115`. Quatre groupes (`turns · steps`, `tok/s`, `tok`, `cached`, `context`), chacun avec sa
mesure en infobulle ; un groupe dont la donnée manque **disparaît** — sans limite de fenêtre connue,
pas de « 0% context ». Le détail par étape reste dans la section. CIBLE.md §10.1.

### 6. Le clavier et les suggestions

`6f2203543` + module pur `composer-keys.ts` (25 tests). `/` en tête, `@` qui commence un mot, `Tab`
change l'agent **au même appui**, deux `Échap` (700 ms) arrêtent, `↑`/`↓` remontent l'historique
**dérivé des messages**. La liste vit **au-dessus du champ, dans sa boîte**, et consomme les flèches.
Vérifié au navigateur : `/` → **207** lignes, `/comm` → 41, `@pack` → 11 fichiers.

Deux pièges corrigés en cours de route : `client.find.files` (et non `find.file`), et le premier `Tab`
qui ne faisait que **charger** la liste — il change désormais au même appui, sinon cela se lit comme
une panne.

### 7. Les injections — dépliables, et honnêtes sur ce qui est lisible

`5d83b3488`. Les sources d'instructions se déplient : chemin **entier**, puis contenu. La règle de
lecture a été **mesurée** et non devinée — `/file/content` résout `path` **sous la racine du projet**
et rien d'autre :

```
path=AGENTS.md&directory=<projet>/packages/opencode   -> 7 291 octets
path=<chemin absolu>                                  -> ""          (vide)
path=<fichier hors du projet>                         -> 500
```

Or les injections portent des chemins **absolus**, dont `~/.config/opencodev2/AGENTS.md`, hors projet
par nature ⇒ `relativeTo(path, worktree)` décide, et l'écran dit **« not readable from here »** au lieu
d'afficher une boîte vide. Vérifié au navigateur, **les deux branches** : un fichier hors projet dit
« not readable from here » ; `packages\opencode\AGENTS.md` rend son aperçu de **40 lignes**
(« # opencode database guide… »).

### Preuve

```
vitest run     -> 18 fichiers, 461 tests, exit 0
tsgo --noEmit  -> exit 0
```

### Quatre erreurs d'outillage, à consigner

1. **`EscapeDataString` encode `/` en `%2F`** ⇒ un chemin envoyé ainsi ne se résout pas : trois sondes
   ont rendu « contenu vide » avant que je comprenne que la **sonde**, pas la route, était fautive.
   Corollaire : un résultat vide n'accuse pas le serveur tant que la requête n'est pas vérifiée.
2. **Toute la pile de dev était morte** (4097 *et* 5181) et l'onglet affichait « Ce site est
   inaccessible » : le rail vide ressemblait à un plantage de **mon** code. Diagnostic dans l'ordre
   (`/json/list` → santé des deux serveurs) ⇒ c'était l'outillage. Ne jamais conclure au défaut de code
   avant d'avoir sondé les serveurs.
3. **`navigate`/`reload` par CDP tue de nouveau l'attachement** (mesure confirmée) ⇒ redémarrer Chrome
   du profil isolé ; et le bundle servi avant l'édition peut être l'ancien, ce qui fait croire que le
   code ne marche pas.
4. **Le shell emporte ses enfants** : les serveurs lancés par `Start-Process` meurent avec lui, d'où la
   pile retrouvée morte. Les relancer via `cmd /d /c` (`Start-Process` refuse le shim `.ps1` de `bun`).

---

## Lot 9 — cinq retours d'usage, et une navigation corrigée

Cinq défauts signalés après le lot 8, dont **un vrai bug fonctionnel** que la vérification du lot 8
avait manqué : le menu de choix du modèle était inutilisable.

### 1. Le menu du modèle se refermait (bug)

`fa58ae436`. Le popup porte 696 modèles : on le fait défiler, et l'événement `scroll` remonte en phase
de **capture** jusqu'au `document`, où le gestionnaire « le défilement ferme le popup » le refermait
avant qu'on ait pu cliquer. Corrigé en ignorant tout ce qui part de l'intérieur du popup
(`pop?.contains(event.target)`).

**Pourquoi le lot 8 ne l'avait pas vu** : sa sonde mesurait l'ouverture du popup, jamais un clic
dedans. Une vérification qui n'exerce pas le geste ne prouve pas que le geste marche — et
« le popup s'ouvre » n'est pas « on peut choisir ».

Vérifié par un test A/B : clic souris CDP sur la ligne réelle (`y=697`) ⇒ la valeur passe à
`DeepSeek V4 Pro 0813 · OrcaRouter` et le popup se ferme. Les échecs précédents venaient de la **sonde**
(elle cliquait `y=594`, dans la bande du filtre — `filter: 576→612`), pas du code.

### 2. Les statistiques sont centrées

`justify-content: center` sur `.composer-stats` : les groupes se lisent comme **une** ligne de
contexte, dans l'axe du champ. Mesuré : `justifyContent: "center"`.

### 3. La barre du bloc de contenu d'injection

`.inj-source-text` n'était pas dans les règles de barre (le défilement venait de la barre **native** de
Chromium). Ajoutée aux quatre groupes (piste, pouce, coins, plus `scrollbar-width: thin` pour Firefox).
Mesuré : `scrollbar-width: thin`, `scrollbar-color: rgba(255,255,255,0.19) transparent`.

### 4. Le champ ne s'arrêtait plus à cinq lignes

`field-sizing: content` + plafond à 340 px, et suppression d'un `max-height: 200px` **rival** : la règle
`.composer textarea` (plus spécifique que `.composer-input`) recopiait le plafond et l'emportait. Une
règle qui recopie la mise en page d'une autre finit par la contredire — elle ne garde plus que ce qui
n'est pas dit ailleurs. Mesuré : 10 lignes ⇒ **227 px**, `defile: false` (`scrollH == clientH`).

### 5. La navigation — corrigée une première fois de travers

`fa58ae436`. Première tentative : `Session | Config | Logs` dans le pied du rail. **Faux** — l'utilisateur
a corrigé : les **réglages** restent au pied du rail (une préférence n'est pas une vue), et les vues
`Session` / `Logs` vont dans une **barre au-dessus du chat** qui commute le contenu du panneau
principal. CIBLE.md §4 le dit maintenant.

Vérifié au navigateur : pied = `["stats","settings"]` ; barre de vues = `["Session","Logs"]` ; clic
`Logs` ⇒ `.transcript` **disparaît**, le compositeur disparaît, 4 lignes de journal s'affichent ; clic
`Session` ⇒ la conversation et le compositeur reviennent.

### Preuve

```
vitest run     -> 18 fichiers, 461 tests, exit 0
tsgo --noEmit  -> exit 0
```

### Leçon

Trois des cinq échecs de sonde venaient de la **sonde**, pas du code (clic dans la bande du filtre,
mesure avant le rendu du compositeur, `y` hors viewport). La règle qui les couvre toutes : **vérifier
que la cible mesurée est bien celle qu'on croit** — `elementFromPoint` au point cliqué, et attendre
l'élément avant de le mesurer.

---

## Lot 10 — la trajectoire par tour dans la vue Logs

`59cf3281e`. La vue `Logs` montrait des événements bruts ; elle montre maintenant la **trajectoire**
de la session, un bloc par tour, avec de quoi diagnostiquer chacun (CIBLE.md §10.2).

### Ce que porte un tour

`view-model.ts` : `TurnView` gagne `info` (l'information du message) et `replies` (les réponses
d'agent, **avec leur information**), et `StepView` gagne `reason` (le motif d'arrêt). `trajectory()`
projette le tout en `TurnTrace[]` : agent/mode/modèle, durée, taille du prompt, injections, jetons
séparés par origine, étapes (outils, motif, jetons, durée), erreur.

### La correction qui compte : le modèle qui a **servi**

Première écriture fautive : je lisais le modèle dans `turn.info` — c'est-à-dire le message de
l'**utilisateur**, qui ne porte que ce qu'il a *demandé*, et sous une forme différente (imbriquée :
`model.providerID`). Le modèle réel, le mode, la borne de fin et l'erreur vivent sur les messages
d'**agent**. `TurnView.replies` a été ajouté pour les porter, et la trajectoire lit la **dernière**
réponse, en retombant sur la demande quand il n'y en a pas (question en attente). Sans cela, l'écran
aurait annoncé un modèle que rien n'a utilisé.

### Deux tests qui ont échoué — et le code avait raison

`vitest` a refusé deux tests sur trois, tous deux avec une étape réduite à `step-finish`. La cause était
la **règle de regroupement** : `groupSteps` écarte une étape **sans contenu et sans prix** (un
`step-start` resté seul). Mes fixtures passaient `cost: 0` sans contenu : l'étape était donc écartée, à
raison. Un `step-finish` réel porte toujours un prix — les fixtures ont été corrigées, et un troisième
test a été **ajouté pour épingler la règle**, puisqu'elle se voit désormais à l'écran.

### Vérification

```
vitest run     -> 18 fichiers, 479 tests, exit 0
tsgo --noEmit  -> exit 0
```

Au navigateur (instance isolée 5181), sur une session réelle : `#1 user build build
opencode-go/deepseek-v4.1-flash 7m23s $0.004` · `prompt 618 chars` · `injected 3 files` ·
`tokens 26 463 in · 213 out · 23 040 cached` · `step 1 question tool-calls 26 463↓ 213↑ 1.2s` ·
erreur `getaddrinfo ENOTFOUND opencode.ai` · `Raw events (3)` repliés. Aucune erreur de console.

Le diagnostic a **immédiatement** montré sa valeur : cette erreur réseau était invisible dans le fil.

---

## Lot 11 — la vue Logs refaite sur le design de DSH

Retour d'usage : « je n'aime pas ce que tu as fait des logs en terme de design, reproduis exactement
celui de dsh, même composant design et informations ». Le lot 10 avait inventé une forme ; celui-ci
**reprend celle de DSH**.

### La source, localisée

DSH = DeepSeek Harness, présent dans `C:\jeanluc\`. Le composant de trajectoire est
`dsh-plugins\dsh-TUI\src\components\TraceView.tsx` (135 lignes) et son modèle de données
`dsh-adapter\trace.ts` (324 lignes) — lus, pas devinés.

### Ce qui a changé

`TraceTimeline` remplace la liste de cartes dans la vue `Logs` : une ligne par événement,
`HH:MM:SS  glyphe  résumé  (durée)`, en chasse fixe. Glyphes, couleurs d'issue, atténuation du
raisonnement, filtres de type (`all`/`tool`/`thinking`/`message`/`progress`) et troncature des
résumés : **identiques** à DSH.

Le détail par tour (jetons par origine, injections, contexte, cwd, erreur) et les événements bruts
sont **descendus dans le tiroir `Session`** : la timeline dit ce qui s'est passé, le tiroir dit à quel
prix. CIBLE.md §10.2 et §10.3.

### Le défaut que la vérification a trouvé

Première mesure : **7 lignes**, dont deux `❯` intitulées « Instruction injections · 3 source(s) » et
« Context injections · 3 section(s) ». DSH les exclut explicitement (`user/message` : « Only direct
human prompts are trajectory items; injected context … mirrors the transcript's filtering »). Chez
nous le contexte injecté arrive comme du **texte du prompt** : sans filtre, la timeline annonçait comme
« prompt » ce que l'humain n'avait pas écrit. Corrigé (`parseInjections` écarte ces parties), et
épinglé par un test.

Seconde mesure : **5 lignes**, et le filtre `tool` réduit bien à **1 ligne** (`⏺`). La première sonde
avait conclu à tort que le filtre ne marchait pas : `:nth-child(2)` visait `.trace-count`, pas un
bouton — **erreur de sonde**, corrigée en `:nth-of-type`.

### Preuve

```
vitest run     -> 18 fichiers, 495 tests, exit 0
tsgo --noEmit  -> exit 0
```

Au navigateur (instance isolée 5181) : titre `Trace`, sous-titre `Session event timeline · filter: all ·
1562 entries`, filtres `[all*, tools, thinking, messages, progress]`, lignes `▶ turn 1 (1m50s)` ·
`❯ Nous allons poursuivre…` · `∙ turn 1 · step 1 (3.0s)` · `✻ The user wants me to…` ·
`⏺ bash Shows working tree status… (13ms)` en vert, `font-family: "JetBrains Mono", ui-monospace,
monospace`. Clic sur `tools` -> `filter: tools · 607 entries`. Aucune erreur de console.

### Les libellés, mot pour mot

`7dedc683a`. Ma première version **inventait** ses libellés (« Trajectory », « 7 lines »,
« tool », « message », « No trajectory lines. »). J'ai ensuite lu l'`i18n.ts` de DSH : ce sont
`Trace`, `Session event timeline · filter: {{filter}} · {{count}} entries`, `tools`, `messages`,
`No trace events yet`. Le pluriel est **dans DSH** — une clé interne (`tool`) n'est pas un libellé, et
confondre les deux suffisait à diverger. Alignés.

**Une divergence assumée** : DSH cache ses filtres derrière `f` et affiche
`↑/↓ PgUp/PgDn g/G to scroll · f to filter · Esc/q to close`. Ces touches n'existent pas dans un
navigateur : reprendre la ligne d'aide aurait été un **faux affordance**. Les filtres sont donc des
boutons visibles — ce que DSH cache faute de place, ici montré faute de raison de le cacher.

---

## Lot 12 — la vue `Trajectory`, reprise de **l'écran** de DSH

Retour d'usage, capture à l'appui : « je n'aime pas ce que tu as fait des logs en terme de design,
reproduis exactement celui de dsh » — puis, la capture montrée : **« tu n'as pas pensé à faire une
vérification visuelle »**.

### L'erreur, nommée

Le lot 11 avait rendu hommage à DSH en lisant `dsh-TUI/src/components/TraceView.tsx` — un composant de
**terminal** — et en reproduisant sa timeline `HH:MM:SS glyphe résumé (durée)`. C'était du DSH, mais
pas **celui de l'écran**. La référence était l'onglet `Trajectory` de l'application, et je ne l'avais
jamais mis côte à côte avec mon résultat : c'est exactement pour cela que l'écart n'a pas été vu.

Ce qui aurait dû être fait au lot 11 : **regarder l'écran d'abord**. Le composant de DSH n'est pas
lisible localement (client packagé ; `dsh-identite` n'est qu'une *skin*), donc la capture **est** la
spécification — et une capture se compare.

### Ce qui est livré

`trajectory-view.tsx` (vue) et `trajectory.ts` (modèle pur) :

- **Barre d'outils** — `Duration`, `Turns`, `Calls`, et une recherche.
- **Diagramme en pistes** — `Input`, `Model`, `Tools`, barres **proportionnelles au temps**. Mesuré sur
  une session réelle : 61 barres `Input`, 399 `Model`, 611 `Tools`, pour 995 lignes.
- **Liste** — badge `USER`/`ASSISTANT`/`TOOL`, contenu à gauche, résultat à droite après `→`, marge
  teintée par genre, repères `Turn N` au changement de tour.
- **Panneau de détail** (ce que la seconde capture demandait) — `Summary` (Hierarchy, Status, Payload,
  Result), `Payload`, `Result`, `Schema`, `Timing`. Le `Schema` vient de `GET /experimental/tool`
  (**61 ko**, payés à l'ouverture de la vue), et la route a dû être ajoutée à `API_PREFIXES` — sans
  quoi le proxy aurait rendu `index.html` en 200 et l'onglet serait resté vide **sans erreur**.

### Deux bugs trouvés par les tests

La suite de `trajectory.ts` (19 tests) a révélé deux défauts réels :

1. **`spanPlacement` débordait** : la largeur était bornée d'après la position *non* bornée, donc une
   barre commençant avant l'intervalle donnait `left 0` + `width 150`.
2. **Un tour sans horodatage disparaissait** — et avec lui ses outils et ses étapes. Le serveur ne donne
   pas toujours `time.created` : on le place à 0 plutôt que de l'écarter.

### Preuve

```
vitest run     -> 19 fichiers, 514 tests, exit 0
tsgo --noEmit  -> exit 0
```

Au navigateur (instance isolée 5181), sur une session réelle : barre d'outils `Duration/Turns/Calls` +
recherche, pistes `Input/Model/Tools`, badges `USER/ASSISTANT/TOOL`, ligne `TOOL bash {…} → Found 9
matches…`. Panneau ouvert sur une ligne `TOOL` : `Hierarchy Assistant message`, `Status Completed`,
onglet `Schema` rendant la description réelle de `bash` et ses paramètres JSON, onglet `Timing`
rendant `Started 2026-10-13 15:27:45.804` et `Duration 64ms`. Aucune erreur de console.

### La règle

**Quand la référence est un écran, la vérification est une comparaison d'écrans.** Reproduire un
composant sans le regarder revient à deviner — et deviner juste est un hasard, pas une méthode.

---

## Lot 13 — la barre latérale : des workspaces, pas des sous-chemins (livré)

Demande : « implémente la barre latérale complète du harnais agentique généraliste », référence à
l'appui — la liste des workspaces de DSH (`DS Bot`, `mcp-servers`, `opencodev2`, `opencode-fork` ✓,
`auxiflow`, `jeanluc`, `deepseek_harness`, `+ Add workspace…`).

### Ce que la mesure a dit, avant de toucher au code

Le rail n'était **pas vide** : `.rail-head` (le nom), `.rail-new` (« New session », 40 px), une entrée
`plugins` **ouverte par défaut** (171 px, ses 4 plugins listés), « WORKSPACES » avec une recherche, et
un pied portant le sélecteur de dossier. Ce qui manquait n'était pas une partie : c'était la **nature
de la troisième**.

Deux faits mesurés sur la pile isolée (5181), sonde CDP bornée :

| fait | mesure |
|---|---|
| le groupe affiché | `packages/opencode` — un **sous-chemin** du dossier courant, pas un workspace |
| la ligne du courant | **aucune coche**, alors que la référence en montre une |

Première cause : `loadSessions` passait `scope()` (`{ directory }`), donc le serveur ne rendait que
les sessions du dossier courant, et `groupByDirectory` regroupait sur `session.path` — le chemin
**relatif**. Un seul groupe, par construction.

Seconde cause : `folderChoices` comparait `pathKey(projet)` à `pathKey(dossier courant)`. Le dossier
courant est `…\opencode-fork\packages\opencode`, les projets connus sont des **racines** : aucun
n'était égal, donc la coche ne pouvait pas s'afficher.

### Ce qui était déjà là — et qu'il ne fallait pas refaire

`FolderPicker` (`picker.tsx`) **est** la forme de la référence : déclencheur dossier + nom + chevron ;
liste avec icône dossier, nom, coche sur le courant ; séparateur ; `+ Add workspace…`. Mesuré ouvert :
**26 dossiers** rendus sur 436 px de haut. La forme n'était pas à écrire, elle était à **corriger**.

### Ce qui est livré

| fichier | ce qui change |
|---|---|
| `sessions.ts` | `groupByWorkspace(sessions, projects, current)` — rattachement d'une session à son **projet** par préfixe de chemin normalisé, projet le plus long gagnant, repli sur son propre dossier sinon, courant marqué par **préfixe** |
| `components.tsx` | `WorkspaceGroup` porte la **coche** du courant |
| `app.tsx` | le rail groupe par workspace ; `loadSessions` lit **toutes** les sessions (sans `scope()`) ; la dernière ligne de la liste est `Add workspace…`, champ à l'ouverture |
| `styles.css` | la coche, la ligne d'ajout |

### Preuve

```
vitest run     -> 21 fichiers, 565 tests, exit 0   (8 tests neufs sur le regroupement)
tsgo --noEmit  -> exit 0
```

Au navigateur, après **rechargement** (une page gardée ne reprend pas les derniers changements — leçon
du lot précédent) :

```
WORKSPACES: 1 | sessions visibles: 4 | colonnes 280
   [x] opencode-fork | 100 sessions | C:\jeanluc\opencode-fork
LIGNE D'AJOUT: 1 | POPUPS OUVERTS: 0
```

**Un seul workspace — et c'est juste.** Les 100 sessions de ce serveur appartiennent toutes à
`C:\jeanluc\opencode-fork`. La référence en montre sept parce que DSH en avait sept : la référence
donne la **forme**, jamais les **données** — leçon déjà écrite, vérifiée ici dans l'autre sens.

### La règle

**Le rail liste les workspaces où l'on a travaillé, pas les sous-chemins d'un seul.** Un workspace se
reconnaît à son **projet**, se marque par **préfixe** (on travaille dans un sous-dossier de son
workspace), et n'apparaît que s'il porte **au moins une session** : un workspace vide serait une ligne
qui ne dit rien (§8).

---

## Lot 14 — la barre latérale : un retrait, un patron, un pied qui tient (livré)

Retour d'usage sur capture, en douze points. **Chacun a été confronté à une mesure avant d'être
corrigé** — c'est la consigne, et elle a changé le diagnostic sur un point au moins.

### Les douze points, et ce que la mesure a dit

| point | verdict | mesure |
|---|---|---|
| logo non centré | **vrai** | `.wordmark` à x=24 sur 280 (centré = 83) |
| … sans padding défini | **inexact tel quel** — mais quatre retraits | 8 (libellé), 10 (boutons), 24 (logo, pied), 32 (sessions) |
| « New session » : libellé non centré | **vrai** | `text-align: left` |
| … `background` non défini | **vrai** | `rgba(0,0,0,0)` |
| … patron de bordure non défini ni utilisé | **vrai** | `.ghost.bordered` existait et n'était appliqué **nulle part** |
| plugins inutile en l'état | **vrai, et pire** | chaque ligne portait la **même** icône générique, et `onRun` n'était **jamais** fourni : elle n'ouvrait rien |
| recherche + ajout en deux boutons sur la ligne | **vrai que ce n'était pas le cas** | libellé x=8, recherche pleine largeur sur sa propre ligne, ajout en bas de liste |
| pas besoin de l'icône ouvert/fermé | **vrai** | 3 SVG par ligne de dossier (chevron, dossier, coche) |
| ajouter une session depuis le dossier | **vrai qu'il manquait** | enfants = chevron, icône, libellé, coche, compteur |
| sélecteur du pied inutile | **vrai** | deux voies pour un geste, et le contrôle le plus lourd de la colonne |
| « stats » est un bouton mort | **vrai à l'écran — faux dans le code** | voir ci-dessous |
| « settings » ne se lit pas comme un bouton | **vrai** | fond transparent, **bordure 0 px**, aucune icône |

### Le défaut que la mesure a déplacé

« Stats est mort » était vrai **à l'écran**, mais le bouton n'était pas mort : il basculait bien son
état, et `drawerOpen` passait à vrai. La faute était **en amont**, dans la largeur :

```js
const detailsWidth = () => (permissions().length > 0 ? columns().details : 0)
```

La colonne du tiroir ne recevait une largeur **qu'en présence d'une permission**. Mesuré : `.side`
faisait **0 px** avant le clic, **1 px** après — le 1 venant de sa propre bordure gauche — alors que son
contenu (4 348 caractères) était bien rendu. Le panneau se dessinait dans une colonne invisible.

**Un bouton qui agit et dont l'effet ne se voit pas est pire qu'un bouton mort** : il fait douter de
l'écran entier. La cause est corrigée, et elle explique aussi pourquoi le tiroir n'avait jamais montré
les statistiques depuis §10.

### Ce qui est livré

| fichier | ce qui change |
|---|---|
| `styles.css` | jeton **`--rail-pad`** (un seul retrait) et patron **`.rail-button`** ; ligne de dossier restructurée ; CSS mort retiré (`plugin-row`, `plugin-icon`, `plugin-label`, `rail-entry-chevron`, `workspace-add*`, `.search`) |
| `components.tsx` | `WorkspaceGroup` : plus de chevron, un vrai bouton de session sur la ligne ; `PluginButton` retiré (sans usage) |
| `app.tsx` | en-tête « Workspaces » à deux gestes ; chaque dossier ouvre une session **chez lui** (`createSession(directory)`) ; entrée plugins vers les réglages ; pied réécrit ; `detailsWidth` corrigé |
| `icons.tsx` | `PlusIcon`, `FolderPlusIcon`, `GearIcon` (la roue en deux éléments, pas huit) — `SearchIcon` existait déjà |

### Preuve

```
vitest run     -> 21 fichiers, 563 tests, exit 0
tsgo --noEmit  -> exit 0
```

Au navigateur (5181), **après relance de l'instance isolée** — l'attachement CDP était mort alors que
la pile répondait 200, remède documenté :

```
retraits à gauche : logo 12 · New session 12 · plugins 12 · libellé 12 · dossier 12 · pied 12
                    sessions 34 (indentées) · gestes d'en-tête 217 (alignés à droite)
New session       : rail-button, justify-content center, fond rgb(44,44,46), filet 1 px, rayon 8 px
pied              : stats x=12 et settings x=143, **même ligne** (y=889), une icône chacun
ligne de dossier  : [workspace-main, icon-btn] — chevron 0, lignes plugin 0
tiroir            : 0 px au démarrage -> 360 px au clic -> 0 px (fermé, pas de régression)
```

### La règle

**Un défaut d'alignement ne se voit pas en vérifiant que chaque pièce existe.** J'avais mesuré chaque
élément du rail — largeur, hauteur, rôle — et rien de tout cela ne m'a montré que quatre bords gauches
et un pied cassé en deux se voient d'un coup d'œil quand on cherche la **composition**. Regarder un
élément n'est pas regarder un écran.

### Vérification finale — et deux défauts de la sonde, pas du code

Une passe unique sur l'état **commité**, pour que la preuve postdate la dernière édition :

```
bords gauches     : logo 12 · New session 12 · plugins 12 · libellé 12 · dossier 12 · pied 12
                    sessions 34 (indentées) · gestes d'en-tête 243 (à droite)
New session       : justify-content center, fond rgb(44,44,46), filet 1 px, rayon 8 px
dossier           : [workspace-main, icon-btn] — chevron 0, lignes plugin 0
pied              : stats x=12, settings x=143, même ligne (y=889), une icône chacun
tiroir            : 0 px au repos -> 360 px ouvert -> 0 px refermé
recherche         : `GET /session?search=zzz` émis, liste à 0 ligne, retour à 4 par Échap
```

Deux « défauts » que cette passe a signalés étaient ceux de **ma sonde** :

1. **« chevron présent »** — mon compte soustrayait les icônes de dossier du total des `svg`, sans
   compter la **coche** du workspace courant. La ligne n'a pas de chevron.
2. **« la recherche ne filtre pas »** — j'avais posé la valeur avec le *setter* natif puis dispatché un
   `new Event('input')` : Solid délègue ses événements, et ce texte n'atteignait pas son gestionnaire.
   Avec une **vraie frappe** (`Input.insertText`), la requête part et la liste se réduit.

⇒ **Vérifier un comportement de saisie exige une saisie réelle**, jamais un événement fabriqué — et la
mesure qui passe par le **réseau** (la requête est-elle émise ?) sépare ce que l'interface fait de ce
que la sonde lui fait faire.

### Un défaut réel trouvé par cette passe

La ligne de dossier et son bouton étaient décalés de **3 px** : l'air du groupe était porté par un
`padding` **asymétrique** (`9px 4px 4px`) sur le bouton du dossier, ce qui descendait son texte sous
l'icône voisine. Corrigé en `margin-top: 8px` sur `.workspace` — ce qui est aussi la règle du §3.7
(l'air se met **au-dessus** de ce qui ouvre un bloc, jamais dans une boîte). Mesuré après : **1 px**.

### Et une icône qui disait autre chose

La capture du pied, lue après correction, a montré ce que les mesures ne pouvaient pas dire : le bouton
`stats` portait une icône de **liste** (trois traits horizontaux) — la forme que tout le monde lit comme
« menu », c'est-à-dire « afficher la navigation ». Mesuré : la même icône sert dans `trajectory-view`
pour l'onglet `Turns`, où elle est juste ; au pied du rail, elle promettait un menu.

Remplacée par `ChartIcon` — une ligne de base et trois barres de hauteurs différentes, soit **une
mesure**, qui est exactement ce que la section contient. Deux tracés, trait 1,6, comme les autres.

⇒ **La remarque sur l'icône s'appliquait aux deux boutons, pas seulement à celui qu'elle nommait.** Le
défaut se voit sur une capture et jamais dans une mesure de position : c'est la **lisibilité** de la
forme, et elle ne se vérifie qu'en regardant.

---

## Lot 15 — la section Workspaces : enlever, et une échelle d'icônes (livré)

Deuxième retour d'usage sur la même zone. **Deux des demandes n'étaient pas des corrections mais des
capacités manquantes**, et je l'ai établi avant de toucher au code.

### Deux demandes qui demandent un travail natif, pas un ajustement

| demande | ce que la vérification a établi |
|---|---|
| ouvrir l'explorateur de fichiers pour choisir un dossier | **aucune route ne le fait.** Surface entière relevée : **119 routes**, les seules « sélections » sont `POST /tui/open-help\|open-sessions\|open-themes\|open-models` et `/tui/select-session` — des ordres donnés au **TUI**, pas un sélecteur serveur. `/file` n'a que `content` et `status`. Et le navigateur ne peut pas rendre un chemin absolu : `showDirectoryPicker()` rend un *handle* sans chemin, `<input webkitdirectory>` ne rend que du relatif |
| un **menu par plugin**, ouvrant sa configuration (Schedule et ses tâches) | **l'API plugin n'a aucune surface d'interface** : `PluginInput` et `Hooks`, rien qui déclare un panneau, une route ou un composant. La vision demande une **capacité** : que le plugin déclare son panneau, que la webui le rende |

Ce qui a été **appliqué** en attendant, sans promettre le reste : le champ d'ajout de dossier dit
maintenant ce qu'il attend et offre les dossiers connus (il le faisait déjà), et l'entrée `plugins`
mène à la section où ils s'ajoutent et se retirent.

### L'échelle d'icônes — la cause du « pour une raison inconnue »

Mesuré : la colonne portait **huit icônes en cinq tailles** — 14, 13, 13, 14, 13, 13, 11, 13, 14.
Il n'y avait **aucune échelle** : chaque appel choisissait son nombre à la main, donc aucune valeur
n'était reproductible ni discutable. **Une seule valeur désormais : 16 px** dans le rail, pour du texte
à 14 — la convention des barres latérales. Vérifié : dossier 16, session 16, en-tête 16, pied 16.

### Ce qui a été retiré, et pourquoi

| retiré | raison |
|---|---|
| **coche** du dossier courant | doublait un contraste qui suffit, sur une ligne qu'on parcourt pour trouver un nom |
| **compteur** de sessions | personne ne cherche « combien j'en ai créées » ; il occupait la place du nom |
| **icône de session** | identique sur toutes les lignes, donc elle ne distinguait rien |
| **flèche de survol** + **détail repliable** | la flèche tenait une colonne de la grille — d'où l'heure à **39 px** du bord ; le détail est déjà dans l'infobulle et dans la page Logs |
| **indentation** 22 → **12 px** | le nom ne disposait que de **156 px** sur 280 |
| **onglet `Session`** du tiroir et **bouton `stats`** | la page `Trajectory` porte le détail par tour, la barre sous la saisie porte les agrégats : un troisième endroit pour la même donnée est un endroit de plus où elle diverge |
| **onglets** du tiroir | un onglet unique n'est pas un choix à offrir ; le titre nomme, le compteur compte |

Le **journal brut** (`Raw events`), qui vivait dans le panneau retiré, **n'a pas été supprimé** : la
cible §4 le place dans la vue Logs — « le journal montre ce que la page a réellement reçu ». Il y est
désormais, sous la trajectoire.

### Ce qui a été ajouté ou renforcé

- **Le bouton de session de la ligne du dossier reste visible** (il était à l'opacité **0** — invisible
  au moment précis où on le cherche) et passe à 16 px.
- **La recherche se referme par le bouton qui l'a ouverte.** Défaut relevé : le champ ouvert, les
  boutons disparaissaient derrière lui, donc plus aucun moyen de le fermer à la souris. Le bouton actif
  devient une croix. ⇒ **Un geste qui ouvre doit être le même qui ferme.**
- **Interlignage conventionnel** : la ligne mesurait 26 px pour un `line-height` de 1.3 (18,2 px) — ni
  l'une ni l'autre n'est une valeur qu'on reproduit. Désormais **24 px** et **1.5**.

### Preuve

```
vitest run     -> 21 fichiers, 563 tests, exit 0
tsgo --noEmit  -> exit 0
```

Au navigateur (5181), après rechargement :

```
retirés : coche 0 · compteur 0 · icône de session 0 · flèche 0 · détail 0 · onglets 0
pied     : ["settings"]  (plus de « stats »)
ligne    : margin-left 12px · hauteur 24px · line-height 1.5 · nom 203px (avant 156)
heure    : 21px du bord (avant 39)
icônes   : dossier 16 · session 16 · en-tête 16 · pied 16
bouton   : opacité 1 (avant 0)
recherche: ouverte par le bouton (« Close search ») -> refermée par le même -> « workspaces »
```

### La règle

**Une taille choisie à la main n'est pas une échelle.** Huit icônes en cinq tailles ne se voient pas
une par une : elles se voient quand on les compte — et le symptôme, lui, arrive formulé comme « pour
une raison inconnue », ce qui est exactement le signe qu'il n'y a pas de règle.

---

## Lot 16 — choisir un dossier au lieu de le taper (livré)

Demande d'usage : « l'ajout de dossier demande de rentrer le chemin, avec possibilité d'erreur, alors
qu'on pourrait ouvrir l'explorateur pour choisir directement ». **Ce n'était pas un ajustement mais
une capacité manquante**, et deux vérifications l'ont établi avant d'écrire une ligne.

### Deux faits, mesurés avant le code

| question | ce que la vérification a établi |
|---|---|
| une route choisit-elle un dossier ? | **non.** Sur les **119 routes**, les seules « sélections » sont des ordres donnés au **TUI**. Et le navigateur ne peut pas rendre un chemin absolu : `showDirectoryPicker()` rend un *handle* sans chemin, `<input webkitdirectory>` ne rend que du **relatif** — donc aucun des deux n'alimente un dossier de travail. Un dialogue ouvert par le serveur s'afficherait sur la machine du **serveur** : invisible pour un client distant, hors de portée de tout test |
| `GET /file` ne le fait-il pas déjà ? | **il le fait, mais borné au projet.** Il résout `path.join(ctx.directory, dir)` : un chemin **absolu** y est traité comme relatif, donne un chemin inexistant, et l'erreur est **avalée**. Mesuré : `GET /file?path=C:\Users\jeanl` rend **200 avec `[]`** — indiscernable d'un dossier vide. Or c'est précisément **hors du projet** qu'on choisit un workspace |

### Ce qui est livré

- **`src/folder/index.ts`** — service de parcours : dossiers seulement, tri insensible à la casse et
  aux accents, borné à 500, et une **erreur typée qui nomme la cause** (`path not found`,
  `not a directory`, `directory not readable`, `no path given`) au lieu d'une liste vide.
- **`GET /folder?path=…`** dans `RootHttpApi` — elle sert **avant** qu'une instance existe, et le
  parcours sort par nature du projet. L'erreur est déclarée en `404` sur la classe elle-même.
- **`FolderBrowser`** (webui), affiché par le mode « ajouter » du rail : on regarde les dossiers, on
  entre, on remonte, on choisit. Pas de troisième bouton — le mode « ajouter » **est** la demande.

### Deux erreurs de conception corrigées en route

1. **Le canal d'erreur élargi.** La première version listait les noms puis faisait un `stat` par
   entrée, en écrasant l'échec dans le canal d'erreur — ce qui élargissait le type de l'effet entier à
   `NotAFolder | undefined` (relevé au typecheck). `readdir(withFileTypes)` donne le type sans second
   appel : **un appel système au lieu de N**, et aucune erreur à rattraper.
2. **Les séparateurs mêlés**, vus à la mesure : entrer dans un dossier affichait
   `…\opencode-fork/.dsh-vision-toolkit`. Le serveur rend le chemin tel qu'il l'a reçu, donc
   l'unification se fait **avant l'envoi** — sinon deux écritures du même dossier circuleraient
   (défaut déjà payé sur `GET /project`).

### Preuve

```
packages/opencode : tsgo --noEmit -> exit 0 ; bun test test/folder -> 13 pass / 0 fail
packages/webui    : tsgo --noEmit -> exit 0 ; vitest -> 22 fichiers, 572 tests
route, de bout en bout : dossier réel -> 200 application/json (parent "C:/")
                         chemin absent -> 404 · un fichier -> 404
navigateur (pile jetable 4099 + 5182) : /folder -> 200 application/json **par le proxy** ;
   le mode « ajouter » liste **24 dossiers réels** ; cliquer un dossier y entre (1 ligne) ;
   « Use this folder » présent. Pile démontée après (4099 et 5182 fermés, onglet revenu sur 5181).
```

### La règle

**Une liste qui ne distingue pas « vide » de « refusé » est un défaut, pas un détail.** `GET /file`
rendait `200` avec `[]` pour un chemin hors projet : l'écran ne pouvait pas dire la différence, et
l'utilisateur non plus. ⇒ Tout parcours **dit** ses refus, et les nomme par leur cause.

### Ce qui reste

Le serveur de dev en place (**4097**) a démarré **avant** cette route : il rend encore le SPA en `200`
pour `/folder`, donc le parcours n'y apparaîtra qu'après redémarrage — je ne l'ai pas redémarré, il
n'appartient pas à cette session. Le **binaire publié** demande également un rebuild (`skill
fork-build`) : la route existe dans les sources, pas encore dans `opencodev2.exe`.

---

## Lot 17 — la typographie : une échelle écrite n'est pas une échelle appliquée (livré)

Dernière remarque du retour d'usage : « de façon globale la typo et les tailles surtout d'icône ne
sont pas conventionnelles ». Les icônes avaient reçu leur échelle au lot 15 ; la **typographie**,
non — et la mesure a montré pourquoi, ce qui n'était pas la raison attendue.

### Ce que la mesure a dit

**L'échelle existait déjà, et elle était documentée.** Le bloc `:root` portait quatre jetons et un
commentaire citant lui-même une mesure antérieure (« 8 valeurs en px distinctes, 56 déclarations,
base de fait a 12,5 px »). Donc quelqu'un avait déjà fait le travail de conception — et le résultat
n'y ressemblait pas :

| ce qui était déclaré | ce qui était appliqué |
|---|---|
| 4 jetons : `--fs-title` 16, `--fs-base` 14, `--fs-note` 13, `--fs-meta` 12 | **9 valeurs distinctes** : les 4 jetons, plus `9px` ×3, `10px`, `0.92em`, `1.5rem` |
| rien pour l'interlignage | **8 valeurs distinctes** : 1, 1.25, 1.3, 1.35, 1.5, 1.55, 1.6, 1.75 |
| — | `var(--fs-label)` utilisé **2 fois**… et **défini nulle part** |
| `--mono` défini | `var(--font-mono, …)` utilisé **3 fois** — un jeton qui **n'existe pas** |

**Le symptôme arrive formulé « ce n'est pas conventionnel », et c'est exactement ce qu'il est** :
il n'y a pas de règle visible dans le *résultat*, même quand la règle est écrite dans le *fichier*.

### Deux modes de défaillance silencieux

1. **Un jeton référencé mais non défini ne produit aucune erreur.** `var(--fs-label)` fait simplement
   **hériter** la règle : la taille est celle du parent, qui n'a jamais été choisie pour elle. Rien
   ne le signale — ni le typecheck, ni le lint, ni l'œil, puisque la valeur obtenue est plausible.
2. **Un jeton avec liste de repli fonctionne tout en étant faux.** `var(--font-mono, ui-monospace,
   "JetBrains Mono", …)` s'affiche correctement, mais duplique la famille **à la main**, et en deux
   ordres différents selon la règle. Deux écritures d'une même décision.

### Ce qui est livré

| | avant | après |
|---|---|---|
| tailles | 9 valeurs | **4 jetons** + `--fs-display` (le titre de page, seul niveau au-dessus) + `0.9em` (relatif **exprès**, pour un extrait de code dans un titre) |
| interlignages | 8 valeurs | **3 jetons** (`--lh-tight` 1.25 · `--lh-normal` 1.5 · `--lh-prose` 1.6) + `1` pour les **glyphes** |
| jetons fantômes | `--fs-label`, `--font-mono` | **0** |

Les six valeurs orphelines sont rentrées sur l'échelle par leur **rôle**, pas par ressemblance :
`--fs-label` (deux listes de contenu) → `--fs-base` ; les trois `9px` et le `10px` (badges, chevron,
case à cocher) → `--fs-meta` ; le titre de page `1.5rem` → `--fs-display` ; `0.92em` → `0.9em`.

### Preuve

```
packages/webui : tsgo --noEmit -> exit 0 ; vitest -> 22 fichiers, 572 tests
relevé après   : --fs-label 0 · --font-mono 0
                 tailles : meta 64 · note 47 · base 45 · title 4 · display 1 · 0.9em 1
                 interlignages : lh-normal 7 · lh-prose 6 · lh-tight 4 · 1 (glyphes) 4
```

### La règle

**Une échelle écrite mais non appliquée n'est pas une échelle** — c'est un commentaire. Ce qui se
vérifie n'est pas l'intention du fichier mais le **nombre de valeurs distinctes** qu'il contient :
compter suffit à trancher, et personne ne le fait.

Et surtout : **un jeton référencé mais non défini ne dit rien.** Il hérite, silencieusement, une
taille que personne n'a choisie. ⇒ Un inventaire des jetons **utilisés** contre les jetons **définis**
est la seule façon de le voir.

---

## Lot 18 — DSH ouverte et regardée : ce que je n'avais pas imaginé (livré)

Consigne reçue : « lance dsh et explore toi-même comment la navbar est construite, les
fonctionnalités prévues et comment elle marche ; en comparant avec ce que tu as déjà fait tu
découvriras ce à quoi tu n'as pas pensé — et évite de réfléchir en termes de code, l'utilisateur ne
voit que l'interface et la maniabilité. »

### Comment l'observation a été faite

DSH est une application **Electron** (`C:\Users\jeanl\AppData\Local\Programs\DeepSeek Harness`), déjà
lancée. Son arbre d'accessibilité ne rend **que des panneaux vides** (`RootView`, `View`, aucune
étiquette) : une application Electron est opaque à l'introspection par éléments. ⇒ **Seule la capture
d'écran dit quelque chose**, et c'est exactement le point de la consigne. La fenêtre était **réduite**
(`GetWindowRect` = -32000), donc restaurée avant capture ; et le type P/Invoke persiste entre les
appels du shell, donc son nom doit être unique — deux pièges payés une fois.

### Ce que la barre de DSH montre, et ce que j'en retiens

| ce que DSH fait | ce que le harnais faisait | à quoi je n'avais pas pensé |
|---|---|---|
| `Plugins` **et** `Automation tasks`, deux destinations avec icône, **sans compteur ni pli** | une seule entrée `plugins` **avec un compteur** | **une destination de premier niveau pour les tâches planifiées.** Je déclarais cette capacité impossible ; DSH montre la **place**, pas la fonction — et le harnais a déjà le plugin `schedule` |
| La ligne `Workspaces` porte **trois** gestes : loupe, **curseurs**, dossier-plus | deux : recherche, ajout | un troisième contrôle, dont la fonction n'est pas vérifiable sans cliquer |
| **Tous** les workspaces listés (sept), **seul le courant déplié** | seulement ceux portant une session | **ma règle était fausse** — corrigée ci-dessous |
| Le pied est une **identité** : `DS Bot` + pastille d'état, `Signed in to DeepSeek` | paire de boutons `stats` / `settings` | le pied dit **qui vous êtes et à quoi vous êtes connecté** ; les réglages vivent dans la barre de menus de l'application |
| Lignes de session : ni icône, ni flèche, ni badge — titre + âge (`2d`) ; `Show 10 more sessions` en **texte discret** | convergé au lot 15, sauf le « show more » **encadré** | la forme du « show more » : une ligne de texte, pas un bouton |
| Le nom du produit porte un **badge** (`HARNESS`) | rien | distinguer plusieurs harnais |

### La règle corrigée, et pourquoi c'est la plus importante

**Tous les workspaces connus figurent dans la liste, même sans session.** C'était l'inverse chez moi
— « un workspace vide est une ligne qui ne dit rien » (§8) — et je l'avais même inscrit dans la cible.
DSH tranche autrement : sa liste montre ses **sept** projets et n'ouvre que le courant. La règle
inverse était **la mienne**, pas celle de la référence, et elle **cachait à l'utilisateur des lieux
où il peut travailler**.

⇒ La question posée par la section n'est pas seulement « où ai-je travaillé ? », mais **« où puis-je
travailler ? »**. Un espace de travail connu est une réponse, même vide.

> **Correction, même jour — cette règle est FAUSSE, et je l'ai défaite.** Vérifiée par l'utilisateur,
> qui se sert de DSH tous les jours : **DSH masque les dossiers sans session.** J'avais lu une
> *liste* — sept dossiers — et j'en avais tiré une *règle*. Ce qui précède est donc conservé comme la
> trace de l'erreur, pas comme la règle. Conséquence mesurée du mauvais réglage : le rail affichait
> **25** projets là où la référence en montre **7**, et la question « où ai-je travaillé ? » se noyait
> dans « quels dossiers existent sur cette machine ? ». Défait dans `64157cbe4` : un groupe naît
> d'une **session**. Le filtre par nom ajouté au même moment ne pouvait alors plus rien changer — un
> groupe existe parce qu'une session y est entrée — donc il a été **retiré** plutôt que laissé inerte.
>
> ⇒ **La leçon, et elle est plus large que ce cas** : une liste observée n'est pas une règle. J'ai
> déduit « tous les projets figurent » de « sept projets figurent » — une inférence sur une
> observation partielle, prise pour une mesure, et assez confiante pour changer le comportement et
> écrire dans la cible. Quand la règle n'est pas démontrable, il faut **la demander** à qui l'utilise.

Effet mesuré : `groupByWorkspace` sème un groupe par projet connu **avant** d'y répartir les sessions ;
le tri par longueur ne sert plus qu'au **rattachement** (`…\packages\opencode` gagne sur
`…\opencode-fork`). Deux tests encodaient l'ancienne règle — réécrits en gardant leurs invariants
(le groupe qui **porte** une session, et le rassemblement des sessions sans lieu).

### Preuve

```
packages/webui : tsgo --noEmit -> exit 0 ; vitest -> 22 fichiers, 572 tests
```

### La leçon

**Une règle d'interface se vérifie contre l'interface de la référence, jamais contre un raisonnement
sur les données.** « Un workspace vide ne dit rien » était défendable dans l'abstraction — et faux
devant un écran. Ce qu'on voit décide de ce qu'on peut faire.

### Addendum — un écart que j'avais inventé, et un vrai que la mesure a trouvé

J'avais consigné comme écart ouvert : « *Show N more sessions* est un texte discret chez DSH, un
**bouton encadré** de 170×29 px chez nous ». **C'était faux**, et la mesure le dit :

```
.show-more  -> bordure: 0px none | fond: rgba(0,0,0,0) | couleur: rgb(140,150,151) | 13px
.row        -> bordure: 0px none | fond: rgba(0,0,0,0)
```

`.show-more` était **déjà** un texte discret, sans bordure ni fond. Je n'avais pas mesuré son
apparence : j'avais mesuré sa **boîte** (170×29), et conclu un encadrement qu'aucune règle ne posait.
⇒ **Une taille de boîte ne dit rien d'une apparence.** Un relevé par élément donne des rectangles ;
`border`, `background` et `color` sont d'autres propriétés, et il faut les demander.

Mais la même mesure a trouvé un défaut **réel**, du type que l'œil voit et qu'un relevé par élément
manque : le « show more » siégeait à **x=34** quand les sessions qu'il masque sont à **x=24** (et son
texte à 42 au lieu de 32). Cause : je les avais désalignés moi-même au lot 15, en passant les lignes
de 22 px à 12 px **sans toucher** au « show more ». Corrigé : retrait identique, alignement sur les
sessions que la commande masque.

---

## Lot 19 — un onglet qui ne relit pas sa feuille : le piège de vérification (constaté, ouvert)

**À lire avant de conclure quoi que ce soit d'une mesure faite dans un onglet depuis longtemps
ouvert.** Ce n'est pas un défaut du code : c'est un défaut de **mesure**, et il m'a fait chercher six
hypothèses fausses.

### Le fait

Après avoir modifié `styles.css` (`.send` : 28 px rayon 8 → **30 px rayon 50 %**), la mesure dans
l'onglet d'une pile de développement de longue durée rend **l'ancienne** valeur, indéfiniment :

```
feuille CHARGÉE (document.styleSheets) : 1 règle .send
  .send { width: 28px; height: 28px; border-radius: 8px }
feuille SERVIE (deux clients HTTP distincts) : 111 167 octets
  .send { width: 30px; height: 30px; border-radius: 50% }
```

Les deux portent le **même** `href` (`http://127.0.0.1:5181/src/styles.css`), et il y a **une seule**
règle `.send` de chaque côté.

### Ce qui a été écarté, avec preuve

| hypothèse | écartée par |
|---|---|
| mon fichier est faux | `rg` sur `styles.css` : `.send` en 30 px / 50 % (ligne 2614) |
| le serveur sert l'ancienne | `Invoke-WebRequest` **et** `curl --noproxy` : 111 167 octets, `50%` présent |
| un proxy répond à ma place | aucun proxy (`netsh winhttp` = accès direct) ; un port **mort** échoue bien |
| le cache HTTP | `Network.setCacheDisabled` posé avant navigation |
| une règle plus spécifique | le navigateur n'énumère **qu'une** règle `.send` |
| un service worker | `navigator.serviceWorker.controller` = null, `getRegistrations()` = [] |
| une page non rechargée | `Page.reload({ignoreCache})`, navigation **versionnée**, puis `about:blank` **puis** retour |

Le balisage **neuf** est pourtant bien à l'écran dans ce même onglet : bouton sans filet, centré, une
icône, badge `HARNESS` présent. Donc le document exécute le nouveau code — avec une **feuille
ancienne**.

### Ce qui reste ouvert

La feuille **chargée** de cet onglet ne se relit pas, alors que la même adresse rend la neuve à tout
autre client. Je n'ai pas trouvé le mécanisme. **Ce qui débloque, en revanche, est connu** : une pile
relancée **et un onglet créé par le navigateur lui-même** — mes tentatives de créer l'onglet par CDP
(`/json/new`, `Target.createTarget`) ne l'ont pas rendu visible dans `/json/list`, ce qui est un
second problème, distinct.

### La règle

**Avant de croire une mesure faite dans un navigateur, constater ce que la feuille CHARGÉE déclare** —
pas seulement la valeur calculée. Un écart entre « ce que le serveur sert » et « ce que l'onglet a
chargé » invalide **toutes** les mesures visuelles de cet onglet, et il est invisible : l'écran
affiche quelque chose de plausible. J'ai mesuré six fois avant de poser la bonne question.

## Lot 20 — le flux : un trou, un silence, et un journal muet (livré)

Demande : « rends le stream entièrement fonctionnel ». Le réducteur était juste — les trois défauts
étaient tous dans le **câblage**, et c'est ce qui les rendait invisibles : le fil s'affichait, les
tests passaient, et pourtant trois situations réelles laissaient l'écran faux ou muet.

### 1. Une coupure laissait un trou définitif

`/event` **ne rejoue rien** : aucun `Last-Event-ID` n'apparaît dans `packages/opencode/src/server`
(`rg`), et le flux n'est qu'un *stream* vivant. Donc tout événement émis pendant une interruption
était perdu pour de bon — et un `session.idle` manqué laissait l'écran sur « travail en cours »
indéfiniment. Côté client, le seul remède possible est de **relire** ce qui a été manqué.

### 2. La resynchronisation relisait le fil entier, sans ordre

`reduceThread` rend `undefined` dès qu'il ne peut pas appliquer un événement en place (message ou
partie encore inconnu de la page), et l'appelant relançait aussitôt un `GET /session/:id/message`.
Une session en cours de réponse produit plusieurs de ces événements par seconde : plusieurs lectures
complètes se chevauchaient donc, et **la plus lente écrasait la plus récente** — le fil reculait sous
les yeux de l'utilisateur, sans qu'aucune erreur ne soit levée.

### 3. Le journal nommait l'événement, jamais la raison

« Raw events » listait les types reçus. Un événement qui arrive et ne change rien — la question exacte
qu'on se pose devant un écran qui semble mort — y figurait à l'identique d'un événement appliqué.

### Le fait qui a changé la conception

Première preuve navigateur, mesurée : serveur isolé (4097) arrêté puis relancé ⇒ journal figé sur ses
6 lignes (`server.connected` à 06:37:17 + battements, dernier à 06:38:07), **zéro** erreur console,
aucun `server.connected` de retour, et `GET /session/status` **jamais** appelé (journal des `fetch` de
la page) — alors que la page chargeait bien, elle, ses sessions.

Autrement dit : la page n'a pas vu la coupure. `EventSource` ne rappelle `onerror` que si la socket
échoue **vraiment** ; une socket qui reste ouverte sans rien livrer ne déclenche rien. *Cause probable,
non confirmée* : le proxy Vite maintient la connexion SSE. Conséquence certaine, elle : toute la
resynchronisation était **inatteignable** en développement, et l'indicateur affichait « connecté »
pendant que la page gelait — le pire cas, un état plausible et faux.

### La correction

| pièce | rôle |
|---|---|
| `stream-sync.ts` (pur) | `threadEventOutcome` (appliquer / relire / ignorer **en le nommant**), `resyncPlan` (ce qu'une (re)connexion doit relire), `createTicketGuard` (une réponse ancienne n'écrase pas un état récent), `createReloadGate` (une lecture en vol, une en attente, la dernière gagne), `activityFromStatus`, `streamSilent` |
| `events.ts` | rend `{ stop, watchdog }` : le flux muet est **remplacé**, et la reconnexion est comptée |
| `app.tsx` | le journal porte la raison ; le fil se relit par la porte ; `GET /session/status` à la reconnexion ; `watchdog` appelé au battement de 10 s du sondage de santé |
| `events.test.ts` | le **câblage** du flux (jsdom n'a pas d'`EventSource`) |

Le seuil du silence n'est pas choisi : le serveur bat toutes les **10 s** (`handlers/event.ts:30`,
`handlers/global.ts:48`), donc `streamSilent` déclare muet à **3 battements manqués** — en dessous, on
risquerait de couper un flux sain. « Jamais connecté » (`connected:false`, `reconnects:0`) est un
premier branchement, **pas** une coupure : le compter comme telle ferait relire le fil entier à chaque
ouverture de page.

### Mesures

```
tests webui (vitest) : 22 fichiers / 577 tests -> 24 fichiers / 612 tests, exit 0
tsgo --noEmit        : exit 0
nouveaux tests       : 24 (stream-sync) + 7 (events), dont le câblage du chien de garde

route relue : GET /session/status (groupe `session`, identifiant `session.status`,
              StatusMap = Record<sessionID, { type: idle | retry | busy }>, `session/status.ts:8-31`)
par le proxy Vite 5181 -> 4097 : 200, corps `{}` (2 octets) — du JSON, pas `index.html` (1136 octets)

preuve navigateur 1 (négative, et décisive) : serveur tué -> 0 erreur console,
  journal figé, aucun server.connected de retour, /session/status jamais appelé
```

### Trois tentatives, dont deux qui ont mesuré autre chose

La preuve navigateur a demandé **trois** voies, parce que les deux premières butaient sur l'outillage
et non sur le code :

1. **Premier essai** : la page n'a pas vu la coupure (ci-dessus). C'est ce fait qui a motivé le
   chien de garde.
2. **Second essai, mesuré** : toute requête CDP vers un onglet ayant chargé `http://127.0.0.1:5181/`
   expire (`Page.navigate` puis `Runtime.evaluate`), alors que **le même attachement** répond en
   moins de 30 ms sur `about:blank`, sur `data:text/html` et sur `http://127.0.0.1:4097/` — donc
   l'attachement fonctionne, et c'est bien la page servie par Vite qui le bloque. Aucun relevé
   `__sse` / `__calls` n'en est sorti. Deux `500` vus sur cette page **pendant** l'arrêt/relance du
   serveur par la mesure elle-même : contrôle fait après coup, pile debout, **aucune route de la
   page ne rend 500** (`/global/health`, `/path`, `/project`, `/session`, `/permission`, `/question`,
   `/plugin`, `/config/providers`, `/session/status` → 200 ; `/experimental/tool` → 400 parce que la
   sonde l'appelait sans ses paramètres).

### La troisième voie — la page servie par le serveur (mesurée)

Les deux blocages avaient la même racine : le **proxy de développement**. Le serveur sait servir une
UI construite (`server/shared/ui.ts:97`, `OPENCODE_WEB_UI_DIR`) ⇒ `bun run build` dans
`packages/webui`, puis le serveur isolé 4097 sert lui-même la page. Plus de proxy pour tenir la
connexion SSE artificiellement ouverte, et une page à laquelle CDP s'attache.

```
avant  : sse=1 · calls=[/global/health, [object Request]]            · url=127.0.0.1:4097
coupure: kill 34320 bun.exe · port 4097 = False pendant 60 s
relance: serveur relancé sur la même base isolée, +25 s
apres  : sse=1 · calls=[/global/health, [object Request], /session/status]
```

**`/session/status` apparaît après la coupure et n'était pas là avant** — c'est l'observation
décisive : cet appel est la seule écriture de `loadActivity`, elle-même atteinte seulement par
`resyncPlan`, donc le chemin de resynchronisation a fonctionné de bout en bout, dans un navigateur,
sur une session réelle. Les appels du SDK apparaissent comme `[object Request]` dans l'espion (il
reçoit un objet `Request`) : la chaîne `/session/status` ne peut donc venir que du `fetch` direct,
jamais d'un appel du SDK — c'est ce qui rend le relevé concluant.

`server.connected` n'était pas nécessaire pour cela : la reconnexion suffit
(`stream-sync.ts:resyncPlan` traite indifféremment le passage `false → true` et la hausse du
compteur de reconnexions).

### Ce qui reste

- Le chien de garde, lui, est **constaté en navigateur** depuis, par le seul cas qui le déclenche. La
  pile sans proxy ne le produit pas (`sse=1` : la socket casse vraiment et `EventSource` se
  reconnecte seul). Un **proxy muet** a donc été mis devant le serveur (4099 → 4097) : il relaie
  tout, et sur `/event` **jette les octets sans fermer la socket** — exactement ce que `EventSource`
  ne signale jamais.

  ```
  avant      : sse=1 · consoleErrors=[]      (flux bavard, page servie via le proxy)
  drapeau    -> le flux ne livre plus rien, la socket reste ouverte
  apres 45 s : sse=2 · consoleErrors=[]      (le chien de garde a remplacé le flux)
  ```

  Une **deuxième** `EventSource` construite est la signature du remplacement : `EventSource` ne
  reconstruit jamais son objet pour ses propres reconnexions. Le remplacement est silencieux, et
  c'est voulu — le flux se répare, l'écran n'a rien à dire. Instrument : `%TEMP%\opencodev2\silent-proxy.ts`
  (hors dépôt, c'est un outil de mesure, pas du code livré).
- Les lignes `TIMEOUT ouverture du websocket` des relevés sont un **artefact de la sonde** : la borne
  de 8 s sur l'attachement a été atteinte alors que les évaluations suivantes ont rendu leur valeur
  (et la navigation est prouvée par le changement d'URL du même onglet entre les deux relevés).
- `rows=[]` : le journal brut n'est rendu que dans la vue Logs, pas dans la vue conversation.

## Lot 21 — le flux écoutait le mauvais fil, et lisait la mauvaise forme (livré)

Signalement : « le stream n'est pas fonctionnel — aucune activité de l'agent, aucun flux dans le
chat, il faut recharger la fenêtre pour voir les changements ».

Les deux défauts sont dans le **transport**, et aucun n'était visible en test : le réducteur faisait
ce qu'on lui demandait, et la page affichait la vérité qu'elle avait.

### 1. Le mauvais fil — `/event` est borné à un dossier

Le middleware résout l'instance depuis `?directory=` (ou `x-opencode-directory`), à défaut
`process.cwd()` (`middleware/workspace-routing.ts:86-88`). La page appelait `/event` **sans dossier**,
donc elle écoutait l'instance du dossier de lancement du serveur, et rien d'autre.

Mesure décisive (serveur 4096, session créée dans `C:\jeanluc\opencode-fork`) :

```
GET /event                                      -> server.connected + battements, RIEN d'autre
GET /event?directory=C:\jeanluc\opencode-fork    -> session.created, session.updated
```

**Pourquoi un rechargement suffisait** : les routes REST qui **nomment une session** résolvent le
dossier *de la session* (`resolveInstanceDirectory`, `workspace-routing.ts:99-102`), donc elles
lisent le bon fil. Le flux, lui, ne peut pas : rien dans `/event` ne nomme de session. Le remède
n'était donc pas de deviner un dossier mais d'écouter le fil qui n'en dépend pas : `/global/event`,
qui porte les événements de **toutes** les instances avec leur `directory` — c'est ce que consomme
l'app de référence (`packages/app/src/context/server-sdk.tsx:132`).

### 2. La mauvaise forme — la partie est imbriquée, pas aplatie

`message.part.updated` porte `properties = {sessionID, part, time}`. Le réducteur lisait
`properties` **comme** la partie : `id` et `messageID` étaient indéfinis, l'événement était classé
« nothing to change », et le fil ne bougeait plus. Formes relevées sur un tour réel :

```
message.part.updated   properties = { sessionID, part, time }    ← la partie est imbriquée
message.part.delta     properties = { sessionID, messageID, partID, field, delta }
message.updated        properties = { sessionID, info }
```

Le test existant portait une partie **aplatie** — une forme qui n'existe pas sur le fil : il passait
sur le code fautif. Même famille que le `<select>` et la course d'options (Lot « listes de choix ») :
un test vert sur du code fautif est pire qu'aucun test, et c'est le navigateur qui tranche.

### La correction

| pièce | changement |
|---|---|
| `events.ts` | abonnement à `/global/event` ; `unwrapGlobalEvent` déballe `{directory, payload}` (pur, testé) et saute l'enveloppe `sync`, doublon interne |
| `view-model.ts` | `message.part.updated` lit `properties.part`, avec repli sur la forme aplatie |
| `events.test.ts` | 4 tests de câblage sur l'enveloppe **réelle** + 5 sur `unwrapGlobalEvent` ; l'assertion du fil porte `/global/event` |
| `view-model.test.ts` | les trois fixtures de partie passent à la forme relevée |

### Preuve

```
vitest (webui)  : 24 fichiers / 618 tests, exit 0
tsgo --noEmit   : exit 0
vite build      : exit 0

contrôles positifs (le test échoue-t-il sur le code d'avant ?)
  réducteur remis à l'état d'avant  -> 3 tests échouent, dont « porte la partie sous part »
  abonnement remis à `/event`       -> 1 test échoue
```

Preuve navigateur — CDP direct (9222), Vite isolée 5181 → serveur sonde 4097 sur base jetable,
l'`EventSource` de la page **instrumenté avant chargement** (`Page.addScriptToEvaluateOnNewDocument`) :

```
source réellement ouverte par la page : /global/event
événements reçus par la page pendant un tour :
  message.part.delta 3214 · message.part.updated 19 (props « sessionID,part,time »)
  message.updated 8 · session.status 2 · session.idle 1 · sync 31 (ignorés)
« travail en cours » observé pendant tout le tour (il vient de `session.status` par SSE)
croissance **en place** du nouveau bloc de prose : 102 -> 1151 caractères, même élément
  (proseCount inchangé), sans rechargement
navigation type : "navigate" — chargement initial, jamais "reload"
```

### Observation signalée, non concluante

Le serveur de l'utilisateur (4096), en service depuis 1 h 10, a accepté `prompt_async` (**204**) sans
écrire aucun message et sans émettre le moindre événement ; les mêmes appels sur un serveur neuf
(4097), même config, ont produit un tour complet. Deux différences empêchent de conclure à un défaut
serveur : la base (la 4097 était neuve) et l'âge du processus. Le remède connu pour l'état d'instance
périmé est le **redémarrage** (incident identique consigné au lot typographique : `499` sur toutes les
routes d'instance). Signalé pour que la piste ne se perde pas.

### Ce que ce lot ne fait pas

- `/event` reste déclaré dans `API_PREFIXES` : il n'est plus consommé par la page, mais c'est le seul
  fil qui porte un `workspace`, donc il reste la porte d'une éventuelle écoute par projet.
- Le fil global livre **toutes** les instances. La page filtre par session active
  (`threadEventOutcome`, raison « another session ») ; le journal brut, lui, les montre toutes —
  c'est ce qu'on lui demande.

## Lot 22 — la page bloquait sous le flot, et un prompt en file était invisible (livré)

Signalement : « j'ai tapé un prompt *hi* et la page a planté — comme s'il y avait un problème de
serveur, d'après le stream ».

Deux causes distinctes, et **aucune n'était un bug du serveur**. La première est un vrai défaut de la
page ; la seconde est un comportement du serveur que rien ne disait à l'écran.

### 1. Le flot de deltas saturait le fil principal (défaut de la page)

Le Lot 21 a rendu le flux vivant. Conséquence mesurée : une **longue tâche agentique** en cours
(raisonnement + `turn_plan`/`edit`/`bash`/`read`/`inspect_batch` enchaînés) émet
**75 `message.part.delta` par seconde** en continu. Chaque delta appliqué écrivait le signal des
messages ⇒ recalcul des tours **et** rendu du fil, 75 fois par seconde.

Mesure sur la session réelle, Vite 5180 → serveur 4096, onglet au premier plan, échantillonneur
`requestAnimationFrame` :

```
avant : médiane 16,7 ms  mais max = 12 388 ms ; `Runtime.evaluate` muet 24 s d'affilée (2 essais)
apres : médiane 16,7 ms  max = 292 ms ; page réactive, fil 7 659 -> 7 919 caractères (17 tours, 96 outils)
```

C'est ce blocage qui produisait les **faux diagnostics à l'écran** : pendant 12 s sans boucle
d'événements, le sondage de santé de 10 s ne répond plus et la notice affiche « **server unreachable** »
— « il y a un problème de serveur, d'après le stream », exactement le mot de l'utilisateur, alors que
le serveur allait bien.

**Correction** : `createLatestGate` (`stream-sync.ts`, pur, 5 tests) + un planificateur d'une image
dans `app.tsx`. Une image ne rend que le **dernier** état ; les relectures REST, elles, **vident** la
porte (`setThread`), parce qu'elles sont autoritatives. Contrôle : après correction, un tour neuf
s'affiche toujours en direct (prose 0 → 1, `working…` puis disparition, 165 deltas appliqués, aucune
exception).

### 2. Un prompt envoyé pendant un tour actif part en file, en silence (comportement serveur)

Reproduit sur une session jetable : premier envoi qui streame, puis `hi` pendant ce tour.

```
2e envoi HTTP = 204  (corps vide)
messages de la session : user(3 parties), assistant(en cours), user(1 partie)  <- « hi » stocké
session.error sur /global/event : AUCUN
```

Le serveur **met le prompt en file** : « Prompts queued while this run is active are never absorbed »,
et « a prompt queued mid-run stays invisible until a fresh run starts »
(`session/prompt.ts:1742-1789`). Et `prompt_async` **avale toute erreur** (log + `session.error` sur le
bus, jamais rendue au client, `handlers/session.ts:346-358`).

Donc : rien n'est cassé, le message attend son tour — mais **aucune surface ne le dit**. C'est le
« aucune réaction de l'agent » du signalement. Consigné dans `AGENTS.md` §2 ; la page, elle, ne peut
pas le deviner (elle ne voit qu'un 204). Rendre l'attente visible (mention « queued ») est une
décision d'écran, laissée à l'utilisateur.

### Preuve

```
vitest (webui)  : 24 fichiers / 623 tests, exit 0    (+5 : la porte)
tsgo --noEmit   : exit 0
vite build      : exit 0

profil CPU (Profiler, 500 us) sur la session lourde, apres correction :
  40 885 ms idle · 8 252 ms program · 5 951 ms app.tsx · 1 084 ms remove · 528 ms GC
```

### Methode

Le premier essai a conclu « la page gèle » sur un onglet **non visible** : Chrome gèle un onglet
d'arrière-plan, l'échantillonneur de frames s'arrêtait net (`n` figé) — un artefact de sonde, pas le
défaut. `Page.bringToFront` a rendu la mesure valable. Même famille que la leçon du Lot 20 : un relevé
qui accuse le code doit d'abord être sûr de son instrument.

## Lot 23 — les injections accrochées à la carte, et où passent les secondes du départ (livré)

Deux retours sur une capture : « le début de l'étape était trop lent, l'injection des instructions
était très lente, je ne sais pas pourquoi » et « il y a trop d'espace au-dessus et en dessous des
blocs d'instructions injectées ».

### 1. L'espacement — mesuré, corrigé

Relevé sur la session réelle (`ses_eb6354224ffe…`, `...\packages\opencode\tester`), boîtes et styles
calculés par CDP :

```
                              avant      apres
.prompt-block margin-bottom    16 px  ->   4 px   (quand des injections suivent)
ecart carte -> injections      16 px  ->   4 px
.reasoning margin-top           8 px  ->   0 px
ecart injections -> thinking   34 px  ->  26 px
hauteur du tour utilisateur   132 px  -> 120 px
```

Deux causes, deux règles :

| regle | pourquoi |
|---|---|
| `.prompt-block:has(+ .injections) { margin-bottom: 4px }` | les injections sont la **note de bas de carte** du prompt : elles s'y accrochent au lieu de flotter entre la carte et la réponse |
| `.turn > :first-child { margin-top: 0 }` | la frontière de tour (26 px, `.transcript { gap }`) porte déjà l'air ; `.reasoning` met 8 px pour se détacher d'une ligne d'action qui le précède, ce qui n'a pas lieu d'être quand il ouvre le tour |

Les 26 px restants sont la frontière de tour, **identique entre toutes les paires de tours** : la
réduire changerait le rythme de tout le fil — ce n'est pas ce qui est demandé.

### 2. La lenteur du départ — mesurée, et elle est côté serveur

Horodatage des événements du flux (`/global/event`), un tour réel, prompt « how are you? » :

```
+ 1.25s  prompt envoye
+ 2.39s  message.updated user + part.updated « how are you? »
+ 2.40s  session.status busy          <- la page dit deja « working... »
+ 3.69s  part.updated injections n°1 (Instruction injections · 3 source(s))
+10.21s  part.updated injections n°2 (Context injections · 4 section(s) · 42.6k chars)
+11.89s  part.updated step-start
+12.74s  premier token (DELTA text)
```

**11,5 s entre l'envoi et le premier mot**, dont **6,5 s entre les deux lignes d'injections** :
c'est le serveur qui assemble le contexte injecté (lecture des fichiers d'instructions, volume des
sections). L'écran, lui, a dit « working… » dès **2,4 s** et n'a rien retardé.

Un piège de diagnostic écarté au passage : le « 42.6k chars » affiché est la **somme des sections**
calculée par l'UI — le texte de la partie n'en fait que **226 caractères**. `parseInjections` n'était
donc pas en cause, et la mesure l'a dit avant toute correction.

### Preuve

```
vitest (webui)  : 24 fichiers / 623 tests, exit 0
tsgo --noEmit   : exit 0
vite build      : exit 0   (css 52,69 ko brut / 9,37 ko gzip)

geometrie relevee AVANT (CDP, styles calcules) :
  prompt-block 75..142 mb=16px | injections 158..207 | turn agent top=233 | reasoning mt=8px
geometrie relevee APRES, meme session :
  prompt-block 75..142 mb=4px  | injections 146..195 | turn agent top=221 | reasoning mt=0px
```

## Correction du lot 23 — l'air restant était une **rangée**, pas une marge (livré)

Le lot 23 avait ramené l'écart carte → injections de 16 à 4 px, et l'écart
injections → thinking de 34 à 26 px. Retour : « il y a toujours trop d'espace au-dessus et en
dessous ». La mesure a montré ce que la première correction avait manqué : **ce n'était pas du vide**.

```
carte           75 .. 119     (44 px)
pied (copie)   123 .. 142     <- une RANGEE de 23 px pour un glyphe de 19 px
injections     146 ..         <- l'air « au-dessus » était cette rangée
agent          221            (frontière de tour : 26 px)
```

Décomposition complète, et le résultat :

```
                                    avant      apres
au-dessus : rangee de copie         23 px  ->   0      (l'action se pose sur la carte)
            marge de la carte       16 px  ->   4
en dessous : frontiere de tour      26 px  ->  10      (un tour qui finit sur une note)
             marge du raisonnement   8 px  ->   0      (fait au lot 23)
                                    -----        ---
                              total  73 px  ->  14 px
```

La leçon, et elle vaut au-delà de ce bloc : **compter les marges ne suffit pas — il faut relever la
chaîne des boîtes**. Une rangée d'action vit dans le flux, et rien dans le CSS ne dit « ceci est de
l'air » : seule la mesure des boîtes le dit.

Contrôle de l'action au pilotage réel (`Input.dispatchMouseEvent`) : `opacity` 0 au repos, 1 au
survol, clic -> `copy-icon done` (copie réussie). Le geste est plus discret, il n'est pas perdu.

## Lot 25 — un tour raté disait rien, et trois retours d'écran (livré)

Trois retours sur une capture : « ajoute des icônes au bloc d'injections, comme un losange », « le tour a
encore échoué, j'ai posé une question et il n'y a eu aucune réponse, seulement les blocs
d'injections », et « l'icône de copie a été déplacée en haut de la carte parce que tu as remonté les
injections ».

### 1. Le tour muet — une erreur que personne n'affichait

Le fil n'a montré que le prompt et ses injections. La cause est **côté serveur** : la réponse portait

```
role=assistant provider=opencode-go model=deepseek-v4.1-flash
  err={"name":"UnknownError","data":{"message":"getaddrinfo ENOTFOUND opencode.ai"}} parts=0
```

DNS transitoire — les **deux tours précédents** de la même session avaient réussi, avec le même
modèle : ce n'est ni le modèle ni la page. Mais la page, elle, était fautive d'une autre façon :
`errorText` lisait déjà l'erreur, `turn.error` la rangeait déjà… et **rien ne la rendait**. Pire : une
réponse qui échoue n'a **aucune partie**, donc le tour entier était sauté (`steps.length > 0` faux).
`turnError(turn)` (pur, 4 tests) remonte la première erreur d'un tour ; le fil affiche
« The turn failed: … ». C'est la fin du silence.

### 2. Le losange, repris du TUI

`packages/opencode/src/cli/cmd/tui/routes/session/index.tsx` : `` `◆ ${instructionsHeading(…)}` ``.
Le webui met le même glyphe devant chaque ligne d'injections — la même forme dit la même chose des
deux côtés, et distingue au premier regard du **contexte injecté** d'une ligne d'action.

### 3. L'icône de copie redescend, sans reprendre de hauteur

Le lot 24 l'avait posée **sur** la carte pour supprimer une rangée de 23 px. Retour légitime : ce
n'est pas sa place. Elle se pose désormais sur la ligne de la **dernière injection**, à droite, dans
la place que le losange laisse libre (et `padding-right` réserve cette place sur chaque ligne).

Deux pièges mesurés au passage :

- **`bottom: 0` ne visait pas le tour** : `.prompt-block` est positionné, donc il captait l'absolu et
  l'action revenait sur la carte (mesuré : 119 px, le bas de la carte, au lieu de 172 px). Corrigé par
  `.turn.user:has(> .injections) > .prompt-block { position: static }`.
- **Révélée au survol, elle était introuvable** : invisible au repos, elle ne réapparaissait qu'en
  survolant exactement sa propre place. Mesuré à `opacity: 0` en survolant le bloc d'injections.
  Elle est donc **toujours visible**, comme avant.

```
ecart carte -> 1re injection      :  4 px   (etait 39)
ecart derniere injection -> agent : 10 px   (etait 34)
pied de copie                     : 153..172, **sous** les injections (123..172)
hauteur du tour utilisateur       : 97 px — inchangee : l'action ne coute aucune hauteur
losanges rendus                   : 6 (2 par tour)
erreur affichee                   : « The turn failed: getaddrinfo ENOTFOUND opencode.ai »
clic sur l'action                 : classe « copy-icon done »
```

### 4. Un tour d'agent complet, chronométré, journaux surveillés

Côté API (session de sonde, prompt « lance `git log -1 --oneline` avec l'outil bash ») :

```
+ 1.26s busy | + 1.89s injections n°1 | + 5.14s injections n°2 (3,25 s d'assemblage)
+ 6.86s etape | + 7.81s raisonnement + 1er token
+ 8.00s bash pending -> + 8.15s running -> + 8.78s completed (exit=0, 20 ms)
+10.81s texte | +11.53s idle     duree totale 12,1 s
```

Réponse obtenue : `` `ee44c8018 docs(webui): correction du lot 23 …` ``. Journal du serveur : `out`
53 o → 53 o, `err` 0 o → 0 o — **aucune erreur**. (Le serveur ne journalise pas les requêtes : sa
sortie ne porte que la ligne d'écoute, et c'est la chronologie des événements qui fait preuve.)

Depuis l'**interface**, le même tour, sans rechargement :

```
+ 0.5s « working… » | + 8.0s ligne d'outil | +14.1s reponse | +15.1s working disparait
1 outil, 1 prose, 0 exception, navigation = navigate
```

### Preuve

```
vitest (webui) : 24 fichiers / 627 tests, exit 0   (+4 : le texte d'une erreur de tour)
tsgo --noEmit  : exit 0
vite build     : exit 0
```

## Lot 26 — le spinner du harnais, et le mouvement seulement quand ça bouge (livré)

Trois retours : « l'animation doit s'appliquer aux blocs **individuellement** », « elle ne doit se
produire **que pendant l'injection** d'instructions », « ajouter un **spinner**, le retour
conventionnel ». Et un quatrième, sur la place de l'action de copie : « mieux vaut descendre un peu
le bloc d'instructions ».

### Le spinner — repris du TUI, pas inventé

Le harnais a déjà son retour conventionnel : la famille de losanges `["⬥", "◆", "⬩", "⬪"]`
(`cli/cmd/tui/ui/spinner.ts:314`) qui défile devant ce qui travaille. Le webui emploie donc **la même
famille de formes**, à deux endroits :

| où | quand |
|---|---|
| la ligne d'injections | pendant l'injection |
| `.tool-state` | un outil en `running` (là où la ligne ne disait qu'un mot) |

Le défilement est fait par le CSS (`@keyframes` sur `content`, une propriété discrète que Chromium
anime) : **aucun minuteur**, donc aucun rendu par image pour une animation — le fil continue de ne
rendre qu'un état par image. Largeur fixe (`1em`) : les quatre glyphes n'ont pas la même chasse, et
un libellé qui saute à chaque trame est pire que pas de libellé.

### La ligne « injecting instructions » — la condition exacte du TUI

`instructionsInjecting` (`cli/cmd/tui/util/instructions-injection.ts:38-40`) : la session travaille et
**aucune** part ne porte encore les instructions. Le signal est la **métadonnée** du serveur, pas le
texte — relevé le 2026-10-17 sur une session réelle :

```
part text  metadata={"injection":"instructions","sources":["…opencodev2/AGENTS.md","…packages/opencode/AGENTS.md","…opencode-fork/AGENTS.md"]}
part text  metadata={"injection":"context","sections":[{"section":"core",…},{"section":"env",…}]}
```

`declaresInjection` / `instructionsInjecting` (`injections.ts`, purs, 4 tests) décident donc **avant**
que la ligne existe. Sans elle, la page restait muette pendant les secondes que l'assemblage prend
(mesuré : **1,9 s puis 5,1 s** sur un tour). Elle s'arrête d'elle-même dès que la part est écrite,
même si la réponse continue — c'est la règle du TUI, et elle tient en une ligne.

### Le mouvement ne joue que pendant l'injection

L'entrée passe de `.injections` à **`.thread.busy .injections`** : ouvrir une session ancienne ne fait
plus bouger les lignes, et **chaque bloc** joue la sienne quand il arrive (ils arrivent à plusieurs
secondes d'écart). C'était le défaut : au premier lot, la règle s'appliquait aux injections d'une
session **au repos**, donc tout le bloc montait d'un coup à l'ouverture.

### La bande de l'action de copie

L'action reste **sous la carte**, à sa place d'origine ; c'est le **bloc d'injections qui descend** de
sa hauteur. Choix de l'utilisateur, et il est meilleur que le mien : la bande n'est pas du vide, elle
porte le geste, et le raccourci de l'absolu (action posée sur la ligne d'injections) disparaît — avec
lui la place réservée et les deux règles `:has()` qu'il fallait pour la tenir.

```
carte -> injections : 28 px (dont 19 pour la bande d'action)   contre 39 avant
injections -> agent :  8 px
```

### Preuve

```
vitest (webui) : 24 fichiers / 631 tests, exit 0   (+4 : la metadonnee d'injection)
tsgo --noEmit  : exit 0
vite build     : exit 0

navigation (CDP, tour reel avec outil) :
  session ancienne : injections=2 · busy=false · animation-name = none
  tour en cours    : « injecting instructions » des +0,1 s
                     trames du spinner vues ["⬥","◆","⬩"]  (l'animation CSS defile)
                     etat d'outil "running" · animation d'entree rise-in
                     0 exception · navigation=navigate (aucun rechargement)
```

## Correction du lot 26 — l'animation d'entrée bouclait, et le pourquoi (livré)

Signalement : « l'effet slide up s'exécute **en boucle** pendant toute la durée du tour et s'applique
**à la fois** sur les deux sorties, loaded instructions et injected context ».

### Ce que la mesure a dit

Un compteur d'**identités de nœuds** (chaque départ d'animation marque son nœud) donne le verdict :

```
rise-in  482  départs sur 482 nœuds DISTINCTS     (2 lignes seulement à l'écran)
breathe  238  départs sur 238 nœuds DISTINCTS     (l'icône de raisonnement, recréée aussi)
```

Et la chronologie donne le moment : **6** départs jusqu'à 12 s — c'est-à-dire pendant toute la phase
d'injection — puis **232, 520, 708** dès que la réponse streame. L'animation ne bouclait donc pas
« pendant le tour » : elle bouclait **pendant le flux de la réponse**.

### La cause

Elle n'est pas dans le CSS mais dans le **regroupement** : la première réponse d'un tour est fusionnée
dans le tour de l'utilisateur (`groupTurns`, `current.replies.push` / `current.steps.push`). Chaque
delta de cette réponse produit donc un **nouveau `Message`**, ce qui invalide le tour *utilisateur* —
celui qui porte les injections. Solid `For` recrée alors le nœud, et l'animation repart. Mesuré :
**482 recréations d'une ligne d'injections sur un tour**.

Deux instruments m'ont menti avant celui-là, et c'est consigné : un observateur d'`animationstart`
posé par `MutationObserver` **rate toujours le premier départ** (il s'attache une microtâche trop tard
— d'où un faux « 0 »), et un compteur de `addedNodes` sur `document.body` a rendu **0 création** là où
les identités en montraient 482. Ce qui tranche est l'identité du nœud, pas le comptage d'insertions.

### La correction

| quoi | pourquoi |
|---|---|
| l'animation passe des lignes **posées** à la ligne **en cours** (`.injections.injecting`) | la ligne « en cours » vit dans une fenêtre où rien d'autre ne bouge : son animation est donc réellement unique. Les lignes posées apparaissent **sans mouvement** — plus juste : elles sont posées |
| `groupTurns(messages, cache)` | un tour dont les messages n'ont pas changé **garde son identité** (cache fourni par l'appelant, 4 tests). Effet mesuré : **943 → 723** départs d'animation sur un tour. Cela ne couvre **pas** le tour qui streame — c'est la cause ci-dessus |

```
mesure à 200 ms, tour réel :
  +1,4s -> +4,6s : une ligne « injecting instructions », animation rise-in
  +4,8s          : les deux lignes réelles, animation = none   (aucune boucle)
```

### Ce qui reste

Le **rendu fin du fil** : le tour qui streame reconstruit son propre sous-arbre à chaque image
(première réponse fusionnée + `For` keyé par référence). Le correctif de fond — un rendu par partie
plutôt que par tour, ou `Index` au lieu de `For` — n'est pas fait ici : l'animation n'en dépend plus,
mais le coût de rendu, lui, dépend encore de la taille du fil et non de ce qui a changé.

### Preuve

```
vitest (webui) : 24 fichiers / 635 tests, exit 0   (+4 : l'identite des tours)
tsgo --noEmit  : exit 0
vite build     : exit 0
```

## Lot 28 — la séquence demandée : spinner du TUI pendant, icône après (livré)

Demande, bloc par bloc :

| bloc | pendant | après |
|---|---|---|
| injections | spinner + « loaded … » | icône + « loaded instructions · N files » |
| injections | spinner + « Injecting… » | icône + « injected context · N sections · X chars » |
| raisonnement | spinner + « thinking » + temps qui avance | icône + « Thinking » + temps |
| outil | spinner + « Executing… » (pending : « Pending… ») | affichage normal (nom, titre, résultat) |
| texte | — | monte et se fond à l'arrivée |

### Le spinner, exactement celui du TUI

`cli/cmd/tui/component/spinner.tsx:8,17` :

```
SPINNER_FRAMES = ["⠋","⠙","⠹","⠸","⠼","⠴","⠦","⠧","⠇","⠏"]     interval = 80 ms
```

Les dix points braille défilent donc à **80 ms par trame** — dix paliers de 10 % sur 0,8 s en
`step-end`, sans minuteur. Et quand le mouvement est refusé, le repli est **celui du TUI** : sa marque
statique `⋯` (branche `animations_enabled: false`). Mesure à l'écran : **10 trames sur 10** observées.

### Les phases viennent des métadonnées, jamais du texte

`injectionPhase(parts, busy)` → `loading` | `injecting` | `done`, décidée sur
`metadata.injection === "instructions"` puis `"context"` — les deux parts que le serveur écrit à
1,9 s puis 5,1 s. `reasoningLive(part)` → `time.start` sans `time.end`. `toolBusyLabel(state)` →
« Executing… » / « Pending… », jamais l'état interne (`running`).

### L'animation du raisonnement s'arrête avec lui — c'était un défaut

Le `breathe` posé sur l'icône pulsait pendant **tout le reste du tour**. Supprimé. Mesure après :
`animation-name` = `none` sur la ligne **et** sur son icône, une fois le raisonnement fini.

### Le texte qui streame monte — possible seulement maintenant

Le lot 27 avait montré pourquoi une animation d'entrée bouclait : `groupTurns` rendait des objets
neufs à chaque delta et Solid recréait les nœuds (**482** recréations d'une ligne d'injections, **238**
de l'icône de raisonnement, sur un tour). Les tours vivent désormais dans un **store réconcilié**
(`createStore` + `reconcile`) :

- l'écriture est sous `untrack` — sinon `reconcile` **lit** le store qu'il écrit dans le même effet et
  boucle (page figée, CDP muet : constaté, puis corrigé) ;
- résultat mesuré : **2 nœuds de prose sur un tour**, un par tour — le texte n'est donc plus recréé à
  chaque image, et son animation ne joue qu'à l'arrivée ;
- `.thread.busy` réserve l'animation au **flux** : ouvrir une session ancienne ne fait rien bouger.

### Séquence relevée à l'écran (tour réel)

```
+0,2s  « loaded … »
+0,6s  « ◆ loaded instructions 2 files » + « Injecting… »
+2,1s  « ◆ injected context 3 sections · 29.4k chars »
+5,8s  « thinking » (en cours)      puis  « Thinking120ms » (fini), sans animation
```

### Preuve

```
vitest (webui) : 24 fichiers / 640 tests, exit 0
tsgo --noEmit  : exit 0
vite build     : exit 0
```

### Environnement, sans rapport avec ce lot

Deux tours de vérification ont échoué : une clé `opencode-go` **expirée** (« This API key has
expired… ») puis un DNS transitoire (`getaddrinfo ENOTFOUND api.commandcode.ai`). L'UI affiche
désormais ces échecs (lot 25) — ce qui a d'ailleurs rendu le diagnostic immédiat.

## Lot suivant — l'archive : une feuille modale, pas un écran (livré)

**Deux règles, énoncées par l'utilisateur, dans cet ordre** : (1) l'intérêt d'une archive est de ne pas
mettre quelque chose au premier plan, donc un dossier archivé n'a rien à faire dans la sidebar ;
(2) l'archive ne doit pas **prendre la place du chat** — c'est une modale.

La première a corrigé une erreur de conception : garder les archivés sous un intitulé « Archived » puis
offrir un « … » sur leur ligne rendait visible ce qu'on venait de ranger. La seconde a corrigé la
correction : en faire une route `#/archived` remplaçait la conversation par une liste, alors qu'une
archive est une **visite courte** qu'on doit pouvoir faire sans quitter ce qu'on lisait. Les deux
tentatives sont donc dans l'historique, et la dernière seule est en place.

### Ce qui est livré

- **Le rail retire les archivés, sans les mentionner.** `Rail.filtered()` exclut les clés archivées ;
  aucune section, aucun intitulé, aucune ligne atténuée.
- **Une porte permanente dans le pied** : `Archived`, icône d'archive, au-dessus de `Server`. Elle
  ouvre une **feuille modale** (`shell/ArchivedSheet.tsx`, `ui/Sheet`) : le chat reste monté derrière
  le voile, `Échap` ferme, le focus revient au pied, la tabulation est piégée. Aucune adresse — une
  feuille n'est pas une destination, et une route pour elle donnerait deux façons d'ouvrir la même
  surface plus un bouton retour qui ferme ce qu'on croyait quitter.
- **L'archive est une capacité, pas un écran** : sa surface vit dans `shell/`, sa projection pure dans
  `domain/archived.ts` — `screens/AGENTS.md` range explicitement une feuille modale hors des écrans,
  et la règle a été suivie au lieu d'être contournée.
- **L'écran `#/archived`** (`screens/archived/`) expose les trois capacités que l'archivage réclame
  dans ce harnais, et rien de plus :
  1. **Restaurer** un dossier — un clic, sans confirmation : le geste défait un geste ;
  2. **Purger ses sessions** — `DELETE /session/{id}` pour chacune, **en deux temps** avec le nombre
     exact dans le libellé du second, et l'avertissement « les sessions sont supprimées du serveur »
     affiché entre les deux ;
  3. **Relire une session sans restaurer le dossier** — l'archive range, elle n'oublie pas.
- **Une clé d'archive peut ne plus résoudre** (dossier supprimé, ou sans session depuis 30 jours).
  L'écran la montre quand même, marquée `is-missing`, avec la seule commande qui ait un sens :
  `Forget`. Une liste qui perd ses entrées en silence est un mensonge par omission.
- **Découpes** : `app.tsx` dépassait le plafond de 250 lignes après le câblage ⇒ la zone de
  navigation part dans `shell/AppRail.tsx` (même coupe que `AppOverlays`).

### Mesures — page réelle, serveur 4096, UI 5180, cache vidé

```
pied du rail, clic sur « Archived »        → feuille modale 880 × 199, aria-modal="true",
                                             focus dedans (« Close »), hash INCHANGÉ
conversation ouverte devant (172 nœuds)     → 172 nœuds pendant et après : le chat n'est pas remplacé
Échap                                       → feuille fermée, focus rendu au bouton du pied,
                                             conversation intacte, même hash
archiver « jeanluc » par son « … »          → absent du rail, présent dans la feuille
                                             (« 1 folder · 25 sessions · 8 hours ago »)
1er clic sur « Delete sessions »            → « Delete 25 sessions? », .is-armed, avertissement,
                                             **0 requête DELETE émise**
clic sur « Restore »                        → entrée disparue, état vide, localStorage.archived = []
```

### Preuve

```
tsgo --noEmit          : exit 0
vitest (webui)         : 17 fichiers / 170 tests, exit 0
captures               : captures/2026-11-03/56-archive-modale.png (feuille ouverte, état armé)
fichiers               : aucun > 250 lignes (shell/archived.css = 232, la plus longue)
```

### Ce qui n'est pas prouvé, et pourquoi

**La suppression réelle de sessions n'a pas été exécutée.** Le second clic de « Delete sessions »
envoie huit `DELETE` irréversibles sur le serveur de l'utilisateur : la règle du dépôt interdit une
action irréversible sans accord explicite. Ce qui **est** prouvé : le premier clic n'émet aucune
requête, la boucle séquentielle est tenue par `shell/archive.test.ts` (ordre, une écriture à la fois,
compte rendu à chaque pas, un échec n'arrête pas les suivants) et le rapport d'échec remonte à
l'écran. Le geste réel reste donc à faire, une fois, à la main.

### Ce qui me gêne encore

Dans la feuille, l'avertissement de purge partage la ligne des faits quand la place le permet : sur une
fenêtre étroite il passe à la ligne (`flex-wrap`), mais il n'a pas encore de retrait propre et se lit
comme la suite de « 25 sessions · 8 hours ago ». Et la feuille n'a pas d'état de progression visible
pendant une purge de plusieurs dizaines de sessions : seul le libellé du bouton passe à « Deleting… ».


## Lot suivant — le chat en temps réel (livré)

**La demande** : l'écran de chat doit streamer en temps réel ce que font l'agent et le harnais, montrer
chaque sortie d'exécution avec ses états, exposer les contrôles agent↔utilisateur (question,
permission), et offrir une saisie pensée pour fichiers, dépôts, modèles et agents.

**Décision d'architecture** : `docs/adr/ADR-016-chat-temps-reel.md` — SSE natif sur `/event` plutôt
que polling (latence, deltas, états exacts), un seul abonnement possédé par la coquille, et un
réducteur pur `domain/stream.ts` testable sans DOM.

### Ce qui est livré

- `transport/events.ts` : `EventSource`, cadres illisibles ignorés, reconnexion native, source
  injectable pour les tests.
- `domain/stream.ts` : frontière `toStreamEvent` (tout le reste est ignoré), réduction par session,
  `withHistory` qui fusionne l'historique REST **sous** le flux au lieu de l'écraser.
- `shell/live.ts` : **une** connexion pour l'application, un état par session, fermeture quand le
  dernier écran se désabonne.
- `domain/thread.ts` : projection en tours **avec étapes** (`pending`/`running`/`executed`/`failed`)
  et durée par étape.
- `screens/thread/` : `StepLine` (état porté par un signe, pas par une couleur), `QuestionCard`,
  `PermissionCard`, `Composer` (agent + Stop), `ThreadHead` (état du direct), `Thread` câblé.
- `transport/interactions.ts` (permission + question), `transport/agents.ts` (1 171 386 octets réduits
  à `name`/`description`/`mode`).

### Mesures — page réelle, serveur 4096, UI 5180, cache vidé

```
session ouverte (jeanluc / ses_e629f3bd…)  → label « Live » (donc `server.connected` reçu par SSE)
fil rendu                                  → 33 tours, 196 étapes
états observés dans l'historique réel      → « done » et « failed » (classes is-executed / is-failed)
saisie                                     → champ présent, 9 agents proposés (Default, build, …)
```

### Preuve

```
tsgo --noEmit   : exit 0
vitest (webui)  : 18 fichiers / 175 tests, exit 0
capture         : captures/2026-11-03/57-chat-temps-reel.png
```

### Ce qui n'est pas prouvé, et pourquoi

Les états `pending` et `running` **n'ont pas été observés en direct** : ils n'apparaissent que pendant
un tour, et déclencher un tour réel consomme le budget de l'utilisateur sur une session existante.
Ils sont prouvés par le rendu (`thread-ui.test.tsx` : quatre classes, quatre mots, durées) et par le
réducteur (`stream.test.ts`), pas par une capture.

**Pas de sélecteur de modèle** : le seul point d'entrée qui liste les modèles rend les clés d'API des
fournisseurs en clair (605 602 octets). Le corps du prompt accepte `agent` (OpenAPI), donc l'agent se
choisit et le modèle reste au serveur.

## Lot suivant — contenu du flux : catégories, entrée/sortie, icônes (livré)

**Demande** : distinguer entrée et sortie d'un outil, recenser tout ce que le harnais streame, classer
utile / non utile, décider l'affichage de chaque contenu utile (icône, animation, états), implémenter.

**Recensement, par le code** : `rg -U 'BusEvent\.define\(\s*"([a-z0-9._-]+)"'` + `SyncEvent.define` ⇒
**47 événements** ; `rg 'type: Schema\.Literal\("([a-z-]+)"\)'` sur `message-v2.ts` ⇒ **14 types de
parties**. Tableau complet, catégories et affichage décidé : `docs/web-ui/STREAM-CONTENU.md`.

**Décisions**
- **Entrée et sortie sont deux blocs** : le champ unique `detail` rendait un `bash` et un `edit`
  interchangeables et cachait l'argument. Entrée = `--wash-2`, sortie = `--bg-2` + filet ; une sortie
  en échec prend `--danger`.
- **`reasoning` entre dans l'état, mais replié** : utile pour vérifier un agent qui invente une
  contrainte, inutile au repos (il double la longueur du fil).
- **Huit familles d'icônes**, pas une par outil : `terminal`, `search`, `pencil`, `globe`, `bot`,
  `list`, `shield`, `puzzle`. Une icône par nom (50+ outils) serait une planche à apprendre.
- **Quatre états, pas trois** : `error` existe côté serveur ; l'afficher comme « executed » empêcherait
  de décider s'il faut relancer.
- **`thread.css` coupé en trois** (il dépassait 490 lignes pour un plafond de 250) : `thread.css`
  (structure), `thread-steps.css` (exécution), `thread-controls.css` (décisions de l'utilisateur).

**Mesuré — page réelle, session `ses_e629f3bd…`**
```
étapes rendues                     196
étapes avec Input ET Output        195
étiquettes                         ["Input","Output"]
surfaces distinctes                input rgba(255,255,255,0.03) / output rgb(44,44,46) → true
raisonnements                     156 `details`, tous fermés (open: false)
icônes de famille                 svg présent sur chaque étape
états observés                    done, failed
```

**Preuve**
```
tsgo --noEmit   : exit 0
vitest (webui)  : 18 fichiers / 177 tests, exit 0
capture         : captures/2026-11-03/58-etape-entree-sortie.png
référence       : digest sourcé de 8 composeurs d'agents (Vercel AI Elements, Claude Code, Cursor,
                  Copilot Chat, Zed, Codex CLI, Cline, Warp) — ce qui revient partout : Entrée envoie,
                  pièces jointes en puces, sélecteur de modèle dans le pied, arrêt pendant le tour.
```

## Lot suivant — fonctionnalités manquantes du composeur (livré)

**Pièces jointes** : `domain/attachments.ts` (parties `text` puis `file`, plafond 8 Mio, refus dit avant
l'envoi, MIME par extension car `File.type` est vide pour un `.ts`), `screens/thread/composer-attach.ts`
(lecture `data:` URL, glisser-déposer + trombone + collage), `parts/ComposerFiles.tsx` (puces avec poids).

**Preuve de la forme de fil, sur une session jetable créée puis supprimée** :
```
POST /session                                        → ses_e5ad30eddffe…
POST /session/{id}/message {noReply, parts:[text,file]} → 200
GET  /session/{id}/message                           → file:probe.txt:text/plain
DELETE /session/{id}                                 → 200, puis GET → 404
```

**`@`-mentions** : `domain/mention.ts` (dernier `@` précédé d'une espace, remplacement + espace,
adresse électronique ignorée), `parts/ComposerMentions.tsx` (listbox, flèches, Entrée choisit), source
`GET /folder` du dossier de travail, chargée une fois.

**Raisonnement agrégé** : un seul bloc replié par tour au lieu de 156 lignes (mesuré : 156 `details` sur
33 tours).

**Mesures** : `tsgo --noEmit` 0 · `vitest` **20 fichiers / 199 tests** 0 · `parts/` respecte « 1 fichier =
1 composant » (le helper de pièces jointes est sorti dans `screens/thread/`) · aucun fichier > 250 lignes
(`thread-controls.css` 175, `thread-input.css` 130).
- 2026-11-04 — rail : `scrollbar-gutter: stable` sur `.rail-body`. Mesure page réelle : `clientWidth` 246 avec et sans barre (`auto` : 246 → 256). Capture `docs/web-ui/captures/2026-11-04/60-rail-gouttiere-stable.png`.
- 2026-11-04 — rail : barre de défilement au bord. `.rail-body` gagne `margin-right: calc(--space-1 - --space-4)` + `padding-right` égal : barre 268-278 au lieu de 258-268, contenu inchangé (bord droit des lignes à 258 px avant comme après). Capture `captures/2026-11-04/61-rail-barre-au-bord.png`.
- 2026-11-04 — rail : écart entre dossiers ramené de 12 à 8 px (`--space-3`). Mesure page réelle : 8 px entre tous les blocs, lignes de 40 px, 13,4 blocs visibles au lieu de 12,4. Capture `captures/2026-11-04/62-rail-ecart-8px.png`.
- 2026-11-04 — rail : commandes de session dans un menu. Le bouton « … » ouvre Rename / Delete / Copy link à droite de l'icône, sans le titre de la session dans les libellés. L'infobulle de la ligne se tait dès qu'un menu est ouvert, au survol des commandes comme au clic (mesuré : survol ligne = 1 infobulle, clic sur l'icône = 0 infobulle + 1 menu). Shell: scripts/validate.sh
- 2026-11-04 — infobulle unique. `ui/Tooltip` (+ `ui/tooltip.css`) remplace les `title=` natifs : rail, en-tête de fil, pastilles d'agent, valeurs du panneau serveur, chemins de l'archive, trombone du compositeur. Mesure page réelle : **0 attribut `title` restant dans le DOM**, 15 hôtes, survol d'un bouton de fil → `.ui-tip` « Back to sessions ». Capture `captures/2026-11-04/66-infobulle-unifiee.png`.
- 2026-11-04 — rail : suppression de « no session yet — Start one » sous un dossier vide. Mesure page réelle : quatre dossiers dépliés dont trois sans session, `phraseStillPresent=false`, `.rail-state-text` = 0, « Start one » absent. Capture `captures/2026-11-04/67-dossier-sans-session.png`.
- 2026-11-04 — rail : un dossier ouvert garde son chevron vers le bas en permanence (`.rail-disclose.is-open` → caret `opacity: 1`, icône dossier `opacity: 0`). Mesure page réelle, dossier « jeanluc » ouvert **sans survol** : `hovered=false`, caret `1`, dossier `0`, chevron pivoté. Dossier replié hors survol : caret `0`, dossier `1`. Capture `captures/2026-11-04/68-chevron-ouvert-permanent.png`.
- 2026-11-04 — rail : un dossier sans session ne se déplie plus. Trois verrous : état replié forcé, clic sans effet, chevron absent (`.rail-disclose.is-static` garde l'icône de dossier au survol). Mesure page réelle : 6 dossiers vides, 3 cliqués → `aria-expanded` reste `false`, aucun `.rail-sessions`, 0 chevron dans les statiques ; les dossiers avec sessions (jeanluc, intégrationATD) se déplient normalement. Capture `captures/2026-11-04/69-dossier-sans-session-non-depliable.png`.
- 2026-11-04 — rail : un clic sur un dossier vide rend le focus, donc l'icône « … » disparaît. Cause : le retour anticipé sautait le lur, et :focus-within maintenait la queue allumée. Mesure page réelle (boutikV2) : avant clic `focused=true, opacity=1` ; après clic `detail=1` → `focused=false, focusWithin=false, opacity=0`, `aria-expanded` reste `false`. Capture `captures/2026-11-04/70-dossier-vide-focus-perdu.png`.
- 2026-11-04 — rail : la queue d'une ligne (bouton « … ») est `pointer-events: none` hors survol et hors focus. Une opacité nulle ne désactive pas le clic : le bouton restait cliquable sur les 28 derniers pixels de chaque ligne. Mesure page réelle au repos : `pointer-events=none, opacity=0`.
- 2026-11-04 — infobulle : plus aucune bulle pendant la fenêtre qui suit la fermeture d'un panneau. `ui/overlay.ts` (marqueur de focus rendu), `Sheet` le pose avant de rendre le focus, `Tooltip` se tait quel que soit le chemin (survol compris : le pointeur resté sur l'icône recevait un `mouseenter` quand la feuille disparaissait). Mesure page réelle : clic sur « Scope to a folder », `Échap`, 700 ms → `tipPresent=false`, focus revenu sur le bouton. Tests `ui/tooltip.test.tsx` (4).
- 2026-11-04 — infobulle : largeur au texte. `max-width: min(560px, calc(100vw - var(--space-5)))` remplace le plafond fixe de 260 px, plus `overflow-wrap: anywhere`. Mesure page réelle sur le chemin de « auxiflow-frontend » (51 caractères) : largeur 340 px, **1 ligne**, hauteur 36 px ; avant : 2 lignes coupées à « auxiflow- ». Capture `captures/2026-11-04/71-infobulle-taille-texte.png`.
- 2026-11-04 — rail : le « + » **ajoute** un dossier au lieu de poser un filtre. `RailState.added` (persisté), `projectRail(..., extraPaths)` avec `pinned` pour échapper au filtre de récence, `app.tsx` écrit la liste et remet la portée à zéro. Mesure page réelle : un dossier ajouté sans session apparaît (0 session, non dépliable) et survit au rechargement. **Limite serveur** : aucune route de création de projet (GET /project, PATCH /project/:id, POST /project/git/init).
- 2026-11-04 — rail : le dossier ne s'allume plus quand une de ses sessions est active. `folderSelected()` exige `activeProjectId` **et** aucune session active dans le groupe. Mesure page réelle (route d'une session de « jeanluc ») : dossier `ui-row is-interactive`, fond `transparent`, `aria-current` nul, `:focus-within` faux ; session active fond `rgba(255,255,255,0.07)`. Test `Rail.test.tsx` aligné (le dossier n'est plus marqué). Capture `captures/2026-11-04/72-session-active-dossier-eteint.png`.
- 2026-11-04 — accueil : compositeur de départ. Accueil d'une ligne, champ arrondi (`--start-w` 60ch, rayon 12 px), pièces jointes (trombone, glisser, coller), agent cherchable (9 agents), modèle par fournisseur connecté (8 sur 234), envoyer/arrêter, `@` dossiers (`GET /folder` **exige un chemin** — 400 sinon), `/` commandes (209), Write/Preview Markdown rendu sans HTML. Envoi réel prouvé : `agent=plan`, `model={providerID:deepseek, modelID:deepseek-v4.1-flash}`, session supprimée (404 après DELETE). Défaut trouvé et corrigé : `<Tag>` dynamique levait `Comp is not a function` et l'aperçu restait vide. Capture `captures/2026-11-04/73-accueil-compositeur.png`.
- 2026-11-04 — accueil : composition alignée sur la référence. Marque + titre centrés + badge de version, pastilles de contexte au-dessus (workspace effectif, agent, Write/Preview), cadre unique rayon 16 px large de 720 px, barre interne `+` / modèle / micro / envoi rond. Mesure page réelle : `workspace=jeanluc`, `agent=Default agent`, `badge=v2.4.33`, `boxRadius=16px`, `boxWidth=720`, envoi 30×30 rayon 999 px. Micro rendu seulement si `SpeechRecognition` existe. Capture `captures/2026-11-04/74-accueil-reference.png`.
- 2026-11-04 — accueil : menus de dossier et d'agent plus aérés. `.start-menu` passe de 4 à 8 px de rembourrage, `.start-option` aussi. Mesure page réelle : les deux menus rendent `menuPadding=8px`, `optionPadding=8px`, hauteur d'entrée 47 px (contre 4 px de rembourrage avant), largeur 280 px inchangée. Capture `captures/2026-11-04/75-menus-padding.png`.
- 2026-11-04 — accueil : pastilles de contexte (dossier, agent) plus aérées. `padding` 2/4 → 4/8 px, `gap` 2 → 4 px. Mesure page réelle : les deux rendent `padding=4px 8px`, `gap=4px`, hauteur 25 px, largeurs 93 px (dossier) et 129 px (agent). Capture `captures/2026-11-04/76-pastilles-padding.png`.
- 2026-11-04 — accueil : fond du cadre de saisie plus clair. `.start-box` passe de `--wash-1` (2 %) à `--wash-4` (6 %). Mesure page réelle : `boxBackground=rgba(255,255,255,0.06)` (avant 0.02), pastilles inchangées à 0.02, rayon 16 px, largeur 720 px. Capture `captures/2026-11-04/77-champ-fond-clair.png`.
- 2026-11-04 — accueil : les trois menus (dossier, agent, modèle) se ferment sur un `pointerdown` hors de leur hôte, via `ui/popover.ts` (`usePopover`). Mesure page réelle : ouverts 1 → après clic ailleurs 0 pour les trois ; un `pointerdown` **dans** l'hôte les laisse ouverts (1 → 1), donc le déclencheur continue de basculer. Aussi : bord du cadre de saisie remonté à `--line-2` (le fond étant passé à 6 %, un filet à 6 % disparaissait).
- 2026-11-04 — accueil : descriptions d'agent plus discrètes que le nom, et pastilles d'en-tête à 16/24 px. Mesure page réelle : nom `rgb(249,250,251)` opacité 1 ; description `rgb(140,150,151)` opacité 0.62 → **effectif** `rgb(100,106,107)` sur le panneau `rgb(35,35,36)`. Pastilles : `padding 16px 24px`, hauteur 49 px. Capture `captures/2026-11-04/79-agent-descriptions-grises.png`.
- 2026-11-04 — accueil : pastilles d'en-tête ramenées de 16/24 px (49 px de haut, jugé trop grand) à **8/12 px** (33 px). Mesure page réelle : `padding 8px 12px` sur les deux, hauteurs 33 px, largeurs 101 px (dossier) et 137 px (agent). Capture `captures/2026-11-04/80-pastilles-33px.png`.
- 2026-11-04 — workspace : la pastille liste **les dossiers du rail** (source `groups()`, archivés exclus par comparaison normalisée casse/séparateurs). Mesure page réelle : rail 6, dropdown 6, `missingFromDropdown=[]`, `extraInDropdown=[]`, `archivedStillProposed=[]` (auxiflow-frontend, jeanl, app_manager archivés). Ajout de dossier repris : plus de champ de chemin (`textInputCount=0`), fil d'Ariane en lecture seule (`C:\\\\jeanluc`), 153 lignes navigables, `+` par ligne et « Add this folder ». Capture `captures/2026-11-04/81-feuille-ajout-dossier.png`.
- 2026-11-04 — rail : le dossier de démarrage se choisit dans un **menu de dossiers** (`ScopeMenu`), plus dans un champ de chemin. `groups()` ne filtre plus par portée : choisir un dossier ne sert qu'à définir où démarre la prochaine session. Mesure page réelle : `pathBlock=0`, `clearButton=0`, menu de 10 options (Server default + 9 dossiers) ; après choix de `opencode-fork`, dossiers 9 → 9 et sessions 9 → 9 (`sessionsKept=true`), puis retour à `Server default`. `NavStates` perd sa branche « Nothing in this folder ». Capture `captures/2026-11-04/82-rail-selection-dossier.png`.
- 2026-11-04 — workspace : le bloc « chemin + ✕ » du rail est **supprimé** (doublon du sélecteur du compositeur, et il se lisait comme un champ). La pastille du compositeur propose « Add a folder… » à la place de « Clear workspace », et ouvre la feuille d'ajout. Mesure page réelle : rail `.rail-scope` 0, `.rail-scope-path` 0, `.rail-scope-clear` 0 ; menu = 9 dossiers + « Add a folder… » ; `hasClearWorkspace=false` ; clic → feuille « Add a workspace folder » ouverte. Capture `captures/2026-11-04/83-workspace-ajout-dans-le-menu.png`.
- 2026-11-04 — accueil : icônes des pastilles du compositeur ramenées à la taille standard (18 px, défaut de `Icon`) au lieu de 14/12. Mesure page réelle : rail 18, pastilles dossier/agent/modèle 18 (`allStandard=true`), hauteur de pastille 33 → 36 px. Fichiers : `WorkspacePicker`, `AgentPicker`, `ModelPicker`. Capture `captures/2026-11-04/84-icones-pastilles-18px.png`.
- 2026-11-04 — accueil : **toutes** les icônes du compositeur à la taille standard (18 px). Le lot précédent n'avait traité que les pastilles ; restaient l'envoi et le micro (16) et les suggestions `@`/`/` (14). Mesure page réelle : compositeur 7 icônes toutes `18x18` (`composerAll18=true`), suggestions 6 icônes `18x18`, rail 27 à 18 + la marque à 32. Capture `captures/2026-11-04/85-icones-compositeur-18px.png`.
- 2026-11-04 — feuille « Add a workspace folder » : puces de liste supprimées et pied fixe. Mesure page réelle : `list-style-type=none`, `padding-left=0`, marqueur `normal`, `rowLeft=listLeft=652` ; `+` par ligne retiré (`hasAddPerRow=false`) ; pied `position=sticky`, `border-top=1px`, visible sans défilement (bas 753 px / viewport 946), action à l'extrémité droite (`addButtonRightAligned=true`) ; la liste défile seule (360 px, `listScrolls=true`). Captures `86-feuille-ajout-pied-fixe.png` et `87-feuille-sans-puces.png`.
- 2026-11-04 — menu de la pastille workspace : « Add a folder… » sort de la liste défilante et vit dans `.start-menu-footer`. Mesure page réelle : `footerInList=false`, liste `scrollable=true` avec `scrollTop=179`, pied `top=752` **avant et après** défilement (`footerMoved=false`), `footerVisible=true`. `typecheck` exit 0, `vitest` exit 0 (22 fichiers / 214 tests). Capture `captures/2026-11-04/88-menu-workspace-pied-fixe.png`.
- 2026-11-04 — champs de recherche des menus : `ui` maison `parts/SearchField.tsx` (loupe dans le champ, à gauche du texte) utilisé par les trois sélecteurs. Mesure page réelle (workspace et agent) : `.start-field` `padding=8px`, `display=flex`, hauteur 36 px, loupe 18 px, `iconLeftOfText=true` avec 4 px d'écart, input `padding=0`/`border=0`. typecheck exit 0, vitest exit 0 (22 fichiers / 214 tests). Capture `captures/2026-11-04/89-champ-recherche-loupe.png`.
- 2026-11-04 — accueil : libellés des pastilles (workspace, agent, modèle) en **blanc primaire**. Mesure page réelle : `--text-1=#f9fafb`, libellés `rgb(249,250,251)`, glyphes `rgb(140,150,151)` (= `--text-3`) ; « Preview » reste en tertiaire. Capture `captures/2026-11-04/90-pastilles-libelle-blanc.png`.
- 2026-11-04 — compositeur : `/` groupe les commandes par catégorie (`commandGroups` : mesuré 209 entrées, `command` 12 + `skill` 197 ; **aucune** source « instruction » côté serveur), en-têtes collants avec comptes ; vignette d'image (56×56) au-dessus et à droite du champ (`order=-1`, `aboveField=true`, `rightAligned=true`) ; bouton Write/Preview supprimé, champ en **rendu par défaut** (repli `previewShown=true`, `textareaShown=false`), clic → édition focalisée, blur → rendu. Plafond de suggestions 6 → 12. `typecheck` exit 0, `vitest` exit 0 (22 fichiers / 214 tests). Capture `captures/2026-11-04/91-commandes-categories-et-vignette.png`.
- 2026-11-04 — accueil : l'invite s'affiche **au repos** en mode rendu. Un champ vide montre son texte d'invite (`.start-placeholder`) au lieu d'un rendu vide. Mesure page réelle : `previewShown=true`, `placeholderShown=true`, `placeholderColor=rgb(140,150,151)`, `textareaShown=false` ; après clic `textareaShown=true`, `focused=true`, même libellé (`sameLabel=true`). `typecheck` exit 0, `vitest --root .` exit 0 (22 fichiers / 214 tests). Capture `captures/2026-11-04/92-invite-au-repos.png`.
- 2026-11-04 — sélecteur de modèle : le menu s'ouvre **sur le modèle sélectionné** (`scrollIntoView` au centre, mesuré `scrollTop=386`, `visible=true`, offset 114 px sur 760 options) et le défaut affiche son **vrai nom** avec un badge `default` (pastille « Claude Sonnet 4.6 » + badge ; première entrée du même nom + identifiant `claude-sonnet-4-6`). Choisir explicitement retire le badge (« DeepSeek V4 Flash Fast »). `typecheck` exit 0, `vitest --root .` exit 0 (22 fichiers / 214 tests). Capture `captures/2026-11-04/93-modele-position-et-badge.png`.
- 2026-11-04 — menu modèle : suppression de la seconde ligne (l'identifiant `claude-sonnet-4-6`) sous le nom. Mesure page réelle : entrée « Claude Sonnet 4.6default » sur **une** ligne (hauteur 31 px), `detailLinesInMenu=0`, badge sur la même ligne que le nom (`badgeTop=264`, `nameTop=263`). `typecheck` exit 0, `vitest --root .` exit 0 (22 fichiers / 214 tests). Capture `captures/2026-11-04/94-modele-une-seule-ligne.png`.
- 2026-11-04 — sélecteur de modèle : **plus d'entrée « défaut » dans le menu**, et le modèle par défaut devient celui de l'agent. Un défaut n'est pas un choix : `GET /agent` porte déjà `model` (`{providerID, modelID}` — mesuré : 24 agents typés en portent un, `architect`/`lean`/`plan` compris ; 7 agents n'en portent pas, `explore`, `general`, `swarm`, `title`, `summary`, `compaction`, `eval-runner`), avec repli sur `config.model` (`commandcode/deepseek/deepseek-v4.1-flash`, coupé au **premier** slash — le modèle en contient un). Changer d'agent efface le choix explicite. Mesure page réelle : pastille « DeepSeek V4.1 Flash » **sans badge**, menu **759 options / 0 badge / 8 fournisseurs**, entrées sur une ligne (31 px) ; choix explicite « Beam 1.0 » → pastille « Beam 1.0 », puis agent `plan` → pastille « DeepSeek V4.1 Flash » et menu pointant ce modèle. `StartComposer` atteignait 280 lignes : la barre d'actions est sortie dans `parts/StartBar.tsx`. `typecheck` exit 0, `vitest --root .` exit 0 (23 fichiers / 218 tests, dont `transport/config.test.ts`). Capture `captures/2026-11-04/95-modele-sans-entree-defaut.png`.
- 2026-11-04 — écart icône/libellé porté à **8 px** : à 4 px le glyphe collait au mot (« 📁boutikV2 »). Deux règles : `.start-workspace`/`.start-chip` et `ui/button` (bouton « New session » du rail). Mesure page réelle après correction : **0 paire icône→libellé sous 8 px** sur tout l'écran ; échantillon à 8 px (`New session`, `boutikV2`, `Default agent`). `typecheck` exit 0. Capture `captures/2026-11-04/96-ecart-icone-libelle-8px.png`.
- 2026-11-04 — accueil : les pièces jointes sortent du cadre. `<StartFiles>` est monté **après** `.start-tools`, plus dans `.start-box`, et `.start-files` devient un flex (`order: -1` retiré — il n'y a plus de cadre flex à ordonner). Le premier essai les alignait **à droite** : en face des pastilles, elles se lisaient comme un troisième contrôle de la même rangée (constaté sur l'écran réel). Elles prennent donc **leur propre ligne, alignées à gauche** dans l'axe des pastilles et du texte. Mesure page réelle après dépôt d'un PNG : `insideBox=false`, `aboveBox=true`, `alignedLeftWithChips=true` (bord gauche 735 px = celui des pastilles), 8 px au-dessus de la vignette et 8 px sous les pastilles. `typecheck` exit 0. Captures `captures/2026-11-04/97-pieces-jointes-au-dessus-du-cadre.png` (aligné à droite, rejeté) et `98-pieces-jointes-ligne-propre-gauche.png` — la 98 montre une vignette vide : le PNG de test était défectueux, pas le style ; `99-pieces-jointes-vignette-visible.png` le reprend avec une image réelle (`naturalWidth=320`, vignette rendue 56×56).
- 2026-11-04 — accueil : les pièces jointes passent **dans la barre du champ**, en pastilles de 24 px (vignette 24×24, nom tronqué à `--start-file-name-w` 160 px pour les autres fichiers). Une rangée à part faisait grandir le compositeur de 60 px et, l'accueil étant centré verticalement, les pastilles de contexte sautaient à chaque image ajoutée. Mesure page réelle avant/après dépôt d'un PNG 320×200 : pastilles `toolsTop=415` **inchangé**, cadre `boxTop=459` **inchangé**, barre 36 px **inchangée** (`toolsMoved=0`, `boxMoved=0`, `barChanged=0`), `filesInsideBar=true`, vignette rendue 24 px. `typecheck` exit 0, `vitest --root .` exit 0 (23 fichiers / 218 tests). Capture `captures/2026-11-04/100-pieces-jointes-dans-la-barre.png`.
- 2026-11-04 — accueil : la pièce jointe devient un **jeton dans le texte** (`[[photo.png]]`), pas un objet adjacent. Elle s'insère là où le curseur se trouve, se déplace avec la phrase, part avec le prompt et disparaît si on l'efface ; `files()` n'est plus un état mais un **dérivé** (`citedAttachments`) — un jeton supprimé retire le fichier de l'envoi. Rendu : `Span {kind:"attach"}` dans `domain/markdown.ts` (reconnu **avant** tout lien, sinon un nom contenant `](` produisait un faux lien) et pastille `.md-attach` construite en nœuds Solid, jamais en HTML. `insertTokens` vit dans `domain/attachments.ts` (pur, testé) ; `parts/StartFiles.tsx` est supprimé avec ses styles. Mesure page réelle après dépôt d'un PNG 320×200 : `chipInField=true` (`photo.png` à `top 472` **dans** l'aperçu), `toolsMoved=0`, `boxMoved=0`, `.start-files` absent du DOM. `typecheck` exit 0, `vitest --root .` exit 0 (23 fichiers / 220 tests, dont 2 sur le jeton). Capture `captures/2026-11-04/101-piece-jointe-jeton-dans-le-champ.png`.
- 2026-11-04 — accueil : la pastille garde son rendu **pendant la frappe**. Un `<textarea>` n'affiche que du texte : la pièce jointe y redevenait `[[photo.png]]` dès qu'on tapait dedans. Le champ devient un `contenteditable` dont les pièces jointes sont des nœuds `contenteditable="false"` (`parts/StartField.tsx`, modèle pur `domain/field.ts` + 6 tests) : elles se déplacent avec le texte, se suppriment d'un coup et ne s'ouvrent pas à l'édition. Aucun re-rendu pendant la frappe — le DOM est la source tant qu'on écrit, sinon le curseur sauterait à chaque caractère ; le champ n'est redessiné que si le texte attendu diffère (envoi, complétion `@`/`/`, dictée). Mesure page réelle, dépôt d'un PNG puis frappe de « décris cette image » : `chipCount=1` **avant et après**, `textareaCount=0`, champ = `div`, pastille 80×16. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-04/102-pastille-permanente-pendant-la-frappe.png`.
- 2026-11-04 — accueil : le bouton « + » (joindre) **fonctionne**. Le champ de fichier était en `display: none` (mesuré : `rect 0×0`) et le bouton n'était qu'un `button` qui appelait `picker.click()` : un input masqué ainsi n'ouvre pas de sélecteur par programme. Trois corrections : l'input est réduit à 1 px transparent au lieu d'être retiré du flux, le `+` devient un `<label for="start-file-input" role="button">` (chemin natif, garanti par le navigateur), et `showPicker()` reste le repli clavier. Mesure page réelle : `labelControlIsInput=true`, `inputDisplay=block`, `sameForm=true`, `hitIsLabel=true`, `cursor=pointer`, `role=button`, `tabIndex=0`, cible 30×30. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests).
- 2026-11-04 — accueil : le « + » du bouton joindre est une **icône**, plus un caractère. Le caractère s'asseyait sur sa ligne de base : mesuré `span 9×21` à l'offset `10/5` dans un cercle de 30, donc visiblement décalé. `plus` entre dans le jeu d'icônes (`ui/icons.tsx`) et le bouton rend un tracé de 18 px. Mesure page réelle : `leftGap=6, rightGap=6, topGap=6, bottomGap=6`, `centeredX=true`, `centeredY=true`, `svgCount=1`. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-04/103-bouton-joindre-icone-centree.png`.
- 2026-11-04 — accueil : le déclencheur `/` liste **toutes** les commandes et skills. La liste était coupée à 12 entrées *avant* le regroupement : sur les 209 du serveur (12 commandes + 197 skills), il n'en restait que 12 par ordre alphabétique, d'où un en-tête « Commands 1 » mensonger. Le plafond disparaît ; la liste défile déjà (`max-height: 240px`, `overflow-y: auto`). Mesure page réelle après frappe de `/` : `Commands 12`, `Skills 197`, `renderedItems=209`, `totalFromCounts=209`, `scrollHeight=6120` pour `clientHeight=238`. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-04/104-commandes-et-skills-complets.png`.
- 2026-11-04 — accueil : le panneau `@`/`/` **se ferme au clic ailleurs**. Il n'avait aucun état propre — il était dérivé du texte — donc il restait affiché quand on cliquait sur la page. On retient la position du curseur à laquelle il a été congédié (`dismissedAt`) : il reste fermé tant que le curseur ne bouge pas, et revient à la frappe suivante. Le champ et le panneau lui-même ne le ferment pas (on y clique pour écrire ou pour choisir). Mesure page réelle : `@op` → ouvert (6 entrées) ; `pointerdown` sur le titre → `afterOutsideClick=false` ; frappe de `e` → rouvert (5 entrées), texte `@ope`. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-04/105-panneau-at-ferme-au-clic-exterieur.png`.
- 2026-11-04 — accueil : `@` propose **dossiers et fichiers**, chacun dans sa section. Source : `GET /file?path=.` (typée `{name, path, absolute, type, ignored}`), pas `/folder` qui ne rend que des dossiers sans type. Deux contraintes mesurées : un chemin **absolu** rend 500 et l'absence de `path` rend 400 — la racine se demande donc par `.`, relatif au dossier de travail. `parts/StartSuggest.tsx` porte trois sections (Dossiers, Fichiers, puis Commandes/Skills) partageant la mise en forme `.start-suggest-group`, et l'icône dit la nature (`folder`, `image` pour une extension d'image, `file-text` sinon). Mesure page réelle : `Dossiers 15` (`lucide-folder`), `Fichiers 9` (`lucide-file-text`), 24 entrées. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-04/106-at-dossiers-et-fichiers-sections.png`. Réserve : choisir un fichier insère son chemin, ce n'est pas encore une pièce jointe — `GET /file/content?path=package.json` rend `{"type":"text","content":""}`, donc le contenu n'est pas lisible par cette route aujourd'hui.
- 2026-11-04 — accueil : les icônes du panneau `@` sont **alignées et colorées par nature**. Le décalage venait de `align-items: baseline` — une icône SVG n'a pas de ligne de base, elle s'asseyait donc sur celle du texte. La ligne passe en `center`, le glyphe occupe une colonne fixe (`--space-5`, `flex: none`) pour que tous les noms commencent à la même abscisse, et `data-tone` teinte le trait : dossier bleu `#7fb0ff`, image violet `#c08cff`, code vert `#6fd3a2`, document ambre `#e0b96a`, autre neutre. Ce sont des teintes de pictogramme, jamais des fonds — la ligne garde son silence au repos. Mesure page réelle : `maxCenterDelta=0` sur 24 entrées, `sameLeftEdge=true` (`nameLeft=24`), 3 teintes distinctes (`folder` 15, `doc` 6, `file` 3). `typecheck` exit 0. Capture `captures/2026-11-04/107-at-icones-alignees-et-colorees.png`.
- 2026-11-05 — accueil : la pastille de pièce jointe devient un **contrôle lisible** — bordure (`--line-2`), fond (`--wash-3`), icône de nature à gauche, puis le nom. La bibliothèque d'icônes par extension vit en deux modules : `domain/glyph.ts` nomme la nature (image, code, tableur, archive, audio, vidéo, document, fichier ; ~80 extensions déclarées par famille) et `ui/file-icon.ts` la traduit en tracé du jeu partagé — **le même que le panneau `@`**, sinon un PDF aurait porté deux icônes différentes. La teinte du glyphe suit la nature (`--glyph-*`), comme dans `@`. Défaut trouvé par la mesure et corrigé : `Icon` appelé hors racine réactive rend une fonction, la pastille affichait `function () { [native code] }` à la place du dessin — montage par `render()` de `solid-js/web`. Mesure page réelle après dépôt de `photo.png`, `mod.ts`, `rapport.pdf` : bordure `1px rgba(255,255,255,0.12)`, fond `rgba(255,255,255,0.04)`, `svgPresent=true`, `glyphIsFirst=true`, `nameAfterGlyph=true`, `leaksFunction=false`, teintes `rgb(192,140,255)` / `rgb(111,211,162)` / `rgb(224,185,106)`. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-05/108-pastilles-piece-jointe-icone-bordure.png`.
- 2026-11-05 — accueil : les icônes descendent **au niveau de l'extension**, pas de la famille. Lucide ne fournit pas une icône par format (aucun `file-pdf`, `file-docx`, `file-xlsx` : vérifié sur les tracés `file-*` installés), mais il en fournit quinze : `file-braces` (json), `file-code`, `file-code-corner` (css/html/xml), `file-terminal` (sh/ps1), `file-sliders` (yml/toml/ini/env), `file-lock` (lock/pem/key), `file-chart-line` (csv/tsv), `file-spreadsheet`, `file-archive`, `file-audio`, `file-video`, `file-image`, `file-type` (polices), `file-digit` (binaires), `file-text`, plus `file-cog` pour les noms de rôle (`package.json`, `tsconfig.json`, `Dockerfile`, `Makefile`). `ui/file-icon.ts` porte la table nom exact → extension → nature ; `domain/glyph.ts` reste la nature et la teinte. Mesure page réelle sur huit pièces jointes : huit tracés distincts (`file-cog`, `file-code`, `file-chart-line`, `file-archive`, `file-type`, `file-text`, `file-image`, `file-sliders`), `allHaveSvg=true`. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-05/109-icones-par-extension.png`. Réserve : un dessin distinct par format (`pdf`, `docx`, `xlsx`) demanderait une bibliothèque de marques (`material-icon-theme`, `vscode-icons`) — dépendance, licence et poids supplémentaires, non faite ici.
- 2026-11-05 — accueil : la table d'icônes couvre désormais **BPMN, JSON, SQL et les langages**. Lucide n'a ni logo ni icône de langage (vérifié : aucun `file-json`, `file-xml`, `file-css`, `file-python`), mais il fournit des tracés de *nature* qui tombent juste : `workflow` pour BPMN/drawio/plantuml, `file-braces` pour JSON/JSONC, `database` pour SQL/sqlite, `file-code` pour tous les langages, `file-code-corner` pour CSS/HTML/XML, `file-terminal` pour shell/ps1, `file-sliders` pour YAML/TOML/INI, `file-lock` pour lock/pem, `file-digit` pour binaires, `file-type` pour polices, `file-axis-3d` pour OBJ/GLTF, `file-chart-line` pour CSV. Les tracés `file-*` sortent de `icons.tsx` (il dépassait 250 lignes) vers `ui/file-glyphs.ts`, fusionnés par `...FILE_GLYPHS`. Mesure page réelle sur douze pièces jointes : **neuf tracés distincts** (`workflow`, `file-braces`, `file-code`, `database`, `file-sliders`, `file-spreadsheet`, `file-text`, `file-image`, `file-cog`), `allHaveSvg=true`. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-05/110-icones-bpmn-json-langages.png`. Limite assumée : `script.py`, `app.ts` et `main.go` partagent `file-code` — un dessin par langage exige une bibliothèque de marques, hors périmètre.
- 2026-11-06 — fil : le **bloc Thread se règle par ses deux bords**. `--thread-copy` était figée à `68ch` — juste pour de la prose, fausse pour un tableau large ou une trace d'outil. Le bloc est décrit par deux nombres (décalage gauche, largeur) : la poignée droite étire, la gauche déplace en gardant le bord droit en place, le double-clic revient au défaut de la feuille de style, les flèches déplacent de 24 px, et le réglage est retenu (`webui:thread-box`). Mécanique dans `screens/thread/width.ts`, poignée dans `parts/ThreadGrip.tsx` — `Thread.tsx` dépassait le plafond de 250 lignes. Défaut trouvé par la mesure : le bord droit était bridé par la largeur du corps (722 px), donc aucune extension possible — la borne passe à la fenêtre et `.thread-body` accepte le dépassement (`overflow-x: auto`). Mesure page réelle : `gripCount=2`, bord droit `601→722` (`widened=true`), bord gauche `729→829` à bord droit fixe (`rightEdgeHeld=true`, `shifted=true`), double-clic → `storedAfterReset=null`, réglage retenu `{"left":100,"width":647}`. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-06/111-bloc-thread-reglable-deux-bords.png`.
- 2026-11-06 — fil : **padding propre** et élargissement jusqu'à toute la zone applicative. Le cadre de lecture général (`.app-content > *`, `max-width: var(--measure)`) bridait le fil à la largeur d'une colonne de prose : élargir le bloc ne servait donc à rien au-delà de 722 px. `.app-content > .thread` lève cette limite et porte son padding (`--space-6`), parce qu'un fil porte des tableaux, des traces et du code côte à côte — il n'est pas de la prose. La borne du réglage passe de la fenêtre à la zone utile réelle (`body.clientWidth`). Mesure page réelle : `threadPadding=24px`, `appContentWidth=1075`, `bodyClientWidth=1017`, glissement large `601→1017` px, soit **exactement la zone utile** (`reachesBodyWidth=true`, `grewBeyondOldBound=true`), réglage retenu `{"left":0,"width":1017}`. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-06/112-thread-padding-largeur-appcontent.png`.
- 2026-11-06 — fil : **structure d'alignement revue** — le padding appartient au conteneur, l'écran remplit, et c'est `.thread-body` qui se règle. Trois règles : `.app-content` porte `padding: var(--space-8) var(--space-6)` et l'enfant n'en porte plus ; `.thread` prend toute la place restante et **centre tous ses enfants** (`justify-items: center`) au lieu de laisser chaque composant décider ; `.thread-body` devient le bloc réglable (largeur `--thread-copy`, décalage `--thread-left`) avec son **propre padding** (`var(--space-2) var(--space-6) var(--space-5)`), pour que ses bords ne coïncident pas avec le texte. Le niveau `.thread-column` disparaît — c'était un enfant de plus pour porter ce que le corps peut porter. Borne du réglage : la place que le fil laisse à son corps, pas la largeur du corps (une borne sur soi-même ne laisse aucune marge). Mesure page réelle : `appContentPadding=48px 24px`, `appContentWidth=1075`, `thread.width=1027` (toute la place restante), `threadJustifyItems=center`, en-tête centré (`343/343`), corps centré, `body.padding=4px 24px 16px`, écart bord↔contenu `24` à gauche et `34` à droite (padding + barre de défilement), glissement encore actif (`1017→883`), double-clic → `width=601`, `stored=null`. `typecheck` exit 0, `vitest --root .` exit 0 (24 fichiers / 226 tests). Capture `captures/2026-11-06/113-thread-structure-padding-centrage.png` — écrite par le premier appel malgré trois réponses MCP en expiration, vérifiée sur disque (186 552 octets).
- 2026-11-06 — fil : le bloc se règle **par ses deux bords** et les poignées sont enfin saisissables. Trois défauts mesurés puis corrigés : la bande de bord avait h: 0 dans la grille (une piste 1fr ne donne pas de hauteur à un enfant vide) — elle vit maintenant en absolu dans un cadre .thread-stage non défilant qui porte la géométrie ; le glissement était calculé en position dans le repère du bloc, donc chaque pixel gagné déplaçait les deux bords et le pointeur décrochait — il se calcule au **delta** ; la borne de largeur lisait le cadre lui-même — elle lit le fil (1582). Mesure page réelle : poignée h=657, hitsGrip=true, élargissement 957→1157 (grew=true), rétrécissement →837 (shrank=true), bord gauche déplace en gardant le bord droit, double-clic → défaut, réglage retenu ` {'left':110,'width':837} `. 	ypecheck exit 0, itest --root . exit 0 (24 fichiers / 226 tests).
- 2026-11-06 — fil : **lueur fine en fondu** aux deux bords, et bloc **centré** au lieu d'etre pousse a gauche. La poignee a deux couches : un trait de 1 px et un halo de 4 px (ilter: blur(3px)), tous deux en linear-gradient vertical 	ransparent → --line-2 (18%-82%) → transparent — un trait plein dessinait un bord franc sur toute la hauteur. Le modele {left, width} est abandonne : la position est celle du centrage, et le glissement est **symetrique** (tirer un bord change la largeur du double du deplacement, le centre ne bouge pas). Jetons : --thread-left supprime. Mesure page reelle : trait 1px avec image linear-gradient(transparent, rgba(255,255,255,0.12) 18%, ... 82%, transparent), halo 4px blur(3px) opacity .55, poignee 8x657, bloc **centre** (gaps 382/382, centered=true). 	ypecheck exit 0, itest --root . exit 0 (24 fichiers / 226 tests). Capture captures/2026-11-06/114-lueur-fondue-poignees-fil.png.
- 2026-11-06 — fil : lueur des poignees **adoucie au survol** et **fondu elargi**. Le palier clair passe de 18-82 % a **38-62 %** de la hauteur, et les opacites baissent (halo .55 -> .4, trait .6 -> .5 ; survol -> .7 / .85 au lieu de 1). Motif : un --text-3 a pleine opacite faisait une barre blanche sur toute la hauteur du fil. Mesure page reelle : linear-gradient(transparent, rgba(255,255,255,0.12) 38%, ... 62%, transparent), opacity: 0.5, halo opacity: 0.4 blur(3px), adeStops=38%,62%. itest --root . exit 0 (24 fichiers / 226 tests).
- 2026-11-06 — fil : **effet de survol supprime** sur les poignees. Effleurer un bord n'est pas une action, et faire reagir une bande invisible faisait clignoter le fil au passage de la souris. Le retour visuel ne subsiste qu'au **focus clavier** et pendant le **glissement** (.7 halo / .85 trait). Verifie : 	hread-resize:hover -> 0 occurrence ; itest --root . exit 0 (24 fichiers / 226 tests).
- 2026-11-06 — fil : **effet actif supprime** aussi. Ni le survol ni le glissement ne font varier la lueur ; seul le **focus clavier** la renforce (.7 halo / .85 trait), pour qu'un utilisateur au clavier garde un repere. Verifie : 	hread-resize[data-dragging] -> 0, 	hread-resize:hover -> 0, 	hread-resize:focus-visible -> 2 regles.
- 2026-11-06 — fil : le compositeur de l accueil est reporte dans le thread. Il vivait dans screens/home/parts ; un ecran n important pas un autre ecran (ADR-014), les neuf pieces ont ete deplacees vers ui/composer (Composer, StartBar, StartField, StartSuggest, ModelPicker, AgentPicker, WorkspacePicker, MicButton, SearchField) et les deux ecrans le montent desormais. welcomeCopy sort dans ui/composer/copy.ts (une primitive ne peut pas importer un ecran) et screens/home/model.ts le reexporte. Cote fil : Thread charge lui-meme commandes (/), entrees du dossier (@) et fournisseurs (modele) via createResource, et send prend le contenu complet (text, attachments, agent, model). L ancien compositeur du fil (Composer, ComposerAgents, ComposerFiles, ComposerMentions, composer-attach) est supprime avec les 2 tests qui le couvraient. Mesure page reelle dans le thread : champ editable 1, barre 1, pastille modele 1, pastille dossier 1, pastille agent 1, joindre 1, envoyer 1, input fichier 1 ; ancien compositeur : aucun element. typecheck exit 0, vitest --root . exit 0 (24 fichiers / 224 tests).
- 2026-11-06 — fil : variante "chat" du compositeur partage. Dans le fil, la pastille de workspace disparait (la session est deja ouverte quelque part : choisir un espace n a plus de sens) et le selecteur d agent descend dans la barre basse, a cote du bouton joindre ; l accueil garde sa rangee complete (workspace + agent). Prop `variant` sur le compositeur, slot `agent` sur StartBar. Mesure page reelle dans le fil : pastille workspace 0, rangee haute absente, pastille agent dans la barre (`agentInsideBar=true`, `agentY=853` = `barY=853`, `sameRow=true`), pastille modele 1. typecheck exit 0, vitest --root . exit 0 (24 fichiers / 224 tests).
- 2026-11-07 — fil : composant `TurnText` extrait et branche. Le texte d un tour etait rendu en brut par trois lignes dans Turn.tsx ; il passe desormais par ui/Markdown (noeuds Solid, jamais innerHTML), donc blocs de code, listes, titres, citations et liens ne sortent plus en caracteres bruts. Contrat : text + role ; le role est porte par data-role, pas seulement par la classe du parent. Pieces jointes citees ([[photo.png]]) rendues en pastille inerte (.md-attach), sans lien. Les classes .md-* n avaient AUCUN style en feuille : elles sont ecrites dans thread.css (jetons seulement, aucun accent). 4 tests ajoutes (paragraphe/code/liste, role, pastille, balisage non interprete). Mesure page reelle : 6 .turn-text, 6 .md, 32 .md-p, data-role=user, styles .md-p appliques (pre-wrap, overflow-wrap anywhere, margin 0). typecheck exit 0, vitest --root . exit 0 (24 fichiers / 228 tests).
- 2026-11-07 — fil : couleurs de nature sur le rendu markdown. Le code (inline et bloc), les liens, les citations et les marqueurs de liste portent desormais une teinte de nature, sans toucher a l accent reserve a l erreur (ADR-013) : `.md-code` et liseré de `.md-pre` en `--glyph-code` (vert), `.md-link` en `--glyph-folder` (bleu), `.md-quote` en `--glyph-doc` (ambre), `li::marker` en `--text-3`. Deux defauts trouves par la mesure : mes remplacements avaient supprime le point-virgule final de trois declarations, donc la regle entiere etait ignoree (couleurs non appliquees) - corrige et verifie. Mesure des valeurs calculees : code `rgb(111,211,162)`, liseré de bloc `1px rgb(111,211,162)`, lien `rgb(127,176,255)`, citation `1px rgb(224,185,106)`, marqueur `rgb(140,150,151)`. typecheck exit 0, vitest --root . exit 0 (24 fichiers / 228 tests).
- 2026-11-07 — fil : la coloration markdown suit desormais le **TUI du harnais** comme reference. Palette relevee dans le theme actif (cli/cmd/tui/context/theme/opencode.json, mode sombre) et transposee en jetons `--md-*` portant les memes noms que les cles du theme (markdownHeading, markdownCode, markdownLinkText, markdownStrong…), pour qu une correction du theme se transpose sans traduction : heading #9d7cd8, code #7fd88f, code block #eeeeee, lien #fab283 / texte de lien #56b6c2, citation #e5c07b, emphase #e5c07b, gras #f5a742, filet #808080, liste #fab283, enumeration #56b6c2. Ces teintes colorent du **contenu** : l accent reserve a l erreur (ADR-013) reste intact sur les controles. Mesure des valeurs calculees : heading rgb(157,124,216), code rgb(127,216,143), liseré de bloc rgb(127,216,143), citation rgb(229,192,123), lien rgb(86,182,194), gras rgb(245,167,66), italique rgb(229,192,123), filet rgb(128,128,128), marqueur rgb(250,178,131) - conformes au theme. typecheck exit 0, vitest --root . exit 0 (24 fichiers / 228 tests).
- 2026-11-07 — fil : bloc **TurnUser** implemente a partir de l identite definie. Le tour utilisateur devient un composant propre (parts/TurnUser.tsx) et Turn lui delegue : trace d une demande deja envoyee, en lecture, sans etapes ni raisonnement, role porte par le DOM (data-role + libelle You), largeur de colonne (mesure 937 px), pieces jointes citees en pastille via TurnText. Une seule capacite exposee : **copier le prompt exact** (navigator.clipboard, retour Copied annonce par role=status, efface apres 1,6 s) - pure, sans transport ; « citer » et « reessayer » restent dehors car ils changent la demande et exigent le fil. Bouton present mais efface au repos (opacity 0), lisible au survol et au focus clavier. 3 tests ajoutes (role DOM, absence d etapes/raisonnement, copie du texte brut et non du rendu). Mesure page reelle : 10 tours user, 10 avec data-role=user, libelle You, bouton aria-label Copy prompt opacity 0 au repos, prompt 937 px, aucune etape. typecheck exit 0, vitest --root . exit 0 (24 fichiers / 231 tests).
- 2026-11-07 — fil : bloc utilisateur **verifie dans son rendu reel**, copie et heure en pied. Mesure de l arbre affiche : article.turn.is-user > header.turn-head (span.turn-role You) + div.turn-text > div.md (p.md-p, ul.md-list) + footer.turn-foot (time.turn-time + button.turn-action aria-label Copy prompt). Defaut CONSTATE et non corrige : le texte du tour contient aussi le paquet d injections du serveur (« Instruction injections · 1 source(s) », « Context injections · 5 section(s) », « Guards fired · 3 tir(s) » + leurs listes), donc le bloc affiche plus que ce que l utilisateur a ecrit. Copie et heure deplacees en pied (demande du 2026-11-07) : time en HH:MM depuis ThreadTurn.at (0 = pas d heure inventee), bouton dans le pied et plus dans l en-tete. 2 tests ajoutes (pied : heure + bouton, head sans bouton ; at=0 : aucune heure). Mesure page reelle : 3 blocs user, 3 avec pied, 3 avec heure (05:59 / 06:07 / 06:21, datetime ISO), buttonInFoot=true, buttonInHead=false, footBelowText=true. typecheck exit 0, vitest --root . exit 0 (24 fichiers / 233 tests).
- 2026-11-07 — fil : le bloc utilisateur **n affiche plus les injections du harnais**, et son pied est colle a droite. Cause mesuree sur GET /session/{id}/message : le message utilisateur porte 4 parts texte, dont 3 fabriquees par le serveur et marquees `synthetic: true` + `ignored: true` (Instruction injections, Context injections, Guards fired). `domain/stream.ts` ne transportait pas ces deux champs, donc le filtre etait impossible en aval ; `TextPart` les connait maintenant, `toPart` les lit, et `threadTurns` exclut ces parts du prompt affiche. Pied : `justify-content: flex-end` -> heure et copie ferment le message dans l axe de sa marge droite. Mesure page reelle sur le dernier tour utilisateur : `containsInjections=false`, `mentionsGuard=false`, `footRightGap=0`, `rightAligned=true`, heure 06:21, bouton dans le pied. typecheck exit 0, vitest --root . exit 0 (24 fichiers / 233 tests).
- 2026-11-07 — fil : bloc utilisateur **plus clair, bordé, ombré**. Fond de `--wash-3` (4 %) a `--wash-5` (7 %) : le bloc se detache du fil sans devenir un panneau. Bordure `1px solid var(--line-2)` et ombre `0 var(--space-1) var(--space-4) var(--shadow-1)`, offsets et flou en jetons d espace comme partout ailleurs dans le projet. Mesure page reelle : background rgba(255,255,255,0.07), border 1px solid rgba(255,255,255,0.12), boxShadow rgba(0,0,0,0.4) 0px 2px 12px, rayon 8 px, bloc 937x156. Piege constate : la page affichait encore l ancien CSS (le serveur dev avait redemarre depuis le dernier rechargement, donc plus de HMR) - le fichier et le CSS servi contenaient bien les regles, seule la page etait perimee ; rechargement puis remesure. typecheck exit 0, vitest --root . exit 0 (24 fichiers / 233 tests).
- 2026-11-07 — fil : bloc utilisateur **borne en largeur et cale a droite**. Jeton dedie `--turn-user-w: 620px` dans le `:root` de thread.css (valeur precise et fixe, independante du reglage de colonne du fil), applique par `width: fit-content; max-width: var(--turn-user-w); margin-left: auto` sur `.turn.is-user .turn-text`. Un prompt court garde sa taille naturelle, un prompt long plafonne : la forme reste reconnaissable dans un fil tres large. Mesure page reelle (tour de 979 px) : jeton 620px, largeurs 565 / 620 / 620, `maxWidth=620px`, `rightGapToTurn=0` sur les trois echantillons, `leftGapToTurn` 414 / 359 / 359. typecheck exit 0, vitest --root . exit 0 (24 fichiers / 233 tests).
- 2026-11-07 — fil : **etiquettes de role retirees** ("You" / "Assistant"). Demande utilisateur : le bloc se reconnait par sa forme (fond, bordure, ombre, alignement a droite) et son pied (heure, copie), pas par un mot. Retires : `span.turn-role` dans Turn.tsx et TurnUser.tsx, jetons `you`/`assistant` de `ThreadCopy` (type + valeurs), regles `.turn-role` et `.turn.is-user .turn-role` de thread.css, assertions correspondantes dans model.test.ts et thread-ui.test.tsx. L'en-tete du tour assistant ne subsiste que pendant le flux (`<Show when={streaming}>` autour de `header.turn-head`), l'indicateur `turn-live` n'ayant pas de texte. Mesure page reelle : `turnRoleNodes=0`, aucun `.turn-head` au repos, 9 tours rendus, premier tour intact. typecheck exit 0, vitest --root . exit 0 (24 fichiers / 233 tests).
- 2026-11-07 — fil : **identite des sorties d outils implementee**. Les fiches `docs/web-ui/IDENTITE-SORTIES-OUTILS.md` et `sorties/*.md` deviennent du rendu. Nouveau module pur `screens/thread/step-identity.ts` : `toolFamily` (famille d icone, nom exact prioritaire sur le prefixe — `tasks` tombait dans `task` a cause de `includes`), `toolVerb` (verbe au present), `stepObject` (titre du serveur, sinon entree, sinon nom), `stepFailure` (premiere ligne d echec, bornee a 120 car), `stepOutput` (une execution en cours n a pas de sortie ; une sortie vide se dit « runs nothing »). `StepLine` rend desormais `[signe] [icone] [verbe] [objet] [echec en ligne] [etat] [duree]` et le nom technique de l outil passe dans l etiquette du bloc d entree (`Input · bash`) : il sert au diagnostic sans disputer la place du sens. `toolIcon` retire de `model.ts` (remplace par `toolFamily`). Quatre familles qui tombaient dans `puzzle` ont maintenant une icone : `mcp`→grid, `compact`→archive, `environment`→image, `session-info`→sliders. Mesures page reelle (session reelle, 33 etapes) : 33 `details.step`, verbes `runs` 24 / `writes` 4 / `edits` 3 / `searches` 1 / `reads` 1, `waiting` aucun, `.step-tool` inexistant, etiquettes `Input · bash` / `Input · grep` / `Input · read`, deux glyphes distincts (terminal et recherche), `maxOverflow=0` sur les 33 entetes, hauteur de ligne 40 px, aucun scroll horizontal. Tests : `step-identity.test.ts` 16 cas ; `thread-ui.test.tsx` +2 (echec en ligne sans deplier, sortie vide dite). typecheck exit 0, vitest --root . exit 0 (25 fichiers / 251 tests).
- 2026-11-07 — fil : **points d'etat retires** des appels d'outil. Demande utilisateur : « eleve les points ou step mark » puis « non supprime ». Le `span.step-mark` est supprime de `parts/StepLine.tsx` et tout le bloc CSS correspondant de `thread-steps.css` (regle de base, anneau `running`, `@keyframes step-spin`, variantes `is-executed` et `is-failed`, soit 210 -> 167 lignes). L'etat reste dit par le **mot** a droite de la ligne (`done`, `failed`) et par le ton du bloc de sortie, donc aucune information ne disparait : le signe etait redondant avec `.step-state`. Mesure page reelle (41 etapes) : `stepMarkNodes=0`, `headsWithMark=0`, premier enfant de `.step-head` = `svg` (l'icone de famille), hauteur de ligne 40 px, `maxOverflow=0`, etats `done` 40 / `failed` 1. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 251 tests).
- 2026-11-07 — fil : **metrique primaire par domaine** (suite du referentiel des sorties d outils). Nouveau `domain/step-meta.ts` : les compteurs de `state.metadata` etaient jetes par la projection, donc chaque domaine ne pouvait se rendre que comme du texte. Champs retenus apres mesure sur session reelle : `bash.exit/bytes/truncated/outputPath`, `glob.count`, `write.exists/filepath`, `inspect_batch.actions/failed/empty/rounds/capped`, `question.answers`. **Ecarte** : `read.loaded` est un tableau et `read.preview` le debut du contenu — ce ne sont pas des compteurs, les lire comme tels aurait affiche `0` ou un objet. `StepPart.meta` porte ces champs ; `stepMetric` (step-identity.ts) en tire une ligne par domaine : `100 files`, `created`/`overwritten`, `4 actions · 2 failed · 1 empty`, `exit 2`, `1 answer`, `truncated`. Un `bash` dont le code est 0 n affiche rien (le mot d etat le dit deja) ; un domaine sans compteur verifiable n affiche rien non plus. Rendu : `.step-metric` entre l objet et l etat, teinte `--text-2`, chiffres tabulaires. Mesure page reelle (session 41 etapes) : 18 portent une metrique, 6 formes distinctes (`created` 8, `exit 1` 5, `overwritten` 2, `100 files · truncated`, `8 actions`, `4 actions`), `maxOverflow=0`, style rgb(173,178,184) 12px tabular-nums. Tests : +9 cas dans `step-identity.test.ts` (dont read sans metrique et bash exit 0 muet) et +2 jsdom (metrique au repos sans deplier, domaine sans compteur sans bloc vide). typecheck exit 0, vitest --root . exit 0 (25 fichiers / 260 tests).
- 2026-11-07 — fil : **le raisonnement devient un repere d execution**. Demande utilisateur : « le bloc de reflexion marque le debut de chaque appel d outil il doit donc etre visible, afficher son etat, etre mesurable dans le temps, une icone propre ». Mesure prealable : le serveur borne chaque part `reasoning` (`part.time = {start, end}`, 41 parts dans une session reelle) mais `ReasoningPart` ne transportait pas ces bornes et `thread.ts` agregeait tout en une chaine — d ou un simple « Reasoning · N characters ». Chaine recousue : `stream.ts` lit `part.time` ; `thread.ts` calcule `reasoningMs` (somme des blocs, `now` fermant un bloc ouvert) et `reasoningStreaming` ; `IconName` gagne `brain` (lucide `brain-circuit`, `brain` n etant pas expose en ESM — verifie) ; `model.ts` porte `reasoningLabel/Thinking/Thought/Size` ; nouveau `parts/ReasoningLine.tsx` (icone, libelle, etat `thinking|thought`, duree, taille, texte replie) ; `Turn.tsx` delegue. Styles : **aucune regle `.turn-reasoning` n existait** (`rg -n reasoning *.css` ne rendait rien) — 11 regles ecrites. Defaut reel corrige au passage : `threadTurns` ecartait tout message sans texte ni etape, donc un tour ne contenant que du raisonnement **disparaissait du fil** ; la garde tient compte de `reasoning`. Mesure page reelle : 6 lignes, 6 avec icone, 6 avec etat, 6 avec duree (`23s`, `0.6s`, `22s`, `42s`, `28s`, `1m 25s`), taille `10367 characters`, hauteur 40 px, `flex` gap 8 px, `maxOverflow=0`. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 263 tests).
- 2026-11-07 — fil : **bordure retiree du bloc de prompt, texte en blanc pur**. Demande utilisateur : « enleve l effet de bordure du bloc, un texte completement blanc ». Cible tranchee par mesure, pas par supposition : sur la page reelle, seul `.turn.is-user .turn-text` portait a la fois `border 1px solid rgba(255,255,255,0.12)` et un texte non blanc pur (`rgb(249,250,251)`) ; le bloc de raisonnement mesure `0px none`. Retire : la declaration `border` du bloc (l ombre `--shadow-1` est conservee : « l effet de bordure » ne dit pas l ombre, et elle avait ete demandee explicitement). Ajoute : jeton `--text-white: #ffffff` dans le `:root` de `thread.css`, applique par `color: var(--text-white)` — `--text-1` vaut #f9fafb et sert partout ailleurs, il ne devait pas bouger. Mesure page reelle apres redemarrage et rechargement sans cache : 2 blocs, `border 0px none`, `anyUserBorder=false`, texte `rgb(255,255,255)`, ombre `rgba(0,0,0,0.4) 0px 2px 12px`, fond `rgba(255,255,255,0.07)` inchange, rayon 8 px, largeur 620 px ; texte de l assistant inchange a `rgb(249,250,251)`. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 263 tests, contrat de styles inclus).
- 2026-11-07 — fil : **raisonnement sans filet gauche, en-tete en texte primaire**. Demande utilisateur : « supprimer l effet de bordure solid gauche et rendre le texte de l en-tete du bloc plus blanc comme un texte primaire ». Origine du trait mesuree, pas supposee : `thread-steps.css:151` portait `.turn-reasoning { border-left: 2px solid var(--line-2); padding-left: var(--space-4); }` — un filet de citation autour d un contenu qui n en est pas un, qui decalait la ligne de 12 px par rapport aux etapes. **Correction d une erreur du tour precedent** : j avais annonce « aucune regle .turn-reasoning n existe » et ajoute un second jeu de regles dans `thread.css` ; le grep etait lance depuis `packages/webui` avec un chemin deja prefixe (chemin double), donc il a rendu 0 resultat a tort. Les deux jeux sont consolides en un seul, dans `thread-steps.css` (thread.css 632 -> 561 lignes, thread-steps.css 177 -> 219) ; doublon supprime, plus aucune `border-left` dans le fichier. En-tete : `color: var(--text-1)` (#f9fafb, le ton du texte primaire) sur `.turn-reasoning-head` et `.turn-reasoning-label`, etat en `--text-2`, duree et taille en `--text-3`. Mesure page reelle (6 blocs) : `borderLeft 0px none`, `paddingLeft 0px`, `anyLeftBorder=false`, head et label `rgb(249,250,251)`, etat `rgb(173,178,184)`, duree/taille `rgb(140,150,151)`, `reasonHeadPaddingLeft=4px = stepHeadPaddingLeft` (alignement identique aux etapes), hauteur 40 px. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 263 tests).
- 2026-11-07 — fil : **bloc de raisonnement, marge haute et icone « + »**. Demande utilisateur : « augmente le margin top du bloc de raisonnement et change l icone par une icone + ». `thread-steps.css` : `.turn-reasoning` gagne `margin-top: var(--space-4)` (12 px, jeton d espace, aucune valeur nue) — le bloc ouvre une sequence d actions, il ne la prolonge pas. `parts/ReasoningLine.tsx` : `Icon name="brain"` -> `name="plus"`. Mesure page reelle (6 blocs) : `marginTop 12px` sur les six, `isPlusGlyph=true` (tracé lucide `M5 12h14` + `M12 5v14`), 6 icones rendues, hauteur de ligne 40 px inchangee, `borderLeft 0px` conserve. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 263 tests).
- 2026-11-07 — fil : **bloc de raisonnement en orange, retrait bas reduit**. Demande utilisateur : « reduit le padding bottom et affiche le bloc en couleur orange ». Jeton dedie `--reasoning-accent: #fab283` dans le `:root` de `thread.css` (orange du theme TUI, lisible sur fond sombre) — c'est une **exception assumee** a l ADR-013 §1 qui reserve l accent chromatique a l erreur ; le jeton isole la decision pour qu elle se defasse en une ligne. `.turn-reasoning { color: var(--reasoning-accent) }`, `color` retire de `.turn-reasoning-head` et `.turn-reasoning-label` pour qu ils heritent. **Defaut mesure puis corrige** : l icone restait grise (`rgb(140,150,151)`) parce que `.ui-icon` porte `color: var(--text-3)` dans `ui/measures.css` (« le pictogramme guide, il ne parle pas ») ; exception locale `.turn-reasoning-head .ui-icon { color: inherit }`, sans toucher au systeme d icones. `.turn-reasoning-body` : `padding` bas `var(--space-3)` (8 px) -> `var(--space-1)` (2 px). Etat et duree gardent `--text-2`/`--text-3` : un etat en orange plein rivaliserait avec le libelle. Mesure page reelle (6 blocs) : `blockColor` et `iconColor` et `iconStroke` = `rgb(250,178,131)`, `allBlocksOrange=true`, `allIconsOrange=true`, `bodyPaddingTop 4px`, `bodyPaddingBottom 2px`, etat `rgb(173,178,184)`, duree `rgb(140,150,151)`. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 263 tests).
- 2026-11-07 — fil : **retrait bas du bloc de raisonnement supprime**. Demande utilisateur : « reduit le padding bottom du bloc de raisonnement ». Mesure prealable pour ne pas reduire au mauvais endroit : le bloc `details.turn-reasoning` a `padding: 0px` et `margin-bottom: 0px` (hauteur 40 px = l en-tete seul), le parent `.turn` a `gap: 4px` ; le **seul** `padding-bottom` existant etait celui du corps deplie, a `var(--space-1)` (2 px). Il passe a `0` : `padding: var(--space-2) var(--space-3) 0`. Mesure page reelle (6 blocs) : `bodyPaddingBottom 0px` sur les six (`allBodiesZeroBottom=true`), `blockPaddingBottom 0px`, `bodyPaddingTop 4px` et `bodyPaddingRight 8px` conserves. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 263 tests).
- 2026-11-07 — fil : **espace sous le bloc de raisonnement reduit via son margin bottom**. Demande utilisateur corrigee : « je me suis trompe, je voulais dire le margin bottom » (la demande precedente portait sur le padding). Mesure prealable, qui a evite d agir au mauvais endroit : le bloc est le **dernier enfant** de son article (`.turn`), `margin-bottom: 0px`, `padding-bottom: 0px`, `spaceInsideTurnBelowBlock: 0` — l espace sous lui n etait donc ni une marge ni un padding, mais le `row-gap` du conteneur des tours (`.thread-body`, 16 px). `.turn-reasoning` gagne `margin-bottom: calc(-1 * var(--space-3))` : l espace sous le bloc passe a 8 px **pour ce bloc seulement**, le `row-gap` des autres tours restant a 16 px. `margin-top: 12px` et `color: var(--reasoning-accent)` conserves. Defaut corrige au passage : l edition avait laisse un fragment de commentaire orphelin dans la regle (aurait invalide la declaration `color` suivante). Mesure page reelle (6 blocs) : `blockMarginBottom -8px`, `spaceToNextTurn 8` (etait 16), `bodyRowGap 16px` inchange, `blockMarginTop 12px`, `color rgb(250,178,131)`. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 263 tests).
- 2026-11-07 — fil : **durees affichees en millisecondes sous la seconde**. Demande utilisateur : « les durees affichees par les sorties d outils peuvent etre en milliseconde donc fait en sorte que l affichage le supporte et n affiche pas juste 0.0 s ». Defaut mesure dans `domain/thread.ts#formatDuration` : `if (seconds < 1) return (Math.round(seconds*10)/10).toFixed(1)+"s"` — tout ce qui est sous 50 ms s affichait `0.0s`, et la quasi-totalite des `done` d une session reelle tombaient dans ce cas (capture du 2026-11-07 : `done 0.0s` sur presque chaque ligne). Nouveau format : `ms < 1000` -> `${Math.round(ms)}ms`, puis `s`, puis `m ss` ; la bascule se fait exactement a 1000 ms (`formatDuration(999)` = `999ms`, `formatDuration(1000)` = `1s`). Tests : `thread.test.ts` couvre 0/40/400/999/1000/12000/64000 ; `thread-ui.test.tsx` passe de `0.6s` a `600ms`. Mesure page reelle (47 durees : 41 etapes + 6 raisonnements) : `zeroDecimalCount=0`, 35 en `ms` (`42ms`, `23ms`, `15ms`, `13ms`, `12ms`…), 12 en `s` (`8s`, `3s`, `10m 00s`, `2m 59s`), plus frequent `13ms` x5. Observation hors perimetre, non traitee : une duree affiche `917m 05s` (environ 15 h) — les bornes de cette etape viennent du serveur, pas du format. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 263 tests).
- 2026-11-07 — fil : **bords extensibles invisibles au repos, lueur au survol**. Demande utilisateur : « rend les invisible par defaut et visible avec la lueur au hover ». Avant : `.thread-resize::before` (halo 4 px, blur 3 px) a `opacity: 0.4` et `::after` (trait 1 px) a `opacity: 0.5` au repos — la lueur se voyait donc en permanence, et seul `:focus-visible` la faisait varier. Apres : les deux couches passent a `opacity: 0` au repos, et deux regles `:hover` les montrent (`0.7` pour le halo, `0.85` pour le trait) ; `:focus-visible` conserve son fond `--text-3` plus clair, sans quoi un utilisateur au clavier n aurait plus de repere. Pas de transition : le fil n anime rien (ADR-013), et la bascule ne joue que sur `opacity`, donc aucun reflow — c est la difference avec le surlignage au survol abandonne le 2026-11-06, qui changeait la geometrie et faisait clignoter le fil. Mesure page reelle : 2 poignees, `restBeforeOpacity=0`, `restAfterOpacity=0`, `allInvisibleAtRest=true`, largeurs conservees (4 px et 1 px), `cursor=col-resize`, et les deux regles `:hover` presentes dans les feuilles chargees (`.thread-resize:hover::before { opacity: 0.7 }`, `.thread-resize:hover::after { opacity: 0.85 }`). typecheck exit 0, vitest --root . exit 0 (25 fichiers / 263 tests).
- 2026-11-07 — fil : **inspect_batch s affiche « Explorer »**. Demande utilisateur : « pour la sortie d outil inspect-batch, remplace ça par Explorer ». `step-identity.ts` : `inspect_batch` passe de `inspects` a `Explorer` dans la table des verbes. Le mot est en francais alors que le reste de la table est en anglais — choix assume de l utilisateur, trace en commentaire pour qu il ne soit pas « corrige » plus tard par coherence. Mesure page reelle (41 etapes) : `Explorer` x2 (les deux `inspect_batch` de la session), `hasOldInspects=false`, metriques conservees (`8 actions`, `4 actions`), autres verbes inchanges (`runs` 25, `writes` 10, `reads` 2, `finds` 1, `asks` 1). Test dedie ajoute dans `step-identity.test.ts`. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 264 tests).
- 2026-11-07 — fil : **`inspect_batch:` retire de la ligne**. Demande utilisateur : « dans l affichage retire le inspect_batch » (capture : `Explorer  inspect_batch: 8 action(s), 0 error(s), 0 empty, 0 skipped`). Cause : `stepObject` reprenait tel quel le titre fourni par le serveur, qui prefixe ses sorties par le nom de l outil. Deux corrections dans `step-identity.ts` : (1) `stripToolPrefix` retire le `nom_outil:` qui ouvre le titre — utile a **tous** les outils, pas seulement a celui-ci ; (2) `NO_OBJECT` exclut `inspect_batch`, dont le titre ne fait que repeter `stepMetric` (`8 action(s), 0 error(s)…` contre `8 actions`) : la ligne n a donc pas d objet. `StepLine.tsx` rend le titre sous `<Show>`, sinon un span vide laisserait un trou de 8 px. Mesure page reelle (41 etapes) : 2 lignes `Explorer`, `hasTitleNode=false` sur les deux, texte complet `Explorer · 8 actions · done · 54ms`, `anyTitleWithToolName=0`, et les 39 autres etapes conservent leur objet (`titleCount=39`). Tests : +2 cas (prefixe retire pour `bash`/`read`, lot sans objet). typecheck exit 0, vitest --root . exit 0 (25 fichiers / 266 tests).
- 2026-11-07 — fil : **espace entre l heure et la copie du bloc de prompt**. Demande utilisateur : « met plus d espace entre l icone de copie et l heure, la regle c est de toujours definir un margin sur chaque element permettant de laisser assez d espace pour rendre le rendu global lisible ». Mesure avant : `.turn-foot` avait `gap: 4px`, l heure `margin-right: 0`, le bouton `margin-left: 0` — distance reelle entre les deux boites : **4 px**, donc colles. Correction : `margin-right: var(--space-2)` sur `.turn-time` et `margin-left: var(--space-2)` sur `.turn-action` (4 px de chaque cote, + le `gap` du parent) => 12 px. La regle est desormais consignee dans `packages/webui/src/screens/AGENTS.md`, section « Espacement — la marge est explicite, jamais implicite » : deux informations differentes cote a cote portent une marge, un groupe homogene utilise `gap`, et livrer impose de mesurer la distance reelle. Mesure page reelle (2 blocs) : `timeMarginRight 4px`, `actionMarginLeft 4px`, `footerGap 4px`, `measuredGap 12` sur les deux, `allAtLeast12=true`. typecheck exit 0, vitest --root . exit 0 (25 fichiers / 266 tests).
- 2026-11-07 — fil : **identite du composant de permission, par domaine**. Demande utilisateur : « composant de permission … pour chaque sortie d outil definis l identite selon le domaine [6 rubriques] puis implemente ». Cible tranchee : le titre nomme le composant de permission, le corps reprend le gabarit des sorties d outils ; les deux se concilient en lisant « pour chaque **domaine de permission** ». Domaines **mesures** dans `packages/opencode/src` : `bash`, `read`, `edit` (partage par write/edit/apply_patch), `task`, `todowrite`, `external_directory`, `doom_loop`, `question`, `plan_enter`, `plan_exit`, `workflow_tool_approval`, joker `*`. Defaut corrige : la carte affichait `request.permission` en guise de question, c est-a-dire `bash` ou `edit` — le nom technique tenait lieu de question, et l utilisateur devait le traduire pour decider. Nouveau module pur `permission-identity.ts` : `permissionIcon` (famille lucide), `permissionLabel` (question en clair : « Run a command », « Edit a file », « Reach outside the workspace »), `permissionScope(domain, count)` (unite propre au domaine : `3 commands`, `2 paths`, `2 directories`, et `no scope given` quand zero motif — « 0 paths » se lirait comme un refus). Inconnu = `shield` + « Permission required », jamais une carte vide. `PermissionCard` : icone de famille dans l en-tete, libelle clair en question, nom technique conserve dans `data-permission` pour le diagnostic, `permissionPatterns` retire de `model.ts` (devenu mort). CSS `thread-controls.css` : l en-tete passe de `space-between`/`baseline` a `flex-start`/`center` avec `gap: var(--space-3)` — trois enfants en `space-between` se repartissaient au lieu de garder l icone collee a son libelle ; la portee part a droite par `margin-left: auto` (regle d espacement explicite de `screens/AGENTS.md`). Tests : +10 cas `permission-identity.test.ts` (libelles, casse, inconnu, joker, icones, unites, pluriel irregulier, zero motif) et `thread-ui.test.tsx` mis a jour (« Run a command » + `data-permission="bash"`). typecheck exit 0, vitest --root . exit 0 (26 fichiers / 274 tests). reste a mesurer : le rendu d une carte reelle sur la page → provoquer une demande de permission (outil `bash` sur un agent restreint) et relever `document.querySelector(".control-permission")?.dataset.permission` ; la session ouverte n en contient aucune (`cards: 0`).
- 2026-11-07 — fil : **interlignes des sorties d outil uniformises et nuls**. Demande utilisateur : « les interlignes doivent etre les memes et nulles car pas besoin d espacer chaque ligne sauf exception pour le bloc de thinking qui doit rester comme tel ». Mesure avant : 1769 lignes d execution, ecarts de **2 px a 446 px** — trois sources seulement : `.turn-steps { gap: var(--space-1) }` (2 px), `.turn { gap: var(--space-2) }` (4 px) et `.thread-body { gap: var(--space-5) }` (16 px entre tours), plus les marges du raisonnement posees aux tours precedents (`margin-top: 12px`, `margin-bottom: -8px`). Les valeurs a 182/207/231 px venaient des blocs de texte intercalaires. Correction : `.turn-steps { gap: 0 }`, `.turn { gap: 0 }`, `.thread-body { gap: 0 }`, `.turn-reasoning { margin-bottom: 0 }` (l artifice negatif est retire), et `.turn-text { margin: var(--space-5) 0 }` — le texte porte desormais son propre espacement, une ligne d execution n en porte aucun. C est l application de la regle d espacement explicite consignee dans `screens/AGENTS.md`. Exception conservee : `.turn-reasoning { margin-top: var(--space-4) }` (12 px), le bloc de raisonnement ouvert un paragraphe et non une ligne. Mesure page reelle (2246 lignes) : `bodyGap 0px`, `stepsGap 0px`, valeurs distinctes entre lignes d execution = **[0, 12] seulement** — `step→step 0px` x539, `reasoning→step 0px` x395, `step→reasoning 12px` x362. typecheck exit 0, vitest --root . exit 0 (26 fichiers / 274 tests).
- 2026-11-07 — navigation : **le clic sur une session met enfin a jour le fil**. Demande utilisateur : « le clic sur une session dans la sidebar principale doit mettre a jour la session affichee dans le thread ». Le cablage de surface etait deja correct (`app.tsx` : `onSelectSession={(id) => go({name:"thread", sessionId:id})}`, `go` ecrit `location.hash`, `hashchange` relit la route) — la rupture etait **au montage** : `<Thread sessionId={activeSessionId() as string} … />` vivait dans un `<Show>` **non-keyed**. En Solid, un `Show` non-keyed ne re-rend pas ses enfants quand la valeur passe de vraie a vraie : `Thread` etait monte une fois et gardait `createSignal(chatState(props.sessionId))`, `subscribeChat(props.sessionId)` et `listStreamMessages(props.sessionId)` sur la premiere session. Correction : `<Show when={activeSessionId()} keyed>` avec une fonction enfant, ce qui demonte et remonte `Thread` a chaque identifiant et rejoue ses trois initialisations (le transtypage `as string` disparait). **A/B mesure sur la page reelle**, meme protocole : sans `keyed`, hash change mais `contentChanged=false` (8 → 8 tours, meme texte) ; avec `keyed`, `contentChanged=true` (25 → 4 tours, texte different) et `landed=true` dans les deux cas. Deux mesures intermediaires negatives etaient dues au mauvais element cible : le cliquable est `button.ui-row-main[data-row-key^="s:"]`, pas le `div.ui-row` parent. typecheck exit 0, vitest --root . exit 0 (26 fichiers / 274 tests).
- 2026-11-07 — fil : **plus d etat vide transitoire au changement de session**. Demande utilisateur : « apres le clic il y a d abord une page d etat empty de session qui s affiche puis ensuite la session mais elle se reactualise une ou deux fois supplementaire tout seul ». Mesure de la sequence reelle (MutationObserver par echantillonnage a 16 ms) : t=0 ancienne session (4 tours), **t=17 ms `turns=0` + `.thread-empty` affiche**, t=1045 ms la bonne session (48 tours). Cause : `.thread-empty` etait rendu des que `turns().length === 0`, ce qui **confondait** « pas encore charge » et « session vide » — le montage part vide et attend `listStreamMessages` (~1 s). Correction : signal `ready` dans `Thread.tsx`, faux au montage sauf si le cache de session contient deja des messages (`state().order.length > 0`, pour ne pas afficher de chargement quand on revient sur une session vue), passe a vrai dans un `.finally()` — donc un echec ne laisse pas « Loading… » a vie. Rendu : `.thread-note` avec `copy.loadingSession` (« Loading the session… ») pendant le chargement, `.thread-empty` seulement quand `ready()` est vrai. Libelle ajoute a `ThreadCopy`. Mesure apres correction (cache froid, meme protocole) : t=0 ancienne session, **t=37 ms `empty=0`, `loading=1`**, t=823 ms la bonne session (4 tours) ; `sawEmptyState=false`, `sawLoading=true`, une seule apparition du contenu. typecheck exit 0, vitest --root . exit 0 (26 fichiers / 274 tests).
- 2026-11-07 — fil : **clignotement au changement de session supprime** (2e passe). Demande utilisateur : « apres le changement de session le contenu du thread clignotte toujours, la correction n est pas complete ». La 1re correction (`Show keyed` dans `app.tsx`) reglait bien la session figee mais **au prix d un demontage** : le contenu etait detruit avant d etre reconstruit, le fil retombait a zero tour pendant le chargement. Deux causes cumulees, mesurees : (1) `keyed` demonte `Thread`, donc `turns` repasse par 0 ; (2) meme sans demontage, `setState(chatState(id))` ecrasait l etat avec un cache **vide** pour une session froide — le fil se vidait pendant tout l aller-retour reseau (`turns: 48 → 0 → 4`). Correction : `keyed` retire ; `Thread` devient **reactif a `props.sessionId`** via `createEffect(on(...))` — il reabonne et recharge sans demonter, et **garde le contenu precedent** quand le cache est vide (`if (cached.order.length > 0) setState(cached)` sinon on ne touche pas a l etat). Le signal `ready` reste, et `.thread-note` (chargement) ne remplace plus le contenu : il s affiche au-dessus. Le suivi de session (abonnement, historique, controles en attente) est extrait dans `screens/thread/session.ts#trackSession` — `Thread.tsx` depassait le plafond de 250 lignes apres l ajout (258 mesurees par `structure.test.ts`), et un abonnement n est pas un rendu ; 241 lignes apres extraction. Mesure page reelle, fil PLEIN avant le clic, echantillonnage a `requestAnimationFrame` : `turnSequence [48, 4]`, `dippedToZero=false`, `sawEmptyState=false`, transition en 35 ms. typecheck exit 0, vitest --root . exit 0 (26 fichiers / 274 tests).
- 2026-11-07 — fil : **clignotement resolu, cause racine mesuree** (3e passe). Indice fourni par l utilisateur (console) : « ProjectBlock.tsx:146 computations created outside a createRoot or render will never be disposed ». Cet avertissement designe une fuite de reactivite dans le rail — reelle, mais **sans lien** avec le re-rendu du fil (l autre message console, `runtime.lastError`, est du bruit d extension). La vraie cause a ete trouvee en observant les mutations du DOM (`MutationObserver` sur `.thread-body`), et elle etait double : (1) `subscribeChat` **notifie immediatement** a l abonnement (`live.ts:72`) — pour une session froide il poussait un etat **vide** qui ecrasait le contenu affiche, d ou `turns: 8 → 0` mesure a 8 ms ; (2) `<For each={turns()}>` recree un composant des que la **reference** d un element change, et `threadTurns` en produit de nouvelles a chaque evenement du flux — mesure : 4 tours detruits et recrees 4 fois de suite a contenu identique. Corrections : garde dans `onState` (un etat vide entrant ne remplace pas un contenu non vide avant hydratation) ; `turns` devient un `createMemo` avec `equals: turnsEqual` (nouveau comparateur exact dans `domain/thread.ts`, compare tour par tour et pas par pas, `meta` par valeurs puisque `stepMeta` reconstruit un objet). Mesure page reelle apres correction (fil plein, clic, `MutationObserver`, echantillon 4 s) : `mutationBatches 5 → 3`, `sawZero false` (plus aucune frame a zero tour), recreations a l identique du contenu `4 → 0`, transition `8 → 4` directe. Les deux mutations restantes (`added:1/removed:1`) sont la ligne « Loading the session… » qui apparait puis disparait — comportement voulu. typecheck exit 0, vitest --root . exit 0 (26 fichiers / 274 tests).
- 2026-11-07 — compositeur : **l agent et le modele affichent leur nom reel**, plus « Default agent » / « Server default ». Demande utilisateur (capture des deux pastilles). Trois causes mesurees, dont une au transport : (1) `transport/agents.ts#narrow` declarait `model` dans `AgentSummary` mais **ne le recopiait pas** — le client ne l a jamais eu, donc tout repli sur le modele de l agent tombait a l eau ; corrige par `model: parseModel(value.model)` (import depuis `./config`) ; (2) `AgentPicker` affichait `props.agent ?? "Default agent"` sans jamais resoudre l agent applique par le serveur ; (3) le fil monte `<Composer>` sans `defaultModel`, donc la pastille modele n avait aucune valeur de repli. Nouveau module pur `ui/composer/defaults.ts` : `defaultAgent` (celui dont la description commence par « Default », sinon premier `primary`, sinon premier `all`), `defaultAgentName`, `defaultAgentModel` — une seule definition partagee par les deux pastilles, sinon deux calculs finiraient par designer deux agents differents. `Composer` : repli `props.defaultModel ?? defaultAgentModel(props.agents)`. Mesure page reelle : pastilles `build` et `DeepSeek V4.1 Flash`, `stillDefaultAgent=false`, `stillServerDefault=false`, `allReal=true`. Le libelle « Default agent » ne subsiste que si la liste des agents n est pas encore chargee. Tests : +8 cas (`defaults.test.ts`, fixtures reprenant la forme mesuree sur `GET /agent`). typecheck exit 0, vitest --root . exit 0 (27 fichiers / 282 tests).
- 2026-11-07 — rendu Markdown : **tableaux ajoutes, blocs de code extractes**. Demande utilisateur : « ajoute au rendu markdown la gestion des tableaux et bloc de code ». Mesure prealable : les blocs de code etaient **deja** geres (parseur `FENCE` -> `kind: "code"`, rendu `<pre class="md-pre" data-lang>`, styles `.md-pre`) ; seul le **tableau** manquait (aucun `kind: "table"`, aucun `.md-table`). Ajouts : `domain/markdown-table.ts` (`parseTable(lines, index, inline)` -> `TableBlock` avec `align`), `domain/markdown-code.ts` (`readCodeBlock`, `FENCE` deplace), `Block` gagne `TableBlock`, branchement dans la boucle **avant** le paragraphe (sinon un `a | b` en prose serait lu comme des cellules), rendu `<table class="md-table">` avec `thead`/`tbody`/`th`/`td` et alignement par cellule, styles `.md-table` (filets horizontaux seulement, pas de rayure : un fil contient beaucoup de tableaux, un fond alterne ferait un damier). Deux contraintes du depot ont force la forme : `domain/markdown.ts` etait a 247 lignes pour un plafond de 250, donc tableau **et** blocs de code sont partis dans leurs modules (markdown.ts 244 lignes apres) ; `FENCE` etait declare localement **et** importe -> conflit `TS2440` mesure et corrige (declaration locale supprimee, une seule source de verite). Un tableau exige sa ligne de separation : sans elle, « Utilise `a | b` pour dire ou logique » devenait un tableau de deux cellules. Mesure page reelle : **7 `table.md-table`** rendus, en-tetes `["#","MediaFire","MEGA"]`, premiere ligne `["1","direct-link.net/...","link-center.net/..."]`, `border-collapse: collapse` applique, et `anyPWithPipe=false` (aucun tableau reste du texte). `mdPres=0` sur cette session : elle ne contient aucun bloc de code — le rendu `pre.md-pre[data-lang]` est couvert par 6 tests DOM. Tests : +13 (parseur tableau 7 cas, parseur code 6 cas) et +6 jsdom (`ui/Markdown.test.tsx` : table reelle, alignement par cellule, prose a pipe preservee, `data-lang`, indentation conservee). typecheck exit 0, vitest --root . exit 0 (30 fichiers / 301 tests).
- 2026-11-07 — fil : **composant Todo au-dessus du compositeur**. Demande utilisateur : « voir la ligne du Todo en cours en une ligne, voir toute la liste en depliant, juste au-dessus du champ de saisie, une liste avec checkbox ». Mesure prealable : `ChatState` ne transporte **pas** les todos ; le serveur expose `GET /session/:id/todo` (`session/todo.ts:20-27`, schema `{content, status, priority}`), `/session` etant deja dans `API_PREFIXES`. Ajouts : `transport/todos.ts` (`listTodos`, `narrow` tolerant — un statut ou une priorite inconnus retombent sur la valeur neutre plutot que de faire disparaitre la ligne, car il n y a pas d identifiant de tache et la cle d affichage est la position) ; `domain/todo.ts` (`currentTodo`, `todoProgress`, `isDone`) ; `parts/TodoStrip.tsx` (`<details class="todo-strip">`, replie = tache courante + `n/total`, deplie = liste avec `input[type=checkbox]`) ; monte dans `Thread.tsx` avant le `Composer` ; styles `.todo-*` dans `thread.css` (fait = rature et ton sourd, `cancelled` = italique sans rature). Decisions : `currentTodo` prend `in_progress`, sinon la premiere `pending`, sinon la **derniere `completed`** — sur une liste finie, montrer « rien » cacherait que le travail est termine ; `cancelled` n est jamais choisie et n est jamais cochee. Les cases sont `disabled` : elles montrent l etat, l utilisateur ne coche pas le travail de l agent et la route est en lecture seule. Le bloc disparait quand la session n a aucune tache (un cadre vide au-dessus du champ de saisie occuperait la place la plus regardee pour ne rien dire). Mesure page reelle (session `ses_f62ea695…`, 4 todos) : `found=true`, `aboveComposer=true` avec 73 px d ecart sous le bloc, ligne repliee `[CLOSURE] Consolider les preuves et clore l objectif`, compteur `4/4`, deplie = 4 `.todo-item` et 4 `input.todo-check`, toutes `disabled`, 4 cochees (4 `completed`). Tests : +9 cas (`domain/todo.test.ts` : priorite de selection, liste entierement finie, `cancelled` jamais choisie, comptage, `isDone`). typecheck exit 0, vitest --root . exit 0 (31 fichiers / 310 tests).
- 2026-11-07 — Todo dans le fil : **bordures, largeur du compositeur, et padding explicite suffisant**. Demandes utilisateur : « des bordures et la meme taille que le composant de saisie », puis « la valeur du padding est trop petite », et la regle generale « il faut toujours definir le padding, ça doit etre une regle a ne pas violer ». Mesure avant : `.todo-strip` faisait **355 px** de large a `left 923`, sans bordure, rayon 8 px, contre **720 px** a `left 740`, `1px solid`, rayon 16 px pour `.start-box`. Correction : `.todo-strip` reprend **les contraintes du compositeur** au lieu de valeurs recopiees — `width: min(var(--start-w), 100%)`, `margin: 0 auto var(--space-2)`, `border: 1px solid var(--line-2)`, `border-radius: var(--radius-hero)` (jetons deja dans `:root`, donc aucune divergence possible si l un change). Padding : d abord declare a `0` (application de la regle) — trop petit a l usage, le contenu touchait la bordure ; passe a `var(--space-3)` (8 px, la valeur du compositeur), avec `.todo-head` et `.todo-list` ramenes a `0` pour eviter le cumul cadre + enfant. **Regle du padding consignee** : section « Espacement » de `screens/AGENTS.md` (le padding se declare toujours, meme a `0`) et section « Interdits » de `packages/webui/AGENTS.md` (un padding non declare sur un element qui en a un par defaut — `details`, `summary`, `ul`, `li`, `input`, `table`, `th`, `td`, `pre`, `blockquote`, `fieldset` — est un pari sur le moteur). Audit applique a **tout le CSS du paquet** : 3 selecteurs ressortaient, 1 seul vrai manque (`base.css` L39, `pre` sans padding declare, `padding: 0` ajoute), les deux autres etant des faux positifs verifies (`::marker`, et `.md-table th` dont le padding est declare par la regle groupee). Mesure page reelle : `padding 8px`, `border 1px solid`, `radius 16px`, `gapLeft 9` et `gapTop 9` (bordure + padding), `stripWidth 720` = `composerWidth 720`, `stripLeft 740` = `composerLeft 740`, `sameWidth=true`, `sameLeft=true`. typecheck exit 0, vitest --root . exit 0 (31 fichiers / 310 tests).
- 2026-11-07 — Todo dans le fil : **un seul retrait, deux contours arrondis**. Demandes utilisateur : « le padding doit etre de la meme valeur partout », « arrondir les bords de l arriere-plan immediat de la liste », puis « je voulais dire le contour de l entete aussi ». Avant : quatre valeurs de padding dans le meme bloc (cadre 8 px, entete 0, liste 0, item `2px 0`) et un seul fond, celui de la liste, sans rayon sur l entete. Correction : le retrait ne vit plus sur le cadre (`padding: 0`, declare) mais sur les **deux surfaces** qu il contient — `.todo-head` et `.todo-list` portent chacune `padding: var(--space-3)` (8 px), ce qui rend la valeur identique des deux cotes sans cumul ; les sous-elements (`item`, `text`, `check`) declarent `padding: 0` pour ne pas doubler. Les deux surfaces recoivent le meme fond (`--wash-3`) et le meme rayon (`--radius-control`, 8 px) : l entete est une surface au meme titre que la liste, pas un simple libelle. L ecart entre deux items passe du padding a la marge (`.todo-item + .todo-item`), pour garder le padding unique. Mesure page reelle (liste depliee) : entete et liste a `padding 8px`, `radius 8px`, fond `rgba(255,255,255,0.04)` ; cadre `padding 0px`, rayon 16 px ; item `padding 0px` ; `samePadding=true`, `bothRounded=true`, `bothFilled=true`, verdict OK. typecheck exit 0, vitest --root . exit 0 (31 fichiers / 310 tests).
- 2026-11-07 — fil : **goal definition modifiable**, ouvert depuis l en-tete, edite dans une feuille a trois zones. Demande utilisateur : « exposé à partir d un menu sur la même ligne que thread header et éditable dans un modal bien conçu avec header body et footer ». Mesure prealable, et **correction d une analyse fausse de ma part** : j avais conclu « lecture seule » en ne lisant que la branche `title` du handler `update`. En realite `UpdatePayload` porte `goalState: Schema.optional(Schema.NullOr(GoalState))` (`groups/session.ts:47`) et `handlers/session.ts:239-248` appelle `session.setGoalState` — la route `PATCH /session/:id` existe, c est celle de la TUI `/goal-edit` et de l outil `goal-contract`. Aucun changement serveur, aucun rebuild. Ajouts : `domain/goal.ts` (`Goal`, `GoalDraft`, `nextGoal`, `draftFrom`, `canSave`) ; `transport/goal.ts` (`readGoal` via `GET /session/:id`, `writeGoal` via `patchJSON`) ; `parts/GoalSheet.tsx` (feuille `ui/sheet.tsx` : en-tete titre + version, corps formulaire, pied Cancel/Save) ; `parts/GoalControl.tsx` (bouton + ressource + ecriture + relecture apres succes) ; `ThreadHead` recoit `sessionId` et monte le bouton ; `Thread` le passe ; styles `.goal-*`. Decisions : l ecriture envoie un `GoalState` **complet** (le serveur refuse un partiel) avec `status: "edited"`, `source: "user"`, `version` incrementee et `compressed` **efface** — ce resume est derive de `goal`+`dod`, le garder ferait lire a l agent un objectif qui n existe plus ; `canSave` refuse un objectif vide, que le serveur accepterait techniquement ; `Save` desactive pendant l ecriture, relecture apres succes plutot que confiance dans l objet envoye. Defaut corrige en route : j avais ecrit `var(--line-3, var(--line-2))`, jeton inexistant refuse par `styles.contract.test.ts` meme avec repli -> `--text-3`. Mesure page reelle : bouton `[aria-label="Goal"]` present dans `.thread-head` a cote de `Back to sessions` et `Reload messages` ; clic -> `[role="dialog"].ui-sheet` avec `header.ui-sheet-head` (`Goal · v773`), `div.ui-sheet-body` (3 `.goal-input`, 2 `.goal-group`, `+ Add`), `footer.ui-sheet-foot` (`Cancel`, `Save` is-primary actif) ; objectif prerempli avec le goal reel du serveur. typecheck exit 0, vitest --root . exit 0 (32 fichiers / 321 tests, +11 sur le goal).
- 2026-11-20 — **verification navigateur L0 (densite au repos)**, pile neuve : serveur 4096 (`proddb-serve`) + Vite 5180 (`webui-dev`) redemarres, cache vide. `GET /src/shell/access.css` -> **200, 2428 octets** (= taille du fichier sur disque), demande sur un rechargement sans cache : le `<link>` du lot L5b est bien servi par un serveur neuf. Session reelle `ses_e063764ebffelc4xff021OaUp6` : API `GET /session/{id}/message` -> 81 parts dont `tool` **22**, `reasoning` 17, `step-start` 17, `step-finish` 17, `text` 7, `patch` 1. Au repos, DOM : **22 `details.step`** (une ligne par part `tool`), **39 `details`** (22 + 17 raisonnements replies), 2 `article.turn` ; **aucun texte `step-start`/`step-finish` rendu**, **0 noeud badge/compteur/pastille dans le fil** (les 5 `.start-chip*` sont dans le compositeur : `chipsInTurn=0`). Console : 0 erreur JS levee par l application, mais `GET /session/status?directory=C:\Users\jeanl\.config\opencode` -> **400 repete ~1 fois par seconde** et avertissements Solid « computations created outside a createRoot ». Captures `captures/2026-11-20/01-chargement-page.png` (41 747 o), `captures/2026-11-20/02-L0-session-repos-avant.png` (197 030 o), `captures/2026-11-20/03-L0-fil-au-repos-pleine-page.png` (192 512 o), `captures/2026-11-20/04-controles-visibles.png` (335 160 o).
- 2026-11-20 — **verification navigateur L5 (feuille `Access…`)** : feuille ouverte par « Server » puis « Access… » ; dossier affiche `C:\jeanluc\opencode-fork`, **17 lignes** en deux groupes (« Tools with patterns » 12, « Tools with one setting » 5), **trois issues** par ligne avec la valeur courante desactivee. Valeurs lues : Read files 11 patterns, Edit files Allow, Run commands 6 patterns, Reach outside the workspace 12 patterns, Ask the language server Allow, Fetch a web page Allow, Repeat an action Ask, 10 lignes « Not set ». Capture `captures/2026-11-20/05-L5-feuille-acces-initiale.png` (151 374 o). **Defaut bloquant mesure** : deux ecritures reelles (Ask the language server -> Ask, puis Fetch a web page -> Deny) atteignent le disque (`config.json` = `{"permission":{"lsp":"ask","webfetch":"deny"}}`) mais `GET /config` continue de rendre `lsp=allow`, `webfetch=allow` : `PATCH /config` ecrit sans invalider le cache d instance (`packages/opencode/src/config/config.ts:991-998`), donc la relecture de `writePermission` echoue et affiche « writing permission.lsp did not keep lsp — the read-back differs from the expected rules » (idem `webfetch`) ; **« Saved » n apparait jamais** (`wait_for "saved"` expire a 15 s). Apres rechargement complet et reouverture d `Access`, la ligne reste « Allow » : la persistance promise ne se demontre pas par l interface. Etat restaure : `config.json` etait absent avant le test, supprime apres -> fichier absent, `GET /config` rend `lsp=allow, webfetch=allow, edit=allow`, `git status` sans fichier nouveau. Captures `captures/2026-11-20/06-L5-echec-persistance.png` (158 257 o), `captures/2026-11-20/07-L5-apres-rechargement.png` (152 468 o).
- 2026-11-20 — **limite declaree pour L5** : l effectivite (declencher l outil et voir la permission arriver) n a pas ete testee, la valeur n ayant jamais quitte l etat relu ; et aucune ecriture ne peut afficher « Saved » tant que la relecture serveur reste perimee.
- 2026-11-20 — **rejeu navigateur L5 apres `9cc96c381` (cache invalide apres ecriture)** : valeur initiale `lsp=allow` (bouton `Allow` desactive dans `Access…`, `GET /config` rend `allow`) ; ecriture par l UI `Allow` -> `Ask` ; `role="status"` observe = « Ask the language server saved — Ask », aucune `role="alert"` sur la feuille ; fichier ecrit = `opencode.json` a la racine du workspace (`{"$schema":"https://opencode.ai/config.json","permission":{"lsp":"ask"}}`), `config.json` reste absent ; relecture serveur `GET /config?directory=…` rend `lsp=ask` (le cache repond desormais juste) ; rechargement complet + reouverture `Access…` -> `Ask` desactive, `Allow` actif (persiste) ; restauration par l UI `Ask` -> `Allow` (« Ask the language server saved — Allow »), rechargement -> `Allow` desactive ; puis `opencode.json` supprime (absent au depart) -> `Test-Path` faux pour `opencode.json`, `opencode.jsonc` et `config.json`, `GET /config` rend `lsp=allow`, `git status` sans fichier de config (note : `/opencode.json` est gitignore, donc l existence se prouve par `Test-Path`+lecture, pas par `git status`) ; captures `captures/2026-11-20/08-L5-acces-avant-ecriture.png` (93 941 o), `09-L5-acces-saved.png` (96 894 o), `10-L5-acces-apres-rechargement.png` (98 638 o), `11-L5-acces-restaure.png` (96 717 o), `12-L5-acces-restaure-apres-rechargement.png` (93 037 o). Preuve obtenue sur le serveur **source** 4097 (`bun --watch`, redemarre apres l edition du correctif) via Vite 5181 : le 4096 est tenu par le demon qui heberge la session (binaire du 18/11, PID 18460), le redemarrer aurait tue la session en cours — meme code serveur, meme fichier cible. Defaut residuel observe sans rapport avec L5 : `GET /session?directory=C:\Users\jeanl\.config\opencode&roots=true` et `GET /session/status?directory=…` repondent 400 en boucle (reproduit hors navigateur au curl), ce qui remplit la console de la webui.
- 2026-11-21 — **pile** : `webui-dev` redemarre (Vite 7.1.4, pid 23840, « ready in 992 ms »), proxy vers le backend **4096** (`opencodev2` 2.4.72, PID 18460). Le 4097 (devdb) n'a pas ete utilise : il n'a pas d'`auth.json` (aucun fournisseur connecte), donc aucun tour n'y est executable. `GET /` -> 200 (2 494 o) ; `GET /global/health` via le proxy -> `healthy=true version=2.4.72`. Console : **0 erreur applicative** (aucune exception, aucun echec Vite) ; restent les 400 en boucle sur `GET /session/status?directory=C:\Users\jeanl\.config\opencode` et `GET /session?directory=…&roots=true` (defaut preexistant, consigne le 2026-11-20), un 404 `favicon.ico`, et `Unchecked runtime.lastError` emis par l'extension Brave (hors application). Capture `captures/2026-11-21/00-pile-chargee.png` (212 514 o).
- 2026-11-21 — **L1 (AC-10a) verifie au navigateur** : nouvelle session `ses_e032a25efffe4R5gSLG92xqIGO`, 4 `details.step`. Les 4 portent `data-message` / `data-part` / `data-call` (ex. `msg_1fcd5dd84001H6KWtrx9pcyI3N`, `prt_1fcd603800018NZGKUHFDfOsQT`, `call_f8f37bcaed734ff6a1f0e8f1`) ; le texte visible des 4 lignes ne contient **aucun** identifiant (0/4) ; survol d'une ligne -> `.ui-tip` « msg_… · prt_… · call call_… » ; focus clavier (7x `Tab` depuis `body`) -> `activeElement = summary.turn-reasoning-head`, `.ui-tip` visible « msg_… · prt_… ». Captures `06-L1-infobulle.png` (231 394 o), `10-L1-infobulle-clavier.png` (256 241 o).
- 2026-11-21 — **L2 (AC-10b, AC-10c) verifie, un defaut** : au repos sur `Conversation`, `.logs` **non monte** (0 noeud) et corps `display:flex`. Clic `Logs` -> `.logs` monte, 200 lignes `.logs-row`, **plus recent en tete** (06:43:14 -> 06:43:03 -> 06:42:39), etiquettes distinctes `Content` / `Message` / `Session state` / `Streaming text`, et les evenements de la session y sont (`Message | You · msg_…`, `Message | Agent · msg_…`, `Session state | Idle`). La conversation est **masquee** pendant la vue journal (`display:none`). Retour par clic `Conversation` -> `.logs` **demonte**, tours intacts (4 puis 5). **Defaut mesure** : le defilement **est reinitialise** — corps defile jusqu'en bas (`scrollTop` 512, `atBottom=true`), aller `Logs` puis retour `Conversation` -> `scrollTop = 0` (hauteur 1 147 px, fenetre 635 px). Captures `03-L2-logs.png` (190 211 o), `04-L2-logs-pendant-tour.png` (191 326 o), `05-L2-conversation-retour.png` (220 466 o).
- 2026-11-21 — **L6 (AC-1, AC-3, AC-4, AC-12) verifie, deux ecarts de libelle** : au repos, `.step-blocks` = 0, `.step-block` = 0, aucune ligne `step-start` / `step-finish` (0), 4 `details.step` toutes **fermees**, classes d'etape limitees a `step is-executed`, durees affichees (92 ms, 33 ms, 15 ms, 21 ms) et **aucun `0s`** (0 noeud). Clic sur une ligne -> ouverture **sur place** (`openCount=1`), `INPUT · GLOB` et `OUTPUT` visibles, `.step-blocks` = 1 avec `.step-block is-input` / `is-output`, **total d'etapes inchange (4)** donc voisines intactes ; apres un tour supplementaire la ligne est **toujours ouverte** (`openSteps=1`, `INPUT`/`OUTPUT` presents) : le processus ne se replie pas a l'arrivee du resultat. Libelles de raisonnement mesures : `Analysis` x3 et `processed` x3, `processing` = 0, `thinking` = 0, `thought` = 0. **Ecart 1** : le texte visible contient `Reasoning` deux fois — une fois dans la prose de la reponse (nom de fichier `ReasoningLine`), une fois comme **chip du compositeur** (`span.start-chip-label` « Reasoning », 114x36 px, `div.start-picker`, visible) : c'est le reglage « Reasoning effort », pas un libelle d'etape, mais le mot est a l'ecran. **Ecart 2** : une ligne de raisonnement affiche `Analysis` + `processed` dans son en-tete alors qu'une ligne d'outil affiche `done` — deux vocabulaires pour un meme etat. Capture `07-L6-etape-ouverte.png` (211 190 o).
- 2026-11-21 — **L7 (AC-2, AC-5, AC-7) verifie sauf l'en-tete** : trois tours mesures en cours puis au repos. Pendant : `Stop` present, `Send` absent / desactive, indicateur de la ligne active de la session = **1** `.ui-spinner` (glyphe braille anime en JS ; `animation-name` infini = **0**) ; les 2 spinners du premier releve appartenaient a **deux lignes de rail distinctes** (session QA parente + nouvelle), jamais deux fois dans la meme session. Apres : `Stop` absent, `Send` present, `.thread-live-text` = 0, indicateur de la ligne active = 0. **Defaut mesure (3 releves independants)** : le texte `Working…` **n'apparait jamais** dans l'en-tete pendant un tour en cours — `.thread-live-text` = 0 et en-tete = « New session - … / Goal definition / Conversation / Logs » alors que la saisie est deja en `Stop` ; la vue `Logs` recoit pourtant bien `Session state | Working`. Cause lue dans la source : `parts/ThreadHead.tsx:89-91` conditionne le libelle a `props.status === "busy"`, cable sur `state().status` (`Thread.tsx:171`), tandis que l'etat occupe de la saisie vient de `busy()` = `status() !== "idle" || activity.running()` (`activity.ts:20`). Captures `01-L7-busy.png` (101 529 o), `02-L7-idle.png` (296 890 o), `08-L7-busy-etape-ouverte.png` (208 285 o), `09-L7-apres-tour.png` (208 414 o).
- 2026-11-21 — **etat final du parcours** : aucune permission demandee sur les 4 tours (aucun `Deny`), aucune modification de code, de test ni de configuration — `git status --short` n'expose que `docs/web-ui/captures/2026-11-21/` et ce fichier, et `opencode.json` / `opencode.jsonc` / `config.json` sont absents. Session QA `ses_e032a25efffe4R5gSLG92xqIGO` laissee ouverte : 6 tours, 4 etapes, 1 etape depliee.
- 2026-11-21 — **QA-1 (`Working…`) verifie sur `ba74b4f5a`** : pile rechargee (`webui-dev` 5180 redemarre, pid 28684 ; `GET /` 200 / 2 494 o, `GET /global/health` 200 `{"healthy":true,"version":"2.4.72"}`, backend **4096**), session neuve `ses_e0313cbfffferT3pf6kijdycAV`, prompt « List the TypeScript files in this package and read package.json » sans permission demandee. Pendant le tour : `.thread-live-text` = `Working…` (1 occurrence) et en-tete = « New session - 2026-11-21T07:05:00.672Z / Goal definition / Conversation / Logs / Working… », `.turn` = 1. Au repos (`Working…` disparu en 21,9 s d attente) : `.thread-live-text` = 0, en-tete sans le libelle, action = `Send` (desactivee, saisie vide), aucun `Stop`. Le defaut L7 du meme jour (libelle muet, 3 releves) est donc **ferme**. Capture `docs/web-ui/captures/2026-11-21/11-QA1-busy.png` (108 080 o).
- 2026-11-21 — **QA-2 (defilement au retour de `Logs`) verifie** : `.thread-body` porte le defilement (`scrollHeight` 1 183, `clientHeight` 691). Molette -> `scrollTop` **avant = 492** (fond, `atBottom: true`) ; clic `Logs` ; clic `Conversation` -> `scrollTop` **apres = 492**, valeur identique a l unite. Aucun effet de bord : `.turn` 2 -> 2, `details.step` 3 -> 3, en-tete inchange. Captures `12-QA2-logs.png` (204 856 o), `13-QA2-retour.png` (208 220 o).
- 2026-11-21 — **QA-3 (`Reasoning` -> `Analysis`) verifie** : pastille du compositeur = « Analysis effort » (aucun `Reasoning`), bouton `aria-label` identique. Selecteur ouvert (clic) : dialog « Choose an analysis variant », listbox « Analysis variants », options `Default effort` (selectionnee) / `low` / `medium` / `high` / `max`. Balayage DOM : 61 elements `[aria-label]`, **0** contenant `reasoning` ; **0** occurrence de `reasoning` dans `document.body.innerText` (sensible a la casse). Captures `14-QA3-pastille.png` (1 052 o, 100x36), `15-QA3-selecteur.png` (208 467 o).
- 2026-11-21 — **etat final du parcours QA `ba74b4f5a`** : 3 points sur 3 verifies au navigateur, aucun `Deny` (aucune permission demandee), aucune modification de code, de test ni de configuration (`git status --short -- opencode.json opencode.jsonc packages/webui/src` = vide). **Defaut console residuel, hors perimetre et prealable au lot** : `GET /session/status?directory=C:\Users\jeanl\.config\opencode` repond **400** en boucle (~1 toutes les 5 s, ~50 occurrences en 100 s) ; corps lu par `curl` : `{"name":"ConfigInvalidError","data":{"path":"C:\\Users\\jeanl\\.config\\opencode\\opencode.json","issues":[{"path":["mcp","servers"],"message":"Expected { readonly \"type\": \"local\", ... } | { readonly \"type\": \"remote\", ... }, got {...browse...}"},{"path":["mcp","servers","enabled"],"message":"Missing key"}]}}` — configuration **globale hors depot**, non touchee (interdit par la mission). Les autres entrees sont des `Unchecked runtime.lastError` emis par l extension de navigation, source `other`, pas des exceptions applicatives : **0 exception JS non capturee**. Session QA laissee ouverte : 1 tour, 3 etapes, 0 permission.
- 2026-11-21 — **L3 (tiroir de permission) verifie au navigateur, un defaut** : declencheur `read` sur `*.env` (regle `"*.env": "ask"`), sans toucher la config, en demandant la lecture de `C:\jeanluc\doc-gen-workflow\.env` dans une session neuve `ses_e02c3fcb3ffePPX5QUVob12mE5`. Tiroir conforme : `[role="dialog"]` **et** `aria-modal="true"`, titre `Permission required`, pastille `1 path`, phrase d intention exacte **« Read a file: ..\doc-gen-workflow\.env »** (ni `read`, ni JSON d arguments), ligne de chemin `..\doc-gen-workflow\.env`, trois issues libellees **`Allow once`** / **`Always allow`** / **`Reject`** (pas `Deny`). `Echap` ne ferme pas : dialog encore visible 13 ms apres la frappe. Clic hors tiroir intercepte par `<div class="ui-drawer-scrim">` (sous `<div class="app-overlay">`) : clic sur le separateur du fil refuse par l outil, « ui-drawer-scrim ... is on top of it at (558, 410) » ; clic dispatche sur le voile lui-meme = aucun effet, tiroir toujours ouvert. `Reject` -> dialog **detache** (13 ms) et etape du fil « reads C:\jeanluc\doc-gen-workflow\.env — The user rejected permission to use this specific tool call. failed 1m 29s ». **Defaut mesure** : le refus ne protege pas le fichier — l agent relance la meme lecture par un autre outil (`runs` « List .env variable names only », `done 30ms`) et rend les 3 noms de variables ; **aucune valeur affichee** dans le fil, mais la lecture a bien eu lieu malgre `Reject`. Cause coherente avec le blocage deja constate sur `permission.bash` (ecriture de la regle inoperante, mesure anterieure non refaite ici) : la voie de repli n est pas soumise a `ask`. Console : **0 exception applicative** ; restent l extension de navigation (`Unchecked runtime.lastError`, source `other`) et le `400` preexistant de `GET /session/status?directory=...\.config\opencode`. Captures `16-L3-permission.png` (105 461 o), `17-L3-apres-echap-voile.png` (105 503 o), `18-L3-apres-reject.png` (120 282 o).
- 2026-11-21 — **L4 (frontiere de reprise, `Undo`, `Restore`) verifie au navigateur** : pile `webui-dev` 5180 vers backend 4096, `GET /` **200**, `GET /global/health` **200**. Session neuve `ses_e02bca8d6ffejjmFQbZc3VGUh2` (creee 08:40:11). Prompt « Run a command that waits 45 seconds, then lists the files in this folder. » ; pendant le tour la saisie portait `Stop` et la ligne d etape « runs Start-Sleep -Seconds 45; Get-ChildItem -Force | ... » etait en `running`. Clic `Stop` -> frontiere lue a l ecran, texte exact **« Output kept — continue, or undo to this point. »** (une fois en `role=status`, une fois en paragraphe), gestes **`Continue`** et **`Undo`**, sortie partielle conservee (ligne « runs Wait 45s then list folder contents done 16s » et « stopped by the operator ») ; structure du fil inchangee (2 invites, 4 groupes analysis/run, seul le tour en cours a evolue). `Echap` ne ferme pas la frontiere (memes elements presents apres la frappe). Clic `Undo` -> texte exact **« Reverted to this point. »**, `Restore` a la place de `Undo`, marque **`Reverted`** sur les 2 tours (les tours reverses restent donc dans le DOM), **aucune `role=\"alert\"`**, structure inchangee. Clic `Restore` -> etat transitoire (Continue et Restore `disabled`, frontiere encore affichee) puis frontiere et marques `Reverted` **disparues** en moins de 8 s, tous les tours et etapes toujours presents, aucune `role=\"alert\"`, aucun etat d interruption reaffiche (la ligne « stopped by the operator » reste comme trace). **Limite declaree** : `.resume-boundary`, `data-resume`, `.turn` et `.is-reverted` sont des classes et attributs inaccessibles au protocole clic+clavier impose (aucun `evaluate_script`) ; mesures portees par l arbre d accessibilite et l ecran — 2 invites, 4 groupes d etapes, 0 `alert`, marques `Reverted` 0 -> 2 -> 0. Console : aucune exception applicative ; restent les `400` preexistants sur `GET /session/status?directory=C:\Users\jeanl\.config\opencode` et `GET /session?directory=...&roots=true`. Captures `19-L4-frontiere-arret.png` (168 969 o), `20-L4-apres-undo.png` (183 348 o), `21-L4-apres-restore.png` (164 481 o).
- 2026-11-21 — D-0006 : **permission bash relue depuis config.json dans Access…** (correctif 3a88155ff, serveur 4096 en 2.4.74, webui-dev 5180 redemarre). Workspace ouvert : opencode-fork (C:\jeanluc\opencode-fork) ; le fichier lu est C:\jeanluc\opencode-fork\config.json, deja present avec {"permission":{"bash":"allow"}}. Avant toute ecriture, la ligne Run commands affiche la valeur **Allow** (pas un etat vide) et l action Allow est **marquee (disabled)**. Clic Ask -> role=status texte exact **« Run commands saved — Ask »**, fichier relu **{"permission":{"bash":"ask"}}**, **aucune** alerte « writing permission.bash did not keep bash ». Rechargement complet puis Server -> Access… -> Run commands affiche **Ask**, action Ask **marquee (disabled)**. Restauration Allow -> role=status texte exact **« Run commands saved — Allow »**, fichier relu **{"permission":{"bash":"allow"}}**, rechargement complet -> Run commands affiche **Allow**, action Allow **marquee (disabled)**. Aucune autre permission touchee ; ni code ni test modifies. Console : aucune exception applicative ; restent les 400 preexistants sur GET /session/status?directory=C:\Users\jeanl\.config\opencode et le bruit d extension Unchecked runtime.lastError: Could not establish connection. Captures 22-QA-D0006-avant.png (58 599 o), 23-QA-D0006-reload.png (58 418 o), 24-QA-D0006-restaure.png (58 599 o).
- 2026-11-21 — D-0008 : **`runs` passe par le tiroir quand `bash` demande, et `Reject` bloque l'execution** — repertoire `C:\jeanluc\opencode-fork`, HEAD `3c1f72cc0`, Vite 5180 (`webui-dev` redemarre), backend **4096 = binaire `opencodev2.exe serve` 2.4.74 (pid 13340)** : ce processus heberge la session QA elle-meme, il n'a donc **pas** ete redemarre depuis les sources (meme limite que le 2026-11-20). `Server` -> `Access…` : `Run commands` = **`Allow · 5 patterns`** (note « Choosing an action replaces this tool's 5 per-target rules with one setting for the whole tool. », action `Allow` desactivee) ; lecture serveur concordante `GET /config?directory=C:\jeanluc\opencode-fork` -> `bash={"*":"allow","git push*":"ask","git push --force*":"ask","git commit*--amend*":"ask","Remove-Item*-Recurse*":"ask","rm -rf*":"ask"}`, alors que `GET /config` sans dossier rendait au meme moment `bash="ask"` (scalaire) : les deux perimetres divergent, la feuille lit le perimetre dossier et l'affiche correctement. Session neuve `ses_e00e3fbdcffe0BxfdxfyRLCdrA`, prompt « Run `git push --dry-run` in this repository and report the output. ». Tiroir conforme : `[role="dialog"]` + `aria-modal="true"`, titre `Permission required`, phrase d'intention exacte **« Run a command: git push --dry-run 2>&1 and 1 more »** (nomme la commande, ni `bash` ni JSON d'arguments), deux commandes listees (`git push --dry-run 2>&1`, `Write-Output "EXIT=$LASTEXITCODE"`), trois issues `Allow once` / `Always allow` / `Reject`. Clic `Reject` -> tiroir detache ; l'etape du fil affiche « runs git push --dry-run 2>&1; Write-Output "EXIT=$LASTEXITCODE" — The user rejected permission to use this specific tool call. failed 37s », la reponse dit n'avoir aucune sortie a rapporter, `git status --short` et `HEAD` restent identiques : **la commande n'a pas ete executee**. Console : aucune exception applicative (restent le `400` preexistant sur `GET /session/status?directory=…\.config\opencode` et le bruit d'extension `Unchecked runtime.lastError`). Captures `docs/web-ui/captures/2026-11-21/25-QA-D0008-access.png` (59 295 o, feuille `Access…`) et `docs/web-ui/captures/2026-11-21/25-QA-D0008.png` (22 173 o, tiroir avant `Reject`). D-0008 non refutee ; residus : preuve obtenue sur le binaire et non sur les sources au HEAD, et divergence des deux `GET /config`.
- 2026-11-21 — D-0008, **controle sur les sources au HEAD** : le 4096 etant tenu par le processus qui heberge la session QA (`opencodev2.exe`, pid 13340), un serveur **source** a ete demarre a cote (`bun --conditions=browser src/index.ts serve --port 4106`, `OPENCODE_DB` = base de production) et non sur le port 4096. `GET /global/health` -> `{"healthy":true,"version":"local"}`. Lecture `permission.bash` : **4106 (sources)** `GET /config` et `GET /config?directory=C:\jeanluc\opencode-fork` rendent **la meme table** `{"*":"allow","git push*":"ask","git push --force*":"ask","git commit*--amend*":"ask","Remove-Item*-Recurse*":"ask","rm -rf*":"ask"}` (read : 11 motifs) ; **4096 (binaire)** `GET /config` rend `bash="ask"` (scalaire) mais `GET /config?directory=…` rend la table. Cause identifiee, sans cache : chaque route resout un **dossier par defaut different**, et un `config.json` de dossier ecrase la table globale en scalaire ; mesure directe du cas : `C:\jeanluc\config.json` (91 o) = `{"$schema":"…","permission":{"bash":"ask"}}`, donc tout perimetre resolu sur `C:\jeanluc` rend `ask`. Le scalaire observe le 2026-11-21 a 17:01 sur le perimetre `opencode-fork` (pid 26764) ne se reproduit ni sur les sources ni sur le binaire courant : **residu d'instance, non rejoue**. Processus 4106 arrete apres mesure ; aucune config ecrite, aucun code ni test modifie.
- 2026-11-21 - D-0009, **pile** : webui-dev (5180) arrete (pid 1152) puis redemarre pour charger d38fa0fbc ; Vite 7.1.4 « ready in 1006 ms ». GET / -> **200** (2 494 o), GET /global/health via proxy -> **200** {"healthy":true,"version":"2.4.74"} ; backend 4096 = opencodev2.exe pid 13340 (2.4.74). HEAD d38fa0fbc. Onglet unique 1565398769. Capture docs/web-ui/captures/20-QA-D0009-accueil.png (84 088 o).
- 2026-11-21 - D-0009, **scroll fenetre** (session neuve ses_e00a2b32cffeMNgodX8IzxAQ0j, 9 tours construits par prompt, fenetrage actif : .turn-gap presents, hauteurs mesurees **674 px** puis **1 022 px**, scrollHeight 2 914 -> 3 045 px) : **aucune bande vide de plus d'une ligne**. .thread-body (client 691) echantillonne au centre par lementFromPoint tous les 4 px : bande vide max **12 px** au bas, **24 px** en haut ; line-height mesuree **21 px**, et la bande de 24 px est le **padding haut du fil** a scrollTop = 0 (0..24 px depuis le bord), pas un trou de fenetre. Compte .turn rendus : **3 -> 6 -> 3** (jamais 0 ni 1), [data-turn-id] = 2 a 3 selon la vue : pas d'effondrement. Fondu : au retour au bas, **2 des 3 tours rendus n'ont ni is-fresh ni aucune animation** ; le seul is-fresh restant porte nimation: turn-in a l'etat **inished** (currentTime 160 ms, opacity 1) : classe figee a la creation du noeud (TurnWindow.tsx:159-167, seenTurns), pas de fondu rejoue. Deroule vif molette : scrollTop 2 223 (fond) -> 0 (haut) -> 2 223, aller-retour sans perte de contenu. Captures docs/web-ui/captures/23-thread-thought.png (174 566 o).
- 2026-11-21 - D-0009, **picker d'agent au-dessus** : compositeur en bas de fenetre (fil scrollTop **2 223** avant), clic sur la pastille uild -> panneau class="start-picker start-picker-up" (**start-picker-up present**), geometrie pickerTop **824** > 	hreadBottom **755** : il s'ouvre **au-dessus** du champ, dans la fenetre (iewportH 917). La liste defile **dans** le panneau : .start-list scrollHeight **537** / clientHeight **260** / overflow-y: auto, 12 options. .thread-body.scrollTop **apres = 2 223**, identique a l'unite : le fil n'a pas bouge. Capture docs/web-ui/captures/22-picker-up.png (180 104 o).
- 2026-11-21 - D-0009, **animation par outil** : prompt « lance un shell : Start-Sleep -Seconds 10; git status --short ». Echantillonnage DOM toutes les 40 ms pendant 16 s, 3 transitions : 	=0 .step-live **0**, .ui-spinner **0**, 1 etape -> 	=2 664 ms .step-live **1** et .ui-spinner **1**, 2 etapes -> 	=13 777 ms .step-live **0**, .ui-spinner **0**, 2 etapes. Indicateur **present sur la seule ligne en cours**, **zero** apres la fin. Limite declaree : un seul outil a la fois n'a ete obtenu (aucun prompt n'a produit deux outils simultanes), donc « deux indicateurs simultanes » n'est pas mesure.
- 2026-11-21 - D-0009, **Thinking / Thought** : meme session, echantillonnage toutes les 50 ms pendant 20 s sur un prompt de raisonnement. Transition observee : llLabels = Thought -> **Thought|Thinking** (	=2 857 ms, bloc en cours de stream) -> **Thought|Thought** au repos. Libelle du tour en cours = Thinking pendant le stream, Thought apres ; source ReasoningLine.tsx:90 (unning() ? copy.reasoningLabel : copy.reasoningThought). Pastille du compositeur pendant tout le parcours = **Analysis** (ria-label="Analysis effort", texte Analysis) ; document.querySelector('.thread-body').innerText ne contient **aucune** occurrence de Analysis (	hreadHasAnalysis: false) : aucun Analysis dans le fil. Limite declaree : la capture visuelle de l'etat Thinking n'a pas ete prise dans la fenetre de stream (les deux captures montrent l'etat Thought) ; la preuve du passage est le releve DOM horodate.
- 2026-11-21 - D-0009, **etat final** : aucune modification de code, de test ni de configuration (git status --short -- packages/webui/src vide) ; aucune permission demandee ; aucune navigation par URL (clics seulement, saisie clavier) ; pas de push. Session QA ses_e00a2b32cffeMNgodX8IzxAQ0j laissee ouverte (9 tours, 2 etapes).
- 2026-11-21 — D-0010 (`ec9671159` « garder les tours rendus »), **aucune disparition du contenu au defilement** : `webui-dev` 5180 redemarre pour charger le commit (pid 31292 -> 29184), `GET /` **200** (2 494 o), `GET /global/health` **200** `{"healthy":true,"version":"2.4.74"}`, HEAD **ec9671159**. La session QA `ses_e00a2b32cffeMNgodX8IzxAQ0j` n'est pas accessible par l'interface (filtre « QA » de la sidebar -> **0** session ; 10 listees + `read more (90)`), donc session neuve `ses_e005021b6ffe7avg641SLiBI5I` avec **9 tours** construits par prompt. Porteur du defilement : `.thread-body` (`scrollHeight` **1 352**, `clientHeight` **691**). Comptes `.turn` (9 invites + 9 reponses, toutes presentes) : **9 au fond** (`scrollTop` **661** = 1 352 - 691) -> **9 en haut** (`scrollTop` **0**) a t0 -> **9 apres 500 ms** -> **9 au retour au fond** (`scrollTop` **661**) -> **9 a mi-course** (clic sur la piste de defilement a 1 256,460) : le compte ne diminue **jamais**. Le premier tour (« Ne lis aucun fichier... ok-1 ») est dans le DOM au fond comme en haut. Les 9 tours etant montes en meme temps, aucun `.turn-gap` ne peut separer deux tours rendus (les deux seuls gaps sont en tete et en queue, `TurnWindow.tsx:242-244`). Captures `22-QA-D0010-bas-avant-montee.png` (25 945 o), `23-QA-D0010-haut-t0.png` (29 876 o), `24-QA-D0010-pendant-defilement.png` (14 857 o, position intermediaire) : contenu continu du bord haut au bord bas, aucune bande vide de plus d'une ligne. Console : **0 exception applicative** ; restent le `400` preexistant de `GET /session/status?directory=...\.config\opencode` (non re-diagnostique, conformement a la mission) et le bruit d'extension `Unchecked runtime.lastError` (source `other`). **Limites declarees** : (1) la molette envoyee par CDP sur `.thread-body` ne deplace pas le conteneur (3 essais, **0 px** dans les deux sens) : les passages haut/bas ont ete obtenus par sauts de bord sur le meme conteneur et par clic sur la piste de defilement ; (2) `is-fresh` et `animation: turn-in` ne sont pas lisibles sans `evaluate_script` (interdit par la mission) : l'absence de fondu rejoue n'est attestee que visuellement (aucun texte a demi opacite sur les 3 captures). Aucune modification de code, de test ni de configuration ; pas de push.
- 2026-11-21 — D-0011 (`e2e8946cb` « fenetre initiale au fond »), **les deux portes passent sur un fil long** : `webui-dev` 5180 redemarre (pid 24404), `GET /` **200**, `GET /global/health` **200**, backend **4096**, HEAD **e2e8946cb**. Session `ses_e0012008fffehFKTnxt9XMc1l7` (« New session - 2026-11-21T21:05:49.936Z ») construite par **8 prompts** de paragraphes longs -> **16 tours** (`total` = 16), puis **rechargement** de la page. Porteur du defilement : `.thread-body` (`scrollHeight` 4 579, `clientHeight` 691, max 3 888). **Au chargement** (avant tout geste) : `rendus` `.turn` = **16**, `[data-turn-id]` = 16, `scrollTop` **2 716** / 3 888 (pas au fond), hauteurs de `.turn-gap` **0 / 0**. **Porte 1 (au fond)** : `rendus` = **5** pour `total` = **16** -> **5 < 16**, `scrollTop` **3 648** = max, gap haut **2 656 px**, gap bas **0**. **Porte 2** (saisie clavier « Reply: ok-final » envoyee depuis le fond, **sans reload**, attente de la fin du tour) : `rendus` = **7**, dernier `[data-turn-id]` **present** (`msg_1fff1f0f00017rE4nsAM7FI6c`, texte du tour « Understood — nothing further needed… »), gap `after` = **0** (hauteur du gap bas), `scrollTop` **3 838** = max 3 838, **3** tours visibles. **Defilement** : haut -> `rendus` **18** (`total` = 18 apres l'envoi), `idsInDom` 18, premier tour present (`msg_1ffee0287001JggBhX5lQxHmzG`), `scrollTop` **0**, 500 ms plus tard **18** ; retour au fond -> `rendus` **18**, `scrollTop` **4 078** = max, gaps **0 / 0**, dernier tour present, 3 tours visibles : le compte **ne diminue jamais** et **aucun `.turn-gap` ne separe deux tours rendus** (0 a chaque releve). Captures `31-QA-D0011-init.png`, `32-QA-D0011-apres-reload.png`, `33-QA-D0011-porte1-bas.png`, `34-QA-D0011-porte2-okfinal.png`, `35-QA-D0011-haut.png`, `36-QA-D0011-pendant.png`. Console : **0 exception applicative** ; restent le `400` preexistant de `GET /session/status?directory=...\\.config\\opencode` (non re-diagnostique) et le bruit d'extension `Unchecked runtime.lastError`. **Limites declarees** : (1) la session `ses_e002477bbffe…` n'est pas retrouvable par l'interface (filtre « New session » -> 0 ligne), d'ou la construction d'un fil neuf ; (2) `total` est le nombre logique de tours etabli par l'etat completement rendu (16/16 au chargement, 18/18 en haut) car le DOM ne contient que la fenetre. Aucune modification de code, de test ni de configuration ; pas de push.
- 2026-11-21 — D-0012 (`5dbc55387` « barre de navigation unifiee »), **deux preuves sur trois, un defaut mesure** : `webui-dev` 5180 redemarre pour charger le commit (pid 24404 -> 1932, Vite 7.1.4 « ready in 1316 ms »), `GET /` **200** (2 494 o), `GET /global/health` **200** `{"healthy":true,"version":"2.4.74"}`, backend **4096**, HEAD **5dbc55387**, onglet unique 1565398791. Session ouverte **par clic** dans la sidebar (`opencode-fork` -> « History of the humble pencil ») : `ses_e002477bbffefQGH7s5TN2Ordt`. **(1) Barre — ECHEC partiel** : `.thread-nav` (`nav[aria-label="Thread navigation"]`) contient bien les quatre commandes annoncees — `Home`, `Goal definition` (libelle visible `Goal`), groupe `View` = `Conversation` + `Logs` — mais les hauteurs divergent : rectangles releves dans le meme releve `Home` **71x40** (y 19), `Goal definition` **69x24** (y 27), `Conversation` **93x40** (y 19), `Logs` **44x40** (y 19) ; captures isolees des deux items : `Home` **70x40**, `Goal` **69x24**. Cause lue dans la source : `.thread-nav-item` (`screens/thread/thread.css:115`) declare `min-height: var(--control-h)` = 40 px, mais `.goal-trigger` (`thread.css:951`) declare `min-height: var(--space-6)` = 24 px et vient **apres** (meme specificite, un seul selecteur de classe) : le commentaire de `thread.css:112-114` affirme que les surcharges passent « apres `.goal-trigger` a dessein », or elles passent avant. **(2) `Working…` — VERIFIE hors de l'en-tete et au-dessus du compositeur** : au repos `.thread-head` = titre + barre + `Reload messages`, aucun `Working…` ; pendant un tour (trois prompts envoyes au clavier, dont « Think step by step about three ways to list files… »), `within .thread-live` -> `status "Working…"` et `within .thread-head` -> **aucun** `Working…` ; ordre DOM releve dans `main` pendant le flux : `summary "in progress Thinking 2s 888 characters"` -> `status "in progress"` -> `status "Working…"` -> `textbox "Message"` (compositeur) -> `Stop` : le libelle precede le compositeur. **(3) Raisonnement — non lisible comme demande** : la ligne existe (`summary "Thought 137ms 184 characters"` apres la fin, `"... Thinking 2s 888 characters"` pendant), mais `data-icon="sparkles"` est un attribut DOM que le protocole impose (clic + clavier, aucun `evaluate_script`) ne peut pas lire ; la source dit l'inverse de l'attendu du parcours : `parts/ReasoningLine.tsx:88` rend `<Icon name="sparkles">` **seulement** hors flux (`<Show when={spinner()}>` -> spinner `turn-trace-live` pendant le stream, les etincelles « reviennent quand le raisonnement est termine »). Apres la fin, `.thread-live` est **vide** (aucun texte) et `Send` redevient l'action. **Aucun commit** : la troisieme preuve n'est pas observable et la premiere est en echec (hauteur). Console : **0 exception applicative** ; restent le `400` preexistant de `GET /session/status?directory=...\.config\opencode` (non re-diagnostique, conformement a la mission) et le bruit d'extension `Unchecked runtime.lastError` (source `other`). Captures `31-QA-D0012-nav-repos.png` (576 035 o), `32-QA-D0012-flux-working.png` (203 191 o), `33-QA-D0012-flux-compositeur.png` (31 685 o), `34-QA-D0012-apres.png` (203 033 o), `35-QA-D0012-nav-item-home.png` (815 o), `36-QA-D0012-nav-item-goal.png` (771 o). Aucune modification de code, de test ni de configuration ; aucune permission demandee ; pas de push.
- 2026-11-21 — D-0012 re-mesure apres `babcf5d01` (« nav uniforme et sparkles »), **trois preuves sur trois** : `webui-dev` redemarre (pid 1932 -> 30808, log `.opencode/tasks-logs/webui-dev.log`), `GET /` **200**, `GET /global/health` **200** (via 5180 et 4096), backend **4096**, HEAD **babcf5d01**, onglet neuf 1565398797. **(1) Barre uniforme** : session ouverte par clic (sidebar `opencode-fork` -> « Exact reply "ok-1" », `ses_e005021b6ffe7avg641SLiBI5I`) ; rectangles releves dans le meme releve `.thread-nav` — `Home` **[422,19,71,40]**, `Goal` **[503,19,61,40]** (libelle visible `Goal`, nom accessible `Goal definition`), `Conversation` **[566,19,93,40]**, `Logs` **[663,19,44,40]** : quatre commandes, **hauteur 40 px** et **y 19** pour toutes, `Sub-agents` absent. Le defaut mesure sur `5dbc55387` (`Goal` 69x24 @y27) n'est plus reproductible ; la capture `37-QA-D0012-nav-rect.png` montre les quatre pastilles sur une seule ligne. **(2) `Working…` au-dessus du compositeur** : pendant le flux, `within .thread-live` -> `status "Working…"`, `within .thread-head` -> **aucun** `Working…` (titre + nav + `Reload messages` seulement) ; capture `38-QA-D0012-flux-thinking.png` prise entre deux releves `.thread-live` non vides (le voyant etait present avant et apres la capture) ; apres la fin, `.thread-live` ne rend plus rien et `Send` redevient l'action. **(3) Raisonnement `sparkles` + `Thinking`** : `.turn-reasoning` porte `[data-icon="sparkles"]` (lu dans `outerHTML` : `<svg ... data-icon="sparkles" class="lucide lucide-sparkles lucide-stars lucide-icon ui-icon">`, seule lecture DOM hors protocole clic/clavier) et le libelle bascule `Thinking` -> `Thought` : capture de flux montrant `Thinking 2s` + les etincelles, puis apres la fin cinq blocs `Thought` (`1s 537`, `2s 1204`, `7s 3395`, `6s 2939`, `2s 1303` caracteres) et `sparkles` toujours present. Captures : `37-QA-D0012-nav-rect.png` (2 725 o), `38-QA-D0012-flux-thinking.png` (208 199 o), `39-QA-D0012-apres.png` (230 587 o). Console : aucune exception applicative nouvelle ; seul reste le `400` preexistant de `GET /session/status` (non re-diagnostique). Aucune permission, pas de push, aucun fichier de code touche.
- 2026-11-22 — **D-0013/D-0014 QA en-tete + signal vivant, un ecart (HEAD `e7935adee`)** : `webui-dev` 5180 relancee ; `GET /` 200 (2 488 o) et `GET /global/health` 200 `{"healthy":true,"version":"2.4.74"}`. **En-tete integre OK** : `header` du fil, ordre `Back to sessions` (Home) **[304,16,71,40]** -> titre `New session - …` (H1) -> `Goal` **[657,16,61,40]** -> `Conversation` **[722,16,93,40]** -> `Logs` **[819,16,44,40]** -> `Reload` **[871,16,40,40]** ; `Home` est le **1er** element, avant le titre ; commandes a **hauteur 40 px**, sans boite ni fond de barre. **Signal vivant present, anime, unique** : pendant le flux, `within .thread-live` -> **1** seul `status "Working…"` et **1** glyphe braille `⠋` ; `within .thread-head` -> **aucun** `Working…` (titre+nav+Reload seuls) ; `Send` remplace par `Stop` ; apres la fin, **plus aucun** `Working…`, `Send` desactive. **ECART mesure** : `Working…` est rendu au **bord gauche du panneau**, sur la **meme ligne que l'entree** — left ≈ 345 px, y ≈ 752 px (capture bande), alors que le compositeur est a left ≈ 735 (textbox **[749,764,702,56]**) et la colonne messages a left ≈ 824 : le voyant est **a gauche de la saisie, au niveau du champ**, et **non au-dessus** ni aligne sur la colonne du fil/compositeur (contraire au DoD « aligne a gauche au-dessus de la saisie »). Captures `40-QA-D0013-rest.png` (162 329 o), `42-QA-D0013-live-labeled.png` (402 287 o), `49-QA-D0013-band.jpg` (12 755 o, `⠋ Working…` a gauche du compositeur), `49-QA-D0013-live-full.jpg` (77 360 o), `46-QA-D0013-after2.jpg` (86 594 o) ; captures et ligne **non committee** (defaut ouvert). Console : seule l'erreur preexistante `400 /session/status` (non re-diagnostiquee). Aucune permission, pas de push, aucun code/config touche.
- 2026-11-22 — **D-0015 QA polissage du fil, 5 points sur 5 verifies au navigateur (HEAD `32bd45f4d`)** : `webui-dev` 5180 relancee (pid 30204) ; `GET /` 200, `GET /global/health` 200, backend 4096 sain ; session `ses_dfdc250bcffe2ibkoVXV8EcdjV`. **1. En-tete** : ordre lu sur l'arbre a11y = `Back to sessions` (libelle visible `Home`) -> titre H1 -> `navigation "Thread navigation"` (2 commandes) -> `Reload messages` -> `Goal definition` **en dernier** ; `Home` est le 1er element, avant le titre ; `Goal` est **reduit a son icone** (capture `57` : aucune occurrence du mot « Goal » a l'ecran, icone seule au right ~1878 px ; nom accessible porte par `aria-label`, meme forme que `ThreadHead.tsx:39` et `:76`). **2. Signal vivant** : pendant le flux, `status "Working…"` present **une** fois, `Stop` remplace `Send`, `.thread-live` non vide. **3. Libelle `Thinking`** : pendant le raisonnement le resume se lit `Thinking⠼1s684 characters` et la capture `57` montre l'icone `sparkles` + glyphe d'attente + le mot **`Thinking`** + `880ms 597 characters` ; apres la fin **tous** les resumes repassent a `Thought` **sans glyphe** (`Thought5s2584 characters`, `Thought4s1931 characters`) : A/B net, l'indicateur du raisonnement n'existe que pendant l'execution. **4. Etape en cours** : ligne d'outil lue `in progress runs Start-Sleep -Seconds 30; Write-Output done running` — etat **`running`**, pas `done` ; apres la fin les memes lignes sont en `done 16ms` / `done 14ms` (capture `55` prise trop tard : etape deja `done`, elle ne sert pas de preuve du vivant). **5. Alignement `Working…`** : bande de pixels de `54` -> **left = 826 px** (y 737-749, largeur 76) ; cette bande **disparait** dans `56` (fin de tour) = A/B du voyant ; la colonne du fil demarre a **left ~824 px** (ligne de raisonnement `left = 824-829`, texte du fil ~820), donc ecart **<= 6 px**, contre **left ~345 px** mesure en D-0013 : **l'ecart est ferme**. **Fondu montant** : preuve par le code, pas par une image — `thread.css` `.step.is-fresh, .turn-reasoning.is-fresh, .turn.is-fresh:not(.is-live) .turn-text { animation: line-in ... }` + `@keyframes line-in { from { opacity: 0; transform: translateY(6px) } }`, `tokens.css:142 --motion-line: 260ms` ; la frame de fondu n'a pas ete saisie (limite declaree, pas une absence). **Ecart residuel mineur (bas)** : le glyphe braille du spinner du raisonnement fuit dans le nom accessible du resume (`Thinking⠼...`) car `.turn-reasoning .ui-spinner` n'est pas `aria-hidden`, alors que le spinner de `.thread-live` l'est (`ThreadLive.tsx`) : incoherence a11y, aucun effet visuel. Captures `52-QA-D0015-rest.png` (182 384 o), `53-QA-D0015-head.png` (6 480 o), `54-QA-D0015-live-reasoning.png` (186 326 o), `55-QA-D0015-live-tool.png` (190 575 o), `56-QA-D0015-after.png` (221 037 o), `57-QA-D0015-step-live.png` (200 464 o). Aucune permission demandee, **aucun code/test/config touche** (`git status --short -- packages/webui/src opencode.json opencode.jsonc` = vide), pas de push.
- 2026-11-22 — **D-0018 QA arret d outil (HEAD 694be3caa), Stopped affiche mais non durable : un defaut mesure** : webui-dev 5180 relancee (pid 25200 -> 11392), GET / 200 (2 488 o), GET /global/health 200 {"healthy":true,"version":"2.4.74"}, backend 4096, session ses_dfd76e549ffesgOYEBxTC732YQ. **Pendant l execution** : ligne d outil lue en arbre a11y "in progress runs Start-Sleep -Seconds 30; Write-Output done running" avec glyphe braille aria-hidden, aucun .step-time affiche avant Stop. **Stop clique a ~16 s, +1 s** : la ligne lit "runs Sleeps 30 seconds then prints done Stopped 16s" = etat Stopped, pas done ; glyphe braille de l etape disparu ; .thread-live vide (plus de Working…) ; frontiere "Output kept — continue, or undo to this point." avec Continue et Undo ; nombre de .turn inchange = 2 (nth=1 attache, nth=2 detache) ; sortie partielle conservee. **+4 a +6 s** : relecture identique "Stopped 16s" donc .step-time fige 16s -> 16s, aucune derive. **Contre-epreuve** : un second prompt (Write-Output hi) rend son etape "Prints hi done 14ms" => done existe bien, le libelle n est pas code en dur. **DEFAUT (OPEN)** : ce meme prompt fait re-rendre l etape interrompue en "done 16s", et un rechargement complet la laisse en done 16s : Stopped ne survit pas a un refetch. Cause mesuree : la part serveur est state.status=completed, state.exit=null, time 1795338889350 -> 1795338905681 (16 331 ms), metadata.output "User aborted the command" ; le seul marqueur d arret est au niveau message (info.error = MessageAbortedError "stopped by the operator"), donc le rendu apres refetch n a aucun drapeau par etape. Console : aucune erreur applicative, seulement le bruit de l extension ("Could not establish connection") et le 400 /session/status connu (hors perimetre). Captures 58-QA-D0018-running.png (89 092 o), 59-QA-D0018-apres-stop-1s.png (102 631 o), 60-QA-D0018-apres-stop-4s.png (102 874 o), 61-QA-D0018-ligne-outil-stopped.png (5 273 o), 62-QA-D0018-etape-redevenue-done.png (4 770 o), 63-QA-D0018-apres-rechargement.png (4 668 o). Aucune permission demandee, aucun code ni config touche, pas de push, ligne laissee en travail puisque l etat durable est done.
- 2026-11-22 — **D-0019 QA : `Stopped` survit au refetch et au rechargement (HEAD `981402b50`), trois preuves** : `webui-dev` redemarre (pid 5212), `GET /` **200**, `GET /global/health` **200**, backend 4096, HEAD `981402b50`, onglet 1565398821, session `ses_dfd68793bffe3pXuR43Iggr0pw` creee par clic sur `Send`. **(1) Stop pendant le tour** : prompt « Use bash to run Start-Sleep -Seconds 30; Write-Output done, then summarize. » ; la ligne d outil lit « runs Start-Sleep -Seconds 30; Write-Output done running 20s » (glyphe braille aria-hidden) puis, apres clic sur `Stop`, « runs Sleep 30 seconds then print done **Stopped 28s** » : aucun spinner, `.thread-live` vide (plus de Working…), frontiere « Output kept — continue, or undo to this point. » avec `Continue` et `Undo`. **(2) Refetch** (second prompt « Reply: ok-next. », mene a sa reponse) : l ancienne ligne d outil relue **« Stopped 28s »** — pas `done` — sans spinner ; le nouveau tour est termine (reponse texte, `Copy answer`, `Send` desactive). **(3) Rechargement** (F5, `settle`) : relecture identique **« Stopped 28s »**, duree figee 28 s, sans spinner ; le nouveau tour reste termine. **Contre-epreuve dans le meme fil** : un troisieme prompt (« Use bash to run Write-Output ok-done ») rend son etape « runs Print ok-done **done 13ms** » et, apres un second F5, l etape interrompue lit toujours **« Stopped 28s »** tandis que l etape neuve lit **« done 13ms »** => `done` existe a cote de `Stopped`, le libelle n est pas code en dur. Le defaut D-0018 (« etape re-rendue en done 16s apres refetch et apres rechargement ») n est donc plus reproductible sur `981402b50`. Console : aucune erreur applicative ; bruit de l extension (« Could not establish connection ») et 400 `/session/status` connu (hors perimetre). **Residuel** : la frontiere « Output kept — continue, or undo to this point. » (`Continue`/`Undo`) n est plus affichee apres refetch ni apres rechargement — non exige par D-0019. Captures `docs/web-ui/qa/` : d0019-step3-stopped.png (103 043 o), d0019-step4-refetch.png (118 382 o), d0019-step5-reload.png (118 029 o), d0019-step6-contre-epreuve.png (135 960 o), d0019-step7-reload2.png (136 518 o). Aucune permission demandee, aucun code ni config touche, pas de push.

- 2026-11-22 — **D-0023 QA Logs `Follow`/`Paused` (HEAD `c1b418138`), trois mesures, chemin nominal** : `webui-dev` 5180 relancee ; `GET /` 200, `GET /global/health` 200 `{"healthy":true,"version":"2.4.74"}` ; backend 4096 **non redemarre** (memes pid 8572/13340) ; session `ses_dfcb5073dffehseaIRL1GYjjzq`. **(1) Bascule** : entree par clic sur `Logs` (groupe `View` de `Thread navigation`, `Chat` etant `[pressed]`), puis clic sur `.logs-follow` -> libelle `Follow` -> **`Paused`**, `aria-pressed` **`true` -> `false`**. **(2) Gel de position** : filtre elargi a `All` (compte `200`) pour obtenir du debordement ; `.logs` est bien le conteneur qui defile : `scrollHeight` **5449** vs `clientHeight` **691** (debordement **4758** px) ; molette de +800 px -> `scrollTop` **800** tandis que `window.scrollY` reste **0** ; apres **45 s** en `Paused` avec des evenements reellement arrives (ligne la plus recente **13:06:03** contre horloge **13:06:04**, plus ancienne glissee a **13:04:27**, fenetre de 200 lignes), `scrollTop` reste **exactement 800** et l ecart au bas **3958** : aucun saut vers le bas. **(3) Retour** : clic sur `Paused` -> libelle **`Follow`**, `aria-pressed` **`true`**, `scrollTop` **4758** = `scrollHeight` - `clientHeight` (5449 - 691), ecart au bas **0** : le fil se recolle au bas. **Defaut precedent clos** : le constat du 2026-11-22 « `Paused` jamais atteint » n est plus reproductible sur ce commit par le chemin clic ; la molette ne met pas en pause (bascule explicite, conforme a `Logs.tsx:69-80`). **Limite mesuree, pas un defaut** : avec le filtre `Significant` le compte oscille (70 -> 27 -> 22) car les lignes `Draft` sont remplacees, et le contenu finit par tenir sans debordement (`scrollHeight` = `clientHeight` = 691), donc le gel n y est pas testable — d ou l elargissement a `All`. **Methode** : les libelles et etats `aria-pressed` sont lus dans l arbre d accessibilite et sur capture, les deux nombres `scrollTop`/`scrollHeight` par lecture DOM en **lecture seule** (aucune ecriture, aucune action par script) ; navigation par clic, defilement par molette. Captures `docs/web-ui/captures/` : `58-QA-LOGS-follow.png` (180 768 o), `59-QA-LOGS-paused.png` (189 172 o), `60-QA-LOGS-follow-return.png` (201 994 o). Aucune permission demandee, aucun code ni config touche, pas de push.
## QA navigateur — retours UI du 2026-11-22 (partiel, défaut ouvert)
- HEAD `1a5a5820e` ; `webui-dev` relancé (pid 14896) ; `GET /` 200 (2494 o), `GET /global/health` 200 (35 o).
- En-tête, arbre d'accessibilité : `Back to sessions` (icône seule) → titre → groupe `View` {`Chat`, `Logs`} → `Goal definition` → `Reload messages` (dernier). Bulle rendue sous le contrôle au survol (capture `52-QA1122-03-bulle-home.png`, 11 460 o) ; nom de classe `.ui-tip` **non vérifié** (inspection DOM interdite par la mission).
- Logs (`role=log` « Events ») : titre `Events`, compte `32` (`Significant`) → `200` après clic (`All`, `aria-pressed=true`) ; ordre ancien → récent vérifié (12:42:30 … 12:43:04) ; `Follow` `aria-pressed=true`. Captures `53-QA1122-04-logs-all.png` (118 441 o), `54-QA1122-05-logs-paused-avant.png` (97 891 o).
- **Défaut ouvert** : `Paused` jamais atteint. Remontée programmatique (`atBottom=false`) puis molette sur `[role=log]` (aucun mouvement, `scrollY` reste 4782 / `scrollHeight` 5449) : le bouton reste `Follow`. `.logs` porte `overflow-y: auto` et `Logs.tsx:50` câble `onScroll → setFollow(false)` : soit `onScroll` ne tire pas, soit `createEffect` (l. 44) re-ancre tant que `follow()` est vrai — non tranché sans flux au repos.
- Non vérifié, captures prises mais non concluantes : spinner à gauche pendant le stream vs `Thought` + étincelles après, icône `square-terminal`, espace `TodoStrip`↔compositeur, ouverture du fil en bas, infobulle non coupée au bord droit. Capture `55-QA1122-06-raisonnement-stream.png` (88 700 o).
- Aucun commit : preuves visuelles manquantes et un défaut ouvert.
- 2026-11-22 — **D-0027 SA2 (carte C, `AC-6`)**. Bascule `List / Map` dans la même feuille, sans changer de session ni recharger le fil affiché. `SubagentMap` rend un nœud par descendant (DAG vertical : `data-depth` + rail `::before`, `data-parent` = arête réelle, pas de frère d'un autre arbre). Nœud = agent, statut, tâche, volume de contexte (corrigé en `F-01` ci-dessous) et jusqu'à 2 sources dominantes (outils `read`/`grep`/`glob`/`inspect_batch`), **seulement si dérivables** : un nœud non lu reste neutre (pas de `0`). Chargement paresseux par nœud dans le store partagé (corrigé en `F-02` ci-dessous), aucun blocage de la liste ; clic nœud = même navigation que la liste. Pas de force, pas de zoom, aucun mouvement, chrome seulement feuille ouverte. Preuve : `bun run test` → **70 fichiers, 843 tests passés, 1 todo, exit 0** ; `bun run typecheck` → **exit 0** ; tests `AC-6` dans `src/screens/thread/subagents.test.tsx` (nœuds/descendants, volume `1.2k context`, sources `a.ts`/`b.ts`, bascule sans relecture de la racine). Non prouvé : QA navigateur (aucune capture).
- 2026-11-22 — **D-0027 SA1 (sous-agents : liste, navigation, compositeur partagé)**. `SubagentsPanel` remplace `AgentsPanel` : feuille ouverte par l'action existante, bascule `List / Map` (Map inactive jusqu'à SA2), une ligne par **descendant** (`subagentRows`, profondeur 0..n, frères d'un autre arbre exclus). Un clic ouvre la session enfant **dans le `Thread` principal** (`display.ts` : pile de navigation, `data-session`), fil d'Ariane parent/enfant (`ThreadCrumb`), retour sans relecture REST (store par session) et défilement restauré (`restore` consommé par `TurnWindow`, `321 → 321` mesuré en test). Compositeur partagé ciblant `shown()` (`sendPrompt` reçoit l'id enfant) ; enfant `busy` ⇒ envoi désactivé + `.start-blocked`, `Stop` reste ciblé enfant. Statut par ligne : `SubagentRow` s'abonne à **sa** session (`data-status`, `blocked` si permission/question). `AgentChat`/`AgentTree` supprimés : aucun second lecteur de fil. Preuve : `bun run test` → **70 fichiers, 841 tests passés, 1 todo, exit 0** ; `bun run typecheck` (`tsgo --noEmit`) → **exit 0** ; tests `src/domain/subagents.test.ts` (projection, navigation, tokens/sources) et `src/screens/thread/subagents.test.tsx` (`AC-1..5,7,8`). Non prouvé : QA navigateur (aucune capture) et `AC-6` (carte, SA2).
- 2026-11-22 — **D-0027 corrections vérificateur** (`F-01`, arêtes, `F-02`, `F-05`, `F-06`, `AC-1/2/8`) : contexte = `input + cache.read + cache.write` du dernier tour (omis sinon), une `.map-edge` par couple parent→enfant, historique carte hydraté dans le store partagé (`ensureSubagentHistory`), `keepRows` pour l'identité des rangées, contrôles des descendants chargés à l'ouverture, racine montée/masquée sous l'enfant (scroll et `.turn` conservés), `visibleText` + `HIDDEN_TYPES` + hauteur `--row-h` vs `--fs-base × --lh-normal`. Preuve : `bun run test` × 2 → 848 passés, 1 todo, exit 0 ; `bun run typecheck` → exit 0. Reste non prouvé : géométrie des arêtes, `innerText` réel, `MutationObserver`, QA navigateur.
- 2026-11-22 — **D-0027 QA : entrée Sub-agents révélée** (`QA ac1-header`) : la liste des descendants est scopée à la session (`GET /session/:id/children`, récursif, `Q3=b`) au lieu de la liste globale ; elle est relue immédiatement puis toutes les 4 s **pendant que la racine travaille**, même feuille fermée, et plus du tout au repos — le bouton, masqué à `count=0`, apparaît dès qu'un enfant naît (`AC-1`). Tests d'entrée au niveau `Thread` : enfants déjà présents (bouton + compte + ouverture), enfant né pendant `busy`, aucun poll au repos, intervalle 4 s pour un enfant tardif ; transport testé par `fetch` (`/children` récursif, cycle). Preuve : `bun run test` × 2 → **71 fichiers, 854 passés, 1 todo (855), exit 0** ; `bun run typecheck` → **exit 0**. Non prouvé : QA navigateur après correction.
- 2026-11-22 — **D-0027 SA3-fix (QA navigateur)** : fil d'Ariane réellement cliquable (en-tête et fil d'Ariane regroupés dans `.thread-top`, enfant unique de la grille ; le corps reprend sa rangée, empilement `z-index` vérifié) ; arêtes de carte en **SVG mesuré** (`<line>` par couple parent→enfant, `x1/y1/x2/y2` depuis les rectangles, repli déterministe en jsdom, `ResizeObserver`) ; agent enfant préservé à l'envoi (graine = agent du nœud, plus de dérive vers `build`) ; collage au bas neutralisé sur un corps masqué et test de scroll discriminant (`321 → perte → 321`, identité des `.turn`). Tests : « AC-2 : le fil d'Ariane est hors du corps, cliquable et au-dessus dans l'empilement », « AC-2 : le retour au parent garde les mêmes nœuds… », « AC-3… » (`agent: qa`), « AC-6… » (`svg.map-edges line`, 3 arêtes finies, pas d'arête CHILD→OTHER). Preuve : `bun run test` × 2 → **71 fichiers, 855 passés, 1 todo (856), exit 0** ; `bun run typecheck` → **exit 0**. Non prouvé : clic réel et géométrie des arêtes en navigateur.
- 2026-11-22 — **D-0027 SA3-fix vérificateur** : arêtes ancrées au **calque de la carte** (`.subagents-map` en `position: relative`, mesure dans le repère de `.map-edges-layer`, `viewBox` à la boîte du calque, recalcul au montage, au resize et au scroll de `.agents-body`) ; graine du compositeur appliquée **une fois par session** (`seed.ts`, verrou de session, jamais par trame), brouillon/pièces jointes/agent conservés, agent enfant semé à l'ouverture. Tests : `SubagentMap.test.tsx` (carte top 100 vs calque top 0 → `y1=160`, `y2=220`, centres, aucune ligne hors carte, recalcul au scroll) ; `subagents.test.tsx` (brouillon sous trame, envoi avec `agent: qa`, parent→enfant→parent). Preuve : `bun run test` × 2 → **72 fichiers, 859 passés, 1 todo (860), exit 0** ; `bun run typecheck` → **exit 0**. Non prouvé : géométrie réelle et scroll en navigateur, agent après envoi serveur réel.
- 2026-11-22 — **D-0027 SA4-fix / D-0028** : reset explicite au changement de session sans graine (`F-23`, aucune fuite de brouillon/agent/pièces jointes), ancre `.map-root` distincte (titre/agent/statut de la session courante) avec arêtes racine→directs et parent→enfant, `.map-node` inchangé, contraste `--line-2` (plus de `rgba(...,0.06)`), mesure ancrée au calque et recalcul au montage/resize/scroll ; capture de défilement rendue indépendante de l'ordre des effets (`QA-2`). Tests : `F-23` (parent sans graine → champ vide, aucune pièce jointe, pas de fuite croisée), `F-26` (choix picker `build` survit à une trame, payload `agent: build`, retour parent `general`), carte (`.map-root` unique, 3 `.map-node`, arêtes racine/directs, aucune entre frères, coordonnées finies, `closest('.subagents-map')`, recalcul au scroll). Preuve : `bun run test` × 2 → **72 fichiers, 864 passés, 1 todo (865), exit 0** ; `bun run typecheck` → **exit 0**. Non prouvé : géométrie réelle en navigateur, agent après envoi serveur réel.
- 2026-11-23 — **D-0027 SA4-fix (vérificateur + QA)** : `F-27` — le listener `scroll` de `ThreadBody` n'écrit `savedScroll` que sur un corps visible, et une frame de collage planifiée avant le masquage est annulée (`TurnWindow`), d'où `512` restauré au retour ; arêtes de carte routées par une **gouttière gauche** en `<polyline>` (aucune ne traverse un nœud non extrémité), tests `F-24` (calque offset 110, soustraction du calque), `F-28` (`.map-state` working/blocked, repli `agent`/`Session`), historique enfant chargé dès la première ouverture (`CHILD-THREAD-EMPTY`, pas de « Nothing here yet »). Preuve : `bun run test` × 2 → **72 fichiers, 866 passés, 1 todo (867), exit 0** ; `bun run typecheck` → **exit 0**. Non prouvé : géométrie réelle, contraste perçu, agent après envoi serveur ; `AC-2`/`AC-6` non déclarés acceptés.

- 2026-11-23 — **D-0027 SA4-fix, 2e passe** : `F-27` change de source — `Thread` capture `scrollTop` **avant** tout masquage (bascule `Logs`, ouverture d'enfant, retour) et le mémorise par session (`display.ts`) ; `ThreadBody` restaure cette valeur, son listener ne fait plus foi hors corps visible (`hidden`, `offsetParent`, `display`). Une frame de collage sans débordement est neutralisée (`TurnWindow`) pour qu'elle n'écrase pas la position ; `snapFrame` annulée au masquage/démontage, restitution différée annulée au démontage (`F-31`/`F-32`). Tests : `QA-2` corps à `512` + `scroll` **pendant** le masquage → `512` au retour (rouge avant : `+0`), `F-30` boîtes distinctes, gouttière `stroke-width: 2` sur `--line-2`. Preuve : `bun run test` × 2 → **72 fichiers, 866 passés, 1 todo (867), exit 0** ; `bun run typecheck` → **exit 0**. Résidus : contraste/géométrie en navigateur non mesurés, `AC-2`/`AC-6` non acceptés.
- 2026-11-23 — **D-0027 F-33/F-34** : capture du défilement factorisée (`remember`) avant ouverture depuis la **liste**, la carte, le crumb, le changement de vue et le remplacement de corps ; `ThreadBody` n'a plus de capture de secours, qui masquait un chemin oublié. Test `AC-2` liste : parent haut, `321` sans geste `scroll`, perte simulée sous `display:none`, `scroll` tardif, retour crumb → `321` et mêmes `.turn` (rouge avant : `+0`, vert après). `F-37` indentation de la carte corrigée. Preuve : `bun run test` × 2 → **72 fichiers, 867 passés, 1 todo (868), exit 0** ; `bun run typecheck` → **exit 0**. `AC-2` non déclaré accepté.
- 2026-11-23 — **D-0029 résidus R1/R2/R3** : **handles** — `ThreadBody` garde la poignée de sa restitution différée (`writeTimer`, annulée aussi quand une transition en remplace une autre) et `TurnWindow` celle de sa frame de mesure (`measureFrame`), les deux libérées au démontage **et** au masquage (`cancelFrames` pour les frames, `clearTimeout` pour le timer), la mesure s'abstenant sur un corps masqué ; **arêtes** — une **voie verticale par arête** (`laneX`) réparties dans le couloir gauche, donc plus aucun segment vertical colinéaire partagé, gouttière, `.map-node`/`.map-root` et contraste `--line-2` inchangés ; **profondeur 2** — test nommé. Tests : `R1 : le démontage annule la restitution différée et les frames en vol` (`src/screens/thread/thread-ui.test.tsx`), `R2 : deux arêtes distinctes n'ont aucun segment vertical colinéaire qui se recouvre` (`parts/SubagentMap.test.tsx`), `R3 : la profondeur 2 est indentée en liste et reliée à son parent réel en carte` (`subagents.test.tsx`). A/B mesuré : `R1` **rouge avant** (`expected false to be true` sur l'annulation), `R2` **rouge avant** (`root→a / root→b partagent x=8`), verts après ; `R3` vert avant comme après — le comportement était juste, le test est la preuve nommée. Preuve : `bun run test` → **72 fichiers, 870 passés, 1 todo (871), exit 0** ; `bun run typecheck` → **exit 0** ; `bun run build` → exit 0 (249 modules). Non prouvé : rendu navigateur (aucune capture), croisement d'arêtes perçu à l'œil.
- 2026-11-23 — **D-0029 fermeture des écarts du vérificateur** : `ThreadBody` annule `writeTimer` **au masquage** aussi — la clause « annulés au démontage **et** au masquage » ne tenait que pour les frames, le timer ne mourait qu'au démontage et au remplacement ; **test `R1` rendu non vacu** — contrôle positif d'une reprise planifiée **et** d'une frame de mesure demandée, annulation vérifiée au masquage puis au démontage, réarmement prouvé au retour. A/B mesuré, quatre poignées retirées une à une : `R1` **rouge** sans annulation du timer au masquage (exit 1, `:942`), sans annulation au démontage (exit 1, `:956`), sans `cancelFrames` au masquage (exit 1, `:943`), sans `cancelFrames` au démontage (exit 1, `:957`) ; vert restauré après chaque. `src/structure.test.ts` avait tiré (254 > 250) : commentaire compacté, `ThreadBody.tsx` = **249 lignes**. Note de résidus `docs/context/subagents-residuals-state.md` **commitée** (`git ls-files --error-unmatch` → exit 0). Preuve : `bun run test` → **72 fichiers, 870 passés, 1 todo (871), exit 0** ; `bun run typecheck` → **exit 0**. Résidus : `AC-2`/`AC-6` restent à déclarer par le vérificateur ; aucune capture navigateur.
- 2026-11-23 — **D-0030 le réglage de largeur atteint le DOM**. `width.ts` expose `style()` en **objet** (`{}` si `undefined`, sinon `{ "--thread-copy": "<n>px" }`) et `Thread.tsx` le fusionne par **spread** : `Object.assign` sur la chaîne rendait des clés `"0"`,`"1"`,… et le fil restait à `80ch` = 706,562 px. Le repli `80ch` n'a **plus** de copie dans le code : il ne vit que dans `thread.css:13` (une seule source). Défaut adjacent corrigé : la mesure de départ du glissement vient de la scène visible (`.thread-stage`, repli `room()`), plus du corps racine masqué qui valait 0 et ramenait tout à 320 px ; delta ×2 et clamp `[320, room()]` inchangés. A/B mesuré sur `width.test.ts` avant réapplication du correctif : **4/4 rouges, exit 1** (`AC-1` `expected '' to be '900px'`, `AC-4` `expected '' to be '907px'`), **4/4 verts, exit 0** après. Gardes de plafond : `Thread.tsx` = **249** lignes (était 251, `structure.test.ts` et le test `D-0017` avaient tiré), assertion de repli de `thread-ui.test.tsx` réécrite (le défaut était cherché dans `width.ts`). Preuve : `bun run test` → **73 fichiers, 874 passés, 1 todo (875), exit 0** ; `bun run typecheck` → **exit 0** ; `bun run build` → exit 0. Non prouvé : largeur **peinte** en navigateur après réglage (aucune capture ; `AC-2` navigateur de D-0030 reste à faire).
- 2026-11-23 — **D-0031 identité de la rangée de sous-agent**. Ordre de la rangée : `icône → nom → libellé → pastille → statut`. `domain/subagents.ts` gagne `agentIcon` (table mot-clé → `IconName` existant, repli `bot`) et `agentHue` (hex `#RRGGBB` seulement) ; `transport/agents.ts` conserve `AgentSummary.color` et expose `listAgentColors` (sous-agents compris — `listAgents` les filtre) ; `agents-state.ts` lit l annuaire **une fois** par vie de module et expose `agentColor(agent)`. `SubagentRow.tsx` rend `Icon` (size 14) ou `GlyphSpinner` dans **le même** slot `.agent-head`, et ne pose `--agent-hue` en inline que pour un hex ; CSS `.agent-name { color: var(--agent-hue, var(--text-2)) }` (variable définie sur `.agent-row`), `.agent-task { color: var(--text-1); font-weight: normal }` avec troncature conservée, `.agent-head` en `--text-3`. Preuve : `subagent-row.test.tsx` **9 tests** (`AC-1`…`AC-6` + 2 projections pures) ; A/B mesuré : sources à `561b7b30d` → **9/9 rouges, exit 1**, rendu seul à `561b7b30d` avec logique neuve → **6 rouges / 3 verts, exit 1**, sources restaurées (hash CSS identique) → **34/34 verts sur 2 fichiers, exit 0**. `bun run test` → **74 fichiers, 883 passés, 1 todo (884), exit 0** ; `bun run typecheck` → **exit 0** ; `bun run build` → **exit 0** (`dist/assets/index-Cmmdw00E.js` 244,01 kB). Non prouvé : rendu **peint** en navigateur (aucune capture ; `AC-8` de D-0031 reste à faire par le vérificateur), et aucun agent du dépôt n est vérifié comme portant réellement un `color`.
- 2026-11-23 — **D-0032 feedback d'exécution horodaté**. La ligne `.thread-live` dit `Working…` sous la seconde, puis `Working for <formatDuration>` (formateur existant, aucun second format). `domain/thread.ts` gagne `workingSince(messages)` : `created` du dernier message **utilisateur**, sinon `startedAt` du premier pas du dernier message assistant, sinon `undefined` (l'appelant fournit l'instant d'apparition) — aucune horloge lue. `runtime.ts` gagne `createLiveClock(active)` (intervalle 1 s gardé par `working`, `onCleanup`, arrêt au repos, `createThreadClock` intact) et `createLiveFeed(active)` qui mémorise l'instant du passage à `busy` et l'efface au retour au repos ; `Thread.tsx` passe `live={liveFeed()}`, ordre DOM inchangé. Copie dans `streamCopy()` (`working`, `workingFor`), plus aucune chaîne littérale dans `ThreadLive`. CSS : `.thread-live:not(:empty) { margin-bottom: var(--space-3) }`, `:empty` conservé (aucune marge au repos, D-0020). Gardes : les 5 `not.toContain("Working…")` passent à `not.toContain("Working")` ; `:1635/:1664` passent aussi à `contains("Working")` car le repli `startedAt` (`1_000`) rend la durée réelle et non `Working…` — 2 assertions au-delà des 5 nommées. Preuve : `live-line.test.tsx` **4 tests** (AC-1, AC-2, AC-3, AC-5) + contrat `AC-4` dans `thread-ui.test.tsx` ; A/B sources rétablies → **5 rouges / 86 verts (91), exit 1** (4 `TypeError: createLiveFeed is not a function` + `règle absente du CSS : .thread-live:not(:empty)`), restaurées (6/6 hash SHA-256 identiques) → **96/96 sur 3 fichiers, exit 0**. `bun run test` → **75 fichiers, 888 passés, 1 todo (889), exit 0** ; `bun run typecheck` → **exit 0** ; `bun run build` → **exit 0** (249 modules, `index-BGrgkB7E.js` 244,80 kB). Plafond 250 : `model.ts` 249, `Thread.tsx` 249 (`structure.test.ts` vert ; deux commentaires redondants retirés pour tenir). Non prouvé : `AC-8` QA navigateur (capture pendant un run + mesure px bas de `.thread-live` ↔ haut du compositeur) — à faire par le vérificateur.
- 2026-11-23 — **D-0033 l'ancre de la ligne repart du run courant**. `domain/thread.ts` gagne `liveSince(flip, messages) = max(flip, workingSince(messages) ?? flip)` (pure, aucune horloge lue, `workingSince` inchangée) ; `runtime.ts` : `createLiveFeed` pose `since` **une seule fois par épisode**, au passage `busy` faux→vrai, et l'efface à la retombée — plus aucun recalcul à l'arrivée d'un message, c'est ce recalcul qui faisait passer `40m 53s` à `2s` en QA ; seule exception, la **première évaluation** (page rouverte en plein run, où la date serveur reste la seule vraie). **Gel diagnostiqué et corrigé** : `createLiveClock` relit l'heure à chaque reprise ; sans cela un `busy` qui bat plus vite que la seconde (`activity.ts:20`) recrée l'intervalle avant qu'il ne tire, et l'heure rendue reste celle du dernier tick (QA : figé `1m 08s` ~11 s, puis `1m 26s`). Tests `live-line.test.tsx` **+6** : `AC-1` ancre d'un tour à ‑40 min absente, `AC-2` dix relevés à 400 ms monotones avec message en cours d'épisode, `AC-3` deux épisodes (le second repart de 0), `AC-4` envoi optimiste ≤ 2 s sans saut, `AC-5` unitaires `liveSince` + épisode gelé + remise à zéro, `AC-6` battement ≥ 6 valeurs distinctes, `AC-6b` horloge non figée sous battement. A/B mesuré : `runtime.ts` à `000b4131d`, `domain/thread.ts` corrigé → **5 rouges / 6 verts, exit 1** (`expected 'Working for 40m 00s' not to contain '40m'`, `expected 0 to be greater than or equal to 2401000`, `expected 60000 to be less than or equal to 2000`, `expected 'Working…' to be 'Working for 4s'`, `expected 3000 to be 8000`) ; les deux fichiers à `000b4131d` → **5 rouges, exit 1** (`TypeError: liveSince is not a function`) ; sources restaurées (SHA-256 identiques, `runtime.ts EC8E90AD…`, `thread.ts 2E01469D…`) → **11/11, exit 0**. `AC-4` et `AC-6` sont verts aussi avant le correctif : ils ne discriminent pas le défaut, l'A/B repose sur `AC-1/2/3/5/6b`. Preuve : `bun run test` → **75 fichiers, 895 passés, 1 todo (896), exit 0** ; `bun run typecheck` → **exit 0** ; `bun run build` → **exit 0** (249 modules, `index-DBAHlaCZ.js` 244,90 kB) ; `structure.test.ts` vert, plafond tenu (`runtime.ts` **246**, `model.ts` 250, `Thread.tsx` 250). Résidus : un `busy` qui bat plus vite que ~1 s fait **repartir** la durée du dernier front — plus de gel, mais la durée recule au passage à `false` — la composition de `busy` (`activity.ts:20`) est hors périmètre ; `AC-8` QA navigateur (capture ~2 s puis ~8 s sur un run neuf) reste à faire par le vérificateur.
- 2026-11-23 — **D-0034 carte RAG executee, preuve par tests et A/B (HEAD `af116b205`)** : la vue Map devient un canevas a nœuds libres. `domain/subagents.ts` gagne `sourceNodes` (sommet stable `source:<libelle>`, compteur agrege, agents lecteurs) et `retrievalEdges` (une arete par couple agent/source, plafond 4) ; `delegationEdges` inchangee. `map-layout.ts` (boites 240x76 / 96x96, placement deterministe, `canvasSize`, `clampPosition`) et `map-positions.ts` (cle `webui:map-positions:<sessionId>`, lecture validee, orphelins ignores, reset) sont purs et sans DOM. `SubagentMap.tsx` : canevas `overflow:auto` deux axes, nœuds en `position:absolute`, glissement pointeur au motif `width.ts` avec **seuil de clic 3 px**, double-clic sur le fond = reset, aretes depuis les centres reels, `viewBox` = aire ; les trois calculs `gutter`/`corridor`/`laneStep` (source de `F-QA-02`) ont disparu. `MapSourceNode.tsx` : `button.map-source` carre, libelle tronque, compteur, **aucun `onClick`** (pas de cible de navigation) mais focusable et deplacable. `SubagentNode.tsx` reste un `button` : `Arrow*` 8 px, `Shift+Arrow*` 24 px, `Entree`/`Espace` ouvrent le chat, aucun `aria-grabbed`. CSS : `.subagents-map` canevas, `.map-root`/`.map-node`/`button.map-source` en absolu, `span.map-source` (pastilles internes) distinct de `button.map-source` (sommet), `.map-edge.is-retrieval` en `stroke-dasharray` sur le meme jeton `--line-2`, commentaire `thread.css:1801` remplace par la regle du canevas libre, aucun `@keyframes`/`zoom`/`pan`. Preuves : `bun run test` → **75 fichiers, 901 passes, 1 todo (902), exit 0** ; `bun run typecheck` → **exit 0** ; `bun run build` → **exit 0** (`index-vikpCrEm.js` 249,46 kB) ; `structure.test.ts` vert (`SubagentMap.tsx` 202, `SubagentNode.tsx` 140, `map-layout.ts` 106, `map-positions.ts` 100, `MapSourceNode.tsx` 78, `domain/subagents.ts` 291 — non scopes). A/B mesure : implementation revenee au HEAD (hashes `a2e320d6`/`093096ca`/`75cef110`/`d80dd02c`) + nouveaux tests → **11 rouges / 2 verts, exit 1** ; sources restaurees (hashes `b303c61e`/`5697894d`/`80175e3b`/`e98f6f11`) → **13/13, exit 0**. `subagents.test.tsx:898` restreint a `:not(.is-retrieval)` pour que `AC-6` garde son ensemble de delegation. Ecart : `.map-source` est desormais ambigu entre la pastille interne (`span`) et le sommet (`button`) — distingues par la balise, aucun renommage pour ne pas casser `subagents.test.tsx:920`. Interdit tenu : captures non commitees, aucun push, `docs/DECISIONS.md` et `packages/webui/AGENTS.md` intacts.

- 2026-11-23 — **D-0035 duree et visibilite depuis le debut du tour en cours (commit `a807db572`)** : `domain/thread.ts` remplace `workingSince`/`liveSince(flip, …)` par `turnStartedAt(messages)` — `created` du dernier message assistant sans `completed`, sinon `created` du dernier message utilisateur, sinon `startedAt` de son premier pas, sinon `undefined` ; plus aucun plancher `busy`, donc plus de `Math.max`. `turnInProgress(messages)` rend la visibilite depuis la meme source : vrai tant que le dernier message assistant n'a pas `completed`, ou quand le dernier message est un `user` (envoi optimiste). Les deux sont pures, sans horloge. `runtime.ts#createLiveFeed` ne memorise plus d'ancre : `since` = `turnStartedAt` et `working` = `turnInProgress(...) || (busy && since === undefined)` — `busy` ne sert plus qu'a la fenetre d'envoi optimiste, la ligne reste donc visible pendant un run d'outil (`F-QA-23`) et disparait des `completed` (`F-QA-21`), sans recul ni redemarrage quand `busy` bat (`F-QA-20`). `Thread.tsx` inchange (249 lignes) : il passait deja `live={liveFeed()}` a `ThreadLive`, ordre DOM identique. `live-line.test.tsx` reecrit : `D-0032` AC-1/AC-2/AC-5 conserves, `D-0035` AC-1..AC-6 nommes, deux tests unitaires de projection, `AC-6b` (horloge) garde. Preuves : `bun run test` → **75 fichiers, 905 passes, 1 todo (906), exit 0** ; `bun run typecheck` → **exit 0** ; `bun run build` → **exit 0** (`index-BSZwBrhZ.js` 249,52 kB) ; `structure.test.ts` → **5/5, exit 0** ; comptages `runtime.ts` 235, `Thread.tsx` 249, `model.ts` 249 (`domain/thread.ts` 445, hors garde comme note en D-0033). A/B mesure : sources de production revenues au parent (hashes `5dc8a3272`/`68f9c0e889`) → **7 rouges / 5 verts, exit 1** (AC-1, AC-2, AC-3, AC-5, AC-6 + les deux projections pures) ; restaurees (hashes `cc1940456`/`d6c64ee37`) → **12/12, exit 0**. Ecart : les fixtures `seedLive` et la bascule `busy → idle` de `thread-ui.test.tsx` datent desormais `completed` (un repos reel a recu `time.completed`) — **aucune assertion de garde touchee**, `87/87` verts. `AC-8` (QA navigateur, ecart <= 2 s entre duree affichee et `created`) **non rejoue ici** : il reste au verificateur. Interdits tenus : `formatDuration`, la copie, la marge `:not(:empty)`, `createLiveClock`, la carte, les captures, `docs/DECISIONS.md` et `packages/webui/AGENTS.md` intacts, aucun push.
- 2026-11-23 — **D-0036 la ligne se ferme sur le tour** : `domain/stream.ts` (`case "message"`) recopie `completed` — que `putMessage` conservait deja, et que la reduction jetait (cause mesuree de `F-QA-30`) — et `putMessage` rend `compaction` collant, sans quoi `domain/thread.ts` ne pouvait pas replier un tour de resume. `domain/thread.ts` : `turnStartedAt` = `created` du **premier** assistant posterieur au dernier `user` (repli `startedAt` de son premier pas, puis `user.created`) — le serveur creant un assistant par iteration (`prompt.ts:2091-2106`), la duree ne repart plus (`F-V35-3`) ; `turnInProgress` = une reponse du tour sans `completed` **ou** dernier message `user`. `runtime.ts#createLiveFeed` : `working = turnInProgress(...) || status() !== "idle" || sending` (le statut couvre la fenetre inter-iterations) et `since` n'est lu que tant que le tour vit (`live`) — un tour fini, desormais date par son premier assistant, aurait sinon servi d'ancre au geste suivant (`40m 53s`, `F-QA-29`). `Thread.tsx`, `ThreadLive.tsx`, `formatDuration`, la copie, la marge `:not(:empty)` et `createLiveClock` inchanges. Tests nommes : `D-0036 — la fin du tour atteint le store` (`src/domain/stream.test.ts`, 2 tests par `toStreamEvent` + `applyEvent`, donc pas un etat fabrique), `D-0036 — la ligne se ferme sur le tour` (`src/screens/thread/live-line.test.tsx`, `AC-2` deux assistants / `AC-3` statut busy et dernier assistant fini / `AC-4` completed + idle / `AC-5` aborted), projection `turnStartedAt` etendue (ancre du premier assistant, `:262`). A/B mesure : sources de production au parent `a807db572` (SHA-256 `5EA7C499A9F1F6A5` / `50C8AD785CF72CC4` / `61C84A964669A621`) → **7 rouges / 24 verts (31), exit 1** (`expected undefined to be 9000` x2, `expected 'Working for 5s' to be 'Working for 30s'`, `expected '' to be 'Working for 10s'`, `expected -60000 to be -50000`, et `AC-4`/`AC-5` via `fromEvents`) ; apres correctif (`02143E3ECB9D9E62` / `9CE3A87AA556C01B` / `201B685DA470308A`) → **31/31, exit 0**. La suite a attrape une regression que la formule litterale de la decision provoquait : `thread-ui.test.tsx > L7 > un envoi parti avant tout statut serveur montre Working… (QA-1)` rouge (`expected '' to contain 'Working'`) parce qu'un tour fini fournit desormais une date et fermait la fenetre d'envoi — corrige par la garde `live`, **aucune assertion de garde touchee**. Preuves : `bun run test` → **75 fichiers, 911 passes, 1 todo (912), exit 0** ; `bun run typecheck` → **exit 0** ; `bun run build` → **exit 0** ; `structure.test.ts` → **5/5, exit 0** ; comptages `runtime.ts` **245**, `Thread.tsx` 249, `model.ts` 249 (`domain/stream.ts` 837 et `domain/thread.ts` 461 : `domain/` hors garde, comme note en D-0033). Residus : `AC-7` (QA navigateur — disparition <= 2 s apres `time.completed`, ecart d'ancre <= 2 s sur le premier assistant) **non rejoue ici**, il reste au verificateur ; `AC-4`/`AC-5` sont verts aussi avant le correctif via un etat fabrique — leur discrimination vient de `fromEvents`, pas de la garde elle-meme ; un `aborted` qui laisserait `status` a `busy` demanderait un delai de grace (decision suivante). Interdits tenus : `docs/DECISIONS.md`, `packages/webui/AGENTS.md`, les captures, aucun envoi distant.
