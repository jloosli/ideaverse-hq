import { ArrowUpRight, Circle } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Commitment } from '@/data/types'

export function BigThings({ items, noteLink }: { items: Commitment[]; noteLink: string }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Big Things Today</CardTitle>
        <a href={noteLink} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          Open in Obsidian <ArrowUpRight className="size-3.5" />
        </a>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing captured today.</p>
        ) : (
          <ul className="space-y-3">
            {items.map((c) => (
              <li key={c.text} className="flex gap-3">
                <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div>
                  <div className="text-sm">{c.text}</div>
                  <div className="text-xs text-muted-foreground">{[c.source, c.due && `due ${c.due}`].filter(Boolean).join(' · ')}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
