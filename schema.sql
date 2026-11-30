-- Százszorszép Kozmetika - Digitális Hűségkártya 2.0 & Online Foglaló Rendszer (Cloudflare D1)

-- 1. Vendégek / Klubtagok
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    pin TEXT,                                    -- Legacy 4-jegyű PIN (migrációs kompatibilitás)
    pin_hash TEXT,                               -- Sózott SHA-256 / PBKDF2 hash
    birth_date TEXT,                             -- 'YYYY-MM-DD' születési dátum (szülinapi pontokhoz)
    picture TEXT,
    stamps INTEGER DEFAULT 0,                    -- Legacy pecsét mezők
    total_stamps INTEGER DEFAULT 0,
    rewards_redeemed INTEGER DEFAULT 0,
    points_balance INTEGER DEFAULT 0,            -- Aktuális beváltható pontegyenleg (1 pont = 1 Ft)
    total_spent INTEGER DEFAULT 0,               -- Összesített jogosult költés Ft-ban (szinthez)
    tier TEXT DEFAULT 'alap',                    -- 'alap' | 'ezust' | 'arany' | 'platina'
    last_eligible_visit_at DATETIME,             -- Utolsó jogosult kozmetikai kezelés ideje (6 hónapos visszaeséshez)
    tier_downgraded_at DATETIME,
    birthday_bonus_year INTEGER,                 -- Melyik évben kapta meg a szülinapi pontot
    terms_accepted_at DATETIME,                  -- Adatkezelési & Házirend elfogadása
    qr_token TEXT NOT NULL UNIQUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. Legacy pecsét napló (megtartva kompatibilitás miatt)
CREATE TABLE IF NOT EXISTS stamps_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    admin_name TEXT DEFAULT 'Réka',
    action TEXT NOT NULL,
    previous_stamps INTEGER NOT NULL,
    new_stamps INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 3. Pontmozgás & Szint audit napló
CREATE TABLE IF NOT EXISTS points_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    admin_name TEXT DEFAULT 'Réka',
    action TEXT NOT NULL,                        -- 'EARN' | 'REDEEM' | 'TIER_BONUS' | 'BIRTHDAY_BONUS' | 'EXPIRE' | 'DOWNGRADE' | 'REVOKE' | 'ADJUST'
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

-- 4. Szolgáltatók / Csapattagok (Réka főadmin, Csilla, Vivi, + bővíthető)
CREATE TABLE IF NOT EXISTS staff (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'staff',          -- 'admin' | 'staff'
    title TEXT,
    color TEXT DEFAULT '#b89650',
    pin_hash TEXT NOT NULL,
    active INTEGER DEFAULT 1,
    sort_order INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 5. Szolgáltatások & Kezelési szabályok
CREATE TABLE IF NOT EXISTS services (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,                      -- 'kozmetika' | 'arckezeles' | 'szem' | 'gyanta' | 'smink' | 'masszazs' | 'test_ems' | 'lezer' | 'esztetika'
    duration_min INTEGER NOT NULL,
    price INTEGER NOT NULL,
    points_eligible INTEGER DEFAULT 1,           -- 0: dióda lézer és esztétika után nem jár pont
    points_redeemable INTEGER DEFAULT 1,         -- 0: dióda lézerre és esztétikára nem váltható be
    exclusive_group TEXT,                        -- Pl. 'ems_massage': azonos csoportba tartozók nem ütközhetnek
    schedule_mode TEXT DEFAULT 'regular',        -- 'regular' | 'specific_dates' (pl. vasárnapi lézer, szombati esztétika)
    description TEXT,
    active INTEGER DEFAULT 1,
    sort_order INTEGER DEFAULT 0
);

-- 6. Melyik szakember melyik kezelést végzi
CREATE TABLE IF NOT EXISTS staff_services (
    staff_id TEXT NOT NULL,
    service_id TEXT NOT NULL,
    PRIMARY KEY (staff_id, service_id)
);

-- 7. Szolgáltatók heti alap munkarendje (0=Vasárnap, 1=Hétfő ... 6=Szombat)
CREATE TABLE IF NOT EXISTS staff_weekly_schedules (
    staff_id TEXT NOT NULL,
    day_of_week INTEGER NOT NULL,
    start_time TEXT NOT NULL,                    -- '09:00'
    end_time TEXT NOT NULL,                      -- '17:00'
    active INTEGER DEFAULT 1,
    PRIMARY KEY (staff_id, day_of_week)
);

-- 8. Naptár kivételek: Ünnepnapok (zöld), Szabadságok (piros), Különleges nyitva tartási napok (arany pl. lézer vasárnap)
CREATE TABLE IF NOT EXISTS calendar_overrides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    override_date TEXT NOT NULL,                 -- 'YYYY-MM-DD'
    type TEXT NOT NULL,                          -- 'holiday' | 'vacation' | 'special_open_day'
    staff_id TEXT,                               -- NULL ha globális (pl. ünnepnap), különben szakember ID
    service_category TEXT,                       -- Pl. 'lezer' vagy 'esztetika' special_open_day esetén
    start_time TEXT,
    end_time TEXT,
    title TEXT NOT NULL,
    color TEXT DEFAULT 'green',                  -- 'green' | 'red' | 'gold'
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 9. Online Foglalások
CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    staff_id TEXT NOT NULL,
    guest_name TEXT NOT NULL,
    guest_phone TEXT NOT NULL,
    guest_email TEXT NOT NULL,
    booking_date TEXT NOT NULL,                  -- 'YYYY-MM-DD'
    start_time TEXT NOT NULL,                    -- 'HH:MM'
    end_time TEXT NOT NULL,                      -- 'HH:MM'
    total_duration_min INTEGER NOT NULL,
    total_price INTEGER NOT NULL,
    points_redeemed INTEGER DEFAULT 0,
    points_awarded INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'confirmed',    -- 'confirmed' | 'completed' | 'cancelled' | 'no_show'
    terms_accepted_at DATETIME NOT NULL,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 10. Foglaláson belüli kezelések (több kezelés egy foglalásban)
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

-- 11. E-mail küldési & Sandbox Audit napló
CREATE TABLE IF NOT EXISTS email_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipient_email TEXT NOT NULL,
    user_id TEXT,
    booking_id TEXT,
    email_type TEXT NOT NULL,
    subject TEXT NOT NULL,
    html_body TEXT,
    status TEXT NOT NULL,                        -- 'sent' | 'sandbox_logged' | 'failed'
    provider_id TEXT,
    dedup_key TEXT UNIQUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 12. Alkalmazás & Időszimulációs beállítások (dev időutazáshoz)
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_qr_token ON users(qr_token);
CREATE INDEX IF NOT EXISTS idx_points_log_user ON points_log(user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(booking_date, staff_id);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_calendar_overrides_date ON calendar_overrides(override_date);
CREATE INDEX IF NOT EXISTS idx_email_logs_type ON email_logs(email_type, user_id);
