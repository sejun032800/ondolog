# `render/issue/garden/` v3.0.0 — 매거진 틀 `garden` (힙 시안을 슬롯 틀로)

디자이너 시안 `ondolog_hip_v5_green3`(A4 26쪽 · `build.py`가 9월호 한 권을 mm 좌표로 손 배치한 생성기)을 **지금 판(`render/issue/` v2.2.0) 꼴의 슬롯 틀**로 다시 짠 판이다.
엔진 · 계약 · 지면 규칙(슬롯 문법 · 변형 고르기 · 넘침 = 되받기 또는 실패)은 그대로이고 **모양만** 바뀐다.

- 기준: 요청 `design-8-request.md`(ROADMAP r180 R180-1 ~ 7 · r181 R181-1 ~ 12 · MASTER r89 · 계획 `ONDOLOG_magazine_hip_plan.md`) · 시안 `DESIGN_SPEC_hip.md` · `hip.css` · `build.py`
- **지금 판(v2.2.0)은 한 바이트도 바꾸지 않았다.** garden은 `render/issue/garden/` 아래에 따로 있다(H4 PM 승인까지 v2.2.0이 예비)
- 테마 이름 `garden`(옛 `themes/hip.css`와 겹치지 않게 · R181-11)
- 전제: 지면에 JS 0(`data-fit`만 · 렌더러가 잰다) · 외부 URL 0 · ASCII 파일명 · A4 210 × 297mm · `@page{margin:0}`
- 감사: **지면 29종 · 경우 112 × 좌우(펼침 면은 한쪽) × 렌더 PC 흉내 3단(+0 · +3 · +4px/줄) × 서체판 2 = 1,302번 모두 0** · 대체 서체 끼임 0(§11)

---

## 0. 묶음 8 요청 대조 (A1 ~ A9 · 3절 22틀 · A3 새 6종)

| # | 요청 | 결과 | 자리 |
|---|---|---|---|
| A1 | 발행 노트 목록 ≥ 10줄 · "다시 실은 사진" 줄 · 88자 묶은 줄 | **10줄 + 재료 9줄(grid) + 다시 실은 사진 줄**이 들어감(`note-10` · `note-10-rows`) · garden 폭에서 88자 묶은 줄은 **한 줄**이라, 두 줄로 접히는 105자 묶은 줄 최악(`note-10-fold` · `-rows`)을 따로 두고 +4px/줄에서도 0 · 넘치면 overset → 실패. 목록은 재료 · 출처 아래 한 흐름 | `note.html` · §13-3 |
| A2 | 판권 2면(정오 list) · "○○○○년 ○월호" · 서체 출처 줄 | 1면 판권(`one`/`two`) + 2면 정오(`list`/`none`) · 호 번호 0 · **서체 줄은 서체판에 따라 한 줄**(강원교육 현옥샘 출처 포함) | `colophon.html` · `colophon-errata.html` · §4 |
| A3 | 새 6종 | 활자 표지 · 각자의 하루(two/one) · 우리 사이 · 특별 게스트 · 어깨너머 · 협찬(with-image/type-only · 띠 · 테) | §1 |
| A4 | REATIC판 + OFL 대체판 | 서체판 CSS 둘(`fonts-reatic.css` · `fonts-ofl.css`) · **링크 한 줄이 판을 정한다** · REATIC 파일 0 · 두 판 `measure.json` 따로 | §4 |
| A5 | 테마별 판면 값 · 재단 하한 · 사진 위 글자 · 쪽 머리 클래스 | 안쪽 18 · 바깥 13 · 위 14 · 아래 16mm(`measure.json theme`) · 하한 10mm 안 글자 0 · `.run` · `.folio`(지금 판 이름) | §6 |
| A6 | 좌 · 우 꼴 · 펼침 + 1면 변형 | 모든 지면 `html[data-side="L"/"R"]` · 데이트 오프너 `spread-1` · `spread-2` · `single`(지금 판과 같은 1쪽) | §3 · §6 |
| A7 | 엄지 탭 = 섹션 묶음 | 7자리 × 묶음 7 · 코너 → 묶음 대응표 · 자리는 지면마다 박혀 코너가 빠져도 어긋나지 않음 | §5 |
| A8 | 종이 질감 = 합성 | `tools/make_grain.py`(입력 0 · 결정론) · **모든 글자 아래** · 감사 대비가 최악 낱알을 넣어 잰다 | §7 |
| A9 | 사진 보정 값 정정 | 코드 값(검정 22 · 흰 240) 기준 · 틀에는 사진 칸마다 `data-grade` | §8 |
| 3절 | 시안 22틀 → 슬롯 틀 | 23개 파일(판권이 1 · 2면) · "깨질 곳" 표 전부 처리 | §1 |
| 4절 | `measure.json` 전부 다시 | 두 판 · 렌더 PC 흉내 +4px/줄(+0 값은 견본 묶음) · 큰 숫자 글자 상자 좌표 | §10 |

