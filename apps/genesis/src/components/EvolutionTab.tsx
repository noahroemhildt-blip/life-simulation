import { useMemo } from 'react';
import { TECH_TREE, getTechNode } from '../lib/gameConfig';
import type { GameState } from '../lib/simulation';
import { Button } from '@project/components/ui/button';
import { cn } from '@project/components/lib/utils';
import { Check, Lock } from 'lucide-react';

interface Props {
  state: GameState;
  onResearch: (nodeId: string, cost: number) => void;
}

const categoryLabels: Record<string, string> = {
  plants: 'Pflanzen',
  herbivores: 'Pflanzenfresser',
  carnivores: 'Fleischfresser',
  cycle: 'Kreislauf',
};

export default function EvolutionTab({ state, onResearch }: Props) {
  const categories = useMemo(() => {
    const cats: Record<string, typeof TECH_TREE> = {};
    for (const node of TECH_TREE) {
      if (!cats[node.category]) cats[node.category] = [];
      cats[node.category].push(node);
    }
    return cats;
  }, []);

  const researched = new Set(state.researched);
  const totalResearched = state.researched.length;

  return (
    <div className="max-w-[1200px] mx-auto px-4 py-6 flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-foreground">Evolutionsbaum</h2>
          <p className="text-sm text-muted-foreground">{totalResearched} von {TECH_TREE.length} Entwicklungen erforscht</p>
        </div>
        <div className="text-sm text-foreground">
          DNA: <span className="font-bold font-mono">{formatNum(state.dna)}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {Object.entries(categories).map(([cat, nodes]) => (
          <div key={cat} className="flex flex-col gap-3">
            <span className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">
              {categoryLabels[cat] ?? cat}
            </span>
            {nodes.map(node => {
              const isResearched = researched.has(node.id);
              const prereqMet = !node.requires || researched.has(node.requires);
              const canAfford = state.dna >= node.cost;
              const canBuy = !isResearched && prereqMet && canAfford;
              const isLocked = !isResearched && !prereqMet;

              return (
                <div
                  key={node.id}
                  className={cn(
                    'rounded-lg p-3 transition-all',
                    isResearched && 'bg-primary',
                    !isResearched && prereqMet && 'bg-card border-2 border-primary',
                    isLocked && 'bg-muted opacity-40'
                  )}
                >
                  <div className="flex items-center gap-2 mb-1">
                    {isResearched && <Check className="w-4 h-4 text-primary-foreground" />}
                    {isLocked && <Lock className="w-4 h-4" />}
                    <span className={cn(
                      'text-sm font-semibold',
                      isResearched ? 'text-primary-foreground' : 'text-foreground'
                    )}>
                      {node.name}
                    </span>
                  </div>
                  <p className={cn(
                    'text-xs mt-1',
                    isResearched ? 'text-primary-foreground/80' : 'text-muted-foreground'
                  )}>
                    {node.description}
                  </p>
                  {!isResearched && prereqMet && (
                    <Button
                      onClick={() => onResearch(node.id, node.cost)}
                      disabled={!canAfford}
                      size="sm"
                      variant={canAfford ? 'default' : 'secondary'}
                      className="w-full mt-2 font-mono text-xs"
                    >
                      {canAfford ? `${formatNum(node.cost)} DNA` : `Zu teuer · ${formatNum(node.cost)} DNA`}
                    </Button>
                  )}
                  {isLocked && node.requires && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Benötigt: {getTechNode(node.requires)?.name}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function formatNum(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'k';
  return Math.floor(n).toLocaleString('de-DE');
}
