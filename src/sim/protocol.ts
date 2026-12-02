import type { Range, ScenarioId, Snapshot } from './model';

export type ToSim =
  | { type: 'speed'; speed: number }
  | { type: 'scenario'; id: ScenarioId }
  | { type: 'reset' }
  | { type: 'ack'; id: string }
  | { type: 'history'; reqId: number; tagId: string; range: Range };

export type FromSim =
  | { type: 'snapshot'; snap: Snapshot }
  | { type: 'history'; reqId: number; points: { t: number; v: number }[] };

export const TICK_MS = 500;
