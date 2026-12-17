import { Fragment, type ReactNode } from 'react'
import type { Nodes } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'
import { linkProps } from '@/lib/links'

// Link targets a note may use. Anything else, such as javascript:, shows as plain text.
const SAFE_LINK = /^(https?:|mailto:|obsidian:)/i

/**
 * Renders a note's Markdown as read-only React elements. Notes are untrusted, so this builds elements
 * from the parsed tree and never sets HTML: raw HTML in the note shows as text.
 */
export function Markdown({ source }: { source: string }) {
  const tree = fromMarkdown(source, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] })
  return <div className="space-y-2 text-sm leading-relaxed">{render(tree)}</div>
}

const HEADING = {
  1: 'text-base font-semibold',
  2: 'mt-3 text-sm font-semibold',
  3: 'text-sm font-medium',
  4: 'text-sm font-medium',
  5: 'text-sm font-medium',
  6: 'text-sm font-medium',
} as const

const children = (n: Nodes): ReactNode => ('children' in n ? n.children.map((c, i) => <Node key={i} node={c} />) : null)
const render = children

function Node({ node: n }: { node: Nodes }): ReactNode {
  switch (n.type) {
    case 'root':
      return children(n)
    case 'paragraph':
      return <p>{children(n)}</p>
    case 'heading': {
      const H = `h${n.depth}` as const
      return <H className={HEADING[n.depth]}>{children(n)}</H>
    }
    case 'list': {
      const L = n.ordered ? 'ol' : 'ul'
      return <L className={`space-y-1 pl-5 ${n.ordered ? 'list-decimal' : 'list-disc'}`}>{children(n)}</L>
    }
    case 'listItem': {
      // A tight item's paragraph renders inline, so it doesn't add space.
      const inner = n.children.map((c, i) => (c.type === 'paragraph' && n.spread !== true ? <Fragment key={i}>{children(c)}</Fragment> : <Node key={i} node={c} />))
      return (
        <li>
          {typeof n.checked === 'boolean' && <input type="checkbox" checked={n.checked} readOnly disabled className="mr-1.5 align-middle" />}
          {inner}
        </li>
      )
    }
    case 'blockquote':
      return <blockquote className="border-l-2 pl-3 text-muted-foreground">{children(n)}</blockquote>
    case 'code':
      return <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs">{n.value}</pre>
    case 'thematicBreak':
      return <hr className="border-border" />
    case 'table': {
      const [head, ...body] = n.children
      const row = (r: typeof head, Cell: 'th' | 'td', key?: number) => (
        <tr key={key} className="border-b border-border">
          {r.children.map((c, i) => (
            <Cell key={i} className="px-2 py-1 font-normal">
              {children(c)}
            </Cell>
          ))}
        </tr>
      )
      return (
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground">{head && row(head, 'th')}</thead>
          <tbody>{body.map((r, i) => row(r, 'td', i))}</tbody>
        </table>
      )
    }
    case 'text':
      return n.value
    case 'strong':
      return <strong>{children(n)}</strong>
    case 'emphasis':
      return <em>{children(n)}</em>
    case 'delete':
      return <del>{children(n)}</del>
    case 'inlineCode':
      return <code className="rounded bg-muted px-1 text-xs">{n.value}</code>
    case 'break':
      return <br />
    case 'html':
      return n.value
    case 'link':
      return SAFE_LINK.test(n.url) ? (
        <a {...linkProps(n.url)} className="underline underline-offset-2 hover:text-foreground">
          {children(n)}
        </a>
      ) : (
        children(n)
      )
    case 'image':
      return n.alt ?? ''
    default:
      return children(n)
  }
}
