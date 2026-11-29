const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=120,h=60;
const ok=(n,c)=>console.log((c?'OK  ':'FEHLER ')+n);
const mk=()=>{ const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
 for(let x=0;x<w;x++) s.paint(x,58,0,'WALL'); for(let x=30;x<=70;x++) s.paint(x,54,0,'PIPE'); for(let y=53;y<=55;y++) s.paint(29,y,0,'ERAS'); for(let y=53;y<=55;y++) s.paint(71,y,0,'ERAS'); return s; };
// einfacher: Rohr auf Höhe 30, Sand schwebt (Gravitation aus: durch Wand-Käfig)
{ const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
  for(let x=30;x<=70;x++) s.paint(x,30,0,'PIPE'); for(let y=29;y<=31;y++) s.paint(29,y,0,'ERAS'); for(let y=29;y<=31;y++) s.paint(71,y,0,'ERAS');
  // Wasser-Becken links vom Eingang, Rohr taucht ein
  for(let y=26;y<=40;y++) for(let x=10;x<=28;x++) s.place(y*w+x,ID.WATR,22);
  const before=[]; let moved=0; for(let x=9;x<=29;x++) s.paint(x,41,0,'WALL'); for(let y=20;y<=40;y++){ if(y<29||y>31) s.paint(29,y,0,'WALL'); s.paint(9,y,0,'WALL'); } for(let x=9;x<=29;x++) s.paint(x,20,0,'WALL'); let tmax=0; for(let k=0;k<400;k++){ s.step(); let t=0; for(let x=30;x<=70;x++) if(s.ptr[30*w+x]>0) t++; tmax=Math.max(tmax,t); } let inPipe=0,right=0; for(let x=30;x<=70;x++) if(s.pc[30*w+x]) inPipe++; for(let i=0;i<s.type.length;i++) if(s.type[i]===ID.WATR && i%w>=72) right++;
  console.log('im Rohr',inPipe,'rechts',right); ok('Becken wird eingesogen und kommt rechts an', right>=8);
  // Spur
  let trail=tmax; ok('Flussspur sichtbar (max '+trail+' Pixel)', trail>10);
  const img=new Uint8ClampedArray(w*h*4); s.render(img,'normal'); const col=(x,y)=>[...img.slice((y*w+x)*4,(y*w+x)*4+3)];
  console.log('Rohr-Farben: Eingang',col(30,30),'Mitte',col(50,30),'Ausgang',col(70,30)); ok('Rendern ohne Fehler', true); }
// Sog zieht Teilchen aus 2–3 Zellen heran
{ const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
  for(let x=30;x<=60;x++) s.paint(x,30,0,'PIPE'); for(let y=29;y<=31;y++) s.paint(29,y,0,'ERAS');
  for(const [x,y] of [[26,30],[27,29],[27,31],[26,29],[26,31]]) s.paint(x,y,0,'WALL');
  s.type[30*w+27]=0; s.place(30*w+27,ID.SAND,22); let sx=27,inP=0; for(let k=0;k<60;k++){ s.step(); for(let x=20;x<40;x++) if(s.type[30*w+x]===ID.SAND) sx=x; for(let x=30;x<=60;x++) if(s.pc[30*w+x]===ID.SAND) inP++; }
  console.log('Sand x',sx,'im Rohr gesehen',inP); ok('Sand 3 Zellen entfernt wird herangezogen/aufgenommen', sx>27 || inP>0); }
