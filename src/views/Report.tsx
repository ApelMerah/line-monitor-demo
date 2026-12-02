import { useMemo } from 'react';
import { ASSET_BY_ID } from '../sim/model';
import { mondayOf } from '../sim/engine';
import { Chart } from '../ui/Chart';
import { dayDate, dayFromYmd, hhmm, int, longDate, pct } from '../ui/format';
import type { ViewProps } from './types';

// The report is a printed page, so it uses fixed print colours rather than the theme.
const INK = '#14171a', MUTED = '#5b6168', LINE = '#d9dbd6', DATA = '#1f5fbf';

export default function Report({ snap }: ViewProps) {
  const monday = mondayOf(snap.now);
  const week = snap.days.filter((d) => {
    const t = dayFromYmd(d.date);
    return t >= monday && t < monday + 7 * 864e5;
  });
  const sum = week.reduce((s, d) => ({ output: s.output + d.output, target: s.target + d.target, down: s.down + d.downtimeMin, alerts: s.alerts + d.alerts }), { output: 0, target: 0, down: 0, alerts: 0 });
  const oee = week.length ? week.reduce((s, d) => s + d.oee, 0) / week.length : 0;

  const causes = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of snap.downtime) m.set(d.cause, (m.get(d.cause) ?? 0) + ((d.end ?? snap.now) - d.start) / 60000);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  }, [snap.downtime, snap.now]);

  const weekAlerts = snap.alerts.filter((a) => a.raisedAt >= monday).slice(0, 6);

  const option = useMemo(() => ({
    animation: false,
    grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
    legend: { top: 0, right: 0, textStyle: { color: MUTED }, itemWidth: 14 },
    xAxis: { type: 'category', data: week.map((d) => dayDate(dayFromYmd(d.date)).slice(0, 3)), axisLabel: { color: INK }, axisLine: { lineStyle: { color: LINE } }, axisTick: { show: false } },
    yAxis: { type: 'value', axisLabel: { color: MUTED, formatter: (v: number) => `${v / 1000}k` }, splitLine: { lineStyle: { color: LINE } } },
    series: [
      { name: 'Output', type: 'bar', data: week.map((d) => d.output), itemStyle: { color: DATA }, barMaxWidth: 36, label: { show: true, position: 'top', color: INK, fontSize: 11, formatter: (p: { value: number }) => `${Math.round(p.value / 1000)}k` } },
      { name: 'Target', type: 'line', data: week.map((d) => d.target), symbol: 'none', lineStyle: { color: MUTED, type: 'dashed' }, itemStyle: { color: MUTED }, step: 'middle' },
    ],
  }), [week]);

  return (
    <div className="report-wrap">
      <div className="report-actions" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', width: 'min(794px, 100%)', justifyContent: 'space-between' }}>
        <div><h1>Weekly report</h1><div className="small muted">Sent every Friday at 18:00 to the plant manager and maintenance lead.</div></div>
        <button className="btn" onClick={() => { try { window.print(); } catch { /* printing blocked in some viewers */ } }}>Print or save as PDF</button>
      </div>
      <article className="report" aria-label="Weekly line report">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'baseline' }}>
          <h1>Packing line 1, week of {longDate(monday)}</h1>
          <span style={{ fontSize: 12, color: MUTED }}>Generated {dayDate(snap.now)} {hhmm(snap.now)}</span>
        </div>
        <p style={{ margin: '8px 0 0', fontSize: 14 }}>
          The line made <b>{int(sum.output)}</b> good packs, <b>{pct(sum.target ? sum.output / sum.target : 0)}</b> of plan, at an average OEE of <b>{pct(oee)}</b>. {causes[0] ? <>The biggest loss was <b>{causes[0][0].toLowerCase()}</b>.</> : null}
        </p>
        <div className="rgrid">
          <div className="rk"><b className="num">{int(sum.output)}</b><span>good packs</span></div>
          <div className="rk"><b className="num">{pct(oee)}</b><span>average OEE</span></div>
          <div className="rk"><b className="num">{int(sum.down)} min</b><span>downtime</span></div>
          <div className="rk"><b className="num">{sum.alerts}</b><span>alerts raised</span></div>
        </div>
        <h3 style={{ color: INK }}>Output by day against plan</h3>
        <Chart option={option} label="Output by day against plan" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 20, marginTop: 16 }}>
          <div>
            <h3 style={{ color: INK, marginBottom: 6 }}>Top downtime causes, current shift</h3>
            <table><thead><tr><th>Cause</th><th className="r">Minutes</th></tr></thead>
              <tbody>{causes.map(([c, m]) => <tr key={c}><td>{c}</td><td className="r num">{Math.round(m)}</td></tr>)}</tbody></table>
          </div>
          <div>
            <h3 style={{ color: INK, marginBottom: 6 }}>Alerts this week</h3>
            <table><thead><tr><th>When</th><th>Machine</th><th>Alert</th></tr></thead>
              <tbody>{weekAlerts.length ? weekAlerts.map((a) => <tr key={a.id}><td className="num">{dayDate(a.raisedAt).slice(0, 3)} {hhmm(a.raisedAt)}</td><td>{ASSET_BY_ID[a.assetId].name}</td><td>{a.message}</td></tr>) : <tr><td colSpan={3}>None</td></tr>}</tbody></table>
          </div>
        </div>
        <table style={{ marginTop: 16 }}>
          <thead><tr><th>Day</th><th className="r">Output</th><th className="r">Plan</th><th className="r">OEE</th><th className="r">Downtime</th></tr></thead>
          <tbody>{week.map((d) => <tr key={d.date}><td>{dayDate(dayFromYmd(d.date))}</td><td className="r num">{int(d.output)}</td><td className="r num">{int(d.target)}</td><td className="r num">{pct(d.oee)}</td><td className="r num">{d.downtimeMin} min</td></tr>)}</tbody>
        </table>
        <p className="foot">Demo report with simulated data. Plan = 100 packs per minute over the hours run so far; OEE = availability × performance × quality against the rated 120 packs per minute.</p>
      </article>
    </div>
  );
}
