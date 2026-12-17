import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Markdown } from './Markdown'

const html = (source: string) => renderToStaticMarkup(<Markdown source={source} />)

describe('Markdown', () => {
  it('renders headings, lists, emphasis and code', () => {
    const out = html('## Talking points\n- Ask about **dates**\n- Check `v2`\n\n1. first\n')
    expect(out).toContain('<h2')
    expect(out).toContain('Talking points</h2>')
    expect(out).toMatch(/<ul[^>]*><li[^>]*>Ask about <strong>dates<\/strong><\/li><li[^>]*>Check <code[^>]*>v2<\/code><\/li><\/ul>/)
    expect(out).toMatch(/<ol[^>]*><li[^>]*>first<\/li><\/ol>/)
  })

  it('opens web links in a new tab', () => {
    expect(html('[thread](https://slack.com/x)')).toContain('<a href="https://slack.com/x" target="_blank" rel="noopener noreferrer"')
  })

  it('shows raw HTML as text and drops links that would run script', () => {
    const out = html('<img src=x onerror="alert(1)">\n\n[click](javascript:alert(1))')
    expect(out).not.toContain('<img')
    expect(out).toContain('&lt;img')
    expect(out).not.toContain('javascript:')
    expect(out).toContain('click')
  })

  it('renders GFM tables and task items', () => {
    const out = html('| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n')
    expect(out).toMatch(/<table[^>]*>.*<th[^>]*>a<\/th>.*<td[^>]*>2<\/td>.*<\/table>/s)
    expect(out).toContain('type="checkbox"')
  })
})