---

## 1. 지면 — 29종 (이름은 지금 판과 같다 · 렌더러가 고르는 파일 이름 그대로)

| 파일 | 지면 | 시안 쪽 | 변형 | 시안에서 바꾼 것(깨질 곳 → 처리) |
|---|---|---|---|---|
| `cover-photo.html` | 표지 · 사진 | 1 | — | 글자 전부 사진 상자 안 · 표제 손 줄바꿈 → 흐름(`text-wrap:balance` · 3줄 안전망) · 이 달의 말 **폭 120mm** · 두 줄 · 이달의 우리 없는 호 줄(`@cover.headlineBy`) · 스티커 0 · 바코드 숫자 0 · "Issue 03" → `@issue.month` · 코너 목록 0(쪽 번호 필드 질문) |
| `cover-type.html` | 표지 · 활자 | — (새) | — | 딥 그린 면 · BM 도현 큰 표제 · 세이지 → 핑크 띠 · 이 달의 말(명조) |
| `contents.html` | 목차 | 2 | `short`(≤ 8) · `long`(9 ~ 18 · 두 단 9줄) | 시안 9줄 고정(18.5mm) → long은 두 단 · 줄별 썸네일 0(필드 질문) · 호 번호 0 |
| `note.html` | 발행 노트 | 3 | `rows`(≤ 5) · `grid`(6 ~ 10) | A1 · 시안의 원형 사진 0(원천 없음) |
| `da-opener.html` | 데이트 아카이브 첫 면 | 4–5 | 꼴 `spread-1` · `spread-2` · `single` × 사진 `with-photo` · `type-only` | 420mm 사진을 두 면에 나눔 · 경로 한 줄 justify → 여러 줄 흐름 · 지역 줄 요약 꼴(v2.2.0 G5) · 제목은 사진 아래 종이 위(사진이 무엇이든 읽힘) |
| `da-timeline.html` | 정류장 | 6–7 | `photos-0 ~ 3` | 손 배치 3곳 → 흐름(정류장 가변 · 렌더러가 면 나눔) · 메모 = 손글씨 · 번호 대신 큰 시각(두 면으로 나뉘어도 어긋나지 않음) |
| `da-places.html` | 장소 · 세 물음 | 8 | — | **지도 0** · 장소 두 단(고르게) → 세 물음 띠가 한 흐름(장소가 늘면 띠가 내려감) |
| `da-article.html` | 두 번째 기사 | 9 · 10 | `hero-photo` · `hero-none` · **`recalled`(새)** | 한 글자씩 흩뜨린 제목(3글자 전제) → 왼쪽 단 흐름(20자 다섯 줄 안) · 그때 그 시절 = GDN 듀오톤 세로 띠 6개 · "AI 캡션" → "AI 정리" |
| `sw-opener.html` | 다정한 말들 첫 면 | 11 | `with-photo` · `type-only` | 사진 없으면 딥 그린 면 |
| `sw-quotes.html` | 인용면 | 12–13 | — | 턴 2 고정 → 가변 · 원문 28pt → 15pt(400자 원문 · 여러 턴) · 짧은 말 묶음 바닥 고정(0개면 빠짐) · 큰 시각 숫자 0(필드 질문) |
| `tm-lead.html` | 이달의 우리 첫 면 | 14 | — | signals 2칸 → 1 ~ 4칸(칸 수에 따라 숫자 140 · 100 · 62 · 44pt) |
| `tm-articles.html` | 소기사 | 15 | `grid-2` · `grid-3` · `grid-4` | 위아래로 쌓고 사진은 원 · 아치가 번갈아 · **빈 사진 자리 0** · 본문 상한 75 · 120 · 250자가 칸에 들어감(R173-1) |
| `dna-figure.html` | 두 사람의 결 숫자면 | 16 | `delta`/`first` × `chat`/`chat-pending` = 4조합 | 숫자는 판면 폭 한 줄(168pt · "100.0"까지) · 바닥 문장 **변형마다** · 배지 · "36종 라벨" 0 |
| `dna-axes.html` | 두 사람의 결 축 비교면 | 17 | — | 닮은 점 · 다른 결을 이 면으로(시안처럼) · 실천 팁 자리 · 한 흐름 |
| `rough-guess.html` | 어림짐작 | 18 | 셈 칸째 빠짐(`payload.measured` 없음) | 타일 높이 40mm 고정 → 내용 높이 격자 · 이름 10자 · 면책 문구 = CSS 딱지(그림 0) |
| `photo-break.html` | 사진 한 장 | 19 | `land` · `port` | 큰 날짜 0(필드 질문) · 캡션 줄 |
| `appendix-calendar.html` | 부록 달력 | 20 | — | 재단 A5 세로 · 6주 달 · 사귄 날 없을 때 안내 |
| `appendix-postcard.html` | 부록 엽서 | 21 | — | **148 × 105mm** · 1 ~ 2장 · 엽서 번호 CSS 카운터 |
| `next.html` | 다음 달 | 22 | — | 큰 "월" 숫자는 아래에 붙고 목록은 위에서 흐름(기념일 4줄 + 열 코너 3줄에서도 겹침 0) |
| `colophon.html` | 판권 | 23 위 | `one` · `two` | A2 |
| `colophon-errata.html` | 정오 | 23 아래 | `list` · `none` | A2 |
| `league-board.html` | 연애리그 별지 1 | 24 | `chat` · `chat-pending`(새) | 주마다 4칸 고정 → 4 · 5칸 · 카드 이름은 아래 줄 전체 폭(오른쪽 안내와 겹침 0) · "채팅 반영 전" 문장을 변형으로(R178-4 문구 대체표 → 틀) |
| `league-report.html` | 연애리그 별지 2 | 25 | — | 변동 해설 세 단(아래가 열림) → 한 흐름의 줄 · 수용 높이 `room` |
| `back.html` | 뒤표지 | 26 | 사진 없음(사진 틀째 빠짐) | 호 번호 · 날짜 줄 0(R181-8) |
| `setlog.html` | 각자의 하루 | — (새) | `two` · `one` | 1 · 2면(조각째) · 기록 글 = 손글씨 |
| `interview.html` | 우리 사이 | — (새) | — | 1 · 2면 · 1면 = 앞 문항부터(렌더러) · 근거 줄 표식 "AI 정리" |
| `guest.html` | 특별 게스트 | — (새) | — | 방명록 두 단 · 글째 되받기 · 글이 모두 빠지면 면째 빠짐(렌더러) |
| `over-shoulder.html` | 어깨너머 | — (새) | — | 세이지 타일 · 칸 수 가변 |
| `sponsored.html` | 협찬 | — (새) | `with-image` · `type-only` | 먹 띠 · 지면 테 · 고딕만 · 탭 없음 |

