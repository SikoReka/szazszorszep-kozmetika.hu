// functions/lib/dbSetup.ts
// Idempotens D1 séma inicializáló, FIFO pont-tétel migráció és alapadat feltöltő

import { hashPin } from './crypto';
import { addDaysISO, formatDateISO, getDayOfWeekFromISO } from './time';

export const HUNGARIAN_HOLIDAYS: Array<{ date: string; title: string }> = [
  // 2026
  { date: '2026-01-01', title: 'Újév' },
  { date: '2026-03-15', title: 'Nemzeti ünnep (1848)' },
  { date: '2026-04-03', title: 'Nagypéntek' },
  { date: '2026-04-05', title: 'Húsvétvasárnap' },
  { date: '2026-04-06', title: 'Húsvéthétfő' },
  { date: '2026-05-01', title: 'A munka ünnepe' },
  { date: '2026-05-24', title: 'Pünkösdvasárnap' },
  { date: '2026-05-25', title: 'Pünkösdhétfő' },
  { date: '2026-08-20', title: 'Államalapítás ünnepe' },
  { date: '2026-10-23', title: '1956-os forradalom ünnepe' },
  { date: '2026-11-01', title: 'Mindenszentek' },
  { date: '2026-12-25', title: 'Karácsony' },
  { date: '2026-12-26', title: 'Karácsony másnapja' },
  // 2027
  { date: '2027-01-01', title: 'Újév' },
  { date: '2027-03-15', title: 'Nemzeti ünnep (1848)' },
  { date: '2027-03-26', title: 'Nagypéntek' },
  { date: '2027-03-28', title: 'Húsvétvasárnap' },
  { date: '2027-03-29', title: 'Húsvéthétfő' },
  { date: '2027-05-01', title: 'A munka ünnepe' },
  { date: '2027-05-16', title: 'Pünkösdvasárnap' },
  { date: '2027-05-17', title: 'Pünkösdhétfő' },
  { date: '2027-08-20', title: 'Államalapítás ünnepe' },
  { date: '2027-10-23', title: '1956-os forradalom ünnepe' },
  { date: '2027-11-01', title: 'Mindenszentek' },
  { date: '2027-12-25', title: 'Karácsony' },
  { date: '2027-12-26', title: 'Karácsony másnapja' },
];

