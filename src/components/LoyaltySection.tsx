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
            <span>Százszorszép Klub • Alap, Ezüst, Arany, Platina</span>
          </div>
          <h2 className="section-title">Százszorszép Hűségkártya</h2>
          <p className="section-description">
            Értékeljük a hűségedet! Csatlakozz ingyenesen a Százszorszép Klubhoz, gyűjts hűségpontokat
            kozmetikai kezeléseid után (<strong>1 pont = 1 Ft</strong>), lépj szintet és élvezd a születésnapi ajándékpontokat!
          </p>
        </div>

        <div className="loyalty-cta-banner glass">
          <div className="cta-content">
            <div className="cta-text-group">
              <span className="cta-badge">Digitális Pontgyűjtő Kártya</span>
              <h3 className="cta-heading">Lépj be a Százszorszép Klubba még ma!</h3>
              <p className="cta-sub">
                Kövesd egyenlegedet, szintbónuszaidat és foglalásaidat egyetlen érintéssel a telefonodon – műanyag kártya nélkül.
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
              <span>1 pont = 1 Ft beváltási érték</span>
            </div>
            <div className="trust-item">
              <ShieldCheck size={16} />
              <span>4 exkluzív klubszint (Platináig)</span>
            </div>
            <div className="trust-item">
              <Gift size={16} />
              <span>Éves születésnapi pontajándék</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default LoyaltySection;
