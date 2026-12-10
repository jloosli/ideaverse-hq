import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openRunLog } from './runLog'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'hq-runlog-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('openRunLog', () => {
  it('keeps the result a run recorded just before its process exited', async () => {
    const file = path.join(dir, 'runs.jsonl')
    const run = { id: 'r', skillId: 's', status: 'running', startedAt: '2026-03-15T10:00:00.000Z', pid: 999999 }
    writeFileSync(file, JSON.stringify(run) + '\n')
    // The owner writes its result and exits between the log being read and its process being checked.
    const isAlive = () => {
      appendFileSync(file, JSON.stringify({ ...run, status: 'ok', endedAt: '2026-03-15T10:02:00.000Z' }) + '\n')
      return false
    }
    const log = await openRunLog(file, { isAlive })
    expect((await log.list())[0]).toMatchObject({ id: 'r', status: 'ok' })
  })
})
