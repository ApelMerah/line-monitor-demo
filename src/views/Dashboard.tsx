import { useEffect, useMemo, useState } from 'react';
import { ASSETS, ASSET_BY_ID, PLANNED_RATE, TAGS, TAG_BY_ID } from '../sim/model';
import { Chart } from '../ui/Chart';
import { usePalette } from '../ui/theme';
import { hhmm, int, pct } from '../ui/format';
import { StateChip } from '../ui/icons';
import { Trend } from './Trend';
import type { ViewProps } from './types';

export default function Dashboard({ snap, history }: ViewProps) {
  const k = snap.kpis;
  const pal = usePalette();
  const [trendTag, setTrendTag] = useState('conveyor-2.bearing_de_temp');
  const [outPts, setOutPts] = useState<{ t: number; v: number }[]>([]);
  const minuteTick = Math.floor(snap.now / 60000);

  useEffect(() => {
    let live = true;
    history('labeller.count', '24h').then((p) => { if (live) setOutPts(p.filter((x) => x.t >= k.shiftStart)); });
    return () => { live = false; };
  }, [minuteTick, k.shiftStart, history]);

  const lineState = snap.path.online
    ? (Object.values(snap.states).includes('fault') ? 'fault' : Object.values(snap.states).includes('warning') ? 'warning' : snap.states.filler === 'idle' ? 'idle' : 'running')
    : 'stale';
  const vsTarget = k.target ? k.output / k.target : 0;

  const outOption = useMemo(() => {
    const end = k.shiftStart + 8 * 3600e3;
    return {
      animation: false,
      grid: { left: 8, right: 20, top: 30, bottom: 8, containLabel: true },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${int(v)} packs` },
      legend: { top: 0, right: 0, textStyle: { color: pal.muted }, itemWidth: 16 },
      xAxis: { type: 'time', min: k.shiftStart, max: end, axisLabel: { color: pal.muted, formatter: (v: number) => hhmm(v), hideOverlap: true }, splitNumber: 4, axisLine: { lineStyle: { color: pal.line } }, splitLine: { show: false } },
      yAxis: { type: 'value', axisLabel: { color: pal.muted, formatter: (v: number) => (v >= 1000 ? `${v / 1000}k` : v) }, splitLine: { lineStyle: { color: pal.line, opacity: 0.6 } } },
      series: [
        { name: 'Target', type: 'line', showSymbol: false, data: [[k.shiftStart, 0], [end, PLANNED_RATE * 480]], lineStyle: { color: pal.muted, type: 'dashed', width: 1.5 }, itemStyle: { color: pal.muted } },
        { name: 'Packs out', type: 'line', showSymbol: false, data: [...outPts.map((p) => [p.t, p.v]), [snap.now, snap.values['labeller.count'].v]], lineStyle: { color: pal.data, width: 2.5 }, itemStyle: { color: pal.data }, areaStyle: { color: pal.dataSoft } },
      ],
    };
  }, [outPts, pal, k.shiftStart, snap.now, snap.values]);

  const causes = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of snap.downtime) {
      const mins = ((d.end ?? snap.now) - Math.max(d.start, k.shiftStart)) / 60000;
      m.set(d.cause, (m.get(d.cause) ?? 0) + mins);
    }
    return [...m.entries()].sort((a, b) => a[1] - b[1]);
  }, [snap.downtime, snap.now, k.shiftStart]);

  const dtOption = useMemo(() => ({
    animation: false,
    grid: { left: 8, right: 40, top: 8, bottom: 8, containLabel: true },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => `${v.toFixed(0)} min` },
    xAxis: { type: 'value', axisLabel: { color: pal.muted }, splitLine: { lineStyle: { color: pal.line, opacity: 0.6 } } },
    yAxis: { type: 'category', data: causes.map((c) => c[0]), axisLabel: { color: pal.ink, width: 150, overflow: 'truncate' }, axisLine: { lineStyle: { color: pal.line } }, axisTick: { show: false } },
    series: [{
      type: 'bar', data: causes.map((c) => ({ value: +c[1].toFixed(1), itemStyle: { color: c[0].startsWith('Jam') ? pal.fault : pal.data } })),
      barMaxWidth: 22, label: { show: true, position: 'right', color: pal.ink, formatter: (p: { value: number }) => `${Math.round(p.value)} min` },
    }],
  }), [causes, pal]);

  return (
    <div>
      <div className="card-head" style={{ marginBottom: 14 }}>
        <div><h1>Line dashboard</h1><div className="small muted">{k.shiftName} · OEE = availability × performance × quality</div></div>
        <StateChip state={lineState} />
      </div>

      <div className="kpis">
        <div className="kpi card">
          <div className="label">Output this shift</div>
          <div className="value num">{int(k.output)}</div>
          <div className="sub num">{pct(vsTarget)} of target {int(k.target)} so far</div>
          <div className="meter"><i style={{ width: `${Math.min(100, vsTarget * 100)}%` }} /></div>
        </div>
        <div className="kpi card">
          <div className="label">OEE</div>
          <div className="value num">{pct(k.oee)}</div>
          <div className="apq">
            <div>Availability<b className="num">{pct(k.availability)}</b></div>
            <div>Performance<b className="num">{pct(k.performance)}</b></div>
            <div>Quality<b className="num">{pct(k.quality, 1)}</b></div>
          </div>
        </div>
        <div className="kpi card">
          <div className="label">Downtime this shift</div>
          <div className="value num">{Math.round(k.downtimeMin)} min</div>
          <div className="sub">{snap.downtime.length} stops, longest {Math.round(Math.max(0, ...snap.downtime.map((d) => ((d.end ?? snap.now) - d.start) / 60000)))} min</div>
        </div>
        <div className="kpi card">
          <div className="label">Line speed now</div>
          <div className="value num">{Math.round(k.ratePerMin)}</div>
          <div className="sub">packs per minute, rated 120</div>
          <div className="meter"><i style={{ width: `${Math.min(100, (k.ratePerMin / 120) * 100)}%` }} /></div>
        </div>
      </div>

      <div className="two" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card-head"><h2>Output against target</h2><span className="small muted">packs since {hhmm(k.shiftStart)}</span></div>
          <Chart option={outOption} label="Cumulative output against target for the shift" />
        </div>
        <div className="card">
          <div className="card-head"><h2>Downtime by cause</h2><span className="small muted">minutes this shift</span></div>
          {causes.length ? <Chart option={dtOption} label="Downtime minutes by cause this shift" /> : <p className="muted">No stops yet this shift.</p>}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Trend</h2>
          <select value={trendTag} onChange={(e) => setTrendTag(e.target.value)} aria-label="Tag to show">
            {ASSETS.map((a) => (
              <optgroup key={a.id} label={a.name}>
                {TAGS.filter((t) => t.assetId === a.id && !t.counter).map((t) => <option key={t.id} value={t.id}>{ASSET_BY_ID[t.assetId].name}: {t.name}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <Trend key={trendTag} tagId={trendTag} snap={snap} history={history} />
        <p className="small muted" style={{ margin: '6px 0 0' }}>{TAG_BY_ID[trendTag].alert ? `Dashed line: ${TAG_BY_ID[trendTag].alert!.label.toLowerCase()}.` : 'No alert rule on this tag.'}</p>
      </div>
    </div>
  );
}
