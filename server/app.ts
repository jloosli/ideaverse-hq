import { Hono } from 'hono'
import type { DataSource, Skill, SkillMode } from '../src/data/types'

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])

function isLoopbackOrigin(origin: string): boolean {
  try {
    return LOOPBACK.has(new URL(origin).hostname)
  } catch {
    return false // "null" and other opaque origins
  }
}

export function createApp(source: DataSource) {
  const app = new Hono()
  // The skill with this id, or an error response when there is none or it runs the other way.
  const skillFor = async (id: string, mode: SkillMode): Promise<Skill | { error: string; status: 400 | 404 }> => {
    const skill = (await source.skills()).find((s) => s.id === id)
    if (!skill) return { error: `No skill with id "${id}"`, status: 404 }
    if (skill.mode !== mode) return { error: `${skill.label} runs ${skill.mode === 'terminal' ? 'in the terminal' : 'in the background'}`, status: 400 }
    return skill
  }

  // The server only listens on loopback, but any page in the browser can still send it a form POST.
  // Browsers send Origin on those, so refuse a write unless it comes from this machine.
  app.use('/api/*', async (c, next) => {
    const origin = c.req.header('Origin')
    if (c.req.method !== 'GET' && origin !== undefined && !isLoopbackOrigin(origin)) return c.json({ error: 'Cross-site request refused' }, 403)
    await next()
  })

  app.get('/api/today', async (c) => c.json(await source.today()))
  app.get('/api/skills', async (c) => c.json(await source.skills()))
  app.get('/api/runs', async (c) => c.json(await source.runs()))
  app.get('/api/efforts', async (c) => c.json(await source.efforts()))
  app.post('/api/skills/:id/run', async (c) => {
    const skill = await skillFor(c.req.param('id'), 'background')
    if ('error' in skill) return c.json({ error: skill.error }, skill.status)
    return c.json(await source.runSkill(skill.id))
  })
  app.get('/api/skills/:id/command', async (c) => {
    const skill = await skillFor(c.req.param('id'), 'terminal')
    if ('error' in skill) return c.json({ error: skill.error }, skill.status)
    return c.json({ command: await source.terminalCommand(skill.id) })
  })
  return app
}
