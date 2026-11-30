// functions/lib/email.ts
// Resend e-mail integráció + Dev Sandbox védelem + Mind a 10 szalon HTML e-mail sablon

import type { Env, TierKey } from './types';
import { TIER_SPECS } from './loyaltyRules';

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
}

export interface SendEmailResult {
  logged: boolean;
  sentLive: boolean;
  status: 'sent' | 'sandbox_logged' | 'failed' | 'dedup_skipped';
  providerId?: string;
}

function isDummyEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return !lower || !lower.includes('@') || lower.endsWith('.local') || lower.endsWith('.test');
}

function wrapLuxuryLayout(preheader: string, title: string, bodyHtml: string): string {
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
            <td style="background:linear-gradient(135deg,#ffffff 0%,#fdfbf7 100%);padding:28px 32px;border-bottom:2px solid #d4af37;text-align:center;">
              <div style="font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#a68523;font-weight:700;margin-bottom:6px;">SZÁZSZORSZÉP KOZMETIKA • MÓRAHALOM</div>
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
              <p style="margin:0 0 6px;"><strong>Százszorszép Kozmetika</strong> • 6782 Mórahalom, Kisvasút u. 9.</p>
              <p style="margin:0;">Telefon: +36 20 391 2199 • <a href="${SALON_URL}" style="color:#a68523;text-decoration:none;">szazszorszep-kozmetika.hu</a></p>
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
  // 1. Regisztrációs e-mail
  loyaltyWelcome(name: string): { subject: string; html: string } {
    const subject = 'Gratulálunk, Te is Százszorszép lettél! 🌸';
    const html = wrapLuxuryLayout(
      'Üdvözlünk a Százszorszép Klubban!',
      'Gratulálunk, Te is Százszorszép lettél!',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Örömmel köszöntünk a <strong>Százszorszép Klub</strong> tagjai között! Mostantól minden jogosult kozmetikai kezelésed után automatikusan hűségpontokat gyűjtesz.</p>
      <div style="background:#faf9f6;border:1px solid #e8dcc0;border-radius:12px;padding:18px;margin:20px 0;">
        <div style="font-weight:700;color:#8c6d1f;margin-bottom:8px;">A Százszorszép Klub legfontosabb szabályai:</div>
        <ul style="margin:0;padding-left:18px;font-size:14px;color:#475569;">
          <li><strong>Pontgyűjtés:</strong> <code>(kezelés ára × 50%) / 10</code> (1 pont = 1 Ft).</li>
          <li><strong>Kizárások:</strong> Dióda lézeres és esztétikai kezelések után nem jár pont, és pont nem váltható be rájuk.</li>
          <li><strong>Pontbeváltás:</strong> Legalább 10 000 ponttól használható fel kozmetikai kezelésekre (50 000 pont felett max. a listaár 50%-áig).</li>
          <li><strong>Szintek:</strong> Alap (0–50e Ft), Ezüst (50–150e Ft, +500 pt), Arany (150–300e Ft, +1 000 pt), Platina (300e Ft felett, +2 000 pt).</li>
          <li><strong>Születésnapi ajándékpont:</strong> Évente egyszer szintedtől függően 500–1 500 extra pont!</li>
          <li><strong>Érvényesség:</strong> A pontok az adott év december 31-ig érvényesek; 6 hónap szünet után 1 szintet visszalép a tagság.</li>
        </ul>
      </div>
      <p style="text-align:center;margin-top:24px;">
        <a href="${SALON_URL}/#loyalty" style="display:inline-block;background:#d4af37;color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:700;">Digitális kártyám megnyitása</a>
      </p>
      `
    );
    return { subject, html };
  },

  // 2. Pont értesítő e-mail
  loyaltyPointsAdded(
    name: string,
    pointsAdded: number,
    newBalance: number,
    serviceName: string,
    tier: TierKey,
    remainingToNextHuf: number,
    nextTierLabel: string | null
  ): { subject: string; html: string } {
    const subject = `+${pointsAdded.toLocaleString('hu-HU')} hűségpontot szereztél a Százszorszép Kozmetikában ✨`;
    const tierInfo = nextTierLabel
      ? `Még <strong>${remainingToNextHuf.toLocaleString('hu-HU')} Ft</strong> költés választ el a(z) <strong>${nextTierLabel}</strong> elérésétől.`
      : 'Gratulálunk, elérted a legmagasabb <strong>Platina</strong> szintet!';
    const html = wrapLuxuryLayout(
      `+${pointsAdded} pont jóváírva az egyenlegeden`,
      'Pontjóváírás értesítő',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Köszönjük, hogy ma nálunk jártál! A(z) <strong>${serviceName}</strong> kezelésed után jóváírtuk a hűségpontjaidat.</p>
      <div style="background:#faf9f6;border:1px solid #d4af37;border-radius:12px;padding:20px;text-align:center;margin:20px 0;">
        <div style="font-size:13px;color:#64748b;text-transform:uppercase;letter-spacing:0.1em;">Jóváírt pont</div>
        <div style="font-size:32px;font-weight:800;color:#b89650;margin:4px 0;">+${pointsAdded.toLocaleString('hu-HU')} pont</div>
        <div style="font-size:15px;color:#0f172a;margin-top:8px;">Aktuális egyenleged: <strong>${newBalance.toLocaleString('hu-HU')} pont</strong> (${newBalance.toLocaleString('hu-HU')} Ft)</div>
        <div style="font-size:13px;color:#64748b;margin-top:6px;">Szint: <strong>${TIER_SPECS[tier].label}</strong> • ${tierInfo}</div>
      </div>
      `
    );
    return { subject, html };
  },

  // 3. Szintlépés értesítő e-mail
  loyaltyTierUp(
    name: string,
    newTier: TierKey,
    bonusPoints: number,
    balance: number,
    remainingToNextHuf: number,
    nextTierLabel: string | null
  ): { subject: string; html: string } {
    const label = TIER_SPECS[newTier].label;
    const subject = `Gratulálunk, szintet léptél! (${label}) 🎉`;
    const nextLine = nextTierLabel
      ? `<p>A következő szintig (<strong>${nextTierLabel}</strong>) még <strong>${remainingToNextHuf.toLocaleString('hu-HU')} Ft</strong> költés hiányzik.</p>`
      : '<p>Elérted a Százszorszép Klub legfelső, exkluzív Platina fokozatát!</p>';
    const html = wrapLuxuryLayout(
      `Új szinted: ${label} (+${bonusPoints} ajándékpont)`,
      'Gratulálunk, szintet léptél!',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Csodálatos hírünk van: elérted a(z) <strong>${label}</strong> fokozatot a Százszorszép Klubban!</p>
      <div style="background:#fdfbf7;border:1px solid #d4af37;border-radius:12px;padding:20px;text-align:center;margin:18px 0;">
        <div style="font-size:14px;color:#8c6d1f;font-weight:700;">SZINTLÉPÉSI AJÁNDÉK</div>
        <div style="font-size:28px;font-weight:800;color:#0f172a;margin:6px 0;">+${bonusPoints.toLocaleString('hu-HU')} pont</div>
        <div style="font-size:15px;">Jelenlegi pont egyenleged: <strong>${balance.toLocaleString('hu-HU')} pont</strong></div>
      </div>
      ${nextLine}
      <p>Na, készen állsz a további pontgyűjtésre?</p>
      <p style="text-align:center;margin-top:20px;">
        <a href="${SALON_URL}/#booking" style="display:inline-block;background:#d4af37;color:#ffffff;padding:12px 28px;border-radius:999px;text-decoration:none;font-weight:700;">Foglalok időpontot</a>
      </p>
      `
    );
    return { subject, html };
  },

  // 4. Születésnapi értesítő
  loyaltyBirthday(name: string, tier: TierKey, bonusPoints: number, balance: number): { subject: string; html: string } {
    const subject = 'Boldog születésnapot! Ajándék pontokkal kedveskedünk 🎂';
    const html = wrapLuxuryLayout(
      `+${bonusPoints} születésnapi ajándékpont vár rád`,
      'Boldog születésnapot kívánunk!',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Születésnapod alkalmából a <strong>${TIER_SPECS[tier].label}</strong> tagságodhoz extra hűségpontokkal ajándékozunk meg!</p>
      <div style="background:#fdfbf7;border:1px solid #d4af37;border-radius:12px;padding:20px;text-align:center;margin:18px 0;">
        <div style="font-size:30px;font-weight:800;color:#b89650;">+${bonusPoints.toLocaleString('hu-HU')} ajándékpont</div>
        <div style="font-size:14px;color:#475569;margin-top:6px;">Új egyenleged: <strong>${balance.toLocaleString('hu-HU')} pont</strong></div>
      </div>
      <p style="text-align:center;">
        <a href="${SALON_URL}/#booking" style="display:inline-block;background:#d4af37;color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:700;">Időpontot foglalok</a>
      </p>
      `
    );
    return { subject, html };
  },

  // 5. Pontok törlése előtti figyelmeztető (3 lépcső)
  loyaltyExpiryWarning(name: string, balance: number, daysLeft: number, stepIndex: number): { subject: string; html: string } {
    const subject = `Már csak ${daysLeft} napod van felhasználni a ${balance.toLocaleString('hu-HU')} hűségpontodat! ⏳`;
    const html = wrapLuxuryLayout(
      `${balance} pont lejár december 31-én`,
      `Év végi pontértesítő (${stepIndex}/3)`,
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>Szeretnénk emlékeztetni, hogy az idei évben gyűjtött pontjaid <strong>december 31-én lejárnak</strong>. Már csak <strong>${daysLeft} napod</strong> maradt beváltani őket!</p>
      <p>Jelenlegi egyenleged: <strong>${balance.toLocaleString('hu-HU')} pont</strong> (1 pont = 1 Ft). Gyere el egy kényeztető kezelésre, és vásárold le őket!</p>
      <p style="text-align:center;margin-top:20px;">
        <a href="${SALON_URL}/#booking" style="display:inline-block;background:#d4af37;color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:700;">Időpontot foglalok</a>
      </p>
      `
    );
    return { subject, html };
  },

  // 6. Szint visszaesés előtti figyelmeztető (3 hó, 5 hó, 1 hét)
  loyaltyDowngradeWarning(name: string, tier: TierKey, stage: '3m' | '5m' | '1w'): { subject: string; html: string } {
    const label = TIER_SPECS[tier].label;
    let subject = 'Hiányzol nekünk a Százszorszép Kozmetikából! 🌸';
    let message = 'Már 3 hónapja nem találkoztunk egy szépítő kezelésen. Várunk szeretettel vissza a szalonba!';
    if (stage === '5m') {
      subject = 'Rég jártál nálunk – 1 hónap múlva visszalépsz egy szintet ⏳';
      message = `Már 5 hónapja nem vettél igénybe jogosult kezelést. Ha a következő 1 hónapban nem foglalsz, a(z) <strong>${label}</strong> besorolásod egy szinttel csökken. Segítsünk időpontot találni?`;
    } else if (stage === '1w') {
      subject = 'Már csak 1 hét a szinted megőrzéséhez! ⚠️';
      message = `Már csak <strong>1 heted</strong> maradt egy kozmetikai kezelés igénybevételére, mielőtt a(z) <strong>${label}</strong> szinted egy fokozattal visszalép.`;
    }
    const html = wrapLuxuryLayout(
      subject,
      'Szintmegőrzési emlékeztető',
      `
      <p>Kedves <strong>${name}</strong>!</p>
      <p>${message}</p>
      <p style="text-align:center;margin-top:20px;">
        <a href="${SALON_URL}/#booking" style="display:inline-block;background:#d4af37;color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:700;">Foglalok időpontot</a>
      </p>
      `
    );
    return { subject, html };
  },

  // 7-10. Foglalási visszaigazolás és 3 emlékeztető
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
};

export async function dispatchEmail(db: D1Database, env: Env, input: SendEmailInput): Promise<SendEmailResult> {
  // 1. Idempotencia / duplikáció ellenőrzés
  if (input.dedupKey) {
    const existing = await db
      .prepare('SELECT id FROM email_logs WHERE dedup_key = ?')
      .bind(input.dedupKey)
      .first();
    if (existing) {
      return { logged: false, sentLive: false, status: 'dedup_skipped' };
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
      `INSERT INTO email_logs (recipient_email, user_id, booking_id, email_type, subject, html_body, status, provider_id, dedup_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      recipient,
      input.userId || null,
      input.bookingId || null,
      input.emailType,
      input.subject,
      input.html,
      status,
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
