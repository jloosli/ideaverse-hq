import type { Run } from '../data/types'

/**
 * For each skill, its latest scheduled run when that run failed and no later run of the skill
 * has succeeded. Newest first. A successful rerun from the button clears it.
 */
export function failedScheduledRuns(runs: Run[]): Run[] {
  const newestFirst = [...runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const failed: Run[] = []
  for (const skillId of new Set(newestFirst.map((r) => r.skillId))) {
    const ofSkill = newestFirst.filter((r) => r.skillId === skillId)
    const i = ofSkill.findIndex((r) => r.trigger === 'schedule')
    if (i === -1 || ofSkill[i].status !== 'failed') continue
    if (ofSkill.slice(0, i).some((r) => r.status === 'ok')) continue
    failed.push(ofSkill[i])
  }
  return failed
}
