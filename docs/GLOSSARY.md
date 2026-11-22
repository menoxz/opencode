# Lexique — termes qui portent une décision

Append-only. Un terme résolu = une ligne réutilisable : **terme · définition · source · date**.
Un terme déjà présent **se cite**, il ne se redéfinit pas ; une définition qui change se remplace
explicitement en citant la ligne précédente (section « Remplacements »).
Sources admises : convention du dépôt (`chemin:ligne`), ADR, texte de besoin daté. Une définition
sans source n'entre pas ici — elle devient une question dans `docs/NEED.md`.

Date d'ouverture : 2026-11-20. Bloc d'origine : `docs/NEED.md#B-0001`.

---

## 1. Termes du besoin

| Terme | Définition | Source | Date |
|---|---|---|---|
| **besoin falsifiable** | Bloc `B-NNNN` dont chaque critère `AC-n` nomme l'observation qui le contredit ; une dimension sans observation contraire n'est pas un critère, c'est une question. | `docs/DECISIONS.md:13` (critère de D-0001) | 2026-11-20 |
| **transparence** | Rendre le processus **lisible et auditable à la demande**, pas tout montrer : une ligne par fait au repos, le détail sur la ligne. | `docs/web-ui/CIBLE.md:29-44`, `:48` ; texte source 2026-11-20 | 2026-11-20 |
| **divulgation progressive** | Une ligne compacte au repos ; le détail (arguments, sortie, raisonnement) s'ouvre **sur l'entrée elle-même**, jamais sur un conteneur qui emporterait ses voisines. | `CIBLE.md:95`, `:167`, `:526` ; texte source 2026-11-20 | 2026-11-20 |
| **interface condensée** | Tenir en une ligne plutôt que cacher. Le repli global a été mesuré comme un échec (« le repli n'allégeait pas le fil, il le vidait ») et retiré. | `CIBLE.md:512`, `:516-526` | 2026-11-20 |
| **ligne vs carte** | Une action de l'agent est **une ligne**, jamais une carte : un fait, un libellé, une icône de famille. Une carte est un défaut, pas une variante. | `CIBLE.md:37`, `:138`, `:510` | 2026-11-20 |
| **action significative** | Action dont l'exécution change un fichier, lance une commande, délègue à un sous-agent, ou attend une décision. Lue par la **famille d'icône**, pas par le nom d'outil. | `CIBLE.md:38` (familles lecture/écriture/commande/recherche/sous-agent/question/plan/tâches/compétence/web/objectif) | 2026-11-20 |
| **jargon** | Vocabulaire interne du harnais à l'écran : phases nommées (`tir(s) de garde-fou`, `loaded …`, `Injecting…`), noms de types de part (`step-start`, `step-finish`), identifiants d'outil présentés comme des phrases. Interdit. | `docs/adr/ADR-013-liveness-feedback-quality-bar.md:35-37` (règle 4) | 2026-11-20 |
| **signal de confiance** | Pas une note chiffrée : la confiance se calibre par la **visibilité du cycle de vie** (une étape en cours se distingue d'une étape finie) et par les **bornes du mouvement** (rien n'anime sans raison). | `ADR-013:21-44` (règles 1, 5, 6) | 2026-11-20 |
| **supervision** | L'utilisateur garde l'arrêt à portée : l'arrêt vit dans la surface de contrôle, en un geste, sans menu, là où le regard est déjà. | `ADR-013:32-34` (règle 3), `:43-44` (règle 7) | 2026-11-20 |
| **un fait, un endroit** | Un même fait d'état n'est rendu qu'à un seul endroit ; deux rendus font deux sources qui peuvent diverger. | `ADR-013:29-31` (règle 2) | 2026-11-20 |
| **mouvement borné** | Une animation ne court que pendant un état qui **doit** finir ; au plus **un** élément animé par session ; rien n'anime au repos. | `ADR-013:24-28` (règle 1), `:38-39` (règle 5), `:40-42` (règle 6) | 2026-11-20 |
| **aperçu d'intention** (*intent preview*) | Phrase qui nomme l'action en langage courant **avant** exécution, présentée dans le tiroir droit avec les deux issues (autoriser / refuser). Ne couvre que la **permission en attente** — pas toute action. | `CIBLE.md:26`, `:170`, `:588-595` ; texte source 2026-11-20 | 2026-11-20 |
| **journal d'audit** | **Vue** `Logs` qui remplace le panneau principal et montre ce que la page a **réellement reçu** (`server.connected`, `message.part.updated`…), le plus récent en tête. N'est **pas** un panneau permanent : le panneau de journal est interdit. | `CIBLE.md:266-274` ; interdit en `:481`, `:479` | 2026-11-20 |
| **piste d'audit** | Rendre chaque étape visible rattachable à un identifiant **stable** (message + part, ou `callID`), pour l'inspection a posteriori des actions déléguées. | `CIBLE.md:747`, `:669-673` ; texte source 2026-11-20 | 2026-11-20 |
| **événement brut** | Charge de protocole telle que reçue, repliée sous la trajectoire ; sert quand la trajectoire ne suffit pas. Ne se déplie pas par défaut. | `CIBLE.md:747-748` | 2026-11-20 |
| **étape** | Unité de lecture du fil : un appel au modèle, avec son coût, ses jetons, ses outils et son raisonnement. Une « réponse » est une **suite d'étapes**, pas un bloc. | `CIBLE.md:80-87` | 2026-11-20 |
| **reprise** | Poursuivre dans la même session après une interruption, sans perdre la sortie partielle déjà affichée et en signalant la frontière de reprise. | texte source 2026-11-20 ; **aucune convention de dépôt** — dépend de la capacité C-5 (`docs/NEED.md#B-0001`) | 2026-11-20 |
| **autonomie** | Degré d'exécution sans confirmation. Dans le dépôt, elle n'existe **que** sous forme de politique de permission (demander / autoriser / refuser), sans échelle nommée. | `CIBLE.md:26`, `:170`, `:588-595` ; échelle nommée absente → `Q2` | 2026-11-20 |
| **cadran d'autonomie** | **Non résolu.** Contrôle d'écran modulant le niveau d'autonomie selon la réversibilité et le rayon d'impact. Aucune convention de dépôt, aucune source serveur établie : reste une question (`Q2`), pas une définition. | texte source 2026-11-20 ; absence vérifiée dans `CIBLE.md` | 2026-11-20 |
| **réversibilité / rayon d'impact** | Critères de modulation de l'autonomie selon le texte source. **Non modélisés** dans le dépôt : aucune part, aucun champ, aucune convention. | texte source 2026-11-20 ; absence vérifiée dans `CIBLE.md` | 2026-11-20 |
| **annulation** (*undo*) | Revenir sur une action déjà exécutée par l'agent. **Non résolue** : la cible n'en porte aucune trace, la capacité serveur n'est pas établie. Question `Q1`. | texte source 2026-11-20 ; aucune occurrence dans `CIBLE.md` | 2026-11-20 |
| **espace de tâche** (*task workspace*) | **Écarté du périmètre.** Le texte source le propose pour comparer des preuves ; la cible pose « un écran : la conversation, tout le reste est un tiroir ». Question `Q3`. | `CIBLE.md:9`, `:13-26` ; texte source 2026-11-20 | 2026-11-20 |
| **utilisateur comme initiateur** | Le libellé d'action place l'utilisateur comme sujet et l'agent comme moyen (« Résumer avec … »), jamais l'agent à l'impératif (« …, résume »). | texte source 2026-11-20 ; cohérent avec `CIBLE.md:174` (« l'ordre suit la fréquence d'usage ») | 2026-11-20 |
| **langage centré sur la tâche** | L'agent « génère des réponses » ; il ne « pense » ni ne « ressent ». « Traiter », « analyser » plutôt que « comprendre », « penser ». | texte source 2026-11-20 ; recoupe `ADR-013:35-37` | 2026-11-20 |
| **tiroir** vs **zone** vs **feuille** | Une **zone** est permanente ; un **tiroir** est conditionnel (le tiroir droit n'existe que sur une permission en attente) ; une **feuille** s'ouvre par-dessus la conversation et se referme par Échap, bouton ou voile. | `CIBLE.md:13-27` | 2026-11-20 |
| **écart** (`présent`/`partiel`/`absent`) | Verdict daté, par dimension, appuyé sur au moins un `chemin:ligne` ; produit par l'explorateur, pas par le besoin. | `docs/DECISIONS.md:13`, `:17` | 2026-11-20 |
| **scroll stable** | Le fil ne se recharge ni ne se remasque pendant le défilement : `scrollTop` ne bouge que si l'utilisateur est **déjà en bas** ; un delta reçu plus haut laisse la position **et** la ligne de tête du viewport identiques. Aucun `.turn` visible ne porte `display:none` / `content-visibility` non `visible`. | `CIBLE.md:127-134` (« c'est ce qui fait sauter le défilement et clignoter le texte ») ; précédent mesuré `492 → 492` (`docs/DECISIONS.md:71`, `D-0005` QA-2) ; `docs/NEED.md#B-0002` AC-1/AC-2 | 2026-11-21 |
| **sélecteur d'agent** | Contrôle du compositeur qui choisit l'agent du prochain message (neuf agents exposés côté serveur). Ouvert, il montre sa liste **entière** dans le viewport ou dans un panneau qui défile seul, **sans déplacer le fil**, et s'ouvre **au-dessus** quand l'espace manque dessous. | `docs/context/webui-agentic-ux-gap.md:162` (F35 : `ui/composer/AgentPicker.tsx:14`) ; `CIBLE.md:870-883` ; convention de liste `CIBLE.md:892-895` | 2026-11-21 |
| **animation d'apparition** | Entrée d'une ligne d'outil à son insertion : durée **bornée** (≤ 240 ms ; bande 120–240 ms = hypothèse `H-1` de `B-0002`), jouée **une fois**, sans rejeu sur mise à jour de la même part, sans décalage de mise en page. | arbitrage utilisateur 2026-11-21 ; `docs/NEED.md#B-0002` AC-4 ; mesure `getComputedStyle().animationDuration` | 2026-11-21 |
| **animation d'activité** | Indicateur de mouvement **propre à chaque** ligne d'outil à l'état `running`, simultané et indépendant ; aucune sur une ligne terminée ; aucune hors `busy`. Déroge à « une animation par session » pour les lignes d'outil — voir `R-1` et `K-6`. | arbitrage utilisateur 2026-11-21 ; `ADR-013:24-28`, `:38-39` (bornes conservées) ; `ADR-017:430` (assertion remplacée) ; `docs/NEED.md#B-0002` AC-5 | 2026-11-21 |
| **préférence de mouvement réduit** (`prefers-reduced-motion`) | Réglage système demandant de **supprimer, réduire ou remplacer** les animations non essentielles. Lu ici comme : aucune animation ne tourne dans le fil, mais le signal d'état est **remplacé** par une marque statique — jamais supprimé. | `https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion` (consulté 2026-11-21) ; `ADR-013:157-158` ; `ADR-017:552` (non vérifié) | 2026-11-21 |
| **décalage de mise en page (CLS)** | Déplacement d'un élément visible entre deux frames, rapporté par la **Layout Instability API** (`layout-shift`) ; l'entrée porte `hadRecentInput` quand elle suit une saisie discrète. Lu ici comme : aucune entrée non `hadRecentInput` ne cite un nœud du fil pendant le stream ; animer par `transform`/`opacity`, pas par `height`/`top`. | `https://web.dev/articles/cls` (consulté 2026-11-21 : Layout Instability API, `hadRecentInput`, seuil « bon » 0,1) ; `CIBLE.md:127-128` | 2026-11-21 |
| **Thinking** | Libellé de la ligne de raisonnement **dans le fil**, pendant le stream. Réservé au fil : le compositeur garde `Analysis` comme réglage de variante. `thinking` en minuscule (ancien libellé `model.ts:106-107`) n'est plus admis. Conflit `K-5`. | arbitrage utilisateur 2026-11-21 ; `docs/context/webui-agentic-ux-gap.md:254` (F51) ; test de copie `docs/web-ui/PROGRESS.md:4428` ; `docs/NEED.md#B-0002` AC-6/AC-10 | 2026-11-21 |
| **sous-agent de la session** | Session **enfant** dont `parentID` désigne la session courante — les **enfants directs** ; une délégation `task` crée une session enfant réelle, adressable comme une session. La **récursivité** (petits-enfants) n'est **pas** établie : `session.children(parentID)` est une lecture d'un niveau (`Q3`). | `ADR-012:24-25` (`session.children(parentID)`, `session/session.ts:597`) ; route `children` : `groups/session.ts:86` citée en `docs/context/webui-agentic-ux-gap.md:297` ; `docs/DECISIONS.md:350` (D-0024) ; `docs/NEED.md#B-0003` AC-1 | 2026-11-22 |
| **liste hiérarchisée** | Arbre parent→enfant rendu **en lignes** : une ligne par session enfant, indentée d'un niveau par profondeur, portant agent + statut + accès au chat ; ni carte, ni panneau permanent. Remplace le panneau `AgentsPanel` monté hors du corps défilant. | « ligne vs carte », `docs/GLOSSARY.md:21` (`CIBLE.md:37`, `:138`, `:510`) ; état actuel `webui-agentic-ux-gap.md:285` (F60, `Thread.tsx:221`) ; `docs/NEED.md#B-0003` AC-1/AC-8 | 2026-11-22 |
| **chat du sous-agent** | Fil de la session enfant rendu par le **même composant** `Thread` que la session principale, dans le même écran, avec un **fil d'Ariane** vers le parent. | `ADR-012:91-92` (« Open a child like a session, in the same thread, with a breadcrumb back to its parent ») ; `packages/webui/AGENTS.md:40` (écran = nom du domaine) ; arbitrage `A-1`, `docs/NEED.md#B-0003` AC-3 | 2026-11-22 |
| **piloter** (un sous-agent) | Envoyer un prompt à la session enfant **sélectionnée** depuis le compositeur, sans changer d'écran ; le message apparaît dans le fil de cet enfant et **pas** dans celui du parent. Cas « enfant occupé » : `Q2` de `B-0003`, hors AC-4. | arbitrage `A-1` ; `ADR-012:121` (statut par session) ; `packages/webui/AGENTS.md:40` (`Composer`) ; `docs/NEED.md#B-0003` AC-4 | 2026-11-22 |
| **même thread** | Le **composant de rendu** est partagé, pas le contenu : un fil par agent, chaque fil n'affiche que les messages de sa session. Aucune **timeline unifiée** entrelaçant deux agents. | arbitrage utilisateur 2026-11-22 ; `docs/DECISIONS.md:363` (D-0026 : « aucune timeline unifiée entrelacée ») ; `docs/NEED.md#B-0003` AC-3/AC-7 | 2026-11-22 |
| **carte RAG** | **Non résolu.** Aucune définition au dépôt : trois lectures candidates en `Q1` de `B-0003` (flux de contexte / carte sémantique des agents / graphe d'orchestration augmenté). Aucun critère non conditionné ne s'y appuie ; `AC-6` est inactif jusqu'à arbitrage après maquettes. | `docs/DECISIONS.md:363` (« le terme RAG n'a aucune définition au dépôt ») ; recherche `RAG\|retrieval` dans `docs/` : 0 occurrence de définition | 2026-11-22 |
| **statut d'un agent** (par session) | Vocabulaire **fermé** `idle` / `busy` / `retry` côté serveur, plus `blocked` **dérivé** côté client (permission ou question en attente), lu **par session** : un changement d'état d'un enfant ne réécrit que sa ligne. | `ADR-012:48-59`, `:119-120` (`GET /session/status` → toutes les sessions ; `session.status` / `session.idle`) ; `docs/NEED.md#B-0003` AC-5 | 2026-11-22 |
| **profondeur** (d'un sous-agent) | Nombre de sauts `parentID` entre la session courante et une session descendante ; 1 = enfant direct. Détermine l'indentation de la liste ; valeur retenue = `Q3` de `B-0003`. | `ADR-012:24-25` (un niveau cité) ; `docs/NEED.md#B-0003` AC-1, `Q3` | 2026-11-22 |

## 2. Conflits résolus (le texte source et le dépôt ne disent pas la même chose)

Ces points (K-1 à K-4 au 2026-11-20 ; K-5 et K-6 ajoutés le 2026-11-21 ; K-7 le 2026-11-22) ne sont pas des nuances : si on les laisse implicites, un lot implémentera
l'inverse de la cible. La convention du dépôt l'emporte, parce qu'elle est datée, mesurée et
outillée ; le désaccord est enregistré ici plutôt que dissous.

- **K-1 · Repli du processus à l'arrivée du résultat** — Le texte source demande « le travail en
  cours se replie en un résumé lorsque le résultat final apparaît ». La cible l'a **essayé et
  retiré** : « Rien n'est replié, rien n'est caché » (`CIBLE.md:512`), avec la raison mesurée en
  `CIBLE.md:516-526` (le repli vidait le fil ; `ToolLine`, `Reasoning`, `PatchLine` étaient déjà
  une ligne). → **Retenu : pas de repli** ; la séparation processus/résultat passe par la surface et
  la typographie (`CIBLE.md:137-138`), ce que mesure `AC-12`.
- **K-2 · « journal d'activité consultable » vs « journal d'événements » interdit** — Le texte
  source veut un journal consultable ; la cible bannit le *panneau* de journal (`CIBLE.md:481`).
  Les deux tiennent si le journal est une **vue** qui remplace le panneau principal
  (`CIBLE.md:266-274`), et non un panneau ajouté. → **Retenu : vue `Logs`, pas de panneau** ;
  mesuré par `AC-10`.
- **K-3 · « espace de tâche » vs « un écran »** — Le texte source propose un second espace ; la
  cible n'a qu'un écran et quatre zones (`CIBLE.md:9`, `:13-26`). → **Non tranché** : `Q3`, hors
  AC. Ne pas implémenter d'espace de tâche avant décision.
- **K-4 · « approbation du plan avant toute action significative » vs écriture unique du fil** —
  Le texte source généralise l'approbation ; la cible n'admet qu'**une** écriture dans le fil,
  `question.asked`, et place `permission.asked` hors du fil, dans le tiroir droit
  (`CIBLE.md:51-59`, `:163-171`). → **Retenu : approbation seulement sur permission en attente** ;
  mesuré par `AC-9`. Une approbation de plan généralisée exigerait de réviser `CIBLE.md`.
- **K-5 · « Thinking » vs « langage centré sur la tâche »** — Le 2026-11-20, `B-0001` `AC-13` et la
  définition « langage centré sur la tâche » (l. 40 : l'agent « génère des réponses », il ne
  « pense » pas) interdisaient de décrire une génération par « pense » ; le relevé l'a classé en
  défaut (`gap:264`, A24 : « `thinking` est une affirmation de cognition affichée telle quelle »),
  et `D-0005` QA-3 a renommé `Reasoning` en `Analysis` dans **tout** l'écran. Le 2026-11-21,
  l'utilisateur arbitre « **Thinking** » **dans le fil**. → **Retenu : `Thinking` dans le fil,
  `Analysis` dans le compositeur** ; le reste de la règle tient (pas d'impératif avec l'agent comme
  sujet, pas de « comprend » / « ressent »). Le test de copie qui mesurait `thinking` = 0
  (`PROGRESS.md:4428`) est **adapté**, pas supprimé — mesuré par `docs/NEED.md#B-0002` AC-6 et AC-10.
- **K-6 · « une animation par session » vs « une animation par outil »** — `ADR-013` règle 6
  (`:40-42`), son §E.5 (`:147-148`), `B-0001` `AC-7` et le test de `L7` (`ADR-017:430`) exigent **au
  plus un** élément animé par session ; le 2026-11-21, l'utilisateur demande une animation **par
  outil en cours** et accepte la dérogation. → **Retenu : dérogation limitée aux lignes d'outil
  `running`** ; le rail et le compositeur restent à une animation ; « rien n'anime au repos » et
  « l'animation meurt avec son état » (`ADR-013:24-28`, `:38-39`) sont **conservées**. Mesuré par
  `docs/NEED.md#B-0002` AC-5 et AC-9.
- **K-7 · « panneau de sous-agents » vs « vue en lignes »** — Aujourd'hui les sous-agents ont un
  **panneau séparé**, monté hors du corps défilant (`webui-agentic-ux-gap.md:285`, F60 :
  `Thread.tsx:221` — `<AgentsPanel state={subagents} />`), donc un chrome qui coexiste avec le fil ;
  la cible du dépôt dit « une ligne, jamais une carte » (`l. 21`) et « le panneau de journal est
  interdit » (`l. 29`). Le 2026-11-22, l'utilisateur demande une **liste hiérarchisée** et une
  **carte** comme **vues** de l'écran, plus un accès en un clic au chat. → **Retenu : la liste et la
  carte sont des vues** (bascule), pas un panneau permanent ; le panneau actuel est **remplacé**,
  pas doublé. Mesuré par `docs/NEED.md#B-0003` AC-1, AC-6 et AC-8 (aucun chrome permanent au repos).

## 3. Remplacements

Aucun. Le lexique est neuf au 2026-11-20.

- **R-1 · 2026-11-21 · `mouvement borné` (définition du 2026-11-20, § 1) → restreint** — La
  composante « au plus **un** élément animé par session » **ne s'applique plus aux lignes d'outil** ;
  elle reste vraie pour le rail et le compositeur. Les deux autres composantes de la définition
  (« une animation ne court que pendant un état qui doit finir », « rien n'anime au repos ») sont
  **inchangées**. Pour les lignes d'outil, la définition applicable est **animation d'activité**
  (§ 1, 2026-11-21). Origine : arbitrage utilisateur `A-2`, conflit `K-6`,
  `docs/NEED.md#B-0002` AC-5.
