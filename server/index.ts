import { sampleSource } from '../src/data/sample'
import { startServer } from './listen'

const port = Number(process.env.API_PORT ?? 8787)

// Sample values behind every endpoint until the server reads the vault.
const server = await startServer({ source: sampleSource, port })
console.log(`API listening on http://${server.address}:${server.port}`)
