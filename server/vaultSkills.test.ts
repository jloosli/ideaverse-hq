import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSkills } from './vaultSkills'

let vault: string
beforeEach(() => {
  vault = mkdtempSync(path.join(tmpdir(), 'hq-skills-'))
})
afterEach(() => rmSync(vault, { recursive: true, force: true }))

function skill(id: string, frontmatter: string) {
  mkdirSync(path.join(vault, 'Skills', id), { recursive: true })
  writeFileSync(path.join(vault, 'Skills', id, 'SKILL.md'), `---\nname: ${id}\ndescription: >\n  Long trigger text\n  for Claude.\n${frontmatter}---\n# ${id}\n`)
}

const background = `metadata:
  hq:
    label: Process daily note
    description: Fold meetings into the daily note
    mode: background
    allowedTools:
      - Read
      - Bash(python3:*)
`

describe('readSkills', () => {
  it('reads metadata.hq, takes the id from the folder and makes the default prompt', async () => {
    skill('daily', background)
    expect(await readSkills(vault, 'Skills')).toEqual([
      {
        id: 'daily',
        label: 'Process daily note',
        description: 'Fold meetings into the daily note',
        mode: 'background',
        prompt: 'Run the daily skill: read Skills/daily/SKILL.md and follow it.',
        allowedTools: ['Read', 'Bash(python3:*)'],
      },
    ])
  })

  it('uses a prompt the skill gives, and lets a terminal skill leave out allowedTools', async () => {
    skill('review', 'metadata:\n  hq:\n    label: Review\n    description: Sweep the week\n    mode: terminal\n    prompt: Run the review for today\n')
    expect(await readSkills(vault, 'Skills')).toEqual([
      { id: 'review', label: 'Review', description: 'Sweep the week', mode: 'terminal', prompt: 'Run the review for today' },
    ])
  })

  it('leaves out folders with no SKILL.md or no metadata.hq, sorted by id', async () => {
    skill('b', background)
    skill('a', background)
    skill('helper', 'metadata:\n  author: me\n')
    mkdirSync(path.join(vault, 'Skills', 'shared'))
    writeFileSync(path.join(vault, 'Skills', 'CLAUDE.md'), '# not a skill')
    expect((await readSkills(vault, 'Skills')).map((s) => s.id)).toEqual(['a', 'b'])
  })

  it('reads a schedule', async () => {
    skill('daily', background + '    schedule:\n      time: "07:00"\n      days: [mon, tue, wed, thu, fri]\n')
    expect((await readSkills(vault, 'Skills'))[0].schedule).toEqual({ times: ['07:00'], days: ['mon', 'tue', 'wed', 'thu', 'fri'] })
  })

  it('reads a schedule with several times, sorted and without repeats', async () => {
    skill('twice', background + '    schedule:\n      time: ["16:00", "07:00", "16:00"]\n      days: [mon]\n')
    expect((await readSkills(vault, 'Skills'))[0].schedule).toEqual({ times: ['07:00', '16:00'], days: ['mon'] })
  })

  it('skips a skill with a bad schedule and says what is wrong', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    skill('late', background + '    schedule:\n      time: "25:00"\n      days: [mon]\n')
    skill('someday', background + '    schedule:\n      time: "07:00"\n      days: [monday]\n')
    skill('nodays', background + '    schedule:\n      time: "07:00"\n      days: []\n')
    skill('notimes', background + '    schedule:\n      time: []\n      days: [mon]\n')
    skill('terminal', background.replace('mode: background', 'mode: terminal') + '    schedule:\n      time: "07:00"\n      days: [mon]\n')
    expect(await readSkills(vault, 'Skills')).toEqual([])
    const said = warn.mock.calls.map((c) => String(c[0])).join('\n')
    expect(said).toMatch(/late\/SKILL\.md: metadata\.hq\.schedule\.time must be a time like "07:00"/)
    expect(said).toMatch(/someday\/SKILL\.md: metadata\.hq\.schedule\.days must list days from mon, tue, wed, thu, fri, sat, sun/)
    expect(said).toMatch(/nodays\/SKILL\.md: metadata\.hq\.schedule\.days must list days/)
    expect(said).toMatch(/notimes\/SKILL\.md: metadata\.hq\.schedule\.time must be a time like "07:00"/)
    expect(said).toMatch(/terminal\/SKILL\.md: metadata\.hq\.schedule needs mode "background"/)
    warn.mockRestore()
  })

  it('reads a missing skills folder as no skills', async () => {
    expect(await readSkills(vault, 'Nope')).toEqual([])
  })

  it('skips a skill with a bad block or bad YAML and names the file and key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    skill('good', background)
    skill('mode', background.replace('mode: background', 'mode: sometimes'))
    skill('tools', background.replace(/ {4}allowedTools:[\s\S]*/, ''))
    skill('yaml', 'metadata: [unclosed\n')
    expect((await readSkills(vault, 'Skills')).map((s) => s.id)).toEqual(['good'])
    const said = warn.mock.calls.map((c) => String(c[0])).join('\n')
    expect(said).toMatch(/Skills\/mode\/SKILL\.md: metadata\.hq\.mode/)
    expect(said).toMatch(/Skills\/tools\/SKILL\.md: metadata\.hq\.allowedTools is required/)
    expect(said).toMatch(/Skills\/yaml\/SKILL\.md/)
    warn.mockRestore()
  })
})
