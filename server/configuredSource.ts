import type { DataSource } from '../src/data/types'
import { type SkillConfig, toPublicSkill } from './config'

type Options = {
  skills: SkillConfig[]
  /** Starts background skills and lists their runs. */
  runner: Pick<DataSource, 'runs' | 'runSkill'>
}

// The skill list comes from config. Prompts and tool lists stay on the server.
export function configuredSource(base: Pick<DataSource, 'today' | 'efforts'>, { skills, runner }: Options): DataSource {
  const list = skills.map(toPublicSkill)
  return {
    today: base.today,
    efforts: base.efforts,
    skills: async () => list,
    runs: runner.runs,
    runSkill: runner.runSkill,
  }
}
