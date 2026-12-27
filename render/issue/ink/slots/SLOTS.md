# SLOTS — ink v4.2.7 슬롯 표

틀 39장 · 자리 883개(반복 안 견본 항목은 하나로 셈) · 렌더러 계산 361 · 고정 문구 351 · 계약(새 필드) 68 · 계약 64 · 두 사람의 사진 29 · 고정 그림 10

- 열: 출처 · 경로(반복 안 칸은 `반복경로[i].칸`) · 반복 · 변형 · 빠짐 가능(data-optional) · 견본 값 · pt · 한 줄 글자(한글)
- 전체는 `SLOTS.csv`(고정 문구 포함). 이 문서는 고정 문구를 뺀 표
- 계약 = `docs/magazine-2-0/contracts/*.json`에 있는 경로 · 계약(새 필드) = FIELDS_REQUEST.md(r187 수락) · 렌더러 계산 = 식은 README §3

## `appendix-calendar.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@calendar.monthEn 등` |  |  |  | APPENDIX — 부록 | 11.0 | 10 |
| 렌더러 계산 | `@calendar.monthNum + "월의 달력"` |  |  |  | 다음 달,1월의 달력 | 40.0 | 7 |
| 렌더러 계산 | `@calendar.monthNum` |  |  |  | 01 | 96.0 | 1 |
| 렌더러 계산 | `@calendar.yearText` |  |  |  | 2027 | 11.0 | 5 |
| 렌더러 계산 | `@calendar.leadLine` |  |  |  | 날짜마다 두 사람이 함께한 날수를 작게 적어 두었습니다. 1월 | 9.5 | 32 |
| 두 사람의 사진 | `@calendar.photo` |  |  | Y |  |  |  |
| 렌더러 계산 | `@calendar.photo.takenAt` |  |  | Y | 2026.11.22 일요일 | 7.0 | 7 |
| 렌더러 계산 | `@calendar.photo.placeName` |  |  | Y | 교토 · 창가 자리 카페 | 7.0 | 8 |
| 렌더러 계산 | `@calendar.holidayLine` |  |  | Y | 1월 1일 금요일 신정 · 1일부터 3일까지 사흘 연휴 | 7.5 | 21 |
| 렌더러 계산 | `@calendar.milestoneLine` |  |  | Y | 1월에는 100일 단위 · 해 단위 기념일이 없습니다 | 7.5 | 21 |
| 렌더러 계산 | `@calendar.nextLine` |  |  | Y | 2월 6–9일 설 연휴 · 3월 22일 600일 | 7.5 | 15 |
| 렌더러 계산 | `@calendar.weeks.days[i].day` | @calendar.weeks > .days |  |  |  | 20.0 |  |
| 렌더러 계산 | `@calendar.weeks.days[i].holiday` | @calendar.weeks > .days |  | Y |  | 7.0 |  |
| 렌더러 계산 | `@calendar.weeks.days[i].dayCount` | @calendar.weeks > .days |  |  |  | 6.5 |  |
| 렌더러 계산 | `@calendar.weeks.days[i].mark` | @calendar.weeks > .days |  |  |  | 12.0 |  |
| 렌더러 계산 | `@page` |  |  |  | 36 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `appendix-postcards.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@appendix.leadLine` |  |  |  | 지난 여행에서 남긴 사진 두 장을 엽서로 만들었습니다. 점선을 | 9.5 | 26 |
| 두 사람의 사진 | `@appendix.postcards[i].path` | @appendix.postcards |  |  |  |  |  |
| 렌더러 계산 | `@appendix.postcards[i].dateText` | @appendix.postcards |  |  | 2026.11.21 토요일 | 9.0 | 18 |
| 렌더러 계산 | `@appendix.postcards[i].place` | @appendix.postcards |  |  | 교토 · 동네의 작은 신사 | 8.0 | 20 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 37 | 11.0 | 1 |

## `back.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@issue.monthDigits[1]` |  |  |  | 2 | 500.0 | 1 |
| 렌더러 계산 | `@issue.monthDigits[0]` |  |  |  | 1 | 500.0 | 1 |
| 렌더러 계산 | `@back.closing` |  |  |  | 한강을 좋아했던 어느 달,두 사람은 500일을 지났습니다. | 10.0 | 24 |
| 렌더러 계산 | `@issue.namesRoman[0] · [1]` |  |  |  | SEJUN · SEOYEONG | 12.0 | 20 |
| 렌더러 계산 | `@colophon.issueLabel · .period · .writers · .photographers · .maker · .versions · .typeset` |  |  |  | 12월호 · 2026년 12월 1일 – 31일글 · 세준, 서 | 7.0 | 34 |
| 렌더러 계산 | `@issue.barcodeDigits[i].d` | @issue.barcodeDigits |  |  | 2 | 7.0 | 1 |

## `break-days.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@breakDays.number` |  | d3 |  | 500 | 780.0 | 1 |
| 렌더러 계산 | `@breakDays.number` |  | d4 |  | 1000 | 780.0 | 1 |
| 고정 그림 | `love-you-script.png` |  |  |  |  |  |  |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 23 | 11.0 | 1 |

## `break-love.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 고정 그림 | `love-oil.jpg` |  |  |  |  |  |  |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 13 | 11.0 | 1 |

## `colophon-errata.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@errata.firstIssueLine` |  | normal | Y | 이번 12월호는 두 사람의 첫 호라, 바로잡을 지난 호가 없습 | 8.5 | 20 |
| 계약 | `payload.errata[i].where` | payload.errata | normal | Y | 11월호 18쪽 | 8.5 | 4 |
| 계약 | `payload.errata[i].text` | payload.errata | normal | Y | “세 번째 질문”의 답 둘이 서로 바뀌어 실렸습니다. 세준 → | 8.5 | 20 |
| 고정 그림 | `colophon-galaxy.jpg` |  | normal |  |  |  |  |
| 계약 | `payload.errata[i].where` | payload.errata | long |  | 11월호 18쪽 | 9.0 | 4 |
| 계약 | `payload.errata[i].text` | payload.errata | long |  | “세 번째 질문”의 답 둘이 서로 바뀌어 실렸습니다. 세준 → | 9.0 | 37 |
| 고정 그림 | `colophon-galaxy.jpg` |  | long |  |  |  |  |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 39 | 11.0 | 1 |

