import { useState, useMemo } from 'react';
import { SPECIES } from '../lib/gameConfig';
import { getSpeciesStage, type GameState } from '../lib/simulation';
import { cn } from '@project/components/lib/utils';

interface Props {
  state: GameState;
  unlockedSpecies: Set<string>;
}

type FilterTier = 'all' | 'plant' | 'herbivore' | 'carnivore' | 'decomposer';

const tierLabels: Record<FilterTier, string> = {
  all: 'Alle',
  plant: 'Pflanzen',
  herbivore: 'Pflanzenfresser',
  carnivore: 'Fleischfresser',
  decomposer: 'Zersetzer',
};

const speedLabel: Record<number, string> = {
  0: 'unbeweglich',
  1: 'langsam',
  2: 'mittel',
  3: 'schnell',
  4: 'sehr schnell',
};

export default function SpeciesTab({ state, unlockedSpecies }: Props) {
  const [filter, setFilter] = useState<FilterTier>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() =>
    SPECIES.filter(s => filter === 'all' || s.tier === filter),
  [filter]);

  const selected = selectedId ? SPECIES.find(s => s.id === selectedId) : null;
  const unlocked = unlockedSpecies.size;

  return (
    <div className="max-w-[1200px] mx-auto px-4 py-6 flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {SPECIES.length} Arten · {unlocked} freigeschaltet
        </h2>
        <div className="flex gap-1">
          {(Object.keys(tierLabels) as FilterTier[]).map(t => (
            <button
              key={t}
              onClick={() => setFilter(t)}
              className={cn(
                'px-3 py-1 rounded text-xs font-medium transition-colors',
                filter === t ? 'bg-secondary text-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'
              )}
            >
              {tierLabels[t]}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        {/* Header */}
        <div className="grid grid-cols-12 gap-2 px-4 py-2 border-b border-border bg-muted text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <div className="col-span-3">Art</div>
          <div className="col-span-2">Frisst</div>
          <div className="col-span-2">Biomasse/s</div>
          <div className="col-span-2">Tempo</div>
          <div className="col-span-2">Hunger</div>
          <div className="col-span-1">Alter</div>
        </div>

        {filtered.map(sp => {
          const isUnlocked = unlockedSpecies.has(sp.id);
          const stage = isUnlocked ? getSpeciesStage(sp.id, state.researched) : 0;
          return (
            <button
              key={sp.id}
              onClick={() => setSelectedId(selectedId === sp.id ? null : sp.id)}
              className={cn(
                'grid grid-cols-12 gap-2 px-4 py-3 border-b border-border text-sm items-center w-full text-left hover:bg-muted/50 transition-colors',
                !isUnlocked && 'opacity-40',
                selectedId === sp.id && 'bg-muted/50'
              )}
            >
              <div className="col-span-3 flex items-center gap-2">
                <span>{isUnlocked ? sp.icon : '🔒'}</span>
                <span className="text-foreground font-medium">{sp.name}</span>
              </div>
              <div className="col-span-2 text-muted-foreground text-xs">
                {sp.eats === 'light' ? 'Licht' : sp.eats === 'plant' ? 'Pflanzen' : sp.eats === 'herbivore' ? 'Pflanzenfresser' : sp.eats === 'corpse' ? 'Kadaver' : sp.eats}
              </div>
              <div className="col-span-2 font-mono text-foreground text-xs">{sp.biomassPerSec.toFixed(1)}</div>
              <div className="col-span-2 text-muted-foreground text-xs">{speedLabel[sp.speed] ?? sp.speed}</div>
              <div className="col-span-2 text-muted-foreground text-xs">
                {sp.hungerLimit > 0 ? `${sp.hungerLimit} s` : '—'}
              </div>
              <div className="col-span-1 text-xs font-mono text-primary">
                {sp.maxAge > 0 ? `${sp.maxAge}t` : '∞'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Detail card */}
      {selected && (
        <div className="bg-card border border-border rounded-lg p-4">
          <h3 className="text-sm font-semibold text-foreground mb-1">
            {selected.icon} {selected.name}
            {unlockedSpecies.has(selected.id) && ` · Stufe ${getSpeciesStage(selected.id, state.researched)}`}
          </h3>
          <p className="text-xs text-muted-foreground mb-3">
            Erzeugt {selected.biomassPerSec} Biomasse/s. Vermehrt sich alle {selected.reproduceEvery} Sekunden.
            {selected.hungerLimit > 0 && ` Verhungert nach ${selected.hungerLimit} Sekunden ohne Futter.`}
            {selected.maxAge > 0 && ` Lebt max. ${selected.maxAge} Ticks.`}
            {selected.speed === 0 && ' Unbeweglich.'}
            {selected.speed > 0 && ` Bewegt sich ${speedLabel[selected.speed]}.`}
            {selected.speed > 0 && ' Dupliziert sich beim Fressen.'}
          </p>
          <div className="flex gap-2">
            {Array.from({ length: selected.maxStage }, (_, i) => i + 1).map(s => {
              const currentStage = getSpeciesStage(selected.id, state.researched);
              const active = unlockedSpecies.has(selected.id) && s <= currentStage;
              return (
                <div
                  key={s}
                  className={cn(
                    'flex-1 rounded-md px-3 py-2 text-xs',
                    active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                  )}
                >
                  Stufe {s} · {active ? 'aktiv' : 'gesperrt'}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
