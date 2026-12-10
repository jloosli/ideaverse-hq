import { execFileSync } from 'node:child_process'
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Run } from '../src/data/types'
import { isMissing } from './fs'

/**
 * A run as the log keeps it: the Run the page sees, plus the exit code and the id of the
 * process that started it and will record its end.
 */
export type LoggedRun = Run & { exitCode?: number | null; pid?: number }

/**
 * Whether the process that started a run at startedAt is still running. After a restart the id can
 * belong to a new process, so a process that started after the run doesn't count.
 */
export function processAlive(pid: number, startedAt: string): boolean {
  try {
    process.kill(pid, 0)
  } catch (err) {
    // EPERM: the process exists but belongs to someone else.
    if ((err as NodeJS.ErrnoException).code !== 'EPERM') return false
  }
  try {
    const began = Date.parse(execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' }).trim())
    // lstart is to the second.
    return Number.isNaN(began) || began <= Date.parse(startedAt) + 1000
  } catch {
    return false // ps found no such process
  }
}

export type RunLog = {
  /** Every run, newest first, including runs other processes wrote to the log. Marks failed, in the log too, any run whose process is gone. */
  list(): Promise<LoggedRun[]>
  /** Records a run's current state. The latest line for an id wins. */
  save(run: LoggedRun): Promise<void>
}

async function readText(file: string): Promise<string> {
  try {
    return await readFile(file, 'utf8')
  } catch (err) {
    if (isMissing(err)) return ''
    throw err
  }
}

/**
 * Opens the JSON Lines run log, creating its folder if needed. The server and the run-one-skill
 * command both write to it, so each list reads the file again. A run still showing as running
 * whose process is gone can't record its end, so it is marked failed.
 */
export async function openRunLog(file: string, { isAlive = processAlive }: { isAlive?: (pid: number, startedAt: string) => boolean } = {}): Promise<RunLog> {
  await mkdir(path.dirname(file), { recursive: true })
  // Runs this process saved. They win over the file, so a run that ended shows as ended even if its line wasn't written.
  const own = new Map<string, LoggedRun>()

  const read = async () => {
    const runs = new Map<string, LoggedRun>()
    const lines = (await readText(file)).split('\n')
    // The last piece has no newline yet: another process may be writing it.
    lines.pop()
    for (const line of lines) {
      if (!line.trim()) continue
      try {
        const run = JSON.parse(line) as LoggedRun
        runs.set(run.id, run)
      } catch {
        console.warn(`Skipping a run log line that is not JSON: ${line.slice(0, 80)}`)
      }
    }
    for (const [id, run] of own) runs.set(id, run)
    return runs
  }

  // A crash can leave half a line at the end. End it, so the next line starts clean.
  const text = await readText(file)
  if (text && !text.endsWith('\n')) await appendFile(file, '\n')

  const save = async (run: LoggedRun) => {
    // A run that has ended shows as ended even if its line can't be written.
    // A new run shows only once its line is on disk.
    if (run.status !== 'running') own.set(run.id, run)
    await appendFile(file, JSON.stringify(run) + '\n')
    own.set(run.id, run)
  }

  const list = async () => {
    const runs = await read()
    for (const run of runs.values()) {
      if (run.status !== 'running' || own.has(run.id) || (run.pid !== undefined && isAlive(run.pid, run.startedAt))) continue
      // The process may have recorded its result and exited since the log was read.
      const latest = (await read()).get(run.id)
      if (latest && latest.status !== 'running') {
        runs.set(run.id, latest)
        continue
      }
      const failed: LoggedRun = { ...run, status: 'failed', endedAt: new Date().toISOString(), tail: 'The process running it stopped before it finished.' }
      await save(failed)
      runs.set(run.id, failed)
    }
    return [...runs.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  }

  await list()
  return { list, save }
}
