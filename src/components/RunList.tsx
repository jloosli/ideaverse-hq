import { useState } from 'react'
import { AlarmClock, ArrowUpRight, CircleCheck, CircleX, LoaderCircle } from 'lucide-react'
import type { Run } from '@/data/types'
import { linkProps } from '@/lib/links'
import { fmtTime, fmtWhen } from '@/lib/time'

/** The run's status as an icon, with the word for screen readers. */
export const RunStatusIcon = ({ status }: { status: Run['status'] }) => (
  <>
    {status === 'running' ? (
      <LoaderCircle aria-hidden className="size-4 animate-spin text-primary" />
    ) : status === 'ok' ? (
      <CircleCheck aria-hidden className="size-4 text-emerald-400" />
    ) : (
      <CircleX aria-hidden className="size-4 text-destructive" />
    )}
    <span className="sr-only">{status === 'ok' ? 'succeeded' : status}</span>
  </>
)

/** Runs newest first, each with its time, its input, and the note it wrote. A failed run shows its last lines, open until hidden, and a link to its full log. label names the skill when the list mixes skills. */
export function RunList({ runs, label }: { runs: Run[]; label?: (skillId: string) => string }) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string) =>
    setHidden((h) => {
      const next = new Set(h)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <ul className="divide-y divide-border">
      {runs.map((r) => (
        <li key={r.id} className="py-2.5 first:pt-0 last:pb-0">
          <div className="flex items-center gap-3 text-sm">
            <RunStatusIcon status={r.status} />
            {label && <span className="flex-1">{label(r.skillId)}</span>}
            {r.input && (
              <span title={r.input} className="max-w-64 min-w-0 truncate text-muted-foreground">
                {r.input}
              </span>
            )}
            {r.trigger === 'schedule' && (
              <span title="Started by its schedule" className="text-muted-foreground">
                <AlarmClock aria-hidden className="size-3.5" />
                <span className="sr-only">scheduled</span>
              </span>
            )}
            <span className={`text-muted-foreground ${label ? '' : 'flex-1'}`}>
              {fmtWhen(r.startedAt)}
              {r.endedAt && fmtWhen(r.startedAt) !== 'yesterday' ? `–${fmtTime(r.endedAt)}` : ''}
            </span>
            {r.outputLink && (
              <a {...linkProps(r.outputLink)} className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
                note <ArrowUpRight className="size-3.5" />
              </a>
            )}
            {r.logLink && r.status !== 'running' && (
              <a href={r.logLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
                full log <ArrowUpRight className="size-3.5" />
              </a>
            )}
            {r.tail && (
              <button onClick={() => toggle(r.id)} className="text-muted-foreground hover:text-foreground">
                {hidden.has(r.id) ? 'output' : 'hide'}
              </button>
            )}
          </div>
          {r.tail && !hidden.has(r.id) && <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 text-xs">{r.tail}</pre>}
        </li>
      ))}
    </ul>
  )
}
