import type { DataSource } from '../src/data/types'
import { type SkillConfig, toPublicSkill } from './config'

// The skill list comes from config. Prompts and tool lists stay on the server.
export function configuredSource(base: DataSource, skills: SkillConfig[]): DataSource {
  const list = skills.map(toPublicSkill)
  return { ...base, skills: async () => list }
}
