import matter from 'gray-matter'
import type { Heading, ListItem, Nodes, Root, RootContent } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { toString } from 'mdast-util-to-string'
import { gfm } from 'micromark-extension-gfm'

/** A note's frontmatter, and its body as markdown source and as a tree. Tree offsets index into `source`. */
export type Note = { data: Record<string, unknown>; source: string; tree: Root }

// gray-matter evals `---js` frontmatter by default. Vault notes are untrusted, so read it as empty instead.
const noScript = () => ({})

export function parseNote(text: string): Note {
  const { data, content } = matter(text, { engines: { javascript: noScript, js: noScript } })
  return { data, source: content, tree: fromMarkdown(content, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }) }
}

/**
 * The blocks under a heading, up to the next heading of the same or a higher level.
 * `heading` is written as in the note, e.g. "## Meetings"; without the #s any level matches.
 */
export function section(tree: Root, heading: string): RootContent[] {
  const m = /^(#{1,6})\s+(.*)$/.exec(heading.trim())
  const depth = m ? m[1].length : null
  const text = (m ? m[2] : heading).trim()
  const start = tree.children.findIndex((n) => n.type === 'heading' && (depth === null || n.depth === depth) && toString(n).trim() === text)
  if (start < 0) return []
  const level = (tree.children[start] as Heading).depth
  const out: RootContent[] = []
  for (const n of tree.children.slice(start + 1)) {
    if (n.type === 'heading' && n.depth <= level) break
    out.push(n)
  }
  return out
}

export type TaskState = 'open' | 'done' | 'dropped'
export type Task = { state: TaskState; text: string }

/** Every task list item in the blocks, nested ones included. */
export function tasks(nodes: RootContent[]): Task[] {
  const out: Task[] = []
  const visit = (n: Nodes) => {
    if (n.type === 'listItem') {
      const t = task(n)
      if (t) out.push(t)
    }
    if ('children' in n) n.children.forEach(visit)
  }
  nodes.forEach(visit)
  return out
}

function task(item: ListItem): Task | null {
  const text = itemText(item)
  if (item.checked === true) return { state: 'done', text }
  if (item.checked === false) return { state: 'open', text }
  // GFM only knows [ ] and [x]; Obsidian's dropped marker [-] stays in the item's text.
  const m = /^\[-\]\s+([\s\S]*)$/.exec(text)
  return m ? { state: 'dropped', text: m[1] } : null
}

const WIKILINK = /\[\[([^[\]\n]+?)\]\]/g
// Blocks whose inline content can hold a wikilink. Code blocks are not among them.
const INLINE_BLOCKS = new Set(['paragraph', 'heading', 'tableCell'])

/**
 * The targets of the note's [[wikilinks]], lower-cased, without any |label, #heading or .md.
 * A folder-qualified link keeps its folders (`archive/garden project`).
 * The links are read from each block's source text, so a formatted label (`[[X|**x**]]`) still counts;
 * inline code is blanked out first, and code blocks are never read.
 */
export function wikilinkTargets({ tree, source }: Note): Set<string> {
  const targets = new Set<string>()
  const visit = (n: Nodes) => {
    const at = n.position?.start.offset
    const until = n.position?.end.offset
    if (INLINE_BLOCKS.has(n.type) && at !== undefined && until !== undefined) {
      let text = source.slice(at, until)
      const blankCode = (c: Nodes) => {
        const a = c.position?.start.offset
        const b = c.position?.end.offset
        if (c.type === 'inlineCode' && a !== undefined && b !== undefined) text = text.slice(0, a - at) + ' '.repeat(b - a) + text.slice(b - at)
        else if ('children' in c) c.children.forEach(blankCode)
      }
      blankCode(n)
      for (const [, inner] of text.matchAll(WIKILINK)) {
        const target = inner.split(/\\?\|/)[0].split('#')[0].trim().replace(/\.md$/i, '').replace(/^\/+/, '').toLowerCase()
        if (target) targets.add(target)
      }
      return
    }
    if ('children' in n) n.children.forEach(visit)
  }
  visit(tree)
  return targets
}

/** The text of a list item's first paragraph, without its nested lists. */
export function itemText(item: ListItem): string {
  const first = item.children[0]
  return first?.type === 'paragraph' ? toString(first).trim() : ''
}
