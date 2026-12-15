import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { type Schedule, type SkillMode, WEEKDAYS, type Weekday } from '../src/data/types'
import type { SkillConfig } from './config'
import { isMissing } from './fs'
import { parseNote } from './markdown'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isMode = (v: unknown): v is SkillMode => v === 'background' || v === 'terminal'

class SkillError extends Error {}

/**
 * The skill defined by one SKILL.md's `metadata.hq` frontmatter, or null when it has none.
 * Throws a SkillError naming the bad key.
 */
export function skillFromFrontmatter(data: Record<string, unknown>, id: string, skillFile: string): SkillConfig | null {
  const hq = isObj(data.metadata) ? data.metadata.hq : undefined
  if (hq === undefined || hq === null) return null
  if (!isObj(hq)) throw new SkillError('metadata.hq must be a map')
  const str = (key: string) => {
    const v = hq[key]
    if (!isStr(v)) throw new SkillError(`metadata.hq.${key} ${v === undefined ? 'is missing' : 'must be a non-empty string'}`)
    return v.trim()
  }
  if (!isMode(hq.mode)) throw new SkillError(`metadata.hq.mode ${hq.mode === undefined ? 'is missing' : 'must be "background" or "terminal"'}`)
  const skill: SkillConfig = {
    id,
    label: str('label'),
    description: str('description'),
    mode: hq.mode,
    prompt: hq.prompt === undefined ? `Run the ${id} skill: read ${skillFile} and follow it.` : str('prompt'),
  }
  if (hq.allowedTools !== undefined) {
    if (!Array.isArray(hq.allowedTools) || !hq.allowedTools.every(isStr)) throw new SkillError('metadata.hq.allowedTools must be a list of tool names')
    skill.allowedTools = hq.allowedTools.map((t) => t.trim())
  }
  if (skill.mode === 'background' && !skill.allowedTools?.length) throw new SkillError('metadata.hq.allowedTools is required when mode is "background"')
  if (hq.schedule !== undefined) {
    if (skill.mode !== 'background') throw new SkillError('metadata.hq.schedule needs mode "background"')
    skill.schedule = schedule(hq.schedule)
  }
  return skill
}

const isDay = (v: unknown): v is Weekday => (WEEKDAYS as readonly unknown[]).includes(v)

function schedule(v: unknown): Schedule {
  if (!isObj(v)) throw new SkillError('metadata.hq.schedule must be a map with time and days')
  // Unquoted, YAML reads 07:00 as the number 420, so only a string is a time.
  const isTime = (t: unknown): t is string => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
  const given = v.time
  const times = Array.isArray(given) ? given : [given]
  if (times.length === 0 || !times.every(isTime)) throw new SkillError('metadata.hq.schedule.time must be a time like "07:00", or a list like ["07:00", "16:00"], in quotes')
  const days = v.days
  if (!Array.isArray(days) || days.length === 0 || !days.every(isDay)) throw new SkillError(`metadata.hq.schedule.days must list days from ${WEEKDAYS.join(', ')}`)
  return { times: [...new Set(times)].sort(), days: WEEKDAYS.filter((d) => days.includes(d)) }
}

/**
 * Every skill in `folder` whose SKILL.md has a `metadata.hq` block, sorted by id. The id is the skill's folder name.
 * Read fresh on each call. A skill with a bad block is left out, with a warning that names the file and key.
 */
export async function readSkills(vaultPath: string, folder: string): Promise<SkillConfig[]> {
  let dirs: string[]
  try {
    dirs = (await readdir(path.join(vaultPath, folder), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)
  } catch (err) {
    if (isMissing(err)) return []
    throw err
  }
  const found = await Promise.all(
    dirs.sort().map(async (id) => {
      const skillFile = path.posix.join(folder, id, 'SKILL.md')
      let text: string
      try {
        text = await readFile(path.join(vaultPath, skillFile), 'utf8')
      } catch (err) {
        if (isMissing(err)) return null
        throw err
      }
      try {
        return skillFromFrontmatter(parseNote(text).data, id, skillFile)
      } catch (err) {
        // gray-matter throws on bad YAML; a SkillError names the bad key.
        console.warn(`Skipping skill ${skillFile}: ${(err as Error).message}`)
        return null
      }
    }),
  )
  return found.filter((s): s is SkillConfig => s !== null)
}
