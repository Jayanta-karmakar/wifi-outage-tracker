/**
 * Lightweight API server — serves JSON data files to the React dashboard.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(__dirname, '../data');
const PORT = 3001;

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-cache',
  });
  res.end(json);
}

function readBody(req) {
  return new Promise(resolve => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => resolve(body));
  });
}

const server = http.createServer(async (req, res) => {
  const url = req.url;

  // CORS preflight
  if (req.method === 'OPTIONS') return send(res, 204, {});

  // ── GET /api/summary ───────────────────────────────────────────────────────
  if (req.method === 'GET' && url === '/api/summary') {
    const file = path.join(DATA_DIR, 'summary.json');
    if (!fs.existsSync(file)) return send(res, 200, {});
    try { return send(res, 200, JSON.parse(fs.readFileSync(file, 'utf8'))); }
    catch { return send(res, 500, { error: 'Failed to read summary' }); }
  }

  // ── GET /api/logs?since=<ISO>&until=<ISO> ──────────────────────────────────
  if (req.method === 'GET' && url.startsWith('/api/logs') && !url.startsWith('/api/logs-meta')) {
    const u = new URL(url, 'http://localhost');
    const until = u.searchParams.get('until') ? new Date(u.searchParams.get('until')) : new Date();
    const sinceParam = u.searchParams.get('since');
    const since = sinceParam ? new Date(sinceParam) : new Date(until.getTime() - 24 * 3600 * 1000);

    const logsDir = path.join(DATA_DIR, 'logs');
    if (!fs.existsSync(logsDir)) return send(res, 200, []);

    const allFiles = fs.readdirSync(logsDir).filter(f => f.endsWith('.json')).sort();
    let merged = [];
    for (const f of allFiles) {
      try {
        const recs = JSON.parse(fs.readFileSync(path.join(logsDir, f), 'utf8'));
        if (!recs.length) continue;
        const fileFirst = new Date(recs[0].timestamp);
        const fileLast = new Date(recs[recs.length - 1].timestamp);
        if (fileLast < since || fileFirst > until) continue;
        merged = merged.concat(recs.filter(r => {
          const t = new Date(r.timestamp);
          return t >= since && t <= until;
        }));
      } catch {}
    }
    merged.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    return send(res, 200, merged);
  }

  // ── GET /api/logs-meta — file list with sizes and record counts ────────────
  if (req.method === 'GET' && url === '/api/logs-meta') {
    const logsDir = path.join(DATA_DIR, 'logs');
    if (!fs.existsSync(logsDir)) return send(res, 200, []);
    const files = fs.readdirSync(logsDir).filter(f => f.endsWith('.json')).sort().reverse();
    const meta = files.map(f => {
      const fullPath = path.join(logsDir, f);
      const stat = fs.statSync(fullPath);
      let count = 0;
      let firstTs = null, lastTs = null;
      try {
        const recs = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        count = recs.length;
        if (recs.length) { firstTs = recs[0].timestamp; lastTs = recs[recs.length - 1].timestamp; }
      } catch {}
      return { filename: f, date: f.replace('.json',''), sizeBytes: stat.size, count, firstTs, lastTs };
    });
    return send(res, 200, meta);
  }

  // ── DELETE /api/logs/:filename — delete a specific log file ───────────────
  const delMatch = url.match(/^\/api\/logs\/(\d{4}-\d{2}-\d{2}\.json)$/);
  if (req.method === 'DELETE' && delMatch) {
    const filename = delMatch[1];
    const fullPath = path.join(DATA_DIR, 'logs', filename);
    if (!fs.existsSync(fullPath)) return send(res, 404, { error: 'File not found' });
    try {
      fs.unlinkSync(fullPath);
      return send(res, 200, { deleted: filename });
    } catch (e) {
      return send(res, 500, { error: e.message });
    }
  }

  // ── DELETE /api/reset — delete ALL logs and summary ───────────────────────
  if (req.method === 'DELETE' && url === '/api/reset') {
    const logsDir = path.join(DATA_DIR, 'logs');
    let deleted = [];
    if (fs.existsSync(logsDir)) {
      const files = fs.readdirSync(logsDir).filter(f => f.endsWith('.json'));
      for (const f of files) {
        try { fs.unlinkSync(path.join(logsDir, f)); deleted.push(f); } catch {}
      }
    }
    const summaryFile = path.join(DATA_DIR, 'summary.json');
    if (fs.existsSync(summaryFile)) {
      try { fs.unlinkSync(summaryFile); deleted.push('summary.json'); } catch {}
    }
    return send(res, 200, { deleted });
  }

  // ── GET /api/live?last=N — return last N records ───────────────────────────
  if (req.method === 'GET' && url.startsWith('/api/live')) {
    const u = new URL(url, 'http://localhost');
    const last = parseInt(u.searchParams.get('last') || '100', 10);
    const logsDir = path.join(DATA_DIR, 'logs');
    if (!fs.existsSync(logsDir)) return send(res, 200, []);
    const files = fs.readdirSync(logsDir).filter(f => f.endsWith('.json')).sort();
    // Read from the last 1-2 files to get the most recent records
    let recent = [];
    for (let i = files.length - 1; i >= 0 && recent.length < last * 2; i--) {
      try {
        const recs = JSON.parse(fs.readFileSync(path.join(logsDir, files[i]), 'utf8'));
        recent = recs.concat(recent);
      } catch {}
    }
    recent.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    return send(res, 200, recent.slice(-last));
  }

  send(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`📊 API server running at http://localhost:${PORT}`);
});
