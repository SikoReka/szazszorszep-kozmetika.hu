// functions/lib/dbSetup.ts
// Idempotens D1 séma inicializáló, FIFO pont-tétel migráció és alapadat feltöltő

import { hashPin } from './crypto';
import { addDaysISO, formatDateISO, getDayOfWeekFromISO } from './time';
import { CATALOG_2027_SERVICES, TEAM_PROFILES_2027 } from '../../src/shared/catalog2027';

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

  const catalogVerRow = await db
    .prepare("SELECT value FROM app_settings WHERE key = 'catalog_2027_version'")
    .first<{ value: string }>();
  const needsCatalog2027Sync = catalogVerRow?.value !== '2027-02';

  const existingStaff = await db.prepare('SELECT COUNT(*) as cnt FROM staff').first<{ cnt: number }>();
  if (!existingStaff || existingStaff.cnt === 0) {
    for (const tm of TEAM_PROFILES_2027) {
      const pHash = await hashPin(tm.defaultPin, `staff_${tm.id}`);
      await db
        .prepare(
          `INSERT INTO staff (id, name, role, title, color, pin_hash, active, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .bind(tm.id, tm.name, tm.role, tm.title, tm.color, pHash, tm.sortOrder)
        .run();
    }
    logs.push('Seeded 2027 staff (Sikó Réka, Dr. Dézsi Csilla, Papdi Vivien)');
  } else if (needsCatalog2027Sync) {
    for (const tm of TEAM_PROFILES_2027) {
      await db
        .prepare('UPDATE staff SET name = ?, title = ?, color = ?, sort_order = ? WHERE id = ?')
        .bind(tm.name, tm.title, tm.color, tm.sortOrder, tm.id)
        .run();
    }
    logs.push('Updated staff full names & titles for 2027 (keeping existing PINs)');
  }

  const existingServices = await db.prepare('SELECT COUNT(*) as cnt FROM services').first<{ cnt: number }>();
  const isFreshServices = !existingServices || existingServices.cnt === 0;

  if (isFreshServices || needsCatalog2027Sync) {
    const activeIds = new Set(CATALOG_2027_SERVICES.map((x) => x.id));
    const existingRows = await db.prepare('SELECT id FROM services').all<{ id: string }>();
    for (const row of existingRows.results || []) {
      if (!activeIds.has(row.id)) {
        await db.prepare('UPDATE services SET active = 0 WHERE id = ?').bind(row.id).run();
      }
    }

    for (let i = 0; i < CATALOG_2027_SERVICES.length; i++) {
      const sv = CATALOG_2027_SERVICES[i];
      await db
        .prepare(
          `INSERT INTO services (id, name, category, duration_min, price, points_eligible, points_redeemable, exclusive_group, schedule_mode, description, active, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             category = excluded.category,
             duration_min = excluded.duration_min,
             price = excluded.price,
             points_eligible = excluded.points_eligible,
             points_redeemable = excluded.points_redeemable,
             exclusive_group = excluded.exclusive_group,
             schedule_mode = excluded.schedule_mode,
             description = excluded.description,
             active = 1,
             sort_order = excluded.sort_order`
        )
        .bind(
          sv.id,
          sv.name,
          sv.category,
          sv.durationMin,
          sv.price,
          sv.pointsEligible ? 1 : 0,
          sv.pointsRedeemable ? 1 : 0,
          sv.exclusiveGroup,
          sv.scheduleMode,
          sv.description,
          i + 1
        )
        .run();

      await db.prepare('DELETE FROM staff_services WHERE service_id = ?').bind(sv.id).run();
      for (const sid of sv.staffIds) {
        await db
          .prepare('INSERT OR IGNORE INTO staff_services (staff_id, service_id) VALUES (?, ?)')
          .bind(sid, sv.id)
          .run();
      }
    }

    await db
      .prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('catalog_2027_version', '2027-02')")
      .run();
    logs.push(`Synced ${CATALOG_2027_SERVICES.length} official 2027 services & staff assignments`);
  }

  const existingSched = await db.prepare('SELECT COUNT(*) as cnt FROM staff_weekly_schedules').first<{ cnt: number }>();
  if (!existingSched || existingSched.cnt === 0) {
    for (const staffId of ['reka', 'vivi']) {
      for (let dow = 1; dow <= 5; dow++) {
        await db
          .prepare('INSERT OR IGNORE INTO staff_weekly_schedules (staff_id, day_of_week, start_time, end_time, active) VALUES (?, ?, ?, ?, 1)')
          .bind(staffId, dow, '09:00', '17:00')
          .run();
      }
    }
    logs.push('Seeded default weekly schedules');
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
