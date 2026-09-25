import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { SPECIES, GRID_COLS, GRID_ROWS, clickerDnaPerClick, clickerUpgradeCost } from '../lib/gameConfig';
import type { GameState } from '../lib/simulation';
import { Button } from '@project/components/ui/button';
import { cn } from '@project/components/lib/utils';

interface Props {
  state: GameState;
  unlockedSpecies: Set<string>;
  onPlace: (idx: number, speciesId: string) => void;
  onClick: () => void;
  onUpgradeClicker: () => void;
}

const tierColorHex: Record<string, string> = {
  plant: '#10b981',
  herbivore: '#f59e0b',
  carnivore: '#ef4444',
  decomposer: '#a855f7',
};
const CORPSE_COLOR = '#404040';
const EMPTY_COLOR = '#111a15';

export default function EcosystemTab({ state, unlockedSpecies, onPlace, onClick, onUpgradeClicker }: Props) {
  const [selectedSpecies, setSelectedSpecies] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const availableSpecies = useMemo(() =>
    SPECIES.filter(s => unlockedSpecies.has(s.id)),
  [unlockedSpecies]);

  const upgradeCost = clickerUpgradeCost(state.clickerLevel);
  const dnaPerClick = clickerDnaPerClick(state.clickerLevel);

  // Draw grid on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pixelSize = Math.max(1, Math.floor(Math.min(
      canvas.clientWidth / GRID_COLS,
      canvas.clientHeight / GRID_ROWS
    )));

    canvas.width = GRID_COLS * pixelSize;
    canvas.height = GRID_ROWS * pixelSize;

    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        const idx = y * GRID_COLS + x;
        const cell = state.grid[idx];

        if (cell === null) {
          ctx.fillStyle = EMPTY_COLOR;
        } else if (cell === 'corpse') {
          ctx.fillStyle = CORPSE_COLOR;
        } else if (typeof cell === 'object' && cell.speciesId) {
          const sp = SPECIES.find(s => s.id === cell.speciesId);
          ctx.fillStyle = sp ? (tierColorHex[sp.tier] ?? EMPTY_COLOR) : EMPTY_COLOR;
        } else {
          ctx.fillStyle = EMPTY_COLOR;
        }

        ctx.fillRect(x * pixelSize, y * pixelSize, pixelSize, pixelSize);
      }
    }
  }, [state.grid, state.tickCount]);

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!selectedSpecies) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const pixelSize = canvas.width / GRID_COLS;
    const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width) / pixelSize);
    const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height) / pixelSize);
    if (x < 0 || x >= GRID_COLS || y < 0 || y >= GRID_ROWS) return;
    const idx = y * GRID_COLS + x;
    if (state.grid[idx] !== null) return;
    const sp = SPECIES.find(s => s.id === selectedSpecies);
    if (!sp || state.dna < sp.placeCost) return;
    onPlace(idx, selectedSpecies);
  }, [selectedSpecies, state.grid, state.dna, onPlace]);

  return (
    <div className="max-w-[1400px] mx-auto px-4 py-4 grid grid-cols-4 gap-4">
      {/* Grid */}
      <div className="col-span-3">
        <div className="bg-card border border-border rounded-lg p-2">
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            className={cn(
              'w-full rounded',
              selectedSpecies ? 'cursor-crosshair' : 'cursor-default'
            )}
            style={{ aspectRatio: `${GRID_COLS} / ${GRID_ROWS}`, imageRendering: 'pixelated' }}
          />
          <div className="flex gap-4 px-2 pt-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-emerald-500 rounded-sm" />Pflanzen</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-amber-500 rounded-sm" />Pflanzenfresser</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-red-500 rounded-sm" />Fleischfresser</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-purple-500 rounded-sm" />Zersetzer</span>
            {selectedSpecies && <span className="ml-auto text-primary">Klicke auf das Raster zum Platzieren</span>}
          </div>
        </div>
      </div>

      {/* Sidebar */}
      <div className="col-span-1 flex flex-col gap-3">
        {/* Clicker */}
        <div className="bg-card border-2 border-primary rounded-lg p-4 flex flex-col items-center gap-3">
          <span className="text-xs uppercase tracking-wide text-muted-foreground">Ursuppe</span>
          <button
            onClick={onClick}
            className="w-28 h-28 bg-muted rounded-full border-4 border-primary flex items-center justify-center cursor-pointer hover:bg-muted/80 active:scale-95 transition-transform text-4xl"
          >
            🧬
          </button>
          <span className="text-sm font-mono text-foreground">+{dnaPerClick} DNA pro Klick</span>
          <Button
            onClick={onUpgradeClicker}
            disabled={state.biomass < upgradeCost}
            className="w-full"
            size="sm"
          >
            Aufrüsten · {formatNum(upgradeCost)} Biomasse
          </Button>
          <span className="text-xs text-muted-foreground">Klicker-Stufe {state.clickerLevel}</span>
        </div>

        {/* Species placement */}
        <div className="bg-card border border-border rounded-lg p-3">
          <h3 className="text-sm font-semibold text-foreground mb-2">Platzieren</h3>
          <div className="flex flex-col gap-1.5">
            {availableSpecies.map(sp => (
              <button
                key={sp.id}
                onClick={() => setSelectedSpecies(selectedSpecies === sp.id ? null : sp.id)}
                className={cn(
                  'flex items-center justify-between text-xs px-2 py-2 rounded-md border transition-colors',
                  selectedSpecies === sp.id
                    ? 'border-primary bg-primary/10'
                    : 'border-border hover:border-muted-foreground',
                  state.dna < sp.placeCost && 'opacity-40'
                )}
              >
                <span className="flex items-center gap-2 text-foreground">
                  <span>{sp.icon}</span>
                  {sp.name}
                </span>
                <span className="font-mono text-muted-foreground">{sp.placeCost} DNA</span>
              </button>
            ))}
            {SPECIES.filter(s => !unlockedSpecies.has(s.id)).slice(0, 3).map(sp => (
              <div key={sp.id} className="flex items-center justify-between text-xs px-2 py-2 opacity-40">
                <span className="text-foreground">🔒 {sp.name}</span>
                <span className="text-muted-foreground">Evolution</span>
              </div>
            ))}
          </div>
        </div>

        {/* Status */}
        <StatusPanel state={state} />
      </div>
    </div>
  );
}

function StatusPanel({ state }: { state: GameState }) {
  const population = state.grid.filter(c => c !== null && c !== 'corpse' && typeof c === 'object').length;
  const corpses = state.grid.filter(c => c === 'corpse').length;

  return (
    <div className="bg-muted rounded-lg p-3">
      <div className="text-xs font-semibold text-foreground mb-2">Status</div>
      <div className="text-xs text-muted-foreground">{population} Lebewesen</div>
      {corpses > 0 && <div className="text-xs text-muted-foreground">{corpses} Kadaver</div>}
      <div className="text-xs text-muted-foreground">Tick #{state.tickCount}</div>
    </div>
  );
}

function formatNum(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'k';
  return Math.floor(n).toLocaleString('de-DE');
}
