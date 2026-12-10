import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { CONFIG_FILE, ConfigError, loadConfig } from './config'
import { startServer } from './listen'
import { configuredSource } from './configuredSource'
import { apiPort } from './port'
import { createSkillRunner } from './skillRunner'
import { vaultSource } from './vaultSource'

if (existsSync('.env')) process.loadEnvFile('.env')

let config
try {
  config = loadConfig({ env: process.env, readFile: () => readFileSync(CONFIG_FILE, 'utf8') })
} catch (err) {
  if (!(err instanceof ConfigError)) throw err
  console.error(`Config error: ${err.message}`)
  process.exit(1)
}

let port: number
try {
  port = apiPort()
} catch (err) {
  console.error(`Config error: ${(err as Error).message}`)
  process.exit(1)
}

// Today and Efforts come from the vault, skills from config, and runs from the run log.
const runner = await createSkillRunner({
  skills: config.skills,
  vaultPath: config.vaultPath,
  vaultName: config.vaultName,
  command: [process.env.CLAUDE_COMMAND || 'claude'],
  runLog: process.env.RUN_LOG || path.join(homedir(), '.ideaverse-hq', 'runs.jsonl'),
})
const source = configuredSource(vaultSource(config), { skills: config.skills, vaultPath: config.vaultPath, runner })
const server = await startServer({ source, port })

// tsx watch restarts the server on every save. Stop the runs first, so no claude keeps editing the vault unwatched.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    runner.stop().finally(() => process.exit(0))
  })
}
console.log(`API listening on http://${server.address}:${server.port}`)
