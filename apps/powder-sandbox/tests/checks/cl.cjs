const { Sim } = require(process.argv[2]+'/engine.js'); const { ID } = require(process.argv[2]+'/elements.js'); const { GAS_SPECIES } = require(process.argv[2]+'/gasfield.js'); const w=60,h=40;
const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
s.place(20*w+30,ID.CLNE); const k=GAS_SPECIES.findIndex(g=>g.key==='CO2');
for(let st=0;st<200;st++){ if(st<20) for(let d=-1;d<=1;d++) s.gf.add(31,20+d,k,2,22); s.step(); }
console.log('ctype',s.ctype[20*w+30],'CO2 eid',ID.CO2);
for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++) if(x!==30||y!==20){ s.gf.take(k,x,y,100); if(s.type[y*w+x]===ID.CO2) s.type[y*w+x]=0;} 
let tot=0; for(let st=0;st<100;st++) s.step(); for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++) tot+=s.gf.at(k,x,y)+(s.type[y*w+x]===ID.CO2?1:0);
console.log((s.ctype[20*w+30]===ID.CO2?'OK  ':'FEHLER ')+'Clone lernt CO2 aus dem Feld'); console.log((tot>1?'OK  ':'FEHLER ')+'Clone gibt Gas ab, Summe '+tot.toFixed(1));
