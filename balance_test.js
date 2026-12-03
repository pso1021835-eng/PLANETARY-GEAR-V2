// 토크 밸런스 엔진 회귀: 이용률 표 구성 · 균형 계산이 성립하고 과잉을 줄이는지
const E = require('./engine.js'); globalThis.PGD = E; globalThis.PGDBearings = require('./bearings.js'); globalThis.PGDCarrier = require('./carrier-geometry.js');
require('./viewer3d.js'); require('./checks.js'); globalThis.window = globalThis; require('./design-v2.js');
const B = require('./balance-engine.js'), env = { E, C: globalThis.PGDChecks, PG: globalThis.PGD3D };
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
const D = JSON.parse(JSON.stringify(globalThis.__DESIGN));
const ev = B.evaluate(D, env);
ok(ev.ok, '기본 설계 평가');
ok(ev.U.rows.length >= 20 && ['gear', 'bearing', 'structure'].every(c => ev.U.rows.some(r => r.cls === c)), `이용률 표 ${ev.U.rows.length}행 (기어 · 베어링 · 구조 포함)`);
ok(Math.abs(ev.U.Tlim - ev.R.reducerCap) / ev.R.reducerCap < 0.08, `지배 한계 토크 ${ev.U.Tlim.toFixed(2)} ≈ 엔진 허용 정격 ${ev.R.reducerCap.toFixed(2)} (환산 오차 8 % 이내)`);
const r = B.balance(D, env);
ok(r.ok && r.feasible, '균형 계산 성립');
ok(r.U.maxU <= 1 + 1e-9 && r.U.gearU >= 0.9, `지배 이용률 ${r.U.gearU.toFixed(2)} (0.90~1.00)`);
ok(Math.max(r.U.brgOrderU, r.U.strU) <= Math.max(0.7, r.U.gearU * B.RULE.orderMargin) + 1e-9 && r.U.brgU <= 1 + 1e-9, `파손 순서: 베어링(니들 수명 제외) ${r.U.brgOrderU.toFixed(2)} · 구조 ${r.U.strU.toFixed(2)} ≤ 기어 × 0.92, 니들 수명 ≤ 1 (2026-12-03 규칙)`);
ok(r.mass <= ev.mass + 1e-9, `질량 ${Math.round(ev.mass * 1000)} → ${Math.round(r.mass * 1000)} g (늘지 않음)`);
console.log(fail ? `balance: ${fail} FAILED` : 'balance: all passed'); process.exit(fail ? 1 : 0);
