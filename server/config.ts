import { readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import type { Skill } from '../src/data/types'

export const CONFIG_FILE = 'config.local.json'

/**
 * config.local.json, read and rewritten by pinning. A write goes to a temp file with the config's own
 * permissions, renamed over the file (the link's target, when it is a symlink), so a crash can't leave it half written and a private file stays private.
 */
export const localConfigFile = {
  read: () => readFile(CONFIG_FILE, 'utf8'),
  async write(text: string) {
    // Rewrite the file a symlinked config points to, not the link.
    const target = await realpath(CONFIG_FILE)
    const tmp = `${target}.tmp`
    const { mode } = await stat(target)
    try {
      // mode only applies to a new file, so clear any copy a crash left behind.
      await rm(tmp, { force: true })
      await writeFile(tmp, text, { mode: mode & 0o777 })
      await rename(tmp, target)
    } catch (err) {
      await rm(tmp, { force: true })
      throw err
    }
  },
}

/** A skill as its SKILL.md in the vault defines it. Whether it is pinned is kept in config.local.json. */
export type SkillConfig = Omit<Skill, 'pinned'> & { prompt: string; allowedTools?: string[] }

/** The part of a skill the browser sees. Prompts and tool lists stay on the server. */
/**
 * The prompt claude gets for a run: the skill's prompt, plus the run input on its own line when there is any.
 * Blank input counts as none, so the result is undefined input.
 */
export function promptWithInput(prompt: string, input?: string): { prompt: string; input?: string } {
  const text = input?.trim()
  return text ? { prompt: `${prompt}\n\nWork on this: ${text}`, input: text } : { prompt }
}

export const toPublicSkill = ({ id, label, description, mode, schedule }: SkillConfig, pinned: boolean): Skill =>
  schedule ? { id, label, description, mode, pinned, schedule } : { id, label, description, mode, pinned }

/** `filename` lists the patterns a daily note's path under `folder` can match; the first one names today's note. */
export type DailyNotesConfig = { folder: string; filename: string[] }

export type Config = {
  vaultPath: string
  vaultName: string
  dailyNotes: DailyNotesConfig
  headings: { meetings: string }
  effortFolders: string[]
  noteStatusFile: string
  /** Path in the vault to calendar.json, which the meeting-prep skill writes. Defaults to DEFAULT_CALENDAR_FILE. */
  calendarFile: string
  /** Vault folder of the meeting-prep skill's prep notes. Defaults to DEFAULT_MEETING_PREP_FOLDER. */
  meetingPrepFolder: string
  /** The vault folder that holds one folder per skill, each with a SKILL.md. */
  skillsFolder: string
  /** Ids of the skills pinned to the Today screen. */
  pinnedSkills: string[]
}

/** Where the meeting-prep skill writes calendar.json when config.local.json doesn't say. */
export const DEFAULT_CALENDAR_FILE = 'AIOS/Skills/meeting-prep/calendar.json'

/** Where the meeting-prep skill writes its prep notes when config.local.json doesn't say. */
export const DEFAULT_MEETING_PREP_FOLDER = '.meeting-prep'

export class ConfigError extends Error {}

type Env = Record<string, string | undefined>

/**
 * Reads VAULT_PATH from the environment and everything else from config.local.json.
 * Throws a ConfigError naming the bad or missing key.
 */
export function loadConfig({ env, readFile }: { env: Env; readFile: () => string }): Config {
  const vaultPath = env.VAULT_PATH
  if (!vaultPath) throw new ConfigError('VAULT_PATH is not set. Put it in .env (see .env.example).')

  let text: string
  try {
    text = readFile()
  } catch (err) {
    const missing = (err as { code?: string }).code === 'ENOENT'
    throw new ConfigError(missing ? `${CONFIG_FILE} not found. Copy config.example.json to ${CONFIG_FILE} and fill it in.` : `Could not read ${CONFIG_FILE}: ${(err as Error).message}`)
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (err) {
    throw new ConfigError(`${CONFIG_FILE} is not valid JSON: ${(err as Error).message}`)
  }
  return { vaultPath, ...parse(raw) }
}

/**
 * Returns config file text with the skill added to or removed from pinnedSkills, every other key and value as it was.
 * Keeps the file's indentation and trailing newline.
 */
export function setPinned(text: string, skillId: string, pinned: boolean): string {
  const raw = JSON.parse(text) as { pinnedSkills?: unknown }
  const list = Array.isArray(raw.pinnedSkills) ? raw.pinnedSkills.filter((id) => id !== skillId) : []
  raw.pinnedSkills = pinned ? [...list, skillId] : list
  const indent = /^\{\s*\n([ \t]+)/.exec(text)?.[1] ?? 2
  return JSON.stringify(raw, null, indent) + (text.endsWith('\n') ? '\n' : '')
}

function fail(key: string, want: string): never {
  throw new ConfigError(`${CONFIG_FILE}: ${key} ${want}`)
}

// Fails with "is missing" when v is undefined, or with want when v is not the right kind.
function check<T>(v: unknown, key: string, ok: (v: unknown) => v is T, want: string): T {
  if (v === undefined) fail(key, 'is missing')
  if (!ok(v)) fail(key, want)
  return v
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string' && v !== ''

const obj = (v: unknown, key: string) => check(v, key, isObj, 'must be an object')
const str = (v: unknown, key: string) => check(v, key, isStr, 'must be a non-empty string')
const arr = (v: unknown, key: string) => check(v, key, Array.isArray, 'must be a list')
const strs = (v: unknown, key: string) => arr(v, key).map((s, i) => str(s, `${key}[${i}]`))

// One pattern, or a non-empty list of them.
function patterns(v: unknown, key: string): string[] {
  if (typeof v === 'string') return [str(v, key)]
  if (!Array.isArray(v)) fail(key, v === undefined ? 'is missing' : 'must be a pattern or a list of patterns')
  if (v.length === 0) fail(key, 'must list at least one pattern')
  return strs(v, key)
}

function parse(raw: unknown): Omit<Config, 'vaultPath'> {
  const o = obj(raw, '(top level)')
  const daily = obj(o.dailyNotes, 'dailyNotes')
  const headings = obj(o.headings, 'headings')
  if (o.skills !== undefined) fail('skills', 'is no longer read: each skill\'s settings live in its SKILL.md. See the README.')
  return {
    vaultName: str(o.vaultName, 'vaultName'),
    dailyNotes: { folder: str(daily.folder, 'dailyNotes.folder'), filename: patterns(daily.filename, 'dailyNotes.filename') },
    headings: { meetings: str(headings.meetings, 'headings.meetings') },
    effortFolders: strs(o.effortFolders, 'effortFolders'),
    noteStatusFile: str(o.noteStatusFile, 'noteStatusFile'),
    calendarFile: o.calendarFile === undefined ? DEFAULT_CALENDAR_FILE : str(o.calendarFile, 'calendarFile'),
    meetingPrepFolder: o.meetingPrepFolder === undefined ? DEFAULT_MEETING_PREP_FOLDER : str(o.meetingPrepFolder, 'meetingPrepFolder'),
    skillsFolder: str(o.skillsFolder, 'skillsFolder'),
    pinnedSkills: o.pinnedSkills === undefined ? [] : strs(o.pinnedSkills, 'pinnedSkills'),
  }
}
