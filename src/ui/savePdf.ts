// Turns the on-screen report into an A4 PDF in the browser and offers it to the viewer.
// Inside a claude.ai artifact the frame cannot download or print directly, so it asks the
// host through the `downloads` capability; elsewhere it falls back to a normal download.

type Downloads = { save(f: { filename: string; data: Blob }): Promise<unknown> };
type ClaudeHost = { use(name: string): Promise<unknown> };

let downloadsP: Promise<Downloads | null> | null = null;
export function hostDownloads(): Promise<Downloads | null> {
  if (!downloadsP) {
    const c = (window as unknown as { claude?: ClaudeHost }).claude;
    downloadsP = c?.use ? c.use('downloads').then((d) => (d as Downloads) ?? null).catch(() => null) : Promise.resolve(null);
  }
  return downloadsP;
}

export async function reportPdf(el: HTMLElement): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')]);
  const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', windowWidth: Math.max(el.scrollWidth, 794) });
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = 210, pageH = 297, margin = 10;
  const w = pageW - margin * 2;
  const pxPerMm = canvas.width / w;
  const sliceH = Math.floor((pageH - margin * 2) * pxPerMm);
  for (let y = 0, page = 0; y < canvas.height; y += sliceH, page++) {
    const h = Math.min(sliceH, canvas.height - y);
    const part = document.createElement('canvas');
    part.width = canvas.width; part.height = h;
    part.getContext('2d')!.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    if (page) pdf.addPage();
    pdf.addImage(part.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, w, h / pxPerMm);
  }
  return pdf.output('blob');
}

export type SaveResult = 'saved' | 'declined' | 'downloaded' | 'failed';

export async function savePdf(blob: Blob, filename: string): Promise<SaveResult> {
  const d = await hostDownloads();
  if (d) {
    try { await d.save({ filename, data: blob }); return 'saved'; }
    catch (e) { return (e as { code?: string })?.code === 'declined' ? 'declined' : 'failed'; }
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'downloaded';
  } catch { return 'failed'; }
}
