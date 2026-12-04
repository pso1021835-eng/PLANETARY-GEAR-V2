// Rust(WebAssembly) 엔진 연결 회귀: 사이트 설계 → Rust 입력 변환이 성립하고, 정격 강도 · Kγ · 유성 베어링이 기존 JS 엔진과 일치하며
// (차이 = 검증 기준표의 의도적 차이 항목뿐), 교체 후 판정 목록 구조가 유지되는지 확인 (CLD 2026-12-03)
'use strict';
const fs = require('node:fs'), path = require('node:path');
const E = require('./engine.js'); globalThis.PGD = E; globalThis.PGDBearings = require('./bearings.js'); globalThis.PGDCarrier = require('./carrier-geometry.js');
require('./viewer3d.js'); require('./checks.js'); globalThis.window = globalThis; require('./design-v2.js');
const RS = require('./rs-engine.js'), C = globalThis.PGDChecks;
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
const INTENDED = /h_min|λ|μ|섬광온도|S_B|관절 강성|비틀림 변형|lost motion|스커핑 판정 기준/;   // IMP-033 · 034 · 041 · D-017
(async () => {
  await RS.init(fs.readFileSync(path.join(__dirname, 'vendor', 'rs', 'gear_wasm.wasm')));
  ok(RS.ready(), 'Rust 엔진 적재');
  const designs = [['기본 설계', JSON.parse(JSON.stringify(globalThis.__DESIGN))]];
  { const d = JSON.parse(JSON.stringify(globalThis.__DESIGN)); d.req.Trated = 35; d.req.Tpeak = 70; d.req.Temerg = 105; designs.push(['토크 35 N·m', d]); }
  { const d = JSON.parse(JSON.stringify(globalThis.__DESIGN)); d.loads.kgMode = 'model'; d.loads.posError = d.loads.posError || 10; designs.push(['Kγ 모델', d]); }
  // 교차범위 탐색 조합 (2026-12-03 새 형상 규칙: 중공 보스 · 판 하한 · 니들 덮개) — 캐리어 확정 치수 전달 확인
  { require('./balance-engine.js'); const V2 = require('./recommend-v2.js');   // 저장소에 있는 교차범위 데이터(data/sb)의 검증 정답 — 로컬 전용 라이브러리 파일 불필요
    const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'sb', 'T20.json'), 'utf8')), blk = d.layers['1.0'] && d.layers['1.0']['16'];
    const e = blk && blk.entries.filter(x => x.v && x.v.ok).sort((p, q) => p.v.m - q.v.m)[0];
    if (e) designs.push([`탐색 정답 ${e.v.m.toFixed(0)} g`, V2.designFromSb({ T: 20, target: 16, D: 120, type: e.t, st: e.st, b: e.b, brg: e.brg, v: e.v }, E)]);
    else ok(false, '탐색 정답 찾기 (data/sb/T20.json)'); }
  RS.install(E);
  for (const [name, D] of designs) {
    C.ensure(D); C.applyNeedles(D);
    const J = E.analyzeJS(JSON.parse(JSON.stringify(D))), R = E.analyze(D), I = R.engine || {};
    ok(I.name === 'rust' && I.ok, `${name}: Rust 계산 성립 ${I.err || ''}`);
    if (!I.ok) continue;
    const bad = I.diffs.filter(d => !INTENDED.test(d.label));
    ok(bad.length === 0, `${name}: 의도하지 않은 차이 0 (${bad.slice(0, 3).map(d => `${d.label} ${d.js}→${d.rs}`).join(', ')})`);
    const rows = R.rated.rows.filter(r => /^\d-(0-0|0-1|1-1|1-2)$/.test(r.id));
    ok(rows.every(r => { const j = J.rated.rows.find(x => x.id === r.id); return j && Math.abs(r.SH - j.SH) < 1e-6 * j.SH && Math.abs(r.SF - j.SF) < 1e-6 * j.SF; }), `${name}: 정격 SH · SF ${rows.length}행 JS와 일치`);
    ok(R.verdict.length === J.verdict.length && R.verdict.some(v => /적분 온도법/.test(v.k)), `${name}: 판정 ${R.verdict.length}항목 유지 · 스커핑 = 적분 온도법`);
  }
  // 결합부 (RS-JOINT-1): 스퍼 2단 + 인서트 링 → 스플라인 · 돌기 계산이 넘어가고 결과가 부품 규칙에 보인다. 헬리컬(맞춤핀) · 일체형 링이면 넘기지 않는다
  { const PR = require('./part-rules.js'), d = JSON.parse(JSON.stringify(globalThis.__DESIGN)); d.stages.forEach(s => { s.beta = 0; }); d.config.ringType = 'insert';
    C.ensure(d); C.applyNeedles(d); const R = E.analyze(d), I = R.engine || {}, cs = R.connections, inp = RS.toCaseInput(d, E);
    ok(I.ok, `결합부: Rust 계산 성립 ${I.err || ''}`);
    const sp = cs && cs.splines[0], lg = cs && cs.lugs[0];
    ok(sp && sp.stage === 2 && sp.reqLength > 0 && sp.sf > 0 && Math.abs(sp.sf - sp.length / sp.reqLength) < 1e-6 * sp.sf, `결합부: 2단 썬 스플라인 길이 ${sp && sp.length} mm · 필요 ${sp && sp.reqLength.toFixed(2)} mm · 여유 ${sp && sp.sf.toFixed(1)}배`);
    ok(sp && Math.abs(sp.length - (R.ctx.stages[0].carrier.double ? R.ctx.stages[0].carrier.wall : R.ctx.stages[0].carrier.width)) < 1e-9 && Math.abs(sp.d - R.ctx.stages[0].carrier.joint.fitD) < 1e-9, '결합부: 스플라인 길이 · 지름 = 사이트가 정한 캐리어 벽 · 결합 구멍');
    ok(lg && lg.reqLength > 0 && lg.n === R.ctx.stages[lg.stages[0] - 1].geo.ringInsert.lug.n && cs.lugs.length === (d.config.sharedRing ? 1 : 2), `결합부: 링 돌기 ${lg && lg.n}개 · 길이 ${lg && lg.length.toFixed(1)} mm · 필요 ${lg && lg.reqLength.toFixed(2)} mm · 여유 ${lg && lg.sf.toFixed(1)}배`);
    ok(Object.keys(I.tiers || {}).filter(k => /^conn_check_/.test(k)).every(k => I.tiers[k] === 'C') && Object.keys(I.tiers || {}).some(k => /^conn_check_/.test(k)), '결합부: 안전율 · 필요 길이는 참고 등급(C) — 판정에 쓰지 않음');
    ok(PR.of(R, d, 'sun2').some(r => /스플라인 강도/.test(r.k)) && PR.of(R, d, 'ring1').some(r => /돌기 강도/.test(r.k)), '결합부: 부품 규칙 칸에 표시');
    const J = E.analyzeJS(JSON.parse(JSON.stringify(d))); ok(R.verdict.length === J.verdict.length, '결합부: 판정 항목 수 불변');
    const h = JSON.parse(JSON.stringify(globalThis.__DESIGN)); C.ensure(h); C.applyNeedles(h); const hi = RS.toCaseInput(h, E);
    ok(h.stages.some(s => s.beta) ? !hi.connections : true, '결합부: 헬리컬 · 일체형 링은 넘기지 않음'); void inp; }
  // 핀 박힘 깊이 (RS-JOINT-1 J1): 탐색 정답 설계 → 2단(양단 · 막힌 구멍) 박힘이 계산값으로 바뀌고 핀 길이가 그만큼 줄어든다. 판정은 그대로
  { const D = designs[designs.length - 1][1], PR = require('./part-rules.js'), before = E.analyze(D), c0 = before.ctx.stages[1].carrier, v0 = before.verdict.map(v => v.ok).join('');
    const sz = RS.sizeEmbed(D, E), r2 = sz && sz.stages.find(s => s.stage === 2), r1 = sz && sz.stages.find(s => s.stage === 1), after = E.analyze(D), c1 = after.ctx.stages[1].carrier;
    ok(r2 && r2.double && r2.applied > 0 && Math.abs(r2.applied * 2 - Math.round(r2.applied * 2)) < 1e-9 && r2.applied >= Math.max(r2.req, r2.wall) - 1e-9 && r2.applied < Math.max(r2.req, r2.wall) + 0.5, `박힘: 2단 강성상 필요 ${r2 && r2.req} mm · 입력 쪽 벽 ${r2 && r2.wall.toFixed(1)} mm → ${r2 && r2.applied} mm 적용 (예전 가정 ${c0.hole.embed.toFixed(1)} mm)`);
    ok(Math.abs(c1.hole.embed - r2.applied) < 1e-9 && Math.abs((c0.pinLength - c1.pinLength) - (c0.hole.embed - c1.hole.embed)) < 1e-9, `박힘: 캐리어 구멍 · 핀 길이에 반영 (핀 ${c0.pinLength.toFixed(1)} → ${c1.pinLength.toFixed(1)} mm)`);
    ok(r1 && !r1.double && r1.applied == null && r1.fsh > r1.fshRigid, `박힘: 1단(편단)은 참고값만 — 포화 깊이 ${r1 && r1.req} mm, 치폭 어긋남 ${r1 && r1.fsh.toFixed(2)} µm (완전 고정 가정 ${r1 && r1.fshRigid.toFixed(2)} µm)`);
    ok(after.verdict.map(v => v.ok).join('') === v0 && !(after.engine.diffs || []).some(d => !INTENDED.test(d.label)), '박힘: 판정 결과 불변 · 의도하지 않은 차이 0');
    ok(PR.of(after, D, 'pin2').some(r => /박힘부 지지/.test(r.k)) && PR.of(after, D, 'pin1').some(r => /박힘부 지지/.test(r.k)) && c1.rules.some(r => /핀 구멍/.test(r.k) && /핀 지지 강성 계산/.test(r.src)), '박힘: 부품 규칙 칸에 표시');
    const D2 = JSON.parse(JSON.stringify(D)); D2.stages[1].pin.embedAuto = false; D2.stages[1].pin.embed = 5; RS.sizeEmbed(D2, E); ok(D2.stages[1].pin.embed === 5, '박힘: 직접 지정(embedAuto = false)은 건드리지 않음'); }
  RS.setMode('js'); { const D = JSON.parse(JSON.stringify(globalThis.__DESIGN)); C.ensure(D); C.applyNeedles(D); ok(E.analyze(D).engine.name === 'js', 'JS 엔진으로 전환'); } RS.setMode('rs');
  console.log(fail ? `rs_engine: ${fail} FAILED` : 'rs_engine: all passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
