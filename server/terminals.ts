import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { setTimeout as sleep } from 'node:timers/promises'
import { spawn as spawnPty } from 'node-pty'
import { WebSocketServer } from 'ws'
import type { TerminalClientMessage as ClientMessage, TerminalServerMessage as ServerMessage } from '../src/data/types'
import type { SkillConfig } from './config'
import { promptWithInput } from './skillRunner'
import { isLoopbackOrigin } from './origin'

export type TerminalOptions = {
  vaultPath: string
  /** The program and arguments for a plain shell session. */
  shell: string[]
  /** The program and any leading arguments that stand for `claude`. Tests pass a fake. */
  command: string[]
  /** The skills defined in the vault, read fresh on each call. */
  skills: () => Promise<SkillConfig[]>
}

export type Terminals = ReturnType<typeof createTerminals>

// How long a session has to end after SIGHUP before it gets SIGKILL.
const KILL_AFTER_MS = 2000
// How long to wait for the group to go after SIGKILL. Delivery isn't instant, and a killed process counts until it's reaped.
const GONE_AFTER_MS = 2000

// A terminal dimension the page sent, or the fallback when it isn't a sensible whole number.
const dimension = (v: unknown, fallback: number): number => {
  const n = typeof v === 'string' ? Number(v) : v
  return typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 1000 ? n : fallback
}

function parse(raw: unknown): ClientMessage | undefined {
  try {
    const m = JSON.parse(String(raw)) as Partial<ClientMessage> | null
    if (m?.type === 'input' && typeof m.data === 'string') return m as ClientMessage
    if (m?.type === 'resize') return m as ClientMessage
  } catch {
    // not JSON: ignore it
  }
  return undefined
}

// The page that served this request: a loopback origin whose host is the one the request was sent to. The Vite
// proxy keeps the browser's Host, so in dev that is Vite's address. A page from another local server has another port.
function isAppOrigin(origin: string, host: string | undefined): boolean {
  return isLoopbackOrigin(origin) && host !== undefined && new URL(origin).host === host
}

function sameToken(given: string, token: string): boolean {
  const a = Buffer.from(given)
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}

function refuse(socket: Duplex, status: number, reason: string) {
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
}

/** Interactive sessions in a pty, one per WebSocket. */
export function createTerminals(opts: TerminalOptions) {
  const token = randomBytes(32).toString('hex')
  const wss = new WebSocketServer({ noServer: true })
  const sessions = new Set<{ end: () => Promise<void> }>()
  let stopping = false

  // A plain shell with no skill, else `claude "<prompt>"`, with the run input added to the prompt.
  // No shell parses the prompt: it goes to claude as one argument.
  const programFor = async (skillId: string | null, input: string | null): Promise<{ argv: string[] } | { error: string }> => {
    if (skillId === null) return { argv: opts.shell }
    let skills: SkillConfig[]
    try {
      skills = await opts.skills()
    } catch (err) {
      return { error: `Could not read the skills: ${(err as Error).message}` }
    }
    const skill = skills.find((s) => s.id === skillId)
    if (!skill) return { error: `No skill with id "${skillId}"` }
    if (skill.mode !== 'terminal') return { error: `${skill.label} runs in the background` }
    return { argv: [...opts.command, promptWithInput(skill.prompt, input ?? undefined).prompt] }
  }

  return {
    token,
    handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
      // Anyone who opens a session can run commands as you. Listening on loopback keeps out the network, but not a
      // web page in your browser: browsers let any page open a WebSocket to localhost, sending its own Origin.
      // The token comes from GET /api/terminal/token, which a page from another site can't read.
      const url = new URL(req.url ?? '/', 'http://localhost')
      const origin = req.headers.origin
      if (origin === undefined || !isAppOrigin(origin, req.headers.host) || !sameToken(url.searchParams.get('token') ?? '', token)) {
        return refuse(socket, 403, 'Forbidden')
      }
      if (stopping) return refuse(socket, 503, 'Service Unavailable')
      // Read the skill before upgrading, so the session starts with its program known. The socket can fail meanwhile;
      // an unhandled error would take down the server.
      const dropSocket = () => socket.destroy()
      socket.on('error', dropSocket)
      programFor(url.searchParams.get('skill'), url.searchParams.get('input')).then((program) => {
        socket.off('error', dropSocket)
        if (socket.destroyed) return
        if (stopping) return refuse(socket, 503, 'Service Unavailable')
        wss.handleUpgrade(req, socket, head, (ws) => {
          ws.on('error', () => ws.terminate()) // a bad frame from the page; the close handler ends the session
          if (stopping) return ws.close(1001)
          const send = (m: ServerMessage) => ws.send(JSON.stringify(m))
          if ('error' in program) {
            send({ type: 'error', message: program.error })
            return ws.close(1008)
          }
          const [file, ...args] = program.argv
          const pty = spawnPty(file, args, {
            name: 'xterm-256color',
            cols: dimension(url.searchParams.get('cols'), 80),
            rows: dimension(url.searchParams.get('rows'), 24),
            cwd: opts.vaultPath,
            env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' },
          })
          let resolveExited!: () => void
          const exited = new Promise<void>((done) => (resolveExited = done))
          // The pty's process leads its own process group, which holds what it starts (claude's tools, a shell's
          // foreground command). The group outlives its leader while any member is left, so watch the group, not the leader.
          const group = -pty.pid
          const groupAlive = () => {
            try {
              process.kill(group, 0)
              return true
            } catch {
              return false
            }
          }
          const signal = (sig: NodeJS.Signals) => {
            try {
              process.kill(group, sig)
            } catch {
              // the group is gone
            }
          }
          let ending: Promise<void> | undefined
          const session = {
            // SIGHUP, as when a terminal window closes; a shell passes it on to its background jobs. Then SIGKILL
            // whatever in the group ignored it, even when the leader has already exited.
            end() {
              ending ??= (async () => {
                signal('SIGHUP')
                const deadline = Date.now() + KILL_AFTER_MS
                while (groupAlive() && Date.now() < deadline) await sleep(50)
                signal('SIGKILL')
                await exited
                // The leader's exit isn't the group's: wait for the rest of it too.
                const gone = Date.now() + GONE_AFTER_MS
                while (groupAlive() && Date.now() < gone) await sleep(20)
                sessions.delete(session)
              })()
              return ending
            },
          }
          sessions.add(session)
          pty.onData((data) => send({ type: 'output', data }))
          pty.onExit(({ exitCode }) => {
            resolveExited()
            send({ type: 'exit', code: exitCode })
            ws.close(1000)
          })
          ws.on('message', (raw) => {
            const m = parse(raw)
            // A message can arrive after the process has exited and node-pty has closed the pty, when it throws.
            // Drop it rather than let it take down the server.
            try {
              if (m?.type === 'input') pty.write(m.data)
              if (m?.type === 'resize') pty.resize(dimension(m.cols, pty.cols), dimension(m.rows, pty.rows))
            } catch {
              // the session is ending
            }
          })
          // Also after the leader exits by itself: the socket closes then, and anything it left in the group ends too.
          ws.on('close', () => void session.end())
        })
      }).catch(dropSocket)
    },
    /** Ends every session and refuses new ones. Call before the server exits. */
    async stop() {
      stopping = true
      await Promise.all([...sessions].map((s) => s.end()))
    },
  }
}
