import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_API_PORT, apiPort } from './port'

const envFile = (text: string) => {
  const path = join(mkdtempSync(join(tmpdir(), 'port-')), '.env')
  writeFileSync(path, text)
  return path
}

describe('apiPort', () => {
  it('uses the default when API_PORT is set nowhere', () => {
    expect(apiPort({}, '/nonexistent/.env')).toBe(DEFAULT_API_PORT)
  })

  it('reads API_PORT from .env', () => {
    expect(apiPort({}, envFile('API_PORT=9001\n'))).toBe(9001)
  })

  it('prefers the environment over .env, as the server does', () => {
    expect(apiPort({ API_PORT: '9002' }, envFile('API_PORT=9001\n'))).toBe(9002)
  })
})
