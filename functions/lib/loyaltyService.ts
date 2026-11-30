// functions/lib/loyaltyService.ts
// Tranzakciós pontjóváírás, beváltás, szintlépés és sztornó motor (Admin + Foglalás lezárás közös magja)

import type { Env, TierKey } from './types';
import { dispatchEmail, EmailTemplates } from './email';
import {
  TIER_LIST,
  TIER_SPECS,
  calculateEarnedPoints,
  computeLevelUpBonus,
  evaluateRedemption,
  getNextTierInfo,
  getTierForSpent,
} from './loyaltyRules';
import { formatDateISO, getCurrentDate } from './time';

export interface EarnPointsInput {
  userId: string;
  paidAmountHuf: number;
  isEligible: boolean;
  serviceId?: string | null;
  serviceName: string;
  bookingId?: string | null;
  adminName: string;
  note?: string;
}

export interface EarnPointsResult {
  pointsEarned: number;
  levelUpBonus: number;
  newBalance: number;
  oldTier: TierKey;
  newTier: TierKey;
  totalSpent: number;
  user: any;
}

export async function creditPointsForTreatment(
  db: D1Database,
  env: Env,
  input: EarnPointsInput
): Promise<EarnPointsResult> {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(input.userId).first<any>();
  if (!user) {
    throw new Error('A vendég nem található a hűségrendszerben!');
  }

  const now = await getCurrentDate(db, env);
  const todayIso = formatDateISO(now);

  const oldPts = Number(user.points_balance || 0);
  const oldSpent = Number(user.total_spent || 0);
  const oldTier = ((user.tier as TierKey) || 'alap') in TIER_SPECS ? (user.tier as TierKey) : 'alap';

  if (!input.isEligible) {
    // Dióda lézer és esztétika esetén 0 pont jár
    await db
      .prepare(
        `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_id, service_name, booking_id, note, created_at)
         VALUES (?, ?, 'ADJUST', 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        user.id,
        input.adminName,
        oldPts,
        oldPts,
        oldTier,
        oldTier,
        input.serviceId || null,
        input.serviceName,
        input.bookingId || null,
        input.note || 'Kizárt kezelés (dióda lézer / esztétika) – nem jár pontjóváírás',
        todayIso
      )
      .run();

    return {
      pointsEarned: 0,
      levelUpBonus: 0,
      newBalance: oldPts,
      oldTier,
      newTier: oldTier,
      totalSpent: oldSpent,
      user,
    };
  }

  const earned = calculateEarnedPoints(input.paidAmountHuf, true);
  const newSpent = oldSpent + Math.max(0, Math.round(input.paidAmountHuf));
  const computedTier = getTierForSpent(newSpent);

  // Ha magasabb szintre lép, adjuk a szintlépési bónuszt (de sose lépjünk vissza itt)
  const effectiveNewTier: TierKey =
    TIER_LIST.indexOf(computedTier) > TIER_LIST.indexOf(oldTier) ? computedTier : oldTier;
  const levelUpBonus = computeLevelUpBonus(oldTier, effectiveNewTier);

  const afterEarnPts = oldPts + earned;
  const finalPts = afterEarnPts + levelUpBonus;

  await db
    .prepare(
      `UPDATE users
       SET points_balance = ?,
           total_spent = ?,
           tier = ?,
           last_eligible_visit_at = ?,
           updated_at = ?
       WHERE id = ?`
    )
    .bind(finalPts, newSpent, effectiveNewTier, todayIso, todayIso, user.id)
    .run();

  if (earned > 0) {
    await db
      .prepare(
        `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_id, service_name, booking_id, note, created_at)
         VALUES (?, ?, 'EARN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        user.id,
        input.adminName,
        earned,
        Math.round(input.paidAmountHuf),
        oldPts,
        afterEarnPts,
        oldTier,
        effectiveNewTier,
        input.serviceId || null,
        input.serviceName,
        input.bookingId || null,
        input.note || `Kezelés jóváírás (${input.paidAmountHuf.toLocaleString('hu-HU')} Ft)`,
        todayIso
      )
      .run();
  }

  if (levelUpBonus > 0) {
    await db
      .prepare(
        `INSERT INTO points_log (user_id, admin_name, action, points_delta, spent_delta, previous_points, new_points, previous_tier, new_tier, service_id, service_name, booking_id, note, created_at)
         VALUES (?, ?, 'TIER_BONUS', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        user.id,
        'Rendszer',
        levelUpBonus,
        afterEarnPts,
        finalPts,
        oldTier,
        effectiveNewTier,
        input.serviceId || null,
        input.serviceName,
        input.bookingId || null,
        `Szintlépési ajándékpont (${TIER_SPECS[effectiveNewTier].label})`,
        todayIso
      )
      .run();
  }

  const nextInfo = getNextTierInfo(effectiveNewTier, newSpent);

  if (user.email) {
    if (earned > 0) {
      const ptTpl = EmailTemplates.loyaltyPointsAdded(
        user.name,
        earned,
        finalPts,
        input.serviceName,
        effectiveNewTier,
        nextInfo.remainingHuf,
        nextInfo.nextTier ? nextInfo.nextTier.label : null
      );
      await dispatchEmail(db, env, {
        to: user.email,
        userId: user.id,
        bookingId: input.bookingId || null,
        emailType: 'loyalty_points_added',
        subject: ptTpl.subject,
        html: ptTpl.html,
      });
    }

    if (levelUpBonus > 0 && effectiveNewTier !== oldTier) {
      const upTpl = EmailTemplates.loyaltyTierUp(
        user.name,
        effectiveNewTier,
        levelUpBonus,
        finalPts,
        nextInfo.remainingHuf,
        nextInfo.nextTier ? nextInfo.nextTier.label : null
      );
      await dispatchEmail(db, env, {
        to: user.email,
        userId: user.id,
        bookingId: input.bookingId || null,
        emailType: 'loyalty_tier_up',
        subject: upTpl.subject,
        html: upTpl.html,
      });
    }
  }

  const updatedUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();

  return {
    pointsEarned: earned,
    levelUpBonus,
    newBalance: finalPts,
    oldTier,
    newTier: effectiveNewTier,
    totalSpent: newSpent,
    user: updatedUser,
  };
}

export async function redeemPointsForTreatment(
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

  const currentPts = Number(user.points_balance || 0);
  const check = evaluateRedemption(
    currentPts,
    input.treatmentListPrice,
    input.isRedeemableService,
    input.pointsToRedeem
  );

  if (!check.allowed) {
    throw new Error(check.reason || 'A pontbeváltás nem engedélyezett.');
  }

  const now = await getCurrentDate(db, env);
  const todayIso = formatDateISO(now);
  const newPts = currentPts - input.pointsToRedeem;
  const newRedeemedCount = Number(user.rewards_redeemed || 0) + 1;

  await db
    .prepare('UPDATE users SET points_balance = ?, rewards_redeemed = ?, updated_at = ? WHERE id = ?')
    .bind(newPts, newRedeemedCount, todayIso, user.id)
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
      currentPts,
      newPts,
      user.tier,
      user.tier,
      input.serviceId || null,
      input.serviceName,
      input.bookingId || null,
      `Pontbeváltás (${input.pointsToRedeem.toLocaleString('hu-HU')} Ft kedvezmény)`,
      todayIso
    )
    .run();

  const updatedUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<any>();
  return { newBalance: newPts, redeemedPoints: input.pointsToRedeem, user: updatedUser };
}
