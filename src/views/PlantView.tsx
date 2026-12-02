import { useEffect, useMemo, useRef, useState } from 'react';
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import { ASSETS, ASSET_BY_ID, TAG_BY_ID, tagsOf, type MachineState } from '../sim/model';
import { MachineIcon, StateChip } from '../ui/icons';
import { fmtTag } from '../ui/format';
import { Trend } from './Trend';
import { useNarrow } from '../ui/useNarrow';
import type { ViewProps } from './types';

type MachineData = { name: string; type: string; state: MachineState | 'stale'; keyLabel: string; keyValue: string; keyUnit: string; selected: boolean; vertical: boolean };
type MachineNode = Node<MachineData, 'machine'>;

function MachineCard({ data }: NodeProps<MachineNode>) {
  const cls = ['machine', data.state, data.selected ? 'sel' : ''].join(' ');
  return (
    <div className={cls}>
      <Handle type="target" position={data.vertical ? Position.Top : Position.Left} />
      <div className="name">{data.name}<StateChip state={data.state} /></div>
      <div className="kv"><b className="num">{data.keyValue}</b><span>{data.keyUnit}</span></div>
      <div className="kl">{data.keyLabel}</div>
      <MachineIcon type={data.type} />
      <Handle type="source" position={data.vertical ? Position.Bottom : Position.Right} />
    </div>
  );
}
const nodeTypes = { machine: MachineCard };

export default function PlantView({ snap, history }: ViewProps) {
  const [sel, setSel] = useState<string | null>(() => (window.innerWidth > 1100 ? 'cv01' : null));
  const [tagSel, setTagSel] = useState<string | null>(null);
  const stale = !snap.path.online;
  const vertical = useNarrow();
  const detailRef = useRef<HTMLElement>(null);
  // when a scenario starts, open the unit and tag it is about
  useEffect(() => {
    const focus: Record<string, [string, string]> = { S2: ['cv01', 'cv01.pulley_bearing_temp'], S3: ['crusher', 'crusher.chute_level'], S5: ['cv01', 'cv01.belt_slip'] };
    const f = focus[snap.scenario];
    if (f) { setSel(f[0]); setTagSel(f[1]); }
  }, [snap.scenario]);
  useEffect(() => { if (vertical && sel) detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [sel, vertical]);

  const nodes: MachineNode[] = useMemo(() => ASSETS.map((a) => {
    const tag = TAG_BY_ID[a.keyTag];
    const v = snap.values[a.keyTag];
    return {
      id: a.id, type: 'machine', draggable: false,
      position: vertical ? { x: 0, y: ASSETS.indexOf(a) * 190 } : a.position,
      data: {
        name: a.name, type: a.type, state: stale ? 'stale' : snap.states[a.id],
        keyLabel: tag.name, keyValue: fmtTag(a.keyTag, v.v), keyUnit: tag.unit, selected: sel === a.id, vertical,
      },
    };
  }), [snap, sel, stale, vertical]);

  const edges: Edge[] = useMemo(() => ASSETS.flatMap((a) => a.downstream.map((d) => {
    const moving = !stale && snap.states[a.id] !== 'idle' && snap.states[a.id] !== 'fault' && snap.states[d] !== 'idle';
    return {
      id: `${a.id}-${d}`, source: a.id, target: d, animated: moving,
      style: { stroke: moving ? 'var(--ink)' : 'var(--line-strong)', strokeWidth: 2 },
      markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--line-strong)' },
    };
  })), [snap, stale]);

  const asset = sel ? ASSET_BY_ID[sel] : null;
  const tagId = tagSel && tagSel.startsWith(`${sel}.`) ? tagSel : asset ? defaultTag(asset.id) : null;
  const running = ASSETS.filter((a) => snap.states[a.id] === 'running').length;

  return (
    <div className={`plant ${asset ? '' : 'nodetail'}`}>
      <div className="flow-wrap">
        <div className="flow-title">
          <h1>Coal conveyor system</h1>
          <p>{stale ? 'Showing the last values received. The gateway is buffering.' : `${running} of ${ASSETS.length} units running · tap one for its tags`}</p>
        </div>
        <ReactFlow
          key={vertical ? 'v' : 'h'}
          panOnDrag={!vertical} zoomOnScroll={!vertical} preventScrolling={!vertical}
          zoomOnPinch={!vertical} zoomOnDoubleClick={!vertical} nodesDraggable={false}
          nodes={nodes} edges={edges} nodeTypes={nodeTypes}
          onNodeClick={(_, n) => { setSel(n.id); setTagSel(null); }}
          onPaneClick={() => setSel(null)}
          fitView fitViewOptions={vertical ? { padding: { top: '96px', bottom: '64px', x: '16px' }, maxZoom: 1 } : { padding: '28px' }} minZoom={0.3} maxZoom={1.6}
          nodesConnectable={false} elementsSelectable={false} proOptions={{ hideAttribution: true }}
        >
          <Background gap={24} size={1} color="var(--line)" />
          {!vertical && <Controls showInteractive={false} position="top-right" />}
        </ReactFlow>
        <div className="legend small">
          <StateChip state="running" /><StateChip state="idle" /><StateChip state="warning" /><StateChip state="fault" /><StateChip state="stale" />
        </div>
      </div>

      {asset && tagId && (
        <aside ref={detailRef} className="detail card" aria-label={`${asset.name} details`}>
          <div className="card-head">
            <div><h2>{asset.name}</h2><StateChip state={stale ? 'stale' : snap.states[asset.id]} /></div>
            <button className="close" onClick={() => setSel(null)}>Close</button>
          </div>
          <Trend key={tagId} tagId={tagId} snap={snap} history={history} className="chart" compact />
          <table className="tagtable">
            <tbody>
              {tagsOf(asset.id).map((t) => {
                const v = snap.values[t.id].v;
                const out = !t.counter && (v > (t.alert?.high ?? Infinity) || v < (t.alert?.low ?? -Infinity));
                return (
                  <tr key={t.id} aria-selected={t.id === tagId} onClick={() => setTagSel(t.id)}>
                    <td>{t.name}</td>
                    <td className={`num ${out ? 'bad' : ''}`}>{fmtTag(t.id, v)} <span className="muted">{t.unit}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="small muted" style={{ margin: 0 }}>Read-only: the gateway reads these tags from the PLC and never writes back.</p>
        </aside>
      )}
    </div>
  );
}

function defaultTag(assetId: string) {
  return {
    feeder: 'feeder.hopper_level', crusher: 'crusher.chute_level', cv01: 'cv01.pulley_bearing_temp',
    cv02: 'cv02.pulley_bearing_temp', loader: 'loader.load_rate',
  }[assetId] ?? tagsOf(assetId)[0].id;
}
