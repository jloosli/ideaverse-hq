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
  headings: { meetings: '## Log' },
  effortFolders: ['Efforts/Active'],
  noteStatusFile: '.claude/state/daily-note.json',
  calendarFile: 'AIOS/Skills/meeting-prep/calendar.json',
  meetingPrepFolder: '.meeting-prep',
}

// 22:30 on Sunday 15 March in Denver, already Monday 16 March in UTC.
const SUNDAY_NIGHT = new Date('2026-03-16T04:30:00Z')

const request = (path: string, now = SUNDAY_NIGHT, cfg = config) => {
  const source = vaultSource(cfg, () => now)
  const app = createApp({ ...source, today: async () => ({ ...(await source.today()), bigThings: { items: [] }, tasks: { open: 0, fromAgent: 0, staleAgent: 0 } }), skills: async () => [], runs: async () => [], runOutput: async () => undefined, runSkill: async () => { throw new Error('unused') }, pinSkill: async () => { throw new Error('unused') } })
  return app.request(path)
}

const get = async (path: string, now = SUNDAY_NIGHT, cfg = config) => {
  const res = await request(path, now, cfg)
  expect(res.status).toBe(200)
  return res.json()
}

describe('GET /api/today from the vault', () => {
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

  it('says when today\'s note does not exist yet', async () => {
    const today = (await get('/api/today', new Date('2026-03-16T18:00:00Z'))) as Today
    expect(today.noteExists).toBe(false)
    expect(today.meetings).toEqual([])
  })

  it('never runs JavaScript frontmatter', async () => {
    await get('/api/today')
    await get('/api/efforts')
    expect((globalThis as { __vaultPwned?: boolean }).__vaultPwned).toBeUndefined()
  })

  it('reads daily notes whose filename pattern repeats a token', async () => {
    const today = (await get('/api/today', SUNDAY_NIGHT, { ...config, dailyNotes: { folder: 'ByYear', filename: ['YYYY/YYYY-MM-DD.md'] } })) as Today
    expect(today.meetings).toEqual([{ title: 'Filed by year' }])
    expect(today.dailyNoteLink).toBe('obsidian://open?vault=Test%20Vault&file=ByYear%2F2026%2F2026-03-15.md')
  })

  it('reads today\'s calendar events, with times as UTC ISO times', async () => {
    const today = (await get('/api/today')) as Today
    expect(today.calendar).toEqual({
      readAt: '2026-03-15T13:30:12.000Z',
      events: [
        { id: 'e1', subject: 'Offsite', start: '2026-03-15T06:00:00.000Z', end: '2026-03-16T06:00:00.000Z', allDay: true, tentative: false },
        { id: 'e2', subject: 'Weekly Standup', start: '2026-03-15T15:00:00.000Z', end: '2026-03-15T15:30:00.000Z', allDay: false, tentative: false, joinUrl: 'https://teams.microsoft.com/l/meetup-join/abc' },
        { id: 'e3', subject: 'Vendor call', start: '2026-03-15T20:00:00.000Z', end: '2026-03-15T21:00:00.000Z', allDay: false, tentative: true },
      ],
    })
  })

  it('has no calendar when the file is missing', async () => {
    const today = (await get('/api/today', SUNDAY_NIGHT, { ...config, calendarFile: 'no/such/calendar.json' })) as Today
    expect(today.calendar).toBeNull()
  })

  it('has no calendar when the file is for another day', async () => {
    const today = (await get('/api/today', SUNDAY_NIGHT, { ...config, calendarFile: 'AIOS/Skills/meeting-prep/old-calendar.json' })) as Today
    expect(today.calendar).toBeNull()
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

describe('GET /api/meeting-prep from the vault', () => {
  const prep = (eventId: string, cfg = config) => request(`/api/meeting-prep?eventId=${encodeURIComponent(eventId)}`, SUNDAY_NIGHT, cfg)

  it('finds the prep note whose frontmatter names the event, and returns its body', async () => {
    const res = await prep('AAkALg/abc+1=')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      eventId: 'AAkALg/abc+1=',
      subject: 'Weekly Standup',
      preparedAt: '2026-03-15T13:31:40.000Z',
      markdown: '# Weekly Standup\n9:00–9:30am\n\n## Talking points\n- Ask about the release date\n',
    })
  })

  it('answers 404 when no note names the event, or the folder is missing', async () => {
    expect((await prep('e2')).status).toBe(404)
    expect((await prep('AAkALg/abc+1=', { ...config, meetingPrepFolder: 'no/such/folder' })).status).toBe(404)
  })

  it('never runs JavaScript frontmatter in a prep note', async () => {
    expect((await prep('e3')).status).toBe(404)
    expect((globalThis as { __vaultPwned?: boolean }).__vaultPwned).toBeUndefined()
  })

  it('answers 400 without an event id', async () => {
    expect((await request('/api/meeting-prep')).status).toBe(400)
  })
})
