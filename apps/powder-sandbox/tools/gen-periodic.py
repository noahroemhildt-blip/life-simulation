#!/usr/bin/env python3
"""Erzeugt src/sim/periodicdata.ts aus Periodic-Table-JSON (https://github.com/Bowserinator/Periodic-Table-JSON, CC BY-SA 3.0, Daten aus Wikipedia).
Aufruf: python3 tools/gen-periodic.py <PeriodicTableJSON.json> > src/sim/periodicdata.ts"""
import json, sys
els = json.load(open(sys.argv[1]))['elements']
def first(v): return v[0] if v else None
def num(v): return 'null' if v is None else repr(round(v, 6) if isinstance(v, float) else v)
def s(v): return json.dumps(v, ensure_ascii=False)
# Korrekturen, wo die Quelle von gängigen Literaturwerten abweicht (Kelvin): Siedepunkte von Ni, Y, Ir (CRC Handbook)
FIX = {'Ni': {'boil': 3186.0}, 'Y': {'boil': 3618.0}, 'Ir': {'boil': 4701.0}}
for e in els:
    for k, v in FIX.get(e['symbol'], {}).items(): e[k] = v
out = []
out.append("// ERZEUGT von tools/gen-periodic.py – nicht von Hand ändern.\n// Quelle: Periodic-Table-JSON (https://github.com/Bowserinator/Periodic-Table-JSON), Lizenz CC BY-SA 3.0, Daten aus Wikipedia.\n// Einheiten: Masse u · Dichte kg/m³ (Gase: g/L = kg/m³) · Schmelz-/Siedepunkt K · Radien pm · Ionisierungs-/Elektronenaffinitätsenergie kJ/mol · molare Wärmekapazität J/(mol·K).")
out.append("export interface PRaw { z: number; sym: string; name: string; mass: number; group: number | null; period: number; block: string; cat: string; phase: string; cpk: string | null; cfg: string; en: number | null; ea: number | null; ie1: number | null; rCov: number | null; rVdw: number | null; melt: number | null; boil: number | null; dens: number | null; cm: number | null }")
out.append("export const PRAW: PRaw[] = [")
for e in els:
    if e['number'] > 118: continue
    dens = e.get('density'); dens = None if dens is None else (dens if e['density_unit'] == 'g/L' else dens * 1000)
    ie = e['ionization_energies']; r = e['atomic_radii']
    cfg = e['electron_configuration_semantic'].lstrip('*')
    out.append("  { z: %d, sym: %s, name: %s, mass: %s, group: %s, period: %d, block: %s, cat: %s, phase: %s, cpk: %s, cfg: %s, en: %s, ea: %s, ie1: %s, rCov: %s, rVdw: %s, melt: %s, boil: %s, dens: %s, cm: %s }," % (
        e['number'], s(e['symbol']), s(e['name']), num(e['atomic_mass']), num(e['group']), e['period'], s(e['block']), s(e['category']), s(e['phase']), s(e.get('cpk-hex')), s(cfg),
        num(e['electronegativity_pauling']), num(e['electron_affinity']), num(ie[0] if ie else None), num(first(r['covalent_single'])), num(first(r['van_der_waals'])),
        num(e['melt']), num(e['boil']), num(dens), num(e['molar_heat'])))
out.append("];")
print("\n".join(out))
