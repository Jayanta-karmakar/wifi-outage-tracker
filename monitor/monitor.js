#!/usr/bin/env node
/**
 * WiFi Connection Monitor
 * Runs every second, performs ping + HTTP checks, logs to JSON files.
 */

const { exec } = require('child_process');
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

// ── Config ──────────────────────────────────────────────────────────────────
const CONFIG = {
  intervalMs: 1000,           // check every second
  pingTarget: '8.8.8.8',     // Google DNS
  httpTarget: 'http://clients3.google.com/generate_204', // lightweight HTTP check
  httpTimeoutMs: 5000,
  pingTimeoutMs: 5000,
  dataDir: path.resolve(__dirname, '../data'),
  logsDir: path.resolve(__dirname, '../data/logs'),
};

// ── Ensure directories exist ─────────────────────────────────────────────────
fs.mkdirSync(CONFIG.logsDir, { recursive: true });

// ── State ────────────────────────────────────────────────────────────────────
let consecutiveFailures = 0;
let outageStart = null;
let lastStatus = null;

// ── Helpers ──────────────────────────────────────────────────────────────────
function getTodayFilename() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return path.join(CONFIG.logsDir, `${y}-${m}-${day}.json`);
}

function appendRecord(record) {
  const file = getTodayFilename();
  let records = [];
  if (fs.existsSync(file)) {
    try { records = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  }
  records.push(record);
  fs.writeFileSync(file, JSON.stringify(records, null, 2));
}

function updateSummary(record) {
  const summaryFile = path.join(CONFIG.dataDir, 'summary.json');
  let summary = {
    lastUpdated: null,
    totalChecks: 0,
    totalFailed: 0,
    outages: [],        // { start, end, durationSec }
    currentlyDown: false,
    outageStart: null,
  };
  if (fs.existsSync(summaryFile)) {
    try { summary = JSON.parse(fs.readFileSync(summaryFile, 'utf8')); } catch {}
  }

  summary.lastUpdated = record.timestamp;
  summary.totalChecks++;
  if (!record.online) summary.totalFailed++;
  summary.currentlyDown = !record.online;

  if (!record.online && !summary.outageStart) {
    summary.outageStart = record.timestamp;
  }
  if (record.online && summary.outageStart) {
    summary.outages.push({
      start: summary.outageStart,
      end: record.timestamp,
      durationSec: Math.round(
        (new Date(record.timestamp) - new Date(summary.outageStart)) / 1000
      ),
    });
    summary.outageStart = null;
  }

  // Keep only last 500 outages to avoid unbounded growth
  if (summary.outages.length > 500) {
    summary.outages = summary.outages.slice(-500);
  }

  fs.writeFileSync(summaryFile, JSON.stringify(summary, null, 2));
}

function ping(target, timeoutMs) {
  return new Promise((resolve) => {
    const start = Date.now();
    // macOS ping: -c 1 (1 packet), -t timeout in seconds
    const timeoutSec = Math.ceil(timeoutMs / 1000);
    exec(`ping -c 1 -t ${timeoutSec} ${target}`, { timeout: timeoutMs + 500 }, (err, stdout) => {
      const latency = Date.now() - start;
      if (err) {
        resolve({ success: false, latencyMs: null, raw: err.message });
      } else {
        // Extract time= from ping output
        const match = stdout.match(/time[=<]([\d.]+)\s*ms/i);
        const pingMs = match ? parseFloat(match[1]) : latency;
        resolve({ success: true, latencyMs: pingMs });
      }
    });
  });
}

function httpCheck(url, timeoutMs) {
  return new Promise((resolve) => {
    const start = Date.now();
    const lib = url.startsWith('https') ? https : http;
    try {
      const req = lib.get(url, { timeout: timeoutMs }, (res) => {
        const latencyMs = Date.now() - start;
        res.resume(); // drain
        resolve({ success: res.statusCode < 500, latencyMs, statusCode: res.statusCode });
      });
      req.on('error', (e) => resolve({ success: false, latencyMs: Date.now() - start, error: e.message }));
      req.on('timeout', () => { req.destroy(); resolve({ success: false, latencyMs: timeoutMs, error: 'timeout' }); });
    } catch (e) {
      resolve({ success: false, latencyMs: Date.now() - start, error: e.message });
    }
  });
}

// ── Main check loop ───────────────────────────────────────────────────────────
async function runCheck() {
  const timestamp = new Date().toISOString();

  const [pingResult, httpResult] = await Promise.all([
    ping(CONFIG.pingTarget, CONFIG.pingTimeoutMs),
    httpCheck(CONFIG.httpTarget, CONFIG.httpTimeoutMs),
  ]);

  const online = pingResult.success || httpResult.success;

  const record = {
    timestamp,
    online,
    ping: {
      success: pingResult.success,
      latencyMs: pingResult.latencyMs,
    },
    http: {
      success: httpResult.success,
      latencyMs: httpResult.latencyMs,
      statusCode: httpResult.statusCode || null,
    },
  };

  appendRecord(record);
  updateSummary(record);

  // Console output
  const status = online ? '✅ ONLINE' : '❌ OFFLINE';
  const pingStr = pingResult.latencyMs != null ? `ping=${pingResult.latencyMs.toFixed(0)}ms` : 'ping=FAIL';
  const httpStr = httpResult.latencyMs != null ? `http=${httpResult.latencyMs}ms` : 'http=FAIL';
  console.log(`[${timestamp}] ${status}  ${pingStr}  ${httpStr}`);

  if (!online && lastStatus !== false) {
    console.log('⚠️  CONNECTION DROPPED');
  }
  if (online && lastStatus === false) {
    console.log('✅  CONNECTION RESTORED');
  }
  lastStatus = online;
}

// ── Start ─────────────────────────────────────────────────────────────────────
console.log('🔍 WiFi Monitor started');
console.log(`   Ping target : ${CONFIG.pingTarget}`);
console.log(`   HTTP target : ${CONFIG.httpTarget}`);
console.log(`   Interval    : ${CONFIG.intervalMs}ms`);
console.log(`   Data dir    : ${CONFIG.dataDir}`);
console.log('Press Ctrl+C to stop.\n');

runCheck(); // immediate first check
const interval = setInterval(runCheck, CONFIG.intervalMs);

process.on('SIGINT', () => {
  clearInterval(interval);
  console.log('\n👋 Monitor stopped.');
  process.exit(0);
});
