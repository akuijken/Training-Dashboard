// Tekst voor grafieken waarvoor nog te weinig trainingen beschikbaar zijn.
const EMPTY='<div class="empty">Too few workouts in this period to display this chart.</div>';

/* Periodefilters en hulpfuncties voor selecties en tellingen. */
// Bepaal de zichtbare weken en de grenzen van de gekozen periode.
function layout(period=state.period){
  const last=weekStart(rows[rows.length-1].d),first=weekStart(rows[0].d);
  const span=Math.round((last-first)/MS_WEEK)+1;
  const want=period==='all'?span:+period;
  const n=Math.min(want,span);
  const weeks=[];for(let i=n-1;i>=0;i--)weeks.push(addDays(last,-7*i));
  return {last,n,weeks,start:weeks[0],end:addDays(last,7),capped:want>span,first};
}
// Kies activiteiten binnen een datumreeks.
function pick(a,b){return rows.filter(r=>r.d>=a&&r.d<b)}
// Tel aantallen, afstand, tijd en calorieën bij elkaar op.
function sum(list){return list.reduce((t,r)=>({c:t.c+1,km:t.km+(r.km||0),sec:t.sec+(r.sec||0),kcal:t.kcal+(r.kcal||0)}),{c:0,km:0,sec:0,kcal:0})}
// Geef sporten terug die voorkomen in de volumelegenda.
function sportGroups(){return PRESENT}
function visibleSportGroups(){
  const groups=sportGroups();
  if(groups.length<2)return groups;
  const visible=groups.filter(g=>!state.hide[g]);
  if(visible.length)return visible;
  state.hide[groups[0]]=false;save();
  return [groups[0]];
}

/* Tooltip bij grafiekpunten. */
const tip=$('tip');
// Toon de tooltip naast de aanwijzer en houd hem binnen beeld.
function showTip(e){
  const el=e.target.closest&&e.target.closest('[data-tip]');
  if(!el){tip.style.display='none';return}
  tip.innerHTML=el.dataset.tip;tip.style.display='block';
  const w=tip.offsetWidth,h=tip.offsetHeight;
  let x=e.clientX+14,y=e.clientY+14;
  if(x+w>innerWidth-8)x=e.clientX-w-14;
  if(y+h>innerHeight-8)y=e.clientY-h-14;
  tip.style.left=Math.max(8,x)+'px';tip.style.top=Math.max(8,y)+'px';
}
document.addEventListener('pointermove',showTip);
document.addEventListener('pointerdown',showTip);
document.addEventListener('pointerleave',()=>{tip.style.display='none'});

/* Kerncijfers voor de periode en zichtbare sporten. */
// Bereken de cijfers en vergelijking met de vorige periode.
function drawKpis(){
  const L=layout(),groups=visibleSportGroups();
  const selected=(start,end)=>pick(start,end).filter(r=>groups.includes(r.g));
  const cur=sum(selected(L.start,L.end));
  const prevStart=addDays(L.start,-7*L.n);
  const prev=state.period!=='all'&&!L.capped&&prevStart>=L.first?sum(selected(prevStart,L.start)):null;
  const pn=$('periodNote');pn.hidden=!L.capped;
  if(L.capped)pn.textContent='Your data starts on '+fmtDate(rows[0].d)+', so this period shows everything since then.';
  const defs=[
    {lab:'Activities',v:nf.format(cur.c),u:'',k:'c'},
    {lab:'Distance',v:nf.format(cur.km),u:'km',k:'km'},
    {lab:'Training time',v:fmtDur(cur.sec),u:'',k:'sec'},
    {lab:'Calories',v:nf.format(cur.kcal),u:'kcal',k:'kcal'}
  ];
  $('kpis').innerHTML=defs.map(d=>{
    let dl;
    if(prev){
      if(prev[d.k]>0){
        const p=(cur[d.k]-prev[d.k])/prev[d.k]*100;
        dl=(Math.abs(p)<0.5?'▬ unchanged':(p>0?'▲ ':'▼ ')+nf.format(Math.abs(p))+'%')+' vs. previous period';
      }else dl='No data in previous period';
    }else dl=state.period==='all'||L.capped?'Across all activities':'No complete previous period';
    return `<div class="card kpi"><div class="lab">${d.lab}</div><div class="val">${d.v}${d.u?`<small>${d.u}</small>`:''}</div><div class="dl">${dl}</div></div>`;
  }).join('');
}

