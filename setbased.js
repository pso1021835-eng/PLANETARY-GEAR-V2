/* 유성감속기 설계실 V2 — 집합 기반(교차범위) 설계 계산 (CLD 2026-12-01, 초안)
 *
 * STEP A  기하 · 조립 성립 (단별 DB 행 단위)
 *   - 단별 DB(stage-db.js)는 이미 조립 조건(등간격 · 인접 간섭 · 전위 · 중심거리)을 통과한 행만 가짐
 *   - 여기서는 행마다 치폭 범위 b ∈ [max(2.5, 5m), 1.5 × 썬 기준원 지름] 을 정하고,
 *     그 범위 세 점에서 기존 엔진의 성립 판정(hard)을 돌려 실패한 치폭은 제외한다
 * STEP B  하중 · 수명 → 부품 종류별 "한계 토크" 곡선 (같은 기준: 정격 · 20,000 h · 6급 · KA 1.25 · 입력 2000 rpm)
 *   - 기존 엔진(ISO 6336 · ISO 281 · 핀 · 캐리어)으로 세 치폭에서 계산한 이용률 표를 종류별 최소 한계 토크로 묶음
 *     G(b) 기어(치면 · 치근, 정격 · 피크 · 비상), B(b) 유성 베어링(수명 · 정적), S(b) 구조(핀 · 캐리어 기둥), M(b) 무게
 *   - 세 점 사이는 로그–로그 보간(치폭에 대한 거듭제곱 근사), 밖은 끝 기울기로 연장
 *   - 2단의 유성 베어링은 입력 회전수가 1단 감속비만큼 느림 → 수명 한계 토크 × i1^0.3 (니들 수명 지수 10/3)
 * STEP C  스펙 → 단별 요구 토크 → 단마다 필요한 최소 치폭 → 두 단 조인(교차범위) → 최소 무게 · 분포
 *   - 단 요구: G(b) ≥ S × T단 (기어가 요구 여유 S를 정확히 넘는 가장 좁은 치폭)
 *   - 순서(기어 우선): 베어링 · 구조 이용률 ≤ max(기어 이용률 × k, 0.7)
 *   - 조인: 링 분리 = 감속비 곱 ±1 % (단마다 독립이라 구간 최소값으로 바로 풂), 링 공유 = (m, Zr, β, xr) 키가 같은 쌍
 *   - 결과: 정답(최소 무게) · 구조별 최선 · 후보 · 발목 조건 · 타협 비용 · 외경 × 감속비 지도
 * 모든 값은 근사(라이브러리 보간). 최종안은 기존 엔진 전체 해석으로 다시 검증해야 한다 (tools/setbased-run.cjs --verify).
 */
