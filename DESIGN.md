---
version: alpha
name: 유성감속기 설계실 V2
description: >
  소형 2단 유성감속기 선별 · 설계 도구. 어두운 작업 화면 위에 3D 미리보기와
  SolidWorks형 패널. 색 · 글꼴은 지금 사이트(index.html :root) 그대로 두고,
  간격 · 패널 모양 · 밀도 규칙만 정한다.
colors:
  bg: "#17120e"        # 작업 화면 바탕
  chrome: "#14100c"    # 머리줄 · 바닥줄
  pane: "#1c1612"      # 사이드바 · 패널
  inset: "#16110d"     # 패널 안 묶음 상자
  field: "#100c09"     # 입력칸 · 선택칸
  hover: "#241c16"
  selected: "#2a2018"
  line: "#33291f"      # 기본 경계선
  line-soft: "#2a221c" # 표 줄
  line-strong: "#6b4f2a" # 선택 · 강조 패널 테두리
  text: "#ece4d9"
  text-2: "#d8cfc4"
  mute: "#9d9083"
  accent: "#e3a857"
  ok: "#6fcf8f"
  warn: "#e9c05a"
  bad: "#ef6b5b"
typography:
  base:  { fontFamily: "Pretendard, Malgun Gothic, sans-serif", fontSize: 13px, lineHeight: 1.45 }
  small: { fontFamily: "Pretendard, Malgun Gothic, sans-serif", fontSize: 11.5px, lineHeight: 1.45 }
  micro: { fontFamily: "Pretendard, Malgun Gothic, sans-serif", fontSize: 10.5px, lineHeight: 1.3 }
  panel-title: { fontFamily: "Pretendard, Malgun Gothic, sans-serif", fontSize: 14px, fontWeight: 700 }
  section: { fontFamily: "Pretendard, Malgun Gothic, sans-serif", fontSize: 12px, fontWeight: 700 }
  big-number: { fontFamily: "Pretendard, Malgun Gothic, sans-serif", fontSize: 22px, fontWeight: 800 }
  app-title: { fontFamily: "Pretendard, Malgun Gothic, sans-serif", fontSize: 17px, fontWeight: 800 }
spacing:
  0: 0px
  1: 2px
  2: 4px
  3: 6px
  4: 8px
  5: 12px
  6: 16px
  7: 24px
rounded:
  xs: 4px    # 배지 · 진행 막대 · 작은 표시
  sm: 6px    # 입력칸 · 선택칸 · 칩 · 분할 버튼
  md: 8px    # 버튼 · 패널 안 묶음 상자 · 표 틀 · 도구 단추
  lg: 10px   # 떠 있는 패널 · 카드 · 도구 막대
  xl: 12px   # 대화 상자(모달)
  pill: 999px
components:
  input:  { height: 28px, padding: "{spacing.3} {spacing.4}", rounded: "{rounded.sm}", background: "{colors.field}" }
  button: { height: 30px, padding: "{spacing.3} {spacing.5}", rounded: "{rounded.md}" }
  icon-button: { size: 36px, rounded: "{rounded.md}" }
  row:    { height: 28px, padding: "{spacing.2} {spacing.2}" }
  panel:  { padding: "{spacing.5} {spacing.6}", rounded: "{rounded.lg}", border: "1px {colors.line}" }
  inset-box: { padding: "{spacing.4} {spacing.5}", rounded: "{rounded.md}", background: "{colors.inset}" }
  modal:  { padding: "{spacing.5} {spacing.6}", rounded: "{rounded.xl}", border: "1px {colors.line-strong}" }
  header: { height: 52px }
  footer: { height: 28px }
  sidebar: { width: 220px }
  inspector: { width: "380~430px" }
---

# DESIGN.md — 유성감속기 설계실 V2

이 파일은 화면을 고칠 때 지키는 규칙이다. **색 · 글꼴은 지금 사이트 그대로** 두고, 간격 · 패널 모양 · 밀도만 정리한다. 간격 · 모양 규칙은 공개 DESIGN.md 모음(VoltAgent/awesome-design-md, MIT)의 도구형 어두운 화면 세 곳(Raycast · Warp · Linear)에서 **구조만** 참고했다 — 브랜드 색 · 글꼴 · 모양을 베끼지 않는다.

## Overview
- 사용자는 3D로 판단하는 기계 설계자다. 화면 중심은 3D 미리보기, 둘레에 SolidWorks형 패널(왼쪽 부품 트리 · 오른쪽 속성 패널 · 위 도구 막대).
- 기본 화면은 **입력 → 결과 → 근거** 세 단계만. 기능을 덧붙이지 않는다. 새 기능은 기존 패널 안 접기(details)나 탭으로.
- 숫자가 주인공이다. 장식보다 정렬 · 단위 · 판정 색이 먼저.

## Colors
- 위 토큰은 index.html `:root`와 실제 쓰는 값에서 옮긴 것. **바꾸지 않는다.** 새 색이 필요하면 이 표에 먼저 추가.
- 강조(accent)는 선택 · 진행 · 주 버튼에만. 테두리 · 장식에 쓰지 않는다.
- 판정 색 ok · warn · bad는 판정에만 쓰고 항상 글자(합격 · 주의 · 불합격)와 함께 — 색만으로 뜻을 전하지 않는다.
- 높이감은 바탕 단계(bg → pane → inset → field)로 만든다.

