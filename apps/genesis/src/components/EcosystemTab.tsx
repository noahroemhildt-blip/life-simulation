import { useState, useMemo } from 'react';
import { SPECIES, GRID_COLS, GRID_ROWS, clickerDnaPerClick, clickerUpgradeCost } from '../lib/gameConfig';
import type { GameState, Cell } from '../lib/simulation';
import { Button } from '@project/components/ui/button';
import { cn } from '@project/components/lib/utils';

interface Props {
  state: GameState;
  unlockedSpecies: Set<string>;
  onPlace: (idx: number, speciesId: string) => void;
  onClick: () => void;
  onUpgradeClicker: () => void;
}

const tierColors: Record<string, string> = {
  plant: 'bg-emerald-500',
  herbivore: 'bg-amber-500',
  carnivore: 'bg-red-500',
  decomposer: 'bg-purple-500',
};

export default function EcosystemTab({ state, unlockedSpecies, onPlace, onClick, onUpgradeClicker }: Props) {
  const [selectedSpecies, setSelectedSpecies] = useState<string | null>(null);

  const availableSpecies = useMemo(() =>
    SPECIES.filter(s => unlockedSpecies.has(s.id)),
  [unlockedSpecies]);

  const upgradeCost = clickerUpgradeCost(state.clickerLevel);
  const dnaPerClick = clickerDnaPerClick(state.clickerLevel);

  const handleCellClick = (idx: number) => {
    if (!selectedSpecies) return;
    if (state.grid[idx] !== null) return;
    const sp = SPECIES.find(s => s.id === selectedSpecies);
    if (!sp || state.dna < sp.placeCost) return;
    onPlace(idx, selectedSpecies);
  };

  return (
    <div className="max-w-[1400px] mx-auto px-4 py-4 grid grid-cols-4 gap-4">
      {/* Grid */}
      <div className="col-span-3">
        <div className="bg-card border border-border rounded-lg p-2">
          <div
            className="grid gap-[2px]"
            style={{ gridTemplateColumns: `repeat(${GRID_COLS}, 1fr)` }}
          >
            {state.grid.map((cell, idx) => (
              <GridCell
                key={idx}
                cell={cell}
                selected={selectedSpecies !== null && cell === null}
                onClick={() => handleCellClick(idx)}
              />
            ))}
          </div>
          <div className="flex gap-4 px-2 pt-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-emerald-500 rounded-sm" />Pflanzen</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-amber-500 rounded-sm" />Pflanzenfresser</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-red-500 rounded-sm" />Fleischfresser</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-purple-500 rounded-sm" />Zersetzer</span>
            {selectedSpecies && <span className="ml-auto text-primary">Klicke ein leeres Feld zum Platzieren</span>}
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

        {/* Event log */}
        <EventLog state={state} />
      </div>
    </div>
  );
}

function GridCell({ cell, selected, onClick }: { cell: Cell; selected: boolean; onClick: () => void }) {
  if (cell === null) {
    return (
      <div
        onClick={onClick}
        className={cn(
          'aspect-square rounded-[2px] transition-colors',
          selected ? 'bg-muted/60 cursor-pointer hover:bg-primary/20 border border-dashed border-primary/30' : 'bg-muted/30'
        )}
      />
    );
  }

  if (cell === 'corpse') {
    return <div className="aspect-square rounded-[2px] bg-neutral-700 opacity-60" />;
  }

  const sp = SPECIES.find(s => s.id === cell.speciesId);
  const color = sp ? tierColors[sp.tier] : 'bg-muted';

  return (
    <div
      className={cn('aspect-square rounded-[2px] flex items-center justify-center text-[8px]', color)}
      title={`${sp?.name ?? '?'} (Stufe ${cell.stage})`}
    >
      {sp?.icon && <span className="text-[10px] leading-none">{sp.icon}</span>}
    </div>
  );
}

function EventLog({ state }: { state: GameState }) {
  const population = state.grid.filter(c => c !== null && c !== 'corpse').length;
  const corpses = state.grid.filter(c => c === 'corpse').length;

  return (
    <div className="bg-muted rounded-lg p-3">
      <div className="text-xs font-semibold text-foreground mb-2">Status</div>
      <div className="text-xs text-muted-foreground">{population} Lebewesen auf dem Raster</div>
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