**슬롯 경로는 지금 판과 하나도 다르지 않다**(새 필드 0). 위치만 바뀐 것: 두 사람의 결 `payload.strengths` · `payload.complements`(숫자면 → 축 비교면 · 같은 코너 봉투).

---

## 2. 슬롯 표시 — 지금 판 README §2 그대로 + 넷

`data-slot` · `data-src` · `data-repeat`(첫 자식이 틀) · `data-optional`(안의 슬롯이 전부 비면 요소째) · `data-if` · `data-variant`(같은 부모 아래 형제 한 묶음) · `data-width` · `data-margin` — 뜻 · 처리 순서(variant → repeat → if → optional → width) 모두 같다. `tools/resolve.js`는 지금 판 파일 그대로다.

| 새 표시 | 자리 | 뜻 · 렌더러가 할 일 |
|---|---|---|
| `html[data-side="L"/"R"]` | 모든 지면 | **쪽 짝**. 왼쪽 면 L(바깥 = 왼쪽) · 오른쪽 면 R. 렌더러가 쪽 번호로 넣는다(H3). 틀의 기본값은 견본용 |
| `<link data-fontset href="../fonts-ofl.css">` | 모든 지면 머리 | **서체판**. REATIC 허락 뒤 `fonts-reatic.css`로 바꾼다(§4) |
| `<img data-grade="grade"/"gdn"/"gdnn"/"none">` | 사진 칸마다 | 그 칸의 보정 종류(§8). 보정은 렌더러가 한다(H2) |
| `data-fit` | 고정 글자 3곳(표지 · 활자 표지 `ONDOLOG` · 목차 `CONTENTS`) | **JS 아님 — 렌더러가 재서 쓴다**(R181-7). ① 한 줄로 두고 글자 폭이 상자 폭에 맞는 크기를 구한다 ② 그 크기가 요소의 `--fit-max`보다 크면 상한으로 두고 남는 폭을 자간으로(글자 수로 나눔) ③ `font-size` · `letter-spacing`을 인라인으로 쓴다. 데이터 칸에는 없다(넘치면 되받기 / 실패) |

`data-margin` 쓰임(판면 밖이 정위치): 활자 표지의 제호 줄 · 바닥 줄(표지 가구 · 재단 하한 10mm 안쪽).

---

## 3. `data-variant` — 바뀐 것만 (나머지는 지금 판 §3 그대로)

