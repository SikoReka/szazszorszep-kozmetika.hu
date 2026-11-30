// functions/api/card.ts
// Vendég Hűségkártya 2.0 adatainak és ponttörténetének lekérése

import { getClientSession, jsonResponse } from '../lib/auth';
import { getNextTierInfo, TIER_SPECS } from '../lib/loyaltyRules';
import type { Env, TierKey } from '../lib/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);
  let userId = url.searchParams.get('userId');
  const qrToken = url.searchParams.get('token');
  const phone = url.searchParams.get('phone');

  if (!userId && !qrToken && !phone) {
    const sess = await getClientSession(request, env);
    if (sess) userId = sess.userId;
  }

  if (!userId && !qrToken && !phone) {
    return jsonResponse({ error: 'Hiányzó azonosító paraméter' }, 400);
  }

  try {
    let query = 'SELECT * FROM users WHERE ';
    const params: string[] = [];

    if (userId) {
      query += 'id = ?';
      params.push(userId);
    } else if (phone) {
      const cleanPhone = phone.replace(/[^\d+]/g, '').trim();
      query += 'phone = ? OR REPLACE(phone, " ", "") = ?';
      params.push(cleanPhone, cleanPhone);
    } else if (qrToken && qrToken.includes('@')) {
      query += 'LOWER(email) = LOWER(?)';
      params.push(qrToken.trim());
    } else if (qrToken && /^\+?[0-9\s-]{8,16}$/.test(qrToken.trim())) {
      const cleanPhone = qrToken.replace(/[^\d+]/g, '').trim();
      query += 'phone = ? OR REPLACE(phone, " ", "") = ?';
      params.push(cleanPhone, cleanPhone);
    } else {
      query += 'qr_token = ?';
      params.push(qrToken!);
    }

    const user = await env.DB.prepare(query).bind(...params).first<any>();

    if (!user) {
      return jsonResponse({ error: 'A hűségkártya nem található' }, 404);
    }

    const tierKey = ((user.tier as TierKey) || 'alap') in TIER_SPECS ? (user.tier as TierKey) : 'alap';
    const totalSpent = Number(user.total_spent || 0);
    const { nextTier, remainingHuf } = getNextTierInfo(tierKey, totalSpent);

    let history: any[] = [];
    try {
      const logRows = await env.DB.prepare(
        `SELECT id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_name, note, created_at
         FROM points_log WHERE user_id = ? ORDER BY id DESC LIMIT 30`
      )
        .bind(user.id)
        .all();
      history = logRows.results || [];
    } catch {
      history = [];
    }

    const { pin: _p, pin_hash: _ph, ...safeUser } = user;

    return jsonResponse(
      {
        success: true,
        user: {
          ...safeUser,
          points_balance: Number(user.points_balance || 0),
          total_spent: totalSpent,
          tier: tierKey,
          tier_label: TIER_SPECS[tierKey].label,
          next_tier: nextTier ? nextTier.key : null,
          next_tier_label: nextTier ? nextTier.label : null,
          remaining_to_next_huf: remainingHuf,
        },
        history,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (error: any) {
    return jsonResponse({ error: 'Adatbázis hiba', details: error.message }, 500);
  }
};
