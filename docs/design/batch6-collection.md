# 디자인 묶음 6 모음 (개발 쪽 정리 · 2.0-C ⓪)

> 작성: 메인 세션 · 2026-12-01 · 위임 `.claude/state/prompts/phase-7/m20-c-dispatch-outside.md` ⓪(R164-7)
> 원본 둘을 대조해 한 문서로 만들었습니다: ① PE 목록(위임서 ⓪ 표 13항) ② HANDOFF "디자인 묶음 6 모음"(`.claude/state/HANDOFF.md:140-146`) + HANDOFF 다른 절에 흩어진 묶음 6 줄(`:20` · `:155`).
> 근거 표시: R번호(ROADMAP) · 파일:줄(저장소 2026-12-01 기준). "필수"는 PE 구분 그대로입니다. 묶음 6은 아직 보내지 않습니다(R160-7 - 2.0-C 결과까지 모아 한 번에).

## 1. 항목 (PE 목록 순서)

| # | 항목 | 근거 R | 지금 처리 · 파일:줄 | 구분 |
|---|---|---|---|---|
| 1 | 「판권과 정오」 2면 변형(정오 면) | R160-3 (`docs/ONDOLOG_ROADMAP.md:1960`) | 지금은 한 면(`render/issue/pages/colophon.html:39-43` 정오 상자 `data-optional`) · 4의 배수 못 맞추면 `short` 기록. ⓪-b `errata[]`도 그 전까지 이 한 면 안에서 · 넘치면 실패 | **필수(실물 호 전)** |
| 2 | 판권 칸 이름 "만든 곳" → "펴낸 곳" | R161-8 (`ROADMAP:1978`) | 틀 문구 그대로 `render/issue/pages/colophon.html:32` · 값은 `render/compose20.py` `COLOPHON_PUBLISHER` "온도록" | 필수 |
| 3 | 리그 1면 "주마다" 상자 숫자 줄 높이 · OVR 숫자/"OVR" 글자 겹침(렌더 환경) → 고치면 `DEV_TEMP_CSS_A2_LEAGUE` 지우기 | R161-2 (`ROADMAP:1972`) | 렌더러 임시 CSS `render/render_issue.py:457` · 틀 `render/issue/pages/league-board.html:36` · `:42`(`.ol`) · `:104-106`(`.wo`) | 필수 |
| 4 | 리그 ATT 틀 문구 "질투 · 집착력" → "애정 확인" · DEF "멘탈 회복력" → "마음의 탄력" | R158-10 · R161-7 (`ROADMAP:1937` · `:1977`) | 렌더러 치환 `render/league20.py:44` `ATT_LABEL_FIX` · `:45` `DEF_LABEL_FIX` | 필수 |
| 5 | 리그 1면 스탯 막대 옆 ▲▼ 칸 | R162-3 (`ROADMAP:1988`) | 없음(▲▼는 2면 "왜 움직였나"에만) | 필수 |
| 6 | 매치 리포트 7줄 아래 빈 자리(변형 필요 여부) | R161-6 (`ROADMAP:1976`) | 틀 반복 `render/issue/pages/league-report.html:27` - 7줄 · 넘침 · 겹침 0 | 선택 |
| 7 | 인터뷰 보드 L01~L04 견본 질문 → 승인 풀 문장 | R158-8 ③ (`ROADMAP:1935` · HANDOFF `:155`) | 보드 `docs/design/nocturne/N-R20-Magazine-Input.dc.html:124` · `:128` · `:138`("혼자 있고 싶을 때…" · "요즘 가장 좋아하는 계절은…" · "요즘 하루 중 제일 좋아하는 시간은요?" - 풀 밖) · 그림 `docs/design/nocturne/screens/L0*.jpg`. 지면 틀은 2.0-D에서 고침(`interview.html`) | 필수 |
| 8 | 2.0-B 새 문구 3 → 문구표 | R163-8 (`ROADMAP:2006`) | `web/src/features/magazine/InterviewScreen.tsx:35` "여기까지 보낼래요" · `:40` "두 사람의 답이 열린 뒤에는 고칠 수 없어요." · `:42` "다 썼어요" | 필수 |
| 9 | 발행 노트 막대 퍼센트 위치(막대 위 줄 양 끝 제안) | R160-7 (`ROADMAP:1964`) · `docs/design/nocturne/CHANGES_batch5.md:23` | 틀 `render/issue/pages/note.html:65-71` 그대로 | 선택 |
| 10 | 발행 노트 목록 수용량 늘리기(≥ 10줄 · 첫 실제 2.0 호 조건) | R164-4 · R165-3 · R166-3 (`ROADMAP:2017` · `:2029`) | 지금 수용량 `render/compose.py:79-80`(7 · 재소환 사진 줄 없으면 8) · 넘치면 같은 이유끼리 묶고 그래도 넘치면 렌더 실패(`fit_note_lists`) · 현실 최악 8줄(r166 · `render/tests/test_note165.py` `WorstCase`) | **필수(실물 호 전)** |
| 11 | 각자의 하루 · 우리 사이 1면 변형 | R160-7 | **불필요 확인** - 2.0-B 0-3 (가): 지금 틀로 1면이 그려짐(`render/participation20.py` 1면 변형 · 견본 vol9e 통과) | 불필요 |
| 12 | 인터뷰 문항 밀도 | R163-6 (`ROADMAP:2004`) | 마지막 LLM 실측 뒤 판단(지금 결정 0) | 실측 뒤 |
| 13 | F4 높이 어림 계수(여유 17.9px인데 1항목 뺌) | R162-6 (`ROADMAP:1991`) | **디자인 아님** - v1 · 렌더러(`render/heights.py`) 조정 후보. 목록에서 분리 | (분리) |

