// A small PDF writer: text in the PDF's built-in Helvetica, lines and filled boxes.
// No fonts, images or encoded payloads are embedded, so the file stays plain and small.

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;

// Helvetica advance widths (per 1000 em) for printable ASCII 32..126, from the standard AFM.
const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

// WinAnsi bytes for the few non-ASCII characters the report uses.
const ANSI: Record<string, number> = { '°': 0xb0, '×': 0xd7, '÷': 0xf7, '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '–': 0x96, '—': 0x97, '·': 0xb7, '…': 0x85, 'é': 0xe9 };

function bytesOf(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c >= 32 && c < 127) out.push(c);
    else if (ANSI[ch]) out.push(ANSI[ch]);
    else if (ch === '→') out.push(...[45, 62]);
    else out.push(63);
  }
  return out;
}

export function textWidth(s: string, size: number, bold = false): number {
  const w = bold ? W_BOLD : W_REG;
  let t = 0;
  for (const b of bytesOf(s)) t += b >= 32 && b < 127 ? w[b - 32] : 556;
  return (t / 1000) * size;
}

export function wrap(s: string, size: number, maxW: number, bold = false): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (textWidth(next, size, bold) <= maxW || !line) line = next;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  return lines;
}

const esc = (bytes: number[]) =>
  bytes.map((b) => (b === 40 || b === 41 || b === 92 ? `\\${String.fromCharCode(b)}` : b < 127 ? String.fromCharCode(b) : `\\${b.toString(8).padStart(3, '0')}`)).join('');
const n = (v: number) => (Math.round(v * 100) / 100).toString();

export class Pdf {
  readonly w = 595.28;
  readonly h = 841.89;
  private pages: string[] = [];
  private ops: string[] = [];
  constructor() { this.addPage(); }

  addPage() {
    if (this.ops.length) this.pages.push(this.ops.join('\n'));
    this.ops = [];
  }

  /** y is measured from the top of the page, in points, at the text baseline. */
  text(s: string, x: number, y: number, size: number, opts: { bold?: boolean; color?: string; align?: 'left' | 'right' } = {}) {
    const bold = !!opts.bold;
    const [r, g, b] = hex(opts.color ?? '#14171a');
    const xx = opts.align === 'right' ? x - textWidth(s, size, bold) : x;
    this.ops.push(`BT ${n(r)} ${n(g)} ${n(b)} rg /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${n(xx)} ${n(this.h - y)} Td (${esc(bytesOf(s))}) Tj ET`);
  }

  rect(x: number, y: number, w: number, h: number, color: string) {
    const [r, g, b] = hex(color);
    this.ops.push(`${n(r)} ${n(g)} ${n(b)} rg ${n(x)} ${n(this.h - y - h)} ${n(w)} ${n(h)} re f`);
  }

  line(x1: number, y1: number, x2: number, y2: number, color: string, width = 0.75, dash = false) {
    const [r, g, b] = hex(color);
    this.ops.push(`${n(r)} ${n(g)} ${n(b)} RG ${n(width)} w ${dash ? '[3 3] 0 d' : '[] 0 d'} ${n(x1)} ${n(this.h - y1)} m ${n(x2)} ${n(this.h - y2)} l S`);
  }

  /** Returns the finished file. */
  blob(title: string): Blob {
    this.addPage();
    const objs: string[] = [];
    const add = (s: string) => { objs.push(s); return objs.length; };
    const catalog = add('');
    const pagesId = add('');
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids: number[] = [];
    for (const content of this.pages) {
      const c = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n(this.w)} ${n(this.h)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`));
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    const info = add(`<< /Title (${esc(bytesOf(title))}) /Producer (Line Monitor demo) >>`);

    // Build as bytes so the cross-reference offsets are exact (content may hold octal escapes only, so it is ASCII).
    let out = '%PDF-1.4\n';
    const offsets: number[] = [];
    objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new Blob([out], { type: 'application/pdf' });
  }
}
