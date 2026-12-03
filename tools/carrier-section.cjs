// 사이트가 만든 캐리어 반단면을 SVG로 그림 (도면 대조용): node tools/carrier-section.cjs <out.svg>
'use strict';
const path = require('node:path'), fs = require('node:fs'), root = path.resolve(__dirname, '..');
const E = require(path.join(root, 'engine.js')); globalThis.PGD = E; globalThis.PGDBearings = require(path.join(root, 'bearings.js')); globalThis.PGDCarrier = require(path.join(root, 'carrier-geometry.js'));
require(path.join(root, 'viewer3d.js')); require(path.join(root, 'checks.js'));
const V2 = require(path.join(root, 'recommend-v2.js')), C = globalThis.PGDChecks;
// 9N 도면 제원: m0.6 · β12° · 46/23/92 두 단 동일 · 링 공유 · 유성 3 · 치폭 5 / 6 · 핀 Ø4 · 니들 Ø1.5 · 출력 RAU5005
const base = E.defaultDesign(); base.config.stages = 2; base.config.sharedRing = true; base.stages = [structuredClone(base.stages[0]), structuredClone(base.stages[0])]; base.stages.forEach(s => { s.grade = 6; });
base.materials = [...base.materials.slice(0, 3), ...base.materials.slice(0, 3)];
Object.assign(base.req, { Trated: 9, Tpeak: 18, Temerg: 27, s0: 1, ratio: 9, Dmax: 80, Lmax: 60, lifeH: 20000, rpm: 2000, ext: { Fr: 40, Fa: 15, M: 5 } });
const brg = globalThis.PGDBearings.crossRoller.find(b => (b.model || b.name) === 'RAU5005'), lim = V2.evaluateBearingLimits(brg, Object.assign(structuredClone(base.req), { Dmax: 120, Lmax: 150 }));
const stg = { m: 0.6, s: 46, p: 23, R: 92, n: 3, beta: 12, ratio: 3, profile: { xs: 0, xp: 0, xr: 0 } };
const D = V2.buildDesign(base, { ratio: 9, OD: 120, H: 150, hollow: null }, { beta: 12, type: 'shared', bearing: brg, lim, stages: [stg, structuredClone(stg)] }, [5, 6], { grade: 6 }, E);
D.stages.forEach((s, i) => { s.carrier.groove = null; s.carrier.axialClearance = null; if (i > 0) s.sunBearing = 'auto'; s.pin.d = 4; if (D.needle[i]) Object.assign(D.needle[i], { Dw: 1.5, Z: null, Lw: null }); if (s.bearing) delete s.bearing.calc; });
C.ensure(D); C.applyNeedles(D);
const ctx = E.prepare(D); if (ctx.errors.length) console.log('오류:', ctx.errors.join(' | '));
const out = [];
ctx.stages.forEach((x, i) => { const c = x.carrier; if (!c) return;
  console.log(`${i + 1}단 캐리어: 두께 ${c.width} · 벽 ${c.wall.toFixed(2)} · 슬롯 ${c.groove ?? '-'} · 포켓 폭 ${c.pocket ?? '-'} · 외경 Ø${c.outerD.toFixed(2)} · 내경 Ø${c.innerD.toFixed(2)} · 핀 구멍 ${c.hole.mode}${c.hole.flat ? '(평바닥)' : ''} 깊이 ${c.hole.depth.toFixed(2)} = 핀 길이 ${c.pinLength.toFixed(2)}${c.hole.embed != null ? ' (박힘 ' + c.hole.embed.toFixed(2) + ')' : ''}${c.boss ? ` · 몸체 Ø${c.bossD} × ${c.bossT}` : ''}${c.sunSeat ? ` · 썬 지지 ${c.sunSeat.model} 구멍 Ø${c.sunSeat.bore} 깊이 ${c.sunSeat.boreDepth.toFixed(1)} → 어깨 Ø${c.sunSeat.shoulderD.toFixed(1)} (입력 쪽 조립)` : ''}`);
  console.log('   단면 구간:', c.slabs.map(s => `z ${s.z[0].toFixed(1)}~${s.z[1].toFixed(1)} Ø${(2 * s.inner).toFixed(1)}/Ø${(2 * s.outer).toFixed(1)}`).join(' | '));
  if (c.warnings.length) console.log('   주의:', c.warnings.join(' | '));
  out.push({ i, c, st: x.st, geo: x.geo }); });
