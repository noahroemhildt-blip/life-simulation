import type { Sim } from './engine';
import type { Villager } from './life';

/** Rückgängig/Wiederholen: Schnappschüsse der Pixel-Arrays (ohne Luft, Gas und Strahlung – die gleichen sich von selbst wieder an) */
export const MAX_UNDO = 10;

export interface Capture {
  w: number; h: number;
  type: Uint16Array; ctype: Uint16Array; shade: Uint8Array; temp: Float32Array; life: Int16Array;
  lat: Float32Array; wet: Uint8Array; dmg: Uint8Array; thr: Float32Array;
  pc: Uint16Array; pcc: Uint16Array; pprev: Uint8Array; pnext: Int32Array; ew: Uint8Array; ewOpen: Int16Array;
  villagers: Villager[]; vstack: Sim['vstack'];
}

const cloneVillagers = (vs: Villager[]): Villager[] => vs.map((v) => ({ ...v, plan: v.plan ? { ...v.plan, blocks: v.plan.blocks.map((b) => ({ ...b })) } : null, drawn: v.drawn.slice() }));

export function capture(sim: Sim): Capture {
  return {
    w: sim.w, h: sim.h,
    type: sim.type.slice(), ctype: sim.ctype.slice(), shade: sim.shade.slice(), temp: sim.temp.slice(), life: sim.life.slice(),
    lat: sim.lat.slice(), wet: sim.wet.slice(), dmg: sim.dmg.slice(), thr: sim.thr.slice(),
    pc: sim.pc.slice(), pcc: sim.pcc.slice(), pprev: sim.pprev.slice(), pnext: sim.pnext.slice(), ew: sim.ew.slice(), ewOpen: sim.ewOpen.slice(),
    villagers: cloneVillagers(sim.villagers), vstack: sim.vstack.map((e) => ({ ...e })),
  };
}

/** Schreibt einen Schnappschuss zurück und baut abgeleitete Zustände neu auf (Rohre, Netze, Zähler) */
export function restore(sim: Sim, c: Capture) {
  if (c.w !== sim.w || c.h !== sim.h) return false;
  sim.type.set(c.type); sim.ctype.set(c.ctype); sim.shade.set(c.shade); sim.temp.set(c.temp); sim.life.set(c.life);
  sim.lat.set(c.lat); sim.wet.set(c.wet); sim.dmg.set(c.dmg); sim.thr.set(c.thr);
  sim.pc.set(c.pc); sim.pcc.set(c.pcc); sim.pprev.set(c.pprev); sim.pnext.set(c.pnext); sim.ew.set(c.ew); sim.ewOpen.set(c.ewOpen);
  // abgeleitete Rohr-/Netzzustände wie nach dem Laden frisch aufbauen lassen
  sim.pdist.fill(0); sim.pvis.fill(0); sim.pstamp.fill(0); sim.ptr.fill(0); sim.pgrow = []; sim.statQ = [];
  sim.pvx.fill(0); sim.pvy.fill(0);
  sim.villagers = cloneVillagers(c.villagers); sim.vstack = c.vstack.map((e) => ({ ...e })); sim.trees = [];
  sim.ewList = [];
  let n = 0;
  for (let i = 0; i < sim.type.length; i++) { if (sim.type[i]) n++; if (sim.ew[i]) sim.ewList.push(i); }
  sim.count = n + sim.en;
  sim.netHot = true;
  sim.wakeAll();
  return true;
}

export class History {
  private undoS: Capture[] = []; private redoS: Capture[] = [];
  get undos() { return this.undoS.length; }
  get redos() { return this.redoS.length; }
  /** Vor jeder Änderung (Pinselstrich, Einfügen, Löschen …) aufrufen */
  push(sim: Sim) {
    this.undoS.push(capture(sim)); if (this.undoS.length > MAX_UNDO) this.undoS.shift();
    this.redoS.length = 0;
  }
  undo(sim: Sim): boolean {
    const c = this.undoS.pop(); if (!c) return false;
    if (c.w !== sim.w || c.h !== sim.h) { this.clear(); return false; }
    this.redoS.push(capture(sim)); restore(sim, c); return true;
  }
  redo(sim: Sim): boolean {
    const c = this.redoS.pop(); if (!c) return false;
    if (c.w !== sim.w || c.h !== sim.h) { this.clear(); return false; }
    this.undoS.push(capture(sim)); restore(sim, c); return true;
  }
  clear() { this.undoS.length = 0; this.redoS.length = 0; }
}
