# Groupes d'agents — affichage et UX

**Objet.** Définir ce que l'interface montre d'un groupe d'agents (architecte, designer, executor),
comment elle le montre, et à quelles normes elle obéit.

**Portée.** `packages/webui` uniquement. La norme de protocole est `docs/agent-messaging.md` (ACM/1) ;
ce document ne la change pas, il la **traduit en écran**. Les invariants du paquet
(`packages/webui/AGENTS.md`) s'appliquent d'abord ; ce document ne fait que les spécialiser.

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

## Sources

- [WAI-ARIA 1.2](https://www.w3.org/TR/wai-aria-1.2/) — rôle [`log`](https://www.w3.org/TR/wai-aria-1.2/#log) : région live, ordre significatif, pas de focus.
- [APG — Feed Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/feed/) — `article`, `aria-posinset`/`aria-setsize`, `aria-busy`, navigation Page Up/Down.
- [WCAG 2.2 — Status Messages (4.1.3)](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) — annoncer sans voler le focus.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) — 1.4.1 (couleur seule), 1.4.3 (contraste texte), 1.4.11 (contraste non-textuel), 2.2.2 (pause), 2.4.3 (ordre du focus), 2.3.3 (mouvement).
- [A2A — Core Concepts](https://a2a-protocol.org/latest/topics/key-concepts/) et [Life of a Task](https://a2a-protocol.org/latest/topics/life-of-a-task/) — vocabulaire d'état (`input-required`) traduit ici en `needs answer`.
- Invariants internes : `packages/webui/AGENTS.md` (densité, un seul accent, gauche = état, infobulle au curseur, logs figeables) et `docs/agent-messaging.md` (ACM/1).
