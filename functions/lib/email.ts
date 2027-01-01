// functions/lib/email.ts
// Resend e-mail integráció, Sandbox védelem, havi 2 marketing korlát, leiratkozás & Százszorszép HTML sablonok

import type { Env, TierKey } from './types';
import { RULES, TIER_SPECS } from './loyaltyRules';
import { getCurrentDate, formatDateISO } from './time';

const DEFAULT_FROM = 'Százszorszép Kozmetika <ertesito@mail.szazszorszep-kozmetika.hu>';
const REPLY_TO = 'rekasiko78@gmail.com';
const SALON_URL = 'https://szazszorszep-kozmetika.hu';

export interface SendEmailInput {
  to: string;
  userId?: string | null;
  bookingId?: string | null;
  emailType: string;
  subject: string;
  html: string;
  dedupKey?: string;
  isMarketing?: boolean;
  marketingOptIn?: boolean;
  unsubscribeToken?: string | null;
}

export interface SendEmailResult {
  logged: boolean;
  sentLive: boolean;
  status: 'sent' | 'sandbox_logged' | 'failed' | 'dedup_skipped' | 'opt_out_skipped' | 'monthly_cap_skipped';
  providerId?: string;
}

function isDummyEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return !lower || !lower.includes('@') || lower.endsWith('.local') || lower.endsWith('.test');
}

