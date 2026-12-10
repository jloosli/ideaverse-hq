import { describe, expect, it } from 'vitest'
import { pickSource } from './source'
import { sampleSource } from './sample'

describe('pickSource', () => {
  it('uses the sample source when VITE_SAMPLE=1', () => {
    expect(pickSource({ VITE_SAMPLE: '1' })).toBe(sampleSource)
  })

  it('uses the server source by default', async () => {
    const urls: string[] = []
    const source = pickSource({}, (input) => {
      urls.push(String(input))
      return Promise.resolve(Response.json([]))
    })
    expect(source).not.toBe(sampleSource)
    await source.skills()
    expect(urls).toEqual(['/api/skills'])
  })
})
