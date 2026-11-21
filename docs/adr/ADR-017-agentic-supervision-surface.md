# ADR-017: Surface de supervision agentique — une conversation, des portes conditionnelles

## Statut

**Proposé** — 2026-11-20. Numéro `017` : plus haut ADR présent `016`, prochain numéro libre `018`.

Cet ADR **recommande** ; il ne tranche pas. La décision est `docs/DECISIONS.md#D-0003`, qui suit
`D-0002` (« Faire produire un ADR comparatif A/B/C avant toute implémentation »,
`docs/DECISIONS.md:25`). Aucune ligne de code n'est écrite par cet ADR.

## A. Contexte et problème

### A.1 Ce qui est déjà établi

| Fait | Preuve |
|---|---|
| Le besoin est falsifiable et décidable : 14 critères observables, 3 questions de périmètre | `docs/NEED.md:14` (`prêt à décider: oui`), `:56-129` (`AC-1`…`AC-14`), `:172-204` (`Q1`-`Q3`) |
| L'écart est mesuré, pas supposé : 9 dimensions, 8 `partiel`, 1 `absent`, 65 faits, 29 absences vérifiées | `docs/context/webui-agentic-ux-gap.md:16-26`, `:365` |
| La cible de l'écran existe et contredit déjà l'implémentation sur trois points | `docs/web-ui/CIBLE.md:9`, `:26`, `:266-274` |
| La comparaison A/B/C est exigée avant tout lot, avec une hypothèse par défaut nommée | `docs/DECISIONS.md:25-28` |
| Le lexique borne les mots : « un fait, un endroit », « tiroir » vs « zone » vs « feuille » | `docs/GLOSSARY.md:26`, `:41` |

### A.2 Le problème, en trois écarts structurels

Les 14 critères ne pèsent pas le même poids architectural. Cinq contraignent la **forme** de la
surface (`AC-4`, `AC-5`, `AC-7`, `AC-9`, `AC-10`) ; les neuf autres se règlent dans le fil ou dans la
feuille de réglages. Trois écarts sont structurels — deux de topologie (`AC-9`, `AC-10`), un de
capacité non consommée (`AC-11`) — et c'est là que l'implémentation contredit la cible :

1. **La permission vit dans le fil alors que la cible la place hors du fil.** `Thread.tsx:197`
   monte `<For each={state().permissions}>` dans le corps du fil ; la cible écrit l'inverse :
   « `permission.asked` n'est pas dans le fil : il vit dans le tiroir droit » (`CIBLE.md:59`, aussi
   `:170`). C'est `AC-9` : cinq clauses de réfutation, dont une sur les issues et une sur la
   fermeture (`docs/NEED.md:96-102`).
2. **Il n'existe aucune vue d'audit.** `rg -n "Logs|Trajectory" packages/webui/src` (hors tests) rend
   **0 occurrence** ; les dossiers d'écran sont `home`, `rail`, `thread` et rien d'autre. Or `AC-10`
   exige une vue `Logs` qui liste les événements réellement reçus (`docs/NEED.md:103-108`), et la
   cible l'a déjà écrite (`CIBLE.md:266-274`). La capacité serveur existe : le flux émet
   `message.part.updated`, `permission.asked`, `session.diff`… (`docs/context/webui-agentic-ux-gap.md:315`).
3. **La reprise et le retour arrière ne sont pas consommés.** `revert`/`unrevert` existent côté
   serveur (`packages/opencode/src/server/routes/instance/httpapi/groups/session.ts:103-104`,
   `packages/sdk/js/src/v2/gen/sdk.gen.ts:4218`, `:4259`) et `rg -c revert packages/webui/src` rend
   **exit 1, aucune occurrence**. `AC-11` est donc bloqué par l'écran, pas par le serveur.

À quoi s'ajoute un quatrième écart, qui n'est pas de topologie mais qui conditionne `AC-14` : la
feuille de réglages **refuse d'écrire** et le dit (`packages/webui/src/shell/ServerSheet.tsx:14-16`,
« Elle est en lecture seule et l'assume »), alors que `AC-14` réfute précisément un « interrupteur
inerte » (`CIBLE.md:280-281`).

### A.3 Pourquoi c'est une décision d'architecture, et pas de style

Le placement de ces trois faits détermine **quels fichiers changent** et si « un fait, un endroit »
tient après le lot suivant. Aujourd'hui la question n'a pas de titulaire : `Thread.tsx` porte à la
fois le fil, le composeur, les permissions, les questions, le plan et les sous-agents (219 lignes,
12 imports de parties, `Thread.tsx:13-25`), et la coquille n'offre aucun emplacement de tiroir
(`packages/webui/src/shell/Shell.tsx:17-32` : `rail`, `children`, `header`, `footer`, `overlay`,
`railHidden`). Sans décision de forme, chaque correctif d'`AC-9`, `AC-10` ou `AC-11` sera posé là où
il tombe — c'est-à-dire dans le fil, qui est exactement l'endroit que la cible interdit.

## B. Exigences

### B.1 Les 14 critères, groupés par capacité de supervision

Le regroupement suit la **capacité** que l'utilisateur exerce, pas l'ordre du besoin. Un groupe peut
être satisfait sans toucher la topologie ; c'est indiqué.

| Groupe | Capacité | Critères | Dépend de la topologie ? |
|---|---|---|---|
| G1 | Lire le travail sans bruit | `AC-1` une ligne par `tool` · `AC-2` en cours vs terminé · `AC-3` détail sur place · `AC-4` zéro badge au repos · `AC-8` zéro jargon | non — même fil dans les trois options |
| G2 | Résultat distinct du processus | `AC-12` surface et typographie · `AC-13` l'utilisateur comme initiateur | non |
| G3 | Un fait, un endroit | `AC-5` état de session rendu une fois · `AC-7` au plus une animation | non pour A/C · **oui pour B** (une colonne ajoute des faits au repos) |
| G4 | Interrompre et reprendre | `AC-6` arrêt en un geste · `AC-11` reprise sans perte, frontière visible | partiellement — `AC-11` exige un emplacement de frontière |
| G5 | Décider d'une action bloquante | `AC-9` permission : phrase, deux issues, non refermable à vide | **oui** — c'est le placement du tiroir |
| G6 | Auditer | `AC-10` identifiants stables + vue `Logs`, sans panneau permanent | **oui** — c'est le placement du journal |
| G7 | Régler le périmètre | `AC-14` réglage persisté et relu | non — feuille de réglages, quel que soit l'écran |

