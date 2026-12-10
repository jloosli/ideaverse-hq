// Stands in for `claude -p … --output-format stream-json` in tests. The prompt picks what it does.
import { mkdirSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const prompt = args[args.indexOf('-p') + 1]
const say = (event) => console.log(JSON.stringify(event))
const toolUse = (name, input) => say({ type: 'assistant', message: { content: [{ type: 'tool_use', id: name, name, input }] } })
const result = (text, extra = {}) => say({ type: 'result', subtype: 'success', is_error: false, result: text, permission_denials: [], ...extra })

say({ type: 'system', subtype: 'init', cwd: process.cwd(), tools: ['Read', 'Edit'] })

if (prompt === '/write-note') {
  mkdirSync('Notes', { recursive: true })
  writeFileSync('Notes/Fake Output.md', '# Fake\n')
  toolUse('Write', { file_path: `${process.cwd()}/Notes/Fake Output.md`, content: '# Fake' })
  result('Done. Wrote `Notes/Fake Output.md` and linked [[Somewhere Else]].')
} else if (prompt === '/edit-quietly') {
  // Like the daily-note skill: edits notes but names none of them by path.
  mkdirSync('Calendar', { recursive: true })
  writeFileSync('Calendar/Today.md', '# Today\n')
  writeFileSync('Calendar/Yesterday.md', '# Yesterday\n')
  toolUse('Edit', { file_path: `${process.cwd()}/Calendar/Yesterday.md` })
  for (let i = 0; i < 3; i++) toolUse('Edit', { file_path: `${process.cwd()}/Calendar/Today.md` })
  result('Daily note updated. Calendar chain: previous → [[Yesterday]]')
} else if (prompt === '/crash') {
  for (let i = 1; i <= 60; i++) console.log(`progress line ${i}`)
  console.error('fatal: something broke')
  process.exit(2)
} else if (prompt === '/denied') {
  toolUse('Bash', { command: 'ls' })
  say({ type: 'user', message: { content: [{ type: 'tool_result', is_error: true, content: "Claude requested permissions to use Bash, but you haven't granted it yet." }] } })
  result('I could not finish: I need Bash.', { permission_denials: [{ tool_name: 'Bash', tool_use_id: 'Bash', tool_input: { command: 'ls' } }] })
} else if (prompt === '/slow') {
  await new Promise((r) => setTimeout(r, 400))
  result('Slow run done.')
} else if (prompt === '/args') {
  writeFileSync('.fake-claude-args.json', JSON.stringify(args))
  result('Recorded my arguments.')
} else {
  result('Nothing to do.')
}
