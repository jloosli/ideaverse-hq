import { readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import type { Skill, SkillMode } from '../src/data/types'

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

export type SkillConfig = Skill & { prompt: string; allowedTools?: string[] }

/** The part of a skill the browser sees. Prompts and tool lists stay on the server. */
export const toPublicSkill = ({ id, label, description, mode, pinned }: SkillConfig): Skill => ({ id, label, description, mode, pinned })

/** `filename` lists the patterns a daily note's path under `folder` can match; the first one names today's note. */
export type DailyNotesConfig = { folder: string; filename: string[] }

export type Config = {
  vaultPath: string
  vaultName: string
  dailyNotes: DailyNotesConfig
  headings: { commitments: string; meetings: string }
  effortFolders: string[]
  commitmentsSince: string
  noteStatusFile: string
  skills: SkillConfig[]
}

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
 * Returns config file text with one skill's pinned set, every other key and value as it was.
 * Keeps the file's indentation and trailing newline. Throws a ConfigError when the skill isn't in it.
 */
export function setPinned(text: string, skillId: string, pinned: boolean): string {
  const raw = JSON.parse(text) as { skills?: unknown }
  const skill = Array.isArray(raw.skills) ? raw.skills.find((s) => isObj(s) && s.id === skillId) : undefined
  if (!skill) throw new ConfigError(`${CONFIG_FILE} has no skill with id "${skillId}"`)
  skill.pinned = pinned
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
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
const isMode = (v: unknown): v is SkillMode => v === 'background' || v === 'terminal'

const obj = (v: unknown, key: string) => check(v, key, isObj, 'must be an object')
const str = (v: unknown, key: string) => check(v, key, isStr, 'must be a non-empty string')
const bool = (v: unknown, key: string) => check(v, key, isBool, 'must be true or false')
const arr = (v: unknown, key: string) => check(v, key, Array.isArray, 'must be a list')
const strs = (v: unknown, key: string) => arr(v, key).map((s, i) => str(s, `${key}[${i}]`))

// One pattern, or a non-empty list of them.
function patterns(v: unknown, key: string): string[] {
  if (typeof v === 'string') return [str(v, key)]
  if (!Array.isArray(v)) fail(key, v === undefined ? 'is missing' : 'must be a pattern or a list of patterns')
  if (v.length === 0) fail(key, 'must list at least one pattern')
  return strs(v, key)
}

function isoDate(v: unknown, key: string): string {
  const s = str(v, key)
  // Date.parse rolls 2026-02-30 over to March 2, so round-trip the string to reject impossible dates.
  const parsed = new Date(`${s}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== s) {
    fail(key, 'must be a date like 2026-01-31')
  }
  return s
}

function skill(v: unknown, key: string): SkillConfig {
  const o = obj(v, key)
  const mode = check(o.mode, `${key}.mode`, isMode, 'must be "background" or "terminal"')
  if (mode === 'background' && o.allowedTools === undefined) fail(`${key}.allowedTools`, 'is required when mode is "background"')
  const s: SkillConfig = {
    id: str(o.id, `${key}.id`),
    label: str(o.label, `${key}.label`),
    description: str(o.description, `${key}.description`),
    mode,
    pinned: bool(o.pinned, `${key}.pinned`),
    prompt: str(o.prompt, `${key}.prompt`),
  }
  if (o.allowedTools !== undefined) s.allowedTools = strs(o.allowedTools, `${key}.allowedTools`)
  return s
}

function parse(raw: unknown): Omit<Config, 'vaultPath'> {
  const o = obj(raw, '(top level)')
  const daily = obj(o.dailyNotes, 'dailyNotes')
  const headings = obj(o.headings, 'headings')
  const skills = arr(o.skills, 'skills').map((s, i) => skill(s, `skills[${i}]`))
  const seen = new Set<string>()
  skills.forEach((s, i) => {
    if (seen.has(s.id)) fail(`skills[${i}].id`, `repeats "${s.id}"`)
    seen.add(s.id)
  })
  return {
    vaultName: str(o.vaultName, 'vaultName'),
    dailyNotes: { folder: str(daily.folder, 'dailyNotes.folder'), filename: patterns(daily.filename, 'dailyNotes.filename') },
    headings: { commitments: str(headings.commitments, 'headings.commitments'), meetings: str(headings.meetings, 'headings.meetings') },
    effortFolders: strs(o.effortFolders, 'effortFolders'),
    commitmentsSince: isoDate(o.commitmentsSince, 'commitmentsSince'),
    noteStatusFile: str(o.noteStatusFile, 'noteStatusFile'),
    skills,
  }
}
