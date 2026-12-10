// Stands in for an interactive `claude "<prompt>"` in terminal tests. It reports what it was given, then
// exits, or waits to be killed when the prompt is /wait.
console.log(`ARGS ${JSON.stringify(process.argv.slice(2))}`)
console.log(`CWD ${process.cwd()}`)
console.log(`TTY ${process.stdout.isTTY === true}`)
console.log(`CLAUDE=${process.pid}`)
// /wait: claude and a tool it started both ignore SIGHUP. /orphan: claude exits on SIGHUP, but its tool doesn't.
if (process.argv.includes('/wait') || process.argv.includes('/orphan')) {
  const { spawn } = await import('node:child_process')
  const tool = spawn('sh', ['-c', 'trap "" HUP; echo ready; exec sleep 300'], { stdio: ['ignore', 'pipe', 'ignore'] })
  // Report the tool only once it ignores SIGHUP, so a test can't signal it too early.
  await new Promise((ready) => tool.stdout.once('data', ready))
  console.log(`TOOL=${tool.pid}`)
  if (process.argv.includes('/wait')) process.on('SIGHUP', () => {})
  setInterval(() => {}, 1000)
}
