/** Minimal, dependency-free HTML → readable text, paginated for the reader + ingestion. */
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}


export function htmlToText(html: string): string {
  const main = html.match(/<(article|main)[^>]*>([\s\S]*?)<\/\1>/i)?.[2] ?? html;
  return main
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|aside)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/pre|\/blockquote)[^>]*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<[^>]+>/g, " ")
    .split("\n")
    .map((l) => decodeEntities(l))
    .filter((l) => l.length > 1)
    .join("\n");
}

export function paginate(text: string, size = 3000): string[] {
  const pages: string[] = [];
  let current = "";
  for (const para of text.split("\n")) {
    if (current.length + para.length > size && current) {
      pages.push(current.trim());
      current = "";
    }
    current += `${para}\n`;
  }
  if (current.trim()) pages.push(current.trim());
  return pages.slice(0, 40);
}
