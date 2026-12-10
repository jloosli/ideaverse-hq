// npm run schedule:install [-- --uninstall | --dry-run]
// Keeps launchd in step with the vault: one job per skill with a schedule, on this Mac only.
// The vault syncs between machines, so run this on the one Mac that should run scheduled skills.
import { execFileSync } from 'node:child_process'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import path from 'node:path'
import { isJobLabel, type Job, jobChanges, jobLabel, plistFor } from './launchd'
import { openRunLog } from './runLog'
import { loadEnv, loadSetup, runLogFile, stateDir } from './setup'

const uninstall = process.argv.includes('--uninstall')
// Prints what would change, with each new plist, and touches nothing.
const dryRun = process.argv.includes('--dry-run')
const agents = path.join(homedir(), 'Library', 'LaunchAgents')
const domain = `gui/${userInfo().uid}`
const plistPath = (label: string) => path.join(agents, `${label}.plist`)
const labelOf = (file: string) => path.basename(file, '.plist')

// Removing jobs needs no vault, so --uninstall works even when the config is broken or gone.
loadEnv()
const setup = uninstall ? undefined : loadSetup()

// launchd's PATH can't find claude, so the job gets its full path.
function claudePath(): string {
  const command = setup!.claude[0]
  if (path.isAbsolute(command)) return command
  try {
    return execFileSync('/bin/sh', ['-c', 'command -v "$1"', 'sh', command], { encoding: 'utf8' }).trim()
  } catch {
    console.error(`Could not find ${command} on PATH. Set CLAUDE_COMMAND in .env to its full path.`)
    process.exit(1)
  }
}

const launchctl = (...args: string[]) => execFileSync('launchctl', args, { stdio: 'pipe' })
// bootout fails when the job isn't loaded, which is fine.
const unload = (label: string) => {
  try {
    launchctl('bootout', `${domain}/${label}`)
  } catch {}
}
// bootstrap straight after bootout sometimes fails with an I/O error while launchd finishes unloading. Try again once.
async function load(label: string) {
  try {
    launchctl('bootstrap', domain, plistPath(label))
  } catch {
    await new Promise((r) => setTimeout(r, 1000))
    launchctl('bootstrap', domain, plistPath(label))
  }
}

const all = setup ? await setup.skills() : []
const installed: Job[] = await Promise.all(
  (await readdir(agents).catch(() => [] as string[]))
    .filter((f) => f.endsWith('.plist') && isJobLabel(labelOf(f)))
    .map(async (f) => ({ label: labelOf(f), text: await readFile(path.join(agents, f), 'utf8') })),
)
// No skills at all means a wrong skillsFolder or VAULT_PATH, not that every schedule was taken out.
if (!uninstall && all.length === 0 && installed.length > 0) {
  console.error('Found no skills in the vault, so left the installed jobs alone. Check VAULT_PATH and skillsFolder. To remove every job, use --uninstall.')
  process.exit(1)
}

const scheduled = all.flatMap((s) => (s.schedule ? [{ id: s.id, schedule: s.schedule }] : []))
const paths = { node: process.execPath, repo: process.cwd(), claude: scheduled.length ? claudePath() : '', logDir: path.join(stateDir, 'logs') }
const wanted: Job[] = scheduled.map((s) => ({ label: jobLabel(s.id), text: plistFor(s, paths) }))
const { write, remove } = jobChanges(installed, wanted)
if (!uninstall && !wanted.length) console.log('No skills have a schedule.')

if (dryRun) {
  for (const label of remove) console.log(`Would remove ${label}`)
  for (const job of write) console.log(`Would install ${plistPath(job.label)}:\n${job.text}`)
  process.exit(0)
}

// Unloading a job stops a run it has going, so leave a job alone while its skill is running.
const runs = await (await openRunLog(runLogFile())).list()
const busy = (label: string) => runs.some((r) => r.status === 'running' && jobLabel(r.skillId) === label)

await mkdir(agents, { recursive: true })
await mkdir(paths.logDir, { recursive: true })
let failed = false
const each = async (label: string, verb: string, act: () => Promise<void>) => {
  if (busy(label)) {
    console.log(`Skipped ${label}: its skill is running. Run the installer again once it ends.`)
    failed = true
    return
  }
  try {
    await act()
    console.log(`${verb} ${label}`)
  } catch (err) {
    console.error(`Could not update ${label}: ${(err as Error).message}`)
    failed = true
  }
}
for (const label of remove) {
  await each(label, 'Removed', async () => {
    unload(label)
    await rm(plistPath(label), { force: true })
  })
}
for (const job of write) {
  await each(job.label, 'Installed', async () => {
    unload(job.label)
    await writeFile(plistPath(job.label), job.text)
    try {
      await load(job.label)
    } catch (err) {
      // Without its file, the next install sees the job as new and tries again.
      await rm(plistPath(job.label), { force: true })
      throw err
    }
  })
}
const unchanged = wanted.length - write.length
if (unchanged) console.log(`${unchanged} job${unchanged === 1 ? '' : 's'} unchanged`)
process.exit(failed ? 1 : 0)
