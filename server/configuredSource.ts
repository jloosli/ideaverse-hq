import type { BigThings, DataSource, Skill, TaskCounts } from '../src/data/types'
import { type SkillConfig, setPinned, toPublicSkill } from './config'
import type { VaultSource } from './vaultSource'

/** config.local.json, which pinning rewrites. */
export type ConfigFile = { read(): Promise<string>; write(text: string): Promise<void> }

type Options = {
  /** The skills defined in the vault, read fresh on each call. */
  skills: () => Promise<SkillConfig[]>
  /** Ids of the pinned skills, from config.local.json. */
  pinned: string[]
  /** Starts background skills and lists their runs. */
  runner: Pick<DataSource, 'runs' | 'runOutput' | 'runSkill'>
  /** Big Things Today, read from Todoist on each call. */
  bigThings: () => Promise<BigThings>
  /** The open task counts, read from Todoist on each call. */
  tasks: () => Promise<TaskCounts>
  configFile?: ConfigFile
}

// Skills come from the vault, pins from config, and Big Things and the open task counts from Todoist. Prompts and tool lists stay on the server.
export function configuredSource(
  base: VaultSource,
  { skills, pinned, runner, bigThings, tasks, configFile }: Options,
): DataSource {
  const pins = new Set(pinned)
  const list = async () => (await skills()).map((s) => toPublicSkill(s, pins.has(s.id)))
  // One write at a time, so two quick toggles can't each read the file before the other writes it.
  let writing: Promise<unknown> = Promise.resolve()
  return {
    async today() {
      const [today, things, counts] = await Promise.all([base.today(), bigThings(), tasks()])
      return { ...today, bigThings: things, tasks: counts }
    },
    efforts: base.efforts,
    meetingPrep: base.meetingPrep,
    skills: list,
    runs: runner.runs,
    runOutput: runner.runOutput,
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
