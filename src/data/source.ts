import { sampleSource } from './sample'
import { createServerSource } from './server'
import type { DataSource } from './types'

// The local server by default; the made-up sample data when VITE_SAMPLE=1.
export function pickSource(env: { VITE_SAMPLE?: string }, fetchFn?: typeof fetch): DataSource {
  return env.VITE_SAMPLE === '1' ? sampleSource : createServerSource(fetchFn)
}

export const source: DataSource = pickSource(import.meta.env)
