// Vaste volgorde, namen en kleuren van de sportgroepen.
const ORDER=['strength','run','ride','swim','walk','soccer','winter','other'];
const GL={strength:'Strength',run:'Running',ride:'Cycling',swim:'Swimming',walk:'Walking/Hiking',soccer:'Football',winter:'Winter sports',other:'Other'};
const GC=Object.fromEntries(ORDER.map(g=>[g,'var(--'+g+')']));
// Koppel activiteitnamen uit de bestanden aan deze sportgroepen.
const GROUP={'Krachttraining':'strength','Strength Workout':'strength','Hardlopen':'run','Hardlopen op een loopband':'run','Fietsen':'ride','Wegwielrennen':'ride','Virtueel fietsen':'ride','Indoorcycling':'ride','Zwemmen':'swim','Baanzwemmen':'swim','Zwemmen in open water':'swim','Wandelen':'walk','Hiken':'walk','Voetbal':'soccer','Wintersport':'winter','Snowboarden in een resort':'winter','Langlaufen':'winter','Schaatsen':'winter','Cardio':'other'};
// Bepaal de sportgroep op basis van het activiteitstype en de routegegevens.
function groupOf(type,km,asc){
  let g=GROUP[type];
  if(!g){
    if(/zwem/i.test(type))g='swim';
    else if(/ski|snowboard|langlauf|schaats|winter/i.test(type))g='winter';
    else if(/hik|wandel/i.test(type))g='walk';
    else if(/kracht/i.test(type))g='strength';
    else g='other';
  }
  /* skidagen die als fietsen zijn opgeslagen: veel stijging per kilometer */
  if(g==='ride'&&km>0&&km<=40&&asc>=500&&asc/km>60)g='winter';
  return g;
}
// Zet Intervals.icu activiteitstypen om naar bestaande dashboardgroepen.
function intervalsType(type){
  const t=String(type||'').toLowerCase().replace(/[\s_-]/g,'');
  if(t.includes('run'))return 'Hardlopen';
  if(t.includes('ride')||t.includes('cycl'))return 'Fietsen';
  if(t.includes('swim'))return 'Zwemmen';
  if(t.includes('walk')||t.includes('hike'))return 'Wandelen';
  if(t.includes('strength')||t.includes('weight'))return 'Strength Workout';
  if(t.includes('soccer')||t.includes('football'))return 'Voetbal';
  if(t.includes('ski')||t.includes('snowboard')||t.includes('skate'))return 'Wintersport';
  return String(type||'Cardio');
}
// Zet Intervals.icu activiteiten om naar dezelfde rijen als de CSV-import.
function intervalsToRows(activities){
  if(!Array.isArray(activities))throw new Error('Intervals.icu returned an unexpected response.');
  const number=value=>value==null||value===''?null:(Number.isFinite(Number(value))?Number(value):null);
  const rows=activities.map(activity=>{
    if(!activity||typeof activity!=='object'||/meditation|incident detected/i.test(String(activity.type||activity.sub_type||'')))return null;
    const date=activity.start_date_local||activity.start_date;
    if(!date||isNaN(new Date(date)))return null;
    const type=intervalsType(activity.type||activity.sub_type);
    const distance=number(activity.distance);
    return [
      String(date).slice(0,16),groupOf(type,distance==null?null:distance/1000,number(activity.total_elevation_gain)||0),
      type,activity.name||activity.description||type,distance==null?null:distance/1000,
      number(activity.moving_time),number(activity.calories),number(activity.average_heartrate),
      number(activity.max_heartrate),null,number(activity.total_elevation_gain)
    ];
  }).filter(Boolean);
  if(!rows.length)throw new Error('Intervals.icu returned no activities with valid dates.');
  return rows;
}
// Houd de sporten bij die in de geladen gegevens voorkomen.
let PRESENT=ORDER.slice();
// Zet CSV-rijen om naar activiteiten en sorteer ze op datum.
const toRows=D=>D.map(r=>({d:new Date(r[0]),g:groupOf(r[2],r[4],r[10]),type:r[2],title:r[3],km:r[4],sec:r[5],kcal:r[6],hr:r[7],hrmax:r[8],te:r[9],asc:r[10]}))
  .sort((a,b)=>a.d-b.d);
// Alle activiteiten die uit de uploads zijn opgebouwd.
let rows=[];
// Korte verwijzing naar elementen en getalnotaties voor het dashboard.
const $=id=>document.getElementById(id);
const nf=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const nf1=new Intl.NumberFormat('en-US',{maximumFractionDigits:1});
const nf2=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});

