# Décisions

Registre append-only. Une décision se remplace, ne se réécrit pas.
Statuts : `proposée` | `décidée` | `exécutée` | `non prouvée` | `remplacée par D-NNNN`.

Registre initialisé le 2026-11-20 ; aucun bloc antérieur.

## D-0001 · 2026-11-20 · Fonder l'UX agentique sur un besoin mesuré

- **Statut**: exécutée
- **Question**: Comment intégrer la barre de qualités UX agentiques au chantier webui en cours sans ajouter d'écrans ou de contrôles non vérifiables ?
- **Décision**: Avant toute modification d'interface, produire deux artefacts : (1) un besoin falsifiable dans `docs/NEED.md` (`B-NNNN`, critères `AC-n` observables au navigateur ou par test) et (2) un relevé d'écart daté dans `docs/context/webui-agentic-ux-gap.md`, citant `chemin:ligne` pour chaque dimension et pour la capacité serveur/SDK correspondante. Aucun lot d'implémentation UX ne s'ouvre avant que ces deux artefacts soient relus.
- **Critère**: une dimension n'entre dans le backlog que si elle a un `AC-n` qu'une observation peut contredire et un fait d'état actuel cité ; une dimension déjà couverte par l'écran ou impossible avec la surface serveur actuelle est écartée avec sa preuve, pas par préférence.
- **Alternatives écartées**: A — implémenter directement les patterns du texte source (termes non falsifiables : « transparent », « sans surcharge », « confiance calibrée ») · B — demander une priorisation utilisateur sans faits (choix à l'aveugle, coût et écart inconnus) · C — audit seul sans besoin formalisé (constat sans critère d'acceptation, donc non closeable).
- **Réfutation**: si le relevé montre qu'une dimension est déjà couverte par un écran ou un test existant et qu'aucun écart observable ne subsiste, elle sort du périmètre sans lot.
- **Périmètre**: `docs/NEED.md` · `docs/GLOSSARY.md` · `docs/context/webui-agentic-ux-gap.md` · `docs/DECISIONS.md`
- **Preuve d'acceptation**: `docs/NEED.md` contient un bloc `B-NNNN` avec statut `prêt à décider` et des `AC-1..n` chacun associé à une observation contradictoire ; la note d'écart donne un verdict `présent|partiel|absent` et au moins un `chemin:ligne` par dimension ; les deux fichiers relus après écriture.
- **Exécution**: agent=`specifier` + `explorer` · mission=`webui-agentic-need` + `webui-agentic-gap` · état=`rendue`
- **Résultat**: `docs/NEED.md#B-0001` (statut `prêt à décider: oui`, 14 `AC-n`, 3 questions `Q1`-`Q3`) · `docs/GLOSSARY.md` (26 termes, conflits `K-1`..`K-4`) · `docs/context/webui-agentic-ux-gap.md` (9 dimensions : 8 `partiel`, 1 `absent` ; 65 faits, 29 absences). Limite : relevé statique, aucune observation navigateur ; `revert`/`unrevert` existent côté serveur (`groups/session.ts:103-104`) et ne sont pas consommés par la webui.

## D-0002 · 2026-11-20 · Comparer trois surfaces de supervision avant tout lot

- **Statut**: exécutée
- **Question**: Quelle surface de supervision retenir pour satisfaire `B-0001` sans ajouter de chrome permanent : conversation unique + tiroirs (A), panneau de supervision persistant (B), ou deux surfaces commutables conversation / espace de tâche (C) ?
- **Décision**: Faire produire un ADR comparatif A/B/C avant toute implémentation. L'option A (conversation unique + tiroirs contextuels) est l'hypothèse par défaut, à réfuter si B ou C couvre davantage d'`AC-n` à coût de migration comparable. L'ADR doit recommander une option et fournir le plan de migration par lots avec les fichiers exacts.
- **Critère**: couverture de `AC-1`..`AC-14` et des dimensions `Q1`-`Q3` ; respect de « un fait, un endroit » et « zéro chrome au repos » (`ADR-013`) ; coût de migration en fichiers et écrans ; réversibilité. Une option qui ajoute un élément permanent au repos doit couvrir un AC qu'aucune autre ne couvre.
- **Alternatives écartées**: décider A immédiatement (aucune comparaison chiffrée des coûts B/C) · décider B ou C sans preuve de supériorité (chrome ajouté sans justification) · demander à l'utilisateur de choisir sans coûts (préférence à l'aveugle).
- **Réfutation**: si l'ADR montre que A ne peut pas satisfaire `AC-9`, `AC-10` ou `AC-11` sans panneau permanent, ou que C couvre plus d'AC à coût comparable, A est abandonnée et `D-0003` tranche sur l'ADR.
- **Périmètre**: `docs/adr/ADR-017-agentic-supervision-surface.md` · `docs/DECISIONS.md`
- **Preuve d'acceptation**: ADR avec 3 options, tableau de couverture AC par option, tableau de trade-offs, recommandation unique, plan de migration listant des fichiers existants vérifiés et les nouveaux fichiers ; chaque fait d'état cite `docs/context/webui-agentic-ux-gap.md` ou `chemin:ligne`.
- **Exécution**: agent=`architect` · mission=`agentic-supervision-architecture` · état=`rendue`
- **Résultat**: `docs/adr/ADR-017-agentic-supervision-surface.md` — 563 lignes, commit `127422cd6` ; recommandation A (14/14 `AC`) contre B (9/14, réfutée par `AC-10`c) et C (13/14, +1 écran, 0 `AC` de plus) ; plan `L0`-`L7` avec fichiers vérifiés. Aucune exécution navigateur.

## D-0003 · 2026-11-20 · Retenir la conversation unique augmentée

