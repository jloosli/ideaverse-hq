import { describe, expect, it } from 'vitest'
import { todoistBigThings, todoistTasks } from './todoist'

process.env.TZ = 'America/Denver'

// 22:30 on Sunday 15 March in Denver, already Monday 16 March in UTC.
const SUNDAY_NIGHT = new Date('2026-03-16T04:30:00Z')

type Page = { results: unknown[]; next_cursor: string | null }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const task = (id: string, extra: Record<string, unknown> = {}) => ({ id, content: `Task ${id}`, description: '', project_id: 'p1', due: null, ...extra })
const projects: Page = { results: [{ id: 'inbox', name: 'Inbox', inbox_project: true }, { id: 'p1', name: 'Work', inbox_project: false }], next_cursor: null }

/** A fake Todoist: serves task pages by cursor and one page of projects. Records each request. */
function fakeTodoist(taskPages: Record<string, Page>, projectPages: Record<string, Page> = { '': projects }) {
  const requests: { url: URL; auth: string | null }[] = []
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    requests.push({ url, auth: new Headers(init?.headers).get('Authorization') })
    const cursor = url.searchParams.get('cursor') ?? ''
    if (url.pathname === '/api/v1/tasks/filter') return json(taskPages[cursor])
    if (url.pathname === '/api/v1/projects') return json(projectPages[cursor])
    return json({}, 404)
  }) as typeof fetch
  return { fetchFn, requests }
}

const read = (fetchFn: typeof fetch, token: string | null = 'secret') =>
  todoistBigThings({ token: async () => token, fetch: fetchFn, now: () => SUNDAY_NIGHT })()

