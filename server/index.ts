import { existsSync, readFileSync } from 'node:fs'
import { sampleSource } from '../src/data/sample'
import { CONFIG_FILE, ConfigError, loadConfig } from './config'
import { startServer } from './listen'
import { configuredSource } from './configuredSource'
import { apiPort } from './port'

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

// Skills come from config. The other endpoints return sample values until the server reads the vault.
const server = await startServer({ source: configuredSource(sampleSource, config.skills), port })
console.log(`API listening on http://${server.address}:${server.port}`)
