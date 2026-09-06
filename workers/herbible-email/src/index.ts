// Worker entry. Routes and the cron are wired in later milestones; this stub
// keeps `wrangler deploy` and the type-check honest from day one.
import type { Env } from './types';

export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') return new Response('ok', { status: 200 });
    return new Response('Not found', { status: 404 });
  },
  async scheduled(_event: { cron: string; scheduledTime: number }, _env: Env): Promise<void> {
    // M2: incremental Firestore scan → candidates → dispatch → send.
  },
};
