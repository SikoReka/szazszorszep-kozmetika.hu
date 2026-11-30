// functions/api/booking/my.ts
// Bejelentkezett vendég saját foglalásainak listázása és lemondása

import { getClientSession, jsonResponse } from '../../lib/auth';
import { formatDateISO, getCurrentDate } from '../../lib/time';
import type { Env } from '../../lib/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const sess = await getClientSession(request, env);
  if (!sess) return jsonResponse({ error: 'Bejelentkezés szükséges!' }, 401);

  const user = await env.DB.prepare('SELECT id, phone, email FROM users WHERE id = ?').bind(sess.userId).first<any>();
  if (!user) return jsonResponse({ error: 'Vendég nem található.' }, 404);

  const rows = await env.DB.prepare(
    `SELECT b.*, s.name as staff_name, s.color as staff_color
     FROM bookings b
     LEFT JOIN staff s ON s.id = b.staff_id
     WHERE b.user_id = ? OR b.guest_phone = ?
     ORDER BY b.booking_date DESC, b.start_time DESC
     LIMIT 30`
  )
    .bind(user.id, user.phone || '')
    .all<any>();

  const bookings = rows.results || [];
  for (const b of bookings) {
    const items = await env.DB.prepare('SELECT * FROM booking_items WHERE booking_id = ?').bind(b.id).all();
    b.items = items.results || [];
  }

  return jsonResponse({ success: true, bookings });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const sess = await getClientSession(request, env);
  if (!sess) return jsonResponse({ error: 'Bejelentkezés szükséges!' }, 401);

  const body: any = await request.json();
  if (body.action === 'cancel' && body.bookingId) {
    const bk = await env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(body.bookingId).first<any>();
    if (!bk) return jsonResponse({ error: 'Foglalás nem található.' }, 404);
    if (bk.user_id !== sess.userId && bk.guest_phone !== sess.phone) {
      return jsonResponse({ error: 'Nincs jogosultságod más foglalásának lemondásához!' }, 403);
    }

    const now = await getCurrentDate(env.DB, env);
    await env.DB.prepare("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ?")
      .bind(formatDateISO(now), bk.id)
      .run();

    return jsonResponse({ success: true, message: 'Foglalásod sikeresen lemondva.' });
  }

  return jsonResponse({ error: 'Érvénytelen művelet.' }, 400);
};