## `contents.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@issue.monthEn` |  |  |  | DEC. 2026 | 9.0 | 5 |
| 렌더러 계산 | `@issue.seasonEn` |  |  |  | WINTER | 9.0 | 3 |
| 렌더러 계산 | `@issue.ordinalEn` |  |  |  | 1ST | 9.0 | 1 |
| 렌더러 계산 | `@toc.length` |  |  |  | 12 | 9.0 | 1 |
| 두 사람의 사진 | `@cover.photo` |  | with-photo | Y |  |  |  |
| 렌더러 계산 | `@toc[i].page` | @toc |  |  | 03 | 30.0 | 2 |
| 렌더러 계산 | `@toc[i].title` | @toc |  |  | 발행 노트 | 12.0 | 22 |
| 렌더러 계산 | `@toc[i].desc` | @toc |  |  | 이 호는 무엇으로 만들어졌나 · 재료 | 7.5 | 36 |
| 렌더러 계산 | `@page` |  |  |  | 02 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `cover-photo.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 두 사람의 사진 | `@cover.photo` |  |  | Y |  |  |  |
| 렌더러 계산 | `@cover.headline` |  |  |  | 한강을 좋아했던 어느 달. | 15.0 | 1 |
| 렌더러 계산 | `@issue.monthEn` |  |  |  | DEC. 2026 | 9.0 | 1 |
| 렌더러 계산 | `@issue.seasonEn` |  |  |  | WINTER | 9.0 | 1 |
| 렌더러 계산 | `@issue.ordinalEn` |  |  |  | 1ST | 9.0 | 1 |

## `da-close.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@da.runHead` |  |  |  | DATE ARCHIVE — 함께한 하루 · ARTICLE 01 | 6.5 | 81 |
| 두 사람의 사진 | `@da.closePhotos[0]` |  |  | Y |  |  |  |
| 렌더러 계산 | `@da.closeStops[i].seq` | @da.closeStops | photos |  | 05 | 20.0 | 1 |
| 렌더러 계산 | `@da.closeStops[i].placeName` | @da.closeStops | photos |  | 물가 밤거리 | 11.0 | 4 |
| 렌더러 계산 | `@da.closeStops[i].time` | @da.closeStops | photos |  | 7:50 저녁 | 7.5 | 4 |
| 렌더러 계산 | `@da.closeStops[i].userNotes[0].text` | @da.closeStops | photos | Y | 물가를 따라 불빛이 길게 이어져 있었다. 해가 지니까 바람이  | 9.5 | 17 |
| 렌더러 계산 | `@da.closeStops[i].userNotes[0].authorName` | @da.closeStops | photos | Y | — 세준의 메모 | 7.0 | 23 |
| 렌더러 계산 | `@da.closeStops[i].userNotes[1].text` | @da.closeStops | photos | Y |  | 9.5 | 17 |
| 렌더러 계산 | `@da.closeStops[i].userNotes[1].authorName` | @da.closeStops | photos | Y |  | 7.0 | 23 |
| 렌더러 계산 | `@da.closeStops[i].aiCaption` | @da.closeStops | photos | Y |  | 9.5 |  |
| 렌더러 계산 | `@da.closeStops[i].seq` | @da.closeStops | photos-0 |  | 05 | 20.0 | 1 |
| 렌더러 계산 | `@da.closeStops[i].placeName` | @da.closeStops | photos-0 |  | 물가 밤거리 | 11.0 | 4 |
| 렌더러 계산 | `@da.closeStops[i].time` | @da.closeStops | photos-0 |  | 7:50 저녁 | 7.5 | 4 |
| 렌더러 계산 | `@da.closeStops[i].userNotes[0].text` | @da.closeStops | photos-0 | Y | 물가를 따라 불빛이 길게 이어져 있었다. 해가 지니까 바람이  | 9.5 | 26 |
| 렌더러 계산 | `@da.closeStops[i].userNotes[0].authorName` | @da.closeStops | photos-0 | Y | — 세준의 메모 | 7.0 | 36 |
| 렌더러 계산 | `@da.closeStops[i].userNotes[1].text` | @da.closeStops | photos-0 | Y |  | 9.5 | 26 |
| 렌더러 계산 | `@da.closeStops[i].userNotes[1].authorName` | @da.closeStops | photos-0 | Y |  | 7.0 | 36 |
| 렌더러 계산 | `@da.closeStops[i].aiCaption` | @da.closeStops | photos-0 | Y |  | 9.5 |  |
| 렌더러 계산 | `@da.lastStops[i].seq` | @da.lastStops |  |  | 06 | 20.0 | 1 |
| 렌더러 계산 | `@da.lastStops[i].placeName` | @da.lastStops |  |  | 작은 술집 | 11.0 | 3 |
| 렌더러 계산 | `@da.lastStops[i].time` | @da.lastStops |  |  | 9:30 밤 | 7.5 | 3 |
| 렌더러 계산 | `@da.lastStops[i].userNotes[0].text` | @da.lastStops |  | Y | “오늘의 마지막은 크림 새우와 생맥주. 테이블 위로 무지개 빛 | 9.5 | 34 |
| 렌더러 계산 | `@da.lastStops[i].userNotes[0].authorName` | @da.lastStops |  | Y | — 서영의 메모 | 7.0 | 46 |
| 렌더러 계산 | `@da.lastStops[i].userNotes[1].text` | @da.lastStops |  | Y |  | 9.5 | 34 |
| 렌더러 계산 | `@da.lastStops[i].userNotes[1].authorName` | @da.lastStops |  | Y |  | 7.0 | 46 |
| 렌더러 계산 | `@da.lastStops[i].aiCaption` | @da.lastStops |  | Y |  | 9.5 |  |
| 계약 | `payload.articles[i].closingQuestions[i].aiMark` | payload.articles[i].closingQuestions |  | Y |  | 7.0 | 1 |
| 계약 | `payload.articles[i].closingQuestions[i].text` | payload.articles[i].closingQuestions |  |  | 이날의 데이트는 10점 만점에 몇 점인가요? | 9.0 | 16 |
| 두 사람의 사진 | `@da.closePhotos[1]` |  |  | Y |  |  |  |
| 렌더러 계산 | `@da.lastPhotoCaption` |  |  | Y | 06 · 9:30 밤 · 이날의 마지막 사진 | 7.0 | 26 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 07 | 11.0 | 1 |

## `da-night.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@da.runHead` |  |  |  | DATE ARCHIVE — 함께한 하루 · ARTICLE 01 | 6.5 | 81 |
| 렌더러 계산 | `@da.eveningLine` |  |  |  | 해가 기운 뒤의 세 곳 | 11.0 | 24 |
| 렌더러 계산 | `@da.nightStops[i].seq` | @da.nightStops |  |  | 04 | 20.0 | 1 |
| 렌더러 계산 | `@da.nightStops[i].placeName` | @da.nightStops |  |  | 그림 공방 | 11.0 | 3 |
| 렌더러 계산 | `@da.nightStops[i].time` | @da.nightStops |  |  | 4:30 낮 | 7.5 | 3 |
| 렌더러 계산 | `@da.nightStops[i].userNotes[0].text` | @da.nightStops |  | Y | 처음 해 보는 나이프 페인팅. 세준이는 보라색만 잔뜩 올렸고  | 9.5 | 24 |
| 렌더러 계산 | `@da.nightStops[i].userNotes[0].authorName` | @da.nightStops |  | Y | — 서영의 메모 | 7.0 | 33 |
| 렌더러 계산 | `@da.nightStops[i].userNotes[1].text` | @da.nightStops |  | Y |  | 9.5 | 24 |
| 렌더러 계산 | `@da.nightStops[i].userNotes[1].authorName` | @da.nightStops |  | Y |  | 7.0 | 33 |
| 렌더러 계산 | `@da.nightStops[i].aiCaption` | @da.nightStops |  | Y |  | 9.5 |  |
| 두 사람의 사진 | `@da.nightPhoto` |  |  | Y |  |  |  |
| 렌더러 계산 | `@page` |  |  |  | 06 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `da-opener.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@da.articleOrdinalEn` |  |  |  | ARTICLE 01 | 11.0 | 7 |
| 계약 | `payload.articles[featured].title` |  |  |  | 파란 하늘에서밤의 맥주까지 | 40.0 | 13 |
| 렌더러 계산 | `@da.dateRegionLine` |  |  |  | 2026.12.06 일요일 · 과천, 서울 | 9.0 | 28 |
| 렌더러 계산 | `@da.lead` |  |  |  | AI놀이공원의 파란 오전에서 시작해 물가의 밤까지, 두 사람은 | 9.5 | 26 |
| 렌더러 계산 | `@da.startTime` |  |  |  | 11:20 | 34.0 | 3 |
| 렌더러 계산 | `@da.startWordLine` |  |  |  | 시작 · 낮 | 7.5 | 16 |
| 렌더러 계산 | `@da.endTime` |  |  |  | 10:40 | 34.0 | 3 |
| 렌더러 계산 | `@da.endWordLine` |  |  |  | 종료 · 밤 | 7.5 | 16 |
| 렌더러 계산 | `@da.stopCount` |  |  |  | 6 | 34.0 | 3 |
| 렌더러 계산 | `@da.photoCount` |  |  |  | 6 | 34.0 | 3 |
| 두 사람의 사진 | `@da.articleHero` |  |  | Y |  |  |  |
| 렌더러 계산 | `@da.openerStops[i].seq` | @da.openerStops |  |  | 01 | 20.0 | 1 |
| 렌더러 계산 | `@da.openerStops[i].placeName` | @da.openerStops |  |  | 놀이공원 광장 | 11.0 | 5 |
| 렌더러 계산 | `@da.openerStops[i].time` | @da.openerStops |  |  | 11:20 낮 | 7.5 | 3 |
| 렌더러 계산 | `@da.openerStops[i].userNotes[0].text` | @da.openerStops |  | Y | 문 열자마자 들어가서 광장이 텅 비어 있었다. 하늘이 너무 파 | 9.5 | 56 |
| 렌더러 계산 | `@da.openerStops[i].userNotes[0].authorName` | @da.openerStops |  | Y | — 서영의 메모 | 7.0 | 36 |
| 렌더러 계산 | `@da.openerStops[i].userNotes[1].text` | @da.openerStops |  | Y |  | 9.5 | 26 |
| 렌더러 계산 | `@da.openerStops[i].userNotes[1].authorName` | @da.openerStops |  | Y |  | 7.0 | 36 |
| 렌더러 계산 | `@da.openerStops[i].aiCaption` | @da.openerStops |  | Y |  | 9.5 |  |
| 렌더러 계산 | `@page` |  |  |  | 04 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `da-stops.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@da.runHead` |  |  |  | DATE ARCHIVE — 함께한 하루 · ARTICLE 01 | 6.5 | 81 |
| 렌더러 계산 | `@da.pageStops[i].seq` | @da.pageStops | photos |  | 02 | 20.0 | 1 |
| 렌더러 계산 | `@da.pageStops[i].placeName` | @da.pageStops | photos |  | 단지 산책길 | 11.0 | 4 |
| 렌더러 계산 | `@da.pageStops[i].time` | @da.pageStops | photos |  | 12:40 낮 | 7.5 | 3 |
| 렌더러 계산 | `@da.pageStops[i].userNotes[0].text` | @da.pageStops | photos | Y |  | 9.5 | 24 |
| 렌더러 계산 | `@da.pageStops[i].userNotes[0].authorName` | @da.pageStops | photos | Y |  | 7.0 | 33 |
| 렌더러 계산 | `@da.pageStops[i].userNotes[1].text` | @da.pageStops | photos | Y |  | 9.5 | 24 |
| 렌더러 계산 | `@da.pageStops[i].userNotes[1].authorName` | @da.pageStops | photos | Y |  | 7.0 | 33 |
| 렌더러 계산 | `@da.pageStops[i].aiCaption` | @da.pageStops | photos | Y | 놀이공원을 나와 아파트 단지 사이로 난 산책길을 걸었습니다.  | 9.5 | 23 |
| 렌더러 계산 | `@da.pageStops[i].seq` | @da.pageStops | photos-0 |  | 02 | 20.0 | 1 |
| 렌더러 계산 | `@da.pageStops[i].placeName` | @da.pageStops | photos-0 |  | 단지 산책길 | 11.0 | 4 |
| 렌더러 계산 | `@da.pageStops[i].time` | @da.pageStops | photos-0 |  | 12:40 낮 | 7.5 | 3 |
| 렌더러 계산 | `@da.pageStops[i].userNotes[0].text` | @da.pageStops | photos-0 | Y |  | 9.5 | 26 |
| 렌더러 계산 | `@da.pageStops[i].userNotes[0].authorName` | @da.pageStops | photos-0 | Y |  | 7.0 | 36 |
| 렌더러 계산 | `@da.pageStops[i].userNotes[1].text` | @da.pageStops | photos-0 | Y |  | 9.5 | 26 |
| 렌더러 계산 | `@da.pageStops[i].userNotes[1].authorName` | @da.pageStops | photos-0 | Y |  | 7.0 | 36 |
| 렌더러 계산 | `@da.pageStops[i].aiCaption` | @da.pageStops | photos-0 | Y | 놀이공원을 나와 아파트 단지 사이로 난 산책길을 걸었습니다.  | 9.5 | 26 |
| 두 사람의 사진 | `@da.pagePhotos[i].path` | @da.pagePhotos |  | Y |  |  |  |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 05 | 11.0 | 1 |

## `dna-hearts.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@issue.names[i]` |  |  |  | 세준 | 8.5 | 3 |
| 렌더러 계산 | `고정 문장 + 눈금 범위 문장("세 값이 모두 높아 … 40에서 100 사이를 넓혀") — 범위가 0–100이면 뒤 문장 빠짐` |  |  |  | 스턴버그의 세 가지 마음에 두 사람의 값을 나란히 놓았습니다. | 9.5 | 26 |
| 렌더러 계산 | `순번` |  |  |  | 01 | 20.0 | 1 |
| 계약 | `payload.sternbergOverlap.intimacy|passion|commitment.a|b` |  |  |  | 86 | 20.0 | 1 |
| 계약 | `payload.attachmentCombo.headline` |  |  |  | “먼저 다가가는 쪽과 천천히 마음을 여는 쪽이,서로의 속도를  | 18.0 | 29 |
| 계약 | `payload.strengths[k] | payload.complements[k] (값 쌍)` |  |  |  | 72 · 78 | 10.0 | 2 |
| 렌더러 계산 | `@issue.names[i] + 고정 꼬리 "이 높은 값"(받침에 따라 이/가)` |  |  |  | 세준이 높은 값 | 8.5 | 8 |
| 렌더러 계산 | `고정 문장 + 검사 응답 달(@dna.testMonth)` |  |  |  | 근거 — 스턴버그 · 애착 문항, 두 사람의 11월 응답 ·  | 7.5 | 70 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 27 | 11.0 | 1 |

## `dna-match.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@dna.matchTitle` |  |  |  | 성격에서 71,대화에서 7을 더해 | 40.0 | 13 |
| 렌더러 계산 | `@dna.whenWhatLine` |  |  |  | 2026.12 · 성격 검사 + 12월 대화 4주 | 9.0 | 28 |
| 계약 | `payload.explain` |  |  |  | AI12월의 두 사람은 성격에서 71, 대화에서 7을 더해 일 | 9.5 | 26 |
| 계약 | `payload.score.total` |  |  |  | 78 | 150.0 | 1 |
| 렌더러 계산 | `@dna.previousLine` |  |  |  | 지난 호와의 차이 — 첫 호라 견줄 지난 호가 없습니다 | 7.5 | 33 |
| 계약 | `payload.score.base` |  |  |  | 71 | 26.0 | 1 |
| 계약(새 필드) | `payload.score.chatDelta.reply` |  |  | Y | +4 | 26.0 | 1 |
| 계약(새 필드) | `payload.score.chatDelta.balance` |  |  | Y | +3 | 26.0 | 1 |
| 렌더러 계산 | `순번` |  | chat |  | 01 | 20.0 | 1 |
| 렌더러 계산 | `@dna.replyMedianLine` |  | chat |  | 한 달 중앙값은 세준 3분, 서영 5분입니다. 첫째 주보다 넷 | 9.0 | 26 |
| 렌더러 계산 | `고정 문장 + "이달은 양쪽 차이가 " + |chat.initiation.a − .b| + "였습니다."` |  | chat |  | 어느 한쪽으로 기울지 않을수록 대화에서 더해지는 값이 커집니다 | 9.0 | 28 |
| 렌더러 계산 | `@dna.initiationA` |  | chat |  |  |  |  |
| 계약(새 필드) | `payload.chat.initiation.a|b · payload.chat.received.a|b` |  | chat |  | 52 | 22.0 | 1 |
| 렌더러 계산 | `@issue.names[i]` |  | chat |  | 세준 | 7.5 | 1 |
| 렌더러 계산 | `@dna.receivedA` |  | chat |  |  |  |  |
| 렌더러 계산 | `@dna.pendingLine` |  | chat-pending |  | 이번 호의 일치율은 성격 검사 다섯 문항으로만 셌습니다. 대화 | 9.0 | 38 |
| 렌더러 계산 | `@dna.basisLine` |  |  |  | 근거 — 성격 검사 5문항(두 사람 모두 11월 응답) · 1 | 7.5 | 70 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 25 | 11.0 | 1 |

## `dna-opener.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 고정 그림 | `dna-sky.jpg` |  |  |  |  |  |  |
| 두 사람의 사진 | `@dna.openerPhoto` |  |  | Y |  |  |  |
| 렌더러 계산 | `@page` |  |  |  | 23 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `dna-traits.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@issue.names[i]` |  |  |  | 세준 | 8.5 | 3 |
| 렌더러 계산 | `순번` |  |  |  | 01 | 20.0 | 1 |
| 계약 | `payload.partners[i].bigFive.o|c|e|a|n` |  |  |  | 72 | 22.0 | 1 |
| 렌더러 계산 | `|a − b|` |  |  |  | 6 | 8.5 | 1 |
| 렌더러 계산 | `고정 문장 + 검사 응답 달(@dna.testMonth)` |  |  |  | 근거 — 빅5 문항, 두 사람의 11월 응답 · 값은 모두 정 | 7.5 | 70 |
| 렌더러 계산 | `@page` |  |  |  | 26 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `guest-open.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@guest.runHead` |  |  |  | SPECIAL GUEST — 특별 게스트 · 500일 · QU | 6.5 | 81 |
| 렌더러 계산 | `@guest.introLine` |  |  |  | 사귄 지 500일. 두 사람을 아는 네 분에게 같은 문장을 보 | 8.5 | 22 |
| 두 사람의 사진 | `@guest.photos[0].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@guest.qResponses[i].nickname` | @guest.qResponses | scatter |  | 지현 | 19.0 | 1 |
| 렌더러 계산 | `@guest.qResponses[i].relation` | @guest.qResponses | scatter |  | 대학 동기 | 6.5 | 4 |
| 렌더러 계산 | `@guest.qResponses[i].text` | @guest.qResponses | scatter |  | 둘이 처음 같이 나타난 날, 서영이 웃음소리가 평소보다 한 톤 | 8.0 | 13 |
| 렌더러 계산 | `@guest.qResponses[i].nickname` | @guest.qResponses | grid |  | 지현 | 19.0 | 1 |
| 렌더러 계산 | `@guest.qResponses[i].relation` | @guest.qResponses | grid |  | 대학 동기 | 6.5 | 4 |
| 렌더러 계산 | `@guest.qResponses[i].text` | @guest.qResponses | grid |  | 둘이 처음 같이 나타난 날, 서영이 웃음소리가 평소보다 한 톤 | 8.0 | 14 |
| 렌더러 계산 | `@guest.lineTags[i].positionPct` | @guest.lineTags |  |  |  |  |  |
| 렌더러 계산 | `@guest.lineTags[i].relation` | @guest.lineTags |  |  | 대학 동기 | 6.5 | 13 |
| 렌더러 계산 | `@guest.lineTags[i].nickname` | @guest.lineTags |  |  | 지현 | 8.0 | 10 |
| 계약(새 필드) | `payload.questions[i].seq` |  |  |  | 01 | 11.0 | 1 |
| 계약(새 필드) | `payload.questions[i].statement` |  |  |  | 두 사람은 처음 봤을 때부터잘 어울렸다. | 16.0 | 16 |
| 렌더러 계산 | `@guest.howLine2` |  |  | Y | 주변인들에게 ‘우리’에 대해 궁금한 점을 선택해 주셨고, 많은 | 8.5 | 29 |
| 두 사람의 사진 | `@guest.photos[1].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@page` |  |  |  | 20 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `guest-q.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@guest.runHead` |  |  |  | SPECIAL GUEST — 특별 게스트 · 500일 · QU | 6.5 | 81 |
| 계약(새 필드) | `payload.questions[i].seq` |  |  |  | 02 | 11.0 | 1 |
| 계약(새 필드) | `payload.questions[i].statement` |  |  |  | 먼저 연락하는 쪽은늘 세준이다. | 18.0 | 10 |
| 렌더러 계산 | `@guest.qIntroLine` |  |  |  | 질문은 세 개. 두 사람이 직접 고른 문장입니다. 네 분이 모 | 8.5 | 19 |
| 두 사람의 사진 | `@guest.photos[0].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@guest.lineTags[i].positionPct` | @guest.lineTags |  |  |  |  |  |
| 렌더러 계산 | `@guest.lineTags[i].relation` | @guest.lineTags |  |  | 회사 동료 | 6.5 | 13 |
| 렌더러 계산 | `@guest.lineTags[i].nickname` | @guest.lineTags |  |  | 민호 | 8.0 | 10 |
| 렌더러 계산 | `@guest.qResponses[i].nickname` | @guest.qResponses | scatter |  | 민호 | 19.0 | 1 |
| 렌더러 계산 | `@guest.qResponses[i].relation` | @guest.qResponses | scatter |  | 회사 동료 | 6.5 | 4 |
| 렌더러 계산 | `@guest.qResponses[i].text` | @guest.qResponses | scatter |  | 점심시간마다 휴대폰을 먼저 드는 건 항상 세준이에요. 옆자리라 | 8.0 | 13 |
| 렌더러 계산 | `@guest.qResponses[i].nickname` | @guest.qResponses | grid |  | 민호 | 19.0 | 1 |
| 렌더러 계산 | `@guest.qResponses[i].relation` | @guest.qResponses | grid |  | 회사 동료 | 6.5 | 4 |
| 렌더러 계산 | `@guest.qResponses[i].text` | @guest.qResponses | grid |  | 점심시간마다 휴대폰을 먼저 드는 건 항상 세준이에요. 옆자리라 | 8.0 | 14 |
| 계약(새 필드) | `payload.cheers[i].message` | payload.cheers |  |  | 오래오래, 지금처럼 | 19.0 | 17 |
| 계약(새 필드) | `payload.cheers[i].author` | payload.cheers |  |  | — 대학 동기 지현 | 8.5 | 40 |
| 두 사람의 사진 | `@guest.photos[1].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 21 | 11.0 | 1 |

## `guest-q-b.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@guest.runHead` |  |  |  | SPECIAL GUEST — 특별 게스트 · 500일 · QU | 6.5 | 81 |
| 계약(새 필드) | `payload.questions[i].seq` |  |  |  | 03 | 11.0 | 1 |
| 계약(새 필드) | `payload.questions[i].statement` |  |  |  | 10년 뒤에도 두 사람은지금처럼 장난치며지낼 것이다. | 20.0 | 17 |
| 두 사람의 사진 | `@guest.photos[0].path` |  |  | Y |  |  |  |
| 계약(새 필드) | `payload.cheers[i].message` | payload.cheers |  |  | 500일 축하해! 다음은 1000일 | 19.0 | 15 |
| 계약(새 필드) | `payload.cheers[i].author` | payload.cheers |  |  | — 회사 동료 민호 | 8.5 | 34 |
| 렌더러 계산 | `@guest.qResponses[i].nickname` | @guest.qResponses | scatter |  | 수아 | 19.0 | 1 |
| 렌더러 계산 | `@guest.qResponses[i].relation` | @guest.qResponses | scatter |  | 고등학교 친구 | 6.5 | 6 |
| 렌더러 계산 | `@guest.qResponses[i].text` | @guest.qResponses | scatter |  | 지금도 서로 놀리는 게 일인데 10년이 지난다고 달라질까요. | 8.0 | 13 |
| 렌더러 계산 | `@guest.qResponses[i].nickname` | @guest.qResponses | grid |  | 수아 | 19.0 | 1 |
| 렌더러 계산 | `@guest.qResponses[i].relation` | @guest.qResponses | grid |  | 고등학교 친구 | 6.5 | 6 |
| 렌더러 계산 | `@guest.qResponses[i].text` | @guest.qResponses | grid |  | 지금도 서로 놀리는 게 일인데 10년이 지난다고 달라질까요. | 8.0 | 14 |
| 렌더러 계산 | `@guest.lineTags[i].positionPct` | @guest.lineTags |  |  |  |  |  |
| 렌더러 계산 | `@guest.lineTags[i].relation` | @guest.lineTags |  |  | 고등학교 친구 | 6.5 | 13 |
| 렌더러 계산 | `@guest.lineTags[i].nickname` | @guest.lineTags |  |  | 수아 | 8.0 | 10 |
| 두 사람의 사진 | `@guest.photos[1].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@guest.responderLine` |  |  |  | 이번 호에는 네 분이 답해 주셨습니다.보내 주신 글은 모두 원 | 8.5 | 18 |
| 렌더러 계산 | `@page` |  |  |  | 22 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `interview.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 계약 | `payload.rounds[i].currentMark` | payload.rounds | r4 |  | ● | 12.0 |  |
| 계약 | `payload.rounds[i].pendingMark` | payload.rounds | r4 |  |  | 12.0 |  |
| 계약 | `payload.rounds[i].label` | payload.rounds | r4 |  | 1회차 | 7.5 | 15 |
| 계약 | `payload.rounds[i].rangeText` | payload.rounds | r4 |  | [ 12.01 — 12.07 ] | 6.5 | 17 |
| 계약 | `payload.rounds[i].currentMark` | payload.rounds | r5 |  | ● | 12.0 |  |
| 계약 | `payload.rounds[i].pendingMark` | payload.rounds | r5 |  |  | 12.0 |  |
| 계약 | `payload.rounds[i].label` | payload.rounds | r5 |  | 1회차 | 7.5 | 6 |
| 계약 | `payload.rounds[i].rangeText` | payload.rounds | r5 |  | [ 12.01 — 12.07 ] | 6.5 | 7 |
| 렌더러 계산 | `@iv.roundTitle` |  |  |  | 첫째 주의질문들. | 26.0 | 8 |
| 렌더러 계산 | `@iv.roundRange` |  |  |  | 1회차 · 12월 1일 화요일 — 12월 7일 월요일 | 6.5 | 32 |
| 렌더러 계산 | `@iv.introLine` |  |  |  | 온도록의 질문의 답과, 상대방의 답을 예측해서 비교해보는 시간 | 8.5 | 25 |
| 렌더러 계산 | `.questions[i].seq` | .questions | normal |  | 01 | 46.0 | 1 |
| 렌더러 계산 | `.questions[i].typeLabel` | .questions | normal |  | 취향형 · 고정 질문 | 6.5 | 49 |
| 렌더러 계산 | `.questions[i].aiMark` | .questions | normal | Y |  | 6.5 |  |
| 렌더러 계산 | `.questions[i].text` | .questions | normal |  | 요즘 가장 자주 듣는 노래는? | 12.0 | 10 |
| 렌더러 계산 | `.questions.answers[i].name` | .questions > .answers | normal |  | 세준 | 8.0 | 3 |
| 렌더러 계산 | `.questions.answers[i].own` | .questions > .answers | normal |  | 출근길에 듣는 재즈 플레이리스트. | 8.5 | 16 |
| 렌더러 계산 | `.questions.answers[i].predictedByPartner` | .questions > .answers | normal |  | 아직도 그 밴드 노래일 듯. | 8.5 | 11 |
| 렌더러 계산 | `.questions.answers[i].partnerName` | .questions > .answers | normal |  | — 서영 | 6.5 | 2 |
| 렌더러 계산 | `.questions[i].seq` | .questions | long |  | 01 | 46.0 | 1 |
| 렌더러 계산 | `.questions[i].typeLabel` | .questions | long |  | 취향형 · 고정 질문 | 6.5 | 49 |
| 렌더러 계산 | `.questions[i].aiMark` | .questions | long | Y |  | 6.5 |  |
| 렌더러 계산 | `.questions[i].text` | .questions | long |  | 요즘 가장 자주 듣는 노래는? | 12.0 | 10 |
| 렌더러 계산 | `.questions.answers[i].name` | .questions > .answers | long |  | 세준 | 8.0 | 3 |
| 렌더러 계산 | `.questions.answers[i].own` | .questions > .answers | long |  | 출근길에 듣는 재즈 플레이리스트. | 8.0 | 36 |
| 렌더러 계산 | `.questions.answers[i].predictedByPartner` | .questions > .answers | long |  | 아직도 그 밴드 노래일 듯. | 8.0 | 10 |
| 렌더러 계산 | `.questions.answers[i].partnerName` | .questions > .answers | long |  | — 서영 | 6.5 | 2 |
| 렌더러 계산 | `@page` |  |  |  | 18 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `league-cards.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 계약 | `payload.season.label` |  |  |  | SEASON 2026 · DEC. | 11.0 | 12 |
| 렌더러 계산 | `"성격 검사 + " + @issue.month + "월 대화 " + 주 수 + "주"` |  |  |  | 성격 검사 + 12월 대화 4주 | 9.0 | 28 |
| 계약 | `payload.current.cards[i].ovr` |  |  |  | 74 | 64.0 | 1 |
| 렌더러 계산 | `@issue.names[i]` |  |  |  | 세준 | 20.0 | 1 |
| 계약 | `payload.current.cards[i].stats.pus|emp|att|def|tac|rea` |  |  |  | 73 | 16.0 | 1 |
| 렌더러 계산 | `@page` |  |  |  | 30 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `league-report.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 계약 | `payload.matchReport.weekLabel` |  |  |  | 12월 · 4주 · 두 사람의 대화 | 6.5 | 81 |
| 렌더러 계산 | `@issue.names[i]` |  |  |  | 세준 | 26.0 | 1 |
| 계약 | `payload.matchReport.items[k] (.a · .b · .valueText)` |  |  |  | 47% | 20.0 | 2 |
| 렌더러 계산 | `고정 설명 + " · " + payload.longestRally.date(M월 D일)` |  |  |  | 1분 안에 이어진 왕복이 가장 길었던 때 · 12월 13일 | 7.5 | 20 |
| 렌더러 계산 | `@league.sectionNo[0]` |  |  |  | 01 | 20.0 | 1 |
| 렌더러 계산 | `@league.breakdownHead` |  |  |  | 무엇이 움직였나 · 첫째 주 → 넷째 주 | 7.5 | 14 |
| 계약 | `payload.current.cards[0].name` |  |  |  | 세준 | 7.0 | 9 |
| 계약 | `payload.current.cards[1].name` |  |  |  | 서영 | 7.0 | 9 |
| 계약 | `payload.statBreakdown[i].statKey` | payload.statBreakdown |  |  | PUS | 9.0 | 10 |
| 계약 | `payload.statBreakdown[i].label` | payload.statBreakdown |  |  | 먼저 말을 건 비율 | 8.0 | 10 |
| 계약 | `payload.statBreakdown[i].a.fromTo` | payload.statBreakdown |  |  | 68 → 73 | 10.0 | 3 |
| 계약 | `payload.statBreakdown[i].a.deltaText` | payload.statBreakdown |  |  | ▲5 | 8.0 | 1 |
| 계약 | `payload.statBreakdown[i].b.fromTo` | payload.statBreakdown |  |  | 80 → 78 | 10.0 | 3 |
| 계약 | `payload.statBreakdown[i].b.deltaText` | payload.statBreakdown |  |  | ▼2 | 8.0 | 1 |
| 렌더러 계산 | `@league.sectionNo[1]` |  |  |  | 02 | 20.0 | 1 |
| 계약 | `payload.statChanges[i].explanation` | payload.statChanges | regular |  | 넷째 주에 세준님의 연애 추진력이 오른 것은, 먼저 말을 건  | 9.0 | 20 |
| 계약 | `payload.statChanges[i].explanation` | payload.statChanges | compact |  | 넷째 주에 세준님의 연애 추진력이 오른 것은, 먼저 말을 건  | 7.5 | 25 |
| 렌더러 계산 | `@league.compareNote` |  |  |  | 첫 호라 지난 호와 견준 값은 없습니다. 이 호의 ▲▼는 12 | 7.5 | 26 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 31 | 11.0 | 1 |