Conséquence de lecture : G1, G2, G3 (A/C), G7 sont **communs** aux trois options. Seuls G5 et G6, et
la seconde moitié de G4, discriminent. Un tableau de couverture qui compterait G1 comme un avantage
d'une option serait faux.

### B.2 Les trois dimensions hors AC, et ce qu'elles exigent pour être tranchées

| Question | Ce qu'elle demande | Ce qu'il faut pour la fermer | État de la capacité |
|---|---|---|---|
| `Q1` annulation | Revenir sur une action déjà exécutée | une capacité de retour arrière **ou** son absence prouvée | **présente** : `groups/session.ts:103-104`, SDK `:4218`, `:4259`, champ `revert` `types.gen.ts:837` |
| `Q2` cadran d'autonomie | Un contrôle d'écran modulant l'autonomie selon réversibilité et impact | une source serveur pour le **niveau** ; une table réversibilité/impact | **absente** : granularité par outil seulement (`config/permission.ts:20-35`), aucune route `autonomy` (`groups/session.ts:85-108`) |
| `Q3` espace de tâche | Un second espace pour comparer des preuves | révision de `CIBLE.md:9` par une décision | **contredit la cible** : « Un écran : la conversation. Tout le reste est un tiroir » |

Ces trois dimensions ne sont pas des critères (`docs/NEED.md:154-156`) : aucune ne peut être
« satisfaite » au sens d'`AC-1`. Le tableau de couverture les traite donc comme **traitement
cohérent ou non**, pas comme une preuve.

## C. Contraintes

### C.1 Dépôt et documents

| # | Contrainte | Source | Conséquence sur les options |
|---|---|---|---|
| C-1 | Un seul écran ; quatre zones permanentes, **un** tiroir conditionnel | `CIBLE.md:9`, `:13-27` | B ajoute une zone permanente ; C ajoute un écran. Les deux contredisent une décision écrite |
| C-2 | Le tiroir droit **n'existe que** sur une permission en attente | `CIBLE.md:26` | le tiroir de `AC-9` est conditionnel par construction |
| C-3 | Une action de l'agent est une ligne, jamais une carte ; icône par famille | `CIBLE.md:37-41`, `:138` | G1 est un travail de ligne, pas de conteneur |
| C-4 | Badge, compteur, pastille, barre de statut, panneau de journal : interdits | `CIBLE.md:479-481` | **B est réfuté par sa propre forme** ; `AC-10`(c) le redit |
| C-5 | Rien n'est replié, rien n'est caché ; le repli global a été mesuré comme un échec | `CIBLE.md:512`, `:516-526` | aucun lot ne peut « alléger » en repliant le processus |
| C-6 | Une seule écriture dans le fil : `question.asked` | `CIBLE.md:51-59`, `:163-171` ; `GLOSSARY.md:64-68` (K-4) | la permission ne peut pas rester un contrôle du fil |

### C.2 Architecture imposée par ADR-014

| # | Contrainte | Source | Conséquence |
|---|---|---|---|
| A-1 | Couches `transport/ domain/ ui/ shell/ screens/`, dépendances dans un seul sens | `ADR-014:79-95` | `screens/logs/` suit le patron `screens/thread/` ; aucun écran ne lit le transport directement |
| A-2 | Un écran est un assemblage ; un fichier = un composant ; pas de fichier > 250 lignes | `ADR-014:108-119` | mesuré : les composants TSX respectent le plafond (max `Rail.tsx` 231), mais `thread.css` 1 259, `home.css` 658, `transport/session.ts` 341, tests 372-479 ne le respectent pas. Le plan **n'aggrave aucun dépassement** et en corrige deux |
| A-3 | Pile : SolidJS + SDK, pas de routeur, pas de CSS-in-JS | `ADR-014:40` | une vue commute un panneau, elle n'ajoute pas de route (doctrine de `domain/route.ts:22-31`) |
| A-4 | La couche `ui/` est plafonnée à ~15 primitives, au-delà le découpage est faux | `ADR-014:159-162` | mesuré : **12** primitives (`ui/*.tsx` hors tests et hors `composer/`). Le plan en ajoute **une** (`Drawer`) → 13/15 |
| A-5 | Contrat de valeurs fermées et icônes 16/20 | `ADR-011:57-80` | tout nouvel élément passe par les jetons existants |

### C.3 Surface serveur

| Capacité | État | Preuve |
|---|---|---|
| Arrêt de session | présente, consommée | `groups/session.ts:95` · `transport/session.ts:213` |
| Permission : émission et réponse | présente, consommée | `permission/index.ts:75` · `types.gen.ts:2897` · `transport/interactions.ts:12-38` |
| Plan / todo | présente, consommée en lecture | `groups/session.ts:87` · `transport/todos.ts:32` |
| `revert` / `unrevert` | **présente, non consommée** | `groups/session.ts:103-104` · `rg revert packages/webui/src` → 0 |
| `session.diff` | **présente, non consommée** | `groups/session.ts:88` · `rg "session.diff"` → 0 |
| Identifiants stables (`callID`, `partID`, `messageID`) | présents, conservés en état, **non affichés** | `domain/stream.ts:34`, `:214-216` · `A21` (`gap:233`) |
| Événements SSE (15 types) | présents, sous-ensemble consommé | `gap:315` · `transport/events.ts:130` |
| Niveau d'autonomie | **absent** | `gap:177-178` (`A13`, 24 chemins, aucun `autonomy`) |
| Écriture de configuration | **présente, non utilisée** | `PATCH /config` (skill `fork-server-api`) · `transport/client.ts:41` (`patchJSON`) |
| Abandon d'un appel d'outil isolé | **absent** | `A18` (`gap:204`) |

Aucune option ne dépend donc d'une capacité serveur à créer. Deux en dépendent de capacités
**existantes et non branchées** (`revert`, `PATCH /config`) : c'est un travail d'écran, pas de serveur.

### C.4 Budget de chrome

Convention : « chrome au repos » = éléments présents dans le DOM quand la session est `idle` et
qu'aucune décision n'est en attente. On compte séparément les **faits** affichés (ce qui peut
diverger, donc violer « un fait, un endroit ») et les **portes** (contrôles qui n'affichent aucun
état).

