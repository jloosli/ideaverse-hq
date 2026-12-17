import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Run } from '../src/data/types'
import type { SkillConfig } from './config'
import { processAlive } from './runLog'
import { createSkillRunner } from './skillRunner'

const fakeClaude = [process.execPath, new URL('./fixtures/fake-claude.mjs', import.meta.url).pathname]

const skill = (id: string, prompt: string): SkillConfig =>
  ({ id, label: id, description: id, mode: 'background', prompt, allowedTools: ['Read', 'Edit'] })

const skills = [
  skill('write-note', '/write-note'),
  skill('edit-quietly', '/edit-quietly'),
  skill('crash', '/crash'),
  skill('denied', '/denied'),
  skill('slow', '/slow'),
  skill('args', '/args'),
  skill('emphasis', '/emphasis'),
  skill('stubborn-tool', '/stubborn-tool'),
  skill('stubborn-tool-slow', '/stubborn-tool-slow'),
]

let dir: string
let vaultPath: string
let runLog: string
beforeEach(() => {
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'hq-runs-')))
  vaultPath = path.join(dir, 'vault')
  runLog = path.join(dir, 'state', 'runs.jsonl')
  mkdirSync(vaultPath)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const runner = () => createSkillRunner({ skills: async () => skills, vaultPath, vaultName: 'Test Vault', command: fakeClaude, runLog })

async function finished(r: Awaited<ReturnType<typeof runner>>, id: string): Promise<Run> {
  return vi.waitFor(async () => {
    const run = (await r.runs()).find((x) => x.id === id)
    if (!run || run.status === 'running') throw new Error('still running')
    return run
  }, { timeout: 5000, interval: 20 })
}

