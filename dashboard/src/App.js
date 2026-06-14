import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, Cell,
} from 'recharts';

// ── Theme ─────────────────────────────────────────────────────────────────────
const C = {
  bg:      '#0a0f1e',
  surface: '#111827',
  card:    '#1a2235',
  border:  '#1e3a5f',
  border2: '#2d4a6e',
  text:    '#e2e8f0',
  muted:   '#64748b',
  muted2:  '#94a3b8',
  green:   '#10b981',
  red:     '#ef4444',
  yellow:  '#f59e0b',
  orange:  '#f97316',
  blue:    '#3b82f6',
  accent:  '#0ea5e9',
};

// ── Helpers ───────────────────────────────────────────────────────────────────
const pad = n => String(n).padStart(2, '0');
function fmtTime(iso) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function fmtHHMM(iso) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function fmtDuration(sec) {
  if (!sec) return '—';
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${sec % 60}s`;
  return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`;
}
function fmtBytes(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(2)} MB`;
}
function localMinuteBucket(iso) {
  const d = new Date(iso); return Math.floor(d.getTime() / 60000) * 60000;
}
function localHour(iso) { return new Date(iso).getHours(); }
function toInputVal(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ── Presets ───────────────────────────────────────────────────────────────────
const PRESETS = [
  { label: 'Last 30m',  minutes: 30 },
  { label: 'Last 1h',   minutes: 60 },
  { label: 'Last 2h',   minutes: 120 },
  { label: 'Last 6h',   minutes: 360 },
  { label: 'Last 12h',  minutes: 720 },
  { label: 'Last 24h',  minutes: 1440 },
  { label: 'Custom',    minutes: null },
];

// ── CSV export ────────────────────────────────────────────────────────────────
function exportCSV(records) {
  if (!records.length) return;
  const header = ['local_time','utc_timestamp','online','ping_ok','ping_ms','http_ok','http_ms','http_status'];
  const rows = records.map(r => [
    fmtDateTime(r.timestamp), r.timestamp, r.online,
    r.ping?.success ?? '', r.ping?.latencyMs ?? '',
    r.http?.success ?? '', r.http?.latencyMs ?? '', r.http?.statusCode ?? '',
  ]);
  const csv = [header, ...rows].map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url;
  a.download = `wifi-log-${new Date().toISOString().slice(0,19).replace(/:/g,'-')}.csv`;
  a.click(); URL.revokeObjectURL(url);
}

// ── Shared UI ─────────────────────────────────────────────────────────────────
function Card({ children, style }) {
  return <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 20, ...style }}>{children}</div>;
}
function SectionTitle({ children, action }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
      <h2 style={{ margin: 0, fontSize: 12, fontWeight: 600, color: C.muted2, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{children}</h2>
      {action}
    </div>
  );
}
function EmptyState({ msg }) {
  return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 120, color: C.muted, fontSize: 13 }}>{msg || 'No data'}</div>;
}
function StatCard({ label, value, sub, color, icon }) {
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: '16px 18px', flex: 1, minWidth: 130, position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: color || C.accent, borderRadius: '14px 14px 0 0' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ color: C.muted, fontSize: 10, marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
          <div style={{ color: color || C.text, fontSize: 24, fontWeight: 700, lineHeight: 1 }}>{value}</div>
          {sub && <div style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>{sub}</div>}
        </div>
        {icon && <div style={{ fontSize: 20, opacity: 0.45 }}>{icon}</div>}
      </div>
    </div>
  );
}
function StatusPill({ online }) {
  const color = online ? C.green : C.red;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: online ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)', border: `1px solid ${color}`, borderRadius: 999, padding: '7px 18px' }}>
      <div style={{ width: 8, height: 8, borderRadius: '50%', background: color, boxShadow: `0 0 0 3px ${color}30`, animation: !online ? 'blink 1s infinite' : 'none' }} />
      <span style={{ fontWeight: 600, fontSize: 13, color: C.text }}>{online ? 'Connected' : 'DISCONNECTED'}</span>
    </div>
  );
}

// ── Filter Bar ────────────────────────────────────────────────────────────────
function FilterBar({ preset, customFrom, customTo, onPreset, onCustomFrom, onCustomTo }) {
  return (
    <Card style={{ marginBottom: 14, padding: '12px 18px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, color: C.muted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', marginRight: 4 }}>Window</span>
        {PRESETS.map(p => (
          <button key={p.label} onClick={() => onPreset(p.label)} style={{
            background: preset === p.label ? C.accent : 'transparent',
            color: preset === p.label ? '#fff' : C.muted2,
            border: `1px solid ${preset === p.label ? C.accent : C.border2}`,
            borderRadius: 20, padding: '5px 14px', cursor: 'pointer',
            fontSize: 12, fontWeight: preset === p.label ? 600 : 400, transition: 'all 0.15s',
          }}>{p.label}</button>
        ))}
        {preset === 'Custom' && (
          <>
            <div style={{ width: 1, height: 24, background: C.border, margin: '0 4px' }} />
            <label style={{ fontSize: 12, color: C.muted }}>From</label>
            <input type="datetime-local" value={customFrom} onChange={e => onCustomFrom(e.target.value)} style={dtStyle} />
            <label style={{ fontSize: 12, color: C.muted }}>To</label>
            <input type="datetime-local" value={customTo} onChange={e => onCustomTo(e.target.value)} style={dtStyle} />
          </>
        )}
      </div>
    </Card>
  );
}
const dtStyle = { background: C.surface, border: `1px solid ${C.border2}`, color: C.text, borderRadius: 7, padding: '5px 10px', fontSize: 12, cursor: 'pointer', colorScheme: 'dark' };

// ── Timeline ──────────────────────────────────────────────────────────────────
function TimelineBar({ records }) {
  const buckets = useMemo(() => {
    const b = {};
    records.forEach(r => {
      const key = localMinuteBucket(r.timestamp);
      if (!b[key]) b[key] = { total: 0, failed: 0 };
      b[key].total++;
      if (!r.online) b[key].failed++;
    });
    return b;
  }, [records]);
  const keys = Object.keys(buckets).sort().slice(-180);
  if (!keys.length) return <EmptyState msg="No data in selected window" />;
  return (
    <div>
      <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
        {keys.map(k => {
          const b = buckets[k];
          const pct = b.total > 0 ? b.failed / b.total : 0;
          const color = pct === 0 ? C.green : pct < 0.3 ? C.yellow : pct < 0.7 ? C.orange : C.red;
          const label = new Date(Number(k)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          return <div key={k} title={`${label} — ${(pct*100).toFixed(0)}% loss (${b.failed}/${b.total})`}
            style={{ width: 12, height: 32, borderRadius: 3, background: color, cursor: 'default', opacity: 0.85 }}
            onMouseEnter={e => e.target.style.opacity = 1} onMouseLeave={e => e.target.style.opacity = 0.85} />;
        })}
      </div>
      <div style={{ display: 'flex', gap: 20, marginTop: 10, fontSize: 11, color: C.muted }}>
        <span><span style={{ color: C.green }}>■</span> 0% loss</span>
        <span><span style={{ color: C.yellow }}>■</span> &lt;30%</span>
        <span><span style={{ color: C.orange }}>■</span> &lt;70%</span>
        <span><span style={{ color: C.red }}>■</span> &gt;70%</span>
        <span style={{ marginLeft: 'auto' }}>{keys.length} min shown</span>
      </div>
    </div>
  );
}

// ── Packet loss per minute ────────────────────────────────────────────────────
function PacketLossChart({ records }) {
  const data = useMemo(() => {
    const buckets = {};
    records.forEach(r => {
      const key = localMinuteBucket(r.timestamp);
      if (!buckets[key]) buckets[key] = { total: 0, failed: 0 };
      buckets[key].total++;
      if (!r.online) buckets[key].failed++;
    });
    return Object.keys(buckets).sort().map(k => {
      const b = buckets[k]; const d = new Date(Number(k));
      return { t: `${pad(d.getHours())}:${pad(d.getMinutes())}`, loss: b.total > 0 ? parseFloat(((b.failed/b.total)*100).toFixed(1)) : 0, checks: b.total };
    });
  }, [records]);
  if (!data.length) return <EmptyState msg="No data in selected window" />;
  return (
    <ResponsiveContainer width="100%" height={190}>
      <BarChart data={data} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
        <XAxis dataKey="t" tick={{ fontSize: 10, fill: C.muted }} interval="preserveStartEnd" />
        <YAxis tick={{ fontSize: 10, fill: C.muted }} unit="%" domain={[0, 100]} />
        <Tooltip contentStyle={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 8, fontSize: 12 }}
          formatter={(v,_,p) => [`${v}% (${p.payload.checks} checks)`, 'Packet Loss']} />
        <Bar dataKey="loss" radius={[2,2,0,0]}>
          {data.map((d,i) => <Cell key={i} fill={d.loss===0?`${C.green}70`:d.loss<30?C.yellow:d.loss<70?C.orange:C.red} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// ── Latency chart ─────────────────────────────────────────────────────────────
function LatencyChart({ records }) {
  const data = useMemo(() => {
    const src = records.length > 1000 ? records.filter((_,i) => i % Math.ceil(records.length/1000)===0) : records;
    return src.map(r => ({ t: fmtHHMM(r.timestamp), ping: r.ping?.latencyMs!=null?Math.round(r.ping.latencyMs):null, http: r.http?.latencyMs!=null?Math.round(r.http.latencyMs):null }));
  }, [records]);
  if (!data.length) return <EmptyState msg="No data in selected window" />;
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
        <XAxis dataKey="t" tick={{ fontSize: 10, fill: C.muted }} interval="preserveStartEnd" />
        <YAxis tick={{ fontSize: 10, fill: C.muted }} unit="ms" />
        <Tooltip contentStyle={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 8, fontSize: 12 }} labelStyle={{ color: C.muted }} />
        <Line type="monotone" dataKey="ping" stroke={C.blue} dot={false} strokeWidth={1.5} name="Ping (ms)" connectNulls />
        <Line type="monotone" dataKey="http" stroke={C.green} dot={false} strokeWidth={1.5} name="HTTP (ms)" connectNulls />
      </LineChart>
    </ResponsiveContainer>
  );
}

// ── Hourly failures ───────────────────────────────────────────────────────────
function HourlyChart({ records }) {
  const data = useMemo(() => {
    const hours = {};
    records.forEach(r => { const h=localHour(r.timestamp); if(!hours[h])hours[h]={total:0,failed:0}; hours[h].total++; if(!r.online)hours[h].failed++; });
    return Array.from({length:24},(_,h)=>({ hour:`${pad(h)}h`, failures:hours[h]?.failed||0, checks:hours[h]?.total||0, loss:hours[h]?.total?parseFloat(((hours[h].failed/hours[h].total)*100).toFixed(1)):0 }));
  }, [records]);
  if (!data.some(d=>d.checks>0)) return <EmptyState msg="No data in selected window" />;
  return (
    <ResponsiveContainer width="100%" height={190}>
      <BarChart data={data} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
        <XAxis dataKey="hour" tick={{ fontSize: 9, fill: C.muted }} interval={1} />
        <YAxis tick={{ fontSize: 10, fill: C.muted }} />
        <Tooltip contentStyle={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 8, fontSize: 12 }}
          formatter={(v,_,p) => [`${v} failures / ${p.payload.checks} checks (${p.payload.loss}% loss)`, 'Hour']} />
        <Bar dataKey="failures" radius={[3,3,0,0]}>
          {data.map((d,i) => <Cell key={i} fill={d.checks===0?C.border:d.failures===0?`${C.green}50`:d.loss<10?C.yellow:C.red} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// ── Latency heatmap ───────────────────────────────────────────────────────────
function LatencyHeatmap({ records }) {
  const { days, grid, minVal, maxVal } = useMemo(() => {
    const dh = {};
    records.forEach(r => {
      const d = new Date(r.timestamp);
      const day = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
      const h = d.getHours(); const key = `${day}_${h}`;
      if (!dh[key]) dh[key] = { sum:0, count:0, day, h };
      if (r.ping?.latencyMs!=null) { dh[key].sum += r.ping.latencyMs; dh[key].count++; }
    });
    const days = [...new Set(Object.values(dh).map(v=>v.day))].sort();
    const grid = {};
    Object.values(dh).forEach(({day,h,sum,count}) => { if(!grid[day])grid[day]={}; grid[day][h]=count>0?sum/count:null; });
    const all = days.flatMap(d=>Object.values(grid[d]||{}).filter(Boolean));
    return { days, grid, minVal:all.length?Math.min(...all):0, maxVal:all.length?Math.max(...all):200 };
  }, [records]);

  function getColor(val) {
    if (val==null) return C.surface;
    const pct = Math.min((val-minVal)/Math.max(maxVal-minVal,1),1);
    if (pct<0.5) { const r=Math.round(pct*2*245); return `rgb(${r},${Math.round(185-pct*60)},0)`; }
    const p2=(pct-0.5)*2; return `rgb(245,${Math.round(85-p2*85)},0)`;
  }
  if (!days.length) return <EmptyState msg="Heatmap appears after data across multiple hours is collected" />;
  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ display: 'grid', gridTemplateColumns: `60px repeat(24, 1fr)`, gap: 3, minWidth: 640 }}>
        <div />
        {Array.from({length:24},(_,h) => <div key={h} style={{ fontSize:9, color:C.muted, textAlign:'center', paddingBottom:4 }}>{pad(h)}</div>)}
        {days.map(day => (
          <React.Fragment key={day}>
            <div style={{ fontSize:10, color:C.muted2, display:'flex', alignItems:'center', paddingRight:6, whiteSpace:'nowrap' }}>{day.slice(5)}</div>
            {Array.from({length:24},(_,h) => {
              const val = grid[day]?.[h]??null;
              return <div key={h} title={val!=null?`${day} ${pad(h)}:00 → avg ${Math.round(val)}ms`:'No data'} style={{ height:24, borderRadius:3, background:getColor(val), cursor:'default' }} />;
            })}
          </React.Fragment>
        ))}
      </div>
      <div style={{ display:'flex', alignItems:'center', gap:8, marginTop:12, fontSize:11, color:C.muted }}>
        <span>Low latency</span>
        <div style={{ width:140, height:8, borderRadius:4, background:'linear-gradient(to right, #10b981, #f59e0b, #ef4444)' }} />
        <span>High latency</span>
        <span style={{ marginLeft:12 }}>Dark = no data</span>
      </div>
    </div>
  );
}

// ── Latency percentiles ───────────────────────────────────────────────────────
function LatencyPercentiles({ records }) {
  const pings = useMemo(() => records.map(r=>r.ping?.latencyMs).filter(Boolean).sort((a,b)=>a-b), [records]);
  if (!pings.length) return <EmptyState msg="No ping data in selected window" />;
  const p = n => pings[Math.floor(pings.length*n/100)];
  const stats = [{ label:'Min', value:pings[0] },{ label:'P25', value:p(25) },{ label:'Median', value:p(50) },{ label:'P75', value:p(75) },{ label:'P95', value:p(95) },{ label:'Max', value:pings[pings.length-1] }];
  return (
    <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
      {stats.map(s => (
        <div key={s.label} style={{ flex:1, minWidth:80, background:C.surface, borderRadius:10, padding:'14px 16px', textAlign:'center' }}>
          <div style={{ fontSize:10, color:C.muted, textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:6 }}>{s.label}</div>
          <div style={{ fontSize:18, fontWeight:700, color:s.value>150?C.red:s.value>80?C.yellow:C.green }}>
            {s.value!=null?`${Math.round(s.value)}ms`:'—'}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Outage table ──────────────────────────────────────────────────────────────
function OutageTable({ outages }) {
  const sorted = [...(outages||[])].reverse().slice(0,200);
  if (!sorted.length) return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', padding:'32px 0', gap:8 }}>
      <div style={{ fontSize:28 }}>🎉</div>
      <div style={{ color:C.green, fontWeight:600 }}>No outages recorded</div>
      <div style={{ color:C.muted, fontSize:12 }}>Your connection has been stable</div>
    </div>
  );
  const avgDur = sorted.reduce((s,o)=>s+(o.durationSec||0),0)/sorted.length;
  return (
    <div>
      <div style={{ display:'flex', gap:16, marginBottom:12, fontSize:12, color:C.muted }}>
        <span>{sorted.length} outages</span><span>·</span>
        <span>Avg: <span style={{ color:C.text }}>{fmtDuration(Math.round(avgDur))}</span></span><span>·</span>
        <span>Longest: <span style={{ color:C.red }}>{fmtDuration(Math.max(...sorted.map(o=>o.durationSec||0)))}</span></span>
      </div>
      <div style={{ overflowX:'auto' }}>
        <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
          <thead>
            <tr style={{ color:C.muted, borderBottom:`1px solid ${C.border}` }}>
              {['#','Start','Recovered','Duration','Severity'].map(h=>(
                <th key={h} style={{ textAlign:'left', padding:'6px 12px', fontWeight:500, fontSize:11, textTransform:'uppercase', letterSpacing:'0.06em' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((o,i)=>{
              const dur=o.durationSec||0;
              const sev=dur<10?{label:'Brief',color:C.yellow}:dur<60?{label:'Moderate',color:C.orange}:{label:'Severe',color:C.red};
              return (
                <tr key={i} style={{ borderBottom:`1px solid ${C.border}` }}
                  onMouseEnter={e=>e.currentTarget.style.background='rgba(255,255,255,0.03)'}
                  onMouseLeave={e=>e.currentTarget.style.background='transparent'}
                >
                  <td style={{ padding:'9px 12px', color:C.muted }}>{sorted.length-i}</td>
                  <td style={{ padding:'9px 12px' }}>{fmtDateTime(o.start)}</td>
                  <td style={{ padding:'9px 12px', color:o.end?C.green:C.red }}>{o.end?fmtDateTime(o.end):'⚠ Still offline'}</td>
                  <td style={{ padding:'9px 12px', color:sev.color, fontWeight:600 }}>{fmtDuration(dur)}</td>
                  <td style={{ padding:'9px 12px' }}>
                    <span style={{ background:`${sev.color}20`, color:sev.color, borderRadius:999, padding:'2px 10px', fontSize:11, fontWeight:600 }}>{sev.label}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Live Feed ─────────────────────────────────────────────────────────────────
function LiveFeed() {
  const [rows, setRows] = useState([]);
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState('all'); // all | failed | ok
  const bottomRef = useRef(null);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  useEffect(() => {
    let lastTs = null;
    async function poll() {
      if (pausedRef.current) return;
      try {
        const res = await fetch('/api/live?last=200');
        if (!res.ok) return;
        const data = await res.json();
        if (!data.length) return;
        const newest = data[data.length - 1].timestamp;
        if (newest === lastTs) return;
        lastTs = newest;
        setRows(prev => {
          const existing = new Set(prev.map(r => r.timestamp));
          const newOnes = data.filter(r => !existing.has(r.timestamp));
          const merged = [...prev, ...newOnes].slice(-500); // keep last 500
          return merged;
        });
      } catch {}
    }
    poll();
    const t = setInterval(poll, 1000);
    return () => clearInterval(t);
  }, []);

  // Auto-scroll to bottom unless paused
  useEffect(() => {
    if (!paused) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [rows, paused]);

  const displayed = useMemo(() => {
    const src = [...rows].reverse(); // newest first
    if (filter === 'failed') return src.filter(r => !r.online);
    if (filter === 'ok') return src.filter(r => r.online);
    return src;
  }, [rows, filter]);

  return (
    <Card>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14 }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <h2 style={{ margin:0, fontSize:12, fontWeight:600, color:C.muted2, textTransform:'uppercase', letterSpacing:'0.08em' }}>
            Live Feed
          </h2>
          {/* Blinking dot */}
          {!paused && (
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              <div style={{ width:7, height:7, borderRadius:'50%', background:C.green, animation:'blink 1s infinite' }} />
              <span style={{ fontSize:11, color:C.green }}>LIVE</span>
            </div>
          )}
          {paused && <span style={{ fontSize:11, color:C.yellow }}>⏸ PAUSED</span>}
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          {/* Filter pills */}
          {['all','failed','ok'].map(f => (
            <button key={f} onClick={() => setFilter(f)} style={{
              background: filter===f ? (f==='failed'?C.red:f==='ok'?C.green:C.accent) : 'transparent',
              color: filter===f ? '#fff' : C.muted2,
              border: `1px solid ${filter===f?(f==='failed'?C.red:f==='ok'?C.green:C.accent):C.border2}`,
              borderRadius:20, padding:'4px 12px', cursor:'pointer', fontSize:11, fontWeight:filter===f?600:400,
            }}>{f === 'all' ? 'All' : f === 'failed' ? '❌ Failed only' : '✅ OK only'}</button>
          ))}
          <div style={{ width:1, height:20, background:C.border }} />
          <button onClick={() => setPaused(p=>!p)} style={{
            background: paused ? `${C.yellow}20` : `${C.green}15`,
            border: `1px solid ${paused ? C.yellow : C.green}`,
            color: paused ? C.yellow : C.green,
            borderRadius:8, padding:'4px 12px', cursor:'pointer', fontSize:11, fontWeight:600,
          }}>{paused ? '▶ Resume' : '⏸ Pause'}</button>
          <button onClick={() => setRows([])} style={{
            background:'transparent', border:`1px solid ${C.border2}`,
            color:C.muted, borderRadius:8, padding:'4px 12px', cursor:'pointer', fontSize:11,
          }}>Clear</button>
        </div>
      </div>

      <div style={{
        height: 480, overflowY: 'auto', fontFamily: '"JetBrains Mono", "Fira Code", monospace',
        fontSize: 12, background: C.surface, borderRadius: 10, padding: '10px 0',
      }}>
        {displayed.length === 0 && (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100%', color:C.muted }}>
            Waiting for data…
          </div>
        )}
        {displayed.map((r, i) => {
          const ping = r.ping?.latencyMs != null ? `${Math.round(r.ping.latencyMs)}ms` : 'FAIL';
          const http = r.http?.latencyMs != null ? `${Math.round(r.http.latencyMs)}ms` : 'FAIL';
          const pingColor = !r.ping?.success ? C.red : r.ping.latencyMs > 100 ? C.yellow : C.green;
          const httpColor = !r.http?.success ? C.red : r.http.latencyMs > 200 ? C.yellow : C.green;
          return (
            <div key={r.timestamp} style={{
              display: 'flex', alignItems: 'center', gap: 14,
              padding: '5px 16px',
              background: !r.online ? 'rgba(239,68,68,0.06)' : i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.01)',
              borderLeft: `3px solid ${r.online ? 'transparent' : C.red}`,
              transition: 'background 0.1s',
            }}>
              {/* Status icon */}
              <span style={{ fontSize: 13, flexShrink: 0 }}>{r.online ? '✅' : '❌'}</span>
              {/* Timestamp */}
              <span style={{ color: C.muted, minWidth: 84, flexShrink: 0 }}>{fmtTime(r.timestamp)}</span>
              {/* Ping */}
              <span style={{ color: C.muted, fontSize: 11, flexShrink: 0 }}>PING</span>
              <span style={{ color: pingColor, minWidth: 52, fontWeight: 600, flexShrink: 0 }}>{ping}</span>
              {/* HTTP */}
              <span style={{ color: C.muted, fontSize: 11, flexShrink: 0 }}>HTTP</span>
              <span style={{ color: httpColor, minWidth: 52, fontWeight: 600, flexShrink: 0 }}>{http}</span>
              {/* Latency bar */}
              {r.ping?.latencyMs != null && (
                <div style={{ flex: 1, height: 4, background: C.border, borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%', borderRadius: 2,
                    width: `${Math.min((r.ping.latencyMs / 200) * 100, 100)}%`,
                    background: pingColor, transition: 'width 0.2s',
                  }} />
                </div>
              )}
              {/* Status code */}
              {r.http?.statusCode && (
                <span style={{ color: C.muted, fontSize: 10, flexShrink: 0 }}>HTTP {r.http.statusCode}</span>
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div style={{ display:'flex', justifyContent:'space-between', marginTop:10, fontSize:11, color:C.muted }}>
        <span>{rows.length} records buffered (last 500)</span>
        <span>Polls every 1 second · newest first</span>
      </div>
    </Card>
  );
}

// ── Data Management ───────────────────────────────────────────────────────────
function DataManagement() {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmFile, setConfirmFile] = useState(null);
  const [message, setMessage] = useState(null);

  async function loadMeta() {
    setLoading(true);
    try {
      const res = await fetch('/api/logs-meta');
      if (res.ok) setFiles(await res.json());
    } catch {}
    setLoading(false);
  }

  useEffect(() => { loadMeta(); }, []);

  async function deleteFile(filename) {
    try {
      const res = await fetch(`/api/logs/${filename}`, { method: 'DELETE' });
      if (res.ok) { setMessage({ type:'success', text:`Deleted ${filename}` }); loadMeta(); }
      else setMessage({ type:'error', text:'Delete failed' });
    } catch { setMessage({ type:'error', text:'Network error' }); }
    setConfirmFile(null);
  }

  async function resetAll() {
    try {
      const res = await fetch('/api/reset', { method: 'DELETE' });
      if (res.ok) { setMessage({ type:'success', text:'All data deleted. Monitor will recreate files as it runs.' }); loadMeta(); }
      else setMessage({ type:'error', text:'Reset failed' });
    } catch { setMessage({ type:'error', text:'Network error' }); }
    setConfirmReset(false);
  }

  const totalBytes = files.reduce((s,f)=>s+f.sizeBytes,0);
  const totalRecords = files.reduce((s,f)=>s+f.count,0);

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>

      {message && (
        <div style={{
          background: message.type==='success'?'rgba(16,185,129,0.1)':'rgba(239,68,68,0.1)',
          border:`1px solid ${message.type==='success'?C.green:C.red}`,
          borderRadius:10, padding:'10px 16px', fontSize:13,
          color:message.type==='success'?C.green:C.red,
          display:'flex', alignItems:'center', justifyContent:'space-between',
        }}>
          <span>{message.text}</span>
          <button onClick={()=>setMessage(null)} style={{ background:'none', border:'none', color:'inherit', cursor:'pointer', fontSize:16 }}>×</button>
        </div>
      )}

      {/* Summary row */}
      <div style={{ display:'flex', gap:12 }}>
        <StatCard label="Log files" value={files.length} icon="📁" color={C.accent} />
        <StatCard label="Total records" value={totalRecords.toLocaleString()} icon="📊" color={C.blue} />
        <StatCard label="Disk usage" value={fmtBytes(totalBytes)} icon="💾" color={C.purple||C.accent} />
      </div>

      {/* File list */}
      <Card>
        <SectionTitle>
          Log Files
          <button onClick={loadMeta} style={{ background:'transparent', border:`1px solid ${C.border2}`, color:C.muted2, borderRadius:8, padding:'4px 12px', cursor:'pointer', fontSize:12 }}>
            ↻ Refresh
          </button>
        </SectionTitle>

        {loading && <EmptyState msg="Loading…" />}
        {!loading && files.length === 0 && <EmptyState msg="No log files found" />}

        {!loading && files.length > 0 && (
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
              <thead>
                <tr style={{ color:C.muted, borderBottom:`1px solid ${C.border}` }}>
                  {['Date (UTC)','Records','Size','First record (local)','Last record (local)','Action'].map(h=>(
                    <th key={h} style={{ textAlign:'left', padding:'6px 12px', fontWeight:500, fontSize:11, textTransform:'uppercase', letterSpacing:'0.06em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {files.map(f => (
                  <tr key={f.filename} style={{ borderBottom:`1px solid ${C.border}` }}
                    onMouseEnter={e=>e.currentTarget.style.background='rgba(255,255,255,0.03)'}
                    onMouseLeave={e=>e.currentTarget.style.background='transparent'}
                  >
                    <td style={{ padding:'10px 12px', fontWeight:600 }}>{f.date}</td>
                    <td style={{ padding:'10px 12px', color:C.muted2 }}>{f.count.toLocaleString()}</td>
                    <td style={{ padding:'10px 12px', color:C.muted }}>{fmtBytes(f.sizeBytes)}</td>
                    <td style={{ padding:'10px 12px', color:C.muted, fontSize:12 }}>{fmtDateTime(f.firstTs)}</td>
                    <td style={{ padding:'10px 12px', color:C.muted, fontSize:12 }}>{fmtDateTime(f.lastTs)}</td>
                    <td style={{ padding:'10px 12px' }}>
                      {confirmFile === f.filename ? (
                        <div style={{ display:'flex', gap:6 }}>
                          <button onClick={()=>deleteFile(f.filename)} style={{ background:`${C.red}20`, border:`1px solid ${C.red}`, color:C.red, borderRadius:6, padding:'3px 10px', cursor:'pointer', fontSize:11, fontWeight:600 }}>Confirm delete</button>
                          <button onClick={()=>setConfirmFile(null)} style={{ background:'transparent', border:`1px solid ${C.border2}`, color:C.muted, borderRadius:6, padding:'3px 10px', cursor:'pointer', fontSize:11 }}>Cancel</button>
                        </div>
                      ) : (
                        <button onClick={()=>setConfirmFile(f.filename)} style={{ background:'transparent', border:`1px solid ${C.border2}`, color:C.muted, borderRadius:6, padding:'3px 10px', cursor:'pointer', fontSize:11 }}>
                          🗑 Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Danger zone */}
      <Card style={{ border:`1px solid ${C.red}30` }}>
        <SectionTitle>Danger Zone</SectionTitle>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:12 }}>
          <div>
            <div style={{ fontWeight:600, marginBottom:4, fontSize:14 }}>Reset all data</div>
            <div style={{ color:C.muted, fontSize:12 }}>Permanently deletes all log files and the summary. The monitor keeps running and will create new files. This cannot be undone.</div>
          </div>
          {confirmReset ? (
            <div style={{ display:'flex', gap:8 }}>
              <button onClick={resetAll} style={{ background:C.red, border:'none', color:'#fff', borderRadius:8, padding:'8px 18px', cursor:'pointer', fontSize:13, fontWeight:700 }}>
                Yes, delete everything
              </button>
              <button onClick={()=>setConfirmReset(false)} style={{ background:'transparent', border:`1px solid ${C.border2}`, color:C.muted, borderRadius:8, padding:'8px 16px', cursor:'pointer', fontSize:13 }}>
                Cancel
              </button>
            </div>
          ) : (
            <button onClick={()=>setConfirmReset(true)} style={{
              background:`${C.red}15`, border:`1px solid ${C.red}`, color:C.red,
              borderRadius:8, padding:'8px 20px', cursor:'pointer', fontSize:13, fontWeight:600,
            }}>
              🗑 Reset all data
            </button>
          )}
        </div>
      </Card>
    </div>
  );
}

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const [summary, setSummary]   = useState(null);
  const [records, setRecords]   = useState([]);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [preset, setPreset]     = useState('Last 1h');
  const [customFrom, setCustomFrom] = useState(() => toInputVal(new Date(Date.now() - 3600000)));
  const [customTo, setCustomTo] = useState(() => toInputVal(new Date()));

  const { since, until } = useMemo(() => {
    const now = new Date();
    if (preset !== 'Custom') {
      const mins = PRESETS.find(p => p.label === preset)?.minutes || 60;
      return { since: new Date(now.getTime() - mins * 60000), until: now };
    }
    return { since: customFrom ? new Date(customFrom) : new Date(now.getTime()-3600000), until: customTo ? new Date(customTo) : now };
  }, [preset, customFrom, customTo]);

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const [sumRes, logRes] = await Promise.all([
        fetch('/api/summary'),
        fetch(`/api/logs?since=${encodeURIComponent(since.toISOString())}&until=${encodeURIComponent(until.toISOString())}`),
      ]);
      if (sumRes.ok) setSummary(await sumRes.json());
      if (logRes.ok) setRecords(await logRes.json());
      setLastRefresh(new Date());
      setError(null);
    } catch { setError('Cannot reach API server — is `node server/server.js` running?'); }
    finally { setLoading(false); }
  }, [since.getTime(), until.getTime()]);

  useEffect(() => { fetchData(true); }, [since.getTime(), until.getTime()]);

  useEffect(() => {
    if (preset === 'Custom' || activeTab === 'live' || activeTab === 'data') return;
    const t = setInterval(() => fetchData(false), 3000);
    return () => clearInterval(t);
  }, [fetchData, preset, activeTab]);

  const uptime = summary ? (((summary.totalChecks - summary.totalFailed) / Math.max(summary.totalChecks,1)) * 100) : null;
  const rangeStats = useMemo(() => {
    if (!records.length) return { loss:null, avgPing:null, avgHttp:null, failed:0, total:0 };
    const failed = records.filter(r=>!r.online).length;
    const pings = records.map(r=>r.ping?.latencyMs).filter(Boolean);
    const https = records.map(r=>r.http?.latencyMs).filter(Boolean);
    return {
      loss: ((failed/records.length)*100).toFixed(2),
      avgPing: pings.length ? pings.reduce((a,b)=>a+b,0)/pings.length : null,
      avgHttp: https.length ? https.reduce((a,b)=>a+b,0)/https.length : null,
      failed, total: records.length,
    };
  }, [records]);

  const isOnline = summary?.currentlyDown === false;
  const timeSinceRefresh = lastRefresh ? Math.round((Date.now()-lastRefresh.getTime())/1000) : null;
  const rangeLabel = preset !== 'Custom' ? preset : `${new Date(customFrom).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})} → ${new Date(customTo).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`;

  const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'latency',  label: 'Latency' },
    { id: 'heatmap',  label: 'Heatmap' },
    { id: 'outages',  label: 'Outages' },
    { id: 'live',     label: '🔴 Live' },
    { id: 'data',     label: '🗄 Data' },
  ];

  const showFilter = !['live','data'].includes(activeTab);

  return (
    <div style={{ minHeight:'100vh', background:C.bg, color:C.text, fontFamily:'-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif' }}>

      {/* Nav */}
      <div style={{ background:C.surface, borderBottom:`1px solid ${C.border}`, padding:'0 24px', display:'flex', alignItems:'center', justifyContent:'space-between', height:52, position:'sticky', top:0, zIndex:100 }}>
        <div style={{ display:'flex', alignItems:'center', gap:20 }}>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            <span style={{ fontSize:16 }}>📡</span>
            <span style={{ fontWeight:700, fontSize:15 }}>WiFi Monitor</span>
          </div>
          <div style={{ display:'flex', gap:2 }}>
            {TABS.map(tab => (
              <button key={tab.id} onClick={()=>setActiveTab(tab.id)} style={{
                background: activeTab===tab.id ? `${C.accent}20` : 'transparent',
                color: activeTab===tab.id ? C.accent : C.muted,
                border: 'none', borderRadius:6, padding:'5px 13px',
                cursor:'pointer', fontSize:12, fontWeight:activeTab===tab.id?600:400,
              }}>{tab.label}</button>
            ))}
          </div>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          {loading && <span style={{ fontSize:11, color:C.accent }}>Loading…</span>}
          {!loading && lastRefresh && <span style={{ fontSize:11, color:C.muted }}>Updated {timeSinceRefresh}s ago</span>}
          {summary && <StatusPill online={isOnline} />}
          <button onClick={()=>fetchData(true)} style={{ background:C.card, border:`1px solid ${C.border}`, color:C.muted2, borderRadius:8, padding:'5px 12px', cursor:'pointer', fontSize:14 }}>↻</button>
        </div>
      </div>

      <div style={{ padding:'18px 24px', maxWidth:1400, margin:'0 auto' }}>

        {error && (
          <div style={{ background:'rgba(239,68,68,0.08)', border:`1px solid ${C.red}`, borderRadius:10, padding:'12px 16px', marginBottom:14, color:C.red, fontSize:13 }}>
            ⚠️ {error}
          </div>
        )}

        {/* Filter bar — hidden on live/data tabs */}
        {showFilter && (
          <FilterBar preset={preset} customFrom={customFrom} customTo={customTo}
            onPreset={p=>setPreset(p)} onCustomFrom={v=>setCustomFrom(v)} onCustomTo={v=>setCustomTo(v)} />
        )}

        {/* Context line */}
        {showFilter && (
          <div style={{ fontSize:12, color:C.muted, marginBottom:14, display:'flex', alignItems:'center', gap:8 }}>
            <span>
              <span style={{ color:C.text, fontWeight:500 }}>{records.length.toLocaleString()}</span> records · {rangeLabel}
              &nbsp;·&nbsp; {fmtDateTime(since.toISOString())} → {fmtDateTime(until.toISOString())}
            </span>
            {rangeStats.failed>0 && <span style={{ color:C.red, fontWeight:500 }}>· {rangeStats.failed} failed ({rangeStats.loss}% loss)</span>}
            {rangeStats.failed===0 && records.length>0 && <span style={{ color:C.green }}>· 0% loss ✓</span>}
          </div>
        )}

        {/* ── OVERVIEW ── */}
        {activeTab==='overview' && (
          <>
            <div style={{ display:'flex', gap:12, flexWrap:'wrap', marginBottom:14 }}>
              <StatCard label="Uptime (all time)" icon="🟢" value={uptime!=null?`${uptime.toFixed(2)}%`:'—'} color={uptime==null?C.muted:uptime>99?C.green:uptime>95?C.yellow:C.red} sub={`${summary?.totalChecks?.toLocaleString()||0} total checks`} />
              <StatCard label={`Packet loss (${rangeLabel})`} icon="📉" value={rangeStats.loss!=null?`${rangeStats.loss}%`:'—'} color={rangeStats.loss==null?C.muted:parseFloat(rangeStats.loss)===0?C.green:parseFloat(rangeStats.loss)<1?C.yellow:C.red} sub={`${rangeStats.failed} / ${rangeStats.total} failed`} />
              <StatCard label={`Avg ping (${rangeLabel})`} icon="🏓" value={rangeStats.avgPing!=null?`${Math.round(rangeStats.avgPing)}ms`:'—'} color={rangeStats.avgPing==null?C.muted:rangeStats.avgPing<50?C.green:rangeStats.avgPing<100?C.yellow:C.red} sub={`HTTP avg: ${rangeStats.avgHttp!=null?Math.round(rangeStats.avgHttp)+'ms':'—'}`} />
              <StatCard label="Total outages (all time)" icon="⚡" value={summary?.outages?.length??'—'} color={!summary?.outages?.length?C.green:C.yellow} sub={summary?.outages?.length?`Last: ${fmtDateTime(summary.outages[summary.outages.length-1]?.start)}`:'None recorded'} />
              <StatCard label="Longest outage" icon="⏱" value={summary?.outages?.length?fmtDuration(Math.max(...summary.outages.map(o=>o.durationSec||0))):'—'} color={C.red} />
            </div>
            <Card style={{ marginBottom:14 }}>
              <SectionTitle>Uptime Timeline — 1 block = 1 minute</SectionTitle>
              <TimelineBar records={records} />
            </Card>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
              <Card><SectionTitle>Packet Loss % per Minute</SectionTitle><PacketLossChart records={records} /></Card>
              <Card><SectionTitle>Failures by Hour of Day</SectionTitle><HourlyChart records={records} /></Card>
            </div>
          </>
        )}

        {activeTab==='latency' && (
          <>
            <Card style={{ marginBottom:14 }}><SectionTitle>Ping + HTTP Latency</SectionTitle><LatencyChart records={records} /></Card>
            <Card><SectionTitle>Latency Percentiles (ping)</SectionTitle><LatencyPercentiles records={records} /></Card>
          </>
        )}

        {activeTab==='heatmap' && (
          <Card>
            <SectionTitle>Avg Ping Latency by Hour × Day <span style={{ fontSize:11, color:C.muted, fontWeight:400 }}>hover for values</span></SectionTitle>
            <LatencyHeatmap records={records} />
          </Card>
        )}

        {activeTab==='outages' && (
          <Card>
            <SectionTitle>
              Outage Log (all time)
              <button onClick={()=>exportCSV(records)} disabled={!records.length} style={{ background:records.length?`${C.green}18`:C.surface, border:`1px solid ${records.length?C.green:C.border}`, color:records.length?C.green:C.muted, borderRadius:8, padding:'5px 14px', cursor:records.length?'pointer':'default', fontSize:12, fontWeight:600 }}>
                ↓ Export CSV ({records.length.toLocaleString()} rows)
              </button>
            </SectionTitle>
            <OutageTable outages={summary?.outages} />
          </Card>
        )}

        {activeTab==='live' && <LiveFeed />}
        {activeTab==='data' && <DataManagement />}

      </div>

      <style>{`
        * { box-sizing: border-box; }
        body { margin: 0; background: ${C.bg}; }
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.3} }
        ::-webkit-scrollbar { width: 5px; height: 5px; }
        ::-webkit-scrollbar-track { background: ${C.bg}; }
        ::-webkit-scrollbar-thumb { background: ${C.border2}; border-radius: 3px; }
        button:focus { outline: none; }
        select, input { outline: none; }
        input[type="datetime-local"]::-webkit-calendar-picker-indicator { filter: invert(0.6); cursor: pointer; }
      `}</style>
    </div>
  );
}