describe('Big Things Today from Todoist', () => {
  it('asks Todoist for p1, today and overdue tasks with the token', async () => {
    const { fetchFn, requests } = fakeTodoist({ '': { results: [], next_cursor: null } })
    await read(fetchFn)
    const taskRequest = requests.find((r) => r.url.pathname === '/api/v1/tasks/filter')!
    expect(taskRequest.url.origin).toBe('https://api.todoist.com')
    expect(taskRequest.url.searchParams.get('query')).toBe('p1 | today | overdue')
    expect(taskRequest.url.searchParams.get('limit')).toBe('200')
    expect(taskRequest.auth).toBe('Bearer secret')
  })

  it('shows each task with its link, project, due and source', async () => {
    const { fetchFn } = fakeTodoist({
      '': {
        results: [
          task('1', { content: 'Send the plan', project_id: 'p1', due: { date: '2026-03-15' }, description: 'From [Weekly Standup](https://example.com/standup) notes' }),
          task('2', { content: 'Book flights', project_id: 'inbox', due: { date: '2026-03-12T09:00:00' } }),
        ],
        next_cursor: null,
      },
    })
    expect(await read(fetchFn)).toEqual({
      items: [
        { name: 'Book flights', link: 'https://app.todoist.com/app/task/2', project: 'Inbox', due: 'overdue' },
        { name: 'Send the plan', link: 'https://app.todoist.com/app/task/1', project: 'Work', due: 'today', source: { label: 'Weekly Standup', url: 'https://example.com/standup' } },
      ],
    })
  })

  it('follows next_cursor for tasks and projects, and lists a task once when two pages repeat it', async () => {
    const { fetchFn, requests } = fakeTodoist(
      {
        '': { results: [task('1'), task('2', { project_id: 'p2' })], next_cursor: 'c1' },
        c1: { results: [task('2', { project_id: 'p2' }), task('3', { project_id: 'p3' })], next_cursor: null },
      },
      {
        '': { results: [{ id: 'p2', name: 'Home' }], next_cursor: 'x' },
        x: { results: [{ id: 'p3', name: 'Garden' }], next_cursor: null },
      },
    )
    const result = await read(fetchFn)
    expect(result).toMatchObject({ items: [{ name: 'Task 1' }, { name: 'Task 2', project: 'Home' }, { name: 'Task 3', project: 'Garden' }] })
    expect(requests.filter((r) => r.url.pathname === '/api/v1/tasks/filter').map((r) => r.url.searchParams.get('cursor'))).toEqual([null, 'c1'])
  })

  it('orders overdue (oldest first), then today, then p1 tasks with no due date', async () => {
    const { fetchFn } = fakeTodoist({
      '': {
        results: [
          task('none'),
          task('today', { due: { date: '2026-03-15' } }),
          task('late', { due: { date: '2026-03-14' } }),
          task('later', { due: { date: '2026-03-20' } }),
          task('oldest', { due: { date: '2026-02-01' } }),
        ],
        next_cursor: null,
      },
    })
    const result = (await read(fetchFn)) as { items: { name: string; due?: string }[] }
    expect(result.items.map((i) => [i.name, i.due])).toEqual([
      ['Task oldest', 'overdue'],
      ['Task late', 'overdue'],
      ['Task today', 'today'],
      ['Task none', undefined],
      ['Task later', '2026-03-20'],
    ])
  })

  it('takes the first link in the description as the source, and only http links', async () => {
    const one = async (description: string) => {
      const { fetchFn } = fakeTodoist({ '': { results: [task('1', { description })], next_cursor: null } })
      return ((await read(fetchFn)) as { items: { source?: unknown }[] }).items[0].source
    }
    expect(await one('See https://a.example/x then [B](https://b.example)')).toEqual({ label: 'https://a.example/x', url: 'https://a.example/x' })
    expect(await one('[Evil](javascript:alert(1))')).toBeUndefined()
    expect(await one('No link here')).toBeUndefined()
  })

  it('keeps balanced parentheses in a source URL', async () => {
    const one = async (description: string) => {
      const { fetchFn } = fakeTodoist({ '': { results: [task('1', { description })], next_cursor: null } })
      return ((await read(fetchFn)) as { items: { source?: unknown }[] }).items[0].source
    }
    const url = 'https://en.wikipedia.org/wiki/Function_(mathematics)'
    expect(await one(`[Function](${url})`)).toEqual({ label: 'Function', url })
    expect(await one(`See ${url} for more`)).toEqual({ label: url, url })
    expect(await one(`(see ${'https://a.example/x'})`)).toEqual({ label: 'https://a.example/x', url: 'https://a.example/x' })
  })

  describe('when the read fails', () => {
    const failing = (respond: () => Promise<Response>) => (async () => respond()) as typeof fetch

    it('says there is no token when the Keychain item is missing, without calling Todoist', async () => {
      const { fetchFn, requests } = fakeTodoist({})
      expect(await read(fetchFn, null)).toEqual({ error: 'No Todoist token on this Mac' })
      expect(requests).toEqual([])
    })

    it('says Todoist rejected the token on a 401', async () => {
      expect(await read(failing(async () => json({}, 401)))).toEqual({ error: 'Todoist rejected the token' })
    })

    it('says Todoist is unreachable on a 5xx, a network error or a timeout', async () => {
      expect(await read(failing(async () => json({}, 503)))).toEqual({ error: 'Todoist unreachable' })
      expect(await read(failing(() => Promise.reject(new TypeError('fetch failed'))))).toEqual({ error: 'Todoist unreachable' })
      expect(await read(failing(() => Promise.reject(new DOMException('timed out', 'TimeoutError'))))).toEqual({ error: 'Todoist unreachable' })
    })

    it('says Todoist is unreachable when a response is not shaped like Todoist\'s', async () => {
      expect(await read(failing(async () => json({ results: [{ id: '1', content: 'x', project_id: 'p', due: {} }], next_cursor: null })))).toEqual({ error: 'Todoist unreachable' })
    })

    it('gives each call a timeout', async () => {
      const signals: (AbortSignal | null | undefined)[] = []
      const fetchFn = (async (_: unknown, init?: RequestInit) => {
        signals.push(init?.signal)
        return json({ results: [], next_cursor: null })
      }) as typeof fetch
      await read(fetchFn)
      expect(signals).toHaveLength(2)
      expect(signals.every((s) => s instanceof AbortSignal)).toBe(true)
    })
  })
})

describe('Open task counts from Todoist', () => {
  const HOUR = 3600_000
  const addedAgo = (hours: number) => new Date(SUNDAY_NIGHT.getTime() - hours * HOUR).toISOString()
  const OPEN = 'every open task'

  /** A fake Todoist that answers the list of every open task, and each filter query, from its own list of tasks. */
  function byQuery(answers: Record<string, unknown[]>) {
    const queries: (string | null)[] = []
    const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input))
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer secret')
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      if (url.pathname === '/api/v1/tasks') {
        queries.push(OPEN)
        return OPEN in answers ? json({ results: answers[OPEN], next_cursor: null }) : json({}, 404)
      }
      const query = url.searchParams.get('query')
      queries.push(query)
      if (url.pathname !== '/api/v1/tasks/filter' || !query || !(query in answers)) return json({}, 404)
      return json({ results: answers[query], next_cursor: null })
    }) as typeof fetch
    return { fetchFn, queries }
  }

  const readTasks = (fetchFn: typeof fetch, token: string | null = 'secret') =>
    todoistTasks({ token: async () => token, fetch: fetchFn, now: () => SUNDAY_NIGHT })()

  it('counts every open task in any project, the @agent ones among them, and the agent captures older than 72 hours', async () => {
    const { fetchFn, queries } = byQuery({
      [OPEN]: [
        task('1'),
        task('2', { labels: ['agent'] }),
        task('3', { labels: ['agent'] }),
        task('4', { labels: ['agent', 'errand'] }),
        task('5', { project_id: 'p1' }),
        task('6', { project_id: 'p1', labels: ['agent'], added_at: addedAgo(24 * 10) }),
      ],
      '#Inbox & @agent': [
        task('2', { added_at: addedAgo(1) }),
        task('3', { added_at: addedAgo(72.5) }),
        task('4', { added_at: addedAgo(24 * 10) }),
      ],
    })
    expect(await readTasks(fetchFn)).toEqual({ open: 6, fromAgent: 4, staleAgent: 2 })
    expect(queries.sort()).toEqual(['#Inbox & @agent', OPEN])
  })

  it('does not count an agent capture added exactly 72 hours ago as stale', async () => {
    const { fetchFn } = byQuery({ [OPEN]: [task('1', { labels: ['agent'] })], '#Inbox & @agent': [task('1', { added_at: addedAgo(72) })] })
    expect(await readTasks(fetchFn)).toEqual({ open: 1, fromAgent: 1, staleAgent: 0 })
  })

  it('follows next_cursor and counts a task once when two pages repeat it', async () => {
    const pages: Record<string, Page> = {
      '': { results: [task('1'), task('2')], next_cursor: 'c1' },
      c1: { results: [task('2'), task('3')], next_cursor: null },
    }
    const fetchFn = (async (input: string | URL | Request) => {
      const url = new URL(String(input))
      if (url.pathname === '/api/v1/tasks') return json(pages[url.searchParams.get('cursor') ?? ''])
      return json({ results: [], next_cursor: null })
    }) as typeof fetch
    expect(await readTasks(fetchFn)).toEqual({ open: 3, fromAgent: 0, staleAgent: 0 })
  })

  it('gives the same messages as Big Things Today when the read fails', async () => {
    const { fetchFn, queries } = byQuery({})
    expect(await readTasks(fetchFn, null)).toEqual({ error: 'No Todoist token on this Mac' })
    expect(queries).toEqual([])
    expect(await readTasks((async () => json({}, 401)) as typeof fetch)).toEqual({ error: 'Todoist rejected the token' })
    expect(await readTasks((() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch)).toEqual({ error: 'Todoist unreachable' })
    expect(await readTasks((async () => json({ results: 'nope', next_cursor: null })) as typeof fetch)).toEqual({ error: 'Todoist unreachable' })
  })

  it('says Todoist is unreachable when an agent capture has no readable added_at', async () => {
    const { fetchFn } = byQuery({ [OPEN]: [task('1')], '#Inbox & @agent': [task('1', { added_at: 'whenever' })] })
    expect(await readTasks(fetchFn)).toEqual({ error: 'Todoist unreachable' })
  })
})
