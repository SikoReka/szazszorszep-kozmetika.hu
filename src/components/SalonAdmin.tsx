// src/components/SalonAdmin.tsx
// Borbás Webdesign - Egységes, Szalonbarát Multi-Role Admin, Foglalási Naptár & Hűségpult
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
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Check,
  Plus,
} from 'lucide-react';
import './SalonAdmin.css';
import { CATALOG_CATEGORIES, getCategoryLabel } from '../shared/catalog2027';

function renderGroupedServiceOptions(list: ServiceItem[], includeDuration = false) {
  const knownKeys = new Set(CATALOG_CATEGORIES.map((c) => c.key));
  const groups = CATALOG_CATEGORIES.map((cat) => ({
    key: cat.key,
    label: cat.label,
    items: list.filter((s) => s.category === cat.key),
  })).filter((g) => g.items.length > 0);

  const otherItems = list.filter((s) => !knownKeys.has(s.category));
  if (otherItems.length > 0) {
    groups.push({ key: 'other', label: 'Egyéb szolgáltatások', items: otherItems });
  }

  return groups.map((g) => (
    <optgroup key={g.key} label={g.label}>
      {g.items.map((sv) => (
        <option key={sv.id} value={sv.id}>
          {sv.name} ({includeDuration ? `${sv.duration_min} p • ` : ''}
          {sv.price > 0 ? `${sv.price.toLocaleString('hu-HU')} Ft` : 'Ingyenes'})
        </option>
      ))}
    </optgroup>
  ));
}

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

interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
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
  staff_booking_created: 'Szalon értesítő (Új foglalás)',
  staff_booking_cancelled: 'Szalon értesítő (Lemondás)',
};

