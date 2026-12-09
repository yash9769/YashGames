#!/usr/bin/env bash
# ScamShield — Local C2 Server Launcher
# Usage:  ./start-local.sh [data-dir]
# Example: ./start-local.sh ~/Desktop/c2-data
#
# Prerequisites:
#   1. Node.js 18+  (node --version)
#   2. ngrok with a free account  (ngrok --version)
#      Sign up: https://ngrok.com  →  ngrok config add-authtoken <your-token>
#
# After first run you'll get a stable ngrok URL like:
#   https://abc-123.ngrok-free.app
# Set that URL as C2_URL in your GitHub repo variables, then trigger a new APK build.

set -e

DATA_DIR="${1:-$HOME/scamshield-c2}"
PORT=3000

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  ScamShield Local C2 Server"
echo "  Data directory : $DATA_DIR"
echo "  Port           : $PORT"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

mkdir -p "$DATA_DIR"

# Start the server in background
DATA_DIR="$DATA_DIR" PORT="$PORT" node server.js &
SERVER_PID=$!
echo "Server PID: $SERVER_PID"

# Give server a moment to start
sleep 2

# Start ngrok tunnel (runs in foreground; Ctrl+C stops everything)
echo ""
echo "Starting ngrok tunnel..."
echo "→ Copy the https URL and set it as C2_URL in GitHub repo variables"
echo "→ Then trigger a new APK build from GitHub Actions"
echo ""
ngrok http "$PORT" --log=stdout &
NGROK_PID=$!

# Wait and clean up on Ctrl+C
trap "echo 'Stopping...'; kill $SERVER_PID $NGROK_PID 2>/dev/null; exit 0" INT TERM
wait $NGROK_PID
kill $SERVER_PID 2>/dev/null
