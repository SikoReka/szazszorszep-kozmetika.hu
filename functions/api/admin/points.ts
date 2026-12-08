// functions/api/admin/points.ts
// Admin/Szakember Hűségpult: Pontjóváírás (100 Ft = 1 pt), FIFO beváltás (1 pt = 5 Ft), Kézi korrekció indoklással & Sztornó

import { jsonResponse, requireStaff } from '../../lib/auth';
import { TIER_SPECS, getNextTierInfo, getTierForLifetimePoints, RULES } from '../../lib/loyaltyRules';
import { creditPointsForTreatment, reconcileUserBalance, redeemPointsFIFO } from '../../lib/loyaltyService';
import { addMonthsISO, formatDateISO, getCurrentDate } from '../../lib/time';
import type { Env, TierKey } from '../../lib/types';

function enrichUser(u: any) {
  const tierKey = ((u.tier as TierKey) || 'alap') in TIER_SPECS ? (u.tier as TierKey) : 'alap';
  const lifetimePts = Number(u.lifetime_earned_points || 0);
  const next = getNextTierInfo(tierKey, lifetimePts);
  const { pin: _p, pin_hash: _ph, ...safe } = u;
  return {
    ...safe,
    points_balance: Number(u.points_balance || 0),
    total_spent: Number(u.total_spent || 0),
    lifetime_earned_points: lifetimePts,
    marketing_opt_in: Number(u.marketing_opt_in || 0) === 1,
    tier: tierKey,
    tier_label: TIER_SPECS[tierKey].label,
    next_tier_label: next.nextTier ? next.nextTier.label : null,
    remaining_to_next_points: next.remainingPoints,
  };
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const auth = await requireStaff(request, env);
  if ('errorResponse' in auth) return auth.errorResponse;

  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim();

  if (!q) {
    const rows = await env.DB.prepare(
      'SELECT id, name, phone, email, birth_date, points_balance, total_spent, lifetime_earned_points, tier, marketing_opt_in, qr_token FROM users ORDER BY updated_at DESC LIMIT 50'
    ).all();
    return jsonResponse({ success: true, users: (rows.results || []).map(enrichUser) });
  }

  const cleanPhone = q.replace(/[^\d+]/g, '');
  const likeQ = `%${q.toLowerCase()}%`;
  const user = await env.DB.prepare(
    `SELECT * FROM users
     WHERE qr_token = ?
        OR LOWER(email) = LOWER(?)
        OR (? != '' AND (phone = ? OR REPLACE(phone, ' ', '') = ?))
        OR LOWER(name) LIKE ?
        OR LOWER(email) LIKE ?
     ORDER BY CASE
       WHEN qr_token = ? THEN 0
       WHEN LOWER(name) = LOWER(?) THEN 1
       WHEN LOWER(name) LIKE ? THEN 2
       ELSE 3
     END
     LIMIT 1`
  )
    .bind(q, q, cleanPhone, cleanPhone, cleanPhone, likeQ, likeQ, q, q, likeQ)
    .first<any>();

  if (!user) {
    return jsonResponse({ error: 'Nem található vendég ezzel a névvel, telefonszámmal vagy QR-kóddal.' }, 404);
  }

  const now = await getCurrentDate(env.DB, env);
  const todayIso = formatDateISO(now);
  await reconcileUserBalance(env.DB, user.id, todayIso);
  const freshUser = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();

  const [history, lots] = await Promise.all([
    env.DB.prepare('SELECT * FROM points_log WHERE user_id = ? ORDER BY id DESC LIMIT 30').bind(user.id).all(),
    env.DB.prepare(
      'SELECT * FROM point_lots WHERE user_id = ? AND remaining_points > 0 AND expires_at >= ? ORDER BY expires_at ASC, id ASC'
    )
      .bind(user.id, todayIso)
      .all(),
  ]);

  return jsonResponse({
    success: true,
    user: enrichUser(freshUser),
    lots: lots.results || [],
    history: history.results || [],
  });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const auth = await requireStaff(request, env);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body: any = await request.json();
    const { action, userId, serviceId, paidAmount, pointsToRedeem, logId, delta, note } = body;

    if (!userId && action !== 'revoke') {
      return jsonResponse({ error: 'Hiányzó vendég azonosító!' }, 400);
    }

    if (action === 'earn') {
      let serviceName = body.serviceName || 'Kozmetikai kezelés';
      let isEligible = body.isEligible !== false;
      let amount = Number(paidAmount || 0);

      if (serviceId) {
        const svc = await env.DB.prepare('SELECT * FROM services WHERE id = ?').bind(serviceId).first<any>();
        if (svc) {
          serviceName = svc.name;
          isEligible = Number(svc.points_eligible) === 1;
          if (!amount) amount = Number(svc.price);
        }
      }

      if (amount <= 0) {
        return jsonResponse({ error: 'Adj meg pozitív ténylegesen kifizetett összeget (Ft)!' }, 400);
      }

      const res = await creditPointsForTreatment(env.DB, env, {
        userId,
        paidCashHuf: amount,
        isEligible,
        serviceId,
        serviceName,
        adminName: auth.session.name,
        note: body.note,
      });

      const msg = !isEligible
        ? `${serviceName}: dióda lézer / esztétika után nem jár pont.`
        : `+${res.pointsEarned} pont (= ${(res.pointsEarned * RULES.pointValueHuf).toLocaleString('hu-HU')} Ft kedvezmény) jóváírva (${serviceName})!` +
          (res.newTier !== res.oldTier ? ` 🌼 Új szint: ${TIER_SPECS[res.newTier].label}!` : '');

      return jsonResponse({ success: true, message: msg, ...res, user: enrichUser(res.user) });
    }

    if (action === 'redeem') {
      let serviceName = body.serviceName || 'Kozmetikai kezelés';
      let listPrice = Number(body.listPrice || paidAmount || 0);
      let isRedeemable = body.isRedeemable !== false;

      if (serviceId) {
        const svc = await env.DB.prepare('SELECT * FROM services WHERE id = ?').bind(serviceId).first<any>();
        if (svc) {
          serviceName = svc.name;
          isRedeemable = Number(svc.points_redeemable) === 1;
          if (!listPrice) listPrice = Number(svc.price);
        }
      }

      if (listPrice <= 0) {
        return jsonResponse({ error: 'Add meg a kezelés árát a beváltási szabályok ellenőrzéséhez!' }, 400);
      }

      try {
        const res = await redeemPointsFIFO(env.DB, env, {
          userId,
          pointsToRedeem: Number(pointsToRedeem || 0),
          treatmentListPrice: listPrice,
          isRedeemableService: isRedeemable,
          serviceId,
          serviceName,
          adminName: auth.session.name,
        });

        return jsonResponse({
          success: true,
          message: `${res.redeemedPoints} pont beváltva (= ${res.discountHuf.toLocaleString('hu-HU')} Ft kedvezmény, FIFO elv alapján)!`,
          ...res,
          user: enrichUser(res.user),
        });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 400);
      }
    }

    // 9. Digitális rendszer: Adminisztrátori pontkorrekció indoklással
    if (action === 'adjust') {
      if (auth.session.role !== 'admin') {
        return jsonResponse({ error: 'Kézi pontkorrekcióhoz Főadmin (Réka) jogosultság szükséges!' }, 403);
      }
      const adjDelta = Math.round(Number(delta || 0));
      const reason = String(note || '').trim();
      if (!adjDelta || !reason) {
        return jsonResponse({ error: 'Kézi pontkorrekcióhoz kötelező pontösszeget és indoklást megadni!' }, 400);
      }

      const now = await getCurrentDate(env.DB, env);
      const todayIso = formatDateISO(now);
      const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<any>();
      if (!user) return jsonResponse({ error: 'Vendég nem található.' }, 404);

      const prevBal = await reconcileUserBalance(dbOrEnv(env), user.id, todayIso);
      if (adjDelta > 0) {
        const exp = addMonthsISO(todayIso, RULES.treatmentPointValidityMonths);
        await env.DB.prepare(
          `INSERT INTO point_lots (user_id, source_type, initial_points, remaining_points, earned_at, expires_at, service_name)
           VALUES (?, 'ADJUST', ?, ?, ?, ?, ?)`
        )
          .bind(user.id, adjDelta, adjDelta, todayIso, exp, reason)
          .run();
      } else {
        let toSub = Math.abs(adjDelta);
        const lots = await env.DB.prepare(
          'SELECT id, remaining_points FROM point_lots WHERE user_id = ? AND remaining_points > 0 ORDER BY expires_at ASC, id ASC'
        )
          .bind(user.id)
          .all<any>();
        for (const l of lots.results || []) {
          if (toSub <= 0) break;
          const take = Math.min(toSub, Number(l.remaining_points));
          await env.DB.prepare('UPDATE point_lots SET remaining_points = ? WHERE id = ?')
            .bind(Number(l.remaining_points) - take, l.id)
            .run();
          toSub -= take;
        }
      }

      const newBal = await reconcileUserBalance(env.DB, user.id, todayIso);
      await env.DB.prepare(
        `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, note, created_at)
         VALUES (?, ?, 'ADJUST', ?, 0, ?, ?, ?, ?, ?, ?)`
      )
        .bind(user.id, auth.session.name, adjDelta, prevBal, newBal, user.tier, user.tier, `Admin korrekció: ${reason}`, todayIso)
        .run();

      const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();
      return jsonResponse({
        success: true,
        message: `Pontkorrekció rögzítve (${adjDelta >= 0 ? `+${adjDelta}` : adjDelta} pt).`,
        user: enrichUser(updated),
      });
    }

    // Sztornó
    if (action === 'revoke') {
      if (!logId) return jsonResponse({ error: 'Hiányzó tranzakció azonosító!' }, 400);
      const origLog = await env.DB.prepare('SELECT * FROM points_log WHERE id = ?').bind(logId).first<any>();
      if (!origLog) return jsonResponse({ error: 'A tranzakció nem található.' }, 404);
      if (origLog.action === 'REVOKE') return jsonResponse({ error: 'Ez a tétel már sztornózva lett.' }, 400);

      const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(origLog.user_id).first<any>();
      if (!user) return jsonResponse({ error: 'Vendég nem található.' }, 404);

      const now = await getCurrentDate(env.DB, env);
      const todayIso = formatDateISO(now);
      const oldBal = await reconcileUserBalance(env.DB, user.id, todayIso);
      const deltaPts = Number(origLog.points_delta || 0);

      if (deltaPts > 0) {
        // Vonjuk vissza a jóváírt pontot a legfrissebb tételből
        let toTake = deltaPts;
        const lots = await env.DB.prepare(
          'SELECT id, remaining_points FROM point_lots WHERE user_id = ? AND remaining_points > 0 ORDER BY id DESC'
        )
          .bind(user.id)
          .all<any>();
        for (const l of lots.results || []) {
          if (toTake <= 0) break;
          const take = Math.min(toTake, Number(l.remaining_points));
          await env.DB.prepare('UPDATE point_lots SET remaining_points = ? WHERE id = ?')
            .bind(Number(l.remaining_points) - take, l.id)
            .run();
          toTake -= take;
        }
      }

      const newBal = await reconcileUserBalance(env.DB, user.id, todayIso);
      const newSpent = Math.max(0, Number(user.total_spent || 0) - Number(origLog.spent_delta || 0));
      const newLifetime = Math.max(0, Number(user.lifetime_earned_points || 0) - Math.max(0, deltaPts));
      const newTier = getTierForLifetimePoints(newLifetime);

      await env.DB.prepare('UPDATE users SET total_spent = ?, lifetime_earned_points = ?, tier = ?, updated_at = ? WHERE id = ?')
        .bind(newSpent, newLifetime, newTier, todayIso, user.id)
        .run();

      await env.DB.prepare(
        `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_id, service_name, note, created_at)
         VALUES (?, ?, 'REVOKE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          user.id,
          auth.session.name,
          -deltaPts,
          -Number(origLog.spent_delta || 0),
          oldBal,
          newBal,
          user.tier,
          newTier,
          origLog.service_id,
          origLog.service_name,
          `Sztornó (#${origLog.id} visszavonása)`,
          todayIso
        )
        .run();

      const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();
      return jsonResponse({ success: true, message: 'A pontjóváírás sikeresen sztornózva lett.', user: enrichUser(updated) });
    }

    return jsonResponse({ error: 'Ismeretlen művelet.' }, 400);
  } catch (error: any) {
    return jsonResponse({ error: 'Hiba a pontművelet során', details: error.message }, 500);
  }
};

function dbOrEnv(env: Env): D1Database {
  return env.DB;
}
