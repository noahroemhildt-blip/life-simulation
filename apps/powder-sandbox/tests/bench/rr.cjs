const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=160,h=70;
const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
for(let x=30;x<=90;x++) s.paint(x,30,2,'PIPE'); for(let y=30;y<=50;y++) s.paint(90,y,2,'PIPE');
for(let y=20;y<=40;y++) for(let x=10;x<=26;x++) s.place(y*w+x,ID.WATR,22); for(let x=9;x<=27;x++){ s.paint(x,41,0,'WALL'); s.paint(x,18,0,'WALL'); } for(let y=18;y<=41;y++){ s.paint(9,y,0,'WALL'); if(y<27||y>33) s.paint(27,y,0,'WALL'); }
for(let y=26;y<=34;y++) s.paint(27,y,0,'ERAS'); for(let y=28;y<=32;y++) s.paint(28,y,0,'ERAS');
const rows={}; let lat=0,tot=0;
for(let k=0;k<600;k++){ s.step(); if(k>150) for(let i=0;i<s.pc.length;i++) if(s.pc[i]){ const x=i%w,y=(i/w)|0; if(x>40&&x<85){ rows[y]=(rows[y]||0)+1; } const f=s.pnext[i]; if(f>=0&&x>40&&x<85&&s.moved[i]===s.frame){ tot++; if(((f/w)|0)!==y) lat++; } } }
console.log('Teilchen je Rohrzeile (y):',Object.keys(rows).sort((a,b)=>a-b).map(y=>y+':'+rows[y]).join(' '));
console.log('seitliche Schritte',(100*lat/Math.max(1,tot)).toFixed(0)+' %');
let past=0,out=0; for(let i=0;i<s.type.length;i++){ const x=i%w,y=(i/w)|0; if(s.pc[i]&&y>40&&x>=88) past++; if(s.type[i]===ID.WATR&&x>=28) out++; } console.log('Teilchen hinter dem Knick',past,'Wasser außerhalb Becken',out);
