// functions/api/auth/client.ts
// Vendég belépés, regisztráció (Név, Telefon, E-mail, Születési dátum opcionális, Marketing hozzájárulás, PIN)

import { getClientSession, jsonResponse } from '../../lib/auth';
import {
  CLIENT_COOKIE_NAME,
  buildSessionCookie,
  clearSessionCookie,
  createSessionToken,
  hashPin,
  verifyPin,
} from '../../lib/crypto';
import { dispatchEmail, EmailTemplates } from '../../lib/email';
import { getNextTierInfo, TIER_SPECS } from '../../lib/loyaltyRules';
import { creditBirthdayBonusIfEligible, reconcileUserBalance } from '../../lib/loyaltyService';
import { formatDateISO, getCurrentDate } from '../../lib/time';
import type { Env, TierKey } from '../../lib/types';

function formatUserResponse(user: any) {
  const tierKey = ((user.tier as TierKey) || 'alap') in TIER_SPECS ? (user.tier as TierKey) : 'alap';
  const lifetimePts = Number(user.lifetime_earned_points || 0);
  const { nextTier, remainingPoints } = getNextTierInfo(tierKey, lifetimePts);
  const { pin: _p, pin_hash: _ph, ...safeUser } = user;
  return {
    ...safeUser,
    points_balance: Number(user.points_balance || 0),
    total_spent: Number(user.total_spent || 0),
    lifetime_earned_points: lifetimePts,
    marketing_opt_in: Number(user.marketing_opt_in || 0) === 1,
    tier: tierKey,
    tier_label: TIER_SPECS[tierKey].label,
    next_tier: nextTier ? nextTier.key : null,
    next_tier_label: nextTier ? nextTier.label : null,
    remaining_to_next_points: remainingPoints,
  };
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const sess = await getClientSession(request, env);
  if (!sess) {
    return jsonResponse({ authenticated: false, user: null }, 200);
  }
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(sess.userId).first<any>();
  if (!user) {
    return jsonResponse({ authenticated: false, user: null }, 200);
  }
  const now = await getCurrentDate(env.DB, env);
  await reconcileUserBalance(env.DB, user.id, formatDateISO(now));
  const freshUser = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();
  return jsonResponse({ authenticated: true, user: formatUserResponse(freshUser || user) }, 200);
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const isSecure = request.url.startsWith('https://');

  try {
    const body: any = await request.json();
    const { action, phone, pin, name, email, birthDate, birth_date, termsAccepted, marketingOptIn } = body;

    if (action === 'logout') {
      return jsonResponse({ success: true }, 200, { 'Set-Cookie': clearSessionCookie(CLIENT_COOKIE_NAME) });
    }

    if (action === 'update_profile') {
      const sess = await getClientSession(request, env);
      const targetId = sess?.userId || body.userId;
      if (!targetId) return jsonResponse({ error: 'Bejelentkezés szükséges!' }, 401);

      const existing = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(targetId).first<any>();
      if (!existing) return jsonResponse({ error: 'Vendég nem található.' }, 404);

      const cleanEmail = email ? String(email).trim().toLowerCase() : existing.email;
      const bday = (birthDate || birth_date || existing.birth_date || '').trim() || null;
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return jsonResponse({ error: 'Kérlek adj meg egy érvényes e-mail címet!' }, 400);
      }
      if (bday && !/^\d{4}-\d{2}-\d{2}$/.test(bday)) {
        return jsonResponse({ error: 'A születési dátum formátuma ÉÉÉÉ-HH-NN legyen!' }, 400);
      }

      const now = await getCurrentDate(env.DB, env);
      const todayIso = formatDateISO(now);
      const termsAt = termsAccepted ? now.toISOString() : existing.terms_accepted_at;
      const mktVal = marketingOptIn !== undefined ? (marketingOptIn ? 1 : 0) : Number(existing.marketing_opt_in || 0);

      await env.DB.prepare(
        `UPDATE users SET email = ?, birth_date = ?, marketing_opt_in = ?, terms_accepted_at = COALESCE(?, terms_accepted_at), updated_at = ? WHERE id = ?`
      )
        .bind(cleanEmail, bday, mktVal, termsAt, todayIso, existing.id)
        .run();

      const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(existing.id).first<any>();
      if (updated) {
        await creditBirthdayBonusIfEligible(env.DB, env, updated, todayIso);
      }
      const reloaded = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(existing.id).first<any>();
      return jsonResponse({ success: true, user: formatUserResponse(reloaded) }, 200);
    }

    if (!phone || typeof phone !== 'string') {
      return jsonResponse({ error: 'Kérlek add meg a telefonszámodat!' }, 400);
    }

    if (!pin || typeof pin !== 'string' || !/^\d{4,6}$/.test(pin.trim())) {
      return jsonResponse({ error: 'A PIN kódnak 4 számjegyből kell állnia!' }, 400);
    }

    const normalizedPhone = phone.replace(/[^\d+]/g, '').trim();
    const cleanPin = pin.trim();

    if (normalizedPhone.length < 8) {
      return jsonResponse({ error: 'Kérlek valós telefonszámot adj meg (pl. 06 30 123 4567)!' }, 400);
    }

    // 1. BEJELENTKEZÉS
    if (action === 'login') {
      const user = await env.DB.prepare(
        `SELECT * FROM users WHERE phone = ? OR REPLACE(phone, ' ', '') = ?`
      )
        .bind(normalizedPhone, normalizedPhone)
        .first<any>();

      if (!user) {
        return jsonResponse(
          { error: 'Ezzel a telefonszámmal még nincs hűségkártyád. Kattints az „Új kártya” fülre a regisztrációhoz!' },
          404
        );
      }

      if (user.pin_hash || user.pin) {
        const ok = await verifyPin(cleanPin, user.pin_hash, user.pin);
        if (!ok) {
          return jsonResponse(
            { error: 'Hibás 4 jegyű PIN kód! Ha elfelejtetted, kérd Rékát a szalonban a visszaállításhoz.' },
            401
          );
        }
      }

      if (!user.pin_hash) {
        const pHash = await hashPin(cleanPin, user.id);
        await env.DB.prepare('UPDATE users SET pin_hash = ?, pin = ? WHERE id = ?')
          .bind(pHash, cleanPin, user.id)
          .run();
      }

      const now = await getCurrentDate(env.DB, env);
      await reconcileUserBalance(env.DB, user.id, formatDateISO(now));
      const freshUser = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();

      const token = await createSessionToken(
        { kind: 'client', userId: user.id, phone: normalizedPhone, exp: Date.now() + 1000 * 60 * 60 * 24 * 365 },
        env
      );

      return jsonResponse(
        { success: true, user: formatUserResponse(freshUser) },
        200,
        { 'Set-Cookie': buildSessionCookie(CLIENT_COOKIE_NAME, token, 60 * 60 * 24 * 365, isSecure) }
      );
    }

    // 2. REGISZTRÁCIÓ (ÚJ HŰSÉGKÁRTYA)
    if (action === 'register') {
      if (!name || typeof name !== 'string' || name.trim().length < 2) {
        return jsonResponse({ error: 'Kérlek add meg a teljes nevedet a kártyához!' }, 400);
      }

      const cleanEmail = email ? String(email).trim().toLowerCase() : '';
      const bday = String(birthDate || birth_date || '').trim() || null;

      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return jsonResponse({ error: 'Kérlek adj meg egy valós e-mail címet!' }, 400);
      }
      if (bday && !/^\d{4}-\d{2}-\d{2}$/.test(bday)) {
        return jsonResponse({ error: 'A születési dátum formátuma ÉÉÉÉ-HH-NN legyen!' }, 400);
      }
      if (!termsAccepted) {
        return jsonResponse(
          { error: 'A hűségprogramhoz szükséges az Adatkezelési tájékoztató és a Szabályzat elfogadása!' },
          400
        );
      }

      const clientName = name.trim();
      const existing = await env.DB.prepare(
        `SELECT id FROM users WHERE phone = ? OR REPLACE(phone, ' ', '') = ? OR LOWER(email) = LOWER(?)`
      )
        .bind(normalizedPhone, normalizedPhone, cleanEmail)
        .first();

      if (existing) {
        return jsonResponse(
          { error: 'Ezzel a telefonszámmal vagy e-mail címmel már van regisztrált kártya! Válaszd a „Belépés” fület.' },
          409
        );
      }

      const now = await getCurrentDate(env.DB, env);
      const todayIso = formatDateISO(now);
      const id = `client_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const qrToken = `szasz_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
      const unsubToken = `unsub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const pHash = await hashPin(cleanPin, id);
      const mktOpt = marketingOptIn ? 1 : 0;

      await env.DB.prepare(
        `INSERT INTO users (id, name, email, phone, pin, pin_hash, birth_date, stamps, total_stamps, rewards_redeemed, points_balance, total_spent, lifetime_earned_points, tier, marketing_opt_in, unsubscribe_token, terms_accepted_at, qr_token, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 'alap', ?, ?, ?, ?, ?, ?)`
      )
        .bind(id, clientName, cleanEmail, normalizedPhone, cleanPin, pHash, bday, mktOpt, unsubToken, now.toISOString(), qrToken, todayIso, todayIso)
        .run();

      // Üdvözlő szolgáltatási e-mail
      const tpl = EmailTemplates.loyaltyWelcome(clientName);
      await dispatchEmail(env.DB, env, {
        to: cleanEmail,
        userId: id,
        emailType: 'loyalty_welcome',
        subject: tpl.subject,
        html: tpl.html,
        dedupKey: `welcome:${id}`,
        isMarketing: false,
      });

      const createdUser = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<any>();
      // Ha pont a születésnapján regisztrál, azonnal megkapja az az évi születésnapi bónuszt
      if (createdUser) {
        await creditBirthdayBonusIfEligible(env.DB, env, createdUser, todayIso);
      }

      const freshUser = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<any>();
      const token = await createSessionToken(
        { kind: 'client', userId: id, phone: normalizedPhone, exp: Date.now() + 1000 * 60 * 60 * 24 * 365 },
        env
      );

      return jsonResponse(
        {
          success: true,
          message: 'Üdvözlünk a Százszorszép Hűségprogramban! Az üdvözlő e-mailt elküldtük.',
          user: formatUserResponse(freshUser),
        },
        201,
        { 'Set-Cookie': buildSessionCookie(CLIENT_COOKIE_NAME, token, 60 * 60 * 24 * 365, isSecure) }
      );
    }

    return jsonResponse({ error: 'Ismeretlen művelet!' }, 400);
  } catch (error: any) {
    return jsonResponse({ error: 'Adatbázis hiba a hitelesítéskor', details: error.message }, 500);
  }
};
