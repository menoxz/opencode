# Code mode — liste de NORME sourcée

Statut : **spécification de référence** pour l'implémentation du code mode dans opencodev2.
Date de collecte des sources : 2026-11-27. Toute NORME ci-dessous est rattachée à une source
officielle ou à la documentation du dépôt ; une NORME sans source est refusée.

Code mode = **un seul outil `run_code`** : le modèle écrit du code qui appelle les outils de la
session par un pont de capacités, au lieu d'un aller-retour modèle par outil. Le code s'exécute dans
un **processus enfant dédié**, jetable, tuable ; seuls la sortie console et la valeur retournée
reviennent dans le contexte du modèle.

## Sources

| Id | Source | Ce qui en est retenu |
|----|--------|----------------------|
| A1 | Anthropic, *Code execution with MCP: building more efficient agents* — https://www.anthropic.com/engineering/code-execution-with-mcp (canonique : https://www.anthropic.com/research/code-execution-with-mcp) | Deux coûts que le code mode adresse : surcharge des définitions d'outils et résultats intermédiaires dans le contexte ; outils présentés comme API de code ; divulgation progressive ; traitement/filtrage des données dans l'environnement d'exécution ; jusqu'à 98,7 % de tokens en moins sur le cas mesuré. |
| A2 | Anthropic Platform docs, *Programmatic tool calling* — https://platform.claude.com/docs/en/agents-and-tools/tool-use/programmatic-tool-calling | « allows Claude to write code that calls your tools programmatically within a code execution container » ; un seul script exécute les appels, filtre, et renvoie seulement ce qui est pertinent ; réduit les allers-retours et la consommation de tokens. |
| A3 | Anthropic Platform docs, *Code execution tool* — https://platform.claude.com/docs/en/agents-and-tools/tool-use/code-execution-tool | Exécution dans un « sandboxed container » ; limite d'exécution annoncée (90 s dans la description de version) ; persistance d'état REPL et programmatic tool calling depuis le bac à sable (versions récentes). |
| C1 | Cloudflare blog, *Code Mode: the better way to use MCP* — https://blog.cloudflare.com/code-mode/ | Convertir les outils en API TypeScript et demander au LLM d'écrire du code qui appelle cette API. |
| C2 | Cloudflare Agents docs, *Code Mode API reference* — https://developers.cloudflare.com/agents/api-reference/codemode/ | Un enregistrement d'exécution expose `status`, `code`, `log` (journal des appels d'outils), `result`, `error`, `logs` ; les erreurs de bac à sable sont rendues comme **valeurs de sortie d'erreur**, elles ne remontent pas en exception dans l'appel d'outil du modèle ; les connecteurs sont exposés comme globals du bac à sable. |
| H1 | Hugging Face smolagents, *Secure code execution* — https://huggingface.co/docs/smolagents/en/tutorials/secure_code_execution | Les agents de code donnent une agence nettement supérieure, donc un risque supérieur ; aucun bac à sable local n'est totalement sûr ; l'isolation robuste exige un environnement d'exécution séparé (E2B/Docker/Modal) ; garde-fous à l'exécution (imports, limites) et avertissement explicite. |
| H2 | Hugging Face smolagents, *What are agents?* (code agents) — https://huggingface.co/docs/smolagents/en/conceptual_guides/intro_agents | Un agent de code écrit ses actions sous forme de code plutôt que de JSON d'appels d'outils. |
| N1 | Node.js docs, `node:vm` — https://nodejs.org/api/vm.html | « The `node:vm` module is not a security mechanism. Do not use it to run untrusted code. » ; option `contextCodeGeneration` pour interdire la génération de code depuis des chaînes. |
| N2 | Node.js docs, `child_process` — https://nodejs.org/api/child_process.html | Isolation par processus, `kill`, contrôle des descripteurs et de l'environnement transmis. |
| B1 | Bun docs, *Node.js compatibility* — https://bun.sh/docs/runtime/nodejs-apis | `node:vm` : « Fully implemented, including vm.Script, vm.createContext … The timeout, breakOnSigint, cachedData, microtaskMode and codeGeneration options are supported. » |
| B2 | Bun docs, *Workers* — https://bun.sh/docs/runtime/workers | « The Worker API is still experimental (particularly for terminating workers). » → l'isolation d'exécution ne peut pas reposer sur un worker thread. |
| O1 | Dépôt opencodev2, docs officielles : `packages/web/src/content/docs/config.mdx` (clé `experimental`) et `permissions.mdx` | Les options expérimentales sont explicitement instables ; les permissions s'expriment en allow/ask/deny par outil et par motif. |

