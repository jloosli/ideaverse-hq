import type { BigThing, Skill } from '@/data/types'
import { findSkill } from '@/lib/skills'

export const WALKTHROUGH_SKILL = 'task-walkthrough'
const STALE_TRIAGE_INPUT = 'only the @agent tasks in the Inbox older than 72 hours'

/** A run to start from a button: the skill and the run input. */
export type NextStep = { skill: Skill; input: string }

const walkthroughSkill = (skills: Skill[]) => findSkill(skills, WALKTHROUGH_SKILL)

/** The Walk through button on a Big Thing: task-walkthrough on that task's Todoist link. None when the vault has no task-walkthrough skill. */
export function walkThrough(skills: Skill[], thing: BigThing): NextStep | undefined {
  const skill = walkthroughSkill(skills)
  return skill && { skill, input: thing.link }
}

/** The Triage button on the Stale agent tasks card: task-walkthrough on the old @agent captures in the Inbox. None when the vault has no task-walkthrough skill. */
export function triageStale(skills: Skill[]): NextStep | undefined {
  const skill = walkthroughSkill(skills)
  return skill && { skill, input: STALE_TRIAGE_INPUT }
}