| Option | Faits au repos | Portes au repos | Verdict au regard de `CIBLE.md:479-481` |
|---|---|---|---|
| A | 0 | 1 (porte de vue, 2 états aujourd'hui : conversation / `Logs`) | conforme : aucune information au repos |
| B | ≥ 4 (plan, audit, permissions, diff) | 0 (le panneau est toujours là) | non conforme : `CIBLE.md:481` nomme « panneau statut » et « journal d'événements » |
| C | 0 | 1 commutateur + la surface de tâche elle-même | hors cible : second écran (`CIBLE.md:9`) |

## D. Options

### D.1 Option A — Conversation unique + tiroirs contextuels

**Description.** Un seul écran, la conversation. Trois faits de supervision ont chacun **une** porte
conditionnelle :

1. **Permission** → tiroir droit, monté seulement sur `permission.asked` en attente, non refermable
   tant que la décision n'est pas prise (`AC-9`(c)). Le fil ne porte plus de carte de permission.
2. **Audit** → vue `Logs` qui **remplace** le panneau principal, ouverte par une porte unique dans la
   tête du fil, alimentée par un tampon borné des événements réellement reçus (`AC-10`b, `AC-10`c).
3. **Reprise / undo** → dans le fil : une ligne de frontière au point d'interruption, plus un geste
   sur le tour concerné. Aucun élément permanent (`AC-11`, `Q1`).

Le plan reste là où il est déjà, au-dessus du compositeur (`parts/TodoStrip.tsx:7-11`).

**Ce qu'elle couvre.** Les 14 critères. G5 par le tiroir, G6 par la vue, G4 par la frontière en
ligne. Les identifiants stables (`AC-10`a) coûtent un attribut et une infobulle sur la ligne qui
existe déjà — zéro chrome.

**Ce qu'elle ne couvre pas.** Rien d'`AC-1`…`AC-14`, par construction. Ce qu'elle **n'ouvre pas** :
la comparaison de deux preuves côte à côte (il faut commuter), et le cadran d'autonomie (`Q2`), qui
n'a de toute façon pas de source serveur. Elle rend `Q3` explicite : `Q3`-a, pas d'espace de tâche.

**Coût.** 2 primitives neuves au total dont une seule dans `ui/` (`Drawer`), 1 vue neuve
(`screens/logs/`), 1 tiroir neuf (`shell/PermissionDrawer.tsx`), 1 frontière neuve
(`parts/ResumeBoundary.tsx`), ~11 fichiers existants touchés. Aucune révision de `CIBLE.md:9`.

### D.2 Option B — Conversation + panneau de supervision persistant

**Description.** Le fil reste à gauche ; une colonne toujours visible porte le plan, l'audit, les
permissions et le diff. La comparaison de preuves ne demande aucun changement de surface.

**Ce qu'elle couvre.** Les 14 critères *en capacité* : rien n'interdit d'y écrire une phrase de
permission, une liste d'événements ou une frontière de reprise. Elle rend en plus `Q2` **aisé** —
une colonne est l'endroit naturel d'un cadran — mais `Q2` n'a pas de source serveur : le cadran
serait inerte, ce que `CIBLE.md:280-281` appelle un mensonge.

**Ce qu'elle ne couvre pas, et qui est rédhibitoire.**

- `AC-10`(c) réfute explicitement « un **panneau** de journal permanent » (`docs/NEED.md:108`), et
  `CIBLE.md:481` bannit « journal d'événements ». Un panneau d'audit permanent **est** l'objet
  interdit : B échoue `AC-10` par sa forme, pas par sa finition.
- `AC-4` réfute tout badge, compteur ou pastille au repos. Une colonne qui n'affiche aucun état n'a
  aucune raison d'être là ; une colonne qui en affiche un tombe sous `AC-4`.
- `AC-5` : le plan est déjà au-dessus du compositeur (`F59`, `gap:284`). L'afficher aussi dans la
  colonne crée deux rendus du même fait — le défaut déjà mesuré par `ADR-013:29-31`.
- `AC-9` n'est satisfait que si le panneau devient conditionnel — c'est-à-dire s'il devient A. B ne
  gagne donc rien sur G5 qu'A ne couvre déjà.

**Coût.** A + une colonne (`shell/SupervisionPanel.tsx` + 3-4 parties + CSS), 5 à 7 fichiers neufs,
~20 fichiers existants touchés (déplacer le plan, dupliquer ou déplacer l'état de session), et une
révision d'`ADR-013` règle 2 et de `CIBLE.md:479-481`.

### D.3 Option C — Deux surfaces commutables (conversation / espace de tâche)

**Description.** Deux surfaces de plein droit : la conversation pour les questions, un espace de
tâche pour comparer les preuves et décider ; bascule explicite. C'est la lecture littérale du texte
source (`Q3`-b) et la seule option qui y répond.

**Ce qu'elle couvre.** Les 14 critères, à condition de conserver le tiroir de permission sur la
surface de conversation : sinon une demande bloquante peut attendre sur une surface qu'on ne regarde
pas, ce qui rouvre `AC-9`(c) et (d). Elle rend `Q3` **tranché** — au prix d'une révision de la cible.

**Ce qu'elle ne couvre pas, et ce qu'elle coûte.**

- Aucun critère en plus d'A. `AC-10` est satisfait par la vue `Logs` d'A ; l'espace de tâche
  n'ajoute pas un critère, il ajoute une **forme**.
- Un second écran à construire et à maintenir : `screens/task/` complet (assembleur, modèle pur,
  parties, CSS), une variante de route (`domain/route.ts:15` n'a que `home` et `thread`), donc une
  seconde adresse et un bouton retour qui change de surface.
- `CIBLE.md:9` doit être révisé **avant** le premier lot, faute de quoi deux documents de cible
  coexistent — exactement ce que `GLOSSARY.md:61-63` (K-3) refuse de laisser implicite.
- `AC-5` devient un risque structurel : la même session est rendue sur deux surfaces, avec deux
  états possibles.

**Coût.** A + 7 à 9 fichiers neufs, + 1 révision de `route.ts` et de ses tests, + 1 révision de
`CIBLE.md:9`, + 1 décision préalable.

### D.4 Ce qu'aucune option ne fait

Aucune ne crée un niveau d'autonomie (`Q2`), aucune ne rend `session.diff` (`gap:235`, `A23`),
aucune n'ajoute l'abandon d'un appel isolé (`A18`, `gap:204`). Ces trois points sont hors périmètre
et le restent : ils demandent une capacité serveur qui n'existe pas, ou une décision qui n'est pas
prise.

## E. Couverture `AC` × option

Convention : **satisfait** = la forme de l'option permet le critère sans concession qu'une autre
option n'aurait pas à faire ; **partiel** = seulement au prix d'une concession ou d'une
auto-discipline non garantie par la forme ; **non** = la forme contredit la clause de réfutation.
Cette table juge la **capacité**, pas l'état actuel : aucun de ces « satisfait » n'est une mesure.

| Critère | A | B | C | Raison courte |
|---|---|---|---|---|
| `AC-1` ligne par `tool` | satisfait | satisfait | satisfait | même fil dans les trois ; travail de `parts/StepLine.tsx` |
| `AC-2` en cours vs terminé | satisfait | satisfait | satisfait | même fil ; dépend de `time.end`, pas de la surface |
| `AC-3` détail sur place | satisfait | satisfait | satisfait | `<details>` par ligne (`StepLine.tsx:57`), inchangé |
| `AC-4` zéro badge au repos | satisfait | **partiel** | satisfait | B doit afficher un état pour justifier sa colonne ; tout état au repos est un compteur (`CIBLE.md:479`) |
| `AC-5` un fait, un endroit | satisfait | **partiel** | **partiel** | B duplique le plan (déjà au-dessus du compositeur, `F59`) ; C peut rendre la même session deux fois |
| `AC-6` arrêt en un geste | satisfait | satisfait | satisfait | le compositeur porte l'arrêt (`ADR-013:32-34`) |
| `AC-7` une animation | satisfait | **partiel** | satisfait | un panneau vivant ajoute un second indicateur possible dans la même session |
| `AC-8` zéro jargon | satisfait | satisfait | satisfait | copie locale (`model.ts:3`), indépendante de la surface |
| `AC-9` permission décidable | satisfait | **partiel** | satisfait | B ne satisfait `AC-9`(c) que si le panneau devient conditionnel, c'est-à-dire s'il devient A |
| `AC-10` audit sans panneau | satisfait | **non** | satisfait | `AC-10`(c) et `CIBLE.md:481` interdisent le panneau permanent : B est réfuté par sa forme |
| `AC-11` reprise sans perte | satisfait | satisfait | satisfait | frontière en ligne + geste sur le tour ; `revert` existe |
| `AC-12` processus vs résultat | satisfait | satisfait | satisfait | surface et typographie (`CIBLE.md:137-138`), inchangé |
| `AC-13` utilisateur initiateur | satisfait | satisfait | satisfait | copie de `model.ts`, inchangée |
| `AC-14` périmètre persisté | satisfait | satisfait | satisfait | feuille de réglages, hors surface principale ; identique partout |
| **Total `satisfait`** | **14 / 14** | **9 / 14** | **13 / 14** | |
| **Total `partiel` / `non`** | 0 / 0 | 4 / 1 | 1 / 0 | |
| `Q1` undo | traité : `Q1`-b dans le fil | traité, mais dans un panneau permanent | traité, sur la surface de tâche | le retour arrière est une action de tour, pas un fait permanent |
| `Q2` cadran | traité : `Q2`-a (pas de contrôle, pas de source) | **incohérent** : une colonne appelle un cadran sans vérité serveur | partiel : un cadran y aurait une place, toujours sans source | `C-6` absent (`gap:177-178`) |
| `Q3` espace de tâche | traité : `Q3`-a (cible maintenue) | traité : `Q3`-a de fait (pas d'écran) | traité : `Q3`-b, cible révisée | seule C répond au texte source |

Lecture : **A est la seule option à 14/14 sans concession** ; B perd `AC-10` par construction ;
C atteint 13/14 en payant un écran, une route et une révision de la cible — pour **zéro critère de
plus**.

## F. Trade-offs

| Dimension | A | B | C |
|---|---|---|---|
| Couverture `AC` | 14 satisfait | 9 satisfait, 4 partiel, 1 non | 13 satisfait, 1 partiel, 0 non |
| Critère gagné qu'aucune autre ne couvre | aucun besoin (elle est la référence) | aucun | `Q3` seulement — hors `AC` |
| Faits au repos | 0 | ≥ 4 | 0 |
| Portes au repos | 1 | 0 | 1 + 1 surface |
| Écrans à construire | 0 (une **vue**, pas un écran) | 0 | 1 |
| Fichiers existants touchés | 11 | ~20 | ~16 |
| Fichiers neufs (dont tests) | 12 | 18 à 20 | 19 à 21 |
| Primitive `ui/` ajoutée | 1 (`Drawer`) → 13/15 | 1 (`Panel` existe) → 12/15 | 1 → 13/15 |
| Révision de `CIBLE.md` | 2 clarifications (§2 fermeture du tiroir, §4 porte de vue) | §2, §4, §7 | **§1 (`:9`)** + §2 |
| Révision d'`ADR-013` | aucune | règle 2 et règle 6 | règle 2 (risque), règle 6 |
| Risque principal | le tiroir non refermable contredit la sémantique d'`Échap` de `Sheet` | réintroduire le bruit que trois ADR ont retiré | deuxième source de vérité pour la même session |
| Réversibilité | **haute** : chaque lot est local ; retirer la vue `Logs` ne touche que sa porte | moyenne : retirer la colonne laisse le fil intact, mais l'état a été déplacé | **basse** : retirer la surface laisse une route et une révision de cible à défaire |
| Dépendance serveur | `revert` + `PATCH /config` (présents) | idem | idem |

**Ce qui pèse le plus.** Ce n'est pas le nombre de fichiers : c'est qu'ajouter un fait permanent au
repos oblige à le justifier par un critère qu'aucune autre option ne couvre. D-0002 a écrit cette
règle (`docs/DECISIONS.md:26`). B et C ne peuvent pas la satisfaire : B est réfuté par `AC-10`(c),
C n'apporte aucun critère.

## G. Recommandation

**Option A — conversation unique + tiroirs contextuels.** Une seule option recommandée.

**Le critère qui départage.** À couverture égale ou supérieure, la forme qui n'ajoute aucun fait au
repos l'emporte ; et à couverture 14/14 déjà atteinte par A, toute option supplémentaire doit
prouver un critère de plus. C n'en prouve aucun, B en perd un. Les deux règles se rejoignent sur A.

**Pourquoi A n'est pas un choix par défaut.** Elle n'est retenue qu'après vérification de trois
points qui la rendaient risquée : (1) `AC-10` ne demande pas un panneau mais une **vue** — la cible
l'avait déjà tranché en `CIBLE.md:266-274` et le lexique en `K-2` ; (2) le retour arrière existe côté
serveur, donc `AC-11` et `Q1` ne sont pas bloqués ; (3) les identifiants stables (`AC-10`a) sont déjà
dans l'état et ne coûtent qu'un attribut. Si l'un de ces trois points avait été faux, A aurait perdu.

**Ce qui réfuterait A — cinq conditions, chacune falsifiable :**

1. **Si le tiroir de permission ne peut pas être non refermable** sans violer le contrat de la
   feuille (`ui/sheet.tsx:16-20` : `Échap` ferme, focus piégé), alors `AC-9`(c) exige une **feuille**
   et `CIBLE.md:26` doit être révisé : A devient « permission en feuille », ce qui est une autre
   option.
2. **Si la vue `Logs` ne peut pas être atteinte sans afficher un état** (compteur d'événements,
   pastille « nouveau »), alors `AC-4` et `AC-10` se contredisent et c'est la cible qui doit
   changer — pas l'option.
3. **Si l'exposition d'un identifiant stable exige du texte visible** au repos (et non un attribut
   ou une infobulle), `AC-10`(a) et `AC-1` se contredisent dans A comme dans les autres.
4. **Si `revert` détruit la sortie partielle déjà affichée** (`AC-11` : « les lignes déjà rendues
   disparaissent »), `Q1`-b tombe et `Q1`-a devient la seule issue : A reste valable, mais `AC-11`
   perd son critère de retour arrière — décision à reprendre en `D-0003`.
5. **Si la frontière de reprise ne tient pas en une ligne** et doit être un bandeau, elle déplace le
   fil (`AC-3`b) : A devrait alors loger la reprise dans un tiroir, donc une troisième porte.

Aucune de ces cinq conditions n'est vérifiée à ce jour : cet ADR est une **hypothèse**, et les lots
sont écrits pour la mettre à l'épreuve, pas pour la confirmer.

## H. Plan de migration par lots

Huit lots. `L0` d'abord parce qu'il rend les autres mesurables (doctrine d'`ADR-014:151-153`,
« les tests d'abord ») ; `L5` est parallélisable dès le départ (aucun fichier partagé) ; `L6` et `L7`
viennent en dernier parce qu'ils modifient les fichiers que `L1`, `L2` et `L3` auront déjà déplacés.

**Contrainte de séquence, mesurée.** `Thread.tsx` pèse 219 lignes et `model.ts` 234, pour un plafond
de 250 (`ADR-014:112`). Quatre lots touchent `Thread.tsx`. Règle du plan : **chaque lot qui touche
`Thread.tsx` ou `model.ts` extrait avant d'ajouter** ; un lot qui ferait dépasser 250 lignes est
invalide.

### L0 — Garde de densité, de copie et de budget

| | |
|---|---|
| `AC` visés | `AC-1`a, `AC-4`, `AC-8` en assertions ; `AC-12` en mesure de référence |
| Fichiers existants | `packages/webui/src/screens/thread/thread-ui.test.tsx`, `packages/webui/src/screens/thread/stream-render.test.tsx` |
| Nouveaux fichiers | `packages/webui/src/screens/thread/density.test.tsx`, `packages/webui/src/screens/thread/copy-guard.test.ts` |
| Tests à ajouter | (a) nombre de lignes d'action = nombre de parts `tool` d'une fixture ; (b) aucun nœud `badge`/`count`/`pill` au repos ; (c) aucun terme de la liste de jargon (`tir(s) de garde-fou`, `loaded`, `Injecting`, `step-start`, `step-finish`, `tool`, `reasoning`) dans le texte rendu ; (d) budget de nœuds par écran enregistré comme référence |
| Preuve navigateur | une session réelle : capture au repos + comptage manuel lignes / parts, consigné dans `PROGRESS.md` |
| Dépendance serveur | aucune |
| Mode | assertions **enregistrées**, pas bloquantes, tant que le lot de correction n'est pas passé (précédent : `ADR-014:146`) ; chaque lot suivant rend bloquante l'assertion qu'il fait passer |

### L1 — Identifiants rattachables

| | |
|---|---|
| `AC` visés | `AC-10`a |
| Fichiers existants | `packages/webui/src/screens/thread/parts/StepLine.tsx` (114 l.), `packages/webui/src/screens/thread/parts/ReasoningLine.tsx` (73 l.), `packages/webui/src/screens/thread/model.ts` (234 l.) |
| Nouveaux fichiers | `packages/webui/src/screens/thread/audit-id.ts`, `packages/webui/src/screens/thread/audit-id.test.ts` |
| Tests à ajouter | la projection rend `messageID` + `partID` (+ `callID` pour un pas) ; une ligne sans identifiant est refusée ; l'infobulle contient l'identifiant et l'attribut DOM aussi |
| Preuve navigateur | survol d'une ligne d'outil → infobulle avec l'identifiant ; inspecteur → `data-call` / `data-part` présents ; **aucun texte visible ajouté** |
| Dépendance serveur | aucune — `callID` et `partID` sont déjà projetés (`domain/stream.ts:34`, `:214-216`) |
| Dépend de | L0 |

### L2 — Vue `Logs` (le journal remplace le panneau principal)

| | |
|---|---|
| `AC` visés | `AC-10`b, `AC-10`c |
| Fichiers existants | `packages/webui/src/transport/events.ts` (130 l. — tampon borné des événements reçus), `packages/webui/src/domain/stream.ts` (type d'événement reçu + compteur), `packages/webui/src/screens/thread/parts/ThreadHead.tsx` (78 l. — porte de vue), `packages/webui/src/screens/thread/Thread.tsx` (219 l. — montage de la vue, **extraire d'abord**) |
| Nouveaux fichiers | `packages/webui/src/screens/thread/views.ts` (+ `views.test.ts`), `packages/webui/src/screens/thread/parts/ViewSwitch.tsx`, `packages/webui/src/screens/logs/Logs.tsx`, `packages/webui/src/screens/logs/model.ts`, `packages/webui/src/screens/logs/model.test.ts`, `packages/webui/src/screens/logs/parts/EventRow.tsx`, `packages/webui/src/screens/logs/logs.css` |
| Tests à ajouter | le tampon est borné (N événements, FIFO, aucun dépassement) ; l'ordre est le plus récent en tête ; un événement reçu apparaît ; `domain/route.ts` **inchangé** (aucune route de vue) ; hors de la vue, aucun panneau de journal n'est monté |
| Preuve navigateur | ouvrir `Logs`, envoyer un prompt, voir `message.part.updated` et `session.status` arriver en tête ; revenir à la conversation : aucun panneau de journal ne subsiste ; la session reste lisible |
| Dépendance serveur | aucune — le flux est déjà consommé (`transport/events.ts`, `gap:315`) |
| Dépend de | L0 |

### L3 — Tiroir de permission

| | |
|---|---|
| `AC` visés | `AC-9` (a) phrase, (b) deux issues, (c) non refermable à vide, (d) aucune exécution silencieuse |
| Fichiers existants | `packages/webui/src/screens/thread/Thread.tsx` (retirer `<For each={state().permissions}>`, `:197` ; **extraire d'abord**), `packages/webui/src/screens/thread/parts/PermissionCard.tsx` (79 l.), `packages/webui/src/screens/thread/permission-identity.ts` (72 l.), `packages/webui/src/screens/thread/model.ts` (copie), `packages/webui/src/shell/Shell.tsx` (55 l. — emplacement `drawer`), `packages/webui/src/shell/AppOverlays.tsx` (93 l. — montage) |
| Nouveaux fichiers | `packages/webui/src/ui/drawer.tsx`, `packages/webui/src/ui/drawer.css`, `packages/webui/src/shell/PermissionDrawer.tsx`, `packages/webui/src/screens/thread/permission-summary.ts`, `packages/webui/src/screens/thread/permission-summary.test.ts` |
| Tests à ajouter | la phrase n'est jamais égale au nom d'outil ni au JSON d'arguments (fixture `bash` → une phrase avec le verbe et l'objet) ; deux issues au moins sont présentes ; `Échap` ne ferme pas tant que la demande est en attente ; aucune instance de `PermissionCard` n'est montée dans le fil ; après réponse, le tiroir disparaît |
| Preuve navigateur | déclencher une permission `bash` : le tiroir s'ouvre à droite avec une phrase lisible, `Échap` ne le ferme pas, « Refuser » le referme et le fil ne montre aucune carte |
| Dépendance serveur | aucune — `permission.asked` / `reply` déjà consommés (`interaction.ts:12-38`, `types.gen.ts:2897`) |
| Dépend de | L0 |

**Justification d'une primitive neuve plutôt qu'une variante de `Sheet`.** `Sheet` **doit** fermer sur
`Échap` et rendre le focus (`ui/sheet.tsx:16-20`) ; une décision non résolue ne doit pas se fermer.
Deux contrats de fermeture opposés ne sont pas deux tailles du même composant. `Drawer` est la
13e primitive, sous le plafond de 15 (`ADR-014:159-162`).

### L4 — Reprise et retour arrière

| | |
|---|---|
| `AC` visés | `AC-11` ; `Q1` (recommandation `Q1`-b) |
| Fichiers existants | `packages/webui/src/transport/session.ts` (341 l. — **déjà au-delà du plafond** : extraire au lieu d'ajouter), `packages/webui/src/screens/thread/Thread.tsx` (gestes), `packages/webui/src/screens/thread/model.ts` (copie), `packages/webui/src/domain/stream.ts` (marqueur de frontière), `packages/webui/src/screens/thread/parts/TurnFoot.tsx` (64 l. — geste sur le tour) |
| Nouveaux fichiers | `packages/webui/src/transport/revert.ts`, `packages/webui/src/screens/thread/parts/ResumeBoundary.tsx`, `packages/webui/src/screens/thread/resume.ts`, `packages/webui/src/screens/thread/resume.test.ts`, `packages/webui/src/transport/revert.test.ts` |
| Tests à ajouter | `revertSession` / `unrevertSession` appellent les bonnes routes ; après interruption, la sortie partielle reste dans l'état ; la frontière rend un identifiant de point de reprise ; reprendre n'efface aucune ligne ; le retour arrière marque les lignes revertées au lieu de les supprimer silencieusement |
| Preuve navigateur | arrêter un tour en cours : la sortie partielle reste, une ligne de frontière apparaît ; « Continue » poursuit dans la même session ; « Undo » revient au point de frontière et l'écran **dit** ce qui a été reverté |
| Dépendance serveur | `POST /session/{id}/revert` et `/unrevert` — **présents** (`groups/session.ts:103-104`, `sdk.gen.ts:4218`, `:4259`), non consommés (`rg revert` → 0) |
| Dépend de | L3 (même fichier `Thread.tsx` ; L3 en extrait la zone de contrôle) |

### L5 — Périmètre réglable et persisté

| | |
|---|---|
| `AC` visés | `AC-14` |
| Fichiers existants | `packages/webui/src/transport/config.ts` (29 l. — écriture), `packages/webui/src/shell/ServerSheet.tsx` (82 l. — la feuille cesse d'être en lecture seule, ou cède la place), `packages/webui/src/shell/AppOverlays.tsx` (montage), `packages/webui/src/transport/client.ts` (81 l. — `patchJSON` existe déjà, `:41`) |
| Nouveaux fichiers | `packages/webui/src/transport/permission-config.ts`, `packages/webui/src/transport/permission-config.test.ts`, `packages/webui/src/shell/AccessSheet.tsx`, `packages/webui/src/shell/access.css` |
| Tests à ajouter | l'écriture appelle `PATCH /config` avec la clé `permission.<outil>` ; le rechargement relit la valeur écrite ; une valeur illisible n'écrit rien et le dit ; l'état « enregistré » est visible sans badge |
| Preuve navigateur | passer un outil à « Ask first », sauver, **recharger la page** : la valeur est toujours là ; puis déclencher l'outil et voir la permission arriver (preuve d'effectivité, pas de simple persistance) |
| Dépendance serveur | `PATCH /config` — présent et déjà exposé au client (`types.gen.ts:1084`) |
| Dépend de | rien (parallélisable dès L0) |

### L6 — Densité et copie du fil

| | |
|---|---|
| `AC` visés | `AC-1`, `AC-3`, `AC-4`, `AC-12`, `AC-13`, et `AC-8` rendu bloquant |
| Fichiers existants | `parts/StepLine.tsx` (114), `parts/ReasoningLine.tsx` (73), `parts/Turn.tsx` (85), `parts/TraceList.tsx` (62), `parts/TurnFoot.tsx` (64), `parts/TodoStrip.tsx` (54), `model.ts` (234 — **extraire avant d'ajouter**), `screens/thread/thread.css` (1 259 — **découper**), `screens/thread/thread-steps.css` (373) |
| Nouveaux fichiers | `packages/webui/src/screens/thread/density.ts`, `packages/webui/src/screens/thread/density.test.ts`, `packages/webui/src/screens/thread/thread-copy.css` (si `thread.css` est découpé) |
| Tests à ajouter | une part `tool` = une ligne, quel que soit l'outil ; un outil inconnu reçoit l'icône générique ; `state.input` / `state.output` absents du DOM visible au repos ; aucune ligne issue de `step-start` ; prose en `--fs-base`, ligne d'action en `--fs-note` ; le processus ne se replie pas à l'arrivée du résultat ; aucun libellé à l'impératif avec l'agent comme sujet |
| Preuve navigateur | session de plusieurs centaines d'appels : comptage lignes / parts, capture au repos et après résultat, aucune carte, aucun badge, prose et travail visuellement distincts |
| Dépendance serveur | aucune |
| Dépend de | L1 (même `StepLine.tsx`), L3 (même `model.ts`), L2 (même `Thread.tsx` si la porte de vue y est) |

### L7 — Liveness bornée

| | |
|---|---|
| `AC` visés | `AC-2`, `AC-5`, `AC-7` ; `AC-8` sur les phases |
| Fichiers existants | `parts/ThreadHead.tsx` (78), `parts/StepLine.tsx` (indicateur d'appel), `parts/ReasoningLine.tsx`, `shell/live.ts` (108), `ui/spinner.tsx`, `screens/thread/thread-controls.css` (257), `screens/rail/parts/NavStates.tsx` (59), `model.ts` |
| Nouveaux fichiers | `packages/webui/src/screens/thread/liveness.ts`, `packages/webui/src/screens/thread/liveness.test.ts` |
| Tests à ajouter | au plus un élément avec `animation-name` actif par session ; aucune animation quand la session n'est pas `busy` ; une étape bornée affiche une durée, une étape non bornée n'affiche pas `0` ; l'état de session n'est rendu qu'à un endroit ; l'arrêt n'existe que si `busy` |
| Preuve navigateur | deux captures de la même session, `busy` puis au repos : l'en-tête diffère, aucune animation ne survit, aucune ligne d'activité sous la saisie |
| Dépendance serveur | aucune — `session.status`, `session.idle`, `time.end` déjà reçus |
| Dépend de | L6 (même CSS et même `model.ts`) |

> **D-0009 (2026-11-21) — `AC-7` se lit désormais par surface.** « Une animation par session » ne
> s'applique plus aux lignes d'outil `running` : chacune porte son indicateur, parce que des appels
> parallèles sont plusieurs activités, et un indicateur unique élu faisait lire les autres comme
> terminées. Le rail et le compositeur restent à une animation. Conséquence sur le test annoncé
> ci-dessus : « au plus un élément avec `animation-name` actif par session » se borne au rail et au
> compositeur pour un tour d'outils.

### Séquence

```
L0 ──┬─ L1 ──┐
     ├─ L2 ──┤
     ├─ L3 ──┴─ L4
     └─ L5        L6 ── L7
```

- Aucun lot ne dépend d'un lot **futur**.
- `L5` n'a aucune arête : il peut partir en premier.
- Les collisions de fichiers sont ordonnées (`Thread.tsx` : L2 → L3 → L4 ; `StepLine.tsx` : L1 → L6 →
  L7 ; `model.ts` : L1 → L4 → L6 → L7), ce qui évite deux écritures concurrentes sur un fichier déjà
  proche de son plafond.

## I. Conséquences et évolution

### Ce qui devient plus facile

- **La permission sort du fil** et le fil redevient ce que `CIBLE.md:51-55` décrit : strictement en
  lecture, sauf `question.asked`. Un seul point d'écriture, une seule forme de contrôle.
- **L'audit ne coûte plus de place** : il est une vue, donc il n'existe pas au repos. C'est aussi la
  seule façon de tenir `AC-10`(c) et `AC-4` ensemble.
- **`revert` cesse d'être une capacité morte** : la route existe depuis le début et n'a jamais été
  branchée. Le brancher ferme `AC-11` et `Q1` sans une ligne de serveur.
- **Une primitive de plus dans `ui/`** (`Drawer`) au lieu d'une cinquième implémentation de voile :
  c'est exactement le geste qu'`ADR-014:71-75` reprochait au monolithe.

### Ce qui devient plus difficile

- **`Thread.tsx` et `model.ts` sont au bord du plafond** (219 et 234 lignes pour 250). Chaque lot qui
  les touche doit extraire : c'est du travail non visible, et le plan l'impose explicitement plutôt
  que de laisser le plafond être franchi silencieusement.
- **Le fil perd son dernier contrôle permanent** (la carte de permission). Un utilisateur qui ne
  voit pas le tiroir doit comprendre qu'une décision l'attend. C'est le risque nommé en `D.1` :
  il se règle par la règle 7 d'`ADR-013` (l'arrêt et l'état sont visibles là où le regard est), pas
  par un badge — un badge serait `AC-4` réfuté.
- **La vue `Logs` ajoute une porte permanente.** C'est la seule entorse d'A au « zéro chrome au
  repos », et elle est assumée parce qu'`AC-10` est inatteignable sans porte. Elle n'affiche aucun
  état : c'est une porte, pas un fait.
- **`session.ts` (341 lignes) viole déjà le plafond.** Le corriger fait partie de `L4`, ce qui rend
  ce lot plus gros qu'il n'y paraît.

### Ce qu'il faudra réviser

| Document | Révision | Pourquoi |
|---|---|---|
| `docs/web-ui/CIBLE.md` §2 (`:26`) | préciser que le tiroir de permission **ne se ferme pas** tant que la décision est en attente | la cible dit quand il existe, pas comment il se ferme ; `AC-9`(c) l'exige |
| `docs/web-ui/CIBLE.md` §4 (`:266-274`) | nommer la **porte unique** des vues (2 états aujourd'hui, `Trajectory` plus tard) | la « porte » de §10 a été retirée au lot 15 ; la vue `Logs` n'a plus d'entrée écrite |
| `docs/adr/ADR-013` | aucune révision de règle | A renforce les règles 2, 3, 5, 6, 7 ; l'état reste au rail, l'arrêt au compositeur |
| `docs/adr/ADR-014` | ajouter `Drawer` au contrat des composants et la règle « un tiroir ne se ferme pas sur une décision non résolue » | nouvelle primitive, nouveau contrat de fermeture ; 13/15 primitives |
| `docs/DECISIONS.md` | `D-0003` tranche ; le champ `Exécution`/`Résultat` de `D-0002` est à renseigner par l'orchestrateur | hors de la portée d'écriture de cet ADR |

### Hors périmètre

- **`Q2` cadran d'autonomie** : aucune source serveur (`C-6` absent, `gap:177-178`). Traité par
  `Q2`-a : la politique de permission et `AC-9`/`AC-14` suffisent ; aucun contrôle d'écran.
- **`Q3` espace de tâche** : `Q3`-a. `CIBLE.md:9` n'est pas révisé.
- **`session.diff`** (`A23`), **abandon d'un appel isolé** (`A18`), **vue `Trajectory`** (§10.2) :
  nommés, hors `AC`, non planifiés.
- **Suppression de message** (`groups/session.ts:106-107`) : non consommée, non demandée par un `AC`.
- **Note de confiance chiffrée** : écartée par `B-0001` (`docs/NEED.md:163-164`).

## J. Preuves et limites

### Faits d'état utilisés, avec leur source

| Fait | Preuve |
|---|---|
| 9 dimensions : 8 `partiel`, 1 `absent` | `docs/context/webui-agentic-ux-gap.md:16-26` |
| La permission est montée dans le fil | `packages/webui/src/screens/thread/Thread.tsx:197` |
| Aucune vue `Logs` ni `Trajectory` | `rg -n "Logs\|Trajectory" packages/webui/src` hors tests → 0 ; dossiers `screens/` = `home`, `rail`, `thread` |
| `revert` non consommé | `rg -c revert packages/webui/src` → exit 1, 0 occurrence |
| `revert`/`unrevert` disponibles | `groups/session.ts:103-104` · `sdk.gen.ts:4218`, `:4259` · `types.gen.ts:837` |
| La feuille de réglages est en lecture seule | `packages/webui/src/shell/ServerSheet.tsx:14-16` |
| `PATCH` déjà disponible côté client | `packages/webui/src/transport/client.ts:41` |
| Plan déjà au-dessus du compositeur | `packages/webui/src/screens/thread/parts/TodoStrip.tsx:7-11` · `gap:284` (`F59`) |
| Identifiants projetés, non affichés | `packages/webui/src/domain/stream.ts:34`, `:214-216` · `gap:233` (`A21`) |
| 15 types d'événements SSE côté serveur | `gap:315` |
| Pas de route ni de champ d'autonomie | `gap:177-178` |
| `Sheet` ferme sur `Échap` et rend le focus | `packages/webui/src/ui/sheet.tsx:16-20` |
| Coquille sans emplacement de tiroir | `packages/webui/src/shell/Shell.tsx:17-32` |
| Routage : `home` et `thread` seulement | `packages/webui/src/domain/route.ts:14` |
| 12 primitives dans `ui/` | `packages/webui/src/ui/*.tsx` hors tests et hors `composer/` |
| Plafond de 250 lignes et un composant par fichier | `docs/adr/ADR-014-webui-architecture.md:108-119` |
| `AC-10`(c) interdit le panneau permanent | `docs/NEED.md:108` · `CIBLE.md:481` |
| « Un écran : la conversation » | `CIBLE.md:9` |

### Vérifications faites pour cet ADR (2026-11-20, HEAD du dépôt)

- Existence et numéro : `docs/adr/` contient 007 à 016 ; `ADR-017-agentic-supervision-surface.md`
  était **absent** avant écriture (`Test-Path` → `False`).
- Chaque chemin cité au §H existe : `screens/thread/parts/StepLine.tsx`, `ReasoningLine.tsx`,
  `Turn.tsx`, `TraceList.tsx`, `TurnFoot.tsx`, `TodoStrip.tsx`, `ThreadHead.tsx`, `PermissionCard.tsx`,
  `Thread.tsx`, `model.ts`, `permission-identity.ts`, `thread.css`, `thread-steps.css`,
  `thread-controls.css`, `thread-ui.test.tsx`, `stream-render.test.tsx`,
  `transport/session.ts`, `transport/events.ts`, `transport/config.ts`, `transport/client.ts`,
  `domain/stream.ts`, `domain/route.ts`, `shell/Shell.tsx`, `shell/AppOverlays.tsx`,
  `shell/ServerSheet.tsx`, `shell/live.ts`, `ui/sheet.tsx`, `ui/spinner.tsx`,
  `screens/rail/parts/NavStates.tsx`.
- Chaque chemin **neuf** du §H est absent aujourd'hui : `screens/logs/` (dossier), `screens/thread/views.ts`,
  `parts/ViewSwitch.tsx`, `parts/ResumeBoundary.tsx`, `audit-id.ts`, `density.ts`, `resume.ts`,
  `liveness.ts`, `permission-summary.ts`, `transport/revert.ts`, `transport/permission-config.ts`,
  `ui/drawer.tsx`, `shell/PermissionDrawer.tsx`, `shell/AccessSheet.tsx`.
- Comptes de lignes mesurés (`Get-Content | Measure-Object -Line`) : `Thread.tsx` 219,
  `model.ts` 234, `StepLine.tsx` 114, `PermissionCard.tsx` 79, `ThreadHead.tsx` 78,
  `transport/session.ts` 341, `thread.css` 1 259, `app.tsx` 617.

### Ce qui n'a pas été vérifié — et qui compte

- **Aucune exécution navigateur, aucune capture.** Les verdicts `satisfait` du §E sont des
  **hypothèses de forme**, pas des observations. C'est le sens de `L0` : rendre mesurable ce qui est
  aujourd'hui affirmé.
- **Aucun test lancé** : ni `vitest run`, ni `tsgo --noEmit`. Le plan ne prétend pas que l'existant
  est vert.
- **Non vérifié : le comportement réel de `revert` sur une sortie partielle** (`AC-11`). La route
  existe ; ce qu'elle fait au fil affiché n'est pas mesuré. C'est la condition 4 de réfutation de A.
- **Non vérifié : le rendu de `<details>` et `prefers-reduced-motion`**, déjà signalé comme angle
  mort par la note d'écart (`gap:361`).
- **Non vérifié : la liste complète des événements SSE** — 8 841 lignes de `types.gen.ts`, seule la
  plage 2875-2944 a été lue (`gap:357`).
- **Non vérifié : `QuestionCard` et `answers.ts`** dans leur intégralité (`gap:360`) ; leur
  interaction avec un tiroir de permission n'est donc pas modélisée.
- **Le nombre de fichiers par lot est un ordre de grandeur**, pas un engagement : il sera corrigé par
  le premier lot qui touchera réellement les fichiers.

**Statut de ce document : hypothèse argumentée.** Sa valeur est de rendre la cible de supervision
*discutable* — trois options, un critère, une recommandation, cinq conditions de réfutation et huit
lots falsifiables. La preuve viendra des lots, pas de ces pages.
