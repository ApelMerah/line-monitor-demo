import type { MachineState } from '../sim/model';

const S = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Icon = {
  plant: () => <svg {...S}><rect x="2" y="9" width="5" height="6" rx="1" /><rect x="10" y="9" width="5" height="6" rx="1" /><rect x="18" y="9" width="4" height="6" rx="1" /><path d="M7 12h3M15 12h3" /></svg>,
  dash: () => <svg {...S}><path d="M3 20h18" /><rect x="5" y="11" width="3" height="7" /><rect x="10.5" y="7" width="3" height="11" /><rect x="16" y="4" width="3" height="14" /></svg>,
  alert: () => <svg {...S}><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17h.01" /></svg>,
  report: () => <svg {...S}><path d="M6 2h9l4 4v16H6z" /><path d="M9 12h7M9 16h7M9 8h3" /></svg>,
  path: () => <svg {...S}><circle cx="5" cy="12" r="2.5" /><circle cx="19" cy="6" r="2.5" /><circle cx="19" cy="18" r="2.5" /><path d="M7.3 11 16.7 7M7.3 13l9.4 4" /></svg>,
  more: () => <svg {...S}><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></svg>,
};

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="var(--logo-bg, var(--brand))" />
      <path d="M6 20h5l3-8 4 12 3-7h5" fill="none" stroke="var(--logo-fg, var(--brand-ink))" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const WORD: Record<MachineState | 'stale', string> = { running: 'Running', idle: 'Idle', warning: 'Warning', fault: 'Fault', offline: 'Offline', stale: 'No data' };
export function StateChip({ state }: { state: MachineState | 'stale' }) {
  return <span className={`state ${state}`}><i aria-hidden="true" />{WORD[state]}</span>;
}

/** Small side-view drawings of each machine, in one line weight. */
export function MachineIcon({ type }: { type: string }) {
  const p = { width: 168, height: 34, viewBox: '0 0 168 34', fill: 'none', stroke: 'var(--muted)', strokeWidth: 1.4 };
  switch (type) {
    case 'feeder':
      return <svg {...p} className="icon" aria-hidden="true"><path d="M2 32h164" /><path d="M40 4h52l-14 16H54Z" /><rect x="44" y="22" width="90" height="6" rx="3" /><circle cx="48" cy="25" r="2" /><circle cx="130" cy="25" r="2" /><path d="M58 2l4 2M70 1l2 3M82 2l-2 2" /></svg>;
    case 'crusher':
      return <svg {...p} className="icon" aria-hidden="true"><path d="M2 32h164" /><path d="M62 2h44l-8 10H70Z" /><circle cx="76" cy="20" r="7" /><circle cx="92" cy="20" r="7" /><path d="M76 13v14M92 13v14" /><path d="M78 30h12" /></svg>;
    case 'conveyor':
      return <svg {...p} className="icon" aria-hidden="true"><rect x="6" y="18" width="156" height="10" rx="5" /><circle cx="14" cy="23" r="3" /><circle cx="154" cy="23" r="3" /><circle cx="154" cy="23" r="7" strokeDasharray="2 2" /><path d="M30 18c6-6 14-6 20 0M70 18c6-6 14-6 20 0M110 18c6-6 14-6 20 0" /></svg>;
    case 'loader':
      return <svg {...p} className="icon" aria-hidden="true"><path d="M40 4l70 6v4l-70-4Z" /><path d="M60 8v24M54 32h12" /><path d="M110 14v6" /><path d="M86 24h72l-6 8H92Z" /><path d="M2 32h40" strokeDasharray="3 3" /></svg>;
    default:
      return <svg {...p} className="icon" aria-hidden="true"><path d="M2 30h164" /><path d="M64 30V12l20-8 20 8v18" /><path d="M64 12h40M84 4v26" /></svg>;
  }
}
