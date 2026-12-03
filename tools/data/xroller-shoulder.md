# 출력 크로스롤러 베어링 장착 치수 출처

- 기준은 V2 main `41c1827`의 `bearings.js` 111형번이다. 내륜·외륜 어깨 지름, 베어링 폭, 최소 모따기 값을 전 형번에서 확인했다. 단위는 mm다.
- THK 54종의 `innerShoulderD`는 **Shoulder height ds (max)**인 축 어깨 외경 상한이고, `outerShoulderD`는 **Dh (min)**인 하우징 어깨 내경 하한이다. 예를 들어 RA5008의 값은 각각 53.5, 60.5다. 보스의 끼워맞춤 외경은 별도 치수인 베어링 내경 `d`를 따른다. [THK 어깨 설계](https://tech.thk.com/en/products/pdf/en_a18_036.pdf#page=1), [RA 형번표](https://tech.thk.com/en/products/pdfs/en_a18_032.pdf#page=2)
- IKO 57종은 **Mounting dimensions da / Da** 열을 옮겼다. 표에 상한·하한 기호가 없어 THK의 max/min 한계로 해석하지 않는다. CRBFV는 카탈로그의 `r1 min`과 `r2 min`을 별도로 기록했다. 모따기 수치들은 베어링 자체의 최소값이다. [IKO 장착 안내 및 치수표](https://ikont.com/api/directus-asset/0cd50e6b-5a8a-40ef-921b-21b50ae63abc?modified_on=1796152446187#page=7)
- `bearingWidth`는 모델 표의 공칭 폭이다. `mountingLength`는 적용되는 조립 방식의 별도 지침이다. THK 누름 플랜지 방식의 `H=B(+0/−0.1)`와 IKO 비직결형 하우징 보어 깊이 `≥B`를 각각 기록했다. THK의 F·S는 누름 플랜지 안내이며 IKO 비직결형 고정판은 최소 `B/2`가 권장된다. [THK A18-38](https://tech.thk.com/en/products/pdf/en_a18_036.pdf#page=3), [IKO J13–J14](https://ikont.com/api/directus-asset/0cd50e6b-5a8a-40ef-921b-21b50ae63abc?modified_on=1796152446187#page=7)
- RU·CRBFV AT·CRBTF AT는 직접 체결형이다. `mountingHoles`는 볼트 원 지름과 카운터보어 깊이를 보존한다. 이 깊이는 볼트 머리 가공 치수다. RU124·RU148의 X 사양은 내륜 탭 관통이므로 표에 든 표준형/G 내륜 카운터보어와 구분한다. [THK RU A18-23](https://tech.thk.com/en/products/pdfs/en_a18_022.pdf#page=2), [IKO CRBFV J17–J18](https://ikont.com/api/directus-asset/0cd50e6b-5a8a-40ef-921b-21b50ae63abc?modified_on=1796152446187#page=9), [IKO CRBTF J25–J26](https://ikont.com/api/directus-asset/0cd50e6b-5a8a-40ef-921b-21b50ae63abc?modified_on=1796152446187#page=13)

## 미수집 형번

- 어깨 지름·폭·최소 모따기 미수집 형번은 0종이다.
- 별도 축방향 장착 길이를 적용할 수 없는 16종은 `mountingLength: null`과 사유를 기록했다.
  - THK RU 5종은 누름 플랜지 `H` 지침의 예외다. `RU42, RU66, RU85, RU124, RU148`.
  - IKO AT 11종은 직결형 표에 폭과 볼트 가공 깊이가 제시된다. 별도 안착 길이 표 값은 확인되지 않았다. `CRBFV108AT, CRBFV2012AT, CRBFV2512AT, CRBFV3515AT, CRBFV5515AT, CRBFV8022AT, CRBFV9025AT, CRBTF105AT, CRBTF205AT, CRBTF305AT, CRBTF405AT`.
