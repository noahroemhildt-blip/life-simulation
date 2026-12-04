Math.random = () => 0.5; // reproduzierbarer Start fuer rnd()
const { Sim, AMBIENT } = require(process.argv[2] + '/engine.js');
const { ID, ELEMENTS } = require(process.argv[2] + '/elements.js');
const ok=(name,condition)=>console.log((condition?'OK  ':'FEHLER ')+name);
const w=80,h=80,x=40,y=40,i=y*w+x;
const maxAbs=a=>{let m=0;for(const v of a)if(Math.abs(v)>m)m=Math.abs(v);return m;};
const noAirPulse=s=>maxAbs(s.pres)<1e-6&&maxAbs(s.vx)<1e-6&&maxAbs(s.vy)<1e-6&&s.hv.every(v=>Math.abs(v-AMBIENT)<1e-6);
const fireCount=s=>{let n=0;for(const t of s.type)if(t===ID.FIRE)n++;return n;};

// Feststoff-Detonation: Feuer bleibt, Luftdruck, Luftgeschwindigkeit und Lufttemperatur bekommen keinen Impuls.
{ const s=new Sim(w,h); s.place(i,ID.C4,22); s.detonate(i,x,y,ELEMENTS[ID.C4].explosive);
  ok('C4 detonation does not inject an air-pressure pulse',noAirPulse(s));
  ok('C4 detonation still creates fire',fireCount(s)>0); }

// Explosive gas ignition follows the same pressure-free behavior.
{ const s=new Sim(w,h); s.place(i,ID.HYDR,22); s.ignite(i,x,y);
  ok('Explosive gas ignition does not inject air pressure',noAirPulse(s));
  ok('Explosive gas ignition still creates fire',s.type[i]===ID.FIRE); }

// The field-gas helper must also ignore positive explosive values.
{ const s=new Sim(w,h); s.burnBlast(x,y,1,1);
  ok('Explosive field gas has no pressure pulse',noAirPulse(s)); }

// Non-explosive combustion keeps its separate, tunable pressure behavior.
{ const s=new Sim(w,h); s.burnBlast(x,y,1,0);
  ok('Non-explosive gas pressure remains available',maxAbs(s.pres)>0); }