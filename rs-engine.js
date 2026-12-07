/* 유성감속기 설계실 V2 — Rust 계산 엔진(PLANETARY-GEAR-RS, WebAssembly) 연결 (CLD 2026-12-03)
 *
 * - 엔진 파일: vendor/rs/gear_wasm.wasm (RS `cargo build -p gear-wasm --release --target wasm32-unknown-unknown`)
 * - 설계(D) → RS 입력(CaseInput JSON): RS tools/extract_js_baselines.mjs의 [input] 변환과 같은 규칙 (검증 기준표와 같은 경로)
 * - 호출: 순수 C ABI(eval_phase1_json_with_cache_raw) — wasm-bindgen 도구 없이 동작
 * - 결과: metrics(평면 지표) · metric_tiers(A/B/C) · warnings · assumptions · provenance · scuffing · bearings …
 */
(function (root) {
  'use strict';
  const fin = Number.isFinite, num = v => (v == null || v === '' ? null : Number(v));
  const put = (o, k, v) => { if (v != null && !(typeof v === 'number' && !fin(v))) o[k] = v; };

  // ---------------------------------------------------------------- 설계 → RS 입력
  const OPT = { embed: false, embedConservative: true };   // embed: 기본 계산에 박힘부 탄성 지지를 쓸지 · embedConservative: 탄성 지지 계산을 한 번 더 해 불리한 쪽을 판정에 쓸지
  // opt.edgeR: 유성 측면 끝 R(자동 0.5 × 모듈)을 유효 치폭에 반영 (RS-JOINT-1 J4). 기본은 설계 설정 D.config.edgeRStrength — 지금은 꺼 둠(표시만, 사용자 결정 대기)
  function toCaseInput(D, E, opt) {
    const ctx = E.prepare(D); if (ctx.errors && ctx.errors.length) throw new Error(ctx.errors[0]);
    const isRigidNoOb = Boolean(D.loads?.rigidCarrier) && !(D.outBearing?.Z > 0);
    const inp = {
      topology: { stages: ctx.stages.length, ring_shared: Boolean(D.config.sharedRing), fixed_member: 'ring', input_member: 'sun', output_member: 'carrier', planet_count: ctx.stages[0].st.n },
      stages: [],
    };
    ctx.stages.forEach((stg, i) => {
      const st = stg.st, so = D.stages[i], s = {};
      Object.assign(s, { stage: i + 1, planet_count: st.n, module_mm: st.m, pressure_angle_deg: st.alpha ?? 20, helix_angle_deg: st.beta ?? 0,
        z_sun: st.s, z_planet: st.p, z_ring: -Math.abs(E.ringTeeth(st)), x_sun: so.xs || 0, x_planet: so.xp || 0, x_ring: so.xr || 0, face_width_mm: st.b });
      put(s, 'face_width_sun_mm', num(so.bSun)); put(s, 'face_width_ring_mm', num(so.bRing));
      s.auto_ring_shift = Boolean(so.autoRingShift); if (so.autoPlanetShift != null) s.auto_planet_shift = Boolean(so.autoPlanetShift);
      s.accuracy_grade = st.grade;
      if ((opt && opt.edgeR != null ? opt.edgeR : D.config?.edgeRStrength === true)) { const r = st.edgeR ?? 0.5 * st.m; if (r > 0 && r < st.b / 2) s.planet_edge_r_mm = r; }
      if (Array.isArray(so.tipChamfer)) s.tip_chamfer_mm = so.tipChamfer.map(v => +v || 0);
      if (Array.isArray(so.asn)) s.tooth_thickness_allowance_mm = [0, 1, 2].map(k => { const a = so.asn[k] || [0, 0]; return [+a[0] || 0, +a[1] || 0]; });
      if (Array.isArray(so.ballD)) s.ball_d_mm = so.ballD.map(v => +v || 0);
      if (Array.isArray(so.aTol)) s.center_tol_um = so.aTol.map(v => +v || 0);
      if (so.blMode) s.backlash_mode = String(so.blMode);
      if (Array.isArray(so.jt)) s.jt_um = so.jt.map(v => +v || 0);
      put(s, 'sun_bore_mm', num(so.sunBore)); put(s, 'planet_bore_mm', num(so.planetBore)); put(s, 'ring_od_mm', num(so.ringOD) ?? (fin(stg.geo?.rims?.[2]?.diameter) ? stg.geo.rims[2].diameter : null));   // 링 외경도 사이트 확정 치수를 넘김 (일체형 3.0 · 인서트형 규칙은 사이트가 원본)
      if (st.mod?.crown) s.crown_mm = st.mod.crown; if (st.mod?.tip != null) s.tip_relief_um = st.mod.tip; if (st.mod?.verified) s.mod_verified = String(st.mod.verified);
      const extraFsh = D.loads?.extraFsh?.[i] || 0; if (extraFsh) s.f_sh_extra_um = extraFsh;
      if (st.cutter && (st.cutter.z0 != null || st.cutter.x0)) { s.cutter = { x0: st.cutter.x0 || 0 }; if (st.cutter.z0 != null) s.cutter.z0 = st.cutter.z0; }
      if (st.pin && st.pin.d > 0) { const p = { diameter_mm: st.pin.d }; if (st.pin.type) p.support_type = String(st.pin.type);
        // 박힘부 탄성 지지: 사이트가 확정한 박힘 길이를 넘기면 Rust가 f_sh,pin → K_Hβ에 반영 (opt.embed). 판정에는 overlay가 '완전 고정'과 견줘 불리한 쪽을 쓴다
        if (opt && opt.embed != null ? opt.embed : OPT.embed) { const c = stg.carrier, w = c ? (c.double ? c.wall : c.width) : 0; if (w > 0) p.embed_mm = c.double ? [w, c.hole?.flat && c.hole.embed > 0 ? c.hole.embed : w] : [w, w]; }
        // 핀 구멍은 사이트가 확정한 형상(도면 규칙 auto → 막힌 구멍 깊이)을 그대로 넘김
        { const h = stg.carrier?.hole; if (h?.rule) { p.hole_mode = h.mode; if (h.mode === 'blind') p.depth_mm = h.depth; } else { if (st.pin.holeMode) p.hole_mode = String(st.pin.holeMode); put(p, 'depth_mm', num(st.pin.depth)); } } if (st.pin.material) p.material = String(st.pin.material);
        put(p, 'carrier_width_mm', num(st.carrier?.width)); put(p, 'carrier_groove_mm', num(st.carrier?.groove)); put(p, 'axial_clearance_mm', num(st.carrier?.axialClearance)); put(p, 'pin_wall_mm', num(st.pin.wall));
        s.pin = p; }
      // 캐리어 형상: 사이트가 이미 확정한 치수(ctx)를 그대로 넘김 — Rust의 자동 형상 규칙은 V2 기준 커밋(5a56b4e) 시점이라 그 뒤 바뀐
      // 사이트 규칙(니들 덮개 외경 · 중공 보스 · 판 두께 하한 등, 2026-12-03)과 어긋남. 같은 형상이면 강성 계산식은 1:1 (Tier4)
      { const cg = st.carrier || {}, cr = stg.carrier || {}, c = {}, pick = (a, b) => a != null ? a : b;
        [['width_mm', pick(cg.width, cr.width)], ['groove_mm', pick(cg.groove, cr.groove)], ['axial_clearance_mm', pick(cg.axialClearance, cr.axial)], ['pocket_mm', pick(cg.pocket, cr.pocket)], ['outer_d_mm', pick(cg.outerD, cr.outerD)], ['inner_d_mm', pick(cg.innerD, cr.innerD)],
          ['boss_d_mm', pick(cg.bossD, cr.bossD)], ['boss_t_mm', pick(cg.bossT, cr.bossT)], ['web_w_mm', cg.webW], ['web_h_mm', cg.webH], ['seat_tilt_compliance_rad_per_n', cg.seatTiltCompliance], ['legacy_outer_d_mm', D.geom?.['carrier' + (i + 1)]?.plateD]]
          .forEach(([k, v]) => { if (v != null && fin(Number(v))) c[k] = Number(v); });
        if (cg.material) c.material = String(cg.material); if (Object.keys(c).length) s.carrier = c; }
      { const sb = so.sunBearing, model = typeof sb === 'object' && sb != null ? sb.model : sb, o = {};
        // 자동 선정('auto')은 사이트가 이미 고른 형번을 넘긴다 — 베어링 선정 규칙은 사이트(JS)가 원본, Rust가 다시 고르면 규칙이 갈림(2026-12-07 발견: Kγ 모델 2.8 % 차이)
        { const picked = stg.carrier?.sunSeat?.model, mm = String(model ?? '').trim(); if (mm === 'auto' && picked) o.model = String(picked); else if (mm !== '') o.model = mm; } if (typeof sb === 'object' && sb?.clearance) o.clearance = String(sb.clearance).trim();
        if (Object.keys(o).length) s.sun_bearing = o; }
      { const nb = so.bearing || {}, o = {};
        if (nb.name) o.name = String(nb.name); if (nb.Dw > 0) o.dw_mm = +nb.Dw; if (nb.Lw > 0) o.lw_mm = +nb.Lw; if (nb.Z > 0) o.z = Math.round(+nb.Z); if (nb.count > 0) o.count = Math.round(+nb.count);
        if (nb.C > 0) o.c_n = +nb.C; if (nb.C0 > 0) o.c0_n = +nb.C0; if (nb.needleTiltStiffness > 0) o.tilt_stiffness_nmm_per_rad = +nb.needleTiltStiffness; if (nb.clearanceCompliance > 0) o.clearance_compliance_um_per_n = +nb.clearanceCompliance;
        if (Object.keys(o).length) s.needle_bearing = o; }
      inp.stages.push(s);
    });
    const m0 = D.materials[0], mat = { family: String(m0.family), quality: String(D.design.quality) };
    if (m0.surfaceHV != null && m0.surfaceHV !== '') mat.surface_hv = +m0.surfaceHV; else if (m0.surfaceHRC != null) mat.surface_hrc = +m0.surfaceHRC;
    if (m0.coreHV != null && m0.coreHV > 0) mat.core_hv = +m0.coreHV; else if (m0.coreHRC != null) mat.core_hrc = +m0.coreHRC;
    put(mat, 'case_depth_mm', num(m0.depth)); if (m0.hardnessPolicy) mat.hardness_policy = String(m0.hardnessPolicy);
    if (Array.isArray(m0.profile) && m0.profile.length >= 2) { mat.hardness_profile = m0.profile.map(([z, h]) => [+z, +h]);
      if (+m0.profileModule > 0) mat.profile_module_mm = +m0.profileModule; if (+m0.profileCoreHV > 0) mat.profile_core_hv = +m0.profileCoreHV; if (m0.profileScale) mat.profile_scale = String(m0.profileScale); }
    inp.material = mat;
    const L = D.lube;
    if (L?.nu40 > 0) { const o = { nu40_mm2_s: +L.nu40, temp_c: L.temp ?? 50, rho_g_cm3: L.rho ?? 0.88 };
      if (L.nu100 > 0) o.nu100_mm2_s = +L.nu100; put(o, 'rz_flank_um', num(L.rzFlank)); put(o, 'rz_root_um', num(L.rzRoot));
      if (L.type) o.lube_type = String(L.type); if (L.base) o.base = String(L.base); if (L.alphaP != null) o.alpha_p_per_pa = L.alphaP * 1e-8;
      if (L.type === 'grease' && L.starvation != null) o.starvation = +L.starvation;
      put(o, 'x_l', num(L.XL)); put(o, 'x_w', num(L.XW)); put(o, 'x_s', num(L.XS)); put(o, 'fzg_stage', num(L.fzg));
      if (D.perf?.muMode === 'fixed' && D.perf.mu != null) o.mu_fixed = +D.perf.mu;
      inp.lubricant = o; }
    const ld = { output_torque_nm: +D.req.Trated, input_speed_rpm: +D.req.rpm, life_hours: +D.req.lifeH, application_factor_ka: D.loads?.KA ?? 1.0, rating_basis: String(ctx.basis), kg_mode: String(D.loads?.kgMode ?? 'agma') };
    if (D.loads?.kgMode === 'model') ld.pos_error_um = +D.loads.posError;
    if (D.loads?.kgMode === 'fixed') ld.kg_fixed = D.loads.kgFixed ?? 1.0;
    put(ld, 'carrier_parallel_um', num(D.loads?.carrierParallel)); if (D.loads?.fmaMode) ld.fma_mode = String(D.loads.fmaMode);
    if (D.loads?.reverse) ld.reverse_load = true; if (D.loads?.rigidCarrier) ld.rigid_carrier = true; if (D.loads?.experimentalSupport === true) ld.experimental_support = true;
    if (opt && opt.cap) {   // 허용 토크 탐색 · 피크 · 비상 · 정지 유지 정적 강도 (RS-CAP-1, Rust 원본 2026-12-07). 목표 안전율은 설계 요구값 그대로
      Object.assign(ld, { sh_req: +D.req.SH, sf_req: +D.req.SF, sh_stat_req: +D.req.SHstat, sf_stat_req: +D.req.SFstat });
      if (D.req.Tpeak > 0) ld.peak_torque_nm = +D.req.Tpeak; if (D.req.Temerg > 0) ld.emerg_torque_nm = +D.req.Temerg; if (opt.holdT > 0) ld.hold_torque_nm = +opt.holdT;
    } else if (isRigidNoOb && D.req.Tpeak > 0 && D.req.Temerg > 0) Object.assign(ld, { peak_torque_nm: +D.req.Tpeak, emerg_torque_nm: +D.req.Temerg, sh_stat_req: D.req.SHstat ?? 1.0, sf_stat_req: D.req.SFstat ?? 1.0 });
    inp.load = ld;
    const ob = D.outBearing;
    if (ob && ob.Z > 0 && ob.dp > 0) { const o = { z: Math.round(ob.Z), dp_mm: +ob.dp }; if (ob.Dw > 0) o.dw_mm = +ob.Dw; if (ob.Lw > 0) o.lw_mm = +ob.Lw;
      if (ob.preload != null && ob.preload !== 0) o.preload_um = +ob.preload; if (ob.C > 0) o.c_n = +ob.C; if (ob.C0 > 0) o.c0_n = +ob.C0; if (ob.type) o.bearing_type = String(ob.type);
      inp.out_bearing = o; }
    const ext = D.req?.ext, extOk = ext && (!E.validateExt || E.validateExt(ext).ok);
    if (extOk && (ob?.Z > 0 || ext.Fr > 0 || ext.Fa > 0 || ext.M > 0)) inp.external_loads = { fr_n: +ext.Fr, fa_n: +ext.Fa, m_nm: +ext.M };
    const conn = connections(D, ctx); if (conn) inp.connections = conn;
    // 열팽창 (값만, 판정 없음): 조립 기준 20 °C(ISO 1 기준 온도) → 운전 온도 = 윤활 온도(입력값, 부품 온도와 같다고 가정). 이종 소재(알루미늄 캐리어 · 인서트 링)일 때만
    { const alCar = ctx.stages.some(x => /^AL/.test(MAT(x.st.carrier?.material) || '')), ins = D.config?.ringType === 'insert', Top = +(D.req?.tempOp ?? D.lube?.temp);
      if ((alCar || ins) && Number.isFinite(Top)) inp.thermal = { assembly_temp_c: 20, operating_temp_c: Top, housing_material: MAT(D.config?.housingMaterial || 'AL7075-T6') || 'AL7075-T6', gear_material: 'SCM440' }; }
    return inp;
  }
  // 결합부 판정 입력 (스플라인 · 인서트 링 돌기): 형상은 사이트가 확정한 값(캐리어 벽 두께 · 돌기 수)을 그대로 넘긴다 — Rust는 면압 · 전단과 필요 길이만 계산
  // 재질 이름은 Rust 프리셋(항복강도)과 1:1. 모르는 재질이면 그 결합은 넘기지 않는다(추측 금지)
  const SUN_MAT = { NV: 'SCM440', Eh: 'SCM415' }, MAT = v => { const t = String(v || '').toUpperCase().replace(/\s/g, ''); return /^SCM440/.test(t) ? 'SCM440' : /^SCM415/.test(t) ? 'SCM415' : /^S45C/.test(t) ? 'S45C' : /7075/.test(t) ? 'AL7075-T6' : /6061/.test(t) ? 'AL6061-T6' : null; };
  function connections(D, ctx) {
    const Tr = +D.req?.Trated, Tp = +D.req?.Tpeak, Te = +D.req?.Temerg; if (!(Tr > 0 && Tp >= Tr && Te >= Tp)) return null;
    const splines = [], lugs = [], n = ctx.stages.length;
    for (let i = 0; i + 1 < n; i++) { const cr = ctx.stages[i].carrier, j = cr?.joint, nx = ctx.stages[i + 1].st; if (!j || j.type !== 'spline' || (nx.beta || 0) !== 0) continue;
      const len = cr.double ? cr.wall : cr.width, sm = SUN_MAT[D.materials[(i + 1) * 3]?.family ?? D.materials[0]?.family], cm = MAT(ctx.stages[i].st.carrier?.material || 'S45C');
      if (len > 0 && sm && cm) splines.push({ stage: i + 2, length_mm: +len, turned_od_mm: +j.fitD, sun_material: sm, carrier_material: cm }); }
    const ins = ctx.stages.map(x => x.geo?.ringInsert), hm = MAT(D.config?.housingMaterial || 'AL7075-T6');
    if (hm && ins[0]) { const groups = D.config.sharedRing && n > 1 ? [ctx.stages.map((_, i) => i)] : ctx.stages.map((_, i) => [i]);
      for (const g of groups) { const r = ins[g[0]]; if (!r) continue; const L = r.lug.length > 0 ? r.lug.length : g.reduce((a, i) => a + (ctx.stages[i].geo.parts[2].width || 0), 0) * r.lug.lengthRatio;
        if (L > 0) lugs.push({ stages: g.map(i => i + 1), ring_od_mm: +r.od, lug_radius_mm: +r.lug.r, lug_count: Math.round(r.lug.n), lug_length_mm: +L, ring_material: 'SCM440', housing_material: hm }); } }
    return splines.length || lugs.length ? { peak_torque_nm: Tp, emerg_torque_nm: Te, splines, ring_lugs: lugs } : null;
  }

  // ---------------------------------------------------------------- WebAssembly 적재 · 호출
  let inst = null, cache = 0, loading = null;
  const enc = new TextEncoder(), dec = new TextDecoder();
  function stubImports(mod) { const imp = {}; for (const i of WebAssembly.Module.imports(mod)) { imp[i.module] = imp[i.module] || {}; if (i.kind === 'function') imp[i.module][i.name] = () => 0; } return imp; }
  async function init(src) {
    if (inst) return true; if (loading) return loading;
    loading = (async () => {
      let bytes;
      if (src instanceof ArrayBuffer || ArrayBuffer.isView(src)) bytes = src;
      else { const r = await fetch(src || 'vendor/rs/gear_wasm.wasm'); if (!r.ok) throw new Error('Rust 엔진 파일을 받지 못했습니다 (' + r.status + ')'); bytes = await r.arrayBuffer(); }
      const mod = await WebAssembly.compile(bytes); inst = await WebAssembly.instantiate(mod, stubImports(mod)); cache = inst.exports.wasm_cache_new(); loadMaterials(); return true; })();
    return loading;
  }
  // 소재 물성 표 (Rust 원본, 초기화 때 1회): E · ν · 밀도 · 항복강도 · 선팽창계수. 사이트 질량 · 캐리어 강성(JS 담당 부분)이 같은 표를 쓴다 → root.PGDMaterials
  function loadMaterials() {
    try { const x = inst.exports; if (!x.structural_materials_json_raw) return; if (x.structural_materials_json_raw() !== 0) return;
      const list = JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, x.wasm_result_ptr(), x.wasm_result_len()).slice())), map = {};
      list.forEach(m => { map[m.code] = m; });
      root.PGDMaterials = { list, get: code => map[String(code || '').toUpperCase().replace(/\s/g, '')] || null, src: 'Rust gear-material (공개 문헌 · 가정값 표기 포함)' };
    } catch (e) { /* 물성 표가 없으면 기존 강재 값 유지 */ }
  }
  function evalInput(inp) {
    if (!inst) throw new Error('Rust 엔진이 아직 준비되지 않았습니다');
    const x = inst.exports, b = enc.encode(JSON.stringify(inp)), p = x.wasm_alloc(b.length);
    new Uint8Array(x.memory.buffer, p, b.length).set(b);
    const rc = x.eval_phase1_json_with_cache_raw(p, b.length, cache); x.wasm_dealloc(p, b.length);
    const txt = dec.decode(new Uint8Array(x.memory.buffer, x.wasm_result_ptr(), x.wasm_result_len()).slice());
    if (rc !== 0) throw new Error(txt);
    return JSON.parse(txt);
  }
  // 핀 압입(박힘) 깊이 자동 계산 (RS-JOINT-1 J1 · J1b, 사용자 지시 2026-12-04 '압입 깊이가 자동 계산되게'):
  //   Rust가 박힘부를 탄성 지지로 보고 두 가지 필요 깊이를 낸다 — ① 강성: 핀 기울기(f_sh,pin)가 가장 좋은 값의 1.05배(또는 +0.5 µm) 안
  //   ② 면압: 구멍 가장자리 면압이 캐리어 허용 면압(정격 · 피크 · 비상) 안. 사이트는 0.5 mm 올림해 설계에 기록한다.
  //   · 양단 막힌 구멍(도면 규칙 auto): 출력 쪽 박힘 pin.embed = max(입력 쪽 벽 = 대칭, ①, ②)
  //   · 편단: 박힘 = 판 두께 → carrier.width = max(규칙 두께, ①, ②). 규칙 두께는 carrier.widthBase에 남겨 하중이 줄면 되돌린다
  //   판정 계산(정격 안전율)에는 탄성 지지 값을 아직 쓰지 않는다(IMP-045 · 046, 사용자 결정 대기). 죔새에 의한 유지력은 공차가 정해진 뒤
  const up05 = v => Math.ceil(v * 2 - 1e-9) / 2, HOLE_REACH = 5;
  function embedEval(D, E) {
    const ctx = E.prepare(D); if (ctx.errors && ctx.errors.length) return null;
    const inp = toCaseInput(D, E), geo = ctx.stages.map(x => x.carrier), Tr = +D.req?.Trated, Tp = +D.req?.Tpeak, Te = +D.req?.Temerg;
    if (Tr > 0 && Tp >= Tr && Te >= Tp) inp.connections = Object.assign({ splines: [], ring_lugs: [] }, inp.connections || {}, { peak_torque_nm: Tp, emerg_torque_nm: Te });
    inp.stages.forEach((s, i) => { const c = geo[i]; if (!s.pin || !c) return; const w = c.double ? c.wall : c.width; if (!(w > 0)) return;
      s.pin.embed_mm = c.double ? [w, c.hole?.flat && c.hole.embed > 0 ? c.hole.embed : w] : [w, w]; });
    const m = evalInput(inp).metrics, rows = [];
    inp.stages.forEach((s, i) => { const k = `s${i + 1}`, c = geo[i]; if (!s.pin?.embed_mm || !fin(m[`pin_embed_${k}_req_mm`])) return;
      const pIn = m[`pin_embed_${k}_edge_p_in_mpa`], pOut = m[`pin_embed_${k}_edge_p_out_mpa`];
      rows.push({ stage: i + 1, double: !!c.double, flat: !!c.hole?.flat, wall: s.pin.embed_mm[0], embed: s.pin.embed_mm[1], reqStiff: m[`pin_embed_${k}_req_mm`], reqBearing: m[`pin_embed_${k}_req_bearing_mm`] ?? null, reqSpline: m[`conn_check_spline_s${i + 2}_req_length_mm`] ?? null,
        edgeP: fin(pOut) ? Math.max(pIn, pOut) : pIn, sfBearing: m[`pin_embed_${k}_sf_bearing`] ?? null, fsh: m[`f_sh_pin_${k}_sp_um`], fshRigid: m[`f_sh_pin_rigid_${k}_sp_um`],
        betaLin: m[`pin_embed_${k}_beta_l_in`], betaLout: m[`pin_embed_${k}_beta_l_out`], k: m[`pin_embed_${k}_k_mpa`], applied: null, by: null, base: null }); });
    return rows;
  }
  function sizeEmbed(D, E) {
    if (!inst) return null;
    try {
      const first = embedEval(D, E); if (!first) return null; const plan = {};
      for (const r of first) { const so = D.stages[r.stage - 1], sp = r.double ? 0 : r.reqSpline ?? 0, need = Math.max(r.reqStiff, r.reqBearing ?? 0, sp), by = () => sp >= need - 1e-9 && sp > 0 ? '스플라인' : r.reqStiff >= (r.reqBearing ?? 0) ? '강성' : '면압';
        if (r.double) { if (!(r.flat && so.pin && so.pin.embedAuto !== false)) continue;
          // 가공 한계: 막힌 구멍 깊이(벽 + 슬롯 + 박힘) ≤ 핀 지름의 5배 (드릴 뒤 엔드밀 평바닥 사상이 닿는 깊이 — 가정)
          const cg = E.prepare(D).stages[r.stage - 1], near = cg.carrier.wall + cg.carrier.seat, cap = Math.floor((HOLE_REACH * cg.st.pin.d - near) * 2 + 1e-9) / 2, want = up05(Math.max(r.wall, need)), v = Math.max(0.5, Math.min(want, cap));
          so.pin.embed = v; plan[r.stage] = { applied: v, base: r.wall, by: v < want - 1e-9 ? '가공 한계(구멍 깊이 ≤ 5 × 핀 지름)' : need > r.wall + 1e-9 ? by(need) : '대칭', capped: v < want - 1e-9 }; }
        else { const cw = so.carrier || (so.carrier = {}); if (cw.widthAuto === false) continue;
          const base = cw.widthBase ?? r.wall, v = Math.max(base, up05(need));
          if (v > base + 1e-9) { cw.widthBase = base; cw.width = v; } else if (cw.widthBase != null) { cw.width = cw.widthBase; delete cw.widthBase; }
          plan[r.stage] = { applied: v, base, by: v > base + 1e-9 ? by(need) : '규칙' }; } }
      // 적용한 치수로 다시 계산해 표시값(면압 · 여유)을 맞춘다
      const rows = (Object.keys(plan).length ? embedEval(D, E) : null) || first;
      rows.forEach(r => Object.assign(r, plan[r.stage] || {}));
      D.embedSizing = { rule: 'double: embed = max(input wall, stiffness req, bearing req) · single: plate = max(rule, stiffness req, bearing req) → 0.5 mm step (Rust pin_embed, 2026-12-04)', stages: rows };
      return D.embedSizing;
    } catch (e) { return null; }
  }
  // 인서트 링 돌기 수 · 길이 자동 계산 (RS-JOINT-1 J3, 사용자 지시 2026-12-04 '전부 자동으로 하되 가공과 조립 가능한 형상으로'):
  //   강도: 링 반력을 돌기가 하우징에 전하는 면압 · 전단(비상 토크까지)이 허용 안 — Rust 결합부 계산
  //   가공: 돌기 R3 = 하우징 반구멍 Ø6 엔드밀. 길이 ≤ 엔드밀 날 길이(지름의 3배 = 18 mm), 길이 ≥ 돌기 폭(6 mm), 0.5 mm 단위. 개수는 분할 각도가 정수(도)로 떨어지는 수(인덱스 가공)
  //   조립: 돌기는 링의 출력 쪽 끝에서부터 — 하우징 반구멍이 조립 쪽 면으로 열려 링을 축 방향으로 넣을 수 있고 반구멍 바닥이 멈춤턱. 링 길이의 40 % 이상은 중심을 맞추는 끼워맞춤 원통으로 남긴다
  //   선택: 가공 수가 가장 적은 것 — 개수 최소(3 이상: 고르게 나눠 받지 못해도 링을 한쪽으로 밀지 않게) → 그 개수에서 필요한 길이
  //   결과는 D.config.ringLug = { n: [단별], length: [단별], auto, info } — 엔진(geo.ringInsert)이 읽는다. 직접 지정은 ringLug.auto = false. 가공 한계 값(3배 · 폭 이상 · 40 %)은 가정
  const LUG_COUNTS = [3, 4, 5, 6, 8, 9, 10, 12, 15, 18, 20, 24, 30, 36, 40, 45, 60, 72], LUG_REACH = 3, LUG_FIT_SHARE = 0.4;
  function sizeRingLugs(D, E) {
    if (!inst || D.config?.ringType !== 'insert') { if (D.config?.ringLug && D.config.ringLug.auto !== false) delete D.config.ringLug; return null; }
    if (D.config.ringLug && D.config.ringLug.auto === false) return D.config.ringLug;
    try {
      let info = null;
      for (let it = 0; it < 6; it++) {
        const ctx = E.prepare(D); if (ctx.errors && ctx.errors.length) return null;
        const inp = toCaseInput(D, E); if (!inp.connections || !inp.connections.ring_lugs.length) return null;
        const m = evalInput(inp).metrics, cfg = D.config.ringLug || {}, n = (cfg.n || []).slice(), len = (cfg.length || []).slice(); let changed = false; info = [];
        inp.connections.ring_lugs.forEach((x, k) => { const p = `lug_s${x.stages[0]}_${k + 1}`, sf = m[`conn_check_${p}_sf_min`], g = ctx.stages[x.stages[0] - 1].geo.ringInsert, si = x.stages[0] - 1; if (!(sf > 0)) return;
          const ringLen = x.stages.reduce((a, q) => a + (ctx.stages[q - 1].geo.parts[2].width || 0), 0), dTool = 2 * x.lug_radius_mm;
          const Lmax = Math.floor(Math.min((1 - LUG_FIT_SHARE) * ringLen, LUG_REACH * dTool) * 2 + 1e-9) / 2, Lmin = Math.min(dTool, Lmax), area = x.lug_count * x.lug_length_mm / sf;   // 필요한 '개수 × 길이'
          let wn, wl;
          if (it === 0) { wn = LUG_COUNTS.find(c => c * Lmax >= area - 1e-9) ?? LUG_COUNTS[LUG_COUNTS.length - 1]; wl = Math.min(Lmax, Math.max(Lmin, up05(area / wn))); }
          else if (sf < 1 - 1e-9) { if (x.lug_length_mm < Lmax - 1e-9) { wn = x.lug_count; wl = Math.min(Lmax, x.lug_length_mm + 0.5); } else { wn = LUG_COUNTS.find(c => c > x.lug_count) ?? x.lug_count; wl = Lmax; } }
          else { wn = x.lug_count; wl = x.lug_length_mm; }
          info.push({ stages: x.stages, n: x.lug_count, length: x.lug_length_mm, sf, nDrawing: g.lug.nDrawing, lengthDrawing: g.lug.lengthRatio * ringLen, Lmin, Lmax, ringLen, need: area,
            by: x.lug_count * Lmin >= area - 1e-9 ? '가공 하한(3개 · 폭 이상)' : '강도' });
          if (wn !== x.lug_count || Math.abs(wl - x.lug_length_mm) > 1e-9) changed = true; x.stages.forEach(q => { n[q - 1] = wn; len[q - 1] = wl; }); void si; });
        D.config.ringLug = { n, length: len, auto: true, info, rule: 'fewest lugs (index-friendly count ≥ 3) then required length, 6 mm ≤ L ≤ min(18 mm, 60 % ring length), 0.5 mm step (Rust conn_check_lug, 2026-12-04)' };
        if (!changed) break;
      }
      return D.config.ringLug;
    } catch (e) { return null; }
  }
  function sizeParts(D, E) { return { embed: sizeEmbed(D, E), ringLug: sizeRingLugs(D, E) }; }
  function fillDesign(dst, src) {
    for (const [key, value] of Object.entries(src)) {
      if (dst[key] === undefined || (dst[key] === null && value !== null && typeof value === 'object')) {
        dst[key] = JSON.parse(JSON.stringify(value));
      } else if (value && typeof value === 'object' && !Array.isArray(value) && dst[key] && typeof dst[key] === 'object') {
        fillDesign(dst[key], value);
      }
    }
  }
  function normalizeDesign(D, E, C) {
    D.schema = 'pgd/1';
    fillDesign(D, E.defaultDesign());
    D.config.floatingSun = false;
    E.migrateDuty(D);
    E.syncSharedRing(D);
    const fresh = D.rules3d !== 'v1';
    D.stages.forEach((s, i) => {
      if (i > 0 && s.sunBearing == null) s.sunBearing = 'auto';
      if (!fresh) return;
      if (s.carrier) { s.carrier.groove = null; s.carrier.axialClearance = null; }
      if (s.pin) { s.pin.holeMode = 'auto'; s.pin.depth = null; }
    });
    // Edit-time changes to calculated fields remain intentional after the first load.
    C.migrateNeedles?.(D);
    D.rules3d = 'v1';
    return D;
  }
  function prepareDesign(D, E, C) {
    normalizeDesign(D, E, C);
    C.ensure(D);
    C.applyNeedles(D);
    if (inst) sizeParts(D, E);
    return D;
  }
  function assessDesign(R) {
    const list = R.verdict || [];
    const unavailable = list.filter(v => v.na || typeof v.ok !== 'boolean' || Number.isNaN(v.value));
    const failed = list.filter(v => !unavailable.includes(v) && !v.ok);
    const ok = list.length > 0 && !failed.length && !unavailable.length && !R.errors?.length && R.engine?.ok !== false;
    return { failed, unavailable, ok };
  }
  function recommendationDesign(source, T) {
    const D = JSON.parse(JSON.stringify(source));
    T = Math.max(.5, T);
    Object.assign(D.req, { Trated: +T.toFixed(3), Tpeak: +(T * 2).toFixed(2), Temerg: +(T * 3).toFixed(2), s0: 1,
      ext: { Fr: +(4 * T).toFixed(2), Fa: +(1.5 * T).toFixed(2), M: +(.5 * T).toFixed(2) } });
    return D;
  }
  function verifyRecommendation(row, spec, { E, C, PG }) {
    const T = spec.T ?? spec.Tmin ?? row.verifiedT ?? row.cap ?? row.D.req.Trated;
    const D = prepareDesign(recommendationDesign(row.D, T), E, C);
    const R = E.analyze(D);
    if (R.errors?.length || R.engine?.ok === false) throw new Error(R.errors?.[0] || R.engine.err || '설계실 계산 실패');
    const status = assessDesign(R);
    const L = PG.layout(R, D);
    const mass = PG.partsList(R, D).reduce((sum, part) => sum + (part.mass || 0) * (part.qty || 1), 0);
    const OD = 2 * Math.max(L.housR, L.flangeR, (L.ringOD || 0) / 2, L.raceOut || 0);
    const H = (L.zBearShoulder || L.zFlange)[1] - L.zIn;
    const fit = C.outBearingFit(R, D, L);
    const verifiedFails = [...status.failed, ...status.unavailable].map(v => ({ key: `verdict:${v.k}`, label: v.k, have: v.value, need: v.target, unit: v.unit }));
    if (fit?.inner?.status !== 'ok') verifiedFails.push({ key: 'verify:mount', label: '출력 베어링 장착 확인' });
    if (spec.OD > 0 && OD > spec.OD + 0.05) verifiedFails.push({ key: 'verify:OD', label: '외경 상한', have: OD, need: spec.OD, unit: 'mm' });
    if (spec.H > 0 && H > spec.H + 0.05) verifiedFails.push({ key: 'verify:H', label: '높이 상한', have: H, need: spec.H, unit: 'mm' });
    const fails = [...new Map([...(row.fails || []).filter(f => !f.key?.startsWith('verdict:')), ...verifiedFails].map(f => [f.key, f])).values()];
    const fullyFeasible = status.ok && fails.length === 0;
    const rating = R.rated.rows.map(r => [r.id, r.SH, r.SF]);
    const stages = row.stages?.map((s, i) => ({ ...s, b: D.stages[i].b, pin: D.stages[i].pin?.d }));
    return { ...row, D, R, mass, OD, ringOD: OD, H, stages, cap: R.reducerCap, ratedCap: R.reducerCap, verifiedT: D.req.Trated, rating,
      solverMode: mode, solverOptions: R.engine?.settings, designPassed: status.ok, fullyFeasible, fails, failCount: fails.length };
  }
  function evaluate(D, E) { const inp = toCaseInput(D, E || root.PGD); return { input: inp, out: evalInput(inp) }; }

  // ---------------------------------------------------------------- 사이트 엔진 교체 (1차: Rust가 계산하는 항목을 Rust 값으로 덮어씀)
  // Rust 담당(검증 기준표 통과 범위): 정격 치면 · 치근 안전율과 응력, Kγ, 유성 베어링 L10, 유막 · 마찰 · 섬광온도(IMP-033/034 수정),
  //   스커핑 판정 = 적분 온도법 S_Sint(D-017, 피크 토크로 한 번 더 계산), 치합 효율, 관절 비틀림 강성 · lost motion(IMP-041)
  // JS 유지(Rust 미구현): 피크 · 비상 정적 강도, 출력 · 썬 지지 베어링, 캐리어 · 핀, 전체 효율 · 열평형, 허용 토크 탐색, 형상 · 3D · 설계 생성
  const COVER = { rust: ['정격 치면·치근 안전율·응력', '허용 토크 탐색', '피크·비상·정지 유지 정적 강도', 'Kγ(하중 분담)', '유성 베어링 L10', '유막·마찰(정격)', '스커핑(적분 온도법, 피크)', '치합 효율', '관절 비틀림 강성·lost motion', '결합부(스플라인·링 돌기) 면압·전단', '핀 박힘부 탄성 지지(불리한 쪽을 판정에)'],
    js: ['출력·썬 지지 베어링', '캐리어·핀 강도', '전체 효율·열평형', '허용 토크', '형상·3D·설계 생성'] };
  const MESH = { sp: 0, pr: 1 }, ROWS = [['sun', 0, 0], ['p_sp', 0, 1], ['p_pr', 1, 1], ['ring', 1, 2]];
  let mode = 'rs'; try { mode = (root.localStorage && root.localStorage.getItem('pgd-engine')) || 'rs'; } catch (e) { }
  function overlay(R, D, E) {
    const t0 = (root.performance || Date).now(), info = { name: 'rust', ok: false, cover: COVER, diffs: [], notes: [] };   // notes = 판정 목록 아래에 보이는 '가정 주의' 줄
    try {
      const inp = toCaseInput(D, E, { cap: true, holdT: R.spectrum?.holdT }), out = evalInput(inp), m = out.metrics, n = R.ctx.stages.length;
      const js0 = R.rated.rows.map(r => ({ SH: r.SH, SF: r.SF }));   // 교체 전 값 (허용 토크 보정용)
      const set = (o, k, v, label, tol = 1e-6) => { if (!o || !fin(v)) return; const old = o[k]; if (fin(old) && Math.abs(v - old) > tol * Math.max(1, Math.abs(old))) info.diffs.push({ label, js: old, rs: v }); o[k] = v; };
      for (let i = 0; i < n; i++) {
        const s = `s${i + 1}`;
        for (const [tag, mesh, part] of ROWS) { const row = R.rated.rows.find(r => r.id === `${i}-${mesh}-${part}`); if (!row) continue;
          set(row, 'SH', m[`sh_${s}_${tag}`], `${i + 1}단 ${tag} SH`); set(row, 'SF', m[`sf_${s}_${tag}`], `${i + 1}단 ${tag} SF`);
          set(row, 'H', m[`sigma_h_${s}_${tag}_mpa`], `${i + 1}단 ${tag} σH`); set(row, 'F', m[`sigma_f_${s}_${tag}_mpa`], `${i + 1}단 ${tag} σF`);
          if (row.f) { const mt = mesh ? 'pr' : 'sp', put2 = (k, v) => { if (fin(v)) row.f[k] = v; };   // 표시용 계수도 Rust 값으로 (박힘부 탄성 지지 반영)
            put2('KHb', m[`khb_${s}_${mt}`]); put2('KFb', m[`kfb_${s}_${mt}`]); put2('fshPin', m[`f_sh_pin_${s}_${mt}_um`]); put2('fbx', m[`fbx_${s}_${mt}_um`]); put2('fby', m[`fby_${s}_${mt}_um`]); } }
        if (R.rated.stages?.[i]) set(R.rated.stages[i], 'Kg', m[`load_kg_${s}`], `${i + 1}단 Kγ`);
        const b = (R.bearings || []).find(x => x.stage === i + 1); if (b) { set(b, 'L10h', m[`brg_planet_${s}_l10_h`], `${i + 1}단 유성 베어링 L10`, 1e-4); set(b, 'Peq', m[`brg_planet_${s}_p_n`], `${i + 1}단 유성 베어링 P`); }
        for (const [mt, mj] of Object.entries(MESH)) { const lm = R.lube?.meshes?.[i * 2 + mj], p = `lube_${s}_${mt}_`; if (!lm) continue;
          set(lm, 'hmin', m[p + 'h_min_um'], `${i + 1}단 ${mt} h_min`, 1e-4); set(lm, 'lambda', m[p + 'lambda'], `${i + 1}단 ${mt} λ`, 1e-4); set(lm, 'mu', m[p + 'mu'], `${i + 1}단 ${mt} μ`, 1e-4);
          set(lm, 'flash', m[p + 'flash_max_k'], `${i + 1}단 ${mt} 섬광온도`, 1e-4); set(lm, 'SB', m[p + 's_b'], `${i + 1}단 ${mt} S_B`, 1e-4); lm.SSint = m[p + 'int_s_s_int']; lm.tierSB = 'C'; }
      }
      if (R.lube?.meshes) R.lube.lambdaMin = Math.min(...R.lube.meshes.map(x => x.lambda).filter(fin));
      // 관절 비틀림 강성 · lost motion (IMP-041: 치합 c_γβ · 작용선 투영 → V2보다 19~26 % 낮음, 보수)
      if (R.stiffness) { set(R.stiffness, 'NmPerArcmin', m.joint_k_total_nm_per_arcmin, '관절 강성', 1e-4);
        (R.stiffness.atLoad || []).forEach(a => set(a, 'NmPerArcmin', m[`joint_k_at_${Math.round(a.frac * 100)}pct_nm_per_arcmin`], `관절 강성 ${Math.round(a.frac * 100)} %`, 1e-4));
        const lm = R.stiffness.lostMotion; if (lm) { set(lm, 'windupArcmin', m.joint_windup_arcmin, '비틀림 변형', 1e-4); if (lm.arcmin) { set(lm.arcmin, 0, m.joint_lost_motion_min_arcmin, 'lost motion 최소', 1e-4); set(lm.arcmin, 1, m.joint_lost_motion_max_arcmin, 'lost motion 최대', 1e-4); } } }
      info.etaMesh = m.eff_eta_mesh_total;
      // 허용 토크 · 정적 강도 (RS-CAP-1): Rust 값으로 교체 — 판정 목록 항목도 같은 값으로
      { const capOld = R.capacityLife, vOf = id => (R.verdict || []).find(v => v.id === id);
        set(R, 'capacityLife', m.cap_life_nm, '허용 토크(목표 수명)', 1e-6); set(R, 'capacityInf', m.cap_inf_nm, '허용 토크(장수명)', 1e-6); set(R, 'staticCap', m.cap_static_nm, '정적 허용 토크', 1e-6);
        if (fin(m.cap_life_nm) && R.reducerCap === capOld) R.reducerCap = m.cap_life_nm;
        { const v = vOf('정격 토크 · 목표 수명 (기어)'); if (v && fin(m.cap_life_nm)) { v.value = m.cap_life_nm; v.ok = m.cap_life_nm >= D.req.Trated; } }
        for (const [tag, key, id] of [['peak', 'peakCheck', '피크 토크 정적 안전율'], ['emerg', 'emergCheck', '비상 토크 정적 안전율'], ['hold', 'holdCheck', '정지 유지 토크 정적 안전율']]) {
          const c = R[key], S = m[`static_${tag}_s`], r = m[`static_${tag}_ratio`]; if (!c || !fin(S) || !fin(r)) continue;
          set(c, 'S', S, `${id}`, 1e-6); c.ratio = r; c.ok = r >= 1; const v = vOf(id); if (v) { v.value = S; v.ok = c.ok; } }
        if (R.peakCheck) R.peakS = R.peakCheck.ratio; if (R.emergCheck) R.emergS = R.emergCheck.ratio; }
      // 핀 박힘부 탄성 지지를 판정에 자동 반영 (사용자 지시 2026-12-04 '전부 자동으로'): 탄성 지지로 한 번 더 계산해 행마다 불리한(낮은) 안전율을 쓴다.
      //   지지 계수가 가정값이라(Tier C) 판정을 느슨하게 만드는 쪽으로는 쓰지 않는다 — ISO 기준식은 핀 기울기가 잇줄 오차를 상쇄한다고 봐서 탄성 지지 쪽 안전율이 더 높게 나오는 경우가 많다(IMP-046)
      if (OPT.embedConservative && !OPT.embed) { try { const me = evalInput(toCaseInput(D, E, { embed: true })).metrics, eb = { rows: 0, worst: 0, list: [] };
        for (let i = 0; i < n; i++) { const s = `s${i + 1}`; if (!fin(me[`pin_embed_${s}_k_mpa`])) continue;
          for (const [tag, mesh, part] of ROWS) { const row = R.rated.rows.find(r => r.id === `${i}-${mesh}-${part}`); if (!row) continue; const mt = mesh ? 'pr' : 'sp';
            const eSH = me[`sh_${s}_${tag}`], eSF = me[`sf_${s}_${tag}`]; let hit = false;
            if (fin(eSH) && eSH < row.SH * (1 - 1e-9)) { eb.worst = Math.min(eb.worst, eSH / row.SH - 1); row.SH = eSH; if (fin(me[`sigma_h_${s}_${tag}_mpa`])) row.H = me[`sigma_h_${s}_${tag}_mpa`]; hit = true; }
            if (fin(eSF) && eSF < row.SF * (1 - 1e-9)) { eb.worst = Math.min(eb.worst, eSF / row.SF - 1); row.SF = eSF; if (fin(me[`sigma_f_${s}_${tag}_mpa`])) row.F = me[`sigma_f_${s}_${tag}_mpa`]; hit = true; }
            if (hit) { eb.rows++; eb.list.push(`${i + 1}단 ${tag}`); if (row.f) { for (const [k, key] of [['KHb', `khb_${s}_${mt}`], ['KFb', `kfb_${s}_${mt}`], ['fshPin', `f_sh_pin_${s}_${mt}_um`], ['fbx', `fbx_${s}_${mt}_um`], ['fby', `fby_${s}_${mt}_um`]]) if (fin(me[key])) row.f[k] = me[key]; } } } }
        info.embed = eb; if (eb.rows) info.notes.push({ k: '핀 박힘부 탄성 지지 반영', v: `${eb.rows}곳 안전율 최대 ${(eb.worst * 100).toFixed(1)} %`, why: '핀이 구멍에서 기우는 것을 반영해 불리한 쪽 값을 판정에 사용 (지지 계수는 가정)' });
        if (eb.rows) info.diffs.push({ label: '핀 박힘부 탄성 지지 (불리한 쪽 적용)', js: '완전 고정 가정', rs: `${eb.rows}행 · 최대 ${(eb.worst * 100).toFixed(1)} %` });
      } catch (e) { info.embedErr = String(e.message || e).slice(0, 120); } }
      // 숨은 낙관 가정 표시 ① 잇줄 오차 상쇄 (2026-12-04 점검): 지금 판정 기준(ISO 6336-1 방법 C, KISSsoft 기본과 같음)은 치폭 방향 어긋남을
      //   F_βx = |1.33·f_sh − f_Hβ5| — 변형과 제조 오차가 서로 상쇄되는(접촉 무늬가 유리하게 맞춰진) 경우의 식으로 계산하고, 캐리어 핀 구멍 평행도는 넣지 않는다.
      //   상쇄 없이 더하는 식(F_βx = f_ma + 1.33·f_sh, f_ma = 등급 공차 + 평행도의 제곱합)으로 한 번 더 계산해 차이를 보여 준다. 판정은 바꾸지 않는다(기준 변경은 사용자 결정)
      if (D.loads?.basis !== 'ideal' && (inp.load.rating_basis === 'iso')) { try { const ip = JSON.parse(JSON.stringify(inp)); ip.load.rating_basis = 'tolerance'; ip.load.fma_mode = 'rss'; const mt = evalInput(ip).metrics, band = [];
        for (let i = 0; i < n; i++) { const s = `s${i + 1}`, tags = ROWS.map(r => r[0]), mn = (o, p) => Math.min(...tags.map(t => o[`${p}_${s}_${t}`]).filter(fin));
          band.push({ stage: i + 1, SH: mn(m, 'sh'), SF: mn(m, 'sf'), SHadd: mn(mt, 'sh'), SFadd: mn(mt, 'sf'), KHb: Math.max(m[`khb_${s}_sp`], m[`khb_${s}_pr`]), KHbAdd: Math.max(mt[`khb_${s}_sp`], mt[`khb_${s}_pr`]), fbx: Math.max(m[`fbx_${s}_sp_um`], m[`fbx_${s}_pr_um`]), fbxAdd: Math.max(mt[`fbx_${s}_sp_um`], mt[`fbx_${s}_pr_um`]) }); }
        info.band = band; const w = band.reduce((a, b) => b.SHadd / b.SH < a.SHadd / a.SH ? b : a), SHr = D.req.SH || 1;
        if (w.SHadd < w.SH * 0.95) info.notes.push({ k: '가정 주의 · 잇줄 오차 상쇄', v: `${w.stage}단 치면 안전율 ${w.SH.toFixed(2)} → ${w.SHadd.toFixed(2)}${w.SHadd < SHr ? ' (미달)' : ''}`, why: '지금 판정은 변형과 잇줄 제조 오차가 서로 상쇄된다고 보는 규격식(접촉 무늬가 유리하게 맞춰진 경우, KISSsoft 기본과 같음). 오른쪽 값은 상쇄 없이 등급 공차 · 캐리어 핀 구멍 평행도를 더한 경우' });
        if (w.SHadd < w.SH * 0.95) (R.warns ||= []).push(`치폭 하중 분포 가정: 지금 판정은 잇줄 오차와 변형이 서로 상쇄된다고 보는 규격식(접촉 무늬가 유리하게 맞춰진 경우)입니다. 상쇄 없이 더하면 ${w.stage}단 치면 안전율 ${w.SH.toFixed(2)} → ${w.SHadd.toFixed(2)}${w.SHadd < SHr ? ' (기준 미달)' : ''}, K_Hβ ${w.KHb.toFixed(2)} → ${w.KHbAdd.toFixed(2)}`);
      } catch (e) { info.bandErr = String(e.message || e).slice(0, 120); } }
      // 유성 측면 끝 R 영향 (참고 표시): R을 유효 치폭에 반영해 한 번 더 계산 → 단별 최소 안전율 변화. 판정에 이미 반영한 설계(edgeRStrength)는 반대로 '반영 전' 값과 비교
      try { const on = D.config?.edgeRStrength === true, alt = evalInput(toCaseInput(D, E, { edgeR: !on })).metrics, withR = on ? m : alt, noR = on ? alt : m, er = [];
        for (let i = 0; i < n; i++) { const s = `s${i + 1}`, tags = ROWS.map(r => r[0]), mn = (o, p) => Math.min(...tags.map(t => o[`${p}_${s}_${t}`]).filter(fin));
          if (!fin(withR[`edge_r_${s}_mm`])) continue;
          er.push({ stage: i + 1, r: withR[`edge_r_${s}_mm`], bEff: withR[`b_eff_${s}_planet_mm`], dSH: mn(withR, 'sh') / mn(noR, 'sh') - 1, dSF: mn(withR, 'sf') / mn(noR, 'sf') - 1, ebNom: withR[`eb_nom_${s}_sp`], ebEff: withR[`eb_eff_${s}_sp`], applied: on }); }
        if (er.length) R.edgeR = er; } catch (e) { info.edgeErr = String(e.message || e).slice(0, 120); }
      // 열팽창 (값만): 링 ↔ 하우징 · 핀 ↔ 캐리어 구멍 끼워맞춤 변화, 백래시 변화
      if (inp.thermal) { const th = { dT: m.thermal_dt_k, top: inp.thermal.operating_temp_c, stages: [] };
        for (let i = 0; i < n; i++) { const s = `s${i + 1}`, ring = Object.keys(m).filter(k => k.startsWith(`thermal_ring_fit_${s}`)).map(k => m[k]);
          th.stages.push({ stage: i + 1, ringFit: ring.length ? ring[0] : null, pinFit: m[`thermal_pin_fit_${s}_um`] ?? null, center: m[`thermal_center_${s}_um`] ?? null, djtSp: m[`thermal_djt_${s}_sp_um`] ?? null, djtPr: m[`thermal_djt_${s}_pr_um`] ?? null }); }
        R.thermalFit = th; }
      // 결합부 (참고 표시 — 허용값이 가정이라 판정에 쓰지 않는다, Tier C)
      if (inp.connections) { const C = inp.connections, cs = { splines: [], lugs: [] };
        C.splines.forEach(x => { const p = `spline_s${x.stage}`; cs.splines.push({ stage: x.stage, length: x.length_mm, d: x.turned_od_mm, sunMaterial: x.sun_material, carrierMaterial: x.carrier_material,
          flank: m[`conn_stress_${p}_flank_emerg_mpa`], sunShear: m[`conn_stress_${p}_sun_shear_emerg_mpa`], carrierShear: m[`conn_stress_${p}_carrier_shear_emerg_mpa`], sf: m[`conn_check_${p}_sf_min`], reqLength: m[`conn_check_${p}_req_length_mm`] }); });
        C.ring_lugs.forEach((x, k) => { const p = `lug_s${x.stages[0]}_${k + 1}`; cs.lugs.push({ stages: x.stages, n: x.lug_count, r: x.lug_radius_mm, length: x.lug_length_mm, od: x.ring_od_mm, housingMaterial: x.housing_material,
          bearing: m[`conn_stress_${p}_bearing_emerg_mpa`], shear: m[`conn_stress_${p}_shear_emerg_mpa`], sf: m[`conn_check_${p}_sf_min`], reqLength: m[`conn_check_${p}_req_length_mm`] }); });
        R.connections = cs; }
      // 스커핑 판정: 피크 토크로 Rust 한 번 더 → 적분 온도법 S_Sint 최소 (D-017). 섬광온도 S_B는 참고(Tier C)
      let sMin = NaN; if (inp.lubricant && D.req.Tpeak > 0) { try { const ip = JSON.parse(JSON.stringify(inp)); ip.load.output_torque_nm = +D.req.Tpeak; const op = evalInput(ip);
        const sc = (op.scuffing || []).map(x => x.s_s_int).filter(fin); if (sc.length) sMin = Math.min(...sc);
        (R.lube?.peak || []).forEach(pk => { const x = (op.scuffing || []).find(y => y.stage === pk.stage && MESH[y.mesh] === (/링|pr|유성-링/.test(String(pk.mesh)) ? 1 : 0)); if (x) pk.SSint = x.s_s_int; }); } catch (e) { info.peakErr = String(e.message || e).slice(0, 120); } }
      const vi = (R.verdict || []).findIndex(v => /^스커핑 안전율/.test(v.k));
      if (vi >= 0 && fin(sMin)) { const req = D.req.SSmin || 2.0, v = R.verdict[vi];
        info.diffs.push({ label: '스커핑 판정 기준', js: `섬광온도 S_B ${(+v.value).toFixed(2)}`, rs: `적분 온도 S_Sint ${sMin.toFixed(2)}` });
        R.verdict[vi] = Object.assign({}, v, { k: '스커핑 안전율 (피크, 적분 온도법)', value: sMin, target: req, ok: sMin >= req, note: 'ISO/TS 6336-21 · KISSsoft ±4 % (Rust)' }); }
      // 정격 행 안전율이 교체 전(JS)보다 낮아졌으면 '정격 토크 · 목표 수명' 판정도 같은 비율로 낮춘다 (근사: 치면은 토크 ∝ SH², 치근은 토크 ∝ SF)
      //   평소에는 Rust = JS라 바뀌지 않는다. 박힘부 탄성 지지(불리한 쪽) · 측면 끝 R처럼 Rust만 아는 효과가 들어올 때만 작동
      { const SHr = D.req.SH || 1, SFr = D.req.SF || 1, g = a => Math.min(...a.filter(r => fin(r.SH) && fin(r.SF) && r.SH > 0 && r.SF > 0).map(r => Math.min((r.SH / SHr) ** 2, r.SF / SFr)));
        const gJ = g(js0), gR = g(R.rated.rows);
        if (fin(gJ) && fin(gR) && gJ > 0 && gR < gJ * (1 - 1e-6) && fin(R.capacityLife)) { const k = gR / gJ, old = R.capacityLife; R.capacityLife = old * k; if (fin(R.reducerCap)) R.reducerCap = Math.min(R.reducerCap, R.capacityLife);
          const v = (R.verdict || []).find(x => x.id === '정격 토크 · 목표 수명 (기어)'); if (v) { v.value = R.capacityLife; v.ok = R.capacityLife >= D.req.Trated; v.note = (v.note ? v.note + ' · ' : '') + `Rust 추가 효과 반영 ${((k - 1) * 100).toFixed(1)} % (근사)`; }
          info.capacityAdj = { from: old, to: R.capacityLife, k }; } }
      const settings = { faceLoadModel: inp.load.face_load_model ?? 'method_c', kgMode: inp.load.kg_mode, ratingBasis: inp.load.rating_basis };
      Object.assign(info, { ok: true, ms: (root.performance || Date).now() - t0, provenance: out.provenance, tiers: out.metric_tiers, warnings: out.warnings || [], assumptions: out.assumptions || [], settings });
      (out.warnings || []).filter(w => !/^\[Tier C/.test(w)).forEach(w => (R.warns ||= []).push('Rust: ' + w));
    } catch (e) { info.ok = false; info.err = String(e.message || e).slice(0, 300); }
    R.engine = info; return R;
  }
  function install(E) {
    if (!E || E.__rsInstalled) return; const js = E.analyze; E.__rsInstalled = true; E.analyzeJS = js;
    E.analyze = function (D, ...a) { const R = js.call(this, D, ...a); if (mode === 'rs' && inst && R && R.ctx && !(R.errors && R.errors.length)) overlay(R, D, E); else if (R) R.engine = { name: 'js', ok: true, cover: COVER, reason: mode !== 'rs' ? '사용자 선택' : !inst ? 'Rust 엔진 준비 전' : '계산 오류' }; return R; };
  }
  function setMode(v, persist = true) { mode = v === 'js' ? 'js' : 'rs'; if (persist) try { root.localStorage && root.localStorage.setItem('pgd-engine', mode); } catch (e) { } }
  root.PGDRS = { init, ready: () => !!inst, toCaseInput, evalInput, evaluate, overlay, install, setMode, setOption: (k, v) => { OPT[k] = v; }, sizeEmbed, sizeRingLugs, sizeParts, normalizeDesign, prepareDesign, assessDesign, verifyRecommendation, mode: () => mode, COVER };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PGDRS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
