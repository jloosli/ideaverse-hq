import { useCallback, useEffect, useState } from 'react'
import { Clock, FileText, ListTodo, Target } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BigThings } from '@/components/BigThings'
import { PrepDialog } from '@/components/PrepDialog'
import { RemainingToday } from '@/components/RemainingToday'
import { CommandMenu } from '@/components/CommandMenu'
import { EffortsView } from '@/components/EffortsView'
import { RecentRuns } from '@/components/RecentRuns'
import { SkillPanel } from '@/components/SkillPanel'
import { SkillsView } from '@/components/SkillsView'
import { StatCard } from '@/components/StatCard'
import { type TerminalSession, TerminalView } from '@/components/TerminalView'
import { Button } from '@/components/ui/button'
import { source } from '@/data/source'
import type { CalendarEvent, Effort, NoteStatus, Run, Skill, Today } from '@/data/types'
import { RunList } from '@/components/RunList'
import { DAILY_NOTE_SKILL, dailyNoteCard } from '@/lib/note'
import { type NextStep, triageStale, walkThrough } from '@/lib/nextSteps'
import { taskCards } from '@/lib/taskCards'
import { failedScheduledRuns } from '@/lib/runs'
import { MEETING_PREP_SKILL, prepInput } from '@/lib/prep'
import { findSkill, skillLabel } from '@/lib/skills'
import { fmtDay } from '@/lib/time'

type Loaded = [Today, Skill[], Effort[], Run[]]
type View = 'today' | 'skills' | 'efforts' | 'terminal'
const TODOIST_INBOX = 'https://app.todoist.com/app/inbox'
const TODOIST_TODAY = 'https://app.todoist.com/app/today'
/** The Daily note card, with a Process now button when the vault has the daily-note skill. */
function DailyNoteCard({ note, link, runs, now, skill, onRun }: { note: NoteStatus; link: string; runs: Run[]; now: Date; skill?: Skill; onRun: (skill: Skill) => void }) {
  const card = dailyNoteCard(note, runs, now)
  return (
    <StatCard
      label="Daily note"
      icon={<FileText className="size-4" />}
      value={card.value}
      detail={card.detail}
      tone={card.stale ? 'caution' : undefined}
      href={link}
      action={
        skill && (
          <Button variant="outline" size="sm" className="justify-self-start" disabled={card.processing} onClick={() => onRun(skill)}>
            {card.processing ? 'Processing…' : 'Process now'}
          </Button>
        )
      }
    />
  )
}

const loadAll = (): Promise<Loaded> => Promise.all([source.today(), source.skills(), source.efforts(), source.runs()])

