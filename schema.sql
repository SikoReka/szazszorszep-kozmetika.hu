-- Százszorszép Kozmetika - Digitális Hűségprogram (100 Ft = 1 pt, 1 pt = 5 Ft, FIFO lejárat) & Online Foglaló Rendszer (D1)

-- 1. Vendégek / Klubtagok
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    pin TEXT,
    pin_hash TEXT,
    birth_date TEXT,                             -- 'YYYY-MM-DD'
    picture TEXT,
    stamps INTEGER DEFAULT 0,
    total_stamps INTEGER DEFAULT 0,
    rewards_redeemed INTEGER DEFAULT 0,
    points_balance INTEGER DEFAULT 0,            -- Aktuális elérhető (még le nem járt) pontok összege (1 pont = 5 Ft)
    total_spent INTEGER DEFAULT 0,               -- Összesített jogosult készpénzes/kártyás költés (Ft)
    lifetime_earned_points INTEGER DEFAULT 0,    -- Szintlépéshez számító összesített gyűjtőpont (szülinapi nélkül, beváltás/lejárat nem csökkenti!)
    tier TEXT DEFAULT 'alap',                    -- 'alap' | 'arany' | 'premium'
    marketing_opt_in INTEGER DEFAULT 0,          -- 1 = hozzájárult marketing emailekhez (pl. közel a szintlépéshez)
    unsubscribe_token TEXT,                      -- Egyedi leiratkozó token
    last_eligible_visit_at DATETIME,
    tier_downgraded_at DATETIME,
    birthday_bonus_year INTEGER,
    terms_accepted_at DATETIME,
    qr_token TEXT NOT NULL UNIQUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. FIFO Pont-tételek (minden kezelési jóváírás 24 hó, minden szülinap 60 nap lejárattal)
CREATE TABLE IF NOT EXISTS point_lots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    source_type TEXT NOT NULL,                   -- 'TREATMENT' | 'BIRTHDAY' | 'ADJUST'
    initial_points INTEGER NOT NULL,
    remaining_points INTEGER NOT NULL,
    earned_at TEXT NOT NULL,                     -- 'YYYY-MM-DD'
    expires_at TEXT NOT NULL,                    -- 'YYYY-MM-DD'
    service_id TEXT,
    service_name TEXT,
    booking_id TEXT,
    expiry_notified_at TEXT,                     -- Dátum amikor 30 napos lejárati értesítő ment rá
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 3. Pontmozgás & Korrekciós Audit Napló
CREATE TABLE IF NOT EXISTS points_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    admin_name TEXT DEFAULT 'Réka',
    action TEXT NOT NULL,                        -- 'EARN' | 'REDEEM' | 'BIRTHDAY_BONUS' | 'EXPIRE' | 'REVOKE' | 'ADJUST'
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
);

-- 4. Legacy pecsét napló
CREATE TABLE IF NOT EXISTS stamps_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    admin_name TEXT DEFAULT 'Réka',
    action TEXT NOT NULL,
    previous_stamps INTEGER NOT NULL,
    new_stamps INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 5. Szolgáltatók / Csapattagok
CREATE TABLE IF NOT EXISTS staff (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'staff',
    title TEXT,
    color TEXT DEFAULT '#b89650',
    pin_hash TEXT NOT NULL,
    active INTEGER DEFAULT 1,
    sort_order INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 6. Szolgáltatások & Kezelési szabályok
CREATE TABLE IF NOT EXISTS services (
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
);

-- 7. Szakember – Szolgáltatás összerendelés
CREATE TABLE IF NOT EXISTS staff_services (
    staff_id TEXT NOT NULL,
    service_id TEXT NOT NULL,
    PRIMARY KEY (staff_id, service_id)
);

-- 8. Heti alap munkarend
CREATE TABLE IF NOT EXISTS staff_weekly_schedules (
    staff_id TEXT NOT NULL,
    day_of_week INTEGER NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    active INTEGER DEFAULT 1,
    PRIMARY KEY (staff_id, day_of_week)
);

-- 9. Naptár kivételek (ünnepnap zöld, szabadság piros, kiemelt nap arany)
CREATE TABLE IF NOT EXISTS calendar_overrides (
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
);

-- 10. Online Foglalások
CREATE TABLE IF NOT EXISTS bookings (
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
);

-- 11. Foglaláson belüli kezelések
CREATE TABLE IF NOT EXISTS booking_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id TEXT NOT NULL,
    service_id TEXT NOT NULL,
    service_name TEXT NOT NULL,
    duration_min INTEGER NOT NULL,
    price INTEGER NOT NULL,
    points_eligible INTEGER DEFAULT 1,
    points_redeemable INTEGER DEFAULT 1,
    exclusive_group TEXT
);

-- 12. E-mail Audit & Havi Marketing Cap Napló
CREATE TABLE IF NOT EXISTS email_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipient_email TEXT NOT NULL,
    user_id TEXT,
    booking_id TEXT,
    email_type TEXT NOT NULL,
    subject TEXT NOT NULL,
    html_body TEXT,
    status TEXT NOT NULL,
    is_marketing INTEGER DEFAULT 0,              -- 1 = marketing célú levél (havi max 2 limithez)
    sent_month TEXT,                             -- 'YYYY-MM'
    provider_id TEXT,
    dedup_key TEXT UNIQUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 13. Alkalmazás beállítások & dev időszimuláció
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_qr_token ON users(qr_token);
CREATE INDEX IF NOT EXISTS idx_users_unsub_token ON users(unsubscribe_token);
CREATE INDEX IF NOT EXISTS idx_point_lots_fifo ON point_lots(user_id, expires_at, id);
CREATE INDEX IF NOT EXISTS idx_points_log_user ON points_log(user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(booking_date, staff_id);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_calendar_overrides_date ON calendar_overrides(override_date);
CREATE INDEX IF NOT EXISTS idx_email_logs_marketing ON email_logs(user_id, is_marketing, sent_month);
