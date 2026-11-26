const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=60,h=20;
const q=new Sim(w,h); for(let x=0;x<w;x++){q.paint(x,h-1,0,'WALL');} for(let y=0;y<h;y++){q.paint(0,y,0,'WALL');q.paint(w-1,y,0,'WALL');}
const hts=[]; for(let x=1;x<=45;x++) hts.push(Math.max(0,12-Math.floor(x/3)));
hts.forEach((ht,k)=>{ for(let c=0;c<ht;c++) q.place((h-2-c)*w+(k+1),ID.WATR,22); });
const prof=()=>{ let o=''; for(let x=1;x<=50;x++){ let t=0; for(let y=1;y<h-1;y++) if(q.type[y*w+x]===ID.WATR){t=h-1-y;break;} o+=t.toString(36);} return o; };
console.log(0,prof()); for(let k=1;k<=60;k++){ q.step(); if([1,2,5,20,60].includes(k)) console.log(k,prof()); }
