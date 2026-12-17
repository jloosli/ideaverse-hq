import { useEffect, useRef } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { terminalSocket, terminalToken } from '@/data/terminal'
import type { TerminalClientMessage, TerminalServerMessage } from '@/data/types'

type Props = {
  skillId?: string
  /** What the skill works on, added to its prompt. */
  input?: string
  active: boolean
  /** The session's process ended, or it never started. */
  onEnd: () => void
}

const dim = (s: string) => `\r\n\x1b[2m[${s}]\x1b[0m\r\n`
const red = (s: string) => `\r\n\x1b[31m${s}\x1b[0m\r\n`

/** One session: an xterm wired to its own WebSocket. Unmounting closes the socket, and the server then ends the process. */
export function TerminalPane({ skillId, input: runInput, active, onEnd }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const term = useRef<Terminal | null>(null)
  const fit = useRef<() => void>(() => {})
  const onEndRef = useRef(onEnd)
  useEffect(() => {
    onEndRef.current = onEnd
  }, [onEnd])

  useEffect(() => {
    const el = box.current!
    const t = new Terminal({ cursorBlink: true, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 13, scrollback: 5000 })
    const fitter = new FitAddon()
    t.loadAddon(fitter)
    t.open(el)
    term.current = t
    // A hidden pane has no size; fit it when it shows.
    fit.current = () => {
      if (el.offsetWidth > 0 && el.offsetHeight > 0) fitter.fit()
    }
    fit.current()

    let ws: WebSocket | undefined
    let disposed = false
    let ended = false
    const end = (note: string) => {
      if (ended) return
      ended = true
      t.write(note)
      onEndRef.current()
    }
    const send = (m: TerminalClientMessage) => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m))
    }

    terminalToken().then(
      (token) => {
        // StrictMode mounts twice in dev. Connect only from the mount that stays, so a skill doesn't start claude twice.
        if (disposed) return
        ws = terminalSocket(token, { skillId, input: runInput, cols: t.cols, rows: t.rows })
        // A resize while the socket was connecting was dropped; send the size it has now.
        ws.onopen = () => send({ type: 'resize', cols: t.cols, rows: t.rows })
        ws.onmessage = (e: MessageEvent<string>) => {
          const m = JSON.parse(e.data) as TerminalServerMessage
          if (m.type === 'output') t.write(m.data)
          else if (m.type === 'exit') end(dim(`exited with code ${m.code}`))
          else end(red(m.message))
        }
        ws.onclose = () => {
          if (!disposed) end(dim('connection closed'))
        }
      },
      (err: unknown) => end(red(`Couldn't open a terminal: ${err instanceof Error ? err.message : String(err)}. Is the server running?`)),
    )
    const input = t.onData((data) => send({ type: 'input', data }))
    const resize = t.onResize(({ cols, rows }) => send({ type: 'resize', cols, rows }))
    const observer = new ResizeObserver(() => fit.current())
    observer.observe(el)

    return () => {
      disposed = true
      observer.disconnect()
      input.dispose()
      resize.dispose()
      ws?.close()
      t.dispose()
      term.current = null
    }
  }, [skillId, runInput])

  useEffect(() => {
    if (!active) return
    fit.current()
    term.current?.focus()
  }, [active])

  return <div ref={box} className={`min-h-0 flex-1 rounded-md bg-black p-2 ${active ? '' : 'hidden'}`} />
}
