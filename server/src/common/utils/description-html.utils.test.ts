import { describe, expect, it } from 'vitest';

import { sanitizeDescriptionHtml } from './description-html.utils';

describe('sanitizeDescriptionHtml', () => {
  it('keeps bold, italics, paragraphs and line breaks', () => {
    expect(sanitizeDescriptionHtml('<p>An <b>epic</b> and <i>quiet</i> tale.</p><p>Line one<br/>Line two</p>')).toBe(
      '<p>An <b>epic</b> and <i>quiet</i> tale.</p><p>Line one<br>Line two</p>',
    );
  });

  it('keeps lists, quotes and safe links, without their attributes', () => {
    expect(
      sanitizeDescriptionHtml(
        '<ul class="x"><li style="color:red">One</li></ul><blockquote>Praise</blockquote><a target="_blank" href="https://example.com">site</a>',
      ),
    ).toBe('<ul><li>One</li></ul><blockquote>Praise</blockquote><a href="https://example.com">site</a>');
  });

  it('unwraps links that are not web or mail links', () => {
    expect(sanitizeDescriptionHtml('Click <a href="javascript:alert(1)">here</a>.')).toBe('Click here.');
  });

  it('drops scripts, styles, images and comments with their content', () => {
    expect(sanitizeDescriptionHtml('<p>Safe<script>alert(1)</script><style>p{}</style><img src=x onerror=alert(1)><!-- note --></p>')).toBe(
      '<p>Safe</p>',
    );
  });

  it('drops event handlers from kept tags', () => {
    expect(sanitizeDescriptionHtml('<b onclick="alert(1)">Bold</b>')).toBe('<b>Bold</b>');
  });

  it('turns divs and headings into paragraphs, and unwraps other tags', () => {
    expect(sanitizeDescriptionHtml('<div>First</div><h3>Second <span>part</span></h3><div><p>Inner</p></div>')).toBe(
      '<p>First</p><p>Second part</p><p>Inner</p>',
    );
  });

  it('turns classes that stand for bold or italics into tags', () => {
    expect(
      sanitizeDescriptionHtml('<span class="a-text-bold">Bold</span> and <span class="a-text-italic">italic</span>', {
        styleClasses: { b: 'a-text-bold', i: 'a-text-italic' },
      }),
    ).toBe('<b>Bold</b> and <i>italic</i>');
  });

  it('keeps paragraphs and every style when classes stand for bold or italics', () => {
    const styleClasses = { b: 'a-text-bold', i: 'a-text-italic' };
    expect(sanitizeDescriptionHtml('<p class="a-text-bold">A</p><p class="a-text-bold">B</p>', { styleClasses })).toBe(
      '<p><b>A</b></p><p><b>B</b></p>',
    );
    expect(sanitizeDescriptionHtml('<span class="a-text-bold a-text-italic">Both</span>', { styleClasses })).toBe('<i><b>Both</b></i>');
  });

  it('handles deeply nested markup and comments without running out of stack', () => {
    const depth = 5000;
    const html = `${'<b>'.repeat(depth)}<!-- note -->deep${'</b>'.repeat(depth)}`;
    expect(sanitizeDescriptionHtml(html)).toContain('deep');
    expect(sanitizeDescriptionHtml(html)).not.toContain('note');
  });

  it('keeps entities escaped', () => {
    expect(sanitizeDescriptionHtml('<p>Fish &amp; Chips &lt;3</p>')).toBe('<p>Fish &amp; Chips &lt;3</p>');
  });

  it('turns plain text into paragraphs at blank lines and escapes it', () => {
    expect(sanitizeDescriptionHtml('Fish & Chips.\n\nSecond line\nwith a break.')).toBe(
      '<p>Fish &amp; Chips.</p><p>Second line<br>with a break.</p>',
    );
    expect(sanitizeDescriptionHtml('Just one line.')).toBe('Just one line.');
    expect(sanitizeDescriptionHtml('Fish &amp; Chips &#39;n&#39; peas')).toBe("Fish &amp; Chips 'n' peas");
  });

  it('returns undefined when nothing readable is left', () => {
    expect(sanitizeDescriptionHtml('   ')).toBeUndefined();
    expect(sanitizeDescriptionHtml('<p> </p><script>x</script>')).toBeUndefined();
  });

  it('keeps non-English text as written', () => {
    expect(sanitizeDescriptionHtml('<i>Café</i> “quoted” naïve…')).toBe('<i>Café</i> “quoted” naïve…');
  });
});
