# IMPLEMENT_APP — ink v4.2.7을 온도록 앱(렌더러)에 붙이는 법

대상: 저장소 `render/`를 고치는 개발 세션(Claude Code). 디자인 결과물(이 폴더)이 기존 문서 · 구현보다 앞선다.
이 폴더는 저장소의 **`render/issue/ink/`** 자리에 그대로 들어간다(Proteur가 직접 넣음). 아래는 넣은 뒤의 일이다.

---

## 0. 한눈에

```
엔진(DB · 계약 payload) ──▶ compose.py(지면 순서 · 쪽 짝 · 쪽 수) ──▶ ink_page.py(새 모듈) ──▶ slot_fill.fill() ──▶ Chromium PDF
                                                                    │  data-side · 반복 · 변형 · 빠짐            │
                                                                    └─ check.py AUDIT(넘침 · 판면 · 대비 · 끼임) ◀┘
산출: issue.pdf(글자 PDF · 디지털) · page-NN.jpg · audit.json · compose.json
      + share.pdf(사진 PDF · iPhone 공유용, §7-2) · print.pdf(인쇄용 짝 맞춤, §7-3)
```

garden 테마(`garden_page.py`)와 같은 길이다. **새 테마 이름 `ink`** 하나를 더하고, 지면 폴더 · 복사할 파일 · 감사 값을 ink 것으로 바꾼다.

## 1. 폴더 지도

| 경로 | 무엇 | 작업 폴더로 복사 |
|---|---|---|
| `pages/*.html` | 지면 종류 39장(슬롯 계약 HTML) | 렌더러가 채운 결과만 |
| `ink.css` | 공통 · 좌우 거울 · `.ph` · `.ai` | ✔ |
| `fonts-ink.css` · `fonts/` | 서체판 7가족 11파일 | ✔ |
| `assets/` | 고정 그림 9 + 라이선스 원문 | ✔ |
| `images/sample/` | 견본 사진 29장 — **배포 금지** | ✘ (결과 HTML에 경로가 남으면 실패) |
| `tools/resolve.js` | 미리보기 해석기(garden 파일과 같음) | ✘ |
| `tools/check.py` | 감사 — `AUDIT` JS를 렌더러가 그대로 읽는다 | ✘ |
| `tools/cases.py` · `sample.py` · `slots_measure.py` | 경우 83 · 견본 PDF · 슬롯 표 | ✘ |
| `slots/SLOTS.csv` · `SLOTS.md` · `measure.json` | 슬롯 표 · 용량 | ✘ |
| `README.md` · `CHANGES.md` · `ASSETS.md` · `FIELDS_REQUEST.md` · `COPY_RULES.md` | 설명 | ✘ |

## 2. 렌더러에 더할 것 (`render/`)

### 2-1. `ink_page.py` (새 모듈 · `garden_page.py`를 본떠서)

| 함수 | 할 일 |
|---|---|
| `INK_DIR = HERE/'issue'/'ink'` · `INK_PAGES_DIR` · `INK_ASSETS = ('ink.css', 'fonts-ink.css', 'fonts', 'assets')` | 경로 상수 |
| `set_side(html, side)` | `<html data-side="L|R">`를 쓴다. **`data-native`는 건드리지 않는다**(그린 쪽 · 거울 판단 기준). 틀에 자리가 없으면 멈춘다 |
| `audit_args(side)` | 판면 위아래 10.5mm · 좌우 10mm · 재단 하한 10mm · 글자 하한 6.5pt · 대비 3.0 — `check.py` 상수와 같은 값 |
| `run_audit(page)` | `check.py`의 `AUDIT` 문자열을 읽어 `page.evaluate` · 큰 숫자(32px↑) 겹침은 잉크 확인(`check.py` `ink_overlap` 그대로) |
| `font_leak(page)` | CDP `CSS.getPlatformFontsForNode` — 웹 글꼴이 아닌 글꼴이 쓰이면 실패(garden과 같음) |

### 2-2. `render_issue.py`

