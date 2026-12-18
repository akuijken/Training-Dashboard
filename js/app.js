// Stel standaardfilters in en laad opgeslagen keuzes voor verborgen sporten.
const state={period:'104',trendPeriod:'104',sport:'all',metric:'h',gran:'w',trendWin:'91',hide:Object.fromEntries(ORDER.map(g=>[g,!['strength','run','ride'].includes(g)])),heatHide:Object.fromEntries(ORDER.map(g=>[g,false]))};
if(!['28','91'].includes(state.trendWin))state.trendWin='28';
// Herstel de verborgen sporten uit de vorige sessie.
try{
  const h=JSON.parse(localStorage.getItem('mt_hide3')||'null');if(h&&typeof h==='object')Object.keys(state.hide).forEach(k=>{state.hide[k]=!!h[k]});
  const hh=JSON.parse(localStorage.getItem('mt_heat_hide2')||'null');if(hh&&typeof hh==='object')Object.keys(state.heatHide).forEach(k=>{state.heatHide[k]=!!hh[k]});
}catch(e){}
// Sla verborgen sporten voor beide grafieklegenda's op.
function save(){try{localStorage.setItem('mt_hide3',JSON.stringify(state.hide));localStorage.setItem('mt_heat_hide2',JSON.stringify(state.heatHide))}catch(e){}}

// Toon een uploadmelding of foutmelding.
function say(text,err){const m=$('csvMsg');m.hidden=false;m.className='msg'+(err?' err':'');m.textContent=(err?'Niet gelukt: ':'')+text}

