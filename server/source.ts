import type { DataSource } from '../src/data/types'
import type { SkillConfig } from './config'

// The skill list comes from config. Prompts and tool lists stay on the server.
export function configuredSource(base: DataSource, skills: SkillConfig[]): DataSource {
  const list = skills.map(({ id, label, description, mode, pinned }) => ({ id, label, description, mode, pinned }))
  return { ...base, skills: async () => list }
}
