// src/components/SalonAdmin.tsx
// Borbás Webdesign - Pofonegyszerű, Szalonbarát Multi-Role Admin, Foglalási Naptár & Hűségpult 2.0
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
  Pencil,
  Info,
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
  lifetime_earned_points: number;
  marketing_opt_in?: boolean;
  tier: string;
  tier_label?: string;
  next_tier_label?: string | null;
  remaining_to_next_points?: number;
  rewards_redeemed: number;
  qr_token: string;
}

const DOW_LABELS = ['Vasárnap', 'Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat'];

const EMAIL_TYPE_LABELS: Record<string, string> = {
  loyalty_welcome: 'Üdvözlő levél (Új tag)',
  loyalty_points_added: 'Pontjóváírás értesítő',
  loyalty_near_tier: 'Közel a szintlépéshez (Marketing)',
  loyalty_tier_up: 'Szintlépés gratuláció',
  loyalty_birthday: 'Születésnapi ajándékpont',
  loyalty_redeem: 'Pontbeváltási visszaigazolás',
  loyalty_expiry_30d: 'Pontlejárati emlékeztető (30 nap)',
  booking_confirmation: 'Foglalás visszaigazolás',
  booking_reminder_2w: 'Időpont-emlékeztető (2 hét)',
  booking_reminder_1w: 'Időpont-emlékeztető (1 hét)',
  booking_reminder_day: 'Időpont-emlékeztető (Aznap)',
};

