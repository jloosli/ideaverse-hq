import { describe, expect, it } from 'vitest'
import { linkProps } from './links'

describe('linkProps', () => {
  it('opens a web page in a new tab', () => {
    expect(linkProps('https://app.todoist.com/app/today')).toEqual({ href: 'https://app.todoist.com/app/today', target: '_blank', rel: 'noopener noreferrer' })
    expect(linkProps('http://localhost:3000')).toMatchObject({ target: '_blank' })
  })

  it('leaves a link to an app in the same tab', () => {
    expect(linkProps('obsidian://open?vault=ideaverse&file=Calendar%2F2026-12-14')).toEqual({ href: 'obsidian://open?vault=ideaverse&file=Calendar%2F2026-12-14' })
    expect(linkProps('todoist://task?id=1')).toEqual({ href: 'todoist://task?id=1' })
  })
})
