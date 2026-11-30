// src/components/SalonAdmin.tsx
// Borbás Webdesign - Multi-Role Szalon Admin, Foglalási Naptár & Hűségkártya 2.0 Pult
import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  Gift,
  Sparkles,
  KeyRound,
  Database,
  ArrowLeft,
  Search,
  UserPlus,
  Calendar,
  Users,
  Settings,
  Mail,
  Trash2,
  Clock,
  Award,
  RotateCcw,
  Eye,
  X,
} from 'lucide-react';
import './SalonAdmin.css';

declare global {
  interface Window {
    Html5Qrcode?: any;
  }
}

interface StaffMember {
  id: string;
  name: string;
  role: 'admin' | 'staff';
  title: string;
  color: string;
  active?: number;
}

interface ServiceItem {
  id: string;
  name: string;
  category: string;
  duration_min: number;
  price: number;
  points_eligible: number;
  points_redeemable: number;
  exclusive_group: string | null;
  schedule_mode: 'regular' | 'specific_dates';
  active: number;
}

interface ScannedUser {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  birth_date?: string;
  points_balance: number;
  total_spent: number;
  tier: string;
  tier_label?: string;
  next_tier_label?: string | null;
  remaining_to_next_huf?: number;
  rewards_redeemed: number;
  qr_token: string;
}

const DOW_LABELS = ['Vasárnap', 'Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat'];

