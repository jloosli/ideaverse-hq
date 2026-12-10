import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { CONFIG_FILE, ConfigError, loadConfig, localConfigFile } from './config'
import { startServer } from './listen'
import { configuredSource } from './configuredSource'
import { apiPort } from './port'
import { createSkillRunner } from './skillRunner'
import { createTerminals } from './terminals'
import { vaultSource } from './vaultSource'
import { readSkills } from './vaultSkills'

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

// Today, Efforts and the skills come from the vault, pins from config, and runs from the run log.
const skills = () => readSkills(config.vaultPath, config.skillsFolder)
const claude = [process.env.CLAUDE_COMMAND || 'claude']
const runner = await createSkillRunner({
  skills,
  vaultPath: config.vaultPath,
  vaultName: config.vaultName,
  command: claude,
  runLog: process.env.RUN_LOG || path.join(homedir(), '.ideaverse-hq', 'runs.jsonl'),
})
// A login shell, as a new Terminal window opens, so the shell's PATH and setup match.
const terminals = createTerminals({ vaultPath: config.vaultPath, shell: [process.env.SHELL || '/bin/zsh', '-l'], command: claude, skills })
const source = configuredSource(vaultSource(config), { skills, pinned: config.pinnedSkills, runner, configFile: localConfigFile })
const server = await startServer({ source, port, terminals })

// tsx watch restarts the server on every save. Stop the runs and terminals first, so no claude keeps editing the vault unwatched.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    Promise.allSettled([runner.stop(), terminals.stop()]).finally(() => process.exit(0))
  })
}
console.log(`API listening on http://${server.address}:${server.port}`)
