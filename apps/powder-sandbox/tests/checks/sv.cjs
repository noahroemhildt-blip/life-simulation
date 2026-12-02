const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID, ELEMENTS } = require(dir+'/elements.js'); const X=require(dir+'/exportState.js');
const ok=(n,c)=>console.log((c?'OK  ':'FEHLER ')+n); const w=60,h=40;
const s=new Sim(w,h); s.place(10*w+10,ID.NOT,22); s.place(10*w+12,ID.WATR,22); s.place(10*w+14,ID.CLNE,22); s.ctype[10*w+14]=ID.WATR; s.place(10*w+16,ID.WIFI,22); s.place(10*w+18,ID.PIPE,22); s.place(10*w+20,ID.CLNE,22); s.ctype[10*w+20]=ID.SAND;
const snap=JSON.parse(JSON.stringify(X.buildSnapshot(s)));
// Neuer Stand → laden (identisch)
{ const r=X.loadSnapshot(snap); ok('aktueller Stand lädt', r.sim.type[10*w+16]===ID.WIFI&&r.sim.ctype[10*w+14]===ID.WATR); }
// Alter Stand ohne WiFi: IDs über WIFI nach unten verschieben
const W=ID.WIFI; const dec=(f)=>{const b=Buffer.from(f.data,'base64'); return f.type==='uint16'?Uint8Array.from(new Uint16Array(b.buffer,b.byteOffset,b.length/2)):Uint8Array.from(b);}; const enc=(a)=>({type:'uint8',data:Buffer.from(a).toString('base64')});
const old=JSON.parse(JSON.stringify(snap)); old.version=1; old.radiation.type=enc(dec(old.radiation.type)); old.elements=snap.elements.filter((k)=>k!=='WIFI');
const sh=(v)=>v>W?v-1:v; for(const k of ['type','ctype','pc','pcc']){ const a=dec(old.pixels[k]); for(let i=0;i<a.length;i++) if(k!=='ctype'||true) a[i]=sh(a[i]); old.pixels[k]=enc(a); }
old.pixels.type=enc(Uint8Array.from(dec(snap.pixels.type),v=>v===W?0:sh(v)));
{ const r=X.loadSnapshot(old); const t=r.sim.type; ok('alter Stand (ohne WiFi) lädt, NOT bleibt NOT', t[10*w+10]===ID.NOT); ok('Wasser bleibt Wasser', t[10*w+12]===ID.WATR); ok('Clone-Inhalt (ctype) umgerechnet', r.sim.ctype[10*w+14]===ID.WATR && r.sim.ctype[10*w+20]===ID.SAND); ok('Rohr bleibt Rohr', t[10*w+18]===ID.PIPE); console.log('übersprungen',r.skipped); r.sim.step(); }
