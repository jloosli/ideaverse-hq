import type { ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { linkProps } from '@/lib/links'

export type Tone = 'warn' | 'caution'

type Props = {
  label: string
  icon: ReactNode
  value: ReactNode
  detail: ReactNode
  href?: string
  /** The value's colour: warn is red, something is wrong; caution is amber, worth a look but not yet wrong. */
  tone?: Tone
  /** A button or link under the detail. */
  action?: ReactNode
}

const TONE_CLASS: Record<Tone, string> = { warn: 'text-destructive', caution: 'text-amber-600 dark:text-amber-400' }

export function StatCard({ label, icon, value, detail, href, tone, action }: Props) {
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
      <div className={`text-4xl font-medium tracking-tight ${tone ? TONE_CLASS[tone] : ''}`}>{value}</div>
      <div className="text-sm text-muted-foreground">{detail}</div>
      {action}
    </Card>
  )
}
