# État zéro de la webui — 2026-11-03

Décision de l'utilisateur : **tout l'existant est supprimé**, sauf les dossiers de la nouvelle
architecture, et la reconstruction repart de là. Motif : l'architecture précédente n'était pas
réparable par lots — chaque retrait partiel laissait un fichier cassé, chaque correction rétablissait
la conception d'avant.

Ce document constate l'état, pas une intention.

## Ce qui survit

| Élément | Contenu | Pourquoi |
|---|---|---|
| `src/tokens.css` | 3 blocs `:root`, 6 849 octets | la palette `neutral-bluish` relevée dans l'application DeepSeek Harness, les rôles `--bg-*` / `--text-*` / `--line-*`, l'échelle d'espacement et de rayons fermées (ADR-011), les tailles en `rem`. **Mesuré, pas décoratif** : c'est la seule partie du code historique dont la valeur est vérifiée. |
| `src/base.css` | socle du document | fond, texte, police, conteneur. Ajouté après la purge : sans lui, les jetons existaient mais rien ne les appliquait. |
| `src/ui/` | `panel.tsx`, `sheet.tsx`, `ui.css`, `ui.test.tsx` | les deux primitives du contrat, avec leurs tests de comportement (tabulation piégée, `Échap`, retour de focus). |
| `src/screens/AGENTS.md` | politique de création d'écran | la règle qui rend un écran borné : responsabilité, entrées, sorties, communications, plafond de 250 lignes. |
| `src/structure.test.ts` | contrat de structure | plafond de taille, un composant par fichier de `parts/`, imports inter-couches interdits, `model.ts` non réactif. |
| `src/styles.contract.test.ts` | contrat des valeurs littérales | aucune couleur, taille ou rayon hors jeton ; tout jeton référencé est défini ; aucune teinte de famille sur du texte. |
| `src/tokens.test.ts` | contrat des échelles | espacements et rayons fermés (repointé sur `tokens.css`). |
| `src/app.tsx`, `src/index.tsx` | coquille minimale | permet à `vite` de servir une page pendant la reconstruction. N'est pas une maquette. |

## Ce qui est supprimé — 57 fichiers

**L'interface ad hoc** : `app.tsx` (2 901 l., remplacé par une coquille), `components.tsx` (1 775 l.,
29 composants), `picker.tsx` (542 l.), `providers.tsx` (478 l.), `trajectory-view.tsx` (390 l.),
`folder-browser.tsx` (126 l.), `icons-gallery.tsx` (120 l.), `icons.tsx` (267 l.),
`src/screens/settings/` (11 fichiers, la conception rejetée).

**La couche métier** : `view-model.ts` (1 383 l.), `settings.ts` (876 l.), `trajectory.ts` (267 l.),
`sessions.ts` (250 l.), `markdown.ts` (436 l.), `injections.ts` (231 l.), `stream-sync.ts` (234 l.),
`composer-keys.ts` (166 l.), `plan.ts` (161 l.), `config.ts` (151 l.), `events.ts` (142 l.),
`activity.ts` (108 l.), `folders.ts` (85 l.), `columns.ts` (82 l.), `attachments.ts` (82 l.),
`tool-icons.ts` (74 l.), `auth.ts` (55 l.), `client.ts` (51 l.), `nav.ts` (47 l.), `time.ts` (39 l.),
`clipboard.ts` (38 l.).

**Les feuilles de style** : `styles.css` (4 435 l.) — seuls ses blocs `:root` ont été récupérés.

**Les tests associés** : 30 fichiers, 686 cas. Ils mesuraient une interface qui n'existe plus.

## Ce que la purge a cassé, et qui a été réparé

| Défaut | Constat | Correction |
|---|---|---|
| `tokens.css` supprimé juste après sa création | la boucle de purge ne l'avait pas dans sa liste de survie | ré-extrait de `styles.css` à `7601a8cca` |
| `screens/settings/` importait des modules supprimés | `../../settings`, `../../../config`, `../../icons`, `../../picker` | cet écran est supprimé aussi — sa conception avait été rejetée |
| `structure.test.ts` exigeait un ensemble non vide | `screens/` n'a plus que `AGENTS.md` | la garde attend le premier écran au lieu d'échouer sur du vide |
| `body` sans fond ni couleur | page noire sur blanc alors que le thème est sombre — **vu à l'écran, invisible au typecheck** | `src/base.css` applique les jetons au document |
| `index.html` liait deux fois `tokens.css` | ajout en deux passes | dédoublonné |

## Restauration

L'état complet d'avant la purge est le commit **`7601a8cca`** :

```
git checkout 7601a8cca -- packages/webui
```

Rien n'est perdu : les 18 000 lignes et les 686 tests sont dans l'historique, et le présent document
dit exactement ce qu'ils contenaient.

## Ce qui reste à réécrire

Dans l'ordre d'ADR-014, chaque étape avec son critère de sortie :

1. **`transport/`** — SSE, HTTP, SDK. Aucun JSX. Critère : le fil reçoit des événements sans qu'aucun
   composant ne connaisse une route.
2. **`domain/`** — les projections pures : un événement devient ce qui doit être affiché. Critère :
   testable sans DOM.
3. **`screens/thread/`** — `model.ts` (densité), `parts/` (un fichier par partie), `Thread.tsx`
   (assembleur). Critère : moins de 2 000 nœuds, contre 4 878 avant.
4. **`ui/`** — les sept primitives restantes : `Table`, `Select`, `Tooltip`, `Row`, `Chip`, `Field`,
   `Button`. Critère : chacune arrive avec son test et **un usage migré**.
5. **`screens/settings/`** — reconçu, pas repris : c'est l'écran qui a motivé la remise à zéro.

## Ce que la purge n'a pas changé

`packages/opencode` n'est pas touché : le serveur, ses routes et ses données sont intacts. Seule
l'interface a été remise à zéro.
