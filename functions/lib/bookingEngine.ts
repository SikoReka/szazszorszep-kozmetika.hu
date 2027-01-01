// functions/lib/bookingEngine.ts
// Időpont-számító és ütközésvédelmi motor:
// - Max 60 nap előre (2 hónap)
// - Ünnepnapok (zöld) és Szabadságok (piros) kizárása
// - Kezelés-specifikus külön napok (pl. dióda lézer vasárnap, Csilla esztétika szombat)
// - Szakember dupla-foglalás tiltás
// - Kizárási csoport (exclusive_group pl. EMS vs Masszázs ütközés tiltása az egész szalonban!)

import { addDaysISO, getBudapestParts, getCurrentDate, getDayOfWeekFromISO, minutesToTime, timeToMinutes } from './time';
import { RULES } from './loyaltyRules';
import type { Env } from './types';

export interface SlotComputationResult {
  available: boolean;
  reason?: string;
  date: string;
  staffId: string;
  totalDurationMin: number;
  totalPrice: number;
  slots: string[];
  dayStatus: 'open' | 'holiday' | 'vacation' | 'closed' | 'special_open' | 'out_of_range';
  dayTitle?: string;
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export async function computeAvailableSlots(
  db: D1Database,
  env: Env,
  params: { date: string; staffId: string; serviceIds: string[] }
): Promise<SlotComputationResult> {
  const { date, staffId, serviceIds } = params;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { available: false, reason: 'Érvénytelen dátumformátum.', date, staffId, totalDurationMin: 0, totalPrice: 0, slots: [], dayStatus: 'out_of_range' };
  }

  if (!serviceIds || serviceIds.length === 0) {
    return { available: false, reason: 'Válassz ki legalább egy kezelést!', date, staffId, totalDurationMin: 0, totalPrice: 0, slots: [], dayStatus: 'closed' };
  }

  const now = await getCurrentDate(db, env);
  const bpNow = getBudapestParts(now);
  const todayIso = bpNow.dateIso;
  const maxDateIso = addDaysISO(todayIso, RULES.maxAdvanceBookingDays);

  if (date < todayIso) {
    return { available: false, reason: 'Múltbeli dátumra nem lehet foglalni.', date, staffId, totalDurationMin: 0, totalPrice: 0, slots: [], dayStatus: 'out_of_range' };
  }
  if (date > maxDateIso) {
    return {
      available: false,
      reason: `Legfeljebb 2 hónapra (${RULES.maxAdvanceBookingDays} napra, ${maxDateIso}-ig) előre lehet időpontot foglalni!`,
      date,
      staffId,
      totalDurationMin: 0,
      totalPrice: 0,
      slots: [],
      dayStatus: 'out_of_range',
    };
  }

  // Szolgáltatások lekérése
  const placeholders = serviceIds.map(() => '?').join(',');
  const svcRows = await db
    .prepare(`SELECT * FROM services WHERE id IN (${placeholders}) AND active = 1`)
    .bind(...serviceIds)
    .all<any>();
  const services = svcRows.results || [];
  if (services.length !== serviceIds.length) {
    return { available: false, reason: 'Egy vagy több kiválasztott kezelés nem található.', date, staffId, totalDurationMin: 0, totalPrice: 0, slots: [], dayStatus: 'closed' };
  }

  // Ellenőrizzük, hogy a választott szakember végzi-e az összes kiválasztott kezelést
  const staffSvcRows = await db
    .prepare(`SELECT service_id FROM staff_services WHERE staff_id = ? AND service_id IN (${placeholders})`)
    .bind(staffId, ...serviceIds)
    .all<{ service_id: string }>();
  if ((staffSvcRows.results || []).length !== serviceIds.length) {
    return { available: false, reason: 'A választott szakember nem végzi mindegyik kiválasztott kezelést.', date, staffId, totalDurationMin: 0, totalPrice: 0, slots: [], dayStatus: 'closed' };
  }

  const totalDurationMin = services.reduce((acc, s) => acc + Number(s.duration_min), 0);
  const totalPrice = services.reduce((acc, s) => acc + Number(s.price), 0);
  const cartExclusiveGroups = new Set<string>(
    services.map((s) => s.exclusive_group).filter(Boolean)
  );

  // Naptár kivételek lekérése erre a napra
  const ovRows = await db
    .prepare('SELECT * FROM calendar_overrides WHERE override_date = ?')
    .bind(date)
    .all<any>();
  const overrides = ovRows.results || [];

  // 1. Ünnepnap ellenőrzés (zöld)
  const holiday = overrides.find((o) => o.type === 'holiday' && (!o.staff_id || o.staff_id === staffId));
  if (holiday) {
    return {
      available: false,
      reason: `Ünnepnap (${holiday.title}) – a szalon ezen a napon zárva tart.`,
      date,
      staffId,
      totalDurationMin,
      totalPrice,
      slots: [],
      dayStatus: 'holiday',
      dayTitle: holiday.title,
    };
  }

  // 2. Szabadság ellenőrzés (piros)
  const vacation = overrides.find((o) => o.type === 'vacation' && (!o.staff_id || o.staff_id === staffId));
  if (vacation) {
    return {
      available: false,
      reason: `Szabadság (${vacation.title}) – ezen a napon nincs rendelés.`,
      date,
      staffId,
      totalDurationMin,
      totalPrice,
      slots: [],
      dayStatus: 'vacation',
      dayTitle: vacation.title,
    };
  }

  // 3. Kezelés-specifikus egyedi napok (pl. dióda lézer vasárnap, esztétika szombat)
  const specificServices = services.filter((s) => s.schedule_mode === 'specific_dates');
  const specialOpens = overrides.filter((o) => o.type === 'special_open_day' && o.staff_id === staffId);

