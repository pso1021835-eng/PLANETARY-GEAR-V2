# 깊은홈 볼베어링 DB

- 개방형 50종, 내경 3–50 mm. 67 계열 14종, 68·69 계열 각각 18종. 소형은 3자리 호칭과 카탈로그 접미사를 그대로 사용했다.
- [NTN 종합 카탈로그](https://www.ntn-snr.com/sites/default/files/2017-07/en_general_catalogue_ntn_0.pdf) B-8·10·12의 개방형 행과 B-34–37의 미니어처 치수·형번표를 사용했다. 하중은 N으로 통일했다. 온라인 제품표와 수치가 다를 때도 이 PDF 판을 기준으로 삼았다.
- `r`은 최소 모따기 치수, `limRpm`은 그리스 기준 한계 회전수다. 카탈로그에 공개되지 않은 `Dw`·`Z`는 전 행 `null`이며 수치 가정은 0개다. 67 계열 35–50 mm와 세 계열 22·28·32 mm는 이 판의 개방형 대상 목록에서 확인되지 않았다.
- [ISO 15:2017](https://www.iso.org/standard/69977.html) [표 1–3](https://standards.theiteh.com/catalog/standards/iso/c1f2ae43-a237-4d2f-b264-7d75e24fe091/iso-15-2017)의 치수 계열 17·18·19와 비교한다. 673과 683의 폭은 각각 2 mm다.
- 검증 명령은 `node tools/ball_db_check.cjs`와 `node compat_test.js`다.

## 엔진 연결 제안

1. `classic.html`·`index.html`과 추천 워커의 스크립트 로딩에서 `ball-bearings.js`를 `engine.js` 앞에 등록한다. Node에서는 `require('./ball-bearings.js')`로 읽는다.
2. 형번 키로 `SUN_BEARINGS`의 67·68·69 계열을 교체하고 저장 설계 호환을 위해 기존 6000–6004 항목을 유지한다. 형상과 수명에는 새 치수·하중을 쓰고, 제조사와 출처 문자열은 선택 UI에 전달하지 않는다.
3. `sunSupportK`에서 `Dw`·`Z`가 모두 양수일 때만 접촉 강성을 계산한다. 미확인 형번은 기존 기본 강성으로 분기하고 가정을 표시한다. 기존 6802의 NSK 강성 입력을 유지하려면 제조사별 내부 형상임을 밝힌 별도 호환 항목으로 관리한다.
4. 통합 시 6000 계열 저장 설계와 `auto` 선택을 재검증한다. 자동 선택에 추가되는 67 계열은 설계 하중·수명과 회전수 한계까지 충족하는지 확인한다.
