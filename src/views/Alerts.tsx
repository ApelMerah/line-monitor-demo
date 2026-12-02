import { useState } from 'react';
import { ASSET_BY_ID, TAG_BY_ID, type Alert } from '../sim/model';
import { ago, dayDate, fmtTag, hhmm } from '../ui/format';
import type { ViewProps } from './types';

type Filter = 'open' | 'all';

export default function Alerts({ snap, send }: ViewProps) {
  const [filter, setFilter] = useState<Filter>('open');
  const list = snap.alerts.filter((a) => (filter === 'open' ? a.state !== 'cleared' : true));
  const recent = snap.alerts.slice(0, 6).reverse();

  return (
    <div className="alerts">
      <div className="card">
        <div className="card-head">
          <div><h1>Alerts</h1><div className="small muted">Rules run on the gateway, so alerts still fire when the internet is down.</div></div>
          <div className="seg" role="group" aria-label="Filter alerts">
            <button aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>Open</button>
            <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
          </div>
        </div>
        {list.length === 0 && <p className="muted">No open alerts. Every rule is inside its threshold.</p>}
        {list.map((a) => <Row key={a.id} a={a} now={snap.now} onAck={() => send({ type: 'ack', id: a.id })} />)}
      </div>

      <div>
        <div className="phone" aria-label="WhatsApp message preview">
          <div className="screen">
            <div className="bar"><div className="av">LM</div><div><b>Line Monitor</b><span>Business account · sent to each person on the maintenance team</span></div></div>
            <div className="msgs">
              {recent.length === 0 && <div className="bubble">No alerts yet today.</div>}
              {recent.map((a) => (
                <div key={a.id} className={`bubble ${a.state === 'active' ? 'new' : ''}`}>
                  <b>{a.severity === 'fault' ? '🔴' : a.severity === 'advisory' ? '🔵' : '🟠'} {ASSET_BY_ID[a.assetId].name}</b>
                  {a.message}
                  {a.severity === 'warning' && <div>Now {fmtTag(a.tagId, a.value)} {TAG_BY_ID[a.tagId].unit}, limit {fmtTag(a.tagId, a.threshold)}</div>}
                  {a.state === 'cleared' && <div>Cleared {a.clearedAt ? hhmm(a.clearedAt) : ''}</div>}
                  <div className="ts">{hhmm(a.raisedAt)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <p className="small muted" style={{ textAlign: 'center' }}>Preview of the WhatsApp message each person on the maintenance team receives. Email gets the same text.</p>
      </div>
    </div>
  );
}

function Row({ a, now, onAck }: { a: Alert; now: number; onAck: () => void }) {
  const tag = TAG_BY_ID[a.tagId];
  const sevClass = a.state === 'cleared' ? 'cleared' : a.severity;
  return (
    <div className="alert-row">
      <span className={`sev ${sevClass}`} aria-hidden="true" />
      <div>
        <div className="msg">{a.message}</div>
        <div className="meta">
          {ASSET_BY_ID[a.assetId].name}
          {a.severity === 'warning' && <> · {tag.name}: <span className="num">{fmtTag(a.tagId, a.value)} {tag.unit}</span>, limit <span className="num">{fmtTag(a.tagId, a.threshold)} {tag.unit}</span></>}
          {a.severity === 'advisory' && <> · {tag.name} · advisory</>}
        </div>
        <div className="when">
          {dayDate(a.raisedAt)} {hhmm(a.raisedAt)} · {ago(now, a.raisedAt)}
          {a.state === 'cleared' && a.clearedAt && <> · cleared {hhmm(a.clearedAt)}</>}
          {a.state === 'acknowledged' && <> · acknowledged</>}
        </div>
      </div>
      {a.state === 'active' ? <button className="btn" onClick={onAck}>Acknowledge</button> : <span className="small muted">{a.state === 'cleared' ? 'Cleared' : 'Acknowledged'}</span>}
    </div>
  );
}
