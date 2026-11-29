const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=400,h=250;
const q=new Sim(w,h); for(let x=0;x<w;x++){q.paint(x,h-1,0,'WALL');} for(let y=0;y<h;y++){q.paint(0,y,0,'WALL');q.paint(w-1,y,0,'WALL');}
for(let y=100;y<h-1;y++) for(let x=1;x<200;x++) q.place(y*w+x,ID.WATR,22);
let mx=0; const t0=process.hrtime.bigint(); for(let k=0;k<150;k++) q.step(); const dt=Number(process.hrtime.bigint()-t0)/1e6/150; console.log('ms/Schritt',dt.toFixed(1),'(30k Wasserpixel, Dammbruch)');
