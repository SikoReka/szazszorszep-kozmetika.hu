// functions/lib/types.ts
// Közös backend típusok Cloudflare Pages Functions + Cron Worker számára

export interface Env {
  DB: D1Database;
  APP_ENV?: string;
  ADMIN_PIN?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  EMAIL_MODE?: string; // 'sandbox' | 'live'
  EMAIL_WHITELIST?: string; // vesszővel elválasztott teszt e-mailek
  SESSION_SECRET?: string;
  TEST_SECRET?: string;
}

export type TierKey = 'alap' | 'ezust' | 'arany' | 'platina';

export interface StaffSession {
  kind: 'staff';
  staffId: string;
  name: string;
  role: 'admin' | 'staff';
  exp: number;
}

export interface ClientSession {
  kind: 'client';
  userId: string;
  phone: string;
  exp: number;
}

export type AnySession = StaffSession | ClientSession;
