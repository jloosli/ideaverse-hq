import type { DataSource, Skill } from '../src/data/types'
import { type SkillConfig, setPinned, toPublicSkill } from './config'

/** config.local.json, which pinning rewrites. */
export type ConfigFile = { read(): Promise<string>; write(text: string): Promise<void> }

type Options = {
  /** The skills defined in the vault, read fresh on each call. */
  skills: () => Promise<SkillConfig[]>
  /** Ids of the pinned skills, from config.local.json. */
  pinned: string[]
  /** Starts background skills and lists their runs. */
  runner: Pick<DataSource, 'runs' | 'runSkill'>
  configFile?: ConfigFile
}

// Skills come from the vault and pins from config. Prompts and tool lists stay on the server.
export function configuredSource(base: Pick<DataSource, 'today' | 'efforts'>, { skills, pinned, runner, configFile }: Options): DataSource {
  const pins = new Set(pinned)
  const list = async () => (await skills()).map((s) => toPublicSkill(s, pins.has(s.id)))
  // One write at a time, so two quick toggles can't each read the file before the other writes it.
  let writing: Promise<unknown> = Promise.resolve()
  return {
    today: base.today,
    efforts: base.efforts,
    skills: list,
    runs: runner.runs,
    runSkill: runner.runSkill,
    pinSkill(skillId, pin) {
      const done = writing.then(async (): Promise<Skill> => {
        if (!configFile) throw new Error('This server has no config file to write')
        const skill = (await list()).find((s) => s.id === skillId)
        if (!skill) throw new Error(`No skill with id "${skillId}"`)
        await configFile.write(setPinned(await configFile.read(), skillId, pin))
        if (pin) pins.add(skillId)
        else pins.delete(skillId)
        return { ...skill, pinned: pin }
      })
      writing = done.catch(() => {})
      return done
    },
  }
}
