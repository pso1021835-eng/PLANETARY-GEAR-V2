/* 유성감속기 설계실 V2 — 토크 밸런스 엔진 (사용자 2026-12-01)
 *
 * 설계 철학
 *  ① 모든 파손 모드를 "한계 토크"(그 모드가 요구 안전율에 딱 닿는 출력 토크, 정격 환산)로 바꿔 한 줄에 세운다.
 *     이용률 U = 요구 정격 토크 / 한계 토크.  U = 1 → 한계에 딱 맞음, U < 0.7 → 과잉 설계.
 *  ② 균형 설계: 지배 모드(기어)는 U ≈ 1, 나머지는 남는 살을 줄여 U를 끌어올린다(치폭 · 핀 지름 · 캐리어 판 두께).
 *  ③ 파손 순서: 깨진다면 기어(치면 → 치근)가 먼저. 베어링 · 핀 · 캐리어는 기어보다 먼저 한계에 오면 안 된다(U ≤ 기어 U × 여유).
 *  ④ 정답 탐색: 기준 조건(등급 · 재료 · KA · 수명 · 안전율)은 고정, 형상 · 배치만 바꿔 "최소 스펙을 넘기는 가장 가벼운 안"을 찾는다.
 *     경험 규칙(유성 3개 · 링 공유 등)은 제약이 아니라 "타협 선택지"로 대가(%)를 계산한다.
 *
 * 강도 · 수명 계산 자체는 검증된 기존 엔진(engine.js: ISO 6336 · ISO 281, KISSsoft 대조 90항목)을 그대로 쓴다.
 * 한계 토크 환산은 근사(접촉응력 ∝ √T, 굽힘 · 정적 ∝ T, 수명 ∝ T^-p)이며 표에 '환산'으로 표시한다.
 */
