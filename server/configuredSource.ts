import type { DataSource } from '../src/data/types'
import { type SkillConfig, toPublicSkill } from './config'

type Options = {
  skills: SkillConfig[]
  vaultPath: string
  /** Starts background skills and lists their runs. */
  runner: Pick<DataSource, 'runs' | 'runSkill'>
}

// Quoted for a POSIX shell: the whole value in single quotes, each ' closed, escaped and reopened.
const shellQuote = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`

// The skill list comes from config. Prompts and tool lists stay on the server.
export function configuredSource(base: Pick<DataSource, 'today' | 'efforts'>, { skills, vaultPath, runner }: Options): DataSource {
  const list = skills.map(toPublicSkill)
  return {
    today: base.today,
    efforts: base.efforts,
    skills: async () => list,
    runs: runner.runs,
    runSkill: runner.runSkill,
    async terminalCommand(skillId) {
      const skill = skills.find((s) => s.id === skillId)
      if (!skill) throw new Error(`No skill with id "${skillId}"`)
      return `cd ${shellQuote(vaultPath)} && claude ${shellQuote(skill.prompt)}`
    },
  }
}
