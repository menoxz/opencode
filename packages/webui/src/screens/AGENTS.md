# AGENTS.md — src/screens

Politique de création d'un **écran**. S'applique à tout fichier sous `src/screens/`. Le reste des
conventions (nommage, jetons, densité) est dans `../AGENTS.md`, qui gagne en cas de conflit.

## Ce qu'est un écran

Une **zone pleine** de la fenêtre, montée par le shell à une adresse donnée, propriétaire de son état
de présentation, et qui survit au changement de session. Trois choses seulement :

```
screens/<écran>/
  <Écran>.tsx     assembleur  — décide quelles parties monter, dans quel ordre
  model.ts        pur        — que montrer, à quelle densité, quels libellés
  parts/          rendu      — un fichier par composant affiché
  <écran>.css     style      — préfixé par le nom de l'écran
```

Ne sont **pas** des écrans, et ne vivent pas ici : une feuille modale (`ui/Sheet`), un panneau
d'inspection ouvert à la demande, une primitive, un tiroir. Un écran se monte par routage ; une feuille
se monte par un état.

## Responsabilité — la frontière est comptable

| L'écran **est propriétaire** de | L'écran **ne possède jamais** |
|---|---|
| ce qui est ouvert, replié, sélectionné, filtré dans sa zone | la connexion au serveur, l'abonnement aux événements |
| l'ordre de ses parties et leur visibilité | la transformation d'un événement en donnée affichable |
| son état vide, son état d'erreur, son état de chargement | les couleurs, tailles, rayons — ils viennent des jetons |
| les actions qu'il remonte au shell (choisir, envoyer, arrêter) | l'identifiant de session actif, la route courante |
| son budget d'éléments affichés | le rendu d'un autre écran |

Un écran qui a besoin d'une donnée qu'il ne possède pas la **reçoit** ; il ne va pas la chercher.

## Espacement — la marge est explicite, jamais implicite

Un élément qui doit se lire à côté d'un autre **porte sa marge** ; il ne compte pas sur le `gap` du
parent pour être lisible. Une distance qui n'existe que par le `gap` est invisible à la lecture du CSS
et se perd au premier changement de structure.

**Le padding aussi se déclare toujours**, sur tout élément qui met son contenu en boîte (`<details>`,
`<summary>`, `<ul>`, `<input>`, conteneur flex ou grid). Un padding absent n'est pas « zéro » : c'est
celui du navigateur, qui change d'un moteur à l'autre et qu'aucune relecture ne voit. Écrire
`padding: 0` est donc une décision, pas un détail.

- **deux informations différentes** côte à côte (heure + action, libellé + valeur) ⇒ `margin` en jeton
  d'espace sur l'élément de droite, et sur l'élément de gauche si la paire se répète ;
- **un groupe homogène** (une rangée de chips, une liste de boutons) ⇒ `gap` sur le conteneur ;
- **une boîte** ⇒ `padding` déclaré, même à `0` ;
- **livrer** ⇒ mesurer la distance réelle entre les deux boîtes. Un `gap` peut être annulé par un
  `margin: 0` hérité, ou ne pas s'appliquer si les éléments ne sont pas frères (demande du 2026-11-07 :
  l'heure et la copie étaient collées à 4 px alors que le CSS « semblait » prévoir un espacement).

## Entrées — ce que le shell lui donne

| Entrée | Forme | Origine |
|---|---|---|
| identité | `sessionId`, `projectId` | shell (route, base locale) |
| données projetées | objets **déjà digérés** par `domain/` | shell, après abonnement au transport |
| capacité | booléens d'autorisation (`canAbort`, `canSend`) | shell |
| intentions | rappels (`onSelect`, `onSend`, `onAbort`) | shell |

Interdits en entrée : un objet de transport brut (`Part`, `Message` du SDK), un `fetch`, une globale
`window`, un store importé d'un autre écran.

## Sorties — ce que l'écran rend possible

Deux sorties, jamais trois :

1. **du rendu** — l'écran affiche son état, et rien d'autre ;
2. **des intentions** — il appelle un rappel reçu du shell. Il ne déclenche jamais une action
   lui-même : arrêter une session, envoyer un message ou ouvrir une feuille sont des décisions du
   shell, qui en connaît les conséquences.

Une sortie qui n'existe pas encore se déclare dans le `model.ts` **avant** d'être câblée.

## Communications — qui parle à qui

| De → vers | Autorisé ? | Comment |
|---|---|---|
| écran → `domain/` | **oui** | appel de fonction pure |
| écran → `ui/` | **oui** | primitives, aucune donnée métier passée à `ui/` |
| écran → shell | **oui** | rappel d'intention uniquement |
| écran → `transport/` | **non** | passe par le shell |
| écran → autre écran | **non** | jamais d'import, jamais de store partagé |
| shell → écran | oui | props |
| `ui/` → écran | **non** | la primitive ne connaît personne |

Deux écrans qui doivent partager quelque chose partagent une **fonction pure** de `domain/` ou une
**primitive** de `ui/` — jamais un état. Un état partagé entre deux écrans est un bug de découpage :
il appartient alors au shell.

## Créer un écran — sept étapes, chacune laisse une trace

1. **Cible écrite** — trois lignes : ce que l'utilisateur vient y faire, ce qui doit **ne pas**
   apparaître, les quatre états (vide, en cours, erreur, terminé). Sans cible, pas de fichier.
2. **Entrées et sorties** — remplir les deux tableaux ci-dessus dans l'en-tête de `<Écran>.tsx`.
   Une entrée dont on n'a pas besoin est une entrée qu'on n'ajoute pas.
3. **`model.ts` d'abord** — les fonctions pures qui décident quoi montrer, avec leurs tests. C'est
   là que se règle la densité, pas dans le rendu.
4. **`parts/` ensuite** — un fichier par partie, chacune ne recevant que ce qu'elle affiche.
5. **L'assembleur** — `<Écran>.tsx` importe les parties et choisit l'ordre. Aucun JSX de contenu.
6. **Le CSS de l'écran** — préfixé, aucun jeton littéral, aucune règle qui vise une classe d'un autre
   écran.
7. **La preuve** — `bun run test`, `bun run typecheck`, puis **une capture** de l'écran réel après la
   dernière édition, comparée à la cible du point 1. Sans capture, l'écran n'est pas livré.

## Critères d'acceptation d'un écran neuf

| Critère | Seuil |
|---|---|
| taille d'un fichier | aucun fichier de l'écran > **250 lignes** |
| contenu de l'assembleur | **aucun** JSX de contenu |
| exports par partie | **1** composant par fichier de `parts/` |
| budget affiché | déclaré dans le `model.ts` et vérifié par un test jsdom |
| dépendances | aucun import de `transport/` ni d'un autre écran (test de couche) |
| état vide | obligatoire, avec l'action possible dessus |
| accessibilité | navigation clavier complète, focus visible, pas de piège de tabulation |
| preuve | capture réelle après la dernière édition, consignée dans `docs/web-ui/PROGRESS.md` |

## Dette connue

`app.tsx` (2 901 lignes, 81 signaux) et `components.tsx` (1 774 lignes, 29 composants) **ne respectent
pas** ces critères : c'est l'état avant ADR-014. La règle vaut pour tout fichier **créé** dès
maintenant, et pour tout fichier **touché** par le lot en cours. On ne réécrit pas d'un coup ; on ne
recrée pas la dette non plus.
