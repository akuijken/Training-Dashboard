function computeHrvSwcBands(entries){
  if(!Array.isArray(entries))throw new TypeError('HRV entries must be an array.');
  const DAY_MS=86400000;
  // UTC day numbers keep calendar-window calculations independent of local timezone.
  const toDay=date=>{
    if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new TypeError('HRV entry dates must use YYYY-MM-DD.');
    const timestamp=Date.parse(date+'T00:00:00.000Z');
    if(!Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,10)!==date)throw new RangeError('HRV entry contains an invalid date.');
    return timestamp/DAY_MS;
  };
  const recentHrvs=[],baselineReadings=[];
  let baselineStart=0,previousDay=-Infinity;
  return entries.map(entry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))throw new TypeError('Each HRV entry must be an object.');
    const day=toDay(entry.date);
    if(day<previousDay)throw new RangeError('HRV entries must be sorted by date.');
    previousDay=day;
    const hrv=entry.hrv;
    if(!Number.isFinite(hrv)||hrv<=0)return {...entry,hrv7dAvg:null,baselineMean:null,lowerBound:null,upperBound:null,criticalLow:null,status:null};

    recentHrvs.push(hrv);
    if(recentHrvs.length>7)recentHrvs.shift();
    baselineReadings.push({day,logHrv:Math.log(hrv)});
    // Include today and the preceding 59 calendar days in the rolling baseline.
    while(baselineReadings[baselineStart].day<day-59)baselineStart++;

    const hrv7dAvg=recentHrvs.length>=4?recentHrvs.reduce((sum,value)=>sum+value,0)/recentHrvs.length:null;
    const window=baselineReadings.slice(baselineStart);
    if(window.length<21)return {...entry,hrv7dAvg,baselineMean:null,lowerBound:null,upperBound:null,criticalLow:null,status:'calibrating'};

    let baselineMean=0,squaredDifferences=0,count=0;
    // Welford's update avoids precision drift for constant HRV series.
    window.forEach(reading=>{
      count++;
      const difference=reading.logHrv-baselineMean;
      baselineMean+=difference/count;
      squaredDifferences+=difference*(reading.logHrv-baselineMean);
    });
    const baselineSD=Math.sqrt(squaredDifferences/(count-1));
    const lowerLog=baselineMean-0.5*baselineSD,upperLog=baselineMean+0.5*baselineSD,criticalLowLog=baselineMean-baselineSD;
    const lowerBound=Math.exp(lowerLog),upperBound=Math.exp(upperLog),criticalLow=Math.exp(criticalLowLog);
    const logHrv=Math.log(hrv);
    const status=logHrv<criticalLowLog?'low':logHrv>upperLog||logHrv<lowerLog?'unbalanced':'balanced';
    return {...entry,hrv7dAvg,baselineMean,lowerBound,upperBound,criticalLow,status};
  });
}
