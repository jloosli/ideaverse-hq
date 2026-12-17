import { readFile, readdir } from 'node:fs/promises'

/** True when a filesystem error means the path doesn't exist. */
export const isMissing = (err: unknown) => (err as { code?: string }).code === 'ENOENT'

/** The file's text, or undefined when it doesn't exist. Other errors throw. */
export async function readIfExists(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8')
  } catch (err) {
    if (isMissing(err)) return undefined
    throw err
  }
}

/** The names in a folder, or none when the folder doesn't exist. Other errors throw. */
export async function listIfExists(dir: string): Promise<string[]> {
  try {
    return await readdir(dir)
  } catch (err) {
    if (isMissing(err)) return []
    throw err
  }
}
