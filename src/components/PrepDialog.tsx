import { useEffect, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Markdown } from '@/components/Markdown'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { source } from '@/data/source'
import type { CalendarEvent, Run } from '@/data/types'
import { type PrepNoteState, prepRun, prepView } from '@/lib/prep'
import { fmtTime } from '@/lib/time'

type Props = {
  event: CalendarEvent
  runs: Run[]
  /** Runs meeting-prep for this event. Undefined when the vault has no meeting-prep skill. Resolves the run it started or joined. */
  onPrepare?: (event: CalendarEvent) => Promise<Run | undefined>
  onClose: () => void
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err))

/** The event's prep note, read-only, or a way to write one. Mount it with key={event.id}, so each event starts fresh. */
export function PrepDialog({ event, runs, onPrepare, onClose }: Props) {
  const [note, setNote] = useState<PrepNoteState>(undefined)
  const [runId, setRunId] = useState<string>()
  const [output, setOutput] = useState<string>()
  const run = prepRun(runs, event, runId)
  const view = prepView(note, run)
  const running = run?.status === 'running'

  // Read the note on open, and again when the run ends, since that is when a new note appears.
  useEffect(() => {
    if (running) return
    let current = true
    source.prepNote(event.id).then(
      (n) => current && setNote(n ?? null),
      (err) => current && setNote({ error: message(err) }),
    )
    return () => {
      current = false
    }
  }, [event.id, running])

  // A failed run shows its full output when HQ kept it, else the last lines the run log has.
  const failedId = view.kind === 'failed' ? view.run.id : undefined
  useEffect(() => {
    if (!failedId) return
    let current = true
    source.runOutput(failedId).then((o) => current && setOutput(o), () => {})
    return () => {
      current = false
    }
  }, [failedId])

  const prepare = async () => {
    setNote(null)
    setOutput(undefined)
    const started = await onPrepare?.(event)
    if (started) setRunId(started.id)
  }
  const prepareButton = onPrepare && <Button onClick={prepare}>{view.kind === 'failed' ? 'Try again' : 'Prepare now'}</Button>

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{event.subject}</DialogTitle>
          <DialogDescription>
            {fmtTime(event.start)}–{fmtTime(event.end)}
            {view.kind === 'note' && view.note.preparedAt && ` · prepared ${fmtTime(view.note.preparedAt)}`}
          </DialogDescription>
        </DialogHeader>
        {view.kind === 'loading' && <p className="text-muted-foreground">Loading…</p>}
        {view.kind === 'running' && (
          <p role="status" className="flex items-center gap-2 text-muted-foreground">
            <LoaderCircle aria-hidden className="size-4 animate-spin text-primary" /> Preparing. The note shows here when the run ends.
          </p>
        )}
        {view.kind === 'note' && <Markdown source={view.note.markdown} />}
        {view.kind === 'error' && <p role="alert" className="text-destructive">Couldn't read the prep note: {view.message}</p>}
        {view.kind === 'none' && (
          <p className="text-muted-foreground">
            {view.ranWithoutNote ? 'The run ended without writing a note for this event. Its output is in Recent runs.' : 'No prep note for this event yet.'}
            {!onPrepare && ' The vault has no meeting-prep skill to write one.'}
          </p>
        )}
        {view.kind === 'failed' && (
          <div className="grid gap-2">
            <p role="alert" className="text-destructive">The prep run failed.</p>
            <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 text-xs">{output ?? view.run.tail ?? 'The run left no output.'}</pre>
          </div>
        )}
        {(view.kind === 'none' || view.kind === 'failed') && prepareButton && <DialogFooter>{prepareButton}</DialogFooter>}
      </DialogContent>
    </Dialog>
  )
}
