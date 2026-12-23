const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const elements = new Map();
const document = {
  addEventListener() {},
  getElementById(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        addEventListener() {},
        clientWidth: 640,
        checked: false,
        disabled: false,
        hidden: false,
        innerHTML: '',
        style: {},
        textContent: '',
        value: ''
      });
    }
    return elements.get(id);
  }
};
const context = {
  document,
  state: {
    period: 'all', wellnessShowWeeklyAverage: true, wellnessShowMonthlyAverage: false,
    wellnessShowRestingHr: true, wellnessShowMaxHr: true, wellnessYAxisScale: {}, wellnessEvents: []
  },
  wellnessLoaded: true,
  wellnessLoading: false,
  wellnessError: ''
};
vm.createContext(context);
const scripts = ['js/data.js', 'js/hrv.js', 'js/charts.js']
  .map(file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8'))
  .join('\n');
const dashboardHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
vm.runInContext(scripts + `
  globalThis.prepareWellnessForTest = records => { WELLNESS = wellnessToRows(records); };
  globalThis.getWellnessForTest = (period, start, end) => wellnessMetrics(
    WELLNESS, new Date(start + 'T00:00:00'), new Date(end + 'T00:00:00')
  );
  globalThis.getWellnessRangeForTest = period => wellnessRange(WELLNESS, period);
  globalThis.localWellnessDayForTest = date => [
    date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')
  ].join('-');
  globalThis.formatWellnessForTest = formatWellnessValue;
  globalThis.setActivityMaxForTest = activities => {
    rows = activities.map(activity => ({ d: new Date(activity.date + 'T12:00:00'), hrmax: activity.hrmax }));
  };
  globalThis.renderWellnessForTest = (records, options={}) => {
    WELLNESS = wellnessToRows(records);wellnessLoaded=true;wellnessLoading=false;wellnessError='';
    state.period=options.period||'all';state.wellnessEvents=options.events||[];
    state.wellnessShowWeeklyAverage=options.weekly!==false;
    state.wellnessShowMonthlyAverage=!!options.monthly;
    state.wellnessShowRestingHr=options.resting!==false;
    state.wellnessShowMaxHr=options.maxHr!==false;
    state.wellnessYAxisScale=options.yAxis?{sleepDurationChart:options.yAxis}:{};
    $('wellnessRestingHrToggle').checked=state.wellnessShowRestingHr;
    $('wellnessMaxHrToggle').checked=state.wellnessShowMaxHr;
    drawWellnessCharts();
    return Object.fromEntries([
      'sleepDurationChart','sleepQualityChart','wellnessHrChart','hrvSwcChart','stepsChart','floorsChart'
    ].map(id=>[id,$(id).innerHTML]));
  };
  globalThis.positionEventLabelsForTest = labels => positionWellnessEventLabels({ querySelectorAll: () => labels });
  globalThis.renderTrendChartsForTest = (points, scales) => {
    const previousRows = rows;
    rows = points.map(point => ({ d: point.d }));
    state.trendPeriod = 'all';state.trendWin = '28';state.trendYAxisScale = scales;
    trend('paceChart', points, runO);trend('speedChart', points, rideO);
    const charts = { pace: $('paceChart').innerHTML, speed: $('speedChart').innerHTML };
    rows = previousRows;
    return charts;
  };
  globalThis.renderTrainingYearBoundariesForTest = activities => {
    const previousRows = rows;
    rows = activities;state.period = 'all';state.gran = 'w';state.metric = 'h';state.showAverages = false;
    state.hide = Object.fromEntries(ORDER.map(group => [group, false]));
    state.heatHide = Object.fromEntries(ORDER.map(group => [group, false]));
    drawWeekly();drawHeat();
    const charts = { weekly: $('weeklyChart').innerHTML, heat: $('heatChart').innerHTML };
    rows = previousRows;
    return charts;
  };
`, context);

const records = [
  { id: '2025-01-01', steps: 5000, restingHR: 55, sleepSecs: 25200, comments: 'ignored', updated: '2025-01-02T00:00:00Z' },
  { id: '2025-01-03', steps: null, restingHR: 54, sleepSecs: 27000, customMetric: 2.5 },
  { id: '2025-03-01', steps: 8000, restingHR: 52, sleepSecs: 28800, customMetric: 3.5 },
  { id: 'invalid', steps: 1000 }
];

test('Events starts collapsed and its button controls the event form', () => {
  assert.match(dashboardHtml, /<button type="button"[^>]*id="wellnessEventsToggle"[^>]*aria-expanded="false"[^>]*aria-controls="wellnessEventsPanel">Events<\/button>/);
  assert.match(dashboardHtml, /<div id="wellnessEventsPanel" hidden>/);
});

test('wellness responses keep numeric measurements and exclude metadata and nulls', () => {
  context.prepareWellnessForTest(records);
  const metrics = Array.from(context.getWellnessForTest('all', '2025-01-01', '2025-04-01'));
  assert.deepEqual(metrics.map(metric => metric.key), [
    'steps', 'restingHR', 'sleepSecs', 'customMetric'
  ]);
  assert.equal(metrics.find(metric => metric.key === 'customMetric').label, 'Custom Metric');
  assert.equal(metrics.some(metric => metric.key === 'comments' || metric.key === 'updated'), false);
});

test('wellness metric options and date ranges use only records with values', () => {
  context.prepareWellnessForTest(records);
  const january = context.getWellnessForTest('january', '2025-01-01', '2025-02-01');
  assert.deepEqual(Array.from(january, metric => metric.key), ['steps', 'restingHR', 'sleepSecs', 'customMetric']);
  const march = context.getWellnessForTest('march', '2025-03-01', '2025-04-01');
  assert.deepEqual(Array.from(march, metric => metric.key), ['steps', 'restingHR', 'sleepSecs', 'customMetric']);
  const recent = context.getWellnessRangeForTest('4');
  const recentStart = context.localWellnessDayForTest(recent.start);
  const recentEnd = context.localWellnessDayForTest(recent.end);
  assert.equal(recentStart, '2025-02-02');
  assert.deepEqual(Array.from(context.getWellnessForTest('recent', recentStart, recentEnd), metric => metric.key),
    ['steps', 'restingHR', 'sleepSecs', 'customMetric']);
});

test('sleep duration is formatted as hours and minutes', () => {
  assert.equal(context.formatWellnessForTest(25200, 'sleepSecs'), '7 h 00 m');
  assert.equal(context.formatWellnessForTest(27300, 'sleepSecs'), '7 h 35 m');
});

function chartRecords(count=25,hrvGap=-1) {
  return Array.from({ length: count }, (_, index) => ({
    id: context.localWellnessDayForTest(new Date(Date.UTC(2025, 0, 1 + index))),
    sleepSecs: (6.5 + index % 4 * 0.6) * 3600,
    sleepQuality: index % 4 + 1,
    restingHR: 50 + index % 5,
    maxHR: 150 + index % 8,
    hrv: index === hrvGap ? null : 48 + index % 7,
    steps: 6000 + index * 300,
    floorsClimbed: index % 16
  }));
}

test('wellness sections render all six charts with required dots, averages, and SWC layers', () => {
  const charts = context.renderWellnessForTest(chartRecords());
  assert.match(charts.sleepDurationChart, /Sleep Duration over time/);
  assert.match(charts.sleepDurationChart, /class="weekly-average"/);
  assert.doesNotMatch(charts.sleepDurationChart, /class="monthly-average"/);
  assert.match(charts.sleepQualityChart, /Sleep Quality over time/);
  assert.match(charts.sleepQualityChart, /class="weekly-average"/);
  assert.match(charts.wellnessHrChart, /Heart Rate over time/);
  assert.match(charts.wellnessHrChart, /Resting HR:/);
  assert.match(charts.wellnessHrChart, /Max HR/);
  assert.match(charts.hrvSwcChart, /class="swc-band"/);
  assert.match(charts.hrvSwcChart, /class="baseline-line"/);
  assert.match(charts.hrvSwcChart, /class="critical-line"/);
  assert.match(charts.hrvSwcChart, /class="hrv-average-segment"/);
  assert.match(charts.hrvSwcChart, /Calibrating \(21\+ days needed\)/);
  assert.match(charts.stepsChart, /Steps over time/);
  assert.match(charts.floorsChart, /Floors Climbed over time/);
});

test('weekly and monthly toggles are independent and average lines layer over dots', () => {
  const charts = context.renderWellnessForTest(chartRecords(60), { weekly: false, monthly: true });
  assert.doesNotMatch(charts.sleepDurationChart, /class="weekly-average"/);
  assert.match(charts.sleepDurationChart, /class="monthly-average"/);
  assert.doesNotMatch(charts.wellnessHrChart, /class="weekly-average"/);
  assert.match(charts.wellnessHrChart, /class="monthly-average"/);
  assert.doesNotMatch(charts.sleepQualityChart, /class="weekly-average"/);
  assert.match(charts.sleepQualityChart, /class="monthly-average"/);
  assert.match(charts.stepsChart, /class="monthly-average"/);
  assert.match(charts.floorsChart, /class="monthly-average"/);
  assert.match(charts.sleepDurationChart, /data-tip=/);
  assert.match(charts.sleepQualityChart, /data-tip=/);
  assert.ok(charts.sleepDurationChart.indexOf('class="monthly-average"') > charts.sleepDurationChart.indexOf('data-tip='));
  const both = context.renderWellnessForTest(chartRecords(60), { weekly: true, monthly: true });
  assert.match(both.sleepQualityChart, /class="weekly-average"/);
  assert.match(both.sleepQualityChart, /class="monthly-average"/);
});

test('wellness point tooltips include the visible averages for their week and month', () => {
  const charts = context.renderWellnessForTest(chartRecords(60), { weekly: true, monthly: true });
  assert.match(charts.sleepDurationChart, /Weekly average: [\d.]+ h/);
  assert.match(charts.sleepDurationChart, /Monthly average: [\d.]+ h/);
  assert.match(charts.sleepQualityChart, /Weekly average: Q[\d.]+/);
  assert.match(charts.wellnessHrChart, /Weekly average \(Resting HR\): [\d.]+ bpm/);
  assert.match(charts.wellnessHrChart, /Monthly average \(Max HR\): [\d.]+ bpm/);
  assert.match(charts.stepsChart, /Weekly average: [\d,]+/);
  assert.match(charts.floorsChart, /Monthly average: [\d.]+/);
});

test('sleep-quality average segments use the requested threshold colors', () => {
  const start = Date.UTC(2026, 4, 4);
  const weeklyValues = [[2, 2], [2, 3], [3, 3, 3, 3, 4], [4, 4], [3, 3]];
  const records = weeklyValues.flatMap((values, week) => values.map((sleepQuality, day) => ({
    id: context.localWellnessDayForTest(new Date(start + week * 7 * 86400000 + day * 86400000)),
    sleepQuality
  })));
  const chart = context.renderWellnessForTest(records, { weekly: true }).sleepQualityChart;
  const segments = [...chart.matchAll(/<line class="weekly-average"[^>]*stroke="([^"]+)"/g)];
  assert.equal(segments.length, 6);
  assert.deepEqual(segments.map(match => match[1]), [
    'var(--walk)', 'var(--soccer)', 'var(--soccer)', 'var(--other)', 'var(--other)', 'var(--soccer)'
  ]);
});

test('all wellness charts show saved single-date and range events without the default device line', () => {
  const charts = context.renderWellnessForTest(chartRecords(), { events: [
    { id: 'event-1', label: 'Race & recovery', startDate: '2025-01-03', endDate: null },
    { id: 'event-2', label: 'Training camp', startDate: '2025-01-05', endDate: '2025-01-07' }
  ] });
  Object.values(charts).forEach(chart => {
    assert.equal((chart.match(/class="wellness-event-marker"/g) || []).length, 3);
    const hues = [...chart.matchAll(/class="wellness-event-marker"[^>]*data-event-hue="([^"]+)"/g)]
      .map(match => match[1]);
    assert.equal(new Set(hues).size, 2);
    assert.match(chart, /data-event-id="event-1" data-event-date="2025-01-03"/);
    assert.match(chart, /data-event-id="event-2" data-event-date="2025-01-05" data-event-part="start"/);
    assert.match(chart, /data-event-id="event-2" data-event-date="2025-01-07" data-event-part="end"/);
    assert.match(chart, /class="wellness-event-range" data-event-id="event-2"[^>]*fill="hsla\(/);
    assert.match(chart, /class="wellness-event-label"[^>]*style="fill:hsl\(/);
    assert.match(chart, /Race &amp; recovery/);
    assert.doesNotMatch(chart, /Garmin Forerunner 265|device-marker/);
  });
});

test('wellness event labels stay at the top unless their measured widths overlap', () => {
  const makeLabel = (x, width, anchor='start') => {
    const attrs = { x: String(x), y: '26', 'data-base-y': '26', 'text-anchor': anchor };
    return {
      textContent: 'event label',
      getAttribute: name => attrs[name],
      setAttribute: (name, value) => { attrs[name] = value; },
      getComputedTextLength: () => width,
      attrs
    };
  };
  const labels = [
    makeLabel(100, 60),
    makeLabel(150, 25),
    makeLabel(175, 20),
    makeLabel(150, 30, 'end')
  ];
  context.positionEventLabelsForTest(labels);
  assert.deepEqual(labels.map(label => label.attrs.y), ['26', '37', '26', '48']);
});

test('wellness event markers outside the selected period are hidden', () => {
  const chart = context.renderWellnessForTest(chartRecords(), {
    period: '4', events: [{ id: 'old-event', label: 'Old event', startDate: '2024-12-28', endDate: null }]
  }).sleepDurationChart;
  assert.doesNotMatch(chart, /wellness-event-marker/);
});

test('pace and speed y-axis ranges zoom independently without excluding data', () => {
  const points = Array.from({ length: 12 }, (_, index) => {
    const v = 300 + index * 8;
    return {
      d: new Date(2025, 0, index + 1, 12), v, km: 5, sec: v * 5, title: `Workout ${index}`
    };
  });
  const getPointSpread = chart => {
    const values = [...chart.matchAll(/<circle cx="[^"]+" cy="([0-9.]+)" r="4"/g)]
      .map(match => Number(match[1]));
    return Math.max(...values) - Math.min(...values);
  };
  const full = context.renderTrendChartsForTest(points, { paceChart: 100, speedChart: 100 });
  const zoomed = context.renderTrendChartsForTest(points, { paceChart: 40, speedChart: 100 });
  assert.ok(getPointSpread(zoomed.pace) > getPointSpread(full.pace));
  assert.equal(getPointSpread(zoomed.speed), getPointSpread(full.speed));
  assert.equal((zoomed.pace.match(/r="4"/g) || []).length, points.length);
  assert.match(zoomed.pace, /clip-path="url\(#paceChart-plot-clip\)"/);
});

test('wellness events remain visible when an individual chart has no readings', () => {
  const records = chartRecords().map(record => ({ ...record, hrv: null }));
  const chart = context.renderWellnessForTest(records, {
    events: [{ id: 'event-1', label: 'Race', startDate: '2025-01-03', endDate: null }]
  }).hrvSwcChart;
  assert.match(chart, /wellness-event-marker/);
  assert.match(chart, /No HRV readings available in this period/);
});

test('year boundaries are stronger in wellness, volume, and calendar charts', () => {
  const wellness = context.renderWellnessForTest([
    { id: '2024-12-30', sleepSecs: 25000 },
    { id: '2025-01-03', sleepSecs: 26000 }
  ]).sleepDurationChart;
  const activity = (date, sec) => ({
    d: new Date(date + 'T12:00:00'), g: 'run', sec, km: 5, kcal: 400, type: 'Run', title: 'Run'
  });
  const training = context.renderTrainingYearBoundariesForTest([
    activity('2024-12-30', 3600), activity('2025-01-03', 3600)
  ]);
  [wellness, training.weekly, training.heat].forEach(chart => {
    assert.match(chart, /class="year-boundary"/);
    assert.match(chart, /stroke="var\(--ink2\)" stroke-width="1\.5"/);
  });
});

test('each chart can narrow its y-axis range and clip outliers', () => {
  const records = chartRecords(60);
  records[59].sleepSecs = 24 * 3600;
  const full = context.renderWellnessForTest(records).sleepDurationChart;
  const zoomed = context.renderWellnessForTest(records, { yAxis: 50 }).sleepDurationChart;
  const tickValues = chart => [...chart.matchAll(/<text x="49"[^>]*>([^<]+)<\/text>/g)]
    .map(match => Number.parseFloat(match[1])).filter(Number.isFinite);
  const fullTicks = tickValues(full),zoomedTicks = tickValues(zoomed);
  assert.ok(Math.max(...zoomedTicks) - Math.min(...zoomedTicks) < Math.max(...fullTicks) - Math.min(...fullTicks));
  assert.match(zoomed, /clip-path="url\(#sleepDurationChart-plot-clip\)"/);
});

test('heart-rate series controls limit dots and average lines and rescale the y-axis', () => {
  const records = chartRecords();
  const restingOnly = context.renderWellnessForTest(records, { resting: true, maxHr: false }).wellnessHrChart;
  assert.match(restingOnly, /Resting HR:/);
  assert.doesNotMatch(restingOnly, /Max HR:/);
  assert.match(restingOnly, /class="weekly-average"/);
  const restingTicks = [...restingOnly.matchAll(/<text x="49"[^>]*>([^<]+)<\/text>/g)].map(match => Number(match[1]));
  assert.ok(restingTicks.length > 0);
  assert.ok(Math.max(...restingTicks) < 100);

  const maxOnly = context.renderWellnessForTest(records, { resting: false, maxHr: true }).wellnessHrChart;
  assert.doesNotMatch(maxOnly, /Resting HR:/);
  assert.match(maxOnly, /Max HR:/);
  const maxTicks = [...maxOnly.matchAll(/<text x="49"[^>]*>([^<]+)<\/text>/g)].map(match => Number(match[1]));
  assert.ok(Math.min(...maxTicks) > 100);

  const none = context.renderWellnessForTest(records, { resting: false, maxHr: false }).wellnessHrChart;
  assert.match(none, /Select at least one heart rate series to display the chart\./);
});

test('daily Max HR uses the highest activity heart rate when wellness has no Max HR field', () => {
  const records = chartRecords().map(record => {
    const { maxHR, ...wellnessRecord } = record;
    return wellnessRecord;
  });
  context.setActivityMaxForTest([
    { date: records[0].id, hrmax: 150 },
    { date: records[0].id, hrmax: 180 }
  ]);
  const charts = context.renderWellnessForTest(records);
  assert.match(charts.wellnessHrChart, /Max HR: 180 bpm/);
});

test('HRV average segments break across missing readings', () => {
  const charts = context.renderWellnessForTest(chartRecords(25, 22));
  assert.equal((charts.hrvSwcChart.match(/class="hrv-average-segment"/g) || []).length, 19);
});

test('HRV chart uses the expanded displayed band for range, colors, and status', () => {
  const toRecords = values => values.map((hrv, index) => ({
    id: context.localWellnessDayForTest(new Date(Date.UTC(2025, 0, 1 + index))),
    hrv
  }));
  const expandedBandRecords = toRecords([...Array(20).fill(50), 100]);
  const computed = Array.from(context.computeHrvSwcBands(expandedBandRecords.map(record => ({
    date: record.id, hrv: record.hrv
  }))));
  const last = computed[computed.length - 1];
  const baseline = Math.exp(last.baselineMean);
  const displayUpperBound = baseline + 3 * (baseline - last.lowerBound);
  assert.ok(last.hrv7dAvg > last.upperBound);
  assert.ok(last.hrv7dAvg <= displayUpperBound);

  const balanced = context.renderWellnessForTest(expandedBandRecords).hrvSwcChart;
  assert.match(balanced, /data-status="balanced"/);
  const tooltip = [...balanced.matchAll(/data-tip="([^"]*SWC range:[^"]*)"/g)]
    .find(match => !match[1].includes('Not calibrated'));
  assert.ok(tooltip);
  const displayedRange = tooltip[1].match(/SWC range: ([\d.]+)–([\d.]+) ms/);
  assert.ok(displayedRange);
  assert.ok(Math.abs(Number(displayedRange[2]) - displayUpperBound) < 0.051);
  assert.ok(Number(displayedRange[2]) > last.upperBound);

  const unbalanced = context.renderWellnessForTest(toRecords([...Array(20).fill(50), ...Array(20).fill(200)])).hrvSwcChart;
  assert.match(unbalanced, /data-status="unbalanced"/);
  const low = context.renderWellnessForTest(toRecords([...Array(20).fill(50), ...Array(20).fill(10)])).hrvSwcChart;
  assert.match(low, /data-status="low"/);
});