// SVG: 2단(출력) 캐리어 반단면 (위쪽 절반), 축 = 가로. 슬롯(유성 자리)은 점선
const o = out[out.length - 1], c = o.c, S = 14, zmin = Math.min(...c.slabs.map(s => s.z[0])) - 2, zmax = Math.max(...c.slabs.map(s => s.z[1])) + 2, rmax = c.outerD / 2 + 3;
const X = z => (z - zmin) * S, Y = r => (rmax - r) * S, W = (zmax - zmin) * S, H = rmax * S + 10;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="sans-serif" font-size="11"><rect width="100%" height="100%" fill="#fff"/>`;
for (const s of c.slabs) svg += `<rect x="${X(s.z[0])}" y="${Y(s.outer)}" width="${(s.z[1] - s.z[0]) * S}" height="${(s.outer - s.inner) * S}" fill="#d9dee6" stroke="#222" stroke-width="1"/>`;
if (c.web) svg += `<rect x="${X(c.web.z[0])}" y="${Y(c.outerD / 2)}" width="${(c.web.z[1] - c.web.z[0]) * S}" height="${(c.outerD / 2 - c.innerD / 2) * S}" fill="none" stroke="#06c" stroke-dasharray="5 3"/><text x="${X(c.web.z[0]) + 3}" y="${Y(c.outerD / 2) + 13}" fill="#06c">슬롯 ${c.groove}</text>`;
const hz = c.hole.cylinder; svg += `<rect x="${X(hz[0])}" y="${Y(c.orbit + c.diameter / 2)}" width="${(hz[1] - hz[0]) * S}" height="${c.diameter * S}" fill="#fff" stroke="#c00" stroke-width="1.2"/><text x="${X(hz[0]) + 3}" y="${Y(c.orbit) + 4}" fill="#c00">핀 구멍 깊이 ${c.hole.depth.toFixed(1)}</text>`;
if (c.sunSeat) svg += `<rect x="${X(c.sunSeat.z[0])}" y="${Y(c.sunSeat.D / 2)}" width="${c.sunSeat.B * S}" height="${(c.sunSeat.D - c.sunSeat.d) / 2 * S}" fill="#fde9b0" stroke="#a60"/><text x="${X(c.sunSeat.z[0]) + 2}" y="${Y(c.sunSeat.D / 2) + 13}" fill="#a60">${c.sunSeat.model}</text>`;
svg += `<line x1="0" y1="${Y(0)}" x2="${W}" y2="${Y(0)}" stroke="#888" stroke-dasharray="12 3 2 3"/><text x="4" y="12">사이트 2단(출력) 캐리어 반단면 · 입력 ← → 출력</text></svg>`;
fs.writeFileSync((process.argv[2] || path.join(root, 'tools', '_carrier.svg')).replace(/\.svg$/, '.json'), JSON.stringify({ slabs: c.slabs.map(s => ({ z: s.z, inner: s.inner, outer: s.outer })), web: c.web && c.web.z, outerD: c.outerD, innerD: c.innerD, orbit: c.orbit, pinD: c.diameter, hole: c.hole.cylinder, sunSeat: c.sunSeat, groove: c.groove, pocket: c.pocket, planetDa: o.geo.parts[1].da, b: o.st.b }));
const fn = process.argv[2] || path.join(root, 'tools', '_carrier.svg'); fs.writeFileSync(fn, svg); console.log('SVG', fn);
