import { describe, expect, it } from 'vitest'
import { jobChanges, jobLabel, plistFor } from './launchd'

const paths = { node: '/opt/node/bin/node', repo: '/Users/me/hq & co', claude: '/Users/me/.local/bin/claude', logDir: '/Users/me/.ideaverse-hq/logs' }

describe('plistFor', () => {
  const plist = plistFor({ id: 'daily', schedule: { times: ['07:05'], days: ['mon', 'fri', 'sun'] } }, paths)

  it('labels the job after the skill', () => {
    expect(jobLabel('daily')).toBe('com.ideaverse-hq.skill.daily')
    expect(plist).toContain('<key>Label</key>\n  <string>com.ideaverse-hq.skill.daily</string>')
  })

  it('runs the skill command from the repo with full paths, escaping XML', () => {
    expect(plist).toContain(`<key>ProgramArguments</key>
  <array>
    <string>/opt/node/bin/node</string>
    <string>--import</string>
    <string>tsx</string>
    <string>server/runSkillCommand.ts</string>
    <string>daily</string>
  </array>`)
    expect(plist).toContain('<key>WorkingDirectory</key>\n  <string>/Users/me/hq &amp; co</string>')
    expect(plist).toContain('<key>CLAUDE_COMMAND</key>\n    <string>/Users/me/.local/bin/claude</string>')
    expect(plist).toContain('<key>PATH</key>\n    <string>/opt/node/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>')
    expect(plist).toContain('<key>StandardOutPath</key>\n  <string>/Users/me/.ideaverse-hq/logs/daily.log</string>')
  })

  it('has one calendar entry per day, with launchd numbering Sunday as 0', () => {
    const entry = (day: number) => `<dict>
      <key>Weekday</key>
      <integer>${day}</integer>
      <key>Hour</key>
      <integer>7</integer>
      <key>Minute</key>
      <integer>5</integer>
    </dict>`
    expect(plist).toContain(`<key>StartCalendarInterval</key>
  <array>
    ${entry(1)}
    ${entry(5)}
    ${entry(0)}
  </array>`)
  })

  it('has one calendar entry per day and time', () => {
    const twice = plistFor({ id: 'daily', schedule: { times: ['07:00', '16:30'], days: ['mon', 'tue'] } }, paths)
    const at = [...twice.matchAll(/<key>Weekday<\/key>\s*<integer>(\d)<\/integer>\s*<key>Hour<\/key>\s*<integer>(\d+)<\/integer>\s*<key>Minute<\/key>\s*<integer>(\d+)<\/integer>/g)].map((m) => m.slice(1).join(' '))
    expect(at).toEqual(['1 7 0', '1 16 30', '2 7 0', '2 16 30'])
  })
})

describe('jobChanges', () => {
  it('writes new and changed jobs and removes jobs whose skill has no schedule', () => {
    const installed = [
      { label: 'com.ideaverse-hq.skill.same', text: 'A' },
      { label: 'com.ideaverse-hq.skill.changed', text: 'old' },
      { label: 'com.ideaverse-hq.skill.dropped', text: 'X' },
    ]
    const wanted = [
      { label: 'com.ideaverse-hq.skill.same', text: 'A' },
      { label: 'com.ideaverse-hq.skill.changed', text: 'new' },
      { label: 'com.ideaverse-hq.skill.added', text: 'B' },
    ]
    expect(jobChanges(installed, wanted)).toEqual({
      write: [
        { label: 'com.ideaverse-hq.skill.changed', text: 'new' },
        { label: 'com.ideaverse-hq.skill.added', text: 'B' },
      ],
      remove: ['com.ideaverse-hq.skill.dropped'],
    })
  })
})
