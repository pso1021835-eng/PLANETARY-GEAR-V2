// 집합 기반 설계 라이브러리 생성 (STEP A + B): 단별 DB 행마다 치폭 세 점에서 기존 엔진으로 부품 종류별 한계 토크 · 무게 계산
// 사용: node tools/setbased-lib.cjs --part beta:m  → tools/_sb/part-<beta>-<m>.json
//       node tools/setbased-lib.cjs --merge          → setbased-lib.json (단별 DB와 같은 행 순서)
//       node tools/setbased-lib.cjs --limit N         → 앞 N행만 (시험)
'use strict';
const path = require('node:path'), fs = require('node:fs'), root = path.resolve(__dirname, '..');
const E = require(path.join(root, 'engine.js')); globalThis.PGD = E;
globalThis.PGDBearings = require(path.join(root, 'bearings.js')); globalThis.PGDCarrier = require(path.join(root, 'carrier-geometry.js'));
require(path.join(root, 'viewer3d.js')); require(path.join(root, 'checks.js'));
const V2 = require(path.join(root, 'recommend-v2.js')), BAL = require(path.join(root, 'balance-engine.js')), SB = require(path.join(root, 'setbased.js'));
const db = require(path.join(root, 'stage-db.js'));
// 출력 베어링 · 보스 무게는 제외 (조립 단계에서 스펙으로 따로 선정)
const brg = globalThis.PGDBearings.crossRoller.find(b => /RA6008/.test(b.model || b.name || '')) || globalThis.PGDBearings.crossRoller[0];   // 단별 DB와 같은 기준
const base1 = (() => { const D = E.defaultDesign(); D.config.stages = 1; D.config.sharedRing = false; D.stages = [structuredClone(D.stages[0])]; D.materials = D.materials.slice(0, 3);
  Object.assign(D.req, { Trated: 1, Tpeak: 2, Temerg: 3, lifeH: db.basis.lifeH, rpm: db.basis.rpm, ext: { Fr: 0, Fa: 0, M: 0 }, duty: [{ torque: 100, time: 100, rpm: 0, mode: 'rated' }] });
  D.loads.KA = db.basis.KA; D.loads.kgMode = db.basis.kgMode; return D; })();
const env = { E, C: globalThis.PGDChecks, PG: globalThis.PGD3D, V2, BAL, base1, brg };
const c = {}; db.cols.forEach((k, i) => { c[k] = i; });
const obj = r => ({ i: r[c.i], m: r[c.m], beta: r[c.beta], n: r[c.n], zs: r[c.zs], zp: r[c.zp], zr: r[c.zr], xs: r[c.xs], xp: r[c.xp], xr: r[c.xr], Trated: r[c.Trated] });
const args = process.argv.slice(2), outDir = path.join(__dirname, '_sb'); fs.mkdirSync(outDir, { recursive: true });
const f4 = v => fin(v) ? +v.toFixed(4) : null;
const pk = (pts) => pts.map(p => [p.b, f4(p.G1), f4(p.B1), f4(p.S1), f4(p.G2), f4(p.B2), f4(p.S2), +p.M.toFixed(2), p.pin, p.gov]);
const fin = Number.isFinite;
if (args.includes('--merge')) {
  const rows = new Array(db.rows.length).fill(null);
  for (const f of fs.readdirSync(outDir).filter(f => /^part-/.test(f))) for (const [idx, v] of JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8'))) rows[idx] = v;
  const lib = { schema: 'pgd-sb-lib/0', basis: db.basis, rule: SB.RULE.v, generatedAt: new Date().toISOString(), cols: ['b', 'G1', 'B1', 'S1', 'G2', 'B2', 'S2', 'M', 'pin', 'gov'], rows };
  fs.writeFileSync(path.join(root, 'setbased-lib.json'), JSON.stringify(lib));
  console.log('merged', rows.filter(Boolean).length, '/', rows.length, (fs.statSync(path.join(root, 'setbased-lib.json')).size / 1024).toFixed(0), 'KB'); process.exit(0);
}
const pi = args.indexOf('--part'), part = pi >= 0 ? args[pi + 1].split(':').map(Number) : null, li = args.indexOf('--limit'), LIMIT = li >= 0 ? +args[li + 1] : Infinity;
const out = []; const t0 = Date.now(); let n = 0, bad = 0;
for (let idx = 0; idx < db.rows.length && n < LIMIT; idx++) {
  const r = obj(db.rows[idx]); if (part && (r.beta !== part[0] || r.m !== part[1])) continue; n++;
  const L = SB.libRow(env, r);
  if (!L || !L.pts) { bad++; out.push([idx, { bad: L ? L.bad : '치폭 범위 없음' }]); continue; }
  out.push([idx, { d1: L.d1, lo: L.lo, hi: L.hi, p: pk(L.pts) }]);
}
const fn = path.join(outDir, part ? `part-${part[0]}-${part[1]}.json` : 'part-test.json');
fs.writeFileSync(fn, JSON.stringify(out));
console.log(`${n} rows (${bad} 불가) ${((Date.now() - t0) / 1000).toFixed(0)} s → ${fn}`);
