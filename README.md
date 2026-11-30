# 유성감속기 설계실 V2 (PLANETARY-GEAR-V2)

3D 중심 통합 화면: 추천 제원 · 설계(3D) · 부품 편집 · 전체 항목 · 설계 지도 · 리포트 · 설계 DB.
- `index.html` = V2 화면, `classic.html` = 기존 화면(V2 탭이 그대로 띄움), `viewer3d-v2.js`·`rec-worker-v2.js`·`design-v2.js` = V2 전용
- 계산 엔진·DB는 PLANETARY-GEAR main(2026-11-30)과 동일

---

# PLANETARY-GEAR

유성감속기 설계실 — 실물·실측 데이터 없이 규격식·물리 모델·명시된 가정으로 2단 중공 유성감속기를 설계하고 검증하는 웹사이트.

- 마스터플랜: [docs/MASTERPLAN.md](docs/MASTERPLAN.md) — 구조 결정 알고리즘 (최소 입력 → 전체 치수 → 검증 루프)
- 사이트: `index.html`을 열면 동작 (외부 로드는 cdnjs의 three.js 하나)

## 작업 규칙

- 사이트 수정은 이 저장소에서만, 브랜치 → PR로 올린다
- 커밋 메시지 앞에 작성 주체를 붙인다: `[Claude]`, `[GPT]`
- `engine.js`(계산 엔진)를 바꾸지 않는 변경은 `node compat_test.js` 결과가 cap 10.877603 / static 41.211661 그대로여야 한다
