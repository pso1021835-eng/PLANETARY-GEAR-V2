'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const wasm = fs.readFileSync(path.join(__dirname, 'vendor/rs/gear_wasm.wasm'));
const copy = value => JSON.parse(JSON.stringify(value));

function runtime(kind) {
  const context = vm.createContext({ console, TextEncoder, TextDecoder, structuredClone, performance, setTimeout,
    fetch: async () => ({ ok: true, arrayBuffer: async () => wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) }) });
  const run = (source, filename) => vm.runInContext(source, context, { filename });
  const load = file => run(read(file), file);
  run('globalThis.self = globalThis', kind);
  if (kind === 'worker') {
    context.importScripts = (...files) => files.forEach(file => load(file.split('?')[0]));
    load('rec-worker-v2.js');
  } else {
    run('globalThis.window = globalThis', kind);
    for (const file of ['carrier-geometry.js', 'bearings.js', 'ball-bearings.js', 'needle-cages.js', 'engine.js', 'viewer3d-v2.js', 'design-v2.js', 'checks.js', 'rs-engine.js']) load(file);
    const html = read('index.html');
    const loadLine = html.match(/^  const load0 = .*$/m)?.[0];
    const calcLine = html.match(/^  function calc\(\) .*$/m)?.[0];
    assert(loadLine && calcLine, 'design room entry points');
    run(`const E = PGD, C = PGDChecks; let D, R, lastErrMsg;
      ${loadLine}
      ${calcLine}
      globalThis.loadAndRate = design => { D = load0(design); calc(); return { D, R }; };`, 'index.html load0 + calc');
  }
  return context;
}

async function main() {
  const worker = runtime('worker');
  const site = runtime('site');
  await site.PGDRS.init('vendor/rs/gear_wasm.wasm');
  site.PGDRS.install(site.PGD);
  const options = { OD: 120, H: 150 };
  const candidates = [];
  for (let torqueIndex = 0; torqueIndex < 5; torqueIndex++) {
    for (let faceIndex = 0; faceIndex < 5; faceIndex++) {
      const D = copy(site.__DESIGN);
      const T = 18 + torqueIndex;
      D.stages[0].b += faceIndex * 0.2;
      D.stages[1].b += (4 - faceIndex) * 0.2;
      if (faceIndex % 2) D.stages[1].sunBearing = 'auto';
      if (torqueIndex % 2) D.loads.kgMode = 'model';
      const row = { D, verifiedT: T, fullyFeasible: true };
      const base = site.PGDRS.verifyRecommendation(row, options, { E: site.PGD, C: site.PGDChecks, PG: site.PGD3D });
      const minSH = Math.min(...base.rating.map(r => r[1]));
      for (const factor of [0.98, 0.995, 1.005, 1.02]) {
        const boundary = copy(D);
        boundary.req.SH = minSH * factor;
        candidates.push({ ...row, D: boundary, id: candidates.length });
      }
    }
  }

  // Run the production worker's final re-evaluation on fixed screening output.
  worker.PGDRecommendV3.run = async () => ({ recommendations: candidates, extras: [] });
  let response;
  worker.postMessage = message => { if (!message.progress) response = message; };
  await worker.onmessage({ data: { engine: 'v3', design: {}, spec: options, solverMode: 'rs' } });
  assert(response && !response.error, response?.error);
  const rows = response.result.recommendations;
  assert.equal(rows.length, 100, 'all 100 valid boundary cases returned');

  let passed = 0;
  for (const row of rows) {
    const { D, R } = site.loadAndRate(copy(row.D));
    const message = `design ${row.id}`;
    assert.equal(row.solverMode, 'rs', message);
    assert(R.engine.name === 'rust' && R.engine.ok, message);
    assert.deepEqual(copy(R.engine.settings), copy(row.solverOptions), message);
    assert.deepEqual(copy(R.rated.rows.map(r => [r.id, r.SH, r.SF])), copy(row.rating), message);
    assert.deepEqual(copy(site.PGDRS.toCaseInput(D, site.PGD)), copy(worker.PGDRS.toCaseInput(row.D, worker.PGD)), message);
    assert.equal(R.reducerCap, row.cap, message);
    const { ok } = site.PGDRS.assessDesign(R);
    assert.equal(ok, row.designPassed, message);
    passed += Number(ok);
  }
  assert(passed > 0 && passed < rows.length, 'cover both sides of design verdict boundary');
  console.log(`recommend_parity: ${rows.length}/100 exact input, SH/SF, capacity and verdict, ${passed} pass / ${rows.length - passed} fail`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
