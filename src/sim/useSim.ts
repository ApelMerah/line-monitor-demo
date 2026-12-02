import { useCallback, useEffect, useRef, useState } from 'react';
import type { Range, Snapshot } from './model';
import type { FromSim, ToSim } from './protocol';
import { startHost } from './host';
import SimWorker from './worker?worker&inline';

type Sender = (m: ToSim) => void;

export function useSim() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const sendRef = useRef<Sender>(() => {});
  const pending = useRef(new Map<number, (p: { t: number; v: number }[]) => void>());
  const seq = useRef(1);

  useEffect(() => {
    const onMsg = (m: FromSim) => {
      if (m.type === 'snapshot') setSnap(m.snap);
      else {
        const cb = pending.current.get(m.reqId);
        if (cb) { pending.current.delete(m.reqId); cb(m.points); }
      }
    };
    let cleanup: () => void = () => {};
    const mainThread = () => {
      // workers blocked or silent (strict hosting): run the simulator on the main thread
      const host = startHost((m) => queueMicrotask(() => onMsg(m)));
      sendRef.current = (m) => host.handle(m);
      cleanup = host.stop;
    };
    try {
      const w = new SimWorker();
      let heard = false;
      const timer = window.setTimeout(() => {
        if (!heard) { w.terminate(); mainThread(); }
      }, 2500);
      w.onmessage = (e: MessageEvent<FromSim>) => { heard = true; onMsg(e.data); };
      w.onerror = () => { if (!heard) { window.clearTimeout(timer); w.terminate(); mainThread(); } };
      sendRef.current = (m) => w.postMessage(m);
      cleanup = () => { window.clearTimeout(timer); w.terminate(); };
    } catch {
      mainThread();
    }
    return () => cleanup();
  }, []);

  const send = useCallback((m: ToSim) => sendRef.current(m), []);
  const history = useCallback(
    (tagId: string, range: Range) =>
      new Promise<{ t: number; v: number }[]>((resolve) => {
        const reqId = seq.current++;
        pending.current.set(reqId, resolve);
        sendRef.current({ type: 'history', reqId, tagId, range });
      }),
    [],
  );
  return { snap, send, history };
}
