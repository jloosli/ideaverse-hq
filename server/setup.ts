import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { CONFIG_FILE, type Config, ConfigError, loadConfig } from './config'
import type { SkillRunnerOptions } from './skillRunner'
import { readSkills } from './vaultSkills'

/** Where HQ keeps its own files: the run log and the scheduled jobs' output. */
export const stateDir = path.join(homedir(), '.ideaverse-hq')

/** Reads .env from the working directory, when there is one. */
export const loadEnv = () => {
  if (existsSync('.env')) process.loadEnvFile('.env')
}

/** The run log's path. Call loadEnv first. */
export const runLogFile = () => process.env.RUN_LOG || path.join(stateDir, 'runs.jsonl')

/**
 * What the server and the commands share: the config, the vault's skills, the claude command and the run log.
 * Reads .env and config.local.json from the working directory, so run from the repo. Exits on a config error.
 */
export function loadSetup() {
  loadEnv()
  let config: Config
  try {
    config = loadConfig({ env: process.env, readFile: () => readFileSync(CONFIG_FILE, 'utf8') })
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err
    console.error(`Config error: ${err.message}`)
    process.exit(1)
  }
  const skills = () => readSkills(config.vaultPath, config.skillsFolder)
  const claude = [process.env.CLAUDE_COMMAND || 'claude']
  const runnerOptions: SkillRunnerOptions = {
    skills,
    vaultPath: config.vaultPath,
    vaultName: config.vaultName,
    command: claude,
    runLog: runLogFile(),
  }
  return { config, skills, claude, runnerOptions }
}
