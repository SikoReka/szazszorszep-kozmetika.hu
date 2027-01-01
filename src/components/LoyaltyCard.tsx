// src/components/LoyaltyCard.tsx
// Borbás Webdesign Luxury Standard - Százszorszép Hűségprogram (100 Ft = 1 pt, 1 pt = 5 Ft, FIFO lejárat, 3 szint)
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Sparkles,
  Gift,
  RefreshCw,
  LogOut,
  ArrowLeft,
  ShieldCheck,
  KeyRound,
  Phone,
  User as UserIcon,
  Mail,
  Calendar,
  Award,
  FileText,
  History,
  X,
  Clock,
  Smartphone,
} from 'lucide-react';
import { QRCodeDisplay } from './QRCodeDisplay';
import {
  CLUB_RULES_SECTIONS,
  LOYALTY_CONFIG,
  SHORT_GUEST_RULES,
  TIERS,
  type TierKey,
} from '../shared/loyaltyConfig';
import './LoyaltyCard.css';

interface UserData {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  birth_date?: string;
  points_balance: number;
  total_spent: number;
  lifetime_earned_points: number;
  marketing_opt_in: boolean;
  tier: TierKey;
  tier_label?: string;
  next_tier?: TierKey | null;
  next_tier_label?: string | null;
  remaining_to_next_points?: number;
  qr_token: string;
}

interface PointLot {
  id: number;
  source_type: 'TREATMENT' | 'BIRTHDAY' | 'ADJUST';
  initial_points: number;
  remaining_points: number;
  earned_at: string;
  expires_at: string;
  service_name?: string;
}

interface PointsLogItem {
  id: number;
  action: string;
  points_delta: number;
  service_name?: string;
  note?: string;
  created_at: string;
}

interface MyBookingItem {
  id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  total_price: number;
  status: string;
  can_cancel_online?: boolean;
  staff_name?: string;
  items?: Array<{ service_name: string }>;
}

