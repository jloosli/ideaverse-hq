import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, FileText, ListTodo, Target } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BigThings } from '@/components/BigThings'
import { CommandMenu } from '@/components/CommandMenu'
import { RecentRuns } from '@/components/RecentRuns'
import { SkillPanel } from '@/components/SkillPanel'
import { StatCard } from '@/components/StatCard'
import { Button } from '@/components/ui/button'
import { source } from '@/data/source'
import type { Effort, Meeting, Run, Skill, Today } from '@/data/types'
import { fmtDay, fmtTime } from '@/lib/time'

type Loaded = [Today, Skill[], Effort[], Run[]]
const loadAll = (): Promise<Loaded> => Promise.all([source.today(), source.skills(), source.efforts(), source.runs()])

export default function App() {
  const [today, setToday] = useState<Today | null>(null)
  const [skills, setSkills] = useState<Skill[]>([])
  const [runs, setRuns] = useState<Run[]>([])
  const [efforts, setEfforts] = useState<Effort[]>([])
  const [menuOpen, setMenuOpen] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; kind: 'info' | 'error' } | null>(null)

  const refreshRuns = useCallback(() => source.runs().then(setRuns), [])

  const show = useCallback(([t, s, e, r]: Loaded) => {
    setToday(t)
    setSkills(s)
    setEfforts(e)
    setRuns(r)
  }, [])
  const fail = useCallback((err: unknown) => setLoadError(err instanceof Error ? err.message : String(err)), [])

  useEffect(() => {
    loadAll().then(show, fail)
  }, [show, fail])

  const retry = () => {
    setLoadError(null)
    loadAll().then(show, fail)
  }

  // Poll while anything is running.
  useEffect(() => {
    if (!runs.some((r) => r.status === 'running')) return
    const t = setInterval(refreshRuns, 1500)
    return () => clearInterval(t)
  }, [runs, refreshRuns])

  const run = async (skill: Skill) => {
    setNotice(null)
    try {
      if (skill.mode === 'terminal') {
        // #4 opens these in the terminal tab. Until then, hand over the command.
        // Safari needs the clipboard write to start during the click, so hand it the command as a promise.
        const text = source.terminalCommand(skill.id).then((command) => new Blob([command], { type: 'text/plain' }))
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })])
        setNotice({ text: `Copied the command for ${skill.label}. Paste it into a terminal to run it.`, kind: 'info' })
        return
      }
      await source.runSkill(skill.id)
      await refreshRuns()
    } catch (err) {
      setNotice({ text: `Couldn't run ${skill.label}: ${err instanceof Error ? err.message : String(err)}. Is the server running?`, kind: 'error' })
    }
  }

  // The note lists meetings in any order, so pick the earliest one still ahead.
  const nextMeeting = today?.meetings
    .filter((m): m is Meeting & { start: string } => m.start !== undefined && new Date(m.start) > new Date())
    .reduce<(Meeting & { start: string }) | undefined>((first, m) => (!first || m.start < first.start ? m : first), undefined)
  const stale = efforts.filter((e) => e.daysActive30 === 0).length

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-5">
        <span className="text-lg font-semibold tracking-tight">Ideaverse HQ</span>
        <Tabs defaultValue="today" className="flex-1">
          <TabsList>
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="skills" disabled>Skills</TabsTrigger>
            <TabsTrigger value="efforts" disabled>Efforts</TabsTrigger>
            <TabsTrigger value="terminal" disabled>Terminal</TabsTrigger>
          </TabsList>
        </Tabs>
        <button onClick={() => setMenuOpen(true)} className="rounded-md border px-2 py-1 text-xs text-muted-foreground hover:text-foreground">
          ⌘K
        </button>
        <span className="text-sm text-muted-foreground">{fmtDay(new Date().toISOString())}</span>
      </header>

      {loadError && (
        <main className="mx-auto grid max-w-6xl justify-items-start gap-3 px-6 pb-10">
          <p className="text-sm">Couldn't load the dashboard: {loadError}</p>
          <p className="text-sm text-muted-foreground">Is the server running? Check the terminal running npm run dev.</p>
          <Button onClick={retry}>Retry</Button>
        </main>
      )}

      {today && !loadError && (
        <main className="mx-auto grid max-w-6xl gap-4 px-6 pb-10">
          {notice && (
            <div
              role={notice.kind === 'error' ? 'alert' : 'status'}
              className={`flex items-center justify-between gap-3 rounded-md border px-4 py-2 text-sm ${notice.kind === 'error' ? 'border-destructive/50 text-destructive' : 'border-border'}`}
            >
              <span>{notice.text}</span>
              <Button variant="ghost" size="sm" onClick={() => setNotice(null)}>Dismiss</Button>
            </div>
          )}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Open commitments" icon={<ListTodo className="size-4" />} value={today.openCommitments} detail={`${today.addedToday} added today`} />
            <StatCard
              label="Meetings today"
              icon={<CalendarClock className="size-4" />}
              value={today.noteExists ? today.meetings.length : '—'}
              detail={!today.noteExists ? 'not processed yet' : nextMeeting ? `next: ${nextMeeting.title} at ${fmtTime(nextMeeting.start)}` : 'none left today'}
              href={today.dailyNoteLink}
            />
            <StatCard
              label="Daily note"
              icon={<FileText className="size-4" />}
              value={today.note.coveredThrough ? fmtTime(today.note.coveredThrough) : '—'}
              detail={today.note.coveredThrough ? `processed · ${today.note.pendingTranscripts} transcripts pending` : 'not processed yet'}
              href={today.dailyNoteLink}
            />
            <StatCard label="Efforts on" icon={<Target className="size-4" />} value={efforts.length} detail={`${stale} untouched in 30 days`} />
          </section>

          <section className="grid gap-4 lg:grid-cols-3">
            <div className="grid gap-4 lg:col-span-2">
              <BigThings items={today.bigThings} noteLink={today.dailyNoteLink} />
              <RecentRuns runs={runs} skills={skills} />
            </div>
            <SkillPanel skills={skills} runs={runs} onRun={run} onOpenMenu={() => setMenuOpen(true)} />
          </section>
        </main>
      )}

      <CommandMenu open={menuOpen} setOpen={setMenuOpen} skills={skills} onRun={run} />
    </div>
  )
}
