// functions/api/booking/catalog.ts
// Nyilvános foglalási katalógus: aktív kezelések, szakemberek, hozzárendelések, naptár kivételek (60 nap)

import { jsonResponse } from '../../lib/auth';
import { runDatabaseSetup } from '../../lib/dbSetup';
import { RULES } from '../../lib/loyaltyRules';
import { addDaysISO, formatDateISO, getCurrentDate } from '../../lib/time';
import type { Env } from '../../lib/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env } = context;

  try {
    // Ha még üres/régi a séma, biztonságosan inicializáljuk
    try {
      const check = await env.DB.prepare('SELECT COUNT(*) as cnt FROM services').first<{ cnt: number }>();
      if (!check || check.cnt === 0) await runDatabaseSetup(env.DB);
    } catch {
      await runDatabaseSetup(env.DB);
    }

    const now = await getCurrentDate(env.DB, env);
    const todayIso = formatDateISO(now);
    const maxDateIso = addDaysISO(todayIso, RULES.maxAdvanceBookingDays);

    const [staffRes, svcRes, pairRes, schedRes, ovRes] = await Promise.all([
      env.DB.prepare('SELECT id, name, role, title, color FROM staff WHERE active = 1 ORDER BY sort_order ASC').all(),
      env.DB.prepare('SELECT * FROM services WHERE active = 1 ORDER BY sort_order ASC').all(),
      env.DB.prepare('SELECT staff_id, service_id FROM staff_services').all(),
      env.DB.prepare('SELECT staff_id, day_of_week, start_time, end_time FROM staff_weekly_schedules WHERE active = 1').all(),
      env.DB.prepare('SELECT * FROM calendar_overrides WHERE override_date >= ? AND override_date <= ? ORDER BY override_date ASC')
        .bind(todayIso, maxDateIso)
        .all(),
    ]);

    return jsonResponse({
      success: true,
      today: todayIso,
      maxDate: maxDateIso,
      maxAdvanceDays: RULES.maxAdvanceBookingDays,
      staff: staffRes.results || [],
      services: svcRes.results || [],
      staffServices: pairRes.results || [],
      weeklySchedules: schedRes.results || [],
      overrides: ovRes.results || [],
    });
  } catch (e: any) {
    return jsonResponse({ error: 'Hiba a katalógus betöltésekor', details: e.message }, 500);
  }
};