export const LoyaltyCard: React.FC = () => {
  const [user, setUser] = useState<UserData | null>(() => {
    try {
      const saved = localStorage.getItem('szaszszorszep_loyalty_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [lots, setLots] = useState<PointLot[]>([]);
  const [history, setHistory] = useState<PointsLogItem[]>([]);
  const [myBookings, setMyBookings] = useState<MyBookingItem[]>([]);
  const [showRulesModal, setShowRulesModal] = useState(false);

  // Belépési & Regisztrációs mezők
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState(() => {
    try {
      return localStorage.getItem('szaszszorszep_saved_phone') || '';
    } catch {
      return '';
    }
  });
  const [emailInput, setEmailInput] = useState('');
  const [birthDateInput, setBirthDateInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  // Profil kiegészítő mezők
  const [profileEmail, setProfileEmail] = useState('');
  const [profileBirth, setProfileBirth] = useState('');

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);

  const persistUser = (u: UserData | null) => {
    setUser(u);
    if (u) {
      localStorage.setItem('szaszszorszep_loyalty_user', JSON.stringify(u));
      if (u.phone) {
        localStorage.setItem('szaszszorszep_saved_phone', u.phone);
        setPhoneInput(u.phone);
      }
    } else {
      localStorage.removeItem('szaszszorszep_loyalty_user');
    }
  };

  const loadCardData = async (target: { userId?: string; token?: string }) => {
    try {
      const q = target.token
        ? `token=${encodeURIComponent(target.token)}`
        : `userId=${encodeURIComponent(target.userId || '')}`;
      const res = await fetch(`/api/card?${q}`);
      if (res.status === 404) {
        localStorage.removeItem('szaszszorszep_loyalty_user');
        setUser(null);
        return false;
      }
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        persistUser(data.user);
        setLots(data.lots || []);
        setHistory(data.history || []);
        return true;
      }
    } catch (err) {
      console.error('Kártya frissítési hiba:', err);
    }
    return false;
  };

  const loadMyBookings = async () => {
    try {
      const res = await fetch('/api/booking/my');
      if (res.ok) {
        const data = await res.json();
        if (data.success) setMyBookings(data.bookings || []);
      }
    } catch {
      // Csendes hiba ha nincs cookie
    }
  };

  useEffect(() => {
    // PWA start_url -> /kartya hogy főképernyőre mentve egyből a csippantót nyissa
    let manifestEl = document.querySelector('link[rel="manifest"]');
    if (!manifestEl) {
      manifestEl = document.createElement('link');
      manifestEl.setAttribute('rel', 'manifest');
      document.head.appendChild(manifestEl);
    }
    manifestEl.setAttribute('href', '/kartya-manifest.json');

    const ua = navigator.userAgent || '';
    if (/FBAN|FBAV|Instagram|Messenger/i.test(ua)) {
      setIsInAppBrowser(true);
    }

    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('token') || params.get('t');
    if (tokenParam) {
      setLoading(true);
      loadCardData({ token: tokenParam }).finally(() => setLoading(false));
      return;
    }

    const restoreSession = async () => {
      if (user?.id) {
        const ok = await loadCardData({ userId: user.id });
        if (ok) {
          loadMyBookings();
          return;
        }
      }
      // Ha localStorage üres/lejárt, próbáljuk a 365 napos szerver sütiből automatikusan visszahozni
      try {
        const res = await fetch('/api/auth/client');
        const data = await res.json();
        if (res.ok && data.authenticated && data.user?.id) {
          persistUser(data.user);
          await loadCardData({ userId: data.user.id });
          loadMyBookings();
        }
      } catch {
        // ignore
      }
    };

    restoreSession();
  }, []);

  const refreshCard = async () => {
    if (!user) return;
    setRefreshing(true);
    await Promise.all([loadCardData({ userId: user.id }), loadMyBookings()]);
    setRefreshing(false);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: authMode,
          phone: phoneInput,
          pin: pinInput,
          name: authMode === 'register' ? nameInput : undefined,
          email: authMode === 'register' ? emailInput : undefined,
          birthDate: authMode === 'register' && birthDateInput ? birthDateInput : undefined,
          termsAccepted: authMode === 'register' ? termsAccepted : undefined,
          marketingOptIn: authMode === 'register' ? marketingOptIn : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Hiba történt a belépés során.');
      } else {
        persistUser(data.user);
        if (data.message) setInfoMsg(data.message);
        loadCardData({ userId: data.user.id });
        loadMyBookings();
      }
    } catch {
      setError('Hálózati hiba történt. Kérlek próbáld újra!');
    } finally {
      setLoading(false);
    }
  };

  const handleProfileComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_profile',
          userId: user.id,
          email: profileEmail || user.email,
          birthDate: profileBirth || user.birth_date,
          termsAccepted: true,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        persistUser(data.user);
        setInfoMsg('Profil adatok elmentve!');
        loadCardData({ userId: user.id });
      } else {
        setError(data.error || 'Nem sikerült menteni a profilt.');
      }
    } catch {
      setError('Hálózati hiba.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleMarketing = async (nextVal: boolean) => {
    if (!user) return;
    const res = await fetch('/api/auth/client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_profile',
        userId: user.id,
        marketingOptIn: nextVal,
      }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      persistUser(data.user);
      setInfoMsg(nextVal ? 'Marketing értesítők bekapcsolva.' : 'Leiratkoztál a marketing értesítőkről.');
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    if (!window.confirm('Biztosan lemondod ezt a foglalást?')) return;
    setError(null);
    const res = await fetch('/api/booking/my', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel', bookingId }),
    });
    const data = await res.json();
    if (res.ok) {
      setInfoMsg(data.message || 'Foglalásod lemondva.');
      loadMyBookings();
    } else {
      setError(data.error || 'A foglalás nem mondható le online.');
    }
  };

  const handleLogout = async () => {
    persistUser(null);
    setLots([]);
    setHistory([]);
    setMyBookings([]);
    await fetch('/api/auth/client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    }).catch(() => {});
  };

  const needsProfileCompletion = user && (!user.email || user.email.endsWith('.local'));
  const tierKey: TierKey = user?.tier && user.tier in TIERS ? user.tier : 'alap';
  const tierDef = TIERS[tierKey];
  const ptsBalance = Number(user?.points_balance || 0);
  const discountValueHuf = ptsBalance * LOYALTY_CONFIG.pointValueHuf;
  const lifetimePts = Number(user?.lifetime_earned_points || 0);

  let progressPercent = 100;
  if (tierDef.maxLifetimePoints !== null) {
    const span = tierDef.maxLifetimePoints + 1 - tierDef.minLifetimePoints;
    const within = Math.max(0, lifetimePts - tierDef.minLifetimePoints);
    progressPercent = Math.min(100, Math.round((within / span) * 100));
  }

  return (
    <div className="loyalty-page-wrapper">
      <div className="loyalty-container">
        <div className="loyalty-nav-bar">
          <a href="/" className="back-to-home-btn">
            <ArrowLeft size={18} />
            <span>Vissza a főoldalra</span>
          </a>
          {user && (
            <button onClick={handleLogout} className="logout-btn" title="Kilépés">
              <LogOut size={16} />
              <span>Kilépés</span>
            </button>
          )}
        </div>

        {!user ? (
          <motion.div
            className="loyalty-welcome-card"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
          >
            <div className="loyalty-crown-badge">
              <Sparkles size={24} className="gold-icon" />
            </div>
            <h1 className="loyalty-title">Százszorszép Hűségprogram</h1>
            <p className="loyalty-subtitle">
              <em>A törődés, ami visszatér hozzád.</em> • Minden <strong>100 Ft</strong> után <strong>1 pont</strong> jár, <strong>1 pont = 5 Ft kedvezmény</strong>!
            </p>

            <div className="auth-mode-tabs">
              <button
                type="button"
                className={`auth-tab-btn ${authMode === 'login' ? 'active' : ''}`}
                onClick={() => {
                  setAuthMode('login');
                  setError(null);
                }}
              >
                Belépés
              </button>
              <button
                type="button"
                className={`auth-tab-btn ${authMode === 'register' ? 'active' : ''}`}
                onClick={() => {
                  setAuthMode('register');
                  setError(null);
                }}
              >
                Új kártya
              </button>
            </div>

            {error && <div className="loyalty-error-box">{error}</div>}
            {authMode === 'login' && phoneInput && !error && (
              <div className="remembered-phone-hint">
                📱 Megjegyzett telefonszám — csak a 4 jegyű PIN kódod kell!
              </div>
            )}

            {loading ? (
              <div className="loyalty-loading">Kártya betöltése...</div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="client-auth-form">
                {authMode === 'register' && (
                  <div className="input-group-luxury">
                    <label htmlFor="client-name">
                      <UserIcon size={14} /> Teljes neved *
                    </label>
                    <input
                      id="client-name"
                      type="text"
                      placeholder="pl. Kiss Anna"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      required
                    />
                  </div>
                )}

                <div className="input-group-luxury">
                  <label htmlFor="client-phone">
                    <Phone size={14} /> Telefonszámod *
                  </label>
                  <input
                    id="client-phone"
                    type="tel"
                    placeholder="pl. 06 30 123 4567"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    required
                  />
                </div>

                {authMode === 'register' && (
                  <>
                    <div className="input-group-luxury">
                      <label htmlFor="client-email">
                        <Mail size={14} /> E-mail címed (pontértesítőkhöz) *
                      </label>
                      <input
                        id="client-email"
                        type="email"
                        placeholder="pl. anna@email.hu"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        required
                      />
                    </div>

                    <div className="input-group-luxury">
                      <label htmlFor="client-birthdate">
                        <Calendar size={14} /> Születési dátum (opcionális – +500 szülinapi pont)
                      </label>
                      <input
                        id="client-birthdate"
                        type="date"
                        value={birthDateInput}
                        onChange={(e) => setBirthDateInput(e.target.value)}
                      />
                    </div>
                  </>
                )}

                <div className="input-group-luxury">
                  <label htmlFor="client-pin">
                    <KeyRound size={14} /> 4 jegyű PIN kód *
                  </label>
                  <input
                    id="client-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="****"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    required
                  />
                </div>

                {authMode === 'register' && (
                  <div className="consent-stack">
                    <label className="terms-checkbox-label">
                      <input
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(e) => setTermsAccepted(e.target.checked)}
                      />
                      <span>
                        Elfogadom az <a href="/adatkezeles" target="_blank">Adatkezelési tájékoztatót</a> és a{' '}
                        <button type="button" className="inline-link-btn" onClick={() => setShowRulesModal(true)}>
                          Hűségprogram szabályzatát
                        </button> (kötelező a pontnyilvántartáshoz). *
                      </span>
                    </label>

                    <label className="terms-checkbox-label">
                      <input
                        type="checkbox"
                        data-testid="marketing-opt-in-checkbox"
                        checked={marketingOptIn}
                        onChange={(e) => setMarketingOptIn(e.target.checked)}
                      />
                      <span>
                        Hozzájárulok, hogy hűségprogram-emlékeztetőket és különleges ajánlatokat kapjak e-mailben (max. havi 2 levél, bármikor leiratkozható).
                      </span>
                    </label>
                  </div>
                )}

                <button type="submit" className="client-submit-btn" disabled={loading}>
                  {authMode === 'login' ? 'Kártyám Megnyitása' : 'Csatlakozom a Hűségprogramhoz'}
                </button>
              </form>
            )}

            <div className="loyalty-benefits-preview">
              <div className="benefit-item">
                <Award size={18} />
                <span>3 szint: Alap, Arany & Prémium VIP (visszasorolás nélkül)</span>
              </div>
              <div className="benefit-item">
                <Gift size={18} />
                <span>Évi 500 születésnapi ajándékpont (2 500 Ft kedvezmény)</span>
              </div>
              <div className="benefit-item">
                <ShieldCheck size={18} />
                <span>24 hónapos érvényesség • A hamarabb lejáró pontok fogynak el először</span>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            className="loyalty-dashboard"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
          >
            {infoMsg && <div className="loyalty-info-banner">{infoMsg}</div>}
            {error && <div className="loyalty-error-box">{error}</div>}
            {isInAppBrowser && (
              <div className="inapp-browser-tip">
                <Smartphone size={16} />
                <span>
                  Tipp: Nyisd meg <strong>Safariban vagy Chrome-ban</strong> (jobb fenti/alsó menü → Megnyitás böngészőben), és mentsd a Kezdőképernyőre — így telefonod mindig egyből a QR-csippantónál nyitja meg a kártyád!
                </span>
              </div>
            )}

            {needsProfileCompletion && (
              <form onSubmit={handleProfileComplete} className="profile-complete-box">
                <h3>🌸 Profil kiegészítése</h3>
                <p>Add meg a valós e-mail címed (és opcionálisan születési dátumod), hogy megkapd a pontértesítőket és az évi 500 születésnapi pontot!</p>
                <div className="profile-inputs-row">
                  <input
                    type="email"
                    placeholder="E-mail cím"
                    value={profileEmail}
                    onChange={(e) => setProfileEmail(e.target.value)}
                    required
                  />
                  <input
                    type="date"
                    value={profileBirth}
                    onChange={(e) => setProfileBirth(e.target.value)}
                  />
                </div>
                <button type="submit" className="client-submit-btn">Adatok mentése</button>
              </form>
            )}

            {/* Fő Digitális Kártya */}
            <div className={`digital-card tier-theme-${tierKey}`}>
              <div className="card-header-top">
                <div className="brand-badge-sm">
                  <Sparkles size={14} />
                  <span>SZÁZSZORSZÉP HŰSÉGKÁRTYA</span>
                </div>
                <span className={`tier-pill tier-pill-${tierKey}`} data-testid="card-tier-pill">
                  <Award size={13} />
                  {tierDef.label}
                </span>
              </div>

              <div className="card-user-row">
                <div className="card-avatar-fallback">{user.name.charAt(0).toUpperCase()}</div>
                <div>
                  <div className="card-user-name">{user.name}</div>
                  <div className="card-user-sub">{user.phone || user.email}</div>
                </div>
              </div>

              <div className="points-hero-block">
                <div className="points-balance-label">Elérhető pontegyenleged</div>
                <div className="points-balance-value" data-testid="card-points-balance">
                  {ptsBalance.toLocaleString('hu-HU')} <span>pont</span>
                </div>
                <div className="points-huf-hint">
                  = <strong>{discountValueHuf.toLocaleString('hu-HU')} Ft</strong> kedvezmény (1 pont = 5 Ft)
                </div>
              </div>

              {/* Szintlépéshez számító összesített gyűjtőpontok */}
              <div className="tier-progress-box">
                <div className="tier-progress-labels">
                  <span>Összesített gyűjtőpont: <strong data-testid="card-lifetime-points">{lifetimePts.toLocaleString('hu-HU')} pt</strong></span>
                  {user.next_tier_label ? (
                    <span>Még <strong>{(user.remaining_to_next_points || 0).toLocaleString('hu-HU')} pt</strong> → {user.next_tier_label}</span>
                  ) : (
                    <span>✨ Maximális Prémium VIP szint</span>
                  )}
                </div>
                <div className="tier-progress-track">
                  <div className="tier-progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
              </div>

              <div className={`redeem-status-banner ${ptsBalance > 0 ? 'ready' : 'locked'}`}>
                <Gift size={18} />
                <span>
                  {ptsBalance > 0
                    ? `Beváltható legalább 10 000 Ft-os kozmetikai kezelésnél, max. a kezelés árának 50%-áig (${discountValueHuf.toLocaleString('hu-HU')} Ft értékig).`
                    : 'Minden 100 Ft kozmetikai kezelés után 1 pont jár (= 5 Ft kedvezmény).'}
                </span>
              </div>

              <div className="card-footer-actions">
                <button onClick={refreshCard} className="refresh-btn" disabled={refreshing}>
                  <RefreshCw size={14} className={refreshing ? 'spin-anim' : ''} />
                  <span>{refreshing ? 'Frissítés...' : 'Frissítés'}</span>
                </button>
                <button onClick={() => setShowRulesModal(true)} className="rules-open-btn">
                  <FileText size={14} />
                  <span>Szabályzat</span>
                </button>
              </div>
            </div>

            {/* Azonnali Csippantó QR Kártya szekció (közvetlenül az egyenleg alatt) */}
            <div className="qr-card-section" data-testid="card-qr-section">
              <div className="qr-header">
                <h3>Szalon QR-kódod (Csippantóhoz)</h3>
                <p>Mutasd fel kezelés után a pultnál — telefonod megjegyzi a kártyád!</p>
              </div>
              <div className="qr-wrapper">
                <QRCodeDisplay value={user.qr_token} size={180} />
              </div>
              <div className="qr-token-text">Azonosító: {user.qr_token}</div>
              <div className="qr-homescreen-tip">
                <Smartphone size={13} />
                <span>Tipp: „Hozzáadás a kezdőképernyőhöz” után 1 koppintással mindig itt nyílik meg.</span>
              </div>
            </div>

            {/* Pontonkénti Lejárati Dátumok (FIFO) */}
            {lots.length > 0 && (
              <div className="card-section-box" data-testid="card-lots-section">
                <h3><Clock size={16} /> Aktív pontok lejárati dátuma</h3>
                <div className="points-history-list">
                  {lots.map((l) => (
                    <div key={l.id} className="points-history-row">
                      <div>
                        <div className="hist-title">
                          {l.source_type === 'BIRTHDAY' ? '🎂 Születésnapi bónuszpont' : l.service_name || 'Kezelési pont'}
                        </div>
                        <div className="hist-date">
                          Jóváírva: {l.earned_at} • <strong>Lejár: {l.expires_at}</strong>
                        </div>
                      </div>
                      <div className="hist-delta pos">{l.remaining_points.toLocaleString('hu-HU')} pt</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Közelgő saját foglalások */}
            {myBookings.length > 0 && (
              <div className="card-section-box">
                <h3><Calendar size={16} /> Foglalásaim</h3>
                <div className="bookings-mini-list">
                  {myBookings.map((b) => (
                    <div key={b.id} className={`booking-mini-item status-${b.status}`}>
                      <div>
                        <strong>{b.booking_date} • {b.start_time}–{b.end_time}</strong>
                        <div className="mini-sub">
                          {b.staff_name} • {(b.items || []).map((i) => i.service_name).join(', ')}
                        </div>
                      </div>
                      <div className="mini-right">
                        <span className="status-tag">{b.status === 'confirmed' ? 'Aktív' : b.status === 'completed' ? 'Teljesítve' : 'Lemondva'}</span>
                        {b.status === 'confirmed' && b.can_cancel_online !== false && (
                          <button onClick={() => handleCancelBooking(b.id)} className="mini-cancel-btn">Lemondás</button>
                        )}
                        {b.status === 'confirmed' && b.can_cancel_online === false && (
                          <span className="mini-sub" style={{ fontSize: '0.75rem' }}>24 órán belül telefonon (+36 20 391 2199)</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Ponttörténet */}
            <div className="card-section-box">
              <h3><History size={16} /> Tranzakciótörténet</h3>
              {history.length === 0 ? (
                <p className="empty-hint">Még nincs rögzített pontmozgásod.</p>
              ) : (
                <div className="points-history-list">
                  {history.map((h) => (
                    <div key={h.id} className="points-history-row">
                      <div>
                        <div className="hist-title">{h.service_name || h.note || h.action}</div>
                        <div className="hist-date">{h.created_at?.slice(0, 10)} • {h.note}</div>
                      </div>
                      <div className={`hist-delta ${h.points_delta >= 0 ? 'pos' : 'neg'}`}>
                        {h.points_delta >= 0 ? `+${h.points_delta}` : h.points_delta} pt
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Szint előnyök & Kommunikációs beállítások */}
            <div className="card-section-box">
              <h3><Award size={16} /> {tierDef.label} előnyei</h3>
              <ul className="perks-ul">
                {tierDef.perks.map((p, idx) => (
                  <li key={idx}>✨ {p}</li>
                ))}
              </ul>
              <div className="mkt-toggle-box">
                <label className="terms-checkbox-label">
                  <input
                    type="checkbox"
                    checked={Boolean(user.marketing_opt_in)}
                    onChange={(e) => handleToggleMarketing(e.target.checked)}
                  />
                  <span>Kérek marketing-értesítőket (pl. „Már csak 300 pont választ el” – max. havi 2 e-mail).</span>
                </label>
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {/* Szabályzat Modal */}
      {showRulesModal && (
        <div className="rules-modal-overlay" onClick={() => setShowRulesModal(false)}>
          <div className="rules-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="rules-modal-head">
              <h2>Százszorszép Hűségprogram Szabályzat</h2>
              <button onClick={() => setShowRulesModal(false)} className="close-icon-btn"><X size={20} /></button>
            </div>
            <div className="rules-modal-body">
              <p style={{ fontSize: '0.84rem', color: '#475569', background: '#faf9f6', padding: 12, borderRadius: 12, margin: 0 }}>
                {SHORT_GUEST_RULES}
              </p>
              {CLUB_RULES_SECTIONS.map((sec) => (
                <div key={sec.roman} className="rules-sec-block">
                  <h4>{sec.roman} {sec.title}</h4>
                  <ul>
                    {sec.bullets.map((b, i) => <li key={i}>{b}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LoyaltyCard;
