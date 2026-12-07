/* Nominal carrier and planet-pin geometry. Millimetres, radians, stage-local +Z toward output. */
(function (root) {
  'use strict';
  const EPS = 1e-8;
  const positive = n => Number.isFinite(n) && n > 0;
  const overlap = ([a, b], [c, d]) => Math.max(0, Math.min(b, d) - Math.max(a, c));
  const midpoint = ([a, b]) => (a + b) / 2;
  const interval = (a, b) => a <= b ? [a, b] : [b, a];
  const area = points => Math.abs(points.reduce((sum, point, i) => {
    const next = points[(i + 1) % points.length];
    return sum + point.x * next.y - point.y * next.x;
  }, 0)) / 2;

  // The gap between neighbouring outward straight slots is bounded in polar
  // coordinates by the central bore, outside circle and two slot edges.
  function webSections(inner, outer, width, count) {
    const half = width / 2, pitch = 2 * Math.PI / count;
    const start = Math.asin(half / outer), end = pitch - start;
    if (!Number.isFinite(start) || end <= start + EPS) return [];
    const corner = inner > half ? Math.asin(half / inner) : Infinity;
    const values = Array.from({ length: 33 }, (_, i) => start + (end - start) * i / 32);
    for (const t of [corner, pitch / 2, pitch - corner]) if (t > start && t < end) values.push(t);
    values.sort((a, b) => a - b);
    return Array.from({ length: count }, (_, i) => {
      const vec = (r, t) => ({ x: r * Math.cos(t + i * pitch), y: r * Math.sin(t + i * pitch) });
      const inside = values.slice(1, -1).reverse().map(t => vec(Math.max(inner, half / Math.sin(Math.min(t, pitch - t))), t));
      return [...values.map(t => vec(outer, t)), ...inside];
    });
  }

  // Sector-finished pockets (one-piece double carrier): each planet pocket is a sector whose radial edges are tangent
  // to the pocket circle (Ø = pocket) on the pin PCD, so the web left between neighbouring pockets is an annular sector.
  function sectorSections(inner, outer, width, count, orbit) {
    const pitch = 2 * Math.PI / count, phi = width / 2 < orbit ? Math.asin(width / 2 / orbit) : Infinity, half = pitch / 2 - phi;
    if (!(half > EPS)) return [];
    return Array.from({ length: count }, (_, i) => {
      const c = pitch / 2 + i * pitch, arc = (r, a, b) => Array.from({ length: 25 }, (_, k) => { const t = a + (b - a) * k / 24; return { x: r * Math.cos(t), y: r * Math.sin(t) }; });
      return [...arc(outer, c - half, c + half), ...arc(inner, c + half, c - half)];
    });
  }
  // Section properties of one web, in the web's own frame (x radial through its middle, y tangential).
  // I = ∫y² dA governs bending under the tangential web force; ymax is the extreme fibre.
  function webProps(points, centre) {
    const q = points.map(p => ({ x: p.x * Math.cos(-centre) - p.y * Math.sin(-centre), y: p.x * Math.sin(-centre) + p.y * Math.cos(-centre) }));
    let A = 0, I = 0;
    q.forEach((p, i) => { const n = q[(i + 1) % q.length], cr = p.x * n.y - n.x * p.y; A += cr / 2; I += cr * (p.y * p.y + p.y * n.y + n.y * n.y) / 12; });
    return { A: Math.abs(A), I: Math.abs(I), ymax: Math.max(...q.map(p => Math.abs(p.y))), rmin: Math.min(...q.map(p => Math.hypot(p.x, p.y))), rmax: Math.max(...q.map(p => Math.hypot(p.x, p.y))) };
  }

  function holeBands(hole, z) {
    const cylinder = hole.cylinder, lo = Math.max(z[0], cylinder[0]), hi = Math.min(z[1], cylinder[1]);
    const out = hi > lo + EPS ? [{ z: [lo, hi], r0: hole.radius, r1: hole.radius }] : [];
    if (hole.tip === hole.end) return out;
    const taper = interval(hole.end, hole.tip), a = Math.max(z[0], taper[0]), b = Math.min(z[1], taper[1]);
    const radius = at => hole.radius * Math.max(0, 1 - Math.abs(at - hole.end) / Math.abs(hole.tip - hole.end));
    if (b > a + EPS) out.push({ z: [a, b], r0: radius(a), r1: radius(b) });
    return out;
  }

  function resolve(stage, geo, i, legacyOD) {
    const pin = stage.pin || {}, carrier = stage.carrier || {}, gear = geo.parts[1];
    const errors = [], warnings = [], double = pin.type !== 'single', direction = double && i === 0 ? -1 : 1;  // single support: the plate sits on the output side
    const b = gear.width, orbit = geo.meshes[0].center, count = stage.n;
    const diameter = pin.d;
    // 사용자 규칙 2026-12-01: 양단 = 유성 배치 공간 높이 b + 0.2, 편단 = 유성–캐리어 간격 0.2 (직접 지정값이 있으면 그 값)
    const gap = double ? (carrier.groove ?? b + .2) - b : carrier.axialClearance ?? .2;
    // Carrier thickness (axial, plates + planet seat, boss excluded) is the input. Double support: the plates are
    // symmetric about the centre of the planet seat, each (thickness − seat width) / 2. Single: thickness = the one plate.
    // T29 default (when neither carrier.width nor legacy pin.wall is set): double = b + 10·m, single = 10·m.
    const seat = double ? b + gap : 0;
    // 기본 두께 = 치폭 + 10·m (양단) / 10·m (편단) — 사용자 규칙(T29) · 도면 확인(QDD: 16 = 10 + 6, 18 = 12 + 6) · 사용자 답변 2026-12-03
    // 이유: 슬롯(치폭 + 0.2)을 빼면 양쪽 벽이 각 5·m − 0.1 → 벽이 모듈(= 하중 크기)에 비례, 선반 정삭 뒤 엔드밀 포켓 가공에서 벽이 떨리지 않는 두께
    const minRuleWidth = positive(stage.m) ? (double ? b + 10 * stage.m : 10 * stage.m) : null;
    const defaultWidth = positive(pin.wall) ? seat + (double ? 2 : 1) * pin.wall : (minRuleWidth ?? (seat + (double ? 2 : 1) * 4));
    const width = positive(carrier.width) ? carrier.width : defaultWidth;
    let wall = double ? (width - seat) / 2 : width, wallShort = false;
    // 사용자 규칙 2026-12-03: 캐리어 외경(양단 · 편단)은 유성 구멍(니들 궤도면)을 덮어야 니들이 빠지지 않음 → 최소 = 2 × 궤도 반경 + 유성 구멍 지름
    const needleCover = 2 * orbit + (geo.rims?.[1]?.diameter || 0);
    // 외경 (도면 9N 52.5 = 50 + 2.5, 100N 42.5 = 40 + 2.5, QDD 74 = 70 + 4): 출력 베어링 내륜 어깨 지름(minOuterD)이 주어지면 그 값 — 슬롯부 바깥지름이 곧 베어링 턱
    //   이유: 몸체(베어링 내경)에서 한 단 올라간 턱이 내륜을 받침. 링 이끝원보다 작아야 캐리어 + 유성 조립체를 축 방향으로 링에 밀어 넣을 수 있음. 어깨 지름이 없으면 기존 식
    // 출력 캐리어가 아닌 캐리어(1단): 출력 캐리어와 같은 외경(matchOD, 엔진이 넣어 줌) — 도면 B7(9N 52.5 = 52.5, QDD 74 = 74)
    //   이유: 유성 측면이 슬롯 벽에 직접 닿아 돌므로 벽(외경)이 클수록 측면 받침 면적이 넓다. 같은 지름이면 같은 소재 · 같은 척으로 두 캐리어를 선삭.
    //   상한 = 링 이끝원 − 1.2(축 방향으로 링에 밀어 넣는 틈), 0.5 mm 단위로 내림. 하한 = 니들 궤도 덮개
    const ringCap = Math.floor((geo.parts[2].da - 1.2) * 2 + 1e-9) / 2, matchOD = positive(carrier.matchOD) ? Math.max(needleCover, Math.min(carrier.matchOD, ringCap)) : null;
    const outerD = carrier.outerD ?? (positive(legacyOD) ? legacyOD : null) ?? (positive(carrier.minOuterD) ? Math.max(carrier.minOuterD, needleCover) : matchOD ?? Math.max(2 * Math.min(orbit + gear.da * .375, geo.parts[2].da / 2 - .6), needleCover));
    const outerBy = carrier.outerD != null || positive(legacyOD) ? 'input' : positive(carrier.minOuterD) ? 'shoulder' : matchOD != null ? (Math.abs(matchOD - carrier.matchOD) < 1e-9 ? 'match' : matchOD <= needleCover + 1e-9 ? 'cover' : 'ring') : 'default';
    // 다음 단 썬과의 결합 (carrier.joint = 다음 단 썬 제원, 엔진이 넣어 줌) — 이 캐리어의 출력 쪽 벽 구멍이 결합 자리
    //   · 스퍼: 스플라인 결합 — 다음 단 썬의 이를 캐리어 두께만큼 연장하고 그 구간 이끝을 선삭, 캐리어 구멍은 같은 치형의 내치 (사용자 2026-12-03, 최근 구상).
    //     구멍 지름 = 선삭 지름 = 기준 피치원 (어덴덤 0, 사용자 확정 2026-12-03). 이유: 맞춤핀 · 허브 없이 썬 자체가 축 → 부품 수 · 지름 최소, 선삭 단이 축 방향 멈춤턱
    //   · 헬리컬: 스플라인 불가 → 스피곳(중공 + 2 또는 이뿌리원의 0.4배, 도면 9N Ø17 · QDD Ø10) + 맞춤핀 Ø3 × 6 (핀 원 = 스피곳과 이뿌리원의 중간)
    const joint = carrier.joint && positive(carrier.joint.d) && (double || direction > 0) ? carrier.joint : null;
    //   스피곳 지름은 끼워맞춤(H7/h6) 지름이라 정수로 올림 (도면 QDD 0.4 × 24.26 = 9.7 → Ø10), 맞춤핀 원도 정수로 올림 (QDD (10 + 24.26)/2 = 17.1 → 18)
    const jointD = joint ? (joint.type === 'spline' ? joint.d : Math.ceil(Math.max((joint.bore || 0) + 2, .4 * joint.df) - 1e-9)) : null;
    const dowelPCD = joint && joint.type !== 'spline' ? Math.ceil((jointD + joint.df) / 2 - 1e-9) : null;
    // 중심 구멍 = 썬 이끝원 + 1.0 (썬이 허브째 지나가는 틈 0.5 — 도면 QDD 2단 썬 이끝원 27.0 → Ø28H7 = 6902 외경)
    const innerD = carrier.innerD ?? (joint && !double ? jointD : geo.parts[0].da + 1.0);
    // 슬롯 폭 = 유성 이끝원 + 4(양쪽 2 — 조립 · 그리스) → 5 mm 단위로 올림 (도면 B3: 9N 15.3 → 20, 100N 20.4 → 25, QDD 32.5 → 40)
    const pocket = carrier.pocket ?? Math.ceil((gear.da + 4) / 5 - 1e-9) * 5;
    const bossT = carrier.bossT ?? 4;
    const bossD = carrier.bossD ?? Math.min(outerD, Math.max(innerD + .5, 2 * orbit - diameter - 2));
    const radius = diameter / 2, ro = outerD / 2, rb = bossD / 2;
    // 캐리어 중심 구멍 (사용자 2026-12-03 · 도면 9N Ø32H7 깊이 16.7 → Ø30.5, QDD Ø28H7 → Ø24):
    //   2단 썬 지지 베어링 외경 지름으로 입력 쪽 면에서 한 방향으로 보링 → 베어링을 입력 쪽에서 밀어 넣어 출력 쪽 어깨에 닿게 조립, 어깨 뒤는 외경 − 2·어깨 높이로 관통
    //   이유: 썬(허브 일체)이 입력 쪽에서 들어오므로 베어링도 같은 방향에서 조립해야 하고, 구멍 지름이 썬 이끝원보다 커야 썬이 지나감. 한 번 물려 한 방향 가공 → 동심도
    const seatIn = carrier.sunSeat && positive(carrier.sunSeat.D) && positive(carrier.sunSeat.B) && double && direction > 0 ? carrier.sunSeat : null;
    // 조립 방향은 설계 사양에 따라 다름 (사용자 답변 2026-12-03): 기본 'input'(도면 9N · QDD), carrier.sunSeatFrom = 'output'이면 출력 끝에서 포켓
    const seatFrom = seatIn && carrier.sunSeatFrom === 'output' ? 'output' : 'input';
    const riSun = innerD / 2, rs = seatIn ? seatIn.D / 2 : 0, ri = seatIn && seatFrom === 'input' ? Math.max(riSun, rs) : riSun;
    const seatH = seatIn ? Math.min(2, Math.max(.2, .25 * (seatIn.D - (seatIn.d || seatIn.D - 6)) / 2)) : 0;   // 외륜 어깨(단) 높이: 단면 높이의 1/4, 0.2 ~ 2 (사용자 답변: 단 치수 0.2 ~ 2 · 도면 0.75 · 2.0)
    const holeMode = pin.holeMode ?? 'through';   // 지정 없음 = 예전 설계(관통) 유지. 새 설계는 'auto'(도면 규칙)를 명시
    // too thin: report it, but keep building the shape with a 0.3 mm plate so the part can still be drawn from the entered dimensions
    if (!(wall > EPS)) { errors.push(double ? `캐리어 두께 ${width} mm가 유성 안착 축방향 폭 ${seat.toFixed(2)} mm보다 커야 합니다 (판 두께 = (캐리어 두께 − 안착 폭) / 2).` : '캐리어 두께를 확인하세요.'); wallShort = true; wall = .3; }
    if (![b, orbit, wall, diameter, outerD, innerD].every(positive) || outerD <= innerD || !Number.isInteger(count) || count < 2) {
      return { errors: ['캐리어 내·외경, 판 두께, 핀 지름 및 유성 배치를 확인하세요.'], warnings };
    }
    if (!Number.isFinite(gap) || gap < 0) errors.push(double ? '양단 중앙 홈 폭은 유성 치폭 이상이어야 합니다.' : '편단 축방향 여유는 0 mm 이상이어야 합니다.');
    if (!Number.isFinite(bossT) || bossT < 0 || (bossT > 0 && (!positive(bossD) || rb <= ri || rb > ro))) errors.push('돌출 보스 외경은 캐리어 내경보다 크고 최대외경 이하여야 합니다. 보스 두께는 0 mm 이상입니다.');
    if (orbit - radius <= ri || orbit + radius >= ro) errors.push('핀 홀이 캐리어 내경 또는 외경과 겹칩니다.');
    if (diameter >= 2 * orbit * Math.sin(Math.PI / count)) errors.push('인접 핀 홀이 서로 겹칩니다.');
    if (double && (!positive(pocket) || pocket < Math.max(gear.da, diameter))) errors.push('유성기어 안착부 폭은 유성 이끝원경과 핀 지름 이상이어야 합니다.');
    if (!['through', 'blind', 'auto'].includes(holeMode)) errors.push('핀 조립홀의 관통/깊이 모드를 확인하세요.');
    const bossCoversPin = bossT > 0 && rb >= orbit + radius - EPS;
    if (bossT > 0 && rb > orbit - radius + EPS && !bossCoversPin) errors.push('보스 외경이 핀 홀을 부분적으로 가릅니다. 홀을 전부 덮거나 피하도록 보스 외경을 지정하세요.');
    if (double && outerD >= geo.parts[2].da) warnings.push('캐리어 최대외경이 링 이끝 내경 이상입니다. 축방향 교차 구간을 확인하세요.');
    if (outerD < needleCover - 1e-6) errors.push(`캐리어 외경 Ø${outerD.toFixed(2)}가 유성 구멍(니들 궤도) 바깥 Ø${needleCover.toFixed(2)}를 덮지 못해 니들이 빠집니다.`);
    if (minRuleWidth != null && width < minRuleWidth - 1e-6) warnings.push(`캐리어 두께 ${width.toFixed(1)} mm가 규칙 ${minRuleWidth.toFixed(1)} mm(${double ? '치폭 + 10·m' : '10·m'}) 미만입니다.`);
    if (geo.rims?.[1] && geo.rims[1].diameter <= diameter) warnings.push('유성 보어가 핀 지름 이하입니다. 니들 궤도면과 핀 조립을 확인하세요.');
    const left = double ? [-gap / 2 - wall, -gap / 2] : direction < 0 ? [-gap - wall, -gap] : null;
    const right = double ? [b + gap / 2, b + gap / 2 + wall] : direction > 0 ? [b + gap, b + gap + wall] : null;
    const plates = [left, right].filter(Boolean);
    const supportPlate = direction < 0 ? left : right;
    const plateEnd = supportPlate[direction < 0 ? 0 : 1];
    const boss = bossT > 0 ? interval(plateEnd, plateEnd + direction * bossT) : null;
    const entry = double ? (direction < 0 ? right[1] : left[0]) : supportPlate[direction < 0 ? 1 : 0];
    // 사용자 규칙 2026-12-01: 핀은 보스를 뺀 캐리어 두께까지만 — 보스는 뚫지 않음(비관통). 양단 핀 길이 = 캐리어 두께, 편단 = 판 두께 + 간격 + 유성 두께
    const fullDepth = (plateEnd - entry) * direction;
    // 핀 구멍 '도면 규칙'(auto, 양단): 입력 쪽 벽에서 드릴 → 엔드밀 사상(평바닥)한 **막힌 구멍**, 깊이 = 입구 벽 + 슬롯 + 박힘 = 핀 길이
    //   · 뒤에 몸체(출력 베어링 자리)가 있으면 박힘 ≈ 8·m, 전체 깊이를 정수 mm로 (도면: 12 = 1.1 + 6.2 + 4.7, 13 = 2.1 + 6.2 + 4.7, 20 = 2.9 + 12.2 + 4.9)
    //   · 몸체가 없으면 반대쪽 벽에 바닥 살 1 mm를 남김 (도면 QDD 1단: 15 = 2.9 + 10.2 + 1.9)
    //   이유: 핀을 출력 방향으로 압입 → 바닥이 핀을 받치고, 입구 쪽은 코킹(1회 타격)으로 이탈 방지 (사용자 답변 2026-12-03). 편단(판 1장)은 관통
    const autoBlind = holeMode === 'auto' && double;
    let embed = null;
    if (autoBlind) { const near = wall + seat, body = bossT > 0 && bossCoversPin;
      // 박힘 깊이: 핀 지지 강성 계산값(pin.embed — Rust, rs-engine.sizeEmbed)이 있으면 그 값, 없으면 예전 가정(≈ 8·m)
      const want = positive(pin.embed) ? pin.embed : body ? Math.max(near + 1, Math.round(near + 8 * (stage.m || 0.6))) - near : wall - 1, cap = body ? wall + bossT - 1 : wall - .5;
      embed = Math.max(Math.min(.3, wall), Math.min(want, cap)); }
    const coneHeight = holeMode === 'blind' ? radius / Math.tan(59 * Math.PI / 180) : 0;
    const depth = autoBlind ? wall + seat + embed : holeMode === 'blind' ? (pin.depth ?? fullDepth - coneHeight - .3) : fullDepth;
    if (!positive(depth) || (holeMode === 'blind' && depth + coneHeight >= fullDepth - EPS)) errors.push('막힌 홀의 원통 깊이와 118° 끝을 합한 길이가 가공 가능 깊이를 넘거나 관통합니다.');
    // (관통 모드) 보스가 핀 자리를 덮으면 조립홀은 보스에서 막힌 드릴 홀: 원통은 판 끝까지, 118° 드릴 끝(원뿔)은 보스 안으로
    const drillCone = radius / Math.tan(59 * Math.PI / 180), bossDrill = holeMode === 'through' && bossT > 0 && bossCoversPin && bossT >= drillCone + .3;
    const end = entry + direction * depth, tip = end + direction * (bossDrill ? drillCone : coneHeight);
    const hole = { entry, end, tip, radius, cylinder: interval(entry, end), direction, mode: autoBlind ? 'blind' : holeMode === 'auto' ? 'through' : holeMode, rule: holeMode === 'auto', flat: autoBlind, embed, depth, autoDepth: fullDepth - coneHeight - .3 };
    // The cylindrical area supports the pin. The cone is drill clearance.
    const engage = plates.map(z => overlap(z, hole.cylinder));
    if (engage.some(v => v <= EPS)) errors.push('원통 홀 깊이가 지지판까지 닿지 않습니다.');
    // 편단 핀 길이 = 판 두께 + 유성 두께 (사용자 2026-12-01: 간격 0.2만큼 유성 끝면보다 짧은 것이 맞음)
    const stock = double ? hole.cylinder : interval(direction < 0 ? b - gap : gap, end);
    const loadInterval = [0, b];
    if (overlap(stock, loadInterval) < b - (double ? 0 : gap) - EPS) errors.push('핀이 유성기어 지지 구간 전체를 덮지 않습니다.');

    const pocketShape = 'slot';   // pockets are cut by a radially plunged end mill → parallel walls (the sector option was retired)
    const web = double ? { z: [left[1], right[0]], shape: pocketShape, sections: pocketShape === 'slot' ? webSections(ri, ro, pocket, count) : sectorSections(ri, ro, pocket, count, orbit) } : null;
    if (web?.sections.length) { Object.assign(web, webProps(web.sections[0], Math.PI / count)); web.angle = pocketShape === 'sector' ? 2 * (Math.PI / count - Math.asin(pocket / 2 / orbit)) : null; }
    if (web && !web.sections.length) errors.push('유성 안착 홈이 겹쳐 두 지지판을 연결할 재료가 남지 않습니다.');
    // The pocket is cut by an end mill plunged radially (tool axis = radial), so each corner where a pocket wall meets a
    // plate face keeps the tool radius r. Empty → the largest whole-mm tool that fits the seat width.
    let pocketR = null, pocketRAuto = false, fillets = [];
    if (web?.sections.length) {
      pocketRAuto = !(Number.isFinite(carrier.pocketR) && carrier.pocketR >= 0);
      pocketR = pocketRAuto ? Math.max(.5, Math.floor(Math.min(web.z[1] - web.z[0], pocket) + EPS)) / 2 : carrier.pocketR;
      const half = pocket / 2, seatW = web.z[1] - web.z[0];
      if (2 * pocketR > seatW + EPS) errors.push(`엔드밀 R${pocketR} (Ø${2 * pocketR})가 유성 안착 축방향 폭 ${seatW.toFixed(2)} mm보다 커서 포켓을 가공할 수 없습니다.`);
      else if (2 * pocketR > pocket + EPS) errors.push(`엔드밀 R${pocketR}가 유성 포켓 ${pocket} mm보다 큽니다.`);
      // planet envelope in the pocket's (tangential, axial) section: |t| ≤ da/2, gap/2 … gap/2 + b from each plate face
      const t = gear.da / 2, zg = gap / 2, c = half - pocketR;
      if (pocketR > zg + EPS && t > c + EPS && (t - c) ** 2 + (zg - pocketR) ** 2 > pocketR ** 2 + EPS) warnings.push(`포켓 모서리 R${pocketR}가 유성기어 이끝(Ø${gear.da.toFixed(2)})과 겹칠 수 있습니다. 포켓 폭 또는 안착 홈 폭을 늘리거나 작은 엔드밀을 쓰세요.`);
      if (pocketR > EPS) {
        const pitch = 2 * Math.PI / count, U = a => [Math.cos(a), Math.sin(a)];
        for (const pin of Array.from({ length: count }, (_, j) => j * pitch)) {
          const walls = pocketShape === 'slot'
            ? [1, -1].map(sg => { const e = U(pin), tn = [-e[1], e[0]], x0 = Math.max(Math.sqrt(Math.max(ri * ri - half * half, 0)), half / Math.tan(pitch / 2)), x1 = Math.sqrt(Math.max(ro * ro - half * half, 0));
              const P = x => [e[0] * x + tn[0] * sg * half, e[1] * x + tn[1] * sg * half]; return { A: P(x0), B: P(x1), n: [-tn[0] * sg, -tn[1] * sg] }; })
            : [1, -1].map(sg => { const ph = Math.asin(Math.min(1, half / orbit)), a = pin + sg * ph, e = U(a); return { A: [e[0] * ri, e[1] * ri], B: [e[0] * ro, e[1] * ro], n: [sg * Math.sin(a), -sg * Math.cos(a)] }; });
          for (const w of walls) if (Math.hypot(w.B[0] - w.A[0], w.B[1] - w.A[1]) > EPS) for (const [z, dir] of [[web.z[0], 1], [web.z[1], -1]]) fillets.push({ ...w, z, dir });
        }
      }
    }
    const pins = Array.from({ length: count }, (_, j) => {
      const angle = j * 2 * Math.PI / count;
      return { x: orbit * Math.cos(angle), y: orbit * Math.sin(angle), angle };
    });
    // 양단 캐리어의 출력 쪽 벽: 썬이 지나갈 필요가 없으므로 구멍 = 다음 단 썬 결합 지름 (입력 쪽 벽만 썬 이끝원 + 틈)
    const slabs = plates.map(z => ({ inner: joint && double && z === right && !boss ? Math.min(ri, jointD / 2) : ri, outer: ro, z, drilling: holeBands(hole, z) }));
    // 출력 캐리어 몸체 (도면 9N Ø50 × 13.2, QDD Ø70 × 8): 슬롯부 뒤로 출력 베어링 내경 지름의 원통이 그대로 이어짐 — 따로 붙인 보스나 벽만 남긴 링이 아님
    //   이유: 봉재를 선반에서 한 번에 깎는 계단 축. 베어링 내륜이 몸체에 끼워지고 슬롯부 바깥지름(= 내경 + 어깨)이 턱이 됨
    if (boss) slabs.push({ inner: ri, outer: rb, z: boss, drilling: (bossDrill || autoBlind) && bossCoversPin ? holeBands(hole, boss) : [], body: true });
    slabs.sort((x, y) => x.z[0] - y.z[0]);
    let sunSeat = null;
    if (seatIn) {
      const zIn = Math.min(...slabs.map(sl => sl.z[0])), zOut = Math.max(...slabs.map(sl => sl.z[1]));
      const floor = Math.max(2, .5 * seatIn.B);                       // 베어링 뒤 어깨 두께 (가정값 — 도면 4.9 · 13)
      const z1 = seatFrom === 'output' ? zOut : zOut - floor, z0 = z1 - seatIn.B, rsh = rs - seatH, cut = [];
      // 베어링 뒤(출력 끝) 바닥: 중공형(썬에 실제 보어가 있음)이면 어깨 지름으로 관통 — 배선 · 배관 통로.
      //   중실형이면 바닥을 막고 가운데 작은 구멍만(도면 QDD 2단 캐리어: 6902 Ø28H7 → 어깨 Ø24 → 출력 끝 Ø10). 구멍 = 저널 지름의 2/3 정수(QDD 15 → 10)
      //   이유: 출력 쪽 면이 출력축 · 플랜지 체결면(볼트 탭 · 스피곳)이 되므로 막혀 있어야 함. 가운데 구멍은 베어링 압입 때 공기 빼기 · 분해 때 썬을 밀어내는 자리(가정)
      const sunBoreReal = geo.rims?.[0]?.assumed ? 0 : (geo.rims?.[0]?.diameter || 0), hollowType = sunBoreReal > 0;
      const ventD = Math.max(3, Math.round((seatIn.d || 6) * 2 / 3)), floorR = hollowType ? rsh : Math.min(rsh, ventD / 2);
      if (seatFrom === 'output') {   // 출력 끝에서 베어링 폭만큼 포켓 (베어링을 출력 쪽에서 넣고 입력 쪽 턱에 닿게) — 썬은 썬 이끝원 + 틈 구멍으로 지나감
        for (const sl of slabs.splice(0)) {
          if (sl.z[1] <= z0 + EPS) { cut.push(sl); continue; }
          if (sl.z[0] < z0 - EPS) cut.push({ ...sl, z: [sl.z[0], z0], drilling: sl.drilling.filter(h => h.z[0] < z0) });
          cut.push({ ...sl, inner: Math.max(sl.inner, Math.min(rs, sl.outer - .3)), z: [Math.max(sl.z[0], z0), sl.z[1]], drilling: sl.drilling.filter(h => h.z[1] > z0) });
        }
      } else for (const sl of slabs.splice(0)) {
        if (sl.z[1] <= z1 + EPS) { cut.push(sl); continue; }           // 어깨 앞: 이미 베어링 외경 지름(ri)
        if (sl.z[0] < z1 - EPS) cut.push({ ...sl, z: [sl.z[0], z1], drilling: sl.drilling.filter(h => h.z[0] < z1) });
        cut.push({ ...sl, inner: Math.min(floorR, sl.outer - .3), z: [Math.max(sl.z[0], z1), sl.z[1]], drilling: sl.drilling.filter(h => h.z[1] > z1) });   // 어깨 뒤
      }
      slabs.push(...cut); slabs.sort((x, y) => x.z[0] - y.z[0]);
      if (seatFrom === 'input' && rs < riSun - EPS) errors.push(`썬 지지 베어링 외경 Ø${seatIn.D}가 썬 이끝원 + 틈 Ø${(2 * riSun).toFixed(1)}보다 작아 썬이 캐리어 구멍을 지나갈 수 없습니다.`);
      if (z0 < zIn - EPS) warnings.push(`썬 지지 베어링 폭 ${seatIn.B} mm + 어깨 ${floor.toFixed(1)} mm가 캐리어 길이 ${(zOut - zIn).toFixed(1)} mm보다 깁니다.`);
      const wallAt = Math.min(...slabs.filter(sl => sl.z[1] > z0 + EPS && sl.z[0] < z1 - EPS).map(sl => sl.outer)) - rs;
      if (wallAt < 1) warnings.push(`썬 지지 베어링 자리 벽 두께 ${wallAt.toFixed(1)} mm < 1 mm — 베어링 또는 출력 베어링 내경을 확인하세요.`);
      if (orbit - radius - rs < 1) warnings.push(`핀 구멍과 중심 구멍 사이 살 ${(orbit - radius - rs).toFixed(1)} mm < 1 mm.`);
      sunSeat = { ...seatIn, z: [z0, z1], bore: 2 * rs, boreDepth: seatFrom === 'output' ? seatIn.B : z1 - zIn, shoulderD: seatFrom === 'output' ? 2 * riSun : 2 * rsh, from: seatFrom, floor: seatFrom === 'input' ? { thick: floor, holeD: 2 * floorR, hollow: hollowType } : null };
    }
    const materialVolume = slabs.reduce((sum, s) => sum + Math.PI * (s.outer ** 2 - s.inner ** 2) * (s.z[1] - s.z[0])
      - count * s.drilling.reduce((v, h) => v + Math.PI * (h.z[1] - h.z[0]) * (h.r0 ** 2 + h.r0 * h.r1 + h.r1 ** 2) / 3, 0), 0)
      + (web ? (web.z[1] - web.z[0]) * web.sections.reduce((v, points) => v + area(points), 0) : 0)
      + fillets.reduce((v, f) => v + (1 - Math.PI / 4) * pocketR ** 2 * Math.hypot(f.B[0] - f.A[0], f.B[1] - f.A[1]), 0);
    const firstSupport = midpoint([Math.max(left?.[0] ?? 0, stock[0]), left?.[1] ?? 0]);
    const lastSupport = midpoint([right?.[0] ?? b, Math.min(right?.[1] ?? b, stock[1])]);
    const span = double ? lastSupport - firstSupport : b + gap;
    // 생성 규칙 목록 (화면 표시용): 값마다 가공 · 조립 이유와 근거(도면 = 사용자 도면, 사용자 = 직접 지시, 가정 = 확인 대기)
    const f1 = v => (+v).toFixed(Math.abs(v - Math.round(v)) < 1e-6 ? 0 : 1), auto = !positive(carrier.width), rules = [];
    const rule = (k, v, why, src) => rules.push({ k, v, why, src });
    if (double) {
      rule('구조', '일체형 · 방사 슬롯 ' + count + '개', '봉재를 선반으로 깎은 뒤 엔드밀로 슬롯을 판다. 유성은 슬롯에 반경 방향으로 끼우고 핀을 축 방향으로 박는다', '도면');
      rule('두께', `${f1(width)} mm${auto ? ' = 치폭 + 10·m' : ' (직접 지정)'}`, '슬롯을 빼면 양쪽 벽이 각 5·m − 0.1 — 벽이 모듈(하중)에 비례', '사용자 · 도면');
      rule('슬롯 높이', `${f1(seat)} mm = 치폭 + ${f1(gap)}`, '유성 측면이 벽에 직접 닿아 돈다(와셔 없음) → 한쪽 틈 ' + f1(gap / 2) + ' mm. 그리스 · 면 조도 관리', '사용자 · 도면');
      rule('슬롯 폭', `${f1(pocket)} mm${carrier.pocket == null ? ` = 유성 이끝원 Ø${f1(gear.da)} + 4 → 5 mm 단위 올림` : ''} · 모서리 R${f1(pocketR ?? 0)}`, '유성 이끝원 + 여유(조립 · 윤활). 모서리 R = 엔드밀 반경(Ø4~8)', '도면 (여유 기준은 정해진 것 없음)');
    } else rule('구조', `판 1장 · 두께 ${f1(width)} mm${auto ? ' = 10·m' : ''} (편단 지지)`, '가볍다. 핀 지지 강성이 부족하면 양단으로 — 균형 계산이 두 안을 비교해 고른다', '사용자');
    rule('외경', `Ø${f1(outerD)}${outerBy === 'shoulder' && Math.abs(outerD - carrier.minOuterD) < 1e-6 ? ' = 출력 베어링 어깨 지름' : outerBy === 'match' ? ' = 출력 캐리어 외경' : outerBy === 'ring' ? ` = 링 이끝원 Ø${f1(geo.parts[2].da)} − 1.2 (출력 캐리어 Ø${f1(carrier.matchOD)}는 링에 안 들어감)` : outerD <= needleCover + 1e-6 ? ' = 니들 궤도 덮개' : ''}`,
      '유성 구멍(니들 궤도)을 덮어 니들이 빠지지 않게 하고, 링 이끝원보다 작아야 축 방향으로 링에 넣을 수 있다' + (boss ? '. 출력 캐리어는 이 지름이 베어링 내륜을 받치는 턱' : outerBy === 'match' || outerBy === 'ring' ? '. 유성 측면이 슬롯 벽에 직접 닿아 돌므로 벽이 클수록 받침 면적이 넓다 — 출력 캐리어와 같은 지름이면 같은 소재 · 같은 척으로 선삭' : ''), '사용자 · 도면 (B7: 두 캐리어 같은 외경)');
    if (boss) rule('몸체', `Ø${f1(bossD)} × ${f1(bossT)} mm = 출력 베어링 내경 × 폭`, '슬롯부 뒤로 이어지는 원통에 베어링 내륜을 끼운다(붙인 보스 아님 · 한 번에 선삭)', '도면');
    if (sunSeat) rule('중심 구멍', sunSeat.from === 'input' ? `Ø${f1(sunSeat.bore)} 깊이 ${f1(sunSeat.boreDepth)} → 어깨 Ø${f1(sunSeat.shoulderD)} → 출력 끝 ${sunSeat.floor?.hollow ? `Ø${f1(sunSeat.floor.holeD)} 관통 (중공형)` : `바닥 ${f1(sunSeat.floor?.thick)} mm · 가운데 Ø${f1(sunSeat.floor?.holeD)} (중실형)`} (${sunSeat.model}, 입력 쪽 조립)` : `출력 끝 포켓 Ø${f1(sunSeat.bore)} × ${f1(sunSeat.B)} (${sunSeat.model}, 출력 쪽 조립)`,
      sunSeat.from === 'input' ? '2단 썬 지지 베어링 외경으로 입력 쪽에서 한 방향 보링 — 썬(허브 일체)과 베어링을 같은 쪽에서 넣고 출력 쪽 단에 닿게. 구멍은 썬 이끝원보다 커야 한다' : '베어링을 출력 쪽에서 넣는 사양', '도면 (방향은 사양에 따라 선택)');
    if (joint) rule('다음 단 썬 결합', joint.type === 'spline' ? `스플라인 · 구멍 Ø${f1(jointD)} (썬 피치원)` : `스피곳 Ø${f1(jointD)} H7 + 맞춤핀 Ø3 × 6 · 깊이 5 (핀 원 Ø${f1(dowelPCD)})${double && wall < 5 + 1.4 ? ` — 맞춤핀 깊이 5가 벽 ${f1(wall)}보다 깊음: 도면 QDD는 출력 쪽에 썬 이뿌리원 크기의 보스(Ø26 × 3.5)를 두어 깊이를 확보, 이 보스는 2단 캐리어 중심 구멍 안으로 들어감 — 단 사이 결합부 정리 때 반영 예정` : ''}`,
      joint.type === 'spline' ? '썬의 이를 캐리어 두께만큼 연장하고 이끝을 피치원까지 선삭(어덴덤 0) → 기어 이가 곧 스플라인. 허브 · 맞춤핀이 없어진다' : '헬리컬은 스플라인을 쓸 수 없어 스피곳으로 중심을 맞추고 맞춤핀으로 회전 전달', joint.type === 'spline' ? '사용자' : '도면');
    rule('핀 구멍', hole.flat ? `입력 쪽에서 막힌 구멍 · 깊이 ${f1(hole.depth)} mm = 핀 길이 (벽 ${f1(wall)} + 슬롯 ${f1(seat)} + 박힘 ${f1(embed)})` : hole.mode === 'blind' ? `막힌 구멍 깊이 ${f1(hole.depth)} mm` : `관통 ${f1(hole.depth)} mm`,
      hole.flat ? '드릴 뒤 엔드밀로 사상(평바닥). 핀을 출력 방향으로 압입 → 바닥이 받치고 입구는 코킹으로 이탈 방지' : double ? '예전 방식(캐리어 두께까지)' : '판에 압입. 유성의 축 방향 이동은 옆 부품이 막는다(유격 있음)', hole.flat ? (positive(pin.embed) ? '사용자 · 도면. 박힘 깊이 = 핀 지지 강성 계산(Rust): 입력 쪽 벽과 같은 깊이(두 쪽 지지 대칭 → 핀이 기울지 않음), 계산이 더 요구하면 그만큼 — 더 깊게 박아도 핀 기울기는 나아지지 않는다 (지지 계수는 가정)' : '사용자 · 도면 (박힘 깊이 ≈ 8·m는 가정 — Rust 엔진이 준비되면 핀 지지 강성 계산값으로 바뀜)') : '사용자');
    return { rules, errors, warnings, double, diameter, outerD, needleCover, innerD, wall, wallShort, width, widthAuto: !positive(carrier.width), seat, gap, groove: double ? b + gap : null, pocket: double ? pocket : null, pocketR, pocketRAuto, fillets,
      bossD, bossT, boss, bossCoversPin, sunSeat, joint: joint ? { ...joint, fitD: jointD, dowel: joint.type === 'dowel' ? { n: 6, d: 3, pcd: dowelPCD, depth: 5 } : null } : null, drivePCD: orbit * 2, orbit, plates, pins, web, slabs, materialVolume,
      hole, stock, pinLength: stock[1] - stock[0], engagement: engage, loadInterval, loadStart: double ? -firstSupport : gap,
      span, axial: [Math.min(stock[0], slabs[0].z[0]), Math.max(stock[1], slabs.at(-1).z[1])] };
  }

  const api = { resolve, webSections, sectorSections, webProps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PGDCarrier = api;
})(globalThis);
