import type { AddressInfo } from 'node:net'
import { serve } from '@hono/node-server'
import type { DataSource } from '../src/data/types'
import { createApp } from './app'
import type { Terminals } from './terminals'

// Loopback only. The server will read the vault and start processes, so nothing
// else on the network may reach it.
export const HOST = '127.0.0.1'

export type RunningServer = { address: string; port: number; close: () => Promise<void> }

export function startServer({ source, port, terminals }: { source: DataSource; port: number; terminals?: Terminals }): Promise<RunningServer> {
  const app = createApp(source, { terminalToken: terminals?.token })
  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, hostname: HOST, port }, (info: AddressInfo) =>
      resolve({
        address: info.address,
        port: info.port,
        close: () => new Promise((done) => server.close(() => done())),
      }),
    )
    server.once('error', reject)
    server.on('upgrade', (req, socket, head) => {
      // Compare the path as text: a page can send a request target that new URL() throws on, such as "//[".
      if (terminals && req.url?.split('?')[0] === '/api/terminal') terminals.handleUpgrade(req, socket, head)
      else socket.destroy()
    })
  })
}
