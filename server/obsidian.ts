/** A link that opens a vault file in Obsidian. */
export const obsidianLink = (vaultName: string, file: string) =>
  `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(file)}`
