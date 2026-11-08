/**
 * Copier dans le presse-papiers, avec un repli qui fonctionne partout.
 *
 * `navigator.clipboard` n'existe qu'en **contexte sécurisé** (`https://` ou `localhost`). Sur une
 * origine en `http://` — cas courant d'un serveur de développement ouvert par IP — il est absent, et
 * un `navigator.clipboard.writeText(...)` non gardé échoue en silence : le bouton ne fait rien, sans
 * message. Le repli par `textarea` + `document.execCommand("copy")` garde la fonction.
 *
 * Ce fichier existe pour que cette logique ne soit pas recopiée dans chaque écran qui copie quelque
 * chose (un chemin de projet, un lien de session, un bloc de code).
 *
 * Il vit dans `ui/` et non dans `transport/` : rien ici ne parle au serveur, tout est du DOM. Un
 * `ui/` qui importerait `transport/` remonterait la flèche des dépendances pour une primitive de
 * navigateur (déplacé le 2026-11-08).
 */

export class ClipboardError extends Error {
  constructor(readonly why: string) {
    super(why)
    this.name = "ClipboardError"
  }
}

/** Copie `value`. Rejette avec une raison lisible en cas d'échec. */
export async function copyText(value: string): Promise<void> {
  if (!value) throw new ClipboardError("Nothing to copy")

  // `navigator.clipboard` est absent hors contexte sécurisé ; le type le déclare pourtant toujours
  // présent, d'où le test de type plutôt qu'un `?.` que le compilateur juge inutile.
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard
  if (clipboard && typeof clipboard.writeText === "function") {
    try {
      await clipboard.writeText(value)
      return
    } catch {
      // Permission refusée ou document non focalisé : on tente le repli plutôt que d'échouer.
    }
  }

  const area = document.createElement("textarea")
  area.value = value
  area.setAttribute("readonly", "")
  // Hors flux et invisible, mais **pas** `display: none` : un élément non rendu ne peut pas être
  // sélectionné, donc la copie échouerait.
  area.style.position = "fixed"
  area.style.top = "-1000px"
  area.style.opacity = "0"
  document.body.appendChild(area)

  try {
    area.select()
    const ok = document.execCommand("copy")
    if (!ok) throw new ClipboardError("The browser refused the copy")
  } finally {
    area.remove()
  }
}
