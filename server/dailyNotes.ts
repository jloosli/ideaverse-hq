import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Day } from './dates'
import { type Note, parseNote } from './markdown'

export type DailyNotesConfig = { folder: string; filename: string }
export type DailyNote = { day: Day; path: string; note: Note }

const TOKEN = /YYYY|MM|DD/g
const TOKEN_PATTERN: Record<string, string> = { YYYY: '(?<y>\\d{4})', MM: '(?<m>\\d{2})', DD: '(?<d>\\d{2})' }
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The vault-relative path of the daily note for a day. */
export function dailyNotePath(cfg: DailyNotesConfig, day: Day): string {
  const [YYYY, MM, DD] = day.split('-')
  const parts: Record<string, string> = { YYYY, MM, DD }
  return path.posix.join(cfg.folder, cfg.filename.replace(TOKEN, (t) => parts[t]))
}

function dayMatcher(filename: string): (rel: string) => Day | null {
  const source = filename.split(TOKEN).map(escape)
  const tokens = filename.match(TOKEN) ?? []
  const re = new RegExp('^' + source.map((s, i) => s + (tokens[i] ? TOKEN_PATTERN[tokens[i]] : '')).join('') + '$')
  return (rel) => {
    const g = re.exec(rel)?.groups
    return g ? `${g.y}-${g.m}-${g.d}` : null
  }
}

/** Every daily note in the vault whose day passes the filter, oldest first. Read fresh on each call. */
export async function readDailyNotes(vaultPath: string, cfg: DailyNotesConfig, keep: (day: Day) => boolean = () => true): Promise<DailyNote[]> {
  const dir = path.join(vaultPath, cfg.folder)
  let entries: string[]
  try {
    entries = await readdir(dir, { recursive: true })
  } catch (err) {
    if ((err as { code?: string }).code === 'ENOENT') return []
    throw err
  }
  const dayOf = dayMatcher(cfg.filename)
  const found = entries
    .map((e) => e.split(path.sep).join('/'))
    .map((rel) => ({ rel, day: dayOf(rel) }))
    .filter((e): e is { rel: string; day: Day } => e.day !== null && keep(e.day))
    .sort((a, b) => a.day.localeCompare(b.day))
  return Promise.all(
    found.map(async ({ rel, day }) => ({
      day,
      path: path.posix.join(cfg.folder, rel),
      note: parseNote(await readFile(path.join(dir, rel), 'utf8')),
    })),
  )
}