| 지면 | 변형 | 고르는 기준 |
|---|---|---|
| `da-opener.html` | 묶음 ① 꼴 `spread-1` · `spread-2` · `single` / 묶음 ② `with-photo` · `type-only` | ① **새** — 오프너가 왼쪽 면에서 시작하고 다음 면이 남으면 펼침(두 면 · `spread-1` 다음 `spread-2`) · 아니면 `single`(지금 판과 같은 1쪽). ② 지금 그대로(`@da.openerPhoto` 유무) |
| `da-article.html` | `hero-photo` · `hero-none` · **`recalled`** | **새** — `recalled: true`이고 사진이 있으면 `recalled` · 사진 0이면 `hero-none`(그때 그 시절 배지는 `data-if`) · 아니면 지금 그대로 |
| `league-board.html` | **`chat`** · **`chat-pending`** | **새** — `payload.chatApplied` false → `chat-pending`(머리 줄 · 바닥 줄 문장). 지금 렌더러의 문구 대체표(R178-4)를 이 변형이 대신한다 |
| `dna-figure.html` | `delta`/`first` · `chat`/`chat-pending` | 지금 그대로 — 단 `chat` · `chat-pending` 묶음이 **두 곳**(숫자 칸 · 바닥 문장). 같은 이름이라 같은 고르기 함수로 둘 다 고른다 |

---

## 4. 서체판 — REATIC판 · OFL 대체판 (A4)

| 역할 | 서체 | 파일 | 라이선스 |
|---|---|---|---|
| ① 제목 | BM 도현 | `BMDoHyeon.ttf` | 우아한형제들 글꼴 정책(`LICENSES/BM_DoHyeon_LICENSE.txt`) |
| ② 숫자 · 영문 좁은 폭 `Garden Narrow` | REATIC Narrow · NarrowBold · NarrowLight **또는** Saira Garden Light · Regular · Bold | REATIC: 압축에 없음 / `SairaGarden-*.ttf` | REATIC: 리틱인더스트리(서면 허락 전) / Saira: **SIL OFL 1.1**(`LICENSES/Saira_OFL.txt`) |
| ② 숫자 · 영문 넓은 폭 `Garden Wide` | REATIC Wide · WideBold **또는** Michroma | REATIC: 압축에 없음 / `Michroma-Regular.ttf` | Michroma: **SIL OFL 1.1**(`LICENSES/Michroma_OFL.txt`) |
| ③ 본문 · 라벨 · 온도록의 말 | Pretendard 400 · 500 · 600 · 700 · 800 | `Pretendard-*.otf` | SIL OFL 1.1(`LICENSES/Pretendard_LICENSE.txt`) |
| ④ 대화 원문 | KoPub바탕 Light · Medium | `KoPubBatang-*.ttf` | KoPub 서체 약관(`LICENSES/KoPub_LICENSE.pdf`) · 고치지 않은 원본 |
| ⑤ 메모 원문 | 강원교육 현옥샘 | `GangwonEduHyeonokTMedium.ttf` | 강원교육 서체 안내(출처 표기 권장 → 판권 서체 줄에 적음) |

- **판 바꾸기 = 링크 한 줄.** 두 서체판 CSS가 **같은 이름**(`Garden Narrow` · `Garden Wide`)에 파일을 건다. `garden.css`의 역할 변수(`--f-narrow` · `--f-wide`)는 이름만 가리킨다. 판권 서체 줄도 서체판 CSS가 고른다(`.fs-ofl` / `.fs-reatic` 중 하나만 보임).
- **REATIC은 실제 쓰는 5개만**: NarrowLight · Narrow · NarrowBold · Wide · WideBold(시안이 선언만 한 Light · Regular · Bold · WideLight 제외). 허락 뒤 `fonts/`에 이 5개를 넣고 링크를 바꾼다.
- **대체 서체 고른 까닭**
  - Saira(Omnibus-Type) — 둥근 사각 꼴이 REATIC Narrow와 같은 계열. 가변 서체에서 폭 112.5 · 굵기 250 / 350 / 480을 뽑아 고정 판 셋으로(`tools/make_ofl_instances.py` · 원본 google/fonts `ofl/saira`). 숫자 열 폭이 REATIC Narrow의 0.98배이고, REATIC의 세 굵기가 모두 가벼워 그에 맞췄다. Reserved Font Name이 없어 고친 판 배포가 되며, OFL 3조대로 고친 판도 OFL이다(이름 "Saira Garden").
  - Michroma(Vernon Adams) — 넓은 기하 꼴(제호 · 킥커 · 띠). 한 굵기라 700 자리에도 같은 파일을 걸어 가짜 굵게를 막았다. REATIC Wide보다 좁아 제호는 `data-fit` 자간으로 폭을 채운다.
  - (검토하고 뺀 것: Syncopate — google/fonts에서 Apache 라이선스라 "OFL만" 조건 밖)
- **세로 글자 상자를 못 박았다.** 모든 글꼴의 `@font-face`에 `ascent-override` · `descent-override`(각 글꼴 hhea 값 · 두 서체판은 88% / 12%로 같게). 두 판의 줄 상자 · 큰 숫자 글자 상자 자리가 같고, 렌더 PC(Windows)에서 글자 상자가 커지던 일(묶음 7 G2)도 글꼴 값으로 고정된다.

---

