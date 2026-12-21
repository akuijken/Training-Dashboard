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
      elements.set(id, { addEventListener() {}, hidden: false, innerHTML: '', style: {} });
    }
    return elements.get(id);
  }
};
const context = { document, state: { period: 'all', hide: { run: false, ride: true } } };
vm.createContext(context);
const scripts = ['js/data.js', 'js/charts.js']
  .map(file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8'))
  .join('\n');
vm.runInContext(scripts + `
  globalThis.renderKpisForTest = (period, activities) => {
    rows = activities;
    PRESENT = ORDER.filter(group => rows.some(row => row.g === group));
    state.period = period;
    drawKpis();
    return $('kpis').innerHTML;
  };
`, context);

const activities = [
  { d: new Date(2025, 0, 1), g: 'run', km: 5, sec: 3600, kcal: 300 },
  { d: new Date(2025, 2, 1), g: 'run', km: 3, sec: 1800, kcal: 200 },
  { d: new Date(2025, 2, 2), g: 'ride', km: 20, sec: 3600, kcal: 500 }
];

test('KPIs use the selected period and visible volume-legend sports', () => {
  const allPeriod = context.renderKpisForTest('all', activities);
  assert.match(allPeriod, /<div class="val">2<\/div>/);
  assert.match(allPeriod, /<div class="val">8<small>km<\/small><\/div>/);

  const recentPeriod = context.renderKpisForTest('4', activities);
  assert.match(recentPeriod, /<div class="val">1<\/div>/);
  assert.match(recentPeriod, /<div class="val">3<small>km<\/small><\/div>/);
});
