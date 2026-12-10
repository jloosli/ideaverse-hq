import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { RunList } from '@/components/RunList'
import type { Run, Skill } from '@/data/types'

export function RecentRuns({ runs, skills }: { runs: Run[]; skills: Skill[] }) {
  const label = (id: string) => skills.find((s) => s.id === id)?.label ?? id
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent runs</CardTitle>
      </CardHeader>
      <CardContent>
        {runs.length === 0 ? <p className="text-sm text-muted-foreground">No runs yet.</p> : <RunList runs={runs} label={label} />}
      </CardContent>
    </Card>
  )
}
