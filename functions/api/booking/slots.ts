// functions/api/booking/slots.ts
// Szabad idősávok lekérdezése dátum + szakember + több kezelés alapján

import { jsonResponse } from '../../lib/auth';
import { computeAvailableSlots } from '../../lib/bookingEngine';
import type { Env } from '../../lib/types';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  try {
    const body: { date?: string; staffId?: string; serviceIds?: string[] } = await request.json();
    if (!body.date || !body.staffId || !Array.isArray(body.serviceIds)) {
      return jsonResponse({ error: 'Hiányzó paraméterek (date, staffId, serviceIds)!' }, 400);
    }

    const result = await computeAvailableSlots(env.DB, env, {
      date: body.date,
      staffId: body.staffId,
      serviceIds: body.serviceIds,
    });

    return jsonResponse({ success: true, ...result });
  } catch (e: any) {
    return jsonResponse({ error: 'Hiba az idősávok számításakor', details: e.message }, 500);
  }
};
