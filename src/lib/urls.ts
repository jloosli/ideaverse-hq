// Link checks with no browser APIs, so the server can share them.

/** True for a web page: an http or https URL. */
export const isWebLink = (href: string) => /^https?:\/\//i.test(href)

/** True for a link a vault note may put on the page: the web, mail and Obsidian. Anything else, such as javascript:, could run script. */
export const isSafeLink = (href: string) => /^(https?:|mailto:|obsidian:)/i.test(href)
