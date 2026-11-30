// functions/api/admin/demo-seed.ts
// Reális magyar bemutató (demo) adatok betöltése & törlése a dev admin felülethez
// Production környezetben tiltva!

import { jsonResponse, requireStaff } from '../../lib/auth';
import { hashPin } from '../../lib/crypto';
import { runDatabaseSetup } from '../../lib/dbSetup';
import { EmailTemplates } from '../../lib/email';
import { addDaysISO, formatDateISO, getCurrentDate, getDayOfWeekFromISO } from '../../lib/time';
import { LOYALTY_CONFIG } from '../../../src/shared/loyaltyConfig';
import type { Env } from '../../lib/types';

function nextWeekdayISO(startIso: string, allowedDows: number[], skipCount = 0): string {
  let found = 0;
  for (let i = 1; i <= 45; i++) {
    const dt = addDaysISO(startIso, i);
    if (allowedDows.includes(getDayOfWeekFromISO(dt))) {
      if (found === skipCount) return dt;
      found++;
    }
  }
  return addDaysISO(startIso, 2);
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (env.APP_ENV === 'production') {
    return jsonResponse({ error: 'Demo szimuláció éles (production) környezetben nem engedélyezett!' }, 403);
  }

  const auth = await requireStaff(request, env, 'admin');
  if ('errorResponse' in auth) return auth.errorResponse;

  const body: any = await request.json().catch(() => ({}));
  const action = body.action || 'seed';

  if (action === 'clear') {
    await env.DB.prepare("DELETE FROM email_logs WHERE user_id LIKE 'demo_%' OR booking_id LIKE 'demo_%' OR dedup_key LIKE 'demo_%'").run();
    await env.DB.prepare("DELETE FROM booking_items WHERE booking_id LIKE 'demo_%'").run();
    await env.DB.prepare("DELETE FROM bookings WHERE id LIKE 'demo_%'").run();
    await env.DB.prepare("DELETE FROM points_log WHERE user_id LIKE 'demo_%'").run();
    await env.DB.prepare("DELETE FROM users WHERE id LIKE 'demo_%'").run();

    return jsonResponse({ success: true, message: 'Minden demo szimulációs adat sikeresen törölve lett!' });
  }

  // Biztosítsuk az alap sémát
  const now = await getCurrentDate(env.DB, env);
  const todayIso = formatDateISO(now);
  await runDatabaseSetup(env.DB, now);

  // Előző demo adatok tisztítása a friss, tiszta újratöltéshez
  await env.DB.prepare("DELETE FROM email_logs WHERE user_id LIKE 'demo_%' OR booking_id LIKE 'demo_%' OR dedup_key LIKE 'demo_%'").run();
  await env.DB.prepare("DELETE FROM booking_items WHERE booking_id LIKE 'demo_%'").run();
  await env.DB.prepare("DELETE FROM bookings WHERE id LIKE 'demo_%'").run();
  await env.DB.prepare("DELETE FROM points_log WHERE user_id LIKE 'demo_%'").run();
  await env.DB.prepare("DELETE FROM users WHERE id LIKE 'demo_%'").run();

  // 1. Demo Klubtagok mind a 4 szinten (Alap, Ezüst, Arany, Platina)
  const demoUsers = [
    {
      id: 'demo_user_hanna',
      name: 'Szabó Hanna',
      phone: '+36301001001',
      email: 'hanna.szabo@pelda-vendeg.hu',
      birthDate: '1997-04-12',
      pts: 875,
      spent: 17500,
      tier: 'alap',
      pin: '1234',
      qr: 'szasz_demo_hanna_01',
    },
    {
      id: 'demo_user_eszter',
      name: 'Kovács Eszter',
      phone: '+36302002002',
      email: 'eszter.kovacs@pelda-vendeg.hu',
      birthDate: '1991-09-23',
      pts: 3450,
      spent: 78000,
      tier: 'ezust',
      pin: '1234',
      qr: 'szasz_demo_eszter_02',
    },
    {
      id: 'demo_user_bogi',
      name: 'Nagy Boglárka',
      phone: '+36303003003',
      email: 'bogi.nagy@pelda-vendeg.hu',
      birthDate: '1988-12-05',
      pts: 12400,
      spent: 185000,
      tier: 'arany',
      pin: '1234',
      qr: 'szasz_demo_bogi_03',
    },
    {
      id: 'demo_user_viki',
      name: 'Tóth Viktória',
      phone: '+36304004004',
      email: 'viki.toth@pelda-vendeg.hu',
      birthDate: '1985-07-19',
      pts: 54200,
      spent: 342000,
      tier: 'platina',
      pin: '1234',
      qr: 'szasz_demo_viki_04',
    },
  ];

  for (const u of demoUsers) {
    const pHash = await hashPin(u.pin, u.id);
    await env.DB.prepare(
      `INSERT INTO users (id, name, email, phone, pin, pin_hash, birth_date, points_balance, total_spent, tier, last_eligible_visit_at, terms_accepted_at, qr_token, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(u.id, u.name, u.email, u.phone, u.pin, pHash, u.birthDate, u.pts, u.spent, u.tier, todayIso, now.toISOString(), u.qr, todayIso, todayIso)
      .run();
  }

  // Pontnaplók
  await env.DB.prepare(
    `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_id, service_name, note, created_at) VALUES
     ('demo_user_hanna', 'Sikó Réka', 'EARN', 875, 17500, 0, 875, 'alap', 'alap', 'mesotica-hyaluron', 'Mesotica Hyaluron 3D kezelés', 'Kezelés jóváírás (17 500 Ft)', ?),
     ('demo_user_eszter', 'Sikó Réka', 'EARN', 995, 19900, 1955, 2950, 'alap', 'ezust', 'szazszorszep-ritual', 'Százszorszép Rituálé', 'Kezelés jóváírás (19 900 Ft)', ?),
     ('demo_user_eszter', 'Rendszer', 'TIER_BONUS', 500, 0, 2950, 3450, 'alap', 'ezust', NULL, NULL, 'Szintlépési ajándékpont (Ezüst szint)', ?),
     ('demo_user_bogi', 'Sikó Réka', 'EARN', 1400, 28000, 11000, 12400, 'arany', 'arany', 'thesera-lifting', 'Thesera Fájdalommentes Arclifting', 'Kezelés jóváírás (28 000 Ft)', ?),
     ('demo_user_viki', 'Sikó Réka', 'BIRTHDAY_BONUS', 1500, 0, 52700, 54200, 'platina', 'platina', NULL, NULL, 'Születésnapi ajándékpont (Platina)', ?)`
  )
    .bind(todayIso, todayIso, todayIso, todayIso, todayIso)
    .run();

  // 2. Demo Foglalások (Réka, Vivi, Dr. Csilla)
  const day1 = nextWeekdayISO(todayIso, [1, 2, 3, 4, 5], 0);
  const day2 = nextWeekdayISO(todayIso, [1, 2, 3, 4, 5], 1);
  const nextSat = nextWeekdayISO(todayIso, [6], 0);
  const nextSun = nextWeekdayISO(todayIso, [0], 0);

  const demoBookings = [
    {
      id: 'demo_bk_reka_1',
      userId: 'demo_user_bogi',
      staffId: 'reka',
      name: 'Nagy Boglárka',
      phone: '+36303003003',
      email: 'bogi.nagy@pelda-vendeg.hu',
      date: day1,
      start: '10:00',
      end: '11:45',
      dur: 105,
      price: 21900,
      status: 'confirmed',
      items: [
        { sid: 'szazszorszep-ritual', name: 'Százszorszép Rituálé', dur: 90, price: 19900, elig: 1, red: 1, excl: null },
        { sid: 'bajusz-gyanta', name: 'Bajusz gyanta', dur: 15, price: 2000, elig: 1, red: 1, excl: null },
      ],
    },
    {
      id: 'demo_bk_vivi_1',
      userId: 'demo_user_eszter',
      staffId: 'vivi',
      name: 'Kovács Eszter',
      phone: '+36302002002',
      email: 'eszter.kovacs@pelda-vendeg.hu',
      date: day1,
      start: '13:00',
      end: '14:45',
      dur: 105,
      price: 18000,
      status: 'confirmed',
      items: [
        { sid: 'szempilla-lifting', name: 'Szempilla Lifting & Tartós Festés', dur: 60, price: 9500, elig: 1, red: 1, excl: null },
        { sid: 'szemoldok-laminalas', name: 'Szemöldök Laminálás & Formázás', dur: 45, price: 8500, elig: 1, red: 1, excl: null },
      ],
    },
    {
      id: 'demo_bk_reka_ems',
      userId: 'demo_user_viki',
      staffId: 'reka',
      name: 'Tóth Viktória',
      phone: '+36304004004',
      email: 'viki.toth@pelda-vendeg.hu',
      date: day2,
      start: '11:00',
      end: '11:45',
      dur: 45,
      price: 15000,
      status: 'confirmed',
      items: [
        { sid: 'ems-alakformalas', name: 'EMS Alakformáló Kezelés', dur: 45, price: 15000, elig: 1, red: 1, excl: 'ems_massage' },
      ],
    },
    {
      id: 'demo_bk_csilla_est',
      userId: 'demo_user_hanna',
      staffId: 'csilla',
      name: 'Szabó Hanna',
      phone: '+36301001001',
      email: 'hanna.szabo@pelda-vendeg.hu',
      date: nextSat,
      start: '10:00',
      end: '10:45',
      dur: 45,
      price: 35000,
      status: 'confirmed',
      items: [
        { sid: 'esztetika-konzultacio', name: 'Esztétikai Kezelés & Bőrbooster', dur: 45, price: 35000, elig: 0, red: 0, excl: null },
      ],
    },
    {
      id: 'demo_bk_reka_laser',
      userId: 'demo_user_bogi',
      staffId: 'reka',
      name: 'Nagy Boglárka',
      phone: '+36303003003',
      email: 'bogi.nagy@pelda-vendeg.hu',
      date: nextSun,
      start: '09:30',
      end: '10:30',
      dur: 60,
      price: 35000,
      status: 'confirmed',
      items: [
        { sid: 'dioda-teljes-lab', name: 'Elysion Pro Dióda Lézer – Teljes láb', dur: 60, price: 35000, elig: 0, red: 0, excl: null },
      ],
    },
  ];

  for (const b of demoBookings) {
    await env.DB.prepare(
      `INSERT INTO bookings (id, user_id, staff_id, guest_name, guest_phone, guest_email, booking_date, start_time, end_time, total_duration_min, total_price, status, terms_accepted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(b.id, b.userId, b.staffId, b.name, b.phone, b.email, b.date, b.start, b.end, b.dur, b.price, b.status, now.toISOString(), todayIso, todayIso)
      .run();

    for (const it of b.items) {
      await env.DB.prepare(
        `INSERT INTO booking_items (booking_id, service_id, service_name, duration_min, price, points_eligible, points_redeemable, exclusive_group)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(b.id, it.sid, it.name, it.dur, it.price, it.elig, it.red, it.excl)
        .run();
    }
  }

  // 3. Reális sablon E-mail napló bejegyzések (megtekinthetőek az Adminban!)
  const wTpl = EmailTemplates.loyaltyWelcome('Szabó Hanna');
  const pTpl = EmailTemplates.loyaltyPointsAdded('Kovács Eszter', 995, 3450, 'Százszorszép Rituálé', 'ezust', 72000, 'Arany szint');
  const tTpl = EmailTemplates.loyaltyTierUp('Kovács Eszter', 'ezust', 500, 3450, 72000, 'Arany szint');
  const bdayTpl = EmailTemplates.loyaltyBirthday('Tóth Viktória', 'platina', 1500, 54200);
  const bkConfTpl = EmailTemplates.bookingEmail('confirmation', {
    guestName: 'Nagy Boglárka',
    staffName: 'Sikó Réka',
    bookingDate: day1,
    startTime: '10:00',
    endTime: '11:45',
    servicesList: ['Százszorszép Rituálé (90 perc – 19 900 Ft)', 'Bajusz gyanta (15 perc – 2 000 Ft)'],
    totalPrice: 21900,
    googleReviewUrl: LOYALTY_CONFIG.googleReviewUrl,
  });
  const bk2wTpl = EmailTemplates.bookingEmail('2w', {
    guestName: 'Tóth Viktória',
    staffName: 'Sikó Réka',
    bookingDate: day2,
    startTime: '11:00',
    endTime: '11:45',
    servicesList: ['EMS Alakformáló Kezelés (45 perc – 15 000 Ft)'],
    totalPrice: 15000,
    googleReviewUrl: LOYALTY_CONFIG.googleReviewUrl,
  });

  const sampleEmails = [
    { to: 'hanna.szabo@pelda-vendeg.hu', uid: 'demo_user_hanna', bid: null, type: 'loyalty_welcome', tpl: wTpl, dk: 'demo_em_1' },
    { to: 'eszter.kovacs@pelda-vendeg.hu', uid: 'demo_user_eszter', bid: null, type: 'loyalty_points_added', tpl: pTpl, dk: 'demo_em_2' },
    { to: 'eszter.kovacs@pelda-vendeg.hu', uid: 'demo_user_eszter', bid: null, type: 'loyalty_tier_up', tpl: tTpl, dk: 'demo_em_3' },
    { to: 'viki.toth@pelda-vendeg.hu', uid: 'demo_user_viki', bid: null, type: 'loyalty_birthday', tpl: bdayTpl, dk: 'demo_em_4' },
    { to: 'bogi.nagy@pelda-vendeg.hu', uid: 'demo_user_bogi', bid: 'demo_bk_reka_1', type: 'booking_confirmation', tpl: bkConfTpl, dk: 'demo_em_5' },
    { to: 'viki.toth@pelda-vendeg.hu', uid: 'demo_user_viki', bid: 'demo_bk_reka_ems', type: 'booking_reminder_2w', tpl: bk2wTpl, dk: 'demo_em_6' },
  ];

  for (const em of sampleEmails) {
    await env.DB.prepare(
      `INSERT INTO email_logs (recipient_email, user_id, booking_id, email_type, subject, html_body, status, dedup_key)
       VALUES (?, ?, ?, ?, ?, ?, 'sandbox_logged', ?)`
    )
      .bind(em.to, em.uid, em.bid, em.type, em.tpl.subject, em.tpl.html, em.dk)
      .run();
  }

  return jsonResponse({
    success: true,
    message: '4 demo klubtag (Alap–Platina), 5 foglalás (Réka, Vivi, Csilla) és 6 megtekinthető e-mail sablon sikeresen betöltve!',
  });
};
