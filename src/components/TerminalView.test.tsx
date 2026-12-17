import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TerminalView } from './TerminalView'

const noop = () => {}
const view = (input?: string) =>
  renderToStaticMarkup(
    <TerminalView sessions={[{ id: 's', title: 'Walk through task', skillId: 'task-walkthrough', input, ended: false }]} activeId="s" visible onSelect={noop} onNew={noop} onClose={noop} onEnd={noop} />,
  )

describe('TerminalView', () => {
  it('shows what a skill session works on in its tab', () => {
    expect(view('https://app.todoist.com/app/task/42')).toContain('https://app.todoist.com/app/task/42')
  })

  it('shows only the title when the session has no input', () => {
    expect(view()).toContain('Walk through task')
  })
})
