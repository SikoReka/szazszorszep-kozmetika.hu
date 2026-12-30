// functions/api/admin/points.ts
// Admin/Szakember Hűségpult: Pontjóváírás (100 Ft = 1 pt), FIFO beváltás (1 pt = 5 Ft), Kézi korrekció indoklással & Sztornó

import { jsonResponse, requireStaff } from '../../lib/auth';
import { dispatchEmail, EmailTemplates } from '../../lib/email';
import { TIER_SPECS, getNextTierInfo, getTierForLifetimePoints, RULES } from '../../lib/loyaltyRules';
import { creditBirthdayBonusIfEligible, creditPointsForTreatment, reconcileUserBalance, redeemPointsFIFO } from '../../lib/loyaltyService';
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

  const [history, lots, revokeRows] = await Promise.all([
    env.DB.prepare('SELECT * FROM points_log WHERE user_id = ? ORDER BY id DESC LIMIT 30').bind(user.id).all(),
    env.DB.prepare(
      'SELECT * FROM point_lots WHERE user_id = ? AND remaining_points > 0 AND expires_at >= ? ORDER BY expires_at ASC, id ASC'
    )
      .bind(user.id, todayIso)
      .all(),
    env.DB.prepare("SELECT note FROM points_log WHERE user_id = ? AND action = 'REVOKE'").bind(user.id).all(),
  ]);

  const revokedIds = new Set<number>();
  for (const r of (revokeRows.results || []) as any[]) {
    const m = String(r.note || '').match(/#(\d+)\b/);
    if (m) revokedIds.add(Number(m[1]));
  }

  return jsonResponse({
    success: true,
    user: enrichUser(freshUser),
    lots: lots.results || [],
    history: (history.results || []).map((h: any) => ({
      ...h,
      is_revoked: revokedIds.has(Number(h.id)),
    })),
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
      if (adjDelta < 0 && Math.abs(adjDelta) > prevBal) {
        return jsonResponse(
          { error: `Csak a meglévő elérhető egyenleg (${prevBal.toLocaleString('hu-HU')} pont) erejéig tudsz pontot levonni!` },
          400
        );
      }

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
          'SELECT id, remaining_points FROM point_lots WHERE user_id = ? AND remaining_points > 0 AND expires_at >= ? ORDER BY expires_at ASC, id ASC'
        )
          .bind(user.id, todayIso)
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
      const actualDelta = newBal - prevBal;
      const newLifetime = Math.max(0, Number(user.lifetime_earned_points || 0) + actualDelta);
      const newTier = getTierForLifetimePoints(newLifetime);

      await env.DB.prepare('UPDATE users SET lifetime_earned_points = ?, tier = ?, updated_at = ? WHERE id = ?')
        .bind(newLifetime, newTier, todayIso, user.id)
        .run();

      await env.DB.prepare(
        `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, note, created_at)
         VALUES (?, ?, 'ADJUST', ?, 0, ?, ?, ?, ?, ?, ?)`
      )
        .bind(user.id, auth.session.name, actualDelta, prevBal, newBal, user.tier, newTier, `Admin korrekció: ${reason}`, todayIso)
        .run();

      const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();
      return jsonResponse({
        success: true,
        message: `Pontkorrekció rögzítve (${actualDelta >= 0 ? `+${actualDelta}` : actualDelta} pt). Új egyenleg: ${newBal.toLocaleString('hu-HU')} pt.`,
        user: enrichUser(updated),
      });
    }

    // Sztornó
    if (action === 'revoke') {
      if (!logId) return jsonResponse({ error: 'Hiányzó tranzakció azonosító!' }, 400);
      const origLog = await env.DB.prepare('SELECT * FROM points_log WHERE id = ?').bind(logId).first<any>();
      if (!origLog) return jsonResponse({ error: 'A tranzakció nem található.' }, 404);
      if (origLog.action !== 'EARN') return jsonResponse({ error: 'Csak jóváírási tétel sztornózható közvetlenül.' }, 400);

      const existingRevoke = await env.DB.prepare(
        "SELECT id FROM points_log WHERE user_id = ? AND action = 'REVOKE' AND note LIKE ? LIMIT 1"
      )
        .bind(origLog.user_id, `Sztornó (#${origLog.id} %`)
        .first();
      if (existingRevoke) {
        return jsonResponse({ error: 'Ez a pontjóváírás már sztornózva lett.' }, 400);
      }

      const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(origLog.user_id).first<any>();
      if (!user) return jsonResponse({ error: 'Vendég nem található.' }, 404);

      const now = await getCurrentDate(env.DB, env);
      const todayIso = formatDateISO(now);
      const oldBal = await reconcileUserBalance(env.DB, user.id, todayIso);
      const deltaPts = Number(origLog.points_delta || 0);

      if (deltaPts > 0 && oldBal < deltaPts) {
        return jsonResponse(
          {
            error: `A jóváírt ${deltaPts.toLocaleString('hu-HU')} pontból a vendég már felhasznált (elérhető egyenleg: ${oldBal.toLocaleString('hu-HU')} pt). Sztornó helyett használd a Kézi pontkorrekciót (-${oldBal} pt)!`,
          },
          400
        );
      }

      if (deltaPts > 0) {
        let toTake = deltaPts;
        // Először próbáljuk pontosan az adott jóváíráshoz tartozó ponttételt csökkenteni
        const exactLot = await env.DB.prepare(
          `SELECT id, remaining_points FROM point_lots
           WHERE user_id = ? AND source_type = 'TREATMENT' AND earned_at = ? AND initial_points = ? AND COALESCE(service_name, '') = COALESCE(?, '') AND remaining_points > 0 AND expires_at >= ?
           ORDER BY id DESC LIMIT 1`
        )
          .bind(user.id, origLog.created_at, deltaPts, origLog.service_name || '', todayIso)
          .first<any>();

        if (exactLot) {
          const take = Math.min(toTake, Number(exactLot.remaining_points));
          await env.DB.prepare('UPDATE point_lots SET remaining_points = ? WHERE id = ?')
            .bind(Number(exactLot.remaining_points) - take, exactLot.id)
            .run();
          toTake -= take;
        }

        if (toTake > 0) {
          const lots = await env.DB.prepare(
            'SELECT id, remaining_points FROM point_lots WHERE user_id = ? AND remaining_points > 0 AND expires_at >= ? ORDER BY id DESC'
          )
            .bind(user.id, todayIso)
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
      }

      const newBal = await reconcileUserBalance(env.DB, user.id, todayIso);
      const actualDelta = newBal - oldBal;
      const newSpent = Math.max(0, Number(user.total_spent || 0) - Number(origLog.spent_delta || 0));
      const newLifetime = Math.max(0, Number(user.lifetime_earned_points || 0) - Math.max(0, -actualDelta));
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
          actualDelta,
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
      return jsonResponse({
        success: true,
        message: `A pontjóváírás (${Math.abs(actualDelta)} pt) sikeresen sztornózva lett. Új egyenleg: ${newBal.toLocaleString('hu-HU')} pt.`,
        user: enrichUser(updated),
      });
    }

    // Vendég alapadatainak (név, telefon, e-mail, szülinap) szerkesztése
    if (action === 'update_client') {
      const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<any>();
      if (!user) return jsonResponse({ error: 'Vendég nem található.' }, 404);

      const cleanName = String(body.name ?? user.name ?? '').trim();
      const normalizedPhone = String(body.phone ?? user.phone ?? '').replace(/[^\d+]/g, '').trim();
      const cleanEmail = String(body.email ?? user.email ?? '').trim().toLowerCase();
      const rawBirth = body.birthDate !== undefined ? body.birthDate : body.birth_date;
      const bday = rawBirth !== undefined ? (String(rawBirth || '').trim() || null) : (user.birth_date || null);

      if (cleanName.length < 2) {
        return jsonResponse({ error: 'Add meg a vendég teljes nevét!' }, 400);
      }
      if (normalizedPhone.length < 8) {
        return jsonResponse({ error: 'Adj meg egy érvényes telefonszámot (pl. 06 30 123 4567)!' }, 400);
      }
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return jsonResponse({ error: 'Adj meg egy érvényes e-mail címet!' }, 400);
      }
      if (bday && !/^\d{4}-\d{2}-\d{2}$/.test(bday)) {
        return jsonResponse({ error: 'A születési dátum formátuma ÉÉÉÉ-HH-NN legyen!' }, 400);
      }

      const conflict = await env.DB.prepare(
        `SELECT id, name FROM users
         WHERE id != ? AND (phone = ? OR REPLACE(phone, ' ', '') = ? OR LOWER(email) = LOWER(?))
         LIMIT 1`
      )
        .bind(user.id, normalizedPhone, normalizedPhone, cleanEmail)
        .first<any>();
      if (conflict) {
        return jsonResponse(
          { error: `Ez a telefonszám vagy e-mail cím már egy másik vendéghez tartozik (${conflict.name}).` },
          409
        );
      }

      const now = await getCurrentDate(env.DB, env);
      const todayIso = formatDateISO(now);

      await env.DB.prepare(
        `UPDATE users SET name = ?, phone = ?, email = ?, birth_date = ?, updated_at = ? WHERE id = ?`
      )
        .bind(cleanName, normalizedPhone, cleanEmail, bday, todayIso, user.id)
        .run();

      const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();
      if (updated && bday) {
        await creditBirthdayBonusIfEligible(env.DB, env, updated, todayIso);
      }

      let emailSent = false;
      if (body.resendWelcome) {
        const wTpl = EmailTemplates.loyaltyWelcome(cleanName);
        await dispatchEmail(dbOrEnv(env), env, {
          to: cleanEmail,
          userId: user.id,
          emailType: 'loyalty_welcome',
          subject: wTpl.subject,
          html: wTpl.html,
          isMarketing: false,
        });
        emailSent = true;
      }

      const reloaded = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();
      return jsonResponse({
        success: true,
        message: `${cleanName} adatai frissítve${emailSent ? ' (üdvözlő e-mail elküldve)' : ''}!`,
        user: enrichUser(reloaded || updated),
      });
    }

    return jsonResponse({ error: 'Ismeretlen művelet.' }, 400);
  } catch (error: any) {
    return jsonResponse({ error: 'Hiba a pontművelet során', details: error.message }, 500);
  }
};

function dbOrEnv(env: Env): D1Database {
  return env.DB;
}
