// Every variable that lands in HTML goes through this. `first_name` is user
// input (spec hard rule 3) — a display name of `<img onerror=…>` must arrive in
// the inbox as text.
const MAP: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => MAP[c]);
}

// Exact inverse of escapeHtml for the five entities it emits. The text/plain
// body is derived from the same escaped blocks the HTML uses, so the plain
// channel is rebuilt by unescaping — one source of truth, two encodings.
export function unescapeHtml(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|#39);/g, (_m, e: string) =>
    e === 'amp' ? '&' : e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'quot' ? '"' : "'");
}

// Attribute-safe URL: anything that isn't http(s)/mailto is refused outright so
// a bad value can never smuggle `javascript:` into an href.
export function safeUrl(u: string | undefined | null): string | null {
  if (!u) return null;
  const t = u.trim();
  if (!/^(https?:\/\/|mailto:)/i.test(t)) return null;
  return escapeHtml(t);
}
