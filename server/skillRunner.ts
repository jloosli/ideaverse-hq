import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createWriteStream, type WriteStream } from 'node:fs'
import { mkdir, readdir, realpath, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import type { Run, RunTrigger } from '../src/data/types'
import type { SkillConfig } from './config'
import { type LoggedRun, openRunLog } from './runLog'
import { isMissing, readIfExists } from './fs'
import { obsidianLink } from './obsidian'
import { failedScheduledRuns } from '../src/lib/runs'

export type SkillRunnerOptions = {
  /** The skills defined in the vault, read fresh on each call. */
  skills: () => Promise<SkillConfig[]>
  vaultPath: string
  vaultName: string
  /** The program and any leading arguments that stand for `claude`. Tests pass a fake. */
  command: string[]
  runLog: string
}

// How many lines of output a failed run keeps in the run log. Its full output is in its output file.
const TAIL_LINES = 40
// How long a run's output file is kept.
const OUTPUT_DAYS = 30
// How long a run's process group gets to end after SIGTERM, before SIGKILL.
const KILL_AFTER_MS = 3000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
// How many runs /api/runs returns.
const LIST_LIMIT = 20

const publicRun = (logged: LoggedRun): Run => {
  const run = { ...logged }
  delete run.exitCode
  delete run.pid
  return run
}

/**
 * The prompt claude gets for a run: the skill's prompt, plus the run input on its own line when there is any.
 * Blank input counts as none, so the result is undefined input.
 */
export function promptWithInput(prompt: string, input?: string): { prompt: string; input?: string } {
  const text = input?.trim()
  return text ? { prompt: `${prompt}\n\nWork on this: ${text}`, input: text } : { prompt }
}

/** The folder beside the run log that holds each run's full output, one file per run id. */
const outputDirFor = (runLog: string) => path.join(path.dirname(runLog), 'run-output')

/** Deletes output files older than OUTPUT_DAYS. */
async function pruneOutput(dir: string) {
  const cutoff = Date.now() - OUTPUT_DAYS * 24 * 60 * 60 * 1000
  for (const name of await readdir(dir)) {
    if (!name.endsWith('.log')) continue
    const file = path.join(dir, name)
    try {
      if ((await stat(file)).mtimeMs < cutoff) await rm(file, { force: true })
    } catch (err) {
      if (!isMissing(err)) throw err
    }
  }
}

/** Starts background skills as `claude -p` in the vault and keeps their runs in the run log, and each run's full output in a file beside it. */
export async function createSkillRunner(opts: SkillRunnerOptions) {
  const log = await openRunLog(opts.runLog)
  const outputDir = outputDirFor(opts.runLog)
  await mkdir(outputDir, { recursive: true })
  const prune = () => pruneOutput(outputDir).catch((e) => console.warn(`Could not delete old run output: ${(e as Error).message}`))
  await prune()
  // Run ids are UUIDs the runner made. Anything else names no output file, and can't climb out of the folder.
  const outputPath = (runId: string) => path.join(outputDir, `${runId}.log`)
  const outputFile = (runId: string) => (/^[\w-]+$/.test(runId) ? outputPath(runId) : undefined)
  const hasOutput = async (runId: string) => {
    const file = outputFile(runId)
    if (!file) return false
    try {
      await stat(file)
      return true
    } catch {
      return false
    }
  }
  const withLogLink = async (run: Run): Promise<Run> => ((await hasOutput(run.id)) ? { ...run, logLink: `/api/runs/${run.id}/log` } : run)
  // claude reports real paths, so compare against the vault's real path, not a symlink to it.
  const vaultPath = await realpath(opts.vaultPath)
  const running = new Map<string, LoggedRun>() // by skill id, runs this runner started
  // A run of the skill that another process (the server or the run-one-skill command) is running.
  // Two processes starting the same skill in the same instant can both start it; the schedule and a click rarely meet that closely.
  const runningElsewhere = async (skillId: string) => (await log.list()).find((r) => r.skillId === skillId && r.status === 'running')
  const children = new Map<string, { kill: () => void; ended: Promise<void> }>() // by run id
  let stopping = false

  async function finish(run: LoggedRun, progress: Progress, output: WriteStream, exitCode: number | null, startError?: Error) {
    const denied = [...progress.denied]
    const ok = !startError && exitCode === 0 && !progress.isError && denied.length === 0
    const ended: LoggedRun = { ...run, status: ok ? 'ok' : 'failed', endedAt: new Date().toISOString(), exitCode }
    if (ok) {
      const note = await outputNote(vaultPath, progress, Date.parse(run.startedAt))
      if (note) ended.outputLink = obsidianLink(opts.vaultName, note)
    } else {
      const lines = [...progress.lines]
      if (startError) lines.push(`Could not start ${opts.command[0]}: ${startError.message}`)
      else if (stopping) lines.push('Stopped: HQ stopped before the run finished')
      else if (exitCode !== 0) lines.push(`claude exited with code ${exitCode}`)
      for (const tool of denied) lines.push(`Denied tool: ${tool}. Add it to metadata.hq.allowedTools in this skill's SKILL.md.`)
      for (const line of lines.slice(progress.lines.length)) output.write(line + '\n')
      ended.tail = lines.slice(-TAIL_LINES).join('\n')
    }
    await new Promise<void>((done) => output.end(done))
    running.delete(run.skillId)
    await log.save(ended)
  }

  return {
    /** Stops every run this runner started and records it as failed. Call before the process exits. */
    async stop() {
      stopping = true
      const live = [...children.values()]
      live.forEach((c) => c.kill())
      await Promise.all(live.map((c) => c.ended))
    },

    /** The latest runs, newest first. Without a skill id, also any scheduled failure Today still shows, however old. */
    async runs(skillId?: string): Promise<Run[]> {
      const all = await log.list()
      const latest = all.filter((r) => skillId === undefined || r.skillId === skillId).slice(0, LIST_LIMIT)
      if (skillId === undefined) for (const failed of failedScheduledRuns(all)) if (!latest.includes(failed)) latest.push(failed)
      return Promise.all(latest.map((r) => withLogLink(publicRun(r))))
    },

    /** A run's full output, or undefined when it has no output file (a terminal run, a run older than 30 days). */
    async runOutput(runId: string): Promise<string | undefined> {
      const file = outputFile(runId)
      return file && readIfExists(file)
    },

    /** Starts a run from a click. input says what the run works on. */
    runSkill: async (skillId: string, input?: string): Promise<Run> => (await start(skillId, { input })).run,

    /**
     * Starts a run of the skill, or returns the run of it already going in this or another process, with started false.
     * A run already going keeps its own input.
     */
    start,

    /** The run once it has ended, with its exit code. Only for a run this runner started. */
    async ended(runId: string): Promise<LoggedRun> {
      await children.get(runId)?.ended
      const run = (await log.list()).find((r) => r.id === runId)
      if (!run || run.status === 'running') throw new Error(`Run ${runId} was not started here`)
      return run
    },
  }

  async function start(skillId: string, { trigger = 'click', input }: { trigger?: RunTrigger; input?: string } = {}): Promise<{ run: Run; started: boolean }> {
    if (stopping) throw new Error('HQ is shutting down')
    const existing = running.get(skillId) ?? (await runningElsewhere(skillId))
    if (existing) return { run: publicRun(existing), started: false }
    const skill = (await opts.skills()).find((s) => s.id === skillId)
    if (!skill) throw new Error(`No skill with id "${skillId}"`)
    // A terminal skill expects someone to answer it, so it never runs as claude -p.
    if (skill.mode !== 'background') throw new Error(`${skill.label} runs in the terminal, not in the background`)
    // Another click or process may have started it while the skills were read.
    // Check this runner's own runs last, with no await between the check and running.set below.
    const elsewhere = await runningElsewhere(skillId)
    const started = running.get(skillId) ?? elsewhere
    if (started) return { run: publicRun(started), started: false }

    const prompt = promptWithInput(skill.prompt, input)
    const run: LoggedRun = { id: randomUUID(), skillId, status: 'running', trigger, startedAt: new Date().toISOString(), pid: process.pid }
    if (prompt.input !== undefined) run.input = prompt.input
    running.set(skillId, run)
    try {
      await log.save(run)
    } catch (err) {
      running.delete(skillId)
      throw err
    }
    // stop() may have begun while the line was being written. Don't start a claude it won't wait for.
    if (stopping) {
      running.delete(skillId)
      await log.save({ ...run, status: 'failed', endedAt: new Date().toISOString(), tail: 'Stopped: HQ stopped before the run finished' })
      throw new Error('HQ is shutting down')
    }

    const [program, ...lead] = opts.command
    // dontAsk denies any tool not in allowedTools, whatever the user's default permission mode is.
    const args = [...lead, '-p', prompt.prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'dontAsk']
    if (skill.allowedTools?.length) args.push('--allowedTools', ...skill.allowedTools)
    // No shell: the prompt and tool list go to claude as plain arguments.
    // detached: claude leads its own process group, which holds the tools it starts. Stopping signals the whole group.
    const child = spawn(program, args, { cwd: vaultPath, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    const signalGroup = (sig: NodeJS.Signals) => {
      try {
        if (child.pid !== undefined) process.kill(-child.pid, sig)
      } catch {
        // the group is gone
      }
    }
    const groupAlive = () => {
      try {
        return child.pid !== undefined && (process.kill(-child.pid, 0), true)
      } catch {
        return false
      }
    }
    // The group can outlive claude, and a member holding claude's stdout keeps 'close' from firing.
    // SIGTERM the group, then SIGKILL whatever ignores it. Runs once, from a stop or claude's exit.
    let ending: Promise<void> | undefined
    const endGroup = () =>
      (ending ??= (async () => {
        signalGroup('SIGTERM')
        const deadline = Date.now() + KILL_AFTER_MS
        while (groupAlive() && Date.now() < deadline) await sleep(50)
        if (!groupAlive()) return
        signalGroup('SIGKILL')
        const gone = Date.now() + KILL_AFTER_MS
        while (groupAlive() && Date.now() < gone) await sleep(50)
      })())
    void prune()
    // Every readable line goes to the run's output file as it arrives.
    const output = createWriteStream(outputPath(run.id))
    output.on('error', (e) => console.warn(`Could not write the output of run ${run.id}: ${e.message}`))
    const progress = new Progress(vaultPath, (line) => output.write(line + '\n'))
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => progress.stdout(chunk))
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => progress.stderr(chunk))
    let settled = false
    let ended!: () => void
    children.set(run.id, { kill: () => void endGroup(), ended: new Promise((done) => (ended = done)) })
    const settle = (code: number | null, err?: Error) => {
      if (settled) return
      settled = true
      progress.flush()
      // The run is over only once its whole group has ended.
      endGroup()
        .then(() => finish(run, progress, output, code, err))
        .catch((e) => console.error(`Could not record run ${run.id}: ${(e as Error).message}`))
        .finally(() => {
          children.delete(run.id)
          ended()
        })
    }
    // Once claude exits, end what it left in its group, so the streams close and 'close' fires.
    child.once('exit', () => void endGroup())
    child.once('error', (err) => settle(null, err))
    child.once('close', (code) => settle(code))
    return { run: publicRun(run), started: true }
  }
}

type ContentBlock = { type?: string; id?: string; tool_use_id?: string; text?: string; name?: string; input?: { file_path?: unknown }; is_error?: boolean; content?: unknown }
type StreamEvent = {
  type?: string
  message?: { content?: ContentBlock[] }
  result?: string
  is_error?: boolean
  permission_denials?: { tool_name?: string }[]
}

const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit'])

/** Follows claude's stream-json output: readable lines for the tail, the notes it wrote, and the final result. */
class Progress {
  lines: string[] = []
  denied = new Set<string>()
  written = new Map<string, number>() // vault path → number of writes that worked, in first-write order
  private pendingWrites = new Map<string, string>() // tool_use id → vault path, until its result arrives
  result = ''
  isError = false
  private partial = { out: '', err: '' }
  private vaultPath: string
  private onLine: (line: string) => void

  constructor(vaultPath: string, onLine: (line: string) => void) {
    this.vaultPath = vaultPath
    this.onLine = onLine
  }

  stdout(chunk: string) {
    this.feed('out', chunk, (line) => this.event(line))
  }

  stderr(chunk: string) {
    this.feed('err', chunk, (line) => this.add(line))
  }

  flush() {
    if (this.partial.out) this.event(this.partial.out)
    if (this.partial.err) this.add(this.partial.err)
    this.partial = { out: '', err: '' }
  }

  private feed(which: 'out' | 'err', chunk: string, onLine: (line: string) => void) {
    const parts = (this.partial[which] + chunk).split('\n')
    this.partial[which] = parts.pop() ?? ''
    parts.forEach(onLine)
  }

  private add(text: string) {
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      this.lines.push(line)
      this.onLine(line)
    }
    // Keep memory bounded on long runs; the tail only needs the end.
    if (this.lines.length > TAIL_LINES * 4) this.lines.splice(0, this.lines.length - TAIL_LINES)
  }

  private event(line: string) {
    let e: StreamEvent
    try {
      e = JSON.parse(line) as StreamEvent
    } catch {
      this.add(line)
      return
    }
    if (typeof e !== 'object' || e === null) return this.add(line)
    for (const block of e.message?.content ?? []) {
      if (block.type === 'text' && block.text) this.add(block.text)
      if (block.type === 'tool_use' && block.name) {
        const file = typeof block.input?.file_path === 'string' ? this.inVault(block.input.file_path) : undefined
        this.add(`→ ${block.name}${file ? ` ${file}` : ''}`)
        if (file && block.id && WRITE_TOOLS.has(block.name) && file.toLowerCase().endsWith('.md')) this.pendingWrites.set(block.id, file)
      }
      if (block.type === 'tool_result') {
        const file = block.tool_use_id ? this.pendingWrites.get(block.tool_use_id) : undefined
        if (block.tool_use_id) this.pendingWrites.delete(block.tool_use_id)
        if (block.is_error) this.add(`✗ ${typeof block.content === 'string' ? block.content : JSON.stringify(block.content)}`)
        else if (file) this.written.set(file, (this.written.get(file) ?? 0) + 1)
      }
    }
    if (e.type === 'result') {
      this.result = typeof e.result === 'string' ? e.result : ''
      this.isError = e.is_error === true
      if (this.result) this.add(this.result)
      for (const d of e.permission_denials ?? []) if (d.tool_name) this.denied.add(d.tool_name)
    }
  }

  /** The vault-relative path for a file inside the vault, else undefined. */
  inVault(file: string): string | undefined {
    const rel = path.relative(this.vaultPath, path.resolve(this.vaultPath, file))
    return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(path.sep).join('/') : undefined
  }
}