## `next.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@next.yearMonthLine` |  |  |  | 2027년 1월, | 9.0 | 25 |
| 렌더러 계산 | `@next.monthLine` |  |  |  | 1월 · 31일 · 일요일 5번 | 9.0 | 25 |
| 렌더러 계산 | `@next.dates[i].dateText` | @next.dates |  |  | 01.01 금 | 9.0 | 25 |
| 렌더러 계산 | `@next.dates[i].label` | @next.dates |  |  | 신정 · 520일째 | 9.0 | 25 |
| 고정 그림 | `whats-next.png` |  |  |  |  |  |  |
| 렌더러 계산 | `@next.milestoneHead` |  |  |  | 관계 기념일 0번 | 9.0 | 25 |
| 계약 | `payload.milestones[i].label` | payload.milestones |  |  |  | 9.0 | 25 |
| 렌더러 계산 | `@next.milestoneNote` |  |  | Y | 1월에는 100일 단위 · 해 단위기념일이 없습니다 | 9.0 | 11 |
| 렌더러 계산 | `@next.nextMilestoneLine` |  |  | Y | 다음 기념일 · 3월 22일 · 600일 | 9.0 | 12 |
| 렌더러 계산 | `@next.openingHead` |  |  | Y | 1월에 열리는 것 | 9.0 | 25 |
| 계약 | `payload.openingCorners[i].text` | payload.openingCorners |  | Y | 정오 목록 · 지난 호와 견준 ▲▼ | 9.0 | 25 |
| 렌더러 계산 | `@page` |  |  |  | 38 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `note.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@note.aiNotice` |  |  |  | AI수집 기간 12월 1일 ~ 12월 31일. 두 사람이 남긴 | 10.0 | 14 |
| 렌더러 계산 | `@note.materials[i].label` | @note.materials |  |  | 데이트 | 11.0 | 7 |
| 렌더러 계산 | `@note.materials[i].collectedPre` | @note.materials |  | Y |  | 8.5 |  |
| 렌더러 계산 | `@note.materials[i].collected` | @note.materials |  |  | 3 | 21.0 | 1 |
| 렌더러 계산 | `@note.materials[i].unit` | @note.materials |  |  | 번 | 8.5 | 1 |
| 렌더러 계산 | `@note.materials[i].usedPre` | @note.materials |  | Y |  | 8.5 |  |
| 렌더러 계산 | `@note.materials[i].used` | @note.materials |  |  | 1 | 21.0 | 1 |
| 렌더러 계산 | `@note.materials[i].used2Sep` | @note.materials |  | Y | · | 8.5 | 1 |
| 렌더러 계산 | `@note.materials[i].used2Pre` | @note.materials |  | Y | 달력 | 8.5 | 1 |
| 렌더러 계산 | `@note.materials[i].used2` | @note.materials |  | Y | 1 | 21.0 | 1 |
| 렌더러 계산 | `@note.materials[i].unit2` | @note.materials |  | Y | 장 | 8.5 | 1 |
| 렌더러 계산 | `@note.volumes[i].label` | @note.volumes |  |  | 사진 | 11.0 | 7 |
| 렌더러 계산 | `@note.volumes[i].collectedPre` | @note.volumes |  | Y |  | 8.5 |  |
| 렌더러 계산 | `@note.volumes[i].collected` | @note.volumes |  |  | 64 | 26.0 | 1 |
| 렌더러 계산 | `@note.volumes[i].unit` | @note.volumes |  |  | 장 | 8.5 | 1 |
| 렌더러 계산 | `@note.volumes[i].usedPre` | @note.volumes |  | Y |  | 8.5 |  |
| 렌더러 계산 | `@note.volumes[i].used` | @note.volumes |  |  | 28 | 26.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 03 | 11.0 | 1 |

