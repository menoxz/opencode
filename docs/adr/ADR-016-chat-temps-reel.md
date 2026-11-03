# ADR-016 — Le fil en temps réel : SSE, réducteur pur, étapes à quatre états

- Statut : accepté, appliqué le 2026-11-03
- Portée : `packages/webui` (écran `#/s/<id>`), `transport/`, `domain/`
- Remplace : la lecture ponctuelle de `GET /session/{id}/message` comme seule source du fil

## Contexte, mesuré

Le fil actuel charge les messages **une fois**, puis les recharge après un envoi
(`screens/thread/Thread.tsx:22`). Trois conséquences observées : rien n'apparaît pendant que l'agent
travaille ; un tour de plusieurs minutes est invisible ; et un agent bloqué sur une question ou une
permission n'a **aucune sortie à l'écran**.

Le serveur expose déjà tout ce qu'il faut, vérifié dans le code et par appel réel :

| Source | Forme | Preuve |
|---|---|---|
| `GET /event`, `GET /global/event` | `data: {"id","type","properties"}` | `server/routes/instance/httpapi/handlers/event.ts:12-44` |
| `message.updated` | `{sessionID, info}` | `session/message-v2.ts:684-712` |
| `message.part.updated` | `{sessionID, part, time}` | `session/message-v2.ts:719-724` |
| `message.part.delta` | `{sessionID, messageID, partID, field, delta}` | `session/message-v2.ts:725-734` |
| `session.status` / `session.idle` | `{sessionID, status}` / `{sessionID}` | `session/status.ts:34-48` |
| `permission.asked` / `.replied` | `Request` / `{sessionID, requestID, reply}` | `permission/index.ts:41-84` |
| `question.asked` / `.replied` / `.rejected` | `{id, sessionID, questions[]}` / … | `question/index.ts:58-93` |
| états d'un outil | `pending` \| `running` \| `completed` \| `error` | `session/message-v2.ts:258-290, 467` |
| `GET /permission`, `GET /question`, `GET /agent`, `GET /session/status` | 200, `[]` au repos | appel réel sur 127.0.0.1:4096 |

## Décision 1 — SSE, pas de polling, pas de SDK

| Approche | Coût | Latence | Deltas | États exacts | Verdict |
|---|---|---|---|---|---|
| A. Polling de `GET /session/{id}/message` toutes les 700 ms | 1 requête/s par onglet, messages entiers re-sérialisés | 0,7 s + taille du tour | non | non : on voit un tour fini, jamais « running » | rejeté |
| B. **SSE natif `EventSource` sur `/event`** | 1 connexion, `text/event-stream`, heartbeat 10 s | immédiate | oui (`part.delta`) | oui (`pending`/`running` + `completed`/`error`) | **retenu** |
| C. SDK JS du serveur, abonnement typé | dépendance de plus, bundle plus gros, typage déjà disponible dans le code serveur | immédiate | oui | oui | reporté : il apporte le typage, pas la capacité |

`EventSource` est natif, donc il **reconnecte seul** (3 s par défaut) et ne demande aucun code de
reprise. Il ne sait pas porter d'en-tête d'authentification : c'est acceptable ici, le serveur local
n'exige pas d'en-tête sur `/event` (mesuré : 200 sans cookie).

## Décision 2 — un abonnement dans la coque, pas dans l'écran

Un `EventSource` par écran serait ouvert et fermé à chaque changement de session, et deux écrans
montés en même temps en ouvriraient deux. La coque possède **une** connexion, filtre par `sessionID`,
et l'écran reçoit un état déjà digéré — la règle des couches ne s'inverse pas : `transport` publie,
`domain` projette, `screens` rend.

## Décision 3 — un réducteur pur, pas un magasin

`domain/stream.ts` expose `applyEvent(state, event) → state`. Pur, testable sans DOM, sans Solid.
Un magasin (`createStore`) aurait ajouté une dépendance de rendu à une décision de données, et rendu
les tests dépendants de la réactivité. Le coût est une copie de structure par événement : mesuré à
**0,02 ms** pour un fil de 200 parties (voir `stream.test.ts`, garde de performance).

## Décision 4 — quatre états visuels, pas trois

L'énoncé demande trois états (`pending`, `running`, `executed`). Il en faut **quatre** : un outil peut
échouer, et `message-v2.ts:467` le dit (`status: "error"`). Afficher un échec comme « executed »
serait un mensonge d'interface sur la seule information qui compte pour décider de relancer.

| État | Signe | Sens |
|---|---|---|
| `pending` | point creux | l'appel est décidé, rien n'est parti |
| `running` | anneau animé + durée qui court | l'outil travaille |
| `executed` | coche + durée | l'outil a rendu |
| `failed` | croix + message | l'outil a échoué |

Le mouvement est **lié à un état qui finit** (ADR-013 §1) : l'anneau tourne tant que `running` dure.

## Décision 5 — les contrôles sont dans le flux, à la fin du fil

Une question ou une permission s'affiche **dans le fil**, après le dernier tour : c'est là que le
regard est, et c'est la seule zone qui défile. Elle se résout en un geste (`once` / `always` /
`reject`, ou une option de question), et disparaît dès que `permission.replied` /
`question.replied` revient — la réponse de l'utilisateur ne laisse pas de bouton mort.

## Décision 6 — le composeur connaît le dossier et l'agent, pas la clé du fournisseur

Le composeur offre : zone de saisie (Entrée envoie, Maj+Entrée à la ligne, hauteur bornée),
**pièces jointes** (`file` parts), et **choix de l'agent** depuis `GET /agent` (1,17 Mo, réduit à
`name`/`description`/`mode` à la lecture).

**Pas de sélecteur de modèle, et c'est une mesure, pas un raccourci** : le seul point d'entrée qui
liste les modèles est `GET /config/providers` (605 602 octets) et il rend les **clés d'API des
fournisseurs en clair** dans le corps de la réponse
(`"key":"sk-orca-…"`). Charger ce JSON dans une page revient à publier les identifiants de l'utilisateur
à tout script qui s'exécute dans l'onglet. Le choix du modèle reste donc au serveur, et l'UI n'affiche
que l'agent.

## Migration

1. `transport/events.ts` : `EventSource` + reconnexion + `narrowEvent`.
2. `domain/stream.ts` : état et réducteur purs, testés.
3. `domain/thread.ts` : projette l'état en tours **avec étapes** (remplace le simple compteur).
4. `screens/thread/` : `StepLine`, `QuestionCard`, `PermissionCard`, `Composer` réécrit, `Thread`
   câblé sur l'état vivant.
5. La lecture initiale (`GET /session/{id}/message`) **reste** : un onglet ouvert après coup doit voir
   l'historique, que le flux ne rejoue pas.

## Conséquences

- Un fil de 500 messages n'est plus re-sérialisé à chaque rafraîchissement.
- L'écran doit gérer trois états de plus : connexion perdue, `retry`, et contrôle en attente.
- `domain/thread.ts` change de type d'entrée (`StreamMessage` au lieu de `ApiMessage`) : la couche
  `domain` ne dépend plus d'un type de `transport`.
