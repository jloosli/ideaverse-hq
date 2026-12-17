// Opens a terminal session on the local server. Web-only: an Obsidian plugin would have its own terminal.

/** Fetches the server's terminal token, or throws. Same-origin only, so another site can't read it. */
export async function terminalToken(): Promise<string> {
  const res = await fetch('/api/terminal/token')
  if (!res.ok) throw new Error(`GET /api/terminal/token failed: ${res.status}`)
  return ((await res.json()) as { token: string }).token
}

/** A WebSocket for a new session: a shell in the vault, or claude running a terminal skill, with input added to its prompt. */
export function terminalSocket(token: string, { skillId, input, cols, rows }: { skillId?: string; input?: string; cols: number; rows: number }): WebSocket {
  const url = new URL('/api/terminal', location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('token', token)
  url.searchParams.set('cols', String(cols))
  url.searchParams.set('rows', String(rows))
  if (skillId) url.searchParams.set('skill', skillId)
  if (skillId && input) url.searchParams.set('input', input)
  return new WebSocket(url)
}
