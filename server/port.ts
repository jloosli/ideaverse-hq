import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// The local server's port when API_PORT is not set anywhere.
export const DEFAULT_API_PORT = 8787

// The API port, read the way the server reads it: the environment first, then .env.
// Vite's /api proxy calls this too, so both sides agree on the port.
export function apiPort(env: NodeJS.ProcessEnv = process.env, envFile = '.env'): number {
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')).API_PORT : undefined
  const raw = env.API_PORT ?? fromFile ?? String(DEFAULT_API_PORT)
  const port = Number(raw)
  if (!/^\d+$/.test(raw.trim()) || port < 1 || port > 65535) {
    throw new Error(`API_PORT must be a whole number from 1 to 65535, got "${raw}"`)
  }
  return port
}