(function (root) {
  'use strict';
  const RULE = { v: 'sb-1', bMinAbs: 3, bMinPerMod: 5, bMaxPerD1: 1.5, bStep: 0.5, ratioTol: 0.01, over: 0.7, lifeExp: 0.3, housing: 6 };
  const fin = Number.isFinite, up = (v, s) => Math.ceil(v / s - 1e-9) * s;

  // ---------------------------------------------------------------- STEP A + B : 단별 라이브러리 한 행
  // env = { E, C, PG, V2, BAL, base1 (1단 기본 설계), brg (출력 베어링 아무거나 — 단 라이브러리에선 무게 · 판정에서 제외) }
  // 핀 지름 미리 맞춤 (예측 정확도용): 굽힘 안전율 S → d · S^(−1/3)을 1 mm 올림, 판 두께도 핀 지지 길이 규칙으로 다시
  // 기하 하한 (2026-12-03): 핀 ≥ Ø4 · 핀 ≥ 2·Dw · 니들 길이(치폭) ≥ 2·Dw · 출력 캐리어 판 ≥ 3.5
  function presizePin(env, D, i, out) {
    const { E, C } = env, st = D.stages[i]; if (!C || !st?.pin) return;
    try { C.ensure(D); C.applyNeedles(D); const ctx = E.prepare(D); if (ctx.errors?.length) return; const cp = E.carrierPin(ctx, D)[i]; const S = cp?.Sbend; if (!fin(S) || !(S > 0)) return;
      const dn = Math.max(4, Math.ceil(st.pin.d * Math.pow(1 / S, 1 / 3) - 1e-9));
      st.pin.d = dn; const N = D.needle?.[i]; if (N) { N.Dw = Math.max(1.5, Math.floor(Math.min(N.Dw, dn / 2, st.b / 2) * 2 + 1e-9) / 2); const g = ctx.stages[i].geo, maxBore = g.parts[1].df - 2 * 1.2 * 2.25 * st.m; while (dn + 2 * N.Dw > maxBore + 1e-9 && N.Dw > 1.5) N.Dw -= 0.5; N.Z = null; N.Lw = null; } if (st.bearing) delete st.bearing.calc;
      const dbl = st.pin.type !== 'single', plate = dbl ? Math.max(out ? 3.5 : 1.5, .8 * dn) : Math.max(3, dn); st.carrier.width = +(dbl ? st.b + .2 + 2 * plate : plate).toFixed(2); st.pin.wall = null;
    } catch (e) { }
  }
  function libRow(env, r) {
    const { E, V2, BAL } = env, d1 = r.m * r.zs / Math.cos((r.beta || 0) * Math.PI / 180);
    const lo = up(Math.max(RULE.bMinAbs, RULE.bMinPerMod * r.m), RULE.bStep), hi = Math.floor(RULE.bMaxPerD1 * d1 / RULE.bStep) * RULE.bStep;
    if (!(hi >= lo)) return null;
    const mid = Math.min(hi, Math.max(lo, up(10 * r.m, RULE.bStep))), bs = [...new Set([lo, mid === lo || mid === hi ? up(Math.sqrt(lo * hi), RULE.bStep) : mid, hi])].filter(b => b >= lo && b <= hi).sort((a, b) => a - b);
    const pts = [], why = new Set();
    // 한 치폭 · 한 위치 평가. natural = 중간 단 캐리어(기본 형상, 1단 위치) / 아니면 출력 베어링 크기 캐리어(2단 · 출력 위치)
    const at = (b, natural) => {
      const cand = { beta: r.beta, type: 'sep', bearing: env.brg, lim: {}, stages: [{ m: r.m, s: r.zs, p: r.zp, R: r.zr, n: r.n, ratio: r.i, profile: { xs: r.xs, xp: r.xp, xr: r.xr } }] };
      const D = V2.buildDesign(env.base1, { ratio: r.i, OD: 0, H: 0, hollow: 0 }, cand, [b], { grade: 6 }, E);
      // 1단 위치 = 2단 조립에서 만드는 형태 그대로: 편단(한쪽) 지지 핀 · 캐리어 판 10·m · 보스 없음
      if (natural) { Object.assign(D.stages[0].carrier, { outerD: null, minOuterD: null, bossD: null, bossT: 0, width: null }); D.stages[0].pin.type = 'single'; D.stages[0].pin.wall = null; }
      presizePin(env, D, 0, !natural);
      const Tref = Math.max(0.05, r.Trated * b / (10 * r.m));
      Object.assign(D.req, { Trated: Tref, Tpeak: 2 * Tref, Temerg: 3 * Tref, ext: { Fr: 0, Fa: 0, M: 0 } });
      let ev; try { ev = BAL.evaluate(D, env); } catch (e) { ev = { ok: false, why: e.message }; }
      if (!ev.ok) { why.add(String(ev.why || '').slice(0, 40)); return null; }
      // 성립(가공 · 조립)만 탈락 사유로 봄 — 강도 · 수명은 한계 토크로 다룸
      const hard = (ev.R.verdict || []).filter(v => !v.ok && /최소 백래시/.test(v.id)).map(v => v.k).concat(env.C?.geomRuleFails ? env.C.geomRuleFails(D, ev.R.ctx) : []); if (hard.length) { hard.forEach(h => why.add(h.slice(0, 40))); return null; }
      const rows = ev.U.rows.filter(x => x.stage === 1), minT = f => rows.filter(f).reduce((m, x) => Math.min(m, x.Tlim), Infinity);
      const gm = rows.filter(x => x.cls === 'gear').reduce((m, x) => x.Tlim < m.Tlim ? x : m, { Tlim: Infinity });
      // 무게: 기어 · 핀 · 니들 + 캐리어 판(보스 제외)
      const car = ev.R.ctx.stages[0].carrier, bz = car.boss;
      const plates = (car.slabs || []).filter(sl => !(bz && sl.z[0] >= bz[0] - 1e-6 && sl.z[1] <= bz[1] + 1e-6)).reduce((v, sl) => v + Math.PI * (sl.outer ** 2 - sl.inner ** 2) * (sl.z[1] - sl.z[0]), 0) * 7.85e-3;
      const M = ev.bom.filter(p => !/출력베어링|캐리어/.test(p.name)).reduce((s, p) => s + (p.mass || 0) * (p.qty || 1), 0) * 1000 + plates;
      return { G: minT(x => x.cls === 'gear'), B: minT(x => x.cls === 'bearing' && /유성/.test(x.part)), S: minT(x => x.cls === 'structure'), M, pin: D.stages[0].pin.d, gov: gm.part ? `${gm.part.replace(/^1단 /, '')} ${gm.mode}` : '' };
    };
    for (const b of bs) {
      const n1 = at(b, true), n2 = at(b, false); if (!n1 && !n2) continue;
      pts.push({ b, G1: n1 ? n1.G : NaN, B1: n1 ? n1.B : NaN, S1: n1 ? n1.S : NaN, G2: n2 ? n2.G : NaN, B2: n2 ? n2.B : NaN, S2: n2 ? n2.S : NaN,
        M: (n1 || n2).M, pin: (n2 || n1).pin, gov: (n2 || n1).gov });
    }
    if (!pts.length) return { bad: [...why].join(' · ') || '평가 실패' };
    return { d1: +d1.toFixed(3), lo, hi, pts, why: [...why] };
  }

  // 로그–로그 보간
  function interp(pts, key, b) {
    const p = pts.filter(q => fin(q[key]) && q[key] > 0); if (!p.length) return key === 'M' ? Infinity : 0;
    if (p.length === 1) return p[0][key] * (key === 'M' ? 1 : b / p[0].b);
    let k = 0; while (k < p.length - 2 && b > p[k + 1].b) k++;
    const a = p[k], c = p[k + 1], e = Math.log(c[key] / a[key]) / Math.log(c.b / a.b);
    return a[key] * Math.pow(b / a.b, e);
  }
  function inverse(pts, key, T, lo, hi) {   // key(b) ≥ T 가 되는 가장 작은 b — 편단 지지는 넓을수록 약해질 수 있어(비단조) 0.5 mm 간격으로 훑음
    for (let b = lo; b <= hi + 1e-9; b += RULE.bStep) if (interp(pts, key, b) >= T) {
      let a = Math.max(lo, b - RULE.bStep), c = b; if (a < c && interp(pts, key, a) < T) for (let i = 0; i < 30; i++) { const m = (a + c) / 2; if (interp(pts, key, m) >= T) c = m; else a = m; }
      return c; }
    return NaN;
  }

  // ---------------------------------------------------------------- STEP C : 단 하나를 요구 토크에 맞춤
  // Ts = 그 단 출력 토크, speedK = 베어링 수명 회전수 보정, spec.S = 요구 여유 배수, spec.k = 기어 우선 정도
  function fitStage(L, Ts, speedK, spec, role) {   // role 1 = 중간 단(1단), 2 = 출력 단(2단)
    const kG = 'G' + role, kB = 'B' + role, kS = 'S' + role;
    const lim = Math.min(L.hi, L.pts[L.pts.length - 1].b * 1.0001), need = spec.S * Ts;
    let b = inverse(L.pts, kG, need, L.lo, lim), capShort = !fin(b);
    b = capShort ? lim : Math.min(lim, Math.max(L.lo, up(b, RULE.bStep)));
    const G = interp(L.pts, kG, b), B = interp(L.pts, kB, b) * speedK, S = interp(L.pts, kS, b), M = interp(L.pts, 'M', b);
    const Ug = Ts / G, Ub = Ts / B, Us = Ts / S, ord = Math.max(Ug * spec.k, RULE.over);
    let why = '';
    if (capShort) why = '기어 용량 부족 (치폭 상한)';
    else if (Ub > 1 / spec.S) why = '유성 베어링 수명 · 정적 부족';
    else if (Us > 1 / spec.S) why = '핀 · 캐리어 강도 부족';
    else if (Ub > ord) why = '유성 베어링이 기어보다 먼저 한계';
    else if (Us > ord) why = '핀 · 캐리어가 기어보다 먼저 한계';
    const near = L.pts.reduce((m, p) => Math.abs(p.b - b) < Math.abs(m.b - b) ? p : m, L.pts[0]);
    return { ok: !why, why, b, M, Ts, Ug, Ub, Us, X: G / Ts, Y: B / Ts, Z: S / Ts, gearMode: near.gov || '', bMinClamp: b <= L.lo + 1e-9 && G / Ts > spec.S * 1.05,
      gov: Ub > Ug && Ub >= Us ? '유성 베어링' : Us > Ug ? '핀 · 캐리어' : '기어' };
  }

  // 라이브러리 + 단별 DB → 행 객체
  function rowsOf(db, lib) {
    const c = {}; db.cols.forEach((k, i) => { c[k] = i; });
    const out = [];
    const lc = lib.cols || [];
    const unpack = L => L && L.p ? { d1: L.d1, lo: L.lo, hi: L.hi, pts: L.p.map(a => { const o = {}; lc.forEach((k, j) => { o[k] = a[j] == null ? NaN : a[j]; }); return o; }) } : L;
    db.rows.forEach((r, idx) => { const L = unpack(lib.rows[idx]); if (!L || !L.pts) return;
      out.push({ idx, i: r[c.i], m: r[c.m], beta: r[c.beta], n: r[c.n], zs: r[c.zs], zp: r[c.zp], zr: r[c.zr], xs: r[c.xs], xp: r[c.xp], xr: r[c.xr], shift: r[c.shift], OD: r[c.OD], L }); });
    return out;
  }

  // 구간 최소(정렬된 감속비 배열 위 세그먼트 트리)
  function rangeMin(arr, val) {
    const n = arr.length, N = 1 << Math.ceil(Math.log2(Math.max(1, n))), t = new Array(2 * N).fill(-1);
    const better = (a, b) => a < 0 ? b : b < 0 ? a : (val(arr[a]) <= val(arr[b]) ? a : b);
    for (let i = 0; i < n; i++) t[N + i] = i;
    for (let i = N - 1; i > 0; i--) t[i] = better(t[2 * i], t[2 * i + 1]);
    return (l, r) => { let res = -1; for (l += N, r += N; l < r; l >>= 1, r >>= 1) { if (l & 1) res = better(res, t[l++]); if (r & 1) res = better(res, t[--r]); } return res; };
  }
  const lowerB = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].i < v) lo = m + 1; else hi = m; } return lo; };

  // spec = { T, i, D(최대 외경), S(요구 여유 배수), k(기어 우선), Tmin? , allow: {sep, shared, n3, n45} }
  function solve(rows, spec, opt = {}) {
    const T = spec.T, iT = spec.i, tol = RULE.ratioTol, odOk = r => r.OD + RULE.housing <= spec.D + 1e-9;
    const cand = rows.filter(odOk);
    // 단별 맞춤 (상대 단 감속비는 목표 감속비로 근사: 1단 요구 = T · i1 / i, 2단 베어링 보정 = (i / i2)^0.3)
    const s1 = new Map(), s2 = new Map();
    for (const r of cand) {
      const f1 = fitStage(r.L, T * r.i / iT, 1, spec, 1); f1.r = r; f1.mass = f1.M; s1.set(r.idx, f1);
      const f2 = fitStage(r.L, T, Math.pow(iT / r.i, RULE.lifeExp), spec, 2); f2.r = r; f2.mass = f2.M; s2.set(r.idx, f2);
    }
    if (opt.s2) { s2.clear(); for (const [k, v] of opt.s2) s2.set(k, v); }     // 출력단: 실제 출력 베어링으로 다시 계산한 값만 사용
    const fails = {}; const bump = w => { fails[w] = (fails[w] || 0) + 1; };
    const results = [];
    const classes = [['sep', false], ['sep', true], ['shared', false], ['shared', true]];   // [링, 유성 3개만]
    const n3 = r => r.n === 3;
    // 링 분리: 1단 행마다 2단 감속비 구간에서 최소 무게
    for (const [type, only3] of classes) {
      if (type !== 'sep') continue;
      const B = cand.filter(r => (!only3 || n3(r)) && s2.get(r.idx)?.ok).sort((a, b) => a.i - b.i), rm = rangeMin(B, r => s2.get(r.idx).M);
      for (const a of cand) { if (only3 && !n3(a)) continue; const fa = s1.get(a.idx); if (!fa.ok) { bump('1단 ' + fa.why); continue; }
        const l = lowerB(B, iT * (1 - tol) / a.i), h = lowerB(B, iT * (1 + tol) / a.i + 1e-12); if (h <= l) continue;
        const j = rm(l, h); if (j < 0) continue; const b = B[j], fb = s2.get(b.idx);
        results.push(mk('sep', only3, a, b, fa, fb, spec)); }
    }
    // 링 공유: 키 (m, Zr, β, xr) 같은 쌍
    if (!opt.noShared) {
      const key = r => `${r.m}|${r.zr}|${r.beta}|${r.xr.toFixed(4)}`, groups = new Map();
      for (const r of cand) { const k = key(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
      for (const g of groups.values()) for (const a of g) { const fa = s1.get(a.idx); if (!fa.ok) continue;
        let best = null; for (const b of g) { const p = a.i * b.i; if (p < iT * (1 - tol) || p > iT * (1 + tol)) continue; const fb = s2.get(b.idx); if (!fb || !fb.ok) continue; if (!best || fb.M < best[1].M) best = [b, fb]; }
        if (best) { const only3 = n3(a) && n3(best[0]); results.push(mk('shared', only3, a, best[0], fa, best[1], spec)); } }
    }
    results.sort((p, q) => p.mass - q.mass);
    { const seen = new Set(); const uniq = results.filter(x => { const k = `${x.a.idx}|${x.b.idx}|${x.type}`; if (seen.has(k)) return false; seen.add(k); return true; }); results.length = 0; results.push(...uniq); }
    const ok = results.filter(x => !spec.Tmin || x.density >= spec.Tmin);
    const cls = x => `${x.type}|${x.n3 ? 3 : 45}`;
    const byClass = {}; for (const x of ok) if (!byClass[cls(x)]) byClass[cls(x)] = x;
    return { best: ok[0] || null, list: ok, byClass, count: ok.length, fails, cand: cand.length, spec };
  }
  function mk(type, only3, a, b, fa, fb, spec) {
    const mass = fa.M + fb.M, X = Math.min(fa.X, fb.X), Y = Math.min(fa.Y, fb.Y), Z = Math.min(fa.Z, fb.Z);
    // 링 공유면 1단 링 질량 일부가 겹침(2단 링과 한 부품) — 근사로 1단 링 몫 제외는 검증 단계에서 확인(여기선 보수적으로 그대로)
    return { type, n3: a.n === 3 && b.n === 3, a, b, b1: fa.b, b2: fb.b, mass, OD: Math.max(a.OD + RULE.housing, fb.OD || b.OD + RULE.housing), ratio: a.i * b.i, brg: fb.brg || null,
      X, Y, Z, density: spec.T / (mass / 1000), gov: [fa.gov, fb.gov], fa, fb };
  }

  // ---------------------------------------------------------------- STEP D : 설명 (왜 이 조합인가 · 무엇이 발목인가 · 대안)
  const f2 = v => v.toFixed(2), name = x => `${x.type === 'sep' ? '링 분리' : '링 공유'} · ${x.n3 ? '유성 3' : '유성 4~5'}`;
  const gearTxt = r => `m${r.m} ${r.zs}/${r.zp}/${r.zr}×${r.n}${r.beta ? ' 헬리컬' : ''}`;
  function explain(rows, res, x) {
    const spec = res.spec, out = {};
    // ① 지배 병목: 두 단 · 세 종류 이용률 중 최대
    const items = [];
    [['1단', x.fa], ['2단', x.fb]].forEach(([n, f]) => {
      items.push({ code: 'GEAR', part: `${n} 기어 (${f.gearMode || '치면 · 치근'})`, U: f.Ug });
      items.push({ code: 'BEARING', part: `${n} 유성 베어링`, U: f.Ub });
      items.push({ code: 'STRUCTURE', part: `${n} 핀 · 캐리어`, U: f.Us }); });
    items.sort((p, q) => q.U - p.U);
    const dom = items[0], odLeft = spec.D - x.OD, tags = [dom.code];
    if (odLeft < 3) tags.push('OD_BOUND');
    if (x.fa.bMinClamp || x.fb.bMinClamp) tags.push('B_MIN');
    out.dominant = dom; out.items = items; out.tags = tags;
    const brgU = Math.max(x.fa.Ub, x.fb.Ub), strU = Math.max(x.fa.Us, x.fb.Us), gU = Math.max(x.fa.Ug, x.fb.Ug);
    out.oneLiner = `${dom.part}가 가장 먼저 허용 정격에 닿도록(이용률 ${f2(dom.U)}) 치폭을 1단 ${x.b1} mm · 2단 ${x.b2} mm로 맞춘 가장 가벼운 조합. `
      + `유성 베어링 이용률 ${f2(brgU)} · 핀 · 캐리어 ${f2(strU)} (기어 ${f2(gU)} × ${spec.k} 이하 → 기어 우선 순서 충족). `
      + `외경 Ø${x.OD.toFixed(0)} (허용 Ø${spec.D}까지 ${odLeft.toFixed(0)} mm 여유)`
      + (tags.includes('B_MIN') ? ' · 치폭 하한(가공) 때문에 기어가 요구보다 튼튼함' : '') + '.';
    // ② 다음 후보와의 차이
    const nxt = res.list.find(y => y !== x && (y.a.idx !== x.a.idx || y.b.idx !== x.b.idx));
    if (nxt) out.vsNext = `다음 후보(${name(nxt)} · 1단 ${gearTxt(nxt.a)} · 2단 ${gearTxt(nxt.b)})보다 ${(nxt.mass - x.mass).toFixed(0)} g 가벼움`;
    // ③ 더 가벼운데 탈락한 대안 (한 단만 바꿔서): 같은 감속비 구간에서 이 단보다 가벼운 행 중 가장 가벼운 탈락 행과 사유
    const iT = spec.i, tol = RULE.ratioTol, T = spec.T; let lighter = null;
    for (const [role, keep, cur] of [[2, x.a, x.fb], [1, x.b, x.fa]]) {
      const lo = iT * (1 - tol) / keep.i, hi = iT * (1 + tol) / keep.i;
      for (const r of rows) { if (r.i < lo || r.i > hi || (x.type === 'shared' && (r.m !== keep.m || r.zr !== keep.zr))) continue;
        const f = role === 2 ? fitStage(r.L, T, Math.pow(iT / r.i, RULE.lifeExp), spec, 2) : fitStage(r.L, T * r.i / iT, 1, spec, 1);
        if (!fin(f.M) || f.M >= cur.M - 0.5) continue;
        const odFail = r.OD + RULE.housing > spec.D + 1e-9, why = odFail ? `외경 Ø${(r.OD + RULE.housing).toFixed(0)} > 허용 Ø${spec.D}` : f.why;
        if (!why || /용량 부족/.test(why)) continue;   // 기어 자체가 못 버티는 작은 기어는 대안으로 의미 없음
        const save = cur.M - f.M; if (!lighter || save > lighter.save) lighter = { save, role, r, why, f }; } }
    if (lighter) out.vsLighter = `${lighter.role}단을 ${gearTxt(lighter.r)}(치폭 ${lighter.f.b} mm)로 바꾸면 ${lighter.save.toFixed(0)} g 더 가볍지만 탈락: ${lighter.why}`
      + (/베어링/.test(lighter.why) ? ` (베어링 이용률 ${f2(lighter.f.Ub)} vs 기어 ${f2(lighter.f.Ug)})` : /핀/.test(lighter.why) ? ` (핀 · 캐리어 이용률 ${f2(lighter.f.Us)} vs 기어 ${f2(lighter.f.Ug)})` : '');
    // ④ 더 작은 대안: 외경 3 mm 이상 작은 성립 조합 중 가장 가벼운 것
    const sm = res.list.filter(y => y.OD <= x.OD - 3).sort((p, q) => p.mass - q.mass)[0];
    out.vsSmaller = sm ? `외경 Ø${sm.OD.toFixed(0)} (−${(x.OD - sm.OD).toFixed(0)} mm) 가능: +${((sm.mass / x.mass - 1) * 100).toFixed(1)} % 무게 (${name(sm)} · 1단 ${gearTxt(sm.a)} · 2단 ${gearTxt(sm.b)})`
      : `외경을 3 mm 이상 줄이면 성립 조합 없음`;
    // ⑤ 더 튼튼한 대안: 기어 여유가 15 % 이상 큰 조합 중 가장 가벼운 것
    const st = res.list.filter(y => y.X >= x.X * 1.15).sort((p, q) => p.mass - q.mass)[0];
    if (st) out.vsStronger = `기어 여유 ${f2(x.X)} → ${f2(st.X)} (+${((st.X / x.X - 1) * 100).toFixed(0)} %) 원하면 +${((st.mass / x.mass - 1) * 100).toFixed(1)} % 무게 (${name(st)})`;
    return out;
  }

  // 발목 조건 + 타협 비용: 조건 하나씩 풀고 · 조여 다시 풀기
  function sensitivity(rows, spec, steps) {
    const base = solve(rows, spec).best; if (!base) return { base: null, rows: [] };
    const st = steps || [['D', +5, '외경 +5 mm'], ['D', -5, '외경 −5 mm'], ['S', +0.1, '요구 여유 +0.1'], ['S', -0.05, '요구 여유 −0.05'], ['i', +2, '감속비 +2'], ['i', -2, '감속비 −2'], ['k', 1 - spec.k, '기어 우선 해제(k=1)']];
    const out = st.map(([key, d, label]) => { const s2 = { ...spec, [key]: +(spec[key] + d).toFixed(4) }; if (key === 'S' && s2.S < 1) s2.S = 1; const r = solve(rows, s2).best;
      return { label, key, d, mass: r ? r.mass : null, pct: r ? (r.mass / base.mass - 1) * 100 : null, none: !r }; });
    // 발목 = 풀었을 때 무게가 줄어드는 조건
    const binding = out.filter(o => o.pct != null && o.pct < -0.5 && o.d * ({ D: 1, S: -1, i: 0, k: 1 }[o.key] || 0) > 0).map(o => o.label);
    return { base, rows: out, binding };
  }

  // 외경 × 감속비 지도 (안전율 층마다): 각 칸 최고 토크 밀도
  function grid(rows, spec, Ds, Is) {
    return Is.map(i => Ds.map(D => { const r = solve(rows, { ...spec, i, D }, { noShared: true }).best; return r ? { density: r.density, type: r.type, n3: r.n3 } : null; }));
  }

  // ---------------------------------------------------------------- 출력단(2단) — 실제 출력 베어링에 맞춘 재계산 (베어링 맞춤 설계)
  // env = { E, V2, BAL, C, PG, base1, rpm }, bE = { b: 베어링, lim }. 반환은 fitStage와 같은 모양 (무게 = 출력 베어링 · 보스 포함)
  function outputStage(env, r, spec, bE, b0) {
    const { E, V2, BAL } = env, T = spec.T;
    const at = b => {
      const cand = { beta: r.beta, type: 'sep', bearing: bE.b, lim: bE.lim, stages: [{ m: r.m, s: r.zs, p: r.zp, R: r.zr, n: r.n, ratio: r.i, profile: { xs: r.xs, xp: r.xp, xr: r.xr } }] };
      let D; try { D = V2.buildDesign(env.base1, { ratio: r.i, OD: spec.D, H: 150, hollow: null }, cand, [b], { grade: 6 }, E); } catch (e) { return { err: '설계 생성 실패' }; }
      D.stages[0].carrier = D.stages[0].carrier || {}; D.stages[0].carrier.groove = null; D.stages[0].carrier.axialClearance = null;
      Object.assign(D.req, { Trated: T, Tpeak: 2 * T, Temerg: 3 * T, rpm: (env.rpm || 2000) * r.i / spec.i, ext: { Fr: 4 * T, Fa: 1.5 * T, M: 0.5 * T } });
      presizePin(env, D, 0, true);
      Object.assign(D.req, { Trated: T, Tpeak: 2 * T, Temerg: 3 * T, rpm: (env.rpm || 2000) * r.i / spec.i, ext: { Fr: 4 * T, Fa: 1.5 * T, M: 0.5 * T } });
      const ev = BAL.evaluate(D, env); if (!ev.ok) return { err: String(ev.why || '해석 실패').replace(/^1단 /, '') };
      const rows = ev.U.rows.filter(x => x.stage === 1), minT = f => rows.filter(f).reduce((m, x) => Math.min(m, x.Tlim), Infinity);
      const gm = rows.filter(x => x.cls === 'gear').reduce((m, x) => x.Tlim < m.Tlim ? x : m, { Tlim: Infinity });
      const mount = ev.hard.filter(h => /출력 베어링 장착/.test(h)), geo = (ev.R.verdict || []).filter(v => !v.ok && /최소 백래시/.test(v.id)).map(v => v.k).concat(env.C?.geomRuleFails ? env.C.geomRuleFails(D, ev.R.ctx) : []);
      return { b, G: minT(x => x.cls === 'gear'), B: minT(x => x.cls === 'bearing' && /유성/.test(x.part)), S: minT(x => x.cls === 'structure'), OB: minT(x => /출력 베어링/.test(x.part)), M: ev.mass * 1000, OD: ev.OD,
        hard: [...mount, ...geo], gearMode: gm.part ? `${gm.part.replace(/^1단 /, '')} ${gm.mode}` : '' };
    };
    const need = spec.S * T, cap = RULE.bMaxPerD1 * r.m * r.zs / Math.cos((r.beta || 0) * Math.PI / 180), lo = up(Math.max(RULE.bMinAbs, RULE.bMinPerMod * r.m), RULE.bStep);
    let p0 = at(Math.max(lo, b0)); if (p0.err) return { ok: false, why: p0.err };
    // 두 점(로그–로그)으로 요구 치폭 추정 → 반올림 → 최종 계산
    const b1 = Math.min(cap, Math.max(lo, up(p0.b * 1.4, RULE.bStep))), p1 = b1 !== p0.b ? at(b1) : null;
    let bN;
    if (p1 && !p1.err && p1.G > p0.G) { const e = Math.log(p1.G / p0.G) / Math.log(p1.b / p0.b); bN = p0.b * Math.pow(need / p0.G, 1 / e); }
    else bN = p0.b * Math.pow(need / p0.G, 2);
    bN = Math.max(lo, up(bN, RULE.bStep));
    if (bN > cap + 1e-9) return { ok: false, why: '기어 용량 부족 (치폭 상한)', b: cap };
    let p = bN === p0.b ? p0 : p1 && bN === p1.b ? p1 : at(bN); if (p.err) return { ok: false, why: p.err };
    // 치폭 과대 보정 (2026-12-03 진단: 두 점 외삽이 9 mm로 잡고 밸런스가 5 mm로 줄여 2단 무게 과대 예측) — 실제 두 점 할선으로 다시 맞추고 한 칸씩 내려 봄
    if (p.G > need * 1.03 && p.b > lo + 1e-9) {
      const q = p !== p0 ? p0 : p1 && !p1.err ? p1 : null; let e = q && q.G > 0 && Math.abs(q.b - p.b) > 1e-9 ? Math.log(p.G / q.G) / Math.log(p.b / q.b) : 1; if (!(e > 0.3 && e < 3)) e = 1;
      const bS = Math.max(lo, up(p.b * Math.pow(need / p.G, 1 / e), RULE.bStep));
      if (bS < p.b - 1e-9) { const ps = at(bS); if (!ps.err && ps.G >= need * 0.995) p = ps; }
      for (let k = 0; k < 3 && p.b - RULE.bStep >= lo - 1e-9; k++) { const pd = at(p.b - RULE.bStep); if (pd.err || pd.G < need * 0.995) break; p = pd; }
    }
    if (p.G < need * 0.995) { const p2 = at(Math.min(cap, p.b + RULE.bStep)); if (!p2.err && p2.G >= need * 0.995) p = p2; }
    const Ug = T / p.G, Ub = T / p.B, Us = T / p.S, ord = Math.max(Ug * spec.k, RULE.over);
    let why = '';
    if (p.hard.length) why = p.hard[0].slice(0, 50);
    else if (Ug > 1 / spec.S * 1.005) why = '기어 용량 부족 (치폭 상한)';
    else if (Ub > 1 / spec.S) why = '유성 베어링 수명 · 정적 부족';
    else if (Us > 1 / spec.S) why = '핀 · 캐리어 강도 부족';
    else if (Ub > ord) why = '유성 베어링이 기어보다 먼저 한계';
    else if (Us > ord) why = '핀 · 캐리어가 기어보다 먼저 한계';
    else if (p.OD > spec.D + 0.05) why = `외경 Ø${p.OD.toFixed(0)} > 허용 Ø${spec.D}`;
    return { ok: !why, why, b: p.b, M: p.M, OD: p.OD, Ts: T, Ug, Ub, Us, Uob: T / p.OB, X: p.G / T, Y: p.B / T, Z: p.S / T, gearMode: p.gearMode, bMinClamp: p.b <= lo + 1e-9 && p.G / T > spec.S * 1.05, brg: bE.b.model || bE.b.name,
      gov: Ub > Ug && Ub >= Us ? '유성 베어링' : Us > Ug ? '핀 · 캐리어' : '기어' };
  }
  // 베어링 맞춤 풀이: ① 외력 조건을 견디는 출력 베어링(가벼운 순) ② 그 베어링 보스가 들어가는 2단 후보(라이브러리 상위, 감속비 구간별) 실제 재계산 ③ 1단 라이브러리와 조인
  function solveBearingFirst(env, rows, spec, opt = {}) {
    const t0 = Date.now(), brgs = (opt.bearings || []).slice(0, opt.nBrg || 2), perBucket = opt.perBucket || 4, out = [];
    const base = solve(rows, spec, { noShared: true });   // 라이브러리 2단 예측(순위용)
    const lib2 = new Map(); for (const r of rows) { if (r.OD + RULE.housing > spec.D + 1e-9) continue; const f = fitStage(r.L, spec.T, Math.pow(spec.i / r.i, RULE.lifeExp), spec, 2); if (fin(f.M) && !/용량 부족/.test(f.why)) lib2.set(r.idx, { r, f }); }
    let evals = 0;
    for (const bE of brgs) {
      const fitRows = [...lib2.values()].filter(({ r }) => bE.b.d + 1.2 <= r.m * r.zr - 0.6), buckets = new Map();
      for (const x of fitRows) { const k = Math.round(x.r.i * 4); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(x); }
      const s2 = new Map();
      for (const arr of buckets.values()) { arr.sort((p, q) => p.f.M - q.f.M);
        for (const { r, f } of arr.slice(0, perBucket)) { const o = outputStage(env, r, spec, bE, f.b); evals += 3; s2.set(r.idx, o); } }
      const res = solve(rows, spec, { s2 }); res.bearing = bE.b; res.tested = s2.size; res.okStage2 = [...s2.values()].filter(v => v.ok).length;
      res.stage2Fails = {}; for (const v of s2.values()) if (!v.ok) res.stage2Fails[v.why] = (res.stage2Fails[v.why] || 0) + 1;
      out.push(res);
    }
    out.sort((p, q) => (p.best ? p.best.mass : Infinity) - (q.best ? q.best.mass : Infinity));
    return { best: out[0] && out[0].best, perBearing: out, ms: Date.now() - t0, evals, res: out[0] };
  }

  // ================================================================ 분기 한정(Branch & Bound) 탐색 — 사용자 지시 2026-12-03
  // ① 구조 버킷 = [링 분리 / 링 공유] × [출력단 유성 수 3 / 4 / 5]
  // ② 출력 베어링 = 외력 · 외경 통과 중 (외경, 폭, 무게) 파레토 우세 후보 전부 (내경당 1개 제한 없음)
  // ③ 베어링 순서 = 물리 하한 질량 M_LB = 베어링 + 최소 중공 보스 + 최소 링(b = max(2.5, 5 m_min)) 오름차순
  // ④ 링 역생성: 롤러 PCD ≈ 링 PCD (|차| ≤ max((D − d)/4, 3 mm)) · 링 외경 ≤ 베어링 외경인 (모듈, 링 잇수)만 → 그 링의 2단 조합 전부를 실제 베어링으로 계산
  // ⑤ 1단 조인: 링 분리 = 1단 최경량 표(감속비 구간 · 1단 토크로 캐시), 링 공유 = 같은 링(m · Zr · β · xr) 1단 → 시스템 총질량(1단 + 2단)
  // ⑥ 가지치기: 다음 베어링의 M_LB > 그 버킷의 현재 최선 총질량이면 그 버킷 종료 — M_LB는 진짜 하한이라 박형 · 대구경 해를 자르지 않음
  // ⑦ 버킷마다 상위 K개를 전체 해석(핀 · 니들 자동 선정 · 파손 순서)으로 검증 (도구 쪽)
  const RHO = 7.85e-3, BOSS_WALL_MIN = 3.0, RING_HOUSING_MIN = 3.0, M_MIN = 0.4;   // 사용자 2026-12-03: 보스 · 링 최소 3.0 mm
  const ringBand = b => Math.max((b.D - b.d) / 4, 3.0);
  const ringODof = (m, pcd) => pcd + 2.5 * m + 2 * Math.max(1.2 * 2.25 * m, RING_HOUSING_MIN);   // 이뿌리원 + 2 × 림 (engine rim과 같은 식, 전위 0 근사)
  function paretoBearings(list) {
    // 같은 내경 안에서만 우열 비교 (내경이 크면 링 · 치폭 이점이 있어 다른 내경끼리는 하한 정렬 · 가지치기가 판단)
    return list.filter(x => !list.some(y => y !== x && y.b.d === x.b.d && y.b.D <= x.b.D && y.b.B <= x.b.B && (y.b.mass || 9) <= (x.b.mass || 9) && (y.b.D < x.b.D || y.b.B < x.b.B || (y.b.mass || 9) < (x.b.mass || 9))));
  }
  function massLB(bE) {
    const b = bE.b, dp = b.dp || (b.d + b.D) / 2, band = ringBand(b), pcd = Math.max(0, dp - band), w = Math.max(RULE.bMinAbs, RULE.bMinPerMod * M_MIN);
    const boss = Math.PI / 4 * (b.d ** 2 - Math.max(0, b.d - 2 * BOSS_WALL_MIN) ** 2) * b.B * RHO;
    const ringIn = pcd - 2 * M_MIN, ringOut = ringODof(M_MIN, pcd), ring = Math.PI / 4 * (ringOut ** 2 - ringIn ** 2) * w * RHO;
    return (b.mass || 0) * 1000 + boss + ring;
  }
  function solveBB(env, rows, spec, opt = {}) {
    const t0 = Date.now(), T = spec.T, iT = spec.i, tol = RULE.ratioTol, cache2 = opt.cache2 || new Map(), cache1 = new Map();
    const pool = paretoBearings(opt.bearings || []).map(bE => ({ bE, LB: massLB(bE) })).sort((p, q) => p.LB - q.LB);
    const bucketKey = (type, n) => `${type}|${n >= 5 ? 5 : n}`, best = new Map(), closed = new Set(), out = [];
    const BUCKETS = ['sep|3', 'sep|4', 'sep|5', 'shared|3', 'shared|4', 'shared|5'];
    const lib1 = rows.filter(r => r.OD + RULE.housing <= spec.D + 1e-9).sort((a, b) => a.i - b.i);
    const best1 = (lo, hi, Ts1, filt) => {   // 1단 최경량 (라이브러리 · 편단 지지 위치)
      const key = filt ? null : `${lo.toFixed(4)}|${hi.toFixed(4)}|${Ts1.toFixed(3)}`; if (key && cache1.has(key)) return cache1.get(key);
      let bestF = null; for (const r of lib1) { if (r.i < lo) continue; if (r.i > hi) break; if (filt && !filt(r)) continue;
        const f = fitStage(r.L, Ts1, 1, spec, 1); if (f.ok && (!bestF || f.M < bestF.f.M)) bestF = { r, f }; }
      if (key) cache1.set(key, bestF); return bestF; };
    let evals2 = 0, tested = 0, ok2 = 0, bearingsSeen = 0;
    for (const { bE, LB } of pool) {
      const open = BUCKETS.filter(k => !closed.has(k));
      for (const k of open) if (best.has(k) && LB > best.get(k).total) closed.add(k);
      if (BUCKETS.every(k => closed.has(k))) break;
      bearingsSeen++;
      const b = bE.b, dp = b.dp || (b.d + b.D) / 2, band = ringBand(b);
      // ④ 링 역생성 + 그 링의 2단 조합 (1단 감속비가 3~10에 들어오는 것)
      const ringRows = rows.filter(r => { const pcd = r.m * r.zr / Math.cos((r.beta || 0) * Math.PI / 180);
        if (Math.abs(pcd - dp) > band + 1e-9 || ringODof(r.m, pcd) > b.D + 1e-9) return false;
        if (b.d + 1.2 > r.m * r.zr - 0.6) return false;                                   // 보스가 링 이끝 안쪽으로
        // 니들 궤도 덮개(2 × 궤도 + 유성 구멍) > 어깨 상한 ds 이면 장착 판정에서 반드시 탈락 → 미리 제외 (유성 구멍 ≥ 핀 2 + 니들 2 × 2 = 6 mm 하한)
        if (Number.isFinite(b.innerShoulderD)) { const mt = r.m / Math.cos((r.beta || 0) * Math.PI / 180), cover = mt * (r.zs + r.zp) + 6; if (cover > b.innerShoulderD + 1e-9) return false; }
        const i1 = iT / r.i; return i1 >= 3 - 1e-9 && i1 <= 10 + 1e-9; });
      // 후보 하한: 베어링 + 최소 보스 + 2단 기어 세트(라이브러리 질량) + 1단 최경량 → 정렬 후, 두 버킷 최선을 넘으면 계산 생략
      const bossMin = Math.PI / 4 * (b.d ** 2 - Math.max(0, b.d - 2 * BOSS_WALL_MIN) ** 2) * b.B * RHO, bm = (b.mass || 0) * 1000;
      const cands = ringRows.map(r => { const f0 = fitStage(r.L, T, Math.pow(iT / r.i, RULE.lifeExp), spec, 2), lo = iT * (1 - tol) / r.i, hi = iT * (1 + tol) / r.i, s1 = best1(lo, hi, T / r.i);
        return { r, f0, s1, rowLB: bm + bossMin + (fin(f0.M) ? f0.M : 0) + (s1 ? s1.f.M : 0) }; }).filter(c => fin(c.f0.M)).sort((p, q) => p.rowLB - q.rowLB);
      for (const { r, f0: f0r, rowLB } of cands) {
        const bk2 = bucketKey('sep', r.n), bks = bucketKey('shared', r.n), lim = k => best.has(k) ? best.get(k).total : Infinity;
        if ((closed.has(bk2) || rowLB > lim(bk2)) && (closed.has(bks) || rowLB > lim(bks))) continue;
        const ck = opt.cacheBySpeed ? `${b.model || b.name}|${r.idx}|${(iT / r.i).toFixed(2)}` : `${b.model || b.name}|${r.idx}`;   // 기본: 감속비가 달라도 같은 (베어링, 2단) 결과 재사용 (2단 입력 회전수 차이는 니들 수명에만 영향 — 검증 단계에서 실제값 확인)
        let fb = cache2.get(ck);
        if (!fb) { fb = outputStage(env, r, spec, bE, fin(f0r.b) ? f0r.b : RULE.bMinPerMod * r.m); cache2.set(ck, fb); evals2 += 3; }
        tested++; if (!fb.ok) continue; ok2++;
        const lo = iT * (1 - tol) / r.i, hi = iT * (1 + tol) / r.i, Ts1 = T * (iT / r.i) / iT * (1);   // 1단 출력 토크 = T / i2
        const T1 = T / r.i;
        // 링 분리
        { const k = bucketKey('sep', r.n); if (!closed.has(k)) { const s1 = best1(lo, hi, T1); if (s1) { const x = mk('sep', false, s1.r, r, s1.f, fb, spec); x.total = x.mass; x.bucket = k; x.brg = b.model || b.name; out.push(x); if (!best.has(k) || x.total < best.get(k).total) best.set(k, x); } } }
        // 링 공유: 같은 링 (m · Zr · β · xr)
        { const k = bucketKey('shared', r.n); if (!closed.has(k)) { const s1 = best1(lo, hi, T1, q => q.m === r.m && q.zr === r.zr && q.beta === r.beta && Math.abs(q.xr - r.xr) < 1e-6);
          if (s1) { const x = mk('shared', false, s1.r, r, s1.f, fb, spec); x.total = x.mass; x.bucket = k; x.brg = b.model || b.name; out.push(x); if (!best.has(k) || x.total < best.get(k).total) best.set(k, x); } } }
      }
    }
    out.sort((p, q) => p.total - q.total);
    const byBucket = {}; for (const x of out) (byBucket[x.bucket] = byBucket[x.bucket] || []).push(x);
    return { best: out[0] || null, list: out, byBucket, bucketBest: Object.fromEntries(best), pool: pool.map(p => ({ model: p.bE.b.model || p.bE.b.name, LB: +p.LB.toFixed(1) })), bearingsSeen, closed: [...closed], evals2, tested, ok2, ms: Date.now() - t0, spec };
  }

  const api = { RULE, libRow, outputStage, solveBearingFirst, interp, fitStage, rowsOf, solve, sensitivity, grid, explain, solveBB, paretoBearings, massLB };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGDSetBased = api;
})(typeof self !== 'undefined' ? self : this);
