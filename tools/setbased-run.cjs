// 집합 기반 설계 실행: 베어링 맞춤 풀이(STEP C) + 설명(STEP D) + 기존 엔진 전체 해석 검증
// 사용: node tools/setbased-run.cjs <T> <감속비> <최대외경> [S=1] [k=0.92] [--verify N] [--grid] [--lib-only] [--nbrg 2] [--per 4]
'use strict';
const path = require('node:path'), fs = require('node:fs'), root = path.resolve(__dirname, '..');
const E = require(path.join(root, 'engine.js')); globalThis.PGD = E;
globalThis.PGDBearings = require(path.join(root, 'bearings.js')); globalThis.PGDCarrier = require(path.join(root, 'carrier-geometry.js'));
require(path.join(root, 'viewer3d.js')); require(path.join(root, 'checks.js'));
const V2 = require(path.join(root, 'recommend-v2.js')), BAL = require(path.join(root, 'balance-engine.js')), SB = require(path.join(root, 'setbased.js'));
const db = require(path.join(root, 'stage-db.js')), lib = JSON.parse(fs.readFileSync(path.join(root, 'setbased-lib.json'), 'utf8'));
const args = process.argv.slice(2), flagV = f => { const j = args.indexOf(f); return j >= 0 ? +args[j + 1] : null; };
const num = args.filter((a, j) => !a.startsWith('--') && !isNaN(+a) && !(j > 0 && args[j - 1].startsWith('--'))).map(Number);
const [T = 20, I = 16, OD = 90, S = 1, k = 0.92] = num, NV = flagV('--verify') || 0;
const spec = { T, i: I, D: OD, S, k };
// 기준 설계(1단 · 2단) — 사이트 기본과 같은 기준: 6급 · KA 1.25 · 20,000 h · 입력 2000 rpm · 외력 Fr 4T · Fa 1.5T · M 0.5T
const mk = n => { const D = E.defaultDesign(); D.config.stages = n; D.config.sharedRing = false; D.stages = Array.from({ length: n }, () => structuredClone(D.stages[0])); D.stages.forEach(s => { s.grade = 6; });
  D.materials = Array.from({ length: n }, () => D.materials.slice(0, 3)).flat();
  Object.assign(D.req, { Trated: T, Tpeak: 2 * T, Temerg: 3 * T, s0: 1, ratio: I, Dmax: OD, Lmax: 150, lifeH: 20000, rpm: 2000, ext: { Fr: 4 * T, Fa: 1.5 * T, M: 0.5 * T }, duty: [{ torque: 100, time: 100, rpm: 0, mode: 'rated' }] });
  D.loads.kgMode = 'agma'; D.loads.KA = 1.25; return D; };
const base2 = mk(2), base1 = mk(1);
const req = Object.assign(structuredClone(base2.req), { Dmax: OD, Lmax: 150 });
const brgAll = globalThis.PGDBearings.crossRoller.filter(b => b.C0 > 0 && b.D <= OD).map(b => ({ b, lim: V2.evaluateBearingLimits(b, req) })).filter(x => x.lim.extOk).sort((x, y) => (x.b.mass || 9) - (y.b.mass || 9));
const env = { E, C: globalThis.PGDChecks, PG: globalThis.PGD3D, V2, BAL, base1, rpm: 2000 };
const rows = SB.rowsOf(db, lib);
const name = x => `${x.type === 'sep' ? '링 분리' : '링 공유'} · ${x.n3 ? '유성 3' : '유성 4~5'}`;
const show = x => `${x.mass.toFixed(0)} g · ${x.density.toFixed(1)} N·m/kg · Ø${x.OD.toFixed(0)} · i ${x.ratio.toFixed(2)} · ${name(x)} · 1단 m${x.a.m} ${x.a.zs}/${x.a.zp}/${x.a.zr}×${x.a.n} b${x.b1} · 2단 m${x.b.m} ${x.b.zs}/${x.b.zp}/${x.b.zr}×${x.b.n} b${x.b2}${x.brg ? ' · ' + x.brg : ''} · 기어 여유 ${x.X.toFixed(2)} 베어링 ${x.Y.toFixed(2)} 구조 ${x.Z.toFixed(2)}`;
console.log('스펙', JSON.stringify(spec), '· 출력 베어링 후보(가벼운 순):', brgAll.slice(0, 4).map(x => `${x.b.model} d${x.b.d}/D${x.b.D} ${Math.round((x.b.mass || 0) * 1000)} g`).join(', '));
let res;
if (args.includes('--lib-only')) { res = SB.solve(rows, spec); console.log('라이브러리만 (출력단 근사):'); }
else if (args.includes('--bb')) {
  const bb = SB.solveBB(env, rows, spec, { bearings: brgAll });
  console.log(`분기 한정 탐색 ${(bb.ms / 1000).toFixed(1)} s · 파레토 베어링 ${bb.pool.length}종 중 ${bb.bearingsSeen}종 탐색 · 2단 시험 ${bb.tested} 성립 ${bb.ok2} · 닫힌 버킷 ${bb.closed.join(', ') || '없음'}`);
  console.log('  베어링 하한 순서:', bb.pool.slice(0, 10).map(p => `${p.model} ${p.LB} g`).join(' · '));
  for (const [k, x] of Object.entries(bb.bucketBest)) console.log(`  버킷 ${k}: ${x.total.toFixed(0)} g · ${x.brg} · 1단 m${x.a.m} ${x.a.zs}/${x.a.zp}/${x.a.zr}×${x.a.n} b${x.b1} · 2단 m${x.b.m} ${x.b.zs}/${x.b.zp}/${x.b.zr}×${x.b.n} b${x.b2}`);
  res = { ...bb, byClass: {}, count: bb.list.length };
  // 버킷마다 상위 K개 검증 대상으로
  const K = flagV('--k') || 5, pick = []; for (const arr of Object.values(bb.byBucket)) pick.push(...arr.slice(0, K)); res.list = pick.sort((p, q) => p.total - q.total); res.bearing = null;
}
else {
  // 출력 베어링: 내경마다 가장 가벼운 것 하나씩 (베어링 자체 무게만 보면 큰 내경 · 큰 링으로 끌려감 — 기존 엔진 비교에서 확인)
  const perBore = []; for (const x of brgAll) if (!perBore.some(y => y.b.d === x.b.d)) perBore.push(x);
  const bf = SB.solveBearingFirst(env, rows, spec, { bearings: perBore, nBrg: flagV('--nbrg') || 8, perBucket: flagV('--per') || 4 });
  console.log(`베어링 맞춤 풀이 ${(bf.ms / 1000).toFixed(1)} s · 출력단 재계산 약 ${bf.evals}회`);
  bf.perBearing.forEach(r => console.log(`  ${r.bearing.model}: 2단 후보 ${r.tested}개 중 성립 ${r.okStage2} · 조합 ${r.count} · 최선 ${r.best ? r.best.mass.toFixed(0) + ' g' : '없음'} · 2단 탈락 ${Object.entries(r.stage2Fails).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, n]) => `${w} ${n}`).join(' · ')}`));
  res = bf.res;
}
if (!res || !res.best) { console.log('성립 없음'); process.exit(0); }
console.log('정답 ', show(res.best), '(무게 = 기어 · 핀 · 니들 · 캐리어 + 출력단 보스 · 출력 베어링)');
for (const x of Object.values(res.byClass)) console.log('구조 ', name(x).padEnd(14), `+${((x.mass / res.best.mass - 1) * 100).toFixed(1)} %`, '·', show(x));
{ const ex = SB.explain(rows, res, res.best); console.log('설명 (STEP D):'); console.log('  왜 정답인가 :', ex.oneLiner); console.log('  지배 병목   :', ex.dominant.part, '이용률', ex.dominant.U.toFixed(2), '· 태그', ex.tags.join(','));
  console.log('  이용률 순위 :', ex.items.slice(0, 4).map(it => `${it.part} ${it.U.toFixed(2)}`).join(' · '));
  if (ex.vsNext) console.log('  다음 후보   :', ex.vsNext); if (ex.vsLighter) console.log('  더 가벼운 안:', ex.vsLighter); console.log('  더 작은 안  :', ex.vsSmaller); if (ex.vsStronger) console.log('  더 튼튼한 안:', ex.vsStronger); }
