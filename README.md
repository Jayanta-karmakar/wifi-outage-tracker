# 📡 WiFi Monitor

A local tool that checks your internet connection every second (ping + HTTP), stores all results as JSON files on disk, and shows a live React dashboard for debugging connectivity issues.

Built to answer: **what time does my internet drop, how often, and for how long?**

---

## Project structure

```
wifi-router-test/
├── monitor/            ← Node.js script: checks connection every second
│   ├── monitor.js
│   └── package.json
├── server/             ← Tiny HTTP API server: reads data files for the dashboard
│   ├── server.js
│   └── package.json
├── dashboard/          ← React dashboard (Create React App)
│   ├── src/
│   │   ├── App.js      ← entire UI — tabs, charts, live feed, data management
│   │   └── index.js
│   ├── public/
│   │   └── index.html
│   └── package.json
├── data/               ← ⚠ gitignored — all logs live here
│   ├── summary.json    ← running all-time stats + outage list
│   └── logs/
│       └── YYYY-MM-DD.json   ← one file per UTC day, every check logged
├── start.sh            ← convenience script: starts all three processes
├── .gitignore
├── README.md
├── CLAUDE.md           ← codebase context for Claude AI
└── AGENT.md            ← agent/automation instructions
```

> **`data/` is gitignored.** Your connection logs never leave your machine.

---

## One-time setup

```bash
# 1. Install React dashboard dependencies (only needed once)
cd dashboard
npm install
cd ..
```

Node.js ≥ 14 required. No other global dependencies needed.

---

## Running

### Option A — all at once (recommended)

```bash
bash start.sh
```

Opens three processes in the background. Press `Ctrl+C` to stop all.

### Option B — separate terminal tabs

```bash
# Tab 1: connection monitor (checks every second)
node monitor/monitor.js

# Tab 2: API server (serves data to dashboard)
node server/server.js

# Tab 3: React dashboard
cd dashboard && npm start
```

Open **http://localhost:3000** in your browser.

---

## Running overnight (survives terminal close)

```bash
# Start monitor and API server in background
nohup node monitor/monitor.js >> data/monitor.log 2>&1 &
echo "Monitor PID: $!"

nohup node server/server.js >> data/server.log 2>&1 &
echo "Server PID: $!"

# Start dashboard (needs a terminal or run as background too)
cd dashboard && npm start
```

To stop background processes later:
```bash
# Find and kill them
pkill -f "monitor/monitor.js"
pkill -f "server/server.js"
```

---

## What it checks

| Check | Target | Notes |
|---|---|---|
| **Ping** | `8.8.8.8` (Google DNS) | Basic network layer connectivity |
| **HTTP** | `http://clients3.google.com/generate_204` | Full internet access (lightweight, no payload) |

A check is marked **online** if either ping **or** HTTP succeeds. Both must fail to mark it as offline.

---

## Dashboard tabs

| Tab | What it shows |
|---|---|
| **Overview** | Uptime %, packet loss, avg latency, outage count, uptime timeline, packet loss per minute, failures by hour |
| **Latency** | Ping + HTTP latency chart (last 500 checks), percentile breakdown (Min/P25/Median/P75/P95/Max) |
| **Heatmap** | Average ping latency per hour × day — reveals patterns (e.g. drops every night at 2am) |
| **Outages** | Full outage log with start, end, duration, severity badge — export to CSV |
| **🔴 Live** | Scrolling real-time feed of every check; pause, filter to failed/ok only, clear buffer |
| **🗄 Data** | Log file list with sizes and record counts; delete individual files or reset all data |

### Time window filter

Every tab (except Live and Data) has a window selector:

**Last 30m · Last 1h · Last 2h · Last 6h · Last 12h · Last 24h · Custom**

Custom opens a from/to datetime picker. The window controls which records all charts and stats display.

---

## Data files

All data is plain JSON — no database, no external dependencies.

### `data/summary.json`
```json
{
  "lastUpdated": "2024-01-15T20:11:28.145Z",
  "totalChecks": 3364,
  "totalFailed": 110,
  "currentlyDown": false,
  "outageStart": null,
  "outages": [
    { "start": "2024-01-15T20:15:52Z", "end": "2024-01-15T20:16:29Z", "durationSec": 37 }
  ]
}
```

### `data/logs/YYYY-MM-DD.json`
One file per UTC day. Each element is one check:
```json
{
  "timestamp": "2024-01-15T20:15:52.468Z",
  "online": false,
  "ping": { "success": false, "latencyMs": null },
  "http": { "success": false, "latencyMs": 5001, "statusCode": null }
}
```

> Timestamps are stored in **UTC**. The dashboard converts all times to your local timezone for display.

---

## API endpoints (port 3001)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/summary` | All-time stats and outage list |
| GET | `/api/logs?since=<ISO>&until=<ISO>` | Records in time range (across log files) |
| GET | `/api/live?last=N` | Last N records for the live feed |
| GET | `/api/logs-meta` | Log file list with sizes and counts |
| DELETE | `/api/logs/<filename>` | Delete a specific log file |
| DELETE | `/api/reset` | Delete all log files and summary |

---

## Customising

Edit `monitor/monitor.js` — top of file:

```js
const CONFIG = {
  intervalMs: 1000,            // check frequency (ms)
  pingTarget: '8.8.8.8',      // ping target IP
  httpTarget: 'http://clients3.google.com/generate_204',
  httpTimeoutMs: 5000,
  pingTimeoutMs: 5000,
  dataDir: '../data',
};
```

---

## Troubleshooting

**Dashboard shows "Cannot reach API server"**
→ Make sure `node server/server.js` is running on port 3001.

**Charts are empty / 0 records**
→ The time window filter may not cover when your data was collected. Try "Last 24h" or "Custom" with a wide range.

**`npm install` fails with EACCES**
```bash
sudo chown -R $(id -u):$(id -g) ~/.npm
npm install
```

**Monitor exits immediately**
→ Check Node version: `node --version` (need ≥ 14).
