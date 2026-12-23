# FIELDS_REQUEST — ink v4.1.0 남은 것

v4.0.0의 23개는 r187에서 결정됐다. 수락한 것은 이름만 적고, 새로 드러난 것은 따로 올린다. 이름은 디자이너 임시 이름이다. PE 계약 파일이 오면 그 이름으로 바꾼다.

## 1. r187 수락 — 개발 진행 중(틀 이름)

| 틀 경로 | 내용 | 결정 |
|---|---|---|
| `@guest.qResponses[i].relation` | 응답자 관계 | 게스트 웹 · 선택지 + 자유 |
| `payload.questions[i].statement` | 진술 문장 | 승인 풀에서 두 사람이 고름 |
| `@guest.lineTags[i].positionPct` | O—X 칸(0~6) × 100 ÷ 6 | 정수 칸 7개 · 렌더러가 %로 |
| `payload.cheers[i].message` · `.author` | 응원(원문 그대로) | 게스트 웹 |
| `payload.sponsors[n].*`(`name` · `nameEn` · `category · .area` · `body` · `benefit` · 로고) · `@sponsor.words[k]` | 협찬 | `sponsor_slots` 운영 스크립트 |
| `payload.score.chatDelta.reply` · `.balance` | 채팅 가산 둘로 나눔 | 엔진 |
| `@dna.initiationA` · `@dna.receivedA` (← `payload.chat.initiation` · `.received`) | 먼저 말 건 · 답장 받은 비율 | 엔진 |
| `@dna.replyChart` ← 주별 답장 간격 | **두 사람 합친 값 하나** | 엔진 |
| `@setlog.col.relationLabel` · `@issue.namesRoman` | 편 이름 · 로마자 이름 | 앱 프로필(선택) |
| `.shortLabel`(셋로그 표) | 장소 이름 · 없으면 "시간대 낱말 + 기록" | 렌더러 · AI 0 |
| `@calendar.weeks[i].days[j].holiday` | 공휴일 | 렌더러 상수 표 |

## 2. 새로 드러난 것 — PM 결정 필요

| # | 틀 경로 | 뜻 | 어디서 | 없으면 |
|---|---|---|---|---|
| N1 | `payload.articles[i].quote.text` · `.quote.attribution` | 이달의 우리 기사 안의 인용(두 사람 대화 한 줄 + 날짜 · 말한 사람) | 엔진 — 기사 근거 대화에서 원문 그대로 고름(자르지 않음) | 인용 상자째 빠짐 |
| N2 | `payload.articles[i].kicker` | 기사 제목 아래 한 줄("해가 지면 강으로 — 12월, 해 진 뒤 강에 간 날 5번") | 엔진(AI 정리 규칙) 또는 렌더러 사실 줄 | 줄째 빠짐 |
| N3 | `setlog` 기록의 `.placeName` | 각자의 하루 기록의 장소 | 셋로그 입력 칸에 이미 있으면 계약에 올림 · 없으면 빈 값 | 장소 자리째 빠짐 · `.shortLabel`은 시간대 낱말 |
| N4 | `payload.errata[i].where` · `.text` | 정오 목록 | garden 틀이 이미 받는 이름 — 계약 파일(`colophon.json`)에는 `payload.correction`만 있음 | 목록째 빠짐 |

N1 · N2는 v4.0 SLOTS에서 "계약"으로 잘못 셌다. 저장소 계약 파일에는 없다. 이달의 우리 계약 파일(`this_month_us`)이 저장소 `contracts/` 폴더에 없어 대조하지 못했다.
