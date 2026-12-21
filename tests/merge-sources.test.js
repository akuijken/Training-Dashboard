const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = {};
const dataScript = fs.readFileSync(path.join(__dirname, '..', 'js', 'data.js'), 'utf8');
vm.runInNewContext(dataScript + '\nglobalThis.mergeSourcesUnderTest = mergeSources;', context);

const activity = (date, type, duration, title) =>
  [date, '', type, title, 5, duration, null, null, null, null, null];

test('Intervals.icu replaces matching Garmin activities but keeps distinct ones', () => {
  const intervals = activity('2025-03-01T08:30', 'Hardlopen', 3600, 'Intervals');
  const duplicate = activity('2025-03-01T08:30', 'Hardlopen', 3660, 'Garmin duplicate');
  const distinct = activity('2025-03-01T09:00', 'Hardlopen', 3600, 'Garmin distinct');

  assert.deepEqual(
    context.mergeSourcesUnderTest([duplicate, distinct], [intervals], []),
    [intervals, distinct]
  );
});

test('Hevy replaces strength entries from both sources for the same day', () => {
  const intervalsStrength = activity('2025-03-01T08:30', 'Strength Workout', 3600, 'Intervals');
  const garminStrength = activity('2025-03-01T10:00', 'Krachttraining', 1800, 'Garmin');
  const garminRun = activity('2025-03-01T07:00', 'Hardlopen', 2400, 'Run');
  const hevy = activity('2025-03-01T18:00', 'Strength Workout', 2700, 'Hevy');

  assert.deepEqual(
    context.mergeSourcesUnderTest([garminStrength, garminRun], [intervalsStrength], [hevy]),
    [garminRun, hevy]
  );
});

test('same-day activities with a different type or start time are retained', () => {
  const intervals = activity('2025-03-01T08:30', 'Hardlopen', 3600, 'Intervals');
  const differentType = activity('2025-03-01T08:30', 'Fietsen', 3600, 'Ride');
  const differentTime = activity('2025-03-01T08:31', 'Hardlopen', 3600, 'Run');
  const differentDuration = activity('2025-03-01T08:30', 'Hardlopen', 3900, 'Longer run');

  assert.deepEqual(
    context.mergeSourcesUnderTest([differentType, differentTime, differentDuration], [intervals], []),
    [intervals, differentType, differentTime, differentDuration]
  );
});
