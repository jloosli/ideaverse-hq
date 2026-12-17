import { ArrowUpRight, Circle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { BigThing, BigThings as Things } from '@/data/types'
import { linkProps } from '@/lib/links'
import type { NextStep } from '@/lib/nextSteps'

// A later due date arrives as YYYY-MM-DD; show it as "Mar 20".
const fmtDue = (due: string) => {
  const [y, m, d] = due.split('-').map(Number)
  return d ? new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric' }) : due
}

function Item({ item, step, onRun }: { item: BigThing; step?: NextStep; onRun: (step: NextStep) => void }) {
  const meta = [item.project, item.due && fmtDue(item.due)].filter(Boolean).join(' · ')
  return (
    <li className="flex gap-3">
      <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="flex-1">
        <a {...linkProps(item.link)} className="text-sm hover:underline">
          {item.name}
        </a>
        <div className="text-xs text-muted-foreground">
          {meta}
          {item.source && (
            <>
              {meta && ' · '}
              <a {...linkProps(item.source.url)} className="hover:text-foreground hover:underline">
                {item.source.label}
              </a>
            </>
          )}
        </div>
      </div>
      {step && (
        <Button variant="outline" size="sm" className="shrink-0" onClick={() => onRun(step)}>
          Walk through
        </Button>
      )}
    </li>
  )
}

type Props = {
  things: Things
  /** The run a task's Walk through button starts; none hides the button. */
  walkThrough: (item: BigThing) => NextStep | undefined
  onRun: (step: NextStep) => void
}

export function BigThings({ things, walkThrough, onRun }: Props) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Big Things Today</CardTitle>
        <a {...linkProps('https://app.todoist.com/app/today')} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          Open in Todoist <ArrowUpRight className="size-3.5" />
        </a>
      </CardHeader>
      <CardContent>
        {'error' in things ? (
          <p className="text-sm text-muted-foreground">{things.error}</p>
        ) : things.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing due today.</p>
        ) : (
          <ul className="space-y-3">
            {things.items.map((item) => (
              <Item key={item.link} item={item} step={walkThrough(item)} onRun={onRun} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
