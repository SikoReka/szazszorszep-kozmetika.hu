// src/shared/loyaltyConfig.ts
// Központi, könnyen módosítható konfiguráció a Százszorszép Klub (Hűségprogram 2.0) & Foglaló szabályaihoz

export type TierKey = 'alap' | 'ezust' | 'arany' | 'platina';

export interface TierDefinition {
  key: TierKey;
  label: string;
  minSpent: number;
  maxSpent: number | null;
  levelUpBonusPoints: number;
  birthdayBonusPoints: number;
  perks: string[];
  badgeColor: string;
}

export const LOYALTY_CONFIG = {
  // Pontszámítás: (kezelés ára * 50%) / 10  == kezelés árának 5%-a (1 pont = 1 Ft)
  // Ha később 10%-ra váltotok, elég ezt 0.10-re állítani!
  pointsEarnRate: 0.05,
  pointValueHuf: 1,

  // Beváltási korlátok
  minRedeemPoints: 10000,
  fullRedeemMaxBalance: 50000,
  overCapMaxShare: 0.5, // 50.000 pont feletti egyenlegnél max 50% fizethető ponttal

  // Foglalási szabályok
  maxAdvanceBookingDays: 60, // Max 2 hónap előre
  slotStepMinutes: 15,

  // Visszaesési / Inaktivitási határok (napokban)
  downgradeWarning3MonthsDays: 90,
  downgradeWarning5MonthsDays: 150,
  downgradeWarning1WeekDays: 173,
  downgradeThresholdDays: 180,

  // Év végi pontlejárati figyelmeztető napok (Dec 31 előtt hány nappal)
  expiryWarningDaysBeforeDec31: [45, 18, 4],

  // Google Értékelő link (később cserélhető Réka pontos Google Maps review linkjére)
  googleReviewUrl:
    'https://www.google.com/search?q=Sz%C3%A1zszorsz%C3%A9p+Kozmetika+M%C3%B3rahalom+v%C3%A9lem%C3%A9nyek',
} as const;

export const TIER_ORDER: TierKey[] = ['alap', 'ezust', 'arany', 'platina'];

export const TIERS: Record<TierKey, TierDefinition> = {
  alap: {
    key: 'alap',
    label: 'Alap szint',
    minSpent: 0,
    maxSpent: 50000,
    levelUpBonusPoints: 0,
    birthdayBonusPoints: 500,
    perks: ['500 születésnapi ajándékpont évente', 'VIP hírek és újdonságok'],
    badgeColor: '#94a3b8',
  },
  ezust: {
    key: 'ezust',
    label: 'Ezüst szint',
    minSpent: 50000,
    maxSpent: 150000,
    levelUpBonusPoints: 500,
    birthdayBonusPoints: 750,
    perks: [
      '500 Ft értékű szintlépési ajándékpont',
      '750 születésnapi ajándékpont évente',
      'Elsőbbségi értesítés új időpontokról',
    ],
    badgeColor: '#cbd5e1',
  },
  arany: {
    key: 'arany',
    label: 'Arany szint',
    minSpent: 150000,
    maxSpent: 300000,
    levelUpBonusPoints: 1000,
    birthdayBonusPoints: 1000,
    perks: [
      '1 000 Ft értékű szintlépési ajándékpont',
      '1 000 születésnapi ajándékpont évente',
      'Elsőbbségi értesítés és kiemelt akciók',
    ],
    badgeColor: '#d4af37',
  },
  platina: {
    key: 'platina',
    label: 'Platina szint',
    minSpent: 300000,
    maxSpent: null,
    levelUpBonusPoints: 2000,
    birthdayBonusPoints: 1500,
    perks: [
      '2 000 Ft értékű szintlépési ajándékpont',
      '1 500 születésnapi ajándékpont évente',
      'Exkluzív próbák és minták a szalonban',
      'VIP-előértesítés kiemelt napokról',
    ],
    badgeColor: '#e2e8f0',
  },
};

