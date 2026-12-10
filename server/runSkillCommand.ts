// npm run skill -- <id>: runs one background skill, waits for it, and exits with its code.
// The scheduled launchd jobs call this. Its run shows in HQ like a clicked one.
import { runScheduled } from './scheduledRun'
import { loadSetup } from './setup'
import { createSkillRunner } from './skillRunner'

const skillId = process.argv[2]
if (!skillId) {
  console.error('Usage: npm run skill -- <skill id>')
  process.exit(2)
}

const runner = await createSkillRunner(loadSetup().runnerOptions)

// Logging out or unloading the job stops this process. Stop claude too and record the run as failed.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    runner.stop().finally(() => process.exit(1))
  })
}

const say = (line: string) => console.log(`${new Date().toISOString()} ${line}`)
try {
  process.exit(await runScheduled(runner, skillId, say))
} catch (err) {
  say(`Could not run ${skillId}: ${(err as Error).message}`)
  process.exit(1)
}
