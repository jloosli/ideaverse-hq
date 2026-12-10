import { networkInterfaces } from 'node:os'
import { afterAll, describe, expect, it } from 'vitest'
import { sampleSource } from '../src/data/sample'
import { startServer } from './listen'

const lanAddress = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === 'IPv4' && !i.internal)?.address

describe('startServer', async () => {
  const server = await startServer({ source: sampleSource, port: 0 })
  afterAll(() => server.close())

  it('binds to 127.0.0.1 only', () => {
    expect(server.address).toBe('127.0.0.1')
  })

  it('serves the API on loopback', async () => {
    const res = await fetch(`http://127.0.0.1:${server.port}/api/today`)
    expect(res.status).toBe(200)
  })

  it.skipIf(!lanAddress)('is not reachable on the LAN address', async () => {
    await expect(fetch(`http://${lanAddress}:${server.port}/api/today`, { signal: AbortSignal.timeout(2000) })).rejects.toThrow()
  })
})
