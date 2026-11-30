// functions/lib/loyaltyRules.ts
// Tiszta üzleti logika a Százszorszép Klub (Hűségprogram 2.0) számításaihoz

import type { TierKey } from './types';

export const RULES = {
  pointsEarnRate: 0.05, // (kezelés ára * 50%) / 10
  pointValueHuf: 1,
  minRedeemPoints: 10000,
  fullRedeemMaxBalance: 50000,
  overCapMaxShare: 0.5,
  maxAdvanceBookingDays: 60,
  downgradeWarningDays: [90, 150, 173] as const, // 3 hó, 5 hó, 1 hét a 180. nap előtt
  downgradeThresholdDays: 180,
  expiryWarningDaysBeforeDec31: [45, 18, 4] as const,
};

export interface TierSpec {
  key: TierKey;
  label: string;
  minSpent: number;
  maxSpent: number | null;
  levelUpBonus: number;
  birthdayBonus: number;
}

export const TIER_SPECS: Record<TierKey, TierSpec> = {
  alap: { key: 'alap', label: 'Alap szint', minSpent: 0, maxSpent: 50000, levelUpBonus: 0, birthdayBonus: 500 },
  ezust: { key: 'ezust', label: 'Ezüst szint', minSpent: 50000, maxSpent: 150000, levelUpBonus: 500, birthdayBonus: 750 },
  arany: { key: 'arany', label: 'Arany szint', minSpent: 150000, maxSpent: 300000, levelUpBonus: 1000, birthdayBonus: 1000 },
  platina: { key: 'platina', label: 'Platina szint', minSpent: 300000, maxSpent: null, levelUpBonus: 2000, birthdayBonus: 1500 },
};

export const TIER_LIST: TierKey[] = ['alap', 'ezust', 'arany', 'platina'];

export function calculateEarnedPoints(paidAmountHuf: number, isEligible: boolean): number {
  if (!isEligible || paidAmountHuf <= 0) return 0;
  return Math.floor((paidAmountHuf * 0.5) / 10);
}

export function getTierForSpent(totalSpent: number): TierKey {
  if (totalSpent >= 300000) return 'platina';
  if (totalSpent >= 150000) return 'arany';
  if (totalSpent >= 50000) return 'ezust';
  return 'alap';
}

export function getNextTierInfo(currentTier: TierKey, totalSpent: number): { nextTier: TierSpec | null; remainingHuf: number } {
  const idx = TIER_LIST.indexOf(currentTier);
  if (idx === -1 || idx >= TIER_LIST.length - 1) {
    return { nextTier: null, remainingHuf: 0 };
  }
  const nextKey = TIER_LIST[idx + 1];
  const nextSpec = TIER_SPECS[nextKey];
  return {
    nextTier: nextSpec,
    remainingHuf: Math.max(0, nextSpec.minSpent - totalSpent),
  };
}

export function getOneTierLower(tier: TierKey): TierKey {
  const idx = TIER_LIST.indexOf(tier);
  if (idx <= 0) return 'alap';
  return TIER_LIST[idx - 1];
}

export interface RedemptionCheck {
  allowed: boolean;
  maxRedeemablePoints: number;
  reason?: string;
}

/**
 * II. Pontbeváltási szabályzat:
 * - Dióda lézer és esztétikai kezelésre TILOS beváltani.
 * - Minimum 10 000 pont kell a beváltáshoz.
 * - 50 000 pont egyenlegig a választott kezelés teljes áráig felhasználható.
 * - 50 000 pont feletti egyenlegnél legfeljebb a listaár 50%-a váltható be.
 */
export function evaluateRedemption(
  currentBalance: number,
  treatmentListPrice: number,
  isRedeemableService: boolean,
  requestedPoints?: number
): RedemptionCheck {
  if (!isRedeemableService) {
    return {
      allowed: false,
      maxRedeemablePoints: 0,
      reason: 'Dióda lézeres és esztétikai kezelésekre nem váltható be pont!',
    };
  }
  if (currentBalance < RULES.minRedeemPoints) {
    return {
      allowed: false,
      maxRedeemablePoints: 0,
      reason: `Pontbeváltásra legalább ${RULES.minRedeemPoints.toLocaleString('hu-HU')} pont összegyűjtése után van lehetőség (jelenleg: ${currentBalance.toLocaleString('hu-HU')} pont).`,
    };
  }

  let maxForPrice = treatmentListPrice;
  if (currentBalance > RULES.fullRedeemMaxBalance) {
    maxForPrice = Math.floor(treatmentListPrice * RULES.overCapMaxShare);
  }
  const maxRedeemable = Math.min(currentBalance, maxForPrice);

  if (requestedPoints !== undefined) {
    if (requestedPoints <= 0) {
      return { allowed: false, maxRedeemablePoints: maxRedeemable, reason: 'Érvénytelen beváltandó pontösszeg.' };
    }
    if (requestedPoints > maxRedeemable) {
      return {
        allowed: false,
        maxRedeemablePoints: maxRedeemable,
        reason:
          currentBalance > RULES.fullRedeemMaxBalance
            ? `50 000 pont feletti egyenlegnél legfeljebb a listaár 50%-a (${maxRedeemable.toLocaleString('hu-HU')} Ft / pont) váltható be erre a kezelésre!`
            : `Legfeljebb ${maxRedeemable.toLocaleString('hu-HU')} pont váltható be.`,
      };
    }
  }

  return { allowed: true, maxRedeemablePoints: maxRedeemable };
}

export function computeLevelUpBonus(oldTier: TierKey, newTier: TierKey): number {
  const oldIdx = TIER_LIST.indexOf(oldTier);
  const newIdx = TIER_LIST.indexOf(newTier);
  if (newIdx <= oldIdx) return 0;

  let bonus = 0;
  for (let i = oldIdx + 1; i <= newIdx; i++) {
    bonus += TIER_SPECS[TIER_LIST[i]].levelUpBonus;
  }
  return bonus;
}
