import { appendFile, mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Run } from '../src/data/types'
import { isMissing } from './fs'

/** A run as the log keeps it: the Run the page sees, plus the exit code. */
export type LoggedRun = Run & { exitCode?: number | null }

export type RunLog = {
  /** Every run, newest first. */
  list(): LoggedRun[]
  /** Records a run's current state. The latest line for an id wins. */
  save(run: LoggedRun): Promise<void>
}

/**
 * Opens the JSON Lines run log, creating its folder if needed. Runs the log still
 * shows as running belonged to a server that stopped, so they are marked failed.
 */
export async function openRunLog(file: string, now: () => Date = () => new Date()): Promise<RunLog> {
  await mkdir(path.dirname(file), { recursive: true })
  const runs = new Map<string, LoggedRun>()
  let text = ''
  try {
    text = await readFile(file, 'utf8')
  } catch (err) {
    if (!isMissing(err)) throw err
  }
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const run = JSON.parse(line) as LoggedRun
      runs.set(run.id, run)
    } catch {
      console.warn(`Skipping a run log line that is not JSON: ${line.slice(0, 80)}`)
    }
  }

  const save = async (run: LoggedRun) => {
    runs.set(run.id, run)
    await appendFile(file, JSON.stringify(run) + '\n')
  }

  for (const run of [...runs.values()]) {
    if (run.status === 'running') await save({ ...run, status: 'failed', endedAt: now().toISOString(), tail: 'server restarted' })
  }

  return {
    list: () => [...runs.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    save,
  }
}
