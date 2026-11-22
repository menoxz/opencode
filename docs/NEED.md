# Besoin — qualités UX agentiques de la webui

Registre append-only. Un bloc se remplace, ne se réécrit pas.
Numérotation : incrément du plus grand `## B-NNNN` présent.

Le présent bloc traduit en critères observables le texte de besoin fourni le 2026-11-20, en
application de `docs/DECISIONS.md#D-0001` (« Fonder l'UX agentique sur un besoin mesuré »).
Il ne décide ni priorité ni architecture : il rend le besoin falsifiable.

---

## B-0001 · Qualités UX agentiques mesurables de l'écran de conversation

- **Statut**: prêt à décider: oui
  - Portée du `oui` : `AC-1` … `AC-14` sont décidables en l'état. Trois dimensions du texte source
    (`Q1` annulation, `Q2` cadran d'autonomie, `Q3` espace de tâche) sont **volontairement hors
    AC** : sans convention de dépôt ni capacité serveur établie, elles ne peuvent pas encore
    produire un critère qu'une observation contredit — elles sont donc en questions, pas en
    critères (règle de `D-0001` : une dimension impossible avec la surface actuelle s'écarte avec
    sa preuve).
- **Demande**: Rendre la webui d'opencodev2 conforme au besoin UX agentique du 2026-11-20 — un
  utilisateur qui supervise un système partiellement autonome doit pouvoir comprendre, interrompre,
  reprendre et auditer le travail de l'agent, sans que cette lisibilité ajoute du bruit à l'écran.

### Termes levés

Chaque terme indécidable reçoit une définition sourcée ; le lexique réutilisable est dans
`docs/GLOSSARY.md`. Ordre de résolution appliqué : convention du dépôt d'abord, texte source
ensuite, question fermée en dernier.

| Terme | Définition retenue | Source | Mesure / observation |
|---|---|---|---|
| « transparence » | Le processus est lisible et auditable **à la demande**, pas tout montré : une ligne par fait au repos, le détail sur la ligne. | `docs/web-ui/CIBLE.md:29-44`, `:48` | nombre de lignes d'action = nombre de parts `tool` (AC-1) |
| « divulgation progressive » | Une ligne compacte au repos ; le détail (arguments, sortie, raisonnement) s'ouvre **sur l'entrée elle-même**, jamais sur un conteneur qui emporterait ses voisines. | `CIBLE.md:95`, `:167`, `:526` | `state.input`/`state.output` absents du DOM visible au repos (AC-3) |
| « interface condensée » | Tenir en une ligne, ne pas cacher. Le repli global a été **mesuré comme un échec** et retiré. | `CIBLE.md:512` (« Rien n'est replié, rien n'est caché »), `:516-526` | AC-4, AC-12 |
| « action de l'agent » | Une **ligne**, jamais une carte ; une icône **par famille**, pas par outil ; l'inconnu a une icône générique. | `CIBLE.md:37-41`, `:138`, `:510` | AC-1 |
| « action significative » | Toute action dont l'exécution change un fichier, lance une commande, délègue à un sous-agent, ou attend une décision. Couverte par la famille d'icône. | `CIBLE.md:38` (familles lecture/écriture/commande/recherche/sous-agent/question/plan/tâches/compétence/web/objectif) | AC-1, AC-9 |
| « jargon » | Vocabulaire interne du harnais : phases nommées (`tir(s) de garde-fou`, `loaded …`, `Injecting…`), types de part bruts. Interdit à l'écran. | `docs/adr/ADR-013-liveness-feedback-quality-bar.md:35-37` (règle 4) | grep du texte rendu (AC-8) |
| « signal de confiance » | Non défini comme une note de confiance : la confiance se calibre par la **visibilité du cycle de vie** et par les **bornes du mouvement** (rien n'anime sans raison). | `ADR-013:21-44` (règles 1, 5, 6) | AC-2, AC-7 |
| « supervision » | L'utilisateur garde l'arrêt à portée : l'arrêt est dans la surface de contrôle, en un geste, sans menu. | `ADR-013:32-34` (règle 3), `:43-44` (règle 7) | AC-6 |
| « aperçu d'intention » | Phrase qui nomme l'action en langage courant avant exécution, dans le tiroir droit, avec les deux issues. Ne couvre que la **permission en attente**. | `CIBLE.md:26`, `:170`, `:588-595` | AC-9 |
| « journal d'audit » | **Vue** `Logs` qui remplace le panneau principal et montre ce que la page a réellement reçu : pas un panneau permanent. | `CIBLE.md:266-274` ; bannissement du panneau en `:481` | AC-10 |
| « piste d'audit » | Chaque étape est rattachable à un identifiant stable (message + part, ou `callID`). | `CIBLE.md:747` (événements bruts repliés sous la trajectoire), `:669-673` | AC-10 |
| « reprise » | Poursuivre dans la même session après une interruption, sans perdre la sortie partielle déjà affichée. | texte source 2026-11-20 ; **aucune convention de dépôt** (cf. `Q1`, `AC-11` conditionné) | AC-11 |
| « cadran d'autonomie » | **Non résolu** — le dépôt n'a aucune convention ; voir `Q2`. | — | — |
| « espace de tâche » | **Écarté** : la cible est « un écran : la conversation, tout le reste est un tiroir ». Voir `Q3`. | `CIBLE.md:9`, `:13-26` | — |
| « annulation » (undo) | **Non résolu** — aucune occurrence dans la cible ; voir `Q1`. | `CIBLE.md` (aucune) | — |

### Critères d'acceptation

Convention de lecture : « réfuté si » nomme l'observation **contraire**, seule chose qui compte.
Ces critères s'observent dans le navigateur (DOM, texte visible, capture) ou par un test nommé du
paquet `packages/webui` (vitest). Le nom exact du script de test n'est pas figé ici : il appartient
au paquet, hors périmètre de lecture de ce besoin — l'assertion, elle, est nommée.

- **AC-1** (transparence — cycle de vie de l'outil) : chaque part `tool` de la session chargée rend
  **exactement une** ligne d'action, portant l'icône de sa famille et son libellé ; un outil inconnu
  reçoit l'icône générique.
  — réfuté si (a) le nombre de lignes d'action diffère du nombre de parts `tool` (2 262 mesurées,
  `CIBLE.md:67`) ; (b) une action occupe une carte au repos (conteneur encadré, plus d'une ligne de
  texte — `CIBLE.md:37`, `:138`) ; (c) un outil inconnu rend un carré vide (`CIBLE.md:41`).
- **AC-2** (transparence — cycle de vie de l'étape) : une étape **en cours** et une étape
  **terminée** se distinguent sans ouvrir de détail, et une étape dont le serveur fournit
  `time.end` affiche sa durée.
  — réfuté si deux captures (session `busy` / session au repos) montrent un en-tête identique ;
  ou si une étape bornée n'affiche aucune durée ; ou si une durée **absente** est rendue `0`
  (`CIBLE.md:745` : « une réponse sans borne de fin n'a pas de durée, elle n'affiche pas un zéro »).
- **AC-3** (divulgation progressive) : au repos, le contenu d'une étape (arguments, sortie,
  raisonnement) n'est **pas** visible ; un geste sur la ligne elle-même le révèle sur place.
  — réfuté si (a) `state.input` / `state.output` sont dans le DOM visible sans geste ; (b) le
  dépliage fait disparaître ou déplace les lignes voisines — le compte de lignes d'étape visibles
  chute (`CIBLE.md:526`) ; (c) aucune commande de dépliage n'existe pour une part qui porte des
  arguments.
- **AC-4** (densité — bruit) : au repos, aucun badge, compteur, pastille, icône décorative ni halo ;
  aucun `step-start` / `step-finish` ne produit de ligne.
  — réfuté si un nœud badge/compteur/pastille est présent au repos (`CIBLE.md:479`, `:161`) ; ou si
  le DOM contient une ligne issue de `step-start` (1 447 occurrences, `CIBLE.md:157`) ; ou si
  « +0 −0 · 0 fichier » apparaît au lieu de « aucun changement » (`CIBLE.md:159`).
- **AC-5** (un fait, un endroit) : l'état « session en cours » est rendu à **un seul** endroit.
  — réfuté si le même fait est lisible simultanément dans deux régions distinctes (rail **et** sous
  la saisie) : défaut déjà mesuré, `ADR-013:29-31` et `:52`.
- **AC-6** (interruption en un geste) : session occupée ⇒ l'action primaire de la saisie est
  **arrêter**, atteignable sans menu.
  — réfuté si l'état occupé montre une flèche d'envoi (capture citée en `ADR-013:53`) ; ou si
  l'arrêt exige un menu ou un double `Échap` (`ADR-013:53`) ; ou si l'arrêt n'est atteignable qu'à
  distance de l'état affiché (`ADR-013:43-44`).
- **AC-7** (mouvement borné) : au plus **un** élément animé par session ; rien n'anime au repos ;
  une animation ne survit pas à sa raison.
  — réfuté si deux animations coexistent dans une session (`ADR-013:40-42`) ; ou si une animation
  tourne alors que la session n'est pas `busy` (`ADR-013:24-28`) ; ou si un indicateur tourne encore
  après la fin du tour (`ADR-013:50`).
- **AC-8** (langage — zéro jargon) : aucun texte visible n'emploie le vocabulaire interne du harnais.
  — réfuté si le texte rendu contient `tir(s) de garde-fou`, `loaded …`, `Injecting…`, un nom de
  type de part (`step-start`, `step-finish`, `tool`, `reasoning`) ou un identifiant d'outil brut
  présenté comme une phrase (`ADR-013:35-37`).
- **AC-9** (aperçu d'intention — permission) : une demande `permission.asked` en attente s'ouvre
  dans le tiroir droit avec une phrase qui nomme l'action en langage courant, et les **deux** issues
  (autoriser / refuser) sont présentes.
  — réfuté si (a) le résumé est **égal** au nom brut de l'outil ou au JSON d'arguments (fixture :
  une demande `bash` affiche le texte `bash`) ; (b) une seule issue est offerte ; (c) le tiroir peut
  être refermé en laissant la demande non résolue ; (d) une action soumise à permission s'exécute
  sans qu'aucune demande n'ait été affichée. Sources : `CIBLE.md:26`, `:170`, `:588-595`.
- **AC-10** (piste d'audit — identifiants stables) : chaque étape visible est rattachable à un
  identifiant stable (message + part, ou `callID`), et la vue `Logs` liste les événements réellement
  reçus, le plus récent en tête.
  — réfuté si (a) aucun élément d'étape n'expose d'identifiant stable (attribut DOM, infobulle ou
  copie) ; (b) la vue `Logs` est vide alors que `message.part.updated` a été reçu ; (c) un
  **panneau** de journal permanent apparaît hors de la vue — interdit par `CIBLE.md:481`.
- **AC-11** (reprise) : après une interruption, le travail peut être poursuivi dans la même session,
  la sortie partielle déjà affichée reste dans le fil, et la frontière de reprise est visible.
  — réfuté si aucun contrôle ne permet de poursuivre ; ou si les lignes déjà rendues disparaissent
  au moment de la reprise ; ou si la reprise ré-exécute des étapes déjà terminées sans le signaler.
  Dépendance : capacité de reprise serveur (cf. « Dépendances de capacité »).
- **AC-12** (processus vs résultat) : le résultat final se distingue du processus par la surface et
  la typographie (prose à `--fs-base`, lignes d'action à `--fs-note`), et **le processus ne se
  replie pas** à l'arrivée du résultat.
  — réfuté si résultat et lignes d'action partagent la même surface et la même taille
  (`CIBLE.md:137-138`) ; ou si le processus disparaît ou se replie à la fin du tour — contraire de
  `CIBLE.md:512`.
- **AC-13** (libellés — l'utilisateur comme initiateur) : les libellés d'action placent
  l'utilisateur comme sujet et l'agent comme moyen.
  — réfuté si un libellé d'action adresse l'agent à l'impératif avec l'agent comme sujet
  (« Copilot, résume »), ou emploie « pense » / « comprend » pour décrire une génération
  (texte source, § Langage et Ton).
- **AC-14** (périmètre d'accès réglable et effectif) : le périmètre (quels outils sont permis) se
  règle depuis la feuille de réglages, et l'écriture est persistée puis relue.
  — réfuté si un contrôle de périmètre existe mais son activation ne change aucune configuration
  persistée (`CIBLE.md:280-281` : « un interrupteur inerte est un mensonge ») ; ou si aucun contrôle
  de périmètre n'existe.

### Dépendances de capacité

À établir par l'explorateur, avec `chemin:ligne` — **aucune n'est affirmée existante ici**.

| # | Capacité nécessaire | AC concerné | État de la preuve |
|---|---|---|---|
| C-1 | Émission `permission.asked` + route de réponse (autoriser/refuser) et résumé lisible de la demande | AC-9 | à établir |
| C-2 | Émission `question.asked` et réponse en un seul point d'écriture du fil | AC-1, AC-4 | à établir |
| C-3 | Identifiants stables exposés dans les parts (`callID`, id de part) | AC-10 | à établir |
| C-4 | `time.end` présent sur les parts bornées, absent sinon | AC-2 | à établir |
| C-5 | Capacité de reprise / retour arrière de session (base d'AC-11 et de `Q1`) | AC-11 | **à établir — conditionne AC-11** |
| C-6 | Modèle de politique d'autonomie côté serveur (base de `Q2`) | — (hors AC) | à établir |
| C-7 | Vue / route `Logs` alimentée par le flux réel | AC-10 | à établir |
| C-8 | Persistance de la configuration d'outils (base d'AC-14) | AC-14 | à établir |

Relevé d'écart daté (`docs/context/webui-agentic-ux-gap.md`, verdict `présent|partiel|absent` par
dimension) : produit par la mission `webui-agentic-gap`, **hors périmètre de ce bloc**, requis par
`D-0001` avant tout lot.

### Hors périmètre

- **Priorité, ordonnancement, découpage en lots** : décision de l'orchestrateur, pas du besoin.
- **Architecture et propriété des décisions de densité** (`ADR-014`) : traité par l'ADR, pas ici.
- **`Q1` annulation / undo, `Q2` cadran d'autonomie, `Q3` espace de tâche** : hors AC tant que la
  question n'est pas tranchée ; ne pas les lire comme des critères.
- **Approbation généralisée du plan avant toute action** : écartée — la cible ne place une écriture
  que dans `question.asked`, et une approbation que sur `permission.asked` (`CIBLE.md:57-59`,
  `:163-171`).
- **Repli du processus à l'arrivée du résultat** : écarté, contraire à `CIBLE.md:512` (voir
  `docs/GLOSSARY.md`, conflit K-1).
- **Panneau de journal d'événements permanent** : interdit (`CIBLE.md:479`, `:481`) ; seule la vue
  `Logs` subsiste.
- **Note de confiance chiffrée affichée par l'agent** : non retenue, faute de source serveur et de
  convention ; remplacée par AC-2 et AC-7.
- **Révision de `CIBLE.md`** : ce bloc ne le modifie pas ; un désaccord avec la cible se tranche en
  `Q1`-`Q3` ou par une nouvelle décision.

### Questions ouvertes

Trois, toutes de périmètre, chacune fermée à deux options. Elles ne bloquent pas `AC-1`…`AC-14`.

- **Q1 · Annulation (undo) d'une action de l'agent** — le texte source demande une fonction
  « Annuler » ; la cible n'en porte aucune trace (`CIBLE.md`, aucune occurrence), et la capacité
  serveur n'est pas établie (C-5).
  - **Q1-a** — Retenir l'**arrêt** (AC-6) comme seul recours, et inscrire l'absence d'undo comme une
    limite assumée de la surface actuelle. Conséquence : aucune action « Annuler » dans le
    périmètre ; l'escalade se fait par la question de l'agent et la permission.
  - **Q1-b** — Exiger l'undo : la dimension entre au périmètre **à condition** que l'explorateur
    établisse une capacité de retour arrière ; sinon elle sort avec sa preuve, conformément à
    `D-0001`. Conséquence : AC-11 gagne un critère de retour arrière, le lot dépend d'une route
    serveur qui peut ne pas exister.
  - réponse: —
- **Q2 · Cadran d'autonomie** — le texte source demande un niveau d'autonomie modulable selon la
  réversibilité et le rayon d'impact ; le dépôt n'a aucune convention (aucune occurrence dans
  `CIBLE.md`), et la réversibilité n'est pas exposée.
  - **Q2-a** — Traiter l'autonomie comme **configuration serveur** (politique de permission), et
    n'exiger de l'écran que AC-9 et AC-14 : l'utilisateur voit la demande et règle le périmètre, sans
    cadran dédié. Conséquence : aucun nouveau contrôle d'écran, aucune notion de rayon d'impact à
    modéliser.
  - **Q2-b** — Exiger un contrôle d'écran nommé (niveau d'autonomie visible et modifiable) : il faut
    alors une source de vérité serveur pour le niveau et une table réversibilité/impact. Conséquence :
    dimension bloquée jusqu'à C-6, et un contrôle de plus sur un écran qui se veut sans chrome
    (`CIBLE.md:479`).
  - réponse: —
- **Q3 · Espace de tâche** — le texte source juge qu'un « espace de travail de tâche » convient
  quand il faut comparer des preuves ; la cible pose l'inverse : « Un écran : la conversation. Tout
  le reste est un tiroir » (`CIBLE.md:9`).
  - **Q3-a** — Maintenir la cible : la comparaison de preuves se fait dans les vues existantes
    (`Logs`, `Trajectory`, tiroir `Session`), sans nouvel écran. Conséquence : aucune dimension
    « espace de tâche » ; AC-10 porte la traçabilité.
  - **Q3-b** — Ouvrir un espace de tâche comme second écran : `CIBLE.md` doit être révisé par une
    décision, et le besoin devra alors porter des AC propres à cet écran. Conséquence : la cible
    change de forme avant que ce bloc soit exécutable.
  - réponse: —

### Suite

- Relevé d'écart : mission `webui-agentic-gap` → `docs/context/webui-agentic-ux-gap.md`.
- Décision attendue : `docs/DECISIONS.md` (bloc suivant), portant sur `AC-1`…`AC-14` et le
  traitement de `Q1`-`Q3`.
- Lexique : `docs/GLOSSARY.md` (termes de ce bloc, conflits K-1 à K-4).

---

## B-0002 · Chat : navigation, sélecteur d'agent, animations et libellé

- **Statut**: prêt à décider: oui
  - Portée du `oui` : `AC-1` … `AC-10` sont décidables en l'état — chacun nomme l'observation qui le
    contredit et la vérification qui le tranche. Deux points restent **hors AC** : `Q1` (libellé
    après la fin du stream, non arbitré) et `Q2` (où la dérogation `L7` est écrite, question de
    gouvernance documentaire). Aucun des deux ne change un `AC-n`.
  - Ce bloc **précède** `D-0009` ; il ne décide ni priorité, ni lot, ni architecture.

- **Demande** (verbatim, 2026-11-21) : « Actuellement la navigation dans le chat de conversation est
  mauvaise. Lorsque je scroll le contenu du chat disparaît puis réapparaît depuis le navigateur. La
  sélection d'un nouvel agent pour la conversation est compliquée car le dropdown contenant la liste
  des agents apparaît vers le bas et m'oblige à scroller à nouveau avant de sélectionner l'agent.
  L'expérience visuelle n'est pas fluide et assez animée comme l'apparition des lignes d'exécution
  des outils, l'animation quand l'outil s'exécute. Les textes affichés ne sont pas assez intuitifs
  quand l'agent raisonne, il est préférable de voir quelque chose comme « thinking ». Il me faudrait
  donc des animations plus fluides sur l'affichage de tout type de contenu dans le chat. »
  - Reformulation falsifiable (≤ 2 lignes) : quatre objets distincts — (a) le scroll du fil ne doit
    plus masquer/recréer le contenu ni déplacer la lecture ; (b) la liste des agents doit être
    choisissable sans re-défiler le fil ; (c) chaque ligne d'outil doit apparaître par une entrée
    bornée et porter sa propre animation pendant son exécution ; (d) la ligne de raisonnement doit
    afficher « Thinking ». Aucun des quatre ne se satisfait d'un adjectif (« fluide », « intuitif »).

### Termes levés

Ordre de résolution appliqué : convention du dépôt d'abord (`CIBLE.md`, `ADR-013`, `ADR-017`,
`D-0005`), référence externe ensuite (MDN, web.dev, consultés le 2026-11-21), arbitrage utilisateur
enfin (deux arbitrages, ci-dessous). Le lexique réutilisable est dans `docs/GLOSSARY.md`.

| Terme | Définition retenue | Source | Mesure / observation |
|---|---|---|---|
| « navigation dans le chat » (= **scroll stable**) | Le fil ne se recharge ni ne se remasque pendant le défilement : `scrollTop` ne bouge que si l'utilisateur est déjà en bas, et un delta reçu plus haut laisse la position et la ligne de tête identiques. | `docs/web-ui/CIBLE.md:127-134` (« c'est ce qui fait sauter le défilement et clignoter le texte ») ; précédent mesuré `492 → 492` (`docs/DECISIONS.md:71`, `D-0005` QA-2) | `scrollTop` avant/après delta, styles calculés des `.turn` (AC-1, AC-2) |
| « le contenu disparaît puis réapparaît » | Masquage ou remplacement de nœuds déjà rendus : `display:none` / `content-visibility` non `visible`, ou perte d'identité DOM des `.turn` à chaque événement. | `D-0005:64` (le corps est déjà passé en `display:none` pour la vue `Logs`) ; `CIBLE.md:131-134` | compte de `.turn` + `getComputedStyle().display`/`contentVisibility` pendant le geste (AC-1) |
| « dropdown des agents » (= **sélecteur d'agent**) | Contrôle du compositeur qui choisit l'agent du prochain message ; ouvert, il montre sa liste entière ou dans un panneau qui défile seul, sans déplacer le fil, et bascule au-dessus quand l'espace manque dessous. | `docs/context/webui-agentic-ux-gap.md:162` (F35 : `ui/composer/AgentPicker.tsx:14`, neuf agents) ; `CIBLE.md:870-883`, `:892-895` | `scrollTop` du fil avant/après ouverture, rectangle de la liste vs viewport (AC-3) |
| « l'apparition des lignes d'exécution » (= **animation d'apparition**) | Entrée d'une ligne d'outil à son insertion : durée bornée, jouée **une fois**, sans rejeu sur mise à jour de la même part, sans décalage de mise en page. | arbitrage 2026-11-21 ; borne 120–240 ms = hypothèse `H-1` (aucun jeton de durée dans les documents lisibles) | `animationDuration` ≤ 0,24 s, `animationstart` = 1 par insertion (AC-4) |
| « l'animation quand l'outil s'exécute » (= **animation d'activité**) | Indicateur de mouvement **propre à chaque** ligne d'outil `running`, simultané et indépendant ; aucune sur une ligne terminée ; aucune hors `busy`. Déroge à « une animation par session » pour les lignes d'outil. | arbitrage 2026-11-21 ; `ADR-013:24-28`, `:38-39` (bornes conservées) ; `ADR-017:430` (assertion remplacée) | compte d'éléments `animationName !== "none"` = compte de lignes `running` (AC-5) |
| « visuelle pas fluide » → **mouvement réduit** | Une préférence système qui demande de supprimer, réduire ou **remplacer** les animations non essentielles ; ici : aucune animation ne tourne, mais le signal d'état est remplacé par une marque statique, jamais supprimé. | `https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion` (consulté 2026-11-21) ; `ADR-013:157-158` ; `ADR-017:552` (non vérifié) | émulation `reduce` : `animationName` = `none` partout, état encore lisible (AC-7) |
| **décalage de mise en page (CLS)** | Déplacement d'un élément visible entre deux frames, rapporté par la Layout Instability API (`layout-shift`) ; ici : aucune entrée non `hadRecentInput` ne cite un nœud du fil pendant le stream. | `https://web.dev/articles/cls` (consulté 2026-11-21 : Layout Instability API, `hadRecentInput`, seuil « bon » 0,1, `transform` n'engendre pas de shift) ; `CIBLE.md:127-128` | `PerformanceObserver({type:'layout-shift'})` + `getBoundingClientRect().top` de la prose (AC-8) |
| « quelque chose comme *thinking* » (= **Thinking**) | Libellé de la ligne de raisonnement **dans le fil** pendant le stream. Réservé au fil : le compositeur garde `Analysis`. `thinking` en minuscule (l'ancien libellé de `model.ts:106-107`) n'est plus admis. | arbitrage 2026-11-21 ; `gap:254` (F51), `gap:264` (A24) ; test de copie `docs/web-ui/PROGRESS.md:4428` | texte visible de la ligne de raisonnement ; pastille/`aria-label` du compositeur (AC-6, AC-10) |
| « pas assez intuitif » | **Écarté comme critère** : aucune convention de dépôt ni source externe ne le tranche, et il recouvre les quatre objets ci-dessus. Remplacé par AC-4, AC-6, AC-7 (un état se lit sans dépendre d'un mouvement). | — (terme non falsifiable) | — |

### Arbitrages utilisateur

Fixés, à traiter comme des décisions et non comme des questions.

- **A-1 · 2026-11-21 — libellé du raisonnement** : « **Thinking** » **dans le fil seulement** ; le
  compositeur garde « **Analysis** » comme réglage de variante. Conséquence : AC-6 impose les deux
  moitiés, AC-10 adapte le test de copie, et `K-5` enregistre le conflit avec `AC-13`/`D-0005`.
- **A-2 · 2026-11-21 — animation par outil** : **chaque outil en cours** a **sa propre** animation,
  même si plusieurs tournent. Cela **déroge explicitement** à la règle `L7` « au plus une animation
  par session » (`ADR-017:430`, `ADR-013:40-42`, `B-0001` `AC-7`). Conséquence : AC-5 remplace
  l'assertion, AC-9 liste la conséquence sur les tests `liveness` existants, `K-6` enregistre la
  dérogation, et la borne « rien n'anime au repos / l'animation meurt avec son état » est **conservée**.

### Critères d'acceptation

Convention de lecture : « réfuté si » nomme l'observation **contraire** ; c'est la seule chose qui
compte. Une observation se prend au navigateur (DOM, styles calculés, texte visible, capture,
`PerformanceObserver`) ou par un test nommé du paquet `packages/webui`. Les seuils en pixels et en
millisecondes sont tous mesurables ; celui qui n'a pas de source de dépôt est marqué `H-n`.

- **AC-1** (scroll — le contenu ne disparaît pas) : pendant un défilement manuel du fil, les lignes
  visibles restent dans le DOM et à l'écran ; aucun nœud `.turn` chevauchant le viewport ne porte
  `display: none`, `visibility: hidden` ni `content-visibility` autre que `visible`, et le compte de
  `.turn` est identique avant / pendant / après le geste.
  — réfuté si (a) `getComputedStyle(turn).contentVisibility` ≠ `"visible"` pour un tour chevauchant le
  viewport ; (b) `display` = `"none"` sur un tel tour, ou une bande vide de plus d'une hauteur de
  ligne persiste ≥ 2 frames entre deux tours (capture) ; (c) le compte de `.turn` change pendant un
  défilement sans aucun événement serveur reçu ; (d) un tour visible perd son identité DOM (nœud
  remplacé) pendant le geste.
  Vérification : observation navigateur (compte + styles calculés + capture) et test de rendu du
  corps vérifiant qu'aucun style de masquage n'est appliqué à un `.turn`.

- **AC-2** (scroll — position et suivi conditionnel) : si l'utilisateur n'est pas en bas, l'arrivée
  d'un `message.part.delta` / `message.part.updated` ne change **pas** `scrollTop` (Δ = 0 px, valeur
  de référence mesurée `492 → 492`, `D-0005:71`) et la ligne visible en haut du viewport reste la
  même ; si l'utilisateur est en bas, le fil suit la queue.
  — réfuté si (a) `scrollTop` varie de plus de 0 px sur un delta reçu alors que l'utilisateur est
  remonté ; (b) la ligne de tête du viewport n'est plus la même après un delta ; (c) alors que
  l'utilisateur est en bas, le dernier tour sort du viewport après un delta (le suivi ne fonctionne
  pas) ; (d) le fil est **rechargé** à chaque événement citant l'identifiant de session — fait mesuré
  en `CIBLE.md:131-134` — ce qu'on observe par la recréation des nœuds `.turn`.
  Vérification : navigateur, `scrollTop` + texte/identifiant de la ligne de tête avant/après un
  delta ; complément automatisable par un test de projection qui vérifie l'ajout sans remplacement.

- **AC-3** (sélecteur d'agent) : ouvrir le sélecteur affiche la liste **entière** dans le viewport,
  ou dans un panneau qui défile de lui-même ; le fil ne défile pas (Δ `scrollTop` du fil = 0) ; quand
  l'espace sous le déclencheur est inférieur à la hauteur de la liste, le panneau s'ouvre **au-dessus**.
  — réfuté si (a) l'ouverture change le `scrollTop` du fil ; (b) une option reste hors du viewport
  **et** hors du conteneur défilant du panneau (`panel.scrollHeight > panel.clientHeight` faux alors
  que des options sont hors viewport) ; (c) le panneau s'ouvre vers le bas en sortant du viewport
  alors que l'espace dessous est < hauteur de la liste ; (d) la liste recouvre la ligne qu'on relit
  (convention `CIBLE.md:892-893` : la liste pousse, elle ne recouvre pas).
  Vérification : navigateur — `scrollTop` du fil avant/après, `getBoundingClientRect()` du panneau vs
  `innerHeight`, présence des neuf agents, capture ; test de rendu pour le calcul de sens d'ouverture.

- **AC-4** (animation d'apparition des lignes d'outil) : une ligne d'outil insérée joue une entrée de
  durée bornée (≤ 240 ms, `H-1`), **une seule fois**, et ne rejoue pas quand la même part est mise à
  jour ; elle ne déplace pas la mise en page (AC-8).
  — réfuté si (a) `animationDuration` (ou `transitionDuration`) de la ligne > 0,24 s ; (b)
  `animationIterationCount` = `infinite`, ou plus d'un `animationstart` pour une seule insertion ;
  (c) la ligne rejoue son entrée à chaque `message.part.updated` de la **même** part
  (`animationstart` > 1 sans nouvelle part) ; (d) aucune entrée n'existe — insertion instantanée,
  contraire à l'arbitrage « apparition des lignes d'exécution ».
  Vérification : navigateur, `getComputedStyle` sur la ligne + compteur d'`animationstart` ; test
  nommé sur le rendu (l'animation est déclarée une fois, non répétée).

- **AC-5** (animation d'activité, **une par outil en cours** — dérogation `L7`) : chaque ligne
  d'outil `running` porte **sa propre** animation, simultanément et indépendamment ; le compte de
  lignes animées = le compte de lignes `running` ; aucune ligne `executed` / `failed` n'anime ;
  zéro animation quand la session n'est pas `busy`.
  — réfuté si (a) le compte d'éléments dont `animationName !== "none"` est **inférieur** au compte de
  lignes `running` (un indicateur partagé subsiste) ; (b) une ligne `executed`/`failed` porte une
  animation ; (c) une animation tourne alors que la session est `idle` (`ADR-013:24-28`, `:38-39`
  restent en vigueur) ; (d) deux lignes `running` partagent le même nœud d'animation.
  Vérification : test nommé `liveness` (assertion inversée, cf. AC-9) + observation navigateur du
  compte `animation-name` **par ligne**, avec deux outils lancés en parallèle.

- **AC-6** (libellé du raisonnement, dans le fil) : pendant le stream, la ligne de raisonnement
  affiche exactement `Thinking` ; le compositeur conserve `Analysis` (pastille, `aria-label`, titres
  du dialog et de la listbox).
  — réfuté si (a) le texte visible de la ligne de raisonnement n'est pas `Thinking` pendant qu'elle
  est en cours ; (b) `Thinking` apparaît dans la pastille du compositeur, son `aria-label`, le dialog
  ou la listbox (l'arbitrage réserve `Analysis` au compositeur) ; (c) la pastille ou l'`aria-label`
  ne dit plus `Analysis` (régression du fait mesuré `PROGRESS.md:4433`).
  Vérification : navigateur, `innerText` de la ligne et de la pastille ; test de copie (AC-10).

- **AC-7** (mouvement réduit) : sous `prefers-reduced-motion: reduce`, aucune animation ne tourne
  dans le fil (`animationName` = `none` pour tout nœud du fil) **et** l'état « en cours » reste
  lisible par un signal statique.
  — réfuté si (a) un `animationName !== "none"` subsiste sous `reduce` ; (b) sous `reduce`, une ligne
  `running` ne se distingue plus d'une ligne `done` (le signal a été **supprimé** au lieu d'être
  remplacé — `ADR-013:157-158`) ; (c) les deux rendus sont identiques, la préférence n'étant pas lue.
  Vérification : navigateur avec émulation `reduce` (capture + styles calculés) ; test nommé si le
  harnais permet de simuler la préférence (dépendance `C-11`).

- **AC-8** (décalage de mise en page) : pendant un tour complet en stream (≥ 10 deltas), aucune
  entrée `layout-shift` **non** marquée `hadRecentInput` ne cite un nœud du fil ; la prose déjà
  affichée ne bouge pas quand une ligne d'outil ou de raisonnement est insérée.
  — réfuté si (a) `PerformanceObserver({type:'layout-shift'})` capture une entrée
  `hadRecentInput === false` dont `sources[].node` appartient au fil ; (b) `getBoundingClientRect().top`
  du paragraphe en cours de lecture varie entre deux frames du stream ; (c) `transitionProperty` d'une
  ligne animée inclut `height`, `width`, `top`, `left` ou `margin` (ces propriétés provoquent le shift
  que `transform`/`opacity` évitent — web.dev, consulté 2026-11-21).
  Vérification : navigateur, `PerformanceObserver` + mesure `getBoundingClientRect` avant/après
  insertion ; capture.

- **AC-9** (tests `liveness` remplacés — conséquence de `A-2`) : l'assertion « au plus **un** élément
  avec `animation-name` actif par session » (`ADR-017:430`, `ADR-013:147-148`, `B-0001` `AC-7`) est
  remplacée par « une animation par ligne `running`, zéro au repos » ; le test couvre le cas à **deux
  outils `running` simultanés**.
  — réfuté si (a) l'assertion « au plus un » subsiste dans le test `liveness` (grep de
  `au plus un|at most one` → 0 occurrence après remplacement) ; (b) le test ne contient aucun cas à
  deux outils `running` ; (c) la suite reste verte avec un indicateur unique partagé — contrôle par
  mutation : remplacer l'animation par ligne par un seul nœud doit faire **échouer** le test.
  Vérification : `vitest run` du fichier nommé → exit 0 ; mutation décrite → exit ≠ 0.

- **AC-10** (test de copie adapté, pas neutralisé) : le test de copie qui mesurait `thinking` = 0
  (`PROGRESS.md:4428`) autorise exactement `Thinking` sur la ligne de raisonnement, tout en continuant
  d'interdire les noms de types de part (`reasoning`, `step-start`, `step-finish`) et `Analysis` dans
  le fil.
  — réfuté si (a) la suite échoue sur le nouveau libellé `Thinking` (test non adapté) ; (b) le test a
  été neutralisé — plus aucune assertion n'interdit `reasoning` / `step-start` ; (c) `Analysis`
  apparaît dans le fil (`innerText` du fil) alors que l'arbitrage `A-1` le réserve au compositeur.
  Vérification : `vitest run` du fichier de copie → exit 0 ; grep des jetons interdits restants > 0 ;
  `innerText` du fil.

### Hypothèses

- **H-1** · la borne de durée d'une animation d'apparition est **120–240 ms** · réfutation : aucun
  jeton de durée de mouvement n'a été trouvé dans les documents lisibles (la lecture du code source
  est interdite à cette mission) ; si un jeton existe dans `packages/webui`, AC-4 s'aligne sur lui et
  la borne littérale change. Mesure : `getComputedStyle().animationDuration`.
- **H-2** · la disparition du contenu vient d'un **masquage** (`display:none` / `content-visibility`)
  ou d'un **remplacement de nœuds**, pas d'une reconstruction du conteneur défilant · réfutation : si
  AC-1 est vert (comptes et styles conformes) et que le défaut persiste, la cause est le conteneur
  (clé/remontage), et AC-1 doit alors viser l'identité du conteneur. Indice de départ : `D-0005:64`
  atteste qu'un `display:none` du corps existe déjà pour la vue `Logs`.
- **H-3** · `Thinking` ne réintroduit pas le jargon interdit par `B-0001` `AC-8` · réfutation : si
  `thinking` est un nom de type de part dans le protocole, `AC-8` s'applique et l'arbitrage `A-1`
  revient en question ; le relevé nomme le type `reasoning` (`gap:254`, F51), pas `thinking`.

### Contrats à remplacer

Nommés ici pour qu'aucun lot n'implémente l'inverse d'un contrat encore en vigueur. Un remplacement
**n'est effectif** qu'une fois `D-0009` rendue : jusque-là, ces lignes disent ce que `B-0002` change.

| Contrat en vigueur | Ce qu'il imposait | Remplacé par / portée |
|---|---|---|
| `docs/NEED.md#B-0001` **AC-7** | « au plus **un** élément animé par session » | **AC-5** pour les lignes d'outil. AC-7 **reste valable** pour le rail et le compositeur. |
| `ADR-013` **règle 6** (`:40-42`) et §E.5 (`:147-148`) | une animation par session, comptable dans le DOM | même dérogation, **limitée** aux lignes d'outil `running` ; « rien n'anime au repos » et « l'animation meurt avec son état » (règles 1 et 5) **inchangées**. |
| `ADR-017` §H **`L7`** (`:430`) | test « au plus un élément avec `animation-name` actif par session » | **AC-9** : une animation par ligne `running`, zéro au repos, cas à deux outils. |
| `docs/NEED.md#B-0001` **AC-13** (partie « pense » pour décrire une génération) + `docs/GLOSSARY.md:40` (« langage centré sur la tâche ») | ne pas décrire une génération par « pense » | **AC-6** : `Thinking` est le libellé retenu **dans le fil**, par arbitrage `A-1` daté. Le reste de la règle tient (pas d'impératif avec l'agent comme sujet, pas de « comprend »/« ressent »). |
| `D-0005` **QA-3** (`PROGRESS.md:4433` : `Analysis` partout, `reasoning` = 0) | `Analysis` remplace `Reasoning` dans le compositeur **et** dans le fil ; test de copie sans `thinking` | **AC-6** / **AC-10** : `Analysis` reste **dans le compositeur seulement** ; `Thinking` entre dans le fil ; le test de copie est **adapté**, pas supprimé. |

- `B-0001` **AC-8** (zéro jargon) **n'est pas remplacé** : `thinking` n'est pas un nom de type de part
  (`H-3`). Il reste la raison pour laquelle AC-10 garde ses interdits.
- Conflits enregistrés côté lexique : **K-5** (`Thinking` vs « langage centré sur la tâche ») et
  **K-6** (une animation par outil vs une par session).

### Dépendances de capacité

| # | Capacité nécessaire | AC concerné | État de la preuve |
|---|---|---|---|
| C-9 | État `running` par part `tool`, projeté côté client | AC-5 | **établi** — `gap:36-39` (F1-F3 : `domain/stream.ts:34`, `:56`, `model.ts:96`) |
| C-10 | Liste d'agents exposée et comptée (neuf agents) | AC-3 | **établi** — `gap:162` (F35), `GET /agent` |
| C-11 | Préférence `prefers-reduced-motion` lisible **et émulable** dans le harnais de test | AC-7 | **à établir** — `ADR-017:552` la note non vérifiée |
| C-12 | `PerformanceObserver` `layout-shift` disponible dans le navigateur de QA | AC-8 | établi côté navigateur (web.dev, 2026-11-21) ; **à établir** côté harnais |
| C-13 | Mécanisme actuel de masquage / remplacement du fil (cause de la disparition) | AC-1, AC-2 | **à établir** par l'explorateur — lecture du code interdite à ce besoin ; indice `D-0005:64` |
| C-14 | Sens d'ouverture d'un panneau ancré (au-dessus / au-dessous) calculable | AC-3 | **à établir** — convention de liste documentée (`CIBLE.md:892-895`), mécanisme non mesuré |

### Hors périmètre

- **Priorité, ordonnancement, découpage en lots** : décision de l'orchestrateur.
- **Choix d'implémentation** : virtualisation du fil, bibliothèque d'animation, noms de jetons CSS,
  composant de panneau. Le besoin dit ce qui s'observe, pas comment.
- **Libellé après la fin du stream** (forme passée éventuelle) : `Q1`, hors AC ; AC-6 ne couvre que
  l'état « en cours ».
- **Réécriture d'`ADR-013`** : `Q2` ; la dérogation est d'abord consignée dans ce bloc et au lexique.
- **Retour depuis la vue `Logs`** : déjà couvert et mesuré (`D-0005:64`, `:71`, `492 → 492`) — non
  rouvert ici.
- **`Analysis` dans le compositeur** : conservé tel quel, aucune modification demandée.
- **Textes de la prose de l'agent**, densité du fil, icônes de famille : couverts par `B-0001`
  (`AC-1`, `AC-4`, `AC-12`), non repris.
- **Défauts d'environnement connus** : `400` sur `GET /session/status`, backend 4096 non redémarré
  (`D-0008`), buffer `Logs` global — hors sujet de ce bloc.
- **Dimensions `Q1`-`Q3` de `B-0001`** (undo, cadran d'autonomie, espace de tâche) : inchangées.

### Questions ouvertes

Deux, fermées, aucune ne bloque un `AC-n`.

- **Q1 · Libellé du raisonnement après la fin du stream** — l'arbitrage `A-1` fixe « Thinking »
  pendant le stream ; l'état terminé n'est pas arbitré, et AC-6 s'arrête donc à l'état « en cours ».
  - **Q1-a** — Garder une **forme passée** (« Thought ») sur la ligne terminée, comme avant
    (`gap:254`, F51 : `thinking` / `thought`). Conséquence : AC-6 gagne une seconde assertion et
    AC-10 doit autoriser deux jetons.
  - **Q1-b** — Garder `Thinking` **dans tous les états** (aucune forme passée). Conséquence : un seul
    jeton à autoriser, mais une ligne terminée affiche un libellé au présent.
  - réponse: —
- **Q2 · Où la dérogation à `L7` est écrite** — l'arbitrage `A-2` est rendu ; reste le support.
  - **Q2-a** — La consigner **seulement dans `B-0002`** (et au lexique, `K-6`) ; `ADR-013` et
    `ADR-017` restent inchangés, la dérogation est citée. Conséquence : aucune réécriture d'ADR, mais
    deux textes disent des choses différentes et un lot peut suivre l'ancien.
  - **Q2-b** — **Amender** la règle 6 d'`ADR-013` et l'assertion de `L7` par une décision
    (`D-0009`), en restreignant « une animation » au rail et au compositeur. Conséquence : les ADR
    redeviennent cohérents ; coûte une modification d'ADR hors du périmètre de ce bloc.
  - réponse: —

### Suite

- Décision attendue : `docs/DECISIONS.md#D-0009`, portant sur `AC-1` … `AC-10` et sur `Q1`-`Q2`.
- Lexique : `docs/GLOSSARY.md` — sept termes ajoutés (dont `Thinking`), un remplacement (`R-1`) et
  deux conflits (`K-5`, `K-6`).
- Relevé d'écart : `docs/context/webui-agentic-ux-gap.md` ne couvre pas ces quatre objets comme
  défauts mesurés (le scroll y figure en `CIBLE.md:131-134` comme fait de conception, pas comme
  verdict). Un relevé dédié n'est pas produit ici.

## B-0003 · Gestion des sous-agents de session : liste, carte, chat, pilotage

- **Statut**: prêt à décider: oui
  - Portée du `oui` : `AC-1` … `AC-8` décidables — chacun nomme l'observation qui le contredit. Seule
    réserve : `AC-6` (Carte) **conditionné à `Q1`** (maquettes, `D-0026` point 3), inactif jusque-là ;
    `Q2` ne touche qu'un cas exclu d'`AC-4` ; `Q3` étend `AC-1` sans en changer l'observation. Aucune
    des trois ne bloque un AC non conditionné.
  - Ce bloc **exécute le point (1) de `D-0026`** ; il ne décide ni priorité, ni lot, ni architecture
    de la vue Carte.

- **Demande** (verbatim, 2026-11-22) : « j'ai besoin maintenant de quoi gérer les agents de mes
  sessions. Depuis la session principales qui orchestre, je veux pouvoir:
  - accéder la liste hiérarchisé des sous agents de la session (vue liste)
  - accéder à la carte RAG des sous agents de la session (vue RAG)
  - accéder en un clic au chat du sous agent deuis la liste ou la carte RAG
  - Disposé du même composant de saisie de prompt que celui de l'agent principal pour piloter moi
    même les sous agents quand je veux
  - utiliser le même thread pour tous les agents »
  - Reformulation falsifiable (≤ 2 lignes) : depuis le fil de la session qui orchestre, (a) lister les
    sous-agents **en lignes hiérarchisées**, (b) ouvrir le fil d'un sous-agent **en un clic**, (c) y
    **envoyer** un prompt avec le compositeur du fil principal, (d) rendre ce fil par le **même
    composant** — un fil par agent, jamais un fil fusionné. La « carte RAG » n'a pas de définition au
    dépôt : elle reste une question, pas un critère actif.

### Termes levés

Ordre de résolution : convention du dépôt (`ADR-012`, `webui-agentic-ux-gap.md`, `sorties/agents.md`,
`GLOSSARY.md`, `packages/webui/AGENTS.md`), puis arbitrage utilisateur (`A-1`) ; aucune référence
externe n'a été nécessaire — le dépôt tranche six termes, sauf « RAG ». Lexique : `docs/GLOSSARY.md`.

| Terme | Définition retenue | Source | Mesure / observation |
|---|---|---|---|
| « sous-agent de la session » | Session **enfant** dont `parentID` désigne la session courante — donc les **enfants directs** ; une délégation `task` crée une session enfant réelle et adressable comme une session. La **récursivité** (petits-enfants) n'est pas établie : `session.children(parentID)` est une lecture d'un niveau. Profondeur = `Q3`. | `ADR-012:24-25` (`session.children(parentID)`, `session/session.ts:597`) ; route `groups/session.ts:86` citée en `gap:297` ; `D-0024:350` (« chaque étape reste une session enfant réelle ») | `GET /session/{id}/children` → `Info[]` avec `parentID` (`ADR-012:121`) |
| « liste hiérarchisée » | Arbre parent→enfant rendu **en lignes** : une ligne par session enfant, indentée d'un niveau par profondeur, portant agent + statut + accès au chat ; ni carte, ni panneau permanent. Remplace le panneau actuel. | `GLOSSARY:21` (« ligne vs carte », `CIBLE.md:37`, `:138`, `:510`) ; état actuel `gap:285` (F60 : `AgentsPanel` monté hors du corps défilant, `Thread.tsx:221`) | compte de rangées = compte d'enfants ; hauteur de rangée ≤ 2 lignes (AC-1, AC-8) |
| « chat du sous-agent » | Fil de la session enfant rendu par le **même composant** `Thread` que la session principale, dans le même écran, avec un fil d'Ariane vers le parent. | `ADR-012:91-92` (« Open a child like a session, in the same thread, with a breadcrumb back to its parent ») ; `packages/webui/AGENTS.md:40` (écran = nom du domaine, `Thread`) ; arbitrage `A-1` | même racine DOM / même module que le fil principal (AC-3) |
| « piloter » | Envoyer un prompt à la session enfant **sélectionnée** depuis le compositeur, sans changer d'écran ; le message apparaît dans le fil de cet enfant et **pas** dans celui du parent. Cas « enfant occupé » : `Q2`, **hors** `AC-4`. | arbitrage `A-1` ; `ADR-012:121` (statut par session) ; `packages/webui/AGENTS.md:40` (`Composer`) | messages du fil enfant +1, messages du fil parent inchangés (AC-4) |
| « même thread » | Le **composant de rendu** est partagé, pas le contenu : un fil par agent, chaque fil n'affiche que les messages de sa session. Aucune timeline unifiée entrelaçant deux agents. | arbitrage `A-1` (2026-11-22) ; `D-0026:363` (« aucune timeline unifiée entrelacée ») | un seul `sessionID` par fil (AC-3, AC-7) |
| « carte RAG » | **Non résolu — aucune définition au dépôt.** Trois lectures candidates en `Q1` (flux de contexte / carte sémantique des agents / graphe d'orchestration augmenté). Aucun `AC-n` non conditionné ne s'y appuie. | `D-0026:363` (« le terme RAG n'a aucune définition au dépôt ») ; recherche `RAG\|retrieval` dans `docs/` : 0 occurrence de définition | — (Q1) |
| **statut d'un agent** | Vocabulaire **fermé** `idle` / `busy` / `retry` côté serveur, plus `blocked` **dérivé** côté client (permission ou question en attente), lu **par session**. | `ADR-012:48-59`, `:119-120` (`GET /session/status` → toutes les sessions ; `session.status` / `session.idle`) | texte de rangée + identité DOM des autres rangées (AC-5) |
| « hiérarchisé » (densité) | Une ligne par fait, pas une carte : ce qui vaut pour une action d'outil vaut pour une délégation. Zéro jargon de harnais à l'écran. | `GLOSSARY:21`, `:23` (jargon), `:30` (piste d'audit) ; `docs/web-ui/sorties/agents.md:24-26` (états `queued/running/executed/failed`) | `innerText` de la vue (AC-8) |

### Arbitrages utilisateur

Fixé, à traiter comme une décision et non comme une question.

- **A-1 · 2026-11-22 — un fil par agent** : « un fil par agent, rendu par le même composant que l'agent
  principal » ; **aucune timeline unifiée entrelacée**. Conséquence : `AC-3`/`AC-7` imposent l'isolement
  des messages, `AC-4` cible une session précise ; la timeline unifiée passe en hors-périmètre.

### Critères d'acceptation

Convention de lecture : « réfuté si » nomme l'observation **contraire**, seule chose qui compte
(`D-0001:13`). Une observation se prend au navigateur (DOM, texte visible, styles, capture,
`MutationObserver`) ou par un test nommé du paquet `packages/webui` ; aucun seuil n'est inventé.

- **AC-1** (liste hiérarchisée) : depuis le fil de la session courante, la vue Liste affiche **une
  ligne par session enfant** retournée par `GET /session/{id}/children`, indentée d'un niveau par
  profondeur, chaque ligne portant l'agent, la description courte de la délégation et son statut ;
  aucune ligne pour une session non enfant ; le clic sur une ligne ouvre le chat de cet enfant.
  — réfuté si (a) le compte de rangées diffère du compte d'enfants retourné par la route ;
  (b) une carte ou un bloc multi-lignes tient lieu de rangée (hauteur > 2 × `line-height`) ;
  (c) deux enfants de même profondeur n'ont pas la même indentation, ou un enfant n'est pas indenté
  sous son parent ; (d) une session sans `parentID` égal à la session courante apparaît ;
  (e) cliquer une rangée ne change pas le fil affiché.
  Vérification : navigateur — compte de rangées vs réponse de la route (panneau réseau), styles
  calculés d'indentation, clic ; test nommé de projection (arbre → rangées, indentation = profondeur).

- **AC-2** (accès en un clic, retour au parent) : **un seul** clic primaire sur une rangée (ou un
  nœud de la carte, cf. `AC-6`) ouvre le chat de cet enfant **dans le même écran** ; un fil d'Ariane
  visible nomme la session affichée et son parent ; un clic sur le parent ramène à son fil et la
  liste retrouve son état antérieur.
  — réfuté si (a) plus d'un clic est nécessaire pour atteindre le chat de l'enfant ;
  (b) le chat s'ouvre dans un autre écran ou un onglet plein, sans chemin de retour visible ;
  (c) aucun fil d'Ariane, ou il ne nomme pas le parent (on ne peut pas dire quelle session on lit) ;
  (d) le retour au parent recharge son fil (nœuds `.turn` recréés) ou remet son défilement à 0 ;
  (e) le chemin de retour exige de rouvrir l'enfant depuis le rail des sessions de travail — les
  enfants en sont exclus par construction (`ADR-012:24`, `session/session.ts:959,999`).
  Vérification : navigateur — un clic, capture avant/après, identité DOM des `.turn` du parent au
  retour, `scrollTop` avant/après.

- **AC-3** (même composant de fil, pas de contamination) : le fil d'un enfant est rendu par le
  **même composant** que le fil de la session principale (même racine DOM, même module) ; il
  n'affiche que les messages de la session enfant ; passer de l'enfant A à l'enfant B ne laisse
  aucun message de A.
  — réfuté si (a) la racine DOM du fil enfant diffère de celle du fil principal (composant dédié aux
  sous-agents) ; (b) un tour affiché dans le fil enfant porte un `sessionID` autre que celui de
  l'enfant ; (c) après bascule A→B, le compte de messages du fil ≠ compte des parts de B, ou un
  message de A subsiste ; (d) le fil enfant n'affiche ni en-tête de session ni statut — ce n'est
  alors pas le même lecteur.
  Vérification : navigateur — comparaison de racine/classes entre les deux fils, `sessionID` par
  tour, comptes après bascule ; test nommé (le même composant rend deux sessions sans fuite d'état).

- **AC-4** (piloter avec le même compositeur) : dans le fil d'un enfant sélectionné, le compositeur
  est **le même composant** que celui du fil principal et il est actif (focus, saisie, envoi) ;
  l'envoi **cible la session enfant** : le message apparaît dans le fil de l'enfant et le compte de
  messages du fil parent est inchangé. Le cas « enfant occupé » est hors de cet AC (`Q2`).
  — réfuté si (a) le compositeur est absent, désactivé ou en lecture seule dans le fil enfant ;
  (b) l'envoi atterrit dans le fil parent, ou crée une nouvelle session au lieu d'écrire dans
  l'enfant ; (c) le message envoyé n'apparaît dans aucun fil ; (d) le compositeur du fil enfant est
  un composant distinct (racine DOM / `data-testid` ≠ celui du principal) ; (e) l'envoi modifie le
  fil parent (message ou compteur).
  Vérification : navigateur — saisie clavier directe puis Entrée, comptes des deux fils avant/après ;
  test nommé avec transport espionné : l'appel porte le `sessionID` de l'enfant, pas celui du parent.

- **AC-5** (statut vivant, par enfant) : chaque rangée porte le statut de **sa** session
  (`idle` / `busy` / `retry`, plus `blocked` si une permission ou une question attend) ; quand un
  enfant change d'état, sa rangée change et **les autres restent identiques** (nœud et texte).
  — réfuté si (a) une rangée n'expose aucun statut, ou toutes les rangées affichent le même statut
  (statut global de la session courante) ; (b) un changement d'état sur l'enfant A modifie le texte
  ou remplace le nœud d'une rangée B ; (c) la liste entière est recréée à chaque événement (toutes
  les rangées remplacées) ; (d) `blocked` n'est pas distinguable de `idle` à l'écran.
  Vérification : navigateur — `MutationObserver` sur le conteneur de liste pendant un changement
  d'état d'un seul enfant (mutations attribuées à une seule rangée), capture des trois états ;
  test nommé de projection (statut par session, `blocked` dérivé).

- **AC-6** (vue Carte — **conditionné à `Q1`**) : une bascule Liste/Carte existe et ne quitte pas
  l'écran ; la vue Carte rend **un nœud par sous-agent**, un clic sur un nœud ouvre le chat de cet
  enfant, et **au repos** aucun panneau ni chrome permanent n'est affiché à côté du fil (une vue,
  pas un panneau).
  — réfuté si (a) la bascule change d'écran ou recharge le fil ; (b) le compte de nœuds diffère du
  compte d'enfants ; (c) un clic sur un nœud ne mène pas au chat de l'enfant ; (d) la carte reste
  montée en permanence à côté du fil au repos.
  — **Tant que `Q1` n'est pas tranchée**, `AC-6` est réfuté par une seule observation : un lot
  implémente une carte sans maquette relue (`D-0026:363`, point 3) ; il est alors **inactif**.
  Vérification : après `Q1` — navigateur (bascule, comptes de nœuds, clic, capture au repos) ; avant
  `Q1` — `docs/design/subagents/` contient trois maquettes relues et `Q1` porte sa réponse.

- **AC-7** (aucune timeline unifiée) : aucun fil n'affiche les messages de deux sessions : chaque
  tour rendu porte un seul `sessionID`, celui de la session du fil ; le fil du parent n'insère aucun
  tour d'enfant.
  — réfuté si (a) deux `sessionID` distincts apparaissent parmi les tours d'un même fil ;
  (b) un tour d'enfant est rendu dans le fil du parent (entrelacement, même replié) ;
  (c) une vue « fil global » agrégeant plusieurs sessions existe, fût-elle optionnelle.
  Vérification : navigateur — relevé du `sessionID` de chaque tour des deux fils ; test nommé
  (le rendu d'un fil refuse les messages d'une autre session).

- **AC-8** (densité : une ligne par sous-agent, zéro jargon) : la vue Liste tient **une ligne par
  sous-agent** (nom ou description courte + agent + statut) sans carte ni panneau permanent au
  repos ; le texte visible ne contient aucun jeton de harnais (`parentID`, `subtask`,
  `HIDDEN_TYPES`, `step-start`, `step-finish`, identifiant de session présenté comme un titre).
  — réfuté si (a) le compte de rangées diffère du compte d'enfants, ou une rangée en regroupe
  plusieurs ; (b) une rangée dépasse 2 × `line-height` au repos ; (c) `innerText` de la vue contient
  l'un des jetons listés ; (d) le panneau de sous-agents actuel (`gap:285`, `Thread.tsx:221`) reste
  monté visiblement hors de la vue Liste/Carte.
  Vérification : navigateur — `getBoundingClientRect().height` par rangée vs `line-height`,
  `innerText` de la vue, capture ; `grep -c` des jetons sur le texte capturé → 0.

### Hypothèses

- **H-1** · la profondeur d'usage est **un niveau** · réfutation : si la majorité des enfants d'une
  session réelle a elle-même des enfants, `AC-1` indente sur N niveaux et `Q3` devient bloquante ;
  mesure : `GET /session/{id}/children` rejoué sur chaque enfant.
- **H-2** · l'envoi vers un enfant passe par **la même** opération que pour la principale, avec le
  `sessionID` en paramètre · réfutation : sans envoi adressable, `AC-4` est **impossible** et doit
  être retiré, pas simulé (`D-0026:366`) ; mesure : appel réel sur une session enfant, message rendu.

### Dépendances de capacité

**Aucune n'est affirmée existante** : les indices sont des citations documentaires (`ADR-012` est
*Proposed*), pas une vérification de code. Le relevé `docs/context/webui-subagents-gap.md` existe au 2026-11-22
(statique, HEAD `e3917f291`, aucune exécution) et ne lève aucun de ces états ; cité en abrégé `subagents-gap:`.

| # | Capacité nécessaire | AC concerné | État | Indice documentaire (non vérifié) |
|---|---|---|---|---|
| C-15 | Route listant les enfants d'une session (`GET /session/{id}/children` → `Info[]`) | AC-1, AC-8 | **à établir** — jamais consommée par la webui | `subagents-gap:27-31` (F7-F11 : `groups/session.ts:86`, handlers `:110`, `:482`) ; `:155` (M3 : client en `?roots=false`, `transport/session.ts:235`) |
| C-16 | Récursivité : obtenir les enfants d'un enfant, ou la descendance complète | AC-1 (Q3-b) | **à établir** — prédicat = égalité stricte, un niveau | `subagents-gap:26` (F6 : `session.ts:619`, `eq(parent_id, parentID)`) ; `:156` (M4) |
| C-17 | Envoi d'un prompt **adressé** à une session enfant depuis le client | AC-4 | **à établir** | `subagents-gap:56` (F24 : `prompt: /:sessionID/message`) ; `:171` (A3 : 0 `Composer\|onSend` dans `AgentChat.tsx`) ; hypothèse `H-2` |
| C-18 | Flux d'événements **par session** (`session.status`, `session.idle`, parts) souscriptible pour un enfant ouvert | AC-3, AC-5 | **à établir** | `ADR-012:120`, `:146-147` (le store ne doit pas s'abonner aux deltas) ; question ouverte `ADR-012:192-195` |
| C-19 | Statut par session côté client (magasin `activity: Map<sessionID, State>`) | AC-5 | **à établir** | `ADR-012:132-135` (conception, non mesurée) |
| C-20 | Réutilisation du composant de fil et du compositeur pour une session non courante | AC-3, AC-4 | **à établir** | `packages/webui/AGENTS.md:40` (nommage `Thread`, `Composer`) ; aucun fait d'usage multi-session |
| C-21 | Navigation retour vers la session parente sans perte d'état du fil | AC-2 | **à établir** | `ADR-012:91-92` (fil d'Ariane, conception) ; `gap:285` (`AgentsPanel` monté dans `Thread`) |

### Hors périmètre

- **Priorité, ordonnancement, découpage en lots** : décision de l'orchestrateur.
- **Définition de « RAG »** : `Q1` et les maquettes `docs/design/subagents/` ; aucun AC non conditionné ne s'y appuie.
- **Timeline unifiée entrelacée** : rejetée par `A-1`, ce n'est pas une option ; **enfants dans le rail** :
  exclusion maintenue (`ADR-012:24`, `:94`).
- **Enfant occupé** (mise en file / refus / steer) : `Q2`, hors `AC-4`.
- **Interruption, annulation, permissions et questions d'un enfant** : portées par le fil et `B-0001`
  (`AC-7`), non rouvertes ici.
- **Choix d'implémentation** (technologie de la carte, virtualisation, jetons CSS, forme de la bascule) ;
  **coût, jetons, durée** d'un sous-agent déjà traités par `docs/web-ui/sorties/agents.md:32-36`.
- **Grille UI** : `docs/design/UI-GRID.md` absent du dépôt (vérifié par `glob`) ⇒ chaque AC nomme son
  décideur dans sa vérification, aucune ligne de grille n'est citée.

### Questions ouvertes

Trois, fermées. **Aucune ne bloque un `AC-n` non conditionné** ; seule `Q1` gèle `AC-6`.

- **Q1 · Que désigne la « carte RAG » ?** — aucune définition au dépôt (`D-0026:363`) ; à trancher après
  trois maquettes relues, aucune option n'étant un simple graphe hiérarchique (= la liste redessinée, `D-0026:365`).
  - **Q1-a — flux de contexte** : *ce que chaque sous-agent a reçu* (documents, extraits, outils, contexte
    du parent). Conséquence : traçabilité des sources à établir ; `AC-6` gagne une assertion sur la donnée.
  - **Q1-b — carte sémantique des agents** : *les agents et leurs proximités* (rôle, périmètre, recouvrement).
    Conséquence : aucune traçabilité requise, mais le rôle doit être exposé ; `AC-6` porte sur les nœuds.
  - **Q1-c — graphe d'orchestration augmenté** : l'arbre *plus* les liens de dépendance et de données.
    Conséquence : couvre a et b, au prix d'une source de liens à établir (C-16) ; risque de redevenir la liste.
  - réponse: —
- **Q2 · Que faire quand l'enfant sélectionné est déjà `busy` ?**
  - **Q2-a — mettre en file** : le prompt part à la fin du tour en cours ; état d'attente à afficher, capacité de file à établir.
  - **Q2-b — refuser** : envoi bloqué avec message près du compositeur ; aucune capacité nouvelle, attente sans fin visible.
  - **Q2-c — steer** : insertion dans le tour en cours ; dépend entièrement du serveur, l'option tombe sans lui (`D-0026:366`).
  - réponse: —
- **Q3 · Quelle profondeur la liste couvre-t-elle ?**
  - **Q3-a — enfants directs** : une génération, indentation d'un niveau, `C-15` seul ; un petit-enfant reste invisible.
  - **Q3-b — tous les descendants** : indentation = profondeur, `C-16` requis ; vue complète, liste plus longue.
  - réponse: —

### Suite

- Décision de mise en œuvre à ouvrir **après** `D-0026` (qui ordonne ce bloc), portant sur
  `AC-1` … `AC-8` et sur `Q1`-`Q3`.
- Relevé de capacité : `docs/context/webui-subagents-gap.md` (2026-11-22) laisse C-15 … C-21 `à établir`
  — il manque la preuve d'exécution et la consommation de la route `children` (`D-0026` point 4).
- Maquettes : `docs/design/subagents/` existe (`index.html`, `a-context-flow.html`, `proposals.md`) ;
  `Q1` reste non tranchée, donc `AC-6` inactif.
- Lexique : `docs/GLOSSARY.md` — sept termes ajoutés (dont `carte RAG`, non résolue) et un conflit
  (`K-7`, panneau de sous-agents vs vue en lignes).