## 5. 쪽 머리 · 쪽 번호 · 엄지 탭 (A5 · A7)

- 쪽 머리 `.run`(코너 이름 · 기간) · 쪽 번호 `.folio`(`.n` 번호 + `.m` 띠 "ONDOLOG — N월호") — **지금 판 이름 그대로**(시안 `.rh`). 위 · 아래 **10.6mm**(시안 7mm는 재단 하한 10mm 안이라 옮김). 오른쪽 면은 좌우가 뒤집힌다.
- 쪽 번호 값은 지금처럼 렌더러의 `@page`("0 4" 꼴 · §11 ⑦). 띠의 영문 달 이름은 필드 질문(§12).
- **엄지 탭 = 섹션 묶음 7자리**(28mm 간격 · 40 ~ 208mm · 바깥 가장자리 0 ~ 9mm 막대). **글자를 넣지 않았다** — 재단 하한 10mm 안에 글자를 둘 수 없고, 10 ~ 13mm 띠에 두면 판면 글자와 0.3mm로 붙는다. 묶음은 자리 + 색으로 가른다.

| 자리 | 묶음 | 코너 · 지면 | 색 |
|---|---|---|---|
| t0 (40mm) | 기록 | 데이트 아카이브(오프너 오른쪽 면 · 1면 · 정류장 · 장소 · 기사) | 딥 그린 |
| t1 (68mm) | 말 | 다정한 말들(첫 면 · 인용면) | 먹 · 어두운 면에서 연핑크 |
| t2 (96mm) | 우리 | 이달의 우리(첫 면 · 소기사) · 각자의 하루 · 우리 사이 | 올리브 |
| t3 (124mm) | 손님 | 특별 게스트 | 핑크 |
| t4 (152mm) | 결 | 두 사람의 결(두 면) · 어림짐작 · 어깨너머 | 세이지 |
| t5 (180mm) | 부록 | 부록(달력 · 엽서) | 회갈색 #B7A79C |
| t6 (208mm) | 끝 | 다음 달 · 판권 · 정오 | 먹 2 |
| 없음 | — | 표지 2 · 목차 · 발행 노트 · 사진 한 장 · 협찬 · 뒤표지 · 별지(별지 꼬리표가 따로 · 연핑크 막대 40 ~ 100mm) | — |

자리는 지면 파일에 박혀 있다(`<div class="tab t2">`) — 코너가 빠진 호에서도 다른 탭이 움직이지 않는다. 13코너 → 7묶음 대응표는 묶음 8 견본 압축의 `tab_map_batch8.md`에도 있다.

---

## 6. 판면 · 재단 하한 · 좌우 · 사진 위 글자 (A5 · A6)

| 값 | mm | px(96dpi) | 자리 |
|---|---|---|---|
| 안쪽 · 바깥 · 위 · 아래 | 18 · 13 · 14 · 16 | 68.0 · 49.1 · 52.9 · 60.5 | `garden.css :root --in --out --top --bot` · `measure.json theme.safeMm` |
| 판면 L(왼쪽 면) | x 13 ~ 192 · y 14 ~ 281 | 49.1 ~ 726.0 · 52.9 ~ 1062.5 | `theme.safePx.L` |
| 판면 R(오른쪽 면) | x 18 ~ 197 | 68.0 ~ 744.9 | `theme.safePx.R` |
| 재단 안전 하한(렌더러 상수) | 바깥 · 위 · 아래 10 | 37.8 | 테마와 무관 · 이 안의 글자 0(허용 요소도 예외 없음) |

- **판면 밖 허용 요소**(지금 판 §6과 같음): `.run` · `.folio` · `.ph` 안 · `[data-margin]`. 렌더러 `page_audit` safe 판정을 **테마 판면 값 + 좌우**로 바꾸면 garden이 그대로 통과한다(아래 §12 ①).
- **사진 위 글자** — 판면 밖(가장자리 · 위 여백)에 놓이는 사진 위 글자는 **사진 상자(`.ph`) 안**에 둔다(표지 · 다정한 말들 첫 면 · 엽서 · 소기사 사진 캡션 · 데이트 오프너 머리). 사진 위 글자는 늘 흰 · 아이보리 글자 + 먹 / 딥 그린 덮개 한 겹(`.shade` · 사진이 밝아도 읽힘). 판면 안의 큰 제목은 사진 밖 종이 위에 둔다(데이트 오프너 · 기사).
- **좌우**: 모든 지면이 두 꼴을 갖는다(`html[data-side]` · 감사는 모든 경우를 L · R 둘 다). 사진이 바깥 가장자리로 붙는 지면(기사 히어로)은 거울로 뒤집힌다.
- **펼침**: 데이트 오프너만 두 면(시안 4–5쪽). 사진 하나를 420mm로 깔고 오른쪽 면은 −210mm에서 이어 붙인다. 짝이 안 맞으면 `single`(1쪽 · 지금 판 쪽 수와 같다).

