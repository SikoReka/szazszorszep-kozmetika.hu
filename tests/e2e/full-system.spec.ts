import { test, expect, type APIRequestContext } from '@playwright/test';

const TEST_SECRET = 'szaszszorszep_dev_playwright_test_secret_2026';
const PREFIX = 'pw_test_';

async function devCall(request: APIRequestContext, payload: Record<string, any>) {
  const res = await request.post('/api/dev/testing', {
    headers: { 'x-test-secret': TEST_SECRET },
    data: payload,
  });
  expect(res.ok(), `devCall failed: ${await res.text()}`).toBeTruthy();
  return res.json();
}

async function runCron(request: APIRequestContext) {
  const res = await request.post('/api/cron/run', {
    headers: { 'x-test-secret': TEST_SECRET },
  });
  expect(res.ok(), `cron failed: ${await res.text()}`).toBeTruthy();
  return res.json();
}

test.describe('Százszorszép Kozmetika - Teljes Back-Test (Hűség 2.0 + Foglaló + Cron + RBAC)', () => {
  test.beforeEach(async ({ request }) => {
    await devCall(request, { action: 'setup_db' });
    await devCall(request, { action: 'clear_time' });
    await devCall(request, { action: 'cleanup_prefix', prefix: PREFIX });
    // Fix induló dátum az összes idődeterminisztikus teszthez: 2026-06-01 (Hétfő)
    await devCall(request, { action: 'set_time', isoDate: '2026-06-01T09:00:00Z' });
  });

  test.afterAll(async ({ request }) => {
    await devCall(request, { action: 'clear_time' });
    await devCall(request, { action: 'cleanup_prefix', prefix: PREFIX });
  });

  test('1. Hűségprogram UI Regisztráció, Üdvözlő E-mail, 100 Ft=1 pt, Lézer tiltás, Közel a szinthez & Arany szintlépés', async ({ page, request }) => {
    const email = `${PREFIX}anna@example.com`;
    const phone = '+36301119901';

    await page.goto('/kartya');
    await page.getByRole('button', { name: 'Új kártya' }).click();

    await page.locator('#client-name').fill(`${PREFIX}Anna`);
    await page.locator('#client-phone').fill(phone);
    await page.locator('#client-email').fill(email);
    await page.locator('#client-birthdate').fill('1994-09-15');
    await page.locator('#client-pin').fill('4321');
    await page.locator('.consent-stack input[type="checkbox"]').first().check();
    await page.getByTestId('marketing-opt-in-checkbox').check();
    await page.getByRole('button', { name: 'Csatlakozom a Hűségprogramhoz' }).click();

    await expect(page.getByTestId('card-points-balance')).toContainText('0 pont');
    await expect(page.getByTestId('card-qr-section')).toBeVisible();

    // Újratöltés + localStorage törlés után is (365 napos sütivel) automatikusan visszavisz a csippantóhoz!
    await page.reload();
    await expect(page.getByTestId('card-qr-section')).toBeVisible();
    await page.evaluate(() => localStorage.clear());
    await page.goto('/kartya');
    await expect(page.getByTestId('card-qr-section')).toBeVisible();
    await expect(page.getByTestId('card-points-balance')).toContainText('0 pont');

    // Üdvözlő e-mail ellenőrzése email_logs-ban
    const emailsRes = await devCall(request, { action: 'inspect_emails', recipientEmail: email });
    expect(emailsRes.emails.some((e: any) => e.email_type === 'loyalty_welcome')).toBeTruthy();

    // Admin (Réka) belépés + pontjóváírás teszt
    const loginRes = await request.post('/api/auth/staff', {
      data: { staffId: 'reka', pin: '2026' },
    });
    expect(loginRes.ok()).toBeTruthy();

    const lookupRes = await request.get(`/api/admin/points?q=${encodeURIComponent(phone)}`);
    const lookupData = await lookupRes.json();
    const userId = lookupData.user.id;

    // 17 590 Ft Mesotica (jogosult -> 175 pont, maradék 90 Ft NEM kerekedik felfelé!)
    const earnOk = await request.post('/api/admin/points', {
      data: { action: 'earn', userId, serviceId: 'mesotica-hyaluron', paidAmount: 17590 },
    });
    const earnOkData = await earnOk.json();
    expect(earnOkData.pointsEarned).toBe(175);
    expect(earnOkData.newBalance).toBe(175);

    // Dióda lézer (nem jogosult -> 0 pont!)
    const earnLaser = await request.post('/api/admin/points', {
      data: { action: 'earn', userId, serviceId: 'dioda-teljes-lab', paidAmount: 35000 },
    });
    const earnLaserData = await earnLaser.json();
    expect(earnLaserData.pointsEarned).toBe(0);
    expect(earnLaserData.newBalance).toBe(175);

    // 160 000 Ft kezelés -> 1600 pt -> össz 1775 pt -> <= 300 pt-ra az Arany szinttől -> marketing emlékeztető!
    const earnNear = await request.post('/api/admin/points', {
      data: { action: 'earn', userId, serviceId: 'szazszorszep-ritual', paidAmount: 160000 },
    });
    const earnNearData = await earnNear.json();
    expect(earnNearData.pointsEarned).toBe(1600);
    expect(earnNearData.newTier).toBe('alap');

    const nearEmails = await devCall(request, { action: 'inspect_emails', userId });
    expect(nearEmails.emails.some((e: any) => e.email_type === 'loyalty_near_tier')).toBeTruthy();

    // További 30 000 Ft kezelés -> 300 pt -> össz 2075 gyűjtőpont -> Arany szint (2 000+ pt)!
    const earnTier = await request.post('/api/admin/points', {
      data: { action: 'earn', userId, serviceId: 'szazszorszep-ritual', paidAmount: 30000 },
    });
    const earnTierData = await earnTier.json();
    expect(earnTierData.oldTier).toBe('alap');
    expect(earnTierData.newTier).toBe('arany');
    expect(earnTierData.newBalance).toBe(2075);

    const tierEmails = await devCall(request, { action: 'inspect_emails', userId });
    expect(tierEmails.emails.some((e: any) => e.email_type === 'loyalty_tier_up')).toBeTruthy();
  });

  test('2. Pontbeváltás (10e min kezelés, 50% plafon, FIFO, lézer tiltás), Részben ponttal fizetés & Admin korrekció', async ({ request }) => {
    const email = `${PREFIX}bevalto@example.com`;
    const reg = await request.post('/api/auth/client', {
      data: {
        action: 'register',
        name: `${PREFIX}Bogi`,
        phone: '+36301119902',
        email,
        birthDate: '1990-02-10',
        pin: '1234',
        termsAccepted: true,
        marketingOptIn: false,
      },
    });
    const regData = await reg.json();
    const userId = regData.user.id;

    await request.post('/api/auth/staff', { data: { staffId: 'reka', pin: '2026' } });

    // Két tétel hozzáadása FIFO teszthez:
    // 1) Szülinapi 500 pt (lejár: 2026-07-31)
    // 2) Kezelési 1500 pt (lejár: 2028-05-01)
    await devCall(request, {
      action: 'add_lot',
      userId,
      sourceType: 'BIRTHDAY',
      points: 500,
      earnedAt: '2026-06-01',
      expiresAt: '2026-07-31',
      serviceName: 'Születésnapi ajándékpont',
    });
    await devCall(request, {
      action: 'add_lot',
      userId,
      sourceType: 'TREATMENT',
      points: 1500,
      earnedAt: '2026-05-01',
      expiresAt: '2028-05-01',
      serviceName: 'Korábbi kezelés',
    });
    await devCall(request, { action: 'set_user_state', userId, lifetimeEarnedPoints: 2000, tier: 'arany' });

    // 10 000 Ft alatti kezelésre (Bajusz gyanta 2 000 Ft) NEM váltható be pont!
    const belowMin = await request.post('/api/admin/points', {
      data: { action: 'redeem', userId, serviceId: 'bajusz-gyanta', pointsToRedeem: 100 },
    });
    expect(belowMin.status()).toBe(400);

    // 19 500 Ft Mesotica kezelésre max 50% (9 750 Ft = 1 950 pt) váltható be -> 1 960 pt tiltott!
    const overHalf = await request.post('/api/admin/points', {
      data: { action: 'redeem', userId, serviceId: 'mesotica-hyaluron', pointsToRedeem: 1960 },
    });
    expect(overHalf.status()).toBe(400);

    // 800 pont beváltása (= 4 000 Ft kedvezmény) 17 500 Ft-os kezelésre -> FIFO-val először az 500-as szülinapi fogy el!
    const validHalf = await request.post('/api/admin/points', {
      data: { action: 'redeem', userId, serviceId: 'mesotica-hyaluron', pointsToRedeem: 800 },
    });
    expect(validHalf.ok()).toBeTruthy();
    const validData = await validHalf.json();
    expect(validData.discountHuf).toBe(4000);
    expect(validData.newBalance).toBe(1200);
    expect(validData.user.tier).toBe('arany'); // Beváltás után SEM esik vissza a szint!

    const cardAfterRedeem = await (await request.get(`/api/card?userId=${encodeURIComponent(userId)}`)).json();
    expect(cardAfterRedeem.lots).toHaveLength(1);
    expect(cardAfterRedeem.lots[0].source_type).toBe('TREATMENT');
    expect(cardAfterRedeem.lots[0].remaining_points).toBe(1200);

    // Dióda lézerre beváltás továbbra is tiltott!
    const laserRedeem = await request.post('/api/admin/points', {
      data: { action: 'redeem', userId, serviceId: 'dioda-honalj', pointsToRedeem: 200 },
    });
    expect(laserRedeem.status()).toBe(400);

    // Részben ponttal fizetett foglalás teljesítése: 19 900 Ft Százszorszép Rituálé - 1000 pt (5 000 Ft kedv.) -> csak 14 900 Ft után jár pont (149 pt)!
    const bkRes = await request.post('/api/booking/create', {
      data: {
        staffId: 'reka',
        serviceIds: ['szazszorszep-ritual'],
        bookingDate: '2026-06-05',
        startTime: '10:00',
        guestName: `${PREFIX}Bogi`,
        guestPhone: '+36301119902',
        guestEmail: email,
        termsAccepted: true,
      },
    });
    const bkId = (await bkRes.json()).booking.id;
    const compRes = await request.post('/api/admin/bookings', {
      data: { action: 'complete', bookingId: bkId, redeemPoints: 1000 },
    });
    expect(compRes.ok()).toBeTruthy();
    const compData = await compRes.json();
    expect(compData.pointsRedeemed).toBe(1000);
    expect(compData.pointsAwarded).toBe(130); // 18 000 Ft - 5 000 Ft = 13 000 Ft -> 130 pont

    // Kézi admin korrekció indoklás nélkül -> 400; indoklással -> OK
    const adjFail = await request.post('/api/admin/points', {
      data: { action: 'adjust', userId, delta: 50, note: '' },
    });
    expect(adjFail.status()).toBe(400);

    const adjOk = await request.post('/api/admin/points', {
      data: { action: 'adjust', userId, delta: 50, note: 'VIP kompenzáció' },
    });
    expect(adjOk.ok()).toBeTruthy();
    expect((await adjOk.json()).user.points_balance).toBe(380);

    // Lejárt tétel + túlvonás védelem + negatív korrekció (lifetime is szinkronban csökken!)
    await devCall(request, {
      action: 'add_lot',
      userId,
      sourceType: 'TREATMENT',
      points: 900,
      earnedAt: '2024-01-01',
      expiresAt: '2025-01-01',
      serviceName: 'Régi lejárt tétel',
    });
    const overDeduct = await request.post('/api/admin/points', {
      data: { action: 'adjust', userId, delta: -1000, note: 'Túl sok' },
    });
    expect(overDeduct.status()).toBe(400);

    const subOk = await request.post('/api/admin/points', {
      data: { action: 'adjust', userId, delta: -50, note: 'Korrekció visszavonás' },
    });
    expect(subOk.ok()).toBeTruthy();
    const subUser = (await subOk.json()).user;
    expect(subUser.points_balance).toBe(330);

    // Pontjóváírás + egyszeri Sztornó + dupla Sztornó tiltása
    const earnToRevoke = await request.post('/api/admin/points', {
      data: { action: 'earn', userId, serviceId: 'szazszorszep-ritual', paidAmount: 19900 },
    });
    expect(earnToRevoke.ok()).toBeTruthy();
    const afterEarn = await (await request.get(`/api/admin/points?q=${encodeURIComponent(email)}`)).json();
    const latestEarnLog = afterEarn.history.find((h: any) => h.action === 'EARN' && h.points_delta === 199);
    expect(latestEarnLog).toBeTruthy();
    const lifetimeBeforeRevoke = afterEarn.user.lifetime_earned_points;

    const rev1 = await request.post('/api/admin/points', { data: { action: 'revoke', logId: latestEarnLog.id } });
    expect(rev1.ok()).toBeTruthy();
    const rev1Data = await rev1.json();
    expect(rev1Data.user.points_balance).toBe(330);
    expect(rev1Data.user.lifetime_earned_points).toBe(lifetimeBeforeRevoke - 199);

    const rev2 = await request.post('/api/admin/points', { data: { action: 'revoke', logId: latestEarnLog.id } });
    expect(rev2.status()).toBe(400);

    const afterRevoke = await (await request.get(`/api/admin/points?q=${encodeURIComponent(email)}`)).json();
    expect(afterRevoke.history.find((h: any) => h.id === latestEarnLog.id)?.is_revoked).toBe(true);

    // Elrontott vendég e-mail / telefon javítása adminból (+ ütközés ellenőrzés)
    const fixedEmail = `${PREFIX}bogi.javitott@example.com`;
    const updOk = await request.post('/api/admin/points', {
      data: {
        action: 'update_client',
        userId,
        name: `${PREFIX}Bogi Javított`,
        phone: '+36301119902',
        email: fixedEmail,
        birthDate: '1990-02-10',
      },
    });
    expect(updOk.ok()).toBeTruthy();
    const updData = await updOk.json();
    expect(updData.user.email).toBe(fixedEmail);
    expect(updData.user.name).toBe(`${PREFIX}Bogi Javított`);
  });

  test('3. Online Foglaló UI Flow + Ütközés (EMS vs Masszázs) + Ünnepnap + 60 napos korlát', async ({ page, request }) => {
    const email = `${PREFIX}foglalo@example.com`;
    await page.goto('/foglalas');

    // Kötelező Adatkezelési + Házirend kapu
    await expect(page.getByTestId('booking-legal-gate')).toBeVisible();
    await expect(page.getByTestId('booking-legal-continue')).toBeDisabled();
    await page.getByTestId('booking-terms-checkbox').check();
    await page.getByTestId('booking-legal-continue').click();

    // Többkezeléses kosár: Réka + EMS Alakformálás (45p) + Bajusz gyanta (15p) = 60 perc
    await page.getByTestId('staff-btn-reka').click();
    await page.getByTestId('service-card-ems-alakformalas').click();
    await page.getByTestId('service-card-bajusz-gyanta').click();
    await page.getByTestId('booking-to-calendar-btn').click();

    // 2026-06-03 (Szerda) kiválasztása és 10:00 lefoglalása
    await page.getByTestId('cal-day-2026-06-03').click();
    await page.getByTestId('slot-btn-10:00').click();
    await page.getByTestId('booking-to-guest-btn').click();

    await page.getByTestId('booking-guest-name').fill(`${PREFIX}Kata`);
    await page.getByTestId('booking-guest-phone').fill('+36301119903');
    await page.getByTestId('booking-guest-email').fill(email);
    await page.getByTestId('booking-submit-btn').click();

    await expect(page.getByTestId('booking-confirmed-screen')).toBeVisible();

    // ÜTKÖZÉS TESZT: Vivihez ugyanazon a napon (2026-06-03) Masszázs (exclusive_group: ems_massage) 10:00-ra NEM foglalható!
    const conflictCheck = await request.post('/api/booking/slots', {
      data: { date: '2026-06-03', staffId: 'vivi', serviceIds: ['arcmasszazs'] },
    });
    const conflictData = await conflictCheck.json();
    expect(conflictData.slots).not.toContain('10:00');
    expect(conflictData.slots).not.toContain('10:15');
    expect(conflictData.slots).toContain('11:00'); // Utána már szabad!

    // 60 NAPOS KORLÁT TESZT: 2026-08-25 (> 60 nap) tiltott!
    const farCheck = await request.post('/api/booking/slots', {
      data: { date: '2026-08-25', staffId: 'reka', serviceIds: ['bajusz-gyanta'] },
    });
    const farData = await farCheck.json();
    expect(farData.available).toBeFalsy();
    expect(farData.dayStatus).toBe('out_of_range');

    // ÜNNEPNAP TESZT: 2026-08-20 (Államalapítás ünnepe) áttekerve időben -> zárva!
    await devCall(request, { action: 'set_time', isoDate: '2026-07-01T09:00:00Z' });
    const holCheck = await request.post('/api/booking/slots', {
      data: { date: '2026-08-20', staffId: 'reka', serviceIds: ['bajusz-gyanta'] },
    });
    const holData = await holCheck.json();
    expect(holData.available).toBeFalsy();
    expect(holData.dayStatus).toBe('holiday');
  });

  test('4. Időutazásos Cron Teszt: Foglalási emlékeztetők, Szülinapi +500 pt (60 nap), 30 napos lejárat, Visszasorolás nélkül & Leiratkozás', async ({ request }) => {
    const email = `${PREFIX}cron@example.com`;
    const reg = await request.post('/api/auth/client', {
      data: {
        action: 'register',
        name: `${PREFIX}Dóra`,
        phone: '+36301119904',
        email,
        birthDate: '1992-07-10',
        pin: '5555',
        termsAccepted: true,
        marketingOptIn: true,
      },
    });
    const regJson = await reg.json();
    const userId = regJson.user.id;
    const unsubToken = regJson.user.unsubscribe_token;

    // Prémium VIP szint (5 000+ gyűjtőpont) + 600 elérhető pont (lejár: 2026-08-05)
    await devCall(request, {
      action: 'add_lot',
      userId,
      sourceType: 'TREATMENT',
      points: 600,
      earnedAt: '2024-08-05',
      expiresAt: '2026-08-05',
      serviceName: 'Korábbi rituálé',
    });
    await devCall(request, {
      action: 'set_user_state',
      userId,
      lifetimeEarnedPoints: 5000,
      totalSpent: 500000,
      tier: 'premium',
    });

    // Foglalás 2026-06-22-re (21 nappal később)
    const bkRes = await request.post('/api/booking/create', {
      data: {
        staffId: 'reka',
        serviceIds: ['alap-smink'],
        bookingDate: '2026-06-22',
        startTime: '11:00',
        guestName: `${PREFIX}Dóra`,
        guestPhone: '+36301119904',
        guestEmail: email,
        termsAccepted: true,
      },
    });
    const bookingId = (await bkRes.json()).booking.id;

    // T = 2026-06-08 (2 héttel előtte) -> 2 hetes emlékeztető
    await devCall(request, { action: 'set_time', isoDate: '2026-06-08T08:00:00Z' });
    await runCron(request);

    // T = 2026-06-15 (1 héttel foglalás előtt)
    await devCall(request, { action: 'set_time', isoDate: '2026-06-15T08:00:00Z' });
    await runCron(request);

    // T = 2026-06-22 (Foglalás napja)
    await devCall(request, { action: 'set_time', isoDate: '2026-06-22T08:00:00Z' });
    await runCron(request);

    const bkEmails = await devCall(request, { action: 'inspect_emails', bookingId });
    const types = bkEmails.emails.map((e: any) => e.email_type);
    expect(types).toContain('booking_confirmation');
    expect(types).toContain('booking_reminder_2w');
    expect(types).toContain('booking_reminder_1w');
    expect(types).toContain('booking_reminder_day');

    // T = 2026-07-01 (Még NEM a pontos születésnapja 07-10 -> NEM kaphatja meg előre!)
    await devCall(request, { action: 'set_time', isoDate: '2026-07-01T08:00:00Z' });
    await runCron(request);
    const beforeExactBday = await (await request.get(`/api/card?userId=${encodeURIComponent(userId)}`)).json();
    expect(beforeExactBday.user.points_balance).toBe(600);

    // T = 2026-07-10 (PONTOS SZÜLETÉSNAP 07-10!) -> +500 szülinapi pont (60 nap érvényesség: 2026-09-08), nem növeli a gyűjtőpontot + 30 napos lejárat e-mail is megy!
    await devCall(request, { action: 'set_time', isoDate: '2026-07-10T08:00:00Z' });
    const bdayCron = await runCron(request);
    expect(bdayCron.summary.birthdaysCredited).toBeGreaterThanOrEqual(1);

    const afterBday = await (await request.get(`/api/card?userId=${encodeURIComponent(userId)}`)).json();
    expect(afterBday.user.points_balance).toBe(1100);
    expect(afterBday.user.lifetime_earned_points).toBe(5000);
    expect(afterBday.lots.some((l: any) => l.source_type === 'BIRTHDAY' && l.expires_at === '2026-09-08')).toBeTruthy();

    const expiryWarn = await devCall(request, { action: 'inspect_emails', userId });
    expect(expiryWarn.emails.some((e: any) => e.email_type === 'loyalty_birthday')).toBeTruthy();
    expect(expiryWarn.emails.some((e: any) => e.email_type === 'loyalty_expiry_30d')).toBeTruthy();

    // T = 2026-09-09 -> Minden tétel lejárt -> 0 pont, DE a Prémium VIP szint VÁLTOZATLAN MARAD!
    await devCall(request, { action: 'set_time', isoDate: '2026-09-09T08:00:00Z' });
    await runCron(request);
    const afterExpire = await (await request.get(`/api/card?userId=${encodeURIComponent(userId)}`)).json();
    expect(afterExpire.user.points_balance).toBe(0);
    expect(afterExpire.user.tier).toBe('premium');

    // GDPR egykattintásos leiratkozás marketing értesítőkről
    if (unsubToken) {
      const unsubRes = await request.get(`/api/auth/unsubscribe?token=${encodeURIComponent(unsubToken)}`);
      expect(unsubRes.ok()).toBeTruthy();
      const afterUnsub = await (await request.get(`/api/card?userId=${encodeURIComponent(userId)}`)).json();
      expect(afterUnsub.user.marketing_opt_in).toBeFalsy();
    }
  });

  test('5. Multi-Role RBAC: Csilla nem fér hozzá Réka adataihoz és az Admin beállításokhoz', async ({ request }) => {
    // Belépés Csillaként (staff)
    const csillaLogin = await request.post('/api/auth/staff', {
      data: { staffId: 'csilla', pin: '1111' },
    });
    expect(csillaLogin.ok()).toBeTruthy();

    // Saját foglalások OK
    const ownBk = await request.get('/api/admin/bookings');
    expect(ownBk.ok()).toBeTruthy();

    // Réka foglalásainak lekérése -> 403 Forbidden!
    const otherBk = await request.get('/api/admin/bookings?staffId=reka');
    expect(otherBk.status()).toBe(403);

    // Globális szabadság / új dolgozó létrehozása -> 403 Forbidden!
    const addStaff = await request.post('/api/admin/schedule', {
      data: { action: 'upsert_staff', name: 'Teszt Új', pin: '9999' },
    });
    expect(addStaff.status()).toBe(403);

    const addHoliday = await request.post('/api/admin/schedule', {
      data: { action: 'add_override', overrideDate: '2026-06-15', type: 'vacation', title: 'Tiltott' },
    });
    expect(addHoliday.status()).toBe(403);
  });

  test('6. Mobil nézet (390px) – Nulla vízszintes túlcsordulás', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/', '/kartya', '/foglalas', '/admin', '/utmutato']) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      expect(overflow, `Horizontal overflow detected on ${route}`).toBeFalsy();
    }
  });

  test('7. Speciális napok (Lézer vasárnap, Esztétika szombat), Piros Szabadság, Teljesítés->Pont, Sztornó', async ({ request }) => {
    const email = `${PREFIX}special@example.com`;
    const phone = '+36301119907';
    const reg = await request.post('/api/auth/client', {
      data: {
        action: 'register',
        name: `${PREFIX}Eszter`,
        phone,
        email,
        birthDate: '1993-08-05',
        pin: '6666',
        termsAccepted: true,
      },
    });
    const userId = (await reg.json()).user.id;

    // Belépés Rékaként (admin)
    await request.post('/api/auth/staff', { data: { staffId: 'reka', pin: '2026' } });

    // Dióda lézer normál szerdán (2026-06-03) -> NEM foglalható!
    const wedLaser = await request.post('/api/booking/slots', {
      data: { date: '2026-06-03', staffId: 'reka', serviceIds: ['dioda-honalj'] },
    });
    expect((await wedLaser.json()).available).toBeFalsy();

    // Kiemelt Lézer Vasárnap felvétele: 2026-06-07
    const addLaserSun = await request.post('/api/admin/schedule', {
      data: {
        action: 'add_override',
        overrideDate: '2026-06-07',
        type: 'special_open_day',
        staffId: 'reka',
        serviceCategory: 'lezer',
        startTime: '09:00',
        endTime: '15:00',
        title: `${PREFIX}Lézer Vasárnap`,
      },
    });
    expect(addLaserSun.ok()).toBeTruthy();

    // Most 2026-06-07-re Dióda lézer MÁR foglalható!
    const sunLaser = await request.post('/api/booking/slots', {
      data: { date: '2026-06-07', staffId: 'reka', serviceIds: ['dioda-honalj'] },
    });
    const sunData = await sunLaser.json();
    expect(sunData.available).toBeTruthy();
    expect(sunData.slots).toContain('09:00');

    // Piros szabadság felvétele Rékának 2026-06-11 (Csütörtök) -> aznapi időpontok blokkolva!
    await request.post('/api/admin/schedule', {
      data: {
        action: 'add_override',
        overrideDate: '2026-06-11',
        type: 'vacation',
        staffId: 'reka',
        title: `${PREFIX}Réka szabadság`,
      },
    });
    const vacCheck = await request.post('/api/booking/slots', {
      data: { date: '2026-06-11', staffId: 'reka', serviceIds: ['bajusz-gyanta'] },
    });
    const vacData = await vacCheck.json();
    expect(vacData.available).toBeFalsy();
    expect(vacData.dayStatus).toBe('vacation');

    // Foglalás teljesítése -> automatikus pontjóváírás + utána Sztornó ellenőrzés
    const bkCreate = await request.post('/api/booking/create', {
      data: {
        staffId: 'reka',
        serviceIds: ['mesotica-hyaluron'], // 19 500 Ft -> 195 pont
        bookingDate: '2026-06-04',
        startTime: '12:00',
        guestName: `${PREFIX}Eszter`,
        guestPhone: phone,
        guestEmail: email,
        termsAccepted: true,
      },
    });
    const bookingId = (await bkCreate.json()).booking.id;

    const completeRes = await request.post('/api/admin/bookings', {
      data: { action: 'complete', bookingId },
    });
    const completeData = await completeRes.json();
    expect(completeData.pointsAwarded).toBe(195);

    const ptsAfterComplete = await (await request.get(`/api/card?userId=${encodeURIComponent(userId)}`)).json();
    expect(ptsAfterComplete.user.points_balance).toBe(195);

    // Sztornó teszt az utolsó EARN log bejegyzésre
    const earnLog = ptsAfterComplete.history.find((h: any) => h.action === 'EARN');
    expect(earnLog).toBeTruthy();
    const revokeRes = await request.post('/api/admin/points', {
      data: { action: 'revoke', logId: earnLog.id },
    });
    expect(revokeRes.ok()).toBeTruthy();
    const revokeData = await revokeRes.json();
    expect(revokeData.user.points_balance).toBe(0);
    expect(revokeData.user.total_spent).toBe(0);
  });

  test('8. Szalonbarát Admin UX: Demo minden szakemberhez, "Bogi" keresés 404 nélkül, Egységes chipek, Súgó & 390px mobil', async ({ page, request }) => {
    await request.post('/api/auth/staff', { data: { staffId: 'reka', pin: '2026' } });

    // Demo seed futtatása -> ellenőrizzük, hogy Réka, Csilla és Vivi is kapott próbafoglalást (aktív + teljesített)
    const seedRes = await request.post('/api/admin/demo-seed', { data: { action: 'seed' } });
    expect(seedRes.ok()).toBeTruthy();

    const allBkRes = await (await request.get('/api/admin/bookings')).json();
    for (const stId of ['reka', 'csilla', 'vivi']) {
      const stBks = (allBkRes.bookings || []).filter((b: any) => b.staff_id === stId);
      expect(stBks.some((b: any) => b.status === 'confirmed')).toBeTruthy();
      expect(stBks.some((b: any) => b.status === 'completed')).toBeTruthy();
    }
    // Dióda lézer NE szerepeljen a demo confirmed foglalások között!
    const hasConfirmedLaser = (allBkRes.bookings || [])
      .filter((b: any) => b.status === 'confirmed')
      .some((b: any) => (b.items || []).some((it: any) => String(it.service_id || '').includes('dioda')));
    expect(hasConfirmedLaser).toBeFalsy();

    // "Bogi" keresés -> HTTP 200 és megtalálja Nagy Boglárkát!
    const bogiRes = await request.get('/api/admin/points?q=Bogi');
    expect(bogiRes.ok()).toBeTruthy();
    const bogiData = await bogiRes.json();
    expect(bogiData.user.name).toBe('Nagy Boglárka');

    // UI ellenőrzés az új 4 fülös /admin felületen (belépés PIN űrlapon)
    await page.goto('/admin');
    await page.getByTestId('staff-login-select').selectOption('reka');
    await page.getByTestId('staff-login-pin').fill('2026');
    await page.getByTestId('staff-login-submit').click();

    await expect(page.getByRole('button', { name: 'Időpontok' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hűségpult' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Naptár & Beosztás' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Szalon & Üzenetek' })).toBeVisible();

    // Gyors súgó modal megnyitása
    await page.getByRole('button', { name: 'Gyors súgó' }).click();
    await expect(page.getByText('Gyors Szalon Súgó')).toBeVisible();
    await page.getByRole('button', { name: 'Értem, köszönöm!' }).click();

    // Időpont teljesítés + pontbeváltás modal kipróbálása
    await page.getByRole('button', { name: /Kezelés kész/ }).first().click();
    await expect(page.getByText('Kezelés lezárása –')).toBeVisible();
    await page.getByRole('button', { name: 'Mégse' }).click();

    // Naptár & Beosztás: egységes staff chipek + típus chipek ellenőrzése
    await page.getByRole('button', { name: 'Naptár & Beosztás' }).click();
    await page.getByRole('button', { name: 'Dr. Dézsi Csilla' }).click();
    await expect(page.getByText('Heti alap munkarend – Dr. Dézsi Csilla')).toBeVisible();

    // Szalon & Üzenetek: Kezelés modalban kattintható staff chipek (checkboxok helyett!)
    await page.getByRole('button', { name: 'Szalon & Üzenetek' }).click();
    await page.getByRole('button', { name: 'Új kezelés felvétele' }).click();
    await expect(page.getByText('Ki végezheti ezt a kezelést?')).toBeVisible();
    await page.getByRole('button', { name: 'Mégse' }).click();

    // Hűségpult -> Vendég megnyitás + Vissza gomb
    await page.getByRole('button', { name: 'Hűségpult' }).click();
    await page.getByRole('button', { name: /Nagy Boglárka/ }).click();
    await expect(page.getByTestId('loyalty-back-btn')).toBeVisible();
    await page.getByTestId('loyalty-back-btn').click();

    // 390px mobil nézetben sem csordul túl semmi az adminon belépve sem
    await page.setViewportSize({ width: 390, height: 844 });
    const adminOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(adminOverflow).toBeFalsy();

    await request.post('/api/admin/demo-seed', { data: { action: 'clear' } });
  });

  test('9. Élesre kész foglaló: Aznapi 2h puffer (Budapest), 24h lemondás, Szalon értesítő e-mail, Kézi foglalás & Szünet blokkolás', async ({ request }) => {
    await request.post('/api/auth/staff', { data: { staffId: 'reka', pin: '2026' } });

    // 1) Szalon értesítő e-mail + 120 perces aznapi puffer mentése
    const setRes = await request.post('/api/admin/schedule', {
      data: {
        action: 'save_booking_settings',
        staffNotifyEmails: 'reka.ertesites@example.com',
        sameDayLeadMinutes: 120,
      },
    });
    expect(setRes.ok()).toBeTruthy();

    // 2) Aznapi múltbeli + 2 órás puffer teszt (2026-06-01T08:30:00Z = 10:30 Europe/Budapest -> 12:30 előtt nem foglalható)
    await devCall(request, { action: 'set_time', isoDate: '2026-06-01T08:30:00Z' });
    const todaySlots = await (await request.post('/api/booking/slots', {
      data: { date: '2026-06-01', staffId: 'reka', serviceIds: ['bajusz-gyanta'] },
    })).json();
    expect(todaySlots.slots).not.toContain('09:00');
    expect(todaySlots.slots).not.toContain('11:00');
    expect(todaySlots.slots).not.toContain('12:15');
    expect(todaySlots.slots).toContain('12:30');

    // 3) Kézi ebédszünet (13:00–14:00) + kézi telefonos foglalás (11:00) 2026-06-04-re
    const blkRes = await request.post('/api/admin/bookings', {
      data: {
        action: 'create_manual',
        kind: 'block',
        staffId: 'reka',
        bookingDate: '2026-06-04',
        startTime: '13:00',
        endTime: '14:00',
        title: `${PREFIX}Ebédszünet`,
      },
    });
    expect(blkRes.status()).toBe(201);

    const clashRes = await request.post('/api/admin/bookings', {
      data: {
        action: 'create_manual',
        kind: 'booking',
        staffId: 'reka',
        bookingDate: '2026-06-04',
        startTime: '13:30',
        serviceIds: ['alap-smink'],
        guestName: `${PREFIX}Ütköző`,
        guestPhone: '+36301119919',
      },
    });
    expect(clashRes.status()).toBe(409);

    const jun4Slots = await (await request.post('/api/booking/slots', {
      data: { date: '2026-06-04', staffId: 'reka', serviceIds: ['alap-smink'] },
    })).json();
    expect(jun4Slots.slots).not.toContain('13:00');
    expect(jun4Slots.slots).not.toContain('13:30');

    // 4) Online foglalás + Szalon értesítő + 24 órás lemondási szabály
    const guestEmail = `${PREFIX}lemondo@example.com`;
    const reg = await request.post('/api/auth/client', {
      data: {
        action: 'register',
        name: `${PREFIX}Lili`,
        phone: '+36301119909',
        email: guestEmail,
        pin: '1234',
        termsAccepted: true,
        marketingOptIn: false,
      },
    });
    expect(reg.ok()).toBeTruthy();

    // Foglalás 2026-06-05 10:00-ra + szalon értesítő ellenőrzése
    const bkRes = await request.post('/api/booking/create', {
      data: {
        staffId: 'reka',
        serviceIds: ['bajusz-gyanta'],
        bookingDate: '2026-06-05',
        startTime: '10:00',
        guestName: `${PREFIX}Lili`,
        guestPhone: '+36301119909',
        guestEmail,
        termsAccepted: true,
      },
    });
    expect(bkRes.status()).toBe(201);
    const bkId = (await bkRes.json()).booking.id;

    const bkEmails = await devCall(request, { action: 'inspect_emails', bookingId: bkId });
    expect(bkEmails.emails.some((e: any) => e.email_type === 'staff_booking_created' && e.recipient_email === 'reka.ertesites@example.com')).toBeTruthy();

    // Belépés vendégként + időutazás 2026-06-04 12:00-ra (< 24h a 2026-06-05 10:00-hoz!) -> online lemondás TILTOTT (400)
    await request.post('/api/auth/client', { data: { action: 'login', phone: '+36301119909', pin: '1234' } });
    await devCall(request, { action: 'set_time', isoDate: '2026-06-04T10:00:00Z' }); // 12:00 Budapest (<22 óra van hátra)
    const cancelSoon = await request.post('/api/booking/my', { data: { action: 'cancel', bookingId: bkId } });
    expect(cancelSoon.status()).toBe(400);

    // Vissza 2026-06-01-re (> 24h van hátra) -> online lemondás SIKERES + szalon értesítő e-mail kimegy!
    await devCall(request, { action: 'set_time', isoDate: '2026-06-01T10:00:00Z' });
    const cancelOk = await request.post('/api/booking/my', { data: { action: 'cancel', bookingId: bkId } });
    expect(cancelOk.ok()).toBeTruthy();

    const afterCancelEmails = await devCall(request, { action: 'inspect_emails', bookingId: bkId });
    expect(afterCancelEmails.emails.some((e: any) => e.email_type === 'staff_booking_cancelled' && e.recipient_email === 'reka.ertesites@example.com')).toBeTruthy();

    // 5) 2027-es ünnepnap (2027-03-15) zárva van idempotens setup után
    await devCall(request, { action: 'set_time', isoDate: '2027-03-01T09:00:00Z' });
    const hol2027 = await (await request.post('/api/booking/slots', {
      data: { date: '2027-03-15', staffId: 'reka', serviceIds: ['bajusz-gyanta'] },
    })).json();
    expect(hol2027.dayStatus).toBe('holiday');
  });
});
