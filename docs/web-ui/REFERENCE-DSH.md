# Référence visuelle : DeepSeek Harness Desktop — relevé mesuré

Décision du 2026-11-03 : la référence de la webui est **DSH**, pas Linear. Ce document ne décrit
pas une intention : il relève les valeurs réelles du système embarqué dans l'application installée,
puis mesure l'écart avec `packages/webui`.

## Provenance — comment ces chiffres ont été obtenus

L'application est Electron et n'expose pas de port de débogage (`C:\Users\jeanl\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe`, un seul port en écoute, 65440, qui rend **401**). Son interface est donc dans l'archive :

`…\DeepSeek Harness\resources\app.asar` — 182 766 714 octets, **16 651 fichiers**.

Extraction directe de l'en-tête asar (offset 8 + taille du pickle, JSON en offset 16), sans outil
tiers. Onze feuilles CSS, dont trois qui portent le système :

| Fichier dans l'archive | Taille | Rôle |
|---|---|---|
| `dsh/node_modules/@deepseek-ai/dsh-experimental-inspector/lib/devtools/design_system_tokens.css` | 41 098 o | **420 jetons** : palette de référence + rôles système |
| `…/devtools/application_tokens.css` | 16 981 o | **152 jetons** : rôles applicatifs |
| `dsh/node_modules/@deepseek-ai/dsh-web-frontend/dist/assets/index-BNyAYEM7.css` | 77 471 o | **64 jetons** : le frontend de conversation lui-même |

Copie de travail : `C:\Users\jeanl\AppData\Local\Temp\opencodev2\dsh-css\`.

## Le système DSH, tel qu'il est

### Deux couches de couleur, jamais une seule

DSH ne pose jamais une couleur littérale dans un composant. Il empile :

1. **Palette de référence** — `--ref-palette-neutral10`, `neutral30`, `neutral99`, `primary10`,
   `primary40`, `primary90`, `primary100`, `error10`, `error40`, `error90`, `tertiary*`,
   `neutral-variant*`. Des **familles numérotées** (10 → 99) comme Material 3.
2. **Rôles système** — `--sys-color-on-surface`, `--sys-color-surface`, `--sys-color-surface-variant`,
   `--sys-color-primary`, `--sys-color-on-primary`, `--sys-color-error`, `--sys-color-outline`,
   `--sys-color-tonal-container`, `--sys-color-state-text-highlight`… chaque rôle pointe vers la palette.

Conséquence mesurable : **une seule couleur chromatique est un rôle** (`primary`), plus l'erreur.
Tout le reste est une nuance de neutre. C'est l'inverse exact de la webui, qui affiche cinq teintes
chromatiques en même temps.

### Échelles fermées et nommées

- **Typographie** : `--sys-typescale-headline1..5` = **24 / 20 / 18 / 16 / 14 px**, avec des
  hauteurs de ligne nommées (32 / 24 / 24 / 24 px). Le frontend de conversation, lui, vit sur
  **10 / 11 / 12 / 13 / 14 / 16 px** — six valeurs, un pas de 1 px, aucune valeur hors échelle
  (relevé : 10×1, 11×9, 12×16, 13×8, 14×11, 16×2).
- **Espacement** : `--sys-size-1..26` = 1, 2, 4, 6, 8, 12, 14, 16, 20, 22, 24, 28, 32, 40, 44, 48,
  56, 64, 80, 112, 128, 144, 160, 176, 192, 208 px. **Vingt-six valeurs nommées, aucune improvisée.**
- **Rayons** : le frontend n'utilise que **4 px et 999 px** (pilule). Deux rayons pour toute
  l'interface.
- **Graisses** : nommées (`--ref-typeface-weight-medium`), jamais `font-weight: 600` en dur.
- **Code** : `--source-code-font-size: 11px`, `--monospace-font-size: 10px`, familles nommées.

### Ce que ce relevé corrige dans mon propre critère

J'avais proposé « tout au pas de 8 px ». **DSH ne le fait pas** : sa propre échelle contient 6, 14,
22, 28. Le critère correct n'est donc pas la divisibilité par 8, mais : **toute valeur vient d'une
échelle nommée et fermée**. C'est plus juste, et c'est tenable par un test (aucune valeur littérale
dans un composant). Le critère « pas de 8 » est retiré et remplacé.

## Écart mesuré : webui contre DSH

| Dimension | webui (relevé du 2026-11-03) | DSH | Écart |
|---|---|---|---|
| Tailles de police | 13 / 14 / 12 / **12,6** / 16 / **11,7** | 10 / 11 / 12 / 13 / 14 / 16 | 2 valeurs fractionnaires à éliminer — l'échelle est sinon **déjà la bonne** |
| Rayons | 0 / 8 / 4 / **12** / 50 % | 4 / 999 | 3 rayons de trop |
| Couleurs chromatiques simultanées | 5 (orange, vert, rouge, bleu, gris-bleu) | 1 rôle (`primary`) + erreur | 3 rôles de trop |
| Couches de couleur | valeurs littérales `rgb()` dans les composants | palette → rôles système | **la couche manquante** |
| Espacement | 8 (1526) mais aussi 2 (607) et 4 (309) | échelle nommée de 26 valeurs | pas d'échelle nommée |
| Graisses | littérales | nommées | à nommer |

## Conclusion : la référence est plus proche qu'on ne le croyait

L'écart avec DSH est **plus étroit** que celui avec Linear : la grille typographique de la webui
(13/14/12 px) est déjà celle du frontend DSH, et son rail à 280 px tient l'échelle. Trois travaux
suffisent, dans cet ordre :

1. **Nommer les couleurs** — introduire la couche `--ref-palette-*` puis `--sys-color-*`, remplacer
   les `rgb()` littéraux, ramener cinq chromatiques à `primary` + `error`. Se vérifie en comptant les
   teintes chromatiques distinctes sur la sonde : **objectif 2**.
2. **Fermer l'échelle** — supprimer 12,6 px et 11,7 px, un seul rayon (4 px) plus la pilule, graisses
   nommées. Se vérifie sur le relevé : **objectif 6 tailles / 2 rayons**.
3. **Nommer l'espacement** — une échelle de 26 valeurs comme DSH, plutôt qu'une granularité de 2 px
   subie. Se vérifie sur le relevé : **zéro valeur hors échelle**.

Ces trois travaux sont exactement les défauts F1, F2, F3 de `ETAT-DES-LIEUX.md` — la référence ne
change pas la liste de travail, elle lui donne des valeurs cibles.

## Ce que je n'ai pas relevé

Les feuilles du **frontend de conversation** DSH ne contiennent que 64 jetons : la mise en page
réelle (rail, fil, composeur) y est faite en classes utilitaires, non en jetons. Pour comparer écran
contre écran, il faudra **capturer l'application** — or elle n'expose pas de CDP et son serveur
interne rend 401. La comparaison restera donc au niveau du **système** (couleurs, échelles, rayons),
pas du pixel, tant qu'une capture d'écran de DSH n'est pas ajoutée au dossier.
