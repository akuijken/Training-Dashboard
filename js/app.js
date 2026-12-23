// Stel standaardfilters in en laad opgeslagen keuzes voor verborgen sporten.
const state={page:'training',period:'104',trendPeriod:'104',metric:'h',gran:'w',trendWin:'91',showAverages:true,wellnessShowWeeklyAverage:true,wellnessShowMonthlyAverage:false,wellnessShowRestingHr:true,wellnessShowMaxHr:true,wellnessYAxisScale:{},trendYAxisScale:{},wellnessEvents:[],hide:Object.fromEntries(ORDER.map(g=>[g,!['strength','run','ride'].includes(g)])),heatHide:Object.fromEntries(ORDER.map(g=>[g,false]))};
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

const WELLNESS_EVENTS_STORAGE='mt_wellness_events_v1';
function validWellnessEventDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+'T12:00:00');
  return Number.isFinite(+date)&&ymd(date)===value;
}
function nextWellnessEventHue(events){
  const used=new Set(events.map(event=>event.hue));
  let hue=0;
  while(used.has(hue))hue=(hue+137.508)%360;
  return hue;
}
function showWellnessEventError(message){
  const error=$('wellnessEventError');
  error.textContent=message;error.hidden=!message;
}
function toggleWellnessEvents(){
  const button=$('wellnessEventsToggle'),panel=$('wellnessEventsPanel');
  const expanded=button.getAttribute('aria-expanded')==='true';
  button.setAttribute('aria-expanded',String(!expanded));panel.hidden=expanded;
}
function renderWellnessEventList(){
  $('wellnessEventList').innerHTML=state.wellnessEvents.map(event=>{
    const dates=event.endDate&&event.endDate!==event.startDate
      ?`${fmtDate(new Date(event.startDate+'T12:00:00'))} – ${fmtDate(new Date(event.endDate+'T12:00:00'))}`
      :fmtDate(new Date(event.startDate+'T12:00:00'));
    return `<li><span><b>${esc(event.label)}</b> · ${esc(dates)}</span><button type="button" class="upload ghost" data-remove-wellness-event="${esc(event.id)}" aria-label="Remove event: ${esc(event.label)}">Remove</button></li>`;
  }).join('');
}
function restoreWellnessEvents(){
  try{
    const saved=localStorage.getItem(WELLNESS_EVENTS_STORAGE);
    if(saved===null)return;
    const events=JSON.parse(saved);
    if(!Array.isArray(events)||events.some(event=>
      !event||typeof event.id!=='string'||!event.id||typeof event.label!=='string'||
      !event.label.trim()||!validWellnessEventDate(event.startDate)||
      (event.endDate!==null&&event.endDate!==undefined&&
        (!validWellnessEventDate(event.endDate)||event.endDate<event.startDate))
    ))throw new Error('Saved events have an invalid format.');
    state.wellnessEvents=[];
    events.forEach(event=>{
      const hue=Number.isFinite(event.hue)&&event.hue>=0&&event.hue<360&&
        !state.wellnessEvents.some(existing=>existing.hue===event.hue)
        ?event.hue:nextWellnessEventHue(state.wellnessEvents);
      state.wellnessEvents.push({
        id:event.id,label:event.label.trim(),startDate:event.startDate,endDate:event.endDate||null,hue
      });
    });
    renderWellnessEventList();
  }catch(error){
    showWellnessEventError(error instanceof Error&&error.message==='Saved events have an invalid format.'
      ?error.message:'Browser storage is unavailable; wellness events could not be loaded.');
  }
}
function saveWellnessEvents(events){
  try{
    localStorage.setItem(WELLNESS_EVENTS_STORAGE,JSON.stringify(events));
    return true;
  }catch(error){
    showWellnessEventError('Could not save wellness events to this browser.');
    return false;
  }
}
function syncWellnessEventType(){
  const isRange=$('wellnessEventType').value==='range',end=$('wellnessEventEnd');
  $('wellnessEventEndField').hidden=!isRange;end.required=isRange;
}
function addWellnessEvent(event){
  event.preventDefault();
  const label=$('wellnessEventLabel').value.trim(),startDate=$('wellnessEventStart').value;
  const isRange=$('wellnessEventType').value==='range',endDate=isRange?$('wellnessEventEnd').value:null;
  if(!label){showWellnessEventError('Enter an event description.');return}
  if(!validWellnessEventDate(startDate)||isRange&&!validWellnessEventDate(endDate)){
    showWellnessEventError('Enter a valid event date.');return;
  }
  if(isRange&&endDate<startDate){showWellnessEventError('The end date must be on or after the start date.');return}
  const events=[...state.wellnessEvents,{
    id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),
    label,startDate,endDate,hue:nextWellnessEventHue(state.wellnessEvents)
  }];
  if(!saveWellnessEvents(events))return;
  state.wellnessEvents=events;
  $('wellnessEventForm').reset();syncWellnessEventType();
  showWellnessEventError('');renderWellnessEventList();drawWellnessCharts();
}
function removeWellnessEvent(event){
  const button=event.target.closest('button[data-remove-wellness-event]');if(!button)return;
  const events=state.wellnessEvents.filter(item=>item.id!==button.dataset.removeWellnessEvent);
  if(events.length===state.wellnessEvents.length)return;
  if(!saveWellnessEvents(events))return;
  state.wellnessEvents=events;renderWellnessEventList();drawWellnessCharts();
}

