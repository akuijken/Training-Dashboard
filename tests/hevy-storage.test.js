const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = {};
const dataScript = fs.readFileSync(path.join(__dirname, '..', 'js', 'data.js'), 'utf8');
vm.runInNewContext(dataScript + `
  globalThis.hevyStorage = { parse: parseHevyImport, serialize: serializeHevyImport };
`, context);

test('stored Hevy imports retain workouts, sets, filename, and upload time', () => {
  const uploaded = {
    rows: [['2025-03-01T18:00', 'strength', 'Strength Workout', 'Session · 2 sets', 0, 3600, null, null, null, null, null]],
    sets: [{ d: new Date('2025-03-01T18:00:00Z'), exercise: 'Squat', weight: 80 }],
    source: { name: 'hevy.csv', at: 1740852000000 }
  };
  const restored = context.hevyStorage.parse(context.hevyStorage.serialize(
    uploaded.rows, uploaded.sets, uploaded.source
  ));

  assert.deepEqual(JSON.parse(JSON.stringify(restored.rows)), uploaded.rows);
  assert.equal(restored.sets[0].d.getTime(), uploaded.sets[0].d.getTime());
  assert.equal(restored.sets[0].exercise, 'Squat');
  assert.equal(restored.source.name, 'hevy.csv');
  assert.equal(restored.source.at, uploaded.source.at);
});

test('invalid saved Hevy data is rejected instead of partially restored', () => {
  assert.throws(
    () => context.hevyStorage.parse(JSON.stringify({ version: 1, rows: [], sets: [], source: {} })),
    /Saved Hevy data has an invalid format/
  );
});
