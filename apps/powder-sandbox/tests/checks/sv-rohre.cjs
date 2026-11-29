const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const X=require(dir+'/exportState.js'); const w=160,h=70;
const ok=(n,c)=>console.log((c?'OK  ':'FEHLER ')+n);
const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
for(let x=30;x<=90;x++) s.paint(x,30,2,'PIPE'); for(let y=30;y<=50;y++) s.paint(90,y,2,'PIPE');
for(let y=20;y<=40;y++) for(let x=10;x<=26;x++) s.place(y*w+x,ID.WATR,22); for(let x=9;x<=27;x++){ s.paint(x,41,0,'WALL'); s.paint(x,18,0,'WALL'); } for(let y=18;y<=41;y++){ s.paint(9,y,0,'WALL'); if(y<27||y>33) s.paint(27,y,0,'WALL'); }
for(let y=26;y<=34;y++) s.paint(27,y,0,'ERAS'); for(let y=28;y<=32;y++) s.paint(28,y,0,'ERAS');
for(let k=0;k<150;k++) s.step();
const cnt=(q,f)=>{let n=0;for(let i=0;i<w*h;i++) if(q.type[i]===ID.PIPE&&f(i)) n++; return n;};
const total=cnt(s,()=>true), dirs=cnt(s,i=>s.pdist[i]>0), vis=cnt(s,i=>s.pvis[i]>0);
console.log('Rohrpixel',total,'mit Flussrichtung',dirs,'sichtbar',vis);
const r=X.loadSnapshot(JSON.parse(JSON.stringify(X.buildSnapshot(s)))); const q=r.sim;
console.log('direkt nach Laden: mit Flussrichtung',cnt(q,i=>q.pdist[i]>0),'sichtbar',cnt(q,i=>q.pvis[i]>0));
for(let k=0;k<5;k++) q.step(); console.log('nach 5 Bildern: ',cnt(q,i=>q.pdist[i]>0),cnt(q,i=>q.pvis[i]>0));
for(let k=0;k<100;k++) q.step(); const d2=cnt(q,i=>q.pdist[i]>0), v2=cnt(q,i=>q.pvis[i]>0); console.log('nach 105 Bildern:',d2,v2);
ok('Flussrichtung nach Laden wieder aufgebaut', d2>=dirs*0.9);
