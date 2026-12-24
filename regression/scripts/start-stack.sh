#!/usr/bin/env bash
# Starts a throw-away local stack for the regression run: a static file server for the app and headless Chromium with
# its DevTools port. Everything it writes goes to regression/run/ (git-ignored). Stop it with stop-stack.sh.
# APP_PORT (8321), CDP_PORT (9444) and REG_RUN (the run folder) tell side-by-side stacks apart.
set -euo pipefail
PROJECT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(cd "$PROJECT/.." && pwd)"
RUN="${REG_RUN:-$PROJECT/run}"
APP_PORT="${APP_PORT:-8321}"
CDP_PORT="${CDP_PORT:-9444}"

for port in "$APP_PORT" "$CDP_PORT"; do
  if ss -ltn | grep -q ":$port "; then echo "Port $port is in use: stop whatever runs there (or stop-stack.sh) first." >&2; exit 1; fi
done

mkdir -p "$RUN"
rm -rf "$RUN/chrome-profile" "$RUN"/*.log "$RUN"/*.pid

# The app server: the repo root, so the page is /alcohol_absorption_elimination_simulator.html.
setsid python3 -m http.server "$APP_PORT" --bind 127.0.0.1 --directory "$REPO" > "$RUN/app.log" 2>&1 < /dev/null &
echo $! > "$RUN/app.pid"

CHROME="${CHROME:-$(command -v chromium || command -v chromium-browser || command -v google-chrome || true)}"
[ -n "$CHROME" ] || { echo "No Chromium found: set CHROME." >&2; exit 1; }
# The profile lives in run/ (not /tmp): snap Chromium has its own private /tmp.
setsid "$CHROME" --headless=new --no-sandbox --remote-debugging-port="$CDP_PORT" --user-data-dir="$RUN/chrome-profile" about:blank > "$RUN/chrome.log" 2>&1 &
echo $! > "$RUN/chrome.pid"

for i in $(seq 1 60); do
  up=0; for port in "$APP_PORT" "$CDP_PORT"; do ss -ltn | grep -q ":$port " && up=$((up+1)); done
  [ "$up" -eq 2 ] && { echo "Stack is up (app :$APP_PORT, Chromium DevTools :$CDP_PORT)."; exit 0; }
  sleep 1
done
echo "The stack did not come up: see $RUN/app.log and $RUN/chrome.log." >&2
exit 1
