// functions/api/admin/bookings.ts
// Foglalások kezelése & lezárása: FIFO pontbeváltás után ténylegesen kifizetett összegre számítódik az új gyűjtőpont!

import { jsonResponse, requireStaff } from '../../lib/auth';
import { TIER_SPECS } from '../../lib/loyaltyRules';
import { creditPointsForTreatment, redeemPointsFIFO } from '../../lib/loyaltyService';
import { formatDateISO, getCurrentDate } from '../../lib/time';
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

    if (!bookingId) return jsonResponse({ error: 'Hiányzó bookingId!' }, 400);

    const bk = await env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(bookingId).first<any>();
    if (!bk) return jsonResponse({ error: 'Foglalás nem található.' }, 404);

    if (auth.session.role !== 'admin' && bk.staff_id !== auth.session.staffId) {
      return jsonResponse({ error: 'Csak a saját foglalásaidat módosíthatod!' }, 403);
    }

    const now = await getCurrentDate(env.DB, env);
    const todayIso = formatDateISO(now);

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
