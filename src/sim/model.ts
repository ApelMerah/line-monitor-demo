// Data model shared by the simulator and the screens.
// Shaped like the pilot database (assets, tags, readings, alerts) so the
// screens can later read real data without changes.

export type MachineState = 'running' | 'idle' | 'warning' | 'fault' | 'offline';
export type Quality = 'good' | 'stale' | 'bad';
export type Severity = 'warning' | 'fault';
export type AlertState = 'active' | 'acknowledged' | 'cleared';
export type ScenarioId = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6';
export type Range = '1h' | '24h' | '7d';

export interface Asset {
  id: string;
  name: string;
  type: string;
  line: string;
  /** Position in the plant view, in React Flow units. */
  position: { x: number; y: number };
  downstream: string[];
  /** Tag shown on the plant-view node. */
  keyTag: string;
}

export interface Tag {
  id: string;
  assetId: string;
  name: string;
  unit: string;
  /** Normal operating range. */
  normal: [number, number];
  /** Value used while running, before noise. */
  base: number;
  /** Standard deviation of noise around base. */
  noise: number;
  /** Alert when the value goes above (high) or below (low) this. */
  alert?: { high?: number; low?: number; label: string };
  decimals: number;
  /** Counters increase over time instead of hovering around base. */
  counter?: boolean;
}

export interface Reading {
  tagId: string;
  t: number; // sim epoch ms
  v: number;
  q: Quality;
}

export interface Alert {
  id: string;
  tagId: string;
  assetId: string;
  raisedAt: number;
  clearedAt?: number;
  value: number;
  threshold: number;
  message: string;
  severity: Severity;
  state: AlertState;
}

export interface DowntimeEvent {
  id: string;
  assetId: string;
  cause: string;
  start: number;
  end?: number;
}

export interface Kpis {
  shiftName: string;
  shiftStart: number;
  output: number;
  target: number;
  ratePerMin: number;
  availability: number;
  performance: number;
  quality: number;
  oee: number;
  downtimeMin: number;
}

export interface DaySummary {
  date: string; // YYYY-MM-DD
  output: number;
  target: number;
  oee: number;
  downtimeMin: number;
  alerts: number;
}

export interface PathStats {
  online: boolean;
  sent: number;
  buffered: number;
  bufferCapacity: number;
  flushing: boolean;
  lastDelivered: number;
}

export interface Snapshot {
  now: number;
  speed: number;
  warp: number | null;
  scenario: ScenarioId;
  scenarioNote: string;
  values: Record<string, { v: number; q: Quality; t: number }>;
  states: Record<string, MachineState>;
  kpis: Kpis;
  alerts: Alert[];
  downtime: DowntimeEvent[];
  days: DaySummary[];
  path: PathStats;
}

export const LINE_ID = 'line-1';

export const ASSETS: Asset[] = [
  { id: 'filler', name: 'Filler', type: 'filler', line: LINE_ID, position: { x: 0, y: 0 }, downstream: ['capper'], keyTag: 'filler.speed' },
  { id: 'capper', name: 'Capper', type: 'capper', line: LINE_ID, position: { x: 260, y: 0 }, downstream: ['conveyor-2'], keyTag: 'capper.torque' },
  { id: 'conveyor-2', name: 'Conveyor 2', type: 'conveyor', line: LINE_ID, position: { x: 520, y: 0 }, downstream: ['labeller'], keyTag: 'conveyor-2.bearing_de_temp' },
  { id: 'labeller', name: 'Labeller', type: 'labeller', line: LINE_ID, position: { x: 780, y: 0 }, downstream: ['case-packer'], keyTag: 'labeller.reject_rate' },
  { id: 'case-packer', name: 'Case packer', type: 'case packer', line: LINE_ID, position: { x: 1040, y: 0 }, downstream: [], keyTag: 'case-packer.cases_per_min' },
];

const t = (
  assetId: string, key: string, name: string, unit: string, base: number, noise: number,
  normal: [number, number], decimals: number, extra: Partial<Tag> = {},
): Tag => ({ id: `${assetId}.${key}`, assetId, name, unit, base, noise, normal, decimals, ...extra });

