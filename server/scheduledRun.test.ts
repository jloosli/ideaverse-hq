import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SkillConfig } from './config'
import { runScheduled } from './scheduledRun'
import { createSkillRunner } from './skillRunner'

const fakeClaude = [process.execPath, new URL('./fixtures/fake-claude.mjs', import.meta.url).pathname]
const skills: SkillConfig[] = ['write-note', 'crash', 'denied', 'slow'].map((id) => ({ id, label: id, description: id, mode: 'background', prompt: `/${id}`, allowedTools: ['Read'] }))

let dir: string
let runLog: string
beforeEach(() => {
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'hq-scheduled-')))
  runLog = path.join(dir, 'runs.jsonl')
  mkdirSync(path.join(dir, 'vault'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const runner = () => createSkillRunner({ skills: async () => skills, vaultPath: path.join(dir, 'vault'), vaultName: 'V', command: fakeClaude, runLog })
const said: string[] = []
const say = (line: string) => said.push(line)

describe('runScheduled', () => {
  it('waits for the run, records it as scheduled and exits 0 when it succeeds', async () => {
    const r = await runner()
    expect(await runScheduled(r, 'write-note', say)).toBe(0)
    expect((await r.runs())[0]).toMatchObject({ skillId: 'write-note', status: 'ok', trigger: 'schedule' })
  })

  it("exits with claude's code when it fails, and 1 when claude exited 0 but the run failed", async () => {
    const r = await runner()
    expect(await runScheduled(r, 'crash', say)).toBe(2)
    expect(await runScheduled(r, 'denied', say)).toBe(1)
  })

  it('skips and exits 0 when a run of the skill is already going', async () => {
    const server = await runner()
    const clicked = await server.runSkill('slow')
    expect(await runScheduled(await runner(), 'slow', say)).toBe(0)
    expect(said.at(-1)).toMatch(/already running/)
    expect((await server.runs()).filter((r) => r.skillId === 'slow')).toHaveLength(1)
    await server.ended(clicked.id)
  })
})