---

## 7. 종이 질감 (A8)

- `textures/grain.png` = `tools/make_grain.py`가 만든다(입력 0 · 시드 고정 · 다시 돌려도 바이트가 같음). 600 × 600px RGBA · 60mm 타일 · 회색 30 ~ 250 · 알파 0 ~ 33(/255) · 낱알 30% 알파 0 · 드문 굵은 잡티(2 × 2).
- 층: **`body::before` · z 0 — 모든 글자 아래**(시안은 맨 위 z 60). 색 면(띠 · 별지 바탕 · `.field`)은 z −1로 질감 아래. 사진 위에는 사진 상자 안 덮개(`.ph::after`)로 한 번 더 얹는다(사진 위 글자는 대비 검사 밖).
- 불투명도 0.9 → 실제로 덮는 양은 최대 33/255 × 0.9 = **11.6%**.
- **대비 검사가 질감을 넣는다**: 바탕 = 글자 아래 실제로 깔린 색(상자 색 · 그라데이션 각 색) 각각에 최악 낱알 둘(회색 30 · 250)을 11.6%로 섞은 색 → 그중 가장 낮은 대비가 3.0 이상이어야 통과(`tools/check.py contrast` · `measure.json theme.grain`). 렌더러 대비 검사에 같은 값을 넣으면 된다.
- 이 규칙 때문에 바꾼 색: 회색 글자 `#857F77 → #6F6962` · 별지 그라데이션 `--gDark` 밝은 끝 `#8A9876 → #566F40` · 어림짐작 알약 `--gPill` 끝 `#7E8C69 → #5E7244` · 어두운 면 보조 글자 `#DCD8CC`(밝은 낱알을 넣고도 3.0 이상).

---

## 8. 사진 보정 (A9)

- 보정 자체는 렌더러 일(H2 · 순서 · 시드는 개발이 정함). 틀에는 **사진 칸마다 보정 종류**만: `<img data-grade="…">`

| 값 | 뜻(시안 `scripts/photos.py`) | 쓰는 칸 |
|---|---|---|
| `grade` | 긴 변 1700px · 채도 0.8 · **검정 22 · 흰 240**(규격서의 14 · 236은 틀림 → 코드 값이 기준) · 따뜻함 R 1.03 · B 0.94 · 대비 1.06 · 잡티 σ5 | 대부분 |
| `gdn` | 듀오톤 먹 → 딥 그린(0.42) → 세이지(0.7) → 연핑크(0.9) → 아이보리 | 그때 그 시절(`recalled`) 띠 |
| `gdnn` | 듀오톤 먹 → 딥 그린(0.5) → 올리브(0.8) → 핑크(0.93) → 연핑크 | 다정한 말들 첫 면 · 뒤표지(어두운 면) |
| `none` | 보정 안 함 | 협찬 이미지(운영자가 넣은 그림) |

- 규격서 정정본은 묶음 8 견본 압축의 `DESIGN_SPEC_hip_A9.md`(§4 한 줄만 바뀜).

---

## 9. 견본 · 합성 그림

- `images/sample/` 17장은 전부 `tools/make_samples.py`가 도형 · 그라데이션 · 잡음으로 그린 그림(실제 사진 0 · 입력 0 · 결정론). 시안 사진 18장 · 보정본 · 스티커 `st_*.png` · 시안 본문 글(9월호 · 시험 커플 이름)은 틀 · 견본 · 확인 그림 어디에도 없다(R180-4).
- 견본 글자의 이름은 세준 · 서영 · 늘봄(v1.2.4부터 쓰는 합성 이름).
- 스티커는 쓰지 않았다(선택 사항). 시안의 둥근 글자 딱지(어림짐작 면책 · 엽서 번호)는 그림이 아니라 CSS 원이다.
- `images/sample/`은 렌더 결과에 들어가면 안 된다(지금 판과 같음).

---

## 10. 높이 — `measure.json`(OFL판) · `measure.reatic.json`(REATIC판)

**키 이름 · 식이 지금 판 `measure.json`과 같다**(`timeline` · `quotes` · `article` · `v2.setlog` · `v2.interview` · `v2.guest` · `v2.league-report` · `v2.note` · `v2.colophon-errata` · `validation`). 렌더러가 읽는 코드를 바꾸지 않고 파일만 바꿔 읽으면 된다. 새로 더한 키: `fontset` · `theme`(판면 · 하한 · 질감) · `conditions.emulation` · `glyphBoxes`.

