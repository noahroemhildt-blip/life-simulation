#!/bin/bash
# Simulations-Tests: baut src/sim nach CommonJS und führt tests/checks/*.cjs aus (Fehler = "FEHLER" in der Ausgabe oder Exit-Code ≠ 0).
# Aufruf: npm run test:sim            (nur Prüfungen)      BENCH=1 npm run test:sim   (zusätzlich tests/bench/*.cjs, nur Ausgabe)
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; SIM="$ROOT/src/sim"; OUT="$(mktemp -d)"; trap 'rm -rf "$OUT"' EXIT
# Schutz: engine.ts wurde schon einmal durch einen Restore mit einer Textzeile überschrieben
LINES=$(wc -l < "$SIM/engine.ts"); if [ "$LINES" -lt 2000 ]; then echo "FEHLER engine.ts hat nur $LINES Zeilen (überschrieben?)"; exit 1; fi
TSC="${TSC:-tsc}"; command -v "$TSC" >/dev/null 2>&1 || TSC="$(cd "$ROOT" && npm root)/.bin/tsc"; [ -x "${TSC%% *}" ] || command -v "$TSC" >/dev/null 2>&1 || TSC="$ROOT/../../node_modules/.bin/tsc"
(cd "$OUT" && $TSC --outDir "$OUT" --module commonjs --target es2022 --skipLibCheck --noEmitOnError false \
  "$SIM/engine.ts" "$SIM/logic.ts" "$SIM/elements.ts" "$SIM/gasfield.ts" "$SIM/periodic.ts" "$SIM/periodicdata.ts" "$SIM/periodicelements.ts" "$SIM/valence.ts" "$SIM/reactivity.ts" "$SIM/compounds.ts" "$SIM/air.ts" "$SIM/reactions.ts" "$SIM/pipes.ts" "$SIM/render.ts" "$SIM/thermo.ts" "$SIM/worldgen.ts" "$SIM/desert-worldgen.ts" "$SIM/warfare.ts" "$SIM/exportState.ts" "$SIM/warmup.ts" "$SIM/tuning.ts" "$SIM/history.ts" "$SIM/clipboard.ts") || true
mkdir -p "$OUT/city"; (cd "$OUT/city" && $TSC --outDir "$OUT/city" --module commonjs --target es2022 --skipLibCheck --noEmitOnError false "$ROOT/src/city/assemble.ts" "$ROOT/src/city/types.ts" "$ROOT/src/city/parts.ts" "$ROOT/src/city/legend.ts" "$ROOT/src/city/hires.ts") || true
mkdir -p "$OUT/cityw"; (cd "$OUT/cityw" && $TSC --outDir "$OUT/cityw" --rootDir "$ROOT/src" --module commonjs --target es2022 --skipLibCheck --noEmitOnError false "$ROOT/src/city/worldgen.ts" "$ROOT/src/city/collapse.ts" "$ROOT/src/city/weapons.ts" "$ROOT/src/city/score.ts" "$SIM/warfare.ts" "$SIM/desert-worldgen.ts") || true
echo '{"type":"commonjs"}' > "$OUT/cityw/package.json"
echo '{"type":"commonjs"}' > "$OUT/package.json"; echo '{"type":"commonjs"}' > "$OUT/city/package.json"
FAIL=0
for f in "$ROOT"/tests/checks/*.cjs; do
  echo "=== $(basename "$f")"; LOG="$(timeout 600 node "$f" "$OUT" 2>&1)"; RC=$?; echo "$LOG" | tail -25
  if [ $RC -ne 0 ] || echo "$LOG" | grep -q "FEHLER"; then FAIL=$((FAIL+1)); echo ">>> fehlgeschlagen: $(basename "$f")"; fi
done
if [ "${BENCH:-0}" = 1 ]; then for f in "$ROOT"/tests/bench/*.cjs; do echo "=== bench $(basename "$f")"; timeout 600 node "$f" "$OUT" 2>&1 | tail -12; done; fi
[ $FAIL -eq 0 ] && echo "Alle Prüfungen bestanden" || { echo "$FAIL Prüfung(en) fehlgeschlagen"; exit 1; }
