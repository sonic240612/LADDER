# 사다리 추첨 (Ladder Draw)

2~20명 참여 가능한 사다리 타기 추첨 웹앱. 이름과 항목을 입력해 사다리를 그리고,
**한 사람만 골라서 결과를 확인**하거나 전체를 한꺼번에 발표할 수 있습니다.

![사다리 타기](https://img.shields.io/badge/version-1.0.0-blue)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](./LICENSE)
[![Vercel](https://img.shields.io/badge/deployed_on-Vercel-black?logo=vercel)](https://ladder-roulette.vercel.app)

**🔗 바로가기**: [https://ladder-roulette.vercel.app](https://ladder-roulette.vercel.app)

라이선스 / 제작자는 문서 맨 아래.

---

## 주요 기능

- **인원 조절** — `−` / `+` 로 2명~20명 (입력값은 항상 실제 사다리에 반영)
- **이름 · 항목 입력** — 입력 즉시 보드 위 칩에 실시간 반영
  - `Tab` 순서: **참가자 1 → 2 → … → N → 항목 1 → 2 → … → N** (이름 전부 → 항목 전부)
- **혼자씩 확인** — 보드의 이름 칩(또는 목록 왼쪽 색점)을 누르면 **그 사람 경로만** 그려지고,
  결과 판독창에 `참가자 → 당첨 항목`이 표시됩니다.
  - 이미 확인한 사람은 칩에 점 표시 + 경로가 옅은 자국으로 남습니다
  - 진행도 카운터 `확인한 사람 / 전체` 표시
  - 항목 칩을 누르면 **역추적**해서 "이 항목은 누가 탔는지" 확인할 수 있습니다
    (하단 당첨에서 출발해 실제 가로줄만 타고 상단 참가자에게 도착)
- **전체 발표** — 모든 경로를 위에서 아래로 그은 뒤 결과 창 표시 (결과 창에서 사람 클릭 → 개별 추적)
- **선택 해제** — 같은 칩 재클릭 / `Esc` / 판독창의 `×`
- **키보드** — `Enter` 전체 발표, `Tab` 이동, `Esc` 해제·닫기
- **사다리 다시 / 초기화** — 배정 초기화 전 확인 창
- **반응형** — 데스크톱(상단 바 + 좌측 탭 셸), 모바일(상하 배치), 인쇄 스타일
- **다크 모드** — 상단 바 토글 버튼, `localStorage` 저장 + OS `prefers-color-scheme` 자동 감지
- **감춤 처리** — `prefers-reduced-motion` 존중

---

## 사용 방법

1. `−` / `+` 로 인원 수 조절
2. 왼쪽 목록에서 **이름**과 **항목** 입력 (`Tab`으로 이름 전부 → 항목 전부 순회)
3. `사다리 다시` 로 패턴 재생성 (배정도 함께 초기화)
4. 이름을 눌러 한 명씩 확인, 또는 `전체 발표` 로 일괄 확인
5. `초기화` 로 전체 데이터 삭제 (확인 창)

---

## 구조

```
LADDER/
├── index.html   # 구조 · 모달
├── style.css    # Material 3 토큰/컴포넌트/레이아웃
└── app.js       # 상태 · 사다리 로직 · 캔버스 렌더링
```

외부 의존성 없음(설치·빌드 불필요). 정적 파일이라 브라우저에서 바로 열거나 정적 호스팅으로 배포합니다.
`index.html`을 열면 됩니다.

---

## 동작 방식

| 단계 | 함수 | 설명 |
|---|---|---|
| 사다리 생성 | `generateLadder` | 행 단위(row-major)로 가로줄을 배치. 같은 행의 인접 가로줄은 중복 금지, 열당 최대 4개. 각 열마다 최소 한 번은 가로줄이 닿도록 보장 |
| 좌표 | `sizeCanvas` / `positionLabels` | 화면 크기·인원수에서 열 간격·행 간격 계산, 칩 위치 배치 (간격이 좁으면 번호 점만, 호버 시 이름 펼침) |
| 경로 계산 | `traceLogical` | `down`: 상단에서 하단으로, `up`: 하단에서 상단으로 **실제 브리지**를 따라 이동 (거울 좌표 아님) |
| 개별 추적 | `select` | 칩 클릭 → 해당 경로만 `anim`으로 그려지고, 완료 시 `commitReveal`이 배정을 확정 |
| 전체 발표 | `runAll` / `animTotalDur` | 참가자마다 `stagger` 간격으로 경로를 그려, 마지막 경로가 끝난 뒤 결과 창 표시 |
| 렌더 | `drawSkeleton` / `paintTrace` | 레일·가로줄은 단일 선(글로우 없음), 선택 경로는 한 겹 굵은 선 + 비드 |
| 결과 반영 | `commitReveal` / `syncRevealed` | `revealed` Map(`참가자 → 당첨 슬롯`) 갱신 → 칩 표시, 판독창 갱신 |
| 역추적 | `ownerOfSlot` | 항목 슬롯 → 소유자 참가자 |

단독 추적 중에는 결과 값을 잠시 `…`로 두고, 경로가 다 그려진 뒤에 공개합니다.

---

## 디자인: Material 3 (light / dark)

- **앱 셸** — 상단 바는 화면 맨 위 전체 너비, 왼쪽 탭은 맨 좌측에 붙은 고정 사이드바. 떠 있는 둥근 카드 없음.
- **플랫** — 테두리·그림자 없음. 구분은 배경 tonal 차이(`surface-container-low` 등)만으로.
- **토큰** — light: `#f8f9fa` 배경 / 흰 카드 / primary `#3f6186`; dark: `#111417` 배경 / primary `#9db8d6`. Pretendard + Material type scale.
- **색상** — 참가자 색상은 황금각 hue + 채도 52%의 파스텔 톤 (UI 점 `68%` 명도, 캔버스 경로 `58%` 명도). 네온 없음.
- **모션** — `prefers-reduced-motion` 존중, 칩 호버 시 이름 펼침.

---

## 라이선스

- **Author**: Sonic ([sonic240612@gmail.com](mailto:sonic240612@gmail.com))
- **GitHub**: [https://github.com/sonic240612/LADDER](https://github.com/sonic240612/LADDER)

## [MIT License](./LICENSE)

MIT License

Copyright (c) 2025 Sonic

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
