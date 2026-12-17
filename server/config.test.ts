import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CALENDAR_FILE, loadConfig, setPinned } from './config'

const example = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'))
const env = { VAULT_PATH: '/tmp/test-vault' }
const load = (raw: unknown, e: Record<string, string | undefined> = env) =>
  loadConfig({ env: e, readFile: () => JSON.stringify(raw) })

describe('loadConfig', () => {
  it('accepts config.example.json', () => {
    const config = load(example)
    expect(config.vaultPath).toBe('/tmp/test-vault')
    expect(config.skillsFolder).toBe('.claude/skills')
    expect(config.pinnedSkills).toEqual(['daily-note'])
  })

  it('names a missing key', () => {
    const { vaultName: _, ...rest } = example
    expect(() => load(rest)).toThrow(/vaultName/)
  })

  it('names a key with the wrong type', () => {
    expect(() => load({ ...example, effortFolders: 'Efforts' })).toThrow(/effortFolders/)
    expect(() => load({ ...example, headings: { ...example.headings, meetings: 3 } })).toThrow(/headings\.meetings/)
  })

  it('treats a missing pinnedSkills as none pinned', () => {
    const { pinnedSkills: _, ...rest } = example
    expect(load(rest).pinnedSkills).toEqual([])
  })

  it('reads meetingPrepFolder, with .meeting-prep when the key is missing', () => {
    expect(load(example).meetingPrepFolder).toBe('.meeting-prep')
    expect(load({ ...example, meetingPrepFolder: 'Prep' }).meetingPrepFolder).toBe('Prep')
    expect(() => load({ ...example, meetingPrepFolder: '' })).toThrow(/meetingPrepFolder/)
  })

  it('reads calendarFile from the vault default when the key is missing', () => {
    const { calendarFile: _, ...rest } = example
    expect(load(rest).calendarFile).toBe(DEFAULT_CALENDAR_FILE)
    expect(DEFAULT_CALENDAR_FILE).toBe('AIOS/Skills/meeting-prep/calendar.json')
    expect(load({ ...example, calendarFile: 'Other/calendar.json' }).calendarFile).toBe('Other/calendar.json')
    expect(() => load({ ...example, calendarFile: '' })).toThrow(/calendarFile/)
  })

  it('says the skills list now lives in the vault', () => {
    expect(() => load({ ...example, skills: [] })).toThrow(/skills.*SKILL\.md/)
  })

  it('takes dailyNotes.filename as one pattern or a list of them', () => {
    const withFilename = (filename: unknown) => load({ ...example, dailyNotes: { ...example.dailyNotes, filename } })
    expect(withFilename('YYYY-MM-DD.md').dailyNotes.filename).toEqual(['YYYY-MM-DD.md'])
    expect(withFilename(['YYYY-MM-DD.md', 'YYYY/MM/YYYY-MM-DD.md']).dailyNotes.filename).toEqual(['YYYY-MM-DD.md', 'YYYY/MM/YYYY-MM-DD.md'])
    expect(() => withFilename([])).toThrow(/dailyNotes\.filename/)
    expect(() => withFilename(['YYYY-MM-DD.md', ''])).toThrow(/dailyNotes\.filename\[1\]/)
  })

  it('names a missing VAULT_PATH', () => {
    expect(() => load(example, {})).toThrow(/VAULT_PATH/)
  })

  it('says when config.local.json is missing or not JSON', () => {
    const missing = () => { throw Object.assign(new Error('nope'), { code: 'ENOENT' }) }
    expect(() => loadConfig({ env, readFile: missing })).toThrow(/config\.local\.json/)
    expect(() => loadConfig({ env, readFile: () => '{ not json' })).toThrow(/config\.local\.json/)
  })
})

describe('setPinned', () => {
  const text = JSON.stringify(example, null, 2) + '\n'

  it('adds and removes the skill in pinnedSkills and keeps every other key and value', () => {
    const on = setPinned(text, 'weekly-review', true)
    expect(JSON.parse(on)).toEqual({ ...example, pinnedSkills: ['daily-note', 'weekly-review'] })
    const off = setPinned(on, 'daily-note', false)
    expect(JSON.parse(off)).toEqual({ ...example, pinnedSkills: ['weekly-review'] })
    expect(off.endsWith('}\n')).toBe(true)
  })

  it('keeps the indentation and keys the server does not know', () => {
    const extra = JSON.stringify({ ...example, comment: 'mine' }, null, 4)
    const out = setPinned(extra, 'daily-note', false)
    expect(JSON.parse(out)).toEqual({ ...example, comment: 'mine', pinnedSkills: [] })
    expect(out).toMatch(/^\{\n {4}"/)
  })

  it('adds pinnedSkills when the file has none, and pins a skill once', () => {
    const { pinnedSkills: _, ...rest } = example
    const out = setPinned(setPinned(JSON.stringify(rest), 'a', true), 'a', true)
    expect(JSON.parse(out).pinnedSkills).toEqual(['a'])
  })
})
