# ADR-014: Architecture de la webui — où le bruit est décidé, et qui en est propriétaire

## Statut
**Proposé** — 2026-11-03

## Pourquoi cet ADR existe

L'état des lieux du même jour mesure un écart net entre le soin du code et le résultat : **683 tests
verts, `tsgo` à zéro, `vite build` à zéro**, et un écran de conversation noté **8/15**. Le système de
design est présent et fidèle à DSH ; ses règles existent (ADR-011), et pourtant 61 rayons littéraux
les contournent, une déclaration `0.9em` crée deux tailles de police hors échelle, et une seconde
famille chromatique vit hors `:root`.

Ce n'est donc pas un défaut de discipline, c'est un défaut de **propriété** : les décisions de densité
sont prises dans un fichier qui n'appartient à personne en particulier. Tant que la structure ne
change pas, chaque correctif sera défait par la modification suivante — c'est ce que l'utilisateur a
formulé exactement : « sans une bonne architecture on va très vite retomber dans le bruyant ».

## A. L'état mesuré — qui décide quoi, aujourd'hui

| Mesure | Valeur | Ce que cela implique |
|---|---|---|
| `src` non-test | **31 fichiers**, 18 233 lignes | la couche pure est déjà éclatée |
| `view-model.ts` | 1 383 lignes, **50 fonctions exportées, 0 réactivité** | excellent : projecteur pur, testable sans DOM |
| `app.tsx` | 2 901 lignes, **81 `createSignal`**, 10 `createMemo`, 7 `createEffect`, 2 `createStore`, 23 imports locaux, **0 composant exporté** | **81 signaux dans une seule portée** : l'état de tout l'écran appartient à une fonction anonyme |
| `components.tsx` | 1 774 lignes, **29 composants exportés** | 29 rendus dans un seul fichier, sans écran propriétaire |
| `styles.css` | 4 681 lignes, 134 832 octets, **une seule portée globale** | aucune règle n'appartient à un écran ; toute règle peut toucher tout |
| Jetons | 76 déclarés, **777 usages** de `var(--…)`, mais **102 hex littéraux** et **61 rayons littéraux** | le contrat existe et n'est pas imposé |
| Tests | 29 fichiers / 683 cas, **tous sur la couche pure** | rien ne teste un écran : le bruit est structurellement invisible |

**La cause n'est pas le style, c'est la topologie.** 70 % du code d'interface (4 675 lignes) tient dans
deux fichiers de propriété nulle. Ajouter une ligne de densité y est une décision sans titulaire — donc
elle se prend localement, à chaque fois, sans arbitre. À cela s'ajoute un CSS global : la seule règle
qui manque pour que le bruit revienne est qu'il suffit d'une classe.

## B. Contraintes réelles

| Contrainte | Valeur | Conséquence sur le choix |
|---|---|---|
| Pile imposée | SolidJS + SDK, Vite ; pas de routeur, pas de CSS-in-JS | toute architecture doit être **une arborescence + des conventions vérifiables**, pas une bibliothèque |
| Base de tests existante | 683 cas sur la couche pure, ADR-011 tenu par `tokens.test.ts` | la cible doit **réutiliser** cette force, pas la réécrire |
| Une seule personne, assistée d'agents | chaque lot doit tenir en une session et laisser une preuve | migration **incrémentale**, jamais un « big bang » |
| Trafic | outil local mono-utilisateur | aucune contrainte de montée en charge : la simplicité est le critère dominant |
| Déjà payé | 142 commits, 83 h cumulées | on ne jette pas : on **réaffecte** ce qui est bon |

## C. Trois cibles comparées

### Option 1 — Monolithe durci (statut quo + conventions écrites)

On garde `app.tsx` et `components.tsx`, on ajoute des règles dans `AGENTS.md` : « ne pas dépasser N
signaux », « préférer un composant à un bloc JSX », « toute couleur passe par un jeton ».

- **Coût** : une journée de documentation, zéro migration.
- **Ce qui plaide pour** : immédiat, aucun risque de régression, respecte le temps déjà investi.
- **Ce qui plaide contre** : c'est **déjà l'état actuel**. ADR-011 a écrit exactement ce genre de
  contrat, et 61 rayons littéraux l'ignorent. Une convention sans frontière de code n'a pas
  d'exécutant : le prochain agent qui ajoute un écran lira `app.tsx` comme un exemple.