## `over-opener.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 고정 그림 | `os-hall.jpg` |  |  |  |  |  |  |
| 렌더러 계산 | `@page` |  |  |  | 32 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `over-stats.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@issue.monthEnFull + " " + @issue.year` |  |  |  | DECEMBER 2026 | 11.0 | 10 |
| 고정 그림 | `os-bench.jpg` |  |  |  |  |  |  |
| 렌더러 계산 | `@issue.month + "월, 활성 커플 쌍의 기록을 한데 모았습니다"` |  |  |  | 12월, 활성 커플 1,284쌍의 기록을 한데 모았습니다 | 9.0 | 32 |
| 렌더러 계산 | `@os.activeCouplesText` |  |  |  | 1,284 | 11.0 | 2 |
| 계약 | `payload.cells[i].percent` |  |  |  | 01 | 7.5 | 11 |
| 렌더러 계산 | `고정 문장 + 최댓값 요일 · 비율(payload.overShoulder.weekday 최댓값)` |  |  |  | 12월에 오간 대화를 요일별로 나눈 분포입니다. 일요일이 18 | 9.5 | 23 |
| 렌더러 계산 | `고정 문장 + 최댓값 시간대(payload.overShoulder.photoHours 최댓값)` |  |  |  | 하루를 여섯 칸으로 나눠 사진이 찍힌 시각을 셌습니다. 오후  | 9.5 | 23 |
| 렌더러 계산 | `20쌍 미만 칸이 있을 때만 · 칸 이름 끼움` |  |  |  | — 새벽 칸은 20쌍에 못 미쳐 지웠습니다 | 7.5 | 38 |
| 렌더러 계산 | `"근거 — " + @issue.period + " · 활성 커플 " + payload.overShoulder.activeCouples + "쌍 · " + 고정 꼬리` |  |  |  | 근거 — 12월 1–31일 · 활성 커플 1,284쌍 · 칸마 | 7.5 | 70 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 33 | 11.0 | 1 |

