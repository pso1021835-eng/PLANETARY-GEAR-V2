/* 유성감속기 설계실 — 설계 공정 추가 검토 (globalThis.PGDChecks)
   설계 공정 체크리스트에서 비어 있던 항목을 계산한다. 계산 엔진(engine.js)의 결과는 바꾸지 않고,
   엔진 결과(R)와 3D 배치(PGD3D.layout)를 읽어 별도 검토값을 낸다.
   예외: 7-2 니들 제원은 사용자가 '베어링 계산에 적용'을 켰을 때만 엔진 입력(유성 베어링 C·C0)을 바꾼다.
   모든 상수·가정은 함수 옆 주석과 화면의 '가정' 표시로 드러낸다. */
(function () {
  'use strict';
  const f = (x, d = 2) => Number.isFinite(x) ? (+x.toFixed(d)).toLocaleString('ko-KR') : '—';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const PI = Math.PI;

  // ---------------------------------------------------------------- defaults (added to D once)
  const DEF = {
    req: { Dmax: null, Lmax: null, ratio: null, stiffMin: null },
    struct: {
      c1s2: 'spline', c1s2Dim: { d: null, L: null, p: 40, n: 6, dp: 3, pcd: null },   // integral | spline | key | press | pin
      s1motor: 'key', s1Dim: { d: null, L: 8, p: 40, n: 4, bd: 1.6, pcd: null },        // integral | key | press | clamp | spline | flange
      c1Support: 'none',                         // none | out | both | nested (S2 held by bearings in the S1 and C2 bores)
      obPos: 'flange',                           // inside | outside | flange(출력단 끝)
      obFit: { inner: null },                       // 출력 베어링 내륜–C2 보스 끼워맞춤 저장값 (빈칸 = 사용자 기준 h7)
    },
    thermal: { Tamb: 25, h: 12, duty: 1 },
    verify: { feaKcar: [null, null], feaSigmaF: null, testT: null, testNote: '' },
    review: { by: '', date: '', status: 'draft', note: '' },
    dfm: {
      qty: 100, rate: 60000, steel: 3000, alu: 7000, ht: 8000,
      proc: { sun: 'hob', planet: 'hob', ring: 'shape', carrier: 'mill', pin: 'buy' },
    },
  };
  const needleDef = () => ({ use: false, apply: false, Dw: 1.5, Lw: null, Z: null, HRCpin: 60, HRCbore: 58 });
  function fill(dst, src) { for (const k in src) { if (dst[k] === undefined || dst[k] === null && src[k] !== null && typeof src[k] === 'object' && !Array.isArray(src[k])) dst[k] = JSON.parse(JSON.stringify(src[k])); else if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object') fill(dst[k], src[k]); } return dst; }
  // 사이트 범위에서 삭제한 부품의 저장 정보 (사용자 결정 2026-11-26 BOM-1): 하우징 · 커버 · 출력 플랜지 · 입력/출력 중공축 ·
  // 1·2단 썬 베어링 · 오일 실 · 볼트와 그 결합(링–하우징 · C2–출력 플랜지 · 외륜–하우징) 및 썬 지지 베어링 계산 조건
  const REMOVED_GEOM = ['housing', 'cover', 'ocover', 'oflange', 'inshaft', 'oshaft', 'brgS1', 'brgS2', 'seal', 'bolts'];
  const REMOVED_OPT = ['cover', 'ocover', 'oshaft', 'housing', 's1brg', 's2brg'];
  function purgeRemoved(D) {
    delete D.housing; delete D.bolts;
    if (D.struct) { delete D.struct.ringHousing; delete D.struct.ringFit; delete D.struct.c2out; delete D.struct.c2outDim; if (D.struct.obFit) delete D.struct.obFit.outer; }
    if (D.geom) REMOVED_GEOM.forEach(k => delete D.geom[k]);
    if (D.options) REMOVED_OPT.forEach(k => delete D.options[k]);
    if (D.loads) delete D.loads.sunSupport;
    if (D.dfm?.proc) delete D.dfm.proc.housing;
    return D;
  }
  function ensure(D) {
    purgeRemoved(D);
    fill(D, DEF);
    D.needle = D.needle || [];
    D.stages.forEach((_, i) => { D.needle[i] = Object.assign(needleDef(), D.needle[i] || {}); });
    if (!Array.isArray(D.verify.feaKcar)) D.verify.feaKcar = [null, null];
  }

  // ---------------------------------------------------------------- small tables
  const STD_M = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1, 1.25, 1.5, 2];             // ISO 54 1계열
  // ISO 281 롤러 베어링 fc (γ = Dw cosα / Dpw)
  const FC = [[.01, 52.1], [.02, 60.8], [.03, 66.5], [.04, 70.7], [.05, 74.1], [.06, 76.9], [.07, 79.2], [.08, 81.2], [.09, 82.8], [.10, 84.2], [.12, 86.4], [.14, 87.7], [.16, 88.5], [.18, 88.8], [.20, 88.7], [.22, 88.2], [.24, 87.5], [.26, 86.4], [.28, 85.2], [.30, 83.8]];
  const lerp = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) { const [x0, y0] = T[i - 1], [x1, y1] = T[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return T.at(-1)[1]; };

  // ---------------------------------------------------------------- helpers on R
  const stg = R => R?.ctx?.stages || [];
  const rows = R => R?.rated?.rows || [];
  const ratioOf = s => s.geo.ratio;
  // peak torques along the train (N·m): sun i, carrier i
  function peakTorques(R, D) {
    const S = stg(R), T = D.req.Tpeak; const car = [], sun = []; let t = T;
    for (let i = S.length - 1; i >= 0; i--) { car[i] = t; sun[i] = t / ratioOf(S[i]); t = sun[i]; }
    return { car, sun, ring: S.map((_, i) => car[i] - sun[i]) };
  }
  function layout(R, D) { try { return globalThis.PGD3D ? PGD3D.layout(R, D) : null; } catch (e) { return null; } }

  // shaft–hub joint torque capacity (N·m)
  const pos = v => Number.isFinite(v) && v > 0;
  // pin (dowel) coupling: n pins Ø dp on PCD, single shear, allowable τ 150 MPa (hardened SUJ2, 가정);
  // bolted flange: n bolts M bd on PCD, friction only — preload 60 % of yield (12.9), μ 0.15 (가정)
  function jointCap(type, d, L, p, mu = 0.12, x = {}) {
    if (type === 'pin') return pos(x.n) && pos(x.dp) && pos(x.pcd) ? x.n * PI * x.dp * x.dp / 4 * 150 * x.pcd / 2 / 1000 : null;
    if (type === 'flange') { if (!(pos(x.n) && pos(x.bd) && pos(x.pcd))) return null; const As = PI / 4 * (x.bd * .85) ** 2; return x.n * .6 * 1080 * As * .15 * x.pcd / 2 / 1000; }
    if (!(d > 0 && L > 0)) return null;
    if (type === 'integral') return Infinity;
    if (type === 'press' || type === 'clamp') return mu * p * PI * d * L * d / 2 / 1000;
    if (type === 'key') { const b = Math.max(1, d / 4), h = Math.max(1, d / 6); return Math.min(60 * b * L * d / 2, 100 * (h / 2) * L * d / 2) / 1000; } // 전단 60 · 면압 100 MPa (가정)
    if (type === 'spline') return (PI / 8) * d * d * L * 0.75 * 60 / 1000 * 2;  // 이 전단 60 MPa · 하중분배 0.75 (가정)
    return null;
  }
  // 출력 베어링 결합 자동 계산 (#73 S3-1c): 캐리어 보스 ↔ 내륜. 외륜–하우징은 부품 삭제로 범위 밖 (BOM-1 2026-11-26).
  // 상태: ok 충족 · fail 미달 · input 입력 필요 · na 적용 대상 아님 (D2-2). 잠긴 치수(사용자 입력)는 바꾸지 않고 필요한 수정량만 낸다.
  const ST_ORDER = { fail: 3, input: 2, ok: 1, na: 0 };
  const worst = list => list.reduce((a, b) => (ST_ORDER[b] > ST_ORDER[a] ? b : a), 'na');
  // 출력 베어링 끼워맞춤 기준 (사용자 결정 #73 2026-11-24): 캐리어 출력축(보스) h7
  const OB_FIT_STD = { inner: 'h7', src: '사용자 기준 (#73 2026-11-24)' };
  // ISO 286 IT7 (µm) · ISO 492 보통급 링 평균 지름 하한 편차 (µm, 상한 0) — 카탈로그 링 공차가 없을 때의 가정
  const IT7 = [[3, 10], [6, 12], [10, 15], [18, 18], [30, 21], [50, 25], [80, 30], [120, 35], [180, 40], [250, 46], [315, 52]];
  const ISO492_BORE = [[10, 8], [18, 8], [30, 10], [50, 12], [80, 15], [120, 20], [180, 25], [250, 30]];
  const band = (T, x) => (T.find(([hi]) => x <= hi) || T[T.length - 1])[1];
  function fitRange(kind, nominal, grade, ringTol) {
    // 내륜: 축(보스) h7 = 0 / −IT7, 내륜 보어 0 / −Δ → 틈새 = 보어 − 축 (µm, +틈새 / −죔새)
    const m = /^([a-zA-Z]+)(\d+)$/.exec(grade || ''), it = band(IT7, nominal);
    if (kind !== 'inner' || !m || m[2] !== '7' || m[1] !== 'h') return null;
    const dr = ringTol ?? band(ISO492_BORE, nominal);
    return { min: -dr, max: it, it, ring: dr };
  }
  function outBearingFit(R, D, L) {
    if (!R?.ctx || !L) return null;
    const S = stg(R), last = S[S.length - 1], car = last.carrier || {}, ci = S.length - 1, inC = D.stages[ci]?.carrier || {};
    const ob = D.outBearing || {}, fit = D.struct.obFit || {}, TOL = .05, CHK = .5;
    const d = 2 * L.raceIn, Do = 2 * L.raceOut, B = L.Bw, dimSrc = L.cat ? '카탈로그' : '추정 (dp ± 1.1·Dw · 카탈로그 확인)';
    const chk = (key, label, status, value, need, note, fix) => ({ key, label, status, value, need, note, fix: fix || null });
    // 끼워맞춤: 기준(사용자 결정) 적용 · 저장값이 기준과 다르면 확인 필요 · 링 공차는 카탈로그 값, 없으면 ISO 492 보통급 가정
    const fitCheck = (kind, nominal, name, face) => {
      const std = OB_FIT_STD[kind], saved = fit[kind] || null, grade = saved || std;
      const ringTol = ob.tolBore, r = fitRange(kind, nominal, grade, Number.isFinite(ringTol) ? ringTol : null);
      const base = { grade, std, saved, face, src: saved ? '설계 저장값' : OB_FIT_STD.src, ringSrc: Number.isFinite(ringTol) ? '카탈로그 링 공차' : 'ISO 492 보통급 가정 (카탈로그 확인)' };
      if (saved && saved !== std) return Object.assign(chk('fit', '끼워맞춤', 'input', grade, std, `${name}: 저장값 ${saved} ≠ 기준 ${std} — ${face} 공차 확인 필요`), base);
      if (!r) return Object.assign(chk('fit', '끼워맞춤', 'input', grade, std, `${name}: ${grade} 틈새 범위 계산 미지원 — 확인 필요`), base);
      const kindTxt = r.min >= 0 ? '헐거운 끼워맞춤' : r.max <= 0 ? '억지 끼워맞춤' : '중간 끼워맞춤';
      return Object.assign(chk('fit', '끼워맞춤', 'ok', grade, std, `${name}: ${face} ${grade} (IT7 ${r.it} µm) · 링 공차 −${r.ring} µm → 틈새 ${r.min >= 0 ? '+' : ''}${r.min} ~ +${r.max} µm (${kindTxt}) · ${base.ringSrc}`), base, { clearance: { min: r.min, max: r.max, unit: 'µm', kind: kindTxt } });
    };
    // --- 내륜: 회전 측 (C와 함께 회전). 안착부 = 출력측 캐리어 보스 (보스가 없으면 캐리어 판 외경)
    const useBoss = car.bossT > 0, seatD = useBoss ? car.bossD : car.outerD, seatL = useBoss ? car.bossT : (car.plates?.length ? (car.plates[car.plates.length - 1][1] - car.plates[car.plates.length - 1][0]) : (car.wall ?? 0));   // 보스 없음: 출력쪽 판 두께 (resolve 결과는 plates/wall)
    const seatName = useBoss ? `C${S.length} 보스` : `C${S.length} 판`, lockD = useBoss ? inC.bossD != null : inC.outerD != null, lockL = useBoss ? inC.bossT != null : false;
    const dd = seatD - d, inner = [];
    if (Math.abs(dd) <= TOL) inner.push(chk('seatD', '안착 지름', 'ok', seatD, d, `${seatName} Ø${f(seatD, 2)} = 내경 Ø${f(d, 2)} (공칭 일치, 끼워맞춤은 공차로)`));
    else if (d > car.outerD + TOL && useBoss) inner.push(chk('seatD', '안착 지름', 'fail', seatD, d, `내경 Ø${f(d, 2)}가 캐리어 최대외경 Ø${f(car.outerD, 2)}보다 커서 보스로 받칠 수 없음 — 캐리어 외경 확대 또는 어댑터 필요`, { path: `stages.${ci}.carrier.outerD`, value: +d.toFixed(2), locked: inC.outerD != null }));
    else inner.push(chk('seatD', '안착 지름', lockD ? 'fail' : 'input', seatD, d, `${seatName} Ø${f(seatD, 2)} ${dd < 0 ? '<' : '>'} 내경 Ø${f(d, 2)} (${dd < 0 ? '틈' : '간섭'} ${f(Math.abs(dd), 2)} mm)${lockD ? ' · 잠긴 치수 — 필요한 수정량만 표시' : ' · 자동 치수 — 내경에 맞춘 값 적용 제안'}`,
      { path: useBoss ? `stages.${ci}.carrier.bossD` : `stages.${ci}.carrier.outerD`, value: +d.toFixed(2), delta: +(-dd).toFixed(2), locked: lockD }));
    inner.push(seatL >= B - TOL ? chk('seatL', '안착 길이', 'ok', seatL, B, `${f(seatL, 1)} ≥ 내륜 폭 ${f(B, 1)} mm`)
      : chk('seatL', '안착 길이', 'fail', seatL, B, `${f(seatL, 1)} < 내륜 폭 ${f(B, 1)} mm`, useBoss ? { path: `stages.${ci}.carrier.bossT`, value: +(B + .5).toFixed(1), delta: +(B + .5 - seatL).toFixed(1), locked: lockL } : null));
    const shoulder = car.outerD / 2 - d / 2;
    inner.push(shoulder >= CHK ? chk('axial', '축방향 위치', 'ok', shoulder, CHK,
      `캐리어 판 어깨 ${f(shoulder, 2)} mm로 한쪽 위치 결정 · 반대쪽 고정은 고객 체결부 (사이트 범위 밖)`)
      : chk('axial', '축방향 위치', inC.outerD != null ? 'fail' : 'input', shoulder, CHK, `캐리어 판 어깨 ${f(shoulder, 2)} mm < ${CHK} mm — 내륜을 받칠 어깨 부족${inC.outerD != null ? '' : ' (자동 외경 — 캐리어 외경 확대 또는 어깨 링 검토)'}`, { path: `stages.${ci}.carrier.outerD`, value: +(d + 2 * CHK).toFixed(2), locked: inC.outerD != null }));
    // 사용자 2026-12-03: 출력 베어링은 링기어에 맞아야 함 (구 AD-2 규칙 복원) — 링 외경 ≤ 베어링 외경, 베어링 롤러 PCD ≈ 링기어 PCD (사용자 첫 규칙 복원 2026-12-03: |링 피치원 − 롤러 피치원| ≤ max((D − d)/4, 3.0 mm) — 박형 베어링 하한 3 mm (2026-12-03 지시))
    { const lg = last.geo, ringOD = lg?.rims?.[2]?.diameter, ringPD = lg?.parts?.[2]?.d, mtR = ringPD && lg?.parts?.[2]?.z ? ringPD / lg.parts[2].z : null, dpB = ob.dp || (d + Do) / 2;
      if (ringOD && ringPD && mtR) { const okOD = ringOD <= Do + TOL, dev = ringPD - dpB, band = Math.max((Do - d) / 4, 3.0), okP = Math.abs(dev) <= band + TOL;
        inner.push(okOD && okP ? chk('ringfit', '링기어 맞춤', 'ok', ringOD, Do, `링 외경 Ø${f(ringOD, 1)} ≤ 베어링 외경 Ø${f(Do, 1)} · 링 피치원 Ø${f(ringPD, 1)} ≈ 롤러 피치원 Ø${f(dpB, 1)} (차 ${f(dev, 1)} mm ≤ ±${f(band, 1)})`)
          : chk('ringfit', '링기어 맞춤', 'fail', ringOD, Do, `${okOD ? '' : `링 외경 Ø${f(ringOD, 1)} > 베어링 외경 Ø${f(Do, 1)} · `}${okP ? '' : `링 피치원 Ø${f(ringPD, 1)}가 롤러 피치원 Ø${f(dpB, 1)}에서 ${f(dev, 1)} mm 벗어남 (허용 ±${f(band, 1)} = max(단면 폭/4, 3 mm)) · `}출력 베어링이 링기어에 맞지 않는 설계`)); } }
    // 사용자 2026-12-03: 내륜을 받치는 캐리어 판 외경은 카탈로그 어깨 상한 ds(max) 이하 — 넘으면 외륜(상대 회전)에 닿는 잘못된 설계
    const dsMax = Number.isFinite(ob.innerShoulderD) ? ob.innerShoulderD : null;
    if (dsMax != null) inner.push(car.outerD <= dsMax + TOL ? chk('dsmax', '어깨 상한', 'ok', car.outerD, dsMax, `캐리어 판 Ø${f(car.outerD, 2)} ≤ 카탈로그 어깨 상한 ds Ø${f(dsMax, 2)}`)
      : chk('dsmax', '어깨 상한', 'fail', car.outerD, dsMax, `캐리어 판 Ø${f(car.outerD, 2)} > 카탈로그 어깨 상한 ds Ø${f(dsMax, 2)} — 외륜에 닿음 (니들 궤도를 덮으면서 어깨 상한을 지키려면 더 큰 출력 베어링 필요)`));
    inner.push(fitCheck('inner', d, `내륜–${seatName}`, `${seatName} 외경`));
    const si = worst(inner.map(x => x.status));
    // 회전 관계: 안착·고정 항목(+ 끼워맞춤)에 미달이 있으면 미성립, 입력 필요가 남으면 확인 필요, 모두 충족일 때만 확정
    const MOUNT = ['seatD', 'seatL', 'axial', 'dsmax', 'ringfit', 'fit'], mount = inner.filter(x => MOUNT.includes(x.key));
    const pend = mount.filter(x => x.status === 'input').map(x => '내륜 ' + x.label);
    const rotationState = mount.some(x => x.status === 'fail' && x.key !== 'fit') ? 'fail' : pend.length ? 'input' : 'ok';
    return { bearing: { name: ob.name || '', d, D: Do, B, src: dimSrc },
      inner: { part: seatName, status: si, checks: inner },
      rotation: rotationState === 'fail' ? '결합 미성립 — 회전·고정 관계를 확정할 수 없음'
        : rotationState === 'input' ? `장착 조건 확인 필요 (${pend.join(', ')}) — 회전·고정 관계 미확정`
        : '내륜은 캐리어와 함께 회전 / 외륜 고정부는 사이트 범위 밖',
      rotationState, rotationPending: pend, status: si };
  }
  // Ring reaction torque per stage (signed, same sign as the output torque T): ring holds T_carrier − T_sun of its stage.
  const RING_SF = 1.5;
  const sgn = (x, d = 2) => (x >= 0 ? '+' : '−') + f(Math.abs(x), d);
  function ringReaction(R, D, T) {
    const S = stg(R), car = [], sun = []; let t = T;
    for (let i = S.length - 1; i >= 0; i--) { car[i] = t; sun[i] = t / ratioOf(S[i]); t = sun[i]; }
    const stages = S.map((s, i) => ({ stage: i + 1, car: car[i], sun: sun[i], ring: car[i] - sun[i] }));
    const shared = !!(D.config.sharedRing && S.length > 1);
    const groups = shared ? [{ name: '공용 링 R1-2', idx: stages.map((_, i) => i), shared: true, T: stages.reduce((v, x) => v + x.ring, 0) }]
      : stages.map((x, i) => ({ name: `링 R${x.stage}`, idx: [i], shared: false, T: x.ring }));
    groups.forEach(g => { g.need = RING_SF * Math.abs(g.T); });
    return { T, stages, shared, groups };
  }
  const JNAME = { integral: '일체', spline: '스플라인', key: '키', press: '압입', clamp: '클램프', pin: '핀 결합', flange: '볼트 플랜지' };

  // ---------------------------------------------------------------- the checks
  function compute(R, D, X = {}) {
    ensure(D);
    const out = {};
    if (!R || R.errors?.length) return out;
    const L = layout(R, D), S = stg(R), PT = peakTorques(R, D), put = (id, o) => { out[id] = o; };

    // 1-6 외경·길이
    if (L) {
      const Dout = 2 * Math.max(L.flangeR, L.housR), Lt = L.zFlange[1] - L.zIn;
      const okD = D.req.Dmax ? Dout <= D.req.Dmax : null, okL = D.req.Lmax ? Lt <= D.req.Lmax : null;
      put('1-6', { val: `외경 Ø${f(Dout, 1)} · 길이 ${f(Lt, 1)} mm${D.req.Dmax ? ` (한계 Ø${D.req.Dmax})` : ''}${D.req.Lmax ? ` (한계 ${D.req.Lmax})` : ''}`, ok: okD === false || okL === false ? false : (okD ?? okL), Dout, Lt });
    }
    // 1-8 강성 목표
    const k = R.stiffness?.NmPerArcmin;
    put('1-8', { kind: 'calc', val: `백래시 ≤ ${D.req.backlashMax} arcmin · 강성 ${f(k, 1)}${D.req.stiffMin ? ` / 목표 ${D.req.stiffMin}` : ''} N·m/arcmin`, ok: R.backlash ? R.backlash.ok && (!D.req.stiffMin || k >= D.req.stiffMin) : null });

    // 2-5 / 6-7 C1–S2, 2-6 S1–모터축
    if (S.length > 1) {
      const cj = D.struct.c1s2Dim, d = cj.d || L?.S?.[1]?.sunBore || S[1].st.m * S[1].st.s * .5, Lj = cj.L || S[1].st.b;
      const cap = jointCap(D.struct.c1s2, d, Lj, cj.p, .12, cj), need = PT.sun[1];
      const txt = D.struct.c1s2 === 'integral' ? '일체 (결합부 없음)' : D.struct.c1s2 === 'pin' ? `핀 ${cj.n}×Ø${f(cj.dp, 1)} PCD ${f(cj.pcd, 1)} + 파일럿 Ø${f(d, 1)} · 전달 ${f(cap, 1)} / 피크 ${f(need, 1)} N·m` : `${JNAME[D.struct.c1s2]} Ø${f(d, 1)} × ${f(Lj, 1)} · 전달 ${f(cap, 1)} / 피크 ${f(need, 1)} N·m`;
      put('2-5', { val: txt + (D.struct.c1s2 === 'spline' ? ' · 유격이 S2 자리잡음 허용' : ''), ok: cap >= need });
      put('6-7', { val: txt, ok: cap >= need * 1.2 });
    } else { put('2-5', { val: '1단 구조 — 해당 없음', ok: true }); put('6-7', { val: '1단 구조 — 해당 없음', ok: true }); }
    {
      const sj = D.struct.s1Dim, d = sj.d || L?.S?.[0]?.sunBore || 6, cap = jointCap(D.struct.s1motor, d, sj.L, sj.p, .12, sj), need = PT.sun[0];
      put('2-6', { val: D.struct.s1motor === 'integral' ? '모터축 일체 (썬 직접 가공)' : D.struct.s1motor === 'flange' ? `볼트 플랜지 ${sj.n}×M${f(sj.bd, 1)} PCD ${f(sj.pcd, 1)} · 마찰 전달 ${f(cap, 2)} / 피크 ${f(need, 2)} N·m` : `${JNAME[D.struct.s1motor]} Ø${f(d, 1)} × ${f(sj.L, 1)} · 전달 ${f(cap, 2)} / 피크 ${f(need, 2)} N·m`, ok: cap >= need });
    }
    // 2-7 C1 지지 (입력 보강), 2-8 출력 베어링 위치
    const c1 = D.struct.c1Support, OBP = { inside: '2단 기어 폭 안', outside: '2단 출력측 바깥', flange: '출력단 끝' };
    put('2-7', { kind: 'in', val: `C1 지지 ${c1 === 'none' ? '없음' : c1 === 'out' ? '출력측 1개' : c1 === 'nested' ? 'S2 양측 (S1 보어·C2 보어 베어링)' : '양측'}`, ok: S.length > 1 && c1 === 'none' ? false : null });
    {   // 2-8 출력 베어링 위치 · 내륜–C2 보스 결합 (외륜–하우징 · C2–출력 플랜지는 삭제 BOM-1)
      const fit = outBearingFit(R, D, L), SL = { ok: '충족', fail: '미달', input: '입력 필요', na: '해당 없음' };
      put('2-8', { val: `출력 베어링 ${OBP[D.struct.obPos] || ''}${fit ? ` · 내륜–${fit.inner.part} ${SL[fit.inner.status]}` : ''}`, ok: fit?.inner.status === 'fail' ? false : fit?.inner.status === 'ok' ? true : null, fit });
    }
    // 2-10 하중 경로, gate 2
    const floating = S.length > 1 && c1 === 'none';
    put('2-10', { val: floating ? 'C1 지지 없음 → S2 반경 위치는 유성 맞물림에만 의존' : '모든 축에 반경 지지 있음', ok: !floating, html: loadPathHTML(D, S, floating) });
    put('gate-2', { ok: !floating, val: floating ? 'C1 지지 없음 — S2 사실상 플로팅 (플로팅 불가 조건 위반)' : '모든 회전 부품 구속' });

    // 3-5 감속비 오차
    put('3-5', D.req.ratio ? { val: `${f(R.ratio, 4)} / 목표 ${D.req.ratio} · 오차 ${f(Math.abs(R.ratio - D.req.ratio) / D.req.ratio * 100, 2)} %`, ok: Math.abs(R.ratio - D.req.ratio) / D.req.ratio <= .01 } : { val: `${f(R.ratio, 4)} : 1 (목표 감속비 미입력)`, ok: null });
    // 3-6 모듈 역산: SH ∝ d (σH ∝ 1/d), SF ∝ m² → 필요 모듈
    {
      const req = S.map((s, i) => {
        const rs = rows(R).filter(r => r.stage === i + 1); if (!rs.length) return null;
        const SH = Math.min(...rs.map(r => r.SH)), SF = Math.min(...rs.map(r => r.SF));
        const mH = s.st.m * D.req.SH / SH, mF = s.st.m * Math.sqrt(D.req.SF / SF), mr = Math.max(mH, mF);
        return { m: s.st.m, mr, std: STD_M.find(x => x >= mr - 1e-9) ?? STD_M.at(-1), mode: mH >= mF ? '피팅' : '굽힘' };
      });
      put('3-6', { val: req.map((q, i) => q ? `${i + 1}단 m ${q.m} / 필요 ${f(q.mr, 3)} (${q.mode}) → 규격 ${q.std}` : '').join(' · '), ok: req.every(q => !q || q.m >= q.mr - 1e-6), req });
    }
    // 3-7 치폭 b ≥ 10·m 규칙 (T29, 전문가 수동 설계 경고)
    {
      const bChecks = S.map((s, i) => {
        const minB = 10 * s.st.m;
        const ok = s.st.b >= minB - 1e-6;
        return { i, b: s.st.b, minB, ok, txt: `${i + 1}단 b ${f(s.st.b, 1)} mm${ok ? '' : ` < 10m(${f(minB, 1)} mm)`}` };
      });
      put('3-7', { val: bChecks.map(c => c.txt).join(' · ') + ' (기준 b ≥ 10m)', ok: bChecks.every(c => c.ok) });
    }
    // 6-6 캐리어 두께 규칙: 양단 b+10·m / 편단 10·m (T29, 전문가 수동 설계 경고)
    {
      const cChecks = S.map((s, i) => {
        const car = s.carrier, dbl = s.st.pin?.type !== 'single';
        const w = car?.width, minW = dbl ? s.st.b + 10 * s.st.m : 10 * s.st.m;
        const ok = Number.isFinite(w) ? w >= minW - 1e-6 : true;
        return { ok, txt: `${i + 1}단 ${dbl ? '양단' : '편단'} ${f(w, 1)} / 권장 ${f(minW, 1)} mm` };
      });
      put('6-6', { val: cChecks.map(c => c.txt).join(' · '), ok: cChecks.every(c => c.ok) });
    }

    // 7-2 / 9-4 니들
    {
      const res = S.map((s, i) => needleCalc(s, D.needle[i], R));
      put('7-2', { kind: D.needle.some(n => n.use) ? 'calc' : 'in', val: res.map((r, i) => r ? `${i + 1}단 Dw ${r.Dw}×${f(r.Lw, 1)} · Z ${r.Z} → C ${f(r.C, 0)} N · C0 ${f(r.C0, 0)} N${D.needle[i].apply ? ' (적용)' : ''}` : `${i + 1}단 기성 베어링`).join(' · '), ok: res.every(r => !r || r.rimOk), res });
      put('9-4', { kind: 'calc', val: res.map((r, i) => r ? `${i + 1}단 궤도 HRC ${Math.min(D.needle[i].HRCpin, D.needle[i].HRCbore)} → C 보정 ×${f(r.fH, 2)}` : `${i + 1}단 ${s0(S[i])}`).join(' · '), ok: res.every(r => !r || r.fH >= .9) });
      function s0(s) { return s.st.pin.material; }
    }

    // 8-7 조립 순서 · 축방향 유격
    {
      const gaps = (R.carrierPin || []).map(c => c.geometry?.gap);
      const ok = gaps.every(g => g == null || (g >= .1 && g <= 1));
      put('8-7', { val: `유성 축방향 유격 ${gaps.map(g => f(g, 2)).join(' / ')} mm · 조립 ${assemblySteps(D, S).length}단계`, ok, html: `<ol class="asm">${assemblySteps(D, S).map(t => `<li>${esc(t)}</li>`).join('')}</ol>` });
    }

    // 10-6 열평형
    if (L) {
      const eta = (R.verdict?.find(v => v.k === '효율 (정격, 추정)')?.value || 95) / 100, rpmOut = D.req.rpm / R.ratio;
      const P = D.req.Trated * 2 * PI * rpmOut / 60 * (1 / eta - 1) * D.thermal.duty;
      const Dm = 2 * L.housR / 1000, Lm = (L.zFlange[1] - L.zIn) / 1000, A = PI * Dm * Lm + 2 * PI * Dm * Dm / 4;
      const dT = P / (D.thermal.h * A), T = D.thermal.Tamb + dT;
      put('10-6', { kind: 'calc', val: `손실 ${f(P, 2)} W · 표면 ${f(A * 1e4, 0)} cm² → 온도 ${f(T, 1)} °C (윤활 가정 ${D.lube.temp} °C)`, ok: T <= D.lube.temp + 5, T, P });
    }

    // 11-2 ~ 11-5 검증
    {
      const ks = (R.stiffness?.stages || []).map((s, i) => { const fe = D.verify.feaKcar?.[i]; return fe ? { i, r: fe / (s.Kcar / 1000) } : null; }).filter(Boolean);
      put('11-2', ks.length ? { kind: 'calc', val: ks.map(q => `${q.i + 1}단 FEA/모델 ${f(q.r, 2)}`).join(' · '), ok: ks.every(q => q.r > .7 && q.r < 1.3) } : { kind: 'in', val: 'FEA 결과 미입력', ok: null });
      const sF = Math.max(...rows(R).map(r => r.F));
      put('11-3', D.verify.feaSigmaF ? { kind: 'calc', val: `FEA ${D.verify.feaSigmaF} / ISO ${f(sF, 0)} MPa · 비 ${f(D.verify.feaSigmaF / sF, 2)}`, ok: D.verify.feaSigmaF / sF < 1.3 } : { kind: 'in', val: `ISO 최대 σF ${f(sF, 0)} MPa · FEA 미입력`, ok: null });
      const tt = D.verify.testT, cap = R.reducerCap, mc = X.MC?.capacity?.p50;
      put('11-4', tt ? { kind: 'calc', val: `시험 ${tt} N·m · ${D.loads?.basis === 'ideal' ? '이론' : 'ISO'} ${f(cap, 2)} (×${f(tt / cap, 1)})${mc ? ` · 시편 예측 P50 ${f(mc, 1)} (×${f(tt / mc, 2)})` : ''}`, ok: mc ? Math.abs(tt / mc - 1) < .3 : null } : { kind: 'in', val: '시험값 미입력', ok: null });
      if (tt) {
        const g = R.govRated?.row?.f, kNeed = cap / tt;  // 피팅: 정격 ∝ 1/(Kγ·KHβ)
        put('11-5', { kind: 'calc', val: g ? `Kγ·KHβ = ${f(g.Kg * g.KHb, 2)} → 시험과 맞으려면 ${f(g.Kg * g.KHb * kNeed, 2)} (×${f(kNeed, 2)})` : `보정 배수 ×${f(kNeed, 2)}`, ok: null,
          html: g ? `<p class="note">정격토크는 피팅 지배일 때 대략 1/(Kγ·KHβ)에 비례합니다. 현재 Kγ ${f(g.Kg, 2)} · KHβ ${f(g.KHb, 2)}. 시험값과 맞추려면 두 계수의 곱이 ${f(g.Kg * g.KHb * kNeed, 2)}가 되어야 하며, Kγ ≥ 1 · KHβ ≥ 1 이므로 ${g.Kg * g.KHb * kNeed < 1 ? '<b class="bad">계수만으로는 설명되지 않습니다 — 재료 한도(σHlim)·하중 정의(정격 vs 피크)·수명 조건을 먼저 확인하세요.</b>' : '지지 강성(2-7)·핀 처짐(6-5) 가정을 그 방향으로 재검토하세요.'}</p>` : '' });
      } else put('11-5', { kind: 'in', val: '시험값 입력 시 역산', ok: null });
    }

    // 12-x 출력물
    put('12-2', { kind: 'calc', val: '솔리드웍스 전역변수 · CadQuery 스크립트 복사' });
    put('12-4', { kind: 'calc', val: '데이터시트 표 (출력물 화면)' });
    put('12-5', { kind: 'calc', val: `구조 선택 ${Object.keys(D.struct).length}개 · 가정 ${R.register?.length || 0}개 · 형상 덮어쓰기 ${Object.values(D.geom || {}).reduce((s, o) => s + Object.values(o || {}).filter(v => v != null && v !== '').length, 0)}개` });
    const RV = { draft: '검토 전', review: '검토 중', approved: '승인', rejected: '반려' };
    put('12-6', { kind: 'in', val: `${RV[D.review.status] || D.review.status}${D.review.by ? ' · ' + D.review.by : ''}${D.review.date ? ' · ' + D.review.date : ''}`, ok: D.review.status === 'approved' ? true : D.review.status === 'rejected' ? false : null });
    put('gate-12', { ok: D.review.status === 'approved' ? true : null, val: '' });

    // D1 ~ D4 가공성
    const PN = { hob: '호빙', shape: '셰이핑', skive: '스카이빙', broach: '브로칭', wire: '와이어컷', mill: '선삭+밀링', plate: '판 조립', sinter: '소결·MIM', turn: '선삭', cast: '주조+가공', buy: '구매품', grind: '연삭' };
    put('D1', { kind: 'in', val: Object.entries(D.dfm.proc).map(([k, v]) => `${{ sun: '썬', planet: '유성', ring: '링', carrier: '캐리어', pin: '핀' }[k]} ${PN[v] || v}`).join(' · ') });
    {
      const iss = [];
      S.forEach((s, i) => { if (!STD_M.includes(s.st.m)) iss.push(`${i + 1}단 모듈 ${s.st.m} 비규격 → 특수 공구`); });
      if (S.some(s => s.st.beta > 0) && ['shape', 'broach'].includes(D.dfm.proc.ring)) iss.push(`헬리컬 링(β ${S[0].st.beta}°) ${PN[D.dfm.proc.ring]} → 나선 가이드·특수 공구 필요`);
      if (S.some(s => s.st.beta > 0) && D.dfm.proc.ring === 'wire') iss.push('와이어컷은 헬리컬 링 불가');
      if (D.struct.s1motor === 'integral') iss.push('S1 축 일체 → 호브 도피 거리 확보 필요');
      put('D2', { kind: 'calc', val: iss.length ? iss.join(' · ') : '표준 공구로 가공 가능', ok: !iss.some(t => /불가|비규격/.test(t)) ? (iss.length ? null : true) : false });
    }
    // ideal basis: the rating has no errors (Kγ = 1); tolerances show up only in the specimen simulation (11-1)
    if (D.loads?.basis === 'ideal') put('D3', { kind: 'calc', val: X.MC?.Kg ? `유성 위치 ±${D.loads.posError} µm · 정밀도 ${D.stages.map(s => s.grade).join('/')}급 → 시편 Kγ 중앙 ${f(X.MC.Kg.p50, 2)} / P90 ${f(X.MC.Kg.p90, 2)} · KHβ P90 ${f(X.MC.KHb.p90, 2)}` : '시편 시뮬레이션(11-1) 실행 전', ok: X.MC?.Kg ? X.MC.Kg.p90 <= 1.3 : null });
    else put('D3', { kind: 'calc', val: `유성 위치오차 ±${D.loads.posError} µm → Kγ ${(R.rated?.stages || []).map(s => f(s.Kg, 2)).join(' / ')} · 정밀도 ${D.stages.map(s => s.grade).join('/')}급`, ok: (R.rated?.stages || []).every(s => s.Kg <= 1.3) });
    if (L) {
      const th = [];
      S.forEach((s, i) => {
        const sb = L.S[i].sunBore, pb = L.S[i].planetBore, m = s.st.m, h = 2.25 * m;
        const dfS = s.geo.parts[0].df, dfP = s.geo.parts[1].df;
        if (sb > 0) th.push([`S${i + 1} 림`, (dfS - sb) / 2, 1.2 * h]);
        if (pb > 0) th.push([`P${i + 1} 림`, (dfP - pb) / 2, 1.2 * h]);
      });
      const m0 = S[0].st.m;
      th.push(['링 림', (L.ringOD - S[0].geo.parts[2].df) / 2, 3.5 * m0]);
      (R.carrierPin || []).forEach((c, i) => { if (c.geometry?.wall) th.push([`C${i + 1} 판 (자동)`, c.geometry.wall, 1]); if (c.geometry?.pocket) th.push([`C${i + 1} 포켓 폭`, c.geometry.pocket, 2]); });
      const bad = th.filter(([, v, mn]) => v < mn - 1e-3);
      put('D4', { kind: 'calc', val: bad.length ? '부족: ' + bad.map(([n, v, mn]) => `${n} ${f(v, 2)} < ${f(mn, 2)} mm`).join(' · ') : `최소 두께 통과 (${th.length}곳)`, ok: !bad.length, th });
    }
    return out;
  }

  // full-complement needle bearing on the pin (ISO 281 roller formula; hardness factor assumed)
  function needleCalc(s, N, R) {
    if (!N?.use) return null;
    // 기성품 케이지 니들 (N.cage = needle-cages.js의 한 행): 정격은 카탈로그 값 그대로, 유성 구멍 = Ew
    if (N.cage && N.cage.Fw === s.st.pin.d) { const c = N.cage, m = s.st.m, dfP = m * s.st.p / Math.cos(s.st.beta * PI / 180) - 2.5 * m, rim = (dfP - c.Ew) / 2;
      return { cage: true, Dw: (c.Ew - c.Fw) / 2, Lw: c.Bc, Z: '케이지', Zmax: '—', C: c.C, C0: c.C0, fH: 1, bore: c.Ew, rim, rimOk: rim >= 1.2 * 2.25 * m, rpm: c.rpm }; }
    const pinD = s.st.pin.d, Dw = N.Dw, Lw = N.Lw || Math.max(1, s.st.b),   // 사용자 규칙 2026-12-01: 니들 길이 = 그 단의 기어 두께
      Dpw = pinD + Dw;
    const Zmax = Math.floor(PI * Dpw / Dw - .5), Z = Math.min(N.Z || Zmax, Zmax);   // full complement: total circumferential clearance ≥ 0.5·Dw
    const gamma = Dw / Dpw, fc = lerp(FC, gamma), bm = 1.1;
    const HRC = Math.min(N.HRCpin, N.HRCbore), fH = Math.min(1, Math.pow(HRC / 58, 3.6)), f0H = Math.min(1, Math.pow(HRC / 58, 2));
    const C = bm * fc * Math.pow(Lw, 7 / 9) * Math.pow(Z, 3 / 4) * Math.pow(Dw, 29 / 27) * fH;
    const C0 = 44 * (1 - gamma) * Z * Lw * Dw * f0H;
    const bore = pinD + 2 * Dw, m = s.st.m, dfP = m * s.st.p / Math.cos(s.st.beta * PI / 180) - 2.5 * m, rim = (dfP - bore) / 2;
    return { Dw, Lw, Z, Zmax, C, C0, fH, bore, rim, rimOk: rim >= 1.2 * 2.25 * m };
  }
  // Planet bearing source per stage: 'manual' (직접 입력 — catalogue values the designer typed) or 'needle' (풀니들 계산).
  // bearing.manual keeps the typed name/C/C0/planet bore while the calculation is applied; bearing.calc keeps the last
  // calculated set. Turning the calculation off restores the typed values. Files saved before this split may have lost
  // the typed values (bearing.manualLost) — the app says so instead of guessing.
  function applyNeedles(D) {
    if (!D.needle) return;
    D.stages.forEach((s, i) => {
      const N = D.needle[i], br = s.bearing || (s.bearing = {}), on = !!(N?.use && N.apply);
      if (on) {
        const r = needleCalc({ st: s }, N); if (!r) return;
        if (br.src !== 'needle') { br.manual = { name: br.name ?? null, C: br.C ?? null, C0: br.C0 ?? null, planetBore: s.planetBore ?? null }; delete br.manualLost; }
        br.calc = { name: r.cage ? `케이지 니들 ${N.cage.Fw}×${N.cage.Ew}×${N.cage.Bc} (기성품)` : `풀니들 Ø${r.Dw}×${f(r.Lw, 1)} × ${r.Z} (계산)`, C: Math.round(r.C), C0: Math.round(r.C0), planetBore: +r.bore.toFixed(3) };
        Object.assign(br, { name: br.calc.name, C: br.calc.C, C0: br.calc.C0, src: 'needle' }); s.planetBore = br.calc.planetBore;
      } else if (br.src === 'needle') {
        if (br.manual && !br.manualMissing) { Object.assign(br, { name: br.manual.name, C: br.manual.C, C0: br.manual.C0 }); s.planetBore = br.manual.planetBore; }
        else br.manualLost = true;
        delete br.manualMissing; br.src = 'manual';
      } else if (!br.src) br.src = 'manual';
    });
  }
  // pgd/1 files saved before the source split: decide what the stored bearing values are and report it.
  function migrateNeedles(d) {
    const notes = [];
    (d.stages || []).forEach((s, i) => {
      const br = s.bearing; if (!br || br.src) return;
      const N = d.needle?.[i], calcName = /\(계산\)/.test(br.name || '');
      if (N?.use && N.apply && calcName) { br.src = 'needle'; br.manualMissing = true; notes.push(`${i + 1}단 유성 베어링: 파일에 풀니들 계산값(C ${br.C} N)만 있고 적용 전 직접 입력값이 없습니다 — 적용을 해제하면 카탈로그 값을 다시 입력해야 합니다.`); }
      else if (calcName) { br.src = 'manual'; br.manualLost = true; notes.push(`${i + 1}단 유성 베어링: 풀니들 적용이 꺼져 있지만 저장된 C ${br.C} N은 계산값입니다 — 원래 직접 입력값은 파일에 없어 복원하지 못했습니다.`); }
      else br.src = 'manual';
    });
    return notes;
  }

  function assemblySteps(D, S) {
    const two = S.length > 1, st = D.struct, J = JNAME;
    const a = [];
    if (two) a.push(`C2에 유성핀·유성 베어링·P2 조립 후 출력 베어링 내륜을 C2 보스에 장착`); else a.push('출력 베어링 내륜을 C 보스에 장착');
    if (two) a.push(`C1–S2 ${J[st.c1s2]} 결합` + (st.c1s2 === 'integral' ? ' (일체 부품)' : ''));
    a.push(`C1에 유성핀·유성 베어링·P1 조립${two ? ' 후 S2가 P2 사이에 물리도록 삽입' : ''}`);
    if (st.c1Support === 'nested') a.push('S2 저널에 6703(입력측, S1 보어 안)·6705(출력측, C2 보어 안) 베어링 장착'); else if (st.c1Support !== 'none') a.push('C1 지지 베어링 장착');
    a.push(`S1을 P1 사이에 삽입 · S1–모터축 ${J[st.s1motor]}`);
    a.push('축방향 유격 확인 (유성·캐리어) · 회전 토크·백래시 측정');
    return a;
  }

  function loadPathHTML(D, S, floating) {
    const two = S.length > 1, st = D.struct, OB = { inside: '2단 기어 폭 안', outside: '2단 출력측 바깥', flange: '출력단 끝' };
    const row = (t, path, sep = '<i>→</i>') => `<div class="lp"><b>${t}</b><span>${path.map(esc).join(sep)}</span></div>`;
    return `<div class="lpath">
      ${row('토크', ['모터', `S1 (${JNAME[st.s1motor]})`, 'P1', 'C1', ...(two ? [`S2 (${JNAME[st.c1s2]})`, 'P2', 'C2'] : [])])}
      ${row('반력 토크', ['P1·P2', 'R1-2', '고정'])}
      ${row('반경 지지', [`S1: 모터 베어링`, two ? `C1·S2: ${st.c1Support === 'none' ? '지지 없음 (유성 위)' : st.c1Support === 'out' ? '출력측 베어링' : st.c1Support === 'nested' ? 'S1 보어·C2 보어 안 베어링' : '양측 베어링'}` : '', `C2: 출력 베어링 (${OB[st.obPos]})`].filter(Boolean), '<i>·</i>')}
      ${row('외부 모멘트', [`출력 베어링 (${OB[st.obPos]})`])}<div class="lp"><b></b><span class="x">출력 베어링 기울기 → C2 기울기 → 2단 KHβ</span></div>
      ${floating ? '<p class="bad" style="margin:6px 0 0">C1 지지 베어링이 없어 S2의 반경 위치가 유성 맞물림에만 의존합니다 — 사실상 플로팅. 플로팅 불가 조건이면 C1 지지를 추가하세요.</p>' : ''}
    </div>`;
  }

  // ---------------------------------------------------------------- forms (rendered by the app's num/sel/chk helpers)
  const JOPT = [['integral', '일체'], ['spline', '스플라인'], ['key', '키'], ['press', '압입']];
  const FORMS = {
    '1-6': { view: 's1', title: '외경·길이 한계', f: [['num', 'req.Dmax', '외경 한계 Dmax (mm)'], ['num', 'req.Lmax', '길이 한계 (mm)']] },
    '1-8': { view: 's1', title: '강성 목표', f: [['num', 'req.stiffMin', '비틀림 강성 목표 (N·m/arcmin)']] },
    '3-5': { view: 's2', title: '목표 감속비', f: [['num', 'req.ratio', '목표 감속비 i']] },
    '2-5': { view: 's2', title: 'C1–S2 결합', f: [['sel', 'struct.c1s2', '방식', [...JOPT, ['pin', '핀 결합']]], ['num', 'struct.c1s2Dim.d', '결합 지름 (빈칸=S2 보어)'], ['num', 'struct.c1s2Dim.L', '결합 길이 (빈칸=치폭)'], ['num', 'struct.c1s2Dim.p', '압입 면압 MPa (압입 시)']] },
    '2-6': { view: 's2', title: 'S1–모터축 결합', f: [['sel', 'struct.s1motor', '방식', [...JOPT, ['clamp', '클램프'], ['flange', '볼트 플랜지']]], ['num', 'struct.s1Dim.d', '축 지름 (빈칸=S1 보어)'], ['num', 'struct.s1Dim.L', '결합 길이'], ['num', 'struct.s1Dim.p', '면압 MPa (압입·클램프)']] },
    '2-7': { view: 's2', title: 'C1 지지 베어링', f: [['sel', 'struct.c1Support', 'C1 지지', [['none', '없음 (유성 위에 얹힘)'], ['out', '출력측 1개'], ['both', '양측'], ['nested', 'S2 양측 (S1·C2 보어 안 베어링)']]]] },
    '2-8': { view: 's2', title: '출력 베어링 위치', f: [['sel', 'struct.obPos', '위치', [['inside', '2단 기어 폭 안'], ['outside', '2단 출력측 바깥'], ['flange', '출력단 끝']]]] },
    '2-10': { view: 's2', title: '하중 경로도', f: [] },
    '3-6': { view: 's3', title: '모듈 역산 (필요 안전율 기준)', f: [] },
    '7-2': { view: 's9', title: '풀니들 유성 베어링', stage: true, f: [['chk', 'needle.{i}.use', '{s}단 풀니들 사용'], ['num', 'needle.{i}.Dw', '{s}단 니들 Dw'], ['num', 'needle.{i}.Lw', '{s}단 길이 Lw (빈칸=치폭−0.4)'], ['num', 'needle.{i}.Z', '{s}단 개수 Z (빈칸=최대)'], ['num', 'needle.{i}.HRCpin', '{s}단 핀 HRC'], ['num', 'needle.{i}.HRCbore', '{s}단 유성 보어 HRC'], ['chk', 'needle.{i}.apply', '{s}단 계산값을 베어링 계산에 적용 (유성 보어도 갱신)']] },
    '8-7': { view: 'shous', title: '조립 순서 · 축방향 유격', f: [] },
    '10-6': { view: 's10', title: '발열·온도 (열평형)', f: [['num', 'thermal.Tamb', '주변 온도 °C'], ['num', 'thermal.h', '방열 계수 W/m²K'], ['num', 'thermal.duty', '연속 운전 비율 (0~1)']] },
    '11-2': { view: 's11', title: 'FEA 캐리어 강성', f: [['num', 'verify.feaKcar.0', '1단 FEA 강성 (N·m/mrad)'], ['num', 'verify.feaKcar.1', '2단 FEA 강성 (N·m/mrad)']] },
    '11-3': { view: 's11', title: 'FEA 이뿌리 응력', f: [['num', 'verify.feaSigmaF', 'FEA 최대 이뿌리 응력 (MPa, 정격)']] },
    '11-4': { view: 's11', title: '시험값 비교', f: [['num', 'verify.testT', '시험 정격 토크 (N·m)']] },
    '11-5': { view: 's11', title: '가정 역산', f: [] },
    '12-2': { view: 'out', title: 'CAD 내보내기', f: [] },
    '12-4': { view: 'out', title: '성능 데이터시트', f: [] },
    '12-5': { view: 'out', title: '설계 근거 기록', f: [] },
    '12-6': { view: 'out', title: '검토·승인', f: [['sel', 'review.status', '상태', [['draft', '검토 전'], ['review', '검토 중'], ['approved', '승인'], ['rejected', '반려']]], ['str', 'review.by', '검토자'], ['str', 'review.date', '날짜'], ['str', 'review.note', '메모']] },
    'D1': { view: 'out', title: '가공 방식', f: [['sel', 'dfm.proc.sun', '썬', [['hob', '호빙'], ['shape', '셰이핑']]], ['sel', 'dfm.proc.planet', '유성', [['hob', '호빙 (스택)'], ['shape', '셰이핑']]], ['sel', 'dfm.proc.ring', '링', [['shape', '셰이핑'], ['skive', '파워 스카이빙'], ['broach', '브로칭'], ['wire', '와이어컷']]], ['sel', 'dfm.proc.carrier', '캐리어', [['mill', '일체 선삭+밀링'], ['plate', '판 조립'], ['sinter', '소결·MIM']]], ['sel', 'dfm.proc.pin', '핀', [['buy', '구매품'], ['grind', '자체 연삭']]]] },
    'D2': { view: 'out', title: '공구·공정 제약', f: [] },
    'D4': { view: 'out', title: '가공 가능 검사 (최소 두께)', f: [] },
  };

  // ------------------------------------------------------------ 유성핀 · 니들 자동 선정 (사용자 규칙 2026-12-03)
  // ① 유성핀: 1 mm 단위, 굽힘 강도(엔진 핀 굽힘 안전율 ≥ 1, 듀티 · 피크 · 비상 중 최저)를 만족하는 가장 작은 지름
  // ② 니들: 지름 0.5 mm 단위 2 ~ 4 mm 자동 — 림이 허용하는 지름 중 유성 베어링 수명 ≥ 목표 · 정적 s0 ≥ 요구를 만족하는 가장 작은 것
  //    (없으면 림이 허용하는 가장 큰 지름 + '수명 미달' 표시)
  // ③ 유성 구멍 = 핀 + 2 · 니들 지름, 림 두께(유성 이뿌리원 − 구멍)/2 ≥ 1.2 × 2.25 m 우선 (넘으면 '림 부족' 표시)
  // 기하 하한 4규칙 (사용자 2026-12-03 제원 검토): ① 핀 ≥ Ø4 (연삭 · 압입 · 강성) ② 핀 ≥ 2 × 니들 지름 (롤러 수 확보)
  // ③ 니들 길이(= 치폭) ≥ 2 × 니들 지름 (스큐 방지) ④ 출력 캐리어 판 ≥ 3.5 mm (보스 연결 웹 강성). 니들 후보에 Ø1.5 추가 (사용자 허용)
  const NEEDLE_DW = [1.5, 2, 2.5, 3, 3.5, 4], PIN_MAX = 20, PIN_MIN = 4, PIN_PER_DW = 2, LW_PER_DW = 2, OUT_PLATE_MIN = 3.5, fin = Number.isFinite;
  const GEO_RULES = { PIN_MIN, PIN_PER_DW, LW_PER_DW, OUT_PLATE_MIN, NEEDLE_DW };
  // 기하 하한 위반 목록 (밸런스 · 교차범위에서 성립 불가로 처리). R = analyze/prepare 결과(ctx 필요)
  function geomRuleFails(D, ctx) {
    const bad = [], n = D.config?.stages || D.stages.length;
    for (let i = 0; i < n; i++) {
      const st = D.stages[i], N = D.needle?.[i]; if (!st?.pin) continue;
      const d = +st.pin.d, b = +st.b;
      if (d < PIN_MIN - 1e-9) bad.push(`${i + 1}단 핀 Ø${d} < Ø${PIN_MIN}`);
      if (N?.use) { const w = +N.Dw, Lw = +(N.Lw || b);
        if (d < PIN_PER_DW * w - 1e-9) bad.push(`${i + 1}단 핀 Ø${d} < 2 × 니들 Ø${w}`);
        if (Lw < LW_PER_DW * w - 1e-9) bad.push(`${i + 1}단 니들 길이 ${Lw} < 2 × 니들 Ø${w}`);
        const g = ctx?.stages?.[i]?.geo; if (g) { const dfP = g.parts[1].df, rimMin = 1.2 * 2.25 * st.m; if ((dfP - d - 2 * w) / 2 < rimMin - 1e-6) bad.push(`${i + 1}단 유성 림 ${((dfP - d - 2 * w) / 2).toFixed(2)} < ${rimMin.toFixed(2)}`); } }
      { const wall = ctx?.stages?.[i]?.carrier?.wall, dbl = (st.pin.type || 'double') !== 'single', wMin = dbl ? 5 * st.m - 0.1 : 10 * st.m;   // 캐리어 두께 = 치폭 + 10·m (양단) / 10·m (편단)
        if (fin(wall) && wall < wMin - 1e-6) bad.push(`${i + 1}단 캐리어 ${dbl ? '벽' : '판'} ${wall.toFixed(2)} < ${wMin.toFixed(2)} (${dbl ? '5·m − 0.1' : '10·m'})`); }
    }
    return bad;
  }
  // opt.uMax: 핀 · 니들 이용률 상한 (기본 1). 밸런스 엔진은 기어 우선 순서 max(0.7, 기어 이용률 × 0.92)를 넘김 → 핀 S ≥ 1/u, 니들 수명 ≥ 목표 × u^(−1/0.3), s0 ≥ 요구 / u
  // 니들 피로수명은 ≤ 1.00 (기어 우선 계수 분리, 2026-12-03 지시) · 정적 s0와 핀은 기어 우선 상한 적용
  function sizePinNeedle(D, opt = {}) {
    const E = globalThis.PGD, u = opt.uMax > 0 ? Math.min(1, opt.uMax) : 1, life = D.req?.lifeH || 20000, s0req = (D.req?.s0 || 1) / u, Sreq = 1 / u, out = [], n = D.config?.stages || D.stages.length;
    ensure(D);
    for (let i = 0; i < n; i++) {
      const st = D.stages[i], N = D.needle?.[i]; if (!st || !N || !N.use || !st.pin) continue;
      const reset = () => { N.Z = null; N.Lw = null; N.cage = null; if (st.bearing) delete st.bearing.calc; };
      const setPin = d => { st.pin.d = d; reset(); }, setDw = w => { N.Dw = w; reset(); };
      const ctx0 = E.prepare(D); if (ctx0.errors?.length) { out.push({ stage: i + 1, error: ctx0.errors[0] }); continue; }
      const m = st.m, dfP = ctx0.stages[i].geo.parts[1].df, rimMin = 1.2 * 2.25 * m, maxBore = dfP - 2 * rimMin;
      const bendS = () => { applyNeedles(D); const ctx = E.prepare(D); if (ctx.errors?.length) return NaN; const cp = E.carrierPin(ctx, D)[i]; return cp ? cp.Sbend : NaN; };
      const wMin = NEEDLE_DW[0]; setDw(wMin);                // 핀을 고르는 동안은 가장 얇은 니들 (림 여유 최대)
      let d = Math.max(PIN_MIN, Math.round(st.pin.d || PIN_MIN)); setPin(d);
      let S = bendS();
      if (opt.keepPin) { /* 저장된 검증 설계 다시 만들기: 핀은 그대로, 니들만 같은 규칙으로 */ }
      else if (fin(S) && S > 0) { const dn = Math.max(PIN_MIN, Math.ceil(d * Math.pow(Sreq / S, 1 / 3) - 1e-9)); if (dn !== d) { d = dn; setPin(d); S = bendS(); } }   // σ ∝ 1/d³ 첫 추정
      while (!opt.keepPin && fin(S) && S < Sreq && d < PIN_MAX) { d++; setPin(d); S = bendS(); }
      while (!opt.keepPin && d > PIN_MIN) { setPin(d - 1); const S2 = bendS(); if (fin(S2) && S2 >= Sreq) { d--; S = S2; } else { setPin(d); break; } }
      // 처짐 기준 (사용자 2026-12-03, 엔진 계산): 핀 처짐 · 기울기 → 치폭 방향 하중 쏠림. 핀 1 mm 증가가 그 단 기어 허용 토크를 2 % 이상 올리면 처짐이 지배 → 키움 (2 % = 가정값)
      const gearCap = () => { applyNeedles(D); let R; try { R = E.analyze(D); } catch (e) { return NaN; } if (R.errors?.length) return NaN;
        const rows = (R.rated?.rows || []).filter(r => r.stage === i + 1), SHr = D.req?.SH || 1, SFr = D.req?.SF || 1.4;
        return rows.length ? Math.min(...rows.map(r => Math.min((r.SH / SHr) ** 2, r.SF / SFr))) : NaN; };
      let cap = opt.keepPin ? NaN : gearCap(), stiffSteps = 0;
      while (fin(cap) && d + 1 + 2 * wMin <= maxBore + 1e-9 && d < PIN_MAX) { setPin(d + 1); const c2 = gearCap(); if (fin(c2) && c2 >= cap * 1.02) { d++; cap = c2; stiffSteps++; S = bendS(); } else { setPin(d); break; } }
      // 니들: 림 · 핀 ≥ 2Dw · 길이 ≥ 2Dw를 만족하는 지름 중 수명 · s0 통과하는 가장 작은 것. 없으면 핀을 1 mm씩 키워 다시 (핀 ≥ 2Dw 때문에 큰 니들은 큰 핀이 필요)
      const Lw0 = +(N.Lw || st.b), fitsOf = dd => NEEDLE_DW.filter(w => dd + 2 * w <= maxBore + 1e-9 && dd >= PIN_PER_DW * w - 1e-9 && Lw0 >= LW_PER_DW * w - 1e-9);
      let pick = null, tried = [], fits = fitsOf(d);
      for (let dd = d; pick == null && dd + 2 * wMin <= maxBore + 1e-9 && dd <= PIN_MAX; dd++) {
        const fl = fitsOf(dd); if (!fl.length) continue; if (dd !== d) setPin(dd);
        for (const w of fl) { setDw(w); applyNeedles(D); let R; try { R = E.analyze(D); } catch (e) { continue; } if (R.errors?.length) continue;
          const b = (R.bearings || []).find(x => x.stage === i + 1); if (!b) continue; const s0 = b.governing?.s0 ?? Infinity; tried.push({ pin: dd, Dw: w, L10h: b.L10h, s0 });
          if (b.L10h >= life && s0 >= s0req) { pick = w; d = dd; fits = fl; break; } }
        if (pick == null && dd - d >= 3) break;                          // 핀 3 mm 이상 키워도 안 되면 중단
      }
      if (pick == null) { setPin(d); setDw(fits.length ? fits[fits.length - 1] : wMin); } else { setPin(d); setDw(pick); }
      S = bendS();
      // 기성품 케이지 니들 (사용자 2026-12-03): 풀니들이 용량은 더 크지만, 기성품이 조립 가능하고(핀 = 내접원, 유성 구멍 = 외접원이 림 안, 폭 ≤ 치폭)
      // 수명 · 정적 안전율을 만족하면 기성품을 쓴다 — 풀니들 용량이 허용 토크보다 넉넉한 경우. 폭은 치폭에 가장 가까운 것, 그중 구멍이 가장 작은 것
      let cage = null; const cageTried = [];
      if (pick != null && opt.cage !== false) {
        const all = (globalThis.PGDNeedleCages || (typeof require === 'function' ? (() => { try { return require('./needle-cages.js'); } catch (e) { return []; } })() : []));
        const cand = all.filter(c => c.Fw === d && c.Ew <= maxBore + 1e-9 && c.Bc <= st.b + 1e-9 && c.Bc >= 0.75 * st.b && (c.Ew - c.Fw) / 2 * PIN_PER_DW <= d + 1e-9 && c.Bc >= LW_PER_DW * (c.Ew - c.Fw) / 2 - 1e-9)
          .sort((a, b) => b.Bc - a.Bc || a.Ew - b.Ew);
        const fullState = { Dw: N.Dw };
        for (const c of cand.slice(0, 4)) { N.cage = c; N.Dw = (c.Ew - c.Fw) / 2; N.Z = null; N.Lw = c.Bc; if (st.bearing) delete st.bearing.calc; applyNeedles(D);
          let R; try { R = E.analyze(D); } catch (e) { continue; } if (R.errors?.length) continue;
          const bb = (R.bearings || []).find(x => x.stage === i + 1); if (!bb) continue; const s0 = bb.governing?.s0 ?? Infinity; cageTried.push({ size: `${c.Fw}×${c.Ew}×${c.Bc}`, L10h: bb.L10h, s0 });
          if (bb.L10h >= life && s0 >= s0req) { cage = c; break; } }
        if (!cage) { setDw(fullState.Dw); applyNeedles(D); }
      }
      applyNeedles(D);
      const bore = d + 2 * N.Dw;
      out.push({ stage: i + 1, pin: d, Sbend: S, pinOk: fin(S) && S >= Sreq, uMax: u, stiffSteps, Dw: N.Dw, bore, maxBore: +maxBore.toFixed(3), rim: +((dfP - bore) / 2).toFixed(3), rimMin: +rimMin.toFixed(3),
        rimOk: bore <= maxBore + 1e-9, needleOk: pick != null, tried, cage: cage ? `${cage.Fw}×${cage.Ew}×${cage.Bc}` : null, cageTried });
    }
    D.sizing = { rule: 'pin1mm-bend(min4) · needle0.5-1.5to4-life · pin≥2Dw · Lw≥2Dw · rim-first (2026-12-03)', stages: out };
    return out;
  }

  globalThis.PGDChecks = { ensure, compute, outBearingFit, OB_FIT_STD, ringReaction, applyNeedles, sizePinNeedle, geomRuleFails, GEO_RULES, migrateNeedles, FORMS, needleCalc, assemblySteps };
})();
