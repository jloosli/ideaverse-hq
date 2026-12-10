import type { Skill } from '../src/data/types'

export const CONFIG_FILE = 'config.local.json'

export type SkillConfig = Skill & { prompt: string; allowedTools?: string[] }

export type Config = {
  vaultPath: string
  vaultName: string
  dailyNotes: { folder: string; filename: string }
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

const fail = (key: string, want: string): never => {
  throw new ConfigError(`${CONFIG_FILE}: ${key} ${want}`)
}

function obj(v: unknown, key: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(key, v === undefined ? 'is missing' : 'must be an object')
  return v as Record<string, unknown>
}
function str(v: unknown, key: string): string {
  if (v === undefined) fail(key, 'is missing')
  if (typeof v !== 'string' || v === '') fail(key, 'must be a non-empty string')
  return v as string
}
function bool(v: unknown, key: string): boolean {
  if (v === undefined) fail(key, 'is missing')
  if (typeof v !== 'boolean') fail(key, 'must be true or false')
  return v as boolean
}
function arr(v: unknown, key: string): unknown[] {
  if (v === undefined) fail(key, 'is missing')
  if (!Array.isArray(v)) fail(key, 'must be a list')
  return v as unknown[]
}
const strs = (v: unknown, key: string) => arr(v, key).map((s, i) => str(s, `${key}[${i}]`))

function isoDate(v: unknown, key: string): string {
  const s = str(v, key)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) fail(key, 'must be a date like 2026-01-31')
  return s
}

function skill(v: unknown, key: string): SkillConfig {
  const o = obj(v, key)
  const mode = str(o.mode, `${key}.mode`)
  if (mode !== 'background' && mode !== 'terminal') fail(`${key}.mode`, 'must be "background" or "terminal"')
  const s: SkillConfig = {
    id: str(o.id, `${key}.id`),
    label: str(o.label, `${key}.label`),
    description: str(o.description, `${key}.description`),
    mode: mode as SkillConfig['mode'],
    pinned: bool(o.pinned, `${key}.pinned`),
    prompt: str(o.prompt, `${key}.prompt`),
  }
  if (mode === 'background') {
    if (o.allowedTools === undefined) fail(`${key}.allowedTools`, 'is required when mode is "background"')
    s.allowedTools = strs(o.allowedTools, `${key}.allowedTools`)
  } else if (o.allowedTools !== undefined) {
    s.allowedTools = strs(o.allowedTools, `${key}.allowedTools`)
  }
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
    dailyNotes: { folder: str(daily.folder, 'dailyNotes.folder'), filename: str(daily.filename, 'dailyNotes.filename') },
    headings: { commitments: str(headings.commitments, 'headings.commitments'), meetings: str(headings.meetings, 'headings.meetings') },
    effortFolders: strs(o.effortFolders, 'effortFolders'),
    commitmentsSince: isoDate(o.commitmentsSince, 'commitmentsSince'),
    noteStatusFile: str(o.noteStatusFile, 'noteStatusFile'),
    skills,
  }
}
