// functions/lib/crypto.ts
// Jelszó/PIN hash-elés és aláírt HttpOnly Session Cookie kezelés (natív Web Crypto API)

import type { AnySession, Env } from './types';

const FALLBACK_SECRET = 'szaszszorszep_dev_fallback_secret_change_me_2026';
export const STAFF_COOKIE_NAME = 'szasz_staff_session';
export const CLIENT_COOKIE_NAME = 'szasz_client_session';

function getSecret(env: Env): string {
  return env.SESSION_SECRET || FALLBACK_SECRET;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function base64UrlEncode(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export async function hashPin(pin: string, salt = 'szasz2026'): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin.trim()}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return `${salt}$${toHex(digest)}`;
}

export async function verifyPin(pin: string, storedHash: string | null | undefined, legacyPlainPin?: string | null): Promise<boolean> {
  const clean = pin.trim();
  if (storedHash) {
    const [salt] = storedHash.split('$');
    const computed = await hashPin(clean, salt || 'szasz2026');
    if (computed === storedHash) return true;
  }
  if (legacyPlainPin && legacyPlainPin.trim() === clean) {
    return true;
  }
  return false;
}

async function signData(payloadStr: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadStr));
  return toHex(sig);
}

export async function createSessionToken(payload: AnySession, env: Env): Promise<string> {
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = await signData(encoded, getSecret(env));
  return `${encoded}.${sig}`;
}

export async function verifySessionToken<T extends AnySession>(token: string | undefined | null, env: Env): Promise<T | null> {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  const expectedSig = await signData(encoded, getSecret(env));
  if (sig !== expectedSig) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as T;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

export function buildSessionCookie(name: string, token: string, maxAgeSeconds = 60 * 60 * 24 * 7, isSecure = true): string {
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

export function clearSessionCookie(name: string): string {
  return `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
