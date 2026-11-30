// functions/api/dev/testing.ts
// KIZÁRÓLAG dev/preview teszteléshez: időutazás, Playwright prefix takarítás, e-mail napló ellenőrzés
// Production környezetben (APP_ENV === 'production') 403-mal le van tiltva!

import { isTestAuthorized, jsonResponse } from '../../lib/auth';
import { runDatabaseSetup } from '../../lib/dbSetup';
import type { Env } from '../../lib/types';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (!isTestAuthorized(request, env)) {
    return jsonResponse({ error: 'Teszt végpont nem engedélyezett ebben a környezetben!' }, 403);
  }

  try {
    const body: any = await request.json();
    const { action } = body;

    if (action === 'setup_db') {
      const logs = await runDatabaseSetup(env.DB);
      return jsonResponse({ success: true, logs });
    }

    if (action === 'set_time') {
      if (!body.isoDate) {
        return jsonResponse({ error: 'Hiányzó isoDate' }, 400);
      }
      await env.DB.prepare(
        `INSERT INTO app_settings (key, value, updated_at) VALUES ('simulated_now', ?, CURRENT_TIMESTAMP)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`
      )
        .bind(String(body.isoDate))
        .run();
      return jsonResponse({ success: true, simulated_now: body.isoDate });
    }

    if (action === 'clear_time') {
      await env.DB.prepare("DELETE FROM app_settings WHERE key = 'simulated_now'").run();
      return jsonResponse({ success: true, simulated_now: null });
    }

    if (action === 'cleanup_prefix') {
      const prefix = String(body.prefix || 'pw_test_');
      const likePattern = `%${prefix}%`;

      await env.DB.prepare('DELETE FROM email_logs WHERE recipient_email LIKE ? OR dedup_key LIKE ? OR user_id LIKE ?')
        .bind(likePattern, likePattern, likePattern)
        .run();
      await env.DB.prepare(
        'DELETE FROM booking_items WHERE booking_id IN (SELECT id FROM bookings WHERE guest_email LIKE ? OR guest_name LIKE ?)'
      )
        .bind(likePattern, likePattern)
        .run();
      await env.DB.prepare('DELETE FROM bookings WHERE guest_email LIKE ? OR guest_name LIKE ?')
        .bind(likePattern, likePattern)
        .run();
      await env.DB.prepare('DELETE FROM points_log WHERE user_id IN (SELECT id FROM users WHERE email LIKE ? OR name LIKE ?)')
        .bind(likePattern, likePattern)
        .run();
      await env.DB.prepare('DELETE FROM users WHERE email LIKE ? OR name LIKE ?')
        .bind(likePattern, likePattern)
        .run();
      await env.DB.prepare('DELETE FROM calendar_overrides WHERE title LIKE ?')
        .bind(likePattern)
        .run();

      return jsonResponse({ success: true, cleanedPrefix: prefix });
    }

    if (action === 'inspect_emails') {
      const clauses: string[] = [];
      const params: any[] = [];
      if (body.recipientEmail) {
        clauses.push('LOWER(recipient_email) = LOWER(?)');
        params.push(String(body.recipientEmail));
      }
      if (body.userId) {
        clauses.push('user_id = ?');
        params.push(String(body.userId));
      }
      if (body.bookingId) {
        clauses.push('booking_id = ?');
        params.push(String(body.bookingId));
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = await env.DB.prepare(`SELECT * FROM email_logs ${whereSql} ORDER BY id DESC LIMIT 50`)
        .bind(...params)
        .all();
      return jsonResponse({ success: true, emails: rows.results || [] });
    }

    if (action === 'set_user_state') {
      const { userId, pointsBalance, totalSpent, tier, lastEligibleVisitAt, updatedAt, birthDate } = body;
      if (!userId) return jsonResponse({ error: 'Hiányzó userId' }, 400);
      await env.DB.prepare(
        `UPDATE users
         SET points_balance = COALESCE(?, points_balance),
             total_spent = COALESCE(?, total_spent),
             tier = COALESCE(?, tier),
             last_eligible_visit_at = COALESCE(?, last_eligible_visit_at),
             updated_at = COALESCE(?, updated_at),
             birth_date = COALESCE(?, birth_date)
         WHERE id = ?`
      )
        .bind(
          pointsBalance ?? null,
          totalSpent ?? null,
          tier ?? null,
          lastEligibleVisitAt ?? null,
          updatedAt ?? null,
          birthDate ?? null,
          userId
        )
        .run();
      const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
      return jsonResponse({ success: true, user: updated });
    }

    return jsonResponse({ error: 'Ismeretlen teszt művelet.' }, 400);
  } catch (e: any) {
    return jsonResponse({ error: 'Teszt művelet hiba', details: e.message }, 500);
  }
};
