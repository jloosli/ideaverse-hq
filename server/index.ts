import { localConfigFile } from './config'
import { startServer } from './listen'
import { configuredSource } from './configuredSource'
import { apiPort } from './port'
import { createSkillRunner } from './skillRunner'
import { loadSetup } from './setup'
import { createTerminals } from './terminals'
import { keychainToken, todoistBigThings, todoistTasks } from './todoist'
import { vaultSource } from './vaultSource'

const { config, skills, claude, runnerOptions } = loadSetup()

let port: number
try {
  port = apiPort()
} catch (err) {
  console.error(`Config error: ${(err as Error).message}`)
  process.exit(1)
}

// Today, Efforts and the skills come from the vault, Big Things and the open task counts from Todoist, pins from config, and runs from the run log.
const runner = await createSkillRunner(runnerOptions)
// A login shell, as a new Terminal window opens, so the shell's PATH and setup match.
const terminals = createTerminals({ vaultPath: config.vaultPath, shell: [process.env.SHELL || '/bin/zsh', '-l'], command: claude, skills })
const token = keychainToken()
const bigThings = todoistBigThings({ token })
const tasks = todoistTasks({ token })
const source = configuredSource(vaultSource(config), { skills, pinned: config.pinnedSkills, runner, bigThings, tasks, configFile: localConfigFile })
const server = await startServer({ source, port, terminals })

// tsx watch restarts the server on every save. Stop the runs and terminals first, so no claude keeps editing the vault unwatched.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    Promise.allSettled([runner.stop(), terminals.stop()]).finally(() => process.exit(0))
  })
}
console.log(`API listening on http://${server.address}:${server.port}`)
