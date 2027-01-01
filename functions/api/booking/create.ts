// functions/api/booking/create.ts
// Többkezeléses foglalás véglegesítése ütközés-ellenőrzéssel, kötelező jogi elfogadással és visszaigazoló e-maillel

import { getClientSession, jsonResponse } from '../../lib/auth';
import { computeAvailableSlots } from '../../lib/bookingEngine';
import { dispatchEmail, EmailTemplates, getSalonNotifyEmails } from '../../lib/email';
import { formatBudapestDateISO, getCurrentDate, minutesToTime, timeToMinutes } from '../../lib/time';
import { LOYALTY_CONFIG } from '../../../src/shared/loyaltyConfig';
import type { Env } from '../../lib/types';

function generateIcsContent(params: {
  bookingId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  servicesLabel: string;
  staffName: string;
}): string {
  const dateCompact = params.bookingDate.replace(/-/g, '');
  const startCompact = params.startTime.replace(':', '') + '00';
  const endCompact = params.endTime.replace(':', '') + '00';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Szazszorszep Kozmetika//Foglalo//HU',
    'BEGIN:VEVENT',
    `UID:${params.bookingId}@szazszorszep-kozmetika.hu`,
    `DTSTAMP:${dateCompact}T080000Z`,
    `DTSTART:${dateCompact}T${startCompact}`,
    `DTEND:${dateCompact}T${endCompact}`,
    `SUMMARY:Százszorszép Kozmetika – ${params.servicesLabel}`,
    `DESCRIPTION:Szakember: ${params.staffName} | Telefon: +36 20 391 2199`,
    'LOCATION:6782 Mórahalom, Kisvasút u. 9.',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  try {
    const body: any = await request.json();
    const {
      staffId,
      serviceIds,
      bookingDate,
      startTime,
      guestName,
      guestPhone,
      guestEmail,
      termsAccepted,
      notes,
    } = body;

    if (!termsAccepted) {
      return jsonResponse(
        { error: 'A foglalás véglegesítéséhez el kell fogadnod az Adatkezelési tájékoztatót és a Házirendet!' },
        400
      );
    }

    if (!staffId || !Array.isArray(serviceIds) || serviceIds.length === 0 || !bookingDate || !startTime) {
      return jsonResponse({ error: 'Hiányzó foglalási adatok (kezelés, szakember, dátum vagy időpont)!' }, 400);
    }

    if (!guestName || String(guestName).trim().length < 2) {
      return jsonResponse({ error: 'Kérlek add meg a nevedet!' }, 400);
    }
    const cleanPhone = String(guestPhone || '').replace(/[^\d+]/g, '').trim();
    if (cleanPhone.length < 8) {
      return jsonResponse({ error: 'Kérlek adj meg egy valós telefonszámot!' }, 400);
    }
    const cleanEmail = String(guestEmail || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return jsonResponse({ error: 'A visszaigazoló és emlékeztető e-mailekhez kérlek adj meg egy valós e-mail címet!' }, 400);
    }

    // Atomi szabad idősáv újra-ellenőrzés dupla-foglalás & ütközés ellen
    const slotCheck = await computeAvailableSlots(env.DB, env, {
      date: bookingDate,
      staffId,
      serviceIds,
    });

    if (!slotCheck.available || !slotCheck.slots.includes(startTime)) {
      return jsonResponse(
        {
          error: slotCheck.reason || 'A kiválasztott időpont sajnos már foglalt vagy ütközik egy másik kezeléssel. Kérlek válassz másik sávot!',
        },
        409
      );
    }

    // Részletes szolgáltatások és szakember lekérése
    const placeholders = serviceIds.map(() => '?').join(',');
    const svcRows = await env.DB.prepare(`SELECT * FROM services WHERE id IN (${placeholders})`).bind(...serviceIds).all<any>();
    const services = svcRows.results || [];
    const staffRow = await env.DB.prepare('SELECT id, name FROM staff WHERE id = ?').bind(staffId).first<any>();

    // Vendég user_id összerendelése ha be van lépve vagy egyezik telefon/email
    const clientSess = await getClientSession(request, env);
    let userId: string | null = clientSess?.userId || null;
    if (!userId) {
      const matched = await env.DB.prepare(
        `SELECT id FROM users WHERE phone = ? OR REPLACE(phone, ' ', '') = ? OR LOWER(email) = LOWER(?) LIMIT 1`
      )
        .bind(cleanPhone, cleanPhone, cleanEmail)
        .first<{ id: string }>();
      if (matched) userId = matched.id;
    }

    const now = await getCurrentDate(env.DB, env);
    const todayIso = formatBudapestDateISO(now);
    const endTime = minutesToTime(timeToMinutes(startTime) + slotCheck.totalDurationMin);
    const bookingId = `bk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

    await env.DB.prepare(
      `INSERT INTO bookings (id, user_id, staff_id, guest_name, guest_phone, guest_email, booking_date, start_time, end_time, total_duration_min, total_price, status, terms_accepted_at, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?)`
    )
      .bind(
        bookingId,
        userId,
        staffId,
        String(guestName).trim(),
        cleanPhone,
        cleanEmail,
        bookingDate,
        startTime,
        endTime,
        slotCheck.totalDurationMin,
        slotCheck.totalPrice,
        now.toISOString(),
        notes ? String(notes).trim() : null,
        todayIso,
        todayIso
      )
      .run();

    for (const s of services) {
      await env.DB.prepare(
        `INSERT INTO booking_items (booking_id, service_id, service_name, duration_min, price, points_eligible, points_redeemable, exclusive_group)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(bookingId, s.id, s.name, s.duration_min, s.price, s.points_eligible, s.points_redeemable, s.exclusive_group || null)
        .run();
    }

    // Foglalás napi visszaigazoló e-mail (1/4)
    const servicesList = services.map((s) => `${s.name} (${s.duration_min} perc – ${Number(s.price).toLocaleString('hu-HU')} Ft)`);
    const tpl = EmailTemplates.bookingEmail('confirmation', {
      guestName: String(guestName).trim(),
      staffName: staffRow?.name || 'Szakemberünk',
      bookingDate,
      startTime,
      endTime,
      servicesList,
      totalPrice: slotCheck.totalPrice,
      googleReviewUrl: LOYALTY_CONFIG.googleReviewUrl,
    });

    await dispatchEmail(env.DB, env, {
      to: cleanEmail,
      userId,
      bookingId,
      emailType: 'booking_confirmation',
      subject: tpl.subject,
      html: tpl.html,
      dedupKey: `booking_conf:${bookingId}`,
    });

    // Szalon / Réka értesítő e-mail új foglalásról (ha van beállított értesítési e-mail)
    const notifyEmails = await getSalonNotifyEmails(env.DB, env);
    if (notifyEmails.length > 0) {
      const staffAlert = EmailTemplates.staffBookingAlert('created', {
        guestName: String(guestName).trim(),
        guestPhone: cleanPhone,
        guestEmail: cleanEmail,
        staffName: staffRow?.name || 'Szakember',
        bookingDate,
        startTime,
        endTime,
        servicesList,
        totalPrice: slotCheck.totalPrice,
      });
      for (const toAddr of notifyEmails) {
        await dispatchEmail(env.DB, env, {
          to: toAddr,
          bookingId,
          emailType: 'staff_booking_created',
          subject: staffAlert.subject,
          html: staffAlert.html,
          dedupKey: `staff_bk_new:${bookingId}:${toAddr}`,
        });
      }
    }

    const icsContent = generateIcsContent({
      bookingId,
      bookingDate,
      startTime,
      endTime,
      servicesLabel: services.map((s) => s.name).join(', '),
      staffName: staffRow?.name || 'Százszorszép Kozmetika',
    });

    return jsonResponse(
      {
        success: true,
        message: 'Időpontfoglalásod sikeresen rögzítve! A visszaigazolást elküldtük e-mailben.',
        booking: {
          id: bookingId,
          bookingDate,
          startTime,
          endTime,
          totalDurationMin: slotCheck.totalDurationMin,
          totalPrice: slotCheck.totalPrice,
          staffName: staffRow?.name,
          services,
          icsContent,
          googleReviewUrl: LOYALTY_CONFIG.googleReviewUrl,
        },
      },
      201
    );
  } catch (e: any) {
    return jsonResponse({ error: 'Hiba a foglalás mentésekor', details: e.message }, 500);
  }
};
