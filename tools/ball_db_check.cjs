const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const bearings = require('../ball-bearings.js');

// ISO 15:2017 Tables 1–3, dimension series 17, 18 and 19.
// Keep this reference independent of the catalogue values under test.
const isoDimensions = {
  67: [
    [3, 6, 2], [4, 7, 2], [5, 8, 2], [6, 10, 2.5], [7, 11, 2.5],
    [8, 12, 2.5], [9, 14, 3], [10, 15, 3], [12, 18, 4], [15, 21, 4],
    [17, 23, 4], [20, 27, 4], [25, 32, 4], [30, 37, 4],
  ],
  68: [
    [3, 7, 2], [4, 9, 2.5], [5, 11, 3], [6, 13, 3.5], [7, 14, 3.5],
    [8, 16, 4], [9, 17, 4], [10, 19, 5], [12, 21, 5], [15, 24, 5],
    [17, 26, 5], [20, 32, 7], [25, 37, 7], [30, 42, 7], [35, 47, 7],
    [40, 52, 7], [45, 58, 7], [50, 65, 7],
  ],
  69: [
    [3, 8, 3], [4, 11, 4], [5, 13, 4], [6, 15, 5], [7, 17, 5],
    [8, 19, 6], [9, 20, 6], [10, 22, 6], [12, 24, 6], [15, 28, 7],
    [17, 30, 7], [20, 37, 9], [25, 42, 9], [30, 47, 9], [35, 55, 10],
    [40, 62, 12], [45, 68, 12], [50, 72, 12],
  ],
};

const browser = vm.createContext({});
vm.runInContext(fs.readFileSync(require.resolve('../ball-bearings.js'), 'utf8'), browser);
assert.equal(JSON.stringify(browser.PGDBallBearings), JSON.stringify(bearings), 'Browser and Node exports');
assert.equal(new Set(bearings.map(b => b.model)).size, bearings.length, 'Unique model numbers');

const byBore = new Map();
for (const b of bearings) {
  assert.ok(b.model.startsWith(b.series) && Object.hasOwn(isoDimensions, b.series), b.model);
  assert.ok(b.r > 0 && b.C > 0 && b.C0 > 0 && b.limRpm > 0, b.model + ' catalog fields');
  assert.match(b.src, /^B-\d+/);
  if (b.Dw === null || b.Z === null) assert.match(b.src, /가정값/);
  if (!byBore.has(b.d)) byBore.set(b.d, []);
  byBore.get(b.d).push(b);
}

for (const [series, expected] of Object.entries(isoDimensions)) {
  const actual = bearings.filter(b => b.series === series).sort((a, b) => a.d - b.d);
  assert.deepEqual(actual.map(b => [b.d, b.D, b.B]), expected, 'ISO 15 dimensions for ' + series);
}

let comparisons = 0;
const widthTies = [];
for (const models of byBore.values()) {
  models.sort((a, b) => Number(a.series) - Number(b.series));
  for (let i = 1; i < models.length; i++) {
    const smaller = models[i - 1];
    const larger = models[i];
    const pair = smaller.model + '/' + larger.model;
    for (const field of ['D', 'C']) {
      assert.ok(larger[field] > smaller[field], pair + ' ' + field + ' must increase');
    }
    if (larger.B === smaller.B) widthTies.push(pair);
    else assert.ok(larger.B > smaller.B, pair + ' B must increase');
    comparisons++;
  }
}
assert.deepEqual(widthTies, ['673/683'], 'Only the documented ISO width tie is permitted');
console.log(`${bearings.length} ISO dimension matches, ${comparisons} series comparisons, width tie ${widthTies.join(', ')}`);
