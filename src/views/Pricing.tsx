import { rp } from '../ui/format';

// Same figures and formulas as the pilot SOW (12-week pilot, running costs v2).
const RATE = 1.5; // Rp jt per hour
const HOURS = 96;
const PILOT = HOURS * RATE * 0.5;
const CLOUD = 2; // Rp jt per site per month: buffer over the AWS Jakarta list price (~0.72)
const WHATSAPP = (900 * 366.65) / 1e6; // 900 utility messages at Qontak's IDR rate
const DATA4G = 1.11 / 12; // Telkomsel Halo Optima 100K, only if the plant has no outbound path
const VISITS = 0.5 / 3; // one site visit a quarter
const CASH = CLOUD + WHATSAPP + DATA4G + VISITS;
const CONTINGENCY = CASH * 0.1;
const SUPPORT = 4 * RATE;
const COST = CASH + CONTINGENCY + SUPPORT;
const PILOT_EXTRAS = CLOUD * 3 + 4 * 0.5; // cloud for 3 months + 4 site visits
const MARGIN = 0.4;
const PRICE = COST / (1 - MARGIN);
const SETUP = 24 * RATE;

export default function Pricing() {
  return (
    <div>
      <div className="card-head" style={{ marginBottom: 14 }}>
        <div><h1>What the customer pays</h1><div className="small muted">A paid pilot on one line, then a monthly service per site.</div></div>
      </div>
      <div className="price-grid">
        <div className="card">
          <h2>12-week pilot, one line</h2>
          <div className="price num">{rp(PILOT, 0)}</div>
          <div className="muted">plus about {rp(PILOT_EXTRAS, 0)} of cloud and site visits, and the gateway, all at cost</div>
          <div className="formula">{HOURS} hours × {rp(RATE)} per hour × 50% pilot rate = {rp(PILOT, 0)}</div>
          <p className="small muted">Full rate would be {rp(HOURS * RATE, 0)}. If the customer moves to the monthly service, the pilot fee is credited against the first invoices.</p>
        </div>
        <div className="card">
          <h2>Monthly service, per site</h2>
          <div className="price num">{rp(PRICE)}</div>
          <div className="muted">per site per month, with a {MARGIN * 100}% margin</div>
          <table className="costs">
            <tbody>
              <tr><td>Cloud (database, storage, backups)</td><td className="num">{rp(CLOUD, 2)}</td></tr>
              <tr><td>WhatsApp and email alerts</td><td className="num">{rp(WHATSAPP, 2)}</td></tr>
              <tr><td>4G data, if needed</td><td className="num">{rp(DATA4G, 2)}</td></tr>
              <tr><td>Site visits, one a quarter</td><td className="num">{rp(VISITS, 2)}</td></tr>
              <tr><td>Contingency, 10%</td><td className="num">{rp(CONTINGENCY, 2)}</td></tr>
              <tr><td>Support and monitoring, 4 hours</td><td className="num">{rp(SUPPORT)}</td></tr>
              <tr><td><b>Cost</b></td><td className="num"><b>{rp(COST, 2)}</b></td></tr>
            </tbody>
          </table>
          <div className="formula">{rp(COST, 2)} ÷ (1 − {MARGIN}) = {rp(PRICE)}</div>
          <p className="small muted">Each further site adds a one-time setup of {rp(SETUP, 0)} (24 hours) plus its gateway.</p>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>For the integrator</h2>
        <p style={{ marginBottom: 0 }}>Ten sites on the monthly service bring in about <b className="num">{rp(PRICE * 10 * 12, 0)}</b> a year in recurring revenue, on lines the integrator has already built.</p>
        <div className="formula">{rp(PRICE)} × 10 sites × 12 months = {rp(PRICE * 120, 0)}</div>
      </div>
    </div>
  );
}
