// workers/cron.ts
// Külön Cloudflare Worker az időzített (Cron) e-mailekhez és éjféli pontkarbantartáshoz

import { runScheduledTasks } from '../functions/lib/cronRunner';
import type { Env } from '../functions/lib/types';

export default {
  async scheduled(_event: ScheduledEvent, env: Env, _ctx: ExecutionContext): Promise<void> {
    await runScheduledTasks(env.DB, env);
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const secret = request.headers.get('x-test-secret');
    if (env.APP_ENV !== 'production' && env.TEST_SECRET && secret === env.TEST_SECRET) {
      const summary = await runScheduledTasks(env.DB, env);
      return new Response(JSON.stringify({ success: true, summary }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('Százszorszép Cron Worker aktív.', { status: 200 });
  },
};
