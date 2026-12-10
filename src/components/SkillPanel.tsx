import { LoaderCircle, Play, SquareTerminal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Run, Skill } from '@/data/types'

type Props = {
  skills: Skill[]
  runs: Run[]
  onRun: (skill: Skill) => void
  onOpenMenu: () => void
}

export function SkillPanel({ skills, runs, onRun, onOpenMenu }: Props) {
  const running = new Set(runs.filter((r) => r.status === 'running').map((r) => r.skillId))
  return (
    <Card>
      <CardHeader>
        <CardTitle>Run a skill</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {skills
          .filter((s) => s.pinned)
          .map((s) => (
            <Button
              key={s.id}
              variant="secondary"
              className="h-auto justify-start gap-3 px-3 py-2.5 text-left"
              disabled={running.has(s.id)}
              onClick={() => onRun(s)}
            >
              {running.has(s.id) ? (
                <LoaderCircle className="size-4 animate-spin text-primary" />
              ) : s.mode === 'terminal' ? (
                <SquareTerminal className="size-4 text-primary" />
              ) : (
                <Play className="size-4 text-primary" />
              )}
              <span className="flex flex-col">
                <span>{s.label}</span>
                <span className="text-xs font-normal text-muted-foreground">{s.description}</span>
              </span>
            </Button>
          ))}
        <button onClick={onOpenMenu} className="mt-1 text-left text-sm text-muted-foreground hover:text-foreground">
          More skills <kbd className="ml-1 rounded border px-1.5 text-xs">⌘K</kbd>
        </button>
      </CardContent>
    </Card>
  )
}
