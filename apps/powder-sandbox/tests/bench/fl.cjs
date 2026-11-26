const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=160,h=60;
const run=(key)=>{ const s=new Sim(w,h); for(let x=0;x<w;x++){s.paint(x,0,0,'WALL');s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}
 for(let y=30;y<58;y++) for(let x=2;x<22;x++) s.place(y*w+x,ID[key],22);
 const out=[]; for(let k=1;k<=200;k++){ s.step(); if(k==50||k==100||k==200){ let cols=0,mxx=0; for(let x=2;x<w-2;x++){ let has=false; for(let y=1;y<h-1;y++) if(s.type[y*w+x]===ID[key]){has=true;break;} if(has){cols++;mxx=x;} } out.push(mxx); } } return out; };
for(const k of ['WATR','ETHA','OIL','GLYC','HONY','MERC']) console.log(k,'Ausdehnung rechts x nach 50/100/200 Schritten',run(k).join(' / '));
