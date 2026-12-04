const dir=process.argv[2]; const { Sim, CELL } = require(dir+'/engine.js'); const { ID, ELEMENTS } = require(dir+'/elements.js');
const ok=(n,c)=>console.log((c?'OK  ':'FEHLER ')+n); const w=160,h=80;
const box=(s)=>{for(let x=0;x<w;x++){s.paint(x,h-1,0,'WALL');}for(let y=0;y<h;y++){s.paint(0,y,0,'WALL');s.paint(w-1,y,0,'WALL');}};
const cnt=(s,t)=>{let n=0;for(let i=0;i<s.type.length;i++) if(s.type[i]===t) n++;return n;};
const wall=(s,t,x0,x1,y0,y1)=>{for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) s.place(y*w+x,t,22);};
// 1) Teilbruch: Druck an der Mauerecke
{ const s=new Sim(w,h); box(s); wall(s,ID.BRCK,40,100,50,78); const n0=cnt(s,ID.BRCK);
  for(let k=0;k<30;k++){ s.blast(40,50,14); s.step(); }
  const n1=cnt(s,ID.BRCK); const bro=n0-n1; console.log('Ziegel',n0,'→',n1);
  ok('Teilbruch: Mauer bricht nicht komplett ('+Math.round(100*bro/n0)+' % gebrochen)', bro>0 && bro<n0*0.6); }
// 2) Rissfront: Kerbe bricht zuerst
{ const s=new Sim(w,h); box(s); wall(s,ID.GLAS,40,100,40,50); const ni=45*w+70; s.dmg[ni]=255;
  const S0=s.strength(ni); let firstNear=-1, firstFar=-1, bro=0; const near=(i)=>{const x=i%w,y=(i/w)|0; return Math.abs(x-70)<=3&&Math.abs(y-45)<=3;};
  for(let k=1;k<=40;k++){ for(let c=0;c<s.pres.length;c++) if(!s.block[c]) s.pres[c]=0; for(let y=36;y<=54;y++) for(let x=36;x<=104;x++) s.pres[s.cell(x,y)]=S0*0.75; s.step();
    let g=0, gn=0; for(let y=40;y<=50;y++) for(let x=40;x<=100;x++){ const t=s.type[y*w+x]; if(t!==ID.GLAS){ g++; if(near(y*w+x)) gn++; } }
    if(firstNear<0 && gn>=4) firstNear=k; if(firstFar<0 && g-gn>=4) firstFar=k; bro=g; }
  console.log('S0',S0.toFixed(1),'nahe Kerbe 4 Pixel bei Schritt',firstNear,'ferne bei',firstFar,'gebrochen',bro);
  ok('Kerbe: Bruch beginnt an der Kerbe', firstNear>0 && (firstFar<0 || firstNear<firstFar)); }
// 3) Materialklassen bei gleicher Überlast
{ const res={}; for(const [k,id] of [['GLAS',ID.GLAS],['WOOD',ID.WOOD],['STEL',ID.STEL]]){ const s=new Sim(w,h); box(s); wall(s,id,40,80,40,60); const i0=50*w+60; const S0=s.strength(i0); let br=0; const n0=cnt(s,id);
    for(let k2=0;k2<4;k2++){ for(let y=36;y<=64;y++) for(let x=36;x<=84;x++) s.pres[s.cell(x,y)]=S0*0.9; s.step(); }
    res[k]={bro:n0-cnt(s,id), temp:s.temp[i0]}; }
  console.log(JSON.stringify(res)); ok('Glas bricht stärker als Holz, Stahl am wenigsten und erwärmt sich', res.GLAS.bro>res.WOOD.bro && res.WOOD.bro>=res.STEL.bro && res.STEL.temp>22.5); }
// 4) Statik
{ const s=new Sim(w,h); box(s); wall(s,ID.WALL,15,19,20,70); wall(s,ID.BRCK,20,60,30,32); for(let y=30;y<=32;y++) s.dmg[y*w+30]=255; for(let k=0;k<60;k++) s.step();
  const left=cnt(s,ID.BRCK); let rightBrck=0; for(let y=20;y<=34;y++) for(let x=32;x<=60;x++) if(s.type[y*w+x]===ID.BRCK) rightBrck++;
  console.log('Balken: Ziegel gesamt',left,'rechts des Bruchs noch oben',rightBrck); ok('abgebrochener Balkenteil stürzt ab, verankerter bleibt', rightBrck===0 && left>=9*3-3); }
{ const s=new Sim(w,h); box(s); wall(s,ID.BRCK,20,60,30,32); wall(s,ID.BRCK,20,22,33,78); wall(s,ID.BRCK,58,60,33,78); for(let y=30;y<=32;y++) s.dmg[y*w+40]=255; for(let k=0;k<60;k++) s.step();
  let beam=0; for(let y=30;y<=32;y++) for(let x=20;x<=60;x++) if(s.type[y*w+x]===ID.BRCK) beam++; console.log('Brücke: Balkenpixel',beam,'von',41*3);
  ok('Brücke mit Pfeilern bleibt stehen (Rest tragend)', beam>=41*3-12); }
// 5) Energie: Bruch dämpft Druck
{ const s=new Sim(w,h); box(s); wall(s,ID.BRCK,40,100,40,70); const i=50*w+60, c=s.cell(60,50); s.pres[c]=10; const before=s.pres[c]; s.dmg[i]=255; s.step(); console.log('Druck',before,'→',s.pres[c].toFixed(2)); ok('Bruch entzieht dem Druckpuls Energie', s.pres[c]<before-0.02); }
// 6) Festigkeitsverhaeltnis: alle sichtbaren Feststoffe, Varianten und Explosivstoffe gegen die zentrale Tabelle pruefen
{ const s=new Sim(w,h), failures=[]; let checked=0;
  for(let id=1;id<ELEMENTS.length;id++){ const e=ELEMENTS[id]; if(e.hidden || (e.state!=='solid' && !e.breaks)) continue;
    const sid=ID[e.sub || e.key], backing=ELEMENTS[sid], source=e.breaks ? e : backing;
    const sourceSid=ID[source.sub || source.key], material=ELEMENTS[sourceSid];
    const base=source.breaks ? source.breaks.p*(material.explosive ? 1 : 2.5) : 12+(material.rho?.[0] ?? 1000)/500;
    const expected=base*(material.explosive ? 1 : 2), i=id; s.place(i,id,e.temp ?? 22);
    const actual=s.strength(i); if(Math.abs(actual-expected)>0.002) failures.push(e.key+':'+actual+' != '+expected); checked++;
  }
  console.log('Festigkeiten geprueft',checked,'Fehler',failures.slice(0,5));
  ok('Festigkeit: Nicht-Explosive x2, Explosiv-Zuendung unveraendert', checked>0 && failures.length===0);
}
