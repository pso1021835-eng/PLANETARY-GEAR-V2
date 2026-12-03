// Rust(WebAssembly) 엔진 연결 회귀: 사이트 설계 → Rust 입력 변환이 성립하고, 정격 강도 · Kγ · 유성 베어링이 기존 JS 엔진과 일치하며
// (차이 = 검증 기준표의 의도적 차이 항목뿐), 교체 후 판정 목록 구조가 유지되는지 확인 (CLD 2026-12-03)
'use strict';
const fs = require('node:fs'), path = require('node:path');
const E = require('./engine.js'); globalThis.PGD = E; globalThis.PGDBearings = require('./bearings.js'); globalThis.PGDCarrier = require('./carrier-geometry.js');
require('./viewer3d.js'); require('./checks.js'); globalThis.window = globalThis; require('./design-v2.js');
const RS = require('./rs-engine.js'), C = globalThis.PGDChecks;
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
const INTENDED = /h_min|λ|μ|섬광온도|S_B|관절 강성|비틀림 변형|lost motion|스커핑 판정 기준/;   // IMP-033 · 034 · 041 · D-017
(async () => {
  await RS.init(fs.readFileSync(path.join(__dirname, 'vendor', 'rs', 'gear_wasm.wasm')));
  ok(RS.ready(), 'Rust 엔진 적재');
  const designs = [['기본 설계', JSON.parse(JSON.stringify(globalThis.__DESIGN))]];
  { const d = JSON.parse(JSON.stringify(globalThis.__DESIGN)); d.req.Trated = 35; d.req.Tpeak = 70; d.req.Temerg = 105; designs.push(['토크 35 N·m', d]); }
  { const d = JSON.parse(JSON.stringify(globalThis.__DESIGN)); d.loads.kgMode = 'model'; d.loads.posError = d.loads.posError || 10; designs.push(['Kγ 모델', d]); }
  // 교차범위 탐색 조합 (2026-12-03 새 형상 규칙: 중공 보스 · 판 하한 · 니들 덮개) — 캐리어 확정 치수 전달 확인
  { require('./balance-engine.js'); const V2 = require('./recommend-v2.js'), SB = require('./setbased.js');
    const rows = SB.rowsOf(require('./stage-db.js'), JSON.parse(fs.readFileSync(path.join(__dirname, 'setbased-lib.json'), 'utf8')));
    const f = (m, s, p, r, n) => rows.find(q => q.m === m && q.zs === s && q.zp === p && q.zr === r && q.n === n && !q.beta && (m !== 0.6 || q.xs === 0)), st = r => r && [r.m, r.zs, r.zp, r.zr, r.n, r.beta, r.xs, r.xp, r.xr, r.i];
    const a = st(f(0.6, 24, 21, 66, 5)), b = st(f(0.8, 20, 22, 65, 5));
    if (a && b) designs.push(['탐색 조합 292 g', V2.designFromSb({ T: 20, target: 16, D: 90, type: 'sep', brg: 'RAU5005', b: [3, 4.5], st: [a, b], v: { b: [3, 4.5], pin: [4, 4], cw: [4, 11.7] } }, E)]);
    else ok(false, '탐색 조합 행 찾기'); }
  RS.install(E);
  for (const [name, D] of designs) {
    C.ensure(D); C.applyNeedles(D);
    const J = E.analyzeJS(JSON.parse(JSON.stringify(D))), R = E.analyze(D), I = R.engine || {};
    ok(I.name === 'rust' && I.ok, `${name}: Rust 계산 성립 ${I.err || ''}`);
    if (!I.ok) continue;
    const bad = I.diffs.filter(d => !INTENDED.test(d.label));
    ok(bad.length === 0, `${name}: 의도하지 않은 차이 0 (${bad.slice(0, 3).map(d => `${d.label} ${d.js}→${d.rs}`).join(', ')})`);
    const rows = R.rated.rows.filter(r => /^\d-(0-0|0-1|1-1|1-2)$/.test(r.id));
    ok(rows.every(r => { const j = J.rated.rows.find(x => x.id === r.id); return j && Math.abs(r.SH - j.SH) < 1e-6 * j.SH && Math.abs(r.SF - j.SF) < 1e-6 * j.SF; }), `${name}: 정격 SH · SF ${rows.length}행 JS와 일치`);
    ok(R.verdict.length === J.verdict.length && R.verdict.some(v => /적분 온도법/.test(v.k)), `${name}: 판정 ${R.verdict.length}항목 유지 · 스커핑 = 적분 온도법`);
  }
  RS.setMode('js'); { const D = JSON.parse(JSON.stringify(globalThis.__DESIGN)); C.ensure(D); C.applyNeedles(D); ok(E.analyze(D).engine.name === 'js', 'JS 엔진으로 전환'); } RS.setMode('rs');
  console.log(fail ? `rs_engine: ${fail} FAILED` : 'rs_engine: all passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
