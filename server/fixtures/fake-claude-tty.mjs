// Stands in for an interactive `claude "<prompt>"` in terminal tests. It reports what it was given, then
// exits, or waits to be killed when the prompt is /wait.
console.log(`ARGS ${JSON.stringify(process.argv.slice(2))}`)
console.log(`CWD ${process.cwd()}`)
console.log(`TTY ${process.stdout.isTTY === true}`)
console.log(`CLAUDE=${process.pid}`)
if (process.argv.includes('/wait')) {
  // Like a tool claude started: a child that ignores SIGHUP, so only the group SIGKILL ends it.
  const { spawn } = await import('node:child_process')
  const tool = spawn('sh', ['-c', 'trap "" HUP; sleep 300'], { stdio: 'ignore' })
  console.log(`TOOL=${tool.pid}`)
  process.on('SIGHUP', () => {}) // and claude stays up too
  setInterval(() => {}, 1000)
}