export async function runDatabaseSetup(db: D1Database, baseDate?: Date): Promise<string[]> {
  const logs: string[] = [];

  const statements = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      pin TEXT,
      pin_hash TEXT,
      birth_date TEXT,
      picture TEXT,
      stamps INTEGER DEFAULT 0,
      total_stamps INTEGER DEFAULT 0,
      rewards_redeemed INTEGER DEFAULT 0,
      points_balance INTEGER DEFAULT 0,
      total_spent INTEGER DEFAULT 0,
      lifetime_earned_points INTEGER DEFAULT 0,
      tier TEXT DEFAULT 'alap',
      marketing_opt_in INTEGER DEFAULT 0,
      unsubscribe_token TEXT,
      last_eligible_visit_at DATETIME,
      tier_downgraded_at DATETIME,
      birthday_bonus_year INTEGER,
      terms_accepted_at DATETIME,
      qr_token TEXT NOT NULL UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS point_lots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      source_type TEXT NOT NULL,
      initial_points INTEGER NOT NULL,
      remaining_points INTEGER NOT NULL,
      earned_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      service_id TEXT,
      service_name TEXT,
      booking_id TEXT,
      expiry_notified_at TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS stamps_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      admin_name TEXT DEFAULT 'Réka',
      action TEXT NOT NULL,
      previous_stamps INTEGER NOT NULL,
      new_stamps INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS points_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      admin_name TEXT DEFAULT 'Réka',
      action TEXT NOT NULL,
      points_delta INTEGER NOT NULL,
      spent_delta INTEGER DEFAULT 0,
      previous_points INTEGER NOT NULL,
      new_points INTEGER NOT NULL,
      previous_tier TEXT,
      new_tier TEXT,
      service_id TEXT,
      service_name TEXT,
      booking_id TEXT,
      note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'staff',
      title TEXT,
      color TEXT DEFAULT '#b89650',
      pin_hash TEXT NOT NULL,
      active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS services (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      duration_min INTEGER NOT NULL,
      price INTEGER NOT NULL,
      points_eligible INTEGER DEFAULT 1,
      points_redeemable INTEGER DEFAULT 1,
      exclusive_group TEXT,
      schedule_mode TEXT DEFAULT 'regular',
      description TEXT,
      active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS staff_services (
      staff_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      PRIMARY KEY (staff_id, service_id)
    )`,
    `CREATE TABLE IF NOT EXISTS staff_weekly_schedules (
      staff_id TEXT NOT NULL,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      active INTEGER DEFAULT 1,
      PRIMARY KEY (staff_id, day_of_week)
    )`,
    `CREATE TABLE IF NOT EXISTS calendar_overrides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      override_date TEXT NOT NULL,
      type TEXT NOT NULL,
      staff_id TEXT,
      service_category TEXT,
      start_time TEXT,
      end_time TEXT,
      title TEXT NOT NULL,
      color TEXT DEFAULT 'green',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      staff_id TEXT NOT NULL,
      guest_name TEXT NOT NULL,
      guest_phone TEXT NOT NULL,
      guest_email TEXT NOT NULL,
      booking_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      total_duration_min INTEGER NOT NULL,
      total_price INTEGER NOT NULL,
      points_redeemed INTEGER DEFAULT 0,
      points_awarded INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'confirmed',
      terms_accepted_at DATETIME NOT NULL,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS booking_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      service_name TEXT NOT NULL,
      duration_min INTEGER NOT NULL,
      price INTEGER NOT NULL,
      points_eligible INTEGER DEFAULT 1,
      points_redeemable INTEGER DEFAULT 1,
      exclusive_group TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_email TEXT NOT NULL,
      user_id TEXT,
      booking_id TEXT,
      email_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      html_body TEXT,
      status TEXT NOT NULL,
      is_marketing INTEGER DEFAULT 0,
      sent_month TEXT,
      provider_id TEXT,
      dedup_key TEXT UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
  ];

  for (const sql of statements) {
    await db.prepare(sql).run();
  }
  logs.push('Core tables verified/created');

  const alterColumns = [
    'ALTER TABLE users ADD COLUMN phone TEXT',
    'ALTER TABLE users ADD COLUMN pin TEXT',
    'ALTER TABLE users ADD COLUMN pin_hash TEXT',
    'ALTER TABLE users ADD COLUMN birth_date TEXT',
    'ALTER TABLE users ADD COLUMN points_balance INTEGER DEFAULT 0',
    'ALTER TABLE users ADD COLUMN total_spent INTEGER DEFAULT 0',
    'ALTER TABLE users ADD COLUMN lifetime_earned_points INTEGER DEFAULT 0',
    "ALTER TABLE users ADD COLUMN tier TEXT DEFAULT 'alap'",
    'ALTER TABLE users ADD COLUMN marketing_opt_in INTEGER DEFAULT 0',
    'ALTER TABLE users ADD COLUMN unsubscribe_token TEXT',
    'ALTER TABLE users ADD COLUMN last_eligible_visit_at DATETIME',
    'ALTER TABLE users ADD COLUMN tier_downgraded_at DATETIME',
    'ALTER TABLE users ADD COLUMN birthday_bonus_year INTEGER',
    'ALTER TABLE users ADD COLUMN terms_accepted_at DATETIME',
    'ALTER TABLE email_logs ADD COLUMN is_marketing INTEGER DEFAULT 0',
    'ALTER TABLE email_logs ADD COLUMN sent_month TEXT',
  ];

  for (const alt of alterColumns) {
    try {
      await db.prepare(alt).run();
    } catch {
      // már létezik az oszlop
    }
  }

  // Migrációs átfedés: régi 'ezust'/'platina' értékek tisztítása ha maradtak
  try {
    await db.prepare("UPDATE users SET tier = 'arany' WHERE tier = 'ezust'").run();
    await db.prepare("UPDATE users SET tier = 'premium' WHERE tier = 'platina'").run();
  } catch {
    // ignore
  }
  logs.push('User & email_logs column migrations applied');

  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone)',
    'CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)',
    'CREATE INDEX IF NOT EXISTS idx_users_qr_token ON users(qr_token)',
    'CREATE INDEX IF NOT EXISTS idx_users_unsub_token ON users(unsubscribe_token)',
    'CREATE INDEX IF NOT EXISTS idx_point_lots_fifo ON point_lots(user_id, expires_at, id)',
    'CREATE INDEX IF NOT EXISTS idx_points_log_user ON points_log(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(booking_date, staff_id)',
    'CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_calendar_overrides_date ON calendar_overrides(override_date)',
    'CREATE INDEX IF NOT EXISTS idx_email_logs_marketing ON email_logs(user_id, is_marketing, sent_month)',
  ];
  for (const idx of indexes) {
    await db.prepare(idx).run();
  }

  const existingStaff = await db.prepare('SELECT COUNT(*) as cnt FROM staff').first<{ cnt: number }>();
  if (!existingStaff || existingStaff.cnt === 0) {
    const rekaHash = await hashPin('2026', 'staff_reka');
    const csillaHash = await hashPin('1111', 'staff_csilla');
    const viviHash = await hashPin('2222', 'staff_vivi');

    await db
      .prepare(
        `INSERT INTO staff (id, name, role, title, color, pin_hash, active, sort_order) VALUES
         ('reka', 'Sikó Réka', 'admin', 'Tulajdonos & Kozmetikus Mester', '#b89650', ?, 1, 1),
         ('csilla', 'Dr. Csilla', 'staff', 'Esztétikai Specialista', '#4f7a65', ?, 1, 2),
         ('vivi', 'Vivi', 'staff', 'Kozmetikus & Szempilla Stylist', '#7c6a9c', ?, 1, 3)`
      )
      .bind(rekaHash, csillaHash, viviHash)
      .run();
    logs.push('Seeded default staff (Réka, Csilla, Vivi)');
  }

  const existingServices = await db.prepare('SELECT COUNT(*) as cnt FROM services').first<{ cnt: number }>();
  if (!existingServices || existingServices.cnt === 0) {
    const seedServices = [
      ['bajusz-gyanta', 'Bajusz gyanta', 'gyanta', 15, 2000, 1, 1, null, 'regular', 'Gyors és kíméletes szőrtelenítés az ajak feletti területen.', 1],
      ['alap-smink', 'Alap smink', 'smink', 45, 5000, 1, 1, null, 'regular', 'Természetes, tartós nappali smink minőségi termékekkel.', 2],
      ['mesotica-hyaluron', 'Mesotica Hyaluron 3D kezelés', 'arckezeles', 60, 17500, 1, 1, null, 'regular', 'Mélyhidratáló peptid- és hialuron terápia a feszes bőrért.', 3],
      ['szazszorszep-ritual', 'Százszorszép Rituálé', 'arckezeles', 90, 19900, 1, 1, null, 'regular', 'Teljes körű személyre szabott arckezelés ultrahanggal és masszázzsal.', 4],
      ['thesera-lifting', 'Thesera Fájdalommentes Arclifting', 'arckezeles', 75, 28000, 1, 1, null, 'regular', 'Felszívódó kollagénszálas arcfeszesítő kezelés.', 5],
      ['szempilla-lifting', 'Szempilla Lifting & Tartós Festés', 'szem', 60, 9500, 1, 1, null, 'regular', 'Természetes pillák ívelése és tartós festése.', 6],
      ['szemoldok-laminalas', 'Szemöldök Laminálás & Formázás', 'szem', 45, 8500, 1, 1, null, 'regular', 'Dús, rendezett és tartós szemöldökforma.', 7],
      ['arcmasszazs', 'Kényeztető Arc- és Dekoltázsmasszázs', 'masszazs', 45, 12000, 1, 1, 'ems_massage', 'regular', 'Mélyen relaxáló masszázs — a nyugalom szigete (EMS kezeléssel nem ütközhet).', 8],
      ['ems-alakformalas', 'EMS Alakformáló Kezelés', 'test_ems', 45, 15000, 1, 1, 'ems_massage', 'regular', 'Elektromos izomstimulációs alakformálás (masszázzsal nem egyeztethető egy időbe).', 9],
      ['dioda-honalj', 'Elysion Pro Dióda Lézer – Hónalj', 'lezer', 20, 12000, 0, 0, null, 'specific_dates', 'Dióda lézeres szőrtelenítés előre meghirdetett vasárnapokon. (Pontjóváírás/beváltás nélkül)', 10],
      ['dioda-teljes-lab', 'Elysion Pro Dióda Lézer – Teljes láb', 'lezer', 60, 35000, 0, 0, null, 'specific_dates', 'Teljes láb dióda lézeres szőrtelenítés kijelölt vasárnapokon. (Pontjóváírás/beváltás nélkül)', 11],
      ['esztetika-konzultacio', 'Esztétikai Kezelés & Bőrbooster', 'esztetika', 45, 35000, 0, 0, null, 'specific_dates', 'Esztétikai kezelés előre meghirdetett szombatokon Csillánál. (Pontjóváírás/beváltás nélkül)', 12],
      ['esztetika-hialuron', 'Orvos-Esztétikai Feltöltés', 'esztetika', 60, 55000, 0, 0, null, 'specific_dates', 'Prémium hialuronsavas feltöltés előre meghirdetett esztétika szombatokon. (Pontjóváírás/beváltás nélkül)', 13],
    ];

    for (const s of seedServices) {
      await db
        .prepare(
          `INSERT INTO services (id, name, category, duration_min, price, points_eligible, points_redeemable, exclusive_group, schedule_mode, description, active, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .bind(s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], s[10])
        .run();
    }

    const pairings: Array<[string, string]> = [
      ['reka', 'bajusz-gyanta'],
      ['reka', 'alap-smink'],
      ['reka', 'mesotica-hyaluron'],
      ['reka', 'szazszorszep-ritual'],
      ['reka', 'thesera-lifting'],
      ['reka', 'szempilla-lifting'],
      ['reka', 'szemoldok-laminalas'],
      ['reka', 'arcmasszazs'],
      ['reka', 'ems-alakformalas'],
      ['reka', 'dioda-honalj'],
      ['reka', 'dioda-teljes-lab'],
      ['vivi', 'bajusz-gyanta'],
      ['vivi', 'alap-smink'],
      ['vivi', 'szazszorszep-ritual'],
      ['vivi', 'szempilla-lifting'],
      ['vivi', 'szemoldok-laminalas'],
      ['vivi', 'arcmasszazs'],
      ['csilla', 'esztetika-konzultacio'],
      ['csilla', 'esztetika-hialuron'],
    ];

    for (const [staffId, serviceId] of pairings) {
      await db.prepare('INSERT OR IGNORE INTO staff_services (staff_id, service_id) VALUES (?, ?)').bind(staffId, serviceId).run();
    }

    for (const staffId of ['reka', 'vivi']) {
      for (let dow = 1; dow <= 5; dow++) {
        await db
          .prepare('INSERT OR IGNORE INTO staff_weekly_schedules (staff_id, day_of_week, start_time, end_time, active) VALUES (?, ?, ?, ?, 1)')
          .bind(staffId, dow, '09:00', '17:00')
          .run();
      }
    }
    logs.push('Seeded default services, staff assignments & weekly schedules');
  }

  const existingOverrides = await db.prepare('SELECT COUNT(*) as cnt FROM calendar_overrides').first<{ cnt: number }>();
  const hadAnyOverrides = Boolean(existingOverrides && existingOverrides.cnt > 0);

  // Ünnepnapok idempotens szinkronizálása (2026 + 2027), akkor is ha korábban már léteztek bejegyzések
  let holidaysSynced = 0;
  for (const hol of HUNGARIAN_HOLIDAYS) {
    const exists = await db
      .prepare("SELECT id FROM calendar_overrides WHERE type = 'holiday' AND override_date = ? LIMIT 1")
      .bind(hol.date)
      .first();
    if (!exists) {
      await db
        .prepare(
          `INSERT INTO calendar_overrides (override_date, type, staff_id, service_category, title, color)
           VALUES (?, 'holiday', NULL, NULL, ?, 'green')`
        )
        .bind(hol.date, hol.title)
        .run();
      holidaysSynced++;
    }
  }
  if (holidaysSynced > 0) logs.push(`Synced ${holidaysSynced} Hungarian holidays (2026-2027)`);

  if (!hadAnyOverrides) {
    const refDate = baseDate || new Date();
    const todayIso = formatDateISO(refDate);
    let laserAdded = 0;
    let estAdded = 0;
    for (let i = 1; i <= 55; i++) {
      const dt = addDaysISO(todayIso, i);
      const dow = getDayOfWeekFromISO(dt);
      const isHol = HUNGARIAN_HOLIDAYS.some((h) => h.date === dt);
      if (isHol) continue;

      if (dow === 0 && laserAdded < 3 && i % 14 < 8) {
        await db
          .prepare(
            `INSERT INTO calendar_overrides (override_date, type, staff_id, service_category, start_time, end_time, title, color)
             VALUES (?, 'special_open_day', 'reka', 'lezer', '09:00', '16:00', 'Dióda Lézer Nap (Réka)', 'gold')`
          )
          .bind(dt)
          .run();
        laserAdded++;
      }
      if (dow === 6 && estAdded < 3 && i % 14 < 8) {
        await db
          .prepare(
            `INSERT INTO calendar_overrides (override_date, type, staff_id, service_category, start_time, end_time, title, color)
             VALUES (?, 'special_open_day', 'csilla', 'esztetika', '09:00', '16:00', 'Esztétika Szombat (Csilla)', 'gold')`
          )
          .bind(dt)
          .run();
        estAdded++;
      }
    }
    logs.push('Seeded upcoming sample Laser Sundays / Aesthetic Saturdays (gold)');
  }

  return logs;
}
