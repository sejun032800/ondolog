# 묶음 6 — 매거진 틀 v2.1.0 · 입력 화면 보드 정정 (2026-12-02)

> 근거 `design-6-request.md`(R168-3 승인) · `batch6-collection.md` · 기준 = 저장소 판(`render_issue_repo` · `contracts_repo` 12/2)
> 넘기는 것 두 개: `ONDOLOG_render_issue_v2_1_0.zip`(매거진 틀 — 바뀐 파일 9 + README) · `ONDOLOG_canvas_batch6.zip`(이 압축)

## 필수 12 — 처리

| # | 자리 | 처리 | 확인 |
|---|---|---|---|
| 1 | 판권과 정오 | **2면 변형** — `colophon.html`(판권 · 변형 `one`/`two`) + 새 `colophon-errata.html`(정오 · 변형 `list`/`none`). 정오 없으면 1면 · 판권 여백 = 2면 `none` | `one` · `two` · `list` · `none` · 최악(5줄 · 40/200자) 6테마 0 |
| 2 | 발행 노트 | 목록 **10줄**(grid 재료 9줄 + "다시 실은 사진" 줄 있을 때) — 흐름 시작 · 간격 · 아래 상자 위치 조정 | 10줄 견본 6테마 0 · 디자인 환경 남는 자리 124px |
| 3 | 발행 노트 | 옛 "어깨너머 … 열립니다" 견본 줄 지움 | — |
| 4 | 리그 1면 | 카드 · 스탯 · 주마다 **한 흐름** · OVR 숫자/"OVR" 글자 위아래 흐름 · 주마다 줄 높이 · 막대 줄 최소 16px → `DEV_TEMP_CSS_A2_LEAGUE` 삭제 | 6테마 0 · +3px · +4px/줄 흉내 0 · 남는 자리 111px |
| 5 | 리그 1면 | ▲▼ 칸 = `current.cards[].statDeltas`(지난 호 대비) · 0/첫 호 = 칸째 빠짐 | ▲▼ 있음 · 첫 호(없음) 6테마 0 · **정의 확인 요청**(아래) |
| 6 | 리그 1면 | OVR 증감 칸 삭제 · "OVR은 성격 검사 기준입니다" · 바닥 안내 문구 | — |
| 7 | 리그 1면 | "애정 확인" · "마음의 탄력" | — |
| 8 | 판권 | "펴낸 곳" | — |
| 9 | `resolve.js` | 빈 글자 목록 → 묶음이 제목째 빠짐(렌더러와 같음) · 설정 `lists` | 목록 0 견본 · 다른 25지면 미리보기 픽셀 같음 |
| 10 | 보드 L01~L04 | 견본 질문 = 승인 풀 T03 · O17 · R02 + AI 예시(해요체 · 40자 이내) | — |
| 11 | 보드 문구표 | "여기까지 보낼래요" · "두 사람의 답이 열린 뒤에는 고칠 수 없어요." · "다 썼어요" · "대화가 오간 주가 두 주가 되면 실려요" — L02 · L03 · K02 그림에도 넣음 | — |
| 12 | 보드 P · W | 커플 질문 없는 게스트 웹 **W01b**(질문 2개) · 오류 화면 **W05**("지금은 열 수 없어요" + "잠시 뒤 다시 열어 주세요."만 · 원인 · 설정 · 서버 · 링크 정보 0 · 주소창 그림도 도메인만). P01~P03 · W01~W04 줄인 링크 표시("ondolog.app/g/앞 4…뒤 2")는 그대로 | — |

선택 2도 했습니다: 발행 노트 막대 퍼센트를 막대 밖 아래 줄 양 끝으로(R160-7) · 리그 2면 7항목 아래 빈 자리를 "왜 움직였나" 자리로(`room` 514 → 549).

## 확인 요청

1. **`statDeltas`의 기준** — 계약 `current.cards` 모양에 이름만 있고 정의가 없습니다. 틀은 "지난 호(지난달) 마지막 주 카드 대비"(R162-3 · R168-3)로 그렸습니다. `statChanges[]`(시즌 시작 대비)와 기준이 달라 계약에 한 줄이 필요합니다.
2. **판권 `pages`** — 계약 `colophon.pages.max`는 1입니다. 2면 변형에 맞춰 2로 바꿔야 합니다(`margin_page` 설명과도 맞음).
3. **K02 어깨너머 줄** — R166-2(열리지 않는 코너는 발행 노트 줄 0)가 앱 제작 현황에도 해당하는지. 지금 그림은 "대기 중" 줄을 둡니다.

## 반입 뒤 확인

```
git status
python render/issue/tools/measure.py
python render/issue/tools/audit.py
git add render/issue docs/design/nocturne/N-R20-Magazine-Input.dc.html docs/design/nocturne/screens docs/design/nocturne/screens_index_batch6_rows.csv
```
- 렌더러 쪽 일: `DEV_TEMP_CSS_A2_LEAGUE` · `ATT_LABEL_FIX` · `DEF_LABEL_FIX` · `OVR_NOTE_FIX` 삭제 · `fit_note_lists` 수용량 10 · 판권 2면 변형 선택(`one`/`two` · `list`/`none`) · `statDeltas` 글자("▲3" · 0/첫 호 빈 값).