// Maak de bronvermelding voor de ingelezen bestanden.
function srcText(){
  const gl=lastOf(GARMIN),hl=lastOf(HEVY);
  const isIntervals=SRC.source==='intervals';
  let s=GARMIN.length?(isIntervals?'Intervals.icu API':'Garmin')+': '+(isIntervals?`loaded ${fmtDate(new Date(SRC.at))}`:(SRC.name?`${SRC.name}, loaded ${fmtDate(new Date(SRC.at))}`:'uploaded CSV'))+(gl?`, through ${fmtDate(new Date(gl))}.`:'.'):'';
  if(HEVY.length){
    s+=(s?' ':'')+`Hevy: ${HSRC&&HSRC.name?HSRC.name:'uploaded CSV'}, through ${fmtDate(new Date(hl))}.`;
    if(gl&&hl>gl&&new Date(hl)-new Date(gl)>14*864e5)s+=' Note: the activity data ends earlier, so running and cycling are empty afterward until you load newer data.';
  }
  return s;
}
// Vul suggesties voor oefeningen uit de Hevy-export.
function syncStrengthExercises(){
  const workoutsByExercise=new Map();
  HEVY_SETS.forEach(set=>{
    if(!set.exercise)return;
    if(!workoutsByExercise.has(set.exercise))workoutsByExercise.set(set.exercise,new Set());
    if(Number.isFinite(set.weight))workoutsByExercise.get(set.exercise).add(ymd(set.d));
  });
  const names=[...workoutsByExercise.keys()].sort((a,b)=>
    workoutsByExercise.get(b).size-workoutsByExercise.get(a).size||a.localeCompare(b)
  );
  $('strengthExercises').innerHTML=names.map(name=>`<option value="${esc(name)}">`).join('');
  const input=$('strengthExercise'),selected=input.value.trim().toLocaleLowerCase();
  if(!names.some(name=>name.toLocaleLowerCase()===selected))input.value=names[0]||'';
}
// Werk de pagina bij zodra er nieuwe activiteiten zijn ingelezen.
function applyData(nr,src){
  rows=nr;SRC=src||{name:null,at:0};syncStrengthExercises();derive();PRESENT=ORDER.filter(g=>rows.some(r=>r.g===g));if(state.sport!=='all'&&!PRESENT.includes(state.sport))state.sport='all';
  document.body.classList.add('has-data');
  $('csvMsg').hidden=true;
  $('sportSeg').querySelectorAll('button').forEach(b=>{b.hidden=b.dataset.v==='other'&&!PRESENT.includes('other');b.setAttribute('aria-pressed',b.dataset.v===state.sport)});
  $('range').textContent=`${fmtDate(rows[0].d)} through ${fmtDate(rows[rows.length-1].d)} · ${nf.format(rows.length)} activities`;
  $('src').textContent=srcText();
  $('runBand').innerHTML=bandSummary(runAll,runO);
  $('rideBand').innerHTML=bandSummary(rideAll,rideO);
  heatFresh=true;render();
}
// Combineer beide bronnen en bouw de activiteitrijen opnieuw op.
function refresh(){applyData(toRows(mergeSources(GARMIN,HEVY)),SRC)}
// Lees het gekozen bestand, herken de bron en verwerk de activiteiten.
function loadFile(file,kind){
  if(!file)return;
  const fr=new FileReader();
  fr.onerror=()=>say('The file could not be read.',true);
  fr.onload=()=>{
    try{
      // Herken Hevy aan de kolommen in de eerste regels van het bestand.
      const text=String(fr.result),head=text.slice(0,600);
      const isHevy=/start_time/.test(head)&&/exercise_title/.test(head);
      if(kind==='garmin'&&isHevy)throw new Error('This is a Hevy file. Use the "Hevy CSV" button.');
      if(kind==='hevy'&&!isHevy)throw new Error('This does not appear to be a Hevy file. Use "Garmin CSV" for Garmin exports.');
      if(isHevy){
        const parsed=hevyToRows(text);
        HEVY=parsed.rows;HEVY_SETS=parsed.sets;HSRC={name:file.name,at:Date.now()};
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
// Haal activiteiten rechtstreeks met de ingevoerde key op bij Intervals.icu.
async function loadIntervals(key){
  const query=new URLSearchParams({oldest:'1970-01-01',newest:ymd(new Date())});
  let response;
  try{
    response=await fetch(`https://intervals.icu/api/v1/athlete/0/activities?${query}`,{
      headers:{Authorization:'Basic '+btoa('API_KEY:'+key),Accept:'application/json'}
    });
  }catch(e){
    throw new Error('Could not reach Intervals.icu. Check your internet connection and try again.');
  }
  if(!response.ok){
    if(response.status===401)throw new Error('The API key was not accepted. Check it in Intervals.icu and try again.');
    if(response.status===403)throw new Error('Intervals.icu denied access. Check that the key has access to your activities.');
    if(response.status===429)throw new Error('Intervals.icu rate limit reached. Wait a little before trying again.');
    throw new Error(`Intervals.icu returned an error (${response.status}).`);
  }
  let activities;
  try{activities=await response.json()}catch(e){throw new Error('Intervals.icu returned invalid activity data.')}
  GARMIN=intervalsToRows(activities);SRC={name:null,at:Date.now(),source:'intervals'};
  refresh();
}
// Koppel de uploadknoppen en sleep-en-neerzetfunctie aan de bestandsinvoer.
$('csvBtn').addEventListener('click',()=>$('csvFile').click());
$('csvFile').addEventListener('change',e=>{const f=e.target.files&&e.target.files[0];loadFile(f,'garmin');e.target.value=''});
$('hevyBtn').addEventListener('click',()=>$('hevyFile').click());
$('hevyFile').addEventListener('change',e=>{const f=e.target.files&&e.target.files[0];loadFile(f,'hevy');e.target.value=''});
$('intervalsBtn').addEventListener('click',()=>{
  const panel=$('intervalsPanel'),open=panel.hidden;
  panel.hidden=!open;$('intervalsBtn').setAttribute('aria-expanded',String(open));
  if(open)$('intervalsKey').focus();
});
$('intervalsForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const input=$('intervalsKey'),key=input.value.trim();
  if(!key){say('Enter your Intervals.icu API key.',true);return}
  input.value='';
  const button=$('intervalsLoadBtn');
  button.disabled=true;button.textContent='Loading...';
  try{await loadIntervals(key)}catch(error){say(error.message||'Could not load Intervals.icu activities.',true)}
  finally{button.disabled=false;button.textContent='Load activities'}
});
const hasFiles=e=>e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes('Files');
// Voorkom dat een bestand dat op de pagina wordt neergezet in de browser opent.
['dragenter','dragover'].forEach(ev=>document.addEventListener(ev,e=>{if(hasFiles(e)){e.preventDefault();document.body.classList.add('drag')}}));
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drag')});
document.addEventListener('drop',e=>{if(hasFiles(e)){e.preventDefault();document.body.classList.remove('drag');loadFile(e.dataTransfer.files[0],null)}});

/* Filterknoppen en koppeling met de dashboardstatus. */
const SEGS=[];
// Zet de geselecteerde knop in elke filtergroep gelijk aan de huidige keuze.
function syncSegs(){SEGS.forEach(([seg,key])=>seg.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===state[key])))}
// Koppel een filtergroep aan de bijbehorende dashboardkeuze.
function bind(id,key){
  const seg=$(id);SEGS.push([seg,key]);
  seg.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;state[key]=b.dataset.v;syncSegs();render()});
  syncSegs();
}

// Teken de kerncijfers en alle grafieken opnieuw.
function render(){drawKpis();drawCharts();drawHeat()}
// Koppel de zichtbare filtergroepen aan hun instellingen.
bind('periodSeg','period');bind('trendPeriodSeg','trendPeriod');bind('sportSeg','sport');bind('metricSeg','metric');bind('granSeg','gran');bind('paceWin','trendWin');bind('speedWin','trendWin');bind('strengthWin','trendWin');
// Werk de grafieken bij wanneer een drempel of filter verandert.
['excludeSlowRuns','excludeSlowRides'].forEach(id=>$(id).addEventListener('change',drawCharts));
$('runPaceThreshold').addEventListener('change',updateRunThreshold);
$('rideSpeedThreshold').addEventListener('change',updateRideThreshold);
$('strengthExercise').addEventListener('input',drawCharts);
$('strengthMinKg').addEventListener('input',updateStrengthThreshold);
drawHeatLegend();
// Toon de uploadinstructie zolang er nog geen gegevens zijn geladen.
(function(){
  say('Upload a Garmin or Hevy CSV file, or load activities from Intervals.icu.');
})();

// Pas de grafieken opnieuw aan wanneer de venstergrootte verandert.
let rt;new ResizeObserver(()=>{clearTimeout(rt);rt=setTimeout(drawCharts,80)}).observe(document.body);