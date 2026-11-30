// functions/lib/cronRunner.ts
// Automatizált napi/óránkénti háttérfeladatok:
// 1. Születésnapi pontjóváírás + e-mail
// 2. 3 / 5 / 6 hónapos inaktivitás értesítők & szintvisszalépés
// 3. Év végi (dec 31) pontlejárati 3 értesítő & jan 1 nullázás
// 4. Foglalási emlékeztetők (2 hét, 1 hét, aznap)

import type { Env, TierKey } from './types';
import { RULES, TIER_SPECS, getOneTierLower } from './loyaltyRules';
import { addDaysISO, diffDaysISO, formatDateISO, getCurrentDate } from './time';
import { dispatchEmail, EmailTemplates } from './email';
import { LOYALTY_CONFIG } from '../../src/shared/loyaltyConfig';

export interface CronSummary {
  simulatedDate: string;
  birthdaysCredited: number;
  downgradeWarningsSent: number;
  downgradesApplied: number;
  expiryWarningsSent: number;
  pointsExpiredUsers: number;
  bookingRemindersSent: number;
}

export async function runScheduledTasks(db: D1Database, env: Env): Promise<CronSummary> {
  const now = await getCurrentDate(db, env);
  const todayIso = formatDateISO(now);
  const currentYear = now.getUTCFullYear();
  const currentMonthDay = todayIso.slice(5); // 'MM-DD'

  const summary: CronSummary = {
    simulatedDate: todayIso,
    birthdaysCredited: 0,
    downgradeWarningsSent: 0,
    downgradesApplied: 0,
    expiryWarningsSent: 0,
    pointsExpiredUsers: 0,
    bookingRemindersSent: 0,
  };

  // --- 1. SZÜLETÉSNAPI PONTOK & E-MAIL ---
  const bdayUsers = await db
    .prepare(
      `SELECT id, name, email, birth_date, points_balance, tier, birthday_bonus_year
       FROM users
       WHERE birth_date IS NOT NULL
         AND substr(birth_date, 6) = ?
         AND (birthday_bonus_year IS NULL OR birthday_bonus_year < ?)`
    )
    .bind(currentMonthDay, currentYear)
    .all<any>();

  for (const u of bdayUsers.results || []) {
    const tierKey = ((u.tier as TierKey) || 'alap') in TIER_SPECS ? (u.tier as TierKey) : 'alap';
    const bonus = TIER_SPECS[tierKey].birthdayBonus;
    const prevPts = Number(u.points_balance || 0);
    const newPts = prevPts + bonus;

    await db
      .prepare('UPDATE users SET points_balance = ?, birthday_bonus_year = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .bind(newPts, currentYear, u.id)
      .run();

    await db
      .prepare(
        `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, note)
         VALUES (?, 'Rendszer', 'BIRTHDAY_BONUS', ?, 0, ?, ?, ?, ?, ?)`
      )
      .bind(u.id, bonus, prevPts, newPts, tierKey, tierKey, `Születésnapi ajándékpont (${currentYear})`)
      .run();

    if (u.email) {
      const tpl = EmailTemplates.loyaltyBirthday(u.name, tierKey, bonus, newPts);
      await dispatchEmail(db, env, {
        to: u.email,
        userId: u.id,
        emailType: 'loyalty_birthday',
        subject: tpl.subject,
        html: tpl.html,
        dedupKey: `bday:${u.id}:${currentYear}`,
      });
    }
    summary.birthdaysCredited++;
  }

  // --- 2. INAKTIVITÁSI FIGYELMEZTETŐK (3 hó, 5 hó, 1 hét) & SZINTVISSZALÉPÉS (180 nap) ---
  const tierUsers = await db
    .prepare(
      `SELECT id, name, email, tier, total_spent, points_balance, last_eligible_visit_at, tier_downgraded_at
       FROM users
       WHERE tier != 'alap' AND last_eligible_visit_at IS NOT NULL`
    )
    .all<any>();

  for (const u of tierUsers.results || []) {
    const refIso = (u.tier_downgraded_at && u.tier_downgraded_at > u.last_eligible_visit_at
      ? u.tier_downgraded_at
      : u.last_eligible_visit_at
    ).slice(0, 10);

    const inactiveDays = diffDaysISO(todayIso, refIso);
    const currentTier = ((u.tier as TierKey) || 'alap') in TIER_SPECS ? (u.tier as TierKey) : 'alap';
    if (currentTier === 'alap') continue;

    if (inactiveDays >= RULES.downgradeThresholdDays) {
      const lowerTier = getOneTierLower(currentTier);
      const newMinSpent = TIER_SPECS[lowerTier].minSpent;
      const pts = Number(u.points_balance || 0);

      await db
        .prepare('UPDATE users SET tier = ?, total_spent = ?, tier_downgraded_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .bind(lowerTier, newMinSpent, todayIso, u.id)
        .run();

      await db
        .prepare(
          `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, note)
           VALUES (?, 'Rendszer', 'DOWNGRADE', 0, 0, ?, ?, ?, ?, ?)`
        )
        .bind(u.id, pts, pts, currentTier, lowerTier, `6 hónap inaktivitás miatti visszalépés (${inactiveDays} nap)`)
        .run();

      summary.downgradesApplied++;
      continue;
    }

    if (u.email) {
      let stage: '3m' | '5m' | '1w' | null = null;
      if (inactiveDays >= RULES.downgradeWarningDays[2]) stage = '1w';
      else if (inactiveDays >= RULES.downgradeWarningDays[1]) stage = '5m';
      else if (inactiveDays >= RULES.downgradeWarningDays[0]) stage = '3m';

      if (stage) {
        const tpl = EmailTemplates.loyaltyDowngradeWarning(u.name, currentTier, stage);
        const res = await dispatchEmail(db, env, {
          to: u.email,
          userId: u.id,
          emailType: `loyalty_downgrade_${stage}`,
          subject: tpl.subject,
          html: tpl.html,
          dedupKey: `downgrade:${u.id}:${refIso}:${stage}`,
        });
        if (res.logged) summary.downgradeWarningsSent++;
      }
    }
  }

  // --- 3. ÉV VÉGI PONTLEJÁRATI FIGYELMEZTETÉSEK & JAN 1 NULLÁZÁS ---
  // Figyelmeztetők: dec 31 előtt 45, 18, 4 nappal
  const dec31 = `${currentYear}-12-31`;
  const daysToDec31 = diffDaysISO(dec31, todayIso);

  let expiryStep = 0;
  if (daysToDec31 >= 0 && daysToDec31 <= 4) expiryStep = 3;
  else if (daysToDec31 >= 5 && daysToDec31 <= 18) expiryStep = 2;
  else if (daysToDec31 >= 19 && daysToDec31 <= 45) expiryStep = 1;

  if (expiryStep > 0) {
    const ptsUsers = await db
      .prepare('SELECT id, name, email, points_balance FROM users WHERE points_balance > 0 AND email IS NOT NULL')
      .all<any>();
    for (const u of ptsUsers.results || []) {
      const tpl = EmailTemplates.loyaltyExpiryWarning(u.name, Number(u.points_balance), Math.max(1, daysToDec31), expiryStep);
      const res = await dispatchEmail(db, env, {
        to: u.email,
        userId: u.id,
        emailType: `loyalty_expiry_${expiryStep}`,
        subject: tpl.subject,
        html: tpl.html,
        dedupKey: `expiry:${u.id}:${currentYear}:step${expiryStep}`,
      });
      if (res.logged) summary.expiryWarningsSent++;
    }
  }

  // Január 1. (vagy ha az új évben még maradtak tavalyról pontok, amik dec 31 előtt keletkeztek): nullázás
  const prevYearCutoff = `${currentYear}-01-01`;
  if (todayIso >= prevYearCutoff) {
    const expiredCandidates = await db
      .prepare(
        `SELECT u.id, u.points_balance, u.tier
         FROM users u
         WHERE u.points_balance > 0
           AND COALESCE(u.updated_at, u.created_at) < ?
           AND NOT EXISTS (
             SELECT 1 FROM points_log pl WHERE pl.user_id = u.id AND pl.action = 'EXPIRE' AND substr(pl.created_at, 1, 4) = ?
           )
           AND NOT EXISTS (
             SELECT 1 FROM points_log pl WHERE pl.user_id = u.id AND pl.action IN ('EARN','BIRTHDAY_BONUS','TIER_BONUS') AND substr(pl.created_at, 1, 10) >= ?
           )`
      )
      .bind(prevYearCutoff, String(currentYear), prevYearCutoff)
      .all<any>();

    for (const u of expiredCandidates.results || []) {
      const oldPts = Number(u.points_balance || 0);
      await db.prepare('UPDATE users SET points_balance = 0, updated_at = ? WHERE id = ?').bind(todayIso, u.id).run();
      await db
        .prepare(
          `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, note, created_at)
           VALUES (?, 'Rendszer', 'EXPIRE', ?, 0, ?, 0, ?, ?, ?, ?)`
        )
        .bind(u.id, -oldPts, oldPts, u.tier, u.tier, `Év végi (${currentYear - 1}.12.31.) pontlejárat`, todayIso)
        .run();
      summary.pointsExpiredUsers++;
    }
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
    if (createdDate === todayIso) continue; // A foglalás napján csak a visszaigazoló levél megy ki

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
    });
    if (res.logged) summary.bookingRemindersSent++;
  }

  return summary;
}
