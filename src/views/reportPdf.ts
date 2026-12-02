import { Pdf, textWidth, wrap } from '../ui/pdf';

export interface ReportData {
  title: string;
  generated: string;
  summary: string;
  kpis: { value: string; label: string }[];
  bars: { label: string; output: number; target: number }[];
  causes: { cause: string; minutes: number }[];
  alerts: { when: string; machine: string; alert: string }[];
  days: { day: string; output: string; plan: string; util: string; down: string }[];
  foot: string;
}

const INK = '#1C1C1C', MUTED = '#6E6A62', LINE = '#E2DDD3', DATA = '#1E4FA3', BRAND = '#1E4FA3', PAPER = '#F7F4EE', MIST = '#B7C4DA', LILAC = '#B497F0';

export function reportPdf(d: ReportData): Blob {
  const pdf = new Pdf();
  const L = 48, R = pdf.w - 48, W = R - L, BOTTOM = pdf.h - 56;
  let y = 64;
  const need = (h: number) => { if (y + h > BOTTOM) { pdf.addPage(); y = 64; } };
  const para = (s: string, size: number, color = INK, bold = false, gap = 1.35) => {
    for (const ln of wrap(s, size, W, bold)) { need(size * gap); pdf.text(ln, L, y, size, { color, bold }); y += size * gap; }
  };

  // brand v5 header block: Calvin blue band, mist kicker, paper title ending in a lilac full stop
  const titleLines = wrap(d.title, 20, W - 12, true);
  const bandH = 64 + titleLines.length * 25;
  pdf.rect(0, 0, pdf.w, bandH, BRAND);
  pdf.text('WEEKLY LINE REPORT', L, 40, 8.5, { color: MIST, bold: true });
  y = 66;
  titleLines.forEach((ln, i) => {
    pdf.text(ln, L, y, 20, { bold: true, color: PAPER });
    if (i === titleLines.length - 1) pdf.text('.', L + textWidth(ln, 20, true), y, 20, { bold: true, color: LILAC });
    y += 25;
  });
  y = bandH + 24;
  pdf.text(d.generated, L, y, 9, { color: MUTED }); y += 20;
  para(d.summary, 11);
  y += 10;

  // KPI row
  const kw = (W - 3 * 12) / 4;
  d.kpis.forEach((k, i) => {
    const x = L + i * (kw + 12);
    pdf.line(x, y, x + kw, y, BRAND, 1.5);
    pdf.text(k.value, x, y + 24, 20, { bold: true });
    pdf.text(k.label, x, y + 40, 9, { color: MUTED });
  });
  y += 64;

  // bar chart: output against plan
  pdf.text('Output by day against plan', L, y, 12, { bold: true }); y += 12;
  const chH = 130, chTop = y + 10, chBot = chTop + chH;
  const max = Math.max(1, ...d.bars.flatMap((b) => [b.output, b.target])) * 1.1;
  const step = max > 20000 ? 10000 : max > 8000 ? 5000 : 2000;
  for (let v = 0; v <= max; v += step) {
    const yy = chBot - (v / max) * chH;
    pdf.line(L + 34, yy, R, yy, LINE, 0.5);
    pdf.text(v >= 1000 ? `${v / 1000}k` : `${v}`, L + 28, yy + 3, 8, { color: MUTED, align: 'right' });
  }
  const slot = (W - 40) / Math.max(1, d.bars.length);
  const bw = Math.min(40, slot * 0.5);
  d.bars.forEach((b, i) => {
    const cx = L + 40 + slot * i + slot / 2;
    const h = (b.output / max) * chH;
    pdf.rect(cx - bw / 2, chBot - h, bw, h, DATA);
    if (h > 14) pdf.text(`${Math.round(b.output / 1000)}k`, cx + 7, chBot - h + 11, 8, { color: '#ffffff', bold: true, align: 'right' });
    const ty = chBot - (b.target / max) * chH;
    pdf.line(cx - slot * 0.4, ty, cx + slot * 0.4, ty, MUTED, 1.2, true);
    pdf.text(b.label, cx - 8, chBot + 12, 9, { color: INK });
  });
  y = chBot + 22;
  pdf.rect(L, y - 7, 8, 8, DATA); pdf.text('Output (t)', L + 12, y, 9, { color: MUTED });
  pdf.line(L + 80, y - 3, L + 96, y - 3, MUTED, 1.2, true); pdf.text('Plan', L + 100, y, 9, { color: MUTED });
  y += 24;

  // tables
  const table = (head: string, cols: { label: string; w: number; right?: boolean }[], rows: string[][]) => {
    need(42 + Math.min(rows.length, 3) * 26);
    pdf.text(head, L, y, 12, { bold: true }); y += 16;
    let x = L;
    cols.forEach((c) => { pdf.text(c.label, c.right ? x + c.w * W - 4 : x, y, 9, { bold: true, color: MUTED, align: c.right ? 'right' : 'left' }); x += c.w * W; });
    y += 6; pdf.line(L, y, R, y, LINE); y += 13;
    for (const r of rows) {
      const cells = r.map((v, i) => wrap(v, 9.5, cols[i].w * W - 8));
      const h = Math.max(...cells.map((c) => c.length)) * 12;
      need(h + 6);
      x = L;
      cells.forEach((lines, i) => {
        lines.forEach((ln, k) => pdf.text(ln, cols[i].right ? x + cols[i].w * W - 4 : x, y + k * 12, 9.5, { align: cols[i].right ? 'right' : 'left' }));
        x += cols[i].w * W;
      });
      y += h - 3; pdf.line(L, y, R, y, LINE, 0.5); y += 12;
    }
    y += 10;
  };
  table('Top downtime causes, current shift', [{ label: 'Cause', w: 0.8 }, { label: 'Minutes', w: 0.2, right: true }],
    d.causes.length ? d.causes.map((c) => [c.cause, String(Math.round(c.minutes))]) : [['None', '']]);
  table('Alerts this week', [{ label: 'When', w: 0.18 }, { label: 'Machine', w: 0.2 }, { label: 'Alert', w: 0.62 }],
    d.alerts.length ? d.alerts.map((a) => [a.when, a.machine, a.alert]) : [['None', '', '']]);
  table('By day', [{ label: 'Day', w: 0.28 }, { label: 'Output (t)', w: 0.18, right: true }, { label: 'Plan (t)', w: 0.18, right: true }, { label: 'Utilisation', w: 0.18, right: true }, { label: 'Downtime', w: 0.18, right: true }],
    d.days.map((r) => [r.day, r.output, r.plan, r.util, r.down]));

  para(d.foot, 8.5, MUTED);
  return pdf.blob(d.title);
}
