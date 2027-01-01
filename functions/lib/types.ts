// functions/lib/types.ts
// Közös backend típusok (Százszorszép Hűségprogram + Online Foglaló)

export interface Env {
  DB: D1Database;
  APP_ENV?: string;
  ADMIN_PIN?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  EMAIL_MODE?: string;
  EMAIL_WHITELIST?: string;
  STAFF_NOTIFY_EMAIL?: string;
  SESSION_SECRET?: string;
  TEST_SECRET?: string;
}

export type TierKey = 'alap' | 'arany' | 'premium';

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
