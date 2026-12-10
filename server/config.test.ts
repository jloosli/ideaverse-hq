import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadConfig, setPinned } from './config'

const example = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'))
const env = { VAULT_PATH: '/tmp/test-vault' }
const load = (raw: unknown, e: Record<string, string | undefined> = env) =>
  loadConfig({ env: e, readFile: () => JSON.stringify(raw) })
const withSkill = (skill: Record<string, unknown>) => ({ ...example, skills: [skill] })

describe('loadConfig', () => {
  it('accepts config.example.json', () => {
    const config = load(example)
    expect(config.vaultPath).toBe('/tmp/test-vault')
    expect(config.skills.length).toBeGreaterThan(0)
  })

  it('names a missing key', () => {
    const { vaultName: _, ...rest } = example
    expect(() => load(rest)).toThrow(/vaultName/)
  })

  it('names a key with the wrong type', () => {
    expect(() => load({ ...example, effortFolders: 'Efforts' })).toThrow(/effortFolders/)
    expect(() => load({ ...example, headings: { ...example.headings, commitments: 3 } })).toThrow(/headings\.commitments/)
  })

  it('rejects a commitmentsSince that is not an ISO date', () => {
    expect(() => load({ ...example, commitmentsSince: 'last week' })).toThrow(/commitmentsSince/)
    expect(() => load({ ...example, commitmentsSince: '2026-02-30' })).toThrow(/commitmentsSince/)
  })

  it('rejects an unknown skill mode', () => {
    expect(() => load(withSkill({ ...example.skills[0], mode: 'sometimes' }))).toThrow(/skills\[0\]\.mode/)
  })

  it('requires allowedTools on a background skill', () => {
    const { allowedTools: _, ...skill } = example.skills.find((s: { mode: string }) => s.mode === 'background')
    expect(() => load(withSkill(skill))).toThrow(/skills\[0\]\.allowedTools/)
  })

  it('lets a terminal skill leave out allowedTools', () => {
    const skill = { id: 't', label: 'T', description: 'd', mode: 'terminal', pinned: false, prompt: '/t' }
    expect(load(withSkill(skill)).skills[0].id).toBe('t')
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

  it('changes only that skill\'s pinned and keeps every other key and value', () => {
    const out = setPinned(text, 'weekly-review', true)
    const want = structuredClone(example)
    want.skills[1].pinned = true
    expect(JSON.parse(out)).toEqual(want)
    expect(out).toBe(text.replace('"pinned": false', '"pinned": true'))
  })

  it('keeps keys the server does not know', () => {
    const extra = JSON.stringify({ ...example, comment: 'mine', skills: [{ ...example.skills[0], color: 'blue' }] }, null, 4)
    const out = setPinned(extra, 'daily-note', false)
    expect(JSON.parse(out)).toEqual({ ...example, comment: 'mine', skills: [{ ...example.skills[0], color: 'blue', pinned: false }] })
    expect(out).toBe(extra.replace('"pinned": true', '"pinned": false'))
  })

  it('throws for a skill that is not in the file', () => {
    expect(() => setPinned(text, 'nope', true)).toThrow(/nope/)
  })
})