- **Verdict** : ce n'est pas une option, c'est le problème reformulé.

### Option 2 — Tranches verticales par écran (feature-sliced / vertical slice)

`src/screens/<écran>/` avec, pour chaque écran, son état, son rendu et son CSS :
`thread/`, `rail/`, `composer/`, `settings/`, `overlays/`. `app.tsx` devient une **coque** : routage,
transport, thème, et rien d'autre. Références : Feature-Sliced Design et Vertical Slice Architecture,
dont la propriété définissante est qu'une fonctionnalité est **un dossier, pas une couche**.

- **Coût** : ~3 lots. Le premier extrait le fil (le plus gros), les suivants suivent le même patron.
- **Ce qui plaide pour** : chaque écran a **un propriétaire** ; la décision de densité a un seul
  domicile ; le budget d'éléments devient testable par écran ; une modification du fil ne peut plus
  casser les réglages, ni par le code, ni par le CSS.
- **Ce qui plaide contre** : risque de **duplication des primitives** (deux écrans dessinant deux
  lignes différentes) ; nécessite une couche `ui/` partagée avec son propre budget, sinon on échange
  un monolithe contre cinq monolithes ; `app.tsx` à 2 901 lignes ne se découpe pas sans casser des
  tests d'intégration.
- **Verdict** : la bonne forme de dossier, pas encore une garantie contre le bruit.

### Option 3 — Couches strictes + tranches verticales (recommandé)

La forme de l'option 2, avec quatre couches dont les dépendances vont **dans un seul sens** :

```
src/
  transport/        SSE, HTTP, SDK                        — aucun JSX, aucune connaissance d'écran
  domain/           les modules purs actuels (dont view-model.ts)  — 0 réactivité, 0 DOM
  ui/               primitives : Row, Chip, Sheet, Glyph   — aucun état métier
  shell/            App.tsx : routage, thème, montage des écrans
  screens/
    thread/
      Thread.tsx    ← **assembleur** : importe ses parties, ne rend aucun contenu lui-même
      model.ts      ← pur : que montrer, à quelle densité
      parts/        un fichier = un composant : Turn.tsx, MetaRow.tsx, Prose.tsx, Step.tsx, …
      thread.css
    rail/           Rail.tsx + parts/ + rail.css
    composer/       Composer.tsx + parts/ + composer.css
```

Quatre règles, chacune **vérifiable par un test**, pas par une consigne :

1. **`view.tsx` ne lit jamais le transport** — il reçoit des props. (Test : interdiction d'import de
   `client.ts`/`events.ts` depuis `screens/*/view.tsx`.)
2. **`model.ts` est pur** — pas de `createSignal`, pas de JSX. (Test : ces symboles interdits dans le
   fichier.)
