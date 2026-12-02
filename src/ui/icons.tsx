import type { MachineState } from '../sim/model';

const S = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Icon = {
  plant: () => <svg {...S}><rect x="2" y="9" width="5" height="6" rx="1" /><rect x="10" y="9" width="5" height="6" rx="1" /><rect x="18" y="9" width="4" height="6" rx="1" /><path d="M7 12h3M15 12h3" /></svg>,
  dash: () => <svg {...S}><path d="M3 20h18" /><rect x="5" y="11" width="3" height="7" /><rect x="10.5" y="7" width="3" height="11" /><rect x="16" y="4" width="3" height="14" /></svg>,
  alert: () => <svg {...S}><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17h.01" /></svg>,
  report: () => <svg {...S}><path d="M6 2h9l4 4v16H6z" /><path d="M9 12h7M9 16h7M9 8h3" /></svg>,
  path: () => <svg {...S}><circle cx="5" cy="12" r="2.5" /><circle cx="19" cy="6" r="2.5" /><circle cx="19" cy="18" r="2.5" /><path d="M7.3 11 16.7 7M7.3 13l9.4 4" /></svg>,
  price: () => <svg {...S}><path d="M3 12V4h8l10 10-8 8L3 12Z" /><circle cx="7.5" cy="8.5" r="1.5" /></svg>,
  more: () => <svg {...S}><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></svg>,
};

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="var(--ink)" />
      <path d="M6 20h5l3-8 4 12 3-7h5" fill="none" stroke="var(--panel-2)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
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
    case 'filler':
      return <svg {...p} className="icon" aria-hidden="true"><path d="M2 30h164" /><rect x="60" y="2" width="48" height="12" rx="3" /><path d="M70 14v6M84 14v6M98 14v6" />{[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={50 + i * 12} y={20} width={7} height={10} rx={2} />)}</svg>;
    case 'capper':
      return <svg {...p} className="icon" aria-hidden="true"><path d="M2 30h164" /><circle cx="84" cy="12" r="9" /><path d="M84 3v18M75 12h18" />{[0, 1, 2, 3, 4].map((i) => <rect key={i} x={56 + i * 12} y={20} width={7} height={10} rx={2} />)}</svg>;
    case 'conveyor':
      return <svg {...p} className="icon" aria-hidden="true"><rect x="6" y="18" width="156" height="10" rx="5" /><circle cx="14" cy="23" r="3" /><circle cx="154" cy="23" r="3" /><circle cx="154" cy="23" r="7" strokeDasharray="2 2" />{[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x={30 + i * 17} y={8} width={7} height={10} rx={2} />)}</svg>;
    case 'labeller':
      return <svg {...p} className="icon" aria-hidden="true"><path d="M2 30h164" /><circle cx="70" cy="11" r="8" /><circle cx="70" cy="11" r="3" /><path d="M78 11h14v9" />{[0, 1, 2, 3, 4].map((i) => <rect key={i} x={56 + i * 12} y={20} width={7} height={10} rx={2} />)}</svg>;
    default:
      return <svg {...p} className="icon" aria-hidden="true"><path d="M2 30h164" /><path d="M64 30V12l20-8 20 8v18" /><path d="M64 12h40M84 4v26" /></svg>;
  }
}
