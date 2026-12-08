// functions/api/dev/testing.ts
// KIZÁRÓLAG dev/preview teszteléshez: időutazás, Playwright prefix takarítás, FIFO tétel felvétel & e-mail napló ellenőrzés

import { isTestAuthorized, jsonResponse } from '../../lib/auth';
import { runDatabaseSetup } from '../../lib/dbSetup';
import { reconcileUserBalance } from '../../lib/loyaltyService';
import { formatDateISO, getCurrentDate } from '../../lib/time';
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
      if (!body.isoDate) return jsonResponse({ error: 'Hiányzó isoDate' }, 400);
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
      await env.DB.prepare('DELETE FROM point_lots WHERE user_id IN (SELECT id FROM users WHERE email LIKE ? OR name LIKE ?)')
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

    if (action === 'add_lot') {
      const { userId, sourceType, points, earnedAt, expiresAt, serviceName } = body;
      if (!userId || !points || !earnedAt || !expiresAt) {
        return jsonResponse({ error: 'Hiányzó paraméterek (userId, points, earnedAt, expiresAt)' }, 400);
      }
      await env.DB.prepare(
        `INSERT INTO point_lots (user_id, source_type, initial_points, remaining_points, earned_at, expires_at, service_name)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(userId, sourceType || 'TREATMENT', Number(points), Number(points), earnedAt, expiresAt, serviceName || 'Teszt tétel')
        .run();
      const now = await getCurrentDate(env.DB, env);
      const bal = await reconcileUserBalance(env.DB, userId, formatDateISO(now));
      return jsonResponse({ success: true, points_balance: bal });
    }

    if (action === 'set_user_state') {
      const { userId, lifetimeEarnedPoints, totalSpent, tier, marketingOptIn, birthDate } = body;
      if (!userId) return jsonResponse({ error: 'Hiányzó userId' }, 400);
      await env.DB.prepare(
        `UPDATE users
         SET lifetime_earned_points = COALESCE(?, lifetime_earned_points),
             total_spent = COALESCE(?, total_spent),
             tier = COALESCE(?, tier),
             marketing_opt_in = COALESCE(?, marketing_opt_in),
             birth_date = COALESCE(?, birth_date)
         WHERE id = ?`
      )
        .bind(
          lifetimeEarnedPoints ?? null,
          totalSpent ?? null,
          tier ?? null,
          marketingOptIn ?? null,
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
