import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { apiPort, webPort } from './server/port.ts'


export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    host: '127.0.0.1',
    // A fixed port, so the bookmark keeps working: if it's taken, fail instead of moving to the next one.
    port: webPort(),
    strictPort: true,
    // Vite serves any file under the project root. Keep its default deny list and add the local config,
    // which holds the vault layout and skill prompts, and the temp copy pinning writes.
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', 'config.local.json', 'config.local.json.tmp'] },
    // ws: the terminal tab's sessions are WebSockets under /api/terminal.
    proxy: { '/api': { target: `http://127.0.0.1:${apiPort()}`, ws: true } },
  },
  test: {
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
})
