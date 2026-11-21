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

## 2. Conflits résolus (le texte source et le dépôt ne disent pas la même chose)

Ces quatre points ne sont pas des nuances : si on les laisse implicites, un lot implémentera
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

## 3. Remplacements

Aucun. Le lexique est neuf au 2026-11-20.
