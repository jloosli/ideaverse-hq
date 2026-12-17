import { Plus, SquareTerminal, X } from 'lucide-react'
import { TerminalPane } from '@/components/TerminalPane'
import { Button } from '@/components/ui/button'

export type TerminalSession = {
  id: string
  title: string
  /** The terminal skill it runs; none for a plain shell. */
  skillId?: string
  /** What the skill works on, added to its prompt. */
  input?: string
  ended: boolean
}

type Props = {
  sessions: TerminalSession[]
  activeId: string | null
  visible: boolean
  onSelect: (id: string) => void
  onNew: () => void
  onClose: (id: string) => void
  onEnd: (id: string) => void
}

/** Sessions as tabs. Every pane stays mounted, hidden when not shown, so switching keeps the session and its scrollback. */
export function TerminalView({ sessions, activeId, visible, onSelect, onNew, onClose, onEnd }: Props) {
  return (
    <main className={`mx-auto flex h-[calc(100vh-5rem)] max-w-6xl flex-col gap-2 px-6 pb-6 ${visible ? '' : 'hidden'}`}>
      <div className="flex items-center gap-1 overflow-x-auto">
        {sessions.map((s) => (
          <div
            key={s.id}
            className={`flex items-center rounded-md border text-sm ${s.id === activeId ? 'bg-muted text-foreground' : 'border-transparent text-muted-foreground'}`}
          >
            <button onClick={() => onSelect(s.id)} className={`flex items-center gap-1.5 py-1 pl-2.5 hover:text-foreground ${s.ended ? 'opacity-60' : ''}`}>
              <SquareTerminal className="size-3.5" />
              {s.title}
              {s.input && (
                <span title={s.input} className="max-w-48 truncate text-muted-foreground">
                  {s.input}
                </span>
              )}
            </button>
            <button onClick={() => onClose(s.id)} aria-label={`Close ${s.title}`} className="px-1.5 py-1 hover:text-foreground">
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        <Button variant="ghost" size="sm" onClick={onNew}>
          <Plus /> Shell
        </Button>
      </div>
      {sessions.length === 0 && (
        <div className="grid flex-1 place-content-center justify-items-center gap-3 text-sm text-muted-foreground">
          <p>No terminal sessions. A shell opens in the vault.</p>
          <Button onClick={onNew}>New shell</Button>
        </div>
      )}
      {sessions.map((s) => (
        <TerminalPane key={s.id} skillId={s.skillId} input={s.input} active={visible && s.id === activeId} onEnd={() => onEnd(s.id)} />
      ))}
    </main>
  )
}
