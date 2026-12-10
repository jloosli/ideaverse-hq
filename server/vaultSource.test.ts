import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { Effort, Today } from '../src/data/types'
import { createApp } from './app'
import { vaultSource, type VaultConfig } from './vaultSource'

// Pin the zone so "today" is a local date that differs from the UTC one.
process.env.TZ = 'America/Denver'

const config: VaultConfig = {
  vaultPath: fileURLToPath(new URL('./fixtures/vault', import.meta.url)),
  vaultName: 'Test Vault',
  dailyNotes: { folder: 'Calendar', filename: ['YYYY-MM-DD.md', 'YYYY/MM/YYYY-MM-DD.md'] },
  headings: { commitments: '## Big Things Today', meetings: '## Log' },
  effortFolders: ['Efforts/Active'],
  commitmentsSince: '2026-03-01',
  noteStatusFile: '.claude/state/daily-note.json',
}

// 22:30 on Sunday 15 March in Denver, already Monday 16 March in UTC.
const SUNDAY_NIGHT = new Date('2026-03-16T04:30:00Z')

const get = async (path: string, now = SUNDAY_NIGHT, cfg = config) => {
  const source = vaultSource(cfg, () => now)
  const app = createApp({ ...source, skills: async () => [], runs: async () => [], runSkill: async () => { throw new Error('unused') }, pinSkill: async () => { throw new Error('unused') } })
  const res = await app.request(path)
  expect(res.status).toBe(200)
  return res.json()
}

describe('GET /api/today from the vault', () => {
  it('lists the open items under the commitments heading in today\'s note, with their sources and due dates', async () => {
    const today = (await get('/api/today')) as Today
    expect(today.bigThings).toEqual([
      { text: 'Send the plan', source: 'Weekly Standup', due: '3/18' },
      { text: 'Book flights', source: '' },
      { text: 'Nested sub-step', source: 'Trip planning' },
    ])
  })

  it('counts open commitments in daily notes on or after the cutoff, and those added today', async () => {
    const today = (await get('/api/today')) as Today
    expect(today.openCommitments).toBe(5)
    expect(today.addedToday).toBe(3)
  })

  it('takes today in local time: the Denver evening still reads Sunday\'s note', async () => {
    const today = (await get('/api/today')) as Today
    expect(today.noteExists).toBe(true)
    expect(today.date).toBe('2026-03-15T06:00:00.000Z')
  })

  it('lists today\'s meetings, titled by the bold part of the entry, with a start only when the entry gives a time', async () => {
    const today = (await get('/api/today')) as Today
    expect(today.meetings).toEqual([
      { title: 'Weekly Standup', start: '2026-03-15T15:00:00.000Z' },
      { title: 'Pricing workshop', start: '2026-03-15T16:00:00.000Z' },
      { title: 'Design review', start: '2026-03-15T20:30:00.000Z' },
      { title: 'All day — Offsite' },
      { title: 'Planning', start: '2026-03-15T20:00:00.000Z' },
      { title: 'Lunch chat' },
    ])
  })

  it('reads the daily-note state file', async () => {
    const today = (await get('/api/today')) as Today
    expect(today.note).toEqual({ coveredThrough: '2026-03-15T13:02:00.000Z', pendingTranscripts: 2 })
  })

  it('links to today\'s note in Obsidian', async () => {
    const today = (await get('/api/today')) as Today
    expect(today.dailyNoteLink).toBe('obsidian://open?vault=Test%20Vault&file=Calendar%2F2026-03-15.md')
  })

  it('says when today\'s note does not exist yet, and still counts earlier commitments', async () => {
    const today = (await get('/api/today', new Date('2026-03-16T18:00:00Z'))) as Today
    expect(today.noteExists).toBe(false)
    expect(today.meetings).toEqual([])
    expect(today.bigThings).toEqual([])
    expect(today.addedToday).toBe(0)
    expect(today.openCommitments).toBe(5)
  })

  it('never runs JavaScript frontmatter', async () => {
    await get('/api/today')
    await get('/api/efforts')
    expect((globalThis as { __vaultPwned?: boolean }).__vaultPwned).toBeUndefined()
  })

  it('reads daily notes whose filename pattern repeats a token', async () => {
    const today = (await get('/api/today', SUNDAY_NIGHT, { ...config, dailyNotes: { folder: 'ByYear', filename: ['YYYY/YYYY-MM-DD.md'] } })) as Today
    expect(today.bigThings).toEqual([{ text: 'Filed by year', source: '' }])
    expect(today.dailyNoteLink).toBe('obsidian://open?vault=Test%20Vault&file=ByYear%2F2026%2F2026-03-15.md')
  })

  it('still reads today\'s note when the cutoff is later than today', async () => {
    const today = (await get('/api/today', SUNDAY_NIGHT, { ...config, commitmentsSince: '2026-04-01' })) as Today
    expect(today.noteExists).toBe(true)
    expect(today.bigThings.map((b) => b.text)).toEqual(['Send the plan', 'Book flights', 'Nested sub-step'])
    expect(today.meetings).toHaveLength(6)
    expect(today.openCommitments).toBe(0)
  })

  it('treats a missing state file as not processed', async () => {
    const today = (await get('/api/today', SUNDAY_NIGHT, { ...config, noteStatusFile: 'no/such/file.json' })) as Today
    expect(today.note).toEqual({ coveredThrough: null, pendingTranscripts: 0 })
  })
})

describe('GET /api/efforts from the vault', () => {
  const efforts = async () => {
    const list = (await get('/api/efforts')) as Effort[]
    return Object.fromEntries(list.map((e) => [e.name, e]))
  }

  it('lists every note in the effort folders, highest rank first', async () => {
    const list = (await get('/api/efforts')) as Effort[]
    expect(list.map((e) => [e.name, e.rank])).toEqual([['Quiet Effort', 5], ['Garden Project', 3], ['Edge Effort', 1]])
  })

  it('gives each effort its folder and a link that opens the note in Obsidian', async () => {
    expect((await efforts())['Garden Project']).toMatchObject({
      folder: 'Efforts/Active',
      link: 'obsidian://open?vault=Test%20Vault&file=Efforts%2FActive%2FGarden%20Project.md',
    })
  })

  it('finds links by filename or alias, including piped and heading links', async () => {
    expect((await efforts())['Garden Project']).toMatchObject({ lastTouched: '2026-03-15T06:00:00.000Z', daysActive30: 3 })
  })

  it('counts a note 29 days back in the 30-day window but not one 30 days back, with a formatted link label', async () => {
    expect((await efforts())['Edge Effort']).toMatchObject({ lastTouched: '2026-02-14T07:00:00.000Z', daysActive30: 1 })
  })

  it('ignores links in code, in notes that are not daily notes, and to a same-named note in another folder', async () => {
    expect((await efforts())['Quiet Effort']).toMatchObject({ lastTouched: null, daysActive30: 0 })
  })
})
