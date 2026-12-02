/// <reference lib="webworker" />
import { startHost } from './host';
import type { ToSim } from './protocol';

const host = startHost((m) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m));
self.onmessage = (e: MessageEvent<ToSim>) => host.handle(e.data);
