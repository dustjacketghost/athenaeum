import { load, type CheerioAPI } from 'cheerio';

/** The same tags and attributes the website's description editor keeps (client `description-html.ts`). */
const ALLOWED_TAGS = new Set(['b', 'i', 'em', 'strong', 's', 'u', 'p', 'br', 'ul', 'ol', 'li', 'a', 'blockquote']);
const DROPPED_ELEMENTS = 'script,style,noscript,template,iframe,object,embed,svg,math,head,title,link,meta,img,video,audio,form';
const PARAGRAPH_LIKE = new Set([
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'section',
  'article',
  'header',
  'footer',
  'pre',
  'address',
  'figure',
  'figcaption',
]);
const BLOCK_CHILDREN = 'p,ul,ol,blockquote,li';
const COMMENT_NODE = 8;
const SAFE_LINK = /^(https?:|mailto:)/i;
const HAS_TAG = /<[a-z!/][^>]*>/i;

type DescriptionHtmlOptions = {
  /** Provider markup that styles text by class, turned into the tag it stands for before cleaning. */
  styleClasses?: Partial<Record<'b' | 'i', string>>;
};

/**
 * Keeps a provider description's bold, italics, paragraphs, lists and links, and drops everything
 * else, so the description editor shows it the way the source does. Text without any markup is
 * turned into paragraphs at its blank lines.
 */
export function sanitizeDescriptionHtml(input: string, options: DescriptionHtmlOptions = {}): string | undefined {
  if (!input.trim()) return undefined;
  const html = HAS_TAG.test(input) ? input : plainTextToHtml(input);
  const $ = load(html, undefined, false);
  $(DROPPED_ELEMENTS).remove();
  removeComments($);
  applyStyleClasses($, options.styleClasses);

  // Deepest first, so a wrapper sees its children already cleaned.
  for (const element of $('*').toArray().reverse()) {
    if (!('tagName' in element)) continue;
    const node = $(element);
    const tag = element.tagName.toLowerCase();
    if (ALLOWED_TAGS.has(tag)) {
      const href = tag === 'a' ? node.attr('href')?.trim() : undefined;
      for (const name of Object.keys(element.attribs)) node.removeAttr(name);
      if (tag !== 'a') continue;
      if (href && SAFE_LINK.test(href)) node.attr('href', href);
      else node.replaceWith(node.contents());
      continue;
    }
    if (PARAGRAPH_LIKE.has(tag) && node.children(BLOCK_CHILDREN).length === 0) {
      node.replaceWith($('<p></p>').append(node.contents()));
      continue;
    }
    node.replaceWith(node.contents());
  }

  $('p').each((_index, element) => {
    const paragraph = $(element);
    if (!paragraph.text().trim() && paragraph.find('br').length === 0) paragraph.remove();
  });

  if (!$.root().text().trim()) return undefined;
  return $.html().trim() || undefined;
}

function plainTextToHtml(text: string): string {
  const escaped = text
    .replace(/&(?![a-z][a-z0-9]*;|#\d+;|#x[0-9a-f]+;)/gi, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const paragraphs = escaped
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  if (paragraphs.length <= 1) return (paragraphs[0] ?? '').replace(/\n/g, '<br>');
  return paragraphs.map((paragraph) => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`).join('');
}

function removeComments($: CheerioAPI): void {
  const stack = $.root().contents().toArray();
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.nodeType === COMMENT_NODE) $(node).remove();
    else for (const child of $(node).contents().toArray()) stack.push(child);
  }
}

function applyStyleClasses($: CheerioAPI, classes: DescriptionHtmlOptions['styleClasses']): void {
  if (!classes) return;
  for (const [tag, className] of Object.entries(classes)) {
    // Wrapping the inside keeps the element, so a paragraph stays a paragraph and a second class still applies.
    $(`.${className}`).wrapInner(`<${tag}></${tag}>`);
  }
}
