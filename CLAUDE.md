# CLAUDE.md — Codebase context for Claude AI

This file gives Claude (or any AI assistant) the context needed to understand and modify this project without re-reading every file from scratch.

---

## What this project does

Runs locally on a Mac, checks internet connectivity every second via **ping + HTTP**, writes results to local JSON files, and serves a React dashboard for analyzing outages and latency patterns.

**Primary use case:** debugging an intermittent home/office WiFi/ISP issue — finding exactly what times drops occur, how long they last, and what the latency looks like over time.

---

## Architecture (3 processes)

```
monitor/monitor.js   →  writes to  →  data/logs/YYYY-MM-DD.json
                                       data/summary.json
server/server.js     →  reads from →  data/
dashboard (React)    →  fetches    →  localhost:3001 (server)
```

All three run simultaneously. The dashboard talks only to the server, never directly to disk.

---

## Key files

| File | Purpose |
|---|---|
| `monitor/monitor.js` | Runs ping + HTTP every second, appends to daily JSON log, updates summary.json |
| `server/server.js` | Minimal Node http server on port 3001, serves data files as JSON API |
| `dashboard/src/App.js` | Entire React UI — all tabs, charts, live feed, data management in one file |
| `data/summary.json` | All-time totals + outage list (created/updated by monitor) |
| `data/logs/YYYY-MM-DD.json` | Every check for that UTC day (array of records) |

---

## Data format

### A single check record
```json
{
  "timestamp": "2024-01-15T20:15:52.468Z",   // UTC ISO 8601
  "online": true,
  "ping": { "success": true, "latencyMs": 48.3 },
  "http": { "success": true, "latencyMs": 132, "statusCode": 204 }
}
```

### summary.json shape
```json
{
  "lastUpdated": "<ISO>",
  "totalChecks": 3364,
  "totalFailed": 110,
  "currentlyDown": false,
  "outageStart": null,
  "outages": [
    { "start": "<ISO>", "end": "<ISO>", "durationSec": 37 }
  ]
}
```

---

## Important: timezone handling

**All timestamps are stored in UTC.** Log filenames (`YYYY-MM-DD.json`) are also UTC dates.

The user is in **IST (UTC+5:30)**. This means local midnight = `18:30 UTC` the previous day, so a single local day spans **two UTC log files**.

The dashboard always uses `new Date(isoString)` (which converts to local time) for display and chart bucketing. The server's `/api/logs` endpoint accepts `?since=<ISO>&until=<ISO>` and scans all files, filtering by exact timestamp — this correctly handles the file boundary problem.

**Do not** use filename-based date filtering in the dashboard. Always go through the API with ISO timestamps.

---

## Server API

All on `localhost:3001`:

```
GET  /api/summary                          → summary.json
GET  /api/logs?since=ISO&until=ISO         → filtered records from all log files
GET  /api/live?last=N                      → last N records (for live feed)
GET  /api/logs-meta                        → [{filename, date, sizeBytes, count, firstTs, lastTs}]
DELETE /api/logs/<YYYY-MM-DD.json>         → delete one log file
DELETE /api/reset                          → delete all logs + summary
```

---

## Dashboard structure (App.js)

Single file, ~800 lines. Sections in order:

1. **Theme constants** (`C` object)
2. **Utility functions** (time formatting, CSV export)
3. **PRESETS** array — time window filter options
4. **Shared UI components** — Card, StatCard, StatusPill, FilterBar, EmptyState
5. **Chart components** — TimelineBar, PacketLossChart, LatencyChart, HourlyChart, LatencyHeatmap, LatencyPercentiles
6. **OutageTable** — sortable outage log
7. **LiveFeed** — polls `/api/live` every 1s, auto-scrolls, pause/filter/clear
8. **DataManagement** — file list, per-file delete, reset-all with confirm guard
9. **App** — state, fetchData, tab routing

### State in App
- `records` — filtered records for current time window (drives all charts)
- `summary` — all-time stats from `/api/summary`
- `preset` — active time window preset label
- `customFrom` / `customTo` — datetime-local input values for Custom preset
- `since` / `until` — derived Date objects from preset or custom values

### Auto-refresh
- Preset windows: `fetchData()` runs every 3 seconds via `setInterval`
- Custom range: no auto-refresh (static snapshot)
- Live tab / Data tab: exempt from the overview auto-refresh

---

## What NOT to do

- Don't commit `data/` — it's gitignored and contains personal connection logs
- Don't add a database — the whole point is flat JSON files
- Don't use local time for filenames or file selection — always UTC
- Don't read log files by filename in the dashboard — use the API with ISO timestamps

---

## Common modification tasks

**Change check interval:** `monitor/monitor.js` → `CONFIG.intervalMs`

**Add a new chart:** Add a new component in `App.js`, receive `records` prop, add to a tab's JSX. The `records` array is already filtered to the selected time window.

**Add a new API endpoint:** `server/server.js` — add an `if (url === '/api/...')` block. CORS headers are already set globally.

**Add a new tab:** Add to `TABS` array in App, add `{activeTab==='yourtab' && <YourComponent />}` block.

**Change ping/HTTP targets:** `monitor/monitor.js` → `CONFIG.pingTarget` / `CONFIG.httpTarget`
