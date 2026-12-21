const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = {};
const dataScript = fs.readFileSync(path.join(__dirname, '..', 'js', 'data.js'), 'utf8');
vm.runInNewContext(dataScript + `
  globalThis.garminStorage = { parse: parseGarminImport, serialize: serializeGarminImport };
`, context);

test('stored Garmin imports retain activities, filename, and upload time', () => {
  const uploaded = {
    rows: [['2025-03-01T08:30', 'run', 'Hardlopen', 'Morning run', 5, 1800, 300, 140, 160, 2.5, 20]],
    source: { name: 'garmin.csv', at: 1740817800000 }
  };
  const restored = context.garminStorage.parse(context.garminStorage.serialize(
    uploaded.rows, uploaded.source
  ));

  assert.deepEqual(JSON.parse(JSON.stringify(restored.rows)), uploaded.rows);
  assert.equal(restored.source.name, 'garmin.csv');
  assert.equal(restored.source.at, uploaded.source.at);
});

test('invalid saved Garmin data is rejected instead of partially restored', () => {
  assert.throws(
    () => context.garminStorage.parse(JSON.stringify({
      version: 1,
      rows: [['not-a-date', 'run', 'Hardlopen', 'Run', 5, 1800, null, null, null, null, null]],
      source: { name: 'garmin.csv', at: 1740817800000 }
    })),
    /Saved Garmin data has an invalid format/
  );
});
