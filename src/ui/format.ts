import { TAG_BY_ID } from '../sim/model';

const pad = (n: number) => String(n).padStart(2, '0');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const hhmm = (t: number) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const hhmmss = (t: number) => { const d = new Date(t); return `${hhmm(t)}:${pad(d.getSeconds())}`; };
export const dayDate = (t: number) => { const d = new Date(t); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const longDate = (t: number) => { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
export const dayFromYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };

export const int = (n: number) => Math.round(n).toLocaleString('en-US');
export const pct = (n: number, d = 0) => `${(n * 100).toFixed(d)}%`;
export const fmtTag = (tagId: string, v: number) => {
  const tag = TAG_BY_ID[tagId];
  if (!tag) return String(v);
  return tag.counter ? int(v) : v.toLocaleString('en-US', { minimumFractionDigits: tag.decimals, maximumFractionDigits: tag.decimals });
};
export const ago = (now: number, t: number) => {
  const m = Math.round((now - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${m % 60} min ago`;
  return `${Math.floor(h / 24)} d ago`;
};
export const rp = (jt: number, d = 1) => `Rp${jt.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })} jt`;
