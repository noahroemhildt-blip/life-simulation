import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth, logout } from 'zitejs/auth';
import { loadGame, saveGame } from 'zitejs/api';
import { Leaf, LogOut, RotateCcw } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Skeleton } from '@project/components/ui/skeleton';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@project/components/ui/alert-dialog';
import {
  type GameState,
  createInitialState,
  deserializeState,
  serializeState,
  tick,
  getUnlockedSpecies,
} from '../lib/simulation';
import { SPECIES, clickerDnaPerClick, clickerUpgradeCost, stageMultiplier } from '../lib/gameConfig';
import { getSpeciesStage } from '../lib/simulation';
import EcosystemTab from '../components/EcosystemTab';
import SpeciesTab from '../components/SpeciesTab';
import EvolutionTab from '../components/EvolutionTab';

export default function GamePage() {
  const { user } = useAuth();
  const [saveId, setSaveId] = useState<string | null>(null);
  const [state, setState] = useState<GameState | null>(null);
  const [activeTab, setActiveTab] = useState<'ecosystem' | 'species' | 'evolution'>('ecosystem');
  const [loading, setLoading] = useState(true);
  const stateRef = useRef<GameState | null>(null);
  const saveIdRef = useRef<string | null>(null);

  // Keep refs in sync
  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => { saveIdRef.current = saveId; }, [saveId]);

  // Load game
  useEffect(() => {
    loadGame({}).then(data => {
      const gs = deserializeState(
        data.gridState, data.researchedNodes,
        data.biomass, data.dna, data.clickerLevel,
        data.totalClicks, data.peakPopulation,
      );
      // Offline biomass
      if (data.lastTickAt) {
        const elapsed = (Date.now() - new Date(data.lastTickAt).getTime()) / 1000;
        if (elapsed > 2) {
          const pop = gs.grid.filter(c => c !== null && c !== 'corpse').length;
          const avgBiomass = pop * 1.5; // rough estimate
          gs.biomass += avgBiomass * Math.min(elapsed, 3600);
        }
      }
      setSaveId(data.id);
      setState(gs);
      setLoading(false);
    }).catch(() => {
      toast.error('Spielstand konnte nicht geladen werden');
      setLoading(false);
    });
  }, []);

  // Simulation tick — 1 per second
  useEffect(() => {
    if (!state) return;
    const interval = setInterval(() => {
      setState(prev => {
        if (!prev) return prev;
        const copy = { ...prev, grid: [...prev.grid] };
        tick(copy);
        return copy;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [!!state]);

  // Auto-save every 10 seconds
  useEffect(() => {
    if (!saveId || !state) return;
    const interval = setInterval(() => {
      const s = stateRef.current;
      const id = saveIdRef.current;
      if (!s || !id) return;
      const { gridState, researchedNodes } = serializeState(s);
      saveGame({
        saveId: id, biomass: s.biomass, dna: s.dna,
        clickerLevel: s.clickerLevel, gridState, researchedNodes,
        totalClicks: s.totalClicks, peakPopulation: s.peakPopulation,
      }).catch(() => {});
    }, 10000);
    return () => clearInterval(interval);
  }, [saveId, !!state]);

  const handleClick = useCallback(() => {
    setState(prev => {
      if (!prev) return prev;
      const dnaGain = clickerDnaPerClick(prev.clickerLevel);
      return { ...prev, dna: prev.dna + dnaGain, totalClicks: prev.totalClicks + 1 };
    });
  }, []);

  const handleUpgradeClicker = useCallback(() => {
    setState(prev => {
      if (!prev) return prev;
      const cost = clickerUpgradeCost(prev.clickerLevel);
      if (prev.biomass < cost) return prev;
      return { ...prev, biomass: prev.biomass - cost, clickerLevel: prev.clickerLevel + 1 };
    });
  }, []);

  const handlePlace = useCallback((idx: number, speciesId: string) => {
    setState(prev => {
      if (!prev) return prev;
      if (prev.grid[idx] !== null) return prev;
      const sp = SPECIES.find(s => s.id === speciesId);
      if (!sp) return prev;
      if (prev.dna < sp.placeCost) return prev;
      const stage = getSpeciesStage(speciesId, prev.researched);
      const newGrid = [...prev.grid];
      newGrid[idx] = { speciesId, stage, hunger: 0, age: 0, reproTimer: sp.reproduceEvery };
      return { ...prev, grid: newGrid, dna: prev.dna - sp.placeCost };
    });
  }, []);

  const handleResearch = useCallback((nodeId: string, cost: number) => {
    setState(prev => {
      if (!prev) return prev;
      if (prev.dna < cost || prev.researched.includes(nodeId)) return prev;
      return { ...prev, dna: prev.dna - cost, researched: [...prev.researched, nodeId] };
    });
  }, []);

  const handleReset = useCallback(() => {
    setState(prev => {
      if (!prev) return prev;
      return createInitialState();
    });
    toast.success('Simulation zurückgesetzt');
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Skeleton className="w-64 h-8" />
          <Skeleton className="w-48 h-4" />
        </div>
      </div>
    );
  }

  if (!state) return null;

  const population = state.grid.filter(c => c !== null && c !== 'corpse').length;
  const biomassPerSec = state.grid.reduce((acc, c) => {
    if (!c || c === 'corpse') return acc;
    const sp = SPECIES.find(s => s.id === c.speciesId);
    if (!sp) return acc;
    let rate = sp.biomassPerSec * stageMultiplier(c.stage);
    if (state.researched.includes('symbiose')) rate *= 1.2;
    return acc + rate;
  }, 0);
  const unlockedSpecies = getUnlockedSpecies(state.researched);
  const speciesCount = new Set(state.grid.filter(c => c && c !== 'corpse').map(c => (c as any).speciesId)).size;

  const tabs = [
    { id: 'ecosystem' as const, label: 'Ökosystem' },
    { id: 'species' as const, label: 'Arten' },
    { id: 'evolution' as const, label: 'Evolution' },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="border-b border-border">
        <div className="max-w-[1400px] mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <span className="font-bold text-foreground flex items-center gap-2">
              <Leaf className="w-4 h-4 text-primary" /> Genesis
            </span>
            <nav className="flex gap-1">
              {tabs.map(t => (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                    activeTab === t.id
                      ? 'bg-secondary text-foreground font-medium'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{user?.email}</span>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" title="Reset">
                  <RotateCcw className="w-4 h-4" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Simulation zurücksetzen?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Dein gesamter Fortschritt wird gelöscht — alle Lebewesen, Währungen und Evolutionen. Das kann nicht rückgängig gemacht werden.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Abbrechen</AlertDialogCancel>
                  <AlertDialogAction onClick={handleReset} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                    Zurücksetzen
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button variant="ghost" size="sm" onClick={() => logout()}>
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Resource bar */}
      <div className="border-b border-border bg-card">
        <div className="max-w-[1400px] mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex gap-8">
            <div>
              <div className="text-xs text-muted-foreground uppercase tracking-wide">Biomasse</div>
              <div className="text-xl font-bold text-foreground font-mono">
                {formatNum(state.biomass)}
                <span className="text-xs text-primary font-normal ml-1">+{formatNum(biomassPerSec)}/s</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground uppercase tracking-wide">DNA</div>
              <div className="text-xl font-bold text-foreground font-mono">{formatNum(state.dna)}</div>
            </div>
          </div>
          <div className="flex gap-6 text-right">
            <div>
              <div className="text-xs text-muted-foreground">Lebewesen</div>
              <div className="text-sm font-bold text-foreground font-mono">{population}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Arten</div>
              <div className="text-sm font-bold text-foreground font-mono">{speciesCount}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Tab content */}
      <main className="flex-1">
        {activeTab === 'ecosystem' && (
          <EcosystemTab
            state={state}
            unlockedSpecies={unlockedSpecies}
            onPlace={handlePlace}
            onClick={handleClick}
            onUpgradeClicker={handleUpgradeClicker}
          />
        )}
        {activeTab === 'species' && (
          <SpeciesTab state={state} unlockedSpecies={unlockedSpecies} />
        )}
        {activeTab === 'evolution' && (
          <EvolutionTab state={state} onResearch={handleResearch} />
        )}
      </main>
    </div>
  );
}

function formatNum(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'k';
  return Math.floor(n).toLocaleString('de-DE');
}
