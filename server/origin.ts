const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** True for an origin or URL on this machine, such as the page Vite serves. */
export function isLoopbackOrigin(origin: string): boolean {
  try {
    return LOOPBACK.has(new URL(origin).hostname)
  } catch {
    return false // "null" and other opaque origins
  }
}
