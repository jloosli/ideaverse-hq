import { mkdtemp, realpath } from 'node:fs/promises'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { sampleSource } from '../src/data/sample'
import type { SkillConfig } from './config'
import { startServer } from './listen'
import { createTerminals } from './terminals'

const fakeClaude = path.join(import.meta.dirname, 'fixtures', 'fake-claude-tty.mjs')
const skills: SkillConfig[] = [
  { id: 'review', label: 'Review', description: 'Talk it through', mode: 'terminal', prompt: "/review what's new" },
  { id: 'wait', label: 'Wait', description: 'Stays open', mode: 'terminal', prompt: '/wait' },
  { id: 'orphan', label: 'Orphan', description: 'Leaves a tool behind', mode: 'terminal', prompt: '/orphan' },
  { id: 'daily', label: 'Daily', description: 'Runs alone', mode: 'background', prompt: '/daily', allowedTools: ['Read'] },
]

type Message = { type: 'output'; data: string } | { type: 'exit'; code: number } | { type: 'error'; message: string }

async function within<T>(what: string, check: () => T | undefined, ms = 4000): Promise<T> {
  const until = Date.now() + ms
  for (;;) {
    const v = check()
    if (v !== undefined && v !== false) return v
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`)
    await new Promise((r) => setTimeout(r, 20))
  }
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function setup() {
  const vault = await realpath(await mkdtemp(path.join(tmpdir(), 'hq-terminal-')))
  const terminals = createTerminals({ vaultPath: vault, shell: ['/bin/bash', '--norc', '--noprofile'], command: ['node', fakeClaude], skills: async () => skills })
  const server = await startServer({ source: sampleSource, port: 0, terminals })
  afterAll(async () => {
    await terminals.stop()
    await server.close()
  })

  function open(params: Record<string, string> = {}, { origin = `http://127.0.0.1:${server.port}` as string | null, token = terminals.token } = {}) {
    const url = new URL(`ws://127.0.0.1:${server.port}/api/terminal`)
    url.searchParams.set('token', token)
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
    const ws = new WebSocket(url, origin === null ? {} : { origin })
    const messages: Message[] = []
    ws.on('message', (raw) => messages.push(JSON.parse(String(raw)) as Message))
    const closed = new Promise<void>((done) => ws.once('close', () => done()))
    const opened = new Promise<void>((done, fail) => {
      ws.once('open', () => done())
      ws.once('error', fail)
    })
    const output = () => messages.flatMap((m) => (m.type === 'output' ? [m.data] : [])).join('')
    return {
      ws,
      opened,
      closed,
      messages,
      output,
      send: (data: string) => ws.send(JSON.stringify({ type: 'input', data })),
      resize: (cols: number, rows: number) => ws.send(JSON.stringify({ type: 'resize', cols, rows })),
      waitFor: (text: string) => within(`"${text}" in ${JSON.stringify(output())}`, () => output().includes(text)),
    }
  }

  // The status the server answers an upgrade with, when it refuses one.
  function refusal(opts: Parameters<typeof open>[1]): Promise<number> {
    const s = open({}, opts)
    return new Promise((done, fail) => {
      s.ws.once('unexpected-response', (_req, res) => done(res.statusCode ?? 0))
      s.ws.once('open', () => fail(new Error('The upgrade was accepted')))
    })
  }

  const pidIn = async (s: ReturnType<typeof open>, name: string) =>
    Number(await within(`${name} in output`, () => new RegExp(`${name}=(\\d+)\\r?\\n`).exec(s.output())?.[1]))

  return { vault, server, terminals, open, refusal, pidIn }
}

