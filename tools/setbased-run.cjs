// 집합 기반 설계 실행 (STEP C) + 기존 엔진 전체 해석 검증
// 사용: node tools/setbased-run.cjs <T> <감속비> <최대외경> [S=1] [k=0.92] [--verify N] [--grid]
'use strict';
const path = require('node:path'), fs = require('node:fs'), root = path.resolve(__dirname, '..');
const E = require(path.join(root, 'engine.js')); globalThis.PGD = E;
globalThis.PGDBearings = require(path.join(root, 'bearings.js')); globalThis.PGDCarrier = require(path.join(root, 'carrier-geometry.js'));
require(path.join(root, 'viewer3d.js')); require(path.join(root, 'checks.js'));
const V2 = require(path.join(root, 'recommend-v2.js')), BAL = require(path.join(root, 'balance-engine.js')), SB = require(path.join(root, 'setbased.js'));
const db = require(path.join(root, 'stage-db.js')), lib = JSON.parse(fs.readFileSync(path.join(root, 'setbased-lib.json'), 'utf8'));
const args = process.argv.slice(2), num = args.filter((a, j) => !a.startsWith('--') && !isNaN(+a) && !(j > 0 && args[j - 1] === '--verify')).map(Number);
const [T = 20, I = 16, OD = 90, S = 1, k = 0.92] = num, vi = args.indexOf('--verify'), NV = vi >= 0 ? +args[vi + 1] : 0;
const env = { E, C: globalThis.PGDChecks, PG: globalThis.PGD3D, V2 };
const t0 = Date.now(); const rows = SB.rowsOf(db, lib); const t1 = Date.now();
const spec = { T, i: I, D: OD, S, k };
const res = SB.solve(rows, spec); const t2 = Date.now();
const name = x => `${x.type === 'sep' ? '링 분리' : '링 공유'} · ${x.n3 ? '유성 3' : '유성 4~5'}`;
const show = x => `${x.mass.toFixed(0)} g · ${x.density.toFixed(1)} N·m/kg · Ø${x.OD.toFixed(0)} · i ${x.ratio.toFixed(2)} · ${name(x)} · 1단 m${x.a.m} ${x.a.zs}/${x.a.zp}/${x.a.zr}×${x.a.n} b${x.b1} · 2단 m${x.b.m} ${x.b.zs}/${x.b.zp}/${x.b.zr}×${x.b.n} b${x.b2} · 기어 여유 ${x.X.toFixed(2)} 베어링 ${x.Y.toFixed(2)} 구조 ${x.Z.toFixed(2)}`;
console.log(`라이브러리 ${rows.length}행 (${t1 - t0} ms) · 풀이 ${t2 - t1} ms · 외경 통과 단 ${res.cand} · 성립 조합 ${res.count}`);
console.log('스펙', JSON.stringify(spec), '(무게 = 기어 · 핀 · 니들 · 캐리어 판, 출력 베어링 · 보스 제외)');
if (!res.best) { console.log('성립 없음', res.fails); process.exit(0); }
console.log('정답 ', show(res.best));
for (const [kk, x] of Object.entries(res.byClass)) console.log('구조 ', name(x).padEnd(14), `+${((x.mass / res.best.mass - 1) * 100).toFixed(1)} %`, '·', show(x));
{ const ex = SB.explain(rows, res, res.best); console.log('설명 (STEP D):'); console.log('  왜 정답인가 :', ex.oneLiner); console.log('  지배 병목   :', ex.dominant.part, '이용률', ex.dominant.U.toFixed(2), '· 태그', ex.tags.join(',')); console.log('  이용률 순위 :', ex.items.slice(0, 4).map(it => `${it.part} ${it.U.toFixed(2)}`).join(' · '));
  if (ex.vsNext) console.log('  다음 후보   :', ex.vsNext); if (ex.vsLighter) console.log('  더 가벼운 안:', ex.vsLighter); console.log('  더 작은 안  :', ex.vsSmaller); if (ex.vsStronger) console.log('  더 튼튼한 안:', ex.vsStronger); }
console.log('후보 상위 5:'); res.list.slice(0, 5).forEach((x, n) => console.log(`  ${n + 1}. ${show(x)}`));
const t3 = Date.now(); const sens = SB.sensitivity(rows, spec); const t4 = Date.now();
console.log(`타협 비용 (${t4 - t3} ms):`); sens.rows.forEach(r => console.log(`  ${r.label.padEnd(16)} ${r.none ? '성립 없음' : (r.pct >= 0 ? '+' : '') + r.pct.toFixed(1) + ' %  (' + r.mass.toFixed(0) + ' g)'}`));
console.log('  발목 조건:', sens.binding.length ? sens.binding.join(' · ') : '(없음 — 단 용량 · 감속비 조합이 결정)');
if (args.includes('--grid')) { const Ds = [60, 70, 80, 90, 100, 110], Is = [10, 16, 25, 35]; const t5 = Date.now(); const g = SB.grid(rows, spec, Ds, Is);
  console.log(`외경 × 감속비 지도 (최고 토크 밀도 N·m/kg, ${Date.now() - t5} ms)`); console.log('   i \ Ø ' + Ds.map(d => String(d).padStart(6)).join(''));
  g.forEach((row, j) => console.log(`  ${String(Is[j]).padStart(5)}   ` + row.map(c => c ? c.density.toFixed(0).padStart(6) : '     -').join(''))); }
