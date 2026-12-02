import { describe, expect, it } from 'vitest';
import { Engine, nextFriday18, shiftOf } from './engine';

const START = new Date(2026, 11, 2, 9, 30, 0).getTime(); // Wed 2 Dec 2026 09:30 local

const run = (e: Engine, realSec: number, tick = 0.5) => {
  for (let s = 0; s < realSec; s += tick) e.advance(tick);
};

describe('clock helpers', () => {
  it('finds the shift', () => {
    expect(shiftOf(START).name).toMatch(/Shift A/);
    expect(shiftOf(new Date(2026, 11, 2, 23, 0).getTime()).name).toMatch(/Shift C/);
    expect(shiftOf(new Date(2026, 11, 2, 3, 0).getTime()).start).toBe(new Date(2026, 11, 1, 22, 0).getTime());
  });
  it('finds next Friday 18:00', () => {
    const f = new Date(nextFriday18(START));
    expect(f.getDay()).toBe(5);
    expect(f.getHours()).toBe(18);
    expect(f.getDate()).toBe(4);
  });
});

describe('normal shift (S1)', () => {
  it('keeps utilisation in a plausible band and values in range', () => {
    const e = new Engine({ seed: 1, start: START });
    e.setSpeed(60);
    run(e, 120); // 2 sim hours
    const k = e.kpis();
    expect(k.oee).toBeGreaterThan(0.6);
    expect(k.oee).toBeLessThan(0.95);
    expect(k.output).toBeGreaterThan(3000);
    const snap = e.snapshot();
    expect(snap.values['cv01.belt_speed'].v).toBeLessThan(4.2);
    expect(snap.values['cv01.pulley_bearing_temp'].v).toBeLessThan(56);
    expect(snap.alerts.filter((a) => a.state === 'active' && a.severity !== 'advisory')).toHaveLength(0);
  });
});

describe('pulley bearing warming (S2)', () => {
  it('raises the bearing alert at its normal + 15 °C, below a 65 °C trip, and stops the time warp', () => {
    const e = new Engine({ seed: 2, start: START });
    e.startScenario('S2');
    expect(e.warp).toBe(1800);
    run(e, 60);
    const a = e.alerts.find((x) => x.tagId === 'cv01.pulley_bearing_temp' && x.state === 'active');
    expect(a).toBeDefined();
    expect(a!.threshold).toBe(63);
    expect(a!.threshold).toBeLessThan(65);
    expect(e.warp).toBeNull();
  });
});

describe('wet coal chute blockage (S3)', () => {
  it('warns as the chute fills, then stops the line for 20 minutes and logs the cause', () => {
    const e = new Engine({ seed: 3, start: START });
    e.startScenario('S3');
    run(e, 12); // 6 sim minutes
    expect(e.alerts.some((a) => a.tagId === 'crusher.chute_level' && a.severity === 'warning')).toBe(true);
    run(e, 10);
    expect(e.states['crusher']).toBe('fault');
    expect(e.snapshot().alerts.some((a) => a.severity === 'fault' && a.state === 'active')).toBe(true);
    run(e, 45);
    expect(e.states['crusher']).not.toBe('fault');
    const d = e.downtime.find((x) => x.cause === 'Chute blocked (wet coal)' && x.end !== undefined && x.start >= START);
    expect(d).toBeDefined();
    expect(Math.round((d!.end! - d!.start) / 60000)).toBe(20);
  });
});

describe('network cut (S4)', () => {
  it('buffers while offline and delivers everything with no gap afterwards', () => {
    const e = new Engine({ seed: 4, start: START });
    e.startScenario('S4');
    run(e, 30); // 30 sim minutes
    const mid = e.snapshot();
    expect(mid.path.online).toBe(false);
    expect(mid.path.buffered).toBeGreaterThan(30 * 60 * 23 * 0.9);
    expect(mid.values['cv01.belt_speed'].q).toBe('stale');
    expect(e.history('cv01.gearbox_oil_temp', '1h').every((p) => p.t <= mid.path.lastDelivered)).toBe(true);
    run(e, 40); // outage ends, then 5 s of flushing
    const after = e.snapshot();
    expect(after.path.online).toBe(true);
    expect(after.path.buffered).toBe(0);
    const pts = e.history('cv01.gearbox_oil_temp', '1h');
    let maxGap = 0;
    for (let i = 1; i < pts.length; i++) maxGap = Math.max(maxGap, pts[i].t - pts[i - 1].t);
    expect(maxGap).toBeLessThanOrEqual(60_000);
  });
});

describe('belt slip (S5)', () => {
  it('raises a slip alert and slows the belt', () => {
    const e = new Engine({ seed: 5, start: START });
    const v0 = e.snapshot().values['cv01.belt_speed'].v;
    e.startScenario('S5');
    run(e, 30);
    expect(e.alerts.some((a) => a.tagId === 'cv01.belt_slip' && a.state !== 'cleared')).toBe(true);
    expect(e.snapshot().values['cv01.belt_speed'].v).toBeLessThan(v0);
    expect(e.warp).toBeNull();
  });
});

describe('weekly report (S6)', () => {
  it('jumps to Friday 18:00 with a summary for every weekday', () => {
    const e = new Engine({ seed: 6, start: START });
    e.startScenario('S6');
    const d = new Date(e.now);
    expect(d.getDay()).toBe(5);
    expect(d.getHours()).toBe(18);
    const days = e.snapshot().days.map((x) => x.date);
    for (const want of ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']) expect(days).toContain(want);
    expect(new Set(days).size).toBe(days.length);
  });
});

describe('seeded open alerts', () => {
  it('starts with open advisories that do not turn machines amber and survive the alert check', () => {
    const e = new Engine({ seed: 7, start: Date.UTC(2026, 11, 2, 2, 30) });
    for (let i = 0; i < 120; i++) e.advance(1);
    const snap = e.snapshot();
    const open = snap.alerts.filter((a) => a.severity === 'advisory' && a.state !== 'cleared');
    expect(open.length).toBe(3);
    expect(open.filter((a) => a.state === 'active').length).toBe(2);
    expect(Object.values(snap.states).every((s) => s === 'running')).toBe(true);
  });
});
