/* 유성감속기 설계실 V2 — 부품별 생성 규칙 · 이유 목록 (화면 표시용, CLD 2026-12-03)
 * 규칙 값은 각 생성 코드(carrier-geometry · checks.sizePinNeedle · engine)가 정한 것을 읽어 온다 — 여기서 새로 계산하지 않는다.
 * 근거 표기: 도면 = 사용자 감속기 도면, 사용자 = 직접 지시 · 답변, 규격 = 공개 규격, 가정 = 확인 대기 */
(function (root) {
  'use strict';
  const f1 = v => (+v).toFixed(Math.abs(v - Math.round(v)) < 1e-6 ? 0 : Math.abs(v * 10 - Math.round(v * 10)) < 1e-6 ? 1 : 2);
  function of(R, D, id) {
    const m = /^(sun|planet|ring|pin|needle|carrier)(\d)?$/.exec(id || ''); if (!m || !R?.ctx?.stages) return [];
    const i = +(m[2] || 1) - 1, x = R.ctx.stages[i]; if (!x) return [];
    const st = x.st, g = x.geo, c = x.carrier, N = D.needle?.[i], out = [], rule = (k, v, why, src) => out.push({ k, v, why, src });
    if (m[1] === 'carrier') { const eb = (D.embedSizing?.stages || []).find(s => s.stage === i + 1), rs = (c?.rules || []).slice();
      { const mat = st.carrier?.material || 'S45C', mp = globalThis.PGDMaterials?.get(mat), th = R.thermalFit?.stages?.find(q => q.stage === i + 1);
        if (mp) rs.push({ k: '재질', v: `${mat} · 밀도 ${mp.density_g_cm3} g/cm³ · E ${(mp.e_mpa / 1000).toFixed(1)} GPa · 항복 ${mp.yield_strength_mpa} MPa · 선팽창 ${(mp.cte_per_k * 1e6).toFixed(1)}×10⁻⁶/K`, why: /^AL/.test(mat) ? '알루미늄은 가볍지만(강의 약 1/3) 강성이 1/3, 구멍 면압 한계가 낮다 → 핀 박힘 · 판 두께가 깊어진다. 강 핀보다 2배 더 팽창해 운전 중 핀 끼워맞춤이 헐거워진다' : '강재 — 핀 · 기어와 팽창이 같아 온도에 따른 끼워맞춤 변화가 거의 없다', src: '소재 표 (Rust · 공개 문헌, 일부 가정값)' });
        if (th && th.pinFit != null && Math.abs(th.pinFit) > 0.05) rs.push({ k: '열팽창 · 핀 구멍', v: `20 → ${th.top ?? ''} °C에서 구멍이 핀보다 ${th.pinFit.toFixed(1)} µm 더 커짐`, why: '핀 압입 죔새가 이 값보다 커야 운전 중에도 핀이 헐거워지지 않는다(공차 작업 때 반영)', src: 'Rust 계산 (자유 팽창 · 부품 온도 균일 가정)' }); }
      if (eb && !eb.double && eb.applied != null && eb.base != null && eb.applied > eb.base + 1e-9) rs.push({ k: '판 두께 보정', v: `${f1(eb.base)} → ${f1(eb.applied)} mm (핀 압입 깊이 · ${eb.by})`, why: '편단 지지는 판 두께가 핀 압입 깊이 — 핀 지지 계산이 규칙 두께보다 깊게 요구', src: 'Rust 계산 · 가정값 포함' });
      return rs; }
    if (m[1] === 'planet') {
      const bore = g.rims?.[1]?.diameter || 0, rim = (g.parts[1].df - bore) / 2, rimMin = 1.2 * 2.25 * st.m, eR = st.edgeR ?? 0.5 * st.m;
      rule('구멍', `Ø${f1(bore)} = 핀 Ø${f1(st.pin.d)} + 2 × 니들 Ø${f1(N?.Dw ?? 0)}`, '유성 구멍이 니들의 바깥 궤도면. 핀과 니들이 정해지면 따라 정해진다', '사용자');
      rule('림 두께', `${f1(rim)} mm (하한 ${f1(rimMin)} = 1.2 × 이높이)`, '구멍을 키우면 이뿌리 아래 살이 얇아져 림이 먼저 깨진다 → 림 확보가 우선', '사용자 (도면 최소 2.8 mm)');
      rule('측면 끝 R', `R${f1(eR)} = 0.5 × 모듈`, '캐리어 슬롯 안에서 측면이 벽에 닿아 돌 때 이끝 모서리가 벽을 긁어 피팅이 생기지 않게. 너무 크면 물림률이 나빠진다', '사용자 (자동값 = 0.5 × 모듈. 도면은 R0.5)');
      { const er = (R.edgeR || []).find(q => q.stage === i + 1);
        if (er) rule('측면 끝 R의 강도 영향' + (er.applied ? '' : ' (참고)'), `유효 치폭 ${f1(st.b)} → ${f1(er.bEff)} mm · 치면 안전율 ${(er.dSH * 100).toFixed(1)} % · 치근 안전율 ${(er.dSF * 100).toFixed(1)} %${er.ebNom > 0 ? ` · 겹침 물림률 ${er.ebNom.toFixed(2)} → ${er.ebEff.toFixed(2)}` : ''}`,
          'R로 둥글린 양 끝은 하중을 받지 못한다 → 물리는 폭이 2R만큼 줄어든다' + (er.applied ? ' (강도 판정에 반영됨)' : '. 지금 강도 판정에는 반영하지 않음 — 반영 여부 결정 대기'), 'Rust 계산 (ISO 6336 유효 치폭)'); }
      rule('측면', '슬롯 벽에 직접 접촉 (한쪽 틈 0.1)', '와셔 없음 → 그리스 성능과 마찰면 조도 관리가 필요', '사용자');
    } else if (m[1] === 'pin') {
      const sz = (D.sizing?.stages || []).find(s => s.stage === i + 1);
      rule('지름', `Ø${f1(st.pin.d)} (1 mm 단위 · 최소 Ø4)`, '굽힘 강도를 만족하는 가장 작은 지름. 1 mm 키워 기어 허용 토크가 2 % 넘게 오르면 처짐이 지배 → 키움. Ø4 미만은 연삭 · 압입이 어렵다', '사용자');
      rule('니들과의 비', `핀 ≥ 2 × 니들 지름 (Ø${f1(st.pin.d)} / Ø${f1(N?.Dw ?? 0)})`, '롤러 수를 9~10개 이상 확보', '사용자');
      rule('길이', `${f1(c.pinLength)} mm = 구멍 깊이`, c.hole?.flat ? '막힌 구멍 바닥까지 압입 (입구 코킹)' : '판 두께 + 유성 치폭', c.hole?.flat ? '사용자 · 도면' : '사용자');
      rule('재질', `${st.pin.material || 'SUJ2'} · 경화 HRC 58~62`, '핀이 니들의 안쪽 궤도면', '도면');
      { const eb = (D.embedSizing?.stages || []).find(s => s.stage === i + 1), n1 = v => v == null ? '충족 불가' : f1(v) + ' mm';
        const press = eb && eb.sfBearing != null ? ` · 구멍 가장자리 면압 ${eb.edgeP.toFixed(0)} MPa(정격), 허용 대비 여유 ${eb.sfBearing.toFixed(2)}배${eb.sfBearing < 1 ? ' — 부족' : ''}` : '';
        if (eb && eb.double) rule('압입 깊이', eb.applied != null ? `출력 쪽 박힘 ${f1(eb.applied)} mm = max(입력 쪽 벽 ${f1(eb.base)} · 강성 ${n1(eb.reqStiff)} · 면압 ${n1(eb.reqBearing)}) → ${eb.by}이 결정${press}` : `입력 쪽 벽 ${f1(eb.wall)} mm · 강성상 필요 ${n1(eb.reqStiff)} · 면압상 필요 ${n1(eb.reqBearing)}${press}`,
          '구멍에 박힌 구간은 완전 고정이 아니라 탄성 지지. ① 두 쪽 지지가 같아야 핀이 기울지 않는다(대칭) ② 핀 어긋남이 더 줄지 않는 깊이(강성) ③ 구멍 가장자리가 눌려 뭉개지지 않는 깊이(면압, 비상 토크까지) 중 가장 깊은 값. 축 방향 이탈은 구멍 바닥과 코킹이 맡는다' + (eb.reqBearing == null ? '. 면압은 깊이로 못 맞춘다 → 핀 지름이나 벽 두께를 키워야 한다' : ''), 'Rust 계산 · 지지 계수 · 허용 면압비는 가정. 죔새(공차) 기준은 미반영');
        else if (eb) rule('압입 깊이', `판 두께 ${f1(eb.applied ?? eb.wall)} mm = max(규칙 ${f1(eb.base ?? eb.wall)} · 강성 ${n1(eb.reqStiff)} · 면압 ${n1(eb.reqBearing)}${eb.reqSpline != null ? ` · 스플라인 ${eb.reqSpline.toFixed(2)} mm` : ''})${eb.by ? ` → ${eb.by}이 결정` : ''}${press} · 핀 기울기에 의한 치폭 어긋남 ${eb.fsh.toFixed(2)} µm (완전 고정으로 보면 ${eb.fshRigid.toFixed(2)} µm)`,
          '편단 지지는 판에 박힌 길이가 곧 압입 깊이. 판이 핀 뿌리를 완전히 붙잡지 못해 뿌리에서 기울고, 판 면 가장자리에 면압이 몰린다 → 강성 · 면압이 요구하면 판을 두껍게. 그보다 더 두껍게 해도 나아지지 않는다. 강도 판정은 아직 완전 고정으로 계산(낙관) — 반영 여부 결정 대기', 'Rust 계산 · 지지 계수 · 허용 면압비는 가정'); }
      if (sz && sz.stiffSteps > 0) rule('처짐 보정', `+${sz.stiffSteps} mm`, '핀 처짐에 의한 치폭 방향 하중 쏠림을 줄이려고 키움', '사용자');
    } else if (m[1] === 'needle') {
      const cg = N?.use && N.cage;
      rule('방식', cg ? `기성품 케이지 니들 ${cg.Fw} × ${cg.Ew} × ${cg.Bc} (C ${cg.C} N · C0 ${cg.C0} N)` : N?.use ? `풀니들 Ø${f1(N.Dw)} × ${f1(N.Lw ?? st.b)}` : `직접 입력 ${st.bearing?.name || ''}`,
        cg ? '풀니들이 용량은 더 크지만, 기성품이 조립 가능하고 수명 · 정적 안전율을 만족해 기성품을 씀. 정격은 공개 카탈로그의 가장 낮은 값(어느 제품이든 성립)' : '풀니들이 토크 용량이 가장 크다. 기성품(케이지 니들)이 조립 가능하고 수명을 만족하면 기성품을 쓴다 — 이 설계는 맞는 기성품이 없거나 용량이 모자람', '사용자');
      if (cg) rule('치수', `핀 Ø${cg.Fw} = 내접원, 유성 구멍 Ø${cg.Ew} = 외접원, 폭 ${cg.Bc} ≤ 치폭 ${f1(st.b)}`, '카탈로그 치수 그대로 — 핀과 유성 구멍이 궤도면', '공개 카탈로그');
      else if (N?.use) { rule('지름', `Ø${f1(N.Dw)} (0.5 mm 단위 · Ø1.5~4)`, '수명과 정적 안전율을 만족하는 가장 작은 지름 → 림을 가장 덜 깎는다', '사용자');
        rule('길이', `${f1(N.Lw ?? st.b)} mm = 치폭 (≥ 2 × 지름)`, '짧고 굵은 롤러는 틀어져 끼인다(스큐)', '사용자');
        rule('조립', '그리스로 임시 고정', '① 유성을 슬롯에 앉히고 니들을 핀 구멍으로 밀어 넣거나 ② 유성에 니들을 먼저 붙이고 반경 방향으로 넣는다', '사용자'); }
    } else if (m[1] === 'sun') {
      rule('치폭', `${f1(g.parts[0].width)} mm`, '유성 치폭 + 양쪽 여유', '도면');
      if (i > 0) { const j = R.ctx.stages[i - 1].carrier?.joint, ss = c?.sunSeat;
        if (j) rule('앞 단 캐리어 결합', j.type === 'spline' ? `스플라인 — 이를 캐리어 두께만큼 연장, 이끝을 피치원 Ø${f1(j.fitD)}까지 선삭` : `스피곳 Ø${f1(j.fitD)} + 맞춤핀 Ø3 × 6`, j.type === 'spline' ? '기어 이가 곧 스플라인(어덴덤 0). 선삭 단이 축 방향 멈춤턱. 헬리컬은 불가' : '헬리컬이라 스플라인 불가', j.type === 'spline' ? '사용자' : '도면');
        { const k = (R.connections?.splines || []).find(q => q.stage === i + 1);
          if (k && k.reqLength > 0) rule('스플라인 강도 (참고)', `결합 길이 ${f1(k.length)} mm · 필요 ${k.reqLength.toFixed(2)} mm (여유 ${k.sf.toFixed(1)}배) · 비상 면압 ${k.flank.toFixed(0)} MPa`,
            `비상 토크에서 이 옆면 면압과 이뿌리 전단을 계산 (썬 ${k.sunMaterial} · 캐리어 ${k.carrierMaterial}, 이의 75 %가 하중을 나눠 받는다고 봄). 필요 길이가 캐리어 벽보다 길면 벽을 키워야 한다`, 'Rust 계산 · 허용값은 가정'); }
        if (ss) rule('지지 베어링 저널', `Ø${f1(ss.d)} (${ss.model})`, '출력 쪽 끝을 캐리어 안 베어링으로 받친다. 저널은 이뿌리원보다 작게(스플라인 · 호브가 지나감)', '도면 · 사용자');
        if (ss) rule('칼라 (베어링 받침)', `Ø${f1(Math.round(ss.d + .3 * (ss.D - ss.d)))} — 이와 저널 사이`, '베어링 내륜만 받치고 외륜(캐리어와 함께 도는 쪽)이 기어 측면에 닿지 않게 하는 단. 지름 = 내륜 어깨 ≈ 내경 + 0.3 × (외경 − 내경)', '도면 (QDD Ø15 저널 · Ø19 칼라)'); }
      else rule('입력 연결', '미구성', '모터에 따라 매번 다름 — 프레임리스 모터는 회전자와 압입 일체. 나중에 구성', '사용자');
    } else if (m[1] === 'ring') {
      const rim = (g.rims[2].diameter - g.parts[2].df) / 2;
      const ins = g.ringInsert;
      if (ins) { rule('형태', '인서트형 — 강 링을 알루미늄 하우징에 끼움', '이만 강(질화)으로, 몸체는 알루미늄으로 → 가볍다. 링은 출력 쪽에서 축 방향으로 넣고 출력 베어링 외륜이 끝면을 눌러 고정', '도면 (QDD)');
        rule('외경', `Ø${f1(ins.od)} · 살 ${f1(ins.wall)} mm = 이뿌리원 + 2 × max(1.2 × 이높이, 2.5) → 정수 올림`, '끼워맞춤 지름은 정수. 얇게 해도 하우징이 받친다', '도면 (QDD Ø84 · 살 2.6)');
        { const li = (D.config?.ringLug?.info || []).find(q => q.stages.includes(i + 1)), calc = ins.lug.by === 'calc' && li;
          rule('회전 멈춤', calc ? `반원 돌기 R${ins.lug.r} × ${ins.lug.n}개(${f1(360 / ins.lug.n)}° 분할) · 길이 ${f1(li.length)} mm, 링의 출력 쪽 끝에서부터 — ${li.by}이 결정 · 강도 여유 ${li.sf.toFixed(1)}배 (도면 비례로는 ${ins.lug.nDrawing}개 · ${f1(li.lengthDrawing)} mm)` : `반원 돌기 R${ins.lug.r} × ${ins.lug.n}개 (외경 원 위, 길이 ≈ 링 길이의 ${ins.lug.lengthRatio * 100} %)`,
            '하우징에는 같은 원 위에 Ø6 엔드밀 반구멍 — 키 · 볼트 없이 토크를 받는다. 링 외형은 와이어컷 가능' + (calc ? `. 가공 수가 가장 적게: 개수는 분할 각도가 정수로 떨어지는 수 중 가장 적은 수(3개 이상 — 고르게 나눠 받지 못해도 링을 한쪽으로 밀지 않게), 길이는 강도상 필요한 만큼. 가공 한계: 길이 ${f1(li.Lmin)}(돌기 폭) ~ ${f1(li.Lmax)} mm(엔드밀 날 길이 = 지름의 3배, 링 길이의 60 % 이하). 조립: 반구멍이 조립 쪽 면으로 열려 링을 축 방향으로 넣고, 반구멍 바닥이 멈춤턱. 나머지 길이는 중심을 맞추는 끼워맞춤 원통` : ''),
            calc ? 'Rust 계산 · 허용 면압비 · 분담률 75 % · 가공 한계 값은 가정 (도면 QDD는 16개 · 21 mm)' : '도면 (QDD 16개 · 21 / 34.5 mm) — 개수 · 길이 기준은 가정'); }
        { const k = (R.connections?.lugs || []).find(q => q.stages.includes(i + 1));
          if (k && k.reqLength > 0) rule('돌기 강도 (참고)', `돌기 길이 ${f1(k.length)} mm · 필요 ${k.reqLength.toFixed(2)} mm (여유 ${k.sf.toFixed(1)}배) · 비상 면압 ${k.bearing.toFixed(0)} MPa`,
            `링 반력(${k.stages.length > 1 ? '두 단 합' : '이 단'}의 출력 − 입력 토크)을 돌기 ${k.n}개가 하우징(${k.housingMaterial}) 반구멍에 전달 — 약한 쪽인 알루미늄 면압이 기준. 돌기의 75 %가 하중을 나눠 받는다고 봄`, 'Rust 계산 · 허용값은 가정'); }
        { const th = (R.thermalFit?.stages || []).find(q => q.stage === i + 1 && q.ringFit != null) || (R.thermalFit?.stages || []).find(q => q.ringFit != null);
          if (th) rule('열팽창 · 하우징 끼워맞춤', `20 → ${R.thermalFit.top} °C에서 하우징 구멍이 링보다 ${th.ringFit.toFixed(1)} µm 더 커짐`, '알루미늄 하우징이 강 링보다 2배 팽창 → 운전 중 링 외경 끼워맞춤이 헐거워진다. 회전은 돌기가 막지만 중심이 흔들리지 않으려면 조립 죔새가 이 값보다 커야 한다(공차 작업 때 반영)', 'Rust 계산 (자유 팽창 · 부품 온도 균일 가정)'); }
      } else rule('살두께', `${f1(rim)} mm = max(1.2 × 이높이, 3.0) (일체형)`, '단품 하우징 겸용 링의 선삭 떨림 · 열처리 변형 한계', '사용자');
      rule('출력 베어링과의 관계', '링 피치원 ≈ 베어링 롤러 피치원, 링 외경 ≤ 베어링 외경', '외력이 캐리어를 길게 비틀지 않고 베어링 · 하우징으로 곧장 빠지게. 베어링 자리가 가장 큰 구멍 → 한 방향 가공', '사용자 · 도면 (차 2 mm 이내)');
    }
    return out;
  }
  root.PGDPartRules = { of };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PGDPartRules;
})(typeof globalThis !== 'undefined' ? globalThis : this);