export const TAGS: Tag[] = [
  t('filler', 'speed', 'Speed', 'packs/min', 106, 1.5, [95, 120], 0),
  t('filler', 'fill_volume', 'Fill volume', 'ml', 500.5, 0.6, [498, 503], 1, { alert: { low: 497, high: 504, label: 'Fill volume out of range' } }),
  t('filler', 'motor_current', 'Motor current', 'A', 11.8, 0.25, [10, 13.5], 1),
  t('filler', 'motor_temp', 'Motor temperature', '°C', 58, 0.5, [50, 68], 1, { alert: { high: 75, label: 'Filler motor hot' } }),
  t('filler', 'count', 'Packs filled (shift)', 'packs', 0, 0, [0, 1e9], 0, { counter: true }),
  t('filler', 'rejects', 'Fill rejects (shift)', 'packs', 0, 0, [0, 1e9], 0, { counter: true }),

  t('capper', 'speed', 'Speed', 'packs/min', 106, 1.4, [95, 120], 0),
  t('capper', 'torque', 'Cap torque', 'N·cm', 165, 2.5, [150, 180], 0, { alert: { low: 145, high: 185, label: 'Cap torque out of range' } }),
  t('capper', 'motor_current', 'Motor current', 'A', 6.4, 0.15, [5.5, 7.5], 1),
  t('capper', 'motor_temp', 'Motor temperature', '°C', 54, 0.5, [45, 65], 1, { alert: { high: 72, label: 'Capper motor hot' } }),
  t('capper', 'count', 'Packs capped (shift)', 'packs', 0, 0, [0, 1e9], 0, { counter: true }),
  t('capper', 'rejects', 'Cap rejects (shift)', 'packs', 0, 0, [0, 1e9], 0, { counter: true }),

  t('conveyor-2', 'speed', 'Belt speed', 'm/min', 32, 0.3, [30, 34], 1),
  t('conveyor-2', 'motor_current', 'Motor current', 'A', 4.2, 0.1, [3.5, 5], 1),
  t('conveyor-2', 'bearing_de_temp', 'Drive-end bearing', '°C', 62, 0.4, [55, 68], 1, { alert: { high: 77, label: 'Bearing temperature high (baseline + 15 °C)' } }),
  t('conveyor-2', 'bearing_nde_temp', 'Non-drive-end bearing', '°C', 58, 0.4, [52, 65], 1, { alert: { high: 73, label: 'Bearing temperature high' } }),
  t('conveyor-2', 'vibration', 'Vibration', 'mm/s', 2.1, 0.12, [1, 3.5], 2, { alert: { high: 7.1, label: 'Vibration high (ISO zone C)' } }),
  t('conveyor-2', 'accumulation', 'Accumulation', '%', 45, 3, [20, 80], 0),

  t('labeller', 'speed', 'Speed', 'packs/min', 106, 1.4, [95, 120], 0),
  t('labeller', 'reject_rate', 'Reject rate', '%', 0.5, 0.08, [0, 1.5], 2, { alert: { high: 2, label: 'Label reject rate high' } }),
  t('labeller', 'motor_current', 'Motor current', 'A', 3.1, 0.08, [2.5, 4], 1),
  t('labeller', 'motor_temp', 'Motor temperature', '°C', 49, 0.4, [40, 60], 1),
  t('labeller', 'label_stock', 'Label roll left', '%', 70, 0, [10, 100], 0, { alert: { low: 10, label: 'Label roll nearly empty' } }),
  t('labeller', 'count', 'Packs labelled (shift)', 'packs', 0, 0, [0, 1e9], 0, { counter: true }),

  t('case-packer', 'cases_per_min', 'Cases', 'cases/min', 8.8, 0.15, [7.5, 10], 1),
  t('case-packer', 'motor_current', 'Motor current', 'A', 7.5, 0.2, [6.5, 9], 1),
  t('case-packer', 'motor_temp', 'Motor temperature', '°C', 52, 0.5, [45, 65], 1),
  t('case-packer', 'air_pressure', 'Air pressure', 'bar', 6.2, 0.05, [5.8, 6.8], 2, { alert: { low: 5.5, label: 'Air pressure low' } }),
  t('case-packer', 'count', 'Cases packed (shift)', 'cases', 0, 0, [0, 1e9], 0, { counter: true }),
  t('case-packer', 'glue_temp', 'Glue temperature', '°C', 165, 0.8, [155, 175], 0, { alert: { low: 150, high: 180, label: 'Glue temperature out of range' } }),
];

export const TAG_BY_ID: Record<string, Tag> = Object.fromEntries(TAGS.map((x) => [x.id, x]));
export const ASSET_BY_ID: Record<string, Asset> = Object.fromEntries(ASSETS.map((a) => [a.id, a]));
export const tagsOf = (assetId: string) => TAGS.filter((x) => x.assetId === assetId);

export const IDEAL_RATE = 120; // packs per minute, the line's rated speed
export const PLANNED_RATE = 100; // packs per minute used for output targets
export const PACKS_PER_CASE = 12;

export interface ScenarioInfo {
  id: ScenarioId;
  name: string;
  short: string;
  /** Sim seconds per real second while the scenario's event plays out. */
  warp: number | null;
}

export const SCENARIOS: ScenarioInfo[] = [
  { id: 'S1', name: 'Normal shift', short: 'All machines inside normal ranges.', warp: null },
  { id: 'S2', name: 'Bearing overheating', short: 'Conveyor 2 drive-end bearing warms about 1 °C per hour.', warp: 1800 },
  { id: 'S3', name: 'Jam and stop', short: 'Filler jams and stops for 12 minutes.', warp: 30 },
  { id: 'S4', name: 'Network cut', short: 'Gateway loses internet for 1 hour; data buffers locally.', warp: 60 },
  { id: 'S5', name: 'Quality drift', short: 'Labeller reject rate drifts from 0.5% to 4%.', warp: 300 },
  { id: 'S6', name: 'Weekly report', short: 'Jump to Friday 18:00 and open the report.', warp: null },
];
