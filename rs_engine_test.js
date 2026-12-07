// Rust(WebAssembly) 엔진 연결 회귀: 사이트 설계 → Rust 입력 변환이 성립하고, 정격 강도 · Kγ · 유성 베어링이 기존 JS 엔진과 일치하며
// (차이 = 검증 기준표의 의도적 차이 항목뿐), 교체 후 판정 목록 구조가 유지되는지 확인 (CLD 2026-12-03)
'use strict';
const fs = require('node:fs'), path = require('node:path');
const E = require('./engine.js'); globalThis.PGD = E; globalThis.PGDBearings = require('./bearings.js'); globalThis.PGDCarrier = require('./carrier-geometry.js');
require('./viewer3d.js'); require('./checks.js'); globalThis.window = globalThis; require('./design-v2.js');
const RS = require('./rs-engine.js'), C = globalThis.PGDChecks;
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
const INTENDED = /h_min|λ|μ|섬광온도|S_B|관절 강성|비틀림 변형|lost motion|스커핑 판정 기준|핀 박힘부 탄성 지지/;   // IMP-033 · 034 · 041 · D-017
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
  // 핀 압입 깊이 자동 계산 (RS-JOINT-1 J1 · J1b): 탐색 정답 설계 → 2단(양단 · 막힌 구멍) 박힘 = max(벽 대칭, 강성, 면압), 1단(편단) 판 두께 = max(규칙, 강성, 면압). 판정은 그대로
  { const D = designs[designs.length - 1][1], PR = require('./part-rules.js'), before = E.analyze(D), c0 = before.ctx.stages[1].carrier, v0 = before.verdict.map(v => v.ok).join('');
    const sz = RS.sizeEmbed(D, E), r2 = sz && sz.stages.find(s => s.stage === 2), r1 = sz && sz.stages.find(s => s.stage === 1), after = E.analyze(D), c1 = after.ctx.stages[1].carrier;
    const need2 = r2 && Math.max(r2.base, r2.reqStiff, r2.reqBearing ?? 0);
    ok(r2 && r2.double && r2.applied > 0 && Math.abs(r2.applied * 2 - Math.round(r2.applied * 2)) < 1e-9 && r2.applied >= need2 - 1e-9 && r2.applied < need2 + 0.5 && /대칭|강성|면압/.test(r2.by), `압입: 2단 박힘 ${r2 && r2.applied} mm = max(벽 ${r2 && r2.base.toFixed(1)} · 강성 ${r2 && r2.reqStiff} · 면압 ${r2 && r2.reqBearing}) — ${r2 && r2.by} (예전 가정 ${c0.hole.embed.toFixed(1)} mm)`);
    ok(Math.abs(c1.hole.embed - r2.applied) < 1e-9 && Math.abs((c0.pinLength - c1.pinLength) - (c0.hole.embed - c1.hole.embed)) < 1e-9, `압입: 캐리어 구멍 · 핀 길이에 반영 (핀 ${c0.pinLength.toFixed(1)} → ${c1.pinLength.toFixed(1)} mm)`);
    ok(r2.sfBearing >= 1 && r2.edgeP > 0, `압입: 2단 구멍 가장자리 면압 ${r2.edgeP.toFixed(0)} MPa · 여유 ${r2.sfBearing.toFixed(2)}배`);
    ok(r1 && !r1.double && r1.fsh > r1.fshRigid && r1.applied >= Math.max(r1.base, r1.reqStiff, r1.reqBearing ?? 0) - 0.5 && Math.abs(after.ctx.stages[0].carrier.width - r1.applied) < 1e-9, `압입: 1단(편단) 판 ${r1 && r1.applied} mm = max(규칙 ${r1 && r1.base} · 강성 ${r1 && r1.reqStiff} · 면압 ${r1 && r1.reqBearing}) — ${r1 && r1.by}, 면압 여유 ${r1 && r1.sfBearing && r1.sfBearing.toFixed(2)}배`);
    ok(after.verdict.map(v => v.ok).join('') === v0 && !(after.engine.diffs || []).some(d => !INTENDED.test(d.label)), '압입: 판정 결과 불변 · 의도하지 않은 차이 0');
    ok(PR.of(after, D, 'pin2').some(r => /압입 깊이/.test(r.k)) && PR.of(after, D, 'pin1').some(r => /압입 깊이/.test(r.k)) && c1.rules.some(r => /핀 구멍/.test(r.k) && /핀 지지 강성 계산/.test(r.src)), '압입: 부품 규칙 칸에 표시');
    const again = RS.sizeEmbed(D, E), a2 = again.stages.find(s => s.stage === 2), a1 = again.stages.find(s => s.stage === 1); ok(a2.applied === r2.applied && a1.applied === r1.applied, '압입: 다시 계산해도 같은 값(수렴)');
    // 하중을 3배로 → 편단 판이 면압 · 강성 때문에 두꺼워지고, 하중을 되돌리면 규칙 두께로 돌아온다
    const D3 = JSON.parse(JSON.stringify(D)); D3.req.Trated *= 3; D3.req.Tpeak *= 3; D3.req.Temerg *= 3; const s3 = RS.sizeEmbed(D3, E), h1 = s3 && s3.stages.find(s => s.stage === 1);
    ok(h1 && h1.applied >= r1.applied && (h1.applied > h1.base ? D3.stages[0].carrier.widthBase === h1.base : true), `압입: 토크 3배 → 1단 판 ${h1 && h1.base} → ${h1 && h1.applied} mm (${h1 && h1.by}), 면압 여유 ${h1 && h1.sfBearing && h1.sfBearing.toFixed(2)}배`);
    D3.req.Trated /= 3; D3.req.Tpeak /= 3; D3.req.Temerg /= 3; const s4 = RS.sizeEmbed(D3, E), b1 = s4.stages.find(s => s.stage === 1); ok(b1.applied === r1.applied && D3.stages[0].carrier.width === D.stages[0].carrier.width, '압입: 하중을 되돌리면 판 두께도 되돌아온다');
    const D2 = JSON.parse(JSON.stringify(D)); D2.stages[1].pin.embedAuto = false; D2.stages[1].pin.embed = 5; D2.stages[0].carrier.widthAuto = false; const w0 = D2.stages[0].carrier.width; RS.sizeEmbed(D2, E); ok(D2.stages[1].pin.embed === 5 && D2.stages[0].carrier.width === w0, '압입: 직접 지정(embedAuto · widthAuto = false)은 건드리지 않음'); }
  // 인서트 링 돌기 수 · 길이 자동 계산: 가공 수 최소(분할이 정수 각도인 개수 ≥ 3, 길이 6 ~ min(18, 링 길이 60 %) mm · 0.5 단위) 안에서 강도를 만족 → 엔진 형상 · 3D 질량 · 부품 규칙에 반영
  { const PR = require('./part-rules.js'), d = JSON.parse(JSON.stringify(globalThis.__DESIGN)); d.stages.forEach(s => { s.beta = 0; }); d.config.ringType = 'insert'; C.ensure(d); C.applyNeedles(d);
    const g0 = E.prepare(d).stages[0].geo.ringInsert, sz = RS.sizeParts(d, E), L = sz.ringLug, I = L && L.info[0], R = E.analyze(d), g = R.ctx.stages[0].geo.ringInsert, k = R.connections && R.connections.lugs[0];
    ok(L && L.auto && I && g.lug.by === 'calc' && g.lug.n === I.n && g.lug.length === I.length && 360 % g.lug.n === 0 && g.lug.n >= 3 && g.lug.n <= g0.lug.n, `돌기: 도면 비례 ${g0.lug.n}개 · ${I && I.lengthDrawing.toFixed(1)} mm → ${g.lug.n}개 · ${g.lug.length} mm (${I && I.by})`);
    ok(I.length >= I.Lmin - 1e-9 && I.length <= I.Lmax + 1e-9 && Math.abs(I.length * 2 - Math.round(I.length * 2)) < 1e-9 && I.Lmax <= 18 && I.Lmax <= 0.6 * I.ringLen + 1e-9, `돌기: 길이가 가공 한계 안 (${I.Lmin} ~ ${I.Lmax} mm, 링 길이 ${I.ringLen.toFixed(1)} mm)`);
    ok(k && k.n === g.lug.n && Math.abs(k.length - g.lug.length) < 1e-9 && k.sf >= 1, `돌기: 적용 후 강도 여유 ${k && k.sf.toFixed(1)}배 (1 이상)`);
    ok(PR.of(R, d, 'ring1').some(r => /회전 멈춤/.test(r.k) && /분할/.test(r.v) && /가공 한계/.test(r.why)), '돌기: 부품 규칙 칸에 표시');
    const again = RS.sizeRingLugs(d, E); ok(again.info[0].n === I.n && again.info[0].length === I.length, '돌기: 다시 계산해도 같은 값(수렴)');
    const d2 = JSON.parse(JSON.stringify(d)); d2.req.Trated *= 40; d2.req.Tpeak *= 40; d2.req.Temerg *= 40; const L2 = RS.sizeRingLugs(d2, E), i2 = L2 && L2.info[0];
    ok(i2 && (i2.n > I.n || i2.length > I.length) && i2.sf >= 1 && i2.by === '강도' && 360 % i2.n === 0 && i2.length <= i2.Lmax + 1e-9, `돌기: 토크 40배 → ${i2 && i2.n}개 · ${i2 && i2.length} mm (강도가 결정, 여유 ${i2 && i2.sf.toFixed(2)}배)`);
    const d3 = JSON.parse(JSON.stringify(d)); d3.config.ringLug = { n: [10, 10], auto: false }; RS.sizeRingLugs(d3, E); ok(E.prepare(d3).stages[0].geo.ringInsert.lug.n === 10, '돌기: 직접 지정(auto = false)은 건드리지 않음');
    const d4 = JSON.parse(JSON.stringify(d)); d4.config.ringType = 'integral'; RS.sizeRingLugs(d4, E); ok(!d4.config.ringLug, '돌기: 일체형 링으로 바꾸면 설정 제거'); }
  // 핀 박힘부 탄성 지지의 판정 반영: 완전 고정 가정과 견줘 불리한 쪽만 쓴다 — 느슨해지는 방향으로는 바뀌지 않고, 박힘이 얕아 불리해지면 안전율이 내려간다
  { const d = JSON.parse(JSON.stringify(designs[designs.length - 1][1])); C.ensure(d); C.applyNeedles(d);
    const J = E.analyzeJS(JSON.parse(JSON.stringify(d))), R = E.analyze(d), rows = R.rated.rows.filter(r => /^\d-(0-0|0-1|1-1|1-2)$/.test(r.id));
    ok(R.engine.embed && rows.every(r => { const j = J.rated.rows.find(x => x.id === r.id); return r.SH <= j.SH * (1 + 1e-6) && r.SF <= j.SF * (1 + 1e-6); }), `탄성 지지: 어느 행도 완전 고정 가정보다 느슨해지지 않음 (불리해진 행 ${R.engine.embed && R.engine.embed.rows}개)`);
    const me = RS.evalInput(RS.toCaseInput(d, E, { embed: true })).metrics, mr = RS.evalInput(RS.toCaseInput(d, E, { embed: false })).metrics, tags = ['sun', 'p_sp', 'p_pr', 'ring'];
    ok([1, 2].every(s => tags.every((t, q) => { const row = R.rated.rows.find(r => r.id === `${s - 1}-${q < 2 ? 0 : 1}-${[0, 1, 1, 2][q]}`); return Math.abs(row.SH - Math.min(me[`sh_s${s}_${t}`], mr[`sh_s${s}_${t}`])) < 1e-9 && Math.abs(row.SF - Math.min(me[`sf_s${s}_${t}`], mr[`sf_s${s}_${t}`])) < 1e-9; })), '탄성 지지: 판정 값 = min(완전 고정, 탄성 지지)');
    // 1단(편단) 판을 1.5 mm로 얇게 → 핀이 크게 기울어 탄성 지지 쪽이 불리 → 안전율 하락
    const d2 = JSON.parse(JSON.stringify(d)); d2.stages[0].carrier.width = 1.5; d2.stages[0].carrier.widthAuto = false; const J2 = E.analyzeJS(JSON.parse(JSON.stringify(d2))), R2 = E.analyze(d2), s1 = R => Math.min(...R.rated.rows.filter(r => /^0-/.test(r.id)).map(r => r.SH));
    ok(R2.engine.embed && R2.engine.embed.rows > 0 && s1(R2) < s1(J2) * (1 - 1e-4), `탄성 지지: 판 1.5 mm면 1단 치면 안전율 ${s1(J2).toFixed(3)} → ${s1(R2).toFixed(3)} (불리한 쪽 적용 ${R2.engine.embed && R2.engine.embed.rows}행)`);
    const vJ = J2.verdict.find(v => v.id === '정격 토크 · 목표 수명 (기어)'), vR = R2.verdict.find(v => v.id === '정격 토크 · 목표 수명 (기어)');
    ok(R2.engine.capacityAdj && vR.value < vJ.value * (1 - 1e-4) && vR.ok === (vR.value >= d2.req.Trated) && Math.abs(R2.capacityLife - vR.value) < 1e-9, `탄성 지지: 허용 토크 판정도 함께 내려감 (${vJ.value.toFixed(2)} → ${vR.value.toFixed(2)} N·m, ${vR.ok ? '충족' : '미달'})`);
    ok(!R.engine.capacityAdj && R.verdict.find(v => v.id === '정격 토크 · 목표 수명 (기어)').value === J.verdict.find(v => v.id === '정격 토크 · 목표 수명 (기어)').value, '탄성 지지: 불리해지지 않으면 허용 토크 판정은 그대로'); }
  // 숨은 낙관 가정 표시: 잇줄 오차 상쇄형 식(판정)과 상쇄 없는 식의 차이를 경고로 보여 준다 — 판정은 바꾸지 않음
  { const d = JSON.parse(JSON.stringify(designs[designs.length - 1][1])); C.ensure(d); C.applyNeedles(d); const J = E.analyzeJS(JSON.parse(JSON.stringify(d))), R = E.analyze(d), b = R.engine.band;
    ok(b && b.length === 2 && b.every(x => x.SHadd < x.SH && x.KHbAdd > x.KHb && x.fbxAdd > x.fbx), `상쇄 가정: 1단 치면 안전율 ${b && b[0].SH.toFixed(2)} → ${b && b[0].SHadd.toFixed(2)}, 2단 ${b && b[1].SH.toFixed(2)} → ${b && b[1].SHadd.toFixed(2)} (상쇄 없이 더하면)`);
    ok((R.warns || []).some(w => /상쇄/.test(w)) && R.verdict.map(v => v.ok).join('') === J.verdict.map(v => v.ok).join(''), '상쇄 가정: 경고로 표시 · 판정은 그대로');
    ok(R.engine.ms < 400, `Rust 계산 시간 ${R.engine.ms.toFixed(0)} ms (추가 계산 포함)`); }
  // 유성 측면 끝 R (RS-JOINT-1 J4): 기본은 표시만(판정 불변), 설정을 켜면 판정 계산에 반영되어 안전율이 내려간다
  { const PR = require('./part-rules.js'), d = JSON.parse(JSON.stringify(globalThis.__DESIGN)); C.ensure(d); C.applyNeedles(d);
    const J = E.analyzeJS(JSON.parse(JSON.stringify(d))), R0 = E.analyze(d), e0 = R0.edgeR && R0.edgeR[0];
    ok(e0 && !e0.applied && e0.dSH < 0 && e0.dSF < 0 && e0.dSH > -0.15 && e0.dSF > -0.2 && Math.abs(e0.bEff - (R0.ctx.stages[0].st.b - 2 * e0.r)) < 1e-9, `끝 R: 1단 R${e0 && e0.r} → 유효 치폭 ${e0 && e0.bEff} mm, 치면 ${e0 && (e0.dSH * 100).toFixed(1)} % · 치근 ${e0 && (e0.dSF * 100).toFixed(1)} % (표시만)`);
    const rows0 = R0.rated.rows.filter(r => /^\d-(0-0|0-1|1-1|1-2)$/.test(r.id)); ok(rows0.every(r => { const j = J.rated.rows.find(x => x.id === r.id); return Math.abs(r.SH - j.SH) < 1e-6 * j.SH && Math.abs(r.SF - j.SF) < 1e-6 * j.SF; }), '끝 R: 기본 설정에서는 정격 안전율 불변');
    ok(PR.of(R0, d, 'planet1').some(r => /측면 끝 R의 강도 영향/.test(r.k)), '끝 R: 부품 규칙 칸에 표시');
    d.config.edgeRStrength = true; const R1 = E.analyze(d), e1 = R1.edgeR && R1.edgeR[0], minSH = R => Math.min(...R.rated.rows.filter(r => /^0-/.test(r.id)).map(r => r.SH));
    ok(e1 && e1.applied && Math.abs(minSH(R1) / minSH(R0) - 1 - e0.dSH) < 1e-6 && Math.abs(e1.dSH - e0.dSH) < 1e-9, `끝 R: 설정을 켜면 판정에 반영 (1단 최소 치면 안전율 ${minSH(R0).toFixed(3)} → ${minSH(R1).toFixed(3)})`); }
  // 소재 물성 표 (Rust 원본): 6종 적재 → 알루미늄 캐리어는 질량 ↓ · 강성 ↓ · 허용값 항복비 · 열팽창 값 표시. 강재 설계는 값 그대로
  { const M = globalThis.PGDMaterials, PG = globalThis.PGD3D, PR = require('./part-rules.js');
    ok(M && M.list.length === 6 && M.get('AL7075-T6').density_g_cm3 < 3 && M.get('S45C').e_mpa === 206000, `소재: 표 ${M && M.list.length}종 적재 (S45C E ${M && M.get('S45C').e_mpa} · AL7075 밀도 ${M && M.get('AL7075-T6').density_g_cm3})`);
    const d = JSON.parse(JSON.stringify(designs[designs.length - 1][1])); C.ensure(d); C.applyNeedles(d); const Rs = E.analyze(d), Ms = PG.partsList(Rs, d).find(p => p.id === 'carrier2');
    const a = JSON.parse(JSON.stringify(d)); a.stages.forEach(s => { s.carrier.material = 'AL7075-T6'; }); RS.sizeParts(a, E); const Ra = E.analyze(a), Ma = PG.partsList(Ra, a).find(p => p.id === 'carrier2');
    ok(Ra.engine.ok && Ma.mass < 0.45 * Ms.mass && Ma.mass > 0.3 * Ms.mass, `소재: 출력 캐리어 S45C ${(Ms.mass * 1000).toFixed(0)} g → AL7075 ${(Ma.mass * 1000).toFixed(0)} g`);
    const ks = Rs.carrierPin[1].carrierYieldScale, ka = Ra.carrierPin[1].carrierYieldScale; ok(ks === 1 && Math.abs(ka - 503 / 490) < 1e-9, `소재: 캐리어 허용값 항복비 S45C ${ks} · AL7075 ${ka.toFixed(3)}`);
    const th = Ra.thermalFit; ok(th && th.stages.some(q => q.pinFit > 0) && Math.abs(th.dT - ((a.lube?.temp ?? 0) - 20)) < 1e-9, `소재: 열팽창 ΔT ${th && th.dT} K · 2단 핀 구멍 +${th && th.stages[1].pinFit.toFixed(2)} µm`);
    ok(PR.of(Ra, a, 'carrier2').some(r => r.k === '재질' && /알루미늄/.test(r.why)) && PR.of(Ra, a, 'carrier2').some(r => /열팽창/.test(r.k)), '소재: 캐리어 규칙 칸에 재질 · 열팽창 표시');
    ok(!Rs.thermalFit, '소재: 강재 캐리어 · 일체형 링이면 열팽창 계산 안 함(같은 팽창)');
    const ri = JSON.parse(JSON.stringify(d)); ri.stages.forEach(s => { s.beta = 0; }); ri.config.ringType = 'insert'; C.ensure(ri); C.applyNeedles(ri); RS.sizeParts(ri, E); const Rr = E.analyze(ri), rf = Rr.thermalFit && Rr.thermalFit.stages.find(q => q.ringFit != null);
    ok(rf && rf.ringFit > 0 && PR.of(Rr, ri, 'ring1').some(r => /열팽창/.test(r.k)), `소재: 인서트 링 ↔ AL 하우징 +${rf && rf.ringFit.toFixed(1)} µm (헐거워짐) 표시`); }
  // 허용 토크 · 정적 강도 (RS-CAP-1): Rust 지표가 나오고 JS와 1e-6 이내 · 판정 목록 값 = Rust 값
  for (const [name, D0] of designs) { const d = JSON.parse(JSON.stringify(D0)); C.ensure(d); C.applyNeedles(d); const J = E.analyzeJS(JSON.parse(JSON.stringify(d))), R = E.analyze(d), inp = RS.toCaseInput(d, E, { cap: true, holdT: R.spectrum?.holdT }), m = RS.evalInput(inp).metrics;
    const close = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
    ok(close(m.cap_life_nm, J.capacityLife) && close(m.cap_inf_nm, J.capacityInf) && close(m.cap_static_nm, J.staticCap) && R.capacityLife === m.cap_life_nm && close(m.static_peak_s, J.peakCheck.S) && close(m.static_emerg_s, J.emergCheck.S)
      && R.verdict.find(v => v.id === '피크 토크 정적 안전율').value === m.static_peak_s, `허용 토크: ${name} Rust ${m.cap_life_nm.toFixed(3)} · JS ${J.capacityLife.toFixed(3)} N·m, 피크 S ${m.static_peak_s.toFixed(3)} · 비상 S ${m.static_emerg_s.toFixed(3)}`); }
  RS.setMode('js'); { const D = JSON.parse(JSON.stringify(globalThis.__DESIGN)); C.ensure(D); C.applyNeedles(D); ok(E.analyze(D).engine.name === 'js', 'JS 엔진으로 전환'); } RS.setMode('rs');
  console.log(fail ? `rs_engine: ${fail} FAILED` : 'rs_engine: all passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
