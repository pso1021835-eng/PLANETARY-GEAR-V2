// 교차범위 정답 진단: 분기 한정 탐색 → 버킷별 상위 검증 → 정답 상세 제원 · 예측 대비 검증 무게 차이 원인
// 사용: node tools/sb-diag.cjs <T> <i> <Dmax> [S=1] [--k 3]
'use strict';
const path = require('node:path'), fs = require('node:fs'), root = path.resolve(__dirname, '..');
const E = require(path.join(root, 'engine.js')); globalThis.PGD = E;
globalThis.PGDBearings = require(path.join(root, 'bearings.js')); globalThis.PGDCarrier = require(path.join(root, 'carrier-geometry.js'));
require(path.join(root, 'viewer3d.js')); require(path.join(root, 'checks.js'));
const V2 = require(path.join(root, 'recommend-v2.js')), BAL = require(path.join(root, 'balance-engine.js')), SB = require(path.join(root, 'setbased.js'));
const db = require(path.join(root, 'stage-db.js')), lib = JSON.parse(fs.readFileSync(path.join(root, 'setbased-lib.json'), 'utf8'));
const a = process.argv.slice(2), num = a.filter((x, j) => !x.startsWith('--') && !isNaN(+x) && !(j > 0 && a[j - 1].startsWith('--'))).map(Number);
const [T = 20, I = 16, OD = 90, S = 1] = num, K = (() => { const j = a.indexOf('--k'); return j >= 0 ? +a[j + 1] : 3; })();
const mk = n => { const D = E.defaultDesign(); D.config.stages = n; D.config.sharedRing = false; D.stages = Array.from({ length: n }, () => structuredClone(D.stages[0])); D.stages.forEach(s => { s.grade = 6; });
  D.materials = Array.from({ length: n }, () => D.materials.slice(0, 3)).flat();
  Object.assign(D.req, { Trated: T, Tpeak: 2 * T, Temerg: 3 * T, s0: 1, ratio: I, Dmax: OD, Lmax: 150, lifeH: 20000, rpm: 2000, ext: { Fr: 4 * T, Fa: 1.5 * T, M: 0.5 * T }, duty: [{ torque: 100, time: 100, rpm: 0, mode: 'rated' }] });
  D.loads.kgMode = 'agma'; D.loads.KA = 1.25; return D; };
const env = { E, C: globalThis.PGDChecks, PG: globalThis.PGD3D, V2, BAL, base1: mk(1), rpm: 2000 };
const req = Object.assign(structuredClone(mk(2).req), { Dmax: OD, Lmax: 150 });
const brgAll = globalThis.PGDBearings.crossRoller.filter(b => b.C0 > 0 && b.D <= OD).map(b => ({ b, lim: V2.evaluateBearingLimits(b, req) })).filter(x => x.lim.extOk);
const rows = SB.rowsOf(db, lib), spec = { T, i: I, D: OD, S, k: 0.92 };
const bb = SB.solveBB(env, rows, spec, { bearings: brgAll });
console.log(`탐색 ${(bb.ms / 1000).toFixed(0)} s · 파레토 베어링 ${bb.pool.length} · 2단 시험 ${bb.tested} 성립 ${bb.ok2}`);
const build = x => { const bE = brgAll.find(o => (o.b.model || o.b.name) === x.brg); const c2 = { beta: x.a.beta, type: x.type, bearing: bE.b, lim: bE.lim, stages: [x.a, x.b].map(r => ({ m: r.m, s: r.zs, p: r.zp, R: r.zr, n: r.n, beta: r.beta, ratio: r.i, profile: { xs: r.xs, xp: r.xp, xr: r.xr } })) };
  const D = V2.buildDesign(mk(2), { ratio: I, OD, H: 150, hollow: null }, c2, [x.b1, x.b2], { grade: 6 }, E); D.stages.forEach((st, i) => { st.carrier = st.carrier || {}; st.carrier.groove = null; st.carrier.axialClearance = null; if (i > 0 && st.sunBearing == null) st.sunBearing = 'auto'; }); return D; };
