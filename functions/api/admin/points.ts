// functions/api/admin/points.ts
// Admin/Szakember hűségpont jóváírás, beváltás, sztornó és vendégkeresés

import { jsonResponse, requireStaff } from '../../lib/auth';
import { getNextTierInfo, TIER_SPECS, getTierForSpent } from '../../lib/loyaltyRules';
import { creditPointsForTreatment, redeemPointsForTreatment } from '../../lib/loyaltyService';
import { formatDateISO, getCurrentDate } from '../../lib/time';
import type { Env, TierKey } from '../../lib/types';

function enrichUser(u: any) {
  const tierKey = ((u.tier as TierKey) || 'alap') in TIER_SPECS ? (u.tier as TierKey) : 'alap';
  const spent = Number(u.total_spent || 0);
  const next = getNextTierInfo(tierKey, spent);
  const { pin: _p, pin_hash: _ph, ...safe } = u;
  return {
    ...safe,
    points_balance: Number(u.points_balance || 0),
    total_spent: spent,
    tier: tierKey,
    tier_label: TIER_SPECS[tierKey].label,
    next_tier_label: next.nextTier ? next.nextTier.label : null,
    remaining_to_next_huf: next.remainingHuf,
  };
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const auth = await requireStaff(request, env);
  if ('errorResponse' in auth) return auth.errorResponse;

  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim();

  if (!q) {
    // Legutóbbi vendégek listája
    const rows = await env.DB.prepare(
      'SELECT id, name, phone, email, birth_date, points_balance, total_spent, tier, qr_token, last_eligible_visit_at FROM users ORDER BY updated_at DESC LIMIT 50'
    ).all();
    return jsonResponse({ success: true, users: (rows.results || []).map(enrichUser) });
  }

  const cleanPhone = q.replace(/[^\d+]/g, '');
  const likeQ = `%${q.toLowerCase()}%`;
  const user = await env.DB.prepare(
    `SELECT * FROM users
     WHERE qr_token = ?
        OR LOWER(email) = LOWER(?)
        OR phone = ?
        OR REPLACE(phone, ' ', '') = ?
        OR LOWER(name) LIKE ?
     LIMIT 1`
  )
    .bind(q, q, cleanPhone, cleanPhone, likeQ)
    .first<any>();

  if (!user) {
    return jsonResponse({ error: 'Nem található vendég ezzel a névvel, telefonszámmal vagy QR-kóddal.' }, 404);
  }

  const history = await env.DB.prepare(
    'SELECT * FROM points_log WHERE user_id = ? ORDER BY id DESC LIMIT 30'
  )
    .bind(user.id)
    .all();

  return jsonResponse({
    success: true,
    user: enrichUser(user),
    history: history.results || [],
  });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const auth = await requireStaff(request, env);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body: any = await request.json();
    const { action, userId, serviceId, paidAmount, pointsToRedeem, logId } = body;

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
        return jsonResponse({ error: 'Kérlek adj meg egy pozitív fizetett összeget (Ft)!' }, 400);
      }

      const res = await creditPointsForTreatment(env.DB, env, {
        userId,
        paidAmountHuf: amount,
        isEligible,
        serviceId,
        serviceName,
        adminName: auth.session.name,
        note: body.note,
      });

      const msg = !isEligible
        ? `${serviceName}: dióda lézer / esztétikai kezelés után nem jár pontjóváírás.`
        : `+${res.pointsEarned.toLocaleString('hu-HU')} pont jóváírva (${serviceName})` +
          (res.levelUpBonus > 0 ? ` 🎉 + ${res.levelUpBonus.toLocaleString('hu-HU')} szintlépési bónuszpont!` : '');

      return jsonResponse({
        success: true,
        message: msg,
        ...res,
        user: enrichUser(res.user),
      });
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
        return jsonResponse({ error: 'Add meg a kezelés listaárát a beváltási szabály ellenőrzéséhez!' }, 400);
      }

      try {
        const res = await redeemPointsForTreatment(env.DB, env, {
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
          message: `${res.redeemedPoints.toLocaleString('hu-HU')} pont sikeresen beváltva!`,
          ...res,
          user: enrichUser(res.user),
        });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 400);
      }
    }

    // VII. Általános rendelkezések: Visszatérítés / Sztornó
    if (action === 'revoke') {
      if (!logId) return jsonResponse({ error: 'Hiányzó tranzakció azonosító (logId)!' }, 400);

      const origLog = await env.DB.prepare('SELECT * FROM points_log WHERE id = ?').bind(logId).first<any>();
      if (!origLog) return jsonResponse({ error: 'A tranzakció nem található.' }, 404);
      if (origLog.action === 'REVOKE') return jsonResponse({ error: 'Ez már egy sztornózott tétel.' }, 400);

      const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(origLog.user_id).first<any>();
      if (!user) return jsonResponse({ error: 'Vendég nem található.' }, 404);

      const now = await getCurrentDate(env.DB, env);
      const todayIso = formatDateISO(now);
      const oldPts = Number(user.points_balance || 0);
      const revertDelta = -Number(origLog.points_delta || 0);
      const newPts = Math.max(0, oldPts + revertDelta);
      const newSpent = Math.max(0, Number(user.total_spent || 0) - Number(origLog.spent_delta || 0));
      const newTier = getTierForSpent(newSpent);

      await dbUpdateUserAfterRevoke(env.DB, user.id, newPts, newSpent, newTier, todayIso);

      await env.DB.prepare(
        `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_id, service_name, note, created_at)
         VALUES (?, ?, 'REVOKE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          user.id,
          auth.session.name,
          revertDelta,
          -Number(origLog.spent_delta || 0),
          oldPts,
          newPts,
          user.tier,
          newTier,
          origLog.service_id,
          origLog.service_name,
          `Sztornózás (#${origLog.id} visszavonása)`,
          todayIso
        )
        .run();

      const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();
      return jsonResponse({
        success: true,
        message: 'A pontjóváírás sikeresen sztornózva lett.',
        user: enrichUser(updated),
      });
    }

    return jsonResponse({ error: 'Ismeretlen művelet.' }, 400);
  } catch (error: any) {
    return jsonResponse({ error: 'Hiba a pontművelet során', details: error.message }, 500);
  }
};

async function dbUpdateUserAfterRevoke(
  db: D1Database,
  userId: string,
  pts: number,
  spent: number,
  tier: TierKey,
  todayIso: string
) {
  await db
    .prepare('UPDATE users SET points_balance = ?, total_spent = ?, tier = ?, updated_at = ? WHERE id = ?')
    .bind(pts, spent, tier, todayIso, userId)
    .run();
}
