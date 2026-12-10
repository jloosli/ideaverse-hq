import type { DataSource, Effort, Run, Skill, Today } from './types'

// Talks to the local server. In dev, Vite proxies /api to it.
export function createServerSource(fetchFn: typeof fetch = (...args) => fetch(...args)): DataSource {
  const call = async <T>(path: string, method = 'GET'): Promise<T> => {
    const res = await fetchFn(path, { method })
    if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status}`)
    return res.json() as Promise<T>
  }
  return {
    today: () => call<Today>('/api/today'),
    skills: () => call<Skill[]>('/api/skills'),
    runs: () => call<Run[]>('/api/runs'),
    efforts: () => call<Effort[]>('/api/efforts'),
    runSkill: (skillId) => call<Run>(`/api/skills/${encodeURIComponent(skillId)}/run`, 'POST'),
    terminalCommand: async (skillId) => (await call<{ command: string }>(`/api/skills/${encodeURIComponent(skillId)}/command`)).command,
  }
}
