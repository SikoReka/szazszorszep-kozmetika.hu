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
     ('demo_user_bogi', 'Sikó Réka', 'BIRTHDAY_BONUS', 500, 0, 1950, 2450, 'arany', 'arany', 'Születésnapi bónusz', 'Születésnapi ajándék +500 pt (60 napig érvényes)', ?),
     ('demo_user_viki', 'Sikó Réka', 'EARN', 280, 28000, 2920, 3200, 'premium', 'premium', 'Thesera Fájdalommentes Arclifting', '28 000 Ft kifizetés', ?)`
  )
    .bind(todayIso, todayIso, todayIso)
    .run();

  const day1 = nextWeekdayISO(todayIso, [1, 2, 3, 4, 5], 0);
  const day2 = nextWeekdayISO(todayIso, [1, 2, 3, 4, 5], 1);
  const pastDay = addDaysISO(todayIso, -2);
  const nextSat = nextWeekdayISO(todayIso, [6], 0);
  const nextSun = nextWeekdayISO(todayIso, [0], 0);

  function addMinsToHHMM(hhmm: string, mins: number): string {
    const [h, m] = hhmm.split(':').map(Number);
    const total = h * 60 + m + mins;
    const nh = Math.floor(total / 60) % 24;
    const nm = total % 60;
    return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
  }

  // Minden aktív csapattaghoz (pl. Réka, Dr. Csilla, Vivi és bármelyik új szakember) teszünk próbafoglalásokat (aktív + teljesített)
  const activeStaffRes = await env.DB.prepare('SELECT id, name FROM staff WHERE active = 1 ORDER BY sort_order ASC, id ASC').all<{
    id: string;
    name: string;
  }>();
  const activeStaffList = activeStaffRes.results || [];

  const allServicesRes = await env.DB.prepare('SELECT * FROM services WHERE active = 1').all<any>();
  const allServices = allServicesRes.results || [];
  const staffSvcRes = await env.DB.prepare('SELECT staff_id, service_id FROM staff_services').all<{
    staff_id: string;
    service_id: string;
  }>();
  const staffSvcLinks = staffSvcRes.results || [];

  let totalSeededBookings = 0;

  for (let sIdx = 0; sIdx < activeStaffList.length; sIdx++) {
    const st = activeStaffList[sIdx];
    const assignedIds = new Set(staffSvcLinks.filter((l) => l.staff_id === st.id).map((l) => l.service_id));
    // Dióda lézer ('lezer') NE kerüljön be a confirmed próbafoglalások közé!
    let staffSvcs = allServices.filter((sv) => assignedIds.has(sv.id) && sv.category !== 'lezer');
    if (staffSvcs.length === 0) staffSvcs = allServices.filter((sv) => sv.category !== 'lezer').slice(0, 2);

    const regularSvcs = staffSvcs.filter((sv) => sv.schedule_mode !== 'specific_dates');
    const specialSvcs = staffSvcs.filter((sv) => sv.schedule_mode === 'specific_dates' && sv.category !== 'lezer');
    const primarySvc = regularSvcs[0] || staffSvcs[0];
    const secondarySvc = regularSvcs[1] || staffSvcs[1] || primarySvc;
    const specialSvc = specialSvcs[0];

    const guestA = demoUsers[sIdx % demoUsers.length];
    const guestB = demoUsers[(sIdx + 1) % demoUsers.length];
    const guestC = demoUsers[(sIdx + 2) % demoUsers.length];

    // 1. Közelgő aktív foglalás #1 (a saját munkanapra / speciális napra igazítva)
    const start1 = `${String(9 + (sIdx % 3) * 2).padStart(2, '0')}:00`;
    const date1 = primarySvc.schedule_mode === 'specific_dates' ? (primarySvc.category === 'esztetika' ? nextSat : nextSun) : day1;
    const bkRows: Array<{
      id: string;
      guest: (typeof demoUsers)[0];
      date: string;
      start: string;
      status: 'confirmed' | 'completed';
      svcList: any[];
      awarded: number;
    }> = [
      {
        id: `demo_bk_${st.id}_upcoming1`,
        guest: guestA,
        date: date1,
        start: start1,
        status: 'confirmed',
        svcList: [primarySvc],
        awarded: 0,
      },
      {
        id: `demo_bk_${st.id}_completed1`,
        guest: guestC,
        date: pastDay,
        start: `${String(10 + (sIdx % 4)).padStart(2, '0')}:30`,
        status: 'completed',
        svcList: [secondarySvc],
        awarded: Number(secondarySvc.points_eligible) === 1 ? Math.floor(Number(secondarySvc.price || 0) / 100) : 0,
      },
    ];

    // Ha van kiemelt napi (pl. Lézer vasárnap / Esztétika szombat) vagy második rendszeres kezelése, adunk hozzá még egy aktívat
    const extraSvc = specialSvc || secondarySvc;
    if (extraSvc) {
      const extraDate =
        extraSvc.schedule_mode === 'specific_dates'
          ? extraSvc.category === 'esztetika'
            ? nextSat
            : nextSun
          : day2;
      bkRows.push({
        id: `demo_bk_${st.id}_upcoming2`,
        guest: guestB,
        date: extraDate,
        start: `${String(11 + (sIdx % 3)).padStart(2, '0')}:30`,
        status: 'confirmed',
        svcList: [extraSvc],
        awarded: 0,
      });
    }

    for (const row of bkRows) {
      const totalDur = row.svcList.reduce((acc, sv) => acc + Number(sv.duration_min || 45), 0);
      const totalPrice = row.svcList.reduce((acc, sv) => acc + Number(sv.price || 0), 0);
      const endTime = addMinsToHHMM(row.start, totalDur);

      await env.DB.prepare(
        `INSERT INTO bookings (id, user_id, staff_id, guest_name, guest_phone, guest_email, booking_date, start_time, end_time, total_duration_min, total_price, status, points_awarded, terms_accepted_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          row.id,
          row.guest.id,
          st.id,
          row.guest.name,
          row.guest.phone,
          row.guest.email,
          row.date,
          row.start,
          endTime,
          totalDur,
          totalPrice,
          row.status,
          row.awarded,
          now.toISOString(),
          todayIso,
          todayIso
        )
        .run();

      for (const sv of row.svcList) {
        await env.DB.prepare(
          `INSERT INTO booking_items (booking_id, service_id, service_name, duration_min, price, points_eligible, points_redeemable, exclusive_group)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            row.id,
            sv.id,
            sv.name,
            Number(sv.duration_min || 45),
            Number(sv.price || 0),
            Number(sv.points_eligible ?? 1),
            Number(sv.points_redeemable ?? 1),
            sv.exclusive_group || null
          )
          .run();
      }
      totalSeededBookings++;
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
    startTime: '09:00',
    endTime: '10:30',
    servicesList: ['Százszorszép Rituálé (90 perc – 19 900 Ft)'],
    totalPrice: 19900,
    googleReviewUrl: LOYALTY_CONFIG.googleReviewUrl,
  });

  const sampleEmails = [
    { to: 'hanna.szabo@pelda-vendeg.hu', uid: 'demo_user_hanna', bid: null, type: 'loyalty_welcome', tpl: wTpl, mkt: 0, dk: 'demo_em_1' },
    { to: 'eszter.kovacs@pelda-vendeg.hu', uid: 'demo_user_eszter', bid: null, type: 'loyalty_near_tier', tpl: nearTpl, mkt: 1, dk: 'demo_em_2' },
    { to: 'bogi.nagy@pelda-vendeg.hu', uid: 'demo_user_bogi', bid: null, type: 'loyalty_tier_up', tpl: tTpl, mkt: 0, dk: 'demo_em_3' },
    { to: 'bogi.nagy@pelda-vendeg.hu', uid: 'demo_user_bogi', bid: null, type: 'loyalty_birthday', tpl: bdayTpl, mkt: 0, dk: 'demo_em_4' },
    { to: 'viki.toth@pelda-vendeg.hu', uid: 'demo_user_viki', bid: null, type: 'loyalty_redeem', tpl: redTpl, mkt: 0, dk: 'demo_em_5' },
    { to: 'viki.toth@pelda-vendeg.hu', uid: 'demo_user_viki', bid: null, type: 'loyalty_expiry_30d', tpl: expTpl, mkt: 0, dk: 'demo_em_6' },
    { to: 'bogi.nagy@pelda-vendeg.hu', uid: 'demo_user_bogi', bid: `demo_bk_${activeStaffList[0]?.id || 'reka'}_upcoming1`, type: 'booking_confirmation', tpl: bkConfTpl, mkt: 0, dk: 'demo_em_7' },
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
    message: `4 demo klubtag, ${totalSeededBookings} próbafoglalás (${activeStaffList.length} szakemberhez elosztva) és 7 megtekinthető e-mail sablon sikeresen betöltve!`,
  });
};
