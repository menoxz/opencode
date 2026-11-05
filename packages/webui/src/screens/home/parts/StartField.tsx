import { createEffect, onMount } from "solid-js"
import { render } from "solid-js/web"
import { serializeField, splitField, type FieldNode } from "../../../domain/field"
import { fileTone } from "../../../domain/glyph"
import { Icon } from "../../../ui/icons"
import { fileIconName } from "../../../ui/file-icon"
import type { Attachment } from "../../../domain/attachments"

/** Ce que la barre et le compositeur peuvent demander au champ, sans connaître son DOM. */
export type StartFieldApi = {
  focus: () => void
  clear: () => void
  /** Insère les pièces jointes **à la position du curseur**, en pastilles non éditables. */
  insert: (files: readonly Attachment[]) => void
  caretToEnd: () => void
}

/**
 * `StartField` — le champ de saisie, en **document minimal** plutôt qu'en `textarea`.
 *
 * Un `<textarea>` n'affiche que du texte : la pastille de pièce jointe y redevenait `[[photo.png]]`
 * dès qu'on tapait dedans (constaté le 2026-11-04). Le champ est donc un `contenteditable` dont les
 * pièces jointes sont des nœuds `contenteditable="false"` : la pastille garde son rendu **pendant la
 * frappe**, se déplace avec le texte et disparaît si on l'efface.
 *
 * Trois précautions, chacune payée par un défaut réel :
 *  - **Jamais `innerHTML`.** Les nœuds sont créés un par un ; un nom de fichier ne peut donc pas
 *    devenir du balisage.
 *  - **Pas de re-rendu pendant la frappe.** Le DOM est la source tant qu'on écrit ; on ne redessine que
 *    si le texte attendu diffère de ce que le DOM contient (envoi, complétion `@`/`/`, dictée). Sinon
 *    le curseur sauterait à chaque caractère.
 *  - **Les pastilles ne s'ouvrent pas à l'édition.** `contenteditable="false"` les rend atomiques : une
 *    touche les sélectionne en entier et les supprime d'un coup, sans laisser de crochets orphelins.
 */
export function StartField(props: {
  text: string
  placeholder: string
  attachments?: readonly Attachment[]
  onText: (text: string) => void
  onCursor: (offset: number) => void
  onSubmit: () => void
  onReady?: (api: StartFieldApi) => void
}) {
  let el: HTMLDivElement | undefined

  /** Dessine le texte attendu : texte libre et pastilles, dans l'ordre. */
  const render = (text: string) => {
    if (!el) return
    const attachments = props.attachments ?? []
    const fragment = document.createDocumentFragment()
    for (const node of splitField(text)) {
      if (node.kind === "text") {
        fragment.append(document.createTextNode(node.text))
        continue
      }
      fragment.append(chipFor(node.name, attachments.find((entry) => entry.name === node.name)))
    }
    el.replaceChildren(fragment)
  }

  const api: StartFieldApi = {
    focus: () => el?.focus(),
    clear: () => {
      el?.replaceChildren()
      props.onText("")
      props.onCursor(0)
    },
    insert: (files) => {
      if (!el || files.length === 0) return
      el.focus()
      const range = selection(el)
      const before = range?.collapsed ? range.cloneRange() : null
      const needsSpace = el.textContent !== "" && !/\s$/.test(prefixText(el))
      if (needsSpace) el.append(document.createTextNode(" "))
      for (const file of files) {
        const chip = chipFor(file.name, file)
        el.append(chip)
        el.append(document.createTextNode(" "))
      }
      if (before) {
        const after = document.createRange()
        after.selectNodeContents(el)
        after.collapse(false)
        applyRange(after)
      }
      props.onText(serializeField(readNodes(el)))
      props.onCursor(serializeField(readNodes(el)).length)
    },
    caretToEnd: () => {
      if (!el) return
      el.focus()
      const range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
      applyRange(range)
    },
  }

  onMount(() => {
    render(props.text)
    props.onReady?.(api)
  })

  /** Le texte attendu vient d'ailleurs (envoi, complétion, dictée) : on redessine, sinon on laisse le DOM. */
  createEffect(() => {
    const next = props.text
    if (!el) return
    if (serializeField(readNodes(el)) === next) return
    render(next)
  })

  return (
    <div
      ref={el}
      class="start-input"
      contentEditable={true}
      role="textbox"
      aria-label="Message"
      aria-multiline="true"
      data-placeholder={props.placeholder}
      onInput={() => {
        if (!el) return
        const nodes = readNodes(el)
        props.onText(serializeField(nodes))
        props.onCursor(cursorOffset(el, nodes))
      }}
      onKeyUp={() => {
        if (!el) return
        props.onCursor(cursorOffset(el, readNodes(el)))
      }}
      onMouseUp={() => {
        if (!el) return
        props.onCursor(cursorOffset(el, readNodes(el)))
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault()
          props.onSubmit()
        }
      }}
      onPaste={(event) => {
        // Coller du texte brut : sans ça, un fragment HTML entrerait tel quel dans le champ.
        event.preventDefault()
        const plain = event.clipboardData?.getData("text/plain") ?? ""
        if (plain.length === 0) return
        document.execCommand("insertText", false, plain)
      }}
    />
  )
}

