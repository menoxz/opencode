# Groupes d'agents — affichage et UX

**Objet.** Définir ce que l'interface montre d'un groupe d'agents (architecte, designer, executor),
comment elle le montre, et à quelles normes elle obéit.

**Portée.** Toute l'interface : `packages/webui` **et** le TUI (`packages/opencode/src/cli/cmd/tui`).
La norme de protocole est `docs/agent-messaging.md` (ACM/1) ; ce document ne la change pas, il la
**traduit en écran**. Les invariants de chaque paquet (`packages/webui/AGENTS.md`, conventions TUI)
s'appliquent d'abord ; ce document ne fait que les spécialiser. Les sections 1 à 9 valent pour le web ;
la section 10 dit ce qui change en terminal et pourquoi.

**Contrainte fondatrice.** Un écran est un instrument, pas une vitrine : chaque élément affiché
répond à « quelle décision se prend avec ça ? ». Un groupe sert à trois décisions : **qui travaille**,
**qui a besoin de moi**, **qu'est-ce qui a été décidé**. Tout le reste est du bruit et disparaît.

---

## 1. Modèle affiché

| Objet | Ce que l'écran en montre | Ce qu'il ne montre jamais |
|---|---|---|
| Groupe | nom, nombre de membres, membre qui a besoin d'une réponse, dernière activité | identifiant `grp_…`, propriétaire technique |
| Membre | nom d'agent, état (`working`, `waiting`, `idle`), sa couleur d'agent | identifiant de session, `parentID` |
| Message | acte en un mot, expéditeur, heure, corps tronqué, état de remise | `performative`, `acm`, `hops`, `conversation`, `seq`, `reply_by` ISO |
| Décision | la proposition retenue, qui l'a acceptée | le décompte des votes internes |

**Règle de vocabulaire.** Aucun mot du harnais à l'écran. La correspondance est fixe :

| Acte ACM | Mot affiché | Verbe de la ligne |
|---|---|---|
| `request` | request | « asked » |
| `query` | question | « asked » + pastille `needs answer` |
| `propose` | proposal | « proposed » |
| `inform` | update | « reported » |
| `agree` | accepted | « accepted » |
| `refuse` | declined | « declined » |
| `cancel` | stopped | « stopped » |
| `failure` / `not-understood` | error | « failed » |

---

## 2. Où ça vit

Trois emplacements, un seul propriétaire par fait (« un fait, un endroit »).

### 2.1 La feuille Sub-agents gagne une vue

Le panneau existant (`parts/SubagentsPanel.tsx`) a deux vues, `List` et `Map`. Il en gagne une
troisième : **`Groups`**, dans la même rangée de bascule, même mécanique `aria-pressed`, même
fermeture. Une vue de plus, pas un panneau de plus : le panneau est une action, pas un chrome.

- `GroupRow` : nom du groupe, `3 agents`, pastille de besoin, dernière activité relative.
- Ouvrir une ligne déplie le **journal du groupe** dans le corps de la feuille (pas de navigation,
  pas de nouvelle page) : le contexte de la session courante reste visible.

### 2.2 Le fil de la session montre ses propres messages

Dans la session affichée, un message entrant ou sortant est une **ligne d'étape**, au même niveau
qu'un appel d'outil, pas un tour de conversation :

```
→ architect · request · "le flux doit rester idempotent…"          delivered
← designer · question · "retry côté client ou serveur ?"           needs answer
```

Ce placement est la règle « la gauche parle » : la flèche (sens), l'agent, l'acte, le corps. Une
réponse du modèle à un message est un tour normal — elle n'est pas décorée.

### 2.3 Le journal du groupe est le seul agrégat

`GroupLog` empile les messages de tous les membres, dans l'ordre du `seq`, et rien d'autre. Pas de
résumé par agent, pas de compteur par agent : le journal est le fait, les lignes du fil en sont des
projections.

---

## 3. Densité par acte

« Ce qui s'est passé est gris, tronqué, silencieux ; ce qui en résulte est lisible. »