## Typography
- 본문 13px, 표 · 보조 11.5px, 단위 · 설명 10.5px. 패널 제목 14px 굵게, 묶음 제목 12px 굵게 강조색.
- 결과 큰 숫자 22px 800 + 단위 11px 흐린 색.
- 숫자 열은 오른쪽 정렬, 이름 열은 왼쪽 정렬.

## Layout
- 기본 단위 4px. 간격은 2 · 4 · 6 · 8 · 12 · 16 · 24px만 쓴다(spacing 토큰). 3 · 5 · 7 · 9 · 10 · 14px 같은 중간값은 새로 만들지 않는다 — 기존 값은 고칠 때 가까운 토큰으로 맞춘다.
- 틀: 머리줄 52px · 바닥줄 28px · 왼쪽 트리 220px · 오른쪽 속성 패널 380~430px · 가운데 3D.
- 간격 위계: 같은 묶음 안 4~8px → 묶음 사이 12px → 패널 안쪽 여백 12~16px → 떠 있는 패널끼리 12px.
- 입력칸 격자: 속성 패널은 2~3열, 열 간격 8px, 줄 간격 6px. 이름 → 칸 → 단위 순.
- 결과 카드 묶음: 3열 격자, 간격 12px.

## Elevation & Depth
- 고정 영역(트리 · 머리줄 · 패널 안 묶음)은 **그림자 없이** 1px 선 + 바탕 단계로 구분.
- 3D 위에 떠 있는 것(속성 패널 · 결과 카드 · 도구 막대 · 대화 상자)만 그림자 하나: `0 8px 24px #0009` 수준. 그림자 종류를 늘리지 않는다.
- 떠 있는 패널 바탕은 살짝 비침(`#1c1612f2`) 허용.

## Shapes
- 둥글기 사다리: 4(배지) · 6(입력칸 · 칩) · 8(버튼 · 안쪽 상자 · 표 틀) · 10(떠 있는 패널 · 카드) · 12(대화 상자). 7 · 9 · 18px는 새로 쓰지 않는다.
- 안쪽 요소는 바깥보다 둥글기가 작거나 같다 (패널 10 안에 상자 8, 상자 안에 칸 6).
- 경계선은 1px. 선택 · 강조만 line-strong 또는 accent 1px 안쪽 테두리.
- 선택된 트리 항목은 오른쪽 패널과 이어지는 탭 모양(지금 구현 유지).

## Motion
- 상태 전환 0.12~0.25s, 진행 막대 0.25s. 튀는 효과 · 반복 애니메이션 없음.
- 긴 계산(재생성 등)은 진행률 막대를 화면에 띄운다.

## Voice & Content Strategy
- 쉬운 한국어. 내부 코드명 · 약어 · 커밋 해시를 화면에 쓰지 않는다.
- 베어링 · 소재 제조사 이름을 화면에 쓰지 않는다.
- 가정값은 "가정"으로 표시하고 근거(출처 또는 사용자 판정)를 한 줄로.
- 결과는 결론 → 근거 순. 지배 부품 · 이용률을 함께.

## Components
- **입력칸** 높이 28px, 안쪽 6 · 8px, 둥글기 6, 바탕 field, 초점 시 accent 1px.
- **버튼** 높이 30px, 안쪽 6 · 12px, 둥글기 8. 주 버튼 하나만 accent 채움, 나머지는 field 바탕 + 1px 선.
- **도구 단추** 36px 정사각, 둥글기 8, 켜짐 = selected 바탕 + accent 글자.
- **분할 선택(세그먼트)** 1px 선 틀, 둥글기 6, 켜짐 = selected 바탕 + accent.
- **표** 줄 높이 약 28px, 머리줄 고정(sticky) · 흐린 글자 · 굵기 600, 줄 구분 line-soft.
- **떠 있는 패널** 안쪽 12 · 16px, 둥글기 10, 1px 선, 그림자 하나, 제목줄(제목 · 닫기) 아래 8px.
- **결과 카드** 큰 숫자 + 단위, 아래 2열 작은 지표. 선택 = accent 안쪽 1px 테두리.
- **판정 배지** 둥글기 pill, 11px, 판정 색 바탕(어둡게) + 판정 색 글자 + 글자 판정.

## Do's and Don'ts
- Do: 간격 · 둥글기는 토큰 값만. 바탕 단계로 높이감. 숫자 오른쪽 정렬. 판정은 색 + 글자.
- Do: 한 패널에 한 가지 일. 고급 항목은 접어서.
- Don't: 색 · 글꼴 바꾸기, 새 그림자 종류, 둥글기 12px 넘는 패널, 알약 모양 주 버튼.
- Don't: 기본 화면에 기능 칸 추가, 제조사 이름, 내부 코드명, 색만으로 판정 표시.
- Don't: 참고 사이트의 브랜드 색 · 로고 · 고유 모양 가져오기.

## 참고
- 규격: google-labs-code/design.md (Apache-2.0, alpha)
- 구조 참고: VoltAgent/awesome-design-md — raycast · warp · linear.app DESIGN.md (MIT), 간격 단위 · 둥글기 사다리 · 그림자 최소화 · 밀도만
