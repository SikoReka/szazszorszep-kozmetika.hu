// functions/api/admin/emails.ts
// Kiküldött & Sandbox e-mailek audit naplója + HTML előnézet Réka (Főadmin) számára

import { jsonResponse, requireStaff } from '../../lib/auth';
import type { Env } from '../../lib/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const auth = await requireStaff(request, env, 'admin');
  if ('errorResponse' in auth) return auth.errorResponse;

  const rows = await env.DB.prepare(
    `SELECT id, recipient_email, user_id, booking_id, email_type, subject, html_body, status, provider_id, dedup_key, created_at
     FROM email_logs
     ORDER BY id DESC
     LIMIT 60`
  ).all();

  return jsonResponse({ success: true, emails: rows.results || [] });
};
