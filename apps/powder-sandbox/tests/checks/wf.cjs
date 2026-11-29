const dir=process.argv[2]; const { Sim } = require(dir+'/engine.js'); const { ID } = require(dir+'/elements.js'); const L=require(dir+'/logic.js');
const w=120,h=40; const ok=(n,c)=>console.log((c?'OK  ':'FEHLER ')+n);
const s=new Sim(w,h); const row=(y,x0,x1,t)=>{for(let x=x0;x<=x1;x++) s.place(y*w+x,t,22);};
const wifi=(x,y,ch,v)=>{ s.place(y*w+x,ID.WIFI,22); s.ctype[y*w+x]=s.ruleId({kind:'WIFI',a:L.defaultCond('powered'),out:v,n:ch}); };
// Sender: Batterie → Draht → WIFI Kanal 5 (y=10)
s.place(10*w+5,ID.BTRY,22); row(10,6,9,ID.WIRE); wifi(10,10,5,100);
// Empfänger gleicher Kanal: WIFI(ch5, 50V) → Draht → Lampe (y=20); anderer Kanal: ch6 (y=30)
wifi(10,20,5,50); row(20,11,15,ID.WIRE); s.place(20*w+16,ID.LAMP,22);
wifi(10,30,6,50); row(30,11,15,ID.WIRE); s.place(30*w+16,ID.LAMP,22);
for(let k=0;k<10;k++) s.step();
ok('Empfänger auf Kanal 5 sendet, Lampe an', s.life[20*w+16]>0 && s.pwr[20*w+13]>0);
ok('Spannung = eingestellte 50 V', Math.round(s.volt[20*w+13])===50);
ok('anderer Kanal bleibt aus', !(s.life[30*w+16]>0));
s.type[10*w+5]=0; for(let k=0;k<20;k++) s.step();
ok('ohne Eingang geht der Empfänger aus (keine Selbsthaltung)', !(s.life[20*w+16]>0));
console.log(s.info? '' : '');
