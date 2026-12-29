import { describe, expect, it } from 'vitest';

import { amazonRequestHeaders, describeAmazonPage } from './amazon-http.utils';

describe('amazonRequestHeaders', () => {
  it('never sends a Referer header', () => {
    const headers = new Headers(amazonRequestHeaders('session-id=abc'));

    expect(headers.has('referer')).toBe(false);
  });

  it('sends the cookie only when one is configured', () => {
    expect(new Headers(amazonRequestHeaders('session-id=abc')).get('cookie')).toBe('session-id=abc');
    expect(new Headers(amazonRequestHeaders()).has('cookie')).toBe(false);
    expect(new Headers(amazonRequestHeaders('')).has('cookie')).toBe(false);
  });

  it('keeps the browser user agent', () => {
    expect(new Headers(amazonRequestHeaders()).get('user-agent')).toContain('Chrome/');
  });
});

describe('describeAmazonPage', () => {
  it('quotes a short stand-in page', () => {
    const html =
      '<html><head><title>Amazon.com</title><style>.a{}</style></head><body><script>var a = 1</script><h4>Click the button below to continue shopping</h4><button>Continue shopping</button></body></html>';
    expect(describeAmazonPage(html)).toBe('Amazon.com - Click the button below to continue shopping Continue shopping');
  });

  it('gives only the title of a full page, which can carry account details', () => {
    const html = `<title>Amazon.com : dune</title><body><div>Deliver to Reader, Springfield 12345</div>${'<p>Some other words</p>'.repeat(60)}</body>`;
    expect(describeAmazonPage(html)).toBe('Amazon.com : dune');
  });

  it('leaves out email addresses', () => {
    expect(describeAmazonPage('<title>Amazon Sign-In</title><p>reader@example.com</p>')).toBe('Amazon Sign-In - (email)');
  });

  it('shortens a long description', () => {
    const page = describeAmazonPage(`<p>${'word '.repeat(100)}</p>`);
    expect(page).toHaveLength(160);
    expect(page?.endsWith('...')).toBe(true);
  });

  it('says nothing for an empty page', () => {
    expect(describeAmazonPage('')).toBeUndefined();
  });
});
