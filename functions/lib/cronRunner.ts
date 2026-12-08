// functions/lib/cronRunner.ts
// Automatizált napi karbantartó Cron:
// 1. Születésnapi +500 pont (pontosan a születésnapon MM-DD egyezéskor, 60 napos lejárattal) + e-mail
// 2. 30 nappal a pontok lejárata előtt emlékeztető e-mail (point_lots alapján)
// 3. Lejárt pont-tételek törlése (szint CSÖKKENTÉSE NÉLKÜL!)
// 4. Foglalási emlékeztetők (2 hét, 1 hét, aznap)

import type { Env } from './types';
import { RULES } from './loyaltyRules';
import { creditBirthdayBonusIfEligible, reconcileUserBalance } from './loyaltyService';
import { addDaysISO, formatDateISO, getCurrentDate } from './time';
import { dispatchEmail, EmailTemplates } from './email';
import { LOYALTY_CONFIG } from '../../src/shared/loyaltyConfig';

export interface CronSummary {
  simulatedDate: string;
  birthdaysCredited: number;
  expiryWarningsSent: number;
  pointsExpiredUsers: number;
  bookingRemindersSent: number;
}

export async function runScheduledTasks(db: D1Database, env: Env): Promise<CronSummary> {
  const now = await getCurrentDate(db, env);
  const todayIso = formatDateISO(now);
  const currentYear = now.getUTCFullYear();
  const todayMMDD = todayIso.slice(5, 10); // 'MM-DD'

  const summary: CronSummary = {
    simulatedDate: todayIso,
    birthdaysCredited: 0,
    expiryWarningsSent: 0,
    pointsExpiredUsers: 0,
    bookingRemindersSent: 0,
  };

  // --- 1. SZÜLETÉSNAPI +500 PONT PONTOSAN A SZÜLETÉSNAPON ---
  const bdayUsers = await db
    .prepare(
      `SELECT * FROM users
       WHERE birth_date IS NOT NULL
         AND substr(birth_date, 6, 5) = ?
         AND (birthday_bonus_year IS NULL OR birthday_bonus_year < ?)`
    )
    .bind(todayMMDD, currentYear)
    .all<any>();

  for (const u of bdayUsers.results || []) {
    const credited = await creditBirthdayBonusIfEligible(db, env, u, todayIso);
    if (credited) summary.birthdaysCredited++;
  }

  // --- 2. 30 NAPPAL A LEJÁRAT ELŐTTI EMLÉKEZTETŐ (point_lots) ---
  const warnLimitIso = addDaysISO(todayIso, RULES.expiryReminderDaysBefore);
  const expiringLots = await db
    .prepare(
      `SELECT pl.*, u.name as user_name, u.email as user_email
       FROM point_lots pl
       JOIN users u ON u.id = pl.user_id
       WHERE pl.remaining_points > 0
         AND pl.expires_at >= ?
         AND pl.expires_at <= ?
         AND pl.expiry_notified_at IS NULL
         AND u.email IS NOT NULL`
    )
    .bind(todayIso, warnLimitIso)
    .all<any>();

  // Csoportosítsuk (user_id, expires_at) szerint, hogy ha egy napon több tétel jár le, egy szép összevont levelet kapjon
  const grouped = new Map<string, { userId: string; name: string; email: string; expiresAt: string; pts: number; lotIds: number[] }>();
  for (const lot of expiringLots.results || []) {
    const key = `${lot.user_id}::${lot.expires_at}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.pts += Number(lot.remaining_points);
      existing.lotIds.push(lot.id);
    } else {
      grouped.set(key, {
        userId: lot.user_id,
        name: lot.user_name,
        email: lot.user_email,
        expiresAt: lot.expires_at,
        pts: Number(lot.remaining_points),
        lotIds: [lot.id],
      });
    }
  }

  for (const grp of grouped.values()) {
    const tpl = EmailTemplates.loyaltyExpiry30d(grp.name, grp.pts, grp.expiresAt);
    const res = await dispatchEmail(db, env, {
      to: grp.email,
      userId: grp.userId,
      emailType: 'loyalty_expiry_30d',
      subject: tpl.subject,
      html: tpl.html,
      dedupKey: `expiry30:${grp.userId}:${grp.expiresAt}`,
      isMarketing: false, // Szolgáltatási tájékoztatás
    });
    for (const lid of grp.lotIds) {
      await db.prepare('UPDATE point_lots SET expiry_notified_at = ? WHERE id = ?').bind(todayIso, lid).run();
    }
    if (res.logged) summary.expiryWarningsSent++;
  }

  // --- 3. LEJÁRT PONT-TÉTELEK TÖRLÉSE (A HŰSÉGSZINT VÁLTOZATLAN MARAD!) ---
  const expiredLots = await db
    .prepare(
      `SELECT id, user_id, remaining_points, expires_at, source_type
       FROM point_lots
       WHERE remaining_points > 0 AND expires_at < ?`
    )
    .bind(todayIso)
    .all<any>();

  const affectedUsers = new Set<string>();
  const expiredByUser = new Map<string, number>();

  for (const lot of expiredLots.results || []) {
    const lost = Number(lot.remaining_points);
    await db.prepare('UPDATE point_lots SET remaining_points = 0 WHERE id = ?').bind(lot.id).run();
    affectedUsers.add(lot.user_id);
    expiredByUser.set(lot.user_id, (expiredByUser.get(lot.user_id) || 0) + lost);
  }

  for (const uid of affectedUsers) {
    const userRow = await db.prepare('SELECT points_balance, tier FROM users WHERE id = ?').bind(uid).first<any>();
    const prevBal = Number(userRow?.points_balance || 0);
    const lostTotal = expiredByUser.get(uid) || 0;
    const newBal = await reconcileUserBalance(db, uid, todayIso);

    await db
      .prepare(
        `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, note, created_at)
         VALUES (?, 'Rendszer', 'EXPIRE', ?, 0, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        uid,
        -lostTotal,
        prevBal,
        newBal,
        userRow?.tier || 'alap',
        userRow?.tier || 'alap',
        `Lejárt pontok törlése (${lostTotal} pont — a hűségszint megmaradt)`,
        todayIso
      )
      .run();

    summary.pointsExpiredUsers++;
  }

  // --- 4. FOGLALÁSI EMLÉKEZTETŐK (2 hét, 1 hét, aznap) ---
  const target14 = addDaysISO(todayIso, 14);
  const target7 = addDaysISO(todayIso, 7);
  const target0 = todayIso;

  const upcomingBookings = await db
    .prepare(
      `SELECT b.*, s.name as staff_name
       FROM bookings b
       LEFT JOIN staff s ON s.id = b.staff_id
       WHERE b.status = 'confirmed' AND b.booking_date IN (?, ?, ?)`
    )
    .bind(target14, target7, target0)
    .all<any>();

  for (const b of upcomingBookings.results || []) {
    const createdDate = (b.created_at || '').slice(0, 10);
    if (createdDate === todayIso) continue;

    let kind: '2w' | '1w' | 'day' | null = null;
    if (b.booking_date === target0) kind = 'day';
    else if (b.booking_date === target7) kind = '1w';
    else if (b.booking_date === target14) kind = '2w';

    if (!kind || !b.guest_email) continue;

    const itemsRows = await db
      .prepare('SELECT service_name FROM booking_items WHERE booking_id = ?')
      .bind(b.id)
      .all<{ service_name: string }>();
    const servicesList = (itemsRows.results || []).map((r) => r.service_name);

    const tpl = EmailTemplates.bookingEmail(kind, {
      guestName: b.guest_name,
      staffName: b.staff_name || 'Szakemberünk',
      bookingDate: b.booking_date,
      startTime: b.start_time,
      endTime: b.end_time,
      servicesList,
      totalPrice: Number(b.total_price || 0),
      googleReviewUrl: LOYALTY_CONFIG.googleReviewUrl,
    });

    const res = await dispatchEmail(db, env, {
      to: b.guest_email,
      userId: b.user_id,
      bookingId: b.id,
      emailType: `booking_reminder_${kind}`,
      subject: tpl.subject,
      html: tpl.html,
      dedupKey: `booking_rem:${b.id}:${kind}`,
      isMarketing: false,
    });
    if (res.logged) summary.bookingRemindersSent++;
  }

  return summary;
}
