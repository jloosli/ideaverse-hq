import matter from 'gray-matter'
import type { Heading, ListItem, Nodes, Root, RootContent } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { toString } from 'mdast-util-to-string'
import { gfm } from 'micromark-extension-gfm'

export type Note = { data: Record<string, unknown>; tree: Root }

// gray-matter evals `---js` frontmatter by default. Vault notes are untrusted, so read it as empty instead.
const noScript = () => ({})

export function parseNote(text: string): Note {
  const { data, content } = matter(text, { engines: { javascript: noScript, js: noScript } })
  return { data, tree: fromMarkdown(content, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }) }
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

/**
 * The note names that [[wikilinks]] in the note point at, lower-cased, without any |label, #heading or folder.
 * Code blocks and inline code don't count.
 */
export function wikilinkTargets(tree: Root): Set<string> {
  const runs: string[] = []
  // Join the text nodes that sit side by side; anything else (code, links, emphasis) breaks the run.
  const visit = (n: Nodes) => {
    if (!('children' in n)) return
    let run = ''
    for (const c of n.children) {
      if (c.type === 'text') {
        run += c.value
        continue
      }
      runs.push(run)
      run = ''
      visit(c)
    }
    runs.push(run)
  }
  visit(tree)
  const targets = new Set<string>()
  for (const run of runs) {
    for (const [, inner] of run.matchAll(WIKILINK)) {
      const target = inner.split(/\\?\|/)[0].split('#')[0].trim()
      const name = target.split('/').pop()!.replace(/\.md$/i, '').trim().toLowerCase()
      if (name) targets.add(name)
    }
  }
  return targets
}

/** The text of a list item's first paragraph, without its nested lists. */
export function itemText(item: ListItem): string {
  const first = item.children[0]
  return first?.type === 'paragraph' ? toString(first).trim() : ''
}