## `rough-guess.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 고정 그림 | `guesstimate-letters.png` |  |  |  |  |  |  |
| 렌더러 계산 | `고정 문장(@issue.month 끼움) + 범례 2개` |  |  |  | 두 사람의 성격 검사와 12월의 대화 기록으로연애 속 찰나의  | 12.0 | 26 |
| 계약 | `payload.estimates[i].title (항목 번호 + 이름 고정 표)` |  |  |  | 01  먼저 고백했을 확률짐작 | 13.5 | 17 |
| 계약 | `payload.estimates[i].text | payload.measured.*.text` |  |  |  | 서영님이 먼저 고백했을 확률 62%쯤 | 12.0 | 19 |
| 렌더러 계산 | `고정 문장 + @issue.month` |  |  |  | 열두 주제 가운데 12월에 뽑힌 주제입니다. 한 해 동안 같은 | 12.0 | 19 |
| 계약 | `payload.estimates[i] 막대 이름` |  |  |  | 01 서영 · 고백 | 12.0 | 5 |
| 계약 | `payload.estimates[i].percent | payload.measured.*` |  |  |  | 62 | 12.0 | 1 |
| 계약 | `payload.monthlyTopic.title` |  |  |  | 08 세준 · 메뉴 | 12.0 | 5 |
| 렌더러 계산 | `@page` |  |  |  | 28 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `rough-guess-measured.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 두 사람의 사진 | `@guess.photo` |  |  | Y |  |  |  |
| 렌더러 계산 | `사진 장소(.photo.placeName)` |  |  | Y | 26.12.06 · 작은 술집, 크림 새우와 생맥주 | 12.0 | 1 |
| 렌더러 계산 | `사진 날짜(.photo.takenAt)` |  |  | Y | 26.12.06 | 12.0 | 1 |
| 렌더러 계산 | `고정 문장 + 항목 번호 목록(payload.estimates[i].no 를 출처별로 묶음)` |  |  |  | 성격으로 어림한 01 · 02 · 03 · 08은 앞쪽에, 실 | 12.0 | 18 |
| 렌더러 계산 | `@issue.names[0] · [1]` |  |  |  | 세준 · 서영 | 16.0 | 13 |
| 렌더러 계산 | `@issue.period + 상태 문장("대화 기록이 넉넉해 …"/채팅 반영 전 문장)` |  |  |  | 12월 1일 – 12월 31일대화 기록이 넉넉해 04–07을  | 12.0 | 17 |
| 렌더러 계산 | `@issue.names[i]` |  |  |  | 세준 | 12.0 | 2 |
| 계약 | `payload.estimates[i].percent | payload.measured.*` |  |  |  | 3 | 12.0 | 1 |
| 렌더러 계산 | `항목 번호 · 이름(고정) + " · " + @issue.names[i]` |  |  |  | 05 먼저 말 건 쪽 · 세준 | 12.0 | 9 |
| 계약 | `payload.estimates[i].title (항목 번호 + 이름 고정 표)` |  |  |  | 04  답장 속도짐작셈 | 13.5 | 15 |
| 계약 | `payload.estimates[i].text | payload.measured.*.text` |  |  |  | 세준님 답장이 조금 더 빠릅니다중앙값 3분 · 5분 | 12.0 | 17 |
| 계약 | `payload.busiestDay.dateText` |  |  |  | 12월 13일 일요일 | 12.0 | 17 |
| 계약 | `payload.busiestDay.line` |  |  |  | AI 정리그날은 크리스마스 선물 얘기가 오갔습니다. | 12.0 | 17 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 29 | 11.0 | 1 |

## `setlog-opener.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 두 사람의 사진 | `@setlog.openerPhotos[0].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@setlog.openerPhotos[0].seq` |  |  | Y | 1 | 8.0 | 1 |
| 두 사람의 사진 | `@setlog.openerPhotos[1].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@setlog.openerPhotos[1].seq` |  |  | Y | 2 | 8.0 | 1 |
| 두 사람의 사진 | `@setlog.openerPhotos[2].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@setlog.openerPhotos[2].seq` |  |  | Y | 3 | 8.0 | 1 |
| 렌더러 계산 | `@page` |  |  |  | 14 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `setlog-side-a.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@setlog.col.dayEn` |  |  | Y | HIS DAY | 11.0 | 1 |
| 렌더러 계산 | `@setlog.col.relationLabel` |  |  |  | — 남자친구편 | 28.0 | 1 |
| 렌더러 계산 | `@setlog.col.headEn` |  |  |  | SEJUN, DEC. 17 | 11.0 | 20 |
| 계약 | `payload.dayText` |  |  |  | 12월 17일 목요일 | 9.0 | 19 |
| 계약 | `payload.columns[i].name` |  |  |  | 세준 | 9.0 | 19 |
| 렌더러 계산 | `@setlog.col.recordsLine` |  |  |  | 4장 · 한두 문장씩 | 9.0 | 19 |
| 렌더러 계산 | `@setlog.col.entries[i].seq` | @setlog.col.entries |  |  | 1 | 8.0 | 1 |
| 렌더러 계산 | `@setlog.col.entries[i].time` | @setlog.col.entries |  |  | 08:10 | 15.0 | 2 |
| 렌더러 계산 | `@setlog.col.entries[i].placeName` | @setlog.col.entries |  |  | 집 | 8.0 | 1 |
| 렌더러 계산 | `@setlog.col.entries[i].text` | @setlog.col.entries |  |  | 출근 전에 샌드위치를 직접 만들었다. 베이컨이 조금 탔지만 바 | 9.0 | 25 |
| 계약 | `payload.overlapLine` |  |  | Y | 12:40 세준 점심 · 13:05 서영 답사 | 8.5 | 14 |
| 두 사람의 사진 | `@setlog.col.photos[0].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@setlog.col.photos[0].seq` |  |  | Y | 4 | 8.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 15 | 11.0 | 1 |

