const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=120,h=60;
const q=new Sim(w,h); for(let x=0;x<w;x++){q.paint(x,0,0,'WALL');q.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){q.paint(0,y,0,'WALL');q.paint(w-1,y,0,'WALL');}
for(let y=28;y<58;y++) for(let x=2;x<17;x++) q.place(y*w+x,ID.WATR,22);
const prof=()=>{ let o=''; for(let x=1;x<=60;x++){ let t=0; for(let y=1;y<h-1;y++) if(q.type[y*w+x]===ID.WATR){t=h-1-y;break;} o+=t.toString(36);} return o; };
for(let k=1;k<=1200;k++){ q.step(); if([100,300,600,1200].includes(k)) console.log(k,prof()); }
