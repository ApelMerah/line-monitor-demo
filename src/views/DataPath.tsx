import { useMemo } from 'react';
import { Background, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import { TAGS } from '../sim/model';
import { ago, hhmmss, int } from '../ui/format';
import { useNarrow } from '../ui/useNarrow';
import type { ViewProps } from './types';

type PathData = {
  name: string; sub: string; big?: string; kind?: 'plc' | 'down';
  buffer?: number; vertical: boolean;
};
type PathNode = Node<PathData, 'step'>;

function Step({ data }: NodeProps<PathNode>) {
  const tp = data.vertical ? Position.Top : Position.Left;
  const sp = data.vertical ? Position.Bottom : Position.Right;
  return (
    <div className={`path-node ${data.kind ?? ''}`}>
      <Handle type="target" position={tp} />
      <div className="name">{data.name}</div>
      <div className="sub">{data.sub}</div>
      {data.big && <div className="big num">{data.big}</div>}
      {data.buffer !== undefined && (
        <div className="buffer" role="meter" aria-label="Gateway buffer used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(data.buffer * 100)}>
          <i style={{ width: `${Math.min(100, Math.max(data.buffer > 0 ? 2 : 0, data.buffer * 100))}%` }} />
        </div>
      )}
      <Handle type="source" position={sp} />
    </div>
  );
}
const nodeTypes = { step: Step };

export default function DataPath({ snap, send }: ViewProps) {
  const p = snap.path;
  const vertical = useNarrow();
  const online = p.online;
  const used = p.bufferCapacity ? p.buffered / p.bufferCapacity : 0;

  const steps: { id: string; data: Omit<PathData, 'vertical'> }[] = useMemo(() => [
    { id: 'plc', data: { name: 'PLC', sub: 'Conveyor controller, read-only', big: `${TAGS.length} tags`, kind: 'plc' } },
    {
      id: 'gw', data: {
        name: 'Edge gateway', sub: online ? (p.flushing ? 'Sending buffered data' : 'Reading every second') : 'Internet down, buffering',
        big: p.buffered > 0 ? `${int(p.buffered)} held` : 'Buffer empty', buffer: used,
      },
    },
    { id: 'mqtt', data: { name: 'MQTT broker', sub: 'Outbound only, TLS', big: online ? 'Connected' : 'No contact', kind: online ? undefined : 'down' } },
    { id: 'db', data: { name: 'Time-series database', sub: 'AWS Jakarta', big: `${int(p.sent)} stored` } },
    { id: 'dash', data: { name: 'Dashboard and alerts', sub: 'Desktop, phone, WhatsApp, email', big: online && !p.flushing ? 'Live' : `Data to ${hhmmss(p.lastDelivered)}` } },
  ], [online, p.flushing, p.buffered, p.sent, p.lastDelivered, used]);

  const nodes: PathNode[] = steps.map((s, i) => ({
    id: s.id, type: 'step', draggable: false,
    position: vertical ? { x: 0, y: i * 150 } : { x: i * 250, y: 0 },
    data: { ...s.data, vertical },
  }));

  const edges: Edge[] = steps.slice(1).map((s, i) => {
    const from = steps[i].id;
    const cut = !online && (from === 'gw' || from === 'mqtt' || from === 'db');
    return {
      id: `${from}-${s.id}`, source: from, target: s.id, animated: !cut,
      style: { stroke: cut ? 'var(--stale)' : 'var(--ink)', strokeWidth: 2, strokeDasharray: cut ? '6 6' : undefined },
      markerEnd: { type: MarkerType.ArrowClosed, color: cut ? 'var(--stale)' : 'var(--ink)' },
      label: from === 'gw' && cut ? 'cut' : undefined,
    };
  });

  return (
    <div>
      <div className="card-head" style={{ marginBottom: 14 }}>
        <div>
          <h1>Data path</h1>
          <div className="small muted">
            {online
              ? p.flushing ? 'Internet is back. The gateway is sending what it held, oldest first.' : `Live. Last reading delivered ${ago(snap.now, p.lastDelivered)}.`
              : 'Internet is down. The line keeps running and the gateway keeps every reading.'}
          </div>
        </div>
        <button className="btn" onClick={() => send({ type: 'scenario', id: 'S4' })} disabled={!online || p.flushing}>
          Cut the internet for 1 hour
        </button>
      </div>

      <div className="path-flow" key={vertical ? 'v' : 'h'}>
        <ReactFlow
          nodes={nodes} edges={edges} nodeTypes={nodeTypes}
          fitView fitViewOptions={{ padding: '28px' }} minZoom={0.3} maxZoom={1.4}
          nodesConnectable={false} elementsSelectable={false} panOnDrag={!vertical} zoomOnScroll={false} preventScrolling={!vertical}
          zoomOnPinch={!vertical} zoomOnDoubleClick={!vertical} nodesDraggable={false}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={24} size={1} color="var(--line)" />
        </ReactFlow>
      </div>

      <div className="facts">
        <div className="card"><h2>Read-only</h2><p className="small muted" style={{ margin: 0 }}>The gateway only reads tags from the PLC. Nothing is ever written back to a machine.</p></div>
        <div className="card"><h2>No open ports</h2><p className="small muted" style={{ margin: 0 }}>The gateway starts every connection, outbound over TLS. Nothing on the internet can reach into the plant.</p></div>
        <div className="card"><h2>7 days of buffer</h2><p className="small muted" style={{ margin: 0 }}>If the internet drops, the gateway holds up to a week of readings and sends them when it is back, so the record has no gap.</p></div>
      </div>
    </div>
  );
}
