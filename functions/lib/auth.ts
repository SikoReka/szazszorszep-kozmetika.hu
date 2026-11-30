// functions/lib/auth.ts
// Szerver-oldali jogosultság ellenőrzés Staff (Réka/Csilla/Vivi) és Vendég sessionökhöz

import {
  CLIENT_COOKIE_NAME,
  STAFF_COOKIE_NAME,
  parseCookies,
  verifySessionToken,
} from './crypto';
import type { ClientSession, Env, StaffSession } from './types';

export function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  });
}

export async function getStaffSession(request: Request, env: Env): Promise<StaffSession | null> {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const cookieToken = cookies[STAFF_COOKIE_NAME];
  if (cookieToken) {
    const sess = await verifySessionToken<StaffSession>(cookieToken, env);
    if (sess && sess.kind === 'staff') return sess;
  }

  // Backward-compatibility / API header fallback (ADMIN_PIN -> Réka admin)
  const headerPin = request.headers.get('x-admin-pin');
  const validPin = env.ADMIN_PIN || '2026';
  if (headerPin && headerPin === validPin) {
    return {
      kind: 'staff',
      staffId: 'reka',
      name: 'Sikó Réka',
      role: 'admin',
      exp: Date.now() + 60000,
    };
  }

  return null;
}

export async function requireStaff(
  request: Request,
  env: Env,
  requiredRole?: 'admin' | 'staff'
): Promise<{ session: StaffSession } | { errorResponse: Response }> {
  const session = await getStaffSession(request, env);
  if (!session) {
    return {
      errorResponse: jsonResponse({ error: 'Bejelentkezés szükséges a szalon felülethez!' }, 401),
    };
  }
  if (requiredRole === 'admin' && session.role !== 'admin') {
    return {
      errorResponse: jsonResponse({ error: 'Ehhez a művelethez főadmin (Réka) jogosultság szükséges!' }, 403),
    };
  }
  return { session };
}

export async function getClientSession(request: Request, env: Env): Promise<ClientSession | null> {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const cookieToken = cookies[CLIENT_COOKIE_NAME];
  if (!cookieToken) return null;
  const sess = await verifySessionToken<ClientSession>(cookieToken, env);
  if (sess && sess.kind === 'client') return sess;
  return null;
}

export function isTestAuthorized(request: Request, env: Env): boolean {
  if (env.APP_ENV === 'production') return false;
  const secret = env.TEST_SECRET;
  const provided = request.headers.get('x-test-secret');
  if (secret && provided && secret === provided) return true;
  // Dev local fallback ha .dev.vars-ban van
  if (!secret && env.APP_ENV === 'dev' && provided === 'szaszszorszep_dev_playwright_test_secret_2026') {
    return true;
  }
  return false;
}
