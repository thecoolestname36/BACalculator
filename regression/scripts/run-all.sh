#!/usr/bin/env bash
# The full regression run: every browser script, in order, on one stack. Prints a summary; run/results.log has every
# check. Options: --keep (leave the stack running afterwards), --no-start (use a stack you already started).
set -uo pipefail
PROJECT="$(cd "$(dirname "$0")/.." && pwd)"
RUN="${REG_RUN:-$PROJECT/run}"
KEEP=0; START=1
for a in "$@"; do case "$a" in --keep) KEEP=1;; --no-start) START=0;; *) echo "usage: run-all.sh [--keep] [--no-start]" >&2; exit 2;; esac; done

T0=$SECONDS
mkdir -p "$RUN"; rm -f "$RUN/results.log"

if [ "$START" = 1 ]; then
  "$PROJECT/scripts/stop-stack.sh" > /dev/null 2>&1
  "$PROJECT/scripts/start-stack.sh" || exit 1
fi

rc=0
for script in "$PROJECT"/browser/[0-9][0-9]-*.mjs; do
  name="$(basename "$script")"
  t=$SECONDS
  node "$script"; s=$?
  [ "$s" = 0 ] || rc=1
  echo "— $name finished in $((SECONDS - t))s (exit $s)"
done

if [ "$START" = 1 ] && [ "$KEEP" = 0 ]; then "$PROJECT/scripts/stop-stack.sh" > /dev/null; fi

echo
pass=$(grep -c '^PASS' "$RUN/results.log" 2>/dev/null || true)
fail=$(grep -c '^FAIL' "$RUN/results.log" 2>/dev/null || true)
echo "Regression run: $pass passed, $fail failed, in $((SECONDS - T0))s."
[ "$fail" = 0 ] || { echo; grep '^FAIL' "$RUN/results.log"; }
exit $rc
