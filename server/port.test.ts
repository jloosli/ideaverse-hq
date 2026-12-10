import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_API_PORT, DEFAULT_WEB_PORT, apiPort, webPort } from './port'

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

  it.each(['0', '', 'abc', '70000', '80.5'])('rejects API_PORT=%j', (value) => {
    expect(() => apiPort({ API_PORT: value }, '/nonexistent/.env')).toThrow(/API_PORT/)
  })

  it('prefers the environment over .env, as the server does', () => {
    expect(apiPort({ API_PORT: '9002' }, envFile('API_PORT=9001\n'))).toBe(9002)
  })
})

describe('webPort', () => {
  it('uses the default when WEB_PORT is set nowhere', () => {
    expect(webPort({}, '/nonexistent/.env')).toBe(DEFAULT_WEB_PORT)
  })

  it('reads WEB_PORT from the environment and .env, the environment first', () => {
    expect(webPort({}, envFile('WEB_PORT=9101\n'))).toBe(9101)
    expect(webPort({ WEB_PORT: '9102' }, envFile('WEB_PORT=9101\n'))).toBe(9102)
  })

  it('rejects a bad WEB_PORT', () => {
    expect(() => webPort({ WEB_PORT: 'abc' }, '/nonexistent/.env')).toThrow(/WEB_PORT/)
  })
})
