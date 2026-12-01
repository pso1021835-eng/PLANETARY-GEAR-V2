// 교차범위(미리 계산) 재입력 · 재판정 시험: data/sb/T*.json 의 '검증됨' 조합을 사이트(index.html sbLoad)와 같은 방식으로
// 다시 설계로 만들고 기존 엔진으로 재계산 → 성립 · 무게 · 외경이 저장값과 일치하는지 확인
'use strict';
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert'), root = __dirname;
const E = require('./engine.js'); globalThis.PGD = E;
globalThis.PGDBearings = require('./bearings.js'); globalThis.PGDCarrier = require('./carrier-geometry.js');
require('./viewer3d.js'); require('./checks.js');
const V2 = require('./recommend-v2.js'), BAL = require('./balance-engine.js');
const env = { E, C: globalThis.PGDChecks, PG: globalThis.PGD3D };
const dir = path.join(root, 'data', 'sb');
if (!fs.existsSync(path.join(dir, 'index.json'))) { console.log('setbased_test: data/sb 없음 — 건너뜀'); process.exit(0); }
// sbLoad(index.html)와 같은 재구성
function rebuild(T, I, e) {
  const base = E.defaultDesign(); base.config.stages = 2; base.config.sharedRing = false; base.stages = [structuredClone(base.stages[0]), structuredClone(base.stages[0])]; base.stages.forEach(s => { s.grade = 6; });
  base.materials = [...base.materials.slice(0, 3), ...base.materials.slice(0, 3)];
  Object.assign(base.req, { Trated: T, Tpeak: 2 * T, Temerg: 3 * T, s0: 1, ratio: I, Dmax: 120, Lmax: 150, lifeH: 20000, rpm: 2000, ext: { Fr: 4 * T, Fa: 1.5 * T, M: 0.5 * T }, duty: [{ torque: 100, time: 100, rpm: 0, mode: 'rated' }] }); base.loads.kgMode = 'agma'; base.loads.KA = 1.25;
  const brg = globalThis.PGDBearings.crossRoller.find(b => (b.model || b.name) === e.brg), lim = V2.evaluateBearingLimits(brg, Object.assign(structuredClone(base.req), { Dmax: 120, Lmax: 150 }));
  const c2 = { beta: e.st[0][5], type: e.t, bearing: brg, lim, stages: e.st.map(a => ({ m: a[0], s: a[1], p: a[2], R: a[3], n: a[4], beta: a[5], ratio: a[9], profile: { xs: a[6], xp: a[7], xr: a[8] } })) };
  const N = V2.buildDesign(base, { ratio: I, OD: 120, H: 150, hollow: null }, c2, e.b, { grade: 6 }, E);
  N.stages.forEach((s, i) => { s.carrier = s.carrier || {}; s.carrier.groove = null; s.carrier.axialClearance = null; if (i > 0 && s.sunBearing == null) s.sunBearing = 'auto';
    s.b = e.v.b[i]; if (e.v.pin[i] && s.pin.d !== e.v.pin[i]) { s.pin.d = e.v.pin[i]; if (N.needle && N.needle[i]) { N.needle[i].Z = null; N.needle[i].Lw = null; } if (s.bearing) delete s.bearing.calc; } if (e.v.cw[i]) s.carrier.width = e.v.cw[i]; });
  return N;
}
const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
let n = 0, bad = 0;
for (const f of idx.files.filter(f => [10, 20, 40].includes(f.T))) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, `T${f.T}.json`), 'utf8'));
  for (const [S, L] of Object.entries(data.layers)) for (const I of ['12', '16', '25', '36']) {
    const blk = L[I]; if (!blk) continue;
    for (const e of blk.entries.filter(x => x.v && x.v.ok).slice(0, 2)) {
      const D = rebuild(f.T, +I, e), ev = BAL.evaluate(D, env); n++;
      const ok = ev.ok && ev.hard.length === 0 && ev.U.maxU <= 1 + 1e-6, dm = ev.ok ? Math.abs(ev.mass * 1000 - e.v.m) / e.v.m : 1;
      if (!ok || dm > 0.01) { bad++; console.log(`✗ T${f.T} S${S} i${I}: 성립 ${ok} (maxU ${ev.ok ? ev.U.maxU.toFixed(3) : ev.why}) 무게 차 ${(dm * 100).toFixed(2)} %`); }
    }
  }
}
console.log(`setbased_test: 검증됨 조합 ${n}개 재입력 · 재판정 — 불일치 ${bad}`);
assert.ok(n > 0, '시험할 검증 조합이 없음');
assert.strictEqual(bad, 0, '재입력 재판정 불일치');
