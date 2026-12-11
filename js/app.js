const state={period:'26',trendPeriod:'26',sport:'all',metric:'h',gran:'w',trendWin:'28',hide:Object.fromEntries(ORDER.map(g=>[g,false])),heatHide:Object.fromEntries(ORDER.map(g=>[g,false]))};
if(!['28','91'].includes(state.trendWin))state.trendWin='28';
try{
  const h=JSON.parse(localStorage.getItem('mt_hide2')||'null');if(h&&typeof h==='object')Object.keys(state.hide).forEach(k=>{state.hide[k]=!!h[k]});
  const hh=JSON.parse(localStorage.getItem('mt_heat_hide')||'null');if(hh&&typeof hh==='object')Object.keys(state.heatHide).forEach(k=>{state.heatHide[k]=!!hh[k]});
}catch(e){}
function save(){try{localStorage.setItem('mt_hide2',JSON.stringify(state.hide));localStorage.setItem('mt_heat_hide',JSON.stringify(state.heatHide))}catch(e){}}

function say(text,err){const m=$('csvMsg');m.hidden=false;m.className='msg'+(err?' err':'');m.textContent=(err?'Niet gelukt: ':'')+text}

function srcText(){
  const gl=lastOf(GARMIN),hl=lastOf(HEVY);
  let s=GARMIN.length?'Garmin: '+(SRC.name?`${SRC.name}, loaded ${fmtDate(new Date(SRC.at))}`:'uploaded CSV')+(gl?`, through ${fmtDate(new Date(gl))}.`:'.'):'';
  if(HEVY.length){
    s+=(s?' ':'')+`Hevy: ${HSRC&&HSRC.name?HSRC.name:'uploaded CSV'}, through ${fmtDate(new Date(hl))}.`;
    if(gl&&hl>gl&&new Date(hl)-new Date(gl)>14*864e5)s+=' Note: the Garmin data ends earlier, so running and cycling are empty afterward until you load a new Garmin CSV.';
  }
  return s;
}
function applyData(nr,src){
  rows=nr;SRC=src||{name:null,at:0};derive();PRESENT=ORDER.filter(g=>rows.some(r=>r.g===g));if(state.sport!=='all'&&!PRESENT.includes(state.sport))state.sport='all';
  document.body.classList.add('has-data');
  $('csvMsg').hidden=true;
  $('sportSeg').querySelectorAll('button').forEach(b=>{b.hidden=b.dataset.v==='other'&&!PRESENT.includes('other');b.setAttribute('aria-pressed',b.dataset.v===state.sport)});
  $('range').textContent=`${fmtDate(rows[0].d)} through ${fmtDate(rows[rows.length-1].d)} · ${nf.format(rows.length)} activities`;
  $('src').textContent=srcText();
  $('runBand').innerHTML=bandSummary(runAll,runO);
  $('rideBand').innerHTML=bandSummary(rideAll,rideO);
  heatFresh=true;render();
}
function refresh(){applyData(toRows(mergeSources(GARMIN,HEVY)),SRC)}
function loadFile(file,kind){
  if(!file)return;
  const fr=new FileReader();
  fr.onerror=()=>say('The file could not be read.',true);
  fr.onload=()=>{
    try{
      const text=String(fr.result),head=text.slice(0,600);
      const isHevy=/start_time/.test(head)&&/exercise_title/.test(head);
      if(kind==='garmin'&&isHevy)throw new Error('This is a Hevy file. Use the "Hevy CSV" button.');
      if(kind==='hevy'&&!isHevy)throw new Error('This does not appear to be a Hevy file. Use "Garmin CSV" for Garmin exports.');
      if(isHevy){
        const arr=hevyToRows(text);
        HEVY=arr;HSRC={name:file.name,at:Date.now()};
        refresh();
      }else{
        const arr=csvToRows(text);
        GARMIN=arr;SRC={name:file.name,at:Date.now()};
        refresh();
      }
    }catch(e){say(e.message||'The file could not be read.',true)}
  };
  fr.readAsText(file);
}
$('csvBtn').addEventListener('click',()=>$('csvFile').click());
$('csvFile').addEventListener('change',e=>{const f=e.target.files&&e.target.files[0];loadFile(f,'garmin');e.target.value=''});
$('hevyBtn').addEventListener('click',()=>$('hevyFile').click());
$('hevyFile').addEventListener('change',e=>{const f=e.target.files&&e.target.files[0];loadFile(f,'hevy');e.target.value=''});
const hasFiles=e=>e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes('Files');
['dragenter','dragover'].forEach(ev=>document.addEventListener(ev,e=>{if(hasFiles(e)){e.preventDefault();document.body.classList.add('drag')}}));
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drag')});
document.addEventListener('drop',e=>{if(hasFiles(e)){e.preventDefault();document.body.classList.remove('drag');loadFile(e.dataTransfer.files[0],null)}});

/* controls */
const SEGS=[];
function syncSegs(){SEGS.forEach(([seg,key])=>seg.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===state[key])))}
function bind(id,key){
  const seg=$(id);SEGS.push([seg,key]);
  seg.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;state[key]=b.dataset.v;syncSegs();render()});
  syncSegs();
}

function render(){drawKpis();drawCharts();drawHeat()}
bind('periodSeg','period');bind('trendPeriodSeg','trendPeriod');bind('sportSeg','sport');bind('metricSeg','metric');bind('granSeg','gran');bind('paceWin','trendWin');bind('speedWin','trendWin');
['excludeSlowRuns','excludeSlowRides'].forEach(id=>$(id).addEventListener('change',drawCharts));
$('runPaceThreshold').addEventListener('change',updateRunThreshold);
$('rideSpeedThreshold').addEventListener('change',updateRideThreshold);
drawHeatLegend();
(function(){
  say('Upload a Garmin or Hevy CSV file to display your charts.');
})();

let rt;new ResizeObserver(()=>{clearTimeout(rt);rt=setTimeout(drawCharts,80)}).observe(document.body);