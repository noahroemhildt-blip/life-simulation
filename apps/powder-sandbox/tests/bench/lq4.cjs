const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=60,h=30;
const q=new Sim(w,h); for(let x=0;x<w;x++){q.paint(x,h-1,0,'WALL');} for(let y=0;y<h;y++){q.paint(0,y,0,'WALL');q.paint(w-1,y,0,'WALL');}
for(let y=2;y<h;y++){ q.paint(9,y,0,'WALL'); q.paint(41,y,0,'WALL'); } for(let y=h-7;y<h-1;y++) for(let x=10;x<=40;x++) q.place(y*w+x,ID.WATR,22); for(let x=20;x<=25;x++) for(let y=h-12;y<h-7;y++) q.place(y*w+x,ID.WATR,22);
const prof=()=>{ let o=''; for(let x=8;x<=42;x++){ let t=0; for(let y=1;y<h-1;y++) if(q.type[y*w+x]===ID.WATR){t=h-1-y;break;} o+=t.toString(36);} return o; };
console.log(0,prof()); for(let k=1;k<=300;k++){ q.step(); if(k===10||k===30||k===100||k===300) console.log(k,prof()); }