export const CLUB_RULES_SECTIONS = [
  {
    roman: 'I.',
    title: 'Pontgyűjtés',
    bullets: [
      'A hűségprogramban részt vevő vendégek a jogosult kozmetikai kezelések igénybevételével pontokat gyűjthetnek.',
      'A pontok jóváírása a kezelés teljesítését és annak kifizetését követően történik.',
      'A pontok értéke: 1 pont = 1 Ft beváltási érték. Számítás: (kezelés ára × 50%) / 10.',
      'A pontgyűjtés alapja a ténylegesen kifizetett összeg.',
      'Dióda lézeres és esztétikai kezelések után nem jár pontjóváírás.',
    ],
  },
  {
    roman: 'II.',
    title: 'Pontbeváltás',
    bullets: [
      'A pontok kizárólag kozmetikai kezelések igénybevételére válthatók be.',
      'Dióda lézeres és esztétikai kezelések esetében pontbeváltásra nincs lehetőség.',
      'Pontbeváltásra legalább 10 000 pont összegyűjtését követően van lehetőség.',
      'A pontok beváltási értéke 1 pont = 1 Ft.',
      'Az 50 000 pontos határig a rendelkezésre álló pontok teljes egészükben felhasználhatók a választott kezelés értékének erejéig.',
      'Az 50 000 pont feletti egyenleg esetén egy adott kezelésnél legfeljebb annak listaárának 50%-a váltható be pontokból.',
      'A fel nem használt pontok a vendég egyenlegén maradnak, és később is felhasználhatók az érvényességi időn belül.',
    ],
  },
  {
    roman: 'III.',
    title: 'Hűségszintek',
    bullets: [
      'Alap szint (0 – 50 000 Ft összesített költés)',
      'Ezüst szint (50 000 – 150 000 Ft): egyszeri +500 szintlépési ajándékpont',
      'Arany szint (150 000 – 300 000 Ft): egyszeri +1 000 szintlépési ajándékpont',
      'Platina szint (300 000 Ft felett): egyszeri +2 000 szintlépési ajándékpont',
    ],
  },
  {
    roman: 'IV.',
    title: 'Születésnapi ajándékpontok',
    bullets: [
      'A klubtagok évente egy alkalommal, születésnapjuk alkalmából ajándékpontokban részesülnek (Alap: 500, Ezüst: 750, Arany: 1 000, Platina: 1 500 pont).',
      'A jóváíráshoz érvényes születési dátum szükséges a nyilvántartásban.',
    ],
  },
  {
    roman: 'V.',
    title: 'Pontok érvényessége',
    bullets: [
      'A megszerzett pontokat legkésőbb az adott naptári év december 31. napjáig lehet felhasználni.',
      'A fel nem használt pontok december 31-én lejárnak; január 1-jén a pontszámlák nullázódnak.',
      'A lejárt pontok utólagos visszaállítására nincs lehetőség.',
    ],
  },
  {
    roman: 'VI.',
    title: 'Hűségszintek megőrzése és visszaesés',
    bullets: [
      'Amennyiben a vendég 6 egymást követő hónapon keresztül nem vesz igénybe jogosult kozmetikai kezelést, egy hűségszinttel visszalép.',
      'Minden további, kezelés nélküli 6 hónap után újabb egy szinttel csökken a besorolás.',
      'Újbóli kezelés esetén az aktivitási időszak újraindul.',
    ],
  },
  {
    roman: 'VII.',
    title: 'Általános rendelkezések',
    bullets: [
      'A pontok készpénzre nem válthatók, át nem ruházhatók, és más vendég pontjaival nem vonhatók össze.',
      'A pontok ajándékutalványok vásárlására nem használhatók fel.',
      'Visszatérítés vagy utólagos sztornózás esetén a jóváírt pontok törlésre kerülnek.',
      'A részvételhez regisztráció és a szabályzat elfogadása szükséges.',
    ],
  },
];
