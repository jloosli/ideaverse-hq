import { Hono } from 'hono'
import type { DataSource } from '../src/data/types'

export function createApp(source: DataSource) {
  const app = new Hono()
  app.get('/api/today', async (c) => c.json(await source.today()))
  app.get('/api/skills', async (c) => c.json(await source.skills()))
  app.get('/api/runs', async (c) => c.json(await source.runs()))
  app.get('/api/efforts', async (c) => c.json(await source.efforts()))
  app.post('/api/skills/:id/run', async (c) => {
    const id = c.req.param('id')
    const known = (await source.skills()).some((s) => s.id === id)
    if (!known) return c.json({ error: `No skill with id "${id}"` }, 404)
    return c.json(await source.runSkill(id))
  })
  return app
}
