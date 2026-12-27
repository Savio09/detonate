export interface FeedLinkItem {
  id: string;
  title: string;
  meta: string;
  url: string;
  displayHost: string;
}

export const WEB_FEED_LINKS: FeedLinkItem[] = [
  {
    id: "feed-redir-3",
    title: "Confirm delivery window before 6:00 PM (3-hop redirect)",
    meta: "redirect demo · multi-hop chain",
    url: "https://httpbingo.org/redirect/3",
    displayHost: "httpbingo.org",
  },
  {
    id: "feed-cross",
    title: "Partner voucher link that switches destination host",
    meta: "redirect demo · cross-domain hop",
    url: "https://httpbingo.org/redirect-to?url=https%3A%2F%2Fexample.com",
    displayHost: "httpbingo.org",
  },
  {
    id: "feed-http",
    title: "Legacy unencrypted HTTP portal (NeverSSL)",
    meta: "protocol check · plain HTTP",
    url: "http://neverssl.com",
    displayHost: "neverssl.com",
  },
  {
    id: "feed-convex",
    title: "Convex Developer Documentation",
    meta: "direct HTTPS · established host",
    url: "https://docs.convex.dev",
    displayHost: "docs.convex.dev",
  },
  {
    id: "feed-usps",
    title: "USPS Official Website",
    meta: "direct HTTPS · official postal domain",
    url: "https://www.usps.com",
    displayHost: "usps.com",
  },
  {
    id: "feed-wiki",
    title: "Wikipedia — Phishing & Lookalike Domains",
    meta: "direct HTTPS · reference",
    url: "https://en.wikipedia.org/wiki/Phishing",
    displayHost: "en.wikipedia.org",
  },
];

/**
 * Cleans a user-pasted URL: trims whitespace, strips stray trailing punctuation
 * copied from emails/chats, and prepends https:// if the scheme was omitted.
 */
export function cleanPastedUrl(raw: string): string {
  const trimmed = raw.trim().replace(/[),.;\]>]+$/, "");
  if (!trimmed) return "";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}
