// Worker entry: HTTP → routes, cron → the scheduled run. Both are thin so the
// logic stays testable with MemoryStore and a fake fetch.
import { runScheduled } from './cron';
import { handleRequest } from './routes';
import { D1Store } from './store';
import type { Env } from './types';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handleRequest(request, env, new D1Store(env.DB));
    } catch (e) {
      console.error('request failed', (e as Error).message);
      return new Response('error', { status: 500 });
    }
  },
  async scheduled(_event: { cron: string; scheduledTime: number }, env: Env): Promise<void> {
    const report = await runScheduled(env, new D1Store(env.DB));
    console.log(JSON.stringify({ tag: 'email_cron', ...report }));
  },
};
