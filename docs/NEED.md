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