(function (root) {
  'use strict';
  const RULE = {
    v: 'bal-1',
    uGov: [0.93, 1.0],        // 지배(기어) 이용률 목표 범위
    orderMargin: 0.92,        // 베어링 · 구조 U ≤ 기어 최대 U × 0.92 (기어가 먼저 한계에 오도록)
    over: 0.7,                // 이 미만이면 과잉 설계로 표시
    bStep: 0.5,               // 치폭 반올림 (mm)
    bMinPerMod: 5, bMinAbs: 3,         // 치폭 하한 = max(3, 5·m) — 니들 길이 ≥ 2 × 최소 니들 Ø1.5 (사용자 2026-12-03)
    bMaxPerD1: 1.5,                    // 치폭 상한 = 1.5 × 썬 기준원 지름 — 치폭 방향 하중 쏠림 한계(가정값)
    pinD: [4, 5, 6, 7, 8, 9, 10, 11, 12],   // 1 mm 단위 · 최소 Ø4 (사용자 2026-12-03)
    wallMin: { double: 1.5, single: 3, output: 3.5 }, wallStep: 0.5,   // 캐리어 판 두께 하한(가공 · 가정값) · 출력 캐리어 3.5 (사용자 2026-12-03)
    iters: 7,
    ratioTol: 0.01,           // 감속비 오차 ≤ 1 %
    evalBudget: 1200, evalBudgetExhaustive: 8000, geoScan: 12000, geoScanExhaustive: 60000, fixTop: 450, fixTopExhaustive: 3000, keepPerBucket: 8, keepPerBucketExhaustive: 60, pruneAt: 1.12, keep: 12, sameMass: 0.02,   // 해석 횟수 예산 (1회 ≈ 20 ms)
  };
  const fin = Number.isFinite, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const clone = o => JSON.parse(JSON.stringify(o));
  const up = (v, step) => Math.ceil(v / step - 1e-9) * step;

  // ------------------------------------------------------------------ ① 한계 토크 · 이용률 표
  function utilization(R, D) {
    const T = +D.req.Trated, rq = D.req, out = [];
    const add = (cls, stage, part, mode, cond, Tlim, S, Sreq, note) => { if (fin(Tlim) && Tlim > 0) out.push({ cls, stage, part, mode, cond, Tlim, U: T / Tlim, S, Sreq, note: note || '' }); };
    const gearRows = (set, cond, reqH, reqF, Tcond) => (set?.rows || []).forEach(r => {
      const k = T / Tcond;                                   // 그 조건 토크 → 정격 환산
      if (fin(r.SH) && r.SH > 0) add('gear', r.stage, `${r.stage}단 ${r.partName}`, '치면 피팅', cond, Tcond * (r.SH / reqH) ** 2 * k, r.SH, reqH, r.mesh);
      if (fin(r.SF) && r.SF > 0) add('gear', r.stage, `${r.stage}단 ${r.partName}`, '치근 굽힘', cond, Tcond * (r.SF / reqF) * k, r.SF, reqF, r.mesh);
    });
    gearRows(R.rated, '정격 · 수명', rq.SH || 1, rq.SF || 1.4, T);
    gearRows(R.peak, '피크 정적', rq.SHstat || 1, rq.SFstat || 1.2, R.peak?.Tout || rq.Tpeak || 2 * T);
    gearRows(R.emerg, '비상 정적', rq.SHstat || 1, rq.SFstat || 1.2, R.emerg?.Tout || rq.Temerg || 3 * T);
    const life = rq.lifeH || 20000, s0req = rq.s0 || 1;
    (R.bearings || []).forEach(b => { if (!b) return;
      add('bearing', b.stage, `${b.stage}단 유성 베어링`, '수명 L10', '정격 · 수명', T * (b.L10h / life) ** 0.3, b.L10h, life, b.name);
      if (b.governing) add('bearing', b.stage, `${b.stage}단 유성 베어링`, '정적 s0', b.governing.label || '비상', T * b.governing.s0 / s0req, b.governing.s0, s0req, b.name);
    });
    (R.sunSupport || []).forEach(s => { const v = s?.selected; if (!v) return;
      add('bearing', s.stage, `${s.stage}단 썬 지지 베어링`, '수명 L10', '정격 · 수명', T * (v.L10h / life) ** (1 / 3), v.L10h, life, v.model);
      add('bearing', s.stage, `${s.stage}단 썬 지지 베어링`, '정적 s0', '피크', T * v.s0 / s0req, v.s0, s0req, v.model);
    });
    const ob = R.outBearing;
    if (ob) { const p = ob.type === 'ball' ? 1 / 3 : 0.3;
      add('bearing', 0, '출력 베어링', '수명 L10', '정격 · 수명', T * (ob.L10h / life) ** p, ob.L10h, life, ob.name);
      if (ob.governing) add('bearing', 0, '출력 베어링', '정적 s0', ob.governing.label || '비상', T * ob.governing.s0 / s0req, ob.governing.s0, s0req, ob.name);
    }
    (R.carrierPin || []).forEach(cp => { if (!cp) return;
      for (const k of ['bend', 'shear', 'press', 'web']) { const m = cp.modes?.[k]; if (!m || !fin(m.S) || !(m.S > 0)) continue;
        add('structure', cp.stage, k === 'web' ? `${cp.stage}단 캐리어` : `${cp.stage}단 유성 핀`, m.name, m.kind || m.case || '비상', T * m.S, m.S, 1, k); }
    });
    out.sort((a, b) => b.U - a.U);
    const maxOf = f => out.filter(f).reduce((m, x) => Math.max(m, x.U), 0);
    const gearU = maxOf(x => x.cls === 'gear'), brgU = maxOf(x => x.cls === 'bearing'), strU = maxOf(x => x.cls === 'structure');
    // 기어 우선 순서(0.92)는 구조 · 출력 베어링 · 정적에만. 유성 니들 피로수명은 ≤ 1.00만 요구 (2026-12-03 지시)
    const brgOrderU = maxOf(x => x.cls === 'bearing' && !(/유성 베어링/.test(x.part) && /수명/.test(x.mode)));
    const gov = out[0] || null;
    return { rows: out, gearU, brgU, strU, maxU: gov ? gov.U : 0, gov, Tlim: gov ? gov.Tlim : 0,
      orderOk: Math.max(brgOrderU, strU) <= gearU * RULE.orderMargin + 1e-9 || Math.max(brgOrderU, strU) <= RULE.over, brgOrderU,
      over: out.filter(x => x.U < RULE.over).length };
  }
  // 부품(단 · 종류)별 최대 이용률 — 화면 막대표용
  function byPart(u) {
    const m = new Map();
    for (const r of u.rows) { const k = r.part; const cur = m.get(k); if (!cur || r.U > cur.U) m.set(k, r); }
    return [...m.values()].sort((a, b) => b.U - a.U);
  }

  // ------------------------------------------------------------------ 평가 도우미
  function evaluate(D, env) {
    const { E, C, PG } = env;
    try {
      if (env.prepareDesign) env.prepareDesign(D, E, C);
      else {
        if (D.config.sharedRing && D.stages[1]) { E.syncSharedRing(D); const b = D.stages[1], st = E.sharedStage(D.stages[0], b); for (const k of ['p', 'm', 'beta', 'alpha']) b[k] = st[k]; if (st.sharedRing.auto && fin(st.sharedRing.xpFit)) b.xp = +st.sharedRing.xpFit.toFixed(4); }
        if (C) { C.ensure(D); C.applyNeedles(D); }
      }
      const pre = E.prepare ? E.prepare(D) : null;
      if (pre && pre.errors && pre.errors.length) return { ok: false, why: pre.errors[0] };
      const R = E.analyze(D);
      if (R.errors && R.errors.length) return { ok: false, why: R.errors[0], R };
      if (env.prepareDesign && R.engine?.ok === false) return { ok: false, why: R.engine.err || '설계실 계산 실패', R };
      const L = PG.layout(R, D), U = utilization(R, D);
      const bom = PG.partsList(R, D), mass = bom.reduce((s, p) => s + (p.mass || 0) * (p.qty || 1), 0);
      const OD = 2 * Math.max(L.housR, L.flangeR, (L.ringOD || 0) / 2, L.raceOut || 0), H = (L.zBearShoulder ? L.zBearShoulder[1] : L.zFlange[1]) - L.zIn;
      const hard = (R.verdict || []).filter(v => !v.ok).map(v => v.k);
      hard.push(...mountFails({ ctx: R.ctx }, D, L, C));     // 출력 베어링 내륜이 캐리어 보스에 실제로 끼워지는지
      if (C?.geomRuleFails) hard.push(...C.geomRuleFails(D, R.ctx));   // 핀 · 니들 · 출력 캐리어 판 기하 하한
      return { ok: true, R, L, U, mass, OD, H, hard, bom };
    } catch (e) { return { ok: false, why: '계산 오류: ' + e.message }; }
  }
  // 출력 베어링 장착 성립: 보스 외경 = 베어링 내경, 보스 길이 ≥ 내륜 폭, 받침 어깨 ≥ 0.5 mm (사이트 2-8 판정과 같은 기준)
  function mountFails(Rlike, D, L, C) {
    if (!C?.outBearingFit) return [];
    try { const fit = C.outBearingFit(Rlike, D, L); return (fit?.inner?.checks || []).filter(c => ['seatD', 'seatL', 'axial', 'dsmax', 'ringfit'].includes(c.key) && c.status !== 'ok').map(c => `출력 베어링 장착 — ${c.label}: ${c.note}`); }
    catch (e) { return ['출력 베어링 장착 계산 실패']; }
  }
  function mountOk(D, env) {        // 해석 없이 빠르게(기하만)
    const { E, C, PG } = env;
    try { if (C) { C.ensure(D); C.applyNeedles(D); } const ctx = E.prepare(D); if (ctx.errors && ctx.errors.length) return false; return mountFails({ ctx }, D, PG.layout({ ctx }, D), C).length === 0; } catch (e) { return false; }
  }
  const stageOf = (D, i) => D.stages[i];
  const isDouble = st => (st.pin?.type || 'double') !== 'single';
  const wallOf = (st, ev, i) => ev?.R?.ctx?.stages?.[i]?.carrier?.wall;
  function setWall(st, wall) { const b = st.b; st.carrier = st.carrier || {}; st.carrier.groove = null; st.carrier.axialClearance = null; st.carrier.width = isDouble(st) ? +(b + 0.2 + 2 * wall).toFixed(3) : +wall.toFixed(3); if (st.pin) st.pin.wall = null; }
  function setPin(D, i, d) { const st = D.stages[i]; st.pin.d = d; if (D.needle?.[i]) { D.needle[i].Z = null; D.needle[i].Lw = null; } if (st.bearing) delete st.bearing.calc; }

  // ------------------------------------------------------------------ ② 균형 맞추기: 치폭 → 핀 → 캐리어 판, 수렴할 때까지
  // 1단 지지 방식 자동 선택 (사용자 2026-12-03): 정해진 답 없음 — 가볍게 하려면 편단, 핀 지지 강성이 부족하면 양단.
  //   → 편단 · 양단 두 안을 모두 균형 계산해 성립하는 것 중 가벼운 쪽. 핀 강성이 부족하면 치폭 방향 하중 쏠림(KHβ)이 커져 치폭이 늘고 편단 안이 무거워지므로
  //     경계값 없이 양단이 선택됨. 참고 표시: 1단 감속비 > 6이면 양단이 더 안정적(사용자 경험칙, 판정에는 쓰지 않음). opt.support = 'keep'이면 입력 그대로
  function balance(D0, env, opt = {}) {
    const r1 = balanceCore(D0, env, opt), n = D0.config.stages;
    if (opt.support === 'keep' || !(n >= 2) || !D0.stages[0]?.pin) return r1;
    const alt = clone(D0), s0 = alt.stages[0], wasDouble = isDouble(s0);
    s0.pin.type = wasDouble ? 'single' : 'double'; s0.pin.holeMode = wasDouble ? 'through' : 'auto'; s0.pin.depth = null; s0.pin.wall = null;
    s0.carrier = Object.assign({}, s0.carrier, { width: +(wasDouble ? 10 * s0.m : s0.b + 10 * s0.m).toFixed(2), groove: null, axialClearance: null, pocket: null });
    let r2 = null; try { r2 = balanceCore(alt, env, opt); } catch (e) { r2 = null; }
    const okOf = r => !!(r && r.ok && r.feasible), name = d => d ? '양단' : '편단';
    // 무게 차 2 % 이내는 같은 급 → 편단(부품 · 가공이 단순한 쪽) 우선
    const rS = wasDouble ? r2 : r1, rD = wasDouble ? r1 : r2, useD = okOf(rD) && (!okOf(rS) || rD.mass < rS.mass * (1 - RULE.sameMass));
    const pick2 = (useD ? rD : rS) === r2 && r2 != null, win = pick2 ? r2 : r1;
    const i1 = win.R?.ctx?.stages?.[0] ? 1 + Math.abs(E_ring(win.R.ctx.stages[0])) : NaN;
    win.support = { chosen: name(pick2 ? !wasDouble : wasDouble), input: name(wasDouble),
      mass: { [name(wasDouble)]: okOf(r1) ? r1.mass : null, [name(!wasDouble)]: okOf(r2) ? r2.mass : null },
      why: { [name(wasDouble)]: okOf(r1) ? '' : (r1.why || '불성립'), [name(!wasDouble)]: okOf(r2) ? '' : (r2 ? r2.why || '불성립' : '계산 실패') },
      hint: fin(i1) && i1 > 6 ? `1단 감속비 ${i1.toFixed(2)} > 6 — 양단이 더 안정적 (경험칙)` : '' };
    const m = k => win.support.mass[k] != null ? (win.support.mass[k] * 1000).toFixed(0) + ' g' : '불성립';
    (win.log = win.log || []).push(`1단 지지 방식: ${win.support.chosen} (편단 ${m('편단')} · 양단 ${m('양단')})`);
    win.evals = (r1.evals || 0) + (r2?.evals || 0);
    return win;
  }
  const E_ring = stg => stg.st.r != null ? stg.st.r / stg.st.s : (stg.st.s + 2 * stg.st.p) / stg.st.s;
  function balanceCore(D0, env, opt = {}) {
    const D = clone(D0), log = [], n = D.config.stages, T = +D.req.Trated;
    D.stages.slice(0, n).forEach((st, i) => { st.carrier = st.carrier || {}; st.carrier.groove = null; st.carrier.axialClearance = null; if (i > 0 && st.sunBearing == null) st.sunBearing = 'auto'; });
    let ev = evaluate(D, env), evals = 1;
    if (!ev.ok) return { ok: false, why: ev.why, D, evals };
    { const web = ev.U.rows.find(r => r.cls === 'structure' && /기둥/.test(r.mode) && r.U > 1.15); if (web) return { ok: true, feasible: false, why: `${web.part} ${web.mode} U ${web.U.toFixed(2)} (유성 사이 기둥 폭 부족)`, D, R: ev.R, U: ev.U, mass: ev.mass, evals, log }; }
    const bLim = (st, i) => { const d1 = ev.R.ctx.stages[i].geo.parts[0].d || st.m * st.s; return [Math.max(RULE.bMinAbs, RULE.bMinPerMod * st.m), RULE.bMaxPerD1 * d1]; };
    const stageGear = (u, i) => u.rows.filter(r => r.cls === 'gear' && r.stage === i + 1).reduce((m, r) => r.U > m.U ? r : m, { U: 0 });
    const stageRows = (u, i, cls, re) => u.rows.filter(r => r.cls === cls && r.stage === i + 1 && (!re || re.test(r.part))).reduce((m, r) => Math.max(m, r.U), 0);
    const tryStep = (mut, undo, accept) => { mut(); const e2 = evaluate(D, env); evals++; if (e2.ok && accept(e2)) { ev = e2; return true; } undo(); return false; };
    const structLimit = u => Math.max(RULE.over, u.gearU * RULE.orderMargin);
    for (let it = 0; it < RULE.iters; it++) {
      let changed = false;
      // (a) 치폭: 그 단의 기어 최대 U가 목표 범위에 들어오게 (굽힘 ∝ 1/b, 피팅 ∝ 1/√b 근사 → 비례 보정 후 재계산)
      for (let i = 0; i < n; i++) {
        const st = stageOf(D, i), g = stageGear(ev.U, i); if (!(g.U > 0)) continue;
        const [lo, hi] = bLim(st, i), tgt = (RULE.uGov[0] + RULE.uGov[1]) / 2;
        if (g.U >= RULE.uGov[0] && g.U <= RULE.uGov[1]) continue;
        const exp = /피팅/.test(g.mode) ? 2 : 1;                 // b ∝ U^exp
        let bNew = clamp(up(st.b * Math.pow(g.U / tgt, exp), RULE.bStep), up(lo, RULE.bStep), Math.floor(hi / RULE.bStep) * RULE.bStep);
        if (g.U > 1 && bNew <= st.b) bNew = Math.min(Math.floor(hi / RULE.bStep) * RULE.bStep, st.b + RULE.bStep);
        if (Math.abs(bNew - st.b) < 1e-6) continue;
        const old = { b: st.b, w: st.carrier.width, wall: wallOf(st, ev, i) };
        const ok = tryStep(() => { st.b = bNew; if (old.wall > 0) setWall(st, old.wall); }, () => { st.b = old.b; st.carrier.width = old.w; }, e2 => true);
        if (ok) { changed = true; log.push(`${i + 1}단 치폭 ${old.b} → ${bNew} (기어 U ${g.U.toFixed(2)})`); }
      }
      // (b) 유성핀 · 니들: 사용자 규칙 2026-12-03 — 핀 1 mm 단위 굽힘 강도, 니들 Ø2~4(0.5) 수명, 유성 구멍 = 핀 + 2Dw · 림 두께 우선 (checks.sizePinNeedle)
      if (env.C && env.C.sizePinNeedle) {
        const sig = () => JSON.stringify([D.stages.map(s2 => s2.pin && s2.pin.d), (D.needle || []).map(x => x && [x.Dw, x.cage ? `${x.cage.Ew}x${x.cage.Bc}` : 0])]), before = sig();
        try { env.C.sizePinNeedle(D, { uMax: structLimit(ev.U) }); } catch (e) { }   // 기어 우선 순서: 핀 · 니들 이용률 ≤ max(0.7, 기어 × 0.92)
        if (sig() !== before) { const e2 = evaluate(D, env); evals++; if (e2.ok) { ev = e2; changed = true; log.push(`핀 · 니들 자동 선정 ${D.stages.slice(0, n).map((s2, k) => `${k + 1}단 핀 Ø${s2.pin.d} · ${D.needle[k] && D.needle[k].cage ? '케이지 니들 ' + D.needle[k].cage.Fw + '×' + D.needle[k].cage.Ew + '×' + D.needle[k].cage.Bc : '니들 Ø' + (D.needle[k] && D.needle[k].Dw)}`).join(' / ')}`); } }
      }
      // (c) 캐리어 판 두께: 기둥 · 면압이 기어보다 먼저 오지 않는 가장 얇은 판
      for (let i = 0; i < n; i++) {
        const st = stageOf(D, i), dbl = isDouble(st), wall = wallOf(st, ev, i); if (!(wall > 0)) continue;
        const carU = e => Math.max(stageRows(e.U, i, 'structure', /캐리어/), stageRows(e.U, i, 'structure', /핀/));
        const oldW = st.carrier.width, min = dbl ? 5 * st.m - 0.1 : 10 * st.m;   // 벽 규칙: 두께 = 치폭 + 10·m → 벽 5·m − 0.1 (양단) / 10·m (편단) — 사용자 규칙 · 도면 확인 2026-12-03. 강도가 모자랄 때만 두껍게
        if (wall < min - 1e-6) { const wt = Math.ceil(min / RULE.wallStep - 1e-9) * RULE.wallStep; if (tryStep(() => setWall(st, wt), () => { st.carrier.width = oldW; }, e2 => true)) { changed = true; log.push(`${i + 1}단 캐리어 판 ${wall.toFixed(1)} → ${wt.toFixed(1)} (하한)`); } continue; }
        if (carU(ev) > structLimit(ev.U)) { if (tryStep(() => setWall(st, wall + RULE.wallStep), () => { st.carrier.width = oldW; }, e2 => true)) { changed = true; log.push(`${i + 1}단 캐리어 판 ${wall.toFixed(1)} → ${(wall + RULE.wallStep).toFixed(1)}`); } }
        else { let w = wall, from = wall;
          while (w - RULE.wallStep >= min - 1e-9) { const before = ev, w2 = w - RULE.wallStep, ow = st.carrier.width;
            if (!tryStep(() => setWall(st, w2), () => { st.carrier.width = ow; }, e2 => carU(e2) <= structLimit(e2.U) && e2.mass < before.mass && e2.U.gearU <= Math.max(1, before.U.gearU) + 1e-9)) break;
            w = w2; }
          if (w < from - 1e-9) { changed = true; log.push(`${i + 1}단 캐리어 판 ${from.toFixed(1)} → ${w.toFixed(1)} (과잉 축소)`); } }
      }
      if (!changed) break;
    }
    const u = ev.U, feasible = u.maxU <= 1 + 1e-9 && ev.hard.length === 0;
    return { ok: true, feasible, D, R: ev.R, U: u, parts: byPart(u), mass: ev.mass, OD: ev.OD, H: ev.H, hard: ev.hard, log, evals, bom: ev.bom,
      why: feasible ? '' : (u.maxU > 1 ? `${u.gov.part} ${u.gov.mode} U ${u.gov.U.toFixed(2)}` : ev.hard.join(' · ')) };
  }

  // ------------------------------------------------------------------ ③ 정답 탐색
  // spec = { T, ratio, OD(최대 외경), H(최대 높이, 선택), hollow, n3(두 단 유성 3개만), ring: 'any'|'shared'|'sep', helix: 'any'|'spur'|'helical', shift, brg(형번 지정) }
  function estimate(a, b, T) {      // 걸러내기가 아니라 "계산 순서" 정하기용 질량 지표: 필요한 치폭(DB 정격 비례) × 링 외경²
    // 필요한 치폭이 상한(1.5 × 썬 지름)의 1.3배를 넘으면 그 기어로는 토크를 못 받음 → 조합 제외(물리 한계)
    const need = (r, Ts) => { const raw = 10 * r.m * Ts / Math.max(r.Trated, 1e-6), hi = RULE.bMaxPerD1 * r.m * r.zs; return raw > hi * 1.3 ? NaN : clamp(raw, Math.max(RULE.bMinAbs, RULE.bMinPerMod * r.m), hi); };
    const b2 = need(b, T), b1 = need(a, T / b.i);
    return { b1, b2, m: a.OD * a.OD * (b1 + 3) + b.OD * b.OD * (b2 + 6) };
  }
  async function search(baseDesign, spec, env, opt = {}) {
    const { E, V2, stageDB: db } = env, T = +spec.T, t0 = Date.now();
    const c = {}; db.cols.forEach((k, i) => { c[k] = i; });
    const obj = r => ({ i: r[c.i], m: r[c.m], beta: r[c.beta], n: r[c.n], zs: r[c.zs], zp: r[c.zp], zr: r[c.zr], xs: r[c.xs], xp: r[c.xp], xr: r[c.xr], OD: r[c.OD], Trated: r[c.Trated], shift: r[c.shift] });
    const helixOk = b => spec.helix === 'spur' ? b === 0 : spec.helix === 'helical' ? b > 0 : true;
    const rows = db.rows.map(obj).filter(r => r.OD <= spec.OD + 1e-9 && helixOk(r.beta) && (!spec.n3 || r.n === 3) && (spec.shift !== 'none' || !r.shift));
    const byI = rows.slice().sort((x, y) => x.i - y.i), iArr = byI.map(r => r.i);
    const lower = v => { let lo = 0, hi = iArr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (iArr[m] < v) lo = m + 1; else hi = m; } return lo; };
    const req = Object.assign(clone(baseDesign.req), { Dmax: spec.OD, Lmax: spec.H || 150 });
    const brgAll = (env.bearings || []).filter(b => b.C0 > 0 && b.D <= spec.OD + 1e-9 && (!(spec.hollow > 0) || b.d >= spec.hollow - 1e-9) && (!spec.brg || b.model === spec.brg))
      .map(b => ({ b, lim: V2.evaluateBearingLimits(b, req) })).filter(x => x.lim.extOk).sort((x, y) => (x.b.mass || 9) - (y.b.mass || 9));
    if (!brgAll.length) return { ok: false, why: '외력 조건을 견디는 출력 베어링이 없습니다 (외경 · 중공 조건 확인).', best: [], evaluated: 0 };
    // 2단 조합 열거 (감속비 오차 ≤ 1 %), 질량 지표 순으로 정렬
    // 열거: (링 형식 · 단별 유성 수 · 단별 모듈 · 2단 외경대) 묶음마다 지표 상위 K개를 남긴다 — 지표 하나로 전체를 자르면 특정 형태(가늘고 긴 것)만 남기 때문
    const wantShared = spec.ring !== 'sep', wantSep = spec.ring !== 'shared', buckets = new Map(), K = opt.exhaustive ? RULE.keepPerBucketExhaustive : RULE.keepPerBucket; let pairs = 0;
    const put = (a, b, type, est, e) => { pairs++; const bk = `${type}|${a.n}|${b.n}|${a.m}|${b.m}|${Math.round(b.OD / 5)}`; let arr = buckets.get(bk); if (!arr) buckets.set(bk, arr = []);
      arr.push({ a, b, type, est, e }); if (arr.length > K * 3) { arr.sort((x, y) => x.est - y.est); arr.length = K; } };
    for (const a of rows) {
      const lo = lower(spec.ratio * (1 - RULE.ratioTol) / a.i), hiV = spec.ratio * (1 + RULE.ratioTol) / a.i;
      for (let k = lo; k < byI.length && byI[k].i <= hiV; k++) {
        const b = byI[k]; if (a.beta !== b.beta && !(a.beta === 0 || b.beta === 0)) continue;
        const e = estimate(a, b, T); if (!fin(e.m)) continue;
        const shared = a.m === b.m && a.zr === b.zr && a.beta === b.beta && Math.abs(a.xr - b.xr) < 1e-6;
        if (shared && wantShared) put(a, b, 'shared', e.m * 0.93, e);
        if (wantSep) put(a, b, 'sep', e.m, e);
      }
    }
    const cand = { length: pairs }, seen = new Set(), list = [];
    for (const arr of buckets.values()) { arr.sort((x, y) => x.est - y.est); let kept = 0;
      for (const x of arr) { const k = `${x.a.m}/${x.a.zs}/${x.a.zp}/${x.a.n}/${x.a.beta}|${x.b.m}/${x.b.zs}/${x.b.zp}/${x.b.n}/${x.b.beta}|${x.type}`; if (seen.has(k)) continue; seen.add(k); list.push(x); if (++kept >= K) break; } }
    const budget = opt.exhaustive ? RULE.evalBudgetExhaustive : RULE.evalBudget;
    const res = [], fails = {}; let evaluated = 0, evals = 0;
    const bump = k => { fails[k] = (fails[k] || 0) + 1; };
    const build = (x, bE) => { const c2 = { beta: x.a.beta, type: x.type, bearing: bE.b, lim: bE.lim, stages: [x.a, x.b].map(r => ({ m: r.m, s: r.zs, p: r.zp, R: r.zr, n: r.n, beta: r.beta, ratio: r.i, profile: { xs: r.xs, xp: r.xp, xr: r.xr } })) };
      const D = V2.buildDesign(baseDesign, { ratio: spec.ratio, OD: spec.OD, H: spec.H || 150, hollow: spec.hollow }, c2, [up(x.e.b1, RULE.bStep), up(x.e.b2, RULE.bStep)], { grade: V2.RULE.grade }, E);
      D.stages.forEach((st, i) => { st.carrier = st.carrier || {}; st.carrier.groove = null; st.carrier.axialClearance = null; if (i > 0 && st.sunBearing == null) st.sunBearing = 'auto'; }); return D; };
    const brgFor = x => { const ringDa = x.b.m * x.b.zr; return brgAll.filter(o => o.b.d + 1.2 <= ringDa - 0.6); };
    const geo = D => { const { C, PG } = env; if (C) { C.ensure(D); C.applyNeedles(D); } const ctx = E.prepare(D); if (ctx.errors && ctx.errors.length) return { err: ctx.errors[0] };
      const stub = { ctx, rated: { rows: [] }, carrierPin: [], bearings: [], outBearing: { governing: { s0: 9 }, L10h: 1e9 }, sunSupport: [] }, L = PG.layout(stub, D);
      if (mountFails(stub, D, L, C).length) return { mount: true };
      // 캐리어 기둥(유성 사이) 굽힘을 형상 단계에서 미리 확인: 비상 토크, 고정–안내 보 (엔진 carrierModel과 같은 식, 여유 있게 0.85)
      { let later = 1; for (let i = ctx.stages.length - 1; i >= 0; i--) { const sg = ctx.stages[i], car = sg.carrier, wb = car?.web;
          if (car?.double && wb?.I > 0) { const Tc = (D.req.Temerg || 3 * T) / later, F = Tc * 1000 / 2 / (sg.st.n * car.orbit), sig = F * car.groove / 2 * wb.ymax / wb.I;
            if ((D.carrier?.allowB || 300) / sig < 0.85) return { err: '유성 사이 캐리어 기둥 폭 부족' }; }
          later *= sg.geo.ratio; } }
      const OD = 2 * Math.max(L.housR, L.flangeR, (L.ringOD || 0) / 2, L.raceOut || 0); if (OD > spec.OD + 0.05) return { err: '외경 초과' };
      return { mass: PG.partsList(stub, D).reduce((m, p) => m + (p.mass || 0) * (p.qty || 1), 0) }; };
    const pool = [];
    for (let q = 0; q < list.length; q++) {
      if (opt.signal?.aborted) break;
      const x = list[q], brg = []; let m0 = Infinity, why = '출력 베어링 내경에 맞는 캐리어 보스 불가';
      for (const bE of brgFor(x)) { let g; try { g = geo(build(x, bE)); } catch (e) { why = '설계 생성 실패'; continue; }
        if (g.err) { why = g.err.replace(/^\d단 /, '').replace(/[\d.]+/g, '#').slice(0, 36); if (!/외경 초과/.test(g.err)) break; continue; }
        if (g.mount) continue; brg.push(bE); m0 = Math.min(m0, g.mass); if (brg.length >= 2) break; }
      if (!brg.length) { bump(why); continue; }
      pool.push({ x, brg, proj: m0 });
      if (opt.onProgress && q % 400 === 0) { opt.onProgress({ phase: 'scan', pct: Math.round(q / list.length * 30), found: pool.length }); await new Promise(r => setTimeout(r, 0)); }
    }
    pool.sort((p, q) => p.proj - q.proj);
    // ①-2 치폭 보정: 가벼운 순 상위는 강도 해석 1회로 "한계에 맞는 치폭"을 구해 질량을 다시 계산 (DB 추정 치폭은 오차가 큼)
    const nFix = Math.min(pool.length, opt.fixTop || (opt.exhaustive ? RULE.fixTopExhaustive : RULE.fixTop)), fixed = [];
    // 분포 기록(opt.record): 치폭을 맞춘 뒤 한 번 더 계산해 점 하나로 남긴다 — 정답 탐색에는 영향 없음
    const rec = (D, ev, kind, x) => { if (!opt.record || !ev || !ev.ok) return; const parts = byPart(ev.U), mx = parts.length ? parts[0].U : 0, mean = parts.length ? parts.reduce((a, p) => a + Math.min(p.U, 1.2), 0) / parts.length : 0;
      opt.record.push({ kind, mass: ev.mass, OD: ev.OD, H: ev.H, cap: ev.R.reducerCap, maxU: mx, bal: mx > 0 ? mean / mx : 0, gearU: ev.U.gearU, brgU: ev.U.brgU, strU: ev.U.strU, gov: ev.U.gov ? ev.U.gov.part + ' ' + ev.U.gov.mode : '', ok: ev.hard.length === 0 && mx <= 1 + 1e-9,
        type: x.type, n: [x.a.n, x.b.n], m: [x.a.m, x.b.m], z: [[x.a.zs, x.a.zp, x.a.zr], [x.b.zs, x.b.zp, x.b.zr]], i: [x.a.i, x.b.i], b: D.stages.slice(0, 2).map(st => st.b), brg: D.outBearing?.name || '' }); };
    for (let q = 0; q < nFix; q++) {
      if (opt.signal?.aborted) break;
      const p = pool[q]; let D; try { D = build(p.x, p.brg[0]); } catch (e) { continue; }
      const ev = evaluate(D, env); evals++;
      if (!ev.ok) { bump((ev.why || '불가').replace(/^\d단 /, '').replace(/[\d.]+/g, '#').slice(0, 36)); continue; }
      if (ev.U.rows.some(r => r.cls === 'structure' && /기둥/.test(r.mode) && r.U > 1.15)) { bump('유성 사이 캐리어 기둥 폭 부족'); continue; }
      const bs = [0, 1].map(i => { const st = D.stages[i], g = ev.U.rows.filter(r => r.cls === 'gear' && r.stage === i + 1).reduce((m, r) => r.U > m.U ? r : m, { U: 0, mode: '' });
        const d1 = st.m * st.s, lo = Math.max(RULE.bMinAbs, RULE.bMinPerMod * st.m), hi = RULE.bMaxPerD1 * d1; return g.U > 0 ? clamp(up(st.b * Math.pow(g.U / 0.96, /피팅/.test(g.mode) ? 2 : 1), RULE.bStep), up(lo, RULE.bStep), hi * 1.2) : st.b; });
      const x2 = { ...p.x, e: { ...p.x.e, b1: bs[0], b2: bs[1] } }; let g2; try { g2 = geo(build(x2, p.brg[0])); } catch (e) { continue; }
      if (g2.err || g2.mount) { bump((g2.err || '출력 베어링 내경에 맞는 캐리어 보스 불가').replace(/^\d단 /, '').replace(/[\d.]+/g, '#').slice(0, 36)); continue; }
      fixed.push({ x: x2, brg: p.brg, proj: g2.mass });
      if (opt.record) { try { const D2 = build(x2, p.brg[0]), e2 = evaluate(D2, env); evals++; rec(D2, e2, 'scan', x2); } catch (e) { } }
      if (opt.onProgress && q % 8 === 0) { opt.onProgress({ phase: 'scan', pct: 30 + Math.round(q / nFix * 25), found: fixed.length }); await new Promise(r => setTimeout(r, 0)); }
    }
    pool.length = 0; pool.push(...fixed.sort((p, q) => p.proj - q.proj));
    let bestMass = Infinity, bestProj = Infinity;
    for (let q = 0; q < pool.length && evals < budget; q++) {
      if (opt.signal?.aborted) break;
      const { x, brg, proj } = pool[q]; let got = null;
      if (proj > bestProj * RULE.pruneAt) break;                 // 더 볼 필요 없음: 남은 조합은 보정 질량이 최고안보다 12 % 이상 무거움
      for (const bE of brg) {
        let D; try { D = build(x, bE); } catch (e) { continue; }
        const r = balance(D, env); evals += r.evals || 0; evaluated++;
        if (!r.ok || !r.feasible) { if (/출력 베어링/.test(r.why || '')) continue; bump((r.why || '불가').replace(/^\d단 /, '').replace(/[\d.]+/g, '#').slice(0, 36)); break; }
        if (r.OD > spec.OD + 0.05) { bump('외경 초과'); break; }
        if (spec.H > 0 && r.H > spec.H + 0.05) { bump('높이 초과'); break; }
        const ratio = r.R.ratio ?? x.a.i * x.b.i;
        got = { ...r, type: x.type, ratio, bearing: bE.b, stages: r.D.stages.slice(0, 2).map(s => ({ m: s.m, s: s.s, p: s.p, R: s.r || s.s + 2 * s.p, n: s.n, b: s.b, beta: s.beta || 0, pin: s.pin.d })), cap: r.U.Tlim, vol: r.OD * r.OD * r.H };
        break;
      }
      if (got) { if (opt.record) rec(got.D, { ok: true, mass: got.mass, OD: got.OD, H: got.H, R: got.R, U: got.U, hard: got.hard }, 'bal', x);
        res.push(got); if (got.mass < bestMass) { bestMass = got.mass; bestProj = Math.min(bestProj, proj); } }
      if (opt.onProgress) { opt.onProgress({ phase: 'eval', pct: Math.min(99, 55 + Math.round(Math.max(0, evals - nFix) / Math.max(1, budget - nFix) * 45)), found: res.length }); await new Promise(r => setTimeout(r, 0)); }
    }
    const complete = !(evals >= budget);                          // 예산 안에 가지치기 조건까지 도달 = 훑은 범위 안에서는 끝까지 봄
    const rank = (p, q) => Math.abs(p.mass - q.mass) / Math.min(p.mass, q.mass) <= RULE.sameMass ? p.vol - q.vol : p.mass - q.mass;
    res.sort(rank);
    return { ok: res.length > 0, best: res.slice(0, RULE.keep), pairs: cand.length, scanned: list.length, complete, evaluated, evals, found: res.length, fails, ms: Date.now() - t0,
      why: res.length ? '' : '조건을 만족하는 조합이 없습니다: ' + Object.entries(fails).sort((p, q) => q[1] - p[1]).slice(0, 3).map(([k, v]) => `${k} ${v}건`).join(' · ') };
  }

  // ------------------------------------------------------------------ ④ 정답 + 타협 선택지(대가 %)
  async function solve(baseDesign, spec, env, opt = {}) {
    const prog = (label, lo, hi) => p => opt.onProgress && opt.onProgress({ ...p, label, pct: Math.round(lo + (hi - lo) * (p.pct || 0) / 100) });
    const answer = await search(baseDesign, spec, env, { ...opt, onProgress: prog('정답 탐색', 0, 55) });
    const out = { rule: RULE.v, spec, answer, tradeoffs: [] };
    if (!answer.ok || opt.noTradeoffs) return out;
    const base = answer.best[0];
    if (opt.answerOnly) return out;
    const variants = [
      { key: 'n3', label: '두 단 모두 유성 3개', spec: { ...spec, n3: true }, skip: base.stages.every(s => s.n === 3) },
      { key: 'shared', label: '1·2단 링기어 공유', spec: { ...spec, ring: 'shared' }, skip: base.type === 'shared' },
      { key: 'n3shared', label: '유성 3개 + 링 공유', spec: { ...spec, n3: true, ring: 'shared' }, skip: base.type === 'shared' && base.stages.every(s => s.n === 3) },
    ];
    let k = 0;
    for (const v of variants) {
      const lo = 55 + k * 15; k++;
      if (v.skip) { out.tradeoffs.push({ key: v.key, label: v.label, same: true, row: base, massPct: 0, volPct: 0 }); continue; }
      const r = await search(baseDesign, v.spec, env, { ...opt, onProgress: prog(v.label, lo, lo + 15) });
      const row = r.best && r.best[0];
      out.tradeoffs.push(row ? { key: v.key, label: v.label, row, massPct: (row.mass / base.mass - 1) * 100, volPct: (row.vol / base.vol - 1) * 100 } : { key: v.key, label: v.label, none: true, why: r.why });
    }
    opt.onProgress && opt.onProgress({ phase: 'done', pct: 100 });
    return out;
  }

  // 부품별 지배 이유 (사용자 2026-12-03): 강도 지배(이용률 ≥ 0.85) / 하한 지배(제조 · 장착 하한에 닿아 크기가 정해짐) / 여유
  // + 1단 무게 비중(참고 지표 — 사용자 경험값 15~25 %, 제약 아님). ev = evaluate() 결과, C = PGDChecks
  function partReasons(ev, D, C) {
    if (!ev || !ev.ok) return null;
    const G = (C && C.GEO_RULES) || { PIN_MIN: 4, PIN_PER_DW: 2, LW_PER_DW: 2, OUT_PLATE_MIN: 3.5 }, n = D.config.stages || D.stages.length, ctx = ev.R.ctx, eps = 0.02;
    const Umax = f => ev.U.rows.filter(f).reduce((m, r) => Math.max(m, r.U), 0), near = (a, b) => fin(a) && fin(b) && Math.abs(a - b) <= eps;
    const total = ev.bom.reduce((s, q) => s + (q.mass || 0) * (q.qty || 1), 0), out = [];
    for (const q of ev.bom) {
      const mass = (q.mass || 0) * (q.qty || 1), mt = /(\d)$/.exec(q.id || ''), k = mt ? +mt[1] : 0, i = k - 1, st = D.stages[i], N = D.needle && D.needle[i], g = ctx.stages[i] && ctx.stages[i].geo, c = ctx.stages[i] && ctx.stages[i].carrier;
      const name = String(q.name).replace(/\s*\(.*\)$/, ''), floors = []; let U = 0;
      const bMin = st ? Math.max(RULE.bMinAbs, RULE.bMinPerMod * st.m) : 0, Dw = N && N.use ? +N.Dw : NaN;
      if (/^sun|^planet/.test(q.id) && st) { U = Umax(r => r.cls === 'gear' && r.part === `${k}단 ${/^sun/.test(q.id) ? '썬' : '유성'}`);
        if (st.b <= bMin + eps) floors.push(`치폭 하한 ${bMin}`); if (fin(Dw) && st.b <= G.LW_PER_DW * Dw + eps) floors.push('치폭 = 2 × 니들'); }
      else if (/^ring/.test(q.id) && g) { U = Umax(r => r.cls === 'gear' && r.part === `${k}단 링`); const rim = (g.rims[2].diameter - g.parts[2].df) / 2; if (rim <= 3.0 + eps) floors.push('링 살두께 3 mm'); }
      else if (/^pin/.test(q.id) && st) { U = Umax(r => r.cls === 'structure' && r.part === `${k}단 유성 핀`);
        if (st.pin.d <= G.PIN_MIN + eps) floors.push(`핀 최소 Ø${G.PIN_MIN}`); if (fin(Dw) && near(st.pin.d, G.PIN_PER_DW * Dw)) floors.push('핀 = 2 × 니들'); }
      else if (/^needle/.test(q.id)) { U = Umax(r => r.cls === 'bearing' && r.part === `${k}단 유성 베어링`); if (fin(Dw) && Dw <= 1.5 + eps) floors.push('니들 최소 Ø1.5'); }
      else if (/^carrier/.test(q.id) && c && st) { U = Umax(r => r.cls === 'structure' && (r.part === `${k}단 캐리어` || r.part === `${k}단 유성 핀`));
        const dbl = (st.pin.type || 'double') !== 'single', wMin = dbl ? 5 * st.m - 0.1 : 10 * st.m;
        if (c.wall <= wMin + eps) floors.push(dbl ? `벽 = 5m − 0.1 (${(+wMin).toFixed(1)})` : `판 = 10m (${(+wMin).toFixed(1)})`);
        const ds = D.outBearing && D.outBearing.innerShoulderD; if (k === n && near(c.outerD, ds)) floors.push('외경 = 베어링 어깨'); else if (near(c.outerD, c.needleCover)) floors.push('외경 = 니들 덮개');
        if (c.boss) floors.push('몸체 = 출력 베어링 내경 × 폭'); }
      else if (/xroller/.test(q.id)) { U = Umax(r => r.part === '출력 베어링'); floors.push('외력 · 링 맞춤 선정'); }
      else U = Umax(r => r.part && name.indexOf(r.part) >= 0);
      const reason = U >= 0.85 ? '강도' : floors.length ? '하한' : '여유';
      out.push({ id: q.id, name, stage: k, mass: +(mass * 1000).toFixed(1), U: +U.toFixed(2), reason, floors });
    }
    const m1 = out.filter(p => p.stage === 1).reduce((s, p) => s + p.mass, 0);
    return { parts: out, total: +(total * 1000).toFixed(1), stage1Share: total > 0 ? m1 / (total * 1000) : NaN, share: { lo: 0.15, hi: 0.25, src: '사용자 경험값 (가정값 · 참고 지표)' } };
  }
  const api = { RULE, utilization, byPart, evaluate, balance, search, solve, partReasons };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGDBalance = api;
})(typeof self !== 'undefined' ? self : this);
