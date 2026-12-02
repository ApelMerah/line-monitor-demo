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
