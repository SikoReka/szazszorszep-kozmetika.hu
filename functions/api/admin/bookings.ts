// functions/api/admin/bookings.ts
// Foglalások kezelése & lezárása: FIFO pontbeváltás után ténylegesen kifizetett összegre számítódik az új gyűjtőpont!

import { jsonResponse, requireStaff } from '../../lib/auth';
import { dispatchEmail, EmailTemplates } from '../../lib/email';
import { TIER_SPECS } from '../../lib/loyaltyRules';
import { creditPointsForTreatment, redeemPointsFIFO } from '../../lib/loyaltyService';
import { formatBudapestDateISO, getCurrentDate, minutesToTime, timeToMinutes } from '../../lib/time';
import { LOYALTY_CONFIG } from '../../../src/shared/loyaltyConfig';
import type { Env } from '../../lib/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const auth = await requireStaff(request, env);
  if ('errorResponse' in auth) return auth.errorResponse;

  const url = new URL(request.url);
  const requestedStaffId = url.searchParams.get('staffId');
  const fromDate = url.searchParams.get('from');
  const toDate = url.searchParams.get('to');

  if (auth.session.role !== 'admin' && requestedStaffId && requestedStaffId !== auth.session.staffId) {
    return jsonResponse({ error: 'Csak a saját időpontjaidhoz és időbeosztásodhoz van hozzáférésed!' }, 403);
  }

  const effectiveStaffId = auth.session.role === 'admin' ? requestedStaffId : auth.session.staffId;
  const clauses: string[] = [];
  const params: any[] = [];

  if (effectiveStaffId) {
    clauses.push('b.staff_id = ?');
    params.push(effectiveStaffId);
  }
  if (fromDate) {
    clauses.push('b.booking_date >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    clauses.push('b.booking_date <= ?');
    params.push(toDate);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await env.DB.prepare(
    `SELECT b.*, s.name as staff_name, s.color as staff_color
     FROM bookings b
     LEFT JOIN staff s ON s.id = b.staff_id
     ${whereSql}
     ORDER BY b.booking_date ASC, b.start_time ASC
     LIMIT 200`
  )
    .bind(...params)
    .all<any>();

  const bookings = rows.results || [];
  for (const b of bookings) {
    const itemsRes = await env.DB.prepare('SELECT * FROM booking_items WHERE booking_id = ?').bind(b.id).all<any>();
    const items = itemsRes.results || [];
    b.items = items;
    b.eligible_total = items
      .filter((it) => Number(it.points_eligible) === 1)
      .reduce((acc, it) => acc + Number(it.price || 0), 0);
    b.redeemable_total = items
      .filter((it) => Number(it.points_redeemable) === 1)
      .reduce((acc, it) => acc + Number(it.price || 0), 0);

    // Keresse meg a vendég hűségkártyáját a gyors beváltás / pontnézet miatt
    const cleanPhone = String(b.guest_phone || '').replace(/[^\d+]/g, '');
    const guestUser = b.user_id
      ? await env.DB.prepare('SELECT id, points_balance, tier FROM users WHERE id = ?').bind(b.user_id).first<any>()
      : cleanPhone
        ? await env.DB.prepare("SELECT id, points_balance, tier FROM users WHERE phone = ? OR REPLACE(phone, ' ', '') = ? LIMIT 1")
            .bind(cleanPhone, cleanPhone)
            .first<any>()
        : null;

    if (guestUser) {
      b.guest_user_id = guestUser.id;
      b.guest_points_balance = Number(guestUser.points_balance || 0);
      const tKey = (guestUser.tier || 'alap') as keyof typeof TIER_SPECS;
      b.guest_tier_label = (TIER_SPECS[tKey] || TIER_SPECS.alap).label;
    } else {
      b.guest_user_id = null;
      b.guest_points_balance = 0;
      b.guest_tier_label = null;
    }
  }

  return jsonResponse({ success: true, bookings });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const auth = await requireStaff(request, env);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body: any = await request.json();
    const { action, bookingId, paidAmount, redeemPoints } = body;

    const now = await getCurrentDate(env.DB, env);
    const todayIso = formatBudapestDateISO(now);

    // Kézi telefonos / személyes foglalás vagy szünet / idősáv lezárás az Adminból
    if (action === 'create_manual') {
      const kind: 'booking' | 'block' = body.kind === 'block' ? 'block' : 'booking';
      const targetStaffId = auth.session.role === 'admin' ? String(body.staffId || auth.session.staffId) : auth.session.staffId;
      const bookingDate = String(body.bookingDate || '').trim();
      const startTime = String(body.startTime || '').trim();

      if (!/^\d{4}-\d{2}-\d{2}$/.test(bookingDate) || !/^\d{2}:\d{2}$/.test(startTime)) {
        return jsonResponse({ error: 'Add meg az érvényes dátumot és kezdési időpontot!' }, 400);
      }

      const startMin = timeToMinutes(startTime);
      let endMin = startMin;
      let totalPrice = 0;
      let services: any[] = [];
      let guestName = '';
      let guestPhone = '-';
      let guestEmail = '';
      let userId: string | null = null;
      let notes: string | null = body.notes ? String(body.notes).trim() : null;

      if (kind === 'block') {
        const endTimeRaw = String(body.endTime || '').trim();
        const durMin = Number(body.durationMin || 0);
        endMin = /^\d{2}:\d{2}$/.test(endTimeRaw) ? timeToMinutes(endTimeRaw) : startMin + (durMin || 60);
        if (endMin <= startMin) {
          return jsonResponse({ error: 'A lezárás végének a kezdés után kell lennie!' }, 400);
        }
        guestName = String(body.title || 'Szünet / Idősáv lezárva').trim();
        notes = notes ? `ADMIN_BLOCK: ${notes}` : 'ADMIN_BLOCK';
      } else {
        const serviceIds: string[] = Array.isArray(body.serviceIds) ? body.serviceIds : [];
        if (serviceIds.length === 0) {
          return jsonResponse({ error: 'Válassz ki legalább egy kezelést!' }, 400);
        }
        guestName = String(body.guestName || '').trim();
        guestPhone = String(body.guestPhone || '').replace(/[^\d+]/g, '').trim();
        guestEmail = String(body.guestEmail || '').trim().toLowerCase();
        if (guestName.length < 2 || guestPhone.length < 6) {
          return jsonResponse({ error: 'Add meg a vendég nevét és telefonszámát!' }, 400);
        }
        if (guestEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail)) {
          return jsonResponse({ error: 'Érvénytelen vendég e-mail cím formátum!' }, 400);
        }
        const placeholders = serviceIds.map(() => '?').join(',');
        const svcRes = await env.DB.prepare(`SELECT * FROM services WHERE id IN (${placeholders})`).bind(...serviceIds).all<any>();
        services = svcRes.results || [];
        if (services.length !== serviceIds.length) {
          return jsonResponse({ error: 'Egy vagy több kiválasztott kezelés nem található.' }, 400);
        }
        const totalDur = services.reduce((acc, s) => acc + Number(s.duration_min), 0);
        totalPrice = services.reduce((acc, s) => acc + Number(s.price), 0);
        endMin = startMin + totalDur;

        const matched = await env.DB.prepare(
          `SELECT id FROM users WHERE phone = ? OR REPLACE(phone, ' ', '') = ? OR (? != '' AND LOWER(email) = LOWER(?)) LIMIT 1`
        )
          .bind(guestPhone, guestPhone, guestEmail, guestEmail)
          .first<{ id: string }>();
        if (matched) userId = matched.id;
      }

      const endTime = minutesToTime(endMin);
      const dayBookingsRes = await env.DB.prepare(
        `SELECT id, staff_id, start_time, end_time FROM bookings WHERE booking_date = ? AND status IN ('confirmed', 'completed')`
      )
        .bind(bookingDate)
        .all<any>();
      const dayBookings = dayBookingsRes.results || [];
      const staffClash = dayBookings.some(
        (b) => b.staff_id === targetStaffId && startMin < timeToMinutes(b.end_time) && timeToMinutes(b.start_time) < endMin
      );
      if (staffClash) {
        return jsonResponse({ error: 'A kiválasztott szakembernél ebben az idősávban már van másik aktív foglalás/lezárás!' }, 409);
      }

      const exclGroups = new Set<string>(services.map((s) => s.exclusive_group).filter(Boolean));
      if (exclGroups.size > 0 && dayBookings.length > 0) {
        const bIds = dayBookings.map((b) => b.id);
        const bPlace = bIds.map(() => '?').join(',');
        const itemRows = await env.DB.prepare(
          `SELECT booking_id, exclusive_group FROM booking_items WHERE booking_id IN (${bPlace}) AND exclusive_group IS NOT NULL`
        )
          .bind(...bIds)
          .all<any>();
        const exclSet = new Set((itemRows.results || []).filter((it) => exclGroups.has(it.exclusive_group)).map((it) => it.booking_id));
        const exclClash = dayBookings.some(
          (b) => exclSet.has(b.id) && startMin < timeToMinutes(b.end_time) && timeToMinutes(b.start_time) < endMin
        );
        if (exclClash) {
          return jsonResponse({ error: 'Közös kabin/gép (EMS vs. Masszázs) ütközés miatt ebben az órában már van másik kezelés!' }, 409);
        }
      }

      const newBookingId = `bk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      await env.DB.prepare(
        `INSERT INTO bookings (id, user_id, staff_id, guest_name, guest_phone, guest_email, booking_date, start_time, end_time, total_duration_min, total_price, status, terms_accepted_at, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?)`
      )
        .bind(
          newBookingId,
          userId,
          targetStaffId,
          guestName,
          guestPhone,
          guestEmail || '',
          bookingDate,
          startTime,
          endTime,
          endMin - startMin,
          totalPrice,
          now.toISOString(),
          notes,
          todayIso,
          todayIso
        )
        .run();

      for (const s of services) {
        await env.DB.prepare(
          `INSERT INTO booking_items (booking_id, service_id, service_name, duration_min, price, points_eligible, points_redeemable, exclusive_group)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(newBookingId, s.id, s.name, s.duration_min, s.price, s.points_eligible, s.points_redeemable, s.exclusive_group || null)
          .run();
      }

      if (kind === 'booking' && guestEmail && body.sendEmail !== false) {
        const staffRow = await env.DB.prepare('SELECT name FROM staff WHERE id = ?').bind(targetStaffId).first<{ name: string }>();
        const servicesList = services.map((s) => `${s.name} (${s.duration_min} perc – ${Number(s.price).toLocaleString('hu-HU')} Ft)`);
        const tpl = EmailTemplates.bookingEmail('confirmation', {
          guestName,
          staffName: staffRow?.name || 'Szakemberünk',
          bookingDate,
          startTime,
          endTime,
          servicesList,
          totalPrice,
          googleReviewUrl: LOYALTY_CONFIG.googleReviewUrl,
        });
        await dispatchEmail(env.DB, env, {
          to: guestEmail,
          userId,
          bookingId: newBookingId,
          emailType: 'booking_confirmation',
          subject: tpl.subject,
          html: tpl.html,
          dedupKey: `booking_conf:${newBookingId}`,
        });
      }

      return jsonResponse(
        {
          success: true,
          message: kind === 'block' ? `Idősáv lezárva (${bookingDate} ${startTime}–${endTime}).` : `Foglalás rögzítve (${guestName} – ${bookingDate} ${startTime}).`,
          bookingId: newBookingId,
        },
        201
      );
    }

    if (!bookingId) return jsonResponse({ error: 'Hiányzó bookingId!' }, 400);

    const bk = await env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(bookingId).first<any>();
    if (!bk) return jsonResponse({ error: 'Foglalás nem található.' }, 404);

    if (auth.session.role !== 'admin' && bk.staff_id !== auth.session.staffId) {
      return jsonResponse({ error: 'Csak a saját foglalásaidat módosíthatod!' }, 403);
    }

    if (action === 'cancel' || action === 'no_show') {
      await env.DB.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?')
        .bind(action === 'cancel' ? 'cancelled' : 'no_show', todayIso, bk.id)
        .run();
      return jsonResponse({
        success: true,
        message: action === 'cancel' ? 'Foglalás lemondva (lemondott kezelés után nem jár pont).' : 'Nem jelent meg státuszra állítva.',
      });
    }

    if (action === 'complete') {
      if (bk.status === 'completed') {
        return jsonResponse({ error: 'Ez a foglalás már le lett zárva és elszámolva.' }, 400);
      }

      const itemsRes = await env.DB.prepare('SELECT * FROM booking_items WHERE booking_id = ?').bind(bk.id).all<any>();
      const items = itemsRes.results || [];

      const eligibleTotal = items
        .filter((it) => Number(it.points_eligible) === 1)
        .reduce((acc, it) => acc + Number(it.price), 0);

      const redeemableTotal = items
        .filter((it) => Number(it.points_redeemable) === 1)
        .reduce((acc, it) => acc + Number(it.price), 0);

      let targetUserId = bk.user_id;
      if (!targetUserId && bk.guest_phone) {
        const matched = await env.DB.prepare(
          `SELECT id FROM users WHERE phone = ? OR REPLACE(phone, ' ', '') = ? LIMIT 1`
        )
          .bind(bk.guest_phone, bk.guest_phone)
          .first<{ id: string }>();
        if (matched) targetUserId = matched.id;
      }

      let redeemedPts = 0;
      let discountHuf = 0;
      let awardedPts = 0;
      let loyaltySummary = '';

      if (targetUserId) {
        const reqRedeem = Number(redeemPoints || 0);
        if (reqRedeem > 0) {
          const rRes = await redeemPointsFIFO(env.DB, env, {
            userId: targetUserId,
            pointsToRedeem: reqRedeem,
            treatmentListPrice: redeemableTotal,
            isRedeemableService: redeemableTotal > 0,
            serviceName: items.map((i) => i.service_name).join(', '),
            bookingId: bk.id,
            adminName: auth.session.name,
          });
          redeemedPts = rRes.redeemedPoints;
          discountHuf = rRes.discountHuf;
        }

        // Szabályzat 2. pont: Részben ponttal fizetett kezelésnél a pontkedvezmény levonása UTÁNI összegre jár az új pont!
        const effectiveCashPaid =
          paidAmount !== undefined ? Number(paidAmount) : Math.max(0, eligibleTotal - discountHuf);

        const cRes = await creditPointsForTreatment(env.DB, env, {
          userId: targetUserId,
          paidCashHuf: effectiveCashPaid,
          isEligible: eligibleTotal > 0,
          serviceName: items.map((i) => i.service_name).join(', '),
          bookingId: bk.id,
          adminName: auth.session.name,
          note: `Foglalás teljesítése (#${bk.id})`,
        });

        awardedPts = cRes.pointsEarned;
        loyaltySummary =
          eligibleTotal > 0
            ? ` +${cRes.pointsEarned} pont jóváírva` +
              (cRes.newTier !== cRes.oldTier ? ` (Új szint: ${TIER_SPECS[cRes.newTier].label}!)` : '')
            : ' (Lézer/esztétika: nem pontozott kezelés)';
      }

      await env.DB.prepare(
        `UPDATE bookings SET status = 'completed', user_id = COALESCE(user_id, ?), points_awarded = ?, points_redeemed = ?, updated_at = ? WHERE id = ?`
      )
        .bind(targetUserId || null, awardedPts, redeemedPts, todayIso, bk.id)
        .run();

      return jsonResponse({
        success: true,
        message: `Kezelés teljesítve!${loyaltySummary}`,
        pointsAwarded: awardedPts,
        pointsRedeemed: redeemedPts,
      });
    }

    return jsonResponse({ error: 'Ismeretlen művelet.' }, 400);
  } catch (e: any) {
    return jsonResponse({ error: 'Hiba a foglalás frissítésekor', details: e.message }, 500);
  }
};
