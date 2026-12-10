import type { DataSource, Skill } from '../src/data/types'
import { type SkillConfig, setPinned, toPublicSkill } from './config'

/** config.local.json, which pinning rewrites. */
export type ConfigFile = { read(): Promise<string>; write(text: string): Promise<void> }

type Options = {
  skills: SkillConfig[]
  /** Starts background skills and lists their runs. */
  runner: Pick<DataSource, 'runs' | 'runSkill'>
  configFile?: ConfigFile
}

// The skill list comes from config. Prompts and tool lists stay on the server.
export function configuredSource(base: Pick<DataSource, 'today' | 'efforts'>, { skills, runner, configFile }: Options): DataSource {
  let list = skills.map(toPublicSkill)
  // One write at a time, so two quick toggles can't each read the file before the other writes it.
  let writing: Promise<unknown> = Promise.resolve()
  return {
    today: base.today,
    efforts: base.efforts,
    skills: async () => list,
    runs: runner.runs,
    runSkill: runner.runSkill,
    pinSkill(skillId, pinned) {
      const done = writing.then(async (): Promise<Skill> => {
        if (!configFile) throw new Error('This server has no config file to write')
        await configFile.write(setPinned(await configFile.read(), skillId, pinned))
        list = list.map((s) => (s.id === skillId ? { ...s, pinned } : s))
        const skill = list.find((s) => s.id === skillId)
        if (!skill) throw new Error(`No skill with id "${skillId}"`)
        return skill
      })
      writing = done.catch(() => {})
      return done
    },
  }
}