```python
INK_THEME = 'ink'
def is_ink(theme): return theme == INK_THEME
def pages_dir_for(theme):  # garden · ink · 지금 판
    return garden_page.GARDEN_PAGES_DIR if is_garden(theme) else ink_page.INK_PAGES_DIR if is_ink(theme) else PAGES_DIR
```
`prepare_work` · `fill_page` · `cover_probe_js`에 garden 분기와 나란히 ink 분기를 둔다. ink 지면은 `<html data-theme>`가 아니라 **`data-side`**가 핵심이다(`ink_page.set_side`).

### 2-3. `compose.py` — 지면 순서 (12월호 = 40쪽)

| 쪽 | 틀 | 쪽 | 틀 |
|---|---|---|---|
| 1 | `cover-photo` | 21 | `guest-q` |
| 2 | `contents` | 22 | `guest-q-b` |
| 3 | `note` | **23** | **`break-days`(500)** |
| 4 | `da-opener` | **24** | **`dna-opener`** |
| 5 | `da-stops` | 25 | `dna-match` |
| 6 | `da-night` | 26 | `dna-traits` |
| 7 | `da-close` | 27 | `dna-hearts` |
| 8 | `sweet-words` | 28 | `rough-guess` |
| 9 | `tm-opener` | 29 | `rough-guess-measured` |
| 10 | `tm-story` | 30 | `league-cards` |
| 11 | `tm-story-dark` | 31 | `league-report` |
| 12 | `tm-story-pair` | 32 | `over-opener` |
| 13 | `break-love` | 33 | `over-stats` |
| 14 | `setlog-opener` | 34 | `sponsored` |
| 15 | `setlog-side-a` | 35 | `sponsored-more` |
| 16 | `setlog-table` | 36 | `appendix-calendar` |
| 17 | `setlog-side-b` | 37 | `appendix-postcards` |
| 18 | `interview`(1회차) | 38 | `next` |
| 19 | `interview`(2회차) | 39 | `colophon-errata` |
| 20 | `guest-open` | 40 | `back` |

- **쪽 짝: 홀수 R · 짝수 L.** 틀의 그린 쪽(`data-native`)과 달라도 된다 — `ink.css`가 거울로 맞춘다.
- `break-days`(쉼 면 · 큰 날수)는 **기념일이 없는 달에도 실을 수 있다**(R187-7) — 기념일 달은 그 기념일 날수(`사귄 지 500일`), 기념일이 없는 달은 **그달 마지막 날 기준 날수**를 싣는다. 자리는 **두 사람의 결 여는 면 바로 앞**(v4.2). 쪽 수를 줄일 때 빠지면 `dna-opener`가 그 자리로 당겨진다.
- 목차(`@toc`)의 쪽 번호는 실제 첫 쪽(두 사람의 결 = 24).
- 쪽 수 상한 **40은 ink 판에만**(r189 · `page_plan`의 ink 분기에서만 36 → 40 · garden 판은 그대로) · 4의 배수 · 줄이는 순서는 README §6-3.
- **거울하지 않는 지면(v4.2.2):** `note` · `dna-match` · `rough-guess-measured` · `league-cards` · `next` · `interview`는 `html[data-mirror="folio"]` — 반대 쪽에 와도 쪽 띠만 뒤집고 내용 배치는 그대로(읽는 순서가 있는 두 단 · WHAT 글자). 렌더러가 할 일은 없다(`data-side`만 쓰면 된다).

## 3. 슬롯 채우기 — `slot_fill.fill()` 그대로

garden 문법과 같다(README §2): `data-slot` · `data-src` · `data-repeat`(첫 자식 = 틀) · `data-optional`(값이 비면 상자째 제거) · `data-if` · `data-variant` · `data-width`. 처리 순서 variant → repeat → if → optional → width.

