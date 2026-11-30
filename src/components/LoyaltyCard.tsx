// src/components/LoyaltyCard.tsx
// Borbás Webdesign Luxury Standard - Százszorszép Klub 2.0 (Pont- és Szintrendszer + Saját Foglalások)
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
} from 'lucide-react';
import { QRCodeDisplay } from './QRCodeDisplay';
import { CLUB_RULES_SECTIONS, LOYALTY_CONFIG, TIERS, type TierKey } from '../shared/loyaltyConfig';
import './LoyaltyCard.css';

interface UserData {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  birth_date?: string;
  picture?: string;
  stamps: number;
  total_stamps: number;
  rewards_redeemed: number;
  points_balance: number;
  total_spent: number;
  tier: TierKey;
  tier_label?: string;
  next_tier?: TierKey | null;
  next_tier_label?: string | null;
  remaining_to_next_huf?: number;
  terms_accepted_at?: string;
  qr_token: string;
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

  const [history, setHistory] = useState<PointsLogItem[]>([]);
  const [myBookings, setMyBookings] = useState<MyBookingItem[]>([]);
  const [showRulesModal, setShowRulesModal] = useState(false);

  // Belépési & Regisztrációs mezők
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [birthDateInput, setBirthDateInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Profil kiegészítő mezők (ha régebbi felhasználónak hiányzik email/születésnap)
  const [profileEmail, setProfileEmail] = useState('');
  const [profileBirth, setProfileBirth] = useState('');

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const persistUser = (u: UserData | null) => {
    setUser(u);
    if (u) {
      localStorage.setItem('szaszszorszep_loyalty_user', JSON.stringify(u));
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
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        persistUser(data.user);
        setHistory(data.history || []);
      }
    } catch (err) {
      console.error('Kártya frissítési hiba:', err);
    }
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
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('token') || params.get('t');
    if (tokenParam) {
      setLoading(true);
      loadCardData({ token: tokenParam }).finally(() => setLoading(false));
    } else if (user?.id) {
      loadCardData({ userId: user.id });
      loadMyBookings();
    }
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
          birthDate: authMode === 'register' ? birthDateInput : undefined,
          termsAccepted: authMode === 'register' ? termsAccepted : undefined,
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
      } else {
        setError(data.error || 'Nem sikerült menteni a profilt.');
      }
    } catch {
      setError('Hálózati hiba.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    if (!window.confirm('Biztosan lemondod ezt a foglalást?')) return;
    const res = await fetch('/api/booking/my', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel', bookingId }),
    });
    if (res.ok) {
      loadMyBookings();
    }
  };

  const handleLogout = async () => {
    persistUser(null);
    setHistory([]);
    setMyBookings([]);
    await fetch('/api/auth/client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    }).catch(() => {});
  };

  const needsProfileCompletion =
    user &&
    (!user.email || user.email.endsWith('.local') || !user.birth_date);

  const tierDef = user ? TIERS[user.tier || 'alap'] : TIERS.alap;
  const ptsBalance = Number(user?.points_balance || 0);
  const totalSpent = Number(user?.total_spent || 0);
  const canRedeemNow = ptsBalance >= LOYALTY_CONFIG.minRedeemPoints;

  let progressPercent = 100;
  if (tierDef.maxSpent !== null) {
    const span = tierDef.maxSpent - tierDef.minSpent;
    const within = Math.max(0, totalSpent - tierDef.minSpent);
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

        {/* NEM BELÉPETT ÁLLAPOT */}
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
            <h1 className="loyalty-title">Százszorszép Klub</h1>
            <p className="loyalty-subtitle">
              Lépj be digitális hűségkártyádhoz, kövesd pontjaidat (<strong>1 pont = 1 Ft</strong>), szintjeidet és időpontjaidat!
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

            {loading ? (
              <div className="loyalty-loading">Kártya betöltése...</div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="client-auth-form">
                {authMode === 'register' && (
                  <div className="input-group-luxury">
                    <label htmlFor="client-name">
                      <UserIcon size={14} /> Teljes neved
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
                    <Phone size={14} /> Telefonszámod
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
                        <Mail size={14} /> E-mail címed (értesítőkhöz)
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
                        <Calendar size={14} /> Születési dátum (szülinapi pontokhoz)
                      </label>
                      <input
                        id="client-birthdate"
                        type="date"
                        value={birthDateInput}
                        onChange={(e) => setBirthDateInput(e.target.value)}
                        required
                      />
                    </div>
                  </>
                )}

                <div className="input-group-luxury">
                  <label htmlFor="client-pin">
                    <KeyRound size={14} /> 4 jegyű PIN kód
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
                  <label className="terms-checkbox-label">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                    />
                    <span>
                      Elfogadom az <a href="/adatkezeles" target="_blank">Adatkezelési tájékoztatót</a> és a{' '}
                      <button type="button" className="inline-link-btn" onClick={() => setShowRulesModal(true)}>
                        Százszorszép Klub szabályzatát
                      </button>.
                    </span>
                  </label>
                )}

                <button type="submit" className="client-submit-btn" disabled={loading}>
                  {authMode === 'login' ? 'Kártyám Megnyitása' : 'Csatlakozom a Klubhoz'}
                </button>
              </form>
            )}

            <div className="loyalty-benefits-preview">
              <div className="benefit-item">
                <Award size={18} />
                <span>Alap, Ezüst, Arany & Platina szintek extra bónuszokkal</span>
              </div>
              <div className="benefit-item">
                <Gift size={18} />
                <span>Születésnapi ajándékpontok (500 – 1 500 Ft értékben)</span>
              </div>
              <div className="benefit-item">
                <ShieldCheck size={18} />
                <span>1 pont = 1 Ft • Átlátható ponttörténet és előfoglalás</span>
              </div>
            </div>
          </motion.div>
        ) : (
          /* BELÉPETT ÁLLAPOT */
          <motion.div
            className="loyalty-dashboard"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
          >
            {infoMsg && <div className="loyalty-info-banner">{infoMsg}</div>}
            {error && <div className="loyalty-error-box">{error}</div>}

            {/* Profil kiegészítés ha régi felhasználó */}
            {needsProfileCompletion && (
              <form onSubmit={handleProfileComplete} className="profile-complete-box">
                <h3>🎂 Születésnapi pontok & E-mail értesítők aktiválása</h3>
                <p>Add meg az e-mail címed és születési dátumod, hogy ne maradj le az éves születésnapi pontjaidról!</p>
                <div className="profile-inputs-row">
                  <input
                    type="email"
                    placeholder="E-mail cím"
                    value={profileEmail}
                    onChange={(e) => setProfileEmail(e.target.value)}
                    required={!user.email || user.email.endsWith('.local')}
                  />
                  <input
                    type="date"
                    value={profileBirth}
                    onChange={(e) => setProfileBirth(e.target.value)}
                    required={!user.birth_date}
                  />
                </div>
                <button type="submit" className="client-submit-btn">Adatok mentése</button>
              </form>
            )}

            {/* Fő Arany/Platina Hűségkártya 2.0 */}
            <div className={`digital-card tier-theme-${user.tier || 'alap'}`}>
              <div className="card-header-top">
                <div className="brand-badge-sm">
                  <Sparkles size={14} />
                  <span>SZÁZSZORSZÉP KLUB</span>
                </div>
                <span className={`tier-pill tier-pill-${user.tier || 'alap'}`}>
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
                <div className="points-balance-label">Beváltható pontegyenleg</div>
                <div className="points-balance-value" data-testid="card-points-balance">
                  {ptsBalance.toLocaleString('hu-HU')} <span>pont</span>
                </div>
                <div className="points-huf-hint">= {ptsBalance.toLocaleString('hu-HU')} Ft értékű kozmetikai kedvezmény</div>
              </div>

              {/* Szintlépés sáv */}
              <div className="tier-progress-box">
                <div className="tier-progress-labels">
                  <span>Összesített költés: <strong>{totalSpent.toLocaleString('hu-HU')} Ft</strong></span>
                  {user.next_tier_label ? (
                    <span>Még <strong>{(user.remaining_to_next_huf || 0).toLocaleString('hu-HU')} Ft</strong> → {user.next_tier_label}</span>
                  ) : (
                    <span>✨ Maximális Platina szint</span>
                  )}
                </div>
                <div className="tier-progress-track">
                  <div className="tier-progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
              </div>

              {/* Beváltási állapot */}
              <div className={`redeem-status-banner ${canRedeemNow ? 'ready' : 'locked'}`}>
                <Gift size={18} />
                {canRedeemNow ? (
                  <span>
                    🎉 Elérted a 10 000 pontos küszöböt! {ptsBalance > 50000 ? '50 000 pont felett max. a listaár 50%-áig váltható be.' : 'Teljes egészében beváltható kozmetikai kezelésre!'}
                  </span>
                ) : (
                  <span>
                    Még <strong>{(LOYALTY_CONFIG.minRedeemPoints - ptsBalance).toLocaleString('hu-HU')} pont</strong> szükséges a beváltási minimumhoz (10 000 pont).
                  </span>
                )}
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

            {/* QR Kártya szekció */}
            <div className="qr-card-section">
              <div className="qr-header">
                <h3>Szalon QR-kódod</h3>
                <p>Mutasd fel kezelés után, vagy egyeztess telefonszámmal!</p>
              </div>
              <div className="qr-wrapper">
                <QRCodeDisplay value={user.qr_token} size={170} />
              </div>
              <div className="qr-token-text">Azonosító: {user.qr_token}</div>
            </div>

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
                        {b.status === 'confirmed' && (
                          <button onClick={() => handleCancelBooking(b.id)} className="mini-cancel-btn">
                            Lemondás
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Ponttörténet */}
            <div className="card-section-box">
              <h3><History size={16} /> Pontmozgás napló</h3>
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

            {/* Aktuális szint előnyei */}
            <div className="card-section-box">
              <h3><Award size={16} /> {tierDef.label} előnyei</h3>
              <ul className="perks-ul">
                {tierDef.perks.map((p, idx) => (
                  <li key={idx}>✨ {p}</li>
                ))}
              </ul>
            </div>
          </motion.div>
        )}
      </div>

      {/* Klubszabályzat Modal (I–VII.) */}
      {showRulesModal && (
        <div className="rules-modal-overlay" onClick={() => setShowRulesModal(false)}>
          <div className="rules-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="rules-modal-head">
              <h2>Százszorszép Klub Szabályzat</h2>
              <button onClick={() => setShowRulesModal(false)} className="close-icon-btn"><X size={20} /></button>
            </div>
            <div className="rules-modal-body">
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