| Acte | Repos | Déplié par | Accent |
|---|---|---|---|
| `inform` (update) | **une ligne**, gris, corps tronqué à une ligne | clic sur la ligne | aucun |
| `request` | une ligne + corps sur deux lignes maximum | clic | aucun |
| `query` (question) | une ligne + pastille `needs answer` | clic | `--warn` sur la pastille seule |
| `propose` | une ligne + état `open`/`accepted`/`declined` | clic | `--info` sur l'état |
| `agree` / `refuse` / `cancel` | une ligne | — | aucun |
| `failure` | une ligne, icône d'erreur à gauche | clic | `--danger` sur l'icône |

Règles de densité :

1. **Une rafale d'`inform` se replie.** Trois mises à jour consécutives du même agent dans la même
   minute s'affichent comme `designer · 3 updates` ; le dépliage montre les trois. Le regroupement est
   calculé dans `model.ts`, jamais dans le composant.
2. **Un seul accent par écran.** La pastille `needs answer` est le seul élément chromatique du journal
   en régime normal ; une erreur prend l'accent danger et le garde seule.
3. **Pas de cadre décoratif.** Un message est une ligne, pas une bulle. Une bulle justifierait un
   fond, un rayon et une marge : trois jetons pour zéro décision.
4. **Aucun vide entre contrôles liés** : le journal et son compositeur se touchent à un jeton
   d'espace, comme `TodoStrip` et le compositeur.

---

## 4. États

