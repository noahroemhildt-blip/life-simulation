const { Sim } = require(process.argv[2] + '/engine.js'); const { ID } = require(process.argv[2] + '/elements.js');
const w=100,h=40,s=new Sim(w,h);
const R=20*w;
s.place(R+8, ID.BTRY, 22);
for (let x=9;x<40;x++) s.place(R+x, ID.WIRE, 22);          // langer Draht
s.place(R+40, ID.LAMP, 22);
s.ew[R+41]=1; s.ewList.push(R+41);                         // E-Wand am Ende
const row=()=>{const o=[]; o.push(s.pwr[R+9]); o.push(s.pwr[R+39]); o.push(s.life[R+40]>0?1:0); o.push(s.ewOpen[R+41]>0?1:0); return o.join('');};
const log=[];
for(let k=0;k<6;k++){ s.step(); log.push(k+':'+row()); }
console.log('mit Batterie', log.join(' '));
s.type[R+8]=0;                                           // Batterie weg
const log2=[]; for(let k=0;k<5;k++){ s.step(); log2.push(k+':'+row()); }
console.log('ohne Batterie', log2.join(' '));
console.log('Drahttemp', s.temp[R+20].toFixed(1));
