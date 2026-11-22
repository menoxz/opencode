# Carte RAG des sous-agents — trois propositions

> Décision liée : **D-0026** (un fil par agent, rendu par le même composant `Thread` que l'agent
> principal ; pas de timeline unifiée). Contraintes : un écran, le reste en tiroir/feuille ; densité ;
> pas de chrome permanent au repos ; largeur de lecture ~80 ch ; jetons `tokens.css` ; mouvement borné.
>
> Maquettes statiques : `index.html`, `a-context-flow.html`, `b-semantic-map.html`,
> `c-augmented-orchestration.html`. Données fictives crédibles, étiquetées **demo data** à l'écran.
> Aucune capacité serveur n'est inventée : chaque donnée porte son statut.

## 1. Tableau comparatif

| | **A · Flux de contexte** | **B · Carte sémantique** | **C · Orchestration augmentée** |
|---|---|---|---|
| Question à laquelle la vue répond | Qui a utilisé quelle preuve, et où deux agents ont-ils lu la même chose ? | Quelles expertises sont couvertes, lesquelles se recouvrent, à qui demander quoi ? | Quelle est la structure de délégation, et quel contexte pèse sur chaque nœud ? |
| Lecture de « RAG » | Journal de récupération : agents → sources (fichiers, outils, mémoire, compétences), arêtes « a récupéré / utilisé ». | Espace latent : agents placés par similarité de mission/compétences ; proximité = recouvrement. | Graphe d'exécution : DAG parent→enfant, sources principales et volume de contexte posés sur chaque nœud. |
| Encodage visuel | Deux colonnes ; nœud agent = pastille + nom + volume ; nœud source = carré + libellé + compteur d'usages ; arête pleine = récupération, pointillés = délégation ; arête accentuée = source partagée. | Nuage 2D sur quadrants (explore / build / verify / coordinate) ; rayon = volume de contexte ; arête = preuve partagée ; pas d'ordre temporel. | DAG vertical ; nœud = boîte compacte (nom, statut, tâche, barre de contexte, 2 pastilles de sources) ; arête pleine = délégation, pointillés accentués = preuve partagée. |
| Interaction | Survol = arêtes du nœud + sources liées ; clic agent = fiche (sources, partagées, volume) → **Open chat** ; clic source = qui l'a lue. | Survol = mission + compétences ; clic = fiche ; **Open chat** ; pas de drag, pas de zoom (mouvement borné). | Survol = arêtes + fiche ; clic nœud = fiche → **Open chat** ; clic sur la barre de contexte = détail des sources dans la fiche. |
| Intégration de la liste | Même feuille « Sub-agents », bascule **List / Map** ; la liste garde l'arbre indenté, une ligne par agent, statut et « Open chat ». | Idem ; la carte remplace le corps, la liste reste l'état par défaut (lisible au clavier). | Idem ; la carte réutilise la profondeur de l'arbre comme couche du DAG. |
| Placement | Panneau droit conditionnel, derrière l'action existante `Sub-agents` ; en Map, largeur 560 px (≤ 640 admis) ; fermé = aucun élément au repos. | Idem, 540 px ; la carte n'existe que panneau ouvert. | Idem, 560 px ; la carte n'existe que panneau ouvert. |
| Données nécessaires | Hiérarchie, agents, statuts, outils/compétences et fichiers lus (dérivés des parts). Récupération hors outil et partage exact : **à établir/absent**. | Positions : **absent** côté serveur (aucune route d'embedding) ; heuristique locale = éditoriale. Tailles et arêtes : dérivables. | Hiérarchie + statuts + sources dérivées + volume (somme des `step-finish`). Toutes **existantes ou dérivables**, aucune agrégée. |
| Coût / complexité | Moyen-haut : agrégation des sources, dédoublonnage, placement en deux colonnes, état de survol. | Haut pour un résultat honnête (coordonnées) ; bas pour un résultat arbitraire — c'est le piège. | Moyen : profondeur d'arbre → couches, boîte + barre + pastilles, une passe d'agrégation. |
| Risque principal | Densité : au-delà de ~12 sources la colonne droite sature ; le partage peut être surestimé (même chemin ≠ même contenu). | Faux signal : une distance inventée se lit comme une vérité ; avec 4 agents la carte est un dessin, pas une mesure. | Boîtes = risque de « cartes » ; contenu à tenir en une ligne, sinon la carte redevient un tableau. |
| Ce que la vue ne montre PAS | L'ordre temporel, la qualité d'une preuve, le contexte injecté hors appel d'outil. | La hiérarchie, la chronologie, le volume exact ; toute distance non calculée. | Le détail source par source (2 pastilles + « +n »), le transcript, la duplication exacte. |
| Recommandation | **Complément d'audit** (2ᵉ lentille, plus tard). | **Différée** tant qu'aucune source de similarité n'existe. | **Retenue comme Map par défaut.** |

## 2. Cadre commun aux trois maquettes

- **Un seul écran** : fil réaliste (rail, fil, compositeur) ; la feuille « Sub-agents » s'ouvre par
  l'action existante de l'en-tête et se ferme par ✕ ou Échap.
- **Même jeu de données** : `orchestrator` (parent), `explorer` (running), `general` (done),
  `qa` (done, enfant de general), `verifier` (failed, enfant de qa). Le badge compte 4 sous-agents.
- **Liste hiérarchique** : une ligne par agent, arbre indenté, point + mot de statut, « Open chat → »
  toujours visible. Cliquer une ligne ouvre le fil de l'agent **dans le panneau**, rendu comme le fil
  principal, avec le même compositeur — c'est D-0026, pas un second vocabulaire visuel.
- **Carte** : nœuds agents cliquables (`button`, focus visible, Entrée/Entrée espace), fiche de
  sélection avec **Open chat**, retour « ← All agents ». Aucune animation de force : seuls les fondus
  de 160 ms au changement de vue.
- **Honnêteté** : la mention `demo data` est permanente dans le pied du panneau ; la légende dit ce
  que la géométrie signifie et ce qu'elle ne mesure pas.

## 3. Données : statut réel

| Donnée | Source / chemin | Statut |
|---|---|---|
| Hiérarchie parent→enfant | `GET /session/{id}/children`, `parentID` (`groups/session.ts:86`) | **existant** |
| Nom d'agent, titre de session, statut `busy|idle` | `GET /session/status`, résumé de session | **existant** |
| « done » vs « failed » par enfant | statut serveur binaire ; l'échec se lit dans le dernier message/part de l'enfant | **à établir** (dérivation à valider) |
| Volume de contexte par enfant | somme des `tokens` des `step-finish` du fil enfant | **existant, non agrégé** (calcul client) |
| Outils et compétences utilisés | parts `tool` / `skill` du fil enfant | **existant, dérivable** |
| Fichiers lus | entrées des parts `read` / `glob` / `grep` | **existant, dérivable** |
| Contexte récupéré hors appel d'outil (injections, mémoire) | aucun événement par source dans le fil enfant | **absent** |
| Arête « preuve partagée » exacte | égalité de chemins/ids ; pas de hash de contenu | **à établir** |
| Coordonnées de similarité (B) | aucune route d'embedding dans la surface serveur | **absent** |
| Chronologie fine des appels | horodatages des parts | **existant** |

Conséquence : A et C ne promettent que du dérivable ; B exige une capacité absente ou une heuristique
locale qu'il faudrait assumer à l'écran. Aucune maquette ne simule un endpoint inexistant.

## 4. Lecture par proposition

### A · Flux de contexte

- **Ce qu'elle apporte** : la seule vue qui répond à « cette conclusion s'appuie sur quoi ? » et
  « deux agents ont-ils brûlé le même fichier ? ». Les sources partagées sont accentuées et portent
  leur compteur d'usages ; les arêtes de délégation restent en pointillés discrets, donc la hiérarchie
  est un calque, pas la structure principale.
- **Coût** : agrégation par agent et placement en deux colonnes ; pas de moteur de graphe.
- **Limite à dire** : le partage est une égalité de référence (chemin, nom d'outil), pas une preuve de
  contenu identique ; le contexte injecté sans outil n'apparaît pas.

### B · Carte sémantique

- **Ce qu'elle apporte** : la couverture des expertises et le recouvrement, utiles pour router une
  demande (« à qui parler ? ») plutôt que pour auditer un travail.
- **Coût réel** : pour être honnête il faut une similarité calculée (embeddings ou compétences
  déclarées) ; sinon les positions sont un choix de mise en page. Avec 4 nœuds, la carte ne prouve
  rien et peut faire croire à un cluster qui n'existe pas.
- **Décision** : maquette conservée comme exploration, **non recommandée** comme vue par défaut tant
  que la donnée de position n'existe pas.

### C · Orchestration augmentée

- **Ce qu'elle apporte** : structure et contexte en un coup d'œil ; elle épouse la topologie réelle
  (un seul `parentID`, profondeur mesurée à 3 ici) et réutilise la profondeur de l'arbre comme
  couches. Chaque nœud porte sa barre de contexte et ses deux sources dominantes ; les preuves
  partagées sont des arêtes pointillées accentuées, pas un second graphe.
- **Coût** : le plus bas des trois pour un résultat fidèle ; aucune capacité nouvelle.
- **Limite à dire** : deux pastilles + « +n » ne remplacent pas la liste des sources ; la fiche les
  donne, la carte ne les prétend pas.
- **Ancre de racine** : la session courante est un sommet distinct (`.map-root`, hors du compte des
  sous-agents, `D-0028`) ; elle relie ses enfants directs et porte titre, agent et statut.

## 5. Recommandation

**Retenir C comme vue « Map » par défaut de la feuille Sub-agents**, la liste restant l'état initial
et l'état clavier de référence. Raisons : (1) la hiérarchie est la structure réellement produite par
le serveur ; (2) toutes ses données sont existantes ou dérivables sans endpoint nouveau ; (3) elle
tient dans la largeur du panneau (560 px < 640 max) sans devenir un tableau ; (4) elle ne crée pas de
fait au repos, puisqu'elle n'existe que panneau ouvert.

**Garder A comme seconde lentille d'audit** (« Evidence ») une fois le dédoublonnage des sources
arbitré : c'est la vue qui répond à la question de preuve, et elle se branche sur le même jeu de
données. **Différer B** : sans coordonnées calculées, elle fabrique un signal. Condition de reprise :
une similarité serveur (embedding ou compétences normalisées) et un volume d'agents ≥ 8.

## 6. Ouvrir les maquettes

Double-cliquer `index.html` (ou `start docs/design/subagents/index.html` depuis PowerShell) : tout
s'ouvre en `file://`, sans serveur, sans CDN. Chaque page est autonome. Dans la maquette : basculer
**List / Map**, cliquer une ligne ou un nœud, puis **Open chat** ; Échap revient à la liste ou ferme
le panneau.
