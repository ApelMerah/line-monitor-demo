import { useEffect, useMemo, useState } from 'react';
import { hostDownloads, savePdf } from '../ui/savePdf';
import { reportPdf } from './reportPdf';
import { ASSET_BY_ID } from '../sim/model';
import { mondayOf } from '../sim/engine';
import { Chart } from '../ui/Chart';
import { dayDate, dayFromYmd, hhmm, int, longDate, pct } from '../ui/format';
import type { ViewProps } from './types';

// The report is a printed page, so it uses fixed print colours rather than the theme.
const INK = '#1C1C1C', MUTED = '#6E6A62', LINE = '#E2DDD3', DATA = '#1E4FA3';

export default function Report({ snap }: ViewProps) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  // Ask the host early so the click is quick. On a public link the host gives no downloads and the
  // sandboxed frame cannot download either, so the button is replaced by a note instead of doing nothing.
  const [canSave, setCanSave] = useState(true);
  useEffect(() => {
    let framed = true;
    try { framed = window.self !== window.top; } catch { framed = true; }
    void hostDownloads().then((d) => setCanSave(!!d || !framed));
  }, []);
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
      { name: 'Output', type: 'bar', data: week.map((d) => d.output), itemStyle: { color: DATA }, barMaxWidth: 36, label: { show: true, position: 'insideTop', color: '#ffffff', fontSize: 11, fontWeight: 600, formatter: (p: { value: number }) => `${Math.round(p.value / 1000)}k` } },
      { name: 'Target', type: 'line', data: week.map((d) => d.target), symbol: 'circle', symbolSize: 5, lineStyle: { color: MUTED, type: 'dashed' }, itemStyle: { color: MUTED } },
    ],
  }), [week]);

  return (
    <div className="report-wrap">
      <div className="report-actions" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', width: 'min(794px, 100%)', justifyContent: 'space-between' }}>
        <div><h1>Weekly report</h1><div className="small muted">Sent every Friday at 18:00 to the site manager and maintenance lead.</div></div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {note && <span className="small muted" role="status">{note}</span>}
          {!canSave && <span className="small muted">The PDF copy goes out by email every Friday.</span>}
          {canSave && <button className="btn" disabled={busy} onClick={async () => {
            setBusy(true); setNote('Making the PDF…');
            try {
              const blob = reportPdf({
                title: `Coal conveyor, week of ${longDate(monday)}`,
                generated: `Generated ${dayDate(snap.now)} ${hhmm(snap.now)}`,
                summary: `The system loaded ${int(sum.output)} t of coal, ${pct(sum.target ? sum.output / sum.target : 0)} of plan, at an average utilisation of ${pct(oee)}.${causes[0] ? ` The biggest loss was ${causes[0][0].toLowerCase()}.` : ''}`,
                kpis: [
                  { value: int(sum.output), label: 'tonnes loaded' }, { value: pct(oee), label: 'average utilisation' },
                  { value: `${int(sum.down)} min`, label: 'downtime' }, { value: String(sum.alerts), label: 'alerts raised' },
                ],
                bars: week.map((d) => ({ label: dayDate(dayFromYmd(d.date)).slice(0, 3), output: d.output, target: d.target })),
                causes: causes.map(([cause, minutes]) => ({ cause, minutes })),
                alerts: weekAlerts.map((a) => ({ when: `${dayDate(a.raisedAt).slice(0, 3)} ${hhmm(a.raisedAt)}`, machine: ASSET_BY_ID[a.assetId].name, alert: a.message })),
                days: week.map((d) => ({ day: dayDate(dayFromYmd(d.date)), output: int(d.output), plan: int(d.target), util: pct(d.oee), down: `${d.downtimeMin} min` })),
                foot: 'Demo report with simulated data. Plan = 1,200 t per hour over the hours so far; utilisation = tonnes loaded ÷ (hours × the rated 1,500 t/h).',
              });
              const r = await savePdf(blob, `weekly-report-${new Date(monday).toISOString().slice(0, 10)}.pdf`);
              setNote(r === 'saved' || r === 'downloaded' ? 'PDF saved.' : r === 'declined' ? '' : 'Could not save here. Try Print instead.');
              if (r === 'failed') { try { window.print(); } catch { /* printing blocked */ } }
            } catch { setNote('Could not make the PDF.'); }
            setBusy(false);
          }}>{busy ? 'Saving…' : 'Save as PDF'}</button>}
        </div>
      </div>
      <article className="report" aria-label="Weekly line report">
        <div className="rband">
          <p className="rkicker">WEEKLY LINE REPORT</p>
          <h1>Coal conveyor, week of {longDate(monday)}<span className="dot">.</span></h1>
        </div>
        <span style={{ fontSize: 12, color: MUTED }}>Generated {dayDate(snap.now)} {hhmm(snap.now)}</span>
        <p style={{ margin: '8px 0 0', fontSize: 14 }}>
          The system loaded <b>{int(sum.output)} t</b> of coal, <b>{pct(sum.target ? sum.output / sum.target : 0)}</b> of plan, at an average utilisation of <b>{pct(oee)}</b>. {causes[0] ? <>The biggest loss was <b>{causes[0][0].toLowerCase()}</b>.</> : null}
        </p>
        <div className="rgrid">
          <div className="rk"><b className="num">{int(sum.output)}</b><span>tonnes loaded</span></div>
          <div className="rk"><b className="num">{pct(oee)}</b><span>average utilisation</span></div>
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
          <thead><tr><th>Day</th><th className="r">Output</th><th className="r">Plan</th><th className="r">Utilisation</th><th className="r">Downtime</th></tr></thead>
          <tbody>{week.map((d) => <tr key={d.date}><td>{dayDate(dayFromYmd(d.date))}</td><td className="r num">{int(d.output)}</td><td className="r num">{int(d.target)}</td><td className="r num">{pct(d.oee)}</td><td className="r num">{d.downtimeMin} min</td></tr>)}</tbody>
        </table>
        <p className="foot">Demo report with simulated data. Plan = 1,200 t per hour over the hours so far; utilisation = tonnes loaded ÷ (hours × the rated 1,500 t/h).</p>
      </article>
    </div>
  );
}
