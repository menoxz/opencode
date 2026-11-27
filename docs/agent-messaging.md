# Messagerie entre agents — norme ACM/1

**Objet.** Permettre à un agent et à ses sous-agents (et à un groupe d'agents) de s'échanger des
messages pendant le travail : le parent rectifie une mission en cours, le sous-agent demande une
clarification au lieu de s'arrêter, un groupe arbitre entre architecte, designer et executor.

**Portée.** Protocole interne au runtime : même processus, même base. Pas de transport réseau, pas
d'interopérabilité avec des agents distants (A2A HTTP reste hors périmètre).

---

## 1. Décisions structurantes

| # | Décision | Raison | Alternative rejetée |
|---|---|---|---|
| D1 | Un **agent = une session** ; un **groupe = un identifiant partagé**, pas une session | le runtime sait déjà écrire dans une session, la réveiller et l'interrompre ; créer une session-groupe dupliquerait l'ordonnanceur | session par groupe (deux boucles concurrentes à réconcilier) |
| D2 | Enveloppe = **profil CloudEvents 1.0** (`id`, `source`, `type`, `subject`, `time` + attributs d'extension) | enveloppe normalisée, identité `source+id` donc déduplication gratuite | enveloppe maison (réinvente les mêmes champs sans règle de dédup) |
| D3 | Vocabulaire = **sous-ensemble FIPA ACL** ; cycle de vie = **A2A** (`contextId`, `taskId`, `input-required`) | ce sont les deux seules normes matures qui couvrent acte de langage et suivi de tâche | NLIP (trop récent, pas d'outillage) ; protocole ad hoc |
| D4 | Livraison = les **deux canaux existants** : `steer` pour une cible active, `prompt` pour une cible au repos | pas de nouveau moteur d'exécution : la file de steer et le réveil existent et sont testés | file d'attente parallèle (deux vérités sur l'état d'un agent) |
| D5 | Boîte aux lettres **durable** (SQLite), livrée au prochain run si la cible dort | un agent au repos doit quand même recevoir ce qu'on lui adresse | livraison en mémoire (perdue au redémarrage) |
| D6 | **Seuls les actes d'appel réveillent** ; `inform` ne réveille jamais | sans ça, un agent qui rapporte en réveille un autre qui rapporte : emballement | réveil sur tout message |

---

## 2. Enveloppe

Profil CloudEvents : les quatre attributs **obligatoires** de la spécification (`id`, `source`,
`specversion`, `type`) plus les attributs d'extension autorisés par la norme (« extension context
attributes », même convention de nommage et même système de types).

```json
{
  "specversion": "1.0",
  "id": "msg_01J8Z3K4",
  "source": "ses_architecte01",
  "type": "io.opencodev2.acm.request",
  "subject": "design/payment-flow",
  "time": "2026-11-27T17:40:12Z",
  "datacontenttype": "application/json",
  "conversationid": "conv_7f2a",
  "groupid": "grp_projet-alpha",
  "receiver": ["ses_designer02"],
  "replyto": "ses_architecte01",
  "inreplyto": "msg_01J8Z3K4",
  "replyby": "2026-11-27T18:10:00Z",
  "hoplimit": 5,
  "taskid": "task_payment-design",
  "seq": 12,
  "data": [
    { "kind": "text", "text": "Le flux de paiement doit rester idempotent : clé de requête obligatoire." }
  ]
}
```

| Attribut | Source normative | Rôle ici |
|---|---|---|
| `id` | CloudEvents (REQUIRED) | unicité avec `source` ; clé de déduplication |
| `source` | CloudEvents (REQUIRED) | session de l'émetteur, jamais un alias |
| `type` | CloudEvents (REQUIRED) | `io.opencodev2.acm.<performative>` |
| `subject` | CloudEvents (OPTIONAL) | artefact visé : chemin, diff, décision `D-NNNN` |
| `time` | CloudEvents (OPTIONAL) | horodatage d'émission |
| `datacontenttype` | CloudEvents (OPTIONAL) | `application/json` |
| `conversationid` | FIPA `conversation-id` | fil ; reprend le rôle du `contextId` A2A |
| `receiver` | FIPA `receiver` (ensemble = multicast) | session, groupe, `parent`, `children` |
| `replyto` | FIPA `reply-to` | où répondre si différent de `source` |
| `inreplyto` | FIPA `in-reply-to` | message auquel celui-ci répond |
| `replyby` | FIPA `reply-by` | échéance de réponse |
| `hoplimit` | — (garde-fou local) | décrémenté à chaque transmission |
| `groupid` | A2A `contextId` (rôle groupe) | appartenance |
| `taskid` | A2A `taskId` | unité de travail suivie |
| `seq` | FIPA `reply-with` (usage) | ordre FIFO par couple (émetteur, conversation) |

`data` suit le modèle **Part** d'A2A : chaque partie porte exactement un contenu — `text`, `data`
(JSON), `file` (chemin ou URI) — plus `mediaType`, `filename`, `metadata`.

---

## 3. Performatives

Sous-ensemble de FIPA ACL. La colonne « réveille » est la règle D6.

| ACM | FIPA | Sens | Réveille | Réponse attendue |
|---|---|---|---|---|
| `request` | request | « fais X » — sert aussi à **rectifier** (avec `inreplyto`) | oui | `agree` / `refuse` / `failure` |
| `query` | query-if | « il me manque Y » — clarification | oui | `inform` avec `inreplyto` |
| `propose` | propose | option soumise à un groupe | oui (groupe) | `accept-proposal` / `reject-proposal` |
| `inform` | inform | progression, résultat, décision | **non** | aucune |
| `agree` | agree | « je prends » | non | — |
| `refuse` | refuse | « je ne peux pas, parce que… » | non | — |
| `cancel` | cancel | « arrête ce travail » | oui si cible active | — |
| `failure` | failure | échec constaté | non | — |
| `not-understood` | not-understood | enveloppe invalide, performative inconnu | non | — |

Tout message non conforme (attribut manquant, performative inconnu, émetteur hors périmètre) reçoit
`not-understood` — le comportement prescrit par FIPA quand un paramètre n'est pas compris.

---

## 4. Adressage et boîtes aux lettres

| `receiver` | Portée |
|---|---|
| `ses_…` | un agent précis ; autorisé si même arbre (parent/enfant) ou même groupe |
| `grp_…` | diffusion à tous les membres du groupe sauf l'émetteur |
| `parent` | réservé au parent direct de l'émetteur |
| `children` | tous les enfants directs de l'émetteur (réservé au parent) |
| `*` | refusé : une diffusion globale n'a pas de propriétaire, donc pas de limite de coût |

Un message est persisté **avant** toute tentative de livraison : `queued` → `delivered` (écrit dans
la session cible) → `read` (le modèle l'a vu) → `answered` | `expired` | `failed`.

---

## 5. Garanties

| Propriété | Règle | Motif |
|---|---|---|
| Livraison | **au moins une fois**, dédupliquée sur (`source`, `id`) | règle CloudEvents : même `source`+`id` = doublon |
| Ordre | FIFO par couple (émetteur, conversation) via `seq` | l'ordre global n'a pas de sens entre agents concurrents |
| Réveil | un seul run draine toute la boîte en attente | sinon N messages = N runs |
| Taille | 64 Kio en ligne ; au-delà, partie `file` | limite d'intermédiaire CloudEvents ; on lie, on n'embarque pas |
| Échéance | `replyby` dépassé → `failure` (ou silence si `optional`) | pas d'attente infinie |
| Cycles | `hoplimit` 6 par défaut, décrémenté à chaque transmission | coupe les boucles A↔B |
| Immuabilité | un `taskid` terminé ne se rouvre pas ; une suite ouvre un nouveau `taskid` dans le même `conversationid` | règle A2A : un travail terminé reste citable |

---

## 6. Groupes

- Créé par un parent : `{id, owner, members[], created}`. Le propriétaire est administrateur.
- **Membre = session** ; un sous-agent peut être membre avant même d'être lancé (il lira son
  historique à son premier tour).
- Écriture : diffusion (`grp_…`) ou unicast à un membre. Contrôle d'appartenance à l'émission.
- Un membre retiré ne reçoit plus rien ; l'historique reste lisible jusqu'à son retrait.
- Rattrapage : `message_read({group, since})` rend les messages depuis `seq` — c'est ce qui permet
  à un membre **endormi** de reprendre le fil sans qu'on le réveille.
- Cas d'usage cible : `architecte`, `designer`, `executor` membres ; l'architecte `propose`, le
  designer `propose` une variante, l'executor `inform` de la faisabilité, le parent `accept-proposal`.

---

## 7. Règles anti-emballement

1. Seuls `request`, `query`, `propose` et `cancel` peuvent réveiller ; `inform`, `agree`, `refuse`,
   `failure`, `not-understood` sont déposés et lus au prochain run.
2. `hoplimit` ≤ 6 ; à 0 le message est déposé sans réveil, marqué `budget-exceeded`.
3. Coalescence : un run draine la boîte entière, pas un run par message.
4. Auto-adressage interdit (`source == receiver`).
5. Pas de relais : un agent ne transmet pas un message dont il n'est pas l'auteur.
6. Budget par conversation (200 messages) et par minute (20 par émetteur) ; au-delà, `refuse`.

---

## 8. Mapping sur le runtime existant

| Pièce | Existant | Usage |
|---|---|---|
| Livraison à une cible **active** | `PromptQueue` + part `metadata.steer` (`session/prompt-queue.ts`) | injection au pas suivant, sans ouvrir de tour |
| Livraison à une cible **au repos** | `ops.prompt({sessionID, parts, ...})` (`tool/task.ts`) | démarre un run = réveil ; `noReply` pour déposer sans réveiller |
| Notifications UI | `Bus` PubSub (`bus/index.ts`) | événement `acm.message` |
| Roster | `subagent_list` | ajouter les groupes de l'agent |
| Persistance | tables `agent_message`, `agent_group`, `agent_group_member` créées **idempotemment** (`CREATE TABLE IF NOT EXISTS`) au premier usage | la chaîne de migrations porte 25 entrées et un baseline : une table additive n'a pas besoin d'un snapshot Drizzle, et une migration ratée coûte la base |
| Permission | `Permission` (`evaluate`, `findLast`) | nouveau scope `message` |

Surface modèle : deux outils.

```
message({ to, performative, parts, conversation?, group?, in_reply_to?, reply_by?, subject? })
message_read({ group?, conversation?, since?, limit? })
```

---

## 9. Sécurité

- **Permission `message`** : `allow` dans son arbre et ses groupes ; `ask` hors arbre ; `deny` pour
  un groupe inconnu. La création de groupe exige `message:group`.
- **Origine vérifiée** : `source` doit être une session connue du runtime ; un `source` forgé est
  rejeté (`not-understood`), pas corrigé.
- **Encadrement** : le contenu est inséré dans un bloc délimité portant `origin="ses_…"` et
  `performative`, pour que le receveur distingue un ordre légitime d'une donnée citée.
- **Pas de secret** : les messages sont persistés et visibles dans le fil ; un secret passe par le
  coffre, jamais par un message.
- **Débit** : 20/min par émetteur, 200 par conversation.

---

## 10. Ce que la norme ne prend pas

| Écarté | Pourquoi |
|---|---|
| transport HTTP/JSON-RPC d'A2A, Agent Card, authentification distante | périmètre local, même processus |
| `language` / `encoding` / `ontology` de FIPA | le contenu est du texte + JSON ; pas d'ontologie partagée à maintenir |
| protocoles d'interaction FIPA (contract net, auction) | aucun cas d'usage interne qui les justifie |
| `protocol` FIPA comme machine à états | le cycle de vie A2A (`taskid`, `input-required`) couvre le besoin |

---

## 11. Plan d'implémentation

| Tranche | Contenu | Preuve exigée | État |
|---|---|---|---|
| T1 — socle | table + outil `message` + livraison steer/prompt + dédup + `message_read` | enfant actif : le message est vu au pas suivant ; enfant au repos : un run démarre ; même `id` deux fois = un seul effet ; hors arbre = refus | **fait** — `test/tool/message.test.ts` (7 cas) |
| T2 — groupes | création, appartenance, diffusion/unicast, historique, rattrapage | 3 membres, un `inform` de chacun, un membre endormi relit `since` et reprend | **fait** — groupe + `message_read({since})` couverts |
| T3 — garde-fous | `hoplimit`, budgets, `replyby`, `inform` qui ne réveille pas | boucle A↔B s'arrête ; un `inform` au repos est déposé sans run | **fait** — hop décrémenté par `in_reply_to`, budget/minute et par conversation, expiration `replyby` |
| T4 — fil | événement bus, rendu des messages dans l'UI | capture d'un échange parent ↔ enfant dans le fil | **reste** — surface backend prête, rendu web-ui non fait |

Chaque tranche derrière un flag (`OPENCODE_EXPERIMENTAL_AGENT_MESSAGING`), off par défaut.

---

## Sources

- [FIPA ACL Message Structure Specification, SC00061G (archive)](https://web.archive.org/web/20250321040750/http://www.fipa.org/specs/fipa00061/SC00061G.html) — paramètres obligatoires/optionnels, multicast par `receiver`, `conversation-id` globalement unique, `not-understood`.
- [A2A — Core Concepts](https://a2a-protocol.org/latest/topics/key-concepts/) — `Message`, `Part`, `Artifact`, `Task`, `contextId`, streaming et notifications.
- [A2A — Life of a Task](https://a2a-protocol.org/latest/topics/life-of-a-task/) — `contextId` qui groupe, `taskId`, `input-required` pour la clarification, immuabilité d'une tâche terminée, `referenceTaskIds`.
- [CloudEvents v1.0.2](https://raw.githubusercontent.com/cloudevents/spec/v1.0.2/cloudevents/spec.md) — attributs REQUIRED (`id`, `source`, `specversion`, `type`), extension attributes, unicité `source+id`, limite de 64 Kio.
- [Agent Communications Language (Wikipedia)](https://en.wikipedia.org/wiki/Agent_Communications_Language) — FIPA-ACL et KQML fondés sur les actes de langage ; NLIP (Ecma TC56) pour la génération suivante.
- [Actor model (Wikipedia)](https://en.wikipedia.org/wiki/Actor_model) — modèle de calcul par messages et boîtes aux lettres, sans état partagé.