/**
 * The note a successful run produced: a note the result names by path that changed
 * during the run, or else the note the run wrote to most.
 */
async function outputNote(vaultPath: string, progress: Progress, startedAt: number): Promise<string | undefined> {
  const modified = async (note: string) => {
    try {
      return (await stat(path.join(vaultPath, note))).mtimeMs >= startedAt - 1000
    } catch {
      return false // not there, so not a note the run wrote
    }
  }
  for (const named of namedNotes(progress)) if (await modified(named)) return named
  // Most writes first; the sort is stable, so ties keep first-write order.
  const byWrites = [...progress.written].sort((a, b) => b[1] - a[1]).map(([file]) => file)
  for (const file of byWrites) if (await modified(file)) return file
  return undefined
}

// Paths ending in .md that the result text names, vault-relative. Names can hold spaces,
// so try every start on the line, longest first, and let the caller check which exist.
function namedNotes(progress: Progress): string[] {
  const found: string[] = []
  for (const line of progress.result.split('\n')) {
    for (const m of line.matchAll(/\.md\b/gi)) {
      const before = line.slice(0, m.index + 3)
      const starts = [0, ...[...before.matchAll(/[\s`'"([:→*]/g)].map((s) => s.index + 1)]
      for (const start of starts) {
        const candidate = progress.inVault(before.slice(start).trim())
        if (candidate && !found.includes(candidate)) found.push(candidate)
      }
    }
  }
  return found
}
