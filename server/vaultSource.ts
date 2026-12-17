import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Calendar, CalendarEvent, DataSource, Effort, NoteStatus, PrepNote, Today } from '../src/data/types'
import { isWebLink } from '../src/lib/urls'
import type { Config } from './config'
import { dailyNotePath, readDailyNotes } from './dailyNotes'
import { listIfExists, readIfExists } from './fs'
import { obsidianLink } from './obsidian'
import { addDays, type Day, localDay, startOfDay } from './dates'
import { parseNote, wikilinkTargets } from './markdown'

export type VaultConfig = Omit<Config, 'skillsFolder' | 'pinnedSkills'>
export type Clock = () => Date
/** Where the meeting-prep skill writes its prep notes, from the vault root. */
export const PREP_NOTE_FOLDER = '.meeting-prep'

/** Today as the vault knows it. Big Things and the open task counts come from Todoist. */
export type VaultToday = Omit<Today, 'bigThings' | 'tasks'>
export type VaultSource = { today(): Promise<VaultToday> } & Pick<DataSource, 'efforts' | 'prepNote'>

async function noteStatus(file: string): Promise<NoteStatus> {
  const none = { coveredThrough: null, pendingTranscripts: 0 }
  const text = await readIfExists(file)
  if (text === undefined) return none
  try {
    const raw = JSON.parse(text) as { coveredThrough?: unknown; pendingTranscripts?: unknown }
    return {
      coveredThrough: typeof raw.coveredThrough === 'string' ? raw.coveredThrough : null,
      pendingTranscripts: Array.isArray(raw.pendingTranscripts) ? raw.pendingTranscripts.length : 0,
    }
  } catch (err) {
    console.warn(`Could not read the daily-note state file ${file}: ${(err as Error).message}`)
    return none
  }
}

// An ISO time with an offset, as UTC; undefined when it isn't a time.
const utc = (v: unknown) => {
  const t = typeof v === 'string' ? new Date(v) : undefined
  return t && !Number.isNaN(t.getTime()) ? t.toISOString() : undefined
}

function calendarEvent(raw: unknown): CalendarEvent | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const e = raw as Record<string, unknown>
  const start = utc(e.start)
  const end = utc(e.end)
  if (typeof e.id !== 'string' || typeof e.subject !== 'string' || !start || !end) return undefined
  const event: CalendarEvent = { id: e.id, subject: e.subject, start, end, allDay: e.allDay === true, tentative: e.tentative === true }
  // Only a web link: the page links it, so a javascript: URL in the file must not get there.
  if (typeof e.joinUrl === 'string' && isWebLink(e.joinUrl)) event.joinUrl = e.joinUrl
  return event
}

/** calendar.json, when the meeting-prep skill wrote it today. Events it can't read are left out. */
async function readCalendar(file: string, day: Day): Promise<Calendar> {
  const text = await readIfExists(file)
  if (text === undefined) return null
  try {
    const raw = JSON.parse(text) as { readAt?: unknown; date?: unknown; events?: unknown }
    const readAt = utc(raw.readAt)
    if (raw.date !== day || !readAt) return null
    const events = Array.isArray(raw.events) ? raw.events.map(calendarEvent).filter((e) => e !== undefined) : []
    return { readAt, events }
  } catch (err) {
    console.warn(`Could not read the calendar file ${file}: ${(err as Error).message}`)
    return null
  }
}

/**
 * The prep note in folder whose frontmatter eventId is the event's id; the latest prepared when there are several.
 * Matched by frontmatter, never by filename, so the id never becomes part of a path.
 */