const ver = [];
for (const [k, arr] of Object.entries(bb.byBucket)) for (const x of arr.slice(0, K)) { const D = build(x), bal = BAL.balance(D, env); ver.push({ k, x, bal, D0: D }); }
const okv = ver.filter(v => v.bal.ok && v.bal.feasible).sort((p, q) => p.bal.mass - q.bal.mass);
console.log('버킷별 검증 최선:'); for (const k of Object.keys(bb.byBucket)) { const v = okv.find(y => y.k === k); console.log(`  ${k}: ${v ? (v.bal.mass * 1000).toFixed(0) + ' g (예측 ' + v.x.total.toFixed(0) + ' g)' : '성립 없음'}`); }
const w = okv[0]; if (!w) { console.log('성립 없음'); process.exit(0); }
const D = w.bal.D, R = w.bal.R, L = globalThis.PGD3D.layout(R, D), f = (v, d = 2) => (+v).toFixed(d);
console.log(`\n정답 ${(w.bal.mass * 1000).toFixed(1)} g · 토크 밀도 ${(T / w.bal.mass).toFixed(1)} N·m/kg · ${w.k} · 출력 베어링 ${D.outBearing.model} (d${D.outBearing.d} × D${D.outBearing.D} × B${D.outBearing.B}, 어깨 ds ${D.outBearing.innerShoulderD})`);
D.stages.forEach((st, i) => { const c = R.ctx.stages[i].carrier, g = R.ctx.stages[i].geo, N = D.needle[i], sz = (D.sizing?.stages || []).find(s => s.stage === i + 1) || {};
  console.log(`  ${i + 1}단: m${st.m} β${st.beta} Z ${st.s}/${st.p}/${st.r}×${st.n} 전위 ${f(st.xs, 3)}/${f(st.xp, 3)}/${f(st.xr, 3)} · 치폭 ${st.b} · 핀 Ø${st.pin.d}(${st.pin.type === 'single' ? '편단' : '양단'}) · 니들 Ø${N.Dw}×${N.Lw ?? st.b} · 유성 구멍 Ø${f(g.rims[1].diameter)} · 림 ${f((g.parts[1].df - g.rims[1].diameter) / 2)} mm`);
  console.log(`        캐리어: 폭 ${f(c.width)} · 판 ${f(c.wall)} × ${c.plates.length} · 외경 Ø${f(c.outerD)} (니들 덮개 Ø${f(c.needleCover)})${c.boss ? ` · 보스 Ø${f(c.bossD)} × ${f(c.bossT)} 벽 ${f(c.slabs.find(s => s.bossRing)?.outer - c.slabs.find(s => s.bossRing)?.inner || 0)}` : ''}${c.sunSeat ? ` · 썬 지지 ${c.sunSeat.model} 자리 z ${f(c.sunSeat.z[0], 1)}~${f(c.sunSeat.z[1], 1)}` : ''}`);
  console.log(`        링: 피치원 Ø${f(g.parts[2].d)} · 외경 Ø${f(g.rims[2].diameter)} · 살두께 ${f((g.rims[2].diameter - g.parts[2].df) / 2)} mm`);
  console.log(`        물림률 εα 외접 ${f(g.meshes[0].ea)} · 내접 ${f(g.meshes[1].ea)} · 이끝 두께 썬/유성/링 ${g.parts.map(p => f(p.tipThickness / p.m)).join('/')} m (하한 0.4 m)`); });
console.log(`  외형 Ø${f(w.bal.OD, 1)} · 이용률 최대 ${f(w.bal.U.maxU)} (${w.bal.U.gov.part} ${w.bal.U.gov.mode}) · 기어 ${f(w.bal.U.gearU)} 베어링(순서용) ${f(w.bal.U.brgOrderU)} 구조 ${f(w.bal.U.strU)}`);
// 예측 대비 검증 무게
const grp = p => /^[SPRC]1|1단/.test(p.name) ? '1단' : /출력베어링/.test(p.name) ? '출력 베어링' : '2단';
const bomV = w.bal.bom, bom0 = BAL.evaluate(w.D0, env).bom;
const sum = (bom, g) => bom.filter(p => grp(p) === g).reduce((s, p) => s + p.mass * (p.qty || 1) * 1000, 0);
console.log(`\n예측 ${w.x.total.toFixed(1)} g (1단 라이브러리 ${w.x.fa.M.toFixed(1)} + 2단 실계산 ${w.x.fb.M.toFixed(1)}) → 재조정 전 ${(bom0.reduce((s, p) => s + p.mass * (p.qty || 1), 0) * 1000).toFixed(1)} g → 검증 ${(w.bal.mass * 1000).toFixed(1)} g`);
for (const g of ['1단', '2단', '출력 베어링']) console.log(`  ${g}: 재조정 전 ${sum(bom0, g).toFixed(1)} g → 검증 ${sum(bomV, g).toFixed(1)} g`);
console.log('  부품별 (재조정 전 → 검증):'); bomV.forEach(p => { const q = bom0.find(o => o.name.replace(/\(.*\)/, '') === p.name.replace(/\(.*\)/, '')) || bom0.find(o => o.id === p.id); console.log(`    ${p.name.replace(/\(.*\)/, '').trim().padEnd(16)} ${q ? (q.mass * (q.qty || 1) * 1000).toFixed(1) : '—'} → ${(p.mass * (p.qty || 1) * 1000).toFixed(1)} g`); });
console.log('  밸런스 과정:', w.bal.log.join(' | '));
