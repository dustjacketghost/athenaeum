import * as cheerio from 'cheerio';

const AMAZON_BOT_CHALLENGE_PATTERNS = [
  /validateCaptcha/i,
  /captcha/i,
  /not a robot/i,
  /triggerInterstitialChallenge/i,
  /["']bm-verify["']/i,
  /\/_sec\/verify\?provider=interstitial/i,
];

const AMAZON_BROWSER_HEADERS: HeadersInit = {
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
  dnt: '1',
  'upgrade-insecure-requests': '1',
  'sec-ch-ua': '"Not=A?Brand";v="99", "Google Chrome";v="151", "Chromium";v="151"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"macOS"',
  'sec-fetch-dest': 'document',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-site': 'same-origin',
};

// No Referer: Amazon answers a Node client that sends one pointing back at Amazon with a 503 or a bot check.
export function amazonRequestHeaders(cookie = ''): HeadersInit {
  return {
    ...AMAZON_BROWSER_HEADERS,
    ...(cookie ? { cookie } : {}),
  };
}

export function isAmazonBotChallenge(body: string): boolean {
  return AMAZON_BOT_CHALLENGE_PATTERNS.some((pattern) => pattern.test(body));
}

const RESULTS_PAGE_PATTERN = /s-search-result|s-main-slot|s-result-list|no results for/i;

/** An empty results page still carries the results container; a stand-in page, such as a sign-in, does not. */
export function isSearchResultsPage(html: string): boolean {
  return RESULTS_PAGE_PATTERN.test(html);
}

const STAND_IN_PAGE_MAX_TEXT = 600;
const PAGE_SUMMARY_MAX_LENGTH = 160;
const EMAIL_PATTERN = /[^\s@]{1,64}@[^\s@]{1,255}/g;

/**
 * What an unrecognised page says about itself. Only a short stand-in page is quoted beyond its title:
 * a full page fetched with a session cookie can carry the account's name and address.
 */
export function describeAmazonPage(html: string): string | undefined {
  const $ = cheerio.load(html);
  const title = tidy($('title').first().text());
  $('head, script, style, noscript, template').remove();
  $('body *').append(' ');
  const text = tidy($('body').text());
  const quoted = text.length <= STAND_IN_PAGE_MAX_TEXT ? text : '';
  const summary = [title, quoted].filter(Boolean).join(' - ');
  if (!summary) return undefined;
  return summary.length > PAGE_SUMMARY_MAX_LENGTH ? `${summary.slice(0, PAGE_SUMMARY_MAX_LENGTH - 3).trimEnd()}...` : summary;
}

function tidy(value: string): string {
  return value.replace(EMAIL_PATTERN, '(email)').replace(/\s+/g, ' ').trim();
}