export const SalonAdmin: React.FC = () => {
  const [staffOptions, setStaffOptions] = useState<StaffMember[]>([]);
  const [selectedLoginStaff, setSelectedLoginStaff] = useState('reka');
  const [pinInput, setPinInput] = useState('');
  const [session, setSession] = useState<{ staffId: string; name: string; role: 'admin' | 'staff' } | null>(null);

  const [activeTab, setActiveTab] = useState<'bookings' | 'loyalty' | 'schedule' | 'overrides' | 'catalog' | 'emails'>('bookings');
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Naptár & Katalógus adatok
  const [bookings, setBookings] = useState<any[]>([]);
  const [staffFilter, setStaffFilter] = useState<string>('');
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [allStaff, setAllStaff] = useState<StaffMember[]>([]);
  const [staffServices, setStaffServices] = useState<Array<{ staff_id: string; service_id: string }>>([]);
  const [weeklySchedules, setWeeklySchedules] = useState<any[]>([]);
  const [overrides, setOverrides] = useState<any[]>([]);
  const [emailLogs, setEmailLogs] = useState<any[]>([]);
  const [recentGuests, setRecentGuests] = useState<ScannedUser[]>([]);
  const [previewEmail, setPreviewEmail] = useState<any | null>(null);

  // Hűségpult állapotok
  const [scanning, setScanning] = useState(false);
  const [scannedUser, setScannedUser] = useState<ScannedUser | null>(null);
  const [userHistory, setUserHistory] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [earnServiceId, setEarnServiceId] = useState('');
  const [earnAmount, setEarnAmount] = useState('');
  const [redeemAmount, setRedeemAmount] = useState('');
  const [redeemServiceId, setRedeemServiceId] = useState('');
  const [clientPinView, setClientPinView] = useState<string | null>(null);
  const [showAddGuest, setShowAddGuest] = useState(false);
  const [newGuestName, setNewGuestName] = useState('');
  const [newGuestPhone, setNewGuestPhone] = useState('');
  const [newGuestEmail, setNewGuestEmail] = useState('');
  const [newGuestBirth, setNewGuestBirth] = useState('');
  const [newGuestPin, setNewGuestPin] = useState('1234');

  // Beosztás szerkesztő (saját)
  const [editScheduleStaffId, setEditScheduleStaffId] = useState('reka');
  const [scheduleDraft, setScheduleDraft] = useState<Array<{ day_of_week: number; start_time: string; end_time: string; active: boolean }>>([]);

  // Szabadság / Ünnep / Kiemelt nap felvétele
  const [ovDate, setOvDate] = useState('');
  const [ovType, setOvType] = useState<'vacation' | 'holiday' | 'special_open_day'>('vacation');
  const [ovStaffId, setOvStaffId] = useState('reka');
  const [ovCategory, setOvCategory] = useState('lezer');
  const [ovStart, setOvStart] = useState('09:00');
  const [ovEnd, setOvEnd] = useState('16:00');
  const [ovTitle, setOvTitle] = useState('');

  // Új csapattag & kezelés felvétel
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffTitle, setNewStaffTitle] = useState('');
  const [newStaffPin, setNewStaffPin] = useState('3333');
  const [newSvcName, setNewSvcName] = useState('');
  const [newSvcCat, setNewSvcCat] = useState('kozmetika');
  const [newSvcDur, setNewSvcDur] = useState('45');
  const [newSvcPrice, setNewSvcPrice] = useState('15000');
  const [newSvcEligible, setNewSvcEligible] = useState(true);
  const [newSvcExcl, setNewSvcExcl] = useState('');
  const [newSvcSchedMode, setNewSvcSchedMode] = useState<'regular' | 'specific_dates'>('regular');

  const scannerRef = useRef<any>(null);

  const loadSessionAndStaff = async () => {
    try {
      const res = await fetch('/api/auth/staff');
      const data = await res.json();
      if (data.staffList) setStaffOptions(data.staffList);
      if (data.authenticated && data.session) {
        setSession(data.session);
        setEditScheduleStaffId(data.session.staffId);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSessionAndStaff();
  }, []);

  const loadAdminWorkspace = async () => {
    if (!session) return;
    try {
      const [schedRes, bkRes, guestsRes] = await Promise.all([
        fetch('/api/admin/schedule'),
        fetch(`/api/admin/bookings${staffFilter ? `?staffId=${encodeURIComponent(staffFilter)}` : ''}`),
        fetch('/api/admin/points'),
      ]);
      if (guestsRes.ok) {
        const gData = await guestsRes.json();
        setRecentGuests(gData.users || []);
      }
      if (schedRes.ok) {
        const sData = await schedRes.json();
        setAllStaff(sData.staff || []);
        setServices(sData.services || []);
        setStaffServices(sData.staffServices || []);
        setWeeklySchedules(sData.weeklySchedules || []);
        setOverrides(sData.overrides || []);
        if (!earnServiceId && (sData.services || []).length > 0) {
          setEarnServiceId(sData.services[0].id);
          setEarnAmount(String(sData.services[0].price));
        }
        if (!redeemServiceId && (sData.services || []).length > 0) {
          const firstRedeem = (sData.services || []).find((x: ServiceItem) => x.points_redeemable === 1);
          if (firstRedeem) setRedeemServiceId(firstRedeem.id);
        }
      }
      if (bkRes.ok) {
        const bData = await bkRes.json();
        setBookings(bData.bookings || []);
      }
      if (session.role === 'admin') {
        const emRes = await fetch('/api/admin/emails');
        if (emRes.ok) {
          const eData = await emRes.json();
          setEmailLogs(eData.emails || []);
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (session) loadAdminWorkspace();
  }, [session, staffFilter]);

  useEffect(() => {
    const draft = DOW_LABELS.map((_, idx) => {
      const found = weeklySchedules.find((w) => w.staff_id === editScheduleStaffId && w.day_of_week === idx);
      return {
        day_of_week: idx,
        start_time: found?.start_time || '09:00',
        end_time: found?.end_time || '17:00',
        active: Boolean(found && found.active === 1),
      };
    });
    setScheduleDraft(draft);
  }, [weeklySchedules, editScheduleStaffId]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    const res = await fetch('/api/auth/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staffId: selectedLoginStaff, pin: pinInput }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      setSession(data.staff);
      setEditScheduleStaffId(data.staff.staffId);
      setPinInput('');
    } else {
      setStatusMessage({ type: 'error', text: data.error || 'Hibás PIN!' });
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    });
    setSession(null);
    setScannedUser(null);
  };

  const handleSetupDb = async () => {
    const res = await fetch('/api/admin/setup-db', { method: 'POST' });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) loadAdminWorkspace();
  };

  // Foglalás lezárása / lemondása
  const handleBookingAction = async (bookingId: string, action: 'complete' | 'cancel' | 'no_show') => {
    setStatusMessage(null);
    const res = await fetch('/api/admin/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId, action }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) loadAdminWorkspace();
  };

  // QR Olvasó & Vendégkeresés
  const startScanner = () => {
    setScanning(true);
    setTimeout(() => {
      if (window.Html5Qrcode) {
        const qr = new window.Html5Qrcode('qr-reader');
        scannerRef.current = qr;
        qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (txt: string) => {
            qr.stop().catch(() => {});
            setScanning(false);
            lookupGuest(txt);
          },
          () => {}
        ).catch(() => {
          setScanning(false);
          setStatusMessage({ type: 'error', text: 'Kamera nem indítható – keress telefonszám vagy név alapján!' });
        });
      }
    }, 100);
  };

  const lookupGuest = async (queryText: string) => {
    setStatusMessage(null);
    setClientPinView(null);
    const res = await fetch(`/api/admin/points?q=${encodeURIComponent(queryText.trim())}`);
    const data = await res.json();
    if (res.ok && data.success) {
      setScannedUser(data.user);
      setUserHistory(data.history || []);
    } else {
      setScannedUser(null);
      setStatusMessage({ type: 'error', text: data.error || 'Nem található vendég.' });
    }
  };

  const handleEarnPoints = async () => {
    if (!scannedUser) return;
    const res = await fetch('/api/admin/points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'earn',
        userId: scannedUser.id,
        serviceId: earnServiceId || undefined,
        paidAmount: Number(earnAmount || 0),
      }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) {
      lookupGuest(scannedUser.qr_token);
      loadAdminWorkspace();
    }
  };

  const handleRedeemPoints = async () => {
    if (!scannedUser) return;
    const svc = services.find((s) => s.id === redeemServiceId);
    const res = await fetch('/api/admin/points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'redeem',
        userId: scannedUser.id,
        serviceId: redeemServiceId || undefined,
        listPrice: svc ? svc.price : 20000,
        isRedeemable: svc ? svc.points_redeemable === 1 : true,
        pointsToRedeem: Number(redeemAmount || 0),
      }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) {
      setRedeemAmount('');
      lookupGuest(scannedUser.qr_token);
    }
  };

  const handleRevokeLog = async (logId: number) => {
    if (!scannedUser || !window.confirm('Biztosan sztornózod ezt a pontjóváírást?')) return;
    const res = await fetch('/api/admin/points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'revoke', logId }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) lookupGuest(scannedUser.qr_token);
  };

  const handleCreateGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/auth/client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'register',
        name: newGuestName,
        phone: newGuestPhone,
        email: newGuestEmail,
        birthDate: newGuestBirth,
        pin: newGuestPin,
        termsAccepted: true,
      }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      setStatusMessage({ type: 'success', text: `${newGuestName} klubkártyája létrehozva!` });
      setShowAddGuest(false);
      lookupGuest(data.user.qr_token);
    } else {
      setStatusMessage({ type: 'error', text: data.error });
    }
  };

  const handleSaveSchedule = async () => {
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_weekly_schedule',
        staffId: editScheduleStaffId,
        days: scheduleDraft,
      }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) loadAdminWorkspace();
  };

  const handleAddOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_override',
        overrideDate: ovDate,
        type: ovType,
        staffId: ovType === 'holiday' ? null : ovStaffId,
        serviceCategory: ovType === 'special_open_day' ? ovCategory : null,
        startTime: ovStart,
        endTime: ovEnd,
        title: ovTitle || (ovType === 'vacation' ? 'Szabadság' : ovType === 'holiday' ? 'Ünnepnap' : 'Kiemelt kezelési nap'),
      }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) {
      setOvTitle('');
      loadAdminWorkspace();
    }
  };

  const handleDeleteOverride = async (overrideId: number) => {
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_override', overrideId }),
    });
    if (res.ok) loadAdminWorkspace();
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upsert_staff',
        name: newStaffName,
        title: newStaffTitle,
        pin: newStaffPin,
        role: 'staff',
      }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) {
      setNewStaffName('');
      setNewStaffTitle('');
      loadAdminWorkspace();
      loadSessionAndStaff();
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upsert_service',
        name: newSvcName,
        category: newSvcCat,
        durationMin: Number(newSvcDur),
        price: Number(newSvcPrice),
        pointsEligible: newSvcEligible,
        pointsRedeemable: newSvcEligible,
        exclusiveGroup: newSvcExcl || null,
        scheduleMode: newSvcSchedMode,
        assignedStaffIds: ['reka'],
      }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) {
      setNewSvcName('');
      loadAdminWorkspace();
    }
  };

  const handleTriggerCron = async () => {
    const res = await fetch('/api/cron/run', { method: 'POST' });
    const data = await res.json();
    if (res.ok && data.summary) {
      setStatusMessage({
        type: 'success',
        text: `Cron lefutott (${data.summary.simulatedDate}): ${data.summary.birthdaysCredited} szülinap, ${data.summary.bookingRemindersSent} foglalás emlékeztető, ${data.summary.expiryWarningsSent} lejárati levél.`,
      });
      loadAdminWorkspace();
    }
  };

  const handleDemoSeed = async (action: 'seed' | 'clear') => {
    setStatusMessage(null);
    const res = await fetch('/api/admin/demo-seed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) {
      setScannedUser(null);
      loadAdminWorkspace();
    }
  };

  return (
    <div className="admin-page-wrapper">
      <div className="admin-container admin-wide">
        <div className="admin-nav-bar">
          <a href="/" className="back-link">
            <ArrowLeft size={16} />
            <span>Weboldal</span>
          </a>
          {session && (
            <div className="admin-user-pill">
              <span>{session.name} ({session.role === 'admin' ? 'Főadmin' : 'Szakember'})</span>
              <button onClick={handleLogout} className="admin-logout-btn">Kilépés</button>
            </div>
          )}
        </div>

        {!session ? (
          <div className="pin-card">
            <div className="pin-icon-badge"><KeyRound size={26} /></div>
            <h1>Szalon Admin & Szakember Belépés</h1>
            <p>Válaszd ki a neved és add meg a PIN kódodat. (Teszt PIN-ek: Réka <code>2026</code>, Csilla <code>1111</code>, Vivi <code>2222</code>)</p>

            {statusMessage && (
              <div className={`status-alert ${statusMessage.type}`}>{statusMessage.text}</div>
            )}

            <form onSubmit={handleLogin} className="pin-form">
              <select
                data-testid="staff-login-select"
                className="pin-select"
                value={selectedLoginStaff}
                onChange={(e) => setSelectedLoginStaff(e.target.value)}
              >
                {staffOptions.length > 0 ? (
                  staffOptions.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.role === 'admin' ? 'Főadmin' : 'Szakember'})
                    </option>
                  ))
                ) : (
                  <>
                    <option value="reka">Sikó Réka (Főadmin)</option>
                    <option value="csilla">Dr. Csilla (Szakember)</option>
                    <option value="vivi">Vivi (Szakember)</option>
                  </>
                )}
              </select>
              <input
                data-testid="staff-login-pin"
                className="pin-input-field"
                type="password"
                inputMode="numeric"
                placeholder="••••"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                required
              />
              <button type="submit" data-testid="staff-login-submit" className="pin-submit-btn">
                Belépés a Szalonba
              </button>
            </form>
          </div>
        ) : (
          <div className="admin-dashboard">
            {statusMessage && (
              <div className={`status-alert ${statusMessage.type}`}>
                {statusMessage.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                <span>{statusMessage.text}</span>
              </div>
            )}

            {/* Fülek szerepkör szerint */}
            <div className="admin-tabs-bar">
              <button className={activeTab === 'bookings' ? 'active' : ''} onClick={() => setActiveTab('bookings')}>
                <Calendar size={15} /> Időpontok
              </button>
              <button className={activeTab === 'loyalty' ? 'active' : ''} onClick={() => setActiveTab('loyalty')}>
                <Sparkles size={15} /> Hűségpult
              </button>
              <button className={activeTab === 'schedule' ? 'active' : ''} onClick={() => setActiveTab('schedule')}>
                <Clock size={15} /> Beosztásom
              </button>
              {session.role === 'admin' && (
                <>
                  <button className={activeTab === 'overrides' ? 'active' : ''} onClick={() => setActiveTab('overrides')}>
                    <Calendar size={15} /> Szabadság & Ünnep
                  </button>
                  <button className={activeTab === 'catalog' ? 'active' : ''} onClick={() => setActiveTab('catalog')}>
                    <Users size={15} /> Csapat & Kezelések
                  </button>
                  <button className={activeTab === 'emails' ? 'active' : ''} onClick={() => setActiveTab('emails')}>
                    <Mail size={15} /> E-mailek
                  </button>
                </>
              )}
            </div>

            {/* 1. FÜL: IDŐPONTOK / NAPTÁR */}
            {activeTab === 'bookings' && (
              <div className="admin-card-panel" data-testid="admin-bookings-panel">
                <div className="panel-head-row">
                  <h2>{session.role === 'admin' ? 'Szalon Foglalások (Mindenki)' : `Saját Időpontjaim (${session.name})`}</h2>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {session.role === 'admin' && (
                      <>
                        <button onClick={() => handleDemoSeed('seed')} className="btn-sm-outline" title="Minta vendégek, foglalások és emailek betöltése">
                          ✨ Demo adatok betöltése
                        </button>
                        <select value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)} className="compact-select">
                          <option value="">Minden szakember</option>
                          {allStaff.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                      </>
                    )}
                  </div>
                </div>

                {bookings.length === 0 ? (
                  <p className="empty-text">Nincs megjeleníthető foglalás.</p>
                ) : (
                  <div className="admin-bookings-list">
                    {bookings.map((b) => (
                      <div key={b.id} className={`admin-bk-card st-${b.status}`}>
                        <div className="bk-card-main">
                          <div className="bk-time-badge">{b.booking_date} • {b.start_time}–{b.end_time}</div>
                          <strong>{b.guest_name}</strong> ({b.guest_phone})
                          <div className="bk-meta-line">
                            <span>Szakember: <strong>{b.staff_name}</strong></span> • <span>{Number(b.total_price).toLocaleString('hu-HU')} Ft</span>
                          </div>
                          <div className="bk-items-line">
                            {(b.items || []).map((i: any) => i.service_name).join(', ')}
                          </div>
                        </div>
                        <div className="bk-card-actions">
                          {b.status === 'confirmed' ? (
                            <>
                              <button onClick={() => handleBookingAction(b.id, 'complete')} className="btn-sm-gold">
                                ✓ Teljesítve (+Pont)
                              </button>
                              <button onClick={() => handleBookingAction(b.id, 'cancel')} className="btn-sm-red">
                                Lemondás
                              </button>
                            </>
                          ) : (
                            <span className="bk-status-pill">{b.status === 'completed' ? 'Teljesítve' : b.status === 'cancelled' ? 'Lemondva' : 'Nem jött'}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 2. FÜL: HŰSÉGKÁRTYA PULT */}
            {activeTab === 'loyalty' && (
              <div className="admin-card-panel">
                <div className="panel-head-row">
                  <h2>Hűségkártya 2.0 Pult</h2>
                  <button className="btn-sm-outline" onClick={() => setShowAddGuest((p) => !p)}>
                    <UserPlus size={14} /> Új vendég
                  </button>
                </div>

                {showAddGuest && (
                  <form onSubmit={handleCreateGuest} className="sub-form-box">
                    <h4>Új klubtag felvétele</h4>
                    <input placeholder="Név" value={newGuestName} onChange={(e) => setNewGuestName(e.target.value)} required />
                    <input placeholder="Telefonszám (06...)" value={newGuestPhone} onChange={(e) => setNewGuestPhone(e.target.value)} required />
                    <input type="email" placeholder="E-mail cím" value={newGuestEmail} onChange={(e) => setNewGuestEmail(e.target.value)} required />
                    <input type="date" value={newGuestBirth} onChange={(e) => setNewGuestBirth(e.target.value)} required />
                    <input placeholder="4 jegyű PIN (pl. 1234)" value={newGuestPin} onChange={(e) => setNewGuestPin(e.target.value)} required />
                    <button type="submit" className="btn-sm-gold">Kártya létrehozása</button>
                  </form>
                )}

                <div className="search-scan-row">
                  <input
                    type="text"
                    placeholder="Név, telefon, email vagy QR token..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <button onClick={() => lookupGuest(searchQuery)} className="btn-sm-gold"><Search size={15} /> Keresés</button>
                  <button onClick={startScanner} className="btn-sm-outline"><Camera size={15} /> QR</button>
                </div>

                {scanning && <div id="qr-reader" style={{ width: '100%', marginTop: 10 }} />}

                {!scannedUser && recentGuests.length > 0 && (
                  <div className="recent-guests-strip">
                    <div className="rg-label">Regisztrált klubtagok (kattints a megnyitáshoz):</div>
                    <div className="rg-pills">
                      {recentGuests.map((g) => (
                        <button key={g.id} type="button" className="rg-pill" onClick={() => lookupGuest(g.qr_token)}>
                          <strong>{g.name}</strong> • {g.tier_label} ({g.points_balance.toLocaleString('hu-HU')} pt)
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {scannedUser && (
                  <div className="scanned-user-panel">
                    <div className="su-header">
                      <div>
                        <strong>{scannedUser.name}</strong> ({scannedUser.phone})
                        <div className="su-sub">{scannedUser.email} • Születésnap: {scannedUser.birth_date || 'Nincs'}</div>
                      </div>
                      <span className="tier-tag-admin"><Award size={14} /> {scannedUser.tier_label}</span>
                    </div>

                    <div className="su-stats-grid">
                      <div><span>Egyenleg:</span><strong>{scannedUser.points_balance.toLocaleString('hu-HU')} pt</strong></div>
                      <div><span>Összes költés:</span><strong>{scannedUser.total_spent.toLocaleString('hu-HU')} Ft</strong></div>
                    </div>

                    {/* Pontjóváírás */}
                    <div className="su-action-box">
                      <h4>1. Pont jóváírás (+5% jogosult kezelésre)</h4>
                      <div className="su-row">
                        <select
                          value={earnServiceId}
                          onChange={(e) => {
                            setEarnServiceId(e.target.value);
                            const f = services.find((x) => x.id === e.target.value);
                            if (f) setEarnAmount(String(f.price));
                          }}
                        >
                          {services.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.price} Ft){s.points_eligible === 0 ? ' [NEM PONTOZOTT]' : ''}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          placeholder="Fizetett Ft"
                          value={earnAmount}
                          onChange={(e) => setEarnAmount(e.target.value)}
                        />
                        <button onClick={handleEarnPoints} className="btn-sm-gold">Jóváírás</button>
                      </div>
                    </div>

                    {/* Pontbeváltás */}
                    <div className="su-action-box">
                      <h4>2. Pont beváltás (min. 10 000 pt, lézer/esztétika kizárva)</h4>
                      <div className="su-row">
                        <select value={redeemServiceId} onChange={(e) => setRedeemServiceId(e.target.value)}>
                          {services.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.price} Ft){s.points_redeemable === 0 ? ' [TILTOTT]' : ''}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          placeholder="Beváltandó pt"
                          value={redeemAmount}
                          onChange={(e) => setRedeemAmount(e.target.value)}
                        />
                        <button onClick={handleRedeemPoints} className="btn-sm-outline"><Gift size={14} /> Beváltás</button>
                      </div>
                    </div>

                    {/* PIN & Előzmények + Sztornó */}
                    <div className="su-pin-row">
                      <button
                        className="btn-sm-outline"
                        onClick={async () => {
                          const r = await fetch('/api/admin/client-pin', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ user_id: scannedUser.id }),
                          });
                          const d = await r.json();
                          if (d.success) setClientPinView(d.current_pin);
                        }}
                      >
                        <KeyRound size={13} /> PIN megtekintése
                      </button>
                      {clientPinView && <code>Vendég PIN: {clientPinView}</code>}
                    </div>

                    <div className="su-history">
                      <h4>Előzmények (Sztornó lehetőséggel)</h4>
                      {userHistory.map((h) => (
                        <div key={h.id} className="su-hist-row">
                          <span>{h.created_at?.slice(0, 10)} • {h.service_name || h.note} (<strong>{h.points_delta >= 0 ? `+${h.points_delta}` : h.points_delta} pt</strong>)</span>
                          {h.action === 'EARN' && (
                            <button onClick={() => handleRevokeLog(h.id)} className="btn-xs-red"><RotateCcw size={12} /> Sztornó</button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. FÜL: SAJÁT BEOSZTÁS */}
            {activeTab === 'schedule' && (
              <div className="admin-card-panel">
                <div className="panel-head-row">
                  <h2>Munkaidő Beosztás</h2>
                  {session.role === 'admin' && (
                    <select value={editScheduleStaffId} onChange={(e) => setEditScheduleStaffId(e.target.value)}>
                      {allStaff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  )}
                </div>
                <div className="weekly-grid">
                  {scheduleDraft.map((d, i) => (
                    <div key={d.day_of_week} className="weekly-row">
                      <label className="wk-day-chk">
                        <input
                          type="checkbox"
                          checked={d.active}
                          onChange={(e) => {
                            const copy = [...scheduleDraft];
                            copy[i].active = e.target.checked;
                            setScheduleDraft(copy);
                          }}
                        />
                        <span>{DOW_LABELS[d.day_of_week]}</span>
                      </label>
                      <input
                        type="time"
                        value={d.start_time}
                        disabled={!d.active}
                        onChange={(e) => {
                          const copy = [...scheduleDraft];
                          copy[i].start_time = e.target.value;
                          setScheduleDraft(copy);
                        }}
                      />
                      <span>–</span>
                      <input
                        type="time"
                        value={d.end_time}
                        disabled={!d.active}
                        onChange={(e) => {
                          const copy = [...scheduleDraft];
                          copy[i].end_time = e.target.value;
                          setScheduleDraft(copy);
                        }}
                      />
                    </div>
                  ))}
                </div>
                <button onClick={handleSaveSchedule} className="btn-sm-gold" style={{ marginTop: 12 }}>
                  Beosztás mentése
                </button>
              </div>
            )}

            {/* 4. FÜL: SZABADSÁGOK (PIROS), ÜNNEPNAPOK (ZÖLD), KIEMELT NAPOK (ARANY) - CSAK RÉKA */}
            {activeTab === 'overrides' && session.role === 'admin' && (
              <div className="admin-card-panel" data-testid="admin-overrides-panel">
                <h2>Szabadságok (Piros), Ünnepnapok (Zöld) & Kiemelt Napok (Arany)</h2>
                <form onSubmit={handleAddOverride} className="sub-form-box">
                  <div className="ov-form-grid">
                    <input type="date" value={ovDate} onChange={(e) => setOvDate(e.target.value)} required />
                    <select value={ovType} onChange={(e) => setOvType(e.target.value as any)}>
                      <option value="vacation">🔴 Szabadság (Piros)</option>
                      <option value="holiday">🟢 Ünnepnap / Zárva (Zöld)</option>
                      <option value="special_open_day">🟡 Kiemelt nap (Lézer vasárnap / Esztétika szombat)</option>
                    </select>
                    {ovType !== 'holiday' && (
                      <select value={ovStaffId} onChange={(e) => setOvStaffId(e.target.value)}>
                        {allStaff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    )}
                    {ovType === 'special_open_day' && (
                      <>
                        <select value={ovCategory} onChange={(e) => setOvCategory(e.target.value)}>
                          <option value="lezer">Dióda lézer</option>
                          <option value="esztetika">Esztétika</option>
                        </select>
                        <input type="time" value={ovStart} onChange={(e) => setOvStart(e.target.value)} />
                        <input type="time" value={ovEnd} onChange={(e) => setOvEnd(e.target.value)} />
                      </>
                    )}
                    <input placeholder="Megnevezés (pl. Réka szabadság)" value={ovTitle} onChange={(e) => setOvTitle(e.target.value)} required />
                  </div>
                  <button type="submit" className="btn-sm-gold">Hozzáadás a naptárhoz</button>
                </form>

                <div className="ov-list">
                  {overrides.map((o) => (
                    <div key={o.id} className={`ov-row ov-${o.type}`}>
                      <span>
                        <strong>{o.override_date}</strong> • {o.title} ({o.type === 'holiday' ? 'Zöld ünnep' : o.type === 'vacation' ? 'Piros szabadság' : `Arany: ${o.service_category}`})
                      </span>
                      <button onClick={() => handleDeleteOverride(o.id)} className="btn-xs-red"><Trash2 size={14} /></button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 5. FÜL: CSAPAT & KEZELÉSEK - CSAK RÉKA */}
            {activeTab === 'catalog' && session.role === 'admin' && (
              <div className="admin-card-panel" data-testid="admin-catalog-panel">
                <div className="panel-head-row">
                  <h2>Csapat & Kezelések Kezelése</h2>
                  <button onClick={handleSetupDb} className="btn-sm-outline"><Database size={14} /> DB Séma Frissítés</button>
                </div>

                <h3>Csapattagok ({allStaff.length})</h3>
                <div className="ov-list">
                  {allStaff.map((s) => (
                    <div key={s.id} className="ov-row">
                      <span><strong>{s.name}</strong> — {s.title} ({s.role === 'admin' ? 'Főadmin' : 'Szakember'})</span>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleAddStaff} className="sub-form-box">
                  <h4>+ Új csapattag hozzáadása</h4>
                  <div className="ov-form-grid">
                    <input placeholder="Név" value={newStaffName} onChange={(e) => setNewStaffName(e.target.value)} required />
                    <input placeholder="Szerepkör leírás (pl. Masszőr)" value={newStaffTitle} onChange={(e) => setNewStaffTitle(e.target.value)} />
                    <input placeholder="Kezdő PIN (pl. 3333)" value={newStaffPin} onChange={(e) => setNewStaffPin(e.target.value)} />
                  </div>
                  <button type="submit" className="btn-sm-gold">Csapattag felvétele</button>
                </form>

                <h3 style={{ marginTop: 18 }}>Kezelések ({services.length})</h3>
                <div className="ov-list">
                  {services.map((sv) => (
                    <div key={sv.id} className="ov-row">
                      <span>
                        <strong>{sv.name}</strong> ({sv.duration_min} p • {sv.price} Ft)
                        {sv.points_eligible === 0 && ' [Nem pontozott]'}
                        {sv.exclusive_group && ` [Ütközés: ${sv.exclusive_group}]`}
                        {sv.schedule_mode === 'specific_dates' && ' [Kiemelt napokon]'}
                        {' '}({staffServices.filter((p) => p.service_id === sv.id).map((p) => p.staff_id).join(', ')})
                      </span>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddService} className="sub-form-box">
                  <h4>+ Új kezelés felvétele</h4>
                  <div className="ov-form-grid">
                    <input placeholder="Kezelés neve" value={newSvcName} onChange={(e) => setNewSvcName(e.target.value)} required />
                    <select value={newSvcCat} onChange={(e) => setNewSvcCat(e.target.value)}>
                      <option value="kozmetika">Kozmetika</option>
                      <option value="arckezeles">Arckezelés</option>
                      <option value="masszazs">Masszázs</option>
                      <option value="test_ems">EMS</option>
                      <option value="lezer">Dióda lézer</option>
                      <option value="esztetika">Esztétika</option>
                    </select>
                    <input type="number" placeholder="Perc" value={newSvcDur} onChange={(e) => setNewSvcDur(e.target.value)} required />
                    <input type="number" placeholder="Ár (Ft)" value={newSvcPrice} onChange={(e) => setNewSvcPrice(e.target.value)} required />
                    <select value={newSvcSchedMode} onChange={(e) => setNewSvcSchedMode(e.target.value as any)}>
                      <option value="regular">Heti munkarend szerint</option>
                      <option value="specific_dates">Csak kiemelt napokon</option>
                    </select>
                    <input placeholder="Ütközési csoport (pl. ems_massage)" value={newSvcExcl} onChange={(e) => setNewSvcExcl(e.target.value)} />
                    <label className="wk-day-chk">
                      <input type="checkbox" checked={newSvcEligible} onChange={(e) => setNewSvcEligible(e.target.checked)} />
                      <span>Pont gyűjthető & beváltható rá</span>
                    </label>
                  </div>
                  <button type="submit" className="btn-sm-gold">Kezelés mentése</button>
                </form>
              </div>
            )}

            {/* 6. FÜL: E-MAIL AUDIT NAPLÓ & CRON - CSAK RÉKA */}
            {activeTab === 'emails' && session.role === 'admin' && (
              <div className="admin-card-panel">
                <div className="panel-head-row">
                  <h2>E-mail Napló (Resend / Sandbox)</h2>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={() => handleDemoSeed('seed')} className="btn-sm-outline">
                      ✨ Demo adatok betöltése
                    </button>
                    <button onClick={() => handleDemoSeed('clear')} className="btn-sm-red">
                      <Trash2 size={13} /> Demo törlése
                    </button>
                    <button onClick={handleTriggerCron} className="btn-sm-gold">
                      <Settings size={14} /> Napi Cron Futtatása Most
                    </button>
                  </div>
                </div>
                <div className="ov-list">
                  {emailLogs.length === 0 ? (
                    <p className="empty-text">Még nincs naplózott e-mail. Kattints a „Demo adatok betöltése” gombra, vagy hozz létre egy tesztfoglalást!</p>
                  ) : (
                    emailLogs.map((em) => (
                      <div key={em.id} className="ov-row">
                        <div>
                          <strong>{em.subject}</strong>
                          <div className="bk-meta-line">{em.recipient_email} • {em.email_type} • Állapot: <strong>{em.status}</strong> ({em.created_at})</div>
                        </div>
                        {em.html_body && (
                          <button type="button" onClick={() => setPreviewEmail(em)} className="btn-sm-outline">
                            <Eye size={14} /> Megtekintés
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* E-mail HTML előnézet modal */}
      {previewEmail && (
        <div className="admin-email-modal-overlay" onClick={() => setPreviewEmail(null)}>
          <div className="admin-email-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="admin-email-modal-head">
              <div>
                <strong>{previewEmail.subject}</strong>
                <div className="bk-meta-line">Címzett: {previewEmail.recipient_email}</div>
              </div>
              <button onClick={() => setPreviewEmail(null)} className="btn-sm-outline"><X size={16} /></button>
            </div>
            <iframe
              title="Email Preview"
              srcDoc={previewEmail.html_body}
              className="admin-email-preview-frame"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default SalonAdmin;
