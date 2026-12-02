import { useEffect, useMemo, useRef, useState } from 'react';
import { useSim } from './sim/useSim';
import { LINE_NAME, SCENARIOS, type Alert, type ScenarioId } from './sim/model';
import { Icon, Logo } from './ui/icons';
import { dayDate, hhmmss } from './ui/format';
import PlantView from './views/PlantView';
import Dashboard from './views/Dashboard';
import Alerts from './views/Alerts';
import Report from './views/Report';
import DataPath from './views/DataPath';
import type { ViewProps } from './views/types';

type Route = 'plant' | 'dashboard' | 'alerts' | 'report' | 'path';
const ROUTES: { id: Route; label: string; icon: () => React.ReactElement }[] = [
  { id: 'plant', label: 'Plant', icon: Icon.plant },
  { id: 'dashboard', label: 'Dashboard', icon: Icon.dash },
  { id: 'alerts', label: 'Alerts', icon: Icon.alert },
  { id: 'report', label: 'Report', icon: Icon.report },
  { id: 'path', label: 'Data path', icon: Icon.path },
];

const readRoute = (): Route => {
  const h = window.location.hash.replace('#', '') as Route;
  return ROUTES.some((r) => r.id === h) ? h : 'plant';
};

const params = new URLSearchParams(window.location.search);
const preparedFor = params.get('for') ?? (import.meta.env.VITE_PREPARED_FOR || null);
// Presenter's WhatsApp for the cover, set at build time (VITE_WHATSAPP="+62 ..."), never in code.
const whatsapp: string | null = import.meta.env.VITE_WHATSAPP || null;
const waDigits = whatsapp ? whatsapp.replace(/\D/g, '') : '';
const presenterButton = params.has('presenter');

