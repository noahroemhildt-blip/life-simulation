/** Browser-Speicher (IndexedDB) für Speicherplätze und Vorlagen. Alles optional: ohne IndexedDB (privates Fenster) meldet jede Funktion einen Fehler. */
export interface SlotMeta { id: number; name: string; date: number; w: number; h: number; thumb: string; bytes: number }
export interface SlotRec extends SlotMeta { data: ArrayBuffer; gz: boolean }
export interface TemplateMeta { id: number; name: string; date: number; w: number; h: number; thumb: string }
export interface TemplateRec extends TemplateMeta { keys: string[]; data: ArrayBuffer; gz: boolean }

const DB = 'cellsibar', VER = 2;
let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('IndexedDB not available')); return; }
    const rq = indexedDB.open(DB, VER);
    rq.onupgradeneeded = () => { const d = rq.result; if (!d.objectStoreNames.contains('slots')) d.createObjectStore('slots', { keyPath: 'id', autoIncrement: true }); if (!d.objectStoreNames.contains('templates')) d.createObjectStore('templates', { keyPath: 'id', autoIncrement: true }); if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => { dbp = null; rej(rq.error ?? new Error('IndexedDB error')); };
  });
  return dbp;
}
const wrap = <T,>(rq: IDBRequest<T>) => new Promise<T>((res, rej) => { rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
async function tx(store: string, mode: IDBTransactionMode) { return (await open()).transaction(store, mode).objectStore(store); }

export async function gzip(bytes: Uint8Array): Promise<{ data: ArrayBuffer; gz: boolean }> {
  if (typeof CompressionStream === 'undefined') return { data: bytes.slice().buffer, gz: false };
  const out = await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  return { data: out, gz: true };
}
export async function gunzip(data: ArrayBuffer, gz: boolean): Promise<Uint8Array> {
  if (!gz) return new Uint8Array(data);
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read compressed data');
  return new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

async function list<T extends { id: number; date: number }>(store: string, strip: (r: any) => T): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const all = await wrap((await tx(store, 'readonly')).getAll());
  return all.map(strip).sort((a, b) => b.date - a.date);
}
export const listSlots = () => list<SlotMeta>('slots', ({ id, name, date, w, h, thumb, bytes }) => ({ id, name, date, w, h, thumb, bytes }));
export const listTemplates = () => list<TemplateMeta>('templates', ({ id, name, date, w, h, thumb }) => ({ id, name, date, w, h, thumb }));
export const getSlot = async (id: number) => (await wrap((await tx('slots', 'readonly')).get(id))) as SlotRec | undefined;
export const getTemplate = async (id: number) => (await wrap((await tx('templates', 'readonly')).get(id))) as TemplateRec | undefined;
export const putSlot = async (r: Omit<SlotRec, 'id'> & { id?: number }) => Number(await wrap((await tx('slots', 'readwrite')).put(r)));
export const putTemplate = async (r: Omit<TemplateRec, 'id'> & { id?: number }) => Number(await wrap((await tx('templates', 'readwrite')).put(r)));
export const deleteSlot = async (id: number) => { await wrap((await tx('slots', 'readwrite')).delete(id)); };
export const deleteTemplate = async (id: number) => { await wrap((await tx('templates', 'readwrite')).delete(id)); };
export const MAX_SLOTS = 12;

/** Autosave je Spieler und Modus (Schlüssel → Weltdaten) */
export const putKV = async (key: string, v: { data: ArrayBuffer; gz: boolean; date: number }) => { await wrap((await tx('kv', 'readwrite')).put(v, key)); };
export const getKV = async (key: string) => (await wrap((await tx('kv', 'readonly')).get(key))) as { data: ArrayBuffer; gz: boolean; date: number } | undefined;
export const deleteKVPrefix = async (prefix: string) => { const st = await tx('kv', 'readwrite'); const keys = (await wrap(st.getAllKeys())) as string[]; for (const k of keys) if (String(k).startsWith(prefix)) await wrap(st.delete(k)); };