// Vul getallen aan tot twee cijfers, bijvoorbeeld voor maand en dag.
const pad=n=>String(n).padStart(2,'0');
// Maak een datum geschikt voor een sleutel of CSV-waarde.
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
// Maak tekst veilig om in HTML weer te geven.
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// Toon datums en duur compact voor gebruik in labels en tooltips.
const fmtDate=d=>d.toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric'});
const fmtShort=d=>d.toLocaleDateString('en-US',{day:'numeric',month:'short'});
// Zet een duur om naar uren en minuten en een tempo naar min/km.
const fmtDur=s=>{let h=Math.floor(s/3600),m=Math.round((s%3600)/60);if(m===60){h++;m=0}return h+' h '+pad(m)+' m'};
const fmtPace=s=>{let m=Math.floor(s/60),c=Math.round(s%60);if(c===60){m++;c=0}return m+':'+pad(c)};
// Maak een korte maandnaam, eventueel met jaartal.
const monthLab=(d,withYear)=>d.toLocaleDateString('en-US',{month:'short'}).replace('.','')+(withYear?" '"+String(d.getFullYear()).slice(2):'');
// Rond een datum terug naar de maandag van die week.
function weekStart(d){const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());x.setDate(x.getDate()-((x.getDay()+6)%7));return x}
// Geef een nieuwe datum terug zonder de oorspronkelijke datum te wijzigen.
function addDays(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x}
// Aantal milliseconden in één week.
const MS_WEEK=7*864e5;
// Bereken de mediaan en het gemiddelde van een reeks getallen.
const median=a=>{const b=a.slice().sort((x,y)=>x-y),k=b.length>>1;return b.length%2?b[k]:(b[k-1]+b[k])/2};
const mean=a=>a.reduce((t,v)=>t+v,0)/a.length;

