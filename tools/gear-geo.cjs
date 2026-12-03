// 단 하나의 물림률 · 이끝 두께: node tools/gear-geo.cjs m zs zp zr n xs xp xr b [beta]
'use strict';
const E = require(require('node:path').resolve(__dirname, '..', 'engine.js'));
const [m, s, p, r, n, xs, xp, xr, b, beta = 0] = process.argv.slice(2).map(Number);
const g = E.geometry({ m, s, p, r, n, xs, xp, xr, b, beta, alpha: 20 });
console.log(`m${m} ${s}/${p}/${r}×${n}: εα 외접 ${g.meshes[0].ea.toFixed(2)} · 내접 ${g.meshes[1].ea.toFixed(2)} · 이끝 두께 ${g.parts.map(q => (q.tipThickness / m).toFixed(2)).join('/')} m · 오류 ${g.errors.join(',') || '없음'}`);