/* Hulpfuncties voor assen, schaalverdeling en maandlabels. */
// Rond de hoogste aswaarde af op een goed leesbaar interval.
function niceMax(v){
  if(v<=0)return {step:1,max:1};
  const e=Math.pow(10,Math.floor(Math.log10(v/4))),f=v/4/e;
  const s=(f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*e;
  return {step:s,max:Math.ceil(v/s)*s};
}
// Kies een asinterval dat bij het gewenste aantal labels past.
function pickStep(range,steps,maxTicks){for(const s of steps)if(range/s<=maxTicks)return s;return steps[steps.length-1]}
// Teken een staaf met afgeronde bovenhoeken.
function topRound(x,y,w,h,r){
  r=Math.min(r,w/2,h);
  return `M${x},${y+h}V${y+r}Q${x},${y} ${x+r},${y}H${x+w-r}Q${x+w},${y} ${x+w},${y+r}V${y+h}Z`;
}
// Voeg maandnamen toe waar voldoende ruimte op de as is.
function monthTicks(L,x,H){
  let s='',prevM=-1,lastLab=-99;
  L.weeks.forEach((d,w)=>{
    const mo=d.getMonth();
    if(mo!==prevM){prevM=mo;const cx=x(d);
      if(cx-lastLab>38){lastLab=cx;s+=`<text x="${cx}" y="${H-6}">${monthLab(d,mo===0||w===0)}</text>`}}
  });
  return s;
}

/* Week- en dagvolume, inclusief filters en gemiddelden. */
// Maak de waarden voor de gekozen week- of dagindeling.
function weekly(){
  const L=layout(),dayView=state.gran==='d';
  let starts;
  if(!dayView)starts=L.weeks;
  else{
    const lr=rows[rows.length-1].d,endDay=addDays(new Date(lr.getFullYear(),lr.getMonth(),lr.getDate()),1);
    starts=[];for(let x=new Date(L.start);x<endDay&&x<L.end;x=addDays(x,1))starts.push(x);
  }
  const map={};
  starts.forEach(w=>{const o={items:[]};ORDER.forEach(g=>{o[g]=0;o['c_'+g]=0});map[ymd(w)]=o});
  pick(L.start,L.end).forEach(r=>{
    const k=ymd(dayView?r.d:weekStart(r.d));if(!map[k])return;
    // Reken tijd om naar uren en zwemafstand van meters naar kilometers.
    map[k][r.g]+=state.metric==='h'?(r.sec||0)/3600:(r.km||0)/(r.g==='swim'?1000:1);
    map[k]['c_'+r.g]++;
    if(dayView)map[k].items.push([r.g,r.title||r.type]);
  });
  return {L,data:starts.map(w=>({w,...map[ymd(w)]}))};
}
// Geef de meeteenheid terug; formatteer waarden en aantallen voor de grafiek.
const unitLbl=()=>state.metric==='h'?'hours':'km';
// Toon een volume met de gekozen eenheid.
const fmtV=v=>state.metric==='h'?nf1.format(v)+' h':nf1.format(v)+' km';
// Haal het aantal activiteiten per sportgroep op.
const cnt=(d,g)=>d['c_'+g];
/* Gemiddelde van de vier voorgaande volledige weken; lege weken tellen als nul. */
// Bereken weektotalen en voortschrijdende gemiddelden per zichtbare sport.
function bucketSeries(groups){
  const unit=7,win=4;
  const bk=weekStart;
  const f0=bk(rows[0].d),l0=bk(rows[rows.length-1].d);
  const n=Math.round((l0-f0)/(unit*864e5))+1,h=new Array(n).fill(0),k=new Array(n).fill(0);
  rows.forEach(r=>{if(!groups.includes(r.g))return;const i=Math.round((bk(r.d)-f0)/(unit*864e5));if(i>=0&&i<n){h[i]+=(r.sec||0)/3600;k[i]+=(r.km||0)/(r.g==='swim'?1000:1)}});
  const avg=a=>a.map((_,i)=>i>=win?a.slice(i-win,i).reduce((s,v)=>s+v,0)/win:null);
  return {first:f0,unit,win,ah:avg(h),ak:avg(k)};
}
// Kies een leesbaar interval voor de rechteras.
const niceStep=v=>{if(!(v>0))return 1;const e=Math.pow(10,Math.floor(Math.log10(v))),f=v/e;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*e};
// Toon de sportlegenda als knoppen wanneer meerdere sporten zichtbaar zijn.
function drawLegend(groups){
  const box=$('weeklyLegend');
  if(groups.length<2){box.innerHTML=groups.map(g=>`<span><i style="background:${GC[g]}"></i>${GL[g]}</span>`).join('');return}
  box.innerHTML=groups.map(g=>`<button type="button" class="chip" data-g="${g}" aria-pressed="${!state.hide[g]}" title="Klik om ${GL[g]} ${state.hide[g]?'weer te tonen':'uit de grafiek te halen'}"><i style="background:${GC[g]}"></i>${GL[g]}</button>`).join('');
}
$('weeklyLegend').addEventListener('click',e=>{
  const b=e.target.closest('button[data-g]');if(!b)return;
  const g=b.dataset.g,groups=sportGroups();
  if(!state.hide[g]&&visibleSportGroups().length<=1)return; /* minstens één sport zichtbaar */
  state.hide[g]=!state.hide[g];save();drawKpis();drawWeekly();
});
// Teken staven, gemiddelden, assen en uitleg voor het volumeoverzicht.
function drawWeekly(){
  const {L,data}=weekly(),box=$('weeklyChart');
  const dayView=state.gran==='d',unit=dayView?1:7,per=dayView?'day':'week',win='4 weeks';
  const all=sportGroups();
  const groups=visibleSportGroups();
  drawLegend(all);
  $('weeklyNote').textContent=(state.metric==='h'?'Training time':'Distance')+' per '+per+(dayView?'.':'; weeks start on Monday.')+(all.length>1?' Click a sport in the legend to hide it from the chart, averages, and key figures.':'');
  const totals=data.map(d=>groups.reduce((t,g)=>t+d[g],0));
  const WS=bucketSeries(groups),idxOf=d=>Math.round((weekStart(d.w)-WS.first)/(7*864e5));
  const avgH=data.map(d=>WS.ah[idxOf(d)]??null),avgK=data.map(d=>WS.ak[idxOf(d)]??null);
  const sameAvg=state.metric==='h'?avgH:avgK,otherAvg=state.metric==='h'?avgK:avgH;
  const fmtK=v=>v==null?'-':nf1.format(v)+' km';
  const al=$('avgLegend');
  al.innerHTML='<span><svg width="24" height="8" aria-hidden="true"><line x1="0" x2="24" y1="4" y2="4" stroke="var(--ink)" stroke-width="1.5"/></svg>Average hours per week</span><span><svg width="24" height="8" aria-hidden="true"><line x1="0" x2="24" y1="4" y2="4" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="7 3"/></svg>Average kilometers per week</span><span>Rolling average for the previous '+win+', with all visible sports combined. The alternate measure is shown on the right axis ('+(state.metric==='h'?'km':'hours')+').</span>';
  const W=Math.max(300,box.clientWidth),H=278,m={l:40,r:42,t:18,b:42};
  const iw=W-m.l-m.r,ih=H-m.t-m.b,n=data.length,bw=iw/n;
  const ny=niceMax(Math.max(...totals,...sameAvg.filter(v=>v!=null),0.1)*1.05),y=v=>m.t+ih-v/ny.max*ih;
  const divs=Math.max(1,Math.round(ny.max/ny.step)),oMax=Math.max(0,...otherAvg.filter(v=>v!=null));
  const stepR=niceStep(oMax*1.05/divs),maxR=stepR*divs,yR=v=>m.t+ih-v/maxR*ih;
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Volume per ${per}, stacked by sport">`;
  for(let v=0;v<=ny.max+1e-9;v+=ny.step){
    s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${v===0?'var(--axis)':'var(--grid)'}" stroke-width="1"/>`;
    s+=`<text x="${m.l-6}" y="${y(v)+4}" text-anchor="end">${(ny.step<1?nf2:nf1).format(v)}</text>`;
  }
  s+=`<text x="${m.l-6}" y="${m.t-9}" text-anchor="end" style="font-size:10px">${unitLbl()}</text>`;
  for(let q=0;q<=divs;q++)s+=`<text x="${W-m.r+6}" y="${y(q*ny.step)+4}">${(stepR<1?nf2:nf1).format(q*stepR)}</text>`;
  s+=`<text x="${W-m.r+6}" y="${m.t-9}" style="font-size:10px">${state.metric==='h'?'km':'hours'}</text>`;
  const ws0=data[0].w,u0=Date.UTC(ws0.getFullYear(),ws0.getMonth(),ws0.getDate()),cuts=[0];
  for(let Y=ws0.getFullYear()+1;Y<=data[n-1].w.getFullYear()+1;Y++){const k=(Date.UTC(Y,0,1)-u0)/864e5/unit;if(k>0&&k<n)cuts.push(k)}
  cuts.push(n);
  cuts.slice(1,-1).forEach(k=>{const xx=m.l+k*bw;s+=`<line x1="${xx}" x2="${xx}" y1="${m.t}" y2="${m.t+ih+8}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 4" opacity=".4"/>`});
  for(let j=0;j<cuts.length-1;j++){
    const xa=m.l+cuts[j]*bw,xb=m.l+cuts[j+1]*bw;
    if(xb-xa<34)continue;
    const mid=new Date(ws0.getFullYear(),ws0.getMonth(),ws0.getDate()+Math.round((cuts[j]+cuts[j+1])/2*unit));
    s+=`<text x="${(xa+xb)/2}" y="${H-6}" text-anchor="middle" style="fill:var(--ink2);font-weight:600;font-size:12px">${mid.getFullYear()}</text>`;
  }
  const gap=n>400?0.3:n>120?0.6:n>60?1.5:n>30?3:6;
  const barW=Math.max(0.8,bw-gap);
  let lastLab=-99,prevM=-1;
  data.forEach((d,i)=>{
    const x=m.l+i*bw+(bw-barW)/2;let acc=0;
    const parts=groups.filter(g=>d[g]>0);
    parts.forEach((g,j)=>{
      const v=d[g],y0=y(acc+v),h=y(acc)-y0;acc+=v;
      const isTop=j===parts.length-1,sp=j>0?1:0,hh=Math.max(0.5,h-sp);
      s+=isTop?`<path d="${topRound(x,y0,barW,hh,Math.min(3,barW/2))}" fill="${GC[g]}"/>`:`<rect x="${x}" y="${y0}" width="${barW}" height="${hh}" fill="${GC[g]}"/>`;
    });
    const c=groups.reduce((t,g)=>t+cnt(d,g),0);
    const head=dayView?d.w.toLocaleDateString('en-US',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'Week of '+fmtShort(d.w);
    let tipHtml=`<b>${head}</b><br>`+(c?groups.filter(g=>d[g]>0).map(g=>`${GL[g]}: ${fmtV(d[g])}`).join('<br>')+`<br>Total: ${fmtV(totals[i])}<br>${c} ${c===1?'activity':'activities'}`:'No training');
    if(dayView&&c){const its=d.items.filter(q=>groups.includes(q[0]));tipHtml+='<br>'+its.slice(0,3).map(q=>esc(q[1])).join('<br>')+(its.length>3?`<br>+${its.length-3} more`:'')}
    tipHtml+=`<br>Average for previous ${win}: ${avgH[i]==null?'-':nf1.format(avgH[i])+' hours'} and ${fmtK(avgK[i])} per week`;
    s+=`<rect x="${m.l+i*bw}" y="${m.t}" width="${bw}" height="${ih}" fill="transparent" data-tip="${esc(tipHtml)}"/>`;
    if(dayView&&n<=42){
      if(d.w.getDay()===1){const cx=m.l+i*bw;if(cx-lastLab>38){lastLab=cx;s+=`<text x="${cx}" y="${m.t+ih+16}">${fmtShort(d.w)}</text>`}}
    }else{
      const mo=d.w.getMonth();
      if(mo!==prevM){
        prevM=mo;const cx=m.l+i*bw;
        if(cx-lastLab>38){lastLab=cx;s+=`<text x="${cx}" y="${m.t+ih+16}">${monthLab(d.w,false)}</text>`}
      }
    }
  });
  const lineOf=(vals,sc,dash,mark)=>{
    // Teken gemiddelden met verschillende lijnen voor beide meeteenheden.
    if(!state.showAverages)return '';
    const pts=vals.map((v,i)=>v==null?null:[m.l+(i+0.5)*bw,sc(v)]).filter(Boolean);
    if(pts.length<2)return '';
    const p=pts.map(q=>q[0].toFixed(1)+','+q[1].toFixed(1)).join(' '),e=pts[pts.length-1];
    let o=`<polyline points="${p}" fill="none" stroke="var(--surface)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" opacity=".85" pointer-events="none"/>`;
    o+=`<polyline points="${p}" fill="none" stroke="var(--ink)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="${dash?'butt':'round'}"${dash?` stroke-dasharray="${dash}"`:''} pointer-events="none"/>`;
    o+=mark==='c'?`<circle cx="${e[0]}" cy="${e[1]}" r="3.5" fill="var(--ink)" stroke="var(--surface)" stroke-width="1.5" pointer-events="none"/>`:`<rect x="${e[0]-3}" y="${e[1]-3}" width="6" height="6" fill="var(--ink)" stroke="var(--surface)" stroke-width="1.5" pointer-events="none"/>`;
    return o;
  };
  const hSc=state.metric==='h'?y:yR,kSc=state.metric==='h'?yR:y;
  s+=lineOf(avgH,hSc,'','c')+lineOf(avgK,kSc,'7 3','s');
  box.innerHTML=s+'</svg>';
}

/* Gedeelde gegevens en opties voor hardlopen en fietsen. */
// Herkende buitentypes die meetellen voor de fietssnelheid.
const OUTDOOR=new Set(['Fietsen','Wegwielrennen','Cycling','Road Cycling','Virtual Ride']);
let runAll=[],rideAll=[],strengthAll=[];
// Selecteer bruikbare loop-, fiets- en krachttrainingen voor de grafieken.
function derive(){
runAll=rows.filter(r=>r.g==='run'&&r.km>=3&&r.sec>0).map(r=>({...r,v:r.sec/r.km})).filter(p=>p.v>=200&&p.v<=510);
rideAll=rows.filter(r=>OUTDOOR.has(r.type)&&r.km>=15&&r.sec>0).map(r=>({...r,v:r.km/(r.sec/3600)})).filter(p=>p.v>=12&&p.v<=50);
const byDayExercise=new Map();
HEVY_SETS.forEach(set=>{
  if(!set.exercise||!Number.isFinite(set.weight))return;
  const d=new Date(set.d.getFullYear(),set.d.getMonth(),set.d.getDate()),key=ymd(d)+'|'+set.exercise,prev=byDayExercise.get(key);
  if(!prev||set.weight>prev.v)byDayExercise.set(key,{d,exercise:set.exercise,v:set.weight});
});
strengthAll=[...byDayExercise.values()].sort((a,b)=>a.d-b.d||a.exercise.localeCompare(b.exercise));
}
// Instellingen voor de tempo- en snelheidslijnen en hun tooltips.
const runO={agg:l=>{const k=l.reduce((t,p)=>t+p.km,0);return k>0?l.reduce((t,p)=>t+p.sec,0)/k:null},fmt:fmtPace,invert:true,step:r=>r>240?60:30,xsteps:[15,30,60],xlabel:'pace (min/km), faster →',invertX:true,half:20,unit:'min/km',
  tip:p=>`<b>${fmtDate(p.d)}</b><br>${esc(p.title)}<br>${nf1.format(p.km)} km · ${fmtPace(p.v)} /km`+(p.hr?`<br>Average heart rate ${p.hr}`:'')};
const rideO={agg:l=>{const h=l.reduce((t,p)=>t+p.sec,0)/3600;return h>0?l.reduce((t,p)=>t+p.km,0)/h:null},fmt:v=>nf1.format(v),invert:false,step:r=>r>12?4:r>6?2:1,xsteps:[1,2,4,5],xlabel:'speed (km/h), faster →',invertX:false,half:1.5,unit:'km/h',
  tip:p=>`<b>${fmtDate(p.d)}</b><br>${esc(p.title)}<br>${nf1.format(p.km)} km · ${nf1.format(p.v)} km/h`+(p.asc?` · ${nf.format(p.asc)} m ascent`:'')+(p.hr?`<br>Average heart rate ${p.hr}`:'')};
const strengthO={agg:l=>l.length?mean(l.map(p=>p.v)):null,fmt:v=>nf1.format(v),invert:false,step:r=>niceStep(r/4),color:'var(--strength)',axisUnit:'kg',ariaLabel:'Maximum lifted weight per day with rolling average',minPts:1,
  tip:p=>`<b>${fmtDate(p.d)}</b><br>${esc(p.exercise)}<br>Maximum weight ${nf1.format(p.v)} kg`};
// Standaardgrenzen die de gebruiker via de invoervelden kan aanpassen.
let runThresholdSeconds=390,rideThresholdKmh=28,strengthMinKg=0;
// Controleer de invoer voor de looptempo-drempel.
function updateRunThreshold(){
  const input=$('runPaceThreshold'),match=input.value.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  const error=$('runThresholdError');
  if(!match){runThresholdSeconds=null;input.setAttribute('aria-invalid','true');error.hidden=false;drawCharts();return}
  runThresholdSeconds=Number(match[1])*60+Number(match[2]);input.removeAttribute('aria-invalid');error.hidden=true;drawCharts();
}
// Controleer de invoer voor de fietssnelheidsdrempel.
function updateRideThreshold(){
  const input=$('rideSpeedThreshold'),error=$('rideThresholdError');
  if(!input.validity.valid||!Number.isFinite(input.valueAsNumber)){rideThresholdKmh=null;input.setAttribute('aria-invalid','true');error.hidden=false;drawCharts();return}
  rideThresholdKmh=input.valueAsNumber;input.removeAttribute('aria-invalid');error.hidden=true;drawCharts();
}
// Controleer de minimale gewichtsinvoer voor de krachtgrafiek.
function updateStrengthThreshold(){
  const input=$('strengthMinKg'),error=$('strengthMinError');
  if(!input.validity.valid||!Number.isFinite(input.valueAsNumber)){strengthMinKg=null;input.setAttribute('aria-invalid','true');error.hidden=false;drawCharts();return}
  strengthMinKg=input.valueAsNumber;input.removeAttribute('aria-invalid');error.hidden=true;drawCharts();
}

/* Tijdas met maandnamen, jaartallen en markeringen bij jaarwisselingen. */
// Teken de tijdas die door de loop- en fietsgrafieken wordt gedeeld.
function timeAxis(start,end,xAt,m,ih,H){
  let s='';
  const cuts=[start];
  for(let Y=start.getFullYear()+1;Y<=end.getFullYear();Y++){const j=new Date(Y,0,1);if(j>start&&j<end)cuts.push(j)}
  cuts.push(end);
  cuts.slice(1,-1).forEach(j=>{const xx=xAt(j);s+=`<line x1="${xx}" x2="${xx}" y1="${m.t}" y2="${m.t+ih+8}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 4" opacity=".4"/>`});
  for(let j=0;j<cuts.length-1;j++){
    const xa=xAt(cuts[j]),xb=xAt(cuts[j+1]);
    if(xb-xa<34)continue;
    const mid=new Date((+cuts[j]+ +cuts[j+1])/2);
    s+=`<text x="${(xa+xb)/2}" y="${H-6}" text-anchor="middle" style="fill:var(--ink2);font-weight:600;font-size:12px">${mid.getFullYear()}</text>`;
  }
  let last=-99;
  for(let d=new Date(start.getFullYear(),start.getMonth(),1);d<end;d=new Date(d.getFullYear(),d.getMonth()+1,1)){
    const cx=xAt(d<start?start:d);
    if(cx-last>38){last=cx;s+=`<text x="${cx}" y="${m.t+ih+16}">${monthLab(d,false)}</text>`}
  }
  return s;
}
// Teken trainingen en een voortschrijdend gemiddelde in de tijd.
function trend(boxId,all,o){
  const L=layout(state.trendPeriod),box=$(boxId);
  const pts=all.filter(p=>p.d>=L.start&&p.d<L.end);
  if(pts.length<(o.minPts||3)){box.innerHTML=EMPTY;return}
  /* Bereken per dag het gewogen gemiddelde over de gekozen terugkijkperiode. */
  const win=state.trendWin==='91'?91:28,DAY=864e5;
  const wl=win===91?'3 months':'4 weeks';
  const lr=rows[rows.length-1].d,lastDay=new Date(lr.getFullYear(),lr.getMonth(),lr.getDate());
  const endDay=addDays(lastDay,1)<L.end?addDays(lastDay,1):L.end;
  const segs=[];let cur=[];
  for(let day=new Date(L.start);day<endDay;day=addDays(day,1)){
    const a=addDays(day,-(win-1)),b=addDays(day,1);
    const inw=all.filter(p=>p.d>=a&&p.d<b),v=inw.length?o.agg(inw):null;
    if(v==null){if(cur.length)segs.push(cur);cur=[];continue}
    cur.push([+day+DAY/2,v]);
  }
  if(cur.length)segs.push(cur);
  const W=Math.max(280,box.clientWidth),H=250,m={l:40,r:8,t:10,b:42};
  const iw=W-m.l-m.r,ih=H-m.t-m.b;
  const vs=pts.map(p=>p.v).concat(segs.flat().map(q=>q[1])),lo=Math.min(...vs),hi=Math.max(...vs),step=o.step(hi-lo);
  const pad=(hi-lo)*0.05||step;
  const y0=Math.floor((lo-pad)/step)*step,y1=Math.ceil((hi+pad)/step)*step;
  const x=d=>m.l+(d-L.start)/(L.end-L.start)*iw;
  const y=v=>o.invert?m.t+(v-y0)/(y1-y0)*ih:m.t+ih-(v-y0)/(y1-y0)*ih;
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.ariaLabel||`Trend per workout with rolling ${wl} average`}">`;
  for(let v=y0;v<=y1+1e-9;v+=step){
    s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/>`;
    s+=`<text x="${m.l-6}" y="${y(v)+4}" text-anchor="end">${o.fmt(v)}</text>`;
  }
  if(o.axisUnit)s+=`<text x="${m.l+4}" y="${m.t+10}" style="fill:var(--ink2);font-size:10px">${o.axisUnit}</text>`;
  s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${m.t+ih}" y2="${m.t+ih}" stroke="var(--axis)"/>`;
  s+=timeAxis(L.start,L.end,x,m,ih,H);
  const col=o.color||(o===runO?'var(--run)':'var(--ride)');
  pts.forEach(p=>{s+=`<circle cx="${x(p.d).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4" fill="${col}" stroke="var(--surface)" stroke-width="2" pointer-events="none"/>`});
  /* Teken de trendlijn boven op de trainingspunten. */
  segs.forEach(sg=>{
    if(sg.length===1){s+=`<circle cx="${x(sg[0][0]).toFixed(1)}" cy="${y(sg[0][1]).toFixed(1)}" r="3" fill="var(--ink)" stroke="var(--surface)" stroke-width="2" pointer-events="none"/>`;return}
    const p=sg.map(q=>x(q[0]).toFixed(1)+','+y(q[1]).toFixed(1)).join(' ');
    s+=`<polyline points="${p}" fill="none" stroke="var(--surface)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round" opacity=".85" pointer-events="none"/>`;
    s+=`<polyline points="${p}" fill="none" stroke="var(--ink)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>`;
  });
  pts.forEach(p=>{s+=`<circle cx="${x(p.d).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="11" fill="transparent" data-tip="${esc(o.tip(p))}"/>`});
  box.innerHTML=s+'</svg>';
}

// Teken hartslag tegenover tempo of snelheid voor de gekozen periode.
function scatter(boxId,all,o){
  const L=layout(state.trendPeriod),box=$(boxId);
  const pts=all.filter(p=>p.d>=L.start&&p.d<L.end&&p.hr>0);
  if(pts.length<3){box.innerHTML=EMPTY;return}
  // Verdeel de zichtbare punten chronologisch in het oudste, middelste en nieuwste derde.
  const chronological=pts.slice().sort((a,b)=>a.d-b.d);
  const third=Math.floor(chronological.length/3);
  const oldest=chronological.slice(0,third);
  const newest=chronological.slice(chronological.length-third);
  const regression=list=>{
    if(!list.length)return null;
    if(list.length===1)return {x0:list[0].v,x1:list[0].v,y0:list[0].hr,y1:list[0].hr};
    const n=list.length,mx=mean(list.map(p=>p.v)),my=mean(list.map(p=>p.hr));
    let den=0,num=0;
    list.forEach(p=>{den+=(p.v-mx)*(p.v-mx);num+=(p.v-mx)*(p.hr-my)});
    const slope=den?num/den:0,intercept=my-slope*mx;
    const xs=list.map(p=>p.v),x0=Math.min(...xs),x1=Math.max(...xs);
    return {x0,x1,y0:intercept+slope*x0,y1:intercept+slope*x1};
  };
  const oldestLine=oldest.length?regression(oldest):null;
  const newestLine=newest.length?regression(newest):null;
  const W=Math.max(280,box.clientWidth),H=240,m={l:40,r:10,t:8,b:36};
  const iw=W-m.l-m.r,ih=H-m.t-m.b;
  const xs=pts.map(p=>p.v),xr=Math.max(...xs)-Math.min(...xs),xstep=pickStep(xr,o.xsteps,6);
  const xlo=Math.floor(Math.min(...xs)/xstep)*xstep,xhi=Math.ceil(Math.max(...xs)/xstep)*xstep;
  const hs=pts.map(p=>p.hr);
  [oldestLine,newestLine].forEach(line=>{if(line){hs.push(line.y0,line.y1)}});
  const hlo=Math.min(...hs),hhi=Math.max(...hs),ystep=pickStep(hhi-hlo,[1,2,5,10,20,50,100,200,500],6);
  const ypad=(hhi-hlo)*0.05||ystep,ylo=Math.floor((hlo-ypad)/ystep)*ystep,yhi=Math.ceil((hhi+ypad)/ystep)*ystep;
  // Keer de horizontale as om voor tempo, zodat sneller rechts staat.
  const x=v=>m.l+(o.invertX?(xhi-v):(v-xlo))/(xhi-xlo)*iw,y=h=>m.t+ih-(h-ylo)/(yhi-ylo)*ih;
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Average heart rate versus ${o.unit}, colored by recency">`;
  for(let h=ylo;h<=yhi;h+=ystep){
    s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${y(h)}" y2="${y(h)}" stroke="${h===ylo?'var(--axis)':'var(--grid)'}"/>`;
    s+=`<text x="${m.l-6}" y="${y(h)+4}" text-anchor="end">${h}</text>`;
  }
  s+=`<text x="${m.l-6}" y="${m.t-1}" text-anchor="end" style="font-size:10px">HS</text>`;
  for(let v=xlo;v<=xhi+1e-9;v+=xstep)s+=`<text x="${x(v)}" y="${m.t+ih+15}" text-anchor="middle">${o.fmt(v)}</text>`;
  s+=`<text x="${W-m.r}" y="${H-4}" text-anchor="end">${o.xlabel}</text>`;
  const drawAverageLine=(line,color)=>{
    if(!line)return '';
    const cx0=x(line.x0).toFixed(1),cy0=y(line.y0).toFixed(1),cx1=x(line.x1).toFixed(1),cy1=y(line.y1).toFixed(1);
    const p=`${cx0},${cy0} ${cx1},${cy1}`;
    return `<polyline points="${p}" fill="none" stroke="var(--surface)" stroke-width="5" stroke-linecap="round" pointer-events="none"/>`
      +`<polyline points="${p}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" pointer-events="none"/>`;
  };
  s+=drawAverageLine(oldestLine,'#f0a3a3');
  s+=drawAverageLine(newestLine,'#dc2626');
  // Kleur punten op volgorde van oud naar nieuw.
  pts.forEach((p,i)=>{
    const b=Math.min(3,Math.floor(i/pts.length*4)),cx=x(p.v).toFixed(1),cy=y(p.hr).toFixed(1);
    s+=`<circle cx="${cx}" cy="${cy}" r="4" fill="var(--b${b+1})" stroke="var(--surface)" stroke-width="2"/>`;
    s+=`<circle cx="${cx}" cy="${cy}" r="11" fill="transparent" data-tip="${esc(o.tip(p))}"/>`;
  });
  box.innerHTML=s+'</svg>';
}

/* Vergelijk hartslag bij een vast tempo- of snelheidsvak tussen twee perioden. */
// Vergelijk de gemiddelde hartslag bij een vergelijkbaar tempo of snelheid.
function bandSummary(all,o){
  const lastD=rows[rows.length-1].d,d90=addDays(lastD,-90),d180=addDays(lastD,-180),d365=addDays(lastD,-365);
  const yr=all.filter(p=>p.d>=d365&&p.hr>0);
  if(yr.length<6)return 'Too few workouts in the past year for a comparison.';
  const c=median(yr.map(p=>p.v)),lo=c-o.half,hi=c+o.half;
  const inb=p=>p.hr>0&&p.v>=lo&&p.v<=hi;
  const a=all.filter(p=>p.d>=d90&&inb(p)),b=all.filter(p=>p.d>=d180&&p.d<d90&&inb(p));
  const rng=o.fmt(lo)+'–'+o.fmt(hi);
  if(a.length<3||b.length<3)return `At ${rng} ${o.unit}, there are too few workouts to compare the last 90 days with the previous 90 days.`;
  const ha=mean(a.map(p=>p.hr)),hb=mean(b.map(p=>p.hr)),dl=ha-hb;
  const t=Math.abs(dl)<0.5?'▬ almost unchanged':dl<0?'▼ '+nf1.format(-dl)+' bpm lower':'▲ '+nf1.format(dl)+' bpm higher';
  return `At ${rng} ${o.unit}: average <b>${nf.format(ha)}</b> bpm in the last 90 days (${a.length} workouts), compared with <b>${nf.format(hb)}</b> bpm in the previous 90 days (${b.length}). ${t}.${Math.min(a.length,b.length)<5?' Note: few workouts in one of the periods, so this is indicative.':''}`;
}

/* Trainingsdagen als scrollbare kalender met markeringen per jaar. */
const HLEV=[0.5,1,2,3.5];
// Zet trainingsduur om naar een van de zes kleursterktes.
function lev(h){return h<=0?0:h<=HLEV[0]?1:h<=HLEV[1]?2:h<=HLEV[2]?3:h<=HLEV[3]?4:5}
let heatFresh=true;
const HEAT={n:1,l:30,col:15};
// Werk de jaaraanduiding bij op basis van de zichtbare kalender.
function updHeatYear(){
  const box=$('heatChart'),first=weekStart(rows[0].d);
  const at=px=>addDays(first,7*Math.min(HEAT.n-1,Math.max(0,Math.floor((px-HEAT.l)/HEAT.col)))+3).getFullYear();
  const y1=at(box.scrollLeft+HEAT.l),y2=at(box.scrollLeft+Math.max(box.clientWidth,HEAT.l)-10);
  $('heatYear').textContent='Visible: '+(y1===y2?y1:y1+' and '+y2);
}
// Bouw de kalender op met trainingen, tooltips en jaargrenzen.
function drawHeat(){
  const first=weekStart(rows[0].d),last=weekStart(rows[rows.length-1].d);
  const n=Math.round((last-first)/MS_WEEK)+1,end=addDays(last,7);
  const lr=rows[rows.length-1].d,lastDay=new Date(lr.getFullYear(),lr.getMonth(),lr.getDate());
  const all=sportGroups(),groups=all.filter(g=>!state.heatHide[g]);
  drawHeatSportLegend(all);
  const day={};
  pick(first,end).filter(r=>groups.includes(r.g)).forEach(r=>{const k=ymd(r.d);(day[k]=day[k]||{h:0,items:[]});day[k].h+=(r.sec||0)/3600;day[k].items.push(r)});
  const cs=12,gp=3,l=30,t=34,W=l+n*(cs+gp)+10,H=t+7*(cs+gp);
  HEAT.n=n;HEAT.l=l;HEAT.col=cs+gp;
  let s=`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="width:${W}px;max-width:none" role="img" aria-label="Calendar with training time per day, all years">`;
  ['Mon','Wed','Fri','Sun'].forEach((d,i)=>s+=`<text x="0" y="${t+i*2*(cs+gp)+cs-2}">${d}</text>`);
  const u0=Date.UTC(first.getFullYear(),first.getMonth(),first.getDate()),bottom=t+7*(cs+gp)-gp/2;
  const marks=[];
  for(let Y=first.getFullYear()+1;Y<=last.getFullYear()+1;Y++){
    const days=Math.round((Date.UTC(Y,0,1)-u0)/864e5);
    if(days<=0||days>=n*7)continue;
    const w=Math.floor(days/7),r=days%7,xl=l+w*(cs+gp)-gp/2,xr=l+w*(cs+gp)+cs+gp/2,yr=t+r*(cs+gp)-gp/2;
    marks.push({Y,xl});
    s+=`<path d="${r===0?`M${xl},${t-8}V${bottom}`:`M${xr},${t-8}V${yr}H${xl}V${bottom}`}" fill="none" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 4" opacity=".6"/>`;
  }
  const yl=(x,y,anchor)=>`<text x="${x}" y="12" text-anchor="start" style="fill:var(--ink2);font-weight:600;font-size:12px">${y}</text>`;
  if(!marks.length||marks[0].xl-l>=44)s+=yl(l,first.getFullYear());
  marks.forEach(q=>{s+=yl(q.xl+4,q.Y)});
  let prevM=-1;const mlabs=[];
  for(let w=0;w<n;w++){
    const ws=addDays(first,7*w);
    if(ws.getMonth()!==prevM){prevM=ws.getMonth();const cx=l+w*(cs+gp);if(mlabs.length&&cx-mlabs[mlabs.length-1][0]<36)mlabs.pop();mlabs.push([cx,monthLab(ws,false)])}
    for(let d=0;d<7;d++){
      const dt=addDays(ws,d);if(dt>lastDay)continue;
      const k=ymd(dt),v=day[k],lv=v?lev(v.h):0;
      const fill=lv?`var(--h${lv})`:'var(--grid)';
      let tp=`<b>${dt.toLocaleDateString('en-US',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</b><br>`;
      tp+=v?fmtDur(v.h*3600)+'<br>'+v.items.slice(0,3).map(r=>esc(r.title||r.type)).join('<br>')+(v.items.length>3?`<br>+${v.items.length-3} more`:''):'No training';
      s+=`<rect x="${l+w*(cs+gp)}" y="${t+d*(cs+gp)}" width="${cs}" height="${cs}" rx="2" fill="${fill}" data-tip="${esc(tp)}"/>`;
    }
  }
  s+=mlabs.map(q=>`<text x="${q[0]}" y="27">${q[1]}</text>`).join('');
  const box=$('heatChart'),prev=box.scrollLeft;
  box.innerHTML=s+'</svg>';
  if(heatFresh){box.scrollLeft=box.scrollWidth;heatFresh=false}else box.scrollLeft=prev;
  updHeatYear();
}
// Toon de legenda met de kleursterktes van de kalender.
function drawHeatLegend(){
  $('heatLegend').innerHTML='<span>Less</span>'+[0,1,2,3,4,5].map(i=>`<span><i style="background:${i?`var(--h${i})`:'var(--grid)'}"></i></span>`).join('')+'<span>More</span>';
}
// Toon de sportknoppen waarmee sporten in de kalender aan of uit gaan.
function drawHeatSportLegend(groups){
  const box=$('heatSportLegend');
  box.hidden=groups.length<2;
  box.innerHTML=groups.map(g=>`<button type="button" class="chip" data-heat-g="${g}" aria-pressed="${!state.heatHide[g]}" title="Click to ${state.heatHide[g]?'show':'hide'} ${GL[g]} in Training days"><i style="background:${GC[g]}"></i>${GL[g]}</button>`).join('');
}
$('heatSportLegend').addEventListener('click',e=>{
  const b=e.target.closest('button[data-heat-g]');if(!b)return;
  const g=b.dataset.heatG,groups=sportGroups();
  if(!state.heatHide[g]&&groups.filter(x=>!state.heatHide[x]).length<=1)return;
  state.heatHide[g]=!state.heatHide[g];save();drawHeat();
});
$('heatChart').addEventListener('scroll',updHeatYear);

// Werk alle grafieken bij en pas de tempo- en snelheidsfilters toe.
function drawCharts(){
  if(!rows.length)return;
  const lt=state.trendWin==='91'?'3-month average':'4-week average';
  ['paceLegTxt','speedLegTxt','strengthLegTxt'].forEach(id=>$(id).textContent=lt);
  const runs=$('excludeSlowRuns').checked&&runThresholdSeconds!=null?runAll.filter(p=>p.v<runThresholdSeconds):runAll;
  const rides=$('excludeSlowRides').checked&&rideThresholdKmh!=null?rideAll.filter(p=>p.v>rideThresholdKmh):rideAll;
  drawWeekly();trend('paceChart',runs,runO);scatter('runHr',runAll,runO);trend('speedChart',rides,rideO);scatter('rideHr',rideAll,rideO);
  const name=$('strengthExercise').value.trim(),nameKey=name.toLocaleLowerCase(),strengthBox=$('strengthChart');
  if(strengthMinKg==null)strengthBox.innerHTML='<div class="empty">Enter a valid minimum weight in kg.</div>';
  else if(!name)strengthBox.innerHTML='<div class="empty">Type or select an exercise from the Hevy CSV.</div>';
  else if(!HEVY_SETS.some(set=>set.exercise.toLocaleLowerCase()===nameKey))strengthBox.innerHTML='<div class="empty">No matching exercise was found in the Hevy CSV.</div>';
  else trend('strengthChart',strengthAll.filter(p=>p.exercise.toLocaleLowerCase()===nameKey&&p.v>=strengthMinKg),strengthO);
}