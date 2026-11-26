const dir=process.argv[2]; const P=+process.argv[3]; const { Sim, CELL } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const w=400,h=300;
const s=new Sim(w,h); for(let x=0;x<w;x++) s.paint(x,h-1,0,'WALL'); for(let y=100;y<=298;y++) for(let x=50;x<=300;x++) s.place(y*w+x,ID.BRCK,22);
const S0=+process.argv[4]; for(let k=0;k<5;k++) s.step();
let tot=0,n=0; for(let k=0;k<60;k++){ if(P) for(let y=100;y<=298;y+=2) for(let x=50;x<=300;x+=2) s.pres[s.cell(x,y)]=S0*P; const t0=process.hrtime.bigint(); s.step(); tot+=Number(process.hrtime.bigint()-t0)/1e6; n++; if(k%20==19){ console.log("k",k+1,"ms",(tot/n).toFixed(1)); tot=0;n=0; } }