  let workStartMin: number | null = null;
  let workEndMin: number | null = null;
  let dayStatus: SlotComputationResult['dayStatus'] = 'open';
  let dayTitle: string | undefined;

  if (specificServices.length > 0) {
    // Minden specific_dates kezelés kategóriájára kell érvényes special_open_day!
    const matchingSpecial = specialOpens.find((sp) =>
      specificServices.every((s) => !sp.service_category || sp.service_category === s.category)
    );
    if (!matchingSpecial) {
      const catNames = specificServices.map((s) => s.category === 'lezer' ? 'dióda lézeres' : s.category === 'esztetika' ? 'esztétikai' : s.name).join(', ');
      return {
        available: false,
        reason: `Ez a kezelés (${catNames}) kizárólag előre meghirdetett kiemelt napokon foglalható!`,
        date,
        staffId,
        totalDurationMin,
        totalPrice,
        slots: [],
        dayStatus: 'closed',
      };
    }
    workStartMin = timeToMinutes(matchingSpecial.start_time || '09:00');
    workEndMin = timeToMinutes(matchingSpecial.end_time || '16:00');
    dayStatus = 'special_open';
    dayTitle = matchingSpecial.title;
  } else {
    // Normál kezelések: megnézzük, van-e heti munkarend vagy külön nyitvatartás
    const dow = getDayOfWeekFromISO(date);
    const weekly = await db
      .prepare('SELECT * FROM staff_weekly_schedules WHERE staff_id = ? AND day_of_week = ? AND active = 1')
      .bind(staffId, dow)
      .first<any>();

    if (weekly) {
      workStartMin = timeToMinutes(weekly.start_time);
      workEndMin = timeToMinutes(weekly.end_time);
    } else if (specialOpens.length > 0) {
      workStartMin = timeToMinutes(specialOpens[0].start_time || '09:00');
      workEndMin = timeToMinutes(specialOpens[0].end_time || '16:00');
      dayStatus = 'special_open';
      dayTitle = specialOpens[0].title;
    } else {
      return {
        available: false,
        reason: 'Ezen a napon a választott szakember nem dolgozik.',
        date,
        staffId,
        totalDurationMin,
        totalPrice,
        slots: [],
        dayStatus: 'closed',
      };
    }
  }

  // 4. Meglévő aktív foglalások lekérése erre a napra (egész szalonból az exclusive_group miatt!)
  const bookingsRows = await db
    .prepare(
      `SELECT b.id, b.staff_id, b.start_time, b.end_time
       FROM bookings b
       WHERE b.booking_date = ? AND b.status IN ('confirmed', 'completed')`
    )
    .bind(date)
    .all<any>();
  const dayBookings = bookingsRows.results || [];

  const exclusiveIntervals: Array<{ start: number; end: number }> = [];
  if (cartExclusiveGroups.size > 0 && dayBookings.length > 0) {
    const bIds = dayBookings.map((b) => b.id);
    const bPlace = bIds.map(() => '?').join(',');
    const itemRows = await db
      .prepare(`SELECT booking_id, exclusive_group FROM booking_items WHERE booking_id IN (${bPlace}) AND exclusive_group IS NOT NULL`)
      .bind(...bIds)
      .all<any>();
    const conflictedBookingIds = new Set<string>(
      (itemRows.results || [])
        .filter((it) => cartExclusiveGroups.has(it.exclusive_group))
        .map((it) => it.booking_id)
    );
    for (const b of dayBookings) {
      if (conflictedBookingIds.has(b.id)) {
        exclusiveIntervals.push({ start: timeToMinutes(b.start_time), end: timeToMinutes(b.end_time) });
      }
    }
  }

  const staffIntervals = dayBookings
    .filter((b) => b.staff_id === staffId)
    .map((b) => ({ start: timeToMinutes(b.start_time), end: timeToMinutes(b.end_time) }));

  let sameDayLeadMin = 120; // Alapértelmezett: 2 órával korábban lehessen még aznapra foglalni
  if (date === todayIso) {
    try {
      const leadRow = await db
        .prepare("SELECT value FROM app_settings WHERE key = 'same_day_min_lead_minutes'")
        .first<{ value: string }>();
      if (leadRow && leadRow.value !== undefined && !Number.isNaN(Number(leadRow.value))) {
        sameDayLeadMin = Math.max(0, Number(leadRow.value));
      }
    } catch {
      // Alapértelmezett puffer marad
    }
  }
  const minAllowedStartToday = date === todayIso ? bpNow.minutesOfDay + sameDayLeadMin : -1;

  // 5. Idősávok legenerálása 15 perces lépésközzel
  const slots: string[] = [];
  for (let start = workStartMin; start + totalDurationMin <= workEndMin; start += 15) {
    if (date === todayIso && start < minAllowedStartToday) continue;
    const end = start + totalDurationMin;

    // Ütközik-e a szakember saját foglalásával?
    const staffBusy = staffIntervals.some((iv) => intervalsOverlap(start, end, iv.start, iv.end));
    if (staffBusy) continue;

    // Ütközik-e kizáró csoporttal (pl. EMS vs Masszázs)?
    const groupBusy = exclusiveIntervals.some((iv) => intervalsOverlap(start, end, iv.start, iv.end));
    if (groupBusy) continue;

    slots.push(minutesToTime(start));
  }

  return {
    available: slots.length > 0,
    reason: slots.length === 0 ? 'Ezen a napon sajnos már nincs elegendő összefüggő szabad hely.' : undefined,
    date,
    staffId,
    totalDurationMin,
    totalPrice,
    slots,
    dayStatus,
    dayTitle,
  };
}