- 원문 서체가 마루부리 → **KoPub바탕(대화) · 강원교육 현옥샘(메모 · 셋로그)**이라 높이표를 **전부** 다시 쟀다.
- **렌더 PC 흉내가 값 안에 들어 있다**: 상자 높이를 잴 때마다 글자를 담은 블록마다 줄 수 × **4px**를 더한 뒤 잰다(`--grow 4` · 묶음 6 ~ 7 env3과 같은 방법). 줄 수 표는 줄바꿈만 세므로 흉내와 무관. 흉내 없는 디자인 환경 값(`--grow 0`)은 견본 묶음 `measure_design_grow0.json`.
- **두 서체판 값이 같은 칸 · 다른 칸**: 원문 칸(KoPub · 현옥샘 · Pretendard)은 두 판이 같고, 숫자 칸만 다르다(두 판의 세로 글자 상자를 88/12로 맞춰 줄 높이는 같음). 비교는 견본 묶음 `measure_compare_batch8.md`.
- **큰 숫자 글자 상자**(`glyphBoxes` · R171-1): 큰 숫자마다 글자 상자 위 · 아래, 줄 상자, 위 · 아래 가장 가까운 글자까지의 여유, 렌더 PC 차이 3px를 뺀 여유(`margin3`). 모든 큰 숫자를 **줄 높이 1 이상**(= 글자 상자)으로 두어 글자 상자가 줄 밖으로 나오지 않는다. 감사(`overlap`)는 32px 이상 글자의 글자 상자를 위아래 3px 키워 잰다.
- 렌더 PC에서 다시 잰다: `python render/issue/garden/tools/measure.py`(같은 도구 · 같은 흉내 규칙). 렌더 PC 값이 들어오면 흉내는 `--grow 0`으로 끈다.

---

## 11. 감사 — `tools/check.py`

| 판정 | 뜻 |
|---|---|
| overflow | 종이 밖 상자(사진 · 색 면 제외) |
| overset | 위 · 아래가 박힌 상자의 내용이 상자보다 큼(판면 초과 — 렌더 실패 대상) |
| safe | 판면 밖 글자 — 좌우 면 판면 값으로 |
| floor | 재단 하한 10mm 안 글자 — 허용 요소도 예외 없음 |
| tiny | **6.45pt(8.6px) 미만** 글자(R181-9) |
| contrast | 질감 최악 낱알을 넣은 대비 3.0 미만(사진 위 글자 제외) |
| overlap | 서로 다른 글자 요소의 **글자 상자**(ascent · descent) 겹침 · 32px 이상 숫자는 ±3px |
| leak | 실제로 쓰인 글꼴이 웹 글꼴이 아님(시스템 대체 서체 끼임 · CDP `getPlatformFontsForNode` · 지면마다) |

```
python3 tools/check.py --leak                                   # OFL판 · 112경우 × L · R × +0 · +3 · +4px/줄
python3 tools/check.py --fontset reatic --leak                  # REATIC판(허락 뒤 fonts/에 5개를 넣고)
python3 tools/check.py --png _preview note-10 contents-long-18  # 고른 경우 미리보기
```

경우 목록은 `tools/cases.py`(최장 · 최다 · 빈 값 · 변형 조합 · 긴 이름 10자 · 3자리 숫자 · 20자 제목 · 상한 글자 수). 렌더러가 **되받기**로 처리하는 넘침(인용 대화가 한 면을 넘음 · 엽서 0장 · 인터뷰 문항이 한 면을 넘음 · 리그 해설 3개가 모두 최장 등)은 경우에 넣지 않고 `measure.json` 식으로 판정한다 — 틀은 "한 면에 들어가는 만큼"이 감사 0이다.

**결과(이 판 · 디자인 환경)**: OFL판 · REATIC판 모두 **0**(판마다 651번) · 대체 서체 끼임 0. 쓰인 글꼴: BM DoHyeon · Pretendard(400 ~ 800) · KoPubBatang · GangwonEduHyeonokT Medium + Saira Garden · Michroma(OFL판) / REATIC Narrow · Narrow Light · Wide(REATIC판).

---

## 12. 렌더러가 할 일 (개발 · H3) 과 필드 질문

### 렌더러 (틀 밖)
1. `page_audit` safe 판정을 **테마 판면 값 + 좌우**(`measure.json theme.safePx[L|R]`)로 · 재단 하한 10mm 상수(허용 요소 포함 전부) · 글자 하한 6.45pt · 대비 검사에 질감 값(`theme.grain`)
2. 쪽 짝 계산 → `html[data-side]` 넣기 · 데이트 오프너 꼴 고르기(`spread-1/2` · `single`)
3. 변형 고르기 셋 더하기: `da-article` `recalled` · `league-board` `chat`/`chat-pending` · `da-opener` 꼴(§3)
4. `data-fit` 재기(§2) · `data-grade` 보정(H2)
5. 서체판 링크 고르기(지금은 늘 `fonts-ofl.css`) · 렌더 PC에서 `measure.json` 다시 재기
6. `@da.records` 문자열의 "AI 캡션" → **"AI 정리"**(R180-6 · 렌더러가 조립하는 문자열 · 틀의 견본 글자는 이미 바꿈)
7. `@colophon.fonts`는 garden에서 쓰지 않는다(서체 줄은 서체판이 고르는 고정 문구) · `@colophon.typeset` 값을 "틀 garden v3.0.0"으로