describe('terminal sessions', async () => {
  const { vault, server, open, refusal, pidIn } = await setup()

  it('refuses a connection from another site or local server, with no Origin, or without the token', async () => {
    expect(await refusal({ origin: 'https://evil.example' })).toBe(403)
    expect(await refusal({ origin: 'http://127.0.0.1.evil.example:5173' })).toBe(403)
    expect(await refusal({ origin: 'http://localhost:3000' })).toBe(403) // another local server's page
    expect(await refusal({ origin: null })).toBe(403)
    expect(await refusal({ token: 'wrong' })).toBe(403)
    expect(await refusal({ token: '' })).toBe(403)
  })

  it('survives an upgrade whose request target is not a valid URL path', async () => {
    // A page can send this one: new WebSocket('ws://127.0.0.1:8787//[') puts "//[" on the request line.
    const answer = await new Promise<string>((done) => {
      const socket = connect(server.port, '127.0.0.1', () =>
        socket.write('GET //[ HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n'),
      )
      let got = ''
      socket.on('data', (d) => (got += d))
      socket.on('close', () => done(got))
      socket.on('error', () => done(got))
    })
    expect(answer).not.toContain('101')
    const s = open()
    await s.opened
    s.ws.close()
    await s.closed
  })

  it('starts at the size the page asks for and follows resizes', async () => {
    const s = open({ cols: '120', rows: '33' })
    await s.opened
    s.send('stty size\n')
    await s.waitFor('33 120\r\n')
    s.resize(100, 40)
    s.send('stty size\n')
    await s.waitFor('40 100\r\n')
    s.ws.close()
    await s.closed
  })

  it('runs a terminal skill as claude with its prompt, in the vault, and reports when it exits', async () => {
    const s = open({ skill: 'review' })
    await s.closed
    expect(s.output()).toContain(`ARGS ["/review what's new"]`)
    expect(s.output()).toContain(`CWD ${vault}`)
    expect(s.output()).toContain('TTY true')
    expect(s.messages.at(-1)).toEqual({ type: 'exit', code: 0 })
  })

  it('adds the run input to a terminal skill\'s prompt', async () => {
    const s = open({ skill: 'review', input: 'Weekly standup' })
    await s.closed
    expect(s.output()).toContain(`ARGS ${JSON.stringify(["/review what's new\n\nWork on this: Weekly standup"])}`)
  })

  it('refuses a skill that runs in the background or does not exist', async () => {
    for (const skill of ['daily', 'no-such-skill']) {
      const s = open({ skill })
      await s.closed
      expect(s.messages).toEqual([{ type: 'error', message: expect.stringContaining(skill === 'daily' ? 'Daily runs in the background' : 'No skill') }])
    }
  })

  it('runs two sessions at once, and closing one ends its processes but not the other', async () => {
    const [a, b] = [open(), open()]
    await Promise.all([a.opened, b.opened])
    // set +H: interactive bash reads the ! in $! as history expansion.
    a.send('set +H\nsleep 300 & echo JOB=$!; echo SHELL=$$\n')
    const [shell, job] = [await pidIn(a, 'SHELL'), await pidIn(a, 'JOB')]
    expect(alive(shell) && alive(job)).toBe(true)

    a.ws.close()
    await within('the closed session to end', () => !alive(shell) && !alive(job))

    b.send('echo still here\n')
    await b.waitFor('still here\r\n')
    b.ws.close()
    await b.closed
  })

  it('ends a tool that ignores SIGHUP when its tab closes, even after claude has exited', async () => {
    const s = open({ skill: 'orphan' })
    await s.opened
    const [claude, tool] = [await pidIn(s, 'CLAUDE'), await pidIn(s, 'TOOL')]
    s.ws.close()
    await within('claude to exit', () => !alive(claude))
    await within('the tool to end', () => !alive(tool))
  })

  it('starts a shell in the vault', async () => {
    const s = open()
    await s.opened
    s.send('pwd\n')
    await s.waitFor(`${vault}\r\n`)
    s.ws.close()
    await s.closed
  })
})

describe('stopping the terminals', async () => {
  const { terminals, open, refusal, pidIn } = await setup()

  it('ends every session and what it started, then refuses new ones', async () => {
    const [shell, claude, orphan] = [open(), open({ skill: 'wait' }), open({ skill: 'orphan' })]
    await Promise.all([shell.opened, claude.opened, orphan.opened])
    shell.send('echo SHELL=$$\n')
    const pids = [await pidIn(shell, 'SHELL'), await pidIn(claude, 'CLAUDE'), await pidIn(claude, 'TOOL'), await pidIn(orphan, 'TOOL')]

    await terminals.stop()
    expect(pids.filter(alive)).toEqual([])
    await Promise.all([shell.closed, claude.closed, orphan.closed])
    expect(await refusal({})).toBe(503)
  })
})
