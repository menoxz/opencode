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
