/**
 * The small markup Krishna writes FAQ answers and policies in, from the admin:
 *
 *   A blank line starts a new paragraph.
 *   - A line starting with a dash is a bullet.
 *   [Words](/size-guide) is a link: to a page of ours, https:// or mailto:.
 *
 * Nothing else is special, and nothing is ever read as HTML.
 */

export type Inline = { text: string } | { text: string; href: string };
export type RichBlock = { kind: "p"; parts: Inline[] } | { kind: "ul"; items: Inline[][] };

const LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;

/** Only our own pages, https and email: a link can't run script or go somewhere odd. */
export function safeHref(href: string): string | null {
  // A backslash counts as a slash in browsers: "/\evil.example" would leave the site.
  if (/^\/(?![/\\])[^\s\\]*$/.test(href)) return href;
  if (/^mailto:[^\s@]+@[^\s@]+$/.test(href)) return href;
  try {
    const url = new URL(href);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function parseInline(line: string): Inline[] {
  const parts: Inline[] = [];
  let at = 0;
  for (const m of line.matchAll(LINK)) {
    const href = safeHref(m[2]!);
    if (m.index > at) parts.push({ text: line.slice(at, m.index) });
    parts.push(href ? { text: m[1]!, href } : { text: m[0] });
    at = m.index + m[0].length;
  }
  if (at < line.length) parts.push({ text: line.slice(at) });
  return parts;
}

export function parseRichText(source: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  for (const chunk of source.replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    // Dashed lines are a list; anything else in the chunk is a paragraph of its own.
    let para: string[] = [];
    let list: Inline[][] = [];
    const flush = () => {
      if (para.length) blocks.push({ kind: "p", parts: parseInline(para.join(" ")) });
      if (list.length) blocks.push({ kind: "ul", items: list });
      para = [];
      list = [];
    };
    for (const line of lines) {
      const bullet = /^[-•*]\s+(.*)$/.exec(line);
      if (bullet) {
        if (para.length) flush();
        list.push(parseInline(bullet[1]!));
      } else {
        if (list.length) flush();
        para.push(line);
      }
    }
    flush();
  }
  return blocks;
}

/** The words alone, links as their text: for search engines' FAQ field. */
export function richTextPlain(source: string): string {
  return parseRichText(source)
    .map((b) => (b.kind === "p" ? b.parts : b.items.flat()).map((p) => p.text).join(""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