export default function App() {
  const [today, setToday] = useState<Today | null>(null)
  const [skills, setSkills] = useState<Skill[]>([])
  const [runs, setRuns] = useState<Run[]>([])
  const [efforts, setEfforts] = useState<Effort[]>([])
  const [menuOpen, setMenuOpen] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; kind: 'info' | 'error' } | null>(null)
  const [view, setView] = useState<View>('today')
  const [sessions, setSessions] = useState<TerminalSession[]>([])
  const [activeSession, setActiveSession] = useState<string | null>(null)
  const [shellCount, setShellCount] = useState(0)
  const [prepFor, setPrepFor] = useState<CalendarEvent | null>(null)
  // Ticks each minute so "3h ago" on the Daily note card and the Remaining today list keep up.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])

  const startSession = (title: string, skillId?: string, input?: string) => {
    const id = crypto.randomUUID()
    setSessions((list) => [...list, { id, title, skillId, input, ended: false }])
    setActiveSession(id)
    setView('terminal')
  }
  const newShell = () => {
    const n = shellCount + 1
    setShellCount(n)
    startSession(n === 1 ? 'Shell' : `Shell ${n}`)
  }
  // Removing a session unmounts its pane, which closes its socket; the server then ends its process.
  const closeSession = (id: string) => {
    const i = sessions.findIndex((s) => s.id === id)
    const rest = sessions.filter((s) => s.id !== id)
    setSessions(rest)
    if (activeSession === id) setActiveSession(rest[Math.min(i, rest.length - 1)]?.id ?? null)
  }
  const endSession = useCallback((id: string) => setSessions((list) => list.map((s) => (s.id === id ? { ...s, ended: true } : s))), [])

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

  // Poll fast while anything is running, and slowly otherwise, so a scheduled run shows up without a reload.
  const anyRunning = runs.some((r) => r.status === 'running')
  useEffect(() => {
    const t = setInterval(() => refreshRuns().catch(() => {}), anyRunning ? 1500 : 60_000)
    return () => clearInterval(t)
  }, [anyRunning, refreshRuns])

  // Skills and manual edits add daily-note links, so read efforts again each time the tab opens.
  // A refresh that returns after the tab was left is dropped, so an older read can't overwrite a newer one.
  useEffect(() => {
    if (view !== 'efforts') return
    let current = true
    source.efforts().then((e) => current && setEfforts(e), () => {})
    return () => {
      current = false
    }
  }, [view])

  const loadHistory = useCallback((skillId: string) => source.runs(skillId), [])

  const pin = async (skill: Skill, pinned: boolean) => {
    setNotice(null)
    try {
      const updated = await source.pinSkill(skill.id, pinned)
      setSkills((list) => list.map((s) => (s.id === updated.id ? updated : s)))
    } catch (err) {
      setNotice({ text: `Couldn't ${pinned ? 'pin' : 'unpin'} ${skill.label}: ${err instanceof Error ? err.message : String(err)}`, kind: 'error' })
    }
  }

  // input: what the run works on, added to the skill's prompt. Resolves a background run as it started, or the run of the skill already going.
  const run = async (skill: Skill, input?: string): Promise<Run | undefined> => {
    setNotice(null)
    try {
      if (skill.mode === 'terminal') {
        startSession(skill.label, skill.id, input)
        return undefined
      }
      const started = await source.runSkill(skill.id, input)
      await refreshRuns()
      return started
    } catch (err) {
      setNotice({ text: `Couldn't run ${skill.label}: ${err instanceof Error ? err.message : String(err)}. Is the server running?`, kind: 'error' })
    }
  }

  const stale = efforts.filter((e) => e.daysActive30 === 0).length
  const failedSchedules = failedScheduledRuns(runs)
  const noteSkill = findSkill(skills, DAILY_NOTE_SKILL)
  const triage = triageStale(skills)
  const prepSkill = [findSkill(skills, MEETING_PREP_SKILL)].find((s) => s?.mode === 'background')
  const runStep = (step: NextStep) => run(step.skill, step.input)
  const label = (id: string) => skillLabel(skills, id)

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-5">
        <span className="text-lg font-semibold tracking-tight">Ideaverse HQ</span>
        <Tabs value={view} onValueChange={(v) => setView(v as View)} className="flex-1">
          <TabsList>
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="skills">Skills</TabsTrigger>
            <TabsTrigger value="efforts">Efforts</TabsTrigger>
            <TabsTrigger value="terminal">Terminal</TabsTrigger>
          </TabsList>
        </Tabs>
        <button onClick={() => setMenuOpen(true)} className="rounded-md border px-2 py-1 text-xs text-muted-foreground hover:text-foreground">
          ⌘K
        </button>
        <span className="text-sm text-muted-foreground">{fmtDay(new Date().toISOString())}</span>
      </header>

      {view !== 'terminal' && loadError && (
        <main className="mx-auto grid max-w-6xl justify-items-start gap-3 px-6 pb-10">
          <p className="text-sm">Couldn't load the dashboard: {loadError}</p>
          <p className="text-sm text-muted-foreground">Is the server running? Check the terminal running npm run dev.</p>
          <Button onClick={retry}>Retry</Button>
        </main>
      )}

      {view !== 'terminal' && notice && (
        <div className="mx-auto max-w-6xl px-6 pb-4">
          <div
            role={notice.kind === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between gap-3 rounded-md border px-4 py-2 text-sm ${notice.kind === 'error' ? 'border-destructive/50 text-destructive' : 'border-border'}`}
          >
            <span>{notice.text}</span>
            <Button variant="ghost" size="sm" onClick={() => setNotice(null)}>Dismiss</Button>
          </div>
        </div>
      )}

      {view === 'skills' && today && !loadError && (
        <main className="mx-auto max-w-6xl px-6 pb-10">
          <SkillsView skills={skills} runs={runs} loadHistory={loadHistory} onRun={run} onPin={pin} />
        </main>
      )}

      {view === 'efforts' && today && !loadError && (
        <main className="mx-auto max-w-6xl px-6 pb-10">
          <EffortsView efforts={efforts} />
        </main>
      )}

      {view === 'today' && today && !loadError && (
        <main className="mx-auto grid max-w-6xl gap-4 px-6 pb-10">
          {failedSchedules.length > 0 && (
            <section role="alert" className="rounded-md border border-destructive/50 px-4 py-3">
              <p className="mb-2 text-sm text-destructive">
                {failedSchedules.length === 1
                  ? `The scheduled run of ${label(failedSchedules[0].skillId)} failed. Run it again once it's fixed.`
                  : 'Some scheduled runs failed. Run them again once they are fixed.'}
              </p>
              <RunList runs={failedSchedules} label={label} />
            </section>
          )}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Open tasks" icon={<ListTodo className="size-4" />} {...taskCards(today.tasks).open} href={TODOIST_TODAY} />
            <StatCard
              label="Stale agent tasks"
              icon={<Clock className="size-4" />}
              {...taskCards(today.tasks).stale}
              href={TODOIST_INBOX}
              action={
                triage && (
                  <Button variant="outline" size="sm" className="justify-self-start" disabled={'error' in today.tasks || today.tasks.staleAgent === 0} onClick={() => runStep(triage)}>
                    Triage
                  </Button>
                )
              }
            />
            <DailyNoteCard note={today.note} link={today.dailyNoteLink} runs={runs} now={now} skill={noteSkill} onRun={run} />
            <StatCard label="Efforts on" icon={<Target className="size-4" />} value={efforts.length} detail={`${stale} untouched in 30 days`} />
          </section>

          <section className="grid gap-4 lg:grid-cols-3">
            <div className="grid gap-4 lg:col-span-2">
              <RemainingToday
                calendar={today.calendar}
                now={now}
                action={(e) => (
                  <Button variant="outline" size="sm" className="shrink-0" onClick={() => setPrepFor(e)}>
                    Prep
                  </Button>
                )}
              />
              <BigThings things={today.bigThings} walkThrough={(item) => walkThrough(skills, item)} onRun={runStep} />
              <RecentRuns runs={runs} skills={skills} />
            </div>
            <SkillPanel skills={skills} runs={runs} onRun={run} onOpenMenu={() => setMenuOpen(true)} />
          </section>
        </main>
      )}

      <TerminalView
        sessions={sessions}
        activeId={activeSession}
        visible={view === 'terminal'}
        onSelect={setActiveSession}
        onNew={newShell}
        onClose={closeSession}
        onEnd={endSession}
      />

      {prepFor && (
        <PrepDialog
          key={prepFor.id}
          event={prepFor}
          runs={runs}
          onPrepare={prepSkill && ((e) => run(prepSkill, prepInput(e)))}
          onClose={() => setPrepFor(null)}
        />
      )}

      <CommandMenu open={menuOpen} setOpen={setMenuOpen} skills={skills} onRun={run} />
    </div>
  )
}
