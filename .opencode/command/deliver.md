---
description: Livrer le besoin ci-dessous par l'orchestrateur (besoin → décision persistée → délégation → preuve → commit)
agent: orchestrator
---

Applique le workflow obligatoire au besoin ci-dessous, dans ce workspace.

Protocole : `~/.config/opencodev2/agents/orchestrator.md` (workflow en 8 étapes) et sa skill
préchargée `orchestrator`. Lis d'abord `docs/NEED.md`, `docs/DECISIONS.md`, `docs/GLOSSARY.md` et
`docs/EXPERTS.md` ; lève l'ambiguïté par `specifier` si un mot n'est pas décidable, récolte les
faits par `explorer`, écris la décision `D-NNNN` **avant** de déléguer, puis vérifie la preuve
(commande + exit code) avant de clore sur trois lignes.

Rappel : les règles de fond restent `AGENTS.md` (global + workspace) — le workflow n'en fixe que
l'ordre d'exécution et ce qui se délègue.

Besoin : $ARGUMENTS
