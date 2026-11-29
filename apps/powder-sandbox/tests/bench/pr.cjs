const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=140,h=60;
const ok=(n,c)=>console.log((c?'OK  ':'FEHLER ')+n);
const mk=()=>{ const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
 for(let x=30;x<=100;x++) s.paint(x,30,0,'PIPE'); for(let y=29;y<=31;y++) s.paint(29,y,0,'ERAS');
 for(let y=26;y<=40;y++) for(let x=10;x<=28;x++) s.place(y*w+x,ID.WATR,22); for(let x=9;x<=29;x++){ s.paint(x,41,0,'WALL'); s.paint(x,24,0,'WALL'); } for(let y=24;y<=41;y++){ s.paint(9,y,0,'WALL'); if(y<29||y>31) s.paint(29,y,0,'WALL'); } return s; };
const right=(s)=>{let n=0;for(let i=0;i<s.type.length;i++) if(s.type[i]===ID.WATR&&i%w>=102) n++;return n;};
// Geschwindigkeit: Frames bis erstes Wasser rechts
{ const s=mk(); for(let y=29;y<=31;y++) s.paint(101,y,0,'ERAS'); let t=0; for(;t<600&&!right(s);t++) s.step(); console.log('erstes Wasser nach',t,'Frames (71 Pixel Rohr)'); ok('schnell (<150 Frames)',t<150);
  for(let k=0;k<300;k++) s.step(); console.log('Wasser rechts nach 300 weiteren',right(s)); }
// Mittelstück wegradieren: Richtung bleibt, kein neuer Einlass
{ const s=mk(); for(let y=29;y<=31;y++) s.paint(101,y,0,'ERAS'); for(let k=0;k<150;k++) s.step();
  const before=[30,50,70,99].map(x=>s.pdist[30*w+x]);
  for(let y=28;y<=32;y++) for(let x=60;x<=62;x++) s.paint(x,y,0,'ERAS');
  for(let k=0;k<5;k++) s.step(); const after=[30,50,70,99].map(x=>s.pdist[30*w+x]);
  console.log('pdist vorher',before.join(','),'nachher',after.join(','));
  ok('Richtung bleibt nach Wegradieren erhalten', before.join()===after.join());
  // Der neue offene Rand rechts der Lücke saugt nicht
  const ins=s.pc[30*w+63]; for(let k=0;k<5;k++){ s.place(30*w+62,ID.SAND,22); s.step(); } let sandInRight=0; for(let x=63;x<=100;x++) if(s.pc[30*w+x]===ID.SAND) sandInRight++;
  ok('kein neuer Einlass an der Lücke', sandInRight===0);
  // Lücke wieder schließen: neues Rohr übernimmt Richtung
  for(let x=60;x<=62;x++) s.paint(x,30,0,'PIPE'); for(let k=0;k<20;k++) s.step();
  const g=[60,61,62].map(x=>s.pdist[30*w+x]); console.log('neu gemalt pdist',g.join(','));
  ok('neues Stück wächst in Flussrichtung mit', g.every(v=>v>0) && g[0]<g[1] && g[1]<g[2]); }
{ const s=mk(); for(let y=29;y<=31;y++) s.paint(101,y,0,'ERAS'); for(let k=0;k<22;k++) s.step(); const pos=[]; for(let i=0;i<s.type.length;i++) if(s.type[i]===ID.WATR&&i%w>=102) pos.push(i%w+','+((i/w)|0)); console.log('Wasser rechts bei',pos.slice(0,5).join(' '),'...'); }
for(let r=0;r<4;r++){ const s=mk(); for(let y=29;y<=31;y++) s.paint(101,y,0,'ERAS'); let t=0; for(;t<200&&!right(s);t++) s.step(); const pos=[]; for(let i=0;i<s.type.length;i++) if(s.type[i]===ID.WATR&&i%w>=102) pos.push(i%w+','+((i/w)|0)); let pipeC=0; for(let x=30;x<=100;x++) if(s.pc[30*w+x]) pipeC++; console.log('t',t,'bei',pos.join(' '),'pc im Rohr',pipeC); }
{ const s=mk(); for(let y=29;y<=31;y++) s.paint(101,y,0,'ERAS'); let t=0; for(;t<200&&!right(s);t++) s.step(); const pcs=[],vis=[]; for(let x=30;x<=100;x++){ if(s.pc[30*w+x]) pcs.push(x); if(s.pvis[30*w+x]) vis.push(x);} console.log('pc x:',pcs.join(','),'| pvis bis',vis[vis.length-1], 'Wasser-Pixel im Basin x>=30?'); let o=[]; for(let i=0;i<s.type.length;i++) if(s.type[i]===ID.WATR){const x=i%w,y=(i/w)|0; if(x>29) o.push(x+','+y);} console.log(o.slice(0,12).join(' ')); }
{ const s=mk(); for(let y=29;y<=31;y++) s.paint(101,y,0,'ERAS'); let t=0,first=-1,out=0; for(;t<400;t++){ s.step(); for(let y=29;y<=31;y++) if(s.type[y*w+101]===ID.WATR||s.type[y*w+102]===ID.WATR){ if(first<0) first=t; } } let cnt=0; for(let x=30;x<=100;x++) if(s.pc[30*w+x]) cnt++; console.log('Wasser am Rohrende erstmals nach',first,'Frames; Teilchen im Rohr',cnt); }
