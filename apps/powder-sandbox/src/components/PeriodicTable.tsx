import { useMemo } from 'react';
import { cn } from '@project/components/lib/utils';
import { ELEMENTS } from '../sim/elements';
import { ELEMENT_KEY } from '../sim/periodicelements';
import { PERIODIC, PElement } from '../sim/periodic';

interface Props { selected: string; setSelected: (k: string) => void }

const textOn = ([r, g, b]: number[]) => (r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#111' : '#fff');

/** Raster: Hauptgruppen und Nebengruppen nach Gruppe/Periode, Lanthanoide (57–71) und Actinoide (89–103) in zwei Zeilen darunter */
function cellOf(p: PElement): { row: number; col: number } {
  if (p.z >= 57 && p.z <= 71) return { row: 9, col: p.z - 57 + 3 };
  if (p.z >= 89 && p.z <= 103) return { row: 10, col: p.z - 89 + 3 };
  return { row: p.period, col: p.group ?? 1 };
}

const PHASE_LABEL = { solid: 'solid', liquid: 'liquid', gas: 'gas' } as const;

/** Periodensystem als Auswahl: ein Klick wählt den Stoff (vorhandene Reinstoffe behalten ihren Schlüssel, die übrigen sind neu angelegt) */
export default function PeriodicTable({ selected, setSelected }: Props) {
  const keyOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of PERIODIC) {
      const k = ELEMENT_KEY[p.sym] ?? ELEMENTS.find((e) => e.cat === 'element' && e.desc.startsWith(p.sym + ' ·'))?.key;
      if (k) m.set(p.sym, k);
    }
    return m;
  }, []);
  const current = PERIODIC.find((p) => keyOf.get(p.sym) === selected);
  const f = (x: number | null) => (x == null ? '–' : String(Math.round(x)));
  return (
    <div className="px-1.5 py-1">
      <div className="overflow-x-auto">
        <div className="grid gap-px" style={{ gridTemplateColumns: 'repeat(18, minmax(26px, 1fr))', gridTemplateRows: 'repeat(7, auto) 8px auto auto', minWidth: 18 * 27 }}>
          {PERIODIC.map((p) => {
            const { row, col } = cellOf(p), k = keyOf.get(p.sym);
            return (
              <button key={p.z} disabled={!k} onClick={() => k && setSelected(k)}
                title={`${p.name} (${p.sym}, Z ${p.z}) – ${PHASE_LABEL[p.phase20]} at 20 °C · ${p.valence} valence electrons · EN ${p.en ?? '–'}${p.radioactive ? ' · radioactive' : ''}`}
                style={{ gridRow: row, gridColumn: col, background: `rgb(${p.color.map((c) => Math.max(40, c)).join(',')})`, color: textOn(p.color) }}
                className={cn('flex aspect-square flex-col items-center justify-center rounded-[3px] font-mono leading-none transition-transform hover:scale-110',
                  k && selected === k ? 'z-10 scale-110 ring-2 ring-foreground' : 'opacity-85')}>
                <span className="text-[8px] opacity-70">{p.z}</span>
                <span className="text-[11px] font-bold">{p.sym}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-1 min-h-[1.25rem] font-mono text-[11px] text-muted-foreground">
        {current
          ? `${current.name} (${current.sym}) · ${current.mass.toFixed(2)} u · ${current.valence} valence e⁻ · oxidation ${current.ox.map((o) => (o > 0 ? '+' + o : String(o))).join(' ')} · EN ${current.en ?? '–'} · melts ${f(current.meltC)} °C · boils ${f(current.boilC)} °C`
          : 'Click an element to select it – existing materials keep their own button in the other tabs.'}
      </div>
    </div>
  );
}
