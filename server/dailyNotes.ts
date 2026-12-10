import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { DailyNotesConfig } from './config'
import type { Day } from './dates'
import { isMissing } from './fs'
import { type Note, parseNote } from './markdown'

export type DailyNote = { day: Day; note: Note }

const TOKEN = /YYYY|MM|DD/g
const TOKEN_PATTERN: Record<string, string> = { YYYY: '(?<y>\\d{4})', MM: '(?<m>\\d{2})', DD: '(?<d>\\d{2})' }
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The vault-relative path of the daily note for a day. */
export function dailyNotePath(cfg: DailyNotesConfig, day: Day): string {
  const [YYYY, MM, DD] = day.split('-')
  const parts: Record<string, string> = { YYYY, MM, DD }
  return path.posix.join(cfg.folder, cfg.filename[0].replace(TOKEN, (t) => parts[t]))
}

const READ_BATCH = 64
const GROUP: Record<string, string> = { YYYY: 'y', MM: 'm', DD: 'd' }

function dayMatcher(filename: string): (rel: string) => Day | null {
  const source = filename.split(TOKEN).map(escape)
  const tokens = filename.match(TOKEN) ?? []
  // A token can repeat (YYYY/YYYY-MM-DD.md); capture it the first time and backreference it after.
  const seen = new Set<string>()
  const capture = (t: string) => (seen.has(t) ? `\\k<${GROUP[t]}>` : (seen.add(t), TOKEN_PATTERN[t]))
  const re = new RegExp('^' + source.map((s, i) => s + (tokens[i] ? capture(tokens[i]) : '')).join('') + '$')
  return (rel) => {
    const g = re.exec(rel)?.groups
    return g ? `${g.y}-${g.m}-${g.d}` : null
  }
}

/** Every daily note in the vault whose day passes the filter, oldest first. Read fresh on each call. */
export async function readDailyNotes(vaultPath: string, cfg: DailyNotesConfig, keep: (day: Day) => boolean): Promise<DailyNote[]> {
  const dir = path.join(vaultPath, cfg.folder)
  let entries: string[]
  try {
    entries = await readdir(dir, { recursive: true })
  } catch (err) {
    if (isMissing(err)) return []
    throw err
  }
  const matchers = cfg.filename.map(dayMatcher)
  const dayOf = (rel: string) => matchers.reduce<Day | null>((day, match) => day ?? match(rel), null)
  const found = entries
    .map((e) => e.split(path.sep).join('/'))
    .map((rel) => ({ rel, day: dayOf(rel) }))
    .filter((e): e is { rel: string; day: Day } => e.day !== null && keep(e.day))
    .sort((a, b) => a.day.localeCompare(b.day))
  const read = async ({ rel, day }: { rel: string; day: Day }): Promise<DailyNote> => ({
    day,
    note: parseNote(await readFile(path.join(dir, rel), 'utf8')),
  })
  // Years of daily notes can outnumber the open-file limit, so read them in batches.
  const notes: DailyNote[] = []
  for (let i = 0; i < found.length; i += READ_BATCH) notes.push(...(await Promise.all(found.slice(i, i + READ_BATCH).map(read))))
  return notes
}
