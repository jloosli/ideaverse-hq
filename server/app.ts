import { Hono } from 'hono'
import type { DataSource } from '../src/data/types'

export function createApp(source: DataSource) {
  const app = new Hono()
  app.get('/api/today', async (c) => c.json(await source.today()))
  app.get('/api/skills', async (c) => c.json(await source.skills()))
  app.get('/api/runs', async (c) => c.json(await source.runs()))
  app.get('/api/efforts', async (c) => c.json(await source.efforts()))
  app.post('/api/skills/:id/run', async (c) => c.json(await source.runSkill(c.req.param('id'))))
  return app
}