console.log('후보 상위 5:'); res.list.slice(0, 5).forEach((x, n) => console.log(`  ${n + 1}. ${show(x)}`));
if (NV > 0) {
  console.log(`검증 (기존 엔진 2단 전체 해석 → 기존 밸런스 재조정, 상위 ${NV}개):`);
  const verified = []; let n = 0;
  for (const x of res.list) { if (n >= NV) break; n++;
    const bE = (x.brg && brgAll.find(o => (o.b.model || o.b.name) === x.brg)) || (res.bearing && brgAll.find(o => o.b === res.bearing)) || brgAll.find(o => o.b.d + 1.2 <= x.b.m * x.b.zr - 0.6); if (!bE) { console.log(`  ${n}. 출력 베어링 맞춤 없음`); continue; }
    const c2 = { beta: x.a.beta, type: x.type, bearing: bE.b, lim: bE.lim, stages: [x.a, x.b].map(r => ({ m: r.m, s: r.zs, p: r.zp, R: r.zr, n: r.n, beta: r.beta, ratio: r.i, profile: { xs: r.xs, xp: r.xp, xr: r.xr } })) };
    let D; try { D = V2.buildDesign(base2, { ratio: I, OD, H: 150, hollow: null }, c2, [x.b1, x.b2], { grade: V2.RULE.grade }, E); } catch (e) { console.log(`  ${n}. 설계 생성 실패 ${e.message}`); continue; }
    D.stages.forEach((st, i) => { st.carrier = st.carrier || {}; st.carrier.groove = null; st.carrier.axialClearance = null; if (i > 0 && st.sunBearing == null) st.sunBearing = 'auto'; });
    const ev0 = BAL.evaluate(D, env); if (!ev0.ok) { console.log(`  ${n}. 해석 실패 ${ev0.why}`); continue; }
    const bal = BAL.balance(D, env), ok = bal.ok && bal.feasible, U = bal.U || ev0.U, mass = (bal.mass ?? ev0.mass) * 1000;
    verified.push({ n, x, ok, mass });
    const g0 = ev0.U.gov;
    console.log(`  ${n}. 예측 ${x.mass.toFixed(0)} g (b ${x.b1}/${x.b2}) | 그대로: 최대 이용률 ${ev0.U.maxU.toFixed(2)} (${g0.part} ${g0.mode}) · ${(ev0.mass * 1000).toFixed(0)} g | 재조정 후: ${ok ? '성립' : '불가 — ' + (bal.why || '').slice(0, 44)} ${mass.toFixed(0)} g · b ${(bal.D ? bal.D.stages.map(s => s.b) : []).join('/')} · 기어 ${U.gearU.toFixed(2)} 베어링 ${U.brgU.toFixed(2)} 구조 ${U.strU.toFixed(2)}`); }
  const okv = verified.filter(v => v.ok).sort((p, q) => p.mass - q.mass);
  console.log(okv.length ? `검증 정답: 예측 ${okv[0].n}위 → ${okv[0].mass.toFixed(0)} g (${okv.length}/${verified.length}개 성립)` : `검증 성립 0/${verified.length}`);
}
