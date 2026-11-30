// 정답지 시범판 (사용자 2026-11-30): "최소 스펙을 모두 넘기는 안 중 가장 가볍고, 같으면 가장 작은 안"
// 직경(최대 외경) × 요구 토크마다 ① 제한 없이 찾은 최고안 ② 사용자 방식(두 단 유성 3개 + 공유 링) 최고안을 비교
// 사용: node tools/answer-sheet.cjs <출력.json> [OD목록] [T목록] [감속비]
'use strict';
const path = require('node:path'), fs = require('node:fs');
const root = path.resolve(__dirname, '..');
const E = require(path.join(root, 'engine.js'));
globalThis.PGD = E;
globalThis.PGDBearings = require(path.join(root, 'bearings.js'));
globalThis.PGDCarrier = require(path.join(root, 'carrier-geometry.js'));
require(path.join(root, 'viewer3d.js'));
require(path.join(root, 'checks.js'));
const V2 = require(path.join(root, 'recommend-v2.js'));
const V3 = require(path.join(root, 'recommend-v3.js'));
const DB = require(path.join(root, 'stage-db.js'));
const LDB = require(path.join(root, 'limit-db.js'));
const env = { E, C: globalThis.PGDChecks, PG: globalThis.PGD3D, bearings: globalThis.PGDBearings.crossRoller, V2, stageDB: DB, limitDB: LDB };

const out = path.resolve(process.argv[2] || 'answer-sheet.json');
const ODS = (process.argv[3] || '70,90,110').split(',').map(Number);
const TS = (process.argv[4] || '10,20,40').split(',').map(Number);
const RATIO = +(process.argv[5] || 16);
const HMAX = 150;   // 높이 제한 없음(사이트 자동 상한) — 순위에서 부피로 반영

// 최소 스펙 = 사이트 간이 모드 기준과 동일 (6급 · KA 1.25 · 20,000 h · 피크 2T · 비상 3T · 외력 4T/1.5T/0.5T[가정값])
const base = (T, OD) => {
  const D = E.defaultDesign();
  D.config.stages = 2; D.config.sharedRing = false;
  D.stages = [structuredClone(D.stages[0]), structuredClone(D.stages[0])];
  D.stages.forEach(s => { s.grade = 6; });
  D.materials = [...D.materials.slice(0, 3), ...D.materials.slice(0, 3)];
  Object.assign(D.req, { Trated: T, Tpeak: 2 * T, Temerg: 3 * T, s0: 1, ratio: RATIO, Dmax: OD, Lmax: HMAX, lifeH: 20000, rpm: 2000,
    ext: { Fr: 4 * T, Fa: 1.5 * T, M: 0.5 * T }, duty: [{ torque: 100, time: 100, rpm: 0, mode: 'rated' }] });
  D.loads.kgMode = 'agma'; D.loads.KA = 1.25;
  return D;
};
const vol = r => { const od = Math.max(r.ringOD || 0, r.OD || 0); return od * od * r.H; };
const rank = (a, b) => (Math.abs(a.mass - b.mass) / Math.min(a.mass, b.mass) <= 0.02 ? vol(a) - vol(b) : a.mass - b.mass);
const userStyle = r => r.type === 'shared' && (r.stages || []).every(s => +s.n === 3);
const brief = r => r && ({
  massG: Math.round(r.mass * 1000), cap: +(r.cap ?? r.reducerCap).toFixed(2), ratio: +(+r.ratio).toFixed(2),
  OD: +Math.max(r.ringOD || 0, r.OD || 0).toFixed(1), H: +(+r.H).toFixed(1), type: r.type, gov: r.gov || '',
  brg: r.bearing?.model, st: (r.stages || []).map(s => `m${s.m} ${s.s}/${s.p}/${s.R}×${s.n} b${s.b}`).join(' + '),
});

(async () => {
  const rows = [], t00 = Date.now();
  for (const OD of ODS) for (const T of TS) {
    const t0 = Date.now(), pool = [];
    for (const ring of ['any', 'shared']) {
      try {
        const res = await V3.run(base(T, OD), { ratio: RATIO, OD, H: HMAX, Tmin: T, hollow: null, shift: 'any', helix: 'any', ring,
          allowTier6Fallback: true, lightMassGapFallback: 0.10, bPerD1Fallback: 1.25, mods: [0.4, 0.6, 0.8, 1.0], betas: [0, 12] }, env, { exhaustive: true });
        pool.push(...(res.recommendations || []), ...(res.extras || []));
      } catch (e) { console.log('err', OD, T, ring, e.message); }
    }
    const ok = pool.filter(r => r && r.fullyFeasible && (r.cap ?? r.reducerCap) >= T - 1e-6 && Math.max(r.ringOD || 0, r.OD || 0) <= OD + 1e-6);
    const seen = new Set(), uniq = ok.filter(r => { const k = brief(r).st + r.bearing?.model; if (seen.has(k)) return false; seen.add(k); return true; });
    const best = uniq.slice().sort(rank)[0], bestU = uniq.filter(userStyle).sort(rank)[0];
    const only3 = uniq.filter(r => (r.stages || []).every(s => +s.n === 3)).sort(rank)[0], onlyShared = uniq.filter(r => r.type === 'shared').sort(rank)[0];   // 대가 나누기: 유성 3개만 / 공유 링만
    const row = { OD, T, ratio: RATIO, n: uniq.length, best: brief(best), user: brief(bestU),
      n3: brief(only3), shared: brief(onlyShared), pen3: best && only3 ? +((only3.mass / best.mass - 1) * 100).toFixed(1) : null, penShared: best && onlyShared ? +((onlyShared.mass / best.mass - 1) * 100).toFixed(1) : null,
      penaltyPct: best && bestU ? +((bestU.mass / best.mass - 1) * 100).toFixed(1) : null, sec: +((Date.now() - t0) / 1000).toFixed(1) };
    rows.push(row);
    console.log(`Ø${OD} T${T}: 후보 ${row.n} · 최고 ${row.best?.massG ?? '-'} g · 사용자방식 ${row.user?.massG ?? '-'} g · 차이 ${row.penaltyPct ?? '-'} % [유성3만 +${row.pen3 ?? '-'} · 공유링만 +${row.penShared ?? '-'}] (${row.sec}s)`);
  }
  fs.writeFileSync(out, JSON.stringify({ made: new Date().toISOString(), ratio: RATIO, Hmax: HMAX, rows }, null, 1));
  console.log(`done ${((Date.now() - t00) / 1000).toFixed(0)} s → ${out}`);
})();
