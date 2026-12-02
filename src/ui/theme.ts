import { useEffect, useState } from 'react';

/** Resolved colours for canvas charts, re-read when the theme changes. */
export interface Palette { ink: string; muted: string; line: string; data: string; dataSoft: string; warn: string; fault: string; ok: string; idle: string; stale: string; panel: string }

function read(): Palette {
  const probe = document.createElement('span');
  document.body.appendChild(probe);
  const get = (v: string) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
  const p = {
    ink: get('--ink'), muted: get('--muted'), line: get('--line'), data: get('--data'), dataSoft: get('--data-soft'),
    warn: get('--warn'), fault: get('--fault'), ok: get('--ok'), idle: get('--idle'), stale: get('--stale'), panel: get('--panel-2'),
  };
  probe.remove();
  return p;
}

export function usePalette(): Palette {
  const [p, setP] = useState<Palette>(() => read());
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setP(read());
    mq.addEventListener('change', on);
    const mo = new MutationObserver(on);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { mq.removeEventListener('change', on); mo.disconnect(); };
  }, []);
  return p;
}
