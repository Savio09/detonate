export interface PlaygroundLink {
  id: string;
  label: string;
  context: string;
  url: string;
  tag: string;
}

export interface PlaygroundCard {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  links: PlaygroundLink[];
}

export const PLAYGROUND_CARDS: PlaygroundCard[] = [
  {
    id: "redirects",
    eyebrow: "Redirect & Shortener Unmasking",
    title: "Hidden destinations",
    description:
      "The browser's bottom-left URL preview only shows the first hop. Hover these links to watch Detonate trace the real destination host.",
    links: [
      {
        id: "redir-2",
        label: "Track your package update →",
        context: "2-hop HTTP redirect chain",
        url: "https://httpbingo.org/redirect/2",
        tag: "2 hops",
      },
      {
        id: "redir-cross",
        label: "Claim partner voucher",
        context: "Cross-domain redirect to example.com",
        url: "https://httpbingo.org/redirect-to?url=https%3A%2F%2Fexample.com",
        tag: "Host switch",
      },
      {
        id: "redir-github",
        label: "Convex open-source organization",
        context: "Canonical redirect check",
        url: "https://github.com/convex-dev",
        tag: "HTTPS",
      },
    ],
  },
  {
    id: "inbox-preview",
    eyebrow: "Inbox Preview · Future Gmail Mode",
    title: "Hover inside an email without clicking",
    description:
      "No risky right-click on a trackpad. Hover any link inside a message to inspect where it actually resolves.",
    links: [
      {
        id: "mail-delivery",
        label: "Confirm delivery window (3 redirects)",
        context: "From: Shipping Desk · Notice #8841",
        url: "https://httpbingo.org/redirect/3",
        tag: "3 hops",
      },
      {
        id: "mail-http",
        label: "View legacy invoice portal",
        context: "From: Billing Notice · Unencrypted HTTP",
        url: "http://neverssl.com",
        tag: "HTTP only",
      },
      {
        id: "mail-stripe",
        label: "Review Stripe payout statement",
        context: "From: Stripe · Official HTTPS domain",
        url: "https://stripe.com/payments",
        tag: "Official",
      },
    ],
  },
  {
    id: "trusted",
    eyebrow: "Established Reference Domains",
    title: "Clean direct destinations",
    description:
      "Compare suspicious redirects against direct, established HTTPS domains with multi-year RDAP registration history.",
    links: [
      {
        id: "ref-usps",
        label: "USPS Official Website",
        context: "Direct official postal domain",
        url: "https://www.usps.com",
        tag: "Direct",
      },
      {
        id: "ref-convex",
        label: "Convex Developer Documentation",
        context: "Direct HTTPS docs host",
        url: "https://docs.convex.dev",
        tag: "Direct",
      },
      {
        id: "ref-wiki",
        label: "Wikipedia — Phishing Overview",
        context: "Established reference domain",
        url: "https://en.wikipedia.org/wiki/Phishing",
        tag: "Direct",
      },
    ],
  },
];

/**
 * Cleans a user-pasted URL: trims whitespace, strips stray trailing punctuation
 * copied from emails/chats (inspired by Rio's hint post-processing), and
 * prepends https:// if the scheme was omitted.
 */
export function cleanPastedUrl(raw: string): string {
  const trimmed = raw.trim().replace(/[),.;\]>]+$/, "");
  if (!trimmed) return "";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}
