import { describe, expect, it } from 'vitest'
import { sampleSource } from '../src/data/sample'
import { createApp } from './app'
import type { SkillConfig } from './config'
import { configuredSource } from './source'

const skills: SkillConfig[] = [
  { id: 'alpha', label: 'Alpha', description: 'First', mode: 'background', pinned: true, prompt: '/alpha', allowedTools: ['Read'] },
  { id: 'beta', label: 'Beta', description: 'Second', mode: 'terminal', pinned: false, prompt: '/beta' },
]

describe('server with a config', () => {
  const app = createApp(configuredSource(sampleSource, skills))

  it('GET /api/skills returns the configured skills', async () => {
    const body = await (await app.request('/api/skills')).json()
    expect(body).toEqual([
      { id: 'alpha', label: 'Alpha', description: 'First', mode: 'background', pinned: true },
      { id: 'beta', label: 'Beta', description: 'Second', mode: 'terminal', pinned: false },
    ])
  })

  it('keeps sample values behind the other endpoints', async () => {
    const today = await (await app.request('/api/today')).json()
    expect(today.openCommitments).toBe(23)
  })
})