- 슬롯 이름 = `slots/SLOTS.csv`(출처 열: 고정 문구 · 렌더러 계산 · 계약 · 계약(새 필드) · 두 사람의 사진 · 고정 그림).
- **v4.2에서 없어진 슬롯**은 `COPY_RULES.md` §4. 값이 와도 무시되고, 안 와도 실패하지 않는다.
- 변형 고르기(렌더러 계산): 표지 `photo`/`type` · 정류장 `photos`/`photos-0` · 다정한 말 `many`(3~13)/`few`(1~2) · 우리 사이 `normal`/`long`(normal로 재서 넘치면 long — 한 쪽 2질문 · 답 · 짐작 150자까지 감사함) · 회차 `r4`/`r5` · 두 사람의 결 `chat`/`chat-pending`. · **쉼 면 날수 `d3`/`d4`(v4.2.3): `@breakDays.number`가 1~3자리면 `d3`, 4자리(1000~9999일)면 `d4`** — `d4`는 같은 자리에서 글자 가로 비율만 0.53 → 0.42로 줄여 쪽 안에 든다(감사 경우 `break-days-1000` · `break-days-9999`). 5자리(10000일 · 약 27년)는 틀에 없으므로 **이 면을 빼고 노트에 적지 않는다**(R198-6).

### 3-1. v4.2.1에서 새로 생긴 슬롯 · 변형

