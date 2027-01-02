// src/components/BookingModal.tsx
// Borbás Webdesign Luxury Standard - Saját Magyar Nyelvű Online Foglaló Rendszer
import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Clock,
  CheckCircle2,
  ShieldCheck,
  User,
  ShoppingBag,
  ChevronLeft,
  ChevronRight,
  Star,
  Download,
  AlertCircle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { LOYALTY_CONFIG } from '../shared/loyaltyConfig';
import { CATALOG_CATEGORIES, getCategoryLabel } from '../shared/catalog2027';
import './BookingModal.css';

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  standalone?: boolean;
}

interface StaffItem {
  id: string;
  name: string;
  role: string;
  title: string;
  color: string;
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
  schedule_mode: string;
  description: string;
}

interface OverrideItem {
  id: number;
  override_date: string;
  type: 'holiday' | 'vacation' | 'special_open_day';
  staff_id: string | null;
  service_category: string | null;
  start_time: string | null;
  end_time: string | null;
  title: string;
  color: string;
}

interface WeeklySchedule {
  staff_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
}

const HU_MONTHS = [
  'Január', 'Február', 'Március', 'Április', 'Május', 'Június',
  'Július', 'Augusztus', 'Szeptember', 'Október', 'November', 'December',
];
const HU_WEEKDAYS = ['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V'];

