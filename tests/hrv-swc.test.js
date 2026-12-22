const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'hrv.js'), 'utf8'), context);

function compute(entries) {
  return Array.from(context.computeHrvSwcBands(entries), entry => ({ ...entry }));
}

function assertNear(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `expected ${actual} to be near ${expected}`);
}

function dateAfter(date, days) {
  const value = new Date(date + 'T00:00:00.000Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function readings(start, values) {
  return values.map((hrv, index) => ({ date: dateAfter(start, index), hrv }));
}

test('seven-reading average skips missing values and requires four readings', () => {
  const input = readings('2025-01-01', [10, null, 20, 30, 40, 50, 60, 70, 80]);
  input[0].note = 'preserved';
  const result = compute(input);

  assert.equal(result[3].hrv7dAvg, null);
  assert.equal(result[4].hrv7dAvg, 25);
  assert.equal(result[8].hrv7dAvg, 50);
  assert.equal(result[1].status, null);
  assert.equal(result[1].baselineMean, null);
  assert.equal(result[0].note, 'preserved');
  assert.notEqual(result, input);
  assert.equal(input[0].hrv7dAvg, undefined);
});

test('baseline calibrates at 21 readings and calculates lnRMSSD bounds', () => {
  const result = compute(readings('2025-01-01', Array(21).fill(50)));

  assert.equal(result[19].status, 'calibrating');
  assert.equal(result[19].baselineMean, null);
  assertNear(result[20].baselineMean, Math.log(50));
  assertNear(result[20].lowerBound, 50);
  assertNear(result[20].upperBound, 50);
  assertNear(result[20].criticalLow, 50);
  assert.equal(result[20].status, 'balanced');
});

test('baseline excludes readings outside its trailing 60 calendar days', () => {
  const input = [{ date: '2025-01-01', hrv: 1000 }];
  for(let day=1;day<=20;day++)input.push({ date: dateAfter('2025-01-01', day), hrv: 50 });
  input.push({ date: dateAfter('2025-01-01', 60), hrv: 50 });
  const result = compute(input);

  assertNear(result.at(-1).baselineMean, Math.log(50));
  assert.equal(result.at(-1).status, 'balanced');
});

test('classifies high, low, and lower-band unbalanced readings', () => {
  const high = compute(readings('2025-01-01', [...Array(20).fill(100), 150])).at(-1);
  const low = compute(readings('2025-01-01', [...Array(20).fill(100), 50])).at(-1);
  const lowerBand = compute(readings('2025-01-01', [...Array(10).fill(80), ...Array(10).fill(120), 85])).at(-1);

  assert.equal(high.status, 'unbalanced');
  assert.ok(high.hrv > high.upperBound);
  assert.equal(low.status, 'low');
  assert.ok(low.hrv < low.criticalLow);
  assert.equal(lowerBand.status, 'unbalanced');
  assert.ok(lowerBand.hrv >= lowerBand.criticalLow && lowerBand.hrv < lowerBand.lowerBound);
});

test('rejects invalid dates and entries that are not chronologically sorted', () => {
  assert.throws(() => compute([{ date: '2025-02-30', hrv: 50 }]), /invalid date/);
  assert.throws(() => compute([
    { date: '2025-01-02', hrv: 50 },
    { date: '2025-01-01', hrv: 50 }
  ]), /sorted by date/);
});