## 2. 대조 결과

### PE 목록에 없고 HANDOFF에만 있는 것 (빠진 것 → 묶음 6에 더할 안)

| 가 | 항목 | 근거 · 파일:줄 | 제안 구분 |
|---|---|---|---|
| a | `tools/resolve.js`가 빈 글자 배열 목록(`@note.notUsed` · `@note.emptyCorners`)의 `data-optional`을 판정하지 않음(렌더러는 `render/slot_fill.py:319`에서 제목째 뺌 - R165-2) | HANDOFF `:20` · `:145` · R166-1 (`ROADMAP` r166 표) | 필수(#10과 같이) |
| b | 리그 1면 바닥 안내 "OVR은 6각 스탯을" → "OVR은 성격 검사 기준 6각 스탯을" · OVR 기준 한 줄 칸("OVR은 성격 검사 기준입니다" - 지금 증감 칸 자리) | R161-5 · HANDOFF `:142` · `render/league20.py:38` · `:46` `OVR_NOTE_FIX` | 필수(#4와 같이 - 렌더러 치환표를 함께 지움) |
| c | K02 리그 대기 이유 "대화가 오간 주가 두 주가 되면 실려요" → 문구표 | R163-8 · HANDOFF `:146` · `web/src/features/magazine/productionStatus.ts:52` | 필수(#8과 같이 - 문구 4) |

### 2.0-C에서 새로 생긴 것 (r166 결정 반영)

| 가 | 항목 | 근거 · 파일:줄 | 제안 구분 |
|---|---|---|---|
| d | 발행 노트 틀 견본 줄 "어깨너머 — 어깨너머는 함께하는 커플이 더 모이면 열립니다"는 r166으로 없어진 문장(기준선 전 줄 0) | R166-2 · `render/issue/pages/note.html:89` (견본 글자 - 실제 출력은 데이터로 바뀌어 지면 영향 0) | 필수(문구 정정 · 작음) |

### 겹친 것

- #4 · b(가) 는 같은 리그 틀 문구 치환표(`render/league20.py:44-46`)라 한 번에 고치고 렌더러 치환표를 한꺼번에 지웁니다.
- #8 · c(가) 는 같은 문구표(R163-8)입니다 — 문구 3이 아니라 **4**입니다.
- #10 · a(가) 는 같은 노트 목록(수용량 · 빈 목록 미리 보기)입니다.
- #1 · ⓪-b `errata[]` 는 같은 판권 면입니다(2면 변형이 생기면 정오가 다음 면으로).

## 3. 한 줄 요약

PE 13항 = 필수 8(그중 실물 호 전 2: #1 · #10) · 선택 2 · 불필요 1 · 실측 뒤 1 · 분리 1(디자인 아님). HANDOFF에만 있던 3항(a · b · c)과 r166으로 생긴 1항(d)을 더하면 묶음 6 요청은 **필수 12 · 선택 2 · 실측 뒤 1**입니다.
