import type { ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Card } from '@/components/ui/card'

type Props = {
  label: string
  icon: ReactNode
  value: ReactNode
  detail: ReactNode
  href?: string
}

export function StatCard({ label, icon, value, detail, href }: Props) {
  return (
    <Card className="gap-4 p-5">
      <div className="flex h-7 items-center justify-between text-sm text-muted-foreground">
        <span className="flex items-center gap-2">
          {icon}
          {label}
        </span>
        {href && (
          <a href={href} className="rounded-full border p-1.5 hover:bg-muted" aria-label={`Open ${label}`}>
            <ArrowUpRight className="size-3.5" />
          </a>
        )}
      </div>
      <div className="text-4xl font-medium tracking-tight">{value}</div>
      <div className="text-sm text-muted-foreground">{detail}</div>
    </Card>
  )
}