## `setlog-side-b.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@setlog.col.headEn` |  |  |  | SEOYEONG, DEC. 17 | 11.0 | 17 |
| 계약 | `payload.dayText` |  |  |  | 12월 17일 목요일 | 9.0 | 16 |
| 계약 | `payload.columns[i].name` |  |  |  | 서영 | 9.0 | 16 |
| 렌더러 계산 | `@setlog.col.recordsLine` |  |  |  | 3장 · 한두 문장씩 | 9.0 | 16 |
| 렌더러 계산 | `@setlog.col.entries[i].seq` | @setlog.col.entries |  |  | 1 | 8.0 | 1 |
| 렌더러 계산 | `@setlog.col.entries[i].time` | @setlog.col.entries |  |  | 09:20 | 15.0 | 2 |
| 렌더러 계산 | `@setlog.col.entries[i].placeName` | @setlog.col.entries |  |  | 집 | 8.0 | 1 |
| 렌더러 계산 | `@setlog.col.entries[i].text` | @setlog.col.entries |  |  | 늦잠 잔 날엔 프렌치토스트. 시럽을 또 너무 많이 뿌렸다. | 9.0 | 21 |
| 두 사람의 사진 | `@setlog.col.photos[0].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@setlog.col.photos[0].seq` |  |  | Y | 2 | 8.0 | 1 |
| 렌더러 계산 | `@setlog.col.photoSeq` |  |  | Y | 3 | 8.0 | 1 |
| 두 사람의 사진 | `@setlog.col.photos[1].path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@setlog.col.dayEn` |  |  | Y | HER DAY | 11.0 | 1 |
| 렌더러 계산 | `@setlog.col.relationLabel` |  |  |  | — 여자친구편 | 28.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 17 | 11.0 | 1 |