- **Statut**: exécutée
- **Question**: Quelle surface de supervision retenir, et que répondre à `Q1` (undo), `Q2` (cadran d'autonomie) et `Q3` (espace de tâche) ?
- **Décision**: Retenir l'option A de l'ADR-017 — conversation unique, trois portes conditionnelles : tiroir de permission, vue `Logs`, frontière de reprise/undo dans le fil. Adopter `Q1-b` (undo via `revert`/`unrevert`), `Q2-a` (pas de cadran : politique de permission + `AC-14`), `Q3-a` (pas d'espace de tâche ; `CIBLE.md:9` maintenu). L'arbitrage utilisateur du 2026-11-20 confirme A et `Q2-a`. Autoriser les lots `L0` à `L7` dans l'ordre de l'ADR, en commençant par `L0` et `L5`.
- **Critère**: A est la seule option à 14/14 `AC` sans concession ; B est réfutée par `AC-10`c (panneau d'audit permanent interdit) ; C n'ajoute aucun `AC` et coûte un écran, une route et une révision de `CIBLE.md:9`. `Q1-b` parce que `revert`/`unrevert` existent côté serveur ; `Q2-a` parce qu'aucune source serveur de niveau n'existe (un cadran serait inerte) ; `Q3-a` parce que C n'ajoute aucun `AC` et contredit la cible mesurée.
- **Alternatives écartées**: B (9/14, `AC-10`c violé) · C (13/14, +1 écran, aucun `AC` de plus) · `Q1-a` (renonce à un recours que le serveur permet) · `Q2-b` (cadran sans vérité serveur, donc inerte) · `Q3-b` (second écran sans critère gagné).
- **Réfutation**: les cinq conditions de l'ADR §G. En particulier : si `revert` détruit la sortie partielle, `Q1-b` tombe et `AC-11` est repris ; si le tiroir de permission ne peut pas être non refermable sans violer le contrat de `Sheet`, A devient « permission en feuille » et `CIBLE.md:26` est révisé ; si la vue `Logs` exige un état visible au repos, `AC-4` et `AC-10` se contredisent et c'est la cible qui change.
- **Périmètre**: `docs/adr/ADR-017-agentic-supervision-surface.md` · `packages/webui/src/**` (lots L0-L7) · `docs/web-ui/PROGRESS.md` (preuves) · `docs/DECISIONS.md`
- **Preuve d'acceptation**: ADR-017 relu (563 lignes, commit `127422cd6`) : 3 options, couverture `AC` 14/14 vs 9/14 vs 13/14, recommandation A, plan L0-L7 avec fichiers vérifiés. Arbitrage utilisateur du 2026-11-20 : A + `Q2-a`. L'en-tête de l'ADR reste `Proposé` jusqu'au premier lot d'architecture qui le passera à `Accepté`.
- **Exécution**: agent=`general` · mission=`webui-agentic-L0` + `L5a` + `L5b` + `L3` + `L2` + `L1` + `L4a` + `L4b` + `L6` + `L7` · état=`rendues` ; QA navigateur L1-L7 rendue ; registre `ec1969713` ; résidus `L4-5`/`L4-8`.
- **Résultat**: `L0` `0956ec022` (52/539+2) · `L5a` `b858ec23f` (53/553+2) · `L5b` `c388b4879` (55/569+2) · `L5` acceptée via `D-0004` (`9cc96c381`, QA `2acac9e80`) · `L3` `b6f37b356` (58/594+2) · `L2` `7ad155622` (60/622+2) · `L1` `50f33980d` (61/637+2) · `L4a` `60259f46e`+`25612dea5` (63/671+2) · `L4b` `7bd31f1ee` (63/678+2) · `L6` `d6ca73a14` (63/685+1) · `L7` `751cf3c36` (64/710+1) ; typecheck 0 à chaque lot. QA `0f8e24464` : L1 PASS (4/4 attributs, tooltip clavier), L6 PASS (0 `.step-blocks` au repos, 31 nœuds, `Analysis`), L2 partiel (défilement remis à 0, QA-2), L7 4/5 (`Working…` jamais rendu, QA-1), `Reasoning` visible dans le compositeur (QA-3) ; correctifs `ba74b4f5a`, QA `baf29ac5d` : QA-1/2/3 CLOSED. L3 `d57d1f0` : tiroir `role=dialog`/`aria-modal`, phrase `Read a file: ..\doc-gen-workflow\.env`, issues `Allow once`/`Always allow`/`Reject`, Échap/voile sans effet, `Reject` ferme ; `permission.bash` réparé (D-0006, QA `c78c4e317`) ; `Reject` = appel refusé, pas fichier (D-0008). L4 `566e720e4` : frontière « Output kept — continue, or undo to this point. », `Undo` → « Reverted to this point. » + `Restore` + `Reverted`×2 sans `alert`, `Restore` nettoie ; résidus L4-5/L4-8. Résidus : backend canonique 4096 non redémarré (binaire antérieur) ; preuves navigateur L1-L7 rendues ; registre ec1969713 ; L4-5/L4-8 ; `revert`/`interruptedAt` non persistants après reload ; EOL LF/CRLF (L4a/L4b) ; `PermissionCard.tsx`/`answers.resolve` sans appelant ; buffer `Logs` global ; typecheck paquet 2 préexistant ; `GET /session*` 400 en boucle.

## D-0004 · 2026-11-20 · Invalider le cache après écriture de config

- **Statut**: exécutée
- **Question**: Faut-il corriger le cache serveur (`Config.update` écrit `config.json` sans invalider l'instance) ou contourner côté webui pour rendre `AC-14` prouvable ?
- **Décision**: Corriger côté serveur : après l'écriture de `config.json`, `Config.update` doit invalider le cache d'instance (ou publier la configuration écrite) pour que `GET /config` rende la nouvelle valeur. Ne pas modifier `writePermission` pour lire le disque : le contrat de l'UI reste `GET /config`.
- **Critère**: `AC-14` exige une persistance **relue par l'interface** ; deux écritures réelles (`lsp`, `webfetch`) ont écrit le fichier mais `GET /config` a rendu l'ancienne valeur, donc la relecture de `writePermission` échoue. Le correctif au bon layer est serveur ; un contournement webui masquerait le défaut pour tous les autres consommateurs de configuration.
- **Alternatives écartées**: A — lire `config.json` depuis le transport (contourne le cache, duplique la source de vérité) · B — retirer la relecture de `writePermission` (rend l'échec invisible, contraire à `AC-14`) · C — laisser L5 non prouvée (bloque `AC-14` alors que la cause est identifiée et localisée).
- **Réfutation**: si `Config.update` invalide déjà le cache et que le défaut vient d'ailleurs (par exemple `GET /config` lit un autre fichier), le correctif ne changera rien ; le test rouge→vert doit le montrer, sinon la cause est à rouvrir.
- **Périmètre**: `packages/opencode/src/config/config.ts` · le test du paquet qui couvre `Config.update` · `docs/DECISIONS.md`
- **Preuve d'acceptation**: test serveur qui écrit une valeur de permission, relit par le chemin public et obtient la nouvelle valeur (rouge avant le patch, vert après) ; puis QA réel : Access → changer `lsp` → « Saved » → recharger → valeur persistée → restaurer l'original.
- **Exécution**: agent=`general` (relais debugger) · mission=`config-cache-invalidation` · état=`rendue` ; preuve navigateur=`qa` · état=`rendue`.
- **Résultat**: `9cc96c381` — `writableConfigFile` (écrit `opencode.json`/`opencode.jsonc` au lieu de `config.json`) + `InstanceState.invalidate` après écriture ; test rouge→vert `deny vs allow`, 94/94 config. QA source 4097/5181, commit `2acac9e80` : `lsp allow→ask` → « Saved », `GET /config` = `ask`, reload persistant, restauration, `opencode.json` supprimé, `config.json` absent. Résidus : backend canonique 4096 non redémarré (binaire du 18/11) ; typecheck paquet exit 2 préexistant (`injection-format.test.ts` → `webui/src/injections`) ; effectivité outil non testée ; stash utilisateur signalé intact, non revérifiable (`git stash list` refusé).

## D-0005 · 2026-11-21 · Corriger les trois écarts de la QA navigateur

- **Statut**: exécutée
- **Question**: Corriger `QA-1` (en-tête muet), `QA-2` (défilement remis à 0) et `QA-3` (`Reasoning` visible) ou les accepter ?
- **Décision**: Corriger les trois dans un lot unique. `QA-1` : `ThreadHead` reçoit l'état « travaille » qui pilote déjà le compositeur (`busy()`, qui inclut `activity.running()` et `status !== "idle"`), tout en conservant `Retrying…` pour `retry`. `QA-2` : mémoriser `scrollTop` **avant** que le corps passe en `display:none`, puis le restaurer au retour ; ne pas le lire dans un effet qui s'exécute après le masquage. `QA-3` : renommer la variante par défaut `Reasoning` en `Analysis` et l'`aria-label` `Reasoning effort` en `Analysis effort`, avec les tests.
- **Critère**: `QA-1` contredit `AC-2`/`AC-7` (l'état de session doit être nommé quand elle travaille) ; `QA-2` contredit l'acceptation de `L2` (le défilement est conservé au retour) ; `QA-3` contredit `AC-8` (`Reasoning` est le nom du type de part). Chaque correctif est borné à des fichiers existants et a une observation reproductible.
- **Alternatives écartées**: accepter `QA-1` (l'en-tête ment sur l'état) · accepter `QA-2` (régression de navigation) · laisser `QA-3` (violation d'`AC-8`) · refactor global de `Thread.tsx` (hors périmètre).
- **Réfutation**: si `state().status` vaut déjà `busy` et que l'en-tête reste muet, la cause est dans la projection SSE, pas dans le câblage ; `QA-1` est rouvert. Si la restauration du défilement exige de démonter le corps, `QA-2` est rouvert. Si `Reasoning` est un terme produit explicitement exempté, `QA-3` est écarté — `AC-8` ne l'exempte pas.
- **Périmètre**: `packages/webui/src/screens/thread/parts/ThreadHead.tsx` · `Thread.tsx` · `parts/ThreadBody.tsx` · `packages/webui/src/ui/composer/variants.ts` · `VariantPicker.tsx` · `variants.test.ts` · `thread-ui.test.tsx` · `copy-guard.test.ts` · `docs/DECISIONS.md`
- **Preuve d'acceptation**: tests : en-tête `Working…` quand la session travaille, restauration de `scrollTop` au retour de `Logs`, aucun `Reasoning` visible dans le compositeur ; suite entière + typecheck exit 0 ; puis QA ciblée navigateur (capture de l'en-tête en `busy`, mesure `scrollTop` avant/après, capture du compositeur), consignée dans `PROGRESS.md`.
- **Exécution**: agent=`general` · mission=`qa-l7-l2-l3-fixes` · état=`rendue` ; QA=`baf29ac5d`.
- **Résultat**: `ba74b4f5a` (8 fichiers, 185+/30−) : `Working…` sur `busy()` sans perdre `Retrying…`, capture/restitution `scrollTop` avant/après `display:none`, variante par défaut `Analysis` ; tests 64/714+1, typecheck 0. QA `baf29ac5d` : QA-1 `Working…` présent en busy, absent au repos ; QA-2 `scrollTop` 492→492, `.turn`/steps inchangés ; QA-3 pastille `Analysis effort`, 0/61 `aria-label` avec `reasoning`. Résidus : `Retrying…` non exercé, backend 4096 non redémarré, 400 `/session/status` dû à `~/.config/opencode/opencode.json` (hors dépôt).

## D-0006 · 2026-11-21 · Réparer l'écriture de permission.bash

- **Statut**: exécutée
- **Question**: Réparer `Access…` pour `bash` (lecture, écriture, relecture) ou documenter la limitation ?
- **Décision**: Réparer côté webui. `readPermission`/`writePermission` doivent comparer la forme **normalisée** rendue par le serveur (`bash` scalaire vs règles `{ "*": action }`), et `access-model` doit afficher la valeur effective de `bash` (scalaire ou table `{ "*": … }`) au lieu de la traiter comme une table de motifs sans valeur courante. Ne pas changer le schéma serveur ; ne pas retirer la relecture.
- **Critère**: `AC-14` exige que l'utilisateur puisse régler et relire le périmètre. L'écriture `bash` échoue en relecture (QA L3-9 : « writing permission.bash did not keep bash — the read-back differs from the expected rules », fichier inchangé) et la valeur courante n'est pas affichée (L3-2) ; le correctif est borné au transport et au modèle d'écran.
- **Alternatives écartées**: retirer la relecture (rend l'échec invisible) · écrire `config.json` directement (contourne le serveur) · documenter sans corriger (`AC-14` reste faux) · changer le schéma serveur (plus large, risque de régression).
- **Réfutation**: si le serveur rejette l'écriture (`400`/`409`) et pas seulement la relecture, la cause est serveur et la décision se déplace ; le test rouge doit montrer la forme exacte.
- **Périmètre**: `packages/webui/src/transport/permission-config.ts` · `permission-config.test.ts` · `packages/webui/src/shell/access-model.ts` · `access-model.test.ts` · `AccessSheet.tsx` (si le rendu l'exige) · `docs/DECISIONS.md`
- **Preuve d'acceptation**: test qui rend une lecture `bash: "allow"` et une relecture `{ "*": "ask" }` (ou la forme réelle constatée) → `writePermission` réussit et la valeur affichée est `Ask` ; suite webui + typecheck exit 0 ; QA réel `Access → bash Ask → saved → reload` puis restauration.
- **Exécution**: agent=`general` · mission=`permission-bash-readback` · état=`rendue` ; QA=`c78c4e317`.
- **Résultat**: `3a88155ff` (4 fichiers, 200+/23−) : `normalizeRule`, comparaison scalaire/`{ "*": action }`, `ruleSummary` affiche `Allow · N patterns` ; tests 64/722+1, typecheck 0. QA `c78c4e317` : `Run commands` = `Allow` marqué → `Ask` → `saved — Ask` → reload `Ask` → `Allow` restauré → reload `Allow` ; alerte `did not keep bash` absente. Résidus : M-2 fixé par D-0007 ; M-3 fermé (config.json supprimé, registre ec1969713) ; 400 `/session/status` préexistant.

## D-0007 · 2026-11-21 · Extraire la normalisation de règle

- **Statut**: exécutée
- **Question**: Extraire `NormalizedRule`, `normalizeRule` et `sameRule` dans `transport/permission-rule.ts`, ou laisser `permission-config.ts` à 258 lignes ?
- **Décision**: Extraire dans `transport/permission-rule.ts`, avec `permission-rule.test.ts`. `permission-config.ts` garde `parsePermissionRules`, `mergePermissionRules`, `readPermission` et `writePermission` ; `access-model.ts` importe `normalizeRule` depuis le nouveau module. Aucun changement de comportement, aucune signature modifiée.
- **Critère**: le plafond de 250 lignes du dépôt (`packages/webui/AGENTS.md`) est une règle vérifiable, et `permission-config.ts` le dépasse de 8 lignes ; l'extraction est mécanique, couverte par les tests existants, et réduit le fichier sans déplacer de logique métier.
- **Alternatives écartées**: laisser à 258 lignes (viole la règle) · découper `writePermission` (risque de comportement) · déplacer `normalizeRule` dans `access-model` (mauvais layer, `transport` ne doit pas dépendre de `shell`).
- **Réfutation**: si l'extraction oblige à modifier la sémantique de `writePermission`, ou si un test de `permission-config` échoue sans changement de comportement attendu, on arrête et on restaure le fichier.
- **Périmètre**: `packages/webui/src/transport/permission-rule.ts` (créer) · `permission-rule.test.ts` (créer) · `packages/webui/src/transport/permission-config.ts` · `permission-config.test.ts` (imports) · `packages/webui/src/shell/access-model.ts` · `access-model.test.ts` (imports)
- **Preuve d'acceptation**: `permission-config.ts` ≤ 250 lignes et `permission-rule.ts` ≤ 250 ; suite `packages/webui` 64 fichiers / 722 tests + 1 todo ; typecheck exit 0 ; aucun test de comportement modifié.
- **Exécution**: agent=`general` · mission=`permission-rule-extract` · état=`rendue`.
- **Résultat**: `1546588db` — `permission-config.ts` 258→223 l., `permission-rule.ts` 40 l., `permission-rule.test.ts` 58 l. ; suite 65 fichiers / 731 tests + 1 todo, typecheck 0 ; `access-model.ts` importe `normalizeRule` du nouveau module ; aucun test existant modifié. Résidu : aucune capture visuelle (refactor mécanique, rendu inchangé).

## D-0008 · 2026-11-21 · L3-7 est une conséquence du modèle par outil

- **Statut**: exécutée
- **Question**: Après un `Reject` sur `read`, l'agent relit le fichier via `runs` : défaut du tiroir ou conséquence du modèle de permission par outil ?
- **Décision**: Conséquence du modèle. `read` et `bash` sont deux permissions distinctes ; `Reject` refuse **l'appel** `read`, pas le fichier ; `runs` s'est exécuté parce que `bash` était `allow`. Depuis `D-0006`, `bash` est réglable : l'utilisateur qui veut fermer la voie de repli met `bash: Ask`. Le tiroir n'est pas modifié. La formulation « Reject this call » est notée comme amélioration de copie possible, sans lot.
- **Critère**: le schéma serveur expose `read` et `bash` séparément (`config/permission.ts`) et la feuille les affiche séparément ; un refus de `read` ne peut pas geler `bash` sans changer le modèle. La QA a observé `runs` avec `bash: allow` (`d57d1f0`) ; aucune preuve que `runs` contourne `bash: Ask`.
- **Alternatives écartées**: bloquer `bash` quand `read` est refusé (modèle incohérent, changement serveur) · retirer `Reject` (pire) · changer le libellé en « Reject this call » immédiatement (copie, à faire si la confusion persiste).
- **Réfutation**: si un test montre que `runs` s'exécute alors que `bash: Ask` (le tiroir ne s'ouvre pas), `L3-7` est un défaut serveur et cette décision est remplacée.
- **Périmètre**: `docs/DECISIONS.md` · `docs/web-ui/PROGRESS.md` (note)
- **Preuve d'acceptation**: QA L3 `d57d1f0` (le tiroir refuse l'appel `read`) + `D-0006` (`bash` réglable, QA `c78c4e317`) ; aucune capture supplémentaire.
- **Exécution**: agent=`qa` · mission=`QA D-0008` · état=`rendue` ; preuves=`aa3f2f01b` + `2301069a7`.
- **Résultat**: `runs` passe par le tiroir (`Run a command: git push --dry-run 2>&1 and 1 more`), trois issues, `Reject` → `failed 37s`, commande non exécutée, dépôt/HEAD inchangés ; source HEAD sur 4106, binaire 4096. Résidus : QA-D0008-2 (dossier par défaut différent entre `GET /config` et `?directory=`), QA-D0008-6 (4096 sert le binaire, pas les sources).

## D-0009 · 2026-11-21 · Corriger le chat : scroll, picker, animations, libellé

- **Statut**: non prouvée
- **Question**: Comment traiter les quatre objets de `B-0002` sans casser `L7`/`AC-13`, et que répondre à `Q1`/`Q2` ?
- **Décision**:
  - **Scroll** : garder `turnWindow` ; n'animer que les tours et parts **nouveaux** (`fresh set`), jamais les remontages dus au défilement. `ThreadBody` garde sa capture `scrollTop` en `createRenderEffect` et sa restitution ; aucun `content-visibility`/`contain` ajouté sans mesure. Test : un tour sorti puis remonté par le fenêtrage ne rejoue pas `turn-in`/`line-in`, le compte de `.turn` et `scrollTop` sont stables.
  - **Picker** : placement dynamique dans `AgentPicker` (`getBoundingClientRect` + `innerHeight`) ; classe `start-picker-up` quand l'espace sous le déclencheur est inférieur à la hauteur de la liste ; `max-height` adaptatif et `overflow-y` dans le panneau ; le fil ne défile pas.
  - **Animations** : chaque ligne d'outil `running` porte **son propre** `GlyphSpinner` (dérogation `L7` limitée aux lignes d'outil ; rail et compositeur restent à une animation). Jetons `--motion-fast`/`--motion-slow`/`--ease-out`, `prefers-reduced-motion` conservé, aucune transition de `height`/`top`/`margin` (CLS).
  - **Libellé** : `Thinking` pendant le stream, `Thought` après, dans le fil ; `Analysis` reste dans le compositeur. `copy-guard` adapté : les deux mots sont autorisés **seulement** dans la ligne de raisonnement, les autres interdits (`reasoning`, `step-start`, `step-finish`) restent scannés.
  - **`Q1`** : `Q1-a` — forme passée `Thought` après le stream. **`Q2`** : `Q2-b` — note datée dans `ADR-013` règle 6 et `ADR-017` §H `L7` ; `D-0009` fait autorité.
- **Critère**: `B-0002` `AC-1`..`AC-10` ; diff minimal par objet ; `L7` conservé pour le rail et le compositeur ; aucune régression des tests `thread-ui`, `density`, `liveness`, `copy-guard`.
- **Alternatives écartées**: supprimer `turnWindow` (coût mémoire et scroll) · flip toujours vers le haut (faux si le compositeur est haut) · garder un seul spinner (contredit l'arbitrage `A-2`) · garder `Analysis` dans le fil (contredit `A-1`) · consigner la dérogation dans `B-0002` seul (deux contrats contradictoires).
- **Réfutation**: si le clignotement persiste après suppression des animations de remontage, la cause est `turnWindow` (hauteurs/ancrage) et `M1` est rouvert. Si le placement ne peut pas être mesuré en jsdom, la fonction de placement est testée purement et la QA navigateur tranche.
- **Périmètre**: `packages/webui/src/screens/thread/parts/{TurnWindow,Turn,TraceList,StepLine,ReasoningLine}.tsx` · `screens/thread/{thread.css,thread-steps.css,model.ts,liveness.ts}` · `ui/composer/AgentPicker.tsx` · `screens/home/home.css` · `tokens.css` · tests `thread-ui`, `density`, `liveness`, `copy-guard`, `AgentPicker` · `docs/adr/ADR-013`, `ADR-017` · `docs/DECISIONS.md`
- **Preuve d'acceptation**: suite `packages/webui` + typecheck exit 0 ; tests : remontage sans rejeu, picker au-dessus sans scroll, deux outils `running` = deux indicateurs, zéro au repos, `Thinking`/`Thought` dans le fil, `Analysis` au compositeur, garde de copie encore mordante ; QA navigateur (scroll, picker, deux outils, libellé) avec captures.
- **Exécution**: `M1` `7783aee2d` + `M2` `bef3ba401` + `M3` `18f7cb823`/`217e8febc` + `M4` `d38fa0fbc` + `M5` `1e6bb2d80` · état=`rendues`.
- **Résultat**: `M1` `7783aee2d` (scroll sans rejeu, 66/744+1) · `M2` `bef3ba401` (picker up, 9 tests) · `M3` `18f7cb823`/`217e8febc` (spinner par outil, jetons, 66/753+1) · `M4` `d38fa0fbc` (Thinking/Thought, ADR, 66/754+1) · QA `1e6bb2d80` : scroll 3→6→3 tours, gaps 674/1022 px, aucun fondu rejoué ; picker `start-picker-up`, liste 537/260, `scrollTop` 2223→2223 ; 1 spinner pendant / 0 après ; `Thinking`→`Thought`, `Analysis` au compositeur, 0 `Analysis` dans le fil. Résidus : pastille `high` = variante de session (pas un défaut), deux outils simultanés non mesurés, capture `Thinking` manquante. **Scroll réfuté par l'utilisateur le 2026-11-21** : le contenu disparaît toujours au défilement ; `M1` n'a traité que le rejeu d'animation, pas le démontage par `turnWindow` → `D-0010`.

## D-0010 · 2026-11-21 · Garder les tours déjà affichés dans le DOM

- **Statut**: non prouvée
- **Question**: Comment empêcher le contenu déjà affiché de disparaître au défilement sans rendre les 828 tours d'un fil long d'un coup ?
- **Décision**: Rendre l'intervalle rendu **collant** : `TurnWindow` calcule toujours la fenêtre visible, mais l'intervalle réellement rendu est l'union de toutes les fenêtres déjà vues (`min(start)` et `max(end)` ne reculent jamais). Un tour déjà monté n'est plus démonté ; les espaceurs sont recalculés sur cet intervalle élargi. Aucune animation n'est rejouée puisqu'il n'y a plus de remontage.
- **Critère**: l'utilisateur voit le contenu rester stable quand il s'éloigne puis revient ; le `scrollTop` est conservé ; le DOM ne contient aucun trou entre le premier et le dernier tour rendu. Le coût mémoire croît avec l'exploration, pas avec le chargement ; acceptable pour les fils usuels, à plafonner plus tard si un fil de 828 tours est parcouru en entier.
- **Alternatives écartées**: supprimer le fenêtrage (rend les 828 tours d'un coup, 180k nœuds mesurés) · `content-visibility: auto` (garde le DOM mais ne empêche pas le démontage actuel) · augmenter seulement l'overscan (le contenu reste démonté au-delà).
- **Réfutation**: si l'expansion de l'intervalle décale `scrollTop` (contenu ajouté au-dessus), il faut compenser explicitement (`scrollTop += deltaBefore`) ; si le décalage persiste, `D-0010` est rouverte.
- **Périmètre**: `packages/webui/src/screens/thread/parts/TurnWindow.tsx` · `window.ts` · `density.test.tsx` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: test : 9 tours, on descend puis remonte, le nombre de `.turn` ne diminue pas et les tours revus ne sont pas `fresh` ; aucun gap entre le premier et le dernier rendu ; QA navigateur : défilement aller-retour sans disparition, `scrollTop` stable.
- **Exécution**: `general` · mission=`sticky-turn-window` · état=`rendue` ; code=`ec9671159`.
- **Résultat**: `ec9671159` (3 fichiers, 760+1, typecheck 0) ; QA `e34338e0f` : 9/9 rendus, fenêtrage non exercé ; QA fil long : `rendus==total` (30/30, 39/39), puis envoi au fond → `after` 4433/20373 px, **0 tour visible**, seul reload répare → `D-0011`.

## D-0011 · 2026-11-21 · Faire suivre la queue à la fenêtre collante

- **Statut**: décidée
- **Question**: Pourquoi le bas du fil devient-il vide quand un message est envoyé, et comment le corriger sans rendre tout le fil ?
- **Décision**: (1) Initialiser `scrollTop`/`viewport` depuis le corps réel et réinitialiser l'intervalle collant au premier `read()` : le rendu initial part de la position réelle, pas de 0. (2) Quand `sticky` est vrai (utilisateur en bas), étendre `end` à `props.turns.length` : le tour qui vient d'être ajouté est rendu, `after` tombe à 0. (3) Mesurer les tours utilisateur : passer `data-turn-id` à `TurnUser` et le mesurer comme les autres.
- **Critère**: QA-D0010-L1 (bas vide, gap 4433/20373, 0 visible) ; après envoi au fond, le nouveau tour est visible, `after=0`, `scrollTop` en bas, aucun reload nécessaire. Le premier rendu d'un fil long reste partiel (`rendus < total`) grâce à l'initialisation réelle.
- **Alternatives écartées**: rendre tout le fil (coût 180k nœuds) · supprimer le sticky (revient au démontage) · ne corriger que le gap (le tour reste non rendu).
- **Réfutation**: si le tour ajouté n'est pas dans `props.turns` au moment du rendu, la cause est la projection, pas la fenêtre ; si `rendus==total` persiste au premier rendu, l'initialisation n'a pas pris.
- **Périmètre**: `TurnWindow.tsx` · `TurnUser.tsx` · `Turn.tsx` · `density.test.tsx` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: test : append d'un tour avec `sticky` → il est dans le DOM, `after=0` ; premier rendu d'un fil long → `rendus < total` ; QA navigateur : envoi au fond → nouveau tour visible, pas de reload.
- **Exécution**: `general` · mission=`sticky-tail-window` · état=`à lancer`
- **Résultat**: —

## D-0012 · 2026-11-21 · Unifier la barre de navigation du fil

- **Statut**: non prouvée
- **Question**: Comment donner une identité unique à `Home`, `Goal`, `Conversation`, `Logs`, remplacer le pictogramme du raisonnement par `sparkles`, et sortir `Working…` de l'en-tête ?
- **Décision**: Une seule `nav.thread-nav` avec quatre `.thread-nav-item` de même géométrie : `Home` (icône + texte, retour), `Goal` (icône + texte, ouvre la feuille), `Conversation` et `Logs` (deux items de vue, état actif par `aria-pressed`/`aria-current`). Le raisonnement utilise `Sparkles` (`Icon name="sparkles"`) au lieu de `BrainCircuit`. `Working…` et `Retrying…` quittent `ThreadHead` pour `ThreadLive`, rendu entre le fil et le compositeur. Les actions secondaires (`Sub-agents`, `Refresh`) gardent une aire identique mais un style discret `.thread-nav-icon`.
- **Critère**: la barre ne mélange plus boutons bordés et icônes nues ; les quatre entrées partagent la même classe et la même hauteur ; un seul endroit nomme l'état de session ; le raisonnement affiche `sparkles`.
- **Alternatives écartées**: menu déroulant unique (deux clics) · onglets + actions séparées (deux familles visuelles) · garder `Working…` dans l'en-tête (mauvais emplacement) · garder `brain` (préférence utilisateur).
- **Réfutation**: si `role="menubar"` impose des flèches clavier non implémentées, garder une `nav` sans `role="menubar"` (boutons avec `aria-pressed`/`aria-current`) ; si `ThreadLive` crée un décalage de mise en page, le rendre dans un conteneur de hauteur réservée ou le masquer au repos.
- **Périmètre**: `ui/icons.tsx` · `screens/thread/parts/ReasoningLine.tsx` · `ThreadHead.tsx` · `Thread.tsx` · `parts/ThreadNav.tsx` (créer) · `parts/ThreadLive.tsx` (créer) · `parts/GoalControl.tsx` · `parts/ViewSwitch.tsx` · `thread.css` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: `.thread-nav` contient les quatre entrées, `.thread-nav-item` sur chacune, `Logs` bascule, `.thread-live` porte `Working…`/`Retrying…`, `.thread-head` ne les porte plus, `Icon name="sparkles"` rendu ; suite + typecheck ; capture navigateur (barre unifiée, sparkles, Working au-dessus de la saisie).
- **Exécution**: `general` · mission=`thread-nav-live` · état=`rendue` ; code=`5dbc55387` + `babcf5d01` ; QA=`f4cc1cf1d`.
- **Résultat**: `5dbc55387` (10 fichiers, 337+/112−) + `babcf5d01` (4 fichiers, 60+/43−), suite 66/768+1, typecheck 0 ; QA `f4cc1cf1d` : `Home`/`Goal`/`Conversation`/`Logs` 40 px à `y=19`, `Working…` dans `.thread-live` et absent de `.thread-head`, `data-icon="sparkles"` pendant `Thinking` et après. Résidus : capture durable `Thinking` (label ~0,7-2 s), une lecture `outerHTML` hors protocole, `Sub-agents` non mesuré. **Rejet visuel utilisateur le 2026-11-22** : barre jugée isolée → `D-0013`.

## D-0013 · 2026-11-22 · Intégrer la barre à l'en-tête

- **Statut**: exécutée
- **Question**: Comment corriger la barre jugée isolée : `Home` en premier avant le titre, le reste sans bordure, hover et espacement régulier ?
- **Décision**: `Home` quitte `ThreadNav` et devient le premier `.thread-nav-item` de `.thread-head`, **avant** `h1.thread-title`. `ThreadNav` ne garde que `Goal` et `Conversation`/`Logs`, sans fond, sans filet, sans padding de conteneur : `.thread-nav` est une simple rangée `display:flex; gap: var(--space-2)`. `.thread-head` passe à `gap: var(--space-3)`. Les items restent `.thread-nav-item` (transparent, 40 px, hover `--wash-3`) ; `Sub-agents` et `Refresh` suivent. Aucune boîte, aucun fond, aucun filet.
- **Critère**: ordre visuel `Home` → titre → `Goal` → `Conversation` → `Logs` → services ; aucune bordure/fond de barre ; chaque item a un hover et le même espacement ; la ligne se lit comme l'en-tête, pas comme un widget.
- **Alternatives écartées**: garder la boîte (rejetée) · menu déroulant (deux clics) · `Home` après le titre (contredit la demande).
- **Réfutation**: si le titre pousse les items hors écran, il s'ellipse (`flex: 0 1 auto`) ; si les vues se perdent sans boîte, un séparateur discret `--line-2` entre le titre et les vues, jamais un fond.
- **Périmètre**: `ThreadHead.tsx` · `ThreadNav.tsx` · `thread.css` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: ordre DOM `Home` avant `.thread-title` ; `.thread-nav` sans `background`/`border` ; `.thread-nav-item` hover ; suite + typecheck ; capture navigateur.
- **Exécution**: `general` · mission=`header-nav-integrated` · état=`rendue` ; code=`e7935adee`.
- **Résultat**: en-tête validé par QA `265fc0b71` : `Home` premier, titre, `Conversation`/`Logs`, `Goal` dernier en icône seule ; aucun fond/bordure de barre. `Goal` déplacé par `D-0015`.

## D-0014 · 2026-11-22 · Donner un signal vivant au travail

- **Statut**: décidée
- **Question**: Comment transformer `Working…` en feedback d'exécution vivant, aligné à gauche sous le fil ?
- **Décision**: `ThreadLive` reste entre le fil et le compositeur. `.thread-live` passe de `justify-self: center` à `justify-self: stretch` + `justify-content: flex-start`, avec le même retrait gauche que le fil ; quand `working` ou `status === "retry"`, il monte `GlyphSpinner` (braille 80 ms, déjà l'indicateur des outils) devant `Working…`/`Retrying…`, dans un wrapper `aria-hidden` (le texte du conteneur `role="status"` porte l'annonce). Au repos, aucun spinner, hauteur réservée.
- **Critère**: `busy` → un `.ui-spinner` + `Working…` à gauche, au-dessus de la saisie ; `idle` → 0 spinner ; `retry` → spinner + `Retrying…` ; `prefers-reduced-motion` fige le glyphe ; aucun déplacement du compositeur.
- **Alternatives écartées**: texte seul (rejeté) · animation plein écran (bruit) · retour dans l'en-tête (rejeté) · spinner SVG séparé (deux indicateurs pour un même produit).
- **Réfutation**: si le spinner global fausse les comptes L7, borner les tests à `.thread-body` ; si `GlyphSpinner` ignore `prefers-reduced-motion`, utiliser `ui-spinner` avec `animation: none`.
- **Périmètre**: `parts/ThreadLive.tsx` · `thread.css` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: tests `ThreadLive` busy/idle/retry + `.ui-spinner` ; CSS `justify-self: stretch`/`justify-content: flex-start` ; capture navigateur (spinner + texte à gauche, au-dessus de la saisie).
- **Exécution**: `general` · mission=`header-nav-integrated` · état=`à lancer`
- **Résultat**: —

## D-0015 · 2026-11-22 · Polir le fil et l'en-tête

- **Statut**: décidée
- **Question**: Comment traiter les cinq derniers écarts — animations de lignes, spinner du raisonnement, `Goal` à droite, `Working…` aligné sur le fil, spinners de tout ce qui court ?
- **Décision**:
  - **Lignes** : nouveau jeton `--motion-line: 260ms` ; `line-in` passe à `opacity 0 → 1` et `translateY(6px) → none` sur `.step.is-fresh`, `.turn-reasoning.is-fresh`, `.turn.is-fresh:not(.is-live) .turn-text` ; `turn-in` à 220ms/8px. Chaque ligne entre individuellement.
  - **Raisonnement** : `sparkles` conservé, `GlyphSpinner` ajouté **tant que `streaming`** (wrapper `aria-hidden`) ; `Thought` après, sans spinner.
  - **Outils** : `StepLine` montre son spinner pour tout `running`/`pending`, même si `liveId === ""` ; l'en-tête garde un seul indicateur.
  - **Goal** : `GoalControl` reçoit `iconOnly`, rend l'icône `shield` seule (`aria-label="Goal definition"`), et est monté **en dernier** dans `.thread-head` avec `margin-left: auto` (extrémité droite). `ThreadNav` ne garde que `ViewSwitch`.
  - **Working** : `.thread-live` prend la largeur du fil (`width: var(--thread-copy); max-width: 100%; justify-self: center; justify-content: flex-start`) — même boîte que `.thread-stage`, donc le texte commence au bord gauche du fil.
- **Critère**: ligne visible en fade-up ~260ms ; `Thinking` + spinner pendant le stream, `Thought` + sparkles après ; tout `running`/timer a un `.ui-spinner` ; Goal icône seule à droite ; `.thread-live` left ≈ `.thread-body` left (QA : 345 vs 824 avant).
- **Alternatives écartées**: garder 160ms (rejeté) · spinner unique (rejeté) · Goal dans la nav (rejeté) · Working pleine largeur (rejeté).
- **Réfutation**: si `--thread-copy` ne suit pas la largeur réglable du fil, utiliser la même variable que `.thread-stage` (`width.ts`) ; si le spinner du raisonnement double l'annonce, le wrapper `aria-hidden` le corrige.
- **Périmètre**: `tokens.css` · `thread.css` · `ReasoningLine.tsx` · `StepLine.tsx` · `GoalControl.tsx` · `ThreadHead.tsx` · `ThreadNav.tsx` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: tests (spinner running/idle, Goal icon-only/right, CSS line-in 260ms, thread-live width), suite + typecheck, capture.
- **Exécution**: `general` · mission=`thread-polish` · état=`rendue` ; code=`32bd45f4d`, QA=`265fc0b71`.
- **Résultat**: `32bd45f4d` + QA `265fc0b71` (5/5) ; résidu a11y : glyphe du spinner dans le snapshot. **Ajustements utilisateur du 2026-11-22** → `D-0016`.

## D-0016 · 2026-11-22 · Ajuster l'icône, le libellé, l'ordre et la largeur

- **Statut**: exécutée
- **Question**: Où chaque ajustement se décide-t-il, et quelles valeurs retenir ?
- **Décision**:
  - **Icône Goal** : `ui/icons.tsx` (import Lucide, `IconName`, `GLYPHS`) + `GoalControl.tsx` (`<Icon name="goal">`). L'icône « goal » de Lucide remplace `shield` ; `aria-label`/`title` `Goal definition` inchangés.
  - **Libellé** : `views.ts` `viewCopy().conversation = "Chat"` ; les tests et `ViewSwitch` suivent.
  - **Ordre** : `ThreadHead.tsx` monte `Refresh` **après** `GoalControl iconOnly` ; `.goal-trigger.is-icon` garde `margin-left: auto`, donc le couple Goal+Reload est à droite et Reload est le **dernier** élément.
  - **Largeur** : `width.ts` (doc + fallback `style()`) et `thread.css` (`--thread-copy`) passent de `68ch` à **`80ch`** ; le réglage persistant de l'utilisateur reste prioritaire, le défaut ne s'applique qu'au premier rendu/reset.
- **Critère**: chaque valeur est modifiée à son unique source ; l'icône est nommée `goal` (pas un substitut silencieux) ; l'ordre DOM se lit Home → titre → Chat/Logs → Goal → Reload ; la largeur par défaut est `80ch` (≈ 960 px) et le reset y revient.
- **Alternatives écartées**: garder `shield` (contredit la demande) · renommer la valeur interne `conversation` (inutile, seul le libellé change) · mettre Reload avant Goal (contredit « dernier ») · `96ch`/`100%` (choix non demandé).
- **Réfutation**: si `lucide-solid/icons/goal` ne se résout pas au typecheck, s'arrêter et rapporter (ne pas substituer) ; si `80ch` dépasse la place disponible, `max-width: 100%` le borne déjà.
- **Périmètre**: `ui/icons.tsx` · `parts/GoalControl.tsx` · `views.ts` · `parts/ThreadHead.tsx` · `thread.css` · `width.ts` · `views.test.ts` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: `data-icon="goal"` sur le Goal, libellé `Chat` dans la barre, `Refresh` dernier enfant de `.thread-head`, `--thread-copy: 80ch` dans `thread.css` et fallback `80ch` dans `width.ts` ; suite + typecheck ; capture.
- **Exécution**: `general` · mission=`header-finish` · état=`rendue` ; code=`f459ffecd`.
- **Résultat**: 9 fichiers, 64+/39− ; `data-icon="goal"`, libellé `Chat`, Reload dernier enfant, `--thread-copy: 80ch` + repli `80ch` ; suite 66/774+1, typecheck 0 ; aucun push. Résidu : pas de capture visuelle.

## D-0017 · 2026-11-22 · Afficher l'état interrompu des lignes

- **Statut**: remplacée par D-0018
- **Question**: Comment une ligne d'outil ou de raisonnement en cours doit-elle sortir de l'animation quand la session est interrompue ?
- **Décision**: Passer `interruptedAt` de `ChatState` → `ThreadBody` → `TurnWindow` → `TurnList` → `Turn` → `TraceList` → `StepLine`/`ReasoningLine`. Une ligne est interrompue si son tour est le message assistant `interruptedAt` **et** que sa part est encore `running`/`pending`/`streaming`. Alors : aucun spinner, classe `is-interrupted`, libellé `copy.stopped` (« Stopped »), durée figée (pas de `now`), texte de raisonnement non streame. Une part déjà terminée avant l'arrêt garde `Thought`/`done`.
- **Critère**: après `Stop`, plus aucune animation d'activité sur la ligne coupée ; `Stopped` visible ; le compteur de durée ne continue pas ; aucun tour n'est retiré. Un nouveau prompt efface `interruptedAt` et rend l'état normal.
- **Alternatives écartées**: masquer la ligne (perte de la sortie partielle) · laisser le spinner (contredit l'état) · changer le schéma `StepView.state` en `stopped` (mélange donnée et présentation) · n'afficher que la frontière globale (déjà présente, insuffisante par ligne).
- **Réfutation**: si le serveur émet `executed`/`failed` après un arrêt, la part n'est plus `running` : elle doit afficher son état réel, pas `Stopped`. Si `interruptedAt` ne correspond à aucun tour, aucune ligne n'est marquée.
- **Périmètre**: `Thread.tsx` (1 prop) · `parts/ThreadBody.tsx` · `parts/TurnWindow.tsx` · `parts/TurnList.tsx` · `parts/Turn.tsx` · `parts/TraceList.tsx` · `parts/StepLine.tsx` · `parts/ReasoningLine.tsx` · `thread.css` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: test : `interruptedAt` posé sur le tour assistant avec un pas `running` et un raisonnement `streaming` → 0 `.step-live`, 0 `.ui-spinner`, `.step-state` = `Stopped`, `.turn-reasoning-label` = `Stopped`, classes `is-interrupted` ; un pas `executed` voisin garde `done` ; parcours QA `Stop` avec capture.
- **Exécution**: `general` · mission=`interrupted-line-state` · état=`rendue` ; code=`9b89fd313` ; QA=`non prouvée` (F-001).
- **Résultat**: `9b89fd313` (10 fichiers, 204+/17−, suite 66/778+1, typecheck 0) ; QA : `Stopped` non atteint sur le `bash` coupé, le serveur le rend `executed` (`exit unknown`, sortie vide) → `done` ; spinner disparu et durée figée par ailleurs → `D-0018`.

## D-0018 · 2026-11-22 · Marquer le dernier pas interrompu

- **Statut**: exécutée
- **Question**: Comment afficher `Stopped` sur une étape que le serveur a terminalisée (`executed`, sortie vide) après un `Stop` ?
- **Décision**: `TraceList` ne marque **que le dernier élément** d'un tour interrompu (`interruptedAt`) ; `StepLine` traite ce dernier pas comme `Stopped` si son état est `running`/`pending` **ou** `executed` avec sortie vide / `exit unknown`. Un pas `executed` avec une sortie réelle garde `done`, même dans le tour interrompu. `ReasoningLine` ne change pas : son `Stopped` exige encore `streaming`.
- **Critère**: QA F-001 : le `bash` coupé (`executed`, `exit unknown`, sortie vide) est le dernier élément → `Stopped`, sans spinner, durée figée. Un pas antérieur au dernier, `executed` avec sortie, reste `done`.
- **Alternatives écartées**: marquer tous les `executed` du tour (faux positifs sur les pas déjà finis) · changer le schéma `StepView.state` (le serveur ne dit pas `stopped`) · n'afficher que la frontière globale (insuffisant par ligne) · se fier à `interruptedAt` seul (la partie n'est plus `running`).
- **Réfutation**: si le dernier pas est `executed` **avec** une sortie réelle et que l'interruption a eu lieu après lui, il doit rester `done` ; la règle « sortie vide » le garantit. Si le serveur émet un `failed` après le Stop, `failed` prime (`is-interrupted` ne s'applique pas).
- **Périmètre**: `parts/TraceList.tsx` · `parts/StepLine.tsx` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: test : dernier pas `executed` vide + `interruptedAt` → `Stopped`, 0 `.step-live` ; pas antérieur `executed` avec sortie → `done` ; dernier pas `executed` avec sortie → `done` ; QA `Stop` : ligne `Stopped`, pas `done`.
- **Exécution**: `general` · mission=`interrupted-terminal-step` · état=`rendue` ; code=`694be3caa`.
- **Résultat**: `694be3caa` (3 fichiers, 151+/35−, suite 66/782+1, typecheck 0) ; QA : `Stopped` au `Stop`, mais `done` après refetch/reload — la part est persistée `completed`, l'abandon n'existe qu'au message (`MessageAbortedError`) → `D-0019`.

## D-0019 · 2026-11-22 · Rendre l'abandon durable par le message

- **Statut**: exécutée
- **Question**: Comment garder `Stopped` après refetch/reload alors que la part est persistée `completed` et que seul le message porte `MessageAbortedError` ?
- **Décision**: `ThreadTurn` gagne `aborted?: boolean`, dérivé dans `threadTurns` de `message.error` : `isAborted(error)` est vrai si `error.name === "MessageAbortedError"` (ou si le texte contient « stopped by the operator »). `Turn` combine `props.interrupted === true || view().aborted === true` ; ce booléen pilote `TraceList` (dernier pas `Stopped` via D-0018), `is-live` et la suppression du `.thread-error` (un abandon n'est pas une erreur). Le `TurnFoot` est masqué si `aborted`. `ReasoningLine` reste sur `streaming` : un raisonnement déjà fini garde `Thought`.
- **Critère**: après `Stop`, un nouveau prompt **et** un reload, le dernier pas du tour abandonné dit encore `Stopped`, sans spinner ; un tour avec une erreur générique garde `.thread-error` ; un pas `executed` avec sortie réelle reste `done`.
- **Alternatives écartées**: lire `metadata.output="User aborted the command"` sur la part (chaîne serveur, plus fragile) · garder `interruptedAt` local (perdu au reload) · marquer tout le tour `Stopped` (faux positifs) · changer le serveur (plus large).
- **Réfutation**: si `message.error.name` n'est pas conservé dans l'historique, `isAborted` doit retomber sur `error.message`/`error.data.message` contenant « stopped by the operator » ; si aucun des deux n'est présent, la part `metadata.output` est le dernier recours.
- **Périmètre**: `domain/thread.ts` · `domain/thread.test.ts` · `parts/Turn.tsx` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: test `threadTurns` : message avec `MessageAbortedError` → `turn.aborted === true` ; erreur générique → `false` ; fusion d'un message aborté → `true`. Test `Turn` : aborted + dernier pas `executed` vide → `Stopped`, pas de `.thread-error` ; erreur générique → `.thread-error`. QA : Stop → prompt suivant → reload, la ligne reste `Stopped`.
- **Exécution**: `general` · mission=`durable-aborted-turn` · état=`rendue` ; code=`981402b50` ; QA=`dc24ffdcc`.
- **Résultat**: `981402b50` (4 fichiers, 233+/16−, suite 66/793+1, typecheck 0) ; QA `dc24ffdcc` : `Stopped` survit au refetch et au reload (`28s` figé), `done 13ms` en contre-preuve, aucun spinner ; résidu : frontière `Output kept` absente après reload (F2).

## D-0020 · 2026-11-22 · Appliquer les retours UI du chat

- **Statut**: exécutée
- **Question**: Comment corriger les six points UI sans casser les contrats `L7`/D-0015 : spinner de raisonnement, icône `bash`, Home, tooltip Goal, vide todo/compositeur, ouverture en bas ?
- **Décision**:
  - **Raisonnement** : quand `block.streaming`, `ReasoningLine` rend `GlyphSpinner` **à la place** de `sparkles` ; après, `sparkles` + `Thought`. L'état vivant est à l'extrémité gauche, comme sur les outils.
  - **`bash`** : icône `square-terminal` dans `icons.tsx` et `step-identity.ts` ; `terminal` reste pour les autres usages.
  - **Home** : icône seule (`house`/`back`), aucun texte ; `aria-label` et `Tooltip` portent le nom ; premier avant le titre.
  - **Goal** : `GoalControl` enveloppé dans `ui/Tooltip`, plus de `title=` natif ; même `.ui-tip` que le reste.
  - **Todo/compositeur** : la distance mesurée entre le `TodoStrip` et le `Composer` passe à `var(--space-3)` au plus ; aucun grand vide.
  - **Session** : au premier `ready`/chargement d'une session, `scrollTop = scrollHeight - clientHeight` une fois ; le fil s'ouvre sur le contenu le plus récent.
- **Critère**: plus de `sparkles` quand le raisonnement streame ; `data-icon="square-terminal"` pour `bash` ; `Home` sans texte visible ; `.ui-tip` pour Goal ; gap mesuré ≤ 8 px ; `scrollTop` en bas au premier rendu.
- **Alternatives écartées**: garder sparkles + spinner (rejeté) · `terminal` (rejeté) · texte Home (rejeté) · `title` natif (rejeté) · gap décoratif (rejeté) · laisser le fil en haut (rejeté).
- **Réfutation**: si le spinner remplaçant sparkles rend le libellé illisible, garder sparkles en `aria-hidden` et le spinner seul visible ; si le gap serré casse le focus, garder `--space-3` et réduire le padding du compositeur, pas la cible.
- **Périmètre**: `parts/ReasoningLine.tsx` · `ui/icons.tsx` · `step-identity.ts` · `parts/ThreadHead.tsx` · `parts/GoalControl.tsx` · `thread.css` · `parts/ThreadBody.tsx` · `parts/TurnWindow.tsx` · `thread-ui.test.tsx`
- **Preuve d'acceptation**: tests (spinner vs sparkles, `square-terminal`, Home sans texte, Goal `.ui-tip`, CSS gap, `scrollTop` bas) ; suite + typecheck ; capture.
- **Exécution**: `general` · mission=`ui-feedback-small` · état=`rendue` ; code=`e2c9a9712`.
- **Résultat**: `e2c9a9712` (10 fichiers, 243+/64−, suite 66/796+1, typecheck 0) : spinner remplace sparkles, `square-terminal` pour `bash`, Home iconique, Goal `.ui-tip`, gap 36→8 px, scroll en bas au premier `ready`. Résidu : aucune capture navigateur (F3/F4).

## D-0021 · 2026-11-22 · Persister les invariants UI

- **Statut**: exécutée
- **Question**: Comment empêcher qu'un agent oublie ces règles au prochain lot ?
- **Décision**: Ajouter les invariants dans `packages/webui/AGENTS.md` (fichier injecté à chaque travail webui) **et** dans la skill `fork-webui`. Les règles : gauche = icône/état, spinner remplace l'icône, `ui/Tooltip` près du curseur, navigation en rangée avec Home iconique, pas de vide entre contrôles liés, session ouverte en bas, logs lisibles et figeables. Chaque règle cite le test ou la capture qui la garde.
- **Critère**: `packages/webui/AGENTS.md` contient les sept règles ; `fork-webui` les reprend ou y renvoie ; la suite et les captures des lots D-0020/D-0022/D-0023 les couvrent.
- **Alternatives écartées**: tout mettre dans `docs/DECISIONS.md` (non injecté) · tout dans la skill (chargée seulement sur trigger) · demander à l'utilisateur de répéter (rejeté).
- **Réfutation**: si `AGENTS.md` dépasse son budget ou duplique `fork-webui`, garder le bloc court dans AGENTS et le détail dans la skill.
- **Périmètre**: `packages/webui/AGENTS.md` · `skills/fork-webui/SKILL.md`
- **Preuve d'acceptation**: `git diff` des deux fichiers + `grep` des invariants ; aucun changement de code.
- **Exécution**: `general` · mission=`ux-rules-persist` · état=`rendue` ; code=`50f4532a6`.
- **Résultat**: `50f4532a6` (2 fichiers, 35 insertions) : `packages/webui/AGENTS.md` + `.opencode/skills/fork-webui/SKILL.md` portent les six invariants ; résidu F-02 : la couverture point par point n'est pas vérifiée.

## D-0022 · 2026-11-22 · Infobulle près du curseur

- **Statut**: exécutée
- **Question**: Comment empêcher l'infobulle technique d'une ligne d'être coupée par le bord droit quand le fil est large ?
- **Décision**: `ui/Tooltip` gagne `follow?: boolean`. Si vrai, la bulle s'ouvre à `clientX + 12` / `clientY + 12` au `mouseenter` et se replace au `mousemove`, bornée au viewport (`Math.max(8, Math.min(x, innerWidth - 280))`, idem `innerHeight - 80`) ; au clavier, repli sur le rectangle de l'élément. `StepLine` et `ReasoningLine` passent `follow` à l'infobulle d'audit. `Goal`/`Home` gardent `side` (pas de suivi).
- **Critère**: à `clientX=100`, `clientY=100`, la bulle est à ~112/112 ; un déplacement la suit ; à `clientX=innerWidth-10`, son `left` est ≤ `innerWidth - 280` ; le focus clavier garde une position lisible ; `side` inchangé.
- **Alternatives écartées**: ancrer à gauche de la ligne (ne suit pas le curseur) · `title=` natif (non stylable) · bulle plein écran (bruit) · supprimer l'audit (perte d'information).
- **Réfutation**: si `mousemove` re-render le fil, passer par un signal local au `Tooltip` uniquement ; si la bulle clignote, ne remplacer la position qu'après le délai de 350 ms.
- **Périmètre**: `ui/Tooltip.tsx` · `ui/tooltip.test.tsx` (ou le test existant) · `parts/StepLine.tsx` · `parts/ReasoningLine.tsx`
- **Preuve d'acceptation**: tests de position au curseur, suivi, clamp au bord, focus ; suite + typecheck ; capture navigateur.
- **Exécution**: `general` · mission=`tooltip-follow` · état=`rendue` ; code=`1a5a5820e`.
- **Résultat**: `1a5a5820e` (5 fichiers, 336+/10−, suite 68/816+1, typecheck 0) : `follow` + clamp viewport, tests StepLine/ReasoningLine ; résidus : capture absente, clamp 280 vs `max-width` 560, aucune vérification `.ui-tip` en QA.

## D-0023 · 2026-11-22 · Logs lisibles et figeables

- **Statut**: remplacée par D-0025
- **Question**: Comment rendre le journal utile quand les nouvelles lignes poussent le contenu et qu'on ne peut pas lire ?
- **Décision**: `logRows` rend l'ordre **ancien → récent** (le plus récent en bas). `Logs` ajoute un en-tête collant : `Events`, le nombre de lignes, un filtre `Significant`/`All` (défaut `Significant`, qui masque `delta`) et un bouton `Follow`/`Paused`. Quand `Follow` est vrai, chaque ajout colle au bas ; quand l'utilisateur remonte, `Follow` passe à faux et la position ne bouge plus ; `Follow` la recolle au bas. Les rangées gardent libellé/résumé/heure et le payload déplié.
- **Critère**: 10 deltas + 2 événements significatifs → 2 lignes en `Significant`, 12 en `All` ; nouvel événement en `Follow` → `scrollTop` au bas ; remontée → `Paused`, nouvel événement → `scrollTop` inchangé ; clic `Follow` → bas ; ordre croissant par `seq`.
- **Alternatives écartées**: garder le plus récent en tête (pousse le contenu) · tout masquer par défaut (perte d'information) · supprimer la vue (l'utilisateur la demande) · pause implicite seulement (aucun contrôle visible).
- **Réfutation**: si `delta` est le seul signal utile pour un diagnostic, le filtre `All` doit rester à un clic ; si le scroll programmé se bat avec le scroll utilisateur, ne coller qu'après un `requestAnimationFrame`.
- **Périmètre**: `logs/model.ts` · `logs/model.test.ts` · `logs/Logs.tsx` · `logs/logs.css` · `logs/Logs.test.tsx`
- **Preuve d'acceptation**: tests d'ordre, filtre, follow/pause, `scrollTop` ; suite + typecheck ; capture des deux modes.
- **Exécution**: `general` · mission=`logs-readable` · état=`rendue` ; code=`d18283a2b` ; QA=`verifiee`.
- **Résultat**: `d18283a2b` (6 fichiers, 343+/18−, suite 68/816+1, typecheck 0) : ordre croissant, `Significant`/`All`, `Follow`/`Paused` ; QA F-1122-01 : la molette ne fait pas défiler `.logs`, `Paused` jamais atteint (défaut de géométrie/toggle) → correctif applique en `c1b418138` ; QA navigateur du 2026-11-22 : molette et `Paused` verifies (detail `docs/web-ui/PROGRESS.md`, entree D-0023). **Remplacée par D-0025** : la vue devient une piste d'audit.

## D-0025 · 2026-11-22 · Re-scoper Logs en piste d'audit

- **Statut**: exécutée
- **Question**: Comment faire de `Logs` une vraie piste d'audit, alors que l'écran actuel ne liste que des événements de transport sans identifiants d'action ?
- **Décision**: `Logs` (libellé `Audit`) devient une vue **de la session**, dérivée de `ThreadTurn`, et non plus du tampon global d'événements. Une ligne par action :
  - `step` : outil, objet, état (`done`/`failed`/`Stopped`), durée, `messageID`, `partID`, `callID`, entrée/sortie dépliables ;
  - `reasoning` : `Thinking`/`Thought`/`Stopped`, caractères, `messageID`, `partID`, texte ;
  - `text` : texte assistant, caractères, `messageID` (visible seulement en `All`).
  Filtre `Actions` (défaut, masque `text`) / `All` ; `Follow`/`Paused` conservé ; IDs affichés en `<code>` avec un bouton `Copy`. Aucun `delta`, `connection`, `status` brut. La projection vit dans `screens/logs/model.ts` (importe `domain/thread`, interdit d'importer `screens/thread`).
- **Critère**: `AC-10` ; une ligne d'outil expose `callID`+`partID` et un lien `data-call`/`data-part` ; une ligne de raisonnement expose `partID` ; `Logs` ne montre plus `delta`/`connection` ; la vue est vide sur une session sans tour et pleine après reload ; `Copy` copie l'ID ; `Actions`/`All` et `Follow`/`Paused` fonctionnent.
- **Alternatives écartées**: garder le journal de transport (rejeté par l'utilisateur) · supprimer la vue (non choisi) · dériver l'audit des événements SSE (pas de `task_id`/`tool_call_id`) · panneau permanent (interdit par `AC-10`c).
- **Réfutation**: si `ThreadTurn` ne porte pas `callID` sur une étape, l'ID visible est `partID` et le besoin de lien est déclaré non satisfait ; si la vue ne se recharge pas en `Audit` avec les tours, la session-scope est fausse.
- **Périmètre**: `screens/logs/model.ts` · `model.test.ts` · `Logs.tsx` · `Logs.test.tsx` · `parts/AuditRow.tsx` · `logs.css` · `views.ts` · `views.test.ts` · `Thread.tsx` · `app.tsx` (retrait de la prop d'événements si devenue inutile) · `thread-ui.test.tsx`
- **Preuve d'acceptation**: tests de projection (step/reasoning/text, IDs, `Stopped`), de rendu (`Audit`, IDs, Copy, filtres, Follow/Paused), de `Thread` (la vue reçoit les tours de la session) ; suite + typecheck ; capture.
- **Exécution**: `general` · mission=`audit-log-view` · état=`rendue` ; code=`dcfe1f18b`.
- **Résultat**: `dcfe1f18b` (13 fichiers, 776+/497−, suite 68/825+1, typecheck 0) : `Logs` devient `Audit`, session-scoped, dérivé de `ThreadTurn` ; lignes `step`/`reasoning`/`text`, `callID`/`partID`/`messageID`, `Copy`, `Actions`/`All`, `Follow`/`Paused` ; plus de `delta`/`connection`. Résidus : capture/PROGRESS absents, fichiers de test >250 l., `subscribeEventLog` sans consommateur, ligne texte rattachée au premier message du tour fusionné.

## D-0024 · 2026-11-22 · Réutiliser un sous-agent, chaîner les étapes

- **Statut**: exécutée
- **Question**: Comment supprimer les deux coûts mesurés — un reviewer qui redécouvre le dépôt à chaque review, et N tours pour un enchaînement pourtant connu ?
- **Décision**: Deux mécanismes disjoints.
  - **Réutilisation** : `task_id` reste le seul mécanisme de continuité ; la doctrine (`skills/orchestrator` §4, `task.txt`, `subagent.txt`) le borne au **même artefact**. Pour un rôle récurrent sur un artefact différent, la mémoire passe par `docs/REVIEWS.md` (squelette `skills/orchestrator/templates/reviews.md`), pas par la transcription : un transcript rejoué ancre le reviewer sur son verdict précédent et sur du code périmé.
  - **Séquencement** : nouveau mode `task(steps=[…], after=[…])` derrière `OPENCODE_EXPERIMENTAL_TASK_PIPELINE` (off par défaut, `bool` et non `enabledByExperimental`). Vagues topologiques ; une vague n'est parallèle que si **toutes** ses étapes sont `access:"read"`, le défaut `write` est exclusif — donc aucun verrou de chemin n'est requis, contrairement au DAG parallèle resté éteint. Échec ou partiel ⇒ dépendants `skipped` avec la raison, branches indépendantes continuent. Chaque étape reste une session enfant réelle, donc resumable et auditable.
- **Critère**: `bun test test/tool/task.test.ts test/tool/task-pipeline.test.ts` vert ; flag off ⇒ erreur explicite et non no-op ; 2 étapes chaînées ⇒ 2 sessions enfants en un appel, la seconde reçoit le résultat de la première ; flag risqué non activable par `OPENCODE_EXPERIMENTAL=true`.
- **Alternatives écartées**: DAG parallèle avec écritures (pas de verrous de chemins) · reprise systématique de la session du reviewer (ancrage + état périmé + une session = un tour à la fois) · plugin swarm en sous-processus (perd la session enfant et la permission héritée) · `${steps.x.output}` par défaut (gonfle le contexte, encourage le passage de prose au lieu d'artefacts) · outil `swarm` natif (absent du tree, `docs/agent-swarm.md` est en avance sur le code).
- **Réfutation**: si un pipeline de 3 étapes coûte plus de tokens au parent que 3 tours, réserver `steps` aux chaînes ≥ 3 ; si un reviewer repris rate une régression qu'un reviewer neuf attrape, interdire la reprise hors re-review du même diff.
- **Périmètre**: `packages/opencode/src/tool/task.ts` · `packages/opencode/src/tool/task-pipeline.ts` · `packages/opencode/src/tool/task.txt` · `packages/opencode/src/tool/subagent.txt` · `packages/opencode/src/agent/prompt/swarm.txt` · `packages/opencode/src/effect/runtime-flags.ts` · `packages/opencode/test/tool/task.test.ts` · `packages/opencode/test/tool/task-pipeline.test.ts` · global `skills/orchestrator/SKILL.md` + `templates/reviews.md` + `AGENTS.md`
- **Preuve d'acceptation**: `bun test test/tool/task.test.ts test/tool/task-pipeline.test.ts` = 54 pass / 0 fail (16 tests purs + 4 d'intégration ajoutés) ; `bun run typecheck` du paquet = 0 sur les fichiers touchés (seul reste l'erreur préexistante `test/session/injection-format.test.ts` → `webui/src/injections` absent).
- **Exécution**: `lead` · mission=`subagent-reuse-pipeline` · état=`rendue` ; code=`04fdf4525`.
- **Résultat**: `04fdf4525` (8 fichiers, 611+/7−) : pipeline disponible derrière son flag, refus explicite quand il est éteint, doctrine de réutilisation dans `task.txt`/`subagent.txt`/`swarm.txt`/skill `orchestrator`. Résidu : aucune mesure tokens/tours d'un pipeline réel contre N tours (réfutation non instrumentée).

## D-0026 · 2026-11-22 · Ouvrir la gestion des sous-agents par un besoin et des maquettes

- **Statut**: exécutée
- **Question**: Comment ouvrir la gestion des agents de session — liste hiérarchique, vue « RAG », accès au chat, saisie de prompt, fil par agent — sans implémenter une cible que le dépôt ne définit pas ?
- **Décision**: (1) La demande devient `B-0003` dans `docs/NEED.md`, avec des `AC-n` mesurables, conformément à `D-0001`. (2) Le fil est **par agent**, rendu par le **même composant** que l'agent principal ; aucune timeline unifiée entrelacée (arbitrage utilisateur du 2026-11-22). (3) Le terme « RAG » n'a aucune définition au dépôt : produire **trois propositions visuelles** (maquettes HTML/SVG statiques) avant de figer son AC, en tenant compte du sens de *retrieval-augmented generation* et du contexte des sous-agents. (4) Établir le relevé d'écart des capacités serveur et des composants webui avant tout lot.
- **Critère**: `D-0001` impose besoin + relevé avant lot ; l'arbitrage utilisateur fixe le fil par agent ; « RAG » n'étant pas défini, une maquette est la seule observation qui permet de trancher la cible.
- **Alternatives écartées**: implémenter directement les cinq points (cible non falsifiable, terme « RAG » indéfini) · choisir la vue « RAG » par préférence de l'orchestrateur (aucune source) · unifier la timeline (rejeté par l'utilisateur) · traiter la carte comme un simple graphe hiérarchique sans propositions (confond RAG et DAG).
- **Réfutation**: si les maquettes montrent que la vue « RAG » n'ajoute aucune information à la liste hiérarchique, elle est retirée de `B-0003` ; si l'API ne permet pas d'envoyer un prompt à une session enfant, le point « piloter » est déclaré impossible avec la surface actuelle et n'est pas simulé.
- **Périmètre**: `docs/DECISIONS.md` · `docs/NEED.md` · `docs/GLOSSARY.md` · `docs/context/webui-subagents-gap.md` · `docs/design/subagents/`
- **Preuve d'acceptation**: `B-0003` avec `AC-n` observables ; note de gap citant `chemin:ligne` pour la route des enfants, la navigation vers une session enfant, le composant de saisie et le flux d'événements par session ; trois maquettes visuelles relues avec leur rationale.
- **Exécution**: agent=`explorer` + `general` (designer) + `specifier` · mission=`subagents-gap` + `subagents-design` + `subagents-need` · état=`rendues` ; design=`76fb8996f`.
- **Résultat**: `B-0003` (`docs/NEED.md:473-691`) : 8 `AC`, 3 questions fermées (`Q1` carte RAG, `Q2` enfant occupé, `Q3` profondeur), 7 termes et `K-7` au lexique ; `docs/context/webui-subagents-gap.md` (225 l., 102 citations, 9 verdicts, 9 capacités manquantes) ; `docs/design/subagents/` (3 maquettes HTML + `proposals.md`, commit `76fb8996f`, recommandation C). Limites : relevé statique sans exécution ; `AC-6` inactif jusqu'à `D-0027` ; aucune capture navigateur.

## D-0027 · 2026-11-22 · Implémenter la gestion des sous-agents (liste, chat, pilote, carte C)

- **Statut**: exécutée
- **Question**: Comment exécuter `B-0003` (`AC-1`…`AC-8`) et que répondre à `Q1`, `Q2`, `Q3` sans dupliquer le fil ni inventer de capacité ?
- **Décision**:
  - **`Q1` = c** — la carte est le **graphe d'orchestration augmenté** (proposition C de `docs/design/subagents/proposals.md`) : DAG parent→enfant, nœud = agent + statut + volume de contexte + sources dominantes **seulement si dérivables** ; clic = chat de l'enfant. A (flux de contexte) est différée en seconde lentille « Evidence » ; B (carte sémantique) est écartée tant qu'aucune similarité serveur n'existe.
  - **`Q3` = b** — tous les descendants de la session courante, construits côté client depuis `GET /session?roots=false` + `parentID` (le client bâtit déjà l'arbre, `domain/agents.ts:68`), pas par appels récursifs à `/children`.
  - **`Q2` = b** — pas de file côté client : si l'enfant sélectionné est `busy`, le compositeur est désactivé avec un message près de la saisie ; le serveur reste l'autorité. Aucun steer simulé.
  - **Navigation** : le chat d'un sous-agent est le **`Thread` principal** monté avec l'identifiant de l'enfant — pas un composant de chat dans le panneau. Fil d'Ariane vers le parent ; le retour ne recharge pas le fil parent et restaure son défilement.
  - **Vue** : la liste et la carte remplacent `AgentsPanel` ; elles s'ouvrent par l'action `Sub-agents` existante, avec bascule **List / Map**, et ne sont pas montées au repos.
  - **Lot** : `SA1` = `AC-1`…`AC-5`, `AC-7`, `AC-8` (liste, navigation, fil, compositeur, statut, densité) ; `SA2` = `AC-6` (carte C). Deux commits distincts, `SA1` d'abord.
- **Critère**: `B-0003` ; C est la seule proposition dont toutes les données sont existantes ou dérivables sans endpoint nouveau (`proposals.md:21-25`, `:94-103`) ; le `Thread` principal est le seul moyen de satisfaire `AC-3`/`AC-4`/`AC-7` sans dupliquer le rendu ; le client possède déjà l'arbre (`subagents-gap:39`, F19).
- **Alternatives écartées**: B (coordonnées d'embedding absentes → signal inventé) · A seule (audit utile, pas la structure) · chat dans le panneau (composant distinct, contredit `AC-3`) · file d'attente côté client (aucune capacité de file établie) · appels récursifs `/children` (N+1 pour un arbre déjà disponible).
- **Réfutation**: si `GET /session?roots=false` ne contient pas les petits-enfants ou si `domain/agents.ts` ne filtre pas par session courante, revenir à `/children` récursif ; si le `Thread` principal ne peut pas changer de session sans perdre le défilement du parent, `AC-2` est déclaré non prouvé et la navigation est revue ; si le serveur refuse l'envoi vers une session enfant, `AC-4` est retiré et déclaré impossible.
- **Périmètre**: `packages/webui/src/**` (thread, app, transport, agents-state, tests) · `docs/web-ui/PROGRESS.md` · `docs/DECISIONS.md`
- **Preuve d'acceptation**: `AC-1`…`AC-8` rejoués par tests nommés ; suite `packages/webui` + typecheck exit 0 ; QA navigateur (liste, clic, retour, envoi à un enfant, bascule carte) avec captures.
- **Exécution**: agent=`executor` · mission=`subagents-SA1-SA2` + `SA2-fix` + `SA1-entrypoint` + `SA3-fix` + `SA4-fix` + `SA4-fix-2` + `SA5-fix` + `SA5-fix-2` · état=`rendues` ; code=`e91589cf2` + `931fa2167` + `13d8e580b` + `72175aad7` + `a89336473` + `a6f3e846a` + `32617d242` + `a3e3daf41` + `750aa5013` + `3875d9d45` ; vérificateur=`accepté` 8/8 ; QA=`AC-2 scroll non observé (fixture)` ; reprise=`—`.
- **Résultat**: 11 commits docs+code, dernier `3875d9d45` ; tests 72/867+1, typecheck 0, deux passes complètes vertes ; vérificateur `accepté` 8/8 `AC` (2026-11-23). QA : liste 2 lignes/40 px, crumb cliqué, enfant froid historique au premier affichage, carte `.map-root` + 2 `<polyline>` en gouttière avec 0 croisement et contraste +24, F-23/F-26, AC-1/3/5/7/8 **PASS** ; scroll navigateur **non observé** (`.thread-body` 691=691) mais test display-aware `321→321` discriminant. Résidus : F-34 sans test dédié, F-36 timers non annulés, F-07/F-08/F-12/F-14–F-18/F-21/F-22, `UI-GRID` absent, `SESSION-BOUNCE` non reproduit.

## D-0028 · 2026-11-22 · Ancrer la carte sur la session racine

- **Statut**: exécutée
- **Question**: Comment corriger les arêtes de la carte C qui partent d'une zone vide (pas de nœud parent) et restent à 6 % d'opacité, sans violer « un nœud par sous-agent » (`B-0003` AC-6) ?
- **Décision**: Ajouter un **ancre de racine** distinct (`.map-root`, pas `.map-node`) représentant la session courante (titre, agent, statut), et dessiner une arête de l'ancre vers chaque enfant direct ; conserver `.map-node` = un par sous-agent, donc le compte d'AC-6 est inchangé. Relever le contraste des arêtes avec un jeton de ligne (`--line-2`/`--text-3`) pour qu'elles soient visibles sur le fond, sans devenir un accent. Les arêtes entre sous-agents restent. Le test AC-6 assert `.map-node` = enfants, `.map-root` unique, une arête par couple racine→direct et parent→enfant, aucune arête vers un non-nœud.
- **Critère**: `Q1=c` (DAG) ; AC-6(b) « compte de nœuds = compte d'enfants » — l'ancre est hors `.map-node` ; la QA a mesuré la première arête à `y=0` dans une zone vide et un contraste de +7/+13 niveaux seulement.
- **Alternatives écartées**: filtrer les arêtes racine (forêt sans entrée, moins fidèle au DAG) · ajouter la racine comme `.map-node` (casserait AC-6(b)) · réécrire AC-6 pour des arêtes discrètes (contredit la demande de carte).
- **Réfutation**: si l'ancre est comptée comme un sous-agent par un test ou l'écran, AC-6(b) est faux ; si le contraste devient un accent, la règle « un seul accent » est violée ; si la carte devient un tableau, la densité est perdue.
- **Périmètre**: `packages/webui/src/screens/thread/parts/SubagentMap.tsx` · `SubagentNode.tsx` · `thread.css` · `subagents.test.tsx` · `SubagentMap.test.tsx` · `docs/design/subagents/proposals.md` · `docs/DECISIONS.md`
- **Preuve d'acceptation**: tests : `.map-node` = enfants, `.map-root` unique, une arête par couple, contraste par jeton ; QA : capture de la carte avec l'ancre et les liens visibles.
- **Exécution**: agent=`executor` · mission=`SA4-fix` + `SA5-fix` · état=`rendue` ; code=`32617d242` + `a3e3daf41` + `750aa5013`.
- **Résultat**: `.map-root` unique hors `.map-node`, arêtes `<polyline>` en gouttière, `stroke-width: 2` sur `--line-2` ; QA `BA1` : `.map-root` 1, `.map-node` 2 = compteur, 2 polylines, 0 croisement, contraste descente +24 ; vérificateur `AC-6` accepté. Résidu : `EDGES-SHARED-EXIT-RUN` (segment de sortie commun, low) ; petit-enfant non observé en QA.

## D-0029 · 2026-11-23 · Refermer les résidus prouvés, classer les non définis

- **Statut**: exécutée
- **Question**: Que reste-t-il à corriger sur les écrans sous-agents après l'acceptation des huit `AC` de `B-0003`, et que faire des résidus cités dans `D-0027`/`D-0028` dont aucun fichier ne porte la définition ?
- **Décision**:
  - **Classement** : `F-07`, `F-08`, `F-12`, `F-14`…`F-18`, `F-21`, `F-22`, `F-34`, `F-36`, `SESSION-BOUNCE` sont **non actionnables** — zéro définition au dépôt (`docs/context/subagents-residuals-state.md`, Q4/Q5). Ils sortent de la liste des résidus et ne seront ni corrigés ni re-cités sans un fait `chemin:ligne`. `SESSION-BOUNCE` reste une observation QA non reproduite, pas un correctif.
  - **Trois résidus prouvés au HEAD sont corrigés** :
    - **R1 — handles** : `ThreadBody.tsx:132` programme un `setTimeout` récursif sans poignée et `TurnWindow.tsx:186` une frame sans poignée ; les deux doivent être annulés au démontage/au masquage, comme les sept autres du périmètre déjà corrects.
    - **R2 — `EDGES-SHARED-EXIT-RUN`** : toutes les arêtes partagent le même segment vertical de gouttière (`SubagentMap.tsx:67`, `:78`, `:79`) ; deux arêtes distinctes ne doivent plus se superposer sur un intervalle vertical.
    - **R3 — profondeur 2** : la liste et la carte traitent un petit-enfant (`domain/subagents.ts:34-37`, `:127`) mais aucun test n'exerce `depth: 2` ; un test nommé le prouve (indentation, nœud, arête du parent réel).
  - **Non traités, déclarés** : `AC-2` en navigateur (limite de méthode QA, pas un défaut) ; `UI-GRID` absent (`NEED.md:656` le sort du périmètre) ; captures QA non suivies (hors lot).
- **Critère**: un résidu sans définition est une opinion, pas un travail ; à l'inverse les trois restants sont établis par `chemin:ligne` au HEAD et falsifiables par test. Réversible, borné à `packages/webui/src/screens/thread/**`, aucun endpoint, aucune capacité nouvelle.
- **Alternatives écartées**: corriger les douze identifiants non définis (cible inventée, aucun test possible) · fermer sans rien corriger (deux handles survivent au démontage, un segment partagé reste visible) · traiter `AC-2` navigateur ici (le lot ne peut pas produire une capture) · élargir à `UI-GRID` (document absent, hors `B-0003`).
- **Réfutation**: si le test R2 ne distingue pas l'ancien routage du nouveau (pas de rouge avant), R2 est abandonné et le segment partagé redevient un résidu déclaré ; si l'annulation des handles casse la restauration du défilement ou le collage des tours (`AC-2`), R1 est retiré et les handles restent gardés par `disposed` ; si un identifiant classé non défini reçoit une définition citée, il est rouvert explicitement par une décision qui le nomme.
- **Périmètre**: `packages/webui/src/screens/thread/parts/ThreadBody.tsx` · `parts/TurnWindow.tsx` · `parts/SubagentMap.tsx` · `parts/SubagentMap.test.tsx` · `subagents.test.tsx` · `thread-ui.test.tsx` (si R1 l'exige) · `docs/context/subagents-residuals-state.md` · `docs/web-ui/PROGRESS.md` · `docs/DECISIONS.md`
- **Preuve d'acceptation**: `AC-R1` test à faux timers : démontage en cours d'écriture puis avance de l'horloge ⇒ 0 écriture supplémentaire et 0 callback de frame ; `AC-R2` test géométrique : aucune paire de segments verticaux colinéaires ne se recouvre entre deux arêtes, A/B rouge avant / vert après ; `AC-R3` test nommé : `data-depth="2"` en liste, `.map-node` à `--sub-depth: 2` et arête depuis le parent réel en carte ; `bun run test` et `bun run typecheck` du paquet `packages/webui` = exit 0 ; note de résidus et ligne `PROGRESS.md` commitées.
- **Exécution**: agent=`executor` · mission=`subagents-residuals` + `subagents-residuals-2` · état=`rendues` ; code=`5d195731e` + `4be02b5c1` + `927b7de1f` ; vérificateur=`accepté` 3/3 ; reprise=`—`.
- **Résultat**: Trois résidus prouvés fermés, douze identifiants classés non actionnables. `R1` : `ThreadBody` annule la restitution différée au masquage, au démontage et au remplacement de transition ; `TurnWindow` annule sa frame de mesure ; test à contrôles positifs (`thread-ui.test.tsx:935-963`), quatre variantes rouges sans annulation. `R2` : une voie verticale par arête (`SubagentMap.tsx:77-82`) ; A/B rouge `root→a / root→b partagent x=8`, vert après ; test comparant toutes les paires de segments verticaux. `R3` : test nommé à profondeur 2 (`subagents.test.tsx:1005-1057`) — liste `0/1/2`, `.map-node` à `--sub-depth: 2`, arête `D1→D2` sans `ROOT→D2`. Preuve : `bun run test` 72 fichiers / 870 passés / 1 todo (871), `bun run typecheck` 0, `bun run build` 0 (249 modules) ; note `docs/context/subagents-residuals-state.md` commitée (`927b7de1f`) ; aucun test `AC-2` modifié. Résidus déclarés : `EDGES-CROSS-COLLINEAR-HORIZONTAL` (segments horizontaux vers un même parent, hors du critère vertical), `D29-R2-DEGENERATE-LANE` (si la boîte la plus à gauche tombe à ≤ 4 px, le pas de voie vaut 0), nom du test `R1` périmé dans `PROGRESS.md`, `ThreadBody.tsx` à 249/250 lignes, aucune capture navigateur.

## D-0030 · 2026-11-23 · Rétablir l'extension réelle du fil

- **Statut**: exécutée
- **Question**: Pourquoi le fil reste-t-il à `706,562 px` quelle que soit la largeur de fenêtre, alors que la poignée d'élargissement calcule et persiste une largeur supérieure ?
- **Décision**: Corriger le **transport de la valeur** de largeur vers le DOM, pas le réglage ni ses bornes.
  - **Cause retenue** : `Thread.tsx:123` fusionne `threadWidth.style()` — qui rend une **chaîne** CSS (`--thread-copy: 906px`, `width.ts:67`) — via `Object.assign({}, <chaîne>, { "--agents-width": … })` ; l'objet obtenu porte les caractères en clés `"0"`, `"1"`, … et **aucune** clé `--thread-copy`. `.thread-stage` retombe donc sur `:root { --thread-copy: 80ch }` (`thread.css:13`). La poignée (`ThreadGrip`, `width.ts:89-96`) et `room()` (`.thread.clientWidth`, 928→1568 px) fonctionnent : seule la valeur peinte manque.
  - **Correctif** : `width.ts` expose un **objet** de style (`{ "--thread-copy": … }`) au lieu d'une chaîne ; `Thread.tsx` le fusionne par spread avec `--agents-width`. Le repli `80ch` reste le défaut quand aucune largeur n'est réglée (lecture ~80 ch, `proposals.md`).
  - **Défaut adjacent du même réglage** : au glissement, `startWidth = Math.round(rect.width)` mesure le corps **racine** (`width.ts:89`) ; quand il est masqué (`display: none`, vue enfant ou `Logs`), la mesure vaut 0 et `commit(0 + 2·delta)` tombe au plancher 320 px. La mesure doit venir d'un élément visible de la scène.
- **Critère**: la poignée écrit une largeur > 706,6 px et `room()` l'autorise (vérifié par calcul) ; le seul maillon rompu est la conversion chaîne→objet de `style()`, démontrée par contraste avec `--agents-width`, clé littérale qui, elle, s'applique. Réversible, borné au réglage de largeur, aucun changement du défaut de lecture.
- **Alternatives écartées**: supprimer le plafond `80ch` et faire remplir la fenêtre par défaut (change la largeur de lecture décidée, ne répare pas la poignée, ne restaure pas les largeurs persistées) · réécrire le réglage en attribut `data-width` (même effet, plus de surface) · corriger `room()` ou le clamp (réfuté : 928/1568 disponibles, aucun refus de valeur).
- **Réfutation**: si, après correction, la largeur peinte ne suit toujours pas la valeur de `width()` (par exemple plafonnée par `max-width: 100%` du parent), la cause n'est pas le transport et D-0030 est remplacée ; si une valeur persistée sous `webui:thread-width` ne s'applique pas au montage, le correctif est incomplet ; si le test ne distingue pas chaîne et objet, la preuve est insuffisante.
- **Périmètre**: `packages/webui/src/screens/thread/width.ts` · `packages/webui/src/screens/thread/Thread.tsx` · `packages/webui/src/screens/thread/parts/ThreadGrip.tsx` (si la mesure du glissement l'exige) · `packages/webui/src/screens/thread/thread-ui.test.tsx` (ou test dédié `width.test.ts`) · `docs/context/thread-layout-constraints.md` (commit) · `docs/web-ui/PROGRESS.md` · `docs/DECISIONS.md`
- **Preuve d'acceptation**: `AC-1` test nommé : le style inline de `.thread` contient `--thread-copy: <n>px` quand une largeur est réglée (et aucune clé numérique) ; rouge avant, vert après. `AC-2` un glissement simulé (pointerdown/move/up) sur `ThreadGrip` avec `room()` = 928 px porte la largeur peinte de `.thread-stage` au-delà de 706,6 px et persiste la valeur. `AC-3` sans réglage (ou double-clic), repli `80ch`, aucune propriété inline. `AC-4` glissement alors que le corps racine est masqué : la largeur de départ n'est pas 0 et le résultat n'est pas 320 px. `bun run test` + `bun run typecheck` + `bun run build` du paquet = exit 0 ; mesure navigateur : à 1920 px, largeur peinte = valeur réglée (et non 706,6).
- **Exécution**: agent=`executor` · mission=`thread-width-transport` · état=`rendue` ; code=`5c072f083` + `0e20e971b` ; vérificateur=`accepté` 4/4 au code, clause peinte close par QA ; QA=mesurée ; reprise=`—`.
- **Résultat**: `width.ts` rend un objet (`{}` au défaut, `{ "--thread-copy": "<n>px" }` sinon), `Thread.tsx:124` le fusionne par spread ; la mesure du glissement part de `.thread-stage` visible avec repli `room()`. Mesure navigateur (QA, 2026-11-23) : défaut `706,56 px` sans propriété inline ; glissement +100 px → inline `--thread-copy: 907px`, largeur peinte `.thread-stage` = `.thread-body` = **907 px** (gain 200,44 px = delta ×2, arrondi `clientWidth` 707) ; valeur conservée à `innerWidth 1896` (fenêtre 1920) ; double-clic → aucune propriété inline, `706,56 px`, `localStorage` vidé ; glissement en vue Logs (corps racine `0 × 0`) → `907 px`, pas 320 ; captures `09a`→`09g` (paire probante `09b` 706,56 vs `09g` 907). Preuve : `bun run test` 73 fichiers / 874 passés / 1 todo (875), `typecheck` 0, `build` 0 (249 modules), 4 tests nommés dans `width.test.ts:150/167/187/214` ; vérificateur : `AC-1`/`AC-3`/`AC-4` acceptés, `AC-2` accepté au transport mais non discriminant du calcul de glissement. Résidus déclarés : `F-QA-02` arêtes de carte dans un couloir de 4 px (non re-mesuré), `F-QA-07` poignet droit sans classe `thread-resize-right`, branche de repli `stage > 0 ? stage : room()` non couverte, `thread-ui.test.tsx` à 2399 lignes (préexistant), panneau sous-agents fixe 560 px, captures non suivies, `Thread.tsx` 249/250.

## D-0031 · 2026-11-23 · Identité de rangée : icône, nom coloré, libellé blanc

- **Statut**: exécutée
- **Question**: Comment rendre chaque rangée de la liste des sous-agents conforme à « la gauche parle » — icône en tête, nom d'agent dans sa couleur de configuration, libellé de session en blanc simple — sans violer les règles de couleur du paquet ?
- **Décision**:
  - **Ordre de rangée** : icône (emplacement de tête) → nom d'agent (teinté) → libellé de session (blanc, tronqué, poids normal) → pastille d'état + libellé de statut, déplacés en fin de rangée. La rangée commence donc par l'icône, et l'état reste lisible à droite avec son mot.
  - **Icône** : fonction `agentIcon(agent): IconName` déclarée dans `domain/subagents.ts`, table mot-clé → nom pris **dans l'union `IconName` existante** (`ui/icons.tsx:67`), repli `"bot"` pour un agent inconnu. Aucune icône nouvelle n'est dessinée. État `busy` : `GlyphSpinner` **remplace** l'icône dans le même emplacement (`AGENTS.md:79-80`), il ne s'ajoute pas.
  - **Couleur** : `color` d'agent est déjà servi (`GET /agent`, `agent/agent.ts:41`) et déjà rejeté par le client (`transport/agents.ts:34-43`). Il est conservé par `AgentSummary`/`narrow()`, joint au nom d'agent dans l'état des sous-agents, puis posé en **variable inline** `--agent-hue` sur la rangée : `.agent-name { color: var(--agent-hue, var(--text-2)); }`. Aucune couleur littérale dans la feuille, aucun `--fam-*` sur du texte ⇒ `styles.contract.test.ts:119-124` reste vert. `color` absent ou non résolu ⇒ nom en `--text-2`, aucune variable posée (le repli est un jeton, pas une couleur inventée).
  - **Libellé de session** : `.agent-task` passe de `--text-2` à `--text-1`, `font-weight` normal, aucune teinte, troncature conservée.
  - **Règle** : `packages/webui/AGENTS.md:47-48` reçoit l'exception d'une ligne (le nom d'agent est teinté par sa `color` de configuration via `--agent-hue`) ; sans elle, le code contredit une règle écrite et le test de contrat la refuse.
  - **Portée** : **liste seulement**. La carte garde son identité actuelle (`map-agent` en `--text-1`) : la toucher remettrait en jeu la géométrie des arêtes validée en `D-0028`/`D-0029`. La divergence liste/carte est déclarée comme résidu, pas corrigée ici.
  - **Contraste** : la couleur vient de la configuration, elle n'est pas normalisée. Le seuil 4,5:1 (`CIBLE.md:473`) est **mesuré et rapporté** par le QA ; D-0031 ne le garantit pas pour une teinte arbitraire.
- **Critère**: la règle `AGENTS.md:79` impose une icône de tête et le remplacement par le spinner ; `GET /agent` porte déjà la couleur (aucun endpoint nouveau) ; la variable inline permet une couleur de données sans littéral CSS ni teinte de famille sur du texte ; la liste seule borne le lot et ne rejoue pas la carte.
- **Alternatives écartées**: teinte de famille `--fam-*` sur le nom (refusée par le test de contrat, et ne reflète pas la configuration) · couleur littérale dans `thread.css` (viole « aucune valeur nue » et ne peut pas dépendre de l'agent) · une icône unique pour tous (ne distingue pas les agents, alors que la table coûte une fonction) · étendre la couleur à la carte (géométrie des arêtes à re-mesurer, hors demande) · lire la couleur depuis `Session.Info` (le résumé ne la porte pas, `session.ts:228`).
- **Réfutation**: si `GET /agent` n'est pas disponible sur l'écran thread sans appel supplémentaire, la couleur est déclarée non livrée et le nom reste `--text-2` ; si `--agent-hue` inline fait échouer `styles.contract.test.ts`, la décision est remplacée ; si un agent sans `color` produit une variable ou une couleur non neutre, le repli est faux ; si la mesure de contraste d'une teinte réelle passe sous 4,5:1, une décision suivante applique une normalisation — D-0031 ne l'a pas promis ; si la rangée dépasse 2 × `line-height` (`B-0003` AC-8), l'icône est réduite ou retirée du lot.
- **Périmètre**: `packages/webui/src/transport/agents.ts` · `packages/webui/src/domain/subagents.ts` · `packages/webui/src/screens/thread/parts/SubagentRow.tsx` · `packages/webui/src/screens/thread/agents-state.ts` (si le join y vit) · `packages/webui/src/screens/thread/thread.css` · `packages/webui/src/screens/thread/subagents.test.tsx` ou `subagent-row.test.tsx` (créer) · `docs/context/subagent-row-identity.md` (commit) · `docs/web-ui/PROGRESS.md` · `docs/DECISIONS.md`
- **Preuve d'acceptation**:
  - `AC-1` chaque `.agent-row` de la liste commence par une icône (`svg.ui-icon`) ; le nombre d'icônes de tête égale le nombre de rangées ; rouge avant.
  - `AC-2` la couleur traverse : `AgentSummary.color` conservé par `narrow()` ; avec `GET /agent` renvoyant `color: "#ff5733"` pour `build`, la rangée porte l'inline `--agent-hue: #ff5733` et `.agent-name` résout `var(--agent-hue…)`.
  - `AC-3` le libellé de session est en `--text-1`, poids normal, sans teinte ni variable.
  - `AC-4` `color` absent ⇒ aucune variable inline et nom en `--text-2` (aucune couleur inventée).
  - `AC-5` agent inconnu ⇒ icône de repli `bot`, aucune rangée sans icône.
  - `AC-6` `busy` ⇒ le spinner occupe l'emplacement de l'icône (un seul enfant), l'icône n'est pas affichée en plus.
  - `AC-7` `bun run test`, `bun run typecheck`, `bun run build` du paquet = exit 0 ; `styles.contract.test.ts` et `structure.test.ts` verts.
  - `AC-8` QA navigateur : capture de la liste avec au moins deux agents aux couleurs distinctes ; hauteur de rangée ≤ 2 × `line-height` ; contraste du nom sur le fond mesuré et rapporté ; carte inchangée (`.map-node` au même compte).
- **Exécution**: agent=`executor` · mission=`subagent-row-identity` · état=`rendue` ; code=`33568d5d5` + `71531d1d6` ; vérificateur=`AC-1`…`AC-6` acceptés, `AC-7`/`AC-8` d'abord non prouvés ; QA=mesurée (10 captures `10a`→`10d`) ; reprise=`—`.
- **Résultat**: Rangée = icône de tête (`agent-head`, `data-icon`) → nom teinté → libellé → pastille → statut. `agentIcon` (table bornée à `IconName` : `search`, `square-terminal`, `shield`, `workflow`, `file-text`, repli `bot`), `agentHue` (porte `/^#[0-9a-fA-F]{6}$/`), `AgentSummary.color` conservé par `narrow()`, `listAgentColors` lu une fois par vie de module. CSS : `.agent-name { color: var(--agent-hue, var(--text-2)) }`, `--agent-hue: var(--text-2)` sur `.agent-row`, `.agent-task` en `--text-1`/poids normal, aucune teinte de famille sur du texte. Tests : 9 nommés (`subagent-row.test.tsx:147/168/183/198/217/234/251/275/285`) ; suite 74 fichiers / 883 passés / 1 todo (884) ; `tsc --noEmit` 0 ; `bun run build` 0 (rapporté par l'exécutant, non relayé). QA navigateur : **11/11** rangées avec `data-icon`, `--agent-hue` inline égale à la couleur calculée du nom, libellé à `rgb(249,250,251)` (18,2:1), hauteur **40 px** uniforme, contraste du nom **minimum 5,05:1** (`#ef4444`), repli `--text-2` 8,91:1 ; carte inchangée (11 `.map-node`, aucun `svg`, aucune teinte). Résidus déclarés : `/agent` lu **deux fois** par montage de `Thread` (`Thread.tsx:101` + `agents-state.ts` `requestAgentColors`, 1 171 386 o chacune, ~2,34 Mo), `qa` et `verifier` partagent l'icône `shield` (teinte distincte), spinner d'état non observé en direct (aucun agent `busy`, source seule), repli sans couleur non exercé sur rangée réelle, arêtes de carte toujours non re-mesurées (`F-QA-02`), panneau sous-agents fixe 560 px, captures non suivies, carte volontairement non alignée sur la liste (divergence d'identité assumée).