async function readPrepNote(folder: string, eventId: string): Promise<PrepNote | undefined> {
  const files = (await listIfExists(folder)).filter((f) => f.toLowerCase().endsWith('.md'))
  let found: PrepNote | undefined
  for (const f of files) {
    let text: string
    try {
      text = await readFile(path.join(folder, f), 'utf8')
    } catch (err) {
      console.warn(`Could not read the prep note ${f}: ${(err as Error).message}`)
      continue
    }
    const { data, source } = parseNote(text)
    if (data.eventId !== eventId) continue
    const prep: PrepNote = { eventId, markdown: source.replace(/^\n+/, '') }
    if (typeof data.subject === 'string') prep.subject = data.subject
    const preparedAt = utc(data.preparedAt)
    if (preparedAt) prep.preparedAt = preparedAt
    if (!found || (prep.preparedAt ?? '') > (found.preparedAt ?? '')) found = prep
  }
  return found
}

// linkKeys: the lower-cased filename and aliases a bare wikilink can name.
// notePath: the lower-cased vault path without .md, for folder-qualified links.
type EffortNote = { name: string; folder: string; file: string; rank: number; linkKeys: string[]; notePath: string }

const linksTo = (effort: EffortNote, target: string) =>
  target.includes('/') ? effort.notePath === target || effort.notePath.endsWith('/' + target) : effort.linkKeys.includes(target)

const rankOf = (v: unknown) => {
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 0
}

const aliasesOf = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [v]).filter((a): a is string => typeof a === 'string' && a.trim() !== '')

async function readEfforts(vaultPath: string, folders: string[]): Promise<EffortNote[]> {
  const lists = await Promise.all(
    folders.map(async (folder) => {
      const dir = path.join(vaultPath, folder)
      const files = (await listIfExists(dir)).filter((f) => f.toLowerCase().endsWith('.md'))
      return Promise.all(
        files.map(async (f) => {
          const { data } = parseNote(await readFile(path.join(dir, f), 'utf8'))
          const name = f.slice(0, -'.md'.length)
          return {
            name,
            folder,
            file: path.posix.join(folder, f),
            rank: rankOf(data.rank),
            linkKeys: [name, ...aliasesOf(data.aliases)].map((n) => n.trim().toLowerCase()),
            notePath: path.posix.join(folder, name).toLowerCase(),
          }
        }),
      )
    }),
  )
  return lists.flat()
}

/** Today and Efforts, read from the vault on every call. */
export function vaultSource(config: VaultConfig, now: Clock = () => new Date()): VaultSource {
  return {
    async today(): Promise<VaultToday> {
      const day = localDay(now())
      const [todayNote] = await readDailyNotes(config.vaultPath, config.dailyNotes, (d) => d === day)
      return {
        date: startOfDay(day),
        noteExists: todayNote !== undefined,
        calendar: await readCalendar(path.join(config.vaultPath, config.calendarFile), day),
        note: await noteStatus(path.join(config.vaultPath, config.noteStatusFile)),
        dailyNoteLink: obsidianLink(config.vaultName, dailyNotePath(config.dailyNotes, day)),
      }
    },
    prepNote: (eventId) => readPrepNote(path.join(config.vaultPath, PREP_NOTE_FOLDER), eventId),
    async efforts(): Promise<Effort[]> {
      const day = localDay(now())
      const windowStart = addDays(day, -29)
      const [efforts, notes] = await Promise.all([
        readEfforts(config.vaultPath, config.effortFolders),
        readDailyNotes(config.vaultPath, config.dailyNotes, (d) => d <= day),
      ])
      const links = notes.map((n) => ({ day: n.day, targets: [...wikilinkTargets(n.note)] }))
      return efforts
        .map((effort) => {
          const { name, folder, rank } = effort
          const linking = links.filter((l) => l.targets.some((t) => linksTo(effort, t)))
          const last = linking.at(-1)
          return {
            name,
            folder,
            link: obsidianLink(config.vaultName, effort.file),
            rank,
            lastTouched: last ? startOfDay(last.day) : null,
            daysActive30: linking.filter((l) => l.day >= windowStart).length,
          }
        })
        .sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name))
    },
  }
}
