// functions/api/admin/demo-seed.ts
// Reális bemutató adatok az új Százszorszép Hűségprogramhoz (100 Ft = 1 pt, 1 pt = 5 Ft, 3 szint, point_lots, FIFO)

import { jsonResponse, requireStaff } from '../../lib/auth';
import { hashPin } from '../../lib/crypto';
import { runDatabaseSetup } from '../../lib/dbSetup';
import { EmailTemplates } from '../../lib/email';
import { addDaysISO, addMonthsISO, formatDateISO, getCurrentDate, getDayOfWeekFromISO } from '../../lib/time';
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
    await env.DB.prepare("DELETE FROM point_lots WHERE user_id LIKE 'demo_%'").run();
    await env.DB.prepare("DELETE FROM points_log WHERE user_id LIKE 'demo_%'").run();
    await env.DB.prepare("DELETE FROM users WHERE id LIKE 'demo_%'").run();
    return jsonResponse({ success: true, message: 'Minden demo szimulációs adat sikeresen törölve lett!' });
  }

  const now = await getCurrentDate(env.DB, env);
  const todayIso = formatDateISO(now);
  await runDatabaseSetup(env.DB, now);

  await env.DB.prepare("DELETE FROM email_logs WHERE user_id LIKE 'demo_%' OR booking_id LIKE 'demo_%' OR dedup_key LIKE 'demo_%'").run();
  await env.DB.prepare("DELETE FROM booking_items WHERE booking_id LIKE 'demo_%'").run();
  await env.DB.prepare("DELETE FROM bookings WHERE id LIKE 'demo_%'").run();
  await env.DB.prepare("DELETE FROM point_lots WHERE user_id LIKE 'demo_%'").run();
  await env.DB.prepare("DELETE FROM points_log WHERE user_id LIKE 'demo_%'").run();
  await env.DB.prepare("DELETE FROM users WHERE id LIKE 'demo_%'").run();

  const exp24 = addMonthsISO(todayIso, 24);
  const expBday = addDaysISO(todayIso, 60);

  // 3 szintű Demo Klubtagok: Alap (0-1999), Arany (2000-4999), Prémium (5000+)
  const demoUsers = [
    {
      id: 'demo_user_hanna',
      name: 'Szabó Hanna',
      phone: '+36301001001',
      email: 'hanna.szabo@pelda-vendeg.hu',
      birthDate: '1997-04-12',
      pts: 175, // 17 500 Ft kezelés -> 175 pt (875 Ft kedv.)
      spent: 17500,
      lifetime: 175,
      tier: 'alap',
      mkt: 1,
      qr: 'szasz_demo_hanna_01',
      unsub: 'unsub_demo_hanna',
    },
    {
      id: 'demo_user_eszter',
      name: 'Kovács Eszter',
      phone: '+36302002002',
      email: 'eszter.kovacs@pelda-vendeg.hu',
      birthDate: '1991-09-23',
      pts: 1850, // Már csak 150 pont hiányzik az Arany szinthez (2000)!
      spent: 185000,
      lifetime: 1850,
      tier: 'alap',
      mkt: 1,
      qr: 'szasz_demo_eszter_02',
      unsub: 'unsub_demo_eszter',
    },
    {
      id: 'demo_user_bogi',
      name: 'Nagy Boglárka',
      phone: '+36303003003',
      email: 'bogi.nagy@pelda-vendeg.hu',
      birthDate: '1988-12-05',
      pts: 2450, // 1950 kezelési + 500 szülinapi pont (= 12 250 Ft kedvezmény)
      spent: 245000,
      lifetime: 2450,
      tier: 'arany',
      mkt: 1,
      qr: 'szasz_demo_bogi_03',
      unsub: 'unsub_demo_bogi',
    },
    {
      id: 'demo_user_viki',
      name: 'Tóth Viktória',
      phone: '+36304004004',
      email: 'viki.toth@pelda-vendeg.hu',
      birthDate: '1985-07-19',
      pts: 3200, // Prémium VIP (5 400 össz. pontból már váltott be korábban)
      spent: 540000,
      lifetime: 5400,
      tier: 'premium',
      mkt: 1,
      qr: 'szasz_demo_viki_04',
      unsub: 'unsub_demo_viki',
    },
  ];

  for (const u of demoUsers) {
    const pHash = await hashPin('1234', u.id);
    await env.DB.prepare(
      `INSERT INTO users (id, name, email, phone, pin, pin_hash, birth_date, points_balance, total_spent, lifetime_earned_points, tier, marketing_opt_in, unsubscribe_token, last_eligible_visit_at, terms_accepted_at, qr_token, created_at, updated_at)
       VALUES (?, ?, ?, ?, '1234', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(u.id, u.name, u.email, u.phone, pHash, u.birthDate, u.pts, u.spent, u.lifetime, u.tier, u.mkt, u.unsub, todayIso, now.toISOString(), u.qr, todayIso, todayIso)
      .run();
  }

  // FIFO Pont-tételek (point_lots)
  await env.DB.prepare(
    `INSERT INTO point_lots (user_id, source_type, initial_points, remaining_points, earned_at, expires_at, service_name) VALUES
     ('demo_user_hanna', 'TREATMENT', 175, 175, ?, ?, 'Mesotica Hyaluron 3D kezelés'),
     ('demo_user_eszter', 'TREATMENT', 1850, 1850, ?, ?, 'Korábbi kozmetikai kezelések'),
     ('demo_user_bogi', 'BIRTHDAY', 500, 500, ?, ?, 'Születésnapi ajándékpont (60 nap)'),
     ('demo_user_bogi', 'TREATMENT', 1950, 1950, ?, ?, 'Thesera Fájdalommentes Arclifting'),
     ('demo_user_viki', 'TREATMENT', 3200, 3200, ?, ?, 'Prémium VIP kezelésgyűjtemény')`
  )
    .bind(todayIso, exp24, todayIso, exp24, todayIso, expBday, todayIso, exp24, todayIso, exp24)
    .run();

  await env.DB.prepare(
    `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_name, note, created_at) VALUES
     ('demo_user_hanna', 'Sikó Réka', 'EARN', 175, 17500, 0, 175, 'alap', 'alap', 'Mesotica Hyaluron 3D kezelés', '17 500 Ft kifizetés (100 Ft = 1 pt)', ?),
     ('demo_user_bogi', 'Sikó Réka', 'BIRTHDAY_BONUS', 500, 0, 1950, 2450, 'arany', 'arany', 'Születésnapi bónusz', 'Születésnap hónapja +500 pt (60 napig érvényes)', ?),
     ('demo_user_viki', 'Sikó Réka', 'EARN', 280, 28000, 2920, 3200, 'premium', 'premium', 'Thesera Fájdalommentes Arclifting', '28 000 Ft kifizetés', ?)`
  )
    .bind(todayIso, todayIso, todayIso)
    .run();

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
      items: [
        { sid: 'dioda-teljes-lab', name: 'Elysion Pro Dióda Lézer – Teljes láb', dur: 60, price: 35000, elig: 0, red: 0, excl: null },
      ],
    },
  ];

  for (const b of demoBookings) {
    await env.DB.prepare(
      `INSERT INTO bookings (id, user_id, staff_id, guest_name, guest_phone, guest_email, booking_date, start_time, end_time, total_duration_min, total_price, status, terms_accepted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`
    )
      .bind(b.id, b.userId, b.staffId, b.name, b.phone, b.email, b.date, b.start, b.end, b.dur, b.price, now.toISOString(), todayIso, todayIso)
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

  const wTpl = EmailTemplates.loyaltyWelcome('Szabó Hanna');
  const nearTpl = EmailTemplates.loyaltyNearTier('Kovács Eszter', 150, 'Arany Százszorszép – Törzsvendég', 'https://szazszorszep-kozmetika.hu/api/auth/unsubscribe?token=unsub_demo_eszter');
  const tTpl = EmailTemplates.loyaltyTierUp('Nagy Boglárka', 'arany');
  const bdayTpl = EmailTemplates.loyaltyBirthday('Nagy Boglárka', 2450, expBday);
  const redTpl = EmailTemplates.loyaltyRedeemConfirmation('Tóth Viktória', 1000, 5000, 3200, 'Thesera Fájdalommentes Arclifting');
  const expTpl = EmailTemplates.loyaltyExpiry30d('Tóth Viktória', 500, addDaysISO(todayIso, 28));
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

  const sampleEmails = [
    { to: 'hanna.szabo@pelda-vendeg.hu', uid: 'demo_user_hanna', bid: null, type: 'loyalty_welcome', tpl: wTpl, mkt: 0, dk: 'demo_em_1' },
    { to: 'eszter.kovacs@pelda-vendeg.hu', uid: 'demo_user_eszter', bid: null, type: 'loyalty_near_tier', tpl: nearTpl, mkt: 1, dk: 'demo_em_2' },
    { to: 'bogi.nagy@pelda-vendeg.hu', uid: 'demo_user_bogi', bid: null, type: 'loyalty_tier_up', tpl: tTpl, mkt: 0, dk: 'demo_em_3' },
    { to: 'bogi.nagy@pelda-vendeg.hu', uid: 'demo_user_bogi', bid: null, type: 'loyalty_birthday', tpl: bdayTpl, mkt: 0, dk: 'demo_em_4' },
    { to: 'viki.toth@pelda-vendeg.hu', uid: 'demo_user_viki', bid: null, type: 'loyalty_redeem', tpl: redTpl, mkt: 0, dk: 'demo_em_5' },
    { to: 'viki.toth@pelda-vendeg.hu', uid: 'demo_user_viki', bid: null, type: 'loyalty_expiry_30d', tpl: expTpl, mkt: 0, dk: 'demo_em_6' },
    { to: 'bogi.nagy@pelda-vendeg.hu', uid: 'demo_user_bogi', bid: 'demo_bk_reka_1', type: 'booking_confirmation', tpl: bkConfTpl, mkt: 0, dk: 'demo_em_7' },
  ];

  const monthKey = todayIso.slice(0, 7);
  for (const em of sampleEmails) {
    await env.DB.prepare(
      `INSERT INTO email_logs (recipient_email, user_id, booking_id, email_type, subject, html_body, status, is_marketing, sent_month, dedup_key)
       VALUES (?, ?, ?, ?, ?, ?, 'sandbox_logged', ?, ?, ?)`
    )
      .bind(em.to, em.uid, em.bid, em.type, em.tpl.subject, em.tpl.html, em.mkt, monthKey, em.dk)
      .run();
  }

  return jsonResponse({
    success: true,
    message: '4 demo klubtag (Alap–Prémium FIFO tételekkel), 5 foglalás és 7 megtekinthető új e-mail sablon sikeresen betöltve!',
  });
};
