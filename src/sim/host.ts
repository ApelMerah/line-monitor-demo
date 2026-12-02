// Runs the engine and answers messages. Used inside the Web Worker, and on
// the main thread as a fallback when workers are not allowed.
import { Engine } from './engine';
import { TICK_MS, type FromSim, type ToSim } from './protocol';

export function startHost(post: (m: FromSim) => void) {
  const engine = new Engine();
  let last = performance.now();
  const send = () => post({ type: 'snapshot', snap: engine.snapshot() });
  const timer = setInterval(() => {
    const now = performance.now();
    // clamp long pauses (tab in background) so the story does not jump
    const real = Math.min(2, (now - last) / 1000);
    last = now;
    engine.advance(real);
    send();
  }, TICK_MS);
  send();
  const handle = (m: ToSim) => {
    switch (m.type) {
      case 'speed': engine.setSpeed(m.speed); break;
      case 'scenario': engine.startScenario(m.id); break;
      case 'reset': engine.reset(); break;
      case 'ack': engine.acknowledge(m.id); break;
      case 'history':
        post({ type: 'history', reqId: m.reqId, points: engine.history(m.tagId, m.range) });
        return;
    }
    send();
  };
  return { handle, stop: () => clearInterval(timer) };
}
