import { execFile } from 'node:child_process'
import type { BigThing, BigThings, TaskCounts } from '../src/data/types'
import { localDay } from './dates'

const API = 'https://api.todoist.com/api/v1'
const TIMEOUT_MS = 5000

const NO_TOKEN = 'No Todoist token on this Mac'
const REJECTED = 'Todoist rejected the token'
const UNREACHABLE = 'Todoist unreachable'

type Task = { id: string; content: string; description?: string; project_id: string; due?: { date: string } | null; added_at?: string; labels?: string[] }
type Project = { id: string; name: string; inbox_project?: boolean }
type Page<T> = { results: T[]; next_cursor: string | null }

/** Why a read failed, as the message the card shows. */
class ReadError extends Error {}

type Options = {
  /** The API token, or null when there is none. */
  token: () => Promise<string | null>
  fetch?: typeof fetch
  now?: () => Date
}

// Every page of a list endpoint, each request with its own timeout.
function pager(fetchFn: typeof fetch, auth: string) {
  return async <T>(path: string, params: Record<string, string> = {}): Promise<T[]> => {
    const out: T[] = []
    let cursor: string | null = null
    do {
      const url = new URL(API + path)
      for (const [k, v] of Object.entries({ ...params, limit: '200' })) url.searchParams.set(k, v)
      if (cursor) url.searchParams.set('cursor', cursor)
      let res: Response
      let page: Page<T>
      try {
        res = await fetchFn(url, { headers: { Authorization: `Bearer ${auth}` }, signal: AbortSignal.timeout(TIMEOUT_MS) })
        if (res.status === 401) throw new ReadError(REJECTED)
        if (!res.ok) throw new ReadError(UNREACHABLE)
        page = (await res.json()) as Page<T>
      } catch (err) {
        throw err instanceof ReadError ? err : new ReadError(UNREACHABLE)
      }
      if (!Array.isArray(page?.results)) throw new ReadError(UNREACHABLE)
      out.push(...page.results)
      cursor = page.next_cursor
    } while (cursor)
    return out
  }
}

type Pager = ReturnType<typeof pager>

/** Runs a read with the token, on every call. Never throws: a failed read resolves to the message the card shows. */
function reader<T>({ token, fetch: fetchFn = (...args) => fetch(...args), now = () => new Date() }: Options, read: (all: Pager, now: Date) => Promise<T>): () => Promise<T | { error: string }> {
  return async () => {
    const auth = await token()
    if (!auth) return { error: NO_TOKEN }
    try {
      return await read(pager(fetchFn, auth), now())
    } catch (err) {
      // Anything else is a response shaped unlike Todoist's, so the card still shows one message.
      return { error: err instanceof ReadError ? err.message : UNREACHABLE }
    }
  }
}

const unique = <T extends { id: string }>(tasks: T[]): T[] => [...new Map(tasks.map((t) => [t.id, t])).values()]

/** Reads Big Things Today from Todoist on every call. */
export function todoistBigThings(options: Options): () => Promise<BigThings> {
  return reader(options, async (all, now) => {
    const [tasks, projects] = await Promise.all([all<Task>('/tasks/filter', { query: 'p1 | today | overdue' }), all<Project>('/projects')])
    const names = new Map(projects.map((p) => [p.id, p.inbox_project ? 'Inbox' : p.name]))
    const today = localDay(now)
    return { items: order(unique(tasks), today).map((t) => toBigThing(t, names, today)) }
  })
}

const STALE_MS = 72 * 3600_000

/**
 * Counts open tasks from Todoist on every call: every task not completed, in any project; the ones labelled @agent;
 * and the agent captures (@agent tasks in the Inbox) added more than 72 hours ago. Moving a task out of the Inbox triages it.
 */
export function todoistTasks(options: Options): () => Promise<TaskCounts> {
  return reader(options, async (all, now) => {
    const [open, agent] = await Promise.all([all<Task>('/tasks'), all<Task>('/tasks/filter', { query: '#Inbox & @agent' })])
    const tasks = unique(open)
    const captures = unique(agent)
    const cutoff = now.getTime() - STALE_MS
    const added = captures.map((t) => Date.parse(t.added_at ?? ''))
    if (added.some(Number.isNaN)) throw new ReadError(UNREACHABLE)
    return { open: tasks.length, fromAgent: tasks.filter((t) => t.labels?.includes('agent')).length, staleAgent: added.filter((at) => at < cutoff).length }
  })
}

const dueDay = (t: Task) => t.due?.date.slice(0, 10)

/** "overdue", "today", the later date, or undefined when the task has no due date. */
const dueLabel = (t: Task, today: string) => {
  const d = dueDay(t)
  return d === undefined ? undefined : d < today ? 'overdue' : d === today ? 'today' : d
}

const RANK: Record<string, number> = { overdue: 0, today: 1, none: 2 }

// Overdue first, oldest due first; then today; then no due date; then later dates, soonest first.
function order(tasks: Task[], today: string): Task[] {
  return tasks
    .map((t, i) => ({ t, i, rank: RANK[dueLabel(t, today) ?? 'none'] ?? 3, day: dueDay(t) ?? '' }))
    .sort((a, b) => a.rank - b.rank || a.day.localeCompare(b.day) || a.i - b.i)
    .map((x) => x.t)
}

function toBigThing(t: Task, projects: Map<string, string>, today: string): BigThing {
  const item: BigThing = { name: t.content, link: `https://app.todoist.com/app/task/${encodeURIComponent(t.id)}`, project: projects.get(t.project_id) ?? '' }
  const due = dueLabel(t, today)
  if (due) item.due = due
  const source = firstLink(t.description ?? '')
  if (source) item.source = source
  return item
}

// An http(s) URL. It may hold balanced parentheses (.../Function_(mathematics)); an unmatched ")" ends it.
const URL_PART = String.raw`https?:\/\/(?:[^\s()<>\[\]]|\([^\s()<>\[\]]*\))+`
// Markdown links and bare URLs. Only http(s), so a description can't put a javascript: link on the page.
const LINK = new RegExp(String.raw`\[([^\]]+)\]\((${URL_PART})\)|(${URL_PART})`)

/** The first link in a task description, labelled with its link text, or the URL itself when it has none. */
function firstLink(description: string): { label: string; url: string } | undefined {
  const m = LINK.exec(description)
  if (!m) return undefined
  return m[3] ? { label: m[3], url: m[3] } : { label: m[1].trim(), url: m[2] }
}

/** The token from the macOS Keychain item todoist-api-token, or null when it can't be read. */
export function keychainToken(service = 'todoist-api-token'): () => Promise<string | null> {
  return () =>
    new Promise((resolve) => {
      execFile('security', ['find-generic-password', '-s', service, '-w'], { timeout: TIMEOUT_MS }, (err, stdout) => {
        const token = stdout.trim()
        resolve(err || !token ? null : token)
      })
    })
}
