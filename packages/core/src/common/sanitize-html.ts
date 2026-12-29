export function sanitizeRichHtml(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<(iframe|object|embed|form|input|button|meta|link|base)[\s\S]*?>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|form|input|button|meta|link|base)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /(href|src)\s*=\s*(['"])\s*(javascript:|data:text\/html|vbscript:)[^'"]*\2/gi,
      '$1="#"',
    )
    .trim();

  const textOnly = cleaned
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  return textOnly.length === 0 ? null : cleaned;
}

export function normalizeHighlights(input: readonly string[] | unknown): string[] {
  if (!Array.isArray(input)) return [];
  const result: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (trimmed.length > 0) {
      result.push(trimmed.slice(0, 160));
    }
    if (result.length >= 3) break;
  }
  return result;
}

export function sanitizePlainComment(raw: string): string {
  const normalized = raw.replace(/\r\n?/g, '\n');
  let out = '';
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    if (code === 9 || code === 10 || (code >= 32 && code !== 127)) {
      out += normalized[i];
    }
  }
  return out.trim();
}

export function formatDisplayReviewerName(reviewerName: string, displayNameMode: string): string {
  const name = reviewerName.trim();
  if (name.length === 0) return 'Pelanggan Terverifikasi';
  if (displayNameMode === 'FULL') return name;

  const parts = name.split(/\s+/).filter(Boolean);
  const first = parts[0] ?? name;
  if (parts.length === 1) {
    return `${first.slice(0, 1)}${'*'.repeat(Math.max(1, first.length - 1))}`;
  }
  const last = parts[parts.length - 1] ?? '';
  return `${first} ${last.slice(0, 1)}.`;
}
