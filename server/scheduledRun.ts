import type { createSkillRunner } from './skillRunner'

type Runner = Pick<Awaited<ReturnType<typeof createSkillRunner>>, 'start' | 'ended'>

/**
 * Runs one skill for its schedule and waits for it to end. Resolves the exit code for the process:
 * 0 when the run succeeded or was skipped because a run of the skill is already going,
 * else claude's exit code, or 1 when claude exited 0 but the run still failed.
 */
export async function runScheduled(runner: Runner, skillId: string, say: (line: string) => void): Promise<number> {
  const { run, started } = await runner.start(skillId, { trigger: 'schedule' })
  if (!started) {
    say(`Skipped: ${skillId} is already running (run ${run.id}, started ${run.startedAt}).`)
    return 0
  }
  say(`Started ${skillId} (run ${run.id}).`)
  const ended = await runner.ended(run.id)
  say(`${skillId} ended: ${ended.status}.${ended.tail ? `\n${ended.tail}` : ''}`)
  if (ended.status === 'ok') return 0
  return ended.exitCode ? ended.exitCode : 1
}
