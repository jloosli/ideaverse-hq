/** True when a filesystem error means the path doesn't exist. */
export const isMissing = (err: unknown) => (err as { code?: string }).code === 'ENOENT'
