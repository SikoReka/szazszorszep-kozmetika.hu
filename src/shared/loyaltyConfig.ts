// src/shared/loyaltyConfig.ts
// Központi konfiguráció — Százszorszép Hűségprogram ("A törődés, ami visszatér hozzád. 🌸")

export type TierKey = 'alap' | 'arany' | 'premium';

export interface TierDefinition {
  key: TierKey;
  label: string;
  subtitle: string;
  minLifetimePoints: number;
  maxLifetimePoints: number | null;
  perks: string[];
  badgeColor: string;
}

export const LOYALTY_CONFIG = {
  // 100 Ft ténylegesen kifizetett kezelés = 1 gyűjtőpont
  hufPerPoint: 100,
  // 1 pont beváltási értéke = 5 Ft kedvezmény (5% visszatérítés)
  pointValueHuf: 5,

  // Beváltási szabályok
  minRedeemTreatmentPriceHuf: 10000, // Minimum 10 000 Ft-os kezelésnél használható fel
  maxDiscountShare: 0.5, // Egy kezelésnél max. a kedvezmények utáni ár 50%-a

  // Lejárati szabályok (FIFO)
  treatmentPointValidityMonths: 24,
  birthdayBonusPoints: 500, // Egységesen 500 pont (= 2 500 Ft) minden aktív tagnak
  birthdayBonusValidityDays: 60,
  expiryReminderDaysBefore: 30,

  // Kommunikációs szabályok
  nearTierThresholdPoints: 300, // Ha <= 300 pont hiányzik a következő szinthez
  nearTierCooldownDays: 30,
  maxMarketingEmailsPerMonth: 2,

  // Foglalási szabályok
  maxAdvanceBookingDays: 60,
  slotStepMinutes: 15,

  googleReviewUrl:
    'https://www.google.com/search?q=Sz%C3%A1zszorsz%C3%A9p+Kozmetika+M%C3%B3rahalom+v%C3%A9lem%C3%A9nyek',
} as const;

export const TIER_ORDER: TierKey[] = ['alap', 'arany', 'premium'];

export const TIERS: Record<TierKey, TierDefinition> = {
  alap: {
    key: 'alap',
    label: 'Százszorszép – Alapszint',
    subtitle: '0 – 1 999 összesített gyűjtőpont',
    minLifetimePoints: 0,
    maxLifetimePoints: 1999,
    perks: [
      'Belépéskor automatikusan jár',
      'Minden 100 Ft kezelés után 1 pont (1 pont = 5 Ft kedvezmény)',
      'Évi 500 születésnapi bónuszpont (2 500 Ft értékben)',
    ],
    badgeColor: '#94a3b8',
  },
  arany: {
    key: 'arany',
    label: 'Arany Százszorszép – Törzsvendég',
    subtitle: '2 000 – 4 999 összesített gyűjtőpont',
    minLifetimePoints: 2000,
    maxLifetimePoints: 4999,
    perks: [
      'Az alapszint összes előnye (visszasorolás nélkül)',
      'Évente egy exkluzív kis ajándék a szalonban',
      'Kiemelt időpontfoglalási lehetőség',
    ],
    badgeColor: '#d4af37',
  },
  premium: {
    key: 'premium',
    label: 'Prémium Százszorszép – VIP',
    subtitle: '5 000 vagy több összesített gyűjtőpont',
    minLifetimePoints: 5000,
    maxLifetimePoints: null,
    perks: [
      'A korábbi szintek összes előnye (örökre megmarad)',
      'Évente egy prémium meglepetés',
      'Elsőbbségi tájékoztatás új kezelésekről és különleges ajánlatokról',
    ],
    badgeColor: '#0f172a',
  },
};

export const SHORT_GUEST_RULES =
  'A Százszorszép Hűségprogramban a vendégek a kifizetett kozmetikai kezelések után pontokat gyűjthetnek. Minden 100 Ft után 1 pont jár, amely 5 Ft kedvezményre váltható be. A pontok legalább 10 000 Ft értékű kezelésnél használhatók fel, egy alkalommal legfeljebb a kezelés árának 50%-áig. A pontok a jóváírástól számított 24 hónapig érvényesek. Minden aktív tag évente 500 születésnapi bónuszpontot kap, amely 60 napig használható fel, és nem számít bele a hűségszint elérésébe. A hűségszintet a kezelések után valaha megszerzett pontok összesített száma határozza meg; a beváltás és a pontok lejárata a már elért szintet nem csökkenti. A pont készpénzre nem váltható és másra át nem ruházható.';

export const CLUB_RULES_SECTIONS = [
  {
    roman: '1.',
    title: 'Pontgyűjtés (100 Ft = 1 pont)',
    bullets: [
      '100 Ft ténylegesen kifizetett, jogosult kozmetikai kezelési díj = 1 gyűjtőpont (100 Ft alatti maradvány nem kerekítődik felfelé).',
      '1 pont beváltási értéke = 5 Ft kedvezmény.',
      'Részben ponttal fizetett kezelésnél az új pontok kizárólag a kedvezmények levonása után ténylegesen kifizetett összeg után járnak.',
      'Termékvásárlás, dióda lézeres és esztétikai kezelések után nem jár pontjóváírás.',
    ],
  },
  {
    roman: '2.',
    title: 'Pontok beváltása (FIFO-elv)',
    bullets: [
      'A pontok beváltása minimum 10 000 Ft értékű jogosult kozmetikai kezelés esetén lehetséges.',
      'Egy kezelésnél a pontokból adott kedvezmény legfeljebb az adott kezelés árának 50%-a lehet.',
      'Beváltáskor a legrégebben lejáró pontokat használja fel először a rendszer (FIFO-elv).',
      'Más kuponnal vagy akciós kedvezménnyel nem vonható össze; készpénzre nem váltható, át nem ruházható.',
    ],
  },
  {
    roman: '3.',
    title: 'Érvényesség & Lejárat',
    bullets: [
      'A kezelések után szerzett pontok a jóváírás napjától számított 24 hónapig érvényesek.',
      'A születésnapi 500 bónuszpont (2 500 Ft érték) a jóváírástól számított 60 napig érvényes.',
      'A rendszer a pontok lejárata előtt 30 nappal automatikus emlékeztető e-mailt küld.',
    ],
  },
  {
    roman: '4.',
    title: 'Hűségszintek (Nincs visszasorolás!)',
    bullets: [
      'Százszorszép – Alapszint: 0–1 999 összesített gyűjtőpont.',
      'Arany Százszorszép – Törzsvendég: 2 000–4 999 összesített gyűjtőpont.',
      'Prémium Százszorszép – VIP: 5 000+ összesített gyűjtőpont.',
      'A születésnapi bónuszpont nem számít bele a szintlépésbe, a beváltás vagy pontlejárat pedig SOHA nem csökkenti az elért szintet.',
    ],
  },
];