/** Une pastille : bordure, fond, icône de nature à gauche, puis le nom. Jamais de HTML interprété. */
function chipFor(name: string, _attachment?: Attachment): HTMLElement {
  const chip = document.createElement("span")
  chip.className = "start-attach"
  chip.dataset.attach = name
  chip.dataset.tone = fileTone(name)
  chip.setAttribute("contenteditable", "false")
  const glyph = document.createElement("span")
  glyph.className = "start-attach-glyph"
  // L'icône vient du jeu partagé (`ui/file-icon.ts`) : la même nature porte le même tracé ici et dans
  // les listes du panneau `@` (demande du 2026-11-04).
  // Monté par `render` et non appelé comme une fonction : `Icon` s'appuie sur `Dynamic`, et un appel
  // hors racine réactive rend une fonction — la pastille affichait alors `function () { [native code] }`
  // à la place du dessin (mesuré le 2026-11-04).
  render(() => <Icon name={fileIconName(fileTone(name))} />, glyph)
  chip.append(glyph)
  const label = document.createElement("span")
  label.className = "start-attach-name"
  label.textContent = name
  chip.append(label)
  return chip
}

/** Lit le DOM et rend les nœuds du modèle — l'inverse de `render`, sans passer par une chaîne. */
function readNodes(root: HTMLElement): FieldNode[] {
  const nodes: FieldNode[] = []
  const push = (text: string) => {
    if (text.length === 0) return
    const last = nodes[nodes.length - 1]
    if (last && last.kind === "text") nodes[nodes.length - 1] = { kind: "text", text: last.text + text }
    else nodes.push({ kind: "text", text })
  }
  const walk = (parent: Node) => {
    parent.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        push(child.textContent ?? "")
        return
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return
      const element = child as HTMLElement
      const attach = element.dataset.attach
      if (attach) {
        nodes.push({ kind: "attach", name: attach })
        return
      }
      if (element.tagName === "BR") {
        push("\n")
        return
      }
      // Le navigateur enveloppe parfois une ligne dans un `div` (collage, retour à la ligne natif).
      const block = element.tagName === "DIV" || element.tagName === "P"
      if (block && nodes.length > 0) push("\n")
      walk(element)
    })
  }
  walk(root)
  return nodes
}

/** Le texte sérialisé qui précède le curseur, pour les déclencheurs `@` et `/`. */
function prefixText(root: HTMLElement): string {
  return serializeField(readNodes(root))
}

/** Position du curseur exprimée dans le texte sérialisé. */
function cursorOffset(root: HTMLElement, nodes: readonly FieldNode[]): number {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return serializeField(nodes).length
  const range = selection.getRangeAt(0)
  if (!root.contains(range.startContainer)) return serializeField(nodes).length
  const before = document.createRange()
  before.selectNodeContents(root)
  before.setEnd(range.startContainer, range.startOffset)
  const holder = document.createElement("div")
  holder.append(before.cloneContents())
  return serializeField(readNodes(holder)).length
}

function selection(root: HTMLElement): Range | null {
  const current = window.getSelection()
  if (!current || current.rangeCount === 0) return null
  const range = current.getRangeAt(0)
  return root.contains(range.startContainer) ? range : null
}

function applyRange(range: Range) {
  const current = window.getSelection()
  if (!current) return
  current.removeAllRanges()
  current.addRange(range)
}
