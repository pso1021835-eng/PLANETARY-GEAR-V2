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
    bMinPerMod: 5, bMinAbs: 2.5,       // 치폭 하한 = max(2.5, 5·m) — 가공 한계(가정값)
    bMaxPerD1: 1.5,                    // 치폭 상한 = 1.5 × 썬 기준원 지름 — 치폭 방향 하중 쏠림 한계(가정값)
    pinD: [2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 10, 12],
    wallMin: { double: 1.5, single: 3 }, wallStep: 0.5,   // 캐리어 판 두께 하한(가공 · 가정값)
    iters: 7,
    ratioTol: 0.01,           // 감속비 오차 ≤ 1 %
    evalBudget: 1400, evalBudgetExhaustive: 7000, keep: 12, sameMass: 0.02,   // 해석 횟수 예산 (1회 ≈ 20 ms)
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
    const gov = out[0] || null;
    return { rows: out, gearU, brgU, strU, maxU: gov ? gov.U : 0, gov, Tlim: gov ? gov.Tlim : 0,
      orderOk: Math.max(brgU, strU) <= gearU * RULE.orderMargin + 1e-9 || Math.max(brgU, strU) <= RULE.over,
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
      if (D.config.sharedRing && D.stages[1]) { E.syncSharedRing(D); const b = D.stages[1], st = E.sharedStage(D.stages[0], b); for (const k of ['p', 'm', 'beta', 'alpha']) b[k] = st[k]; if (st.sharedRing.auto && fin(st.sharedRing.xpFit)) b.xp = +st.sharedRing.xpFit.toFixed(4); }
      if (C) { C.ensure(D); C.applyNeedles(D); }
      const pre = E.prepare ? E.prepare(D) : null;
      if (pre && pre.errors && pre.errors.length) return { ok: false, why: pre.errors[0] };
      const R = E.analyze(D);
      if (R.errors && R.errors.length) return { ok: false, why: R.errors[0], R };
      const L = PG.layout(R, D), U = utilization(R, D);
      const bom = PG.partsList(R, D), mass = bom.reduce((s, p) => s + (p.mass || 0) * (p.qty || 1), 0);
      const OD = 2 * Math.max(L.housR, L.flangeR, (L.ringOD || 0) / 2, L.raceOut || 0), H = (L.zBearShoulder ? L.zBearShoulder[1] : L.zFlange[1]) - L.zIn;
      const hard = (R.verdict || []).filter(v => !v.ok).map(v => v.k);
      hard.push(...mountFails({ ctx: R.ctx }, D, L, C));     // 출력 베어링 내륜이 캐리어 보스에 실제로 끼워지는지
      return { ok: true, R, L, U, mass, OD, H, hard, bom };
    } catch (e) { return { ok: false, why: '계산 오류: ' + e.message }; }
  }
  // 출력 베어링 장착 성립: 보스 외경 = 베어링 내경, 보스 길이 ≥ 내륜 폭, 받침 어깨 ≥ 0.5 mm (사이트 2-8 판정과 같은 기준)
  function mountFails(Rlike, D, L, C) {
    if (!C?.outBearingFit) return [];
    try { const fit = C.outBearingFit(Rlike, D, L); return (fit?.inner?.checks || []).filter(c => ['seatD', 'seatL', 'axial'].includes(c.key) && c.status !== 'ok').map(c => `출력 베어링 장착 — ${c.label}: ${c.note}`); }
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
  function balance(D0, env, opt = {}) {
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
      // (b) 핀 지름: 핀 강도 · 유성 베어링이 기어보다 먼저 오지 않는 가장 작은 지름
      for (let i = 0; i < n; i++) {
        const st = stageOf(D, i), lim = structLimit(ev.U);
        const pinU = () => Math.max(stageRows(ev.U, i, 'structure', /핀/), stageRows(ev.U, i, 'bearing', /유성/));
        const cur = st.pin.d, k = RULE.pinD.indexOf(cur) >= 0 ? RULE.pinD.indexOf(cur) : RULE.pinD.findIndex(d => d >= cur);
        if (pinU() > lim) { for (let j = k + 1; j < RULE.pinD.length; j++) { const d = RULE.pinD[j]; if (tryStep(() => setPin(D, i, d), () => setPin(D, i, cur), e2 => true)) { changed = true; log.push(`${i + 1}단 핀 Ø${cur} → Ø${d} (핀 · 베어링 U 초과)`); if (pinU() <= structLimit(ev.U)) break; } else break; } }
        else if (k > 0) { const d = RULE.pinD[k - 1], before = ev;
          const ok = tryStep(() => setPin(D, i, d), () => setPin(D, i, cur), e2 => { const l2 = structLimit(e2.U); return Math.max(stageRows(e2.U, i, 'structure', /핀/), stageRows(e2.U, i, 'bearing', /유성/)) <= l2 && e2.mass <= before.mass + 1e-9 && e2.U.gearU <= Math.max(1, before.U.gearU) + 1e-9; });
          if (ok) { changed = true; log.push(`${i + 1}단 핀 Ø${cur} → Ø${d} (과잉 축소)`); } }
      }
      // (c) 캐리어 판 두께: 기둥 · 면압이 기어보다 먼저 오지 않는 가장 얇은 판
      for (let i = 0; i < n; i++) {
        const st = stageOf(D, i), dbl = isDouble(st), wall = wallOf(st, ev, i); if (!(wall > 0)) continue;
        const carU = e => Math.max(stageRows(e.U, i, 'structure', /캐리어/), stageRows(e.U, i, 'structure', /핀/));
        const oldW = st.carrier.width, min = RULE.wallMin[dbl ? 'double' : 'single'];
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
    const cand = [], wantShared = spec.ring !== 'sep', wantSep = spec.ring !== 'shared';
    for (const a of rows) {
      const lo = lower(spec.ratio * (1 - RULE.ratioTol) / a.i), hiV = spec.ratio * (1 + RULE.ratioTol) / a.i;
      for (let k = lo; k < byI.length && byI[k].i <= hiV; k++) {
        const b = byI[k]; if (a.beta !== b.beta && !(a.beta === 0 || b.beta === 0)) continue;
        const shared = a.m === b.m && a.zr === b.zr && a.beta === b.beta && Math.abs(a.xr - b.xr) < 1e-6;
        const e = estimate(a, b, T); if (!fin(e.m)) continue;
        if (shared && wantShared) cand.push({ a, b, type: 'shared', est: e.m * 0.93, e });
        if (wantSep) cand.push({ a, b, type: 'sep', est: e.m, e });
      }
      if (cand.length > 150000) { cand.sort((x, y) => x.est - y.est); cand.length = 30000; }   // 메모리 보호: 지표 하위는 버림(계산 순서용)
    }
    cand.sort((x, y) => x.est - y.est);
    // 계산 순서: 질량 지표만 믿으면 가늘고 긴 조합에 몰리므로, (링 형식 · 단별 유성 수 · 2단 모듈 · 2단 외경대) 묶음마다
    // 지표가 좋은 것부터 번갈아 뽑는다. 해석 횟수 예산 안에서 모든 묶음을 고르게 본다.
    const budget = opt.exhaustive ? RULE.evalBudgetExhaustive : RULE.evalBudget, seen = new Set(), buckets = new Map();
    for (const x of cand) { const k = `${x.a.m}/${x.a.zs}/${x.a.zp}/${x.a.n}/${x.a.beta}|${x.b.m}/${x.b.zs}/${x.b.zp}/${x.b.n}/${x.b.beta}|${x.type}`; if (seen.has(k)) continue; seen.add(k);
      const bk = `${x.type}|${x.a.n}|${x.b.n}|${x.b.m}|${Math.round(x.b.OD / 6)}`; if (!buckets.has(bk)) buckets.set(bk, []); const arr = buckets.get(bk); if (arr.length < 40) arr.push(x); }
    const order = [...buckets.values()].sort((p, q) => p[0].est - q[0].est), list = [];
    for (let r = 0; r < 40; r++) for (const arr of order) if (arr[r]) list.push(arr[r]);
    const res = [], fails = {}; let evaluated = 0, evals = 0;
    const bump = k => { fails[k] = (fails[k] || 0) + 1; };
    const build = (x, bE) => { const c2 = { beta: x.a.beta, type: x.type, bearing: bE.b, lim: bE.lim, stages: [x.a, x.b].map(r => ({ m: r.m, s: r.zs, p: r.zp, R: r.zr, n: r.n, beta: r.beta, ratio: r.i, profile: { xs: r.xs, xp: r.xp, xr: r.xr } })) };
      const D = V2.buildDesign(baseDesign, { ratio: spec.ratio, OD: spec.OD, H: spec.H || 150, hollow: spec.hollow }, c2, [up(x.e.b1, RULE.bStep), up(x.e.b2, RULE.bStep)], { grade: V2.RULE.grade }, E);
      D.stages.forEach((st, i) => { st.carrier = st.carrier || {}; st.carrier.groove = null; st.carrier.axialClearance = null; if (i > 0 && st.sunBearing == null) st.sunBearing = 'auto'; }); return D; };
    const brgFor = x => { const ringDa = x.b.m * x.b.zr; return brgAll.filter(o => o.b.d + 1.2 <= ringDa - 0.6); };   // 출력 캐리어 보스가 베어링 내경에 들어가야 함
    // ① 훑기: 후보마다 1회 해석 → 고칠 수 없는 탈락(기하 · 기둥 폭)을 거르고 예상 질량을 얻는다
    const scanBudget = Math.round(budget * 0.62), pool = [];
    for (let q = 0; q < list.length && evals < scanBudget; q++) {
      if (opt.signal?.aborted) break;
      const x = list[q], brg = []; let D = null;
      for (const bE of brgFor(x)) { let d2; try { d2 = build(x, bE); } catch (e) { continue; } if (mountOk(d2, env)) { brg.push(bE); if (!D) D = d2; if (brg.length >= 3) break; } }
      if (!D) { bump('출력 베어링 내경에 맞는 캐리어 보스 불가'); continue; }
      const ev = evaluate(D, env); evals += ev.R ? 1 : 0.1; evaluated++;
      if (!ev.ok) { bump((ev.why || '불가').replace(/^\d단 /, '').replace(/[\d.]+/g, '#').slice(0, 36)); continue; }
      const web = ev.U.rows.find(r => r.cls === 'structure' && /기둥/.test(r.mode) && r.U > 1.15); if (web) { bump('유성 사이 캐리어 기둥 폭 부족'); continue; }
      if (ev.OD > spec.OD + 0.05) { bump('외경 초과'); continue; }
      pool.push({ x, brg, proj: ev.mass * (1 + 0.6 * Math.max(0, ev.U.gearU - 1)) * (ev.U.gearU < 0.8 ? 0.8 + 0.25 * ev.U.gearU : 1) });
      if (opt.onProgress && q % 5 === 0) { opt.onProgress({ phase: 'scan', pct: Math.min(60, Math.round(evals / budget * 100)), found: pool.length }); await new Promise(r => setTimeout(r, 0)); }
    }
    pool.sort((p, q) => p.proj - q.proj);
    // ② 균형: 예상 질량이 작은 것부터 치폭 · 핀 · 캐리어를 한계까지 맞춘다 (출력 베어링은 가벼운 것부터 성립하는 것)
    for (let q = 0; q < pool.length && evals < budget; q++) {
      if (opt.signal?.aborted) break;
      const { x, brg } = pool[q]; let got = null;
      for (const bE of brg.slice(0, 3)) {
        let D; try { D = build(x, bE); } catch (e) { continue; }
        const r = balance(D, env); evals += r.evals || 0;
        if (!r.ok || !r.feasible) { if (/출력 베어링/.test(r.why || '')) continue; bump((r.why || '불가').replace(/^\d단 /, '').replace(/[\d.]+/g, '#').slice(0, 36)); break; }
        if (r.OD > spec.OD + 0.05) { bump('외경 초과'); break; }
        if (spec.H > 0 && r.H > spec.H + 0.05) { bump('높이 초과'); break; }
        const ratio = r.R.ratio ?? x.a.i * x.b.i;
        got = { ...r, type: x.type, ratio, bearing: bE.b, stages: r.D.stages.slice(0, 2).map(s => ({ m: s.m, s: s.s, p: s.p, R: s.r || s.s + 2 * s.p, n: s.n, b: s.b, beta: s.beta || 0, pin: s.pin.d })), cap: r.U.Tlim, vol: r.OD * r.OD * r.H };
        break;
      }
      if (got) res.push(got);
      if (opt.onProgress) { opt.onProgress({ phase: 'eval', pct: Math.min(99, Math.round(evals / budget * 100)), found: res.length }); await new Promise(r => setTimeout(r, 0)); }
    }
    const rank = (p, q) => Math.abs(p.mass - q.mass) / Math.min(p.mass, q.mass) <= RULE.sameMass ? p.vol - q.vol : p.mass - q.mass;
    res.sort(rank);
    return { ok: res.length > 0, best: res.slice(0, RULE.keep), pairs: cand.length, evaluated, evals, found: res.length, fails, ms: Date.now() - t0,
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

  const api = { RULE, utilization, byPart, evaluate, balance, search, solve };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGDBalance = api;
})(typeof self !== 'undefined' ? self : this);
