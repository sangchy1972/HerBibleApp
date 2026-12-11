// Brevo (ex-Sendinblue) — the ESP behind the free 300/day allowance. Two
// touchpoints only: the transactional send API and the inbound event webhook.
// Nothing else in the Worker may talk to Brevo (spec hard rule 4: the sender
// is the single exit).

export interface OutboundEmail {
  toEmail: string;
  toName?: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  tags?: string[];
}

export class BrevoError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function sendViaBrevo(apiKey: string, mail: OutboundEmail, fetchImpl: typeof fetch = fetch): Promise<{ messageId: string }> {
  const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: mail.fromName, email: mail.fromEmail },
      to: [mail.toName ? { email: mail.toEmail, name: mail.toName } : { email: mail.toEmail }],
      replyTo: { email: mail.replyTo },
      subject: mail.subject,
      htmlContent: mail.html,
      textContent: mail.text,
      ...(mail.headers && Object.keys(mail.headers).length ? { headers: mail.headers } : {}),
      ...(mail.tags?.length ? { tags: mail.tags } : {}),
    }),
  });
  const body = await res.text();
  if (!res.ok) throw new BrevoError(res.status, `brevo ${res.status}: ${body.slice(0, 500)}`);
  let messageId = '';
  try { messageId = String((JSON.parse(body) as { messageId?: string }).messageId ?? ''); } catch { /* keep '' */ }
  return { messageId };
}

// Delivery events for one address or message, as Brevo recorded them
// (requests / delivered / deferred / blocked / hardBounces …). Read-only; the
// owner's diagnosis when "she never got it".
export async function fetchEspEvents(apiKey: string, q: { email?: string; messageId?: string }, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  const params = new URLSearchParams({ limit: '50' });
  if (q.email) params.set('email', q.email);
  if (q.messageId) params.set('messageId', q.messageId);
  const res = await fetchImpl(`https://api.brevo.com/v3/smtp/statistics/events?${params}`, {
    headers: { 'api-key': apiKey, accept: 'application/json' },
  });
  const body = await res.text();
  if (!res.ok) throw new BrevoError(res.status, `brevo ${res.status}: ${body.slice(0, 500)}`);
  try { return JSON.parse(body); } catch { return { raw: body.slice(0, 2000) }; }
}

// Inbound webhook events → the vocabulary email_send_log and the profile use.
export type WebhookKind = 'delivered' | 'opened' | 'proxy_open' | 'clicked' | 'hard_bounce' | 'soft_bounce' | 'complaint' | 'unsubscribed' | 'blocked' | 'other';
export interface WebhookEvent { kind: WebhookKind; messageId: string | null; email: string | null; at: number; link: string | null; raw: string }

const KIND_MAP: Record<string, WebhookKind> = {
  delivered: 'delivered',
  opened: 'opened', unique_opened: 'opened', proxy_open: 'proxy_open',
  click: 'clicked', clicked: 'clicked',
  hard_bounce: 'hard_bounce', hardBounce: 'hard_bounce',
  soft_bounce: 'soft_bounce', softBounce: 'soft_bounce', deferred: 'soft_bounce', error: 'soft_bounce',
  spam: 'complaint', complaint: 'complaint',
  unsubscribed: 'unsubscribed', unsubscribe: 'unsubscribed',
  blocked: 'blocked', invalid_email: 'blocked',
};

export function parseWebhookEvent(body: unknown): WebhookEvent | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const raw = String(b.event ?? '');
  const kind = KIND_MAP[raw] ?? 'other';
  const msg = (b['message-id'] ?? b.messageId ?? b.message_id) as string | undefined;
  const ts = typeof b.ts_event === 'number' ? b.ts_event * 1000
    : typeof b.ts === 'number' ? b.ts * 1000
    : typeof b.date === 'string' ? Date.parse(b.date)
    : NaN;
  return {
    kind,
    messageId: msg ? String(msg) : null,
    email: typeof b.email === 'string' ? b.email.toLowerCase() : null,
    at: Number.isFinite(ts) ? ts : Date.now(),
    link: typeof b.link === 'string' ? b.link : null,
    raw,
  };
}
