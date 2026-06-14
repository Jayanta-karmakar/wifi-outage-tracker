# AGENT.md — Automation & agent instructions

Instructions for AI agents, scripts, and automation tools working with this repository.

---

## Project overview

Local WiFi connection monitor. Three Node.js processes + one React dashboard. All data stored as plain JSON in `data/` (gitignored). No database, no cloud, no external services.

Read `CLAUDE.md` first for architecture and data format details.

---

## Running the project

```bash
# Full start (all 3 processes)
bash start.sh

# Or individually
node monitor/monitor.js       # port: none (writes to disk)
node server/server.js         # port: 3001
cd dashboard && npm start     # port: 3000
```

**Prerequisites:** Node.js ≥ 14. Run `cd dashboard && npm install` once before first use.

---

## Safe operations (no confirmation needed)

- Reading any file in `monitor/`, `server/`, `dashboard/src/`
- Editing chart components in `dashboard/src/App.js`
- Adding new API endpoints to `server/server.js`
- Changing `CONFIG` values in `monitor/monitor.js`
- Adding new npm packages to any `package.json`
- Reading `data/` files for analysis (never modify them directly)

---

## Operations requiring caution

| Operation | Risk | Guidance |
|---|---|---|
| `DELETE /api/reset` | Deletes all logs + summary | Confirm with user before calling |
| `DELETE /api/logs/<file>` | Deletes one day's log | Confirm filename and date with user |
| Modifying `monitor.js` check logic | May break data format | Verify record shape matches existing JSON |
| Changing `server.js` API response shape | Breaks dashboard | Update `App.js` to match |
| Clearing `data/summary.json` manually | Loses all-time outage history | Use the API reset endpoint instead |

---

## Coding conventions

### JavaScript style
- No TypeScript — plain JS throughout
- `const` preferred, `let` where needed, no `var`
- Async/await for all async operations
- No external npm dependencies in `monitor/` or `server/` (pure Node.js built-ins only)
- React dashboard may use packages already in `dashboard/package.json`

### Data conventions
- All timestamps: UTC ISO 8601 strings (`new Date().toISOString()`)
- Log filenames: UTC date (`YYYY-MM-DD.json`)
- Dashboard display: always convert to local time via `new Date(isoString)`
- A check is `online: true` if ping OR http succeeds (not both required)

### File organisation
- All chart/UI components live in `dashboard/src/App.js` — single file by design
- No separate CSS files — all styles are inline JS objects
- No separate component files unless the user specifically requests splitting

---

## Adding features — checklist

When adding a new dashboard feature:

1. **Data available?** Check if the required fields exist in check records (`timestamp`, `online`, `ping.latencyMs`, `http.latencyMs`, `http.statusCode`, `ping.success`, `http.success`)
2. **New API needed?** Add endpoint to `server/server.js`, test with `curl localhost:3001/api/your-endpoint`
3. **New chart?** Add component to `App.js`, accept `records` prop (already filtered), use recharts
4. **New tab?** Add to `TABS` array and add a conditional render block in the App return
5. **Auto-refresh?** Live data tabs should not block the 3s refresh interval; read-only tabs (Data, custom range) are excluded

---

## Testing changes

The project has no automated test suite. Verify changes by:

1. Restart the affected process (`Ctrl+C`, re-run)
2. Open browser at `http://localhost:3000`
3. Check browser console for JS errors
4. For server changes: `curl http://localhost:3001/api/<endpoint>` to verify response shape
5. For monitor changes: watch stdout output for correct `✅ ONLINE` / `❌ OFFLINE` lines

---

## Environment

- **OS:** macOS (uses macOS `ping -c 1 -t <sec>` syntax)
- **Node:** ≥ 14
- **Ports:** 3000 (dashboard dev server), 3001 (API server)
- **Data directory:** `data/` relative to project root — gitignored

If porting to Linux, update the ping command in `monitor/monitor.js`:
```js
// macOS:
exec(`ping -c 1 -t ${timeoutSec} ${target}`, ...)
// Linux:
exec(`ping -c 1 -W ${timeoutSec} ${target}`, ...)
```

---

## What to never do

- Never write to `data/` files directly — only the monitor and the DELETE API endpoints should touch them
- Never add cloud sync, telemetry, or external API calls to any part of this project
- Never store passwords, API keys, or personal identifiers in any file
- Never commit `data/`, `node_modules/`, `dashboard/build/`, or `*.log` files
- Never modify the gitignore to include `data/`
