# 메인 세션 위임 프롬프트 — `2.0-D6` 디자인 묶음 6 반입 (v2.1.0) · 임시 처리 걷어 내기 · statDeltas · 제작 현황 줄 규칙

> **함께 넣는 파일: `ONDOLOG_render_issue_v2_1_0.zip` · `ONDOLOG_canvas_batch6.zip`** — Proteur가 **풀지 않고** 이 위임서와 같은 폴더(`.claude/state/prompts/phase-7/`)에 넣었습니다.
> 기준: **ROADMAP r170 R170-3 ~ R170-6** · R151-3 · R138 · R152-2 · R161-2 · R162-3 · R164-3 · R165-3 · R166-2 · R166-3 · R162-5 · 압축 안 `render/issue/README.md` §10 v2.1.0 줄 · 디자인 요청서 `design-6-request.md`
> 시작 전에 확인할 것: `DOC_REVISION`이 ROADMAP `2026-12-02-r170` 이상인지, `git log`에 게스트 글 정리 커밋("guest purge inside fn_publish_issue")이 있는지. 아니면 진행 전에 한 줄로 알려 주세요.
> 보관 경로: `.claude/state/prompts/phase-7/m20-d6-dispatch-design-batch6-import.md`
> 작성: PE / 2026-12-02 · 대상: 메인 세션 · 방식: R75 — 한 지시서, 끝에 한 번 보고
> **LLM 0 · 원격 0 · 마이그레이션 0 · 새 패키지 0 · 설정 파일 0 · 커밋 0(사람)**
> 이 컴퓨터(Windows)의 Playwright WebKit ≠ iOS Safari · WKWebView — 실기기 대체 아님

---

## 압축 풀기 (R151-3)

1. 풀기 **전**에 `git status --short`의 ` D` 줄이 0인지 확인합니다.
2. 두 압축을 **저장소 밖 임시 폴더**에 풀고 목록을 만듭니다.
   - render 압축 10개: `measure.json` · `README.md` · `tools/preview.py` · `tools/resolve.js` · `tools/measure.py` · `pages/colophon.html` · **`pages/colophon-errata.html`(새)** · `pages/league-board.html` · `pages/league-report.html` · `pages/note.html`
   - canvas 압축: 보드 `N-R20-Magazine-Input.dc.html` · 화면 14장(K02 · L01~L04 · W01b · W05 각 주석판) · `screens_index_batch6_rows.csv` · `CHANGES_batch6.md` · `CURRENT_batch6_rows.md`
   - 목록이 다르면 멈춥니다.
3. **저장소 쪽 변경 보존 확인**: 덮을 파일마다 `git log -p`로 v2.0.1 반입 뒤 개발이 바꾼 줄이 압축본에 남아 있는지 봅니다. 사라진 것이 있으면 멈추고 보고합니다.
   - `tools/measure.py`: 개발이 넣은 인터뷰 근거 줄 따로 재기 · 판 이름
   - `pages/colophon.html`: 러닝헤드 「판권과 정오」
   - `measure.json`: 렌더 환경판(아래 ②에서 다시 잼)
4. 더하거나 바꾸기만 합니다. 지우는 파일 0 · ` D` 0 · 압축 목록과 바뀐 파일 대조 · zip 커밋 0
5. 맨 위 파일 처리
   - `CHANGES_batch6.md` → `docs/design/nocturne/`
   - `CURRENT_batch6_rows.md` → `CURRENT.md`에 붙이고 rows 파일은 저장소에 두지 않음
   - `screens_index_batch6_rows.csv` → `screens_index.csv`에 붙임(같은 id는 바꿈 · 중복 0)
6. 디자이너 보고 끝의 "넣은 뒤 확인과 커밋" 절은 Proteur가 하지 않습니다. 이 위임의 보고 · 커밋 명령 하나로 갈음합니다(R170-3).

## 범위

**편집 범위**
- 렌더러(`render/*.py`) · 렌더 시험
- **`render/issue/measure.json` · `measure.env.json`**(재측정 · R164-3)
- 엔진(리그 `statDeltas` 계산) · 생성 파이프라인
- 계약(`league_monthly.json` · `colophon.json`)
- **앱 한 곳**: `web/src/features/magazine/productionStatus.ts`(및 그 시험 · smoke 기대값)
- HANDOFF · PROGRESS

**고치지 않는 것**
- 반입한 틀(바이트 그대로) · 다른 지면 · DB · 게스트 웹
- 범위 밖이 필요하면 먼저 보고합니다(R162-5)

## 할 일

### ① 반입 확인

| 확인 | 정상 |
|---|---|
| 지면 수 | 28 → **29**(`colophon-errata` 새) · README §1 판 이름 v2.1.0 |
| 다른 지면 | 틀 바이트 변화 0 |
| `measure.py` | 개발 판 위에 고친 것인지(인터뷰 근거 줄 분리 남음) |

### ② 렌더 PC 재측정 (같은 커밋 · R138)

- `measure.py`를 두 번 돌려 바이트가 같은지 봅니다 · 환경 기록(`measure.env.json`) 다시 쓰기 · 판 이름 v2.1.0
- 디자인 판 대비 바뀐 칸 수와 v2.1.0 대상 칸(정오 · 리그 2면 `room` · 노트 · 리그 1면) 값을 보고합니다.
- 디자이너가 렌더 PC 흉내(+3 · +4px)로 남긴 여유가 **실제 렌더 PC에서도 남는지** 숫자로 봅니다.
  - 디자인 환경 기준: 리그 1면 111px · 노트 10줄 124px · 정오 최악 162px

### ③ 임시 처리 걷어 내기

