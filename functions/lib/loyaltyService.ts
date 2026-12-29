// functions/lib/loyaltyService.ts
// Tranzakciós FIFO Pont-tétel Motor:
// - Pontjóváírás 24 hónapos lejárati tétellel (100 Ft = 1 pt)
// - Pontbeváltás FIFO sorrendben (legrégebben lejáró pont fogy először!)
// - Összesített gyűjtőpont alapú szintlépés (visszasorolás nélkül!)
// - "Közel a szintlépéshez" (<= 300 pt, 30 napos cooldown, marketing opt-in)
// - Születésnapi +500 pt (60 napos lejárat) és Manuális Admin korrekció

import type { Env, TierKey } from './types';
import { dispatchEmail, EmailTemplates } from './email';
import {
  RULES,
  TIER_LIST,
  TIER_SPECS,
  calculateEarnedPoints,
  evaluateRedemption,
  getNextTierInfo,
  getTierForLifetimePoints,
} from './loyaltyRules';
import { addDaysISO, addMonthsISO, diffDaysISO, formatDateISO, getCurrentDate } from './time';

const PUBLIC_UNSUB_BASE = 'https://szazszorszep-kozmetika.hu/api/auth/unsubscribe?token=';

export async function reconcileUserBalance(db: D1Database, userId: string, todayIso: string): Promise<number> {
  const row = await db
    .prepare('SELECT COALESCE(SUM(remaining_points), 0) as total FROM point_lots WHERE user_id = ? AND remaining_points > 0 AND expires_at >= ?')
    .bind(userId, todayIso)
    .first<{ total: number }>();
  const bal = Number(row?.total || 0);
  await db.prepare('UPDATE users SET points_balance = ? WHERE id = ?').bind(bal, userId).run();
  return bal;
}