| État ACM | Affichage | Où |
|---|---|---|
| `queued` | `queued` en gris, jamais animé | ligne + journal |
| `delivered` | `delivered` en gris | idem |
| `read` | rien (l'absence d'état est l'état normal) | — |
| `answered` | `answered` en gris | idem |
| `expired` | `no answer` + horodatage | idem |
| membre `working` | spinner **à la place** de l'icône (invariant D-0031) | ligne de membre |
| membre `waiting` | pastille `needs answer`, fixe | ligne de membre |
| budget épuisé | ligne système `conversation closed · 6 exchanges` | journal |

Un état ne s'exprime **jamais** par la couleur seule (WCAG 1.4.1) : chaque pastille porte un texte
lisible par un lecteur d'écran, et le contraste non-textuel de la pastille est ≥ 3:1 (WCAG 1.4.11).

---

## 5. Accessibilité — la partie normative

Le journal est un flux qui s'ajoute en cours de lecture : c'est exactement le cas d'usage du rôle
`log` de WAI-ARIA 1.2 (région live, ordre significatif, pas de déplacement de focus) et, quand le
contenu se charge au défilement, du motif `feed` de l'APG.

| Contrainte | Règle d'implémentation | Source |
|---|---|---|
| Rôle du journal | `role="log"`, `aria-live="polite"`, `aria-relevant="additions"`, `aria-atomic="false"` sur le conteneur | [WAI-ARIA 1.2 `log`](https://www.w3.org/TR/wai-aria-1.2/#log) |
| Article | chaque message est `role="article"` avec `aria-labelledby` = `<expéditeur> <heure>` | [APG Feed](https://www.w3.org/WAI/ARIA/apg/patterns/feed/) |
| Chargement | `aria-busy="true"` pendant l'ajout d'un lot, remis à `false` à la fin | APG Feed |
| Annonce | une seule annonce par message ajouté, jamais le journal entier ; pas d'annonce pour `delivered`/`read` | [WCAG 2.2 SC 4.1.3](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) |
| Focus | l'arrivée d'un message ne déplace **jamais** le focus ; le compositeur le garde | SC 2.4.3 |
| Clavier | `Entrée` envoie depuis le compositeur, `Échap` ferme la feuille, `Tab` ne piège pas ; la bascule de vues est atteignable au clavier | invariant paquet |
| Contraste | texte ≥ 4.5:1, pastilles et icônes ≥ 3:1 | SC 1.4.3, 1.4.11 |
| Défilement | le journal colle au bas **seulement** si l'utilisateur y est ; remonter le met en pause et affiche `N new` | SC 2.2.2 · invariant « logs figeables » |
| Mouvement | aucune animation sur un ajout ; si une transition existe, `prefers-reduced-motion` la supprime | SC 2.3.3 · ADR-013 §1 |
| Zoom | à 200 %, aucune information ne disparaît ; le corps se replie, l'acte et l'expéditeur restent | SC 1.4.4 |

**Nom accessible d'un message** : `<agent> <acte>, <heure>` — par exemple « designer asked, 14:32 ».
Le corps tronqué est la description (`aria-describedby`), jamais le nom : un nom qui change de
longueur casse la navigation par titre.

---

## 6. Anti-bruit

Le risque d'un canal d'agents n'est pas le manque d'information, c'est le volume. Quatre règles :

1. **Le repos est silencieux** : aucun badge clignotant, aucun compteur qui s'incrémente sans
   changement d'état réel. Un compteur de non-lus s'affiche, mais ne pulse pas.
2. **`inform` ne réveille personne à l'écran non plus** : pas de toast, pas de son, pas de saut de
   défilement. Il apparaît dans le journal, en gris.
3. **Une seule demande attire l'œil** : `needs answer`. S'il y en a trois, la pastille porte `3`.
4. **Le journal ne se réordonne jamais.** L'ordre est `seq` croissant ; un message tardif s'insère à sa
   place, il ne saute pas en tête.

---

## 7. Compositeur humain

L'humain est membre de tout groupe, avec l'autorité finale. Le compositeur du journal permet :

- écrire un `request` au groupe ou à un membre (`To:` = groupe par défaut) ;
- répondre à une `query` en citant le message (`in_reply_to` implicite, jamais affiché) ;
- joindre un chemin de fichier en une ligne, sans upload.

**Contrainte serveur** : le paquet webui ne peut pas appeler un outil. Il faut une route
`POST /session/:id/message` acceptant `{ group, to?, performative, text }` qui passe par la boîte
`session/mailbox.ts` côté serveur. Tant qu'elle n'existe pas, le compositeur est **désactivé avec une
raison visible** (« sending from the UI is not wired yet »), jamais silencieusement inerte.

---

## 8. Composants et tests à écrire

| Fichier | Rôle | Test |
|---|---|---|
| `screens/thread/domain/groups.ts` | projection pure : lignes, verbes, densité, regroupement des `inform` | `groups.test.ts` (table de cas, aucun DOM) |
| `screens/thread/parts/GroupRow.tsx` | une ligne de groupe | rendu + `aria` |
| `screens/thread/parts/GroupLog.tsx` | `role="log"`, articles, collage au bas | `group-log.test.tsx` (jsdom + `aria-live`) |
| `screens/thread/parts/MessageLine.tsx` | ligne d'étape dans le fil | `message-line.test.tsx` |
| `screens/thread/parts/MessageComposer.tsx` | saisie + envoi + état désactivé motivé | `message-composer.test.tsx` |
| `screens/thread/parts/SubagentsPanel.tsx` | 3ᵉ vue `Groups` | `subagents.test.tsx` étendu |

Budget : chaque fichier ≤ 250 lignes ; `model.ts` porte tous les calculs, aucune partie ne décide.

---

## 9. Critères d'acceptation

1. `GroupLog` porte `role="log"`, `aria-live="polite"`, `aria-relevant="additions"`, `aria-atomic="false"` — vérifié par test.
2. Chaque message est un `article` dont le nom accessible contient l'agent, l'acte et l'heure.
3. Un `inform` au repos occupe **une** ligne ; trois `inform` consécutifs du même agent en occupent une aussi (`3 updates`).
4. `needs answer` est le seul élément chromatique du journal en régime normal ; contraste ≥ 3:1 mesuré.
5. L'ajout d'un message ne déplace ni le focus ni le défilement quand l'utilisateur a remonté ; le compteur `N new` apparaît à la place.
6. Aucune animation d'ajout ; `prefers-reduced-motion` supprime la seule transition restante.
7. Aucun identifiant technique (`grp_`, `ses_`, `hops`, `seq`) n'apparaît dans le DOM textuel — test par expression régulière sur le rendu.
8. Le compositeur est désactivé **avec un texte visible** tant que la route serveur manque.
9. `bun run test`, `bun run typecheck`, `bun run build` verts ; capture de l'écran réel après la dernière édition, conformément à la barre de qualité du paquet.

---

## 10. TUI — ce qui change en terminal

Le TUI n'est pas une version dégradée du web : c'est un autre média, avec ses propres contraintes.
Ce qui ne change pas : le vocabulaire (§1), la densité par acte (§3), les états (§4), l'absence de
couleur seule, l'absence d'animation d'arrivée.

### 10.1 Où ça vit

| Surface existante | Extension |
|---|---|
| `routes/session/subagent-bar.tsx` (au-dessus du prompt, ≤ 5 lignes via `SUBAGENT_VIEWPORT_MAX_ROWS`) | chaque ligne gagne le **groupe** et un marqueur `needs answer` ; le résumé devient `2 working · 1 needs answer · 6 total` |
| Vue de session | un message est une **ligne d'étape**, au même gabarit que les appels d'outils : `→ architect request · texte tronqué        delivered` |
| `session-nav-bar.tsx` | **un seul** indicateur d'attention : `2 need answer` ; disparaît quand zéro |
| `dialog-group.tsx` (nouveau, modèle `dialog-subagent.tsx` + `DialogSelect`) | membres du groupe, dernières lignes, `Entrée` ouvre la session du membre, `w` ouvre le compositeur |
| Compositeur du prompt | répondre à une `query` se fait par le compositeur normal, `Tab` propose le message cité — aucune touche neuve qui vole une lettre au prompt |

Le TUI **n'ajoute pas** de panneau permanent : la barre est déjà la surface d'attention, elle porte le
groupe. Un second panneau serait deux endroits pour le même fait.

### 10.2 Contraintes du média (elles tiennent lieu de norme)

| Contrainte | Règle | Motif |
|---|---|---|
| Largeur | colonnes calculées en **largeur d'affichage** (graphemes, largeur double CJK), jamais en `string.length` ; l'état reste aligné à droite et ne se replie jamais dans le corps | à 80 colonnes, un état qui passe à la ligne détruit la lecture en colonnes |
| Troncature | `…` sur **une** colonne, corps d'abord, jamais l'agent ni l'acte | l'agent et l'acte sont ce qui décide |
| Couleur | état = glyphe + mot (`?` `!` `>` `<` `*`), couleur seulement en renfort | `NO_COLOR`, daltonisme, thèmes 16 couleurs, terminaux monochromes |
| Glyphes | repli ASCII obligatoire si Unicode n'est pas rendu (`?` `!` `>` `<` `*`) | polices incomplètes, largeur double, copier-coller |
| Animation | aucune sur l'arrivée d'un message ; le spinner existant reste réservé à l'exécution en cours | WCAG 2.2.2 · ADR-013 §1 |
| Défilement | rendu **append-only** ; un message entrant n'arrache pas la vue si l'utilisateur a remonté ; compteur `3 new` à la place | invariant « logs figeables » |
| Focus | l'arrivée d'un message ne déplace jamais le curseur du prompt | WCAG 2.4.3 |
| Clavier | préfixe `leader`, jamais une lettre nue qui entre en conflit avec la saisie ; `Échap` ferme ; `Tab` ne piège pas | `tui/config/keybind.ts` |
| Volume | 1 ligne par message au repos ; rafale d'`inform` du même agent = `3 updates` | même règle que §3 |

### 10.3 Accessibilité en terminal

Un lecteur d'écran lit le **tampon** : une ligne ajoutée est lue, une ligne réécrite en place est du
bruit. D'où trois règles qui n'existent pas sur le web :

1. **Pas de réécriture en place**, sauf les deux compteurs qui doivent vivre (spinner d'exécution,
   durée écoulée) — comportement déjà en place dans la barre.
2. **Pas de zone plein écran** : la barre reste ≤ 5 lignes, donc le contexte de la conversation reste
   dans le tampon.
3. **Pas d'information dans la couleur** : `NO_COLOR=1` doit laisser chaque état lisible ; c'est le
   test d'acceptation, pas une intention.

### 10.4 Écart assumé avec le web

| Web | TUI | Pourquoi |
|---|---|---|
| clic pour déplier un message | `Entrée` ouvre un dialogue (`dialog-group`) | pas de cible de clic fiable ; le dialogue est le motif existant |
| pastille visuelle `needs answer` | glyphe `?` + mot | couleur non fiable, largeur rare |
| `N new` collant au défilement | `N new` + pause du collage | même règle, autre rendu |
| annonce `aria-live` | ligne ajoutée au tampon, jamais réécrite | le lecteur d'écran suit le tampon |

### 10.5 Composants et tests

| Fichier | Rôle | Test |
|---|---|---|
| `routes/session/subagent-bar-format.ts` (étendu) ou `group-bar-format.ts` | formatage **pur** : ligne de groupe, ligne de message, résumé, troncature par largeur d'affichage, rafale `3 updates` | `*.test.ts` sans rendu |
| `routes/session/subagent-bar.tsx` | groupe + `needs answer` sur la ligne | test de rendu texte |
| `routes/session/parts/message-line.tsx` (nouveau) | ligne d'étape dans la session | test de rendu texte |
| `routes/session/dialog-group.tsx` | liste des membres + compositeur | test de sélection |
| `session-nav-bar.tsx` | indicateur `N need answer` unique | `session-nav.test.ts` étendu |

Aucun de ces fichiers ne calcule : le formatage reste dans un module pur, comme
`formatSubagentRow` aujourd'hui.

### 10.6 Critères d'acceptation TUI

1. À **80 colonnes**, `→ explorer request · texte…                delivered` tient sur une ligne et
   l'état reste aligné à droite.
2. `NO_COLOR=1` : chaque état reste lisible (glyphe + mot), aucune information perdue.
3. Aucune réécriture de ligne en dehors du spinner et de la durée (vérifié sur le rendu).
4. Un message entrant ne déplace ni le curseur du prompt ni le défilement remonté.
5. La barre des agents ne dépasse jamais 5 lignes, groupe et `needs answer` compris.
6. Aucun identifiant technique (`ses_`, `grp_`, `hops`, `seq`) dans le tampon — test par expression
   régulière sur le texte rendu.
7. Les tests purs couvrent : troncature à 1 colonne, graphemes larges (CJK), rafale `3 updates`,
   résumé `2 working · 1 needs answer · 6 total`.

## Sources

- [WAI-ARIA 1.2](https://www.w3.org/TR/wai-aria-1.2/) — rôle [`log`](https://www.w3.org/TR/wai-aria-1.2/#log) : région live, ordre significatif, pas de focus.
- [APG — Feed Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/feed/) — `article`, `aria-posinset`/`aria-setsize`, `aria-busy`, navigation Page Up/Down.
- [WCAG 2.2 — Status Messages (4.1.3)](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) — annoncer sans voler le focus.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) — 1.4.1 (couleur seule), 1.4.3 (contraste texte), 1.4.11 (contraste non-textuel), 2.2.2 (pause), 2.4.3 (ordre du focus), 2.3.3 (mouvement).
- [A2A — Core Concepts](https://a2a-protocol.org/latest/topics/key-concepts/) et [Life of a Task](https://a2a-protocol.org/latest/topics/life-of-a-task/) — vocabulaire d'état (`input-required`) traduit ici en `needs answer`.
- Invariants internes : `packages/webui/AGENTS.md` (densité, un seul accent, gauche = état, infobulle au curseur, logs figeables) et `docs/agent-messaging.md` (ACM/1).
- [NO_COLOR](https://no-color.org/) — convention suivie par le TUI : aucune information ne dépend de la couleur.
- [UAX #11 — East Asian Width](https://www.unicode.org/reports/tr11/) — largeur d'affichage utilisée pour la troncature et l'alignement en terminal (un caractère large occupe deux colonnes).