describe('skill runner', () => {
  it('returns a running run straight away, then ends ok with a link to the note the result names', async () => {
    const r = await runner()
    const started = await r.runSkill('write-note')
    expect(started).toMatchObject({ skillId: 'write-note', status: 'running' })
    const run = await finished(r, started.id)
    expect(run.status).toBe('ok')
    expect(run.outputLink).toBe('obsidian://open?vault=Test%20Vault&file=Notes%2FFake%20Output.md')
    expect(run.endedAt).toBeDefined()
    expect(run.tail).toBeUndefined()
  })

  it('links to the note the run wrote most when the result names none by path', async () => {
    const r = await runner()
    const run = await finished(r, (await r.runSkill('edit-quietly')).id)
    expect(run.status).toBe('ok')
    expect(run.outputLink).toBe('obsidian://open?vault=Test%20Vault&file=Calendar%2FToday.md')
  })

  it('reads a note path the result puts in bold', async () => {
    const r = await runner()
    const run = await finished(r, (await r.runSkill('emphasis')).id)
    expect(run.outputLink).toBe('obsidian://open?vault=Test%20Vault&file=Notes%2FPrimary.md')
  })

  it('links the written note when VAULT_PATH is a symlink to the vault', async () => {
    const link = path.join(dir, 'vault-link')
    symlinkSync(vaultPath, link)
    const r = await createSkillRunner({ skills: async () => skills, vaultPath: link, vaultName: 'Test Vault', command: fakeClaude, runLog })
    const run = await finished(r, (await r.runSkill('edit-quietly')).id)
    expect(run.outputLink).toBe('obsidian://open?vault=Test%20Vault&file=Calendar%2FToday.md')
  })

  it('stops its runs when the server shuts down, and records them as failed', async () => {
    const r = await runner()
    const started = await r.runSkill('slow')
    await r.stop()
    const run = (await r.runs()).find((x) => x.id === started.id)!
    expect(run).toMatchObject({ status: 'failed' })
    expect(run.tail).toMatch(/HQ stopped/)
  })

  it('starts no new run once the server is shutting down', async () => {
    const r = await runner()
    const starting = r.runSkill('slow') // still writing its first log line when stop() begins
    await r.stop()
    await expect(starting).rejects.toThrow(/shutting down/)
    await expect(r.runSkill('write-note')).rejects.toThrow(/shutting down/)
    expect((await r.runs()).every((x) => x.status !== 'running')).toBe(true)
  })

  it('shows a run as ended even when its last line could not be logged', async () => {
    const r = await runner()
    const started = await r.runSkill('slow')
    chmodSync(runLog, 0o444)
    const run = await finished(r, started.id)
    chmodSync(runLog, 0o644)
    expect(run.status).toBe('ok')
  })

  it('fails a run that exits non-zero and keeps the last 40 lines of its output', async () => {
    const r = await runner()
    const run = await finished(r, (await r.runSkill('crash')).id)
    expect(run.status).toBe('failed')
    const lines = run.tail!.split('\n')
    expect(lines).toHaveLength(40)
    expect(run.tail).toContain('fatal: something broke')
    expect(run.tail).toContain('exited with code 2')
    expect(run.tail).not.toContain('progress line 20\n')
    expect(run.outputLink).toBeUndefined()
  })

  it('saves the full output of a failed run to a file HQ serves, and links it', async () => {
    const r = await runner()
    const run = await finished(r, (await r.runSkill('crash')).id)
    expect(run.logLink).toBe(`/api/runs/${run.id}/log`)
    const output = await r.runOutput(run.id)
    expect(output).toContain('progress line 1\n')
    expect(output).toContain('progress line 60')
    expect(output).toContain('exited with code 2')
    expect(readFileSync(path.join(dir, 'state', 'run-output', `${run.id}.log`), 'utf8')).toBe(output)
  })

  it('saves the full output of a run that worked too', async () => {
    const r = await runner()
    const run = await finished(r, (await r.runSkill('write-note')).id)
    expect(run.logLink).toBe(`/api/runs/${run.id}/log`)
    expect(await r.runOutput(run.id)).toContain('→ Write Notes/Fake Output.md')
  })

  it('has no output for a run id it has no file for', async () => {
    const r = await runner()
    expect(await r.runOutput('no-such-run')).toBeUndefined()
    expect(await r.runOutput('../runs.jsonl')).toBeUndefined()
  })

  it('deletes output files older than 30 days', async () => {
    const outputDir = path.join(dir, 'state', 'run-output')
    mkdirSync(outputDir, { recursive: true })
    const old = path.join(outputDir, 'old.log')
    const recent = path.join(outputDir, 'recent.log')
    writeFileSync(old, 'old')
    writeFileSync(recent, 'recent')
    const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000)
    utimesSync(old, daysAgo(31), daysAgo(31))
    utimesSync(recent, daysAgo(29), daysAgo(29))
    await runner()
    expect(existsSync(old)).toBe(false)
    expect(existsSync(recent)).toBe(true)
  })

  it('fails a run that was denied a tool and names the tool', async () => {
    const r = await runner()
    const run = await finished(r, (await r.runSkill('denied')).id)
    expect(run.status).toBe('failed')
    expect(run.tail).toMatch(/Denied tool: Bash/)
  })

  it('returns the running run when the skill is started again', async () => {
    const r = await runner()
    const first = await r.runSkill('slow')
    const second = await r.runSkill('slow')
    expect(second.id).toBe(first.id)
    await finished(r, first.id)
    expect((await r.runSkill('slow')).id).not.toBe(first.id)
  })

  it('runs claude in the vault with the prompt, stream-json and the allowed tools', async () => {
    const r = await runner()
    expect((await finished(r, (await r.runSkill('args')).id)).status).toBe('ok')
    // The fake writes its arguments into its working directory, so finding them in the vault checks the cwd too.
    const args = JSON.parse(readFileSync(path.join(vaultPath, '.fake-claude-args.json'), 'utf8'))
    expect(args).toEqual(['-p', '/args', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'dontAsk', '--allowedTools', 'Read', 'Edit'])
  })

  it('adds the run input to the prompt and keeps it in the run log', async () => {
    const r = await runner()
    const started = await r.runSkill('args', '  Weekly standup at 9:00  ')
    expect(started).toMatchObject({ input: 'Weekly standup at 9:00' })
    expect(await finished(r, started.id)).toMatchObject({ status: 'ok', input: 'Weekly standup at 9:00' })
    const args = JSON.parse(readFileSync(path.join(vaultPath, '.fake-claude-args.json'), 'utf8'))
    expect(args[1]).toBe('/args\n\nWork on this: Weekly standup at 9:00')
    const reopened = await runner()
    expect((await reopened.runs('args'))[0]).toMatchObject({ input: 'Weekly standup at 9:00' })
  })

  it('treats blank input as no input', async () => {
    const r = await runner()
    const run = await finished(r, (await r.runSkill('args', '   ')).id)
    expect(run.input).toBeUndefined()
    const args = JSON.parse(readFileSync(path.join(vaultPath, '.fake-claude-args.json'), 'utf8'))
    expect(args[1]).toBe('/args')
  })

  it('fails a run whose command cannot start, and says so', async () => {
    const r = await createSkillRunner({ skills: async () => skills, vaultPath, vaultName: 'V', command: [path.join(dir, 'no-such-claude')], runLog })
    const run = await finished(r, (await r.runSkill('write-note')).id)
    expect(run.status).toBe('failed')
    expect(run.tail).toMatch(/Could not start .*no-such-claude/)
  })

  it('keeps runs across a restart, newest first', async () => {
    const before = await runner()
    const older = await finished(before, (await before.runSkill('write-note')).id)
    const newer = await finished(before, (await before.runSkill('crash')).id)
    const after = await runner()
    expect((await after.runs()).map((r) => r.id)).toEqual([newer.id, older.id])
    expect((await after.runs())[1]).toEqual(older)
  })

  it('keeps new runs readable after a crash left half a line at the end of the log', async () => {
    mkdirSync(path.dirname(runLog), { recursive: true })
    writeFileSync(runLog, '{"id":"half-writ')
    const r = await runner()
    const started = await r.runSkill('write-note')
    await finished(r, started.id)
    expect((await (await runner()).runs()).find((x) => x.id === started.id)?.status).toBe('ok')
  })

  it('does not hold a skill as running when the run could not be logged', async () => {
    const r = await runner()
    mkdirSync(path.dirname(runLog), { recursive: true })
    writeFileSync(runLog, '')
    chmodSync(runLog, 0o444)
    await expect(r.runSkill('write-note')).rejects.toThrow()
    chmodSync(runLog, 0o644)
    const run = await finished(r, (await r.runSkill('write-note')).id)
    expect(run.status).toBe('ok')
  })

  it('lists one skill\'s runs even when other skills have run more often since', async () => {
    const line = (id: string, skillId: string, minute: number) =>
      JSON.stringify({ id, skillId, status: 'ok', startedAt: `2026-03-15T10:${String(minute).padStart(2, '0')}:00.000Z`, exitCode: 0 })
    const busy = Array.from({ length: 25 }, (_, i) => line(`busy-${i}`, 'write-note', i + 10))
    mkdirSync(path.dirname(runLog), { recursive: true })
    writeFileSync(runLog, [line('rare', 'crash', 1), ...busy].join('\n') + '\n')
    const r = await runner()
    expect((await r.runs()).map((x) => x.id)).not.toContain('rare')
    expect((await r.runs('crash')).map((x) => x.id)).toEqual(['rare'])
    expect((await r.runs('write-note')).every((x) => x.skillId === 'write-note')).toBe(true)
  })

  it('refuses to run a terminal skill in the background', async () => {
    const terminal: SkillConfig = { id: 'chat', label: 'Chat', description: 'chat', mode: 'terminal', prompt: '/write-note' }
    const r = await createSkillRunner({ skills: async () => [terminal], vaultPath, vaultName: 'V', command: fakeClaude, runLog })
    await expect(r.start('chat', { trigger: 'schedule' })).rejects.toThrow(/Chat runs in the terminal/)
    expect(await r.runs()).toEqual([])
  })

  it('starts one run when the skill is clicked twice at once', async () => {
    const r = await runner()
    const [a, b] = await Promise.all([r.runSkill('slow'), r.runSkill('slow')])
    expect(b.id).toBe(a.id)
    await finished(r, a.id)
  })

  it('ends a run whose claude exited while a tool that ignores SIGTERM holds its output', async () => {
    const r = await runner()
    const run = await r.ended((await r.runSkill('stubborn-tool')).id)
    expect(run.status).toBe('ok')
    expect(processAlive(Number(readFileSync(path.join(vaultPath, '.tool-pid'), 'utf8')), new Date(0).toISOString())).toBe(false)
  }, 10_000)

  it('waits for a stubborn tool to be killed before stop() resolves', async () => {
    const r = await runner()
    await r.runSkill('stubborn-tool-slow')
    const pidFile = path.join(vaultPath, '.tool-pid')
    await vi.waitFor(() => readFileSync(pidFile, 'utf8'), { timeout: 3000 })
    await r.stop()
    expect(processAlive(Number(readFileSync(pidFile, 'utf8')), new Date(0).toISOString())).toBe(false)
  }, 10_000)

  it('keeps a failed scheduled run in the list after twenty later runs of other skills', async () => {
    const line = (id: string, skillId: string, minute: number, trigger: string, status = 'ok') =>
      JSON.stringify({ id, skillId, status, trigger, startedAt: `2026-03-15T10:${String(minute).padStart(2, '0')}:00.000Z` })
    mkdirSync(path.dirname(runLog), { recursive: true })
    const later = Array.from({ length: 25 }, (_, i) => line(`click-${i}`, 'write-note', i + 10, 'click'))
    writeFileSync(runLog, [line('morning', 'crash', 1, 'schedule', 'failed'), ...later].join('\n') + '\n')
    const runs = await (await runner()).runs()
    expect(runs.map((x) => x.id)).toContain('morning')
  })

  it('lists a run that another process started on the same log', async () => {
    const server = await runner()
    const command = await runner()
    const started = await command.runSkill('slow')
    expect((await server.runs()).find((r) => r.id === started.id)).toMatchObject({ status: 'running' })
    await finished(server, started.id)
  })

  it('returns the run another process started when the skill is started again', async () => {
    const server = await runner()
    const command = await runner()
    const { run: scheduled } = await command.start('slow', { trigger: 'schedule' })
    const clicked = await server.runSkill('slow')
    expect(clicked).toMatchObject({ id: scheduled.id, trigger: 'schedule' })
    await finished(server, scheduled.id)
  })

  it('records whether a click or the schedule started a run', async () => {
    const r = await runner()
    expect(await r.runSkill('write-note')).toMatchObject({ trigger: 'click' })
    const { run: scheduled } = await r.start('emphasis', { trigger: 'schedule' })
    expect(await finished(r, scheduled.id)).toMatchObject({ status: 'ok', trigger: 'schedule' })
  })

  it('leaves a run alone while the process running it is alive', async () => {
    const before = await runner()
    const live = await before.runSkill('slow')
    const after = await runner() // a restarted server over the same log while the run is still going
    expect((await after.runs()).find((r) => r.id === live.id)).toMatchObject({ status: 'running' })
    expect((await finished(after, live.id)).status).toBe('ok')
  })

  it('marks a run failed when its process id now belongs to a process that started later', async () => {
    mkdirSync(path.dirname(runLog), { recursive: true })
    // This test's own process is alive, but it started long after this run.
    writeFileSync(runLog, JSON.stringify({ id: 'reused', skillId: 'slow', status: 'running', startedAt: '2026-03-15T10:00:00.000Z', pid: process.pid }) + '\n')
    expect((await (await runner()).runs())[0]).toMatchObject({ id: 'reused', status: 'failed' })
  })

  it('marks a run failed when the process running it is gone', async () => {
    const gone = spawnSync(process.execPath, ['-e', '']).pid
    const line = (pid?: number) =>
      JSON.stringify({ id: `run-${pid ?? 'old'}`, skillId: 'slow', status: 'running', startedAt: '2026-03-15T10:00:00.000Z', ...(pid ? { pid } : {}) })
    mkdirSync(path.dirname(runLog), { recursive: true })
    writeFileSync(runLog, [line(gone), line()].join('\n') + '\n')
    const runs = await (await runner()).runs()
    // A line from before runs recorded their process counts as gone too.
    for (const id of [`run-${gone}`, 'run-old']) {
      expect(runs.find((r) => r.id === id)).toMatchObject({ status: 'failed', tail: 'The process running it stopped before it finished.' })
    }
  })
})
