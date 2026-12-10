import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// The default ports. They sit away from the ports other dev tools take by default
// (Vite's 5173, wrangler's 8787, 3000, 8080, ...), so HQ can stay running beside them.
export const DEFAULT_WEB_PORT = 7410
export const DEFAULT_API_PORT = 7411

// A port read the way the server reads its settings: the environment first, then .env.
function port(name: string, fallback: number, env: NodeJS.ProcessEnv, envFile: string): number {
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8'))[name] : undefined
  const raw = env[name] ?? fromFile ?? String(fallback)
  const value = Number(raw)
  if (!/^\d+$/.test(raw.trim()) || value < 1 || value > 65535) {
    throw new Error(`${name} must be a whole number from 1 to 65535, got "${raw}"`)
  }
  return value
}

// The local server's port. Vite's /api proxy calls this too, so both sides agree on it.
export function apiPort(env: NodeJS.ProcessEnv = process.env, envFile = '.env'): number {
  return port('API_PORT', DEFAULT_API_PORT, env, envFile)
}

// The port Vite serves the page on.
export function webPort(env: NodeJS.ProcessEnv = process.env, envFile = '.env'): number {
  return port('WEB_PORT', DEFAULT_WEB_PORT, env, envFile)
}