const BookingModal: React.FC<BookingModalProps> = ({ isOpen, onClose, standalone = false }) => {
  const [step, setStep] = useState<'legal' | 'services' | 'calendar' | 'guest' | 'done'>('legal');
  const [legalAccepted, setLegalAccepted] = useState(false);

  // Katalógus
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [todayIso, setTodayIso] = useState('');
  const [maxDateIso, setMaxDateIso] = useState('');
  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [staffServices, setStaffServices] = useState<Array<{ staff_id: string; service_id: string }>>([]);
  const [weeklySchedules, setWeeklySchedules] = useState<WeeklySchedule[]>([]);
  const [overrides, setOverrides] = useState<OverrideItem[]>([]);

  // Foglalási választások
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [serviceCatFilter, setServiceCatFilter] = useState<string>('');
  const [serviceQuery, setServiceQuery] = useState<string>('');
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>({
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
  });
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [slots, setSlots] = useState<string[]>([]);
  const [slotInfoMsg, setSlotInfoMsg] = useState<string>('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedTime, setSelectedTime] = useState<string>('');

  // Vendég adatok
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<any>(null);

  // Bejelentkezett hűségkártyás vendég előtöltése
  useEffect(() => {
    try {
      const saved = localStorage.getItem('szaszszorszep_loyalty_user');
      if (saved) {
        const u = JSON.parse(saved);
        if (u.name) setGuestName(u.name);
        if (u.phone) setGuestPhone(u.phone);
        if (u.email && !u.email.endsWith('.local')) setGuestEmail(u.email);
      }
    } catch {
      // ignore
    }
  }, [isOpen]);

  // Katalógus betöltése nyitáskor
  useEffect(() => {
    if (!isOpen) return;
    setLoadingCatalog(true);
    setError(null);
    fetch('/api/booking/catalog')
      .then((r) => r.json())
      .then((data) => {
        if (data.success) {
          setTodayIso(data.today);
          setMaxDateIso(data.maxDate);
          setStaffList(data.staff || []);
          setServices(data.services || []);
          setStaffServices(data.staffServices || []);
          setWeeklySchedules(data.weeklySchedules || []);
          setOverrides(data.overrides || []);
          if ((data.staff || []).length > 0 && !selectedStaffId) {
            setSelectedStaffId(data.staff[0].id);
          }
          if (data.today) {
            const [y, m] = data.today.split('-').map(Number);
            setViewMonth({ year: y, month: m - 1 });
          }
        }
      })
      .catch(() => setError('Nem sikerült betölteni a foglalási adatokat.'))
      .finally(() => setLoadingCatalog(false));
  }, [isOpen]);

  const staffAvailableServices = useMemo(() => {
    if (!selectedStaffId) return services;
    const allowedSet = new Set(
      staffServices.filter((p) => p.staff_id === selectedStaffId).map((p) => p.service_id)
    );
    return services.filter((s) => allowedSet.has(s.id));
  }, [services, staffServices, selectedStaffId]);

  const selectedServices = useMemo(
    () => services.filter((s) => selectedServiceIds.includes(s.id)),
    [services, selectedServiceIds]
  );

  const totalDuration = useMemo(
    () => selectedServices.reduce((acc, s) => acc + s.duration_min, 0),
    [selectedServices]
  );

  const totalPrice = useMemo(
    () => selectedServices.reduce((acc, s) => acc + s.price, 0),
    [selectedServices]
  );

  const estimatedPoints = useMemo(
    () =>
      selectedServices
        .filter((s) => s.points_eligible === 1)
        .reduce((acc, s) => acc + Math.floor(s.price / LOYALTY_CONFIG.hufPerPoint), 0),
    [selectedServices]
  );

  const handleStaffSwitch = (newStaffId: string) => {
    setSelectedStaffId(newStaffId);
    setSelectedServiceIds([]);
    setServiceCatFilter('');
    setServiceQuery('');
    setSelectedDate('');
    setSelectedTime('');
    setSlots([]);
    setError(null);
  };

  const toggleService = (svcId: string) => {
    setError(null);
    setSelectedServiceIds((prev) =>
      prev.includes(svcId) ? prev.filter((id) => id !== svcId) : [...prev, svcId]
    );
    setSelectedDate('');
    setSelectedTime('');
    setSlots([]);
  };

  // Naptár nap státusz meghatározása a vizuális színkódokhoz (Zöld ünnep, Piros szabadság, Arany kiemelt nap)
  const getDayMeta = (isoDate: string) => {
    const holiday = overrides.find(
      (o) => o.override_date === isoDate && o.type === 'holiday' && (!o.staff_id || o.staff_id === selectedStaffId)
    );
    if (holiday) return { kind: 'holiday' as const, label: holiday.title, selectable: false };

    const vacation = overrides.find(
      (o) => o.override_date === isoDate && o.type === 'vacation' && (!o.staff_id || o.staff_id === selectedStaffId)
    );
    if (vacation) return { kind: 'vacation' as const, label: vacation.title, selectable: false };

    if (!todayIso || isoDate < todayIso || isoDate > maxDateIso) {
      return { kind: 'out' as const, label: 'Kívül esik a 2 hónapos ablakon', selectable: false };
    }

    const specificCats = selectedServices
      .filter((s) => s.schedule_mode === 'specific_dates')
      .map((s) => s.category);

    const specialDay = overrides.find(
      (o) => o.override_date === isoDate && o.type === 'special_open_day' && o.staff_id === selectedStaffId
    );

    if (specificCats.length > 0) {
      if (specialDay && (!specialDay.service_category || specificCats.includes(specialDay.service_category))) {
        return { kind: 'special' as const, label: specialDay.title, selectable: true };
      }
      return { kind: 'closed' as const, label: 'Csak kiemelt napon', selectable: false };
    }

    if (specialDay) {
      return { kind: 'special' as const, label: specialDay.title, selectable: true };
    }

    const [y, m, d] = isoDate.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const hasWeekly = weeklySchedules.some((w) => w.staff_id === selectedStaffId && w.day_of_week === dow);
    if (hasWeekly) {
      return { kind: 'open' as const, label: 'Elérhető', selectable: true };
    }

    return { kind: 'closed' as const, label: 'Zárva', selectable: false };
  };

  const handleSelectDate = async (isoDate: string) => {
    setSelectedDate(isoDate);
    setSelectedTime('');
    setSlots([]);
    setSlotInfoMsg('');
    setLoadingSlots(true);
    setError(null);

    try {
      const res = await fetch('/api/booking/slots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: isoDate,
          staffId: selectedStaffId,
          serviceIds: selectedServiceIds,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSlots(data.slots || []);
        if (data.reason) setSlotInfoMsg(data.reason);
      } else {
        setSlotInfoMsg(data.error || 'Nem sikerült lekérni az időpontokat.');
      }
    } catch {
      setSlotInfoMsg('Hálózati hiba az idősávok lekérésekor.');
    } finally {
      setLoadingSlots(false);
    }
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/booking/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId: selectedStaffId,
          serviceIds: selectedServiceIds,
          bookingDate: selectedDate,
          startTime: selectedTime,
          guestName,
          guestPhone,
          guestEmail,
          termsAccepted: legalAccepted,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Nem sikerült rögzíteni a foglalást.');
      } else {
        setConfirmedBooking(data.booking);
        setStep('done');
      }
    } catch {
      setError('Hálózati hiba a foglalás mentésekor.');
    } finally {
      setSubmitting(false);
    }
  };

  const downloadIcs = () => {
    if (!confirmedBooking?.icsContent) return;
    const blob = new Blob([confirmedBooking.icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `szazszorszep_${confirmedBooking.bookingDate}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Naptár rács építése az adott hónaphoz (Hétfőtől Vasárnapig)
  const calendarDays = useMemo(() => {
    const first = new Date(Date.UTC(viewMonth.year, viewMonth.month, 1));
    const daysInMonth = new Date(Date.UTC(viewMonth.year, viewMonth.month + 1, 0)).getUTCDate();
    let startDow = first.getUTCDay(); // 0=Vasárnap
    startDow = startDow === 0 ? 6 : startDow - 1; // 0=Hétfő ... 6=Vasárnap

    const cells: Array<{ iso: string; dayNum: number } | null> = [];
    for (let i = 0; i < startDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(viewMonth.month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ iso: `${viewMonth.year}-${mm}-${dd}`, dayNum: d });
    }
    return cells;
  }, [viewMonth]);

  const content = (
    <div className={`booking-modal-container ${standalone ? 'standalone-box' : 'glass'}`}>
      <div className="booking-modal-header">
        <div>
          <h4 className="booking-modal-title">Online Időpontfoglalás</h4>
          <p className="booking-modal-subtitle">
            Százszorszép Kozmetika • Akár több kezelés egy foglalással (max. 2 hónap előre)
          </p>
        </div>
        <button className="booking-modal-close" onClick={onClose} aria-label="Bezárás">
          <X size={20} />
        </button>
      </div>

      {/* Lépésjelző */}
      {step !== 'done' && (
        <div className="booking-steps-bar">
          <span className={step === 'legal' ? 'active' : legalAccepted ? 'done' : ''}>1. Házirend</span>
          <span className={step === 'services' ? 'active' : selectedServiceIds.length > 0 && step !== 'legal' ? 'done' : ''}>2. Kezelések</span>
          <span className={step === 'calendar' ? 'active' : selectedTime ? 'done' : ''}>3. Időpont</span>
          <span className={step === 'guest' ? 'active' : ''}>4. Adatok</span>
        </div>
      )}

      <div className="booking-native-body">
        {error && (
          <div className="bk-alert-error">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* 1. LÉPÉS: KÖTELEZŐ ADATKEZELÉSI & HÁZIREND FELUGRÓ ELFOGADÁS */}
        {step === 'legal' && (
          <div className="bk-legal-gate" data-testid="booking-legal-gate">
            <div className="bk-gate-icon">
              <ShieldCheck size={32} />
            </div>
            <h3>Tájékoztató & Házirend elfogadása</h3>
            <p className="bk-gate-intro">
              A foglalási felület használata előtt kérjük, olvasd el és fogadd el a Százszorszép Kozmetika Adatkezelési Tájékoztatóját és Házirendjét:
            </p>
            <div className="bk-legal-summary-box">
              <p><strong>• Lemondási feltétel:</strong> Időpont módosítására vagy lemondására legkésőbb a kezelés előtt 24 órával van lehetőség.</p>
              <p><strong>• Adatkezelés (GDPR):</strong> Megadott adataidat kizárólag időpont-egyeztetésre, emlékeztető e-mailek küldésére és hűségprogramod kezelésére használjuk.</p>
              <p><strong>• Előrefoglalás:</strong> Maximum 2 hónappal (60 nappal) előre foglalhatsz időpontot.</p>
              <div className="bk-legal-links">
                <a href="/adatkezeles" target="_blank" rel="noreferrer">Teljes Adatkezelési Tájékoztató →</a>
                <a href="/hazirend" target="_blank" rel="noreferrer">Teljes Házirend →</a>
              </div>
            </div>

            <label className="bk-accept-check">
              <input
                type="checkbox"
                data-testid="booking-terms-checkbox"
                checked={legalAccepted}
                onChange={(e) => setLegalAccepted(e.target.checked)}
              />
              <span>Elolvastam és elfogadom az Adatkezelési Tájékoztatót és a Házirendet.</span>
            </label>

            <button
              type="button"
              data-testid="booking-legal-continue"
              className="bk-primary-btn"
              disabled={!legalAccepted || loadingCatalog}
              onClick={() => setStep('services')}
            >
              {loadingCatalog ? 'Betöltés...' : 'Elfogadom és továbblépek a kezelésekhez'}
            </button>
          </div>
        )}

        {/* 2. LÉPÉS: SZAKEMBER ÉS TÖBBKEZELÉSES KOSÁR */}
        {step === 'services' && (
          <div className="bk-services-step">
            <div className="bk-services-scroll-area">
              <div className="bk-section-label">1. Válassz szakembert:</div>
              <div className="bk-staff-pills">
                {staffList.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    data-testid={`staff-btn-${st.id}`}
                    className={`bk-staff-pill ${selectedStaffId === st.id ? 'active' : ''}`}
                    onClick={() => handleStaffSwitch(st.id)}
                  >
                    <span className="staff-dot" style={{ backgroundColor: st.color }} />
                    <div>
                      <div className="st-name">{st.name}</div>
                      <div className="st-title">{st.title}</div>
                    </div>
                  </button>
                ))}
              </div>

              <div className="bk-section-label">2. Válogasd össze a kívánt kezeléseket (akár többet is egyszerre):</div>
              {staffAvailableServices.length > 6 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                  <select
                    value={serviceCatFilter}
                    onChange={(e) => setServiceCatFilter(e.target.value)}
                    style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #e2e8f0', fontSize: '0.86rem', background: '#fff', maxWidth: '100%' }}
                  >
                    <option value="">Minden kategória ({staffAvailableServices.length})</option>
                    {CATALOG_CATEGORIES.filter((c) => staffAvailableServices.some((s) => s.category === c.key)).map((c) => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Keresés (pl. hyaluron, gyanta, lézer)..."
                    value={serviceQuery}
                    onChange={(e) => setServiceQuery(e.target.value)}
                    style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #e2e8f0', fontSize: '0.86rem', flex: 1, minWidth: 160 }}
                  />
                </div>
              )}
              <div className="bk-services-grid">
                {staffAvailableServices
                  .filter((svc) => {
                    if (serviceCatFilter && svc.category !== serviceCatFilter) return false;
                    if (serviceQuery.trim() && !svc.name.toLowerCase().includes(serviceQuery.trim().toLowerCase())) return false;
                    return true;
                  })
                  .map((svc) => {
                  const isSelected = selectedServiceIds.includes(svc.id);
                  return (
                    <div
                      key={svc.id}
                      data-testid={`service-card-${svc.id}`}
                      className={`bk-service-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => toggleService(svc.id)}
                    >
                      <div className="bk-svc-top">
                        <div className="bk-svc-title-wrap">
                          <span className={`bk-svc-check ${isSelected ? 'checked' : ''}`}>
                            {isSelected && <CheckCircle2 size={15} />}
                          </span>
                          <strong className="bk-svc-name">{svc.name}</strong>
                        </div>
                        <span className="bk-svc-price">{svc.price > 0 ? `${svc.price.toLocaleString('hu-HU')} Ft` : 'Ingyenes'}</span>
                      </div>
                      <div className="bk-svc-meta">
                        <span className="bk-svc-dur"><Clock size={12} /> {svc.duration_min} perc • {getCategoryLabel(svc.category)}</span>
                        <div className="bk-svc-badges">
                          {svc.points_eligible === 1 ? (
                            <span className="badge-pts">+Pont jár</span>
                          ) : (
                            <span className="badge-no-pts">Pontmentes</span>
                          )}
                          {svc.schedule_mode === 'specific_dates' && (
                            <span className="badge-special">Kiemelt nap</span>
                          )}
                          {svc.exclusive_group === 'ems_massage' && (
                            <span className="badge-excl">Kabin-kizárás</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bk-cart-footer">
              <div className="bk-cart-summary">
                <ShoppingBag size={18} />
                <div>
                  <div><strong>{selectedServiceIds.length} kezelés</strong> • {totalDuration} perc</div>
                  <div className="cart-sub">
                    Összesen: <strong>{totalPrice.toLocaleString('hu-HU')} Ft</strong>
                    {estimatedPoints > 0 && ` (+${estimatedPoints} pont)`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                data-testid="booking-to-calendar-btn"
                className="bk-primary-btn"
                disabled={selectedServiceIds.length === 0}
                onClick={() => setStep('calendar')}
              >
                Időpontot választok →
              </button>
            </div>
          </div>
        )}

        {/* 3. LÉPÉS: NAPTÁR (Ünnepnapok ZÖLD, Szabadság PIROS, Kiemelt ARANY) & IDŐSÁVOK */}
        {step === 'calendar' && (
          <div className="bk-calendar-step">
            <div className="bk-cal-legend">
              <span className="leg-item"><i className="dot open" /> Foglalható</span>
              <span className="leg-item"><i className="dot gold" /> Kiemelt nap (Lézer/Esztétika)</span>
              <span className="leg-item"><i className="dot green" /> Ünnepnap</span>
              <span className="leg-item"><i className="dot red" /> Szabadság</span>
            </div>

            {selectedServices.some((s) => s.schedule_mode === 'specific_dates') && (
              <div className="bk-special-tip">
                💡 A kiválasztott kezelés kizárólag a naptárban <strong>arany színnel jelölt kiemelt napokon</strong> (lézer vasárnap / esztétika szombat) foglalható.
              </div>
            )}

            <div className="bk-cal-layout">
              <div className="bk-cal-box">
                <div className="bk-cal-nav">
                  <button
                    type="button"
                    onClick={() =>
                      setViewMonth((p) =>
                        p.month === 0 ? { year: p.year - 1, month: 11 } : { year: p.year, month: p.month - 1 }
                      )
                    }
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <strong>{viewMonth.year}. {HU_MONTHS[viewMonth.month]}</strong>
                  <button
                    type="button"
                    onClick={() =>
                      setViewMonth((p) =>
                        p.month === 11 ? { year: p.year + 1, month: 0 } : { year: p.year, month: p.month + 1 }
                      )
                    }
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>

                <div className="bk-weekdays-row">
                  {HU_WEEKDAYS.map((wd) => <span key={wd}>{wd}</span>)}
                </div>

                <div className="bk-days-grid">
                  {calendarDays.map((cell, idx) => {
                    if (!cell) return <span key={`empty-${idx}`} className="bk-day-empty" />;
                    const meta = getDayMeta(cell.iso);
                    const isSelected = selectedDate === cell.iso;
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        title={meta.label}
                        data-testid={`cal-day-${cell.iso}`}
                        disabled={!meta.selectable}
                        className={`bk-day-cell kind-${meta.kind} ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleSelectDate(cell.iso)}
                      >
                        {cell.dayNum}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bk-slots-box">
                <h4>{selectedDate ? `Szabad időpontok (${selectedDate})` : 'Válassz egy napot a naptárból'}</h4>
                {loadingSlots ? (
                  <p className="bk-hint">Szabad sávok keresése...</p>
                ) : selectedDate && slots.length === 0 ? (
                  <p className="bk-hint-warn">{slotInfoMsg || 'Nincs szabad időpont ezen a napon.'}</p>
                ) : (
                  <div className="bk-slots-grid">
                    {slots.map((t) => (
                      <button
                        key={t}
                        type="button"
                        data-testid={`slot-btn-${t}`}
                        className={`bk-slot-btn ${selectedTime === t ? 'selected' : ''}`}
                        onClick={() => setSelectedTime(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="bk-step-actions">
              <button type="button" className="bk-secondary-btn" onClick={() => setStep('services')}>
                ← Kezelések módosítása
              </button>
              <button
                type="button"
                data-testid="booking-to-guest-btn"
                className="bk-primary-btn"
                disabled={!selectedDate || !selectedTime}
                onClick={() => setStep('guest')}
              >
                Tovább az adatokhoz →
              </button>
            </div>
          </div>
        )}

        {/* 4. LÉPÉS: VENDÉG ADATOK & RÖGZÍTÉS */}
        {step === 'guest' && (
          <form onSubmit={handleConfirmBooking} className="bk-guest-form">
            <div className="bk-review-card">
              <div><strong>Időpont:</strong> {selectedDate} • {selectedTime} ({totalDuration} perc)</div>
              <div><strong>Szakember:</strong> {staffList.find((s) => s.id === selectedStaffId)?.name}</div>
              <div><strong>Kezelések:</strong> {selectedServices.map((s) => s.name).join(', ')}</div>
              <div><strong>Összeg:</strong> {totalPrice.toLocaleString('hu-HU')} Ft</div>
            </div>

            <div className="bk-form-fields">
              <label>
                <span><User size={14} /> Teljes neved *</span>
                <input
                  type="text"
                  data-testid="booking-guest-name"
                  required
                  placeholder="pl. Kiss Anna"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                />
              </label>
              <label>
                <span>Telefonszámod *</span>
                <input
                  type="tel"
                  data-testid="booking-guest-phone"
                  required
                  placeholder="pl. 06 30 123 4567"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                />
              </label>
              <label>
                <span>E-mail címed (emlékeztetőkhöz) *</span>
                <input
                  type="email"
                  data-testid="booking-guest-email"
                  required
                  placeholder="pl. anna@email.hu"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                />
              </label>
              <label>
                <span>Megjegyzés (opcionális)</span>
                <textarea
                  rows={2}
                  placeholder="Bármilyen kérés vagy érzékenység..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>
            </div>

            <div className="bk-step-actions">
              <button type="button" className="bk-secondary-btn" onClick={() => setStep('calendar')}>
                ← Más időpontot választok
              </button>
              <button
                type="submit"
                data-testid="booking-submit-btn"
                className="bk-primary-btn"
                disabled={submitting}
              >
                {submitting ? 'Rögzítés folyamatban...' : 'Foglalás véglegesítése'}
              </button>
            </div>
          </form>
        )}

        {/* 5. LÉPÉS: SIKERES FOGLALÁS + GOOGLE VÉLEMÉNY ÖSZTÖNZÉS + NAPTÁR LETÖLTÉS */}
        {step === 'done' && confirmedBooking && (
          <div className="bk-done-screen" data-testid="booking-confirmed-screen">
            <div className="bk-done-icon">
              <CheckCircle2 size={44} />
            </div>
            <h3>Sikeres időpontfoglalás!</h3>
            <p>
              Visszaigazoló e-mailt küldtünk a(z) <strong>{guestEmail}</strong> címre, és az időpont előtt emlékeztetőket is fogsz kapni.
            </p>
            <div className="bk-done-details">
              <div><strong>Dátum:</strong> {confirmedBooking.bookingDate} • {confirmedBooking.startTime} – {confirmedBooking.endTime}</div>
              <div><strong>Szakember:</strong> {confirmedBooking.staffName}</div>
              <div><strong>Összeg:</strong> {Number(confirmedBooking.totalPrice).toLocaleString('hu-HU')} Ft</div>
            </div>

            <div className="bk-done-buttons">
              <button type="button" onClick={downloadIcs} className="bk-secondary-btn">
                <Download size={16} /> Mentés a naptáramba (.ics)
              </button>
              <a
                href={confirmedBooking.googleReviewUrl || LOYALTY_CONFIG.googleReviewUrl}
                target="_blank"
                rel="noreferrer"
                className="bk-google-review-btn"
              >
                <Star size={16} /> Google vélemény írása
              </a>
              <button type="button" onClick={onClose} className="bk-primary-btn">
                Vissza a főoldalra
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (standalone) {
    return <div className="booking-standalone-page">{content}</div>;
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="booking-modal-overlay">
          <motion.div
            className="booking-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            style={{ width: '100%', maxWidth: 920, zIndex: 2001 }}
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
          >
            {content}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default BookingModal;