## `setlog-table.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 두 사람의 사진 | `@setlog.tablePhoto.path` |  |  | Y |  |  |  |
| 렌더러 계산 | `@setlog.tablePhoto.seq` |  |  | Y | 1 | 8.0 | 1 |
| 렌더러 계산 | `@setlog.tableHead` |  |  |  | 12월 17일 목요일 · 시간순 | 6.5 | 11 |
| 계약 | `payload.columns[0].name` |  |  | Y | 세준 | 11.0 | 1 |
| 렌더러 계산 | `@setlog.cols[0].rangeLabel` |  |  | Y | 남자친구편 ①–④ | 6.5 | 7 |
| 계약 | `payload.columns[1].name` |  |  | Y | 서영 | 11.0 | 1 |
| 렌더러 계산 | `@setlog.cols[1].rangeLabel` |  |  | Y | 여자친구편 ①–③ | 6.5 | 7 |
| 렌더러 계산 | `@setlog.timeline[i].a.time` | @setlog.timeline |  | Y | 08:10 | 19.0 | 2 |
| 렌더러 계산 | `@setlog.timeline[i].a.seq` | @setlog.timeline |  | Y | 1 | 7.5 | 1 |
| 렌더러 계산 | `@setlog.timeline[i].a.shortLabel` | @setlog.timeline |  | Y | 아침 샌드위치 | 8.5 | 5 |
| 렌더러 계산 | `@setlog.timeline[i].b.time` | @setlog.timeline |  | Y |  | 19.0 | 2 |
| 렌더러 계산 | `@setlog.timeline[i].b.seq` | @setlog.timeline |  | Y |  | 7.5 | 1 |
| 렌더러 계산 | `@setlog.timeline[i].b.shortLabel` | @setlog.timeline |  | Y |  | 8.5 |  |
| 렌더러 계산 | `@setlog.timeline[i].overlapMark` | @setlog.timeline |  |  |  | 6.5 | 9 |
| 렌더러 계산 | `@page` |  |  |  | 16 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `sponsored.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@sponsor.words[0]` |  |  | Y | Ring | 84.0 | 1 |
| 렌더러 계산 | `@sponsor.words[1]` |  |  | Y | Stay | 84.0 | 1 |
| 렌더러 계산 | `@sponsor.words[2]` |  |  | Y | Film | 84.0 | 1 |
| 계약(새 필드) | `payload.sponsors[0].name` |  |  | Y | 한쌍 주얼리 | 8.0 | 4 |
| 계약(새 필드) | `payload.sponsors[0].nameEn` |  |  | Y | HANSSANG | 6.5 | 6 |
| 계약(새 필드) | `payload.sponsors[0].category · .area` |  |  | Y | COUPLE RINGS · 성수 | 7.0 | 13 |
| 계약(새 필드) | `payload.sponsors[0].body` |  |  | Y | 두 사람의 손가락 치수를 앱에 남긴 기록 없이도, 공방에서 직 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[0].benefit` |  |  | Y | 온도록 독자 각인 무료 · 1월 31일까지 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[1].name` |  |  | Y | 두손 공방 | 8.0 | 3 |
| 계약(새 필드) | `payload.sponsors[1].nameEn` |  |  | Y | DUSON | 6.5 | 4 |
| 계약(새 필드) | `payload.sponsors[1].category · .area` |  |  | Y | SILVER CRAFT · 망원 | 7.0 | 13 |
| 계약(새 필드) | `payload.sponsors[1].body` |  |  | Y | 하루 수업으로 서로의 반지를 직접 두드려 만드는 은 공방입니다 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[1].benefit` |  |  | Y | 2인 수업 10% 할인 · 코드 ONDO12 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[4].name` |  |  | Y | 오후세시 사진관 | 8.0 | 6 |
| 계약(새 필드) | `payload.sponsors[4].nameEn` |  |  | Y | 3PM STUDIO | 6.5 | 7 |
| 계약(새 필드) | `payload.sponsors[4].category · .area` |  |  | Y | PHOTO STUDIO · 연남 | 7.0 | 13 |
| 계약(새 필드) | `payload.sponsors[4].body` |  |  | Y | 오후 세 시의 자연광으로만 찍는 2인 사진관입니다. 고른 한  | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[4].benefit` |  |  | Y | A4 인화 1장 추가 증정 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[2].name` |  |  | Y | 느린밤 스테이 | 8.0 | 5 |
| 계약(새 필드) | `payload.sponsors[2].nameEn` |  |  | Y | NEURINBAM | 6.5 | 7 |
| 계약(새 필드) | `payload.sponsors[2].category · .area` |  |  | Y | STAY · 강릉 | 7.0 | 13 |
| 계약(새 필드) | `payload.sponsors[2].body` |  |  | Y | 바다가 보이는 방 세 칸짜리 작은 숙소입니다. 체크아웃을 오후 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[2].benefit` |  |  | Y | 평일 2박 시 1박 조식 무료 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[3].name` |  |  | Y | 필름앤필름 | 8.0 | 4 |
| 계약(새 필드) | `payload.sponsors[3].nameEn` |  |  | Y | FILM & FILM | 6.5 | 7 |
| 계약(새 필드) | `payload.sponsors[3].category · .area` |  |  | Y | FILM LAB · 을지로 | 7.0 | 13 |
| 계약(새 필드) | `payload.sponsors[3].body` |  |  | Y | 데이트에서 찍은 필름을 맡기면 현상과 스캔을 마치고 파일을 온 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[3].benefit` |  |  | Y | 현상 + 스캔 2롤에 1롤 값 | 7.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 34 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `sponsored-more.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@sponsor.words[0]` |  |  | Y | Table | 84.0 | 1 |
| 렌더러 계산 | `@sponsor.words[1]` |  |  | Y | Bloom | 78.0 | 2 |
| 렌더러 계산 | `@sponsor.words[2]` |  |  | Y | Print | 84.0 | 1 |
| 렌더러 계산 | `@sponsor.words[3]` |  |  | Y | Letter | 78.0 | 2 |
| 계약(새 필드) | `payload.sponsors[0].name` |  |  | Y | 둘의 식탁 | 8.0 | 3 |
| 계약(새 필드) | `payload.sponsors[0].nameEn` |  |  | Y | DUL TABLE | 6.5 | 6 |
| 계약(새 필드) | `payload.sponsors[0].category · .area` |  |  | Y | DINING · 한남 | 7.0 | 13 |
| 계약(새 필드) | `payload.sponsors[0].body` |  |  | Y | 하루 저녁 여섯 테이블만 받는 2인 코스 식당입니다. 기념일  | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[0].benefit` |  |  | Y | 기념일 디저트 한 접시 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[1].name` |  |  | Y | 종이결 인쇄소 | 8.0 | 5 |
| 계약(새 필드) | `payload.sponsors[1].nameEn` |  |  | Y | JONGIGYEOL | 6.5 | 7 |
| 계약(새 필드) | `payload.sponsors[1].category · .area` |  |  | Y | PRINT · 파주 | 7.0 | 13 |
| 계약(새 필드) | `payload.sponsors[1].body` |  |  | Y | 온도록 매거진의 실물 호를 찍는 인쇄 파트너입니다. 무광 종이 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[1].benefit` |  |  | Y | 실물 호 첫 주문 배송비 무료 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[2].name` |  |  | Y | 월요꽃집 | 8.0 | 3 |
| 계약(새 필드) | `payload.sponsors[2].nameEn` |  |  | Y | MONDAY FLOWERS | 6.5 | 11 |
| 계약(새 필드) | `payload.sponsors[2].body` |  |  | Y | 한 달에 한 번, 월요일 아침에 계절 꽃 한 다발을 보냅니다. | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[2].benefit` |  |  | Y | 첫 달 배송비 무료 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[3].name` |  |  | Y | 우편함 | 8.0 | 2 |
| 계약(새 필드) | `payload.sponsors[3].nameEn` |  |  | Y | POST BOX | 6.5 | 6 |
| 계약(새 필드) | `payload.sponsors[3].body` |  |  | Y | 편지지, 봉투, 우표, 밀랍까지 한 상자에 담은 손편지 세트입 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[3].benefit` |  |  | Y | 느린 우편 1통 무료 | 7.5 | 12 |
| 계약(새 필드) | `payload.sponsors[4].name` |  |  | Y | 향 기록소 | 8.0 | 3 |
| 계약(새 필드) | `payload.sponsors[4].nameEn` |  |  | Y | SCENT ARCHIVE | 6.5 | 9 |
| 계약(새 필드) | `payload.sponsors[4].category · .area` |  |  | Y | PERFUME · 서촌 | 7.0 | 12 |
| 계약(새 필드) | `payload.sponsors[4].body` |  |  | Y | 두 사람이 고른 장소의 기억으로 향을 섞어 작은 병 두 개에  | 7.5 | 11 |
| 계약(새 필드) | `payload.sponsors[4].benefit` |  |  | Y | 2인 조향 수업 15% 할인 | 7.5 | 11 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 35 | 11.0 | 1 |

