import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Sparkles,
  QrCode,
  Gift,
  KeyRound,
  Copy,
  Check,
  ShieldCheck,
  Smartphone,
  RotateCcw,
} from 'lucide-react';
import logoFektetett from '../assets/logo_fektetett.svg';
import './LegalPages.css';

export const AdminGuide: React.FC = () => {
  const [copiedKey, setCopiedKey] = useState<'card' | 'admin' | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://szazszorszep-kozmetika.hu';
  const cardUrl = `${origin}/kartya`;
  const adminUrl = `${origin}/admin`;

  const copyLink = async (kind: 'card' | 'admin', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // Fallback
    }
  };

  return (
    <div className="legal-page-wrapper">
      <div className="legal-container">
        <div className="legal-top-nav">
          <a href="/admin" className="back-btn" title="Vissza a Szalon Adminba">
            <ArrowLeft size={16} />
            <span>Vissza az Adminba</span>
          </a>
          <a href="/" className="legal-nav-logo">
            <img src={logoFektetett} alt="Százszorszép Kozmetika" className="legal-logo-img" />
          </a>
        </div>

        <header className="legal-header text-center">
          <div className="legal-badge">
            <BookOpen size={14} />
            <span>Szalon Kézikönyv</span>
          </div>
          <h1 className="legal-title">Hűségprogram Használati Útmutató</h1>
          <p className="legal-subtitle">
            Egyszerű, lépésről lépésre felépített szalon-útmutató Rékának és a csapatnak. Mentsd el ezt az oldalt a telefonod könyvjelzői közé!
          </p>
        </header>

        <div className="legal-sections-grid">
          {/* Gyors linkek */}
          <div className="legal-card glass">
            <div className="legal-card-num">00</div>
            <h2 className="legal-card-title">A két legfontosabb link</h2>
            <p className="legal-card-text">
              A Hűségprogram jelenleg rejtett béta módban fut: a nyilvános főoldal menüjében és láblécében még nem látszik, csak az alábbi két közvetlen címen érhető el.
            </p>
            <div className="legal-info-list">
              <div className="legal-info-item" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <ShieldCheck size={16} className="info-icon" />
                  <div>
                    <strong>Szalon Admin (Neked):</strong>{' '}
                    <a href="/admin" style={{ wordBreak: 'break-all' }}>{adminUrl}</a>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyLink('admin', adminUrl)}
                  style={{
                    border: '1px solid #d4af37',
                    background: '#fdf8ea',
                    color: '#714921',
                    borderRadius: 999,
                    padding: '6px 12px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  {copiedKey === 'admin' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === 'admin' ? 'Kimásolva!' : 'Másolás'}
                </button>
              </div>

              <div className="legal-info-item" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <QrCode size={16} className="info-icon" />
                  <div>
                    <strong>Vendég Hűségkártya (Vendégeknek):</strong>{' '}
                    <a href="/kartya" style={{ wordBreak: 'break-all' }}>{cardUrl}</a>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyLink('card', cardUrl)}
                  style={{
                    border: '1px solid #d4af37',
                    background: '#fdf8ea',
                    color: '#714921',
                    borderRadius: 999,
                    padding: '6px 12px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  {copiedKey === 'card' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === 'card' ? 'Kimásolva!' : 'Másolás'}
                </button>
              </div>
            </div>
          </div>

          {/* 01 */}
          <div className="legal-card glass">
            <div className="legal-card-num">01</div>
            <h2 className="legal-card-title">Első belépés és saját PIN átírása</h2>
            <ul className="legal-bullet-list">
              <li>
                <strong>Belépés:</strong> Nyisd meg az <a href="/admin">Admin oldalt</a>, válaszd ki a neved (<strong>Sikó Réka</strong>), írd be a 4 jegyű PIN kódod, majd nyomj a <em>Belépés a Szalonba</em> gombra.
              </li>
              <li>
                <strong>Saját PIN átírása:</strong> Lépj át felül a <strong>Szalon &amp; E-mailek</strong> fülre → <strong>Csapat</strong> → a neved mellett kattints a <strong>Szerkesztés</strong> gombra → adj meg egy saját 4 jegyű kódot → <strong>Mentés</strong>. (Ugyanitt Csilla és Vivi kódját is bármikor módosíthatod.)
              </li>
              <li>
                <strong>Első adatbázis ellenőrzés (csak egyszer kell):</strong> Ha belépéskor üres a rendszer vagy hibát jelezne, a <strong>Szalon &amp; E-mailek</strong> fül alján nyisd le a <em>Rendszer</em> részt, és kattints egyszer az <strong>Adatbázis ellenőrzése</strong> gombra.
              </li>
            </ul>
          </div>

          {/* 02 */}
          <div className="legal-card glass">
            <div className="legal-card-num">02</div>
            <h2 className="legal-card-title">Vendég regisztrálása (telefonon vagy a pultnál)</h2>
            <ul className="legal-bullet-list">
              <li>
                <strong>A) A vendég csinálja a saját telefonján (ajánlott):</strong> Nyissa meg a <code>/kartya</code> linket, kattintson az <strong>Új kártya</strong> fülre, adja meg a nevét, telefonszámát, e-mail címét (ha szeretne születésnapi +500 pontot, a születési dátumot is), válasszon 4 jegyű PIN-t, pipálja ki az Adatkezelést → <em>Csatlakozom a Hűségprogramhoz</em>.
              </li>
              <li>
                <strong>B) Te veszed fel neki a pultnál:</strong> A <strong>Hűségpult</strong> fülön jobb felül kattints az <strong>Új vendég felvétele</strong> gombra, töltsd ki az adatait egy 4 jegyű PIN-nel → <em>Hűségkártya létrehozása</em>.
              </li>
            </ul>
            <div className="legal-highlight-box">
              <Smartphone size={18} style={{ flexShrink: 0 }} />
              <span>
                <strong>Fontos tipp a vendégnek, hogy mindig megjegyezze a telefonja:</strong> Ha Messengerből vagy Instagramról nyitotta meg a kártyát, válassza a <em>„Megnyitás böngészőben (Safari / Chrome)”</em> lehetőséget, és tegye ki a <strong>Kezdőképernyőre</strong>! Így 1 évig belépve marad, és legközelebb egyből az egyenlege + a QR-csippantója nyílik meg.
              </span>
            </div>
          </div>

          {/* 03 */}
          <div className="legal-card glass">
            <div className="legal-card-num">03</div>
            <h2 className="legal-card-title">Pont jóváírása kezelés után (3 kattintás)</h2>
            <ul className="legal-bullet-list">
              <li>
                <strong>1. Vendég megnyitása:</strong> A <strong>Hűségpult</strong> fülön olvasd be a telefonján a QR-kódot (<em>QR Beolvasás</em>), vagy keress rá névre / telefonszámra, esetleg bökj rá a lenti kártyájára.
              </li>
              <li>
                <strong>2. Kezelés kiválasztása:</strong> Az <strong>1. Pont jóváírás (100 Ft = 1 pont)</strong> résznél válaszd ki a kezelést — az ára automatikusan beugrik.
              </li>
              <li>
                <strong>3. Ténylegesen fizetett összeg ellenőrzése:</strong> Ha kedvezményt kapott vagy részben ponttal fizetett, írd át az összeget arra a forintra, amit ténylegesen kifizetett. A rendszer alul zölden kiírja, hány pont jár érte → nyomj a <strong>Pont jóváírása</strong> gombra!
              </li>
            </ul>
          </div>

          {/* 04 */}
          <div className="legal-card glass">
            <div className="legal-card-num">04</div>
            <h2 className="legal-card-title">Pont beváltása (kedvezmény adása)</h2>
            <ul className="legal-bullet-list">
              <li>
                A vendég adatlapján görgess a <strong>2. Pont beváltás (min. 10 000 Ft-os kezelés, max. 50%)</strong> dobozhoz.
              </li>
              <li>
                Válaszd ki, melyik kezelésre váltja be. (Ha a kezelés 10 000 Ft alatti, vagy Dióda lézer / Esztétika, a rendszer automatikusan jelzi és letiltja.)
              </li>
              <li>
                Nyomj a <strong>Max (...)</strong> gombra (vagy írd be a kívánt pontot), majd nyomj a <strong>Beváltás</strong> gombra! A rendszer automatikusan a legrégebben lejáró pontokat vonja le először.
              </li>
              <li>
                <strong>Ha maradt fizetendő rész:</strong> A fennmaradó, valóban kifizetett összeget utána az <em>1. Pont jóváírás</em> dobozba írd be, hogy arra továbbra is kapjon új pontokat!
              </li>
            </ul>
          </div>

          {/* 05 */}
          <div className="legal-card glass">
            <div className="legal-card-num">05</div>
            <h2 className="legal-card-title">Javítások, elfelejtett PIN és e-mailek</h2>
            <ul className="legal-bullet-list">
              <li>
                <RotateCcw size={13} style={{ verticalAlign: 'middle' }} /> <strong>Elütötted? (Sztornó):</strong> A vendég adatlapja alján a <em>Ponttörténetben</em> kattints a hibás tétel mellett a piros <strong>Sztornó</strong> gombra — pontosan visszavonja.
              </li>
              <li>
                <Sparkles size={13} style={{ verticalAlign: 'middle' }} /> <strong>Kézi pontkorrekció:</strong> Ugyanott lenyitható a <em>Kézi pontkorrekció (Főadmin)</em> gomb, amivel +/- pontot adhatsz meg rövid indoklással.
              </li>
              <li>
                <KeyRound size={13} style={{ verticalAlign: 'middle' }} /> <strong>Elfelejtett vendég PIN:</strong> Kattints a vendég adatlapján a <em>Vendég PIN megnézése</em> gombra.
              </li>
              <li>
                <strong>Kiküldött e-mailek ellenőrzése:</strong> A <strong>Szalon &amp; E-mailek → E-mailek</strong> fül alatt a <em>Megnézem</em> gombbal minden vendéglevelet ellenőrizhetsz.
              </li>
            </ul>
          </div>

          {/* 06 */}
          <div className="legal-card glass">
            <div className="legal-card-num">06</div>
            <h2 className="legal-card-title">Gyors puska a szabályokhoz (ha a vendég kérdez)</h2>
            <div className="legal-highlight-box" style={{ marginBottom: 8 }}>
              <Gift size={18} style={{ flexShrink: 0 }} />
              <span>
                <strong>Alapképlet:</strong> Minden kifizetett <strong>100 Ft = 1 pont</strong> · Beváltáskor <strong>1 pont = 5 Ft kedvezmény</strong>.
              </span>
            </div>
            <ul className="legal-bullet-list">
              <li><strong>Kizárt kezelések:</strong> Dióda lézer, Esztétikai kezelések és otthoni termékek után nem jár pont, és pont sem váltható be rájuk.</li>
              <li><strong>Beváltási korlát:</strong> Minimum 10 000 Ft-os kozmetikai kezelésre váltható be, legfeljebb a kezelés árának 50%-áig.</li>
              <li><strong>Érvényesség:</strong> Kezelési pontok 24 hónapig érvényesek; a legrégebbiek fogynak el először.</li>
              <li><strong>Születésnapi meglepetés:</strong> Pontosan a születésnapján kap +500 ajándékpontot (2 500 Ft), amely 60 napig érvényes.</li>
              <li><strong>3 szint visszasorolás nélkül:</strong> Alapszint (0–1 999 gyűjtőpont), Arany (2 000–4 999), Prémium VIP (5 000+). A már elért szint soha nem csökken!</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminGuide;
