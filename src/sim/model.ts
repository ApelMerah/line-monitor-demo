// Data model shared by the simulator and the screens.
// Shaped like the pilot database (assets, tags, readings, alerts) so the
// screens can later read real data without changes.

export type MachineState = 'running' | 'idle' | 'warning' | 'fault' | 'offline';
export type Quality = 'good' | 'stale' | 'bad';
/** advisory = an open trend note for the maintenance team; it does not change a machine's state. */
export type Severity = 'warning' | 'fault' | 'advisory';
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
  ratePerHour: number;
  availability: number;
  performance: number;
  /** Effective utilisation = availability × performance (rate against rated capacity). */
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

// A coal conveyor system from the mine's ROM hopper to a barge, the kind of
// line in Trimesta's published projects. Rates and sizes are demo assumptions.
export const ASSETS: Asset[] = [
  { id: 'feeder', name: 'ROM feeder', type: 'feeder', line: LINE_ID, position: { x: 0, y: 0 }, downstream: ['crusher'], keyTag: 'feeder.feed_rate' },
  { id: 'crusher', name: 'Crusher', type: 'crusher', line: LINE_ID, position: { x: 260, y: 0 }, downstream: ['cv01'], keyTag: 'crusher.chute_level' },
  { id: 'cv01', name: 'CV-01 overland', type: 'conveyor', line: LINE_ID, position: { x: 520, y: 0 }, downstream: ['cv02'], keyTag: 'cv01.pulley_bearing_temp' },
  { id: 'cv02', name: 'CV-02 jetty', type: 'conveyor', line: LINE_ID, position: { x: 780, y: 0 }, downstream: ['loader'], keyTag: 'cv02.belt_scale' },
  { id: 'loader', name: 'Barge loader', type: 'loader', line: LINE_ID, position: { x: 1040, y: 0 }, downstream: [], keyTag: 'loader.barge_fill' },
];

const t = (
  assetId: string, key: string, name: string, unit: string, base: number, noise: number,
  normal: [number, number], decimals: number, extra: Partial<Tag> = {},
): Tag => ({ id: `${assetId}.${key}`, assetId, name, unit, base, noise, normal, decimals, ...extra });

export const TAGS: Tag[] = [
  t('feeder', 'feed_rate', 'Feed rate', 't/h', 1300, 22, [1100, 1450], 0),
  t('feeder', 'motor_current', 'Motor current', 'A', 42, 0.8, [35, 50], 1),
  t('feeder', 'hopper_level', 'ROM hopper level', '%', 55, 2, [20, 90], 0, { alert: { low: 12, label: 'ROM hopper nearly empty' } }),
  t('feeder', 'fed', 'Coal fed (shift)', 't', 0, 0, [0, 1e9], 0, { counter: true }),

  t('crusher', 'motor_current', 'Motor current', 'A', 185, 4, [150, 220], 0),
  t('crusher', 'bearing_temp', 'Main bearing', '°C', 58, 0.4, [50, 68], 1, { alert: { high: 80, label: 'Crusher bearing hot' } }),
  t('crusher', 'vibration', 'Vibration', 'mm/s', 3.2, 0.18, [1.5, 4.5], 2, { alert: { high: 7.1, label: 'Crusher vibration high (ISO zone C)' } }),
  t('crusher', 'chute_level', 'Discharge chute level', '%', 30, 2.5, [10, 60], 0, { alert: { high: 80, label: 'Chute filling up: possible blockage' } }),

  t('cv01', 'belt_speed', 'Belt speed', 'm/s', 4.0, 0.02, [3.9, 4.1], 2),
  t('cv01', 'drive_current', 'Drive motor current', 'A', 310, 6, [260, 360], 0),
  t('cv01', 'pulley_bearing_temp', 'Drive pulley bearing', '°C', 48, 0.3, [42, 55], 1, { alert: { high: 63, label: 'Pulley bearing 15 °C above its normal' } }),
  t('cv01', 'gearbox_oil_temp', 'Gearbox oil', '°C', 64, 0.4, [55, 75], 1, { alert: { high: 85, label: 'Gearbox oil hot' } }),
  t('cv01', 'gearbox_vibration', 'Gearbox vibration', 'mm/s', 2.4, 0.12, [1, 3.5], 2, { alert: { high: 7.1, label: 'Gearbox vibration high (ISO zone C)' } }),
  t('cv01', 'belt_slip', 'Belt slip at drive', '%', 0.3, 0.05, [0, 1], 2, { alert: { high: 2, label: 'Belt slipping on the drive pulley' } }),
  t('cv01', 'belt_drift', 'Belt off-centre', 'mm', 8, 2.5, [0, 30], 0, { alert: { high: 50, label: 'Belt running off-centre' } }),

  t('cv02', 'belt_speed', 'Belt speed', 'm/s', 3.5, 0.02, [3.4, 3.6], 2),
  t('cv02', 'drive_current', 'Drive motor current', 'A', 160, 4, [130, 190], 0),
  t('cv02', 'pulley_bearing_temp', 'Drive pulley bearing', '°C', 45, 0.3, [40, 52], 1, { alert: { high: 60, label: 'Pulley bearing 15 °C above its normal' } }),
  t('cv02', 'belt_scale', 'Belt scale', 't/h', 1295, 22, [1100, 1450], 0),

  t('loader', 'load_rate', 'Load rate', 't/h', 1290, 22, [1100, 1450], 0),
  t('loader', 'shuttle_current', 'Shuttle motor current', 'A', 28, 0.6, [22, 34], 1),
  t('loader', 'barge_fill', 'Barge filled', '%', 40, 0, [0, 100], 0),
  t('loader', 'loaded', 'Coal loaded (shift)', 't', 0, 0, [0, 1e9], 0, { counter: true }),
];

export const TAG_BY_ID: Record<string, Tag> = Object.fromEntries(TAGS.map((x) => [x.id, x]));
export const ASSET_BY_ID: Record<string, Asset> = Object.fromEntries(ASSETS.map((a) => [a.id, a]));
export const tagsOf = (assetId: string) => TAGS.filter((x) => x.assetId === assetId);

export const IDEAL_RATE = 1500; // tonnes per hour, the system's rated capacity
export const PLANNED_RATE = 1200; // tonnes per hour used for output targets
export const RUN_RATE = 1300; // typical tonnes per hour while running
export const BARGE_TONNES = 7500; // one barge load (demo assumption)
export const LINE_NAME = 'Coal conveyor, mine to jetty';

export interface ScenarioInfo {
  id: ScenarioId;
  name: string;
  short: string;
  /** Sim seconds per real second while the scenario's event plays out. */
  warp: number | null;
}

export const SCENARIOS: ScenarioInfo[] = [
  { id: 'S1', name: 'Normal shift', short: 'All equipment inside normal ranges.', warp: null },
  { id: 'S2', name: 'Pulley bearing warming', short: 'CV-01 drive pulley bearing warms about 1 °C per hour, well below a 65 °C trip.', warp: 1800 },
  { id: 'S3', name: 'Wet coal chute blockage', short: 'Rain-soaked coal builds up in the crusher discharge chute until it plugs.', warp: 30 },
  { id: 'S4', name: 'Network cut', short: 'Gateway loses internet for 1 hour; data buffers locally.', warp: 60 },
  { id: 'S5', name: 'Belt slip', short: 'CV-01 belt starts slipping on its drive pulley.', warp: 60 },
  { id: 'S6', name: 'Weekly report', short: 'Jump to Friday 18:00 and open the report.', warp: null },
];
