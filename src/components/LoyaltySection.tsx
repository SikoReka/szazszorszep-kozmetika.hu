import React from 'react';
import { Sparkles, Gift, ArrowRight, ShieldCheck, CheckCircle2 } from 'lucide-react';
import './LoyaltySection.css';

export const LoyaltySection: React.FC = () => {
  return (
    <section id="loyalty" className="section loyalty-section">
      <div className="container">
        <div className="loyalty-header-block text-center">
          <div className="luxury-pill">
            <Sparkles size={14} />
            <span>A törődés, ami visszatér hozzád • Alap, Arany, Prémium VIP</span>
          </div>
          <h2 className="section-title">Százszorszép Hűségprogram</h2>
          <p className="section-description">
            Minden <strong>100 Ft</strong> kifizetett kozmetikai kezelés után <strong>1 gyűjtőpont</strong> jár,
            amelyet <strong>5 Ft kedvezményként</strong> válthatsz be! Gyűjts 24 hónapos érvényességgel, lépj
            szintet örökre, és élvezd az éves <strong>500 pontos (2 500 Ft)</strong> születésnapi ajándékot.
          </p>
        </div>

        <div className="loyalty-cta-banner glass">
          <div className="cta-content">
            <div className="cta-text-group">
              <span className="cta-badge">Digitális Hűségkártya</span>
              <h3 className="cta-heading">Lépj be a Százszorszép Hűségprogramba még ma!</h3>
              <p className="cta-sub">
                Kövesd elérhető pontjaidat, lejárati dátumaidat, szintedet és foglalásaidat egyetlen érintéssel a telefonodon.
              </p>
            </div>
            <div className="cta-btn-group">
              <a href="/kartya" className="open-card-btn">
                <span>Hűségkártyám Megnyitása</span>
                <ArrowRight size={18} className="btn-arrow-icon" />
              </a>
            </div>
          </div>

          <div className="cta-trust-row">
            <div className="trust-item">
              <CheckCircle2 size={16} />
              <span>100 Ft = 1 pt • 1 pt = 5 Ft kedvezmény</span>
            </div>
            <div className="trust-item">
              <ShieldCheck size={16} />
              <span>Elért szinted sosem vész el</span>
            </div>
            <div className="trust-item">
              <Gift size={16} />
              <span>500 születésnapi pont (2 500 Ft)</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default LoyaltySection;
