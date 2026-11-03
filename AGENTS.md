# AGENTS.md — opencode-fork

Scope: ce dépôt. Conduite générale = fichier global. Règles détaillées = skills `fork-*` (§ ci-dessous), **chargées à l'usage**, pas injectées ici.
Mesures, recettes, bases d'échecs : `docs/HARNESS.md` (non injecté) — lire quand une ligne porte `(H)`.
Ne pas recopier ce que le harnais injecte déjà : descriptions d'agents et d'outils, échecs récurrents, capacités dégradées. Ni l'inventaire — il dérive.

## Invariants

- Vérifier avant d'affirmer : commande + exit, test, mesure. Un chiffre sans mesure est une opinion.
- Aucune action irréversible ou externe (push, delete, deploy, publish, send) sans accord explicite dans la conversation.
- `push` ⇒ `git.exe push` (pwsh casse `#force`).
- Commit dès qu'un changement est cohérent et vérifié ; ne pas finir sur du travail fini non commité ; `.opencode/tasks.json` est gitignoré ⇒ jamais dans un commit.
- Une règle sans artefact dérive : la doubler d'un contrôle, d'une permission ou d'un test.
- Une version publiée **par lot** : un build + redéploiement par micro-correctif coûte plus que son gain (neuf versions le 2026-10-23) ⇒ grouper les correctifs, puis publier une fois.

## Déclencheurs — liberté d'exécution et barre

Un adjectif seul (`parfait`, `maximal`, `exhaustif`) ne déclenche rien : non borné ⇒ satisfait par de la longueur. Ces six syntagmes sont **bornés** : chacun lève une contrainte nommée et impose une preuve. Ils se cumulent.

| Déclencheur | Lève | Impose |
|---|---|---|
| `carte blanche` | la demande de confirmation | agir sans ask ; jamais sur irréversible/externe (push, delete, deploy, send, pay) |
| `prouve-le` | l'affirmation sans contrôle | mesure, commande + exit, capture, test — sinon écrire « non vérifié » |
| `réécris s'il le faut` | l'attachement au code existant | le correctif ne peut pas être un patch : réécrire la fonction, le fichier, la section |
| `prends les décisions, je tranche après` | les questions bloquantes | décision + raison en une ligne, dans le rapport |
| `zéro raccourci` | les bouchons | aucun TODO/stub/valeur en dur/commentaire qui explique le quoi |
| `niveau production` | la barre « ça passe » | états vide/chargement/erreur, clavier complet, preuve relue avant commit |

Déclencheur actif ⇒ le rapport le **nomme** et montre la preuve correspondante ; sans preuve, la règle n'a pas tiré.

## Skills du dépôt — charger avant d'agir

Skill créée en cours de session dans une racine déjà surveillée (globale ou projet) ⇒ visible aussitôt par `skill`/`skill_search`, édition de contenu comprise (mesuré 2026-10-23 : 197→199, sonde classée #1, `MARKER-V2` relu).
Racine créée APRÈS démarrage (`<projet>/.opencode`) ⇒ surveillée seulement après re-arm d'un reload (`index.ts:507`) ; catalogue injecté au prompt ⇒ tour utilisateur suivant.

| Domaine | Skill | Déclencher quand |
|---|---|---|
| Tests, typecheck, A/B | `fork-tests` | lancer ou écrire un test, échec, `--timeout`, `perf-guard` |
| API, config, sqlite, fins de ligne | `fork-server-api` | route, config, fournisseur, `session_message.seq`, CRLF/LF, `matter` |
| Écrans et flux | `fork-webui` | composant, SSE, deltas, `API_PREFIXES`, style, picker |
| TUI et CLI | `fork-tui-cli` | rendu d'outil, file de prompts, `toolExitCode`, capture |
| Publication, npm, binaire | `fork-release-npm` | publish, version, install, plateforme, GitHub Actions |
| Rien ne répond | `fork-troubleshooting` | page muette, port pris, dialog bloquant, CDP |

## Repères

- Version : `docs/releases/<version>/` ; `PROGRESS.md` est la **seule** autorité de statut.
- Mise à jour de ce fichier : action à faire **maintenant** seulement, une ligne ; le détail va dans la skill du domaine ou `docs/HARNESS.md`.
