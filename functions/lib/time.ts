// functions/lib/time.ts
// Időkezelő segédfüggvények + dev időutazás támogatás (simulated_now)

import type { Env } from './types';

export async function getCurrentDate(db: D1Database, env?: Env): Promise<Date> {
  // Csak dev környezetben engedélyezzük a szimulált órát
  const allowSim = !env || env.APP_ENV === 'dev' || env.APP_ENV === 'preview';
  if (allowSim) {
    try {
      const row = await db
        .prepare("SELECT value FROM app_settings WHERE key = 'simulated_now'")
        .first<{ value: string }>();
      if (row && row.value) {
        const d = new Date(row.value);
        if (!Number.isNaN(d.getTime())) return d;
      }
    } catch {
      // app_settings még nem létezik migráció előtt
    }
  }
  return new Date();
}

export function formatDateISO(d: Date): string {
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addDaysISO(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDateISO(dt);
}

export function addMonthsISO(dateIso: string, months: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const targetMonth = m - 1 + months;
  const targetYear = y + Math.floor(targetMonth / 12);
  const normMonth = ((targetMonth % 12) + 12) % 12;
  const maxDayInMonth = new Date(Date.UTC(targetYear, normMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDayInMonth);
  return formatDateISO(new Date(Date.UTC(targetYear, normMonth, clampedDay)));
}

export function diffDaysISO(laterIso: string, earlierIso: string): number {
  const [y1, m1, d1] = laterIso.split('-').map(Number);
  const [y2, m2, d2] = earlierIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t1 - t2) / (1000 * 60 * 60 * 24));
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getDayOfWeekFromISO(dateIso: string): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Vasárnap ... 6=Szombat
}

const budapestFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Budapest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function getBudapestParts(d: Date): { dateIso: string; minutesOfDay: number } {
  const parts = budapestFormatter.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const hh = get('hour') === '24' ? '00' : get('hour');
  const mm = get('minute');
  return {
    dateIso: `${get('year')}-${get('month')}-${get('day')}`,
    minutesOfDay: Number(hh) * 60 + Number(mm),
  };
}

export function formatBudapestDateISO(d: Date): string {
  return getBudapestParts(d).dateIso;
}

export function hoursUntilBudapestSlot(now: Date, bookingDateIso: string, startTime: string): number {
  const [y, m, d] = bookingDateIso.split('-').map(Number);
  const [hh, mm] = startTime.split(':').map(Number);
  const targetAsUtc = Date.UTC(y, m - 1, d, hh, mm, 0);

  // Kiszámoljuk az aktuális Europe/Budapest időeltolást az adott napon (CET/CEST pontosan)
  const bpNow = getBudapestParts(now);
  const [ny, nm, nd] = bpNow.dateIso.split('-').map(Number);
  const nowBpAsUtc = Date.UTC(ny, nm - 1, nd, Math.floor(bpNow.minutesOfDay / 60), bpNow.minutesOfDay % 60, 0);
  return (targetAsUtc - nowBpAsUtc) / (1000 * 60 * 60);
}
