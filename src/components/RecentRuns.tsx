import { useState } from 'react'
import { ArrowUpRight, CircleCheck, CircleX, LoaderCircle } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Run, Skill } from '@/data/types'
import { fmtTime, fmtWhen } from '@/lib/time'

export function RecentRuns({ runs, skills }: { runs: Run[]; skills: Skill[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const label = (id: string) => skills.find((s) => s.id === id)?.label ?? id
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent runs</CardTitle>
      </CardHeader>
      <CardContent>
        {runs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No runs yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {runs.map((r) => (
              <li key={r.id} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-center gap-3 text-sm">
                  {r.status === 'running' && <LoaderCircle className="size-4 animate-spin text-primary" />}
                  {r.status === 'ok' && <CircleCheck className="size-4 text-emerald-400" />}
                  {r.status === 'failed' && <CircleX className="size-4 text-destructive" />}
                  <span className="flex-1">{label(r.skillId)}</span>
                  <span className="text-muted-foreground">
                    {fmtWhen(r.startedAt)}
                    {r.endedAt && fmtWhen(r.startedAt) !== 'yesterday' ? `–${fmtTime(r.endedAt)}` : ''}
                  </span>
                  {r.outputLink && (
                    <a href={r.outputLink} className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
                      note <ArrowUpRight className="size-3.5" />
                    </a>
                  )}
                  {r.tail && (
                    <button onClick={() => setOpen(open === r.id ? null : r.id)} className="text-muted-foreground hover:text-foreground">
                      {open === r.id ? 'hide' : 'output'}
                    </button>
                  )}
                </div>
                {open === r.id && r.tail && (
                  <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 text-xs">{r.tail}</pre>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