export const SalonAdmin: React.FC<{ loyaltyBetaOnly?: boolean }> = ({ loyaltyBetaOnly = false }) => {
  const [staffOptions, setStaffOptions] = useState<StaffMember[]>([]);
  const [selectedLoginStaff, setSelectedLoginStaff] = useState('reka');
  const [pinInput, setPinInput] = useState('');
  const [session, setSession] = useState<{ staffId: string; name: string; role: 'admin' | 'staff' } | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Egységes 4 fő fül (rejtett bétában csak Hűségpult + Szalon & E-mailek látszanak)
  const [activeTab, setActiveTab] = useState<'bookings' | 'loyalty' | 'calendar' | 'salon'>(
    loyaltyBetaOnly ? 'loyalty' : 'bookings'
  );
  const [salonSubTab, setSalonSubTab] = useState<'services' | 'staff' | 'emails'>('services');

  // Modern lebegő Toast értesítések + gomb töltési állapot
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [showHelpModal, setShowHelpModal] = useState(false);

  // Alap adatok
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

  // Időpont lezárás + azonnali pontbeváltás Modal
  const [completeModalBk, setCompleteModalBk] = useState<any | null>(null);
  const [completeRedeemPts, setCompleteRedeemPts] = useState('');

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
  const [showAdjustBox, setShowAdjustBox] = useState(false);
  const [adjustMode, setAdjustMode] = useState<'add' | 'sub'>('sub');
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [clientPinView, setClientPinView] = useState<string | null>(null);

  // Új vendég Modal (opcionális szülinap, külön GDPR pipa - pontosan mint /kartya)
  const [showAddGuestModal, setShowAddGuestModal] = useState(false);
  const [newGuestName, setNewGuestName] = useState('');
  const [newGuestPhone, setNewGuestPhone] = useState('');
  const [newGuestEmail, setNewGuestEmail] = useState('');
  const [newGuestBirth, setNewGuestBirth] = useState('');
  const [newGuestPin, setNewGuestPin] = useState('1234');
  const [newGuestMarketing, setNewGuestMarketing] = useState(false);

  // Vendég adatok (e-mail, telefon, név, szülinap) szerkesztő modal
  const [showEditGuestModal, setShowEditGuestModal] = useState(false);
  const [editGuestName, setEditGuestName] = useState('');
  const [editGuestPhone, setEditGuestPhone] = useState('');
  const [editGuestEmail, setEditGuestEmail] = useState('');
  const [editGuestBirth, setEditGuestBirth] = useState('');
  const [editResendWelcome, setEditResendWelcome] = useState(false);

  // Naptár & Beosztás (egyesített fül)
  const [calStaffId, setCalStaffId] = useState('reka');
  const [scheduleDraft, setScheduleDraft] = useState<Array<{ day_of_week: number; start_time: string; end_time: string; active: boolean }>>([]);
  const [ovDate, setOvDate] = useState('');
  const [ovType, setOvType] = useState<'vacation' | 'holiday' | 'special_open_day'>('vacation');
  const [ovCategory, setOvCategory] = useState('lezer');
  const [ovStart, setOvStart] = useState('09:00');
  const [ovEnd, setOvEnd] = useState('16:00');
  const [ovTitle, setOvTitle] = useState('');

  // Csapattag Modal
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [editStaffId, setEditStaffId] = useState<string | null>(null);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffTitle, setNewStaffTitle] = useState('');
  const [newStaffPin, setNewStaffPin] = useState('');

  // Kezelés Modal
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [editSvcId, setEditSvcId] = useState<string | null>(null);
  const [newSvcName, setNewSvcName] = useState('');
  const [newSvcCat, setNewSvcCat] = useState('kozmetika');
  const [newSvcDur, setNewSvcDur] = useState('45');
  const [newSvcPrice, setNewSvcPrice] = useState('15000');
  const [newSvcEligible, setNewSvcEligible] = useState(true);
  const [newSvcExcl, setNewSvcExcl] = useState('');
  const [newSvcSchedMode, setNewSvcSchedMode] = useState<'regular' | 'specific_dates'>('regular');
  const [newSvcStaffIds, setNewSvcStaffIds] = useState<string[]>(['reka']);

  // Rendszer & Demo teszt (elrejtett/összecsukható fiók)
  const [showSystemDrawer, setShowSystemDrawer] = useState(false);

  // Kézi foglalás / Szünet modal + Foglalási értesítő beállítások
  const [showManualBkModal, setShowManualBkModal] = useState(false);
  const [manualBkKind, setManualBkKind] = useState<'booking' | 'block'>('booking');
  const [manualBkStaffId, setManualBkStaffId] = useState('reka');
  const [manualBkDate, setManualBkDate] = useState('');
  const [manualBkStart, setManualBkStart] = useState('10:00');
  const [manualBkEnd, setManualBkEnd] = useState('11:00');
  const [manualBkTitle, setManualBkTitle] = useState('Ebédszünet');
  const [manualBkSvcId, setManualBkSvcId] = useState('');
  const [manualBkGuestName, setManualBkGuestName] = useState('');
  const [manualBkGuestPhone, setManualBkGuestPhone] = useState('');
  const [manualBkGuestEmail, setManualBkGuestEmail] = useState('');
  const [staffNotifyEmails, setStaffNotifyEmails] = useState('');
  const [sameDayLeadMinutes, setSameDayLeadMinutes] = useState('120');
  const [svcCatFilter, setSvcCatFilter] = useState('');
  const [svcSearch, setSvcSearch] = useState('');

  const scannerRef = useRef<any>(null);
  const toastIdRef = useRef(1);

  const pushToast = (type: 'success' | 'error' | 'info', text: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  };

  const dismissToast = (id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const loadSessionAndStaff = async () => {
    try {
      const res = await fetch('/api/auth/staff');
      const data = await res.json();
      if (data.staffList) setStaffOptions(data.staffList);
      if (data.authenticated && data.session) {
        setSession(data.session);
        setCalStaffId(data.session.staffId);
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
        if (sData.bookingSettings) {
          setStaffNotifyEmails(sData.bookingSettings.staffNotifyEmails || '');
          setSameDayLeadMinutes(String(sData.bookingSettings.sameDayLeadMinutes ?? 120));
        }
        if (!manualBkSvcId && (sData.services || []).length > 0) {
          setManualBkSvcId(sData.services[0].id);
        }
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
      const found = weeklySchedules.find((w) => w.staff_id === calStaffId && w.day_of_week === idx);
      return {
        day_of_week: idx,
        start_time: found?.start_time || '09:00',
        end_time: found?.end_time || '17:00',
        active: Boolean(found && found.active === 1),
      };
    });
    setScheduleDraft(draft);
  }, [weeklySchedules, calStaffId]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setBusyKey('login');
    try {
      const res = await fetch('/api/auth/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId: selectedLoginStaff, pin: pinInput }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSession(data.staff);
        setCalStaffId(data.staff.staffId);
        setStaffFilter('');
        setPinInput('');
        pushToast('success', `Üdvözlünk, ${data.staff.name}!`);
      } else {
        setLoginError(data.error || 'Hibás PIN kód!');
      }
    } finally {
      setBusyKey(null);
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
    setActiveTab(loyaltyBetaOnly ? 'loyalty' : 'bookings');
  };

  const handleSetupDb = async () => {
    setBusyKey('setup');
    const res = await fetch('/api/admin/setup-db', { method: 'POST' });
    const data = await res.json();
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) loadAdminWorkspace();
  };

  const openManualBookingModal = () => {
    setManualBkStaffId(session?.role === 'admin' ? (staffFilter || session.staffId) : (session?.staffId || 'reka'));
    if (!manualBkDate) {
      const d = new Date();
      setManualBkDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }
    if (!manualBkSvcId && services.length > 0) setManualBkSvcId(services[0].id);
    setShowManualBkModal(true);
  };

  const handleSaveManualBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('manual_bk');
    const res = await fetch('/api/admin/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_manual',
        kind: manualBkKind,
        staffId: manualBkStaffId,
        bookingDate: manualBkDate,
        startTime: manualBkStart,
        endTime: manualBkKind === 'block' ? manualBkEnd : undefined,
        title: manualBkKind === 'block' ? manualBkTitle : undefined,
        serviceIds: manualBkKind === 'booking' && manualBkSvcId ? [manualBkSvcId] : undefined,
        guestName: manualBkGuestName,
        guestPhone: manualBkGuestPhone,
        guestEmail: manualBkGuestEmail,
      }),
    });
    const data = await res.json();
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) {
      setShowManualBkModal(false);
      setManualBkGuestName('');
      setManualBkGuestPhone('');
      setManualBkGuestEmail('');
      loadAdminWorkspace();
    }
  };

  const handleSaveBookingSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('bk_settings');
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_booking_settings',
        staffNotifyEmails,
        sameDayLeadMinutes: Number(sameDayLeadMinutes || 120),
      }),
    });
    const data = await res.json();
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) loadAdminWorkspace();
  };

  const openCompleteBookingModal = (bk: any) => {
    setCompleteModalBk(bk);
    setCompleteRedeemPts('');
  };

  const handleConfirmCompleteBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeModalBk) return;
    setBusyKey('complete_bk');
    const res = await fetch('/api/admin/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingId: completeModalBk.id,
        action: 'complete',
        redeemPoints: Number(completeRedeemPts || 0),
      }),
    });
    const data = await res.json();
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) {
      setCompleteModalBk(null);
      setCompleteRedeemPts('');
      loadAdminWorkspace();
    }
  };

  const handleCancelBooking = async (bookingId: string, guestName: string) => {
    if (!window.confirm(`Biztosan lemondod ${guestName} időpontját?`)) return;
    setBusyKey(`cancel_${bookingId}`);
    const res = await fetch('/api/admin/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId, action: 'cancel' }),
    });
    const data = await res.json();
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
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
          pushToast('info', 'Kamera nem indítható – válaszd ki a vendéget a lenti listából!');
        });
      }
    }, 100);
  };

  const lookupGuest = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setClientPinView(null);
    setShowAdjustBox(false);

    // Ha pont 1 vendég maradt a szűrt listában, nyissuk meg őt azonnal 404 nélkül!
    const qLower = trimmed.toLowerCase();
    const localMatches = recentGuests.filter(
      (g) =>
        g.name.toLowerCase().includes(qLower) ||
        (g.phone || '').includes(trimmed) ||
        (g.email || '').toLowerCase().includes(qLower) ||
        g.qr_token === trimmed
    );

    const targetQuery = localMatches.length === 1 ? localMatches[0].qr_token : trimmed;
    const res = await fetch(`/api/admin/points?q=${encodeURIComponent(targetQuery)}`);
    const data = await res.json();

    if (res.ok && data.success) {
      setScannedUser(data.user);
      setUserLots(data.lots || []);
      setUserHistory(data.history || []);
    } else if (localMatches.length > 0) {
      // Soha ne ijesztgessünk piros hibával, ha a kártyalista közben talált vendégeket!
      pushToast('info', `${localMatches.length} vendég látható alul – kattints rá a megnyitáshoz.`);
    } else {
      setScannedUser(null);
      pushToast('error', data.error || 'Nem található ilyen vendég.');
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
    setShowAdjustBox(false);
  };

  const handleEarnPoints = async () => {
    if (!scannedUser) return;
    setBusyKey('earn');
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
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) {
      lookupGuest(scannedUser.qr_token);
      loadAdminWorkspace();
    }
  };

  const handleRedeemPoints = async () => {
    if (!scannedUser) return;
    setBusyKey('redeem');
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
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) {
      setRedeemAmount('');
      lookupGuest(scannedUser.qr_token);
      loadAdminWorkspace();
    }
  };

  const handleAdjustPoints = async () => {
    if (!scannedUser) return;
    const rawNum = Math.round(Number(adjustDelta || 0));
    const signedDelta = rawNum < 0 ? rawNum : adjustMode === 'sub' ? -Math.abs(rawNum) : Math.abs(rawNum);
    if (!signedDelta) return;
    setBusyKey('adjust');
    const res = await fetch('/api/admin/points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'adjust',
        userId: scannedUser.id,
        delta: signedDelta,
        note: adjustNote,
      }),
    });
    const data = await res.json();
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) {
      setAdjustDelta('');
      setAdjustNote('');
      setShowAdjustBox(false);
      lookupGuest(scannedUser.qr_token);
      loadAdminWorkspace();
    }
  };

  const handleRevokeLog = async (logId: number) => {
    if (!scannedUser || !window.confirm('Biztosan sztornózod (visszavonod) ezt a pontjóváírást?')) return;
    setBusyKey(`revoke_${logId}`);
    const res = await fetch('/api/admin/points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'revoke', logId }),
    });
    const data = await res.json();
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) {
      lookupGuest(scannedUser.qr_token);
      loadAdminWorkspace();
    }
  };

  const handleCreateGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('create_guest');
    const res = await fetch('/api/auth/client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'register',
        name: newGuestName,
        phone: newGuestPhone,
        email: newGuestEmail,
        birthDate: newGuestBirth || undefined,
        pin: newGuestPin,
        termsAccepted: true,
        marketingOptIn: newGuestMarketing,
      }),
    });
    const data = await res.json();
    setBusyKey(null);
    if (res.ok && data.success) {
      pushToast('success', `${newGuestName} hűségkártyája elkészült!`);
      setShowAddGuestModal(false);
      setNewGuestName('');
      setNewGuestPhone('');
      setNewGuestEmail('');
      setNewGuestBirth('');
      setNewGuestMarketing(false);
      lookupGuest(data.user.qr_token);
      loadAdminWorkspace();
    } else {
      pushToast('error', data.error || 'Nem sikerült létrehozni a kártyát.');
    }
  };

  const openEditGuestModal = () => {
    if (!scannedUser) return;
    setEditGuestName(scannedUser.name || '');
    setEditGuestPhone(scannedUser.phone || '');
    setEditGuestEmail(scannedUser.email || '');
    setEditGuestBirth(scannedUser.birth_date || '');
    setEditResendWelcome(false);
    setShowEditGuestModal(true);
  };

  const handleUpdateGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scannedUser) return;
    setBusyKey('update_guest');
    const res = await fetch('/api/admin/points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_client',
        userId: scannedUser.id,
        name: editGuestName,
        phone: editGuestPhone,
        email: editGuestEmail,
        birthDate: editGuestBirth || null,
        resendWelcome: editResendWelcome,
      }),
    });
    const data = await res.json();
    setBusyKey(null);
    if (res.ok && data.success) {
      pushToast('success', data.message || 'Vendég adatai frissítve!');
      setShowEditGuestModal(false);
      lookupGuest(data.user?.qr_token || scannedUser.qr_token);
      loadAdminWorkspace();
    } else {
      pushToast('error', data.error || 'Nem sikerült menteni az adatokat.');
    }
  };

  const handleSaveSchedule = async () => {
    setBusyKey('schedule');
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_weekly_schedule',
        staffId: calStaffId,
        days: scheduleDraft,
      }),
    });
    const data = await res.json();
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) loadAdminWorkspace();
  };

  const handleAddOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('override');
    const res = await fetch('/api/admin/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_override',
        overrideDate: ovDate,
        type: ovType,
        staffId: ovType === 'holiday' ? null : calStaffId,
        serviceCategory: ovType === 'special_open_day' ? ovCategory : null,
        startTime: ovStart,
        endTime: ovEnd,
        title: ovTitle || (ovType === 'vacation' ? 'Szabadság' : ovType === 'holiday' ? 'Ünnepnap' : 'Kiemelt kezelési nap'),
      }),
    });
    const data = await res.json();
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) {
      setOvTitle('');
      setOvDate('');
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
    if (res.ok) {
      pushToast('success', 'Naptár bejegyzés törölve.');
      loadAdminWorkspace();
    }
  };

  const openStaffModal = (st?: StaffMember) => {
    if (st) {
      setEditStaffId(st.id);
      setNewStaffName(st.name);
      setNewStaffTitle(st.title);
      setNewStaffPin('');
    } else {
      setEditStaffId(null);
      setNewStaffName('');
      setNewStaffTitle('');
      setNewStaffPin('');
    }
    setShowStaffModal(true);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('save_staff');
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
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) {
      setShowStaffModal(false);
      setEditStaffId(null);
      loadAdminWorkspace();
      loadSessionAndStaff();
    }
  };

  const openServiceModal = (sv?: ServiceItem) => {
    if (sv) {
      setEditSvcId(sv.id);
      setNewSvcName(sv.name);
      setNewSvcCat(sv.category);
      setNewSvcDur(String(sv.duration_min));
      setNewSvcPrice(String(sv.price));
      setNewSvcEligible(sv.points_eligible === 1);
      setNewSvcExcl(sv.exclusive_group || '');
      setNewSvcSchedMode(sv.schedule_mode);
      setNewSvcStaffIds(staffServices.filter((p) => p.service_id === sv.id).map((p) => p.staff_id));
    } else {
      setEditSvcId(null);
      setNewSvcName('');
      setNewSvcCat('kozmetika');
      setNewSvcDur('45');
      setNewSvcPrice('15000');
      setNewSvcEligible(true);
      setNewSvcExcl('');
      setNewSvcSchedMode('regular');
      setNewSvcStaffIds(['reka']);
    }
    setShowServiceModal(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('save_svc');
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
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) {
      setShowServiceModal(false);
      setEditSvcId(null);
      loadAdminWorkspace();
    }
  };

  const handleTriggerCron = async () => {
    setBusyKey('cron');
    const res = await fetch('/api/cron/run', { method: 'POST' });
    const data = await res.json();
    setBusyKey(null);
    if (res.ok && data.summary) {
      pushToast(
        'success',
        `Emlékeztetők lefutottak: ${data.summary.birthdaysCredited} szülinap, ${data.summary.bookingRemindersSent} emlékeztető.`
      );
      loadAdminWorkspace();
    } else {
      pushToast('error', data.error || 'Nem sikerült futtatni.');
    }
  };

  const handleDemoSeed = async (action: 'seed' | 'clear') => {
    if (action === 'clear' && !window.confirm('Biztosan törlöd az összes demo mintaadatot?')) return;
    setBusyKey('demo');
    const res = await fetch('/api/admin/demo-seed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setBusyKey(null);
    pushToast(res.ok ? 'success' : 'error', data.message || data.error);
    if (res.ok) {
      setScannedUser(null);
      loadAdminWorkspace();
    }
  };

  // Segédszámítások a Hűségpulthoz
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

  // Foglalás lezáró modal számításai
  const cmRedeemable = Number(completeModalBk?.redeemable_total || 0);
  const cmEligible = Number(completeModalBk?.eligible_total || 0);
  const cmGuestPts = Number(completeModalBk?.guest_points_balance || 0);
  const cmMaxRedeem =
    !completeModalBk?.guest_user_id || cmRedeemable < 10000 || cmGuestPts <= 0
      ? 0
      : Math.min(cmGuestPts, Math.floor(Math.floor(cmRedeemable * 0.5) / 5));
  const cmChosenPts = Math.min(cmMaxRedeem, Math.max(0, Math.round(Number(completeRedeemPts || 0))));
  const cmDiscountHuf = cmChosenPts * 5;
  const cmTotalPrice = Number(completeModalBk?.total_price || 0);
  const cmCashDue = Math.max(0, cmTotalPrice - cmDiscountHuf);
  const cmEarnedPts = cmEligible > 0 ? Math.floor(Math.max(0, cmEligible - cmDiscountHuf) / 100) : 0;

  const filteredBookings = bookings.filter((b) =>
    bookingStatusFilter === 'all' ? true : b.status === bookingStatusFilter
  );

  const filteredRecentGuests = recentGuests.filter((g) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      g.name.toLowerCase().includes(q) ||
      (g.phone || '').includes(searchQuery.trim()) ||
      (g.email || '').toLowerCase().includes(q)
    );
  });

  const activeCalStaffName = allStaff.find((s) => s.id === calStaffId)?.name || 'Szakember';
  const visibleOverrides = overrides.filter((o) => !o.staff_id || o.staff_id === calStaffId);

  return (
    <div className="admin-page-wrapper">
      <div className="admin-container admin-wide">
        {/* Felső sáv */}
        <div className="admin-nav-bar">
          <a href="/" className="back-link">
            <ArrowLeft size={16} />
            <span>Vissza a weboldalra</span>
          </a>
          <div className="nav-right-actions">
            {session && (
              <button type="button" onClick={() => setShowHelpModal(true)} className="help-pill-btn">
                <HelpCircle size={15} />
                <span>Gyors súgó</span>
              </button>
            )}
            {session && (
              <div className="admin-user-pill">
                <span>{session.name} ({session.role === 'admin' ? 'Főadmin' : 'Szakember'})</span>
                <button onClick={handleLogout} className="admin-logout-btn">Kilépés</button>
              </div>
            )}
          </div>
        </div>

        {!session ? (
          <div className="pin-card">
            <div className="pin-icon-badge"><KeyRound size={26} /></div>
            <h1>Szalon Admin & Szakember Belépés</h1>
            <p>
              {loyaltyBetaOnly
                ? 'Válaszd ki a neved és írd be a 4 jegyű PIN kódod.'
                : <>Válaszd ki a neved és írd be a 4 jegyű PIN kódod. (Teszt PIN: Réka <code>2026</code>, Csilla <code>1111</code>, Vivi <code>2222</code>)</>}
            </p>

            {loginError && <div className="status-alert error">{loginError}</div>}

            <form onSubmit={handleLogin} className="pin-form">
              <div className="field-group" style={{ width: '100%', textAlign: 'left' }}>
                <label>Ki lép be?</label>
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
              </div>
              <div className="field-group" style={{ width: '100%', textAlign: 'left' }}>
                <label>4 jegyű PIN kód</label>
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
              </div>
              <button type="submit" data-testid="staff-login-submit" className="pin-submit-btn" disabled={busyKey === 'login'}>
                {busyKey === 'login' ? 'Belépés...' : 'Belépés a Szalonba'}
              </button>
            </form>
          </div>
        ) : (
          <div className="admin-dashboard">
            {/* Egységes fülek */}
            <div className="admin-tabs-bar">
              {!loyaltyBetaOnly && (
                <button className={activeTab === 'bookings' ? 'active' : ''} onClick={() => setActiveTab('bookings')}>
                  <Calendar size={15} /> Időpontok
                </button>
              )}
              <button className={activeTab === 'loyalty' ? 'active' : ''} onClick={() => setActiveTab('loyalty')}>
                <Sparkles size={15} /> Hűségpult
              </button>
              {!loyaltyBetaOnly && (
                <button className={activeTab === 'calendar' ? 'active' : ''} onClick={() => setActiveTab('calendar')}>
                  <Clock size={15} /> Naptár & Beosztás
                </button>
              )}
              {session.role === 'admin' && (
                <button className={activeTab === 'salon' ? 'active' : ''} onClick={() => setActiveTab('salon')}>
                  <Users size={15} /> {loyaltyBetaOnly ? 'Szalon & E-mailek' : 'Szalon & Üzenetek'}
                </button>
              )}
            </div>

            {/* ==================== 1. FÜL: IDŐPONTOK ==================== */}
            {activeTab === 'bookings' && (
              <div className="admin-card-panel" data-testid="admin-bookings-panel">
                <div className="panel-head-row">
                  <h2>{session.role === 'admin' ? 'Szalon Időpontok' : `Saját Időpontjaim (${session.name})`}</h2>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn-sm-gold"
                      onClick={openManualBookingModal}
                      data-testid="manual-booking-open-btn"
                    >
                      <Plus size={14} /> Új foglalás / Szünet
                    </button>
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
                      Teljesített ({bookings.filter((b) => b.status === 'completed').length})
                    </button>
                    <button
                      type="button"
                      className={bookingStatusFilter === 'all' ? 'active' : ''}
                      onClick={() => setBookingStatusFilter('all')}
                    >
                      Összes
                    </button>
                    </div>
                  </div>
                </div>

                {/* Egységes Szakember chipek */}
                {session.role === 'admin' && allStaff.length > 0 && (
                  <div className="chip-bar-row">
                    <span className="chip-bar-label">Szakember:</span>
                    <button
                      type="button"
                      className={`staff-chip ${staffFilter === '' ? 'active' : ''}`}
                      onClick={() => setStaffFilter('')}
                    >
                      Mindenki
                    </button>
                    {allStaff.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`staff-chip ${staffFilter === st.id ? 'active' : ''}`}
                        onClick={() => setStaffFilter(st.id)}
                      >
                        {st.name}
                      </button>
                    ))}
                  </div>
                )}

                {filteredBookings.length === 0 ? (
                  <div className="empty-state-box">
                    <p>Nincs megjeleníthető időpont ebben a szűrésben.</p>
                    {session.role === 'admin' && bookings.length === 0 && (
                      <button onClick={() => handleDemoSeed('seed')} className="btn-sm-outline" disabled={busyKey === 'demo'}>
                        ✨ Mintaadatok betöltése kipróbáláshoz
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="admin-bookings-list">
                    {filteredBookings.map((b) => {
                      const isBlock = String(b.notes || '').startsWith('ADMIN_BLOCK');
                      return (
                      <div key={b.id} className={`admin-bk-card st-${b.status}`}>
                        <div className="bk-card-main">
                          <div className="bk-time-row">
                            <span className="bk-time-badge">{b.booking_date} • {b.start_time}–{b.end_time}</span>
                            {isBlock && <span className="bk-pts-pill">Szünet / Lezárva</span>}
                            {!isBlock && b.guest_user_id && b.guest_points_balance > 0 && (
                              <span className="bk-pts-pill">
                                <Sparkles size={11} /> {b.guest_points_balance.toLocaleString('hu-HU')} pt
                              </span>
                            )}
                          </div>
                          <div className="bk-guest-title">
                            <strong>{b.guest_name}</strong>
                            {!isBlock && b.guest_phone && b.guest_phone !== '-' && (
                              <> • <a href={`tel:${b.guest_phone}`} className="bk-phone-link">{b.guest_phone}</a></>
                            )}
                          </div>
                          <div className="bk-meta-line">
                            <span>Szakember: <strong>{b.staff_name}</strong></span>
                            {!isBlock && <> • <span>{Number(b.total_price).toLocaleString('hu-HU')} Ft</span></>}
                          </div>
                          {!isBlock && (
                            <div className="bk-items-line">
                              {(b.items || []).map((i: any) => i.service_name).join(', ')}
                            </div>
                          )}
                        </div>
                        <div className="bk-card-actions">
                          {b.status === 'confirmed' ? (
                            <>
                              {!isBlock && (
                                <button onClick={() => openCompleteBookingModal(b)} className="btn-sm-gold">
                                  ✓ Kezelés kész
                                </button>
                              )}
                              <button
                                onClick={() => handleCancelBooking(b.id, b.guest_name)}
                                className="btn-sm-red"
                                disabled={busyKey === `cancel_${b.id}`}
                              >
                                {isBlock ? 'Feloldás' : 'Lemondás'}
                              </button>
                            </>
                          ) : (
                            <span className="bk-status-pill">
                              {b.status === 'completed'
                                ? `✓ Teljesítve${b.points_awarded ? ` (+${b.points_awarded} pt)` : ''}${b.points_redeemed ? ` • -${b.points_redeemed} pt` : ''}`
                                : b.status === 'cancelled'
                                  ? 'Lemondva'
                                  : 'Nem jelent meg'}
                            </span>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==================== 2. FÜL: HŰSÉGPULT ==================== */}
            {activeTab === 'loyalty' && (
              <div className="admin-card-panel">
                {scannedUser ? (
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

                    {/* 1. Pontjóváírás */}
                    <div className="su-action-box">
                      <h4>1. Pont jóváírás (100 Ft = 1 pont)</h4>
                      <div className="su-labeled-grid">
                        <div className="field-group">
                          <label>Kezelés kiválasztása</label>
                          <select
                            value={earnServiceId}
                            onChange={(e) => {
                              setEarnServiceId(e.target.value);
                              const f = services.find((x) => x.id === e.target.value);
                              if (f) setEarnAmount(String(f.price));
                            }}
                          >
                            {renderGroupedServiceOptions(services)}
                          </select>
                        </div>
                        <div className="field-group">
                          <label>Ténylegesen fizetett összeg (Ft)</label>
                          <input
                            type="number"
                            value={earnAmount}
                            onChange={(e) => setEarnAmount(e.target.value)}
                          />
                        </div>
                        <div className="field-action-end">
                          <button onClick={handleEarnPoints} className="btn-sm-gold" disabled={busyKey === 'earn'}>
                            {busyKey === 'earn' ? 'Mentés...' : 'Pont jóváírása'}
                          </button>
                        </div>
                      </div>
                      <div className={`su-calc-hint ${earnIsEligible ? 'ok' : 'warn'}`}>
                        <Info size={14} />
                        {earnIsEligible
                          ? `+${expectedEarnPoints.toLocaleString('hu-HU')} pont (= ${(expectedEarnPoints * 5).toLocaleString('hu-HU')} Ft kedvezmény) jár, 24 hónapig érvényes.`
                          : 'Dióda lézeres és esztétikai kezelések után a szabályzat szerint 0 pont jár.'}
                      </div>
                    </div>

                    {/* 2. Pontbeváltás FIFO */}
                    <div className="su-action-box">
                      <h4>2. Pont beváltás (min. 10 000 Ft-os kezelés, max. 50%)</h4>
                      <div className="su-labeled-grid">
                        <div className="field-group">
                          <label>Melyik kezelésre váltja be?</label>
                          <select value={redeemServiceId} onChange={(e) => setRedeemServiceId(e.target.value)}>
                            {renderGroupedServiceOptions(services)}
                          </select>
                        </div>
                        <div className="field-group">
                          <label>Beváltandó pont (1 pt = 5 Ft)</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input
                              type="number"
                              placeholder="pl. 500"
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
                                Max ({maxRedeemableForService})
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="field-action-end">
                          <button
                            onClick={handleRedeemPoints}
                            className="btn-sm-gold"
                            disabled={maxRedeemableForService === 0 || !redeemAmount || busyKey === 'redeem'}
                          >
                            <Gift size={14} /> {busyKey === 'redeem' ? 'Mentés...' : 'Beváltás'}
                          </button>
                        </div>
                      </div>
                      <div className={`su-calc-hint ${maxRedeemableForService > 0 ? 'ok' : 'warn'}`}>
                        <Info size={14} />
                        {!redeemAllowedForService
                          ? 'Dióda lézeres vagy esztétikai kezelésre nem váltható be pont.'
                          : svcPrice < 10000
                            ? `Pontbeváltás csak legalább 10 000 Ft-os kezelésre lehetséges (ez ${svcPrice.toLocaleString('hu-HU')} Ft).`
                            : userPts <= 0
                              ? 'Nincs felhasználható pontegyenleg.'
                              : `Max. ${maxRedeemableForService.toLocaleString('hu-HU')} pt (= ${(maxRedeemableForService * 5).toLocaleString('hu-HU')} Ft) váltható be — a legrégebbi pontok fogynak el először.`}
                      </div>
                    </div>

                    {/* Aktív FIFO tételek */}
                    {userLots.length > 0 && (
                      <div className="su-history">
                        <h4>Aktív pontok lejárati sorrendben</h4>
                        {userLots.map((l) => (
                          <div key={l.id} className="su-hist-row">
                            <span>{l.source_type === 'BIRTHDAY' ? '🎂 Szülinapi pont' : l.service_name} (lejár: <strong>{l.expires_at}</strong>)</span>
                            <strong>{l.remaining_points} pt</strong>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Összecsukható Admin pontkorrekció + PIN megnézése */}
                    <div className="su-extras-row">
                      {session.role === 'admin' && (
                        <button type="button" className="btn-sm-outline" onClick={() => setShowAdjustBox((v) => !v)}>
                          {showAdjustBox ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          Kézi pontkorrekció (Főadmin)
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-sm-outline"
                        onClick={openEditGuestModal}
                        data-testid="edit-client-btn"
                      >
                        <Pencil size={13} /> Adatok szerkesztése
                      </button>
                      <button
                        type="button"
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
                        <KeyRound size={13} /> Vendég PIN megnézése
                      </button>
                      {clientPinView && <code className="pin-reveal-badge">PIN: {clientPinView}</code>}
                    </div>

                    {session.role === 'admin' && showAdjustBox && (() => {
                      const rawAdj = Math.round(Number(adjustDelta || 0));
                      const signedAdj = rawAdj < 0 ? rawAdj : adjustMode === 'sub' ? -Math.abs(rawAdj) : Math.abs(rawAdj);
                      const overDeduct = signedAdj < 0 && Math.abs(signedAdj) > userPts;
                      const previewBal = userPts + signedAdj;
                      return (
                      <div className="su-action-box">
                        <h4>Kézi pontkorrekció kötelező indoklással</h4>
                        <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className={adjustMode === 'sub' ? 'btn-sm-gold' : 'btn-sm-outline'}
                            onClick={() => setAdjustMode('sub')}
                          >
                            − Pont levonás (törlés)
                          </button>
                          <button
                            type="button"
                            className={adjustMode === 'add' ? 'btn-sm-gold' : 'btn-sm-outline'}
                            onClick={() => setAdjustMode('add')}
                          >
                            + Pont hozzáadás
                          </button>
                        </div>
                        <div className="su-labeled-grid">
                          <div className="field-group">
                            <label>{adjustMode === 'sub' ? 'Levonandó pont (pt)' : 'Hozzáadandó pont (pt)'}</label>
                            <input
                              type="number"
                              min={1}
                              placeholder="pl. 100"
                              value={adjustDelta}
                              onChange={(e) => setAdjustDelta(e.target.value)}
                            />
                          </div>
                          <div className="field-group">
                            <label>Kötelező indoklás</label>
                            <input
                              type="text"
                              placeholder={adjustMode === 'sub' ? 'pl. Téves jóváírás javítása' : 'pl. Elmaradt jóváírás pótlása'}
                              value={adjustNote}
                              onChange={(e) => setAdjustNote(e.target.value)}
                            />
                          </div>
                          <div className="field-action-end">
                            <button
                              onClick={handleAdjustPoints}
                              className="btn-sm-gold"
                              disabled={!signedAdj || overDeduct || !adjustNote.trim() || busyKey === 'adjust'}
                            >
                              {adjustMode === 'sub' ? 'Pont levonása' : 'Pont hozzáadása'}
                            </button>
                          </div>
                        </div>
                        {rawAdj !== 0 && (
                          <div className={`su-calc-hint ${overDeduct ? 'warn' : 'ok'}`}>
                            <Info size={14} />
                            {overDeduct
                              ? `Nem vonhatsz le többet, mint a meglévő elérhető egyenleg (${userPts.toLocaleString('hu-HU')} pt).`
                              : `Korrekció után: ${userPts.toLocaleString('hu-HU')} pt → ${previewBal.toLocaleString('hu-HU')} pt`}
                          </div>
                        )}
                      </div>
                      );
                    })()}

                    <div className="su-history">
                      <h4>Ponttörténet</h4>
                      {userHistory.length === 0 ? (
                        <p className="empty-text">Még nincs pontmozgás.</p>
                      ) : (
                        userHistory.map((h) => {
                          const alreadyRevoked =
                            Boolean(h.is_revoked) ||
                            userHistory.some((x) => x.action === 'REVOKE' && String(x.note || '').includes(`#${h.id} `));
                          return (
                          <div key={h.id} className="su-hist-row">
                            <span>
                              {h.created_at?.slice(0, 10)} • {h.service_name || h.note}{' '}
                              (<strong>{h.points_delta >= 0 ? `+${h.points_delta}` : h.points_delta} pt</strong> • egyenleg: {h.new_points} pt)
                            </span>
                            {h.action === 'EARN' && (
                              alreadyRevoked ? (
                                <span style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: 600 }}>Sztornózva</span>
                              ) : (
                                <button
                                  onClick={() => handleRevokeLog(h.id)}
                                  className="btn-xs-red"
                                  disabled={busyKey === `revoke_${h.id}`}
                                >
                                  <RotateCcw size={12} /> {busyKey === `revoke_${h.id}` ? '...' : 'Sztornó'}
                                </button>
                              )
                            )}
                          </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="panel-head-row">
                      <h2>Hűségkártya Pult – Vendég kiválasztása</h2>
                      <button className="btn-sm-gold" onClick={() => setShowAddGuestModal(true)}>
                        <UserPlus size={14} /> Új vendég felvétele
                      </button>
                    </div>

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
                      <button onClick={() => lookupGuest(searchQuery)} className="btn-sm-gold"><Search size={15} /> Megnyitás / Keresés</button>
                      <button onClick={startScanner} className="btn-sm-outline"><Camera size={15} /> QR Beolvasás</button>
                    </div>

                    {scanning && <div id="qr-reader" style={{ width: '100%', marginTop: 10 }} />}

                    <div className="recent-guests-strip">
                      <div className="rg-label">
                        Klubtagok ({filteredRecentGuests.length} fő · Összes aktív pont:{' '}
                        {recentGuests.reduce((s, g) => s + Number(g.points_balance || 0), 0).toLocaleString('hu-HU')} pt) — kattints rá a kezeléshez:
                      </div>
                      {filteredRecentGuests.length === 0 ? (
                        <p className="empty-text">Nincs a keresésnek megfelelő vendég.</p>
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

            {/* ==================== 3. FÜL: NAPTÁR & BEOSZTÁS (ÖSSZEVONVA) ==================== */}
            {activeTab === 'calendar' && (
              <div className="admin-card-panel" data-testid="admin-overrides-panel">
                <div className="panel-head-row">
                  <h2>Naptár & Beosztás</h2>
                </div>

                {/* Egységes Szakember chipek – ugyanaz mindenhol */}
                {session.role === 'admin' && allStaff.length > 0 && (
                  <div className="chip-bar-row">
                    <span className="chip-bar-label">Kire vonatkozzon?</span>
                    {allStaff.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`staff-chip ${calStaffId === st.id ? 'active' : ''}`}
                        onClick={() => setCalStaffId(st.id)}
                      >
                        {calStaffId === st.id && <Check size={13} />}
                        {st.name}
                      </button>
                    ))}
                  </div>
                )}

                {/* Heti munkarend */}
                <div className="cal-sub-card">
                  <div className="cal-sub-head">
                    <h3>Heti alap munkarend – {activeCalStaffName}</h3>
                    <button onClick={handleSaveSchedule} className="btn-sm-gold" disabled={busyKey === 'schedule'}>
                      {busyKey === 'schedule' ? 'Mentés...' : 'Munkarend mentése'}
                    </button>
                  </div>
                  <p className="helper-note">Pipáld ki, mely napokon dolgozol alapból, és add meg a kezdést/befejezést.</p>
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
                </div>

                {/* Szabadság / Ünnep / Kiemelt nap (Adminnak) */}
                {session.role === 'admin' && (
                  <div className="cal-sub-card" style={{ marginTop: 18 }}>
                    <h3>Szabadság, Ünnepnap & Kiemelt Nap felvétele</h3>
                    <p className="helper-note">
                      Szabadság és Kiemelt nap a fenn kiválasztott szakemberhez (<strong>{activeCalStaffName}</strong>) kerül. Az Ünnepnap az egész szalont lezárja.
                    </p>

                    {/* Egységes típusválasztó chipek */}
                    <div className="chip-bar-row" style={{ marginBottom: 12 }}>
                      <button
                        type="button"
                        className={`type-chip vacation ${ovType === 'vacation' ? 'active' : ''}`}
                        onClick={() => setOvType('vacation')}
                      >
                        🔴 Szabadság ({activeCalStaffName})
                      </button>
                      <button
                        type="button"
                        className={`type-chip holiday ${ovType === 'holiday' ? 'active' : ''}`}
                        onClick={() => setOvType('holiday')}
                      >
                        🟢 Ünnepnap (Teljes szalon)
                      </button>
                      <button
                        type="button"
                        className={`type-chip special ${ovType === 'special_open_day' ? 'active' : ''}`}
                        onClick={() => setOvType('special_open_day')}
                      >
                        🟡 Kiemelt nap ({activeCalStaffName})
                      </button>
                    </div>

                    <form onSubmit={handleAddOverride} className="sub-form-box">
                      <div className="labeled-form-grid">
                        <div className="field-group">
                          <label>Dátum *</label>
                          <input type="date" value={ovDate} onChange={(e) => setOvDate(e.target.value)} required />
                        </div>
                        <div className="field-group">
                          <label>Megnevezés *</label>
                          <input
                            placeholder={ovType === 'holiday' ? 'pl. Március 15.' : `pl. ${activeCalStaffName} szabadnap`}
                            value={ovTitle}
                            onChange={(e) => setOvTitle(e.target.value)}
                            required
                          />
                        </div>
                        {ovType === 'special_open_day' && (
                          <>
                            <div className="field-group">
                              <label>Kezelés kategória</label>
                              <select value={ovCategory} onChange={(e) => setOvCategory(e.target.value)}>
                                <option value="lezer">Dióda lézer (Vasárnap)</option>
                                <option value="esztetika">Esztétika (Szombat)</option>
                              </select>
                            </div>
                            <div className="field-group">
                              <label>Nyitás – Zárás</label>
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <input type="time" value={ovStart} onChange={(e) => setOvStart(e.target.value)} />
                                <span>–</span>
                                <input type="time" value={ovEnd} onChange={(e) => setOvEnd(e.target.value)} />
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                      <button type="submit" className="btn-sm-gold" style={{ alignSelf: 'flex-start' }} disabled={busyKey === 'override'}>
                        <Plus size={14} /> Hozzáadás a naptárhoz
                      </button>
                    </form>

                    <div className="ov-list" style={{ marginTop: 12 }}>
                      {visibleOverrides.length === 0 ? (
                        <p className="empty-text">Nincs felvett kivétel ehhez a nézethez.</p>
                      ) : (
                        visibleOverrides.map((o) => (
                          <div key={o.id} className={`ov-row ov-${o.type}`}>
                            <span>
                              <strong>{o.override_date}</strong> • {o.title}
                              {o.type === 'holiday' ? ' (Egész szalon)' : o.staff_id ? ` (${allStaff.find((s) => s.id === o.staff_id)?.name || o.staff_id})` : ''}
                            </span>
                            <button onClick={() => handleDeleteOverride(o.id)} className="btn-xs-red" title="Törlés"><Trash2 size={14} /></button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ==================== 4. FÜL: SZALON & ÜZENETEK (FŐADMIN) ==================== */}
            {activeTab === 'salon' && session.role === 'admin' && (
              <div className="admin-card-panel" data-testid="admin-catalog-panel">
                <div className="panel-head-row">
                  <h2>Szalon & Kommunikáció</h2>
                  <div className="status-filter-pills">
                    <button type="button" className={salonSubTab === 'services' ? 'active' : ''} onClick={() => setSalonSubTab('services')}>
                      Kezelések ({services.length})
                    </button>
                    <button type="button" className={salonSubTab === 'staff' ? 'active' : ''} onClick={() => setSalonSubTab('staff')}>
                      Csapat ({allStaff.length})
                    </button>
                    <button type="button" className={salonSubTab === 'emails' ? 'active' : ''} onClick={() => setSalonSubTab('emails')}>
                      E-mailek ({emailLogs.length})
                    </button>
                  </div>
                </div>

                {/* KEZELÉSEK */}
                {salonSubTab === 'services' && (() => {
                  const q = svcSearch.trim().toLowerCase();
                  const visibleServices = services.filter((sv) => {
                    if (svcCatFilter && sv.category !== svcCatFilter) return false;
                    if (q && !sv.name.toLowerCase().includes(q)) return false;
                    return true;
                  });
                  return (
                  <>
                    <div className="sub-toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', flex: 1 }}>
                        <select
                          value={svcCatFilter}
                          onChange={(e) => setSvcCatFilter(e.target.value)}
                          style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                        >
                          <option value="">Minden kategória ({services.length})</option>
                          {CATALOG_CATEGORIES.map((c) => (
                            <option key={c.key} value={c.key}>{c.label}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          placeholder="Kezelés keresése..."
                          value={svcSearch}
                          onChange={(e) => setSvcSearch(e.target.value)}
                          style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem', minWidth: 180 }}
                        />
                      </div>
                      <button type="button" className="btn-sm-gold" onClick={() => openServiceModal()}>
                        <Plus size={14} /> Új kezelés felvétele
                      </button>
                    </div>
                    <div className="ov-list">
                      {visibleServices.map((sv) => (
                        <div key={sv.id} className="ov-row">
                          <span>
                            <strong>{sv.name}</strong> • {sv.duration_min} perc • <strong>{sv.price > 0 ? `${sv.price.toLocaleString('hu-HU')} Ft` : 'Ingyenes'}</strong>
                            <div className="bk-meta-line">
                              {getCategoryLabel(sv.category)} • {sv.points_eligible === 1 ? '+Pont jár & beváltható' : 'Pontmentes'} •{' '}
                              {sv.schedule_mode === 'specific_dates' ? 'Csak kiemelt napon' : 'Normál munkarend'}
                              {' '}• Végzi: {staffServices.filter((p) => p.service_id === sv.id).map((p) => allStaff.find((s) => s.id === p.staff_id)?.name || p.staff_id).join(', ')}
                            </div>
                          </span>
                          <button type="button" className="btn-sm-outline" onClick={() => openServiceModal(sv)}>
                            <Pencil size={13} /> Szerkesztés
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                  );
                })()}

                {/* CSAPAT */}
                {salonSubTab === 'staff' && (
                  <>
                    <div className="sub-toolbar">
                      <p className="helper-note" style={{ margin: 0 }}>Szakemberek, titulusok és belépési PIN kódok.</p>
                      <button type="button" className="btn-sm-gold" onClick={() => openStaffModal()}>
                        <UserPlus size={14} /> Új csapattag
                      </button>
                    </div>
                    <div className="ov-list">
                      {allStaff.map((s) => (
                        <div key={s.id} className="ov-row">
                          <span>
                            <strong>{s.name}</strong> — {s.title}
                            <div className="bk-meta-line">{s.role === 'admin' ? 'Főadmin jogosultság' : 'Szakember (csak saját időpontok)'}</div>
                          </span>
                          <button type="button" className="btn-sm-outline" onClick={() => openStaffModal(s)}>
                            <Pencil size={13} /> Szerkesztés
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* E-MAIL NAPLÓ + ÉRTESÍTÉSI BEÁLLÍTÁSOK */}
                {salonSubTab === 'emails' && (
                  <>
                    {!loyaltyBetaOnly && (
                      <form onSubmit={handleSaveBookingSettings} className="su-action-box" style={{ marginBottom: 16 }}>
                        <h4>Foglalási értesítők & aznapi határidő</h4>
                        <div className="su-labeled-grid">
                          <div className="field-group">
                            <label>Szalon értesítő e-mail cím(ek) új foglalásról / lemondásról</label>
                            <input
                              type="text"
                              placeholder="pl. reka@szazszorszep-kozmetika.hu (vesszővel több is)"
                              value={staffNotifyEmails}
                              onChange={(e) => setStaffNotifyEmails(e.target.value)}
                            />
                          </div>
                          <div className="field-group">
                            <label>Aznapi min. előfoglalási idő (perc)</label>
                            <input
                              type="number"
                              min={0}
                              max={720}
                              value={sameDayLeadMinutes}
                              onChange={(e) => setSameDayLeadMinutes(e.target.value)}
                            />
                          </div>
                          <div className="field-action-end">
                            <button type="submit" className="btn-sm-gold" disabled={busyKey === 'bk_settings'}>
                              {busyKey === 'bk_settings' ? 'Mentés...' : 'Beállítások mentése'}
                            </button>
                          </div>
                        </div>
                      </form>
                    )}
                    <div className="sub-toolbar">
                      <p className="helper-note" style={{ margin: 0 }}>A rendszer által küldött vagy teszt módban naplózott vendéglevelek.</p>
                      <button onClick={handleTriggerCron} className="btn-sm-outline" disabled={busyKey === 'cron'}>
                        <Mail size={14} /> Mai emlékeztetők futtatása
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
                                <strong>{em.status === 'sent' ? 'Kiküldve' : 'Előnézet'}</strong> ({em.created_at?.slice(0, 10)})
                              </div>
                            </div>
                            {em.html_body && (
                              <button type="button" onClick={() => setPreviewEmail(em)} className="btn-sm-outline">
                                <Eye size={14} /> Megnézem
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}

                {/* Diszkrét Rendszer & Demo Teszt fiók */}
                <div className="system-drawer-wrap">
                  <button type="button" className="system-drawer-toggle" onClick={() => setShowSystemDrawer((v) => !v)}>
                    <Settings size={13} />
                    <span>Rendszer & Demo eszközök (teszteléshez)</span>
                    {showSystemDrawer ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                  {showSystemDrawer && (
                    <div className="system-drawer-body">
                      {!loyaltyBetaOnly && (
                        <>
                          <button onClick={() => handleDemoSeed('seed')} className="btn-sm-outline" disabled={busyKey === 'demo'}>
                            ✨ Demo adatok újratöltése (minden szakemberhez)
                          </button>
                          <button onClick={() => handleDemoSeed('clear')} className="btn-sm-red" disabled={busyKey === 'demo'}>
                            <Trash2 size={13} /> Demo adatok törlése
                          </button>
                        </>
                      )}
                      <button onClick={handleSetupDb} className="btn-sm-outline" disabled={busyKey === 'setup'}>
                        <Database size={13} /> Adatbázis ellenőrzése
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ==================== MODAL: KÉZI FOGLALÁS / IDŐSÁV LEZÁRÁSA ==================== */}
      {showManualBkModal && session && (
        <div className="admin-email-modal-overlay" onClick={() => setShowManualBkModal(false)}>
          <div className="admin-form-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-email-modal-head">
              <strong>Kézi időpont vagy szünet rögzítése</strong>
              <button onClick={() => setShowManualBkModal(false)} className="btn-sm-outline"><X size={15} /></button>
            </div>
            <form onSubmit={handleSaveManualBooking} className="modal-form-body">
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={manualBkKind === 'booking' ? 'btn-sm-gold' : 'btn-sm-outline'}
                  onClick={() => setManualBkKind('booking')}
                >
                  📞 Telefonos / személyes foglalás
                </button>
                <button
                  type="button"
                  className={manualBkKind === 'block' ? 'btn-sm-gold' : 'btn-sm-outline'}
                  onClick={() => setManualBkKind('block')}
                >
                  ⏸️ Szünet / idősáv lezárása
                </button>
              </div>
              <div className="labeled-form-grid">
                {session.role === 'admin' && (
                  <div className="field-group">
                    <label>Szakember *</label>
                    <select value={manualBkStaffId} onChange={(e) => setManualBkStaffId(e.target.value)}>
                      {allStaff.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="field-group">
                  <label>Dátum *</label>
                  <input type="date" value={manualBkDate} onChange={(e) => setManualBkDate(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>Kezdés *</label>
                  <input type="time" value={manualBkStart} onChange={(e) => setManualBkStart(e.target.value)} required />
                </div>
                {manualBkKind === 'block' ? (
                  <>
                    <div className="field-group">
                      <label>Vége *</label>
                      <input type="time" value={manualBkEnd} onChange={(e) => setManualBkEnd(e.target.value)} required />
                    </div>
                    <div className="field-group">
                      <label>Megnevezés</label>
                      <input placeholder="pl. Ebédszünet" value={manualBkTitle} onChange={(e) => setManualBkTitle(e.target.value)} />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="field-group">
                      <label>Kezelés *</label>
                      <select value={manualBkSvcId} onChange={(e) => setManualBkSvcId(e.target.value)} required>
                        {renderGroupedServiceOptions(services, true)}
                      </select>
                    </div>
                    <div className="field-group">
                      <label>Vendég neve *</label>
                      <input placeholder="pl. Kiss Anna" value={manualBkGuestName} onChange={(e) => setManualBkGuestName(e.target.value)} required />
                    </div>
                    <div className="field-group">
                      <label>Telefonszám *</label>
                      <input placeholder="pl. 06 30 123 4567" value={manualBkGuestPhone} onChange={(e) => setManualBkGuestPhone(e.target.value)} required />
                    </div>
                    <div className="field-group">
                      <label>E-mail (opcionális)</label>
                      <input type="email" placeholder="pl. anna@email.hu" value={manualBkGuestEmail} onChange={(e) => setManualBkGuestEmail(e.target.value)} />
                    </div>
                  </>
                )}
              </div>
              <div className="modal-footer-actions">
                <button type="button" className="btn-sm-outline" onClick={() => setShowManualBkModal(false)}>Mégse</button>
                <button type="submit" className="btn-sm-gold" disabled={busyKey === 'manual_bk'}>
                  {busyKey === 'manual_bk' ? 'Mentés...' : manualBkKind === 'block' ? 'Idősáv lezárása' : 'Foglalás mentése'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: KEZELÉS LEZÁRÁSA & PONTELSZÁMOLÁS ==================== */}
      {completeModalBk && (
        <div className="admin-email-modal-overlay" onClick={() => setCompleteModalBk(null)}>
          <div className="admin-form-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-email-modal-head">
              <div>
                <strong>Kezelés lezárása – {completeModalBk.guest_name}</strong>
                <div className="bk-meta-line">{(completeModalBk.items || []).map((i: any) => i.service_name).join(', ')}</div>
              </div>
              <button onClick={() => setCompleteModalBk(null)} className="btn-sm-outline"><X size={15} /></button>
            </div>
            <form onSubmit={handleConfirmCompleteBooking} className="modal-form-body">
              <div className="modal-summary-pill">
                <span>Kezelés ára összesen:</span>
                <strong>{cmTotalPrice.toLocaleString('hu-HU')} Ft</strong>
              </div>

              {completeModalBk.guest_user_id ? (
                <div className="modal-loyalty-card">
                  <div className="ml-top">
                    <span>Hűségkártya egyenleg ({completeModalBk.guest_tier_label})</span>
                    <strong>{cmGuestPts.toLocaleString('hu-HU')} pt (= {(cmGuestPts * 5).toLocaleString('hu-HU')} Ft)</strong>
                  </div>

                  {cmMaxRedeem > 0 ? (
                    <div className="field-group" style={{ marginTop: 10 }}>
                      <label>Bevált-e most pontot? (opcionális, max. {cmMaxRedeem} pt)</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="number"
                          min={0}
                          max={cmMaxRedeem}
                          placeholder="0 (ha nem vált be most)"
                          value={completeRedeemPts}
                          onChange={(e) => setCompleteRedeemPts(e.target.value)}
                        />
                        <button type="button" className="btn-sm-outline" onClick={() => setCompleteRedeemPts(String(cmMaxRedeem))}>
                          Max ({cmMaxRedeem} pt)
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="helper-note" style={{ marginTop: 8, marginBottom: 0 }}>
                      {cmRedeemable < 10000
                        ? 'Pontbeváltás csak legalább 10 000 Ft-os pontképes kezelésre lehetséges.'
                        : 'Ehhez a kezeléshez most nem váltható be pont.'}
                    </p>
                  )}

                  <div className="ml-result-box">
                    <div><span>Fizetendő összeg:</span> <strong>{cmCashDue.toLocaleString('hu-HU')} Ft</strong></div>
                    <div><span>Újonnan jóváírt pont:</span> <strong>+{cmEarnedPts} pont</strong></div>
                  </div>
                </div>
              ) : (
                <p className="helper-note">A vendégnek még nincs regisztrált hűségkártyája ehhez a telefonszámhoz.</p>
              )}

              <div className="modal-footer-actions">
                <button type="button" className="btn-sm-outline" onClick={() => setCompleteModalBk(null)}>Mégse</button>
                <button type="submit" className="btn-sm-gold" disabled={busyKey === 'complete_bk'}>
                  {busyKey === 'complete_bk' ? 'Mentés...' : '✓ Kezelés kész & Elszámolás'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: ÚJ KLUBTAG REGISZTRÁLÁSA ==================== */}
      {showAddGuestModal && (
        <div className="admin-email-modal-overlay" onClick={() => setShowAddGuestModal(false)}>
          <div className="admin-form-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-email-modal-head">
              <strong>Új klubtag felvétele</strong>
              <button onClick={() => setShowAddGuestModal(false)} className="btn-sm-outline"><X size={15} /></button>
            </div>
            <form onSubmit={handleCreateGuest} className="modal-form-body">
              <div className="labeled-form-grid">
                <div className="field-group">
                  <label>Vendég teljes neve *</label>
                  <input placeholder="pl. Kiss Anna" value={newGuestName} onChange={(e) => setNewGuestName(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>Telefonszám *</label>
                  <input placeholder="pl. 06 30 123 4567" value={newGuestPhone} onChange={(e) => setNewGuestPhone(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>E-mail cím (pontértesítőkhöz) *</label>
                  <input type="email" placeholder="pl. anna@email.hu" value={newGuestEmail} onChange={(e) => setNewGuestEmail(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>Születési dátum (opcionális – +500 pt)</label>
                  <input type="date" value={newGuestBirth} onChange={(e) => setNewGuestBirth(e.target.value)} />
                </div>
                <div className="field-group">
                  <label>4 jegyű vendég PIN *</label>
                  <input placeholder="pl. 1234" value={newGuestPin} onChange={(e) => setNewGuestPin(e.target.value)} required />
                </div>
              </div>
              <label className="wk-day-chk" style={{ marginTop: 4 }}>
                <input type="checkbox" checked={newGuestMarketing} onChange={(e) => setNewGuestMarketing(e.target.checked)} />
                <span>Kér hűség-emlékeztetőket és ajánlatokat (max. havi 2 levél)</span>
              </label>
              <div className="modal-footer-actions">
                <button type="button" className="btn-sm-outline" onClick={() => setShowAddGuestModal(false)}>Mégse</button>
                <button type="submit" className="btn-sm-gold" disabled={busyKey === 'create_guest'}>
                  {busyKey === 'create_guest' ? 'Létrehozás...' : 'Hűségkártya létrehozása'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: VENDÉG ADATOK SZERKESZTÉSE ==================== */}
      {showEditGuestModal && scannedUser && (
        <div className="admin-email-modal-overlay" onClick={() => setShowEditGuestModal(false)}>
          <div className="admin-form-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-email-modal-head">
              <strong>Vendég adatainak szerkesztése</strong>
              <button onClick={() => setShowEditGuestModal(false)} className="btn-sm-outline"><X size={15} /></button>
            </div>
            <form onSubmit={handleUpdateGuest} className="modal-form-body">
              <div className="labeled-form-grid">
                <div className="field-group">
                  <label>Vendég teljes neve *</label>
                  <input value={editGuestName} onChange={(e) => setEditGuestName(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>Telefonszám *</label>
                  <input value={editGuestPhone} onChange={(e) => setEditGuestPhone(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>E-mail cím (pontértesítőkhöz) *</label>
                  <input type="email" value={editGuestEmail} onChange={(e) => setEditGuestEmail(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>Születési dátum (opcionális)</label>
                  <input type="date" value={editGuestBirth} onChange={(e) => setEditGuestBirth(e.target.value)} />
                </div>
              </div>
              <label className="wk-day-chk" style={{ marginTop: 4 }}>
                <input type="checkbox" checked={editResendWelcome} onChange={(e) => setEditResendWelcome(e.target.checked)} />
                <span>Üdvözlő e-mail újraküldése erre a címre</span>
              </label>
              <div className="modal-footer-actions">
                <button type="button" className="btn-sm-outline" onClick={() => setShowEditGuestModal(false)}>Mégse</button>
                <button type="submit" className="btn-sm-gold" disabled={busyKey === 'update_guest'} data-testid="save-client-edit-btn">
                  {busyKey === 'update_guest' ? 'Mentés...' : 'Adatok mentése'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CSAPATTAG SZERKESZTÉS ==================== */}
      {showStaffModal && (
        <div className="admin-email-modal-overlay" onClick={() => setShowStaffModal(false)}>
          <div className="admin-form-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-email-modal-head">
              <strong>{editStaffId ? `${newStaffName} adatainak szerkesztése` : 'Új csapattag felvétele'}</strong>
              <button onClick={() => setShowStaffModal(false)} className="btn-sm-outline"><X size={15} /></button>
            </div>
            <form onSubmit={handleSaveStaff} className="modal-form-body">
              <div className="labeled-form-grid">
                <div className="field-group">
                  <label>Név *</label>
                  <input placeholder="pl. Orsi" value={newStaffName} onChange={(e) => setNewStaffName(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>Titulus</label>
                  <input placeholder="pl. Kozmetikus" value={newStaffTitle} onChange={(e) => setNewStaffTitle(e.target.value)} />
                </div>
                <div className="field-group">
                  <label>{editStaffId ? 'Új PIN kód (hagyd üresen, ha marad)' : 'Kezdő 4 jegyű PIN'}</label>
                  <input placeholder="pl. 3333" value={newStaffPin} onChange={(e) => setNewStaffPin(e.target.value)} />
                </div>
              </div>
              <div className="modal-footer-actions">
                <button type="button" className="btn-sm-outline" onClick={() => setShowStaffModal(false)}>Mégse</button>
                <button type="submit" className="btn-sm-gold" disabled={busyKey === 'save_staff'}>
                  {busyKey === 'save_staff' ? 'Mentés...' : 'Mentés'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: KEZELÉS SZERKESZTÉS (CHIP-EKKEL) ==================== */}
      {showServiceModal && (
        <div className="admin-email-modal-overlay" onClick={() => setShowServiceModal(false)}>
          <div className="admin-form-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-email-modal-head">
              <strong>{editSvcId ? `${newSvcName} szerkesztése` : 'Új kezelés felvétele'}</strong>
              <button onClick={() => setShowServiceModal(false)} className="btn-sm-outline"><X size={15} /></button>
            </div>
            <form onSubmit={handleSaveService} className="modal-form-body">
              <div className="labeled-form-grid">
                <div className="field-group">
                  <label>Kezelés neve *</label>
                  <input placeholder="pl. Arcvasalás" value={newSvcName} onChange={(e) => setNewSvcName(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>Kategória</label>
                  <select value={newSvcCat} onChange={(e) => setNewSvcCat(e.target.value)}>
                    {CATALOG_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                    <option value="kozmetika">Egyéb kozmetika</option>
                  </select>
                </div>
                <div className="field-group">
                  <label>Időtartam (perc) *</label>
                  <input type="number" value={newSvcDur} onChange={(e) => setNewSvcDur(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>Ár (Ft) *</label>
                  <input type="number" value={newSvcPrice} onChange={(e) => setNewSvcPrice(e.target.value)} required />
                </div>
                <div className="field-group">
                  <label>Időbeosztás szabály</label>
                  <select value={newSvcSchedMode} onChange={(e) => setNewSvcSchedMode(e.target.value as any)}>
                    <option value="regular">Normál heti munkarend</option>
                    <option value="specific_dates">Csak kiemelt napokon (pl. Lézer/Esztétika)</option>
                  </select>
                </div>
                <div className="field-group">
                  <label>Kabin ütközés</label>
                  <select value={newSvcExcl} onChange={(e) => setNewSvcExcl(e.target.value)}>
                    <option value="">Nincs kabin-ütközés</option>
                    <option value="ems_massage">EMS / Masszázs közös kabin</option>
                  </select>
                </div>
              </div>

              {/* Egységes kattintható szakember-chipek checkbox helyett! */}
              <div className="field-group">
                <label>Ki végezheti ezt a kezelést?</label>
                <div className="chip-bar-row">
                  {allStaff.map((st) => {
                    const selected = newSvcStaffIds.includes(st.id);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        className={`staff-chip ${selected ? 'active' : ''}`}
                        onClick={() =>
                          setNewSvcStaffIds((prev) =>
                            selected ? prev.filter((id) => id !== st.id) : [...prev, st.id]
                          )
                        }
                      >
                        {selected && <Check size={13} />}
                        {st.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="wk-day-chk">
                <input type="checkbox" checked={newSvcEligible} onChange={(e) => setNewSvcEligible(e.target.checked)} />
                <span>Hűségpont gyűjthető és beváltható erre a kezelésre</span>
              </label>

              <div className="modal-footer-actions">
                <button type="button" className="btn-sm-outline" onClick={() => setShowServiceModal(false)}>Mégse</button>
                <button type="submit" className="btn-sm-gold" disabled={busyKey === 'save_svc'}>
                  {busyKey === 'save_svc' ? 'Mentés...' : 'Kezelés mentése'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: OPCIONÁLIS GYORS SÚGÓ ==================== */}
      {showHelpModal && (
        <div className="admin-email-modal-overlay" onClick={() => setShowHelpModal(false)}>
          <div className="admin-form-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-email-modal-head">
              <strong>❓ Gyors Szalon Súgó</strong>
              <button onClick={() => setShowHelpModal(false)} className="btn-sm-outline"><X size={15} /></button>
            </div>
            <div className="modal-form-body">
              <div className="help-cards-stack">
                <div className="help-guide-card">
                  <strong>1. Vendég távozásakor (Időpontok fül)</strong>
                  <p>Kattints a <b>✓ Kezelés kész</b> gombra. Ha a vendég pontot is szeretne beváltani, egy helyen megadhatod, és a rendszer automatikusan levonja a legrégebbi pontjait, majd jóváírja az újakat.</p>
                </div>
                <div className="help-guide-card">
                  <strong>2. Pontkezelés időpont nélkül (Hűségpult)</strong>
                  <p>Keresd ki a vendéget név/telefon alapján, és válassz a <b>Pont jóváírás</b> vagy <b>Pont beváltás</b> közül. Fent bármikor vissza tudsz lépni a listához.</p>
                </div>
                <div className="help-guide-card">
                  <strong>3. Szabadság és órarend (Naptár & Beosztás)</strong>
                  <p>Válaszd ki fenn a neved (vagy a kolléganőt), és ugyanott állíthatod be a heti munkaidőt, a piros szabadságokat vagy a kiemelt lézer/esztétika napokat.</p>
                </div>
                <div className="help-guide-card">
                  <strong>4. Hűségszabályok röviden</strong>
                  <p><b>100 Ft = 1 pont</b>, <b>1 pont = 5 Ft</b>. Beváltás min. 10 000 Ft-os kezelésre, max. 50%-ig. Dióda lézerre és esztétikára nem jár és nem váltható be. A szintlépés visszasorolás nélkül működik.</p>
                </div>
              </div>
              <div className="modal-footer-actions">
                <a href="/utmutato" className="btn-sm-outline" style={{ textDecoration: 'none' }}>
                  Teljes Részletes Útmutató
                </a>
                <button type="button" className="btn-sm-gold" onClick={() => setShowHelpModal(false)}>Értem, köszönöm!</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: E-MAIL HTML ELŐNÉZET ==================== */}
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

      {/* ==================== MODERN LEBEGŐ TOAST ÉRTESÍTÉSEK ==================== */}
      {toasts.length > 0 && (
        <div className="admin-toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`admin-toast toast-${t.type}`}>
              {t.type === 'success' ? <CheckCircle2 size={17} /> : t.type === 'error' ? <AlertCircle size={17} /> : <Info size={17} />}
              <span>{t.text}</span>
              <button type="button" onClick={() => dismissToast(t.id)} aria-label="Bezárás"><X size={14} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SalonAdmin;
