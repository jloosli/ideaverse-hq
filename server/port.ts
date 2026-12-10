import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// The local server's port when API_PORT is not set anywhere.
export const DEFAULT_API_PORT = 8787

// The API port, read the way the server reads it: the environment first, then .env.
// Vite's /api proxy calls this too, so both sides agree on the port.
export function apiPort(env: NodeJS.ProcessEnv = process.env, envFile = '.env'): number {
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')).API_PORT : undefined
  return Number(env.API_PORT ?? fromFile ?? DEFAULT_API_PORT)
}
