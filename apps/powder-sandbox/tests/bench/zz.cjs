const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=160,h=70;
const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
// breites Rohr (Pinsel 2 → 5 Pixel) mit Knick
for(let x=30;x<=90;x++) s.paint(x,30,2,'PIPE'); for(let y=30;y<=50;y++) s.paint(90,y,2,'PIPE');
for(let y=20;y<=40;y++) for(let x=10;x<=26;x++) s.place(y*w+x,ID.WATR,22); for(let x=9;x<=27;x++){ s.paint(x,41,0,'WALL'); s.paint(x,18,0,'WALL'); } for(let y=18;y<=41;y++){ s.paint(9,y,0,'WALL'); if(y<27||y>33) s.paint(27,y,0,'WALL'); }
for(let y=26;y<=34;y++) s.paint(27,y,0,'ERAS'); for(let y=28;y<=32;y++) s.paint(28,y,0,'ERAS');
let lat=0,tot=0,turn=0; const lastDir=new Map();
for(let k=0;k<500;k++){ s.step(); for(let i=0;i<s.pc.length;i++) if(s.pc[i]&&s.moved[i]===s.frame-1||(s.pc[i]&&s.moved[i]===s.frame)){ const f=s.pnext[i]; if(f<0) continue; const x=i%w,y=(i/w)|0,fx=f%w,fy=(f/w)|0; const dx=x-fx,dy=y-fy; const horiz = x<90; if(horiz){ tot++; if(dy!==0) lat++; } } }
console.log('Schritte im geraden Teil',tot,'davon seitlich',lat,'=',(100*lat/Math.max(1,tot)).toFixed(0)+' %');
{ let past=0,out=0; for(let i=0;i<s.type.length;i++){ const x=i%w,y=(i/w)|0; if(s.pc[i]&&y>40&&x>=88) past++; if(s.type[i]===ID.WATR&&y>=52&&x>=80) out++; } console.log('Teilchen hinter dem Knick',past,'Wasser unten ausgegeben',out); }
