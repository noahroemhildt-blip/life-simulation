// Reproducible movement: compare revisions with the same random sequence.
let seed = 4242; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js');
const ok=(n,c)=>console.log((c?'OK  ':'FEHLER ')+n); const w=120,h=60;
const box=(s)=>{for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}};
const cnt=(s,t)=>{let n=0;for(let i=0;i<s.type.length;i++) if(s.type[i]===t) n++;return n;};
const mk=()=>{ const s=new Sim(w,h); box(s); for(let x=20;x<=80;x++) s.paint(x,30,0,'PIPE',{dx:1,dy:0}); return s; };
{ const s=mk(); ok('Rohr '+cnt(s,ID.PIPE)+' Pixel mit Hülle '+cnt(s,ID.BRCK), cnt(s,ID.PIPE)===61 && cnt(s,ID.BRCK)>=122);
  s.place(30*w+18,ID.SAND,22); for(let k=0;k<30;k++) s.step(); let c=0; for(let x=20;x<=80;x++) if(s.pc[30*w+x]) c++; ok('geschlossenes Rohr nimmt nichts auf',c===0); }
{ // Eingang links offen (Hülle x19 weg), Ausgang rechts offen
  const s=mk(); for(let y=29;y<=31;y++){ s.paint(19,y,0,'ERAS'); s.paint(81,y,0,'ERAS'); }
  for(let k=0;k<30;k++){ s.place(30*w+19,ID.SAND,22); s.place(29*w+19,ID.SAND,22); s.step(); }
  for(let k=0;k<700;k++) s.step(); let right=0,left=0; for(let i=0;i<s.type.length;i++) if(s.type[i]===ID.SAND){ const x=i%w,y=(i/w)|0; if(x>=81) right++; if(x<19) left++; }
  console.log('Sand rechts',right,'links',left); ok('Rohr fördert Sand von links nach rechts (Zufall: im Mittel etwa 9 von 60 Körnern kommen rechts an, daher Schwelle 4)', right>=4); }
{ // Wasser (Flüssigkeit)
  const s=mk(); for(let y=29;y<=31;y++){ s.paint(19,y,0,'ERAS'); s.paint(81,y,0,'ERAS'); }
  for(let k=0;k<40;k++){ s.place(30*w+19,ID.WATR,22); s.step(); } for(let k=0;k<300;k++) s.step(); let right=0; for(let i=0;i<s.type.length;i++) if(s.type[i]===ID.WATR && i%w>=81) right++; ok('Wasser kommt am Ausgang an: '+right, right>=8); }
{ // Verzweigung: Teilchen verlassen beide Enden
  const s=new Sim(w,h); box(s); for(let x=20;x<=60;x++) s.paint(x,30,0,'PIPE'); for(let y=31;y<=45;y++) s.paint(60,y,0,'PIPE'); for(let y=29;y>=15;y--) s.paint(60,y,0,'PIPE');
  for(let y=29;y<=31;y++) s.paint(19,y,0,'ERAS'); for(let x=59;x<=61;x++){ s.paint(x,46,0,'ERAS'); s.paint(x,14,0,'ERAS'); }
  let up=0,down=0; for(let k=0;k<400;k++){ if(k<60) s.place(30*w+19,ID.SAND,22); s.step(); for(let i=0;i<s.type.length;i++) if(s.type[i]===ID.SAND && s.moved[i]===s.frame){ const x=i%w,y=(i/w)|0; if(x>=58&&x<=62){ if(y<=14) up++; if(y>=46) down++; } } }
  console.log('oben',up,'unten',down); ok('Verzweigung teilt den Strom', up>0 && down>0); }
{ // Kanäle: getrennte Rohre
  const s=new Sim(w,h); box(s); for(let x=20;x<=60;x++) s.paint(x,30,0,'PIPE'); s.place(29*w+20,ID.PSCN,22); s.pwr[29*w+20]=4;
  for(let k=0;k<12;k++){ s.pwr[29*w+20]=4; s.step(); } let red=0; for(let x=20;x<=60;x++) if(s.pprev[30*w+x]===1) red++; ok('PSCN färbt Rohr rot ('+red+'/41)', red===41); }
