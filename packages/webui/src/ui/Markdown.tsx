import { For, Show, type JSX } from "solid-js"
import { markdown, type Block, type Span } from "../domain/markdown"
import { Icon } from "./icons"

/**
 * `Markdown` — rend un texte Markdown **sans jamais interpréter de HTML**.
 *
 * Chaque fragment devient un nœud Solid (`span`, `strong`, `em`, `code`, `a`). Rien ne passe par
 * `innerHTML` : un `<img onerror=…>` tapé dans le champ s'affiche comme du texte, ce qui est la seule
 * façon acceptable de rendre du Markdown saisi par l'utilisateur.
 *
 * Le découpage vit dans `domain/markdown.ts` (pur, testé) ; ici, uniquement la mise en nœuds. Une
 * fonction par nature de fragment, pour que l'ajout d'un cas — un tableau, une case à cocher — se fasse
 * à un seul endroit.
 */
export function Markdown(props: { text: string }) {
  return <div class="md">{render(markdown(props.text))}</div>
}

function render(blocks: Block[]): JSX.Element {
  return <For each={blocks}>{(block) => one(block)}</For>
}

function one(block: Block): JSX.Element {
  switch (block.kind) {
    case "heading":
      return heading(block.level, block.spans)
    case "paragraph":
      return (
        <p class="md-p">
          {spans(block.spans)}
        </p>
      )
    case "code":
      return (
        <pre class="md-pre" data-lang={block.lang || undefined}>
          <code>{block.text}</code>
        </pre>
      )
    case "list":
      return block.ordered ? (
        <ol class="md-list">
          <For each={block.items}>
            {(item) => (
              <li>
                {spans(item)}
              </li>
            )}
          </For>
        </ol>
      ) : (
        <ul class="md-list">
          <For each={block.items}>
            {(item) => (
              <li>
                {spans(item)}
              </li>
            )}
          </For>
        </ul>
      )
    case "quote":
      return (
        <blockquote class="md-quote">
          {render(block.blocks)}
        </blockquote>
      )
    case "table":
      return (
        <table class="md-table">
          <thead>
            <tr>
              <For each={block.head}>
                {(cell, index) => (
                  <th style={{ "text-align": block.align[index()] ?? "left" }}>{spans(cell)}</th>
                )}
              </For>
            </tr>
          </thead>
          <tbody>
            <For each={block.rows}>
              {(row) => (
                <tr>
                  <For each={row}>
                    {(cell, index) => (
                      <td style={{ "text-align": block.align[index()] ?? "left" }}>{spans(cell)}</td>
                    )}
                  </For>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      )
    case "rule":
      return <hr class="md-rule" />
  }
}

/**
 * Les titres **redescendent d'un cran** : un `#` dans une demande n'est pas le titre de la page, c'est
 * une section du message. Rendre un `h1` de 28 px au milieu d'un compositeur écraserait la hiérarchie de
 * l'écran ; on plafonne à `h4` et on laisse le CSS fixer les tailles.
 *
 * Les balises sont écrites **en clair** plutôt que choisies par une variable : en JSX Solid, une balise
 * qui commence par une majuscule est compilée en appel de composant, donc `const Tag = "h3"` levait
 * `Comp is not a function` au rendu — l'aperçu restait vide et le bouton semblait inerte (mesuré le
 * 2026-11-04 sur la console du navigateur).
 */
function heading(level: number, content: Span[]): JSX.Element {
  const body = spans(content)
  const size = Math.min(level + 2, 6)
  if (size === 3) return <h3 class="md-h">{body}</h3>
  if (size === 4) return <h4 class="md-h">{body}</h4>
  if (size === 5) return <h5 class="md-h">{body}</h5>
  return <h6 class="md-h">{body}</h6>
}

function spans(content: Span[]): JSX.Element {
  return (
    <For each={content}>
      {(span) => {
        switch (span.kind) {
          case "code":
            return <code class="md-code">{span.text}</code>
          case "strong":
            return <strong>{span.text}</strong>
          case "em":
            return <em>{span.text}</em>
          case "attach":
            return (
              <span class="md-attach">
                <Icon name="file-text" />
                <span class="md-attach-name">{span.name}</span>
              </span>
            )
          case "link":
            return (
              <Show when={/^https?:\/\//i.test(span.href)} fallback={<span>{span.text}</span>}>
                <a class="md-link" href={span.href} target="_blank" rel="noreferrer noopener">
                  {span.text}
                </a>
              </Show>
            )
          default:
            return <>{span.text}</>
        }
      }}
    </For>
  )
}