export async function creditPointsForTreatment(
  db: D1Database,
  env: Env,
  input: {
    userId: string;
    paidCashHuf: number;
    isEligible: boolean;
    serviceId?: string | null;
    serviceName: string;
    bookingId?: string | null;
    adminName: string;
    note?: string;
  }
) {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(input.userId).first<any>();
  if (!user) throw new Error('A vendég nem található!');

  const now = await getCurrentDate(db, env);
  const todayIso = formatDateISO(now);

  const oldBalance = await reconcileUserBalance(db, user.id, todayIso);
  const oldLifetime = Number(user.lifetime_earned_points || 0);
  const oldSpent = Number(user.total_spent || 0);
  const oldTier = ((user.tier as TierKey) || 'alap') in TIER_SPECS ? (user.tier as TierKey) : 'alap';

  if (!input.isEligible) {
    await db
      .prepare(
        `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_id, service_name, booking_id, note, created_at)
         VALUES (?, ?, 'ADJUST', 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        user.id,
        input.adminName,
        oldBalance,
        oldBalance,
        oldTier,
        oldTier,
        input.serviceId || null,
        input.serviceName,
        input.bookingId || null,
        input.note || 'Kizárt kezelés (dióda lézer / esztétika / termék) – nem jár pont',
        todayIso
      )
      .run();

    return {
      pointsEarned: 0,
      newBalance: oldBalance,
      lifetimeEarnedPoints: oldLifetime,
      oldTier,
      newTier: oldTier,
      user,
    };
  }

  const earned = calculateEarnedPoints(input.paidCashHuf, true);
  const expiresAt = addMonthsISO(todayIso, RULES.treatmentPointValidityMonths);

  if (earned > 0) {
    await db
      .prepare(
        `INSERT INTO point_lots (user_id, source_type, initial_points, remaining_points, earned_at, expires_at, service_id, service_name, booking_id)
         VALUES (?, 'TREATMENT', ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        user.id,
        earned,
        earned,
        todayIso,
        expiresAt,
        input.serviceId || null,
        input.serviceName,
        input.bookingId || null
      )
      .run();
  }

  const newLifetime = oldLifetime + earned;
  const newSpent = oldSpent + Math.max(0, Math.round(input.paidCashHuf));
  const computedTier = getTierForLifetimePoints(newLifetime);
  // Soha nem soroljuk vissza a már elért szintet!
  const effectiveNewTier: TierKey =
    TIER_LIST.indexOf(computedTier) > TIER_LIST.indexOf(oldTier) ? computedTier : oldTier;

  const newBalance = await reconcileUserBalance(db, user.id, todayIso);

  await db
    .prepare(
      `UPDATE users
       SET points_balance = ?,
           total_spent = ?,
           lifetime_earned_points = ?,
           tier = ?,
           last_eligible_visit_at = ?,
           updated_at = ?
       WHERE id = ?`
    )
    .bind(newBalance, newSpent, newLifetime, effectiveNewTier, todayIso, todayIso, user.id)
    .run();

  await db
    .prepare(
      `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_id, service_name, booking_id, note, created_at)
       VALUES (?, ?, 'EARN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      user.id,
      input.adminName,
      earned,
      Math.round(input.paidCashHuf),
      oldBalance,
      newBalance,
      oldTier,
      effectiveNewTier,
      input.serviceId || null,
      input.serviceName,
      input.bookingId || null,
      input.note || `${input.paidCashHuf.toLocaleString('hu-HU')} Ft kifizetés (lejárat: ${expiresAt})`,
      todayIso
    )
    .run();

  const nextInfo = getNextTierInfo(effectiveNewTier, newLifetime);

  if (user.email) {
    if (effectiveNewTier !== oldTier) {
      // Szintlépés gratuláció (egyszer az adott szintre lépéskor)
      const upTpl = EmailTemplates.loyaltyTierUp(user.name, effectiveNewTier);
      await dispatchEmail(db, env, {
        to: user.email,
        userId: user.id,
        bookingId: input.bookingId || null,
        emailType: 'loyalty_tier_up',
        subject: upTpl.subject,
        html: upTpl.html,
        dedupKey: `tier_up:${user.id}:${effectiveNewTier}`,
        isMarketing: false,
      });
    } else if (earned > 0) {
      // Pontjóváírás értesítő (szolgáltatási)
      const ptTpl = EmailTemplates.loyaltyPointsAdded(
        user.name,
        earned,
        newBalance,
        input.serviceName,
        effectiveNewTier,
        expiresAt,
        nextInfo.remainingPoints,
        nextInfo.nextTier ? nextInfo.nextTier.label : null
      );
      await dispatchEmail(db, env, {
        to: user.email,
        userId: user.id,
        bookingId: input.bookingId || null,
        emailType: 'loyalty_points_added',
        subject: ptTpl.subject,
        html: ptTpl.html,
        isMarketing: false,
      });
    }

    // "Közel a szintlépéshez": <= 300 pont hiányzik, max 30 naponta egyszer, CSAK marketing hozzájárulással!
    if (
      nextInfo.nextTier &&
      nextInfo.remainingPoints > 0 &&
      nextInfo.remainingPoints <= RULES.nearTierThresholdPoints &&
      Number(user.marketing_opt_in) === 1
    ) {
      const lastNear = await db
        .prepare("SELECT created_at FROM email_logs WHERE user_id = ? AND email_type = 'loyalty_near_tier' ORDER BY id DESC LIMIT 1")
        .bind(user.id)
        .first<{ created_at: string }>();

      const daysSinceLastNear = lastNear?.created_at
        ? diffDaysISO(todayIso, lastNear.created_at.slice(0, 10))
        : 999;

      if (daysSinceLastNear >= RULES.nearTierCooldownDays) {
        const unsubUrl = user.unsubscribe_token ? `${PUBLIC_UNSUB_BASE}${user.unsubscribe_token}` : undefined;
        const nearTpl = EmailTemplates.loyaltyNearTier(user.name, nextInfo.remainingPoints, nextInfo.nextTier.label, unsubUrl);
        await dispatchEmail(db, env, {
          to: user.email,
          userId: user.id,
          emailType: 'loyalty_near_tier',
          subject: nearTpl.subject,
          html: nearTpl.html,
          dedupKey: `near_tier:${user.id}:${todayIso.slice(0, 7)}:${nextInfo.nextTier.key}`,
          isMarketing: true,
          marketingOptIn: true,
          unsubscribeToken: user.unsubscribe_token,
        });
      }
    }
  }

  const updatedUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();
  return {
    pointsEarned: earned,
    newBalance,
    lifetimeEarnedPoints: newLifetime,
    oldTier,
    newTier: effectiveNewTier,
    expiresAt,
    user: updatedUser,
  };
}

export async function redeemPointsFIFO(
  db: D1Database,
  env: Env,
  input: {
    userId: string;
    pointsToRedeem: number;
    treatmentListPrice: number;
    isRedeemableService: boolean;
    serviceId?: string | null;
    serviceName: string;
    bookingId?: string | null;
    adminName: string;
  }
) {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(input.userId).first<any>();
  if (!user) throw new Error('A vendég nem található!');

  const now = await getCurrentDate(db, env);
  const todayIso = formatDateISO(now);
  const currentBalance = await reconcileUserBalance(db, user.id, todayIso);

  const check = evaluateRedemption(
    currentBalance,
    input.treatmentListPrice,
    input.isRedeemableService,
    input.pointsToRedeem
  );

  if (!check.allowed) {
    throw new Error(check.reason || 'A pontbeváltás nem engedélyezett.');
  }

  let toDeduct = Math.floor(input.pointsToRedeem);
  const activeLots = await db
    .prepare(
      `SELECT id, source_type, remaining_points, expires_at
       FROM point_lots
       WHERE user_id = ? AND remaining_points > 0 AND expires_at >= ?
       ORDER BY expires_at ASC, id ASC`
    )
    .bind(user.id, todayIso)
    .all<any>();

  const consumedSummary: string[] = [];
  for (const lot of activeLots.results || []) {
    if (toDeduct <= 0) break;
    const take = Math.min(toDeduct, Number(lot.remaining_points));
    const newRem = Number(lot.remaining_points) - take;
    await db.prepare('UPDATE point_lots SET remaining_points = ? WHERE id = ?').bind(newRem, lot.id).run();
    consumedSummary.push(`${take} pt (${lot.source_type === 'BIRTHDAY' ? 'szülinap' : 'kezelés'}, lejár: ${lot.expires_at})`);
    toDeduct -= take;
  }

  const newBalance = await reconcileUserBalance(db, user.id, todayIso);
  const discountHuf = input.pointsToRedeem * RULES.pointValueHuf;
  const newRedeemedCount = Number(user.rewards_redeemed || 0) + 1;

  await db
    .prepare('UPDATE users SET rewards_redeemed = ?, updated_at = ? WHERE id = ?')
    .bind(newRedeemedCount, todayIso, user.id)
    .run();

  await db
    .prepare(
      `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_id, service_name, booking_id, note, created_at)
       VALUES (?, ?, 'REDEEM', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      user.id,
      input.adminName,
      -input.pointsToRedeem,
      currentBalance,
      newBalance,
      user.tier,
      user.tier,
      input.serviceId || null,
      input.serviceName,
      input.bookingId || null,
      `Pontbeváltás (-${discountHuf.toLocaleString('hu-HU')} Ft, lejárati sorrendben): ${consumedSummary.join(', ')}`,
      todayIso
    )
    .run();

  if (user.email) {
    const redTpl = EmailTemplates.loyaltyRedeemConfirmation(
      user.name,
      input.pointsToRedeem,
      discountHuf,
      newBalance,
      input.serviceName
    );
    await dispatchEmail(db, env, {
      to: user.email,
      userId: user.id,
      bookingId: input.bookingId || null,
      emailType: 'loyalty_redeem',
      subject: redTpl.subject,
      html: redTpl.html,
      isMarketing: false,
    });
  }

  const updatedUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();
  return {
    redeemedPoints: input.pointsToRedeem,
    discountHuf,
    newBalance,
    consumedSummary,
    user: updatedUser,
  };
}

export async function creditBirthdayBonusIfEligible(db: D1Database, env: Env, user: any, todayIso: string): Promise<boolean> {
  const currentYear = Number(todayIso.slice(0, 4));
  const todayMMDD = todayIso.slice(5, 10);
  if (!user.birth_date || user.birth_date.slice(5, 10) !== todayMMDD) return false;
  if (user.birthday_bonus_year && Number(user.birthday_bonus_year) >= currentYear) return false;

  const bonus = RULES.birthdayBonusPoints; // Egységesen 500 pont (2 500 Ft)
  const expiresAt = addDaysISO(todayIso, RULES.birthdayBonusValidityDays);
  const oldBalance = await reconcileUserBalance(db, user.id, todayIso);

  await db
    .prepare(
      `INSERT INTO point_lots (user_id, source_type, initial_points, remaining_points, earned_at, expires_at, service_name)
       VALUES (?, 'BIRTHDAY', ?, ?, ?, ?, 'Születésnapi ajándékpont')`
    )
    .bind(user.id, bonus, bonus, todayIso, expiresAt)
    .run();

  const newBalance = await reconcileUserBalance(db, user.id, todayIso);

  await db
    .prepare('UPDATE users SET birthday_bonus_year = ?, updated_at = ? WHERE id = ?')
    .bind(currentYear, todayIso, user.id)
    .run();

  await db
    .prepare(
      `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_name, note, created_at)
       VALUES (?, 'Rendszer', 'BIRTHDAY_BONUS', ?, 0, ?, ?, ?, ?, 'Születésnapi bónusz', ?, ?)`
    )
    .bind(
      user.id,
      bonus,
      oldBalance,
      newBalance,
      user.tier,
      user.tier,
      `Születésnapi +500 pont (2 500 Ft), érvényes ${expiresAt}-ig (szintlépésbe nem számít)`,
      todayIso
    )
    .run();

  if (user.email) {
    const tpl = EmailTemplates.loyaltyBirthday(user.name, newBalance, expiresAt);
    await dispatchEmail(db, env, {
      to: user.email,
      userId: user.id,
      emailType: 'loyalty_birthday',
      subject: tpl.subject,
      html: tpl.html,
      dedupKey: `bday:${user.id}:${currentYear}`,
      isMarketing: false,
    });
  }

  return true;
}
