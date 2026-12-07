// 사용자 QDD 도면 제원으로 사이트 캐리어(1단 · 2단)를 만들어 치수를 출력 (도면 대조용): node tools/carrier-qdd.cjs [out.json]
// QDD 25N(2026-10-27): m0.6 · β12° · 1단 24/51/126 b10 · 2단 42/42/126 b12 · 링 공유 · 유성 3 · 핀 Ø10 · 케이지 니들 · 출력 CRBS708 · 두 단 양단 지지
'use strict';
const path = require('node:path'), fs = require('node:fs'), root = path.resolve(__dirname, '..');
const E = require(path.join(root, 'engine.js')); globalThis.PGD = E; globalThis.PGDBearings = require(path.join(root, 'bearings.js')); globalThis.PGDCarrier = require(path.join(root, 'carrier-geometry.js'));
globalThis.PGDNeedleCages = require(path.join(root, 'needle-cages.js'));
require(path.join(root, 'viewer3d.js')); require(path.join(root, 'checks.js'));
const V2 = require(path.join(root, 'recommend-v2.js')), C = globalThis.PGDChecks;
function qddDesign() {
  const base = E.defaultDesign(); base.config.stages = 2; base.config.sharedRing = true; base.stages = [structuredClone(base.stages[0]), structuredClone(base.stages[0])]; base.stages.forEach(s => { s.grade = 6; });
  base.materials = [...base.materials.slice(0, 3), ...base.materials.slice(0, 3)];
  Object.assign(base.req, { Trated: 40, Tpeak: 80, Temerg: 120, s0: 1, ratio: 25, Dmax: 110, Lmax: 90, lifeH: 20000, rpm: 2000, ext: { Fr: 160, Fa: 60, M: 20 } });
  const brg = globalThis.PGDBearings.crossRoller.find(b => (b.model || b.name) === 'CRBS708'), lim = V2.evaluateBearingLimits(brg, Object.assign(structuredClone(base.req), { Dmax: 160, Lmax: 160 }));
  const s1 = { m: 0.6, s: 24, p: 51, R: 126, n: 3, beta: 12, ratio: 6.25, profile: { xs: 0, xp: 0, xr: 0 } }, s2 = { m: 0.6, s: 42, p: 42, R: 126, n: 3, beta: 12, ratio: 4, profile: { xs: 0, xp: 0, xr: 0 } };
  const D = V2.buildDesign(base, { ratio: 25, OD: 160, H: 160, hollow: null }, { beta: 12, type: 'shared', bearing: brg, lim, stages: [s1, s2] }, [10, 12], { grade: 6 }, E);
  D.stages.forEach((s, i) => { s.carrier.groove = null; s.carrier.axialClearance = null; if (i > 0) s.sunBearing = 'auto'; s.pin.d = 10; s.pin.type = 'double'; s.pin.holeMode = 'auto'; s.pin.depth = null; s.pin.wall = null; s.carrier.width = null; s.sunBore = 0; s.planetBore = null; });   // QDD는 중실형 → 썬 보어 0
  C.ensure(D); C.applyNeedles(D); return D;
}
module.exports = { qddDesign };
if (require.main === module) {
  const D = qddDesign(), ctx = E.prepare(D); if (ctx.errors.length) console.log('오류:', ctx.errors.join(' | '));
  const out = ctx.stages.map((x, i) => { const c = x.carrier, f = v => v == null ? '-' : (+v).toFixed(2);
    console.log(`${i + 1}단 캐리어: 지지 ${c.double ? '양단' : '편단'} · 두께 ${f(c.width)} · 벽 ${f(c.wall)} · 슬롯 높이 ${f(c.groove)} · 슬롯 폭 ${f(c.pocket)} · 외경 Ø${f(c.outerD)} (니들 덮개 Ø${f(c.needleCover)}, 링 이끝원 Ø${f(x.geo.parts[2].da)}) · 중심 Ø${f(c.innerD)} · 핀 구멍 깊이 ${f(c.hole.depth)} (박힘 ${f(c.hole.embed)}) · 핀 원 Ø${f(2 * c.orbit)}`);
    console.log('   단면:', c.slabs.map(s => `z ${s.z[0].toFixed(1)}~${s.z[1].toFixed(1)} Ø${(2 * s.inner).toFixed(1)}/Ø${(2 * s.outer).toFixed(1)}${s.body ? ' 몸체' : ''}`).join(' | '));
    if (c.joint) console.log('   다음 단 썬 결합:', c.joint.type, 'Ø' + f(c.joint.fitD));
    if (c.sunSeat) console.log('   썬 지지 베어링:', c.sunSeat.model, `Ø${c.sunSeat.d}×Ø${c.sunSeat.D}×${c.sunSeat.B}`);
    return { stage: i + 1, double: c.double, width: c.width, wall: c.wall, groove: c.groove, pocket: c.pocket, outerD: c.outerD, needleCover: c.needleCover, ringDa: x.geo.parts[2].da, innerD: c.innerD, hole: c.hole, orbit: c.orbit, slabs: c.slabs, joint: c.joint, sunSeat: c.sunSeat, rules: c.rules }; });
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
}