| 슬롯 / 변형 | 지면 | 값 |
|---|---|---|
| `@tm.bodyParasA` · `@tm.bodyParasB` | `tm-story` · `tm-story-type` · **`tm-story-dark`(v4.2.2 — `@tm.bodyParas` 대신)** | 본문 문단을 왼 단(A) · 오른 단(B)으로 나눈 것. 나누기 = 글자 수 절반에 가장 가까운 문단 경계(렌더러 계산) |
| `.used2Sep` · `.used2Pre` · `.used2` · `.unit2` | `note` 부록 사진 줄 | 둘째 쓰임(`엽서 2장 · 달력 1장`의 뒤쪽). 하나뿐이면 빈 값 → 빠짐 |
| `.pm`(pendingMark) | `interview` 회차 칸 | 아직 열리지 않은 회차면 `●` · 그 칸 이름이 흐린 회색(#939393)으로 바뀜 |
| `@guest.qIntroLine` | `guest-q` | §5 표 |
| `@errata.firstIssueLine` | `colophon-errata` | §5 표 |
| **`@setlog.col.dayEn`(v4.2.5)** | `setlog-side-a` · `setlog-side-b` 세로 영문 줄 | 그 면 주인이 남자면 `HIS DAY`, 여자면 `HER DAY`. **기록이 많은 사람이 side-a**에 오므로 어느 면에 누가 와도 된다(`.relationLabel`과 같은 사람). 값이 없으면 그 줄만 빠짐(`data-optional`) · 감사 경우 `setlog-side-a-her` · `setlog-side-b-his` · `-noen` |
| **`@guest.howLine2`(v4.2.5)** | `guest-open` "HOW THIS PAGE WORKS" 둘째 문장 | 응답자 3명 이상: `주변인들에게 ‘우리’에 대해 궁금한 점을 선택해 주셨고, 많은 분들이 답변을 남겼습니다.` · **1~2명: `주변인들에게 ‘우리’에 대해 궁금한 점을 선택해 주셨고, 지인이 답변을 남겼습니다.`** 첫째 · 셋째 문장은 고정 문구. 감사 경우 `guest-open-few` |
| `@issue.barcodeDigits` | `back` | §5 표 |
| 변형 `scatter` / `grid` | `guest-open` · `guest-q` · `guest-q-b` | README §6-4 조건표 |
| 변형 `regular` / `compact` | `league-report` 설명 | README §6-4 조건표 |

**Chromium 125 이상**이 필요하다 — `dna-match`가 CSS anchor positioning(`anchor-name` · `anchor()`)으로 아래 절반을 위 글 길이에 붙인다. 지금 렌더 컨테이너의 Playwright Chromium으로 확인했다(그 아래 판에서는 아래 절반이 캔버스 자리 고정값으로 떨어진다 — 겹칠 수 있음).

### 3-2. v4.2.2에서 렌더러가 새로 할 일 (r190)

| 무엇 | 지면 | 렌더러가 할 일 |
|---|---|---|
| **사진 묶음** `data-optional="src"` | `tm-story-pair` · `setlog-side-a/b` · `setlog-table` · `rough-guess-measured` · `appendix-calendar` | 문법 하나를 더한다: `data-optional="src"`인 상자는 **안의 사진(`data-src`)이 하나도 없으면 글자 슬롯이 남아 있어도 상자째 지운다**(사진 · 설명 · 번호 동그라미가 함께 빠짐). 빈 값 `data-optional=""`은 지금 규칙 그대로. 미리보기 흉내는 `tools/resolve.js` 3단계 |
| **높이로 싣기** `data-fit-bottom` | `sweet-words` 글 단 | 그달 값으로 채운 뒤 상자 아래 끝이 `data-fit-bottom`(168mm · 카메라 윗면)을 넘으면 **안의 반복에서 끝 항목부터 통째로 뺀다**(최소 1개 · R190-6). 뺀 말의 개수는 발행 노트 `@note.notUsed`에 `다정한 말들 — 지면 높이를 넘은 말 N개`로 적는다. 흉내는 `check.py` `FITBOX` |
| **O–X 이름표** `@guest.lineTags` | `guest-open` · `guest-q` · `guest-q-b` | 칸 0–6 → `.positionPct` = 칸 ÷ 6 × 100(그대로). 눈금은 30–180mm(25mm 간격)로 넓어졌다. **같은 칸에 둘 이상이면 한 이름표로 합친다**: `.nickname` = 이름을 ` · `로 이은 것, `.relation` = 관계를 같은 순서로 이은 것. 위 · 아래 번갈아 놓기는 틀이 한다(칸 순 정렬만 지키면 이웃 이름표가 겹치지 않는다) |
| 발행 노트 목록 | `note` | v4.2.6에서 바뀜 — 3줄 이하는 H 아래, 4줄부터 A 위에 색을 뒤집어 놓는다(틀이 함). 최악 10줄까지 확인(`note-list10`) |

### 3-3. v4.2.6에서 렌더러가 새로 할 일 (묶음 12)

| 무엇 | 지면 | 렌더러가 할 일 |
|---|---|---|
| **둘째 메모** `.userNotes[1].text` · `.userNotes[1].authorName` | `da-opener` · `da-stops` · `da-night` · `da-close` | 같은 정류장의 둘째 메모와 이름표(`— 세준의 메모`). 없으면 둘 다 빈 값 → 묶음째 빠짐(`data-optional`). 두 메모 합이 README §6-4의 글자 수를 넘으면 둘째를 빼고 발행 노트에 적는다 |
| **물음마다 AI 표시** `.aiMark` | `da-close` `closingQuestions` | AI가 쓴 물음이면 `AI`, 고정 물음이면 빈 값 → 표시만 빠짐. `interview`의 `.aiMark`와 같은 규칙 |
| **정오 변형** `normal` / `long` | `colophon-errata` | 정오가 6건 이상이거나 모두 300자(쪽 이름 포함)를 넘으면 `long`. 첫 호 · 정오 0건은 늘 `normal`. `long`에는 `@errata.firstIssueLine`이 없다. **1,850자를 넘으면 줄이지 말고 멈춰서 운영자에게 알린다** |
| **겹친 원의 항목** | `dna-hearts` | 제목(`.vside`의 첫 div) 뒤에 항목 div를 있는 만큼 놓는다(0~5개). 3개 이상의 작은 꼴 · 0개의 "없음"은 틀이 한다(CSS). 가운데 "닮은 점"도 같다 — 7 · 8개의 작은 꼴은 틀이 한다(v4.2.7). 상자의 class `vmid`를 지우지 않는다. 0개여도 제목 div는 남긴다. 상자의 class `vside vside-a` · `vside vside-b`를 지우지 않는다 |
| **긴 이름** | `dna-hearts` | 할 일 0 — 한글 5자 · 영문 10자까지 확인. 제목은 이름과 "높은 값" 사이에서 저절로 두 줄이 된다 |

`ink.css`에 규칙이 더해졌다(맨 아래 v4.2.6). CSS `:has()`와 `text-wrap: balance`를 쓴다 — 이미 필요한 Chromium 125 이상이면 된다.

## 4. 넘침 · 빈 값

- 원문(대화 · 메모 · 게스트 글 · 답)은 **자르지 않는다**: 넘치면 변형 → 다음 쪽 → 통째로 빼고 발행 노트에 적기(`render_feedback.py` 되받기 최대 2번).
- 사진 칸은 비우지 않는다 — `data-optional`로 칸째 빠지고 글이 흐른다.
- 빈 자리 채움 문구 0(“이번 호 정오 없음” 같은 줄 금지).

## 5. 렌더러가 계산해야 하는 것(손으로 적지 않기)

| 값 | 식 |
|---|---|
| 요일 | 날짜에서(`'월화수목금토일'[date.weekday()]`). 12월호 견본은 손으로 적어 9곳이 틀렸다 |
| 회차 기간 | 질문을 보낸 날 ~ 6일 뒤(`1회차 · 12월 1일 화요일 — 12월 7일 월요일`) |
| 시간대 낱말 | 새벽 3–5 · 아침 6–10 · 낮 11–16 · 저녁 17–20 · 밤 21–2(R185-5 · 밤은 자정을 넘어 2시까지). 표기는 **시각 뒤에 낱말**(`11:20 낮`) |
| 시각 표기 | **24시간제**(`08:10` · `21:40`) — 우리의 세트 로그(15–17쪽) · 연애리그 리포트(31쪽) · 어깨너머(33쪽). 오전/오후 낱말 붙이지 않음 |
| AI 표식 | 배지 글자 `AI` 하나(R188-3). 어림짐작 측정 면(29쪽)만 `AI 정리` |
| 게스트 질문 소개(21쪽) `@guest.qIntroLine` | `질문은 {개수 한글}. 두 사람이 직접 고른 문장입니다. {응답자 수 한글} 분이 모두 답해 주셨습니다.` — 모두가 아니면 `… 중 {n} 분이 답해 주셨습니다.` |
| 첫 호 정오 줄 `@errata.firstIssueLine` | 그 커플의 **첫 호일 때만** `이번 {달}월호는 두 사람의 첫 호라, 바로잡을 지난 호가 없습니다.` · 둘째 호부터 빈 값(줄째 빠짐). 다음 호 약속 문장은 싣지 않는다 |
| 뒤표지 바코드 숫자 `@issue.barcodeDigits` | `YYYYMM` + 그 커플의 호 번호 3자리(`202612` + `001` = `202612001`) — 한 글자씩 repeat |
| 기념일 | 사귄 날 기준 N일(`사귄 지 500일`) · 다음 달 · 달력의 100일 단위 |
| 게스트 서명 | `— {관계} {이름}` |
| 협찬 혜택 | 운영 입력 그대로(“… 10% 할인” — 할인까지 입력받음) |
| 뒤표지 글쓴이 | `글 · {이름A}, {이름B} · 정리 · 온도록` |
| 어깨너머 요일 문장 | `{달}에 오간 대화를 요일별로 나눈 분포입니다. {요일}이 {비율}%로 가장 많았습니다.` |
| 같은 사진의 캡션 | 사진 id 하나에 캡션 하나(두 지면에 실려도 같은 문구) |

## 6. 감사 — 렌더 때 돌리기

`tools/check.py`의 판정(넘침 · 판면 · 재단 10mm · 6.5pt · 대비 3.0 · 겹침 · 대체 서체 · 글자 위를 지나는 선(`cross`) · 빈 표식(`emptymark`) · **그림 · 큰 장식 글자 위의 글자(`over`) · 사진 없이 남은 설명(`orphan`)** — v4.2.2)을 **그달 값으로 채운 결과 HTML**에 돌린다. **감사 위반은 렌더 실패다**(r189 · v4.2.1까지의 "audit.json에 남기기만"은 폐기). 끼임(대체 서체) 검사는 **기본으로 켜져 있다**(v4.2.2 · 끄면 `leaks=not run`으로 찍힌다 — R190-2). 디자인 쪽 기준선:

```
python3 render/issue/ink/tools/check.py --jobs 1   # 86경우 × L/R × +0/+3/+4px → findings=0 · leaks=0 (끼임 검사 포함 · --leak은 이제 기본)
python3 render/issue/ink/tools/sample.py <폴더>   # 견본 다섯 권(12월호 40 · 적은 달 16 · 사진 0 20 · 코너 빠짐 28 · 최대 20)
```

## 7. 산출물 세 가지

### 7-1. `issue.pdf` — 글자 PDF(기본 · 앱 안 보기 · 보관)
Playwright Chromium · `print_background=True` · margin 0 · `prefer_css_page_size` · `wait_until='networkidle'` · ASCII 파일명. 지면마다 따로 찍어 이어 붙인다(`sample.py` `page_pdf`와 같음 — 쪽마다 `data-side`가 다르기 때문).

### 7-2. `share.pdf` — iPhone 공유용 사진 PDF(새로 · Proteur 요청 12-17)
카카오톡 · iPhone 미리보기는 일부 PDF 기능(Type 3 글꼴 · 섞기 모드 · 투명 층)을 다르게 그린다. 공유용은 **쪽마다 이미지로 굳힌 PDF**를 따로 만든다.
- 쪽 이미지: 지면을 **150dpi**(`device_scale_factor` 1.5625 · 1240×1754)로 찍은 JPEG(품질 88 · baseline) — r189
- `img2pdf`로 A4(210×297mm)에 한 장씩
- 글자 선택 · 검색은 안 된다(공유 · 보기 전용). 앱 안 보기와 보관은 7-1

### 7-3. `print.pdf` — 무선 제본 인쇄용(새로 · 12-17 소량 제본 견본)
- 표지를 넘긴 첫 내지는 **오른쪽 면**이다. 그대로 넣으면 짝수 · 홀수가 한 칸씩 밀린다
- 순서: `1 앞표지 · [빈 면] · 2 ~ 39 · [빈 면] · 40 뒤표지` = 42면 · 내지 40면
- 해상도: **300dpi**(`device_scale_factor` 3.125)로 찍어 A4에 — 결과가 업체 업로드 상한 **30MB를 넘을 때만 240dpi**(2.5)로 다시 찍는다(r189)
- 주문서: A4 · 무선(긴쪽) · 1페이지표지적용 · 내지 컬러 양면 · 내지 100g 이상 권장 · 요청 사항 “1쪽 앞표지 · 42쪽 뒤표지 · 2쪽과 41쪽은 의도한 빈 면”
- 재단 여백(도련)이 없는 A4라 끝까지 칠한 면은 1~2mm 잘릴 수 있다. 실물 호를 정식으로 찍을 때는 도련 3mm판이 필요하다(다음 묶음 후보)

### 7-4. 권한 · 크기(PM 결정 r188)
- `share.pdf`의 읽기 권한 = `issue.pdf`와 같다(그 커플 두 사람만).
- `print.pdf`는 **운영자 명령으로만** 만든다. 앱 · 공개 버킷에서 닿을 수 없는 자리에 둔다(앱에 경로를 주지 않음).
- 디지털 PDF(`issue.pdf` · `share.pdf`) 목표 **25MB 이하** — 넘으면 쪽 이미지 JPEG 품질을 먼저 낮춘다(개발 쪽 몫).

## 8. 앱 화면 쪽(참고)

앱(`app/`)은 렌더러를 import하지 않는다(지금 규칙 그대로). 앱이 받는 것은 버킷의 `issue.pdf` · `page-NN.jpg`(첫 장 = `cover_path`)뿐이다. 앱 안 호 보기는 `page-NN.jpg`를 넘겨 보는 방식 그대로 쓰고, “공유” 버튼만 `share.pdf`를 가리키게 하면 된다.

## 9. 넣은 뒤 확인 · 커밋

1. `python3 render/issue/ink/tools/check.py` → 마지막 줄 `findings=0 · leaks=0`
2. `python3 render/issue/ink/tools/sample.py <저장소 밖 폴더>` → `ink_dec2026.pdf` 40쪽 · 23쪽 500 · 24쪽 두 사람의 결
3. `git status`에서 `render/issue/ink/images/sample/`이 올라가지 않는지 확인 — 견본 사진은 저장소에 넣지 않는다(`.gitignore`에 없으면 한 줄 추가)
4. 커밋 예: `render(ink): v4.2.2 틀 반입 — 12월호 수정본 캔버스와 같은 모습(r190)` — 반입은 ink 개발을 시작하는 시점의 가장 새 판 **한 번**(R190-4 · v4.2.0 · v4.2.1은 넣지 않는다)
5. 그다음 위임: `ink_page.py` · `render_issue.py` ink 분기 · `compose` 순서 · `page_plan` 상한 40 · `share.pdf` · `print.pdf`
