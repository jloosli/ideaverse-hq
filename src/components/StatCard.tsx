import type { ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { linkProps } from '@/lib/links'

type Props = {
  label: string
  icon: ReactNode
  value: ReactNode
  detail: ReactNode
  href?: string
  /** Shows the value in the warning colour. */
  warn?: boolean
  /** Shows the value in amber: worth a look, not yet wrong. */
  caution?: boolean
  /** A button or link under the detail. */
  action?: ReactNode
}

export function StatCard({ label, icon, value, detail, href, warn, caution, action }: Props) {
  return (
    <Card className="gap-4 p-5">
      <div className="flex h-7 items-center justify-between text-sm text-muted-foreground">
        <span className="flex items-center gap-2">
          {icon}
          {label}
        </span>
        {href && (
          <a {...linkProps(href)} className="rounded-full border p-1.5 hover:bg-muted" aria-label={`Open ${label}`}>
            <ArrowUpRight className="size-3.5" />
          </a>
        )}
      </div>
      <div className={`text-4xl font-medium tracking-tight ${warn ? 'text-destructive' : caution ? 'text-amber-600 dark:text-amber-400' : ''}`}>{value}</div>
      <div className="text-sm text-muted-foreground">{detail}</div>
      {action}
    </Card>
  )
}