function wrapLuxuryLayout(preheader: string, title: string, bodyHtml: string, unsubscribeUrl?: string): string {
  const unsubFooter = unsubscribeUrl
    ? `<p style="margin:8px 0 0;"><a href="${unsubscribeUrl}" style="color:#94a3b8;text-decoration:underline;">Leiratkozás a hűségprogram marketing-értesítőiről</a></p>`
    : '';
  return `<!DOCTYPE html>
<html lang="hu">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#faf9f6;font-family:'Plus Jakarta Sans',Arial,sans-serif;color:#1e293b;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#faf9f6;padding:32px 16px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 10px 30px rgba(15,23,42,0.04);">
          <tr>
            <td style="background:linear-gradient(180deg,#fdfbf7 0%,#ffffff 100%);padding:26px 32px 22px;border-bottom:2px solid #d4af37;text-align:center;">
              <img src="${SALON_URL}/images/email-logo.png" alt="Százszorszép Kozmetika" width="215" style="display:block;margin:0 auto 10px;max-width:215px;height:auto;border:0;" />
              <div style="font-size:10px;letter-spacing:0.24em;text-transform:uppercase;color:#a68523;font-weight:700;margin-bottom:10px;">MÓRAHALOM</div>
              <h1 style="margin:0;font-family:Georgia,serif;font-size:22px;color:#0f172a;font-weight:700;">${title}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;font-size:15px;line-height:1.65;color:#334155;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color:#faf9f6;padding:20px 32px;border-top:1px solid #e2e8f0;text-align:center;font-size:12px;color:#64748b;">
              <p style="margin:0 0 6px;"><strong>Százszorszép Kozmetika</strong> • 6782 Mórahalom</p>
              <p style="margin:0;">Telefon: +36 20 391 2199 • <a href="${SALON_URL}" style="color:#a68523;text-decoration:none;">szazszorszep-kozmetika.hu</a></p>
              ${unsubFooter}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export const EmailTemplates = {
  // 1. Regisztrációs / üdvözlő email (szolgáltatási)
  loyaltyWelcome(name: string): { subject: string; html: string } {
    const subject = 'Üdvözlünk a Százszorszép Hűségprogramban! 🌸';
    const html = wrapLuxuryLayout(
      'A törődés, ami visszatér hozzád.',
      'Üdvözlünk a Százszorszép Hűségprogramban!',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Nagyon örülünk, hogy csatlakoztál a <strong>Százszorszép Hűségprogramhoz</strong> — nálunk a törődés valóban visszatér hozzád!</p>
      <div style="background:#faf9f6;border:1px solid #e8dcc0;border-radius:12px;padding:18px;margin:20px 0;">
        <div style="font-weight:700;color:#8c6d1f;margin-bottom:8px;">Így működik a kártyád:</div>
        <ul style="margin:0;padding-left:18px;font-size:14px;color:#475569;">
          <li><strong>Pontgyűjtés:</strong> Minden <strong>100 Ft</strong> jogosult kozmetikai kezelés után <strong>1 gyűjtőpont</strong> jár.</li>
          <li><strong>Beváltás:</strong> <strong>1 pont = 5 Ft kedvezmény</strong> (legalább 10 000 Ft-os kezelésnél, max. a kezelés árának 50%-áig).</li>
          <li><strong>Születésnapi meglepetés:</strong> Születésnapodon <strong>500 ajándékponttal</strong> (2 500 Ft) kedveskedünk (60 napig érvényes).</li>
          <li><strong>Érvényesség:</strong> Kezelési pontjaid <strong>24 hónapig</strong> érvényesek (beváltáskor mindig a hamarabb lejáró pontokat használjuk fel először).</li>
          <li><strong>Szintek:</strong> Alap (0–1 999 pt), Arany (2 000–4 999 pt) és Prémium VIP (5 000+ pt) — a már elért szinted sosem vész el!</li>
        </ul>
      </div>
      <p style="text-align:center;margin-top:24px;">
        <a href="${SALON_URL}/kartya" style="display:inline-block;background:#d4af37;color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:700;">Digitális kártyám megnyitása</a>
      </p>
      `
    );
    return { subject, html };
  },

  // 2. Pontjóváírás értesítő (szolgáltatási)
  loyaltyPointsAdded(
    name: string,
    pointsAdded: number,
    newBalance: number,
    serviceName: string,
    tier: TierKey,
    expiresAt: string,
    remainingToNextPoints: number,
    nextTierLabel: string | null
  ): { subject: string; html: string } {
    const subject = `+${pointsAdded} pont jóváírva a Százszorszép Hűségkártyádon 🌸`;
    const tierInfo = nextTierLabel
      ? `Még <strong>${remainingToNextPoints.toLocaleString('hu-HU')}</strong> gyűjtőpont választ el a(z) <strong>${nextTierLabel}</strong> fokozattól.`
      : 'Gratulálunk, elérted a legmagasabb <strong>Prémium Százszorszép – VIP</strong> szintet!';
    const html = wrapLuxuryLayout(
      `+${pointsAdded} pont (= ${(pointsAdded * 5).toLocaleString('hu-HU')} Ft kedvezmény) jóváírva`,
      'Pontjóváírás értesítő',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Köszönjük, hogy minket választottál! A(z) <strong>${serviceName}</strong> kezelésed után jóváírtuk a pontjaidat.</p>
      <div style="background:#faf9f6;border:1px solid #d4af37;border-radius:12px;padding:20px;text-align:center;margin:20px 0;">
        <div style="font-size:13px;color:#64748b;text-transform:uppercase;letter-spacing:0.1em;">Jóváírt pont</div>
        <div style="font-size:32px;font-weight:800;color:#b89650;margin:4px 0;">+${pointsAdded.toLocaleString('hu-HU')} pont</div>
        <div style="font-size:13px;color:#475569;">(${(pointsAdded * 5).toLocaleString('hu-HU')} Ft értékben • Érvényes eddig: ${expiresAt})</div>
        <div style="font-size:15px;color:#0f172a;margin-top:10px;">Elérhető egyenleged: <strong>${newBalance.toLocaleString('hu-HU')} pont</strong> (${(newBalance * 5).toLocaleString('hu-HU')} Ft)</div>
        <div style="font-size:13px;color:#64748b;margin-top:6px;">${TIER_SPECS[tier].label} • ${tierInfo}</div>
      </div>
      `
    );
    return { subject, html };
  },

  // 3. Közel a szintlépéshez (MARKETING - leiratkozással, max 30 naponta, <= 300 pont)
  loyaltyNearTier(name: string, missingPoints: number, nextTierLabel: string, unsubscribeUrl?: string): { subject: string; html: string } {
    const subject = 'Már csak egy kis lépés választ el! 🌸';
    const html = wrapLuxuryLayout(
      `Már csak ${missingPoints} pont a következő szintig`,
      'Már csak egy kis lépés választ el!',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Van egy jó hírünk! Már csak <strong>${missingPoints.toLocaleString('hu-HU')} pont</strong> választ el a következő Százszorszép hűségszinttől (<strong>${nextTierLabel}</strong>)!</p>
      <p>Köszönjük, hogy rendszeresen minket választasz. Nagyon örülünk, hogy a Százszorszép közösségéhez tartozol.</p>
      <p>Már csak egy kis lépés, és újabb meglepetések várnak rád!</p>
      <p style="margin-top:18px;">Szeretettel:<br><strong>A Százszorszép Kozmetika csapata</strong></p>
      <p style="text-align:center;margin-top:20px;">
        <a href="${SALON_URL}/foglalas" style="display:inline-block;background:#d4af37;color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:700;">Időpontot foglalok</a>
      </p>
      `,
      unsubscribeUrl
    );
    return { subject, html };
  },

  // 4. Szintlépési gratuláció (8. minta)
  loyaltyTierUp(name: string, newTier: TierKey): { subject: string; html: string } {
    const subject = 'Gratulálunk! Új szintre léptél! 🌼';
    const tierName = newTier === 'premium' ? 'Prémium Százszorszép' : 'Arany Százszorszép';
    const html = wrapLuxuryLayout(
      `Mostantól ${tierName} vendégünk vagy!`,
      'Gratulálunk! Új szintre léptél!',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Örömmel értesítünk, hogy elérted a következő hűségszintet! Mostantól a(z) <strong>${tierName}</strong> vendégeink közé tartozol.</p>
      <div style="background:#fdfbf7;border:1px solid #d4af37;border-radius:12px;padding:18px;margin:18px 0;">
        <strong>Az új szinteddel járó előnyök (örökre megmaradnak):</strong>
        <ul style="margin:8px 0 0;padding-left:18px;font-size:14px;color:#475569;">
          ${
            newTier === 'premium'
              ? '<li>Évente egy prémium meglepetés</li><li>Elsőbbségi tájékoztatás új kezelésekről és különleges ajánlatokról</li><li>És az összes korábbi Arany és Alap előny</li>'
              : '<li>Évente egy exkluzív kis ajándék a szalonban</li><li>Kiemelt időpontfoglalási lehetőség</li><li>És az Alapszint összes előnye</li>'
          }
        </ul>
      </div>
      <p>Köszönjük a bizalmadat és azt, hogy minket választasz!</p>
      <p>Szeretettel:<br><strong>A Százszorszép Kozmetika csapata</strong></p>
      `
    );
    return { subject, html };
  },

  // 5. Születésnapi email (8. minta: 500 pont = 2 500 Ft, 60 napig érvényes)
  loyaltyBirthday(name: string, newBalance: number, expiresAt: string): { subject: string; html: string } {
    const subject = 'Egy kis születésnapi meglepetés tőlünk! ❤️';
    const html = wrapLuxuryLayout(
      '500 ajándékpont (2 500 Ft kedvezmény) a születésnapodra!',
      'Boldog születésnapot kívánunk!',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Nagyon boldog születésnapot kívánunk! Szeretnénk egy kis meglepetéssel kedveskedni neked: <strong>500 ajándékponttal</strong> gazdagítottuk a hűségkártyádat, ami <strong>2 500 Ft kedvezményt</strong> ér.</p>
      <div style="background:#fdfbf7;border:1px solid #d4af37;border-radius:12px;padding:18px;text-align:center;margin:18px 0;">
        <div style="font-size:28px;font-weight:800;color:#b89650;">+500 ajándékpont (2 500 Ft)</div>
        <div style="font-size:13px;color:#64748b;margin-top:6px;">Felhasználható eddig: <strong>${expiresAt}</strong> (60 napig, min. 10 000 Ft-os kezelésnél, max. 50%-ig)</div>
        <div style="font-size:14px;color:#0f172a;margin-top:6px;">Aktuális elérhető egyenleged: <strong>${newBalance.toLocaleString('hu-HU')} pont</strong></div>
      </div>
      <p>Használd fel a következő 60 napban, és ajándékozz magadnak egy kis extra énidőt!</p>
      <p>Szeretettel:<br><strong>A Százszorszép Kozmetika csapata 🌸</strong></p>
      <p style="text-align:center;margin-top:18px;">
        <a href="${SALON_URL}/foglalas" style="display:inline-block;background:#d4af37;color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:700;">Időpontot foglalok</a>
      </p>
      `
    );
    return { subject, html };
  },

  // 6. Pontbeváltási visszaigazolás (szolgáltatási)
  loyaltyRedeemConfirmation(
    name: string,
    pointsUsed: number,
    discountHuf: number,
    newBalance: number,
    serviceName: string
  ): { subject: string; html: string } {
    const subject = `Pontbeváltási visszaigazolás (${discountHuf.toLocaleString('hu-HU')} Ft kedvezmény) ✨`;
    const html = wrapLuxuryLayout(
      `${pointsUsed} pont beváltva (${discountHuf.toLocaleString('hu-HU')} Ft kedvezmény)`,
      'Sikeres pontbeváltás!',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Köszönjük, hogy ma nálunk jártál! Az alábbiakban látod a pontbeváltásod összegzését:</p>
      <div style="background:#faf9f6;border:1px solid #d4af37;border-radius:12px;padding:18px;margin:18px 0;">
        <p style="margin:0 0 6px;"><strong>Kezelés:</strong> ${serviceName}</p>
        <p style="margin:0 0 6px;"><strong>Felhasznált pontok:</strong> ${pointsUsed.toLocaleString('hu-HU')} pont</p>
        <p style="margin:0 0 6px;"><strong>Jóváírt kedvezmény:</strong> ${discountHuf.toLocaleString('hu-HU')} Ft</p>
        <p style="margin:0;"><strong>Új elérhető pontegyenleged:</strong> ${newBalance.toLocaleString('hu-HU')} pont (${(newBalance * 5).toLocaleString('hu-HU')} Ft értékben)</p>
      </div>
      `
    );
    return { subject, html };
  },

  // 7. Pontlejárati emlékeztető – 30 nappal a lejárat előtt (8. minta)
  loyaltyExpiry30d(name: string, expiringPoints: number, expiresAt: string): { subject: string; html: string } {
    const subject = 'Emlékeztető: pontjaid hamarosan lejárnak 🌸';
    const html = wrapLuxuryLayout(
      `${expiringPoints} pontod ${expiresAt}-án lejár`,
      'Pontlejárati emlékeztető',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Szeretnénk szólni, hogy <strong>${expiringPoints.toLocaleString('hu-HU')} pontod</strong> (${(expiringPoints * 5).toLocaleString('hu-HU')} Ft kedvezmény értéke) <strong>${expiresAt}</strong>-án lejár.</p>
      <p>Ha szeretnéd felhasználni őket, még van időd egy kellemes kozmetikai énidőt betervezni!</p>
      <p>Szeretettel:<br><strong>A Százszorszép Kozmetika csapata</strong></p>
      <p style="text-align:center;margin-top:18px;">
        <a href="${SALON_URL}/foglalas" style="display:inline-block;background:#d4af37;color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:700;">Időpontot foglalok</a>
      </p>
      `
    );
    return { subject, html };
  },

  // 8–11. Foglalási visszaigazolás & emlékeztetők (2 hét, 1 hét, aznap)
  bookingEmail(
    kind: 'confirmation' | '2w' | '1w' | 'day',
    params: {
      guestName: string;
      staffName: string;
      bookingDate: string;
      startTime: string;
      endTime: string;
      servicesList: string[];
      totalPrice: number;
      googleReviewUrl: string;
    }
  ): { subject: string; html: string } {
    const titles: Record<typeof kind, { subj: string; head: string; intro: string }> = {
      confirmation: {
        subj: `Időpont visszaigazolás: ${params.bookingDate} ${params.startTime} 🌸`,
        head: 'Sikeres időpontfoglalás!',
        intro: 'Örömmel várunk téged a Százszorszép Kozmetikában! Foglalásod részletei alább találhatók:',
      },
      '2w': {
        subj: `Emlékeztető: 2 hét múlva találkozunk (${params.bookingDate} ${params.startTime}) 📅`,
        head: 'Időpont-emlékeztető (2 hét múlva)',
        intro: 'Szeretettel emlékeztetünk a két hét múlva esedékes kozmetikai időpontodra:',
      },
      '1w': {
        subj: `Emlékeztető: 1 hét múlva várunk! (${params.bookingDate} ${params.startTime}) ✨`,
        head: 'Időpont-emlékeztető (1 hét múlva)',
        intro: 'Már csak egy hét van hátra a szépítő időpontodig:',
      },
      day: {
        subj: `Ma várunk a Százszorszép Kozmetikában! (${params.startTime}) 💖`,
        head: 'Ma van az időpontod!',
        intro: 'Ma találkozunk a szalonban! Kérjük, pontosan érkezz:',
      },
    };
    const meta = titles[kind];
    const itemsHtml = params.servicesList.map((s) => `<li>${s}</li>`).join('');
    const html = wrapLuxuryLayout(
      meta.subj,
      meta.head,
      `
      <p>Kedves <strong>${params.guestName}</strong>!</p>
      <p>${meta.intro}</p>
      <div style="background:#faf9f6;border:1px solid #d4af37;border-radius:12px;padding:18px;margin:18px 0;">
        <p style="margin:0 0 8px;"><strong>Dátum & Időpont:</strong> ${params.bookingDate} • ${params.startTime} – ${params.endTime}</p>
        <p style="margin:0 0 8px;"><strong>Szakember:</strong> ${params.staffName}</p>
        <p style="margin:0 0 6px;"><strong>Választott kezelések:</strong></p>
        <ul style="margin:0 0 10px;padding-left:18px;">${itemsHtml}</ul>
        <p style="margin:0;"><strong>Tervezett összeg:</strong> ${params.totalPrice.toLocaleString('hu-HU')} Ft</p>
      </div>
      <p style="font-size:13px;color:#64748b;">Lemondás vagy módosítás legkésőbb 24 órával az időpont előtt lehetséges telefonon (+36 20 391 2199). Házirendünk a weboldalon olvasható.</p>
      <div style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;text-align:center;">
        <p style="font-size:13px;color:#475569;margin-bottom:10px;">Elégedett voltál velünk? Nagyon hálásak vagyunk egy Google értékelésért!</p>
        <a href="${params.googleReviewUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:10px 22px;border-radius:999px;text-decoration:none;font-size:13px;font-weight:600;">★ Google vélemény írása</a>
      </div>
      `
    );
    return { subject: meta.subj, html };
  },

  // 12. Szalon / Réka értesítő új foglalásról vagy vendég lemondásról
  staffBookingAlert(
    kind: 'created' | 'cancelled_by_guest',
    params: {
      guestName: string;
      guestPhone: string;
      guestEmail?: string | null;
      staffName: string;
      bookingDate: string;
      startTime: string;
      endTime: string;
      servicesList: string[];
      totalPrice: number;
    }
  ): { subject: string; html: string } {
    const isCancel = kind === 'cancelled_by_guest';
    const subject = isCancel
      ? `❌ Lemondott időpont: ${params.bookingDate} ${params.startTime} (${params.guestName})`
      : `📅 Új online foglalás: ${params.bookingDate} ${params.startTime} (${params.guestName})`;
    const head = isCancel ? 'Vendég lemondta az időpontját' : 'Új online időpontfoglalás érkezett!';
    const intro = isCancel
      ? 'Az alábbi vendég lemondta a foglalt időpontját a hűségkártyáján:'
      : 'Új időpontfoglalás történt a weboldalon keresztül:';
    const itemsHtml = params.servicesList.map((s) => `<li>${s}</li>`).join('');
    const html = wrapLuxuryLayout(
      subject,
      head,
      `
      <p>${intro}</p>
      <div style="background:#faf9f6;border:1px solid ${isCancel ? '#fca5a5' : '#d4af37'};border-radius:12px;padding:18px;margin:18px 0;">
        <p style="margin:0 0 8px;"><strong>Vendég:</strong> ${params.guestName} (${params.guestPhone}${params.guestEmail ? ` • ${params.guestEmail}` : ''})</p>
        <p style="margin:0 0 8px;"><strong>Szakember:</strong> ${params.staffName}</p>
        <p style="margin:0 0 8px;"><strong>Időpont:</strong> ${params.bookingDate} • ${params.startTime} – ${params.endTime}</p>
        <p style="margin:0 0 6px;"><strong>Kezelések:</strong></p>
        <ul style="margin:0 0 10px;padding-left:18px;">${itemsHtml}</ul>
        <p style="margin:0;"><strong>Összeg:</strong> ${params.totalPrice.toLocaleString('hu-HU')} Ft</p>
      </div>
      <p style="text-align:center;margin-top:16px;">
        <a href="${SALON_URL}/admin" style="display:inline-block;background:#0f172a;color:#ffffff;padding:11px 24px;border-radius:999px;text-decoration:none;font-weight:700;">Megnyitás az Adminban</a>
      </p>
      `
    );
    return { subject, html };
  },
};

