#!/bin/bash
# Runs end-to-end suites, each in its own folder, and shows only what matters. The last line names every suite that failed.
# From the project folder, after `npm run build`:  bash docs/handover/run-suites.sh e2e e2e-writing e2e-closing e2e-links
# Name all suites in one call, because a second call after `;` hides a failure of the first. Three run at once, and e2e-novel by itself at the end, because it measures speed.
# While the computer is busy, name fewer. The windows stay out of sight (electron/outOfSight.ts); watch-windows.ps1 checks that.
T="$(node -p "require('os').tmpdir().replace(/\\\\/g, '/')")/polychronicon-e2e"; mkdir -p "$T"
node node_modules/electron/install.js || exit 1 # after a fresh `npm ci` Electron is not there yet, and three suites at once would each unpack it into the same folder
run() { s=$(date +%s); E2E_BASE="$T/$1" node "scripts/$1.mjs" > "$T/$1.log" 2>&1; echo "exit $? after $(( $(date +%s) - s )) s" >> "$T/$1.log"; }
i=0
for n in "$@"; do
  [ "$n" = e2e-novel ] && continue
  [ $((i++)) -ge 3 ] && wait -n
  run "$n" &
done; wait
for n in "$@"; do [ "$n" = e2e-novel ] && run "$n"; done
failed=()
for n in "$@"; do
  r=$(tail -1 "$T/$n.log"); echo "$n: $r, $(grep -c '^•' "$T/$n.log") steps, $(grep PASSED "$T/$n.log" || echo FAILED)"
  case "$r" in "exit 0"*) ;; *) failed+=("$n"); grep -v '^•' "$T/$n.log" | cut -c1-260 | head -25 ;; esac
done
[ ${#failed[@]} = 0 ] || { echo "FAILED: ${failed[*]}"; exit 1; }
echo "all $# passed"
