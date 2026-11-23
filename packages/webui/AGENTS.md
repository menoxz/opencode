# AGENTS.md — packages/webui

Périmètre : **ce paquet seulement**. Conduite générale = `../../AGENTS.md` ; référence visuelle =
`docs/web-ui/REFERENCE-DSH.md` ; architecture = `docs/adr/ADR-014-webui-architecture.md` ; contrat des
primitives = `docs/web-ui/CONTRAT-COMPOSANTS.md` ; cible produit = `docs/web-ui/CIBLE.md`.

Un écran est un **instrument**, pas une vitrine : tout pixel affiché répond à « quelle décision se
prend avec ça ? ». Sinon il disparaît.

## Couches — le sens des dépendances est la règle

| Couche | Contient | Peut importer | N'importe jamais |
|---|---|---|---|
| `transport/` | SSE, HTTP, SDK, reconnexion | SDK, `domain/` types | JSX, `screens/`, `ui/` |
| `domain/` | projecteurs **purs** : que montrer, quelle densité, quel libellé | rien d'autre que des types | Solid, DOM, `transport/`, `screens/` |
| `ui/` | primitives : `Panel`, `Sheet`, `Table`, `Select`, `Tooltip`, `Chip`, `Row`, `Field`, `Button` | `domain/` types, jetons CSS | `transport/`, `screens/` |
| `screens/<écran>/` | `Screen.tsx` assembleur + `model.ts` pur + `parts/` + `écran.css` | `domain/`, `ui/` | `transport/`, un autre écran |
| `shell/` | `App.tsx` : routage, thème, montage, abonnements | tout | — |

Règle d'or : **une flèche ne remonte jamais**. `screens → ui → domain` ; `shell → tout`. Une exception
se discute dans l'ADR, pas dans un import.

## Où va un besoin

| Besoin | Emplacement | Nom |
|---|---|---|
| décider quoi afficher / comment résumer | `screens/<écran>/model.ts` | fonction pure exportée |
| rendre une partie d'écran | `screens/<écran>/parts/Nom.tsx` | 1 fichier = 1 composant |
| assembler un écran | `screens/<écran>/<Écran>.tsx` | aucun JSX de contenu |
| style d'un écran | `screens/<écran>/<écran>.css` | préfixe de classe = nom d'écran |
| style partagé / primitive | `ui/` + jetons de `styles.css` | jamais de classe ad hoc ailleurs |
| événement serveur → état | `transport/` publie, `model.ts` projette | le composant ne calcule pas |
| appeler une route | `transport/` uniquement | jamais depuis `parts/` ni `model.ts` |
| nouvelle route consommée | `vite.config.ts` → `API_PREFIXES` | sinon 200 + `index.html` en silence |

## Conventions

- **Un fichier = une chose.** Un composant, une fonction pure, ou un type. Plafond **250 lignes** ; un
  fichier qui l'atteint se coupe, il ne « grandit pas un peu ».
- **Nommage** : écran = nom du domaine (`Thread`, `Rail`, `Composer`, `Settings`), partie = nom de la
  chose affichée (`Turn`, `MetaRow`, `Prose`, `Step`, `ToolResult`). Jamais `View`, `Wrapper`,
  `Container`, `Block`, `Thing`.
- **Le rendu ne décide pas.** Une partie reçoit tout par props ; elle ne lit ni le transport, ni une
  route, ni une globale. Si elle a besoin d'un calcul, ce calcul vit dans `model.ts` et arrive digéré.
- **Densité par défaut : une ligne.** Ce qui s'est passé est gris, tronqué, silencieux ; ce qui en
  résulte est lisible. Un cadre, un fond ou une bordure doivent être justifiés, pas décoratifs.
- **Un seul accent** : une couleur chromatique sur du texte — l'erreur. Les familles d'outils teintent
  des icônes, jamais des mots. Exception : nom d'agent teinté par sa `color` de configuration (`--agent-hue`). Les rôles d'état sont `--info`, `--ok`, `--warn`, `--danger`.
