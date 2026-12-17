import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { ListItem, RootContent } from 'mdast'
import { toString } from 'mdast-util-to-string'
import type { Calendar, CalendarEvent, DataSource, Effort, Meeting, MeetingPrep, NoteStatus, Today } from '../src/data/types'
import type { Config } from './config'
import { dailyNotePath, readDailyNotes } from './dailyNotes'
import { isMissing } from './fs'
import { obsidianLink } from './obsidian'
import { addDays, atTime, type Day, localDay, startOfDay } from './dates'
import { itemText, parseNote, section, wikilinkTargets } from './markdown'

export type VaultConfig = Omit<Config, 'skillsFolder' | 'pinnedSkills'>
export type Clock = () => Date
/** Today as the vault knows it. Big Things and the open task counts come from Todoist. */
export type VaultToday = Omit<Today, 'bigThings' | 'tasks'>
export type VaultSource = { today(): Promise<VaultToday> } & Pick<DataSource, 'efforts' | 'meetingPrep'>

// "09:00 Standup", "2:30 pm – Review", "09:00-09:30: Planning"
const TIMED = /^(\d{1,2}):(\d{2})\s*([ap]\.?m\.?)?(?:\s*[-–—]\s*(\d{1,2}):\d{2}\s*([ap]\.?m\.?)?)?(?:\s*[-–—:|]\s*|\s+)(.+)$/i

function toMeeting(entry: string, day: Day): Meeting {
  const m = TIMED.exec(entry)
  if (!m) return { title: entry }
  let hours = Number(m[1])
  const minutes = Number(m[2])
  let meridiem = m[3]?.[0].toLowerCase()
  if (!meridiem && m[5]) {
    // "2:00–3:00 pm" puts the start in the end's half of the day, unless the range crosses noon or midnight ("11:00–1:00 pm").
    const end = m[5][0].toLowerCase()
    const crosses = hours % 12 > Number(m[4]) % 12
    meridiem = crosses ? (end === 'p' ? 'a' : 'p') : end
  }
  if (meridiem === 'p' && hours < 12) hours += 12
  if (meridiem === 'a' && hours === 12) hours = 0
  if (hours > 23 || minutes > 59) return { title: entry }
  return { title: m[6].trim(), start: atTime(day, hours, minutes) }
}

// "- **9:00am — Standup** | Attendees: …" names the meeting in its leading bold part; the rest is detail.
function entryText(item: ListItem): string {
  const first = item.children[0]
  const lead = first?.type === 'paragraph' ? first.children[0] : undefined
  return lead?.type === 'strong' ? toString(lead) : itemText(item)
}

/** One meeting per subheading under the meetings heading, or per list item when there are no subheadings. */
function meetings(blocks: RootContent[], day: Day): Meeting[] {
  const headings = blocks.filter((n) => n.type === 'heading')
  const entries = headings.length > 0
    ? headings.map((h) => toString(h))
    : blocks.flatMap((n) => (n.type === 'list' ? n.children.map(entryText) : []))
  return entries.map((e) => e.trim()).filter(Boolean).map((e) => toMeeting(e, day))
}

async function noteStatus(file: string): Promise<NoteStatus> {
  const none = { coveredThrough: null, pendingTranscripts: 0 }
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (err) {
    if (isMissing(err)) return none
    throw err
  }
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
  if (typeof e.joinUrl === 'string' && e.joinUrl !== '') event.joinUrl = e.joinUrl
  return event
}

/** calendar.json, when the meeting-prep skill wrote it today. Events it can't read are left out. */
async function readCalendar(file: string, day: Day): Promise<Calendar> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (err) {
    if (isMissing(err)) return null
    throw err
  }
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
async function readMeetingPrep(folder: string, eventId: string): Promise<MeetingPrep | undefined> {
  let files: string[]
  try {
    files = (await readdir(folder)).filter((f) => f.toLowerCase().endsWith('.md'))
  } catch (err) {
    if (isMissing(err)) return undefined
    throw err
  }
  let found: MeetingPrep | undefined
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
    const prep: MeetingPrep = { eventId, markdown: source.replace(/^\n+/, '') }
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
      let files: string[]
      try {
        files = (await readdir(dir)).filter((f) => f.toLowerCase().endsWith('.md'))
      } catch (err) {
        if (isMissing(err)) return []
        throw err
      }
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
        meetings: todayNote ? meetings(section(todayNote.note.tree, config.headings.meetings), day) : [],
        calendar: await readCalendar(path.join(config.vaultPath, config.calendarFile), day),
        note: await noteStatus(path.join(config.vaultPath, config.noteStatusFile)),
        dailyNoteLink: obsidianLink(config.vaultName, dailyNotePath(config.dailyNotes, day)),
      }
    },
    meetingPrep: (eventId) => readMeetingPrep(path.join(config.vaultPath, config.meetingPrepFolder), eventId),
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
