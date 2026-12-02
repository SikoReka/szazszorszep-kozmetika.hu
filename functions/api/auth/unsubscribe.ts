// functions/api/auth/unsubscribe.ts
// Egykattintásos leiratkozás a marketing célú hűségprogram e-mailekről (GDPR megfelelőség)

import type { Env } from '../../lib/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);
  const token = (url.searchParams.get('token') || '').trim();

  if (!token) {
    return new Response('Hiányzó leiratkozási token.', { status: 400 });
  }

  const user = await env.DB.prepare('SELECT id, name FROM users WHERE unsubscribe_token = ?').bind(token).first<any>();
  if (!user) {
    return new Response('Érvénytelen vagy lejárt leiratkozási link.', { status: 404 });
  }

  await env.DB.prepare('UPDATE users SET marketing_opt_in = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .bind(user.id)
    .run();

  const html = `<!DOCTYPE html>
<html lang="hu">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Leiratkozás</title></head>
<body style="font-family:Arial,sans-serif;background:#faf9f6;padding:40px 16px;text-align:center;color:#0f172a;">
  <div style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;">
    <h1 style="font-family:Georgia,serif;color:#8c6d1f;">Sikeres leiratkozás 🌸</h1>
    <p>Kedves <strong>${user.name}</strong>! Eltávolítottunk a marketing célú értesítőink listájáról.</p>
    <p style="font-size:14px;color:#64748b;">A hűségkártyád, a pontjaid és a foglalási értesítőid természetesen változatlanul aktívak maradnak.</p>
    <a href="/" style="display:inline-block;margin-top:16px;background:#d4af37;color:#fff;padding:10px 22px;border-radius:999px;text-decoration:none;font-weight:700;">Vissza a főoldalra</a>
  </div>
</body>
</html>`;

  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
};
