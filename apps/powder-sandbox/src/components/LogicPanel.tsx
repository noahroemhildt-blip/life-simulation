import { ELEMENTS } from '../sim/elements';
import { Cond, CondSrc, MAX_CHANNEL, OPS, Rule, SOURCES, VOLTAGES, defaultCond, describe, isBool } from '../sim/logic';

const sel = 'h-6 rounded border border-border bg-background px-1 text-[11px] text-foreground';
const MATERIALS = ELEMENTS.filter((e) => !e.hidden && e.cat !== 'tools' && e.cat !== 'logic');
const opLabel = (o: string) => (o === '>=' ? '≥' : o === '<=' ? '≤' : o === '!=' ? '≠' : o);

function CondRow({ c, onChange }: { c: Cond; onChange: (c: Cond) => void }) {
  const bool = isBool(c.src);
  return (
    <>
      <select className={sel} value={c.src} onChange={(e) => onChange(defaultCond(e.target.value as CondSrc))} title="What to check">
        {SOURCES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
      {c.src === 'touch' && (
        <select className={sel} value={c.key} onChange={(e) => onChange({ ...c, key: e.target.value })} title="Material">
          {MATERIALS.map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}
        </select>
      )}
      <select className={sel} value={c.op} onChange={(e) => onChange({ ...c, op: e.target.value as Cond['op'] })} title="Comparison">
        {(bool ? ['=', '!='] : OPS).map((o) => <option key={o} value={o}>{opLabel(o)}</option>)}
      </select>
      {bool ? (
        <select className={sel} value={c.val ? 'true' : 'false'} onChange={(e) => onChange({ ...c, val: e.target.value === 'true' })}>
          <option value="true">true</option><option value="false">false</option>
        </select>
      ) : (
        <input type="number" className={sel + ' w-16 font-mono'} value={Number(c.val)} onChange={(e) => onChange({ ...c, val: Number(e.target.value) })} />
      )}
      <span className="text-[10px] text-muted-foreground">{SOURCES.find((s) => s.id === c.src)?.unit}</span>
    </>
  );
}

/** Einstellungsleiste des ausgewählten Logik-Bauteils: gilt für alle Pixel, die danach gemalt werden */
export default function LogicPanel({ kind, rule, onChange }: { kind: string; rule: Rule; onChange: (r: Rule) => void }) {
  const out = (
    <>
      <span className="text-[11px] text-muted-foreground">→ sends</span>
      <select className={sel} value={rule.out} onChange={(e) => onChange({ ...rule, out: Number(e.target.value) })} title="Output voltage">
        {VOLTAGES.map((v) => <option key={v} value={v}>{v} V</option>)}
      </select>
    </>
  );
  return (
    <div className="flex flex-col gap-1 border-t border-border px-1.5 py-1">
      <div className="flex flex-wrap items-center gap-1">
        <span className="rounded bg-primary px-1.5 py-0.5 font-mono text-[11px] font-bold text-primary-foreground">{kind}</span>
        {kind === 'IF' && (
          <>
            <span className="text-[11px] text-muted-foreground">if</span>
            <CondRow c={rule.a} onChange={(a) => onChange({ ...rule, a })} />
            <select className={sel} value={rule.join ?? ''} title="Add a second condition"
              onChange={(e) => { const j = e.target.value as '' | 'and' | 'or'; onChange(j ? { ...rule, join: j, b: rule.b ?? defaultCond('temp') } : { ...rule, join: undefined, b: undefined }); }}>
              <option value="">—</option><option value="and">AND</option><option value="or">OR</option>
            </select>
          </>
        )}
        {kind === 'TIMR' && (
          <>
            <span className="text-[11px] text-muted-foreground">on / off every</span>
            <select className={sel} value={rule.n} onChange={(e) => onChange({ ...rule, n: Number(e.target.value) })}>
              {[5, 10, 20, 30, 60, 120, 240].map((n) => <option key={n} value={n}>{n} steps</option>)}
            </select>
          </>
        )}
        {kind === 'DLAY' && (
          <>
            <span className="text-[11px] text-muted-foreground">input delayed by</span>
            <select className={sel} value={rule.n} onChange={(e) => onChange({ ...rule, n: Number(e.target.value) })}>
              {[1, 2, 5, 10, 20, 31].map((n) => <option key={n} value={n}>{n} steps</option>)}
            </select>
          </>
        )}
        {kind === 'WIFI' && (
          <>
            <span className="text-[11px] text-muted-foreground">channel</span>
            <input type="number" min={1} max={MAX_CHANNEL} className={sel + ' w-14 font-mono'} value={rule.n}
              onChange={(e) => onChange({ ...rule, n: Math.max(1, Math.min(MAX_CHANNEL, Math.round(Number(e.target.value) || 1))) })} title="Channel (1–99): blocks on the same channel are linked" />
            <span className="text-[11px] text-muted-foreground">powered input → all on channel send</span>
          </>
        )}
        {kind === 'NOT' && <span className="text-[11px] text-muted-foreground">while the input is not powered</span>}
        {kind !== 'IF' && out}
        {kind === 'IF' && !rule.join && out}
      </div>
      {kind === 'IF' && rule.join && rule.b && (
        <div className="flex flex-wrap items-center gap-1 pl-6">
          <span className="text-[11px] text-muted-foreground">{rule.join === 'and' ? 'and' : 'or'}</span>
          <CondRow c={rule.b} onChange={(b) => onChange({ ...rule, b })} />
          {out}
        </div>
      )}
      <div className="text-[10px] text-muted-foreground">{describe(rule)} · applies to pixels you paint next · touch wires to connect input and output</div>
    </div>
  );
}
