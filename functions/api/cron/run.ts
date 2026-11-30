// functions/api/cron/run.ts
// Időzített karbantartási és értesítő feladatok futtatása (Admin vagy TEST_SECRET által hívható)

import { isTestAuthorized, jsonResponse, requireStaff } from '../../lib/auth';
import { runScheduledTasks } from '../../lib/cronRunner';
import type { Env } from '../../lib/types';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  const isTest = isTestAuthorized(request, env);
  if (!isTest) {
    const auth = await requireStaff(request, env, 'admin');
    if ('errorResponse' in auth) return auth.errorResponse;
  }

  try {
    const summary = await runScheduledTasks(env.DB, env);
    return jsonResponse({ success: true, summary });
  } catch (e: any) {
    return jsonResponse({ error: 'Cron futtatási hiba', details: e.message }, 500);
  }
};
