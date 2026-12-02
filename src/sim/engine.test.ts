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
  it('keeps OEE in a plausible band and values in range', () => {
    const e = new Engine({ seed: 1, start: START });
    e.setSpeed(60);
    run(e, 120); // 2 sim hours
    const k = e.kpis();
    expect(k.oee).toBeGreaterThan(0.6);
    expect(k.oee).toBeLessThan(0.95);
    const snap = e.snapshot();
    expect(snap.values['filler.fill_volume'].v).toBeGreaterThan(495);
    expect(snap.values['filler.fill_volume'].v).toBeLessThan(506);
    expect(snap.alerts.filter((a) => a.state === 'active')).toHaveLength(0);
  });
});

describe('bearing overheating (S2)', () => {
  it('raises the bearing alert at baseline + 15 °C and stops the time warp', () => {
    const e = new Engine({ seed: 2, start: START });
    e.startScenario('S2');
    expect(e.warp).toBe(1800);
    run(e, 60);
    const a = e.alerts.find((x) => x.tagId === 'conveyor-2.bearing_de_temp' && x.state === 'active');
    expect(a).toBeDefined();
    expect(a!.threshold).toBe(77);
    expect(e.warp).toBeNull();
    expect(e.states['conveyor-2'] === 'warning' || e.states['conveyor-2'] === 'idle').toBe(true);
  });
});

describe('jam and stop (S3)', () => {
  it('stops the filler for 12 minutes and logs the cause', () => {
    const e = new Engine({ seed: 3, start: START });
    e.startScenario('S3');
    run(e, 2);
    expect(e.states['filler']).toBe('fault');
    expect(e.snapshot().alerts.some((a) => a.severity === 'fault' && a.state === 'active')).toBe(true);
    run(e, 30); // 15 sim minutes at 30x
    expect(e.states['filler']).not.toBe('fault');
    const d = e.downtime.find((x) => x.cause.startsWith('Jam'));
    expect(d?.end).toBeDefined();
    expect(Math.round((d!.end! - d!.start) / 60000)).toBe(12);
  });
});

describe('network cut (S4)', () => {
  it('buffers while offline and delivers everything with no gap afterwards', () => {
    const e = new Engine({ seed: 4, start: START });
    e.startScenario('S4');
    run(e, 30); // 30 sim minutes
    const mid = e.snapshot();
    expect(mid.path.online).toBe(false);
    expect(mid.path.buffered).toBeGreaterThan(30 * 60 * 30 * 0.9);
    expect(mid.values['filler.speed'].q).toBe('stale');
    expect(e.history('filler.motor_temp', '1h').every((p) => p.t <= mid.path.lastDelivered)).toBe(true);
    run(e, 40); // outage ends, then 5 s of flushing
    const after = e.snapshot();
    expect(after.path.online).toBe(true);
    expect(after.path.buffered).toBe(0);
    const pts = e.history('filler.motor_temp', '1h');
    let maxGap = 0;
    for (let i = 1; i < pts.length; i++) maxGap = Math.max(maxGap, pts[i].t - pts[i - 1].t);
    expect(maxGap).toBeLessThanOrEqual(60_000);
  });
});

describe('quality drift (S5)', () => {
  it('raises a reject-rate alert and lowers quality', () => {
    const e = new Engine({ seed: 5, start: START });
    const q0 = e.kpis().quality;
    e.startScenario('S5');
    run(e, 30);
    expect(e.alerts.some((a) => a.tagId === 'labeller.reject_rate' && a.state !== 'cleared')).toBe(true);
    expect(e.kpis().quality).toBeLessThan(q0);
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