- **`DEV_TEMP_CSS_A2_LEAGUE` 블록과 그 덧붙임 지우기**(R161-2 · 시험 `TempCssA2` 3건은 "임시 CSS 없음"으로 바꿈)
- **치환표 3개 지우기**: `ATT_LABEL_FIX` · `DEF_LABEL_FIX` · `OVR_NOTE_FIX`(틀이 이제 "애정 확인" · "마음의 탄력" · OVR 안내를 스스로 가짐). 금지 낱말 시험("질투" · "집착" · "멘탈 회복력")은 그대로 통과해야 합니다.
- 틀에 그 문구가 없으면 렌더가 멈추게 했던 검사(`render_issue.py:425` 근처)도 함께 정리합니다.

### ④ 발행 노트 수용량 10 (R165-3 · R166-3)

- `fit_note_lists` 수용량을 **10**으로 올립니다. "다시 실은 사진" 줄이 있을 때도 10입니다(디자인 확인).
- `test_note165.py`를 고칩니다.
  - 실측 수용량을 Chromium으로 다시 고정합니다.
  - **현실 최악 8줄 → 두 경우(그 줄 있음 / 없음) 모두 통과**로 바꿉니다.
  - 9 · 10줄 통과 · 11줄 이상은 같은 이유 묶기 뒤에도 넘치면 실패(자르기 0)입니다.
- R166-3 알려진 한계("다시 실은 사진 줄 있는 호는 7줄")가 풀렸음을 HANDOFF에 적습니다.

### ⑤ 판권과 정오 2면 (R170-5)

- 변형 고르기: `one`(판권만) / `two`(판권 + 정오 면) · 정오 면 `list`(`errata[]` 있음) / `none`
- **채움용 2면**: 쪽 수 맞춤에 판권 여백이 필요할 때 `none` 변형으로 붙입니다. "이번 호에서 바로잡을 내용은 없습니다" + 정정 창구가 들어가며, 이 문장은 수락됐습니다(R170-5).
- 쪽 수 규칙: 채움 순서(사진 한 장 → 판권 여백)와 줄이는 순서 ②(판권 2→1)가 이제 실제로 돕니다. 시험으로 고정합니다.
- 계약 `colophon.json`은 `pages.max` = **2**입니다.
- 정오 최악(`list` · 긴 `errata[]`)이 넘치면 F4 되받기 또는 실패입니다(R152-2 · 자르기 0).

### ⑥ 리그 스탯 ▲▼ — `statDeltas` (R170-4)

- **정의**: 이번 호 1면 스탯(이번 달 마지막 주 · 수축 뒤) − 지난 호 1면 스탯(지난달 마지막 주). 정수로 "▲3" / "▼2"라고 씁니다.
  - **0이거나 첫 호(지난 호 리그 없음)면 빈 값**이고, 칸째 빠집니다.
  - 관측이 없는 스탯 넷은 늘 빈 값입니다.
- 지난 호 값은 **저장된 지난 호 리그 콘텐츠**에서 읽습니다(결정론 · 다시 계산 0). 어디서 읽는지 파일:줄로 적습니다.
- 계약 `league_monthly.json`에 정의 한 줄과 "`statChanges`(시즌 시작 대비 · 2면 해설)와 다른 값"을 적습니다.
- 시험: 증가 · 감소 · 0 · 첫 호 · 관측 없는 스탯 · 지난 호 리그 빠짐 → 빈 값.

### ⑦ 앱 제작 현황 줄 규칙 (R170-6 · 앱 한 곳)

- 어깨너머 · 협찬 줄은 **보이지 않음**입니다.
- 특별 게스트 줄은 **기념일이 있는 달에만**(기념일 판정은 지금 엔진과 같은 함수) 나옵니다.
- 셋로그 · 인터뷰 · 리그 등 나머지는 그대로입니다.
- Vitest · smoke 기대값을 고정합니다. K02 그림 정정은 다음 디자인 기회입니다.

### ⑧ 견본 렌더 (로컬 · 합성 · 저장소 밖)

| 권 | 확인 |
|---|---|
| 시드 11 + 2.0 견본(A1 · A2 · B · C 권들) | 넘침 · 잘림 · 겹침 · 사실 어긋남 0 |
| 리그 ▲▼ 있음 · 첫 호 · 5주 | 임시 CSS 없이 0 |
| 노트 10줄(다시 실은 사진 줄 있음) | 0 |
| 판권 `one` · `two`+`list` · `two`+`none`(채움) · 정오 최악 | 0 |

- **회귀**: 바뀐 지면(판권 · 정오 · 리그 1 · 2면 · 노트) 밖은 HTML 바이트가 같아야 합니다.

## 검증

- 렌더 시험 전체 · jest 단독 · Vitest · `npm run gate` 단독 1회(앱이 바뀌므로) · 남은 임시 폴더 · `__pycache__` · `_preview` 0

## 보고 (한 번)

1. 멈춘 것
2. ① 반입 확인(압축 ↔ 바뀐 파일 · ` D` 0 · 저장소 쪽 변경 보존)
3. ② 재측정 숫자 · 렌더 PC 실제 여유
4. ③~⑦ 파일:줄 · 시험 이름 · 지운 임시 처리 목록
5. ⑧ 견본 표 · 회귀
6. 검증 숫자
7. 커밋 명령: `git add` 경로 하나씩 · 메시지 한 줄 영어 `feat(render): design batch6 v2.1.0 import - colophon 2p, note 10 lines, league flow, statDeltas, drop temp css` · 끝에 `git log --oneline -4` · `git status --short`
8. PM에게 올릴 것(없으면 "없음")