## `sweet-words.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 고정 그림 | `sw-camera.png` |  |  |  |  |  |  |
| 렌더러 계산 | `@sw.items[i].text` | @sw.items | many |  | 12월 첫날이다! 이번 달도 잘 부탁해. | 8.5 | 15 |
| 렌더러 계산 | `@sw.items[i].dateLine` | @sw.items | many |  | 26.12.01 — 서영 | 6.5 | 7 |
| 렌더러 계산 | `@sw.items[i].text` | @sw.items | few |  | 첫눈 오면 제일 먼저 너한테 보내려고 창밖만 보고 있어. | 15.0 | 10 |
| 렌더러 계산 | `@sw.items[i].dateLine` | @sw.items | few |  | 26.12.13 — 서영 | 7.5 | 7 |
| 렌더러 계산 | `@page` |  |  |  | 08 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `tm-opener.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 두 사람의 사진 | `@tm.openerPhoto` |  |  | Y |  |  |  |
| 렌더러 계산 | `@tm.themeLabel` |  |  |  | THEME OF DECEMBER | 11.0 | 13 |
| 계약 | `payload.theme.headline` |  |  |  | 한강을 좋아했던어느 달 | 60.0 | 10 |
| 계약 | `payload.theme.lead` |  |  |  | 12월, 두 사람의 기록에 가장 자주 나온 곳은 한강이었습니다 | 8.5 | 44 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 09 | 11.0 | 1 |

## `tm-story.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@tm.runHead` |  |  |  | THIS MONTH, US — 이달의 우리 · STORY 01 | 6.5 | 81 |
| 계약 | `payload.articles[i].photoAiCaption` |  |  | Y | 강가 계단에서 영상을 고르는 손12.09 오후 6:57 · 서 | 6.5 | 2 |
| 두 사람의 사진 | `payload.articles[i].photo` |  |  | Y |  |  |  |
| 계약 | `payload.articles[i].title` |  |  |  | 무서운 이야기는강가에서 | 54.0 | 9 |
| 계약(새 필드) | `payload.articles[i].kicker` |  |  |  | 해가 지면 강으로 — 12월, 해 진 뒤 강에 간 날 5번 | 7.0 | 76 |
| 렌더러 계산 | `@tm.bodyParasA[i].text` | @tm.bodyParasA |  |  | 12월에 두 사람이 한강에 간 날은 아홉 날, 그중 다섯 날은 | 9.5 | 26 |
| 계약(새 필드) | `payload.articles[i].quote.text` |  |  | Y | “여기서 들으면 덜 무서워.”“아니, 더 무서운데.” | 13.0 | 19 |
| 계약(새 필드) | `payload.articles[i].quote.attribution` |  |  | Y | 12.09 — 서영 · 세준 | 6.5 | 38 |
| 렌더러 계산 | `@tm.bodyParasB[i].text` | @tm.bodyParasB |  |  | 이번 달 강가에서 함께 본 영상은 모두 11편. 가장 늦게 자 | 9.5 | 26 |
| 계약 | `payload.articles[i].evidence` |  |  | Y | 12.09 · 12.12 · 12.19 · 12.23 · 12 | 6.5 | 35 |
| 렌더러 계산 | `@page` |  |  |  | 10 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |

## `tm-story-dark.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 두 사람의 사진 | `payload.articles[i].photo` |  |  | Y |  |  |  |
| 렌더러 계산 | `@tm.runHead` |  |  |  | THIS MONTH, US — 이달의 우리 · STORY 02 | 6.5 | 81 |
| 렌더러 계산 | `@tm.storyLabel` |  |  |  | STORY 02 | 11.0 | 24 |
| 계약 | `payload.articles[i].title` |  |  |  | 노을은강에서 끝났다 | 34.0 | 7 |
| 계약(새 필드) | `payload.articles[i].quote.text` |  |  | Y | “화면 속 노을 보다가,진짜 노을 보러 나왔어.” | 11.0 | 24 |
| 계약(새 필드) | `payload.articles[i].quote.attribution` |  |  | Y | 12.14 — 세준의 메모 | 6.5 | 40 |
| 렌더러 계산 | `@tm.bodyParasA[i].text` | @tm.bodyParasA |  |  | 12월 14일, 두 사람은 강 건너 여의도의 한 애니메이션 전 | 8.5 | 16 |
| 렌더러 계산 | `@tm.bodyParasB[i].text` | @tm.bodyParasB |  |  | 전시장을 나와 향한 곳은 다시 강이었습니다. 걸어서 12분,  | 8.5 | 16 |
| 렌더러 계산 | `@issue.footerBand` |  |  |  | ONDOLOG — DEC. 2026 | 6.5 | 12 |
| 렌더러 계산 | `@page` |  |  |  | 11 | 11.0 | 1 |

## `tm-story-pair.html`

| 출처 | 경로 | 반복 | 변형 | 빠짐 | 견본 값 | pt | 한 줄 |
|---|---|---|---|---|---|---|---|
| 렌더러 계산 | `@tm.runHead` |  |  | Y | THIS MONTH, US — 이달의 우리 · STORY 03 | 6.5 | 81 |
| 두 사람의 사진 | `@tm.pairPhotos[0]` |  |  | Y |  |  |  |
| 렌더러 계산 | `@tm.pairPhotoCaption[0]` |  |  | Y | 빨간 문 북카페 입구 — 12.20 오후 2:10 · 세준 촬 | 6.5 | 1 |
| 계약(새 필드) | `payload.articles[i].quote.text` |  |  | Y | “맥주는강에서 마시자.” | 22.0 | 10 |
| 계약(새 필드) | `payload.articles[i].quote.attribution` |  |  | Y | 12.07 — 세준 | 6.5 | 36 |
| 렌더러 계산 | `@tm.pairArticles[i].storyLabel` | @tm.pairArticles |  | Y | STORY 03 | 6.5 | 32 |
| 렌더러 계산 | `@tm.pairArticles[i].title` | @tm.pairArticles |  | Y | 강으로 가는 길의 빨간 문 | 14.0 | 14 |
| 렌더러 계산 | `@tm.pairArticles[i].body` | @tm.pairArticles |  | Y | 한강까지 걸어서 10분, 골목 안쪽의 빨간 문 북카페는 이번  | 8.5 | 24 |
| 계약 | `payload.closing` |  |  | Y | 강은 다음 달에도 그 자리에 있습니다. 1월의 두 사람은 어디 | 10.0 | 19 |
| 두 사람의 사진 | `@tm.pairPhotos[1]` |  |  | Y |  |  |  |
| 렌더러 계산 | `@tm.pairPhotoCaption[1]` |  |  | Y | 비 오던 날의 담쟁이 건물12.21 · 서영 촬영 | 6.5 | 2 |
| 렌더러 계산 | `@page` |  |  | Y | 12 | 11.0 | 1 |
| 렌더러 계산 | `@issue.footerBand` |  |  | Y | ONDOLOG — DEC. 2026 | 6.5 | 12 |
