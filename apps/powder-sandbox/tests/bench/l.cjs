const dir=process.argv[2];
const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js'); const L=require(dir+'/logic.js');
const w=120,h=40,R=20*w;
const mk=()=>new Sim(w,h);
const ok=(n,c)=>console.log((c?'OK  ':'FEHLER ')+n);
// 1) Haltezeit
{ const s=mk(); s.place(R+8,ID.BTRY,22); for(let x=9;x<30;x++) s.place(R+x,ID.WIRE,22); s.place(R+30,ID.LAMP,22);
  s.step(); const on0=s.pwr[R+15]>0&&s.life[R+30]>0; s.type[R+8]=0; const seq=[]; for(let k=0;k<7;k++){ s.step(); seq.push(s.pwr[R+15]>0?1:0);} 
  ok('Haltezeit: an '+seq.join(''), on0 && seq.join('')==='1110000'|| seq.join('')==='1111000'); }
// 2) Glow im Renderer
{ const s=mk(); for(let x=9;x<30;x++) s.place(R+x,ID.WIRE,22); const buf=new Uint8ClampedArray(w*h*4);
  const rd=()=>{ s.render(buf,'normal'); return [buf[(R+15)*4],buf[(R+15)*4+1],buf[(R+15)*4+2]]; };
  s.step(); const off=rd(); s.place(R+8,ID.BTRY,22); s.step(); const on=rd();
  ok('Glow sichtbar aus '+off+' an '+on, on[0]>off[0]+25 && on[2]>off[2]+25); }
// 3) IF: Temperatur > 50 -> Lampe an
const build=(rule)=>{ const s=mk(); // Eingangsdraht (Batterie) links, IF in Mitte, Ausgang rechts mit Lampe
  s.place(R+2,ID.BTRY,22); for(let x=3;x<10;x++) s.place(R+x,ID.WIRE,22);
  const ifx=R+10; s.place(ifx,ID['IF'],22); s.ctype[ifx]=s.ruleId(rule);
  for(let x=11;x<20;x++) s.place(R+x,ID.WIRE,22); s.place(R+20,ID.LAMP,22); return {s,ifx}; };
const run=(s,n=3)=>{ for(let k=0;k<n;k++) s.step(); return s.life[R+20]>0; };
{ const r=L.defaultRule('IF'); r.a={src:'temp',op:'>',val:50}; const {s,ifx}=build(r);
  s.temp[ifx]=22; const a=run(s); s.temp[ifx]=80; const b=run(s); ok('IF temp>50: kalt aus='+!a+' heiß an='+b, !a&&b); }
{ const r=L.defaultRule('IF'); r.a={src:'volt',op:'>=',val:80}; r.out=50; const {s,ifx}=build(r);
  const on=run(s); ok('IF Spannung>=80 (Batterie 100) schaltet Lampe: '+on+', Ausgangsspannung '+s.volt[R+15], on && s.volt[R+15]===50); }
{ const r=L.defaultRule('IF'); r.a={src:'temp',op:'>',val:50}; r.join='and'; r.b={src:'touch',key:'WATR',op:'=',val:true}; const {s,ifx}=build(r);
  s.temp[ifx]=80; const a=run(s); s.place(R-w+10,ID.WATR,22); s.temp[ifx]=80; const b=run(s); ok('IF temp>50 AND berührt Wasser: ohne Wasser aus='+!a+' mit Wasser an='+b, !a&&b); }
{ const r=L.defaultRule('IF'); r.a={src:'temp',op:'>',val:500}; r.join='or'; r.b={src:'powered',op:'=',val:true}; const {s}=build(r);
  ok('IF temp>500 OR Eingang an: '+run(s), run(s)); }
// Selbsteinspeisung ignoriert: IF ohne Eingang mit Bedingung 'powered = true' darf sich nicht selbst halten
{ const r=L.defaultRule('IF'); r.a={src:'powered',op:'=',val:true}; const s=mk(); const ifx=R+10; s.place(ifx,ID['IF'],22); s.ctype[ifx]=s.ruleId(r); for(let x=11;x<20;x++) s.place(R+x,ID.WIRE,22); s.place(R+20,ID.LAMP,22);
  ok('keine Selbstspeisung (aus)', !run(s,10)); }
// NOT
{ const r=L.defaultRule('NOT'); const s=mk(); const ifx=R+10; s.place(ifx,ID.NOT,22); s.ctype[ifx]=s.ruleId(r); for(let x=11;x<20;x++) s.place(R+x,ID.WIRE,22); s.place(R+20,ID.LAMP,22);
  const a=run(s); s.place(R+8,ID.BTRY,22); s.place(R+9,ID.WIRE,22); const b=run(s,6); ok('NOT: ohne Eingang an='+a+' mit Eingang aus='+!b, a&&!b); }
// DLAY 5
{ const r=L.defaultRule('DLAY'); r.n=5; const s=mk(); const ifx=R+10; s.place(ifx,ID.DLAY,22); s.ctype[ifx]=s.ruleId(r); s.place(R+8,ID.BTRY,22); s.place(R+9,ID.WIRE,22); for(let x=11;x<20;x++) s.place(R+x,ID.WIRE,22); s.place(R+20,ID.LAMP,22);
  let first=-1; for(let k=0;k<20;k++){ s.step(); if(first<0&&s.life[R+20]>0) first=k; } ok('Delay 5: Lampe geht nach '+first+' Schritten an', first>=4&&first<=8); }
// TIMR
{ const r=L.defaultRule('TIMR'); r.n=10; const s=mk(); const ifx=R+10; s.place(ifx,ID.TIMR,22); s.ctype[ifx]=s.ruleId(r); for(let x=11;x<20;x++) s.place(R+x,ID.WIRE,22); s.place(R+20,ID.LAMP,22);
  let seq=''; for(let k=0;k<60;k++){ s.step(); seq+=s.pwr[R+15]>0?1:0; } ok('Timer 10: '+seq.slice(0,60), /1/.test(seq)&&/0/.test(seq.slice(20))); }
// Power-on-Werkzeug: schaltet an, heizt und zündet nichts
{ const s=mk(); for(let x=9;x<30;x++) s.place(R+x,ID.WIRE,22); s.place(R+30,ID.LAMP,22); s.place(R-w+15,ID.WOOD,22); s.place(R+w+15,ID.WATR,22);
  s.paint(15,20,0,'SPRK'); let ign=false; for(let k=0;k<6;k++){ s.step(); } 
  const lamp=s.life[R+30]>0||s.pwr[R+30]>0; let tmax=0; for(let x=9;x<30;x++) tmax=Math.max(tmax,s.temp[R+x]);
  ok('Power-on schaltet Lampe: '+lamp+' · Drahttemp max '+tmax.toFixed(2)+' · Holz '+(s.type[R-w+15]===ID.WOOD?'unverbrannt':'verändert')+' · Wasser '+(s.type[R+w+15]===ID.WATR?'unverändert':'verändert'), lamp&&tmax<22.5); }
// Spannung: höhere Quelle gewinnt
{ const s=mk(); s.place(R+2,ID.BTRY,22); for(let x=3;x<20;x++) s.place(R+x,ID.WIRE,22); const r=L.defaultRule('TIMR'); r.out=200; r.n=1000; s.place(R+20,ID.TIMR,22); s.ctype[R+20]=s.ruleId(r); s.thr[R+20]=0; s.step(); s.step();
  ok('höchste Spannung gewinnt: '+s.volt[R+10], s.volt[R+10]===200); }
console.log('Regeln in Tabelle:', JSON.stringify(L.describe(L.defaultRule('IF'))));