export async function getSalonNotifyEmails(db: D1Database, env: Env): Promise<string[]> {
  try {
    const row = await db
      .prepare("SELECT value FROM app_settings WHERE key = 'staff_notify_emails'")
      .first<{ value: string }>();
    const raw = (row?.value || env.STAFF_NOTIFY_EMAIL || '').trim();
    if (!raw) return [];
    return raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
  } catch {
    return [];
  }
}

export async function dispatchEmail(db: D1Database, env: Env, input: SendEmailInput): Promise<SendEmailResult> {
  // 1. Duplikáció ellenőrzés
  if (input.dedupKey) {
    const existing = await db.prepare('SELECT id FROM email_logs WHERE dedup_key = ?').bind(input.dedupKey).first();
    if (existing) {
      return { logged: false, sentLive: false, status: 'dedup_skipped' };
    }
  }

  const now = await getCurrentDate(db, env);
  const currentMonth = formatDateISO(now).slice(0, 7); // 'YYYY-MM'
  const isMkt = Boolean(input.isMarketing);

  // 2. Marketing hozzájárulás & Havi max 2 marketing email limit ellenőrzése
  if (isMkt) {
    if (!input.marketingOptIn) {
      return { logged: false, sentLive: false, status: 'opt_out_skipped' };
    }
    if (input.userId) {
      const mktCount = await db
        .prepare('SELECT COUNT(*) as cnt FROM email_logs WHERE user_id = ? AND is_marketing = 1 AND sent_month = ?')
        .bind(input.userId, currentMonth)
        .first<{ cnt: number }>();
      if (mktCount && mktCount.cnt >= RULES.maxMarketingEmailsPerMonth) {
        return { logged: false, sentLive: false, status: 'monthly_cap_skipped' };
      }
    }
  }

  const recipient = input.to.trim().toLowerCase();
  const mode = (env.EMAIL_MODE || (env.APP_ENV === 'production' ? 'live' : 'sandbox')).toLowerCase();
  const whitelist = (env.EMAIL_WHITELIST || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const canSendReal =
    Boolean(env.RESEND_API_KEY) &&
    !isDummyEmail(recipient) &&
    (mode === 'live' || whitelist.includes(recipient));

  let status: 'sent' | 'sandbox_logged' | 'failed' = 'sandbox_logged';
  let providerId: string | undefined;

  if (canSendReal && env.RESEND_API_KEY) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.RESEND_FROM_EMAIL || DEFAULT_FROM,
          to: [recipient],
          reply_to: REPLY_TO,
          subject: input.subject,
          html: input.html,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { id?: string };
        status = 'sent';
        providerId = json.id;
      } else {
        status = 'failed';
      }
    } catch {
      status = 'failed';
    }
  }

  await db
    .prepare(
      `INSERT INTO email_logs (recipient_email, user_id, booking_id, email_type, subject, html_body, status, is_marketing, sent_month, provider_id, dedup_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      recipient,
      input.userId || null,
      input.bookingId || null,
      input.emailType,
      input.subject,
      input.html,
      status,
      isMkt ? 1 : 0,
      currentMonth,
      providerId || null,
      input.dedupKey || null
    )
    .run();

  return {
    logged: true,
    sentLive: status === 'sent',
    status,
    providerId,
  };
}
