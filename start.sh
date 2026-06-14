#!/bin/bash
# Start all three processes: monitor, API server, and dashboard
# Run this script from the wifi-router-test directory

ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "🚀 Starting WiFi Monitor..."
echo ""

# Start monitor
echo "▶ Starting connection monitor..."
node "$ROOT/monitor/monitor.js" &
MONITOR_PID=$!

# Start API server
echo "▶ Starting API server on port 3001..."
node "$ROOT/server/server.js" &
SERVER_PID=$!

# Small delay then start dashboard
sleep 1
echo "▶ Starting React dashboard on port 3000..."
cd "$ROOT/dashboard" && npm start &
DASH_PID=$!

echo ""
echo "✅ All services started!"
echo "   Monitor PID : $MONITOR_PID"
echo "   Server PID  : $SERVER_PID"
echo "   Dashboard PID: $DASH_PID"
echo ""
echo "   Dashboard → http://localhost:3000"
echo ""
echo "Press Ctrl+C to stop everything."

# Wait and clean up on Ctrl+C
trap "echo ''; echo 'Stopping...'; kill $MONITOR_PID $SERVER_PID $DASH_PID 2>/dev/null; exit 0" INT
wait
