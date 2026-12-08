// functions/lib/loyaltyRules.ts
// Százszorszép Hűségprogram üzleti szabálymotor (100 Ft = 1 pt, 1 pt = 5 Ft, 3 szint, min 10 000 Ft, max 50%)

import type { TierKey } from './types';

export const RULES = {
  hufPerPoint: 100,
  pointValueHuf: 5,
  minRedeemTreatmentPriceHuf: 10000,
  maxDiscountShare: 0.5,
  treatmentPointValidityMonths: 24,
  birthdayBonusPoints: 500,
  birthdayBonusValidityDays: 60,
  expiryReminderDaysBefore: 30,
  nearTierThresholdPoints: 300,
  nearTierCooldownDays: 30,
  maxMarketingEmailsPerMonth: 2,
  maxAdvanceBookingDays: 60,
};

export interface TierSpec {
  key: TierKey;
  label: string;
  minLifetimePoints: number;
  maxLifetimePoints: number | null;
}

export const TIER_SPECS: Record<TierKey, TierSpec> = {
  alap: { key: 'alap', label: 'Százszorszép – Alapszint', minLifetimePoints: 0, maxLifetimePoints: 1999 },
  arany: { key: 'arany', label: 'Arany Százszorszép – Törzsvendég', minLifetimePoints: 2000, maxLifetimePoints: 4999 },
  premium: { key: 'premium', label: 'Prémium Százszorszép – VIP', minLifetimePoints: 5000, maxLifetimePoints: null },
};

export const TIER_LIST: TierKey[] = ['alap', 'arany', 'premium'];

/**
 * 2. Pontgyűjtés:
 * 100 Ft ténylegesen kifizetett kezelési díj = 1 pont.
 * A rendszer a 100 Ft alatti maradványt nem kerekíti felfelé.
 */
export function calculateEarnedPoints(actualPaidCashHuf: number, isEligible: boolean): number {
  if (!isEligible || actualPaidCashHuf <= 0) return 0;
  return Math.floor(actualPaidCashHuf / RULES.hufPerPoint);
}

/**
 * 5. Hűségszintek:
 * Kizárólag a kezelések után valaha megszerzett összesített gyűjtőpontok alapján.
 */
export function getTierForLifetimePoints(lifetimePoints: number): TierKey {
  if (lifetimePoints >= 5000) return 'premium';
  if (lifetimePoints >= 2000) return 'arany';
  return 'alap';
}

export function getNextTierInfo(
  currentTier: TierKey,
  lifetimePoints: number
): { nextTier: TierSpec | null; remainingPoints: number } {
  const idx = TIER_LIST.indexOf(currentTier);
  if (idx === -1 || idx >= TIER_LIST.length - 1) {
    return { nextTier: null, remainingPoints: 0 };
  }
  const nextSpec = TIER_SPECS[TIER_LIST[idx + 1]];
  return {
    nextTier: nextSpec,
    remainingPoints: Math.max(0, nextSpec.minLifetimePoints - lifetimePoints),
  };
}

export interface RedemptionCheck {
  allowed: boolean;
  maxRedeemablePoints: number;
  maxDiscountHuf: number;
  discountHuf: number;
  reason?: string;
}

/**
 * 3. Pontok beváltása:
 * - Dióda lézer és esztétikai kezelésekre tilos beváltani.
 * - Minimum 10 000 Ft értékű kezelés esetén lehetséges.
 * - Legfeljebb a kezelés kedvezmények utáni árának 50%-a fizethető ponttal (1 pont = 5 Ft).
 */
export function evaluateRedemption(
  currentBalancePoints: number,
  treatmentPriceHuf: number,
  isRedeemableService: boolean,
  requestedPoints?: number
): RedemptionCheck {
  if (!isRedeemableService) {
    return {
      allowed: false,
      maxRedeemablePoints: 0,
      maxDiscountHuf: 0,
      discountHuf: 0,
      reason: 'Dióda lézeres és esztétikai kezelésekre nem váltható be pont!',
    };
  }

  if (treatmentPriceHuf < RULES.minRedeemTreatmentPriceHuf) {
    return {
      allowed: false,
      maxRedeemablePoints: 0,
      maxDiscountHuf: 0,
      discountHuf: 0,
      reason: `Pontbeváltásra legalább ${RULES.minRedeemTreatmentPriceHuf.toLocaleString('hu-HU')} Ft értékű kezelés esetén van lehetőség (ez a kezelés ${treatmentPriceHuf.toLocaleString('hu-HU')} Ft).`,
    };
  }

  if (currentBalancePoints <= 0) {
    return {
      allowed: false,
      maxRedeemablePoints: 0,
      maxDiscountHuf: 0,
      discountHuf: 0,
      reason: 'Nincs felhasználható érvényes pontegyenleged.',
    };
  }

  const maxDiscountHuf = Math.floor(treatmentPriceHuf * RULES.maxDiscountShare);
  const maxPointsByCap = Math.floor(maxDiscountHuf / RULES.pointValueHuf);
  const maxRedeemablePoints = Math.min(currentBalancePoints, maxPointsByCap);

  if (maxRedeemablePoints <= 0) {
    return {
      allowed: false,
      maxRedeemablePoints: 0,
      maxDiscountHuf: 0,
      discountHuf: 0,
      reason: 'A kezelés árához nem számolható el pontkedvezmény.',
    };
  }

  if (requestedPoints !== undefined) {
    const req = Math.floor(requestedPoints);
    if (req <= 0) {
      return {
        allowed: false,
        maxRedeemablePoints,
        maxDiscountHuf: maxRedeemablePoints * RULES.pointValueHuf,
        discountHuf: 0,
        reason: 'Adj meg pozitív beváltandó pontszámot!',
      };
    }
    if (req > maxRedeemablePoints) {
      return {
        allowed: false,
        maxRedeemablePoints,
        maxDiscountHuf: maxRedeemablePoints * RULES.pointValueHuf,
        discountHuf: 0,
        reason: `Legfeljebb a kezelés árának 50%-áig (${maxRedeemablePoints.toLocaleString('hu-HU')} pont = ${(maxRedeemablePoints * RULES.pointValueHuf).toLocaleString('hu-HU')} Ft) váltható be!`,
      };
    }
    return {
      allowed: true,
      maxRedeemablePoints,
      maxDiscountHuf: maxRedeemablePoints * RULES.pointValueHuf,
      discountHuf: req * RULES.pointValueHuf,
    };
  }

  return {
    allowed: true,
    maxRedeemablePoints,
    maxDiscountHuf: maxRedeemablePoints * RULES.pointValueHuf,
    discountHuf: maxRedeemablePoints * RULES.pointValueHuf,
  };
}
