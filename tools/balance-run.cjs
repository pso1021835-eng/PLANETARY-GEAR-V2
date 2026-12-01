// 토크 밸런스 엔진 실행: node tools/balance-run.cjs <T> <감속비> <최대외경> [exhaustive]
'use strict';
const path = require('node:path'), root = path.resolve(__dirname, '..');
const E = require(path.join(root, 'engine.js')); globalThis.PGD = E;
globalThis.PGDBearings = require(path.join(root, 'bearings.js')); globalThis.PGDCarrier = require(path.join(root, 'carrier-geometry.js'));
require(path.join(root, 'viewer3d.js')); require(path.join(root, 'checks.js'));
const V2 = require(path.join(root, 'recommend-v2.js')), DB = require(path.join(root, 'stage-db.js')), B = require(path.join(root, 'balance-engine.js'));
const env = { E, C: globalThis.PGDChecks, PG: globalThis.PGD3D, bearings: globalThis.PGDBearings.crossRoller, V2, stageDB: DB };
const T = +(process.argv[2] || 20), ratio = +(process.argv[3] || 16), OD = +(process.argv[4] || 90);
const base = () => { const D = E.defaultDesign(); D.config.stages = 2; D.config.sharedRing = false; D.stages = [structuredClone(D.stages[0]), structuredClone(D.stages[0])]; D.stages.forEach(s => { s.grade = 6; });
  D.materials = [...D.materials.slice(0, 3), ...D.materials.slice(0, 3)];
  Object.assign(D.req, { Trated: T, Tpeak: 2 * T, Temerg: 3 * T, s0: 1, ratio, Dmax: OD, Lmax: 150, lifeH: 20000, rpm: 2000, ext: { Fr: 4 * T, Fa: 1.5 * T, M: 0.5 * T }, duty: [{ torque: 100, time: 100, rpm: 0, mode: 'rated' }] });
  D.loads.kgMode = 'agma'; D.loads.KA = 1.25; return D; };
const show = r => `${Math.round(r.mass * 1000)} g · Ø${r.OD.toFixed(0)}×${r.H.toFixed(0)} · ${r.type} · ${r.stages.map(s => `m${s.m} ${s.s}/${s.p}/${s.R}×${s.n} b${s.b} 핀${s.pin}`).join(' + ')} · ${r.bearing.model} · 한계 ${r.cap.toFixed(1)} N·m · 지배 ${r.U.gov.part} ${r.U.gov.mode} · U 기어 ${r.U.gearU.toFixed(2)} 베어링 ${r.U.brgU.toFixed(2)} 구조 ${r.U.strU.toFixed(2)}`;
(async () => {
  let last = -1;
  const out = await B.solve(base(), { T, ratio, OD, H: 0, hollow: null, ring: 'any', helix: 'any', shift: 'any' }, env, { exhaustive: process.argv[5] === 'exhaustive', answerOnly: process.argv[6] === 'only', onProgress: p => { if (p.pct >= last + 10) { last = p.pct; process.stdout.write(` ${p.pct}%`); } } });
  console.log('\n조합', out.answer.pairs, '평가', out.answer.evaluated, '해석', out.answer.evals, '성립', out.answer.found, (out.answer.ms / 1000).toFixed(0) + ' s');
  if (!out.answer.ok) { console.log(out.answer.why, out.answer.fails); return; }
  out.answer.best.slice(0, 5).forEach((r, i) => console.log(i === 0 ? '정답' : ' ' + (i + 1) + '위', show(r)));
  console.log('균형 과정:', out.answer.best[0].log.join(' / '));
  console.log('이용률:', out.answer.best[0].parts.map(p => `${p.part} ${p.mode} ${p.U.toFixed(2)}`).join(' · '));
  out.tradeoffs.forEach(t => console.log('타협', t.label, t.same ? '= 정답과 같음' : t.none ? '없음 ' + t.why : `+${t.massPct.toFixed(1)} % 무게 · ${t.volPct >= 0 ? '+' : ''}${t.volPct.toFixed(1)} % 부피 → ${show(t.row)}`));
})();
