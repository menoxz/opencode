import type { ChatStatus } from "../../domain/stream"
import type { StepView, ThreadTurn } from "../../domain/thread"

/**
 * La vivacité **bornée** d'un fil (ADR-017 §H L7, `AC-2`, `AC-5`, `AC-7`).
 *
 * Trois règles, et chacune corrige un défaut mesurable :
 *
 *  - **un indicateur d'en-tête par session** (`activeLive`). L'en-tête ne dit l'activité qu'une fois : une
 *    étape d'outil et un raisonnement en cours ne produisent pas deux libellés d'état. Ce choix ne
 *    gouverne **plus** l'animation des lignes : depuis `D-0009` M3, chaque pas `running`/`pending` porte
 *    son propre indicateur, parce que deux outils simultanés sont deux travaux distincts. `activeLive`
 *    reste la réponse à « quelle activité nommer en tête ? », pas à « quelle ligne anime ? ».
 *  - **aucune animation quand la session est au repos** (`isLive`). `idle` est la seule lecture qui
 *    autorise le silence complet, y compris si une partie est restée `running` côté serveur : un état
 *    incohérent ne doit pas produire une animation qui ne veut rien dire.
 *  - **une durée seulement quand elle existe** (`stepDuration`). `formatDuration(elapsed() ?? 0)`
 *    affichait `0s` pour une étape sans borne ni début : zéro est une mesure, « on ne sait pas » n'en
 *    est pas une. Une étape réellement bornée à zéro garde son `0s`.
 *
 * Le module est **pur** : il ne lit ni horloge, ni DOM — l'heure arrive en argument. C'est ce qui rend
 * les trois règles testables sans monter un écran, et ce qui empêche une seconde horloge de naître dans
 * une partie.
 */

/** L'activité unique d'une session : sa famille et l'identifiant de la partie qui la porte. */
export type LiveIndicator = { kind: "step" | "reasoning"; id: string }

/** La session travaille-t-elle ? `retry` travaille : le serveur reprend un tour. */
export function isLive(status: ChatStatus | undefined): boolean {
  return status === "busy" || status === "retry"
}

/**
 * L'indicateur **unique** d'une session, ou rien.
 *
 * Ordre de choix, et il n'est pas arbitraire : un outil en cours est le fait le plus précis qu'on ait
 * (« il exécute ceci »), un raisonnement en cours est plus vague (« il réfléchit »). Quand les deux
 * existent — le modèle réfléchit puis appelle un outil, et le bloc de raisonnement reste ouvert pendant
 * l'appel — c'est l'outil qu'on montre.
 *
 * « Dernier » se lit dans l'ordre du serveur : un tour plus récent décrit mieux l'instant qu'un tour
 * ancien resté ouvert par un flux interrompu. Une partie sans identifiant est ignorée : elle n'est pas
 * rattachable, donc pas sélectionnable sans risquer un second indicateur.
 */
export function activeLive(
  turns: readonly ThreadTurn[],
  status: ChatStatus | undefined,
): LiveIndicator | undefined {
  if (!isLive(status)) return undefined
  let step: LiveIndicator | undefined
  let reasoning: LiveIndicator | undefined
  for (const turn of turns) {
    for (const entry of turn.entries) {
      if (entry.kind === "step") {
        const state = entry.step.state
        if ((state === "running" || state === "pending") && entry.step.id) {
          step = { kind: "step", id: entry.step.id }
        }
      } else if (entry.kind === "reasoning" && entry.block.streaming && entry.block.id) {
        reasoning = { kind: "reasoning", id: entry.block.id }
      }
    }
  }
  return step ?? reasoning
}

/**
 * La clé comparable d'un indicateur — ce que la chaîne de rendu transporte d'un seul tenant.
 *
 * `""` est une valeur **définie** : elle dit « la session ne montre aucun indicateur ». C'est la
 * distinction dont les lignes ont besoin (voir `StepLine.liveId`), et c'est pourquoi elle n'est pas
 * confondue avec `undefined`, qui veut dire « cette ligne n'appartient à aucune session ».
 */
export function liveKey(live: LiveIndicator): string {
  return `${live.kind}:${live.id}`
}

/**
 * La durée affichable d'une étape, ou `undefined` — c'est-à-dire **rien à afficher**.
 *
 * L'ordre des sources est celui de la fraîcheur : des bornes réelles (`startedAt`/`endedAt`) d'abord ;
 * pour une étape **en cours**, l'heure reçue du parent ensuite — elle avance à la seconde, alors que
 * `elapsedMs` est figé au moment de la projection, si bien que le lire laisserait le compteur immobile
 * entre deux événements du serveur ; `elapsedMs` enfin, qui est la mesure de la projection (cas d'une
 * étape `pending`, qu'aucune horloge locale ne peut dater).
 *
 * La dernière règle est celle qui manquait : **zéro sans borne de fin n'est pas une durée**, c'est une
 * absence. Une étape bornée à zéro (`startedAt === endedAt`) affiche bien `0s`.
 */
export function stepDuration(step: StepView, now?: number): number | undefined {
  const { startedAt, endedAt } = step
  let measured: number | undefined
  if (startedAt !== undefined && endedAt !== undefined) {
    measured = Math.max(0, endedAt - startedAt)
  } else if (step.state === "running" && startedAt !== undefined && now !== undefined) {
    measured = Math.max(0, now - startedAt)
  } else {
    measured = step.elapsedMs
  }
  if (measured === undefined) return undefined
  return measured === 0 && endedAt === undefined ? undefined : measured
}