export default function App() {
  const { snap, send, history } = useSim();
  const [route, setRoute] = useState<Route>(readRoute);
  const [drawer, setDrawer] = useState(false);
  const [cover, setCover] = useState(!params.has('nocover'));
  const [toasts, setToasts] = useState<Alert[]>([]);
  const [moreOpen, setMoreOpen] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = (r: Route) => { window.location.hash = r; setRoute(r); setMoreOpen(false); };

  // toasts for alerts raised since the app opened
  useEffect(() => {
    if (!snap) return;
    if (!seen.current) { seen.current = new Set(snap.alerts.map((a) => a.id)); return; }
    const fresh = snap.alerts.filter((a) => a.state === 'active' && !seen.current!.has(a.id));
    if (fresh.length) {
      fresh.forEach((a) => seen.current!.add(a.id));
      setToasts((t) => [...fresh, ...t].slice(0, 3));
      fresh.forEach((a) => setTimeout(() => setToasts((t) => t.filter((x) => x.id !== a.id)), 7000));
    }
  }, [snap]);

  // presenter: long press on the logo, or the P key
  const press = useRef<number | undefined>(undefined);
  const holdProps = {
    onPointerDown: () => { press.current = window.setTimeout(() => setDrawer(true), 550); },
    onPointerUp: () => window.clearTimeout(press.current),
    onPointerLeave: () => window.clearTimeout(press.current),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'p' || e.key === 'P') setDrawer((d) => !d);
      if (e.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const startScenario = (id: ScenarioId) => {
    send({ type: 'scenario', id });
    setDrawer(false);
    const to: Partial<Record<ScenarioId, Route>> = { S1: 'plant', S2: 'plant', S3: 'plant', S4: 'path', S5: 'plant', S6: 'report' };
    if (to[id]) go(to[id]!);
  };

  const active = snap ? snap.alerts.filter((a) => a.state === 'active') : [];
  const faults = active.some((a) => a.severity === 'fault');
  const props: ViewProps | null = useMemo(() => (snap ? { snap, send, history } : null), [snap, send, history]);

  if (!snap || !props) return <div className="cover"><div className="cover-card"><Logo /><p style={{ marginTop: 16 }}>Starting the line simulator…</p></div></div>;

  const view = {
    plant: <PlantView {...props} />,
    dashboard: <Dashboard {...props} />,
    alerts: <Alerts {...props} />,
    report: <Report {...props} />,
    path: <DataPath {...props} />,
  }[route];

  const badge = active.length ? <span className={`badge ${faults ? '' : 'warn'}`}>{active.length}</span> : null;
  const rate = snap.warp ?? snap.speed;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand" {...holdProps} title="Long-press for presenter controls">
          <Logo />
          <div><b>Line Monitor</b><span>Coal conveyor system</span></div>
        </div>
        {ROUTES.map((r) => (
          <button key={r.id} className="nav-btn" aria-current={route === r.id ? 'page' : undefined} onClick={() => go(r.id)}>
            <r.icon />{r.label}{r.id === 'alerts' && badge}
          </button>
        ))}
        <div className="sidebar-foot">Demo with simulated data. No real plant is connected.</div>
      </aside>

      <header className="topbar">
        <div className="brand-m" {...holdProps}><Logo size={26} /> Coal line</div>
        <div className="line-name hide-m">{LINE_NAME} · {snap.kpis.shiftName}</div>
        <div className="spacer" />
        <span className="hand-tag hide-m">simulated data</span>
        <div className="clock"><span className="muted small hide-m">{dayDate(snap.now)}</span><span className="t num">{hhmmss(snap.now)}</span></div>
        {rate !== 1 && <span className={`pill ${snap.warp ? 'warp' : ''}`}>{rate}× time</span>}
        {snap.path.online
          ? <span className="pill on"><span aria-hidden="true">●</span> Live</span>
          : <span className="pill off"><span aria-hidden="true">◌</span> Offline, buffering</span>}
        {presenterButton && <button className="btn" onClick={() => setDrawer(true)}>Presenter</button>}
      </header>

      <main className="main">
        {snap.scenario !== 'S1' && <div className="note" role="status"><b>{SCENARIOS.find((s) => s.id === snap.scenario)!.name}:</b> <span>{snap.scenarioNote}</span></div>}
        {view}
      </main>

      <nav className="tabbar" aria-label="Screens">
        {ROUTES.slice(0, 4).map((r) => (
          <button key={r.id} aria-current={route === r.id ? 'page' : undefined} onClick={() => go(r.id)}>
            <r.icon />{r.label}{r.id === 'alerts' && badge}
          </button>
        ))}
        <button aria-current={route === 'path' ? 'page' : undefined} onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen}>
          <Icon.more />More
        </button>
      </nav>
      {moreOpen && (
        <>
          <div className="drawer-bg" onClick={() => setMoreOpen(false)} />
          <div className="drawer" style={{ top: 'auto', height: 'auto', width: '100%', borderLeft: 0, borderTop: '1px solid var(--line)' }}>
            <button className="nav-btn" onClick={() => go('path')}><Icon.path />Data path</button>
            <button className="nav-btn" onClick={() => { setMoreOpen(false); setDrawer(true); }}><Icon.more />Presenter controls</button>
          </div>
        </>
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((a) => (
          <div key={a.id} className={`toast ${a.severity}`} onClick={() => { go('alerts'); setToasts((t) => t.filter((x) => x.id !== a.id)); }}>
            <b>{a.message}</b>
            <span className="small muted">{hhmmss(a.raisedAt)} · WhatsApp and email sent to the maintenance team</span>
          </div>
        ))}
      </div>

      {drawer && (
        <>
          <div className="drawer-bg" onClick={() => setDrawer(false)} />
          <aside className="drawer" aria-label="Presenter controls">
            <div className="card-head"><h2>Presenter controls</h2><button className="btn" onClick={() => setDrawer(false)}>Close</button></div>
            <p className="small muted" style={{ margin: 0 }}>Each scenario opens the screen that tells its part of the story. Press P to open this panel on a laptop.</p>
            {SCENARIOS.map((s) => (
              <button key={s.id} className="scn" aria-pressed={snap.scenario === s.id} onClick={() => startScenario(s.id)}>
                <b>{s.id}</b><span>{s.name}</span><small>{s.short}</small>
              </button>
            ))}
            <div>
              <h3 style={{ marginBottom: 8 }}>Clock speed</h3>
              <div className="seg" role="group" aria-label="Clock speed">
                {[1, 10, 60].map((n) => <button key={n} aria-pressed={snap.speed === n} onClick={() => send({ type: 'speed', speed: n })}>{n}×</button>)}
              </div>
            </div>
            <button className="btn" onClick={() => { send({ type: 'reset' }); setToasts([]); seen.current = null; setDrawer(false); go('plant'); }}>Reset the story</button>
          </aside>
        </>
      )}

      {cover && (
        <div className="cover">
          <div className="cover-card">
            <Logo size={40} />
            <span className="hand-tag">live demo</span>
            <h1>See the line live, get warned before it fails<span className="dot">.</span></h1>
            <p>A working demo of the plant data layer: live status of a coal conveyor from ROM hopper to barge, throughput, early warnings before a bearing, chute or belt fails, and a weekly report, on desktop and phone.</p>
            <div className="row">
              <button className="btn primary" onClick={() => setCover(false)}>Open the demo</button>
              <span className="tagline">Demo with simulated data</span>
            </div>
            {preparedFor && <p className="cover-line small">Prepared for {preparedFor}</p>}
            {whatsapp && (
              <a className="wa-link" href={`https://wa.me/${waDigits}?text=${encodeURIComponent('Halo Calvin, saya baru saja melihat demo Line Monitor untuk conveyor batubara. Boleh ngobrol lebih lanjut?')}`} target="_blank" rel="noopener noreferrer">
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3 1 2.5c.1.2 1.7 2.6 4.1 3.6 1.5.7 2.1.7 2.9.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z"/></svg>
                <span>WhatsApp Calvin <b className="num">{whatsapp}</b></span>
              </a>
            )}
            <div className="wordmark" aria-label="Calvin Fernando">Calvin<br />Fernando<span className="dot">.</span></div>
          </div>
        </div>
      )}
    </div>
  );
}
