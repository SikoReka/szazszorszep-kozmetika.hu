// functions/api/admin/setup-db.ts
// D1 adatbázis séma inicializálása és migrációja

import { jsonResponse, requireStaff, isTestAuthorized } from '../../lib/auth';
import { runDatabaseSetup } from '../../lib/dbSetup';
import { getCurrentDate } from '../../lib/time';
import type { Env } from '../../lib/types';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  const isTest = isTestAuthorized(request, env);
  if (!isTest) {
    const auth = await requireStaff(request, env, 'admin');
    if ('errorResponse' in auth) return auth.errorResponse;
  }

  try {
    const now = await getCurrentDate(env.DB, env);
    const logs = await runDatabaseSetup(env.DB, now);
    return jsonResponse({ success: true, message: 'D1 adatbázis (Hűség 2.0 + Foglaló) naprakész!', logs });
  } catch (e: any) {
    return jsonResponse({ error: 'Adatbázis inicializálási hiba', details: e.message }, 500);
  }
};
