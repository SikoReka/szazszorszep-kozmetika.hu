// functions/api/admin/schedule.ts
// Réka Főadmin (minden funkció módosítható: csapat, kezelések, szabadságok, ünnepnapok, külön napok)
// Csilla / Vivi Staff (CSAK a saját heti beosztását láthatja/módosíthatja)

import { jsonResponse, requireStaff } from '../../lib/auth';
import { hashPin } from '../../lib/crypto';
import type { Env } from '../../lib/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const auth = await requireStaff(request, env);
  if ('errorResponse' in auth) return auth.errorResponse;

  const isAdmin = auth.session.role === 'admin';

  const [staffRes, svcRes, pairRes, schedRes, ovRes, settingRows] = await Promise.all([
    isAdmin
      ? env.DB.prepare('SELECT id, name, role, title, color, active, sort_order FROM staff ORDER BY sort_order ASC').all()
      : env.DB.prepare('SELECT id, name, role, title, color, active, sort_order FROM staff WHERE id = ?').bind(auth.session.staffId).all(),
    env.DB.prepare('SELECT * FROM services WHERE active = 1 ORDER BY sort_order ASC').all(),
    env.DB.prepare('SELECT staff_id, service_id FROM staff_services').all(),
    isAdmin
      ? env.DB.prepare('SELECT * FROM staff_weekly_schedules ORDER BY staff_id, day_of_week').all()
      : env.DB.prepare('SELECT * FROM staff_weekly_schedules WHERE staff_id = ? ORDER BY day_of_week').bind(auth.session.staffId).all(),
    env.DB.prepare('SELECT * FROM calendar_overrides ORDER BY override_date ASC').all(),
    isAdmin
      ? env.DB.prepare("SELECT key, value FROM app_settings WHERE key IN ('staff_notify_emails', 'same_day_min_lead_minutes')").all()
      : Promise.resolve({ results: [] }),
  ]);

  const sMap: Record<string, string> = {};
  for (const r of (settingRows.results || []) as any[]) {
    sMap[r.key] = r.value;
  }

  return jsonResponse({
    success: true,
    role: auth.session.role,
    staffId: auth.session.staffId,
    staff: staffRes.results || [],
    services: svcRes.results || [],
    staffServices: pairRes.results || [],
    weeklySchedules: schedRes.results || [],
    overrides: ovRes.results || [],
    bookingSettings: {
      staffNotifyEmails: sMap.staff_notify_emails || '',
      sameDayLeadMinutes: sMap.same_day_min_lead_minutes !== undefined ? Number(sMap.same_day_min_lead_minutes) : 120,
    },
  });
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const auth = await requireStaff(request, env);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body: any = await request.json();
    const { action } = body;

    // 1. Heti munkarend mentése (Admin bárkiét, Staff CSAK a sajátját!)
    if (action === 'save_weekly_schedule') {
      const targetStaffId = body.staffId || auth.session.staffId;
      if (auth.session.role !== 'admin' && targetStaffId !== auth.session.staffId) {
        return jsonResponse({ error: 'Csak a saját munkaidő-beosztásodat módosíthatod!' }, 403);
      }

      const days: Array<{ day_of_week: number; start_time: string; end_time: string; active: boolean | number }> =
        body.days || [];

      for (const d of days) {
        await env.DB.prepare(
          `INSERT INTO staff_weekly_schedules (staff_id, day_of_week, start_time, end_time, active)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(staff_id, day_of_week) DO UPDATE SET start_time = excluded.start_time, end_time = excluded.end_time, active = excluded.active`
        )
          .bind(targetStaffId, Number(d.day_of_week), d.start_time, d.end_time, d.active ? 1 : 0)
          .run();
      }

      return jsonResponse({ success: true, message: 'Munkarend elmentve!' });
    }

    // Az alábbi műveletek KIZÁRÓLAG Főadmin (Réka) jogosultsággal érhetők el!
    if (auth.session.role !== 'admin') {
      return jsonResponse({ error: 'Ehhez a beállításhoz Főadmin (Réka) jogosultság szükséges!' }, 403);
    }

    // 2. Ünnepnap (zöld), Szabadság (piros), Kiemelt nap (arany) hozzáadása
    if (action === 'add_override') {
      const { overrideDate, type, staffId, serviceCategory, startTime, endTime, title } = body;
      if (!overrideDate || !type || !title) {
        return jsonResponse({ error: 'Hiányzó dátum, típus vagy megnevezés!' }, 400);
      }

      const color = type === 'holiday' ? 'green' : type === 'vacation' ? 'red' : 'gold';
      await env.DB.prepare(
        `INSERT INTO calendar_overrides (override_date, type, staff_id, service_category, start_time, end_time, title, color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          overrideDate,
          type,
          staffId || null,
          serviceCategory || null,
          startTime || null,
          endTime || null,
          title.trim(),
          color
        )
        .run();

      return jsonResponse({ success: true, message: 'Naptár bejegyzés hozzáadva!' }, 201);
    }

    if (action === 'delete_override') {
      if (!body.overrideId) return jsonResponse({ error: 'Hiányzó azonosító!' }, 400);
      await env.DB.prepare('DELETE FROM calendar_overrides WHERE id = ?').bind(Number(body.overrideId)).run();
      return jsonResponse({ success: true, message: 'Naptár bejegyzés törölve.' });
    }

    // 3. Új csapattag hozzáadása / módosítása (Könnyedén bővíthető csapat)
    if (action === 'upsert_staff') {
      const { id, name, title, color, pin, role, active } = body;
      if (!name || String(name).trim().length < 2) {
        return jsonResponse({ error: 'Add meg a szakember nevét!' }, 400);
      }
      const staffId =
        id ||
        String(name)
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, '_')
          .slice(0, 20) +
          '_' +
          Date.now().toString(36).slice(-3);

      const existing = await env.DB.prepare('SELECT * FROM staff WHERE id = ?').bind(staffId).first<any>();
      if (existing) {
        let pinHash = existing.pin_hash;
        if (pin && /^\d{4,6}$/.test(String(pin))) {
          pinHash = await hashPin(String(pin), `staff_${staffId}`);
        }
        await env.DB.prepare('UPDATE staff SET name = ?, title = ?, color = ?, role = ?, active = ?, pin_hash = ? WHERE id = ?')
          .bind(name.trim(), title || existing.title, color || existing.color, role || existing.role, active === false ? 0 : 1, pinHash, staffId)
          .run();
        return jsonResponse({ success: true, message: `${name} adatai frissítve!`, staffId });
      } else {
        const cleanPin = pin && /^\d{4,6}$/.test(String(pin)) ? String(pin) : '1234';
        const pinHash = await hashPin(cleanPin, `staff_${staffId}`);
        await env.DB.prepare(
          'INSERT INTO staff (id, name, role, title, color, pin_hash, active, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1, 10)'
        )
          .bind(staffId, name.trim(), role === 'admin' ? 'admin' : 'staff', title || 'Szakember', color || '#b89650', pinHash)
          .run();

        // Alap Hétfő-Péntek munkarend az új tagnak
        for (let dow = 1; dow <= 5; dow++) {
          await env.DB.prepare(
            'INSERT OR IGNORE INTO staff_weekly_schedules (staff_id, day_of_week, start_time, end_time, active) VALUES (?, ?, ?, ?, 1)'
          )
            .bind(staffId, dow, '09:00', '17:00')
            .run();
        }
        return jsonResponse({ success: true, message: `${name} felvéve a csapatba! (Kezdő PIN: ${cleanPin})`, staffId }, 201);
      }
    }

    // 4. Szolgáltatás szerkesztése / létrehozása + Szakember hozzárendelés
    if (action === 'upsert_service') {
      const {
        id,
        name,
        category,
        durationMin,
        price,
        pointsEligible,
        pointsRedeemable,
        exclusiveGroup,
        scheduleMode,
        description,
        active,
        assignedStaffIds,
      } = body;

      if (!name || !durationMin || !price) {
        return jsonResponse({ error: 'Hiányzó szolgáltatás adatok (név, időtartam, ár)!' }, 400);
      }

      const serviceId =
        id ||
        String(name)
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, '-')
          .replace(/-+/g, '-')
          .slice(0, 32);

      await env.DB.prepare(
        `INSERT INTO services (id, name, category, duration_min, price, points_eligible, points_redeemable, exclusive_group, schedule_mode, description, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           category = excluded.category,
           duration_min = excluded.duration_min,
           price = excluded.price,
           points_eligible = excluded.points_eligible,
           points_redeemable = excluded.points_redeemable,
           exclusive_group = excluded.exclusive_group,
           schedule_mode = excluded.schedule_mode,
           description = excluded.description,
           active = excluded.active`
      )
        .bind(
          serviceId,
          String(name).trim(),
          category || 'kozmetika',
          Number(durationMin),
          Number(price),
          pointsEligible === false || pointsEligible === 0 ? 0 : 1,
          pointsRedeemable === false || pointsRedeemable === 0 ? 0 : 1,
          exclusiveGroup || null,
          scheduleMode === 'specific_dates' ? 'specific_dates' : 'regular',
          description || '',
          active === false || active === 0 ? 0 : 1
        )
        .run();

      if (Array.isArray(assignedStaffIds)) {
        await env.DB.prepare('DELETE FROM staff_services WHERE service_id = ?').bind(serviceId).run();
        for (const sid of assignedStaffIds) {
          await env.DB.prepare('INSERT OR IGNORE INTO staff_services (staff_id, service_id) VALUES (?, ?)')
            .bind(sid, serviceId)
            .run();
        }
      }

      return jsonResponse({ success: true, message: `${name} mentve!`, serviceId });
    }

    // 5. Foglalási szabályok & szalon értesítési e-mail mentése
    if (action === 'save_booking_settings') {
      const notifyRaw = String(body.staffNotifyEmails || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      for (const em of notifyRaw) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
          return jsonResponse({ error: `Érvénytelen értesítő e-mail cím: ${em}` }, 400);
        }
      }
      const leadMin = Math.max(0, Math.min(720, Math.round(Number(body.sameDayLeadMinutes ?? 120))));
      await env.DB.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('staff_notify_emails', ?)")
        .bind(notifyRaw.join(', '))
        .run();
      await env.DB.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('same_day_min_lead_minutes', ?)")
        .bind(String(leadMin))
        .run();
      return jsonResponse({ success: true, message: 'Foglalási értesítő és aznapi szabályok elmentve!' });
    }

    return jsonResponse({ error: 'Ismeretlen ütemezési művelet.' }, 400);
  } catch (e: any) {
    return jsonResponse({ error: 'Hiba a beállítás mentésekor', details: e.message }, 500);
  }
};
