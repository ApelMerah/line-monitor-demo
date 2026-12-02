// Deterministic plant simulator. Pure TypeScript with no DOM access, so it
// runs in a Web Worker, on the main thread, or under unit tests.

import {
  ASSETS, BARGE_TONNES, IDEAL_RATE, PLANNED_RATE, RUN_RATE, SCENARIOS, TAGS, TAG_BY_ID,
  type Alert, type DaySummary, type DowntimeEvent, type Kpis, type MachineState,
  type PathStats, type Range, type ScenarioId, type Snapshot, type Tag,
} from './model';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const TAGS_PER_SECOND = TAGS.length; // one reading per tag per second
const BUFFER_CAPACITY = TAGS_PER_SECOND * 7 * 24 * 3600; // 7 days on the gateway
const FLUSH_REAL_SECONDS = 5;

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ymd(t: number): string {
  const d = new Date(t);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Shifts: A 06-14, B 14-22, C 22-06. */
export function shiftOf(t: number): { name: string; start: number } {
  const d = new Date(t);
  const h = d.getHours();
  const base = startOfDay(t);
  if (h >= 6 && h < 14) return { name: 'Shift A (06:00-14:00)', start: base + 6 * HOUR };
  if (h >= 14 && h < 22) return { name: 'Shift B (14:00-22:00)', start: base + 14 * HOUR };
  const start = h >= 22 ? base + 22 * HOUR : base - 2 * HOUR;
  return { name: 'Shift C (22:00-06:00)', start };
}

/** Next Friday 18:00 at or after t (this week's if still ahead). */
export function nextFriday18(t: number): number {
  const d = new Date(t);
  const diff = (5 - d.getDay() + 7) % 7;
  const f = new Date(startOfDay(t) + diff * DAY);
  f.setHours(18, 0, 0, 0);
  let ft = f.getTime();
  if (ft <= t) ft += 7 * DAY;
  return ft;
}

/** Monday 00:00 of the week containing t. */
export function mondayOf(t: number): number {
  const d = new Date(startOfDay(t));
  const back = (d.getDay() + 6) % 7;
  return startOfDay(d.getTime() - back * DAY + 12 * HOUR);
}

class Series {
  t: number[] = [];
  v: number[] = [];
  private head = 0;
  constructor(private keepMs: number) {}
  push(t: number, v: number) {
    this.t.push(t);
    this.v.push(v);
    const cutoff = t - this.keepMs;
    while (this.head < this.t.length && this.t[this.head] < cutoff) this.head++;
    if (this.head > 4096 && this.head > this.t.length / 2) {
      this.t = this.t.slice(this.head);
      this.v = this.v.slice(this.head);
      this.head = 0;
    }
  }
  window(from: number, to: number): { t: number; v: number }[] {
    const out: { t: number; v: number }[] = [];
    for (let i = this.head; i < this.t.length; i++) {
      const ti = this.t[i];
      if (ti < from) continue;
      if (ti > to) break;
      out.push({ t: ti, v: this.v[i] });
    }
    return out;
  }
  get length() { return this.t.length - this.head; }
}

interface Stop { assetId: string; cause: string; end: number; scenario?: boolean }

// Everyday stops on a coal conveyor (see research notes for sources).
const MINOR_CAUSES: [string, string][] = [
  ['crusher', 'Chute blocked (wet coal)'],
  ['cv01', 'Belt mistracking trip'],
  ['cv01', 'Pull-cord trip'],
  ['cv02', 'Spillage clean-up at transfer'],
];
const CHANGEOVER_MIN = 25;

export interface EngineOptions { seed?: number; start?: number }

export class Engine {
  now: number;
  speed = 1;
  warp: number | null = null;
  scenario: ScenarioId = 'S1';
  scenarioNote = 'Normal shift. All equipment inside its normal ranges.';
  private rnd: () => number;
  private x: Record<string, number> = {}; // smooth component per tag
  private val: Record<string, number> = {}; // last value incl. noise
  private delivered: Record<string, { v: number; t: number }> = {};
  private hour: Record<string, Series> = {};
  private minute: Record<string, Series> = {};
  private lastMinute = 0;
  private stop: Stop | null = null;
  private nextMinorStopAt = 0;
  states: Record<string, MachineState> = {};
  alerts: Alert[] = [];
  downtime: DowntimeEvent[] = [];
  days: DaySummary[] = [];
  private alertSeq = 1;
  private dtSeq = 1;
  // shift accumulators
  private shift = { name: '', start: 0, runMs: 0, count: 0 };
  // today accumulators
  private today = { date: '', start: 0, runMs: 0, count: 0, downMs: 0, alerts: 0 };
  // network
  private online = true;
  private outageEnd = 0;
  private outageStart = 0;
  private sent = 0;
  private buffered = 0;
  private flushLeft = 0; // real seconds of flushing left
  private flushFrom = 0;
  private deliveredUntil = 0;
  private bearingRiseStart = 0;
  private chuteRiseStart = 0;
  private slipStart = 0;
  private gaussSpare: number | null = null;

  constructor(opts: EngineOptions = {}) {
    this.rnd = mulberry32(opts.seed ?? 20261202);
    const start = opts.start ?? Engine.defaultStart();
    this.now = start;
    this.init();
  }

  static defaultStart(): number {
    const d = new Date();
    d.setHours(9, 30, 0, 0);
    return d.getTime();
  }

  private gauss(): number {
    if (this.gaussSpare !== null) { const s = this.gaussSpare; this.gaussSpare = null; return s; }
    let u = 0, v = 0;
    while (u === 0) u = this.rnd();
    while (v === 0) v = this.rnd();
    const r = Math.sqrt(-2 * Math.log(u));
    this.gaussSpare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  }

  private init() {
    const start = this.now;
    for (const tag of TAGS) {
      this.x[tag.id] = tag.base;
      this.val[tag.id] = tag.base;
      this.hour[tag.id] = new Series(HOUR + 5 * MIN);
      this.minute[tag.id] = new Series(7 * DAY + HOUR);
    }
    for (const a of ASSETS) this.states[a.id] = 'running';
    this.x['loader.barge_fill'] = 40;
    this.backfill(start - 7 * DAY, start);
    this.seedPastDays(start);
    this.seedPastAlerts(start);
    const sh = shiftOf(start);
    this.shift = { name: sh.name, start: sh.start, runMs: 0, count: 0 };
    this.seedShift(start);
    this.resetToday(start, true);
    this.lastMinute = Math.floor(start / MIN) * MIN;
    this.deliveredUntil = start;
    this.nextMinorStopAt = start + this.minorGap();
    for (const tag of TAGS) this.delivered[tag.id] = { v: this.val[tag.id], t: start };
    // a short 1-second history so the 1h trend is not empty at first paint
    for (let s = 600; s > 0; s--) {
      const t = start - s * SEC;
      for (const tag of TAGS) this.hour[tag.id].push(t, this.synthetic(tag, t));
    }
  }

  /** Baseline value used to fill history the simulator did not live through. */
  private synthetic(tag: Tag, t: number): number {
    if (tag.counter) {
      const sh = shiftOf(t);
      return Math.round(((t - sh.start) / HOUR) * RUN_RATE * 0.9);
    }
    if (tag.id === 'loader.barge_fill') return ((((t / HOUR) * RUN_RATE * 0.9) / BARGE_TONNES) * 100) % 100;
    // gentle daily cycle on temperatures, noise everywhere else
    const daily = tag.unit === '°C' ? 1.2 * Math.sin(((t % DAY) / DAY) * 2 * Math.PI - 1.2) : 0;
    return tag.base + daily + this.gauss() * tag.noise;
  }

  private backfill(from: number, to: number) {
    const first = Math.ceil(from / MIN) * MIN;
    for (let t = first; t < to; t += MIN) {
      for (const tag of TAGS) this.minute[tag.id].push(t, this.synthetic(tag, t));
    }
  }

  private daySummary(date: number): DaySummary {
    const avail = 0.86 + this.rnd() * 0.07;
    const output = Math.round(24 * RUN_RATE * avail);
    return {
      date: ymd(date),
      output,
      target: PLANNED_RATE * 24,
      oee: output / (IDEAL_RATE * 24),
      downtimeMin: Math.round(1440 * (1 - avail)),
      alerts: Math.floor(this.rnd() * 3),
    };
  }

  private seedPastDays(start: number) {
    const today = startOfDay(start);
    this.days = [];
    for (let i = 6; i >= 1; i--) this.days.push(this.daySummary(today - i * DAY + 12 * HOUR));
  }

  private seedPastAlerts(start: number) {
    const mk = (tagId: string, hoursAgo: number, durMin: number, value: number, threshold: number, message: string) => {
      const tag = TAG_BY_ID[tagId];
      const raisedAt = start - hoursAgo * HOUR;
      this.alerts.push({
        id: `A-${String(this.alertSeq++).padStart(4, '0')}`, tagId, assetId: tag.assetId, raisedAt,
        clearedAt: raisedAt + durMin * MIN, value, threshold, message, severity: 'warning', state: 'cleared',
      });
    };
    mk('cv01.belt_drift', 30, 9, 56, 50, 'Belt running off-centre');
    mk('crusher.chute_level', 20, 6, 84, 80, 'Chute filling up: possible blockage');
    mk('feeder.hopper_level', 7, 12, 10, 12, 'ROM hopper nearly empty');

    // open advisories at start, so the Alerts screen shows work in progress
    const open = (tagId: string, hoursAgo: number, value: number, threshold: number, message: string, state: 'active' | 'acknowledged') => {
      const tag = TAG_BY_ID[tagId];
      this.alerts.push({
        id: `A-${String(this.alertSeq++).padStart(4, '0')}`, tagId, assetId: tag.assetId, raisedAt: start - hoursAgo * HOUR,
        value, threshold, message, severity: 'advisory', state,
      });
    };
    open('cv01.belt_drift', 5, 38, 50, 'CV-01 tripped twice on belt mistracking this week. Check tail idlers and loading at the transfer chute.', 'acknowledged');
    open('cv02.pulley_bearing_temp', 3, 49, 60, 'CV-02 drive pulley bearing is 4 °C warmer than last week. Still in range; inspect at the next barge change-over.', 'active');
    open('crusher.chute_level', 0.75, 42, 80, 'Heavy rain forecast this afternoon. Wet coal risk: watch the crusher discharge chute level.', 'active');
  }

  private seedShift(start: number) {
    // the shift started before the demo opened: give it plausible totals so far
    const mins = Math.max(0, (start - this.shift.start) / MIN);
    const runMin = mins * 0.9;
    this.shift.runMs = runMin * MIN;
    this.shift.count = (runMin / 60) * RUN_RATE;
    let t = this.shift.start + 35 * MIN;
    while (t < start - 12 * MIN) {
      const [assetId, cause] = MINOR_CAUSES[Math.floor(this.rnd() * MINOR_CAUSES.length)];
      const dur = 4 + Math.floor(this.rnd() * 8);
      this.downtime.push({ id: `D-${this.dtSeq++}`, assetId, cause, start: t, end: t + dur * MIN });
      t += (50 + this.rnd() * 40) * MIN;
    }
    this.x['feeder.fed'] = this.shift.count + 40;
    this.x['loader.loaded'] = this.shift.count;
  }

  private resetToday(t: number, seed: boolean) {
    const s = startOfDay(t);
    const elapsed = t - s;
    const runMs = seed ? elapsed * 0.9 : 0;
    this.today = {
      date: ymd(t), start: s, runMs, count: seed ? (runMs / HOUR) * RUN_RATE : 0,
      downMs: seed ? elapsed * 0.1 : 0, alerts: 0,
    };
  }

  private minorGap(): number { return (50 + this.rnd() * 50) * MIN; }

  // ---- controls -------------------------------------------------------

  setSpeed(n: number) { this.speed = n; }

  reset(seed?: number) {
    const keepSpeed = this.speed;
    const fresh = new Engine({ seed: seed ?? 20261202, start: Engine.defaultStart() });
    Object.assign(this, fresh);
    this.speed = keepSpeed;
  }

  startScenario(id: ScenarioId) {
    const info = SCENARIOS.find((s) => s.id === id)!;
    this.endScenarioEffects();
    this.scenario = id;
    this.warp = info.warp;
    switch (id) {
      case 'S1':
        this.scenarioNote = 'Normal shift. All equipment inside its normal ranges.';
        break;
      case 'S2':
        this.bearingRiseStart = this.now;
        this.scenarioNote = 'CV-01 drive pulley bearing is warming about 1 °C per hour. A fixed trip at 65 °C would not see it yet. Clock runs 30 minutes per second.';
        break;
      case 'S3':
        if (this.stop) this.closeStop();
        this.chuteRiseStart = this.now;
        this.scenarioNote = 'Rain-soaked coal is sticking in the crusher discharge chute. Clock runs 30 seconds per second.';
        break;
      case 'S4':
        this.online = false;
        this.outageStart = this.now;
        this.outageEnd = this.now + HOUR;
        this.deliveredUntil = this.now;
        this.scenarioNote = 'Internet is down for 1 hour. The gateway keeps reading and buffers locally. Clock runs 1 minute per second.';
        break;
      case 'S5':
        if (this.stop) this.closeStop();
        this.slipStart = this.now;
        this.scenarioNote = 'CV-01 belt is starting to slip on its drive pulley (wet belt or low take-up tension). Clock runs 1 minute per second.';
        break;
      case 'S6': {
        const target = nextFriday18(this.now);
        this.jumpTo(target);
        this.scenarioNote = 'Jumped to Friday 18:00. The weekly report is ready.';
        break;
      }
    }
  }

  private endScenarioEffects() {
    this.bearingRiseStart = 0;
    this.chuteRiseStart = 0;
    this.slipStart = 0;
    if (this.stop?.scenario) this.closeStop();
    if (!this.online) this.restoreNetwork();
  }

  acknowledge(id: string) {
    const a = this.alerts.find((x) => x.id === id);
    if (a && a.state === 'active') a.state = 'acknowledged';
  }

  // ---- time -----------------------------------------------------------

  /** Advance by real seconds; returns sim ms advanced. */
  advance(realSec: number): number {
    const rate = this.warp ?? this.speed;
    let left = realSec * rate * SEC;
    const total = left;
    while (left > 0) {
      const step = Math.min(left, rate > 120 ? MIN : rate > 10 ? 10 * SEC : SEC);
      this.step(step);
      left -= step;
    }
    // flushing happens in real time so people can watch it drain
    if (this.flushLeft > 0) {
      const frac = Math.min(1, realSec / this.flushLeft);
      const move = this.buffered * frac;
      this.buffered -= move;
      this.sent += move;
      this.deliveredUntil = this.deliveredUntil + (this.now - this.deliveredUntil) * frac;
      this.flushLeft = Math.max(0, this.flushLeft - realSec);
      if (this.flushLeft === 0) { this.buffered = 0; this.deliveredUntil = this.now; }
    }
    return total;
  }

  private step(dt: number) {
    this.now += dt;
    const t = this.now;

    // shift and day boundaries
    const sh = shiftOf(t);
    if (sh.start !== this.shift.start) this.newShift(sh.name, sh.start);
    if (ymd(t) !== this.today.date) this.newDay(t);

    // stops
    if (this.stop && t >= this.stop.end) {
      const wasScenario = this.stop.scenario;
      this.closeStop();
      if (wasScenario && this.scenario === 'S3') {
        this.warp = null;
        this.scenarioNote = 'Chute cleared after 20 minutes and the line restarted. The stop is logged as "Chute blocked (wet coal)".';
      }
    }
    if (this.warp !== null) this.nextMinorStopAt = Math.max(this.nextMinorStopAt, t + 15 * MIN);
    if (!this.stop && t >= this.nextMinorStopAt && this.warp === null) {
      const [assetId, cause] = MINOR_CAUSES[Math.floor(this.rnd() * MINOR_CAUSES.length)];
      this.stop = { assetId, cause, end: t + (4 + this.rnd() * 8) * MIN };
      this.openDowntime(assetId, cause);
      this.nextMinorStopAt = this.stop.end + this.minorGap();
    }
    // chute blockage scenario: the chute fills, then plugs and stops the line
    if (this.chuteRiseStart && !this.stop && this.x['crusher.chute_level'] >= 97) {
      this.chuteRiseStart = 0;
      this.stop = { assetId: 'crusher', cause: 'Chute blocked (wet coal)', end: t + 20 * MIN, scenario: true };
      this.openDowntime('crusher', 'Chute blocked (wet coal)');
      this.raise('crusher.chute_level', 100, 97, 'Crusher discharge chute blocked: line stopped', 'fault');
      this.scenarioNote = 'Chute plugged and the line tripped. The warning came several minutes earlier, when the chute passed 80%.';
    }
    // barge full: change-over stop (skipped while the clock is warped)
    if (this.x['loader.barge_fill'] >= 100) {
      this.x['loader.barge_fill'] = 0;
      if (!this.stop && this.warp === null) {
        this.stop = { assetId: 'loader', cause: 'Barge change-over', end: t + CHANGEOVER_MIN * MIN };
        this.openDowntime('loader', 'Barge change-over');
      }
    }

    // network
    if (!this.online && t >= this.outageEnd) {
      this.restoreNetwork();
      this.warp = null;
      this.scenarioNote = 'Internet is back. The gateway is sending its backlog; the trend fills in with no gap.';
    }

    const running = !this.stop;
    const sec = dt / SEC;

    // machine states (before alerts adjust them)
    for (const a of ASSETS) this.states[a.id] = running ? 'running' : 'idle';
    if (this.stop) this.states[this.stop.assetId] = this.stop.scenario || this.stop.cause !== 'Barge change-over' ? 'fault' : 'idle';

    // values
    for (const tag of TAGS) this.updateTag(tag, sec, running);

    // production counters (tonnes)
    if (running) {
      const tonnes = (this.val['feeder.feed_rate'] * sec) / 3600;
      this.shift.runMs += dt;
      this.shift.count += tonnes;
      this.today.runMs += dt;
      this.today.count += tonnes;
      this.x['feeder.fed'] += tonnes;
      this.x['loader.loaded'] += tonnes;
      this.x['loader.barge_fill'] += (tonnes / BARGE_TONNES) * 100;
    } else {
      this.today.downMs += dt;
    }

    // alerts and states
    this.evaluateAlerts(t);
    for (const a of ASSETS) if (this.activeAlertOn(a.id) && this.states[a.id] === 'running') this.states[a.id] = 'warning';

    // network accounting
    const readings = TAGS_PER_SECOND * sec;
    if (this.online) {
      if (this.flushLeft === 0) this.deliveredUntil = t;
      this.sent += readings;
      for (const tag of TAGS) this.delivered[tag.id] = { v: this.val[tag.id], t };
    } else {
      this.buffered = Math.min(BUFFER_CAPACITY, this.buffered + readings);
    }

    // history
    for (const tag of TAGS) this.hour[tag.id].push(t, this.val[tag.id]);
    while (this.lastMinute + MIN <= t) {
      this.lastMinute += MIN;
      for (const tag of TAGS) this.minute[tag.id].push(this.lastMinute, this.val[tag.id]);
    }

    // scenario progress
    if (this.scenario === 'S2' && this.warp && this.bearingRiseStart) {
      const a = this.alerts.find((x) => x.tagId === 'cv01.pulley_bearing_temp' && x.state !== 'cleared');
      if (a) {
        this.warp = null;
        const hrs = Math.round((t - this.bearingRiseStart) / HOUR);
        this.scenarioNote = `Alert raised ${hrs} hours after the bearing started warming, still below a 65 °C trip. Change the bearing at the next barge change-over.`;
      }
    }
    if (this.scenario === 'S5' && this.warp && this.slipStart && t - this.slipStart >= 25 * MIN) {
      this.warp = null;
      this.scenarioNote = 'Slip is near 4%. A slipping belt heats the drive pulley, a known start of conveyor fires: check take-up tension and lagging.';
    }
  }

  private updateTag(tag: Tag, sec: number, running: boolean) {
    const id = tag.id;
    if (tag.counter || id === 'loader.barge_fill') {
      this.val[id] = tag.counter ? Math.floor(this.x[id]) : Math.min(100, this.x[id]);
      return;
    }
    let target = tag.base;
    let tau = tag.unit === '°C' ? 240 : 4;
    const blocked = this.stop?.cause === 'Chute blocked (wet coal)';
    if (!running) {
      if (/feed_rate|belt_speed|belt_scale|load_rate/.test(id)) target = 0;
      else if (/current/.test(id)) target = tag.base * 0.12;
      else if (/vibration/.test(id)) target = 0.3;
      else if (id.endsWith('belt_slip')) target = 0;
      else if (id === 'crusher.chute_level') target = blocked ? 100 : 25;
      else if (id === 'feeder.hopper_level') target = 85; // trucks keep tipping
      else if (tag.unit === '°C') target = tag.base - 6;
    }
    if (id === 'cv01.pulley_bearing_temp' && this.bearingRiseStart) {
      const hrs = (this.now - this.bearingRiseStart) / HOUR;
      target = Math.min(95, tag.base + hrs * 1.0);
      tau = 60;
    }
    if (id === 'crusher.chute_level' && this.chuteRiseStart && running) {
      const frac = Math.min(1, (this.now - this.chuteRiseStart) / (8 * MIN));
      target = 30 + frac * 72;
      tau = 20;
    }
    if (this.slipStart && running) {
      const frac = Math.min(1, (this.now - this.slipStart) / (25 * MIN));
      if (id === 'cv01.belt_slip') { target = 0.3 + frac * 3.6; tau = 20; }
      if (id === 'cv01.belt_speed') target = tag.base * (1 - (0.3 + frac * 3.6) / 100);
      if (id === 'cv01.drive_current') target = tag.base * (1 - frac * 0.12);
    }
    const k = Math.min(1, sec / tau);
    this.x[id] += (target - this.x[id]) * k;
    const still = !running && /feed_rate|belt_speed|belt_scale|load_rate|belt_slip/.test(id);
    const noise = still ? 0 : this.gauss() * tag.noise;
    const v = Math.max(0, this.x[id] + noise);
    this.val[id] = tag.unit === '%' ? Math.min(100, v) : v;
  }

  private activeAlertOn(assetId: string) {
    return this.alerts.some((a) => a.assetId === assetId && a.state !== 'cleared' && a.severity === 'warning');
  }

  private evaluateAlerts(t: number) {
    for (const tag of TAGS) {
      if (!tag.alert) continue;
      const smooth = this.x[tag.id];
      const open = this.alerts.find((a) => a.tagId === tag.id && a.state !== 'cleared' && a.severity === 'warning');
      const { high, low, label } = tag.alert;
      const span = tag.normal[1] - tag.normal[0];
      const over = high !== undefined && smooth > high;
      const under = low !== undefined && smooth < low;
      if (!open && (over || under)) {
        this.raise(tag.id, smooth, (over ? high : low)!, label, 'warning');
      } else if (open) {
        const back =
          (high === undefined || smooth < high - span * 0.05) && (low === undefined || smooth > low + span * 0.05);
        if (back) { open.state = 'cleared'; open.clearedAt = t; }
        else open.value = Math.max(open.value, smooth);
      }
    }
    if (this.alerts.length > 60) this.alerts = this.alerts.slice(-60);
  }

  private raise(tagId: string, value: number, threshold: number, message: string, severity: 'warning' | 'fault') {
    const tag = TAG_BY_ID[tagId];
    this.alerts.push({
      id: `A-${String(this.alertSeq++).padStart(4, '0')}`, tagId, assetId: tag.assetId, raisedAt: this.now,
      value, threshold, message, severity, state: 'active',
    });
    this.today.alerts++;
  }

  private openDowntime(assetId: string, cause: string) {
    this.downtime.push({ id: `D-${this.dtSeq++}`, assetId, cause, start: this.now });
    if (this.downtime.length > 200) this.downtime = this.downtime.slice(-200);
  }

  private closeStop() {
    if (!this.stop) return;
    const open = [...this.downtime].reverse().find((d) => d.end === undefined);
    if (open) open.end = this.now;
    if (this.stop.scenario) {
      for (const a of this.alerts) if (a.severity === 'fault' && a.state !== 'cleared') { a.state = 'cleared'; a.clearedAt = this.now; }
    }
    this.stop = null;
  }

  private restoreNetwork() {
    this.online = true;
    this.flushLeft = FLUSH_REAL_SECONDS;
    this.flushFrom = this.outageStart;
  }

  private newShift(name: string, start: number) {
    this.shift = { name, start, runMs: 0, count: 0 };
    for (const id of ['feeder.fed', 'loader.loaded']) this.x[id] = 0;
  }

  private newDay(t: number) {
    if (this.today.date) {
      const elapsed = Math.min(t, this.today.start + DAY) - this.today.start;
      this.days.push({
        date: this.today.date, output: Math.round(this.today.count), target: PLANNED_RATE * 24,
        oee: this.today.count / Math.max(1, (elapsed / HOUR) * IDEAL_RATE), downtimeMin: Math.round(this.today.downMs / MIN), alerts: this.today.alerts,
      });
      if (this.days.length > 14) this.days = this.days.slice(-14);
    }
    this.resetToday(t, false);
  }

  /** Skip ahead without simulating every second: history is filled with baseline data. */
  private jumpTo(target: number) {
    if (this.stop) this.closeStop();
    const from = this.now;
    const firstSkipped = startOfDay(from) + DAY;
    if (startOfDay(target) >= firstSkipped) {
      this.newDay(firstSkipped); // closes the day we were in
      for (let d = firstSkipped; d < startOfDay(target); d += DAY) this.days.push(this.daySummary(d + 12 * HOUR));
      if (this.days.length > 14) this.days = this.days.slice(-14);
    }
    this.backfill(from + MIN, target);
    this.now = target;
    this.lastMinute = Math.floor(target / MIN) * MIN;
    this.resetToday(target, true);
    const sh = shiftOf(target);
    this.shift = { name: sh.name, start: sh.start, runMs: 0, count: 0 };
    this.seedShift(target);
    this.downtime = this.downtime.filter((d) => d.start >= sh.start - DAY);
    for (const tag of TAGS) this.delivered[tag.id] = { v: this.val[tag.id], t: target };
    this.deliveredUntil = target;
    this.nextMinorStopAt = target + this.minorGap();
    this.warp = null;
  }

  // ---- read side ------------------------------------------------------

  kpis(): Kpis {
    const elapsed = Math.max(MIN, this.now - this.shift.start);
    const availability = Math.min(1, this.shift.runMs / elapsed);
    const performance = Math.min(1, this.shift.count / Math.max(1, (this.shift.runMs / HOUR) * IDEAL_RATE));
    const downtimeMin = this.downtime
      .filter((d) => (d.end ?? this.now) > this.shift.start)
      .reduce((sum, d) => sum + ((d.end ?? this.now) - Math.max(d.start, this.shift.start)) / MIN, 0);
    return {
      shiftName: this.shift.name,
      shiftStart: this.shift.start,
      output: Math.round(this.shift.count),
      target: Math.round((elapsed / HOUR) * PLANNED_RATE),
      ratePerHour: this.stop ? 0 : this.val['feeder.feed_rate'],
      availability, performance,
      oee: availability * performance,
      downtimeMin,
    };
  }

  path(): PathStats {
    return {
      online: this.online,
      sent: Math.round(this.sent),
      buffered: Math.round(this.buffered),
      bufferCapacity: BUFFER_CAPACITY,
      flushing: this.flushLeft > 0,
      lastDelivered: this.deliveredUntil,
    };
  }

  snapshot(): Snapshot {
    const values: Snapshot['values'] = {};
    const stale = !this.online;
    for (const tag of TAGS) {
      const d = stale ? this.delivered[tag.id] : { v: this.val[tag.id], t: this.now };
      values[tag.id] = { v: d.v, t: d.t, q: stale ? 'stale' : 'good' };
    }
    const todayLive: DaySummary = (() => {
      const elapsed = Math.max(MIN, this.now - this.today.start);
      return {
        date: this.today.date, output: Math.round(this.today.count),
        target: Math.round((elapsed / HOUR) * PLANNED_RATE), oee: this.today.count / Math.max(1, (elapsed / HOUR) * IDEAL_RATE),
        downtimeMin: Math.round(this.today.downMs / MIN), alerts: this.today.alerts,
      };
    })();
    return {
      now: this.now,
      speed: this.speed,
      warp: this.warp,
      scenario: this.scenario,
      scenarioNote: this.scenarioNote,
      values,
      states: { ...this.states },
      kpis: this.kpis(),
      alerts: [...this.alerts].reverse().map((a) => ({ ...a })),
      downtime: this.downtime.filter((d) => (d.end ?? this.now) > this.shift.start).map((d) => ({ ...d })),
      days: [...this.days, todayLive],
      path: this.path(),
    };
  }

  history(tagId: string, range: Range): { t: number; v: number }[] {
    const until = this.online && this.flushLeft === 0 ? this.now : this.deliveredUntil;
    if (range === '1h') {
      const pts = this.hour[tagId].window(this.now - HOUR, until);
      if (pts.length >= 30) return thin(pts, 720);
      return this.minute[tagId].window(this.now - HOUR, until);
    }
    const span = range === '24h' ? DAY : 7 * DAY;
    const pts = this.minute[tagId].window(this.now - span, until);
    return range === '24h' ? thin(pts, 720) : bucket(pts, 10 * MIN);
  }

  /** For tests. */
  get flushFromTime() { return this.flushFrom; }
}

/** Keep at most n points by striding, always keeping the last point. */
function thin(pts: { t: number; v: number }[], n: number) {
  if (pts.length <= n) return pts;
  const step = pts.length / n;
  const out: { t: number; v: number }[] = [];
  for (let i = 0; i < n; i++) out.push(pts[Math.floor(i * step)]);
  out.push(pts[pts.length - 1]);
  return out;
}

/** Average into fixed buckets. */
function bucket(pts: { t: number; v: number }[], size: number) {
  const out: { t: number; v: number }[] = [];
  let key = -1, sum = 0, n = 0;
  for (const p of pts) {
    const k = Math.floor(p.t / size) * size;
    if (k !== key && n) { out.push({ t: key, v: sum / n }); sum = 0; n = 0; }
    key = k; sum += p.v; n++;
  }
  if (n) out.push({ t: key, v: sum / n });
  return out;
}