### 필드 질문 (그리지 않음)
| # | 자리 | 질문 |
|---|---|---|
| Q1 | 쪽 번호 띠 · 쪽 머리 | 이번 달 영문 이름(시안 "ONDOLOG — SEPTEMBER 2026") — 렌더러가 `@issue.month`에서 계산할 수 있는가. 지금은 띠 = "ONDOLOG — `@issue.month`"(9월호) |
| Q2 | 목차 | 줄별 동그라미 썸네일(코너 대표 사진) |
| Q3 | 다음 달 | 윗줄 숫자 셋(31일 · 일요일 4번 · 기념일 1) — `@next.monthLine`을 나눈 칸 |
| Q4 | 어림짐작 | 08 이 달의 어림짐작의 숫자(89%)를 문장과 따로 — 지금은 `monthlyTopic.text` 한 문장 |
| Q5 | 사진 한 장 | 위 큰 날짜(09.25) — 지금은 캡션 줄이 날짜를 싣는다 |
| Q6 | 표지 | 코너 목록 + 쪽 번호(시안 오른쪽 아래 4줄) |
| Q7 | 모든 지면 | 쪽 좌우 · 탭 순번 — 렌더러가 계산해 넣을 값(`data-side`는 이 판에서 정함 · 탭 자리는 지면에 박혀 필드 불필요) |
| Q8 | 다정한 말들 | 대화마다 큰 시각 숫자(시안 09:20 · 18:02) — `attribution.at`을 "09:20" 꼴로 |
| Q9 | 쪽 번호 | 값 꼴 "0 4"(§11 ⑦) → garden은 "04"가 시안 꼴 — 테마별로 바꿀지 |

---

## 13. 파일 — 80개

| 자리 | 개수 | 파일 |
|---|---|---|
| `(루트)` | 6 | `README.md` · `garden.css` · `fonts-ofl.css` · `fonts-reatic.css` · `measure.json` · `measure.reatic.json` |
| `pages` | 29 | §1 표 |
| `tools` | 8 | `check.py` · `cases.py` · `measure.py` · `sample.py`(견본 호 PDF) · `resolve.js`(지금 판 그대로) · `make_grain.py` · `make_samples.py` · `make_ofl_instances.py` |
| `fonts` | 13 | `Pretendard-Regular/Medium/SemiBold/Bold/ExtraBold.otf` · `BMDoHyeon.ttf` · `KoPubBatang-Light/Medium.ttf` · `GangwonEduHyeonokTMedium.ttf` · `SairaGarden-Light/Regular/Bold.ttf` · `Michroma-Regular.ttf` · **REATIC 0** |
| `fonts/LICENSES` | 6 | `Pretendard_LICENSE.txt` · `BM_DoHyeon_LICENSE.txt` · `KoPub_LICENSE.pdf` · `GangwonEdu_LICENSE.txt` · `Saira_OFL.txt` · `Michroma_OFL.txt` |
| `textures` | 1 | `grain.png` |
| `images/sample` | 17 | 합성 견본(§9) |

지금 판에서 쓰지 않게 된 것: 마루부리(원문 서체) · `base.css` · `themes/*`(garden은 테마 하나라 `garden.css` 한 파일).

---

## 14. 시안에서 일부러 바꾼 것 (디자인 판단)

| 시안 | garden | 까닭 |
|---|---|---|
| 쪽 머리 · 쪽 번호 위 · 아래 7mm | 10.6mm | 재단 하한 10mm(R181-4) |
| 엄지 탭 7 × 26mm + 세로 글자 | 9 × 26mm 막대 · 글자 0 · 묶음 색 | 재단 하한 · 판면 글자와 붙음 |
| 질감 맨 위(z 60) | 모든 글자 아래 | 대비 검사가 질감을 모름(A8 ①) |
| 회색 #857F77 · gDark 밝은 끝 · gPill 끝 | 한 단 진하게 | 질감 최악 낱알을 넣은 대비 3.0 |
| 큰 숫자 줄 높이 .78 ~ .82 | 1 | 글자 상자가 줄 밖으로 나오지 않게(R171-1) |
| "AI" · "AI 캡션" · "AI 해설" · "AI 질문" | "AI 정리" 하나 | R180-6 |
| 결정론 고정 문장(데이트 첫 문장 등)에 AI 표식 | 표식 없음(고딕만) | 렌더러 고정 틀 문장이지 AI가 쓴 문장이 아니다 |
| 제목 강조 줄만 핑크/그린 | 제목 한 색 | 슬롯 값의 줄을 틀이 고를 수 없다(손 줄바꿈 0) |
| 엽서 148 × 100 | 148 × 105 | R181 |
| 판권 서체 줄 "REATIC" 고정 | 서체판마다 | A4 |
