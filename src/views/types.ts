import type { Range, Snapshot } from '../sim/model';
import type { ToSim } from '../sim/protocol';

export interface ViewProps {
  snap: Snapshot;
  send: (m: ToSim) => void;
  history: (tagId: string, range: Range) => Promise<{ t: number; v: number }[]>;
}
