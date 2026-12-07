// 교차범위(미리 계산) 재입력 · 재판정 시험: data/sb/T*.json 의 '검증됨' 조합을 사이트(index.html sbLoad)와 같은 방식으로
// 다시 설계로 만들고 기존 엔진으로 재계산 → 성립 · 무게 · 외경이 저장값과 일치하는지 확인
'use strict';
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert'), root = __dirname;
const E = require('./engine.js'); globalThis.PGD = E;
globalThis.PGDBearings = require('./bearings.js'); globalThis.PGDCarrier = require('./carrier-geometry.js');
require('./viewer3d-v2.js'); require('./checks.js');
const V2 = require('./recommend-v2.js'), BAL = require('./balance-engine.js');
const RS = require('./rs-engine.js');
const env = { E: { ...E }, C: globalThis.PGDChecks, PG: globalThis.PGD3D };
const finalEnv = { ...env, E, prepareDesign: RS.prepareDesign };
const dir = path.join(root, 'data', 'sb');
if (!fs.existsSync(path.join(dir, 'index.json'))) { console.log('setbased_test: data/sb 없음 — 건너뜀'); process.exit(0); }
// sbLoad(index.html)와 같은 재구성
function rebuild(T, I, e) {   // 사이트(index.html sbLoad · setbased.html)와 같은 공용 함수 — 니들 지름은 저장하지 않으므로 같은 규칙으로 다시 고름
  const N = V2.designFromSb({ T, target: I, D: 120, type: e.t, st: e.st, b: e.b, brg: e.brg, v: e.v }, E);
  Object.assign(N.req, { duty: [{ torque: 100, time: 100, rpm: 0, mode: 'rated' }] });
  return N;
}
async function main() {
  const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  let n = 0, bad = 0;
  for (const f of idx.files.filter(f => [10, 20, 40].includes(f.T))) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, `T${f.T}.json`), 'utf8'));
    for (const [S, L] of Object.entries(data.layers)) for (const I of ['12', '16', '25', '36']) {
      const blk = L[I]; if (!blk) continue;
      for (const e of blk.entries.filter(x => x.v && x.v.ok).slice(0, 2)) {
        const verifiedWithRust = e.v.solverMode === 'rs';
        if (verifiedWithRust && !RS.ready()) {
          await RS.init(fs.readFileSync(path.join(root, 'vendor', 'rs', 'gear_wasm.wasm')));
          RS.install(E);
        }
        if (RS.ready()) RS.setMode(verifiedWithRust ? 'rs' : 'js', false);
        const D = rebuild(f.T, +I, e), ev = BAL.evaluate(D, verifiedWithRust ? finalEnv : env); n++;
        const ok = ev.ok && ev.hard.length === 0 && ev.U.maxU <= 1 + 1e-6;
        const dm = ev.ok ? Math.abs(ev.mass * 1000 - e.v.m) / e.v.m : 1;
        const dimensionChanged = verifiedWithRust && (!ev.ok || +ev.OD.toFixed(2) !== e.v.OD);
        if (!ok || dm > 0.01 || dimensionChanged) { bad++; console.log(`✗ T${f.T} S${S} i${I}: 성립 ${ok} (maxU ${ev.ok ? ev.U.maxU.toFixed(3) : ev.why}) 무게 차 ${(dm * 100).toFixed(2)} %${dimensionChanged ? ' · 외경 불일치' : ''}`); }
      }
    }
  }
  console.log(`setbased_test: 검증됨 조합 ${n}개 재입력 · 재판정 — 불일치 ${bad}`);
  assert.ok(n > 0, '시험할 검증 조합이 없음');
  // 데이터가 부품 규칙 변경(data/sb/rules.json) 이전에 만들어졌으면 불일치는 예상된 것 — 사이트에 '이전 규칙 기준' 표시가 뜨는지만 확인하고 통과(재생성 대기, 사용자 결정 2026-12-07)
  const sbIdx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')), rules = JSON.parse(fs.readFileSync(path.join(dir, 'rules.json'), 'utf8'));
  if (Date.parse(sbIdx.generatedAt) < Date.parse(rules.rulesSince)) {
    const html = fs.readFileSync(path.join(root, 'setbased.html'), 'utf8');
    assert.ok(/rules\.json/.test(html) && /이전 부품 규칙 기준/.test(html), '이전 규칙 데이터인데 탐색 화면에 안내가 없음');
    console.log(`setbased_test: 데이터(${sbIdx.generatedAt})가 부품 규칙 변경(${rules.rulesSince}) 이전 — 불일치 ${bad}/${n}는 재생성 대기로 허용, 화면 안내 확인`);
    return;
  }
  assert.strictEqual(bad, 0, '재입력 재판정 불일치');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
