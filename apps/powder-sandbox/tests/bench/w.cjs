const dir=process.argv[2]; const key=process.argv[3]||'WATR';
const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const w=160,h=80,s=new Sim(w,h);
for(let x=0;x<w;x++) for(let y=h-4;y<h;y++) s.place(y*w+x,ID.WALL,22);
for(let y=10;y<h-4;y++){ s.place(y*w+20,ID.WALL,22); s.place(y*w+139,ID.WALL,22); }
// Säule Flüssigkeit in der Mitte
for(let y=h-40;y<h-4;y++) for(let x=70;x<90;x++) s.place(y*w+x,ID[key],22);
const stat=()=>{ let l=w,r=0,top=h,n=0,sumx=0,hmax=0; const col=new Array(w).fill(0);
  for(let i=0;i<s.type.length;i++) if(s.type[i]===ID[key]){ const x=i%w,y=(i/w)|0; n++; l=Math.min(l,x); r=Math.max(r,x); top=Math.min(top,y); col[x]++; }
  const act=col.filter(c=>c>0); const mean=n/act.length; const dev=Math.sqrt(act.reduce((a,c)=>a+(c-mean)**2,0)/act.length);
  return `Breite ${r-l+1} Höhe ${h-4-top} Pixel ${n} Spaltenstreuung ${dev.toFixed(1)}`; };
const out=[];
for(let k=1;k<=600;k++){ s.step(); if([30,100,300,600].includes(k)) out.push(k+': '+stat()); }
console.log(out.join('\n'));