3. **La densité est une décision de `model.ts`** : c'est le modèle qui rend « une ligne grise
   tronquée » plutôt que « l'événement complet ». Le rendu n'a pas le droit d'ajouter un élément.
   (Test : budget d'éléments rendus par écran, mesuré en jsdom.)
4. **Aucune valeur hors jeton** dans le CSS, y compris les rayons et les hex. (Test : échec sur toute
   valeur littérale — c'est le durcissement de ce qu'ADR-011 n'a pas fait.)
5. **Un écran est un assemblage, pas un rendu.** Le fichier de l'écran (`Thread.tsx`) ne contient
   aucun JSX de contenu : il décide **quelles parties monter et dans quel ordre**, et rien d'autre.
   Chaque partie vit dans son fichier sous `parts/`, et un fichier n'y définit qu'un composant.
   (Tests : le fichier de l'écran n'a pas de JSX de contenu ; aucun fichier de `src` ne dépasse
   **250 lignes** ; aucun `parts/*.tsx` n'exporte plus d'un composant.)

   C'est la règle qui répond au volume réel : un écran de conversation affiche des dizaines de
   parties distinctes — un tour, une ligne de méta, un bloc de prose, une étape d'outil, un
   résultat tronqué, un contrôle de question. Tant que ces parties vivent dans un même fichier,
   ajouter un élément visuel coûte une modification dans `app.tsx` à 2 901 lignes, sans arbitre :
   c'est exactement le mécanisme qui a produit le bruit mesuré. Un fichier par partie rend chaque
   ajout **local, relisible et plafonné**.

- **Ce qui plaide pour** : c'est la seule option qui donne un **domicile unique** à la décision de
  densité, et la seule dont les règles s'exécutent. Elle réutilise la force existante (50 fonctions
  pures déjà écrites et testées) au lieu de la refaire.
- **Ce qui plaide contre** : plus de fichiers ; une petite surcharge pour un écran trivial ; exige que
  la couche `ui/` reste sans état métier, faute de quoi la circularité revient par la porte du
  partage ; le découpage de `app.tsx` en 81 signaux demande de décider, pour chacun, à quel écran il
  appartient — c'est le vrai travail, et il ne s'automatise pas.
- **Verdict** : **recommandé**.

### Le point commun des trois : ce qui empêche la rechute

Aucune architecture ne tient par sa forme seule ; elle tient par ce qui **échoue** quand on la viole.
Aujourd'hui, rien n'échoue : les 683 tests mesurent la couche pure, jamais un écran. La cible est donc
incomplète sans ces trois tests, qui sont le vrai livrable de cet ADR :

| Test | Ce qu'il refuse | Pourquoi il empêche le retour du bruit |
|---|---|---|
| **Budget d'éléments par écran** | un écran qui rend plus de N nœuds | c'est la mesure qui a révélé le problème (4 878) ; elle devient une barrière |
| **Compteur d'accents** | plus d'une teinte chromatique + l'erreur | rend impossible la réapparition des cinq teintes |
| **Zéro valeur littérale en CSS** | `0.9em`, `#f85149`, `border-radius: 8px` | ferme les trois fuites mesurées **et** les futures |

## D. Migration — quatre étapes, chacune avec son critère de sortie

| # | Étape | Critère de sortie (mesuré) | Risque |
|---|---|---|---|
| 1 | **Poser les trois tests** sur l'existant, en mode avertissement d'abord, puis bloquant après correction des fuites | les tests existent et échouent sur au moins les 3 fuites connues ; après correction : **2 teintes chromatiques**, **5 tailles de police**, **0 rayon littéral** | faible — ne touche pas la structure |
| 2 | **Extraire le fil** vers `screens/thread/` : `Thread.tsx` assembleur, `model.ts` pur, `parts/` un fichier par composant, `thread.css` | `app.tsx` < 2 000 lignes ; le fil rend **moins de 2 000 nœuds** ; **aucun fichier de `src` > 250 lignes** ; 688 tests verts | moyen — le fil est le plus gros morceau |
| 3 | **Extraire le rail, le composeur, les feuilles** sur le même patron | plus aucun fichier de plus de 400 lignes dans `src/` ; budget par écran vert | faible — le patron est établi |
| 4 | **Réduire `app.tsx` à une coque** (routage, transport, thème) | `app.tsx` < 300 lignes, 0 `createSignal` d'écran | faible |

L'ordre n'est pas négociable : **les tests d'abord**, parce qu'ils sont ce qui rend les étapes 2 à 4
vérifiables. Les faire à la fin reviendrait à refaire l'erreur du chantier précédent — beaucoup de
code, aucune mesure du résultat.

## E. Ce qui ferait revenir sur cette décision

- Si un écran se révèle impossible à modéliser en pur (par exemple un fil dont la densité dépend de
  mesures de rendu réelles), il faudra redescendre la décision dans la vue et l'ADR devra le dire.
- Si la couche `ui/` dépasse ~15 primitives, c'est le signe que le découpage par écran est faux et
  qu'il faut découper autrement (par domaine : session, fichiers, réglages).
- Si les tests de budget deviennent un frein à des écrans légitimement denses, le budget est un
  **plafond par écran**, pas une valeur unique — il se discute dans l'ADR, pas dans le test.

## Références

- `docs/web-ui/ETAT-DES-LIEUX.md` — les mesures d'écran et leur correction.
- `docs/web-ui/REFERENCE-DSH.md` — la référence visuelle et la comparaison écran contre écran.
- ADR-011 — le contrat de valeurs fermées et le système d'icônes (le contrat que cet ADR rend
  exécutable), ADR-013 — la barre de qualité du retour d'activité.
- Familles d'architecture citées par leur propriété définissante, non par citation : Feature-Sliced
  Design (une entité = un dossier, dépendances descendantes) et Vertical Slice Architecture (une
  tranche traverse toutes les couches d'un cas d'usage).