const INTERVALS_KEY_STORAGE='mt_intervals_api_key';
const GARMIN_STORAGE_KEY='mt_garmin_csv_v1';
const HEVY_STORAGE_KEY='mt_hevy_csv_v1';
let wellnessError='',wellnessLoading=false,wellnessLoaded=false;
// Maak de bronvermelding voor de ingelezen bestanden.
function srcText(){
  const gl=lastOf(GARMIN),hl=lastOf(HEVY);
  const il=lastOf(INTERVALS),otherLast=[gl,il].filter(Boolean).sort().pop();
  const sources=[];
  if(INTERVALS.length)sources.push(`Intervals.icu API: loaded ${fmtDate(new Date(ISRC.at))}, through ${fmtDate(new Date(il))}.`);
  if(GARMIN.length){
    const source=GSRC&&GSRC.name?`${GSRC.name}, loaded ${fmtDate(new Date(GSRC.at))}`:'uploaded CSV';
    sources.push(`Garmin: ${source}${gl?`, through ${fmtDate(new Date(gl))}.`:'.'}`);
  }
  if(HEVY.length){
    const source=HSRC&&HSRC.name?`${HSRC.name}, loaded ${fmtDate(new Date(HSRC.at))}`:'uploaded CSV';
    sources.push(`Hevy: ${source}${hl?`, through ${fmtDate(new Date(hl))}.`:'.'}`);
    if(otherLast&&new Date(hl)-new Date(otherLast)>14*864e5)sources.push('Note: the activity data ends earlier, so running and cycling are empty afterward until you load newer data.');
  }
  return sources.join(' ');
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
function applyData(nr){
  rows=nr;syncStrengthExercises();derive();PRESENT=ORDER.filter(g=>rows.some(r=>r.g===g));
  document.body.classList.add('has-data');
  $('csvMsg').hidden=true;
  $('range').textContent=`${fmtDate(rows[0].d)} through ${fmtDate(rows[rows.length-1].d)} · ${nf.format(rows.length)} activities`;
  $('src').textContent=srcText();
  $('runBand').innerHTML=bandSummary(runAll,runO);
  $('rideBand').innerHTML=bandSummary(rideAll,rideO);
  heatFresh=true;render();
}
// Combineer de bronnen volgens hun prioriteit en bouw de activiteitrijen opnieuw op.
function clearDashboard(){
  rows=[];PRESENT=ORDER.slice();heatFresh=true;
  document.body.classList.remove('has-data');
  $('range').textContent='';$('src').textContent='';$('periodNote').hidden=true;
  $('kpis').innerHTML='';$('strengthExercises').innerHTML='';$('strengthExercise').value='';
  say('Upload a Garmin or Hevy CSV file, or load activities from Intervals.icu.');
}
function refresh(){
  const merged=mergeSources(GARMIN,INTERVALS,HEVY);
  if(!merged.length){clearDashboard();return}
  applyData(toRows(merged));
}
function restoreHevy(){
  let saved;
  try{saved=localStorage.getItem(HEVY_STORAGE_KEY)}catch(error){
    say('Browser storage is unavailable; saved Hevy CSV data could not be loaded.',true);return;
  }
  if(!saved)return;
  $('hevyRemoveBtn').hidden=false;
  try{
    const restored=parseHevyImport(saved);
    HEVY=restored.rows;HEVY_SETS=restored.sets;HSRC=restored.source;
    refresh();
  }catch(error){say('Saved Hevy CSV data could not be restored. Upload a new Hevy CSV or remove the saved copy.',true)}
}
function restoreGarmin(){
  let saved;
  try{saved=localStorage.getItem(GARMIN_STORAGE_KEY)}catch(error){
    say('Browser storage is unavailable; saved Garmin CSV data could not be loaded.',true);return;
  }
  if(!saved)return;
  $('garminRemoveBtn').hidden=false;
  try{
    const restored=parseGarminImport(saved);
    GARMIN=restored.rows;GSRC=restored.source;
    refresh();
  }catch(error){say('Saved Garmin CSV data could not be restored. Upload a new Garmin CSV or remove the saved copy.',true)}
}
function persistHevy(){
  try{
    localStorage.setItem(HEVY_STORAGE_KEY,serializeHevyImport(HEVY,HEVY_SETS,HSRC));
    return true;
  }catch(error){return false}
}
function persistGarmin(){
  try{
    localStorage.setItem(GARMIN_STORAGE_KEY,serializeGarminImport(GARMIN,GSRC));
    return true;
  }catch(error){return false}
}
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
        $('hevyRemoveBtn').hidden=false;
        const persisted=persistHevy();
        refresh();
        if(!persisted)say('Hevy CSV is loaded for this session, but browser storage could not be updated; a previous saved copy may return after refresh.',true);
      }else{
        const arr=csvToRows(text);
        GARMIN=arr;GSRC={name:file.name,at:Date.now()};
        $('garminRemoveBtn').hidden=false;
        const persisted=persistGarmin();
        refresh();
        if(!persisted)say('Garmin CSV is loaded for this session, but browser storage could not be updated; a previous saved copy may return after refresh.',true);
      }
    }catch(e){say(e.message||'The file could not be read.',true)}
  };
  fr.readAsText(file);
}
async function intervalsJSON(url,key,resource){
  let response;
  try{
    response=await fetch(url,{
      headers:{Authorization:'Basic '+btoa('API_KEY:'+key),Accept:'application/json'}
    });
  }catch(e){
    throw new Error('Could not reach Intervals.icu. Check your internet connection and try again.');
  }
  if(!response.ok){
    if(response.status===401)throw new Error('The API key was not accepted. Check it in Intervals.icu and try again.');
    if(response.status===403)throw new Error(`Intervals.icu denied access. Check that the key has access to your ${resource==='wellness'?'wellness data':'activities'}.`);
    if(response.status===429)throw new Error('Intervals.icu rate limit reached. Wait a little before trying again.');
    throw new Error(`Intervals.icu returned an error (${response.status}).`);
  }
  try{return await response.json()}catch(e){throw new Error(`Intervals.icu returned invalid ${resource} data.`)}
}
// Haal activiteiten en wellnessrecords rechtstreeks op met de ingevoerde key.
async function loadIntervals(key){
  const query=new URLSearchParams({oldest:'1970-01-01',newest:ymd(new Date())});
  const wellnessUrl=`https://intervals.icu/api/v1/athlete/0/wellness.json?${query}`;
  wellnessLoading=true;wellnessError='';wellnessLoaded=false;WELLNESS=[];drawWellnessCharts();
  const wellnessRequest=intervalsJSON(wellnessUrl,key,'wellness').then(records=>{
    WELLNESS=wellnessToRows(records);wellnessLoaded=true;
  }).catch(error=>{
    WELLNESS=[];wellnessError=error.message||'Could not load wellness data.';
  }).finally(()=>{
    wellnessLoading=false;drawWellnessCharts();
  });
  try{
    const activities=await intervalsJSON(`https://intervals.icu/api/v1/athlete/0/activities?${query}`,key,'activity');
    INTERVALS=intervalsToRows(activities);ISRC={at:Date.now()};
    refresh();
  }finally{
    await wellnessRequest;
  }
}
async function loadIntervalsWithStatus(key,remember){
  const button=$('intervalsLoadBtn');
  button.disabled=true;button.textContent='Loading...';
  try{
    await loadIntervals(key);
    if(remember){
      try{
        localStorage.setItem(INTERVALS_KEY_STORAGE,key);
        $('intervalsForgetBtn').hidden=false;
      }catch(error){say('Activities loaded, but browser storage is unavailable; the API key will not be remembered.',false)}
    }
  }catch(error){say(error.message||'Could not load Intervals.icu activities.',true)}
  finally{button.disabled=false;button.textContent='Load activities'}
}
// Koppel de uploadknoppen en sleep-en-neerzetfunctie aan de bestandsinvoer.
$('csvBtn').addEventListener('click',()=>$('csvFile').click());
$('csvFile').addEventListener('change',e=>{const f=e.target.files&&e.target.files[0];loadFile(f,'garmin');e.target.value=''});
$('garminRemoveBtn').addEventListener('click',()=>{
  let storageError=false;
  try{localStorage.removeItem(GARMIN_STORAGE_KEY)}catch(error){storageError=true}
  GARMIN=[];GSRC=null;
  $('garminRemoveBtn').hidden=!storageError;
  refresh();
  if(storageError)say('Garmin CSV was removed from this session, but its local copy could not be cleared.',true);
  else say('Garmin CSV data removed. The dashboard now reflects the remaining sources.');
});
$('hevyBtn').addEventListener('click',()=>$('hevyFile').click());
$('hevyFile').addEventListener('change',e=>{const f=e.target.files&&e.target.files[0];loadFile(f,'hevy');e.target.value=''});
$('hevyRemoveBtn').addEventListener('click',()=>{
  let storageError=false;
  try{localStorage.removeItem(HEVY_STORAGE_KEY)}catch(error){storageError=true}
  HEVY=[];HEVY_SETS=[];HSRC=null;
  $('hevyRemoveBtn').hidden=!storageError;
  refresh();
  if(storageError)say('Hevy CSV was removed from this session, but its local copy could not be cleared.',true);
  else say('Hevy CSV data removed. The dashboard now reflects the remaining sources.');
});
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
  loadIntervalsWithStatus(key,true);
});
$('intervalsForgetBtn').addEventListener('click',()=>{
  try{
    localStorage.removeItem(INTERVALS_KEY_STORAGE);
    $('intervalsKey').value='';
    $('intervalsForgetBtn').hidden=true;
    say('The saved Intervals.icu API key was removed.');
  }catch(error){say('Could not remove the saved API key from browser storage.',true)}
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
function render(){
  if(rows.length){drawKpis();drawCharts();drawHeat()}
  drawWellnessCharts();
}
// Koppel de zichtbare filtergroepen aan hun instellingen.
bind('periodSeg','period');bind('wellnessPeriodSeg','period');bind('trendPeriodSeg','trendPeriod');bind('metricSeg','metric');bind('granSeg','gran');bind('paceWin','trendWin');bind('speedWin','trendWin');bind('strengthWin','trendWin');
$('wellnessEventsToggle').addEventListener('click',toggleWellnessEvents);
$('wellnessEventType').addEventListener('change',syncWellnessEventType);
$('wellnessEventForm').addEventListener('submit',addWellnessEvent);
$('wellnessEventList').addEventListener('click',removeWellnessEvent);
syncWellnessEventType();restoreWellnessEvents();
['paceChart','speedChart'].forEach(chartId=>{
  const input=$('trendScale-'+chartId),output=$('trendScaleValue-'+chartId);
  state.trendYAxisScale[chartId]=Number(input.value);
  input.addEventListener('input',event=>{
    const value=Number(event.currentTarget.value);
    state.trendYAxisScale[chartId]=value;output.textContent=value+'%';drawCharts();
  });
});
const pageTabs=[$('trainingTab'),$('wellnessTab')],pagePanels={training:$('trainingPage'),wellness:$('wellnessPage')};
function activatePage(page,focus=false){
  state.page=page;
  pageTabs.forEach(tab=>{
    const active=tab.dataset.page===page;
    tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;
    if(active&&focus)tab.focus();
  });
  Object.entries(pagePanels).forEach(([name,panel])=>{panel.hidden=name!==page});
  if(page==='wellness')drawWellnessCharts();
}
pageTabs.forEach((tab,index)=>{
  tab.addEventListener('click',()=>activatePage(tab.dataset.page));
  tab.addEventListener('keydown',event=>{
    let next;
    if(event.key==='ArrowRight')next=(index+1)%pageTabs.length;
    else if(event.key==='ArrowLeft')next=(index+pageTabs.length-1)%pageTabs.length;
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=pageTabs.length-1;
    else return;
    event.preventDefault();activatePage(pageTabs[next].dataset.page,true);
  });
});
activatePage(state.page);
[
  ['wellnessWeeklyAvgLinesBtn','wellnessShowWeeklyAverage'],
  ['wellnessMonthlyAvgLinesBtn','wellnessShowMonthlyAverage']
].forEach(([id,key])=>{
  $(id).addEventListener('click',e=>{
    state[key]=!state[key];e.currentTarget.setAttribute('aria-pressed',String(state[key]));drawWellnessCharts();
  });
});
[
  ['wellnessRestingHrToggle','wellnessShowRestingHr'],
  ['wellnessMaxHrToggle','wellnessShowMaxHr']
].forEach(([id,key])=>{
  $(id).addEventListener('change',e=>{state[key]=e.currentTarget.checked;drawWellnessCharts()});
});
['sleepDurationChart','sleepQualityChart','wellnessHrChart','hrvSwcChart','stepsChart','floorsChart'].forEach(chartId=>{
  const input=$('wellnessScale-'+chartId),output=$('wellnessScaleValue-'+chartId);
  state.wellnessYAxisScale[chartId]=Number(input.value);
  input.addEventListener('input',event=>{
    const value=Number(event.currentTarget.value);
    state.wellnessYAxisScale[chartId]=value;
    output.textContent=value+'%';
    drawWellnessCharts();
  });
});
$('avgLinesBtn').addEventListener('click',e=>{state.showAverages=!state.showAverages;e.currentTarget.setAttribute('aria-pressed',String(state.showAverages));drawCharts()});
$('strengthExercise').addEventListener('input',drawCharts);
$('strengthMinKg').addEventListener('input',updateStrengthThreshold);
drawHeatLegend();
drawWellnessCharts();
// Toon de uploadinstructie zolang er nog geen gegevens zijn geladen.
(function(){
  say('Upload a Garmin or Hevy CSV file, or load activities from Intervals.icu.');
})();
restoreGarmin();
restoreHevy();
try{
  const savedKey=localStorage.getItem(INTERVALS_KEY_STORAGE);
  if(savedKey){
    $('intervalsKey').value=savedKey;$('intervalsForgetBtn').hidden=false;
    say('Loading saved Intervals.icu activities...');
    loadIntervalsWithStatus(savedKey,false);
  }
}catch(error){say('Browser storage is unavailable; the Intervals.icu API key cannot be remembered.',true)}

// Pas de grafieken opnieuw aan wanneer de venstergrootte verandert.
let rt;new ResizeObserver(()=>{clearTimeout(rt);rt=setTimeout(()=>{drawCharts();drawWellnessCharts()},80)}).observe(document.body);