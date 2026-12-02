import { useMemo } from 'react';
import { ELEMENTS } from '../sim/elements';
import { ELEMENT_KEY } from '../sim/periodicelements';
import { Kind, PERIODIC, PElement } from '../sim/periodic';

interface Props { selected: string; setSelected: (k: string) => void }

/** Farben der Hauptgruppen wie im üblichen Periodensystem (Alkali-, Erdalkalimetalle, Übergangsmetalle, …) */
export const KIND_COLOR: Record<Kind, string> = {
  alkali: '#e8605d', alkaline: '#f0a35c', transition: '#e8d36a', post: '#8fcf8a', metalloid: '#5fc0a8',
  nonmetal: '#62b6e8', halogen: '#8f8ae0', noble: '#c58be0', lanthanide: '#e88bc0', actinide: '#d6708f',
};
const KIND_LABEL: Record<Kind, string> = {
  alkali: 'Alkali metals', alkaline: 'Alkaline earth', transition: 'Transition metals', post: 'Post-transition', metalloid: 'Metalloids',
  nonmetal: 'Nonmetals', halogen: 'Halogens', noble: 'Noble gases', lanthanide: 'Lanthanides', actinide: 'Actinides',
};

/** Raster: Hauptgruppen und Nebengruppen nach Gruppe/Periode, Lanthanoide (57–71) und Actinoide (89–103) in zwei Zeilen darunter */
function cellOf(p: PElement): { row: number; col: number } {
  if (p.z >= 57 && p.z <= 71) return { row: 9, col: p.z - 57 + 3 };
  if (p.z >= 89 && p.z <= 103) return { row: 10, col: p.z - 89 + 3 };
  return { row: p.period, col: p.group ?? 1 };
}

const PHASE_LABEL = { solid: 'solid', liquid: 'liquid', gas: 'gas' } as const;
/** Rechteckiges Feld mit schrägem Knick an der linken oberen Ecke */
const CUT = (px: number) => `polygon(${px}px 0, 100% 0, 100% 100%, 0 100%, 0 ${px}px)`;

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
    <div className="px-2 py-1.5">
      <div className="overflow-x-auto">
        <div className="grid gap-0.5" style={{ gridTemplateColumns: 'repeat(18, minmax(30px, 1fr))', gridTemplateRows: 'repeat(7, auto) 8px auto auto', minWidth: 18 * 32 }}>
          {PERIODIC.map((p) => {
            const { row, col } = cellOf(p), k = keyOf.get(p.sym), on = !!k && selected === k, col0 = KIND_COLOR[p.kind];
            return (
              <button key={p.z} disabled={!k} onClick={() => k && setSelected(k)}
                title={`${p.name} (${p.sym}, Z ${p.z}) – ${KIND_LABEL[p.kind]} · ${PHASE_LABEL[p.phase20]} at 20 °C · ${p.valence} valence electrons · EN ${p.en ?? '–'}${p.radioactive ? ' · radioactive' : ''}`}
                style={{ gridRow: row, gridColumn: col, clipPath: CUT(8), background: on ? '#fff' : col0 }}
                className={`relative aspect-square font-mono leading-none text-[#111] transition-[filter] hover:brightness-110 ${on ? 'z-10' : 'brightness-95'}`}>
                {on && <span className="absolute inset-[2px]" style={{ clipPath: CUT(6), background: col0 }} />}
                <span className="relative flex h-full w-full flex-col items-center justify-center">
                  <span className="text-[8px] opacity-70">{p.z}</span>
                  <span className="text-[11px] font-bold">{p.sym}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] text-muted-foreground">
        {(Object.keys(KIND_COLOR) as Kind[]).map((kd) => (
          <span key={kd} className="flex items-center gap-1"><span className="inline-block h-2 w-2" style={{ background: KIND_COLOR[kd], clipPath: CUT(3) }} />{KIND_LABEL[kd]}</span>
        ))}
      </div>
      <div className="mt-1 min-h-[1.25rem] font-mono text-[11px] text-muted-foreground">
        {current
          ? `${current.name} (${current.sym}) · ${current.mass.toFixed(2)} u · ${current.valence} valence e⁻ · oxidation ${current.ox.map((o) => (o > 0 ? '+' + o : String(o))).join(' ')} · EN ${current.en ?? '–'} · melts ${f(current.meltC)} °C · boils ${f(current.boilC)} °C`
          : 'Click an element to select it.'}
      </div>
    </div>
  );
}