export const SalonAdmin: React.FC = () => {
  const [staffOptions, setStaffOptions] = useState<StaffMember[]>([]);
  const [selectedLoginStaff, setSelectedLoginStaff] = useState('reka');
  const [pinInput, setPinInput] = useState('');
  const [session, setSession] = useState<{ staffId: string; name: string; role: 'admin' | 'staff' } | null>(null);

  const [activeTab, setActiveTab] = useState<'bookings' | 'loyalty' | 'schedule' | 'overrides' | 'catalog' | 'emails'>('bookings');
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Naptár & Katalógus adatok
  const [bookings, setBookings] = useState<any[]>([]);
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'confirmed' | 'completed' | 'all'>('confirmed');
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
  const [userLots, setUserLots] = useState<any[]>([]);
  const [userHistory, setUserHistory] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [earnServiceId, setEarnServiceId] = useState('');
  const [earnAmount, setEarnAmount] = useState('');
  const [redeemAmount, setRedeemAmount] = useState('');
  const [redeemServiceId, setRedeemServiceId] = useState('');
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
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

  // Csapattag létrehozás / szerkesztés
  const [editStaffId, setEditStaffId] = useState<string | null>(null);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffTitle, setNewStaffTitle] = useState('');
  const [newStaffPin, setNewStaffPin] = useState('');

  // Kezelés létrehozás / szerkesztés
  const [editSvcId, setEditSvcId] = useState<string | null>(null);
  const [newSvcName, setNewSvcName] = useState('');
  const [newSvcCat, setNewSvcCat] = useState('kozmetika');
  const [newSvcDur, setNewSvcDur] = useState('45');
  const [newSvcPrice, setNewSvcPrice] = useState('15000');
  const [newSvcEligible, setNewSvcEligible] = useState(true);
  const [newSvcExcl, setNewSvcExcl] = useState('');
  const [newSvcSchedMode, setNewSvcSchedMode] = useState<'regular' | 'specific_dates'>('regular');
  const [newSvcStaffIds, setNewSvcStaffIds] = useState<string[]>(['reka']);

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
      setStaffFilter('');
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
    setStaffFilter('');
  };

  const handleSetupDb = async () => {
    const res = await fetch('/api/admin/setup-db', { method: 'POST' });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) loadAdminWorkspace();
  };

  const handleBookingAction = async (bookingId: string, action: 'complete' | 'cancel' | 'no_show', guestName: string) => {
    if (action === 'cancel' && !window.confirm(`Biztosan lemondod ${guestName} időpontját?`)) return;
    if (action === 'complete' && !window.confirm(`Lezárod ${guestName} kezelését és jóváírod a hűségpontokat?`)) return;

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
          setStatusMessage({ type: 'error', text: 'Kamera nem indítható – válaszd ki a vendéget a listából vagy keress név/telefon alapján!' });
        });
      }
    }, 100);
  };

  const lookupGuest = async (queryText: string) => {
    if (!queryText.trim()) return;
    setStatusMessage(null);
    setClientPinView(null);
    const res = await fetch(`/api/admin/points?q=${encodeURIComponent(queryText.trim())}`);
    const data = await res.json();
    if (res.ok && data.success) {
      setScannedUser(data.user);
      setUserLots(data.lots || []);
      setUserHistory(data.history || []);
    } else {
      setScannedUser(null);
      setStatusMessage({ type: 'error', text: data.error || 'Nem található vendég.' });
    }
  };

  const handleBackToGuestList = () => {
    setScannedUser(null);
    setUserLots([]);
    setUserHistory([]);
    setClientPinView(null);
    setRedeemAmount('');
    setAdjustDelta('');
    setAdjustNote('');
    setStatusMessage(null);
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
      loadAdminWorkspace();
    }
  };

  const handleAdjustPoints = async () => {
    if (!scannedUser) return;
    const res = await fetch('/api/admin/points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'adjust',
        userId: scannedUser.id,
        delta: Number(adjustDelta || 0),
        note: adjustNote,
      }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) {
      setAdjustDelta('');
      setAdjustNote('');
      lookupGuest(scannedUser.qr_token);
      loadAdminWorkspace();
    }
  };

  const handleRevokeLog = async (logId: number) => {
    if (!scannedUser || !window.confirm('Biztosan sztornózod (visszavonod) ezt a pontjóváírást?')) return;
    const res = await fetch('/api/admin/points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'revoke', logId }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) {
      lookupGuest(scannedUser.qr_token);
      loadAdminWorkspace();
    }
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
      setNewGuestName('');
      setNewGuestPhone('');
      setNewGuestEmail('');
      setNewGuestBirth('');
      lookupGuest(data.user.qr_token);
      loadAdminWorkspace();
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
    if (!window.confirm('Törlöd ezt a naptár bejegyzést?')) return;
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_override', overrideId }),
    });
    if (res.ok) loadAdminWorkspace();
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upsert_staff',
        id: editStaffId || undefined,
        name: newStaffName,
        title: newStaffTitle,
        pin: newStaffPin || undefined,
        role: editStaffId === 'reka' ? 'admin' : 'staff',
      }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) {
      setEditStaffId(null);
      setNewStaffName('');
      setNewStaffTitle('');
      setNewStaffPin('');
      loadAdminWorkspace();
      loadSessionAndStaff();
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upsert_service',
        id: editSvcId || undefined,
        name: newSvcName,
        category: newSvcCat,
        durationMin: Number(newSvcDur),
        price: Number(newSvcPrice),
        pointsEligible: newSvcEligible,
        pointsRedeemable: newSvcEligible,
        exclusiveGroup: newSvcExcl || null,
        scheduleMode: newSvcSchedMode,
        assignedStaffIds: newSvcStaffIds.length > 0 ? newSvcStaffIds : ['reka'],
      }),
    });
    const data = await res.json();
    setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.message || data.error });
    if (res.ok) {
      setEditSvcId(null);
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
        text: `Napi ellenőrzés lefutott (${data.summary.simulatedDate}): ${data.summary.birthdaysCredited} szülinap, ${data.summary.bookingRemindersSent} foglalás emlékeztető, ${data.summary.expiryWarningsSent} lejárati levél.`,
      });
      loadAdminWorkspace();
    }
  };

  const handleDemoSeed = async (action: 'seed' | 'clear') => {
    if (action === 'clear' && !window.confirm('Biztosan törlöd az összes demo mintaadatot?')) return;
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

  // Segédszámítások az új szabályzat alapján (100 Ft = 1 pt, 1 pt = 5 Ft, min 10 000 Ft, max 50%)
  const selectedEarnService = services.find((s) => s.id === earnServiceId);
  const earnIsEligible = selectedEarnService ? selectedEarnService.points_eligible === 1 : true;
  const expectedEarnPoints = earnIsEligible ? Math.floor(Number(earnAmount || 0) / 100) : 0;

  const selectedRedeemService = services.find((s) => s.id === redeemServiceId);
  const redeemAllowedForService = selectedRedeemService ? selectedRedeemService.points_redeemable === 1 : true;
  const userPts = Number(scannedUser?.points_balance || 0);
  const svcPrice = selectedRedeemService ? selectedRedeemService.price : 20000;
  const maxRedeemableForService =
    !redeemAllowedForService || svcPrice < 10000 || userPts <= 0
      ? 0
      : Math.min(userPts, Math.floor(Math.floor(svcPrice * 0.5) / 5));

  // Szűrt foglalások
  const filteredBookings = bookings.filter((b) =>
    bookingStatusFilter === 'all' ? true : b.status === bookingStatusFilter
  );

  // Szűrt vendéglista keresőhöz
  const filteredRecentGuests = recentGuests.filter((g) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      g.name.toLowerCase().includes(q) ||
      (g.phone || '').includes(q) ||
      (g.email || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="admin-page-wrapper">
      <div className="admin-container admin-wide">
        <div className="admin-nav-bar">
          <a href="/" className="back-link">
            <ArrowLeft size={16} />
            <span>Vissza a weboldalra</span>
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
            <p>Válaszd ki a neved és írd be a 4 jegyű PIN kódod. (Teszt PIN: Réka <code>2026</code>, Csilla <code>1111</code>, Vivi <code>2222</code>)</p>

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
                <span style={{ flex: 1 }}>{statusMessage.text}</span>
                <button onClick={() => setStatusMessage(null)} className="alert-dismiss-btn" aria-label="Bezárás"><X size={14} /></button>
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
                  <h2>{session.role === 'admin' ? 'Szalon Időpontok' : `Saját Időpontjaim (${session.name})`}</h2>
                  <div className="bk-filters-row">
                    <div className="status-filter-pills">
                      <button
                        type="button"
                        className={bookingStatusFilter === 'confirmed' ? 'active' : ''}
                        onClick={() => setBookingStatusFilter('confirmed')}
                      >
                        Aktív ({bookings.filter((b) => b.status === 'confirmed').length})
                      </button>
                      <button
                        type="button"
                        className={bookingStatusFilter === 'completed' ? 'active' : ''}
                        onClick={() => setBookingStatusFilter('completed')}
                      >
                        Teljesített
                      </button>
                      <button
                        type="button"
                        className={bookingStatusFilter === 'all' ? 'active' : ''}
                        onClick={() => setBookingStatusFilter('all')}
                      >
                        Összes
                      </button>
                    </div>
                    {session.role === 'admin' && (
                      <select value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)} className="compact-select">
                        <option value="">Minden szakember</option>
                        {allStaff.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {filteredBookings.length === 0 ? (
                  <div className="empty-state-box">
                    <p>Nincs megjeleníthető időpont ebben a nézetben.</p>
                    {session.role === 'admin' && bookings.length === 0 && (
                      <button onClick={() => handleDemoSeed('seed')} className="btn-sm-outline">
                        ✨ Minta foglalások betöltése kipróbáláshoz
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="admin-bookings-list">
                    {filteredBookings.map((b) => (
                      <div key={b.id} className={`admin-bk-card st-${b.status}`}>
                        <div className="bk-card-main">
                          <div className="bk-time-badge">{b.booking_date} • {b.start_time}–{b.end_time}</div>
                          <div className="bk-guest-title">
                            <strong>{b.guest_name}</strong> • <a href={`tel:${b.guest_phone}`} className="bk-phone-link">{b.guest_phone}</a>
                          </div>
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
                              <button onClick={() => handleBookingAction(b.id, 'complete', b.guest_name)} className="btn-sm-gold">
                                ✓ Teljesítve (+Pont)
                              </button>
                              <button onClick={() => handleBookingAction(b.id, 'cancel', b.guest_name)} className="btn-sm-red">
                                Lemondás
                              </button>
                            </>
                          ) : (
                            <span className="bk-status-pill">
                              {b.status === 'completed'
                                ? `✓ Teljesítve${b.points_awarded ? ` (+${b.points_awarded} pt)` : ''}`
                                : b.status === 'cancelled'
                                  ? 'Lemondva'
                                  : 'Nem jelent meg'}
                            </span>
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
                {scannedUser ? (
                  /* VENDÉG RÉSZLET NÉZET – EGYÉRTELMŰ VISSZA GOMBBAL */
                  <div className="scanned-user-panel" style={{ marginTop: 0, borderTop: 'none', paddingTop: 0 }}>
                    <div className="su-top-back-bar">
                      <button type="button" onClick={handleBackToGuestList} className="btn-back-guests" data-testid="loyalty-back-btn">
                        <ArrowLeft size={16} />
                        <span>Vissza a vendégekhez</span>
                      </button>
                    </div>

                    <div className="su-header">
                      <div>
                        <strong className="su-big-name">{scannedUser.name}</strong>
                        <div className="su-sub">{scannedUser.phone} • {scannedUser.email} • Szülinap: {scannedUser.birth_date || 'Nincs megadva'}</div>
                      </div>
                      <span className="tier-tag-admin"><Award size={14} /> {scannedUser.tier_label}</span>
                    </div>

                    <div className="su-stats-grid">
                      <div>
                        <span>Elérhető egyenleg</span>
                        <strong>{scannedUser.points_balance.toLocaleString('hu-HU')} pt</strong>
                        <small>= {(scannedUser.points_balance * 5).toLocaleString('hu-HU')} Ft kedvezmény (1 pt = 5 Ft)</small>
                      </div>
                      <div>
                        <span>Összesített gyűjtőpont</span>
                        <strong>{(scannedUser.lifetime_earned_points || 0).toLocaleString('hu-HU')} pt</strong>
                        <small>
                          {scannedUser.next_tier_label
                            ? `Még ${(scannedUser.remaining_to_next_points || 0).toLocaleString('hu-HU')} pt → ${scannedUser.next_tier_label}`
                            : 'Maximális Prémium VIP szint ✨'}
                        </small>
                      </div>
                    </div>

                    {/* 1. Pontjóváírás (100 Ft = 1 pt) */}
                    <div className="su-action-box">
                      <h4>1. Pont jóváírás (100 Ft = 1 pont)</h4>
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
                              {s.name} ({s.price.toLocaleString('hu-HU')} Ft)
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
                      <div className={`su-calc-hint ${earnIsEligible ? 'ok' : 'warn'}`}>
                        <Info size={14} />
                        {earnIsEligible
                          ? `Ehhez a kifizetéshez +${expectedEarnPoints.toLocaleString('hu-HU')} pont (= ${(expectedEarnPoints * 5).toLocaleString('hu-HU')} Ft kedvezmény) jár, 24 hónapig érvényes.`
                          : 'Dióda lézeres és esztétikai kezelések után a szabályzat szerint 0 pont jár.'}
                      </div>
                    </div>

                    {/* 2. Pontbeváltás FIFO-elvvel (min 10 000 Ft kezelés, max 50%) */}
                    <div className="su-action-box">
                      <h4>2. Pont beváltás (FIFO – min. 10 000 Ft-os kezelés, max. 50%)</h4>
                      <div className="su-row">
                        <select value={redeemServiceId} onChange={(e) => setRedeemServiceId(e.target.value)}>
                          {services.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.price.toLocaleString('hu-HU')} Ft)
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          placeholder="Beváltandó pt"
                          value={redeemAmount}
                          disabled={maxRedeemableForService === 0}
                          onChange={(e) => setRedeemAmount(e.target.value)}
                        />
                        {maxRedeemableForService > 0 && (
                          <button
                            type="button"
                            className="btn-sm-outline"
                            onClick={() => setRedeemAmount(String(maxRedeemableForService))}
                          >
                            Max ({maxRedeemableForService.toLocaleString('hu-HU')} pt)
                          </button>
                        )}
                        <button
                          onClick={handleRedeemPoints}
                          className="btn-sm-gold"
                          disabled={maxRedeemableForService === 0 || !redeemAmount}
                        >
                          <Gift size={14} /> Beváltás
                        </button>
                      </div>
                      <div className={`su-calc-hint ${maxRedeemableForService > 0 ? 'ok' : 'warn'}`}>
                        <Info size={14} />
                        {!redeemAllowedForService
                          ? 'Dióda lézeres vagy esztétikai kezelésre nem váltható be pont.'
                          : svcPrice < 10000
                            ? `Pontbeváltás csak legalább 10 000 Ft-os kezelésre lehetséges (ez a kezelés ${svcPrice.toLocaleString('hu-HU')} Ft).`
                            : userPts <= 0
                              ? 'Nincs felhasználható pontegyenleg.'
                              : `Erre a kezelésre legfeljebb ${maxRedeemableForService.toLocaleString('hu-HU')} pont (= ${(maxRedeemableForService * 5).toLocaleString('hu-HU')} Ft kedvezmény) váltható be (legrégebbi pontok fogynak el először).`}
                      </div>
                    </div>

                    {/* 3. Admin pontkorrekció indoklással */}
                    {session.role === 'admin' && (
                      <div className="su-action-box">
                        <h4>3. Kézi pontkorrekció indoklással</h4>
                        <div className="su-row">
                          <input
                            type="number"
                            placeholder="+/- pont"
                            value={adjustDelta}
                            onChange={(e) => setAdjustDelta(e.target.value)}
                          />
                          <input
                            type="text"
                            style={{ flex: 1, minWidth: 160 }}
                            placeholder="Kötelező indoklás (pl. Jóváírási hiba)"
                            value={adjustNote}
                            onChange={(e) => setAdjustNote(e.target.value)}
                          />
                          <button onClick={handleAdjustPoints} className="btn-sm-outline" disabled={!adjustDelta || !adjustNote.trim()}>
                            Korrekció rögzítése
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Aktív FIFO tételek */}
                    {userLots.length > 0 && (
                      <div className="su-history">
                        <h4>Aktív pontok lejárat szerint (FIFO)</h4>
                        {userLots.map((l) => (
                          <div key={l.id} className="su-hist-row">
                            <span>{l.source_type === 'BIRTHDAY' ? '🎂 Szülinapi pont' : l.service_name} (lejár: <strong>{l.expires_at}</strong>)</span>
                            <strong>{l.remaining_points} pt</strong>
                          </div>
                        ))}
                      </div>
                    )}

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
                        <KeyRound size={13} /> Vendég PIN kódjának megnézése
                      </button>
                      {clientPinView && <code>PIN: {clientPinView}</code>}
                    </div>

                    <div className="su-history">
                      <h4>Ponttörténet</h4>
                      {userHistory.length === 0 ? (
                        <p className="empty-text">Még nincs pontmozgás.</p>
                      ) : (
                        userHistory.map((h) => (
                          <div key={h.id} className="su-hist-row">
                            <span>
                              {h.created_at?.slice(0, 10)} • {h.service_name || h.note}{' '}
                              (<strong>{h.points_delta >= 0 ? `+${h.points_delta}` : h.points_delta} pt</strong>)
                            </span>
                            {h.action === 'EARN' && (
                              <button onClick={() => handleRevokeLog(h.id)} className="btn-xs-red">
                                <RotateCcw size={12} /> Sztornó
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  /* VENDÉGLISTA & KERESÉS NÉZET */
                  <>
                    <div className="panel-head-row">
                      <h2>Hűségkártya Pult – Vendég kiválasztása</h2>
                      <button className="btn-sm-gold" onClick={() => setShowAddGuest((p) => !p)}>
                        <UserPlus size={14} /> {showAddGuest ? 'Mégse' : 'Új vendég felvétele'}
                      </button>
                    </div>

                    {showAddGuest && (
                      <form onSubmit={handleCreateGuest} className="sub-form-box">
                        <h4>Új klubtag regisztrálása</h4>
                        <div className="ov-form-grid">
                          <input placeholder="Teljes név" value={newGuestName} onChange={(e) => setNewGuestName(e.target.value)} required />
                          <input placeholder="Telefonszám (pl. 06 30 ...)" value={newGuestPhone} onChange={(e) => setNewGuestPhone(e.target.value)} required />
                          <input type="email" placeholder="E-mail cím" value={newGuestEmail} onChange={(e) => setNewGuestEmail(e.target.value)} required />
                          <input type="date" title="Születési dátum" value={newGuestBirth} onChange={(e) => setNewGuestBirth(e.target.value)} required />
                          <input placeholder="4 jegyű PIN (pl. 1234)" value={newGuestPin} onChange={(e) => setNewGuestPin(e.target.value)} required />
                        </div>
                        <button type="submit" className="btn-sm-gold" style={{ alignSelf: 'flex-start' }}>Kártya létrehozása</button>
                      </form>
                    )}

                    <div className="search-scan-row">
                      <div className="search-input-wrap">
                        <input
                          type="text"
                          placeholder="Keress névre, telefonszámra vagy e-mailre..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') lookupGuest(searchQuery);
                          }}
                        />
                        {searchQuery && (
                          <button type="button" className="clear-search-btn" onClick={() => setSearchQuery('')} aria-label="Törlés">
                            <X size={14} />
                          </button>
                        )}
                      </div>
                      <button onClick={() => lookupGuest(searchQuery)} className="btn-sm-gold"><Search size={15} /> Keresés</button>
                      <button onClick={startScanner} className="btn-sm-outline"><Camera size={15} /> QR Beolvasás</button>
                    </div>

                    {scanning && <div id="qr-reader" style={{ width: '100%', marginTop: 10 }} />}

                    <div className="recent-guests-strip">
                      <div className="rg-label">Klubtagok ({filteredRecentGuests.length} fő) — kattints rá a kezeléshez:</div>
                      {filteredRecentGuests.length === 0 ? (
                        <p className="empty-text">Nincs találat.</p>
                      ) : (
                        <div className="rg-cards-grid">
                          {filteredRecentGuests.map((g) => (
                            <button key={g.id} type="button" className="rg-guest-card" onClick={() => lookupGuest(g.qr_token)}>
                              <div>
                                <strong>{g.name}</strong>
                                <div className="rg-sub">{g.phone}</div>
                              </div>
                              <div className="rg-right">
                                <span className="rg-pts">{g.points_balance.toLocaleString('hu-HU')} pt</span>
                                <span className="rg-tier">{g.tier_label}</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* 3. FÜL: SAJÁT BEOSZTÁS */}
            {activeTab === 'schedule' && (
              <div className="admin-card-panel">
                <div className="panel-head-row">
                  <h2>Heti Alap Munkarend</h2>
                  {session.role === 'admin' && (
                    <select value={editScheduleStaffId} onChange={(e) => setEditScheduleStaffId(e.target.value)} className="compact-select">
                      {allStaff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  )}
                </div>
                <p className="helper-note">Pipáld ki, melyik napokon dolgozol alapból, és állítsd be a munkaidő kezdetét és végét!</p>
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
                <button onClick={handleSaveSchedule} className="btn-sm-gold" style={{ marginTop: 14 }}>
                  Munkarend mentése
                </button>
              </div>
            )}

            {/* 4. FÜL: SZABADSÁGOK (PIROS), ÜNNEPNAPOK (ZÖLD), KIEMELT NAPOK (ARANY) */}
            {activeTab === 'overrides' && session.role === 'admin' && (
              <div className="admin-card-panel" data-testid="admin-overrides-panel">
                <h2>Szabadságok, Ünnepnapok & Kiemelt Napok</h2>
                <p className="helper-note">Itt tudsz piros szabadság-napokat, zöld ünnepnapokat, illetve vasárnapi Dióda lézer / szombati Esztétika napokat megnyitni.</p>
                <form onSubmit={handleAddOverride} className="sub-form-box">
                  <div className="ov-form-grid">
                    <input type="date" value={ovDate} onChange={(e) => setOvDate(e.target.value)} required />
                    <select value={ovType} onChange={(e) => setOvType(e.target.value as any)}>
                      <option value="vacation">🔴 Szabadság (Piros – Zárva)</option>
                      <option value="holiday">🟢 Ünnepnap (Zöld – Zárva)</option>
                      <option value="special_open_day">🟡 Kiemelt nap (Lézer / Esztétika)</option>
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
                  <button type="submit" className="btn-sm-gold" style={{ alignSelf: 'flex-start' }}>Hozzáadás a naptárhoz</button>
                </form>

                <div className="ov-list">
                  {overrides.map((o) => (
                    <div key={o.id} className={`ov-row ov-${o.type}`}>
                      <span>
                        <strong>{o.override_date}</strong> • {o.title}
                      </span>
                      <button onClick={() => handleDeleteOverride(o.id)} className="btn-xs-red" title="Törlés"><Trash2 size={14} /></button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 5. FÜL: CSAPAT & KEZELÉSEK */}
            {activeTab === 'catalog' && session.role === 'admin' && (
              <div className="admin-card-panel" data-testid="admin-catalog-panel">
                <div className="panel-head-row">
                  <h2>Csapat & Kezelések Beállítása</h2>
                  <button onClick={handleSetupDb} className="btn-sm-outline"><Database size={14} /> Adatbázis ellenőrzése</button>
                </div>

                <h3>Csapattagok ({allStaff.length} fő)</h3>
                <div className="ov-list" style={{ marginBottom: 12 }}>
                  {allStaff.map((s) => (
                    <div key={s.id} className="ov-row">
                      <span><strong>{s.name}</strong> — {s.title} ({s.role === 'admin' ? 'Főadmin' : 'Szakember'})</span>
                      <button
                        type="button"
                        className="btn-sm-outline"
                        onClick={() => {
                          setEditStaffId(s.id);
                          setNewStaffName(s.name);
                          setNewStaffTitle(s.title);
                          setNewStaffPin('');
                        }}
                      >
                        <Pencil size={13} /> Szerkesztés
                      </button>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSaveStaff} className="sub-form-box">
                  <h4>{editStaffId ? `✏️ ${newStaffName} adatainak szerkesztése` : '+ Új csapattag hozzáadása'}</h4>
                  <div className="ov-form-grid">
                    <input placeholder="Név" value={newStaffName} onChange={(e) => setNewStaffName(e.target.value)} required />
                    <input placeholder="Titulus (pl. Kozmetikus)" value={newStaffTitle} onChange={(e) => setNewStaffTitle(e.target.value)} />
                    <input placeholder={editStaffId ? 'Új PIN (üresen maradhat)' : 'Kezdő PIN (pl. 3333)'} value={newStaffPin} onChange={(e) => setNewStaffPin(e.target.value)} />
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="submit" className="btn-sm-gold">{editStaffId ? 'Módosítás mentése' : 'Csapattag felvétele'}</button>
                    {editStaffId && (
                      <button
                        type="button"
                        className="btn-sm-outline"
                        onClick={() => {
                          setEditStaffId(null);
                          setNewStaffName('');
                          setNewStaffTitle('');
                          setNewStaffPin('');
                        }}
                      >
                        Mégse
                      </button>
                    )}
                  </div>
                </form>

                <h3 style={{ marginTop: 22 }}>Kezelések & Árak ({services.length} db)</h3>
                <div className="ov-list" style={{ marginBottom: 12 }}>
                  {services.map((sv) => (
                    <div key={sv.id} className="ov-row">
                      <span>
                        <strong>{sv.name}</strong> • {sv.duration_min} perc • <strong>{sv.price.toLocaleString('hu-HU')} Ft</strong>
                        <div className="bk-meta-line">
                          {sv.points_eligible === 1 ? '+Pont jár' : 'Pontmentes'} •{' '}
                          {sv.schedule_mode === 'specific_dates' ? 'Csak kiemelt napon' : 'Általános munkarend'}
                          {sv.exclusive_group === 'ems_massage' ? ' • EMS/Masszázs ütközés' : ''}
                          {' '}• Végzi: {staffServices.filter((p) => p.service_id === sv.id).map((p) => allStaff.find((s) => s.id === p.staff_id)?.name || p.staff_id).join(', ')}
                        </div>
                      </span>
                      <button
                        type="button"
                        className="btn-sm-outline"
                        onClick={() => {
                          setEditSvcId(sv.id);
                          setNewSvcName(sv.name);
                          setNewSvcCat(sv.category);
                          setNewSvcDur(String(sv.duration_min));
                          setNewSvcPrice(String(sv.price));
                          setNewSvcEligible(sv.points_eligible === 1);
                          setNewSvcExcl(sv.exclusive_group || '');
                          setNewSvcSchedMode(sv.schedule_mode);
                          setNewSvcStaffIds(staffServices.filter((p) => p.service_id === sv.id).map((p) => p.staff_id));
                        }}
                      >
                        <Pencil size={13} /> Szerkesztés
                      </button>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleSaveService} className="sub-form-box">
                  <h4>{editSvcId ? `✏️ ${newSvcName} szerkesztése` : '+ Új kezelés felvétele'}</h4>
                  <div className="ov-form-grid">
                    <input placeholder="Kezelés neve" value={newSvcName} onChange={(e) => setNewSvcName(e.target.value)} required />
                    <select value={newSvcCat} onChange={(e) => setNewSvcCat(e.target.value)}>
                      <option value="kozmetika">Kozmetika</option>
                      <option value="arckezeles">Arckezelés</option>
                      <option value="szem">Szem & Szemöldök</option>
                      <option value="gyanta">Gyanta</option>
                      <option value="smink">Smink</option>
                      <option value="masszazs">Masszázs</option>
                      <option value="test_ems">EMS</option>
                      <option value="lezer">Dióda lézer</option>
                      <option value="esztetika">Esztétika</option>
                    </select>
                    <input type="number" placeholder="Időtartam (perc)" value={newSvcDur} onChange={(e) => setNewSvcDur(e.target.value)} required />
                    <input type="number" placeholder="Ár (Ft)" value={newSvcPrice} onChange={(e) => setNewSvcPrice(e.target.value)} required />
                    <select value={newSvcSchedMode} onChange={(e) => setNewSvcSchedMode(e.target.value as any)}>
                      <option value="regular">Normál heti munkarend</option>
                      <option value="specific_dates">Csak kiemelt napokon</option>
                    </select>
                    <select value={newSvcExcl} onChange={(e) => setNewSvcExcl(e.target.value)}>
                      <option value="">Ütközés: Nincs</option>
                      <option value="ems_massage">Ütközés: EMS / Masszázs kabin</option>
                    </select>
                  </div>
                  <div className="assign-staff-row">
                    <span>Ki végzi:</span>
                    {allStaff.map((st) => (
                      <label key={st.id} className="wk-day-chk" style={{ minWidth: 'auto' }}>
                        <input
                          type="checkbox"
                          checked={newSvcStaffIds.includes(st.id)}
                          onChange={(e) =>
                            setNewSvcStaffIds((prev) =>
                              e.target.checked ? [...prev, st.id] : prev.filter((id) => id !== st.id)
                            )
                          }
                        />
                        <span>{st.name}</span>
                      </label>
                    ))}
                  </div>
                  <label className="wk-day-chk">
                    <input type="checkbox" checked={newSvcEligible} onChange={(e) => setNewSvcEligible(e.target.checked)} />
                    <span>Hűségpont gyűjthető és beváltható erre a kezelésre</span>
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="submit" className="btn-sm-gold">{editSvcId ? 'Változások mentése' : 'Új kezelés mentése'}</button>
                    {editSvcId && (
                      <button
                        type="button"
                        className="btn-sm-outline"
                        onClick={() => {
                          setEditSvcId(null);
                          setNewSvcName('');
                        }}
                      >
                        Mégse
                      </button>
                    )}
                  </div>
                </form>
              </div>
            )}

            {/* 6. FÜL: E-MAIL AUDIT NAPLÓ & DEMO TESZT */}
            {activeTab === 'emails' && session.role === 'admin' && (
              <div className="admin-card-panel">
                <div className="panel-head-row">
                  <h2>Kiküldött E-mailek Naplója</h2>
                  <button onClick={handleTriggerCron} className="btn-sm-gold">
                    <Settings size={14} /> Automatikus emlékeztetők futtatása most
                  </button>
                </div>
                <div className="ov-list">
                  {emailLogs.length === 0 ? (
                    <p className="empty-text">Még nincs naplózott e-mail.</p>
                  ) : (
                    emailLogs.map((em) => (
                      <div key={em.id} className="ov-row">
                        <div>
                          <strong>{em.subject}</strong>
                          <div className="bk-meta-line">
                            {em.recipient_email} • {EMAIL_TYPE_LABELS[em.email_type] || em.email_type} •{' '}
                            <strong>{em.status === 'sent' ? 'Kiküldve' : 'Teszt naplóba mentve'}</strong> ({em.created_at?.slice(0, 10)})
                          </div>
                        </div>
                        {em.html_body && (
                          <button type="button" onClick={() => setPreviewEmail(em)} className="btn-sm-outline">
                            <Eye size={14} /> Levél megtekintése
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="demo-tools-footer">
                  <span>Fejlesztői / Kipróbálási eszközök:</span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={() => handleDemoSeed('seed')} className="btn-sm-outline">
                      ✨ Demo adatok újratöltése
                    </button>
                    <button onClick={() => handleDemoSeed('clear')} className="btn-sm-red">
                      <Trash2 size={13} /> Demo adatok törlése
                    </button>
                  </div>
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
              <button onClick={() => setPreviewEmail(null)} className="btn-sm-outline"><X size={15} /> Bezárás</button>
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