## NORME

Chaque NORME est normative (MUST), vérifiable, et porte sa preuve attendue. Le numéro est stable et
sert de référence dans le code et les tests (`NORME-XX` en commentaire).

| Id | Exigence (MUST) | Source | Vérification |
|----|-----------------|--------|--------------|
| NORME-01 | Le code mode est **désactivé par défaut** et ne s'active que par un opt-in explicite : `experimental.code_mode: true` dans la config, ou `OPENCODE_CODE_MODE=1/true`. Aucune activation implicite (pas d'activation par `OPENCODE_EXPERIMENTAL`). | O1 (expérimental = opt-in documenté), A2 (fonctionnalité bornée) | Test unitaire du résolveur `codeModeEnabled` : défaut faux, vrai par config, vrai par env, env prioritaire. |
| NORME-02 | Désactivé ⇒ `run_code` est **absent du catalogue d'outils et du prompt**, et aucun chemin d'exécution de code ne subsiste (pas de process enfant lancé). | O1, A1 (l'outil doit exister pour être utilisable) | Test : catalogue sans `run_code` quand le toggle est faux ; catalogue avec quand il est vrai. |
| NORME-03 | Le code mode a deux modes d'exposition. **Additif** (défaut) : il ajoute `run_code` sans retirer ni modifier les outils directs existants. **Exclusif** (`mode: "exclusive"`) : seuls `run_code`, `question`, `task` et `invalid` restent directs ; le pont expose alors tout le catalogue autorisé. Le mode exclusif retombe en additif si `run_code` n'est pas visible (mode `eval`, outil désactivé). | A1 (adoption progressive), O1 (stabilité), C1 (outils convertis en API) | Tests : `codeModeExclusive` (opt-in + visibilité), `filterExposedTools` (seuls les directs restent), catalogue additif inchangé à `run_code` près. |
| NORME-04 | La surface exposée au code est **exactement le catalogue autorisé pour le step** (permissions deny/ask, mode sécurité, agent, outils désactivés), moins `run_code` lui-même. En mode additif c'est le sous-ensemble visible du modèle ; en mode exclusif c'est le catalogue complet, puisque le modèle ne voit plus que `run_code` + les outils d'interaction. Aucun outil refusé ne doit être joignable. | C2 (connecteurs = globals du bac à sable), O1 (permissions par outil) | Tests du pont : ids hors catalogue refusés, récursion refusée, options/marqueur transmis ; tests du mode exclusif (catalogue exposé réduit, pont complet). |
| NORME-05 | Chaque appel imbriqué traverse **le même pipeline qu'un appel direct** : validation du schéma de l'outil, résolution de permission (allow/ask/deny), hooks plugin avant/après, garde-fous de session — puis renvoie le texte de sortie de l'outil. | A1, C2, O1 | Test d'intégration du pont avec un faux outil : les hooks et l'`ask` sont appelés ; arguments invalides = erreur structurée. |
| NORME-06 | Le code s'exécute dans un **processus enfant dédié** (pas dans le processus serveur) : l'échec, la boucle infinie ou la surconsommation ne peuvent pas bloquer le serveur. Le processus enfant est tuable et n'est jamais réutilisé entre deux appels. | N1 (vm ≠ sécurité), N2 (isolation processus), B2 (worker non fiable pour terminer), H1 (séparation d'exécution) | Test : `while(true){}` est tué au timeout, le test parent reste réactif ; deux appels = deux processus. |
| NORME-07 | Le bac à sable est **à capacités** : ni `process`, ni `require`/`import`, ni système de fichiers, ni réseau, ni `Bun`/globals hôtes ; `codeGeneration` (strings/wasm) désactivé ; seuls les outils du pont, `console` et les intrinsèques ECMAScript sont accessibles. | N1 (`contextCodeGeneration`), C2 (globals explicites), H1 (moindre privilège) | Test : `process`, `require`, `fetch`, `Bun` sont indéfinis ; l'évasion via `constructor` est bloquée par `codeGeneration.strings: false`. |
| NORME-08 | L'exécution est **bornée** : timeout mural configurable (défaut 60 s, plafond 300 s), plafond d'appels imbriqués (défaut 50), plafond de lignes/octets de logs, plafond de taille de la valeur retournée. | A3 (limite d'exécution), H1 (garde-fous), C2 (journal borné) | Tests aux bornes : timeout, dépassement d'appels, troncature des logs et de la valeur. |
| NORME-09 | La sortie est **filtrée** : seuls les logs capturés et la valeur retournée (sérialisée JSON, bornée) entrent dans le contexte ; les résultats intermédiaires des outils n'y entrent pas. | A1, A2, C2 | Test : trois appels d'outils avec gros résultats ⇒ la sortie de `run_code` ne contient que ce que le code a imprimé/retourné. |
| NORME-10 | Les erreurs sont des **valeurs** : erreur de syntaxe, timeout, appel d'outil refusé, exception du code produisent une sortie d'erreur structurée (nom, message, type) et ne font pas échouer le step du modèle de façon opaque. | C2 (erreurs de bac à sable = variantes de sortie), H1 | Tests : syntaxe invalide, outil refusé, exception non capturée, timeout ⇒ sortie lisible et non-crash. |
| NORME-11 | **Traçabilité** : le résultat porte le journal des appels imbriqués (outil, ok/erreur, durée), et `run_code` est soumis au garde-fou anti-répétition existant comme n'importe quel outil. | C2 (journal `log`), O1 | Test : métadonnées du résultat listent les appels ; deux appels identiques et improductifs sont freinés par le garde-fou existant. |
| NORME-12 | **Annulation** : l'abandon du step (AbortSignal) tue le processus enfant et interrompt les appels imbriqués en cours. | N2 (kill), A3 (exécution bornée) | Test : abort pendant une exécution ⇒ le processus enfant est terminé et le résultat est une annulation. |
| NORME-13 | **Mode sécurité** : `run_code` est un outil gaté comme `shell`/`write` : absent en mode `eval`, et en mode `cli-batch` soumis à la même condition que `write`/`shell` (`forceWriteTools`). | O1 (`SECURITY_GATED_TOOLS` documenté), N2/H1 (exécution de code = pouvoir) | Test : appartenance à `SECURITY_GATED_TOOLS` + test de catalogue par mode. |
| NORME-14 | **Coût de prompt maîtrisé** : description stable (cache-friendly), sans dump de tous les schémas d'outils ; la liste des outils joignables est découvrable à l'exécution (`tools.list()`). | A1 (divulgation progressive), O1 (préfixe système mis en cache) | Test : la description est une constante (même octets entre deux sessions) et `tools.list()` renvoie le sous-ensemble. |
| NORME-15 | **État REPL non persistant en v1** : chaque `run_code` est un processus neuf, sans état partagé. Toute persistance d'état est hors périmètre et ne doit pas être simulée. | A3 (la persistance REPL est une capacité de version récente), C2 (enregistrement d'exécution par run) | Test : une variable définie dans un appel n'existe pas dans le suivant. |

