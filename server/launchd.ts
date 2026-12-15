import path from 'node:path'
import type { Schedule, Weekday } from '../src/data/types'

const LABEL_PREFIX = 'com.ideaverse-hq.skill.'

/** The launchd label of a skill's scheduled job. The installer owns every job with this prefix. */
export const jobLabel = (skillId: string) => LABEL_PREFIX + skillId
export const isJobLabel = (label: string) => label.startsWith(LABEL_PREFIX)

/** Absolute paths the job needs. launchd's PATH is only /usr/bin:/bin:/usr/sbin:/sbin. */
export type JobPaths = { node: string; repo: string; claude: string; logDir: string }

// launchd numbers days from Sunday = 0.
const LAUNCHD_DAY: Record<Weekday, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const str = (s: string) => `<string>${xml(s)}</string>`

/** The plist of the launchd job that runs one skill on its schedule. */
export function plistFor({ id, schedule }: { id: string; schedule: Schedule }, paths: JobPaths): string {
  const args = [paths.node, '--import', 'tsx', 'server/runSkillCommand.ts', id]
  const log = path.join(paths.logDir, `${id}.log`)
  const entry = (day: Weekday, time: string) => {
    const [hour, minute] = time.split(':').map(Number)
    return `<dict>
      <key>Weekday</key>
      <integer>${LAUNCHD_DAY[day]}</integer>
      <key>Hour</key>
      <integer>${hour}</integer>
      <key>Minute</key>
      <integer>${minute}</integer>
    </dict>`
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${str(jobLabel(id))}
  <key>ProgramArguments</key>
  <array>
${args.map((a) => `    ${str(a)}`).join('\n')}
  </array>
  <key>WorkingDirectory</key>
  ${str(paths.repo)}
  <key>EnvironmentVariables</key>
  <dict>
    <key>CLAUDE_COMMAND</key>
    ${str(paths.claude)}
    <key>PATH</key>
    ${str(`${path.dirname(paths.node)}:/usr/bin:/bin:/usr/sbin:/sbin`)}
  </dict>
  <key>StartCalendarInterval</key>
  <array>
    ${schedule.days.flatMap((d) => schedule.times.map((t) => entry(d, t))).join('\n    ')}
  </array>
  <key>StandardOutPath</key>
  ${str(log)}
  <key>StandardErrorPath</key>
  ${str(log)}
</dict>
</plist>
`
}

export type Job = { label: string; text: string }

/** What to write and remove so the installed jobs match the wanted ones. Unchanged jobs are left alone. */
export function jobChanges(installed: Job[], wanted: Job[]): { write: Job[]; remove: string[] } {
  const have = new Map(installed.map((j) => [j.label, j.text]))
  return {
    write: wanted.filter((j) => have.get(j.label) !== j.text),
    remove: installed.filter((j) => !wanted.some((w) => w.label === j.label)).map((j) => j.label),
  }
}
