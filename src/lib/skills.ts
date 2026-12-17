import type { Skill } from '@/data/types'

/** The skill with this id, or undefined when the vault has none. */
export const findSkill = (skills: Skill[], id: string): Skill | undefined => skills.find((s) => s.id === id)

/** A skill's label, or its id when the vault no longer has it. */
export const skillLabel = (skills: Skill[], id: string): string => findSkill(skills, id)?.label ?? id
