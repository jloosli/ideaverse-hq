import { useEffect, useMemo, useState } from 'react'
import { AlarmClock, History, LoaderCircle, Pin, PinOff, Play, SquareTerminal } from 'lucide-react'
import { RunList, RunStatusIcon } from '@/components/RunList'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { Run, Skill } from '@/data/types'
import { fmtSchedule, fmtWhen } from '@/lib/time'

type Props = {
  skills: Skill[]
  /** The latest runs of every skill; a change means a run started or ended, so histories reload. */
  runs: Run[]
  loadHistory: (skillId: string) => Promise<Run[]>
  onRun: (skill: Skill) => void
  onPin: (skill: Skill, pinned: boolean) => void
}

export function SkillsView({ skills, runs, loadHistory, onRun, onPin }: Props) {
  // A skill's history: its runs once loaded, 'failed' when the request failed, missing while it loads.
  const [history, setHistory] = useState<Record<string, Run[] | 'failed'>>({})
  const [open, setOpen] = useState<string | null>(null)

  // Reload only when the skill list or a run's status changes, not on every poll or pin.
  const skillIds = useMemo(() => skills.map((s) => s.id).join('\n'), [skills])
  const runStates = useMemo(() => runs.map((r) => `${r.id}:${r.status}`).join('\n'), [runs])
  useEffect(() => {
    let current = true
    // Each card keeps its own result, so one failed request affects only its card.
    for (const id of skillIds.split('\n').filter(Boolean)) {
      loadHistory(id).then(
        (list) => current && setHistory((h) => ({ ...h, [id]: list })),
        () => current && setHistory((h) => ({ ...h, [id]: h[id] && h[id] !== 'failed' ? h[id] : 'failed' })),
      )
    }
    return () => {
      current = false
    }
  }, [skillIds, runStates, loadHistory])

  // The latest runs of every skill are fresher than a history that hasn't reloaded yet, so they win by run id.
  const runsOf = (id: string) => {
    const latest = runs.filter((r) => r.skillId === id)
    const loaded = history[id]
    const older = (Array.isArray(loaded) ? loaded : []).filter((r) => !latest.some((l) => l.id === r.id))
    return [...latest, ...older].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  }

  if (skills.length === 0) return <p className="text-sm text-muted-foreground">No skills found. Add a metadata.hq block to a skill's SKILL.md.</p>
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {skills.map((s) => {
        const list = runsOf(s.id)
        const last = list[0]
        const loaded = history[s.id]
        const running = last?.status === 'running'
        return (
          <Card key={s.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                {s.label}
                <Badge variant="outline">{s.mode === 'terminal' ? 'terminal' : 'background'}</Badge>
              </CardTitle>
              <CardDescription>{s.description}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {s.schedule && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <AlarmClock aria-hidden className="size-4" />
                  {fmtSchedule(s.schedule)}
                </div>
              )}
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                {last ? (
                  <>
                    <RunStatusIcon status={last.status} />
                    Last run {fmtWhen(last.startedAt)} · {last.status}
                  </>
                ) : loaded === undefined ? (
                  'Loading runs…'
                ) : loaded === 'failed' ? (
                  "Couldn't load runs"
                ) : s.mode === 'terminal' ? (
                  'Runs in the terminal; no run log'
                ) : (
                  'Never run'
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" disabled={running} onClick={() => onRun(s)}>
                  {running ? <LoaderCircle className="animate-spin" /> : s.mode === 'terminal' ? <SquareTerminal /> : <Play />}
                  {s.mode === 'terminal' ? 'Open' : 'Run'}
                </Button>
                <Button size="sm" variant="outline" aria-pressed={s.pinned} onClick={() => onPin(s, !s.pinned)}>
                  {s.pinned ? <PinOff /> : <Pin />}
                  {s.pinned ? 'Unpin from Today' : 'Pin to Today'}
                </Button>
                {list.length > 0 && (
                  <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setOpen(open === s.id ? null : s.id)}>
                    <History /> {open === s.id ? 'Hide' : 'History'}
                  </Button>
                )}
              </div>
              {open === s.id && <RunList runs={list} />}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
