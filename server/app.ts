import { Hono } from 'hono'
import type { DataSource, Skill, SkillMode } from '../src/data/types'
import { isLoopbackOrigin } from './origin'

/** terminalToken: the token a page needs to open a terminal session; none when the server has no terminal. */
export function createApp(source: DataSource, { terminalToken }: { terminalToken?: string } = {}) {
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
  app.get('/api/runs', async (c) => c.json(await source.runs(c.req.query('skillId'))))
  app.get('/api/runs/:id/log', async (c) => {
    const output = await source.runOutput(c.req.param('id'))
    if (output === undefined) return c.json({ error: 'No output file for this run' }, 404)
    return c.text(output)
  })
  app.get('/api/efforts', async (c) => c.json(await source.efforts()))
  // By query, not path: Outlook event ids hold / + and =.
  app.get('/api/meeting-prep', async (c) => {
    const eventId = c.req.query('eventId')
    if (!eventId) return c.json({ error: 'Send ?eventId=<the event id>' }, 400)
    const prep = await source.meetingPrep(eventId)
    if (!prep) return c.json({ error: 'No prep note for this event' }, 404)
    return c.json(prep)
  })
  app.post('/api/skills/:id/run', async (c) => {
    const skill = await skillFor(c.req.param('id'), 'background')
    if ('error' in skill) return c.json({ error: skill.error }, skill.status)
    // The body is optional. When there is one, it is {"input": "<text>"}.
    const text = await c.req.text().catch(() => '')
    let input: unknown
    if (text.trim()) {
      try {
        input = (JSON.parse(text) as { input?: unknown } | null)?.input
      } catch {
        return c.json({ error: 'Send no body, or {"input": "<text>"}' }, 400)
      }
    }
    if (input !== undefined && typeof input !== 'string') return c.json({ error: 'input must be a string' }, 400)
    return c.json(await source.runSkill(skill.id, input))
  })
  app.post('/api/skills/:id/pin', async (c) => {
    const id = c.req.param('id')
    if (!(await source.skills()).some((s) => s.id === id)) return c.json({ error: `No skill with id "${id}"` }, 404)
    const body: unknown = await c.req.json().catch(() => undefined)
    const pinned = typeof body === 'object' && body !== null ? (body as { pinned?: unknown }).pinned : undefined
    if (typeof pinned !== 'boolean') return c.json({ error: 'Send {"pinned": true} or {"pinned": false}' }, 400)
    return c.json(await source.pinSkill(id, pinned))
  })
  if (terminalToken !== undefined) {
    app.get('/api/terminal/token', (c) => {
      // Another site can't read this response, unless it points its own host name at 127.0.0.1 (DNS rebinding):
      // then the browser counts it as the same origin. Its requests still name its own host, so answer only loopback names.
      if (!isLoopbackOrigin(`http://${c.req.header('Host') ?? ''}`)) return c.json({ error: 'Wrong host' }, 403)
      return c.json({ token: terminalToken })
    })
  }
  return app
}
