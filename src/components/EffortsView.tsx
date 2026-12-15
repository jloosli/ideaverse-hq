import { ArrowUpRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Effort } from '@/data/types'
import { groupEfforts } from '@/lib/efforts'
import { linkProps, openLink } from '@/lib/links'
import { fmtDaysAgo } from '@/lib/time'

export function EffortsView({ efforts }: { efforts: Effort[] }) {
  const groups = groupEfforts(efforts)
  if (groups.length === 0) return <p className="text-sm text-muted-foreground">No efforts found in the effort folders.</p>
  return (
    <div className="grid gap-4">
      {groups.map((g) => (
        <Card key={g.folder}>
          <CardHeader>
            <CardTitle>{g.folder}</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="pb-2 font-normal">Effort</th>
                  <th className="pb-2 font-normal">Rank</th>
                  <th className="pb-2 font-normal">Last touched</th>
                  <th className="pb-2 text-right font-normal">Days active (30d)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {g.efforts.map((e) => {
                  const stale = e.daysActive30 === 0
                  return (
                    <tr
                      key={`${e.folder}/${e.name}`}
                      onClick={() => openLink(e.link)}
                      className={`cursor-pointer hover:bg-muted/50 ${stale ? 'bg-amber-500/10' : ''}`}
                    >
                      <td className="py-2">
                        <a {...linkProps(e.link)} onClick={(ev) => ev.stopPropagation()} className="inline-flex items-center gap-1 hover:underline">
                          {e.name} <ArrowUpRight className="size-3.5 text-muted-foreground" />
                        </a>
                        {stale && (
                          <Badge variant="outline" className="ml-2 border-amber-500/50 text-amber-500">
                            no links in 30 days
                          </Badge>
                        )}
                      </td>
                      <td className="py-2">{e.rank || '—'}</td>
                      <td className="py-2 text-muted-foreground">{e.lastTouched ? fmtDaysAgo(e.lastTouched) : 'never'}</td>
                      <td className={`py-2 text-right ${stale ? 'text-amber-500' : ''}`}>{e.daysActive30}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