/* Kolomnamen en activiteitstypen die bij het inlezen worden herkend. */
// Koppel mogelijke CSV-kopteksten aan de interne veldnamen.
const COLS={
  type:['Activity Type','Activiteittype'],
  date:['Date','Activity Date','Datum'],
  title:['Title','Titel'],
  km:['Distance','Afstand'],
  kcal:['Calories','Calorieën'],
  time:['Time','Duration','Tijd'],
  hr:['Avg HR','Average Heart Rate','Gem. HS'],
  hrmax:['Max HR','Maximum Heart Rate','Max. HS'],
  te:['Aerobic Training Effect','Training effect aeroob'],
  asc:['Total Ascent','Elevation Gain','Totale stijging']
};
// Deze activiteitstypen worden niet in het dashboard opgenomen.
const SKIP=new Set(['Incident detected','Ongeval gedetecteerd','Meditation','Meditatie']);
// Lees CSV-velden, inclusief velden met komma's of aanhalingstekens.
function parseCSV(t){
  if(t.charCodeAt(0)===0xFEFF)t=t.slice(1);
  const out=[];let row=[],f='',q=false;
  for(let i=0;i<t.length;i++){
    const c=t[i];
    if(q){if(c==='"'){if(t[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;
    else if(c===','){row.push(f);f=''}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&t[i+1]==='\n')i++;row.push(f);f='';if(row.length>1||row[0]!=='')out.push(row);row=[]}
    else f+=c;
  }
  if(f!==''||row.length){row.push(f);if(row.length>1||row[0]!=='')out.push(row)}
  return out;
}
// Zet Garmin-activiteiten om naar de vaste interne rijindeling.
function csvToRows(text){
  const tb=parseCSV(text);
  if(tb.length<2)throw new Error('The file contains no activities.');
  const head=tb[0].map(h=>h.trim()),ix={};
  for(const k in COLS)ix[k]=head.findIndex(h=>COLS[k].includes(h));
  ['type','date','time'].forEach(k=>{if(ix[k]<0)throw new Error('This does not appear to be a Garmin activity export: required column "'+(COLS[k][0])+'" is missing.')});
  // Lees CSV-cellen en zet waarden en tijdsduur om naar getallen.
  const cell=(r,k)=>ix[k]>=0&&r[ix[k]]!==undefined?r[ix[k]].trim():'';
  const cnum=s=>{if(s===''||s==='--')return null;const v=parseFloat(s.replace(/[,']/g,''));return isFinite(v)?v:null};
  const cdur=s=>{if(s===''||s==='--')return null;const p=s.split(':').map(parseFloat);if(!p.length||p.length>3||p.some(x=>!isFinite(x)))return null;return p.length===3?p[0]*3600+p[1]*60+p[2]:p.length===2?p[0]*60+p[1]:null};
  const rd=(v,n)=>v==null?null:Math.round(v*n)/n;
  const out=[];
  for(let i=1;i<tb.length;i++){
    const r=tb[i],type=cell(r,'type'),ds=cell(r,'date').replace(' ','T');
    if(!type||SKIP.has(type)||isNaN(new Date(ds)))continue;
    const sec=cdur(cell(r,'time'));
    out.push([ds.slice(0,16),groupOf(type,null,null),type,cell(r,'title'),rd(cnum(cell(r,'km')),100),sec==null?null:Math.round(sec),rd(cnum(cell(r,'kcal')),1),rd(cnum(cell(r,'hr')),1),rd(cnum(cell(r,'hrmax')),1),rd(cnum(cell(r,'te')),10),rd(cnum(cell(r,'asc')),1)]);
  }
  if(out.length<3)throw new Error('Er zijn te weinig activiteiten in dit bestand om een dashboard te maken.');
  return out;
}

// Bewaar de herkomst en rijen van beide uploads.
let SRC={name:null,at:0},GARMIN=[],HEVY=[],HEVY_SETS=[],HSRC=null,MERGE={hevy:0,over:0,kept:0};

/* Hevy: groepeer de regels per set eerst tot één training. */
// Maandafkortingen die in Hevy-datums kunnen voorkomen.
const MON={jan:0,feb:1,mar:2,apr:3,may:4,mei:4,jun:5,jul:6,aug:7,sep:8,oct:9,okt:9,nov:10,dec:11};
// Herken Hevy-datums in de ondersteunde schrijfwijzen.
function hevyDate(s){
  s=String(s||'').trim();
  let m=s.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z.]*\s+(\d{4}),?\s+(\d{1,2}):(\d{2})/);
  if(m){const mo=MON[m[2].toLowerCase()];if(mo!==undefined)return new Date(+m[3],mo,+m[1],+m[4],+m[5])}
  m=s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/);
  if(m)return new Date(+m[1],+m[2]-1,+m[3],+m[4],+m[5]);
  return null;
}
// Zet een datum om naar de lokale datumtekst die intern wordt gebruikt.
const localStr=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
// Bundel Hevy-setregels per training en tel de sets.
function hevyToRows(text){
  const tb=parseCSV(text);
  if(tb.length<2)throw new Error('The file contains no workouts.');
  const head=tb[0].map(h=>h.trim()),ix={};
  ['title','start_time','end_time','exercise_title','weight_kg','set_type'].forEach(k=>ix[k]=head.indexOf(k));
  ['title','start_time','end_time','exercise_title','weight_kg'].forEach(k=>{if(ix[k]<0)throw new Error('This does not appear to be a Hevy export: required column "'+k+'" is missing.')});
  const map=new Map();
  const exerciseSets=[];
  for(let i=1;i<tb.length;i++){
    const r=tb[i],st=hevyDate(r[ix.start_time]);if(!st)continue;
    const key=(r[ix.title]||'')+'|'+r[ix.start_time];
    let w=map.get(key);
    if(!w){w={title:(r[ix.title]||'Strength Workout').trim(),s:st,e:hevyDate(r[ix.end_time]),sets:0};map.set(key,w)}
    if(ix.set_type<0||(r[ix.set_type]||'').trim()!=='warmup')w.sets++;
    const exercise=(r[ix.exercise_title]||'').trim(),weightText=(r[ix.weight_kg]||'').trim();
    if(exercise){
      const weight=weightText===''||weightText==='--'?null:parseFloat(weightText.replace(/[,']/g,''));
      exerciseSets.push({d:st,exercise,weight:Number.isFinite(weight)&&weight>=0?weight:null});
    }
  }
  const out=[...map.values()].map(w=>{
    const sec=w.e&&w.e>=w.s?Math.round((w.e-w.s)/1000):null;
    return [localStr(w.s),'strength','Strength Workout',w.title+' · '+w.sets+' sets',0,sec,null,null,null,null,null];
  }).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  if(!out.length)throw new Error('Er zijn geen trainingen met een herkenbare datum in dit bestand.');
  return {rows:out,sets:exerciseSets};
}
/* Hevy is leidend voor krachttraining; Garmin vult alleen ontbrekende datums aan. */

// Combineer beide bronnen en laat Hevy voorgaan op overlappende krachttrainingen.
function mergeSources(g,h){
  if(!h.length){MERGE={hevy:0,over:0,kept:0};return g}
  const days=new Set(h.map(r=>r[0].slice(0,10)));
  let over=0,kept=0;
  const gk=g.filter(r=>{
    if(r[2]!=='Strength Workout'&&r[2]!=='Krachttraining')return true;
    if(days.has(r[0].slice(0,10))){over++;return false}
    kept++;return true;
  });
  MERGE={hevy:h.length,over,kept};
  return gk.concat(h);
}
// Zoek de meest recente datum in een reeks CSV-rijen.
const lastOf=a=>a.reduce((m,r)=>r[0]>m?r[0]:m,'');