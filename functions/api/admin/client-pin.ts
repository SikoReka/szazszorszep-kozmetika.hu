// functions/api/admin/client-pin.ts
// Réka/Szakember megtekintheti vagy visszaállíthatja a vendég PIN kódját (frissítve pin_hash-sel is)

import { jsonResponse, requireStaff } from '../../lib/auth';
import { hashPin } from '../../lib/crypto';
import type { Env } from '../../lib/types';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const auth = await requireStaff(request, env);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body: { user_id?: string; phone?: string; new_pin?: string } = await request.json();
    const { user_id, phone, new_pin } = body;

    let user: any = null;
    if (user_id) {
      user = await env.DB.prepare('SELECT id, name, phone, pin FROM users WHERE id = ?').bind(user_id).first();
    } else if (phone) {
      const cleanPhone = phone.replace(/[^\d+]/g, '');
      user = await env.DB.prepare('SELECT id, name, phone, pin FROM users WHERE phone = ? OR REPLACE(phone, " ", "") = ?').bind(cleanPhone, cleanPhone).first();
    }

    if (!user) {
      return jsonResponse({ error: 'A vendég nem található!' }, 404);
    }

    if (new_pin && /^\d{4,6}$/.test(new_pin.trim())) {
      const cleanNewPin = new_pin.trim();
      const newHash = await hashPin(cleanNewPin, user.id);
      await env.DB.prepare('UPDATE users SET pin = ?, pin_hash = ? WHERE id = ?')
        .bind(cleanNewPin, newHash, user.id)
        .run();
      return jsonResponse({
        success: true,
        message: `${user.name} új PIN kódja sikeresen beállítva: ${cleanNewPin}`,
        pin: cleanNewPin,
      });
    }

    return jsonResponse({
      success: true,
      name: user.name,
      phone: user.phone,
      current_pin: user.pin || 'Még nincs beállítva',
    });
  } catch (error: any) {
    return jsonResponse({ error: 'Hiba a PIN kezelésekor', details: error.message }, 500);
  }
};
