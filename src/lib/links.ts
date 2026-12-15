/** True for a web page. Other links (obsidian://, todoist://) hand off to an app and leave the page alone. */
export const isWebLink = (href: string) => /^https?:\/\//i.test(href)

/**
 * Props for an <a> so a web page opens in a new tab and HQ stays where it is, such as in a pinned tab.
 * Links to an app keep the default, since a new tab for one would stay blank.
 */
export const linkProps = (href: string) => (isWebLink(href) ? { href, target: '_blank', rel: 'noopener noreferrer' } : { href })

/** Opens a link the way linkProps does, for a click that isn't on an <a>. */
export const openLink = (href: string) => (isWebLink(href) ? window.open(href, '_blank', 'noopener,noreferrer') : window.location.assign(href))
