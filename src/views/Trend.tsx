import { useEffect, useMemo, useState } from 'react';
import { TAG_BY_ID, type Range } from '../sim/model';
import { Chart } from '../ui/Chart';
import { usePalette } from '../ui/theme';
import { hhmm, dayDate } from '../ui/format';
import type { ViewProps } from './types';

/** A tag over 1 h, 24 h or 7 d with its alert threshold drawn as a line. */
export function Trend({ tagId, snap, history, className, compact }: { tagId: string; snap: ViewProps['snap']; history: ViewProps['history']; className?: string; compact?: boolean }) {
  const [range, setRange] = useState<Range>('1h');
  const [pts, setPts] = useState<{ t: number; v: number }[]>([]);
  const pal = usePalette();
  const tag = TAG_BY_ID[tagId];
  const tick = Math.floor(snap.now / (range === '1h' ? 1000 : 60000));
  const path = snap.path;

  useEffect(() => {
    let live = true;
    history(tagId, range).then((p) => { if (live) setPts(p); });
    return () => { live = false; };
  }, [tagId, range, tick, history, path.online, path.flushing]);

  const option = useMemo(() => {
    const thr = tag.alert;
    const lines = [thr?.high, thr?.low].filter((x): x is number => x !== undefined);
    const vals = pts.map((p) => p.v);
    const lo = Math.min(...vals, ...lines, tag.normal[0]);
    const hi = Math.max(...vals, ...lines, tag.normal[1]);
    const pad = (hi - lo) * 0.08 || 1;
    return {
      animation: false,
      grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${v.toFixed(tag.decimals)} ${tag.unit}` },
      xAxis: {
        type: 'time',
        axisLine: { lineStyle: { color: pal.line } },
        axisLabel: { color: pal.muted, hideOverlap: true, formatter: (v: number) => (range === '7d' ? dayDate(v).slice(0, 6) : hhmm(v)) },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value', min: +(lo - pad).toFixed(2), max: +(hi + pad).toFixed(2), scale: true,
        axisLabel: { color: pal.muted, showMinLabel: false, showMaxLabel: false, formatter: (v: number) => v.toFixed(tag.decimals > 1 ? 1 : 0) },
        splitLine: { lineStyle: { color: pal.line, opacity: 0.6 } },
        name: tag.unit, nameTextStyle: { color: pal.muted, align: 'left' },
      },
      series: [{
        type: 'line', showSymbol: false, data: pts.map((p) => [p.t, +p.v.toFixed(3)]),
        lineStyle: { color: pal.data, width: 2 }, itemStyle: { color: pal.data },
        areaStyle: { color: pal.dataSoft },
        markArea: {
          silent: true, itemStyle: { color: pal.line, opacity: 0.25 },
          data: [[{ yAxis: tag.normal[0] }, { yAxis: tag.normal[1] }]],
        },
        markLine: lines.length ? {
          silent: true, symbol: 'none',
          lineStyle: { color: pal.warn, type: 'dashed', width: 1.5 },
          label: { color: pal.warn, formatter: `alert ${'{c}'} ${tag.unit}`, position: 'insideStartTop', fontWeight: 700, backgroundColor: pal.panel, padding: [2, 4], borderRadius: 3 },
          data: lines.map((y) => ({ yAxis: y })),
        } : undefined,
      }],
    };
  }, [pts, pal, tag, range]);

  return (
    <div>
      <div className="card-head">
        <div><h3>{tag.name}</h3><div className="small muted">{compact ? '' : `Grey band: normal range ${tag.normal[0]} to ${tag.normal[1]} ${tag.unit}`}</div></div>
        <div className="seg" role="group" aria-label="Time range">
          {(['1h', '24h', '7d'] as Range[]).map((r) => <button key={r} aria-pressed={range === r} onClick={() => setRange(r)}>{r}</button>)}
        </div>
      </div>
      <Chart option={option} className={className ?? 'chart'} label={`${tag.name} trend over ${range}`} />
    </div>
  );
}
