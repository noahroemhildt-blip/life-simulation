const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=80,h=30;
function mk(){ const q=new Sim(w,h); for(let x=0;x<w;x++)q.paint(x,h-1,0,'WALL'); for(let y=0;y<h;y++){q.paint(0,y,0,'WALL');q.paint(w-1,y,0,'WALL');} return q; }
function meas(label,q,warm,frames=300){
  for(let k=0;k<warm;k++)q.step();
  let moved=0, cols=new Set(); const hs=()=>{const a=[];for(let x=1;x<w-1;x++){let t=0;for(let y=1;y<h-1;y++)if(q.type[y*w+x]===ID.WATR){t=h-1-y;break;}a.push(t);}return a;};
  let prev=hs(), ch=0, maxd=0;
  for(let k=0;k<frames;k++){ q.step(); const c=hs(); let d=0; for(let i=0;i<c.length;i++) if(c[i]!==prev[i]) d++; ch+=d; prev=c; }
  console.log(label.padEnd(30),'Spaltenhöhen-Änderungen/Bild:',(ch/frames).toFixed(2),' Profil:',prev.slice(0,50).map(v=>v.toString(36)).join(''));
}
// 1) dünne Pfütze (3 hoch) auf offenem Boden
{ const q=mk(); for(let y=h-4;y<h-1;y++) for(let x=20;x<60;x++) q.place(y*w+x,ID.WATR,22); meas('Pfütze 3 hoch, offen',q,300); }
// 2) Becken mit Wanne, Wasser in unebener Oberfläche
{ const q=mk(); for(let y=h-14;y<h-1;y++){ q.paint(9,y,0,'WALL'); q.paint(70,y,0,'WALL'); } for(let y=h-9;y<h-1;y++) for(let x=10;x<70;x++) q.place(y*w+x,ID.WATR,22);
  for(let x=10;x<70;x++) if(Math.random()<0.3) q.place((h-10)*w+x,ID.WATR,22); meas('Becken, 30% Rauhigkeit',q,300); }
// 3) Wasserbecken mit Sandboden und Sandhaufen darin
{ const q=mk(); for(let y=h-14;y<h-1;y++){ q.paint(9,y,0,'WALL'); q.paint(70,y,0,'WALL'); } for(let y=h-9;y<h-1;y++) for(let x=10;x<70;x++) q.place(y*w+x,ID.WATR,22);
  for(let y=h-4;y<h-1;y++) for(let x=30;x<50;x++) q.place(y*w+x,ID.SAND,22); meas('Becken mit Sandbank',q,400); }
// 4) tiefes Becken (25 hoch)
{ const q=mk(); for(let y=3;y<h-1;y++){ q.paint(9,y,0,'WALL'); q.paint(70,y,0,'WALL'); } for(let y=6;y<h-1;y++) for(let x=10;x<70;x++) q.place(y*w+x,ID.WATR,22); meas('tiefes Becken 24 hoch',q,400); }