## Périmètre

Inclus : toggle, outil `run_code`, pont d'outils locaux + MCP visibles, bac à sable processus, bornes,
erreurs, journal, documentation, tests.

Hors périmètre v1 (écarts assumés, à documenter dans le code) :
- persistance REPL / multi-tour dans le même bac à sable (NORME-15) ;
- bac à sable conteneurisé ou distant (E2B/Docker) : nous isolons par processus local, avec les
  garde-fous de capacités décrits ; l'isolation n'est pas un conteneur (H1) ;
- filtrage sémantique des résultats par un modèle intermédiaire (A1 laisse le choix) ;
- télémétrie OTel dédiée.

## Preuve d'acceptation

L'implémentation est acceptée si : `bun test` des fichiers `run-code*` et du bloc catalogue
passe, `bun run typecheck` ne produit aucune erreur nouvelle, et chaque NORME est couverte soit
par un test nommé, soit par une revue indépendante explicite (la couverture réelle est listée
ci-dessous, sans survente).

## Implémentation

| Élément | Fichier |
|---------|---------|
| Protocole filaire, bornes, sérialisation, formatage de sortie (pur) | `packages/opencode/src/tool/run-code-protocol.ts` |
| Résolution du toggle et du budget | `packages/opencode/src/tool/run-code-config.ts` |
| Worker isolé (vm à capacités, bootstrap à closure, pas d'état) | `packages/opencode/src/tool/run-code-worker.ts` |
| Parent : spawn, protocole, pont, watchdog, kill | `packages/opencode/src/tool/run-code-runtime.ts` |
| Outil `run_code` | `packages/opencode/src/tool/run-code.ts` + `run-code.txt` |
| Interception CLI du worker | `packages/opencode/src/index.ts` (`isWorkerInvocation`) |
| Pont de capacités (sous-ensemble visible, pipeline réel) | `packages/opencode/src/session/tools.ts` (`invokeTools`) |
| Gating + câblage catalogue | `packages/opencode/src/tool/registry.ts`, `security.ts`, `config/config.ts`, `effect/runtime-flags.ts` |
| Documentation utilisateur | `packages/web/src/content/docs/config.mdx` (section *Code mode*) |

Activation : `experimental.code_mode` (`true` ou `{ enabled, timeout_ms, max_tool_calls }`) ou
`OPENCODE_CODE_MODE=1`. Désactivation : retirer l'option / ne pas poser la variable —
l'outil disparaît du catalogue et du prompt, aucun worker n'est lancé.

### Preuve exécutée (2026-11-27)

- `bun test src/tool/run-code-protocol.test.ts src/tool/run-code-sandbox.test.ts src/tool/code-mode-bridge.test.ts src/tool/run-code-tool.test.ts` : **71 pass / 0 fail**
  (dont : globals hôtes absents, évasion `constructor` bloquée par `codeGeneration.strings:false`,
  **capture de fonctions hôtes par prototype sandbox surchargé bloquée** (trois vecteurs :
  `Array.prototype.map` surchargé, hook `util.inspect.custom`, `Promise.prototype.then` surchargé
  — chacun validé par mutation : le test échoue si le code vulnérable est réintroduit), **canal de
  complétion sandbox→hôte** (l'hôte n'adopte plus aucune promesse sandbox), **hook
  `util.inspect.custom` neutralisé**, **décodage UTF-8 incrémental** sur une frontière de chunk,
  timeout synchrone et asynchrone avec kill du processus, budget d'appels journalisé, logs bornés,
  valeur tronquée signalée, annulation, statelessness, vrai point d'entrée CLI).
- `bun test test/tool/registry.test.ts -t 'code mode catalogue'` : **5 pass / 0 fail**
  (défaut, flag env, config, gate `cli-batch`, mode `eval`).
- `bun run typecheck` : **0 erreur**. Les deux erreurs préexistantes de
  `test/session/injection-format.test.ts` (import d'un parseur webui supprimé au refactor
  a46b194c6) sont corrigées : le contrat de format est désormais figé en goldens exacts.
- `bun test test/tool/registry.test.ts` : **29 pass / 0 fail** (le timeout du test de chargement
  de plugin, préexistant et flaky sous charge — ~5 s seul, >20 s en suite — est relevé à 60 s).

### Revue indépendante (2026-11-27) et corrections

Une revue par sous-agent à contexte frais a trouvé un **BLOQUANT réel, confirmé par exploitation** :
des fonctions du realm hôte atteignaient du code sandbox via `values.map(formatLogValue)` (méthode
surchargée dans le sandbox) et via le hook `util.inspect.custom` (l'option `inspect` hôte était
passée en 3ᵉ argument). `codeGeneration.strings:false` ne protège que le realm sandbox : la valeur
hôte donnait le `Function` hôte, donc `process`, `fs`, `child_process`.

Corrigé, avec tests de régression : boucle d'index hôte au lieu de méthodes sandbox, intrinsèques
hôtes capturés au chargement, `inspect(..., { customInspect: false })`, sérialisation durcie
(intrinsèques hôtes, `Date`), et — après une seconde passe de revue — **plus aucune adoption
d'une promesse sandbox par l'hôte** : le programme se termine par un canal de complétion
(`bridge.complete`) déclenché depuis une closure du bootstrap, l'hôte n'appelle que des promesses
hôtes (`completed`/`deadline`). Plus les points importants de la revue :

- décodage UTF-8 incrémental côté worker (I1) ;
- les appels imbriqués ne passent plus par la déduplication/présence de contexte : un programme
  reçoit de vraies E/S, et ses cibles ne revendiquent pas de slot que le modèle n'a jamais vu (I2) ;
- journal des appels refusés, valeur tronquée signalée, `classifyError` qui ne peut plus jeter,
  `ask` imbriqué abandonné quand le sandbox est tué, id d'appel synthétique unique, `stdin` error
  handler (mineurs de la revue) ;
- détection du worker renforcée par le marqueur d'environnement (l'arg seul ne suffit plus).

### Couverture par NORME (honnête)

| NORME | Couverte par |
|---|---|
| 01 activation | test unitaire du résolveur (défaut, flag, config) |
| 02 absent si off / 03 additif / 13 gating | tests catalogue du registre (dont `eval`, `cli-batch`) |
| 04 sous-ensemble | tests unitaires du pont (`code-mode-bridge.test.ts`) : ids sans `run_code`, refus hors sous-ensemble, refus de récursion |
| 05 pipeline | tests du pont : arguments/options/abort/marqueur transmis au wrapper, ids synthétiques uniques, normalisation du résultat ; contrat outil testé de bout en bout avec un worker réel |
| 06 processus/kill | tests timeout synchrone/asynchrone, abort, point d'entrée réel |
| 07 capacités | corpus adversarial (globals internes, prototypes sandbox, `inspect`, `prepareStackTrace`/CallSite, espèce de promesse, Proxy/toString, thenable hostile) + régressions validées par mutation |
| 08 bornes | tests clamps, timeout, budget, logs, valeur tronquée |
| 09 sortie filtrée | test : les sorties intermédiaires n'entrent pas, valeur tronquée signalée |
| 10 erreurs-valeurs | tests syntaxe, throw, timeout, outil refusé |
| 11 traçabilité | journal présent + refus journalisés ; frein anti-répétition hérité de `Tool.define` |
| 12 annulation | test abort → kill → `AbortError` |
| 14 coût prompt | description constante testée ; `tools.list()` testé |
| 15 sans état | test statelessness |

### Garanties vérifiées (état 2026-11-27)

1. **Aucun contournement de capacités connu.** Quatre passes de revue indépendante ont exploité
   puis fermé, dans l'ordre : adoption de promesse sandbox, capture par prototype surchargé, hook
   `util.inspect`, puis **chaîne de prototype du global** (`vm.createContext({})` exposait
   `Object.prototype` hôte : `globalThis.constructor.constructor`, `__defineGetter__.constructor`,
   `hasOwnProperty.constructor` atteignaient le `Function` hôte). Le global sandbox est désormais
   créé avec `Object.create(null)`.
   Le corpus adversarial automatisé couvre en plus : globals internes (`__adopt`, `__runScript`,
   `__bridge`), `Array.prototype` surchargé, espèce de promesse, `Error.prepareStackTrace`/CallSite
   (hook verrouillé non configurable), Proxy/`Symbol.toPrimitive`, getters qui jettent, thenable
   hostile, forgery d'un frame `done` par le constructeur global. Chaque correctif a un test de
   régression **validé par mutation** (le test échoue si le code vulnérable est réintroduit).
2. **Aucune élévation de privilège par construction.** `run_code` est gaté exactement comme `bash`
   (retiré en `eval`, gate `cli-batch`), le worker n'hérite d'aucun secret (environnement en
   allowlist) et le pont n'expose que les outils déjà visibles du modèle. Même une hypothétique
   évasion `node:vm` inconnue resterait confinée au processus worker, avec les pouvoirs que
   l'utilisateur a déjà accordés à l'outil shell — il n'y a pas de capacité supplémentaire à
   atteindre. La borne de sécurité réelle est le processus (N1/N2/B2) ; le vm est la couche de
   réduction d'API, pas la frontière.
3. **Pas de binaire deviné.** Si le processus courant n'est ni un binaire opencodev2 ni un checkout
   source, le worker n'est pas lancé : l'outil renvoie une indisponibilité structurée (NORME-10)
   au lieu de chercher un `opencodev2` du PATH.
4. **Ids de gate corrigés.** `SECURITY_GATED_TOOLS` et `JevGuard.DEFAULT_PERMISSIONS` portaient
   l'id obsolète `"shell"` (l'outil s'appelle `"bash"`, la clé de permission aussi) : `bash`
   échappait au mode `eval` et au garde Jev legacy. Corrigé, avec assertions dédiées.
5. **Bridge et contrat outil testés.** `code-mode-bridge.test.ts` couvre le sous-ensemble
   joignable, les refus, les options transmises et la normalisation ; `run-code-tool.test.ts`
   couvre de bout en bout (worker réel) logs/valeur/journal, échec d'outil, attachments bornés,
   timeout et indisponibilité de runtime.
6. **Sortie maîtrisée.** Seuls logs + valeur retournée entrent dans le contexte (NORME-09) ; la
   troncature est signalée ; les attachments d'un outil imbriqué sont bornés à 5 et traversent
   `run_code` pour que le modèle voie une image rendue (extension explicite de NORME-09).
7. **Coût mesuré.** En checkout source, le worker est lancé directement (~0,35–0,4 s par appel,
   mesuré par les tests) au lieu du point d'entrée CLI (~2–4 s) ; en binaire compilé, seule
   l'initialisation du binaire s'ajoute. Budgets : 60 s / 50 appels / 20 k caractères de logs /
   16 k de valeur, tous réglables et clampés.
8. **Stateless par norme.** Chaque run est un processus neuf (NORME-15) : aucune variable ne
   survit, aucune donnée REPL n'est simulée.
9. **Contenue et observable.** Un worker qui meurt avant de répondre (crash, OOM) produit une
   erreur structurée `WorkerError` — jamais un blocage du serveur ; les primitives bloquantes
   (`Atomics.wait`) sont bornées par le timeout et la mise à mort du processus. Les piles d'erreur
   sont vides par défaut (limite d'erreur mise à 0 au bootstrap). Un programme qui relève
   explicitement `Error.stackTraceLimit` peut lire des chemins d'installation dans une pile :
   c'est une **information**, pas une capacité (process/fs/réseau restent inaccessibles, vérifié
   par test) ; JSC n'offre pas de verrou de cette limite qui soit à la fois honoré et non
   contournable, et cette surface est documentée comme propriété, pas comme défaut de capacité.
10. **Suite verte, typecheck à 0 erreur, pas de flakiness connue.** Le timeout d'un test préexistant
   de chargement de plugin (20 s sous charge de fichier complet, ~5 s seul) est relevé à 60 s ; le
   test croisé d'injection qui importait le parseur webui supprimé est remplacé par des goldens
   exacts du contrat de format.
