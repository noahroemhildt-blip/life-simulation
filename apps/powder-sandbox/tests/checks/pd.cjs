const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=120,h=60;
const ok=(n,c)=>console.log((c?'OK  ':'FEHLER ')+n);
const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
for(let x=30;x<=70;x++) s.paint(x,30,0,'PIPE'); for(let y=29;y<=31;y++) {s.paint(29,y,0,'ERAS');s.paint(71,y,0,'ERAS');}
for(let y=26;y<=40;y++){ for(let x=10;x<=28;x++) s.place(y*w+x,ID.WATR,22); for(let x=73;x<=90;x++) s.place(y*w+x,ID.OIL??ID.WATR,22);}
for(let x=9;x<=91;x++) s.paint(x,41,0,'WALL'); for(let y=33;y<=40;y++){ s.paint(29,y,0,'WALL'); s.paint(72,y,0,'WALL');} 
let left=0,right=0; for(let k=0;k<500;k++) s.step();
for(let i=0;i<s.type.length;i++){ if(s.type[i]===ID.WATR){ if(i%w>=72) right++; }}
console.log('Wasser rechts',right,'pdist Eingang/Mitte/Ende',s.pdist[30*w+30],s.pdist[30*w+50],s.pdist[30*w+70]);
// Richtung: Abstand wächst monoton vom Einlass
let mono=true,dd=0; const a=s.pdist[30*w+30]<s.pdist[30*w+70]; for(let x=31;x<=70;x++){ const p=s.pdist[30*w+x-1],q=s.pdist[30*w+x]; if(a? q<p:q>p) mono=false; }
ok('Richtung breitet sich entlang des Rohrs aus (monoton)',mono);
const inlet = a?30:70; ok('nur ein Einlassende (Abstand 1)', s.pdist[30*w+(a?70:30)]>1);
