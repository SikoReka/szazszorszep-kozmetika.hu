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

  test('1. Hűségkártya 2.0 UI Regisztráció, Üdvözlő E-mail, Pontgyűjtés & Lézer tiltás', async ({ page, request }) => {
    const email = `${PREFIX}anna@example.com`;
    const phone = '+36301119901';

    await page.goto('/kartya');
    await page.getByRole('button', { name: 'Új kártya' }).click();

    await page.locator('#client-name').fill(`${PREFIX}Anna`);
    await page.locator('#client-phone').fill(phone);
    await page.locator('#client-email').fill(email);
    await page.locator('#client-birthdate').fill('1994-06-15');
    await page.locator('#client-pin').fill('4321');
    await page.locator('.terms-checkbox-label input[type="checkbox"]').check();
    await page.getByRole('button', { name: 'Csatlakozom a Klubhoz' }).click();

    await expect(page.getByTestId('card-points-balance')).toContainText('0 pont');

    // Üdvözlő e-mail ellenőrzése email_logs-ban
    const emailsRes = await devCall(request, { action: 'inspect_emails', recipientEmail: email });
    expect(emailsRes.emails.some((e: any) => e.email_type === 'loyalty_welcome')).toBeTruthy();

    // Admin (Réka) belépés + pontjóváírás teszt
    const loginRes = await request.post('/api/auth/staff', {
      data: { staffId: 'reka', pin: '2026' },
    });
    expect(loginRes.ok()).toBeTruthy();

    // Keressük ki a felhasználót
    const lookupRes = await request.get(`/api/admin/points?q=${encodeURIComponent(phone)}`);
    const lookupData = await lookupRes.json();
    const userId = lookupData.user.id;

    // 17 500 Ft Mesotica (jogosult -> 875 pont)
    const earnOk = await request.post('/api/admin/points', {
      data: { action: 'earn', userId, serviceId: 'mesotica-hyaluron', paidAmount: 17500 },
    });
    const earnOkData = await earnOk.json();
    expect(earnOkData.pointsEarned).toBe(875);
    expect(earnOkData.newBalance).toBe(875);

    // Dióda lézer (nem jogosult -> 0 pont!)
    const earnLaser = await request.post('/api/admin/points', {
      data: { action: 'earn', userId, serviceId: 'dioda-teljes-lab', paidAmount: 35000 },
    });
    const earnLaserData = await earnLaser.json();
    expect(earnLaserData.pointsEarned).toBe(0);
    expect(earnLaserData.newBalance).toBe(875);

    // 40 000 Ft további kezelés -> összköltés 57 500 Ft -> Ezüst szint (+500 szintlépési bónusz!)
    const earnTier = await request.post('/api/admin/points', {
      data: { action: 'earn', userId, serviceId: 'szazszorszep-ritual', paidAmount: 40000 },
    });
    const earnTierData = await earnTier.json();
    expect(earnTierData.oldTier).toBe('alap');
    expect(earnTierData.newTier).toBe('ezust');
    expect(earnTierData.levelUpBonus).toBe(500);
    // 875 + 2000 + 500 = 3375 pont
    expect(earnTierData.newBalance).toBe(3375);

    const tierEmails = await devCall(request, { action: 'inspect_emails', userId });
    expect(tierEmails.emails.some((e: any) => e.email_type === 'loyalty_tier_up')).toBeTruthy();
  });

  test('2. Pontbeváltási szabályok (10e min, 50e 50%-os plafon, lézer tiltás) & Sztornó', async ({ request }) => {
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
      },
    });
    const regData = await reg.json();
    const userId = regData.user.id;

    await request.post('/api/auth/staff', { data: { staffId: 'reka', pin: '2026' } });

    // < 10 000 pont -> tiltott beváltás
    await devCall(request, { action: 'set_user_state', userId, pointsBalance: 9000 });
    const tooLow = await request.post('/api/admin/points', {
      data: { action: 'redeem', userId, serviceId: 'mesotica-hyaluron', pointsToRedeem: 5000 },
    });
    expect(tooLow.status()).toBe(400);

    // > 50 000 egyenleg -> max a listaár 50%-a (17 500 Ft 50%-a = 8 750 Ft) váltható be
    await devCall(request, { action: 'set_user_state', userId, pointsBalance: 55000 });
    const overHalf = await request.post('/api/admin/points', {
      data: { action: 'redeem', userId, serviceId: 'mesotica-hyaluron', pointsToRedeem: 10000 },
    });
    expect(overHalf.status()).toBe(400);

    // 8 000 pont beváltása 17 500 Ft-os kezelésre -> OK
    const validHalf = await request.post('/api/admin/points', {
      data: { action: 'redeem', userId, serviceId: 'mesotica-hyaluron', pointsToRedeem: 8000 },
    });
    expect(validHalf.ok()).toBeTruthy();
    const validData = await validHalf.json();
    expect(validData.newBalance).toBe(47000);

    // Dióda lézerre beváltás még 47 000 ponttal is tiltott!
    const laserRedeem = await request.post('/api/admin/points', {
      data: { action: 'redeem', userId, serviceId: 'dioda-honalj', pointsToRedeem: 5000 },
    });
    expect(laserRedeem.status()).toBe(400);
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

  test('4. Időutazásos Cron Teszt: Foglalási emlékeztetők (2h, 1h, aznap), Szülinap, Visszaesés, Dec 31 lejárat', async ({ request }) => {
    const email = `${PREFIX}cron@example.com`;
    const reg = await request.post('/api/auth/client', {
      data: {
        action: 'register',
        name: `${PREFIX}Dóra`,
        phone: '+36301119904',
        email,
        birthDate: '1992-06-10',
        pin: '5555',
        termsAccepted: true,
      },
    });
    const userId = (await reg.json()).user.id;

    // Ezüst szint + 1000 pont + utolsó jogosult látogatás 2026-06-01
    await devCall(request, {
      action: 'set_user_state',
      userId,
      pointsBalance: 1000,
      totalSpent: 60000,
      tier: 'ezust',
      lastEligibleVisitAt: '2026-06-01',
      updatedAt: '2026-06-01',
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

    // T = 2026-06-10 (Születésnap!) -> Ezüst szülinapi +750 pont
    await devCall(request, { action: 'set_time', isoDate: '2026-06-10T08:00:00Z' });
    const bdayCron = await runCron(request);
    expect(bdayCron.summary.birthdaysCredited).toBeGreaterThanOrEqual(1);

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

    // Inaktivitás teszt (2026-09-05 = 96 nap -> 3m; 2026-11-05 = 157 nap -> 5m; 2026-11-24 = 176 nap -> 1w; 2026-12-01 = 183 nap -> downgrade alap-ra!)
    await devCall(request, { action: 'set_time', isoDate: '2026-09-05T08:00:00Z' });
    await runCron(request);
    await devCall(request, { action: 'set_time', isoDate: '2026-11-05T08:00:00Z' });
    await runCron(request);
    await devCall(request, { action: 'set_time', isoDate: '2026-11-24T08:00:00Z' });
    await runCron(request);
    await devCall(request, { action: 'set_time', isoDate: '2026-12-01T08:00:00Z' });
    await runCron(request);

    const afterDowngrade = await (await request.get(`/api/card?userId=${encodeURIComponent(userId)}`)).json();
    expect(afterDowngrade.user.tier).toBe('alap');

    // Év végi lejárati figyelmeztető (2026-12-28) + Január 2 nullázás
    await devCall(request, { action: 'set_time', isoDate: '2026-12-28T08:00:00Z' });
    await runCron(request);
    const expiryWarn = await devCall(request, { action: 'inspect_emails', userId });
    expect(expiryWarn.emails.some((e: any) => e.email_type.startsWith('loyalty_expiry_'))).toBeTruthy();

    await devCall(request, { action: 'set_time', isoDate: '2027-01-02T08:00:00Z' });
    await runCron(request);
    const afterExpire = await (await request.get(`/api/card?userId=${encodeURIComponent(userId)}`)).json();
    expect(afterExpire.user.points_balance).toBe(0);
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
    for (const route of ['/', '/kartya', '/foglalas', '/admin']) {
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
        serviceIds: ['mesotica-hyaluron'], // 17 500 Ft -> 875 pont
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
    expect(completeData.pointsAwarded).toBe(875);

    const ptsAfterComplete = await (await request.get(`/api/card?userId=${encodeURIComponent(userId)}`)).json();
    expect(ptsAfterComplete.user.points_balance).toBe(875);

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
});
