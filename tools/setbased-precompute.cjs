// 교차범위(집합 기반) 사이트용 미리 계산: 토크 T · 요구 여유 S 하나에 대해 감속비 8~40 (1 단위) 전부 풀고 상위 조합을 전체 해석으로 검증
// 사용: node tools/setbased-precompute.cjs <T> <S> [--only i]   → tools/_sb/pre/T<T>_S<S>.json
//       node tools/setbased-precompute.cjs --merge              → data/sb/T<T>.json (S 1.0 · 1.2 · 1.4 묶음) + data/sb/index.json
'use strict';
const path = require('node:path'), fs = require('node:fs'), root = path.resolve(__dirname, '..');
const outDir = path.join(__dirname, '_sb', 'pre'); fs.mkdirSync(outDir, { recursive: true });
const fin = Number.isFinite;
if (process.argv.includes('--merge')) {
  const by = {};
  for (const f of fs.readdirSync(outDir)) { const m = f.match(/^T([\d.]+)_S([\d.]+)(_r\d+-\d+)?\.json$/); if (!m) continue; const L = ((by[m[1]] = by[m[1]] || {})[m[2]] = by[m[1]][m[2]] || {}); Object.assign(L, JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8'))); }   // 감속비 구간 조각(_r) 합치기
  const dst = path.join(root, 'data', 'sb'); fs.mkdirSync(dst, { recursive: true }); const index = [];
  for (const [T, layers] of Object.entries(by)) { const body = JSON.stringify({ schema: 'pgd-sb-pre/1', T: +T, k: 0.92, ratioTol: 1, layers }); fs.writeFileSync(path.join(dst, `T${T}.json`), body); index.push({ T: +T, S: Object.keys(layers).map(Number).sort(), kb: Math.round(body.length / 1024) }); }
  index.sort((a, b) => a.T - b.T); fs.writeFileSync(path.join(dst, 'index.json'), JSON.stringify({ generatedAt: new Date().toISOString(), basis: '6급 · KA 1.25 · 20,000 h · 입력 2000 rpm · 외력 Fr 4T · Fa 1.5T · M 0.5T · 기어 우선 k 0.92 · 감속비 ±1 %', files: index }));
  console.log(index.map(x => `T${x.T}: S ${x.S.join('/')} · ${x.kb} KB`).join('\n')); process.exit(0);
}
const E = require(path.join(root, 'engine.js')); globalThis.PGD = E;
globalThis.PGDBearings = require(path.join(root, 'bearings.js')); globalThis.PGDCarrier = require(path.join(root, 'carrier-geometry.js'));
require(path.join(root, 'viewer3d-v2.js')); require(path.join(root, 'checks.js'));
const V2 = require(path.join(root, 'recommend-v2.js')), BAL = require(path.join(root, 'balance-engine.js')), SB = require(path.join(root, 'setbased.js'));
const RS = require(path.join(root, 'rs-engine.js'));
const db = require(path.join(root, 'stage-db.js')), lib = JSON.parse(fs.readFileSync(path.join(root, 'setbased-lib.json'), 'utf8'));
const T = +process.argv[2], S = +process.argv[3], K = 0.92, DMAX = 120, IS = [];
{ const only = process.argv.indexOf('--only'), rg = process.argv.indexOf('--range'); if (only > 0) IS.push(+process.argv[only + 1]); else if (rg > 0) { for (let i = +process.argv[rg + 1]; i <= +process.argv[rg + 2]; i++) IS.push(i); } else for (let i = 8; i <= 40; i++) IS.push(i); }
const KEEP = 30, BIN = 5;
const mk = (n, I) => { const D = E.defaultDesign(); D.config.stages = n; D.config.sharedRing = false; D.stages = Array.from({ length: n }, () => structuredClone(D.stages[0])); D.stages.forEach(s => { s.grade = 6; });
  D.materials = Array.from({ length: n }, () => D.materials.slice(0, 3)).flat();
  Object.assign(D.req, { Trated: T, Tpeak: 2 * T, Temerg: 3 * T, s0: 1, ratio: I, Dmax: DMAX, Lmax: 150, lifeH: 20000, rpm: 2000, ext: { Fr: 4 * T, Fa: 1.5 * T, M: 0.5 * T }, duty: [{ torque: 100, time: 100, rpm: 0, mode: 'rated' }] });
  D.loads.kgMode = 'agma'; D.loads.KA = 1.25; return D; };
const rows = SB.rowsOf(db, lib), env = { E: { ...E }, C: globalThis.PGDChecks, PG: globalThis.PGD3D, V2, BAL, base1: mk(1, 16), rpm: 2000 };
const req0 = Object.assign(structuredClone(mk(2, 16).req), { Dmax: DMAX, Lmax: 150 });
const brgAll = globalThis.PGDBearings.crossRoller.filter(b => b.C0 > 0 && b.D <= DMAX).map(b => ({ b, lim: V2.evaluateBearingLimits(b, req0) })).filter(x => x.lim.extOk).sort((x, y) => (x.b.mass || 9) - (y.b.mass || 9));
const r4 = v => +(+v).toFixed(4), st = r => [r.m, r.zs, r.zp, r.zr, r.n, r.beta, r4(r.xs), r4(r.xp), r4(r.xr), r4(r.i)];
async function precompute() {
  await RS.init(fs.readFileSync(path.join(root, 'vendor', 'rs', 'gear_wasm.wasm')));
  RS.install(E);
  RS.setMode('rs', false);
  const finalEnv = { ...env, E, prepareDesign: RS.prepareDesign };
  const out = {}, t0 = Date.now(), cache2 = new Map();   // 분기 한정 탐색 (2026-12-03): 2단 실계산 결과를 감속비 사이에서 재사용
  for (const I of IS) {
    const spec = { T, i: I, D: DMAX, S, k: K };
    RS.setMode('js', false);
    const bb = SB.solveBB(env, rows, spec, { bearings: brgAll, cache2 });
    const all = bb.list.slice().sort((p, q) => p.mass - q.mass);
    const verifySet = new Set(); for (const arr of Object.values(bb.byBucket)) arr.slice(0, 3).forEach(x => verifySet.add(x));   // 버킷마다 상위 3개 검증
    // 보관: 가벼운 순 상위 + (외경 5 mm 칸 × 구조) 칸마다 가장 가벼운 것
    const keep = new Map(), key = x => `${x.a.idx}|${x.b.idx}|${x.type}|${x.brg}`, cls = x => `${x.type}${x.n3 ? 3 : 45}`;
    all.slice(0, KEEP).forEach(x => keep.set(key(x), x));
    const seenBin = new Set(); for (const x of all) { const bk = `${Math.floor(x.OD / BIN)}|${cls(x)}`; if (!seenBin.has(bk)) { seenBin.add(bk); keep.set(key(x), x); } }
    verifySet.forEach(x => keep.set(key(x), x));   // 버킷별 검증 대상은 반드시 보관
    const list = [...keep.values()].sort((p, q) => p.mass - q.mass);
    // 검증: 상위 조합을 2단 전체 해석하고 밸런스에서 정한 치폭 · 핀 · 1단 핀 지지 · 캐리어 폭을 저장
    const entries = list.map(x => {
      const e = { t: x.type, n3: x.n3 ? 1 : 0, i: r4(x.ratio), OD: +x.OD.toFixed(2), m: +x.mass.toFixed(1), b: [x.b1, x.b2], brg: x.brg,
        U: [x.fa.Ug, x.fa.Ub, x.fa.Us, x.fb.Ug, x.fb.Ub, x.fb.Us, x.fb.Uob].map(v => fin(v) ? +v.toFixed(3) : null), gm: [x.fa.gearMode || '', x.fb.gearMode || ''], st: [st(x.a), st(x.b)] };
      if (verifySet.has(x)) { try {
        const bE = brgAll.find(o => (o.b.model || o.b.name) === x.brg), base = mk(2, I);
        const c2 = { beta: x.a.beta, type: x.type, bearing: bE.b, lim: bE.lim, stages: [x.a, x.b].map(r => ({ m: r.m, s: r.zs, p: r.zp, R: r.zr, n: r.n, beta: r.beta, ratio: r.i, profile: { xs: r.xs, xp: r.xp, xr: r.xr } })) };
        const D = V2.buildDesign(base, { ratio: I, OD: DMAX, H: 150, hollow: null }, c2, [x.b1, x.b2], { grade: V2.RULE.grade }, E);
        D.stages.forEach((s2, i) => { s2.carrier = s2.carrier || {}; s2.carrier.groove = null; s2.carrier.axialClearance = null; if (i > 0 && s2.sunBearing == null) s2.sunBearing = 'auto'; });
        RS.setMode('js', false);
        const bal = BAL.balance(D, env);
        if (bal.ok && bal.feasible) { const B = bal.D;
          const { type, holeMode, depth, wall } = B.stages[0].pin;
          const v = { b: B.stages.map(s2 => s2.b), pin: B.stages.map(s2 => s2.pin.d), pinSupport: { type, holeMode, depth, wall }, cw: B.stages.map(s2 => s2.carrier?.width) };
          RS.setMode('rs', false);
          const restored = V2.designFromSb({ T, target: I, D: DMAX, type: e.t, st: e.st, b: e.b, brg: e.brg, v }, E);
          const final = BAL.evaluate(restored, finalEnv);
          if (!final.ok) e.v = { ok: 0, why: final.why || '설계실 계산 실패' };
          else {
            const parts = BAL.byPart(final.U).slice(0, 12).map(p => [p.part, p.mode, +p.U.toFixed(3)]);
            const ok = RS.assessDesign(final.R).ok && final.hard.length === 0 && final.U.maxU <= 1 + 1e-6;
            e.v = { ...v, ok: Number(ok), solverMode: 'rs', m: +(final.mass * 1000).toFixed(1), OD: +final.OD.toFixed(2), H: +final.H.toFixed(1), maxU: +final.U.maxU.toFixed(3), why: ok ? '' : final.hard[0] || '설계실 이용률 초과', parts };
          }
        }
        else e.v = { ok: 0, why: bal.why || '해석 실패' };
      } catch (err) { e.v = { ok: 0, why: '검증 오류: ' + String(err.message).slice(0, 40) }; } }
      return e; });
    out[I] = { n: all.length, cand: bb.pool.length, tested: bb.tested, ok2: bb.ok2, bearingsSeen: bb.bearingsSeen, bucketBest: Object.fromEntries(Object.entries(bb.bucketBest).map(([k, x]) => [k, +x.total.toFixed(1)])), entries };
    process.stdout.write(`i${I}:${entries.length}/${all.length} `);
  }
  { const rg = process.argv.indexOf('--range'); fs.writeFileSync(path.join(outDir, `T${T}_S${S.toFixed(1)}${rg > 0 ? `_r${IS[0]}-${IS[IS.length - 1]}` : IS.length === 1 ? '_only' + IS[0] : ''}.json`), JSON.stringify(out)); }
  console.log(`\nT${T} S${S} 완료 ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
precompute().catch(error => { console.error(error); process.exitCode = 1; });
