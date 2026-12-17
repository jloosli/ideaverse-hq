// Stands in for `claude -p … --output-format stream-json` in tests. The prompt picks what it does.
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const prompt = args[args.indexOf('-p') + 1]
const say = (event) => console.log(JSON.stringify(event))
let nextId = 0
const toolUse = (name, input, { error } = {}) => {
  const id = `tool-${++nextId}`
  say({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } })
  say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: Boolean(error), content: error ?? 'ok' }] } })
}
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
  // Failed edits don't count: Yesterday has one edit that worked and four that didn't.
  toolUse('Edit', { file_path: `${process.cwd()}/Calendar/Yesterday.md` })
  for (let i = 0; i < 4; i++) toolUse('Edit', { file_path: `${process.cwd()}/Calendar/Yesterday.md` }, { error: 'String to replace not found in file.' })
  for (let i = 0; i < 3; i++) toolUse('Edit', { file_path: `${process.cwd()}/Calendar/Today.md` })
  result('Daily note updated. Calendar chain: previous → [[Yesterday]]')
} else if (prompt === '/emphasis') {
  mkdirSync('Notes', { recursive: true })
  writeFileSync('Notes/Primary.md', '# Primary\n')
  writeFileSync('Notes/Other.md', '# Other\n')
  toolUse('Write', { file_path: `${process.cwd()}/Notes/Primary.md` })
  for (let i = 0; i < 3; i++) toolUse('Edit', { file_path: `${process.cwd()}/Notes/Other.md` })
  result('Wrote **Notes/Primary.md** and tidied another note.')
} else if (prompt === '/crash') {
  for (let i = 1; i <= 60; i++) console.log(`progress line ${i}`)
  console.error('fatal: something broke')
  process.exit(2)
} else if (prompt === '/denied') {
  toolUse('Bash', { command: 'ls' }, { error: "Permission to use Bash has been denied because Claude Code is running in don't ask mode." })
  result('I could not finish: I need Bash.', { permission_denials: [{ tool_name: 'Bash', tool_use_id: 'Bash', tool_input: { command: 'ls' } }] })
} else if (prompt === '/slow') {
  await new Promise((r) => setTimeout(r, 400))
  result('Slow run done.')
} else if (prompt === '/stubborn-tool' || prompt === '/stubborn-tool-slow') {
  // A tool that ignores SIGTERM and keeps claude's stdout open, as a Bash tool's process can.
  const tool = spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { stdio: ['ignore', 'inherit', 'inherit'] })
  writeFileSync('.tool-pid', String(tool.pid))
  if (prompt === '/stubborn-tool-slow') await new Promise((r) => setTimeout(r, 10_000))
  result('Done, with a tool still running.')
  process.exit(0)
} else if (prompt.startsWith('/args')) {
  writeFileSync('.fake-claude-args.json', JSON.stringify(args))
  result('Recorded my arguments.')
} else {
  result('Nothing to do.')
}
