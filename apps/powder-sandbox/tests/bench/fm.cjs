const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const { GAS_SPECIES } = require(dir+'/gasfield.js'); const w=60,h=60; const ok=(n,c)=>console.log((c?'OK  ':'FEHLER ')+n);
const ch4=GAS_SPECIES.findIndex(g=>g.key==='GAS');
const run=(cover,wallTop,T=38)=>{ const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,h-1,0,'WALL');} for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
  for(let x=20;x<=30;x++) s.place(58*w+x,ID.FERM,T); for(let c=0;c<=cover;c++){ s.paint(19,58-c,0,'WALL'); s.paint(31,58-c,0,'WALL'); } for(let c=1;c<=cover;c++) for(let x=20;x<=30;x++) s.place((58-c)*w+x,ID.SAND,T); if(wallTop) for(let x=18;x<=32;x++) s.paint(x,57-cover,0,'WALL');
  let gas=0,dige=-1; for(let t=0;t<6000;t++){ s.step(); if(t%100===99){ let g=0; for(let y=0;y<h;y++)for(let x=0;x<w;x++) g+=(s.type[y*w+x]===ID.GAS?1:0); gas=Math.max(gas,g);} if(dige<0){ let d=0; for(let x=20;x<=30;x++) if(s.type[58*w+x]===ID.DIGE) d++; if(d>=6) dige=t; } }
  return {gas:gas.toFixed(1),dige}; };
const a=run(1,false), b=run(6,false), c=run(6,true);
console.log('offen',a,'bedeckt (6 Sand)',b,'Decke zu (Wand)',c);
ok('bedeckt erzeugt Gas', +b.gas>1); ok('Wand-Decke sperrt Gas', +c.gas<+b.gas*0.1); ok('Gärphase lang (>1000 Schritte bei 38 °C)', a.dige>2000 || a.dige===-1);
