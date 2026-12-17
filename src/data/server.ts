import type { DataSource, Effort, PrepNote, Run, Skill, Today } from './types'

// Talks to the local server. In dev, Vite proxies /api to it.
export function createServerSource(fetchFn: typeof fetch = (...args) => fetch(...args)): DataSource {
  const call = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
    const init: RequestInit = body === undefined ? { method } : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    const res = await fetchFn(path, init)
    if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status}`)
    return res.json() as Promise<T>
  }
  // A GET whose 404 means "none": resolves undefined then, and the body read by `read` otherwise.
  const optional = async <T>(path: string, read: (res: Response) => Promise<T>): Promise<T | undefined> => {
    const res = await fetchFn(path)
    if (res.status === 404) return undefined
    if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`)
    return read(res)
  }
  return {
    today: () => call<Today>('/api/today'),
    skills: () => call<Skill[]>('/api/skills'),
    runs: (skillId) => call<Run[]>(skillId === undefined ? '/api/runs' : `/api/runs?skillId=${encodeURIComponent(skillId)}`),
    runOutput: (runId) => optional(`/api/runs/${encodeURIComponent(runId)}/log`, (res) => res.text()),
    efforts: () => call<Effort[]>('/api/efforts'),
    prepNote: (eventId) => optional(`/api/prep-note?eventId=${encodeURIComponent(eventId)}`, (res) => res.json() as Promise<PrepNote>),
    runSkill: (skillId, input) => call<Run>(`/api/skills/${encodeURIComponent(skillId)}/run`, 'POST', input === undefined ? undefined : { input }),
    pinSkill: (skillId, pinned) => call<Skill>(`/api/skills/${encodeURIComponent(skillId)}/pin`, 'POST', { pinned }),
  }
}