- **Silence au repos** : rien n'anime quand rien ne se passe ; une animation est liée à un état qui
  doit finir (ADR-013 §1).
- **Aucune valeur nue** : couleur, rayon, taille de police, espacement passent par un jeton.
- **Copie en anglais** (interface), nombres au format de la langue, **aucun mot interne du harnais**
  à l'écran (`busy`, `part`, `tokens`, `guard`, `injection`).
- **Échap ferme, Entrée valide, Tab ne piège pas.** Aucun `window.confirm/alert/prompt`.
- **`<select>` natif interdit** : contrôle de choix = `ui/Select` (recherche intégrée).
- **Un fait, un endroit** : l'état d'une session ne s'affiche pas deux fois.
- **Nommer plutôt que commenter** — un commentaire dit *pourquoi*, jamais *ce que fait* la ligne.

## Retours utilisateur — invariants UI (2026-11-22)

Ces règles sont des **contraintes de conception**, pas des préférences. Elles s'appliquent à toute
ligne, tout contrôle et tout écran.

### Sept déterminants — avant tout ajout UI

Aucun ajout d'interface ne commence sans réponse à ces sept questions. La réponse **nomme le fichier
qui décide** ; une question sans réponse est une décision non prise, pas un détail d'implémentation.

1. **Position** — quel conteneur, quel ordre, quelle marge ? (`Screen.tsx`, CSS de l'écran)
2. **Couleur** — quel jeton, quel rôle (`--text-*`, `--wash-*`, `--line-*`) ? (`tokens.css`, CSS de l'écran)
3. **Texte / donnée** — quelle copie, quel champ ? (`model.ts`, `domain/`)
4. **Comment l'afficher** — ligne, bloc, pli, tableau ? (`parts/`)
5. **Composant** — quelle balise, quelle primitive `ui/`, quelle classe ? (`parts/`, `ui/`)
6. **Animé ?** — quel état qui doit finir ? (ADR-013 §1)
7. **Comment animé** — quel jeton (`--motion-*`), quel keyframe, `prefers-reduced-motion` ? (`thread.css`, `tokens.css`)

Une réponse qui renvoie à « c'est déjà comme ça » doit citer le test ou la capture qui le prouve.

- **La gauche parle.** Une ligne commence par une icône qui donne du volume (`square-terminal` pour
  `bash`) ; l'état vivant (spinner) **remplace** cette icône pendant `running`, il ne s'ajoute pas.
  L'humain lit de gauche à droite ; un état au milieu d'un texte se perd.
- **Une infobulle = `ui/Tooltip`.** Jamais de `title=` natif pour un contrôle qui a déjà une bulle.
  Elle s'ouvre **près du curseur** et reste dans le viewport ; une bulle coupée par le bord est un
  défaut, pas un détail.
- **La navigation est une rangée, pas une boîte.** `Home` est une icône seule (globalement reconnue),
  les vues suivent, sans fond ni bordure de barre. Un texte de commande ne doit pas se lire comme le
  titre voisin.
- **Pas de vide entre deux contrôles liés.** Un `TodoStrip` et son compositeur se touchent à un jeton
  d'espace ; un grand vide entre eux est un défaut de densité, pas de l'air.
- **Une session s'ouvre sur son contenu le plus récent.** Le fil atterrit en bas, pas en haut ni au
  milieu, quel que soit le point d'entrée.
- **Les logs sont lisibles et figeables.** Ordre stable, résumé humain, et l'utilisateur peut arrêter
  l'auto-défilement pour lire ; un flux qui pousse le texte hors du regard ne sert à rien.

Chaque point est couvert par un test de `thread-ui`/`logs` ou une capture QA
(`docs/web-ui/PROGRESS.md`) ; une règle sans preuve ne reste pas ici.

## Gardes — ce qui échoue quand on dérive

| Test | Refuse |
|---|---|
| `src/tokens.test.ts` | espacement et rayon hors échelle ; jeton d'espacement qui ne vaut pas son nom |
| `src/styles.contract.test.ts` | couleur, rayon ou taille littérale hors `:root` ; jeton référencé non défini ; teinte de famille sur du texte |
| à venir (ADR-014) | fichier > 250 lignes ; JSX de contenu dans un assembleur ; `parts/*.tsx` exportant > 1 composant ; budget d'éléments par écran ; import interdit entre couches |

Une règle sans test est une intention. Toute règle ajoutée ici **crée ou référence** son test, sinon
elle n'entre pas dans ce fichier.

## Barre de qualité visuelle — avant de committer

Une **mesure dit qu'un objet tient**, pas qu'il est bon. `overflow: 0`, `typecheck` vert et un test
passant sont des contrôles d'intégrité ; ils laissent passer un logo coupé, invisible ou composé de
deux dessins incompatibles — constaté quatre fois le 2026-11-03 (art ASCII décalé, wordmark à
`opacity 0.11`, suffixe en police système collé au logotype, badge tronqué).

⇒ Avant de committer un changement visuel, trois choses, puis le commit :

1. **Énoncer les critères qualité avant de regarder** — « le logotype officiel est intact », « rien ne
   déborde de son conteneur », « un seul accent », « ça se lit à cette taille ».
2. **Les vérifier sur une capture lue**, jamais sur les seuls nombres. Si la capture n'est pas
   lisible à l'échelle de la page, capture **l'élément** (`take_screenshot` avec `uid`).
3. **Dire ce qui gêne encore**, même si ça passe — c'est cette phrase qui distingue « livré » de
   « je signerais ».

Un logotype ne se recompose pas : le modifier (suffixe typographié, filtre, art ASCII) est un choix
graphique, pas une implémentation. La version d'un produit se porte à côté de la marque, dans une
pastille, pas dans son dessin.

## Interdits

- **Un `padding` non déclaré sur un élément qui en a un par défaut** (`details`, `summary`, `ul`, `ol`,
  `li`, `input`, `textarea`, `button`, `table`, `th`, `td`, `pre`, `blockquote`, `fieldset`, `figure`).
  L'absence n'est pas « zéro » : c'est la valeur du moteur, qui change d'un navigateur à l'autre et
  qu'aucune relecture ne voit. Écrire `padding: 0` est une décision ; ne rien écrire est un pari
  (règle du 2026-11-07, à ne pas violer).
- Toucher `packages/opencode/src` depuis ici. Une route manquante se traite côté serveur, jamais par
  un contournement d'UI.
- Un composant d'écran exporté depuis `components.tsx` : les écrans vivent dans `screens/`.
- Un état métier dans `ui/`, ou un jeton de couleur choisi dans un écran.
- Un `catch` qui avale : une erreur de rendu se voit, une erreur muette coûte une session.

## Vérifier avant d'affirmer

Depuis ce dossier : `bun run test` (vitest + jsdom) · `bun run typecheck` (tsgo) · `bun run build`.
Aucun **« c'est corrigé »** sans capture de l'écran réel après la dernière édition : jsdom ne rejoue ni
le proxy, ni les courses d'événements, ni la densité visible.

**Le serveur de dev ment après une édition.** Mesuré trois fois le 2026-11-03 : un fichier CSS ajouté
et jamais lié (`ui.css`, page en 56 px), un CSS modifié et servi dans son ancienne version (rayon et
fusion absents), un module importé et servi sans son import (`Brand is not defined`, page blanche —
alors que le fichier contenait bien la ligne). Le typecheck et les tests étaient verts dans les trois
cas. ⇒ après toute modification structurelle (nouveau fichier, nouvelle feuille, nouvelle export),
**redémarrer le serveur de dev** (`tasks restart webui-dev`) puis recharger sans cache, et n'affirmer
qu'après lecture de la capture.
