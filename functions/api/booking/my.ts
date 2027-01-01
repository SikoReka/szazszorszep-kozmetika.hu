// functions/api/booking/my.ts
// Bejelentkezett vendég saját foglalásainak listázása és lemondása

import { getClientSession, jsonResponse } from '../../lib/auth';
import { dispatchEmail, EmailTemplates, getSalonNotifyEmails } from '../../lib/email';
import { formatBudapestDateISO, getCurrentDate, hoursUntilBudapestSlot } from '../../lib/time';
import type { Env } from '../../lib/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const sess = await getClientSession(request, env);
  if (!sess) return jsonResponse({ error: 'Bejelentkezés szükséges!' }, 401);

  const user = await env.DB.prepare('SELECT id, phone, email FROM users WHERE id = ?').bind(sess.userId).first<any>();
  if (!user) return jsonResponse({ error: 'Vendég nem található.' }, 404);

  const now = await getCurrentDate(env.DB, env);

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
    const hrs = hoursUntilBudapestSlot(now, b.booking_date, b.start_time);
    b.can_cancel_online = b.status === 'confirmed' && hrs >= 24;
  }

  return jsonResponse({ success: true, bookings });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const sess = await getClientSession(request, env);
  if (!sess) return jsonResponse({ error: 'Bejelentkezés szükséges!' }, 401);

  const body: any = await request.json();
  if (body.action === 'cancel' && body.bookingId) {
    const bk = await env.DB.prepare(
      `SELECT b.*, s.name as staff_name FROM bookings b LEFT JOIN staff s ON s.id = b.staff_id WHERE b.id = ?`
    )
      .bind(body.bookingId)
      .first<any>();
    if (!bk) return jsonResponse({ error: 'Foglalás nem található.' }, 404);
    if (bk.user_id !== sess.userId && bk.guest_phone !== sess.phone) {
      return jsonResponse({ error: 'Nincs jogosultságod más foglalásának lemondásához!' }, 403);
    }
    if (bk.status !== 'confirmed') {
      return jsonResponse({ error: 'Ez a foglalás már nem aktív.' }, 400);
    }

    const now = await getCurrentDate(env.DB, env);
    const hoursUntil = hoursUntilBudapestSlot(now, bk.booking_date, bk.start_time);
    if (hoursUntil < 24) {
      return jsonResponse(
        {
          error:
            'A Házirend értelmében az időpont előtt 24 órán belül online már nem mondható le. Kérlek hívd Rékát telefonon: +36 20 391 2199!',
        },
        400
      );
    }

    await env.DB.prepare("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ?")
      .bind(formatBudapestDateISO(now), bk.id)
      .run();

    const notifyEmails = await getSalonNotifyEmails(env.DB, env);
    if (notifyEmails.length > 0) {
      const itemsRes = await env.DB.prepare('SELECT * FROM booking_items WHERE booking_id = ?').bind(bk.id).all<any>();
      const servicesList = (itemsRes.results || []).map(
        (it) => `${it.service_name} (${it.duration_min} perc – ${Number(it.price).toLocaleString('hu-HU')} Ft)`
      );
      const alertTpl = EmailTemplates.staffBookingAlert('cancelled_by_guest', {
        guestName: bk.guest_name,
        guestPhone: bk.guest_phone,
        guestEmail: bk.guest_email,
        staffName: bk.staff_name || bk.staff_id,
        bookingDate: bk.booking_date,
        startTime: bk.start_time,
        endTime: bk.end_time,
        servicesList,
        totalPrice: Number(bk.total_price || 0),
      });
      for (const toAddr of notifyEmails) {
        await dispatchEmail(env.DB, env, {
          to: toAddr,
          bookingId: bk.id,
          emailType: 'staff_booking_cancelled',
          subject: alertTpl.subject,
          html: alertTpl.html,
          dedupKey: `staff_bk_cancel:${bk.id}:${toAddr}`,
        });
      }
    }

    return jsonResponse({ success: true, message: 'Foglalásod sikeresen lemondva.' });
  }

  return jsonResponse({ error: 'Érvénytelen művelet.' }, 400);
};