if (NV > 0) {
  // 검증: 상위 N개를 2단 전체 설계로 만들어 기존 엔진 전체 해석 (출력 베어링 = 외력 조건 통과 중 가장 가벼운 것, 보스 내경 맞춤)
  const base = (() => { const D = E.defaultDesign(); D.config.stages = 2; D.config.sharedRing = false; D.stages = [structuredClone(D.stages[0]), structuredClone(D.stages[0])]; D.stages.forEach(s => { s.grade = 6; });
    D.materials = [...D.materials.slice(0, 3), ...D.materials.slice(0, 3)];
    Object.assign(D.req, { Trated: T, Tpeak: 2 * T, Temerg: 3 * T, s0: 1, ratio: I, Dmax: OD, Lmax: 150, lifeH: 20000, rpm: 2000, ext: { Fr: 4 * T, Fa: 1.5 * T, M: 0.5 * T }, duty: [{ torque: 100, time: 100, rpm: 0, mode: 'rated' }] });
    D.loads.kgMode = 'agma'; D.loads.KA = 1.25; return D; })();
  const req = Object.assign(structuredClone(base.req), { Dmax: OD, Lmax: 150 });
  const brgAll = globalThis.PGDBearings.crossRoller.filter(b => b.C0 > 0 && b.D <= OD).map(b => ({ b, lim: V2.evaluateBearingLimits(b, req) })).filter(x => x.lim.extOk).sort((x, y) => (x.b.mass || 9) - (y.b.mass || 9));
  console.log(`검증 (기존 엔진 전체 해석, 상위 ${NV}개):`);
  const seen = new Set(); let n = 0; const verified = [];
  for (const x of res.list) { if (n >= NV) break; const key = `${x.a.idx}|${x.b.idx}|${x.type}`; if (seen.has(key)) continue; seen.add(key); n++;
    const ringDa = x.b.m * x.b.zr, bE = brgAll.find(o => o.b.d + 1.2 <= ringDa - 0.6); if (!bE) { console.log(`  ${n}. 출력 베어링 맞춤 없음`); continue; }
    const c2 = { beta: x.a.beta, type: x.type, bearing: bE.b, lim: bE.lim, stages: [x.a, x.b].map(r => ({ m: r.m, s: r.zs, p: r.zp, R: r.zr, n: r.n, beta: r.beta, ratio: r.i, profile: { xs: r.xs, xp: r.xp, xr: r.xr } })) };
    let D; try { D = V2.buildDesign(base, { ratio: I, OD, H: 150, hollow: null }, c2, [x.b1, x.b2], { grade: V2.RULE.grade }, E); } catch (e) { console.log(`  ${n}. 설계 생성 실패 ${e.message}`); continue; }
    D.stages.forEach((st, i) => { st.carrier = st.carrier || {}; st.carrier.groove = null; st.carrier.axialClearance = null; if (i > 0 && st.sunBearing == null) st.sunBearing = 'auto'; });
    const ev0 = BAL.evaluate(D, env); if (!ev0.ok) { console.log(`  ${n}. 해석 실패 ${ev0.why}`); continue; }
    // 국소 재조정: 기존 밸런스(치폭 · 핀 · 캐리어 판)로 실제 조립 조건에 맞춤
    const bal = BAL.balance(D, env); const ev = bal.ok && bal.U ? { mass: bal.mass ?? ev0.mass, OD: bal.OD ?? ev0.OD, U: bal.U, hard: bal.hard || [], bom: bal.bom || ev0.bom } : ev0;
    verified.push({ n, x, pred: x.mass, mass0: ev0.mass * 1000, mass: ev.mass * 1000, ok: bal.ok && bal.feasible, why: bal.why, OD: ev.OD, U: ev.U, b: bal.D ? bal.D.stages.map(s => s.b) : [] });
    const ob = (ev.bom || ev0.bom).filter(p => /출력베어링/.test(p.name)).reduce((s, p) => s + p.mass * (p.qty || 1), 0) * 1000;
    const g = ev.U.gov, g0 = ev0.U.gov, v = verified[verified.length - 1];
    console.log(`  ${n}. 예측 ${x.mass.toFixed(0)} g (b ${x.b1}/${x.b2}) | 그대로 해석: 이용률 ${ev0.U.maxU.toFixed(2)} (${g0.part} ${g0.mode}) | 재조정 후: ${v.ok ? '성립' : '불가 — ' + (v.why || '').slice(0, 40)} ${v.mass.toFixed(0)} g (출력 베어링 ${ob.toFixed(0)} g 포함) · b ${v.b.join('/')} · Ø${ev.OD.toFixed(0)} · 기어 ${ev.U.gearU.toFixed(2)} 베어링 ${ev.U.brgU.toFixed(2)} 구조 ${ev.U.strU.toFixed(2)}`); }
  const okv = verified.filter(v => v.ok).sort((p, q) => p.mass - q.mass);
  if (okv.length) { const w = okv[0]; console.log(`검증 정답: ${w.n}번 후보 ${w.mass.toFixed(0)} g (예측 순위 ${w.n} · ${okv.length}/${verified.length}개 성립 · 예측 대비 무게 +${(w.mass - w.pred).toFixed(0)} g, 이 중 출력 베어링 · 보스는 라이브러리 밖)`); }
}
