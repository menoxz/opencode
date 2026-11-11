import { Index, Match, Show, Switch, createMemo, type Accessor, type JSX } from "solid-js"
import { Dynamic } from "solid-js/web"
import { markdown, type Block, type Span } from "../domain/markdown"
import type { TableBlock } from "../domain/markdown-table"
import { CodeBlock } from "./code-block"
import { Icon } from "./icons"

/**
 * `Markdown` — rend un texte Markdown **sans jamais interpréter de HTML**.
 *
 * Chaque fragment devient un nœud Solid (`span`, `strong`, `em`, `code`, `a`). Rien ne passe par
 * `innerHTML` : un `<img onerror=…>` tapé dans le champ s'affiche comme du texte, ce qui est la seule
 * façon acceptable de rendre du Markdown saisi par l'utilisateur.
 *
 * **Réconciliation par position, et non par identité** (correctif du 2026-11-11). Le rendu reposait sur
 * un `<For each={blocks}>` : `<For>` compare par identité, or le découpage crée des objets neufs à
 * chaque appel. Chaque rafraîchissement du texte — pendant un stream, la cadence est de 80 ms — était
 * donc vu comme « tous les blocs sont nouveaux » : le sous-arbre entier était détruit puis reconstruit,
 * alors que seule la fin du texte avait changé. Mesuré dans la page réelle : c'est ce que l'utilisateur
 * voyait clignoter.
 *
 * `<Index>` réconcilie par **position** : un paragraphe qui grandit garde son nœud, et seule la fin du
 * dernier fragment est réécrite (`{(props.span()).text}` reste une expression réactive). Le `Switch`
 * sur la nature du bloc ne recrée quelque chose que si la sorte change à cette position — un titre qui
 * devient paragraphe, par exemple.
 *
 * Le découpage vit dans `domain/markdown.ts` (pur, testé) ; ici, uniquement la mise en nœuds.
 */
export function Markdown(props: { text: string }) {
  const blocks = createMemo(() => markdown(props.text))
  return (
    <div class="md">
      <Index each={blocks()}>{(block) => <BlockNode block={block} />}</Index>
    </div>
  )
}

type HeadingBlock = Extract<Block, { kind: "heading" }>
type ParagraphBlock = Extract<Block, { kind: "paragraph" }>
type CodeNode = Extract<Block, { kind: "code" }>
type ListBlock = Extract<Block, { kind: "list" }>
type QuoteBlock = Extract<Block, { kind: "quote" }>
type TextSpan = Extract<Span, { kind: "text" }>
type LinkSpan = Extract<Span, { kind: "link" }>
type AttachSpan = Extract<Span, { kind: "attach" }>

/**
 * Un bloc, rendu **une fois** : la valeur peut ensuite changer à la même position sans que le nœud soit
 * remplacé. Toute lecture de `props.block()` est faite *dans* le JSX, donc suivie.
 */
function BlockNode(props: { block: Accessor<Block> }): JSX.Element {
  const kind = () => props.block().kind

  return (
    <Switch>
      <Match when={kind() === "heading"}>
        {/* La balise est choisie par `Dynamic`, pas par une variable locale en majuscule : en JSX Solid
            un identifiant capitalisé est compilé en appel de composant, ce qui levait
            « Comp is not a function » (mesuré le 2026-11-04). */}
        <Dynamic
          component={`h${Math.min((props.block() as HeadingBlock).level + 2, 6)}`}
          class="md-h"
        >
          <SpanList spans={() => (props.block() as HeadingBlock).spans} />
        </Dynamic>
      </Match>

      <Match when={kind() === "paragraph"}>
        <p class="md-p">
          <SpanList spans={() => (props.block() as ParagraphBlock).spans} />
        </p>
      </Match>

      <Match when={kind() === "code"}>
        <CodeBlock lang={(props.block() as CodeNode).lang} text={(props.block() as CodeNode).text} />
      </Match>

      <Match when={kind() === "list"}>
        <Dynamic component={(props.block() as ListBlock).ordered ? "ol" : "ul"} class="md-list">
          <Index each={(props.block() as ListBlock).items}>
            {(item) => (
              <li>
                <SpanList spans={item} />
              </li>
            )}
          </Index>
        </Dynamic>
      </Match>

      <Match when={kind() === "quote"}>
        <blockquote class="md-quote">
          <Index each={(props.block() as QuoteBlock).blocks}>
            {(inner) => <BlockNode block={inner} />}
          </Index>
        </blockquote>
      </Match>

      <Match when={kind() === "table"}>
        <TableNode table={() => props.block() as TableBlock} />
      </Match>

      <Match when={kind() === "rule"}>
        <hr class="md-rule" />
      </Match>
    </Switch>
  )
}

function TableNode(props: { table: Accessor<TableBlock> }): JSX.Element {
  return (
    <table class="md-table">
      <thead>
        <tr>
          <Index each={props.table().head}>
            {(cell, index) => (
              <th style={{ "text-align": props.table().align[index] ?? "left" }}>
                <SpanList spans={cell} />
              </th>
            )}
          </Index>
        </tr>
      </thead>
      <tbody>
        <Index each={props.table().rows}>
          {(row) => (
            <tr>
              <Index each={row()}>
                {(cell, index) => (
                  <td style={{ "text-align": props.table().align[index] ?? "left" }}>
                    <SpanList spans={cell} />
                  </td>
                )}
              </Index>
            </tr>
          )}
        </Index>
      </tbody>
    </table>
  )
}

function SpanList(props: { spans: () => Span[] }): JSX.Element {
  return <Index each={props.spans()}>{(span) => <SpanNode span={span} />}</Index>
}

/** Un fragment de texte : le contenu est une expression, donc réécrit sur place quand il grandit. */
function SpanNode(props: { span: Accessor<Span> }): JSX.Element {
  const kind = () => props.span().kind

  return (
    <Switch>
      <Match when={kind() === "code"}>
        <code class="md-code">{(props.span() as TextSpan).text}</code>
      </Match>
      <Match when={kind() === "strong"}>
        <strong>{(props.span() as TextSpan).text}</strong>
      </Match>
      <Match when={kind() === "em"}>
        <em>{(props.span() as TextSpan).text}</em>
      </Match>
      <Match when={kind() === "attach"}>
        <span class="md-attach">
          <Icon name="file-text" />
          <span class="md-attach-name">{(props.span() as AttachSpan).name}</span>
        </span>
      </Match>
      <Match when={kind() === "link"}>
        <Show
          when={/^https?:\/\//i.test((props.span() as LinkSpan).href)}
          fallback={<span>{(props.span() as TextSpan).text}</span>}
        >
          <a class="md-link" href={(props.span() as LinkSpan).href} target="_blank" rel="noreferrer noopener">
            {(props.span() as TextSpan).text}
          </a>
        </Show>
      </Match>
      <Match when={kind() === "text"}>{(props.span() as TextSpan).text}</Match>
    </Switch>
  )
}
