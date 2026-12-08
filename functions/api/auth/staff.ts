// functions/api/auth/staff.ts
// Szakember és Admin bejelentkezés (Réka, Csilla, Vivi + bővíthető csapat)

import { getStaffSession, jsonResponse } from '../../lib/auth';
import {
  STAFF_COOKIE_NAME,
  buildSessionCookie,
  clearSessionCookie,
  createSessionToken,
  verifyPin,
} from '../../lib/crypto';
import { runDatabaseSetup } from '../../lib/dbSetup';
import type { Env } from '../../lib/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  // Biztosítjuk, hogy a staff tábla létezzen első látogatáskor is
  let staffList: any[] = [];
  try {
    const rows = await env.DB.prepare(
      'SELECT id, name, role, title, color FROM staff WHERE active = 1 ORDER BY sort_order ASC'
    ).all();
    staffList = rows.results || [];
  } catch {
    await runDatabaseSetup(env.DB);
    const rows = await env.DB.prepare(
      'SELECT id, name, role, title, color FROM staff WHERE active = 1 ORDER BY sort_order ASC'
    ).all();
    staffList = rows.results || [];
  }

  const sess = await getStaffSession(request, env);
  return jsonResponse({
    authenticated: Boolean(sess),
    session: sess,
    staffList,
  });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const isSecure = request.url.startsWith('https://');

  try {
    const body: any = await request.json();
    const { action, staffId, pin } = body;

    if (action === 'logout') {
      return jsonResponse(
        { success: true },
        200,
        { 'Set-Cookie': clearSessionCookie(STAFF_COOKIE_NAME) }
      );
    }

    if (!pin || typeof pin !== 'string') {
      return jsonResponse({ error: 'Kérlek add meg a PIN kódodat!' }, 400);
    }

    const targetId = staffId || 'reka';

    // Staff tábla biztosítása ha még üres
    let member = await env.DB.prepare('SELECT * FROM staff WHERE id = ? AND active = 1').bind(targetId).first<any>();
    if (!member) {
      await runDatabaseSetup(env.DB);
      member = await env.DB.prepare('SELECT * FROM staff WHERE id = ? AND active = 1').bind(targetId).first<any>();
    }

    if (!member) {
      return jsonResponse({ error: 'Ismeretlen vagy inaktív munkatárs.' }, 404);
    }

    // Réka esetében az ADMIN_PIN környezeti változót is elfogadjuk ha át lett állítva
    const isEnvAdminMatch = targetId === 'reka' && env.ADMIN_PIN && pin.trim() === env.ADMIN_PIN;
    const isHashMatch = await verifyPin(pin, member.pin_hash);

    if (!isEnvAdminMatch && !isHashMatch) {
      return jsonResponse({ error: 'Hibás belépési PIN kód!' }, 401);
    }

    const token = await createSessionToken(
      {
        kind: 'staff',
        staffId: member.id,
        name: member.name,
        role: member.role === 'admin' ? 'admin' : 'staff',
        exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      },
      env
    );

    return jsonResponse(
      {
        success: true,
        staff: {
          staffId: member.id,
          name: member.name,
          role: member.role,
          title: member.title,
          color: member.color,
        },
      },
      200,
      { 'Set-Cookie': buildSessionCookie(STAFF_COOKIE_NAME, token, 60 * 60 * 24 * 7, isSecure) }
    );
  } catch (e: any) {
    return jsonResponse({ error: 'Belépési hiba', details: e.message }, 500);
  }
};
