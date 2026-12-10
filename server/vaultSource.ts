import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { ListItem, RootContent } from 'mdast'
import { toString } from 'mdast-util-to-string'
import type { Commitment, DataSource, Effort, Meeting, NoteStatus, Today } from '../src/data/types'
import type { Config } from './config'
import { type DailyNote, dailyNotePath, readDailyNotes } from './dailyNotes'
import { isMissing } from './fs'
import { obsidianLink } from './obsidian'
import { addDays, atTime, type Day, localDay, startOfDay } from './dates'
import { itemText, parseNote, section, type Task, tasks, wikilinkTargets } from './markdown'

export type VaultConfig = Omit<Config, 'skillsFolder' | 'pinnedSkills'>
export type Clock = () => Date

// "(from: Weekly Standup)" or "(from: Weekly Standup, due: 6/24)"; the due date is kept as written.
const FROM = /\s*\(from:\s*([^()]*?)(?:,\s*due:\s*([^()]*))?\)\s*$/

function toCommitment(t: Task): Commitment {
  const m = FROM.exec(t.text)
  if (!m) return { text: t.text, source: '' }
  const c: Commitment = { text: t.text.slice(0, m.index).trim(), source: m[1].trim() }
  if (m[2]?.trim()) c.due = m[2].trim()
  return c
}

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
export function vaultSource(config: VaultConfig, now: Clock = () => new Date()): Pick<DataSource, 'today' | 'efforts'> {
  return {
    async today(): Promise<Today> {
      const day = localDay(now())
      // Every note on or after the cutoff counts toward open commitments, future-dated ones too. Today's note is read even when the cutoff is later.
      const notes = await readDailyNotes(config.vaultPath, config.dailyNotes, (d) => d >= config.commitmentsSince || d === day)
      const openIn = (n: DailyNote) => tasks(section(n.note.tree, config.headings.commitments)).filter((t) => t.state === 'open')
      const open = notes.map((n) => ({ day: n.day, tasks: openIn(n) }))
      const counted = open.filter((o) => o.day >= config.commitmentsSince)
      const todayNote = notes.find((n) => n.day === day)
      const bigThings = (open.find((o) => o.day === day)?.tasks ?? []).map(toCommitment)
      return {
        date: startOfDay(day),
        noteExists: todayNote !== undefined,
        openCommitments: counted.reduce((sum, o) => sum + o.tasks.length, 0),
        addedToday: bigThings.length,
        bigThings,
        meetings: todayNote ? meetings(section(todayNote.note.tree, config.headings.meetings), day) : [],
        note: await noteStatus(path.join(config.vaultPath, config.noteStatusFile)),
        dailyNoteLink: obsidianLink(config.vaultName, dailyNotePath(config.dailyNotes, day)),
      }
    },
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
