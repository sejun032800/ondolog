/**
 * 코너 3종이 함께 쓰는 입력 레코드 모양과 프롬프트 공통부
 * (docs/ONDOLOG_MASTER.md §17-0-4-A, §17-0-5-F, §17-0-7).
 *
 * ── 이 디렉터리의 규칙 ───────────────────────────────────────────────────
 * 코너 코드는 **전송 방식을 모른다**(규칙 G, 17-0-5-F). 이 디렉터리의 실행 코드에는 부르고 기다리는 코드가
 * 없다 - 전부 동기 순수 함수와 선언이다. 호출은 골격(`cornerPipeline.ts`의 `runCornerModule`)이 한다.
 * 캐시 지점은 `cacheBreakpoint`로 표시만 하고, 그것을 전송 형식으로 옮기는 것은 `llmClient.ts`뿐이다.
 *
 * ── 입력 레코드 ─────────────────────────────────────────────────────────
 * 아래 레코드 모양은 **입력 조립 계약 원본 (MASTER §17-0-9)**이다. 입력 조립(`../inputAssembly.ts`)이 이 타입을 채워
 * 넘기고, 채우는 규칙(조회·기간·재소환·잠긴 데이터·시각 변환·필드 채우기)은 §17-0-9가 정한다. 이 파일이 모양의
 * 원본이므로 입력 조립은 레코드 모양을 다른 곳에 다시 정의하지 않는다.
 * 문서가 정한 것은 "레코드가 ID·시각·재소환 표시·커플을 싣는다"(17-0-4-B)와 "계산이 필요한 원문 값은 입력 조립이
 * `source`에 미리 싣는다"(17-0-4)이다. `source`의 필드 이름은 이 코너들이 `copy` 선언으로 가리키는 이름이다.
 * 표기 문자열(`attribution.display`)은 입력 조립이 시간대 라벨 함수(`timeOfDayLabel`)로 만들어 싣는다.
 */

import type { ScopedRecord } from '../cornerPipeline.ts'
import type { PromptBlock } from '../llmRequest.ts'
import type { Attribution, PhotoRef, UserNote } from '../../../../src/types/corners/storedContent.ts'
import { kstWeekdayOf, weekdayOf } from '../../../../src/engine/corners/contentChecks.ts'

// ---------------------------------------------------------------------------
// 입력 레코드
// ---------------------------------------------------------------------------

/** 채팅 메시지의 원문 필드. 골격이 이 값을 그대로 옮겨 적는다 - LLM이 쓰지 않는다. */
export type ChatMessageSource = {
  /** 화자 이름 복사본(탈퇴 대비, CORNER_CONTENT §0-1). */
  readonly speaker: string
  /** 원문 그대로. 요약·교정·이모지 제거 금지. */
  readonly text: string
  /** 메시지 시각, ISO8601(+09:00 표기). */
  readonly at: string
  /**
   * 입력 조립이 `timeOfDayLabel`로 만든 출처 표기. `Attribution.source`는 레코드 종류와 1:1이다(§17-0-9-F) -
   * 메시지 레코드의 표기는 항상 `'chat'`이다. 사진·데이트 레코드는 `attribution`을 싣지 않는다.
   */
  readonly attribution: Attribution & { readonly source: 'chat' }
}

export interface ChatMessageRecord extends ScopedRecord {
  readonly kind: 'message'
  readonly source: ChatMessageSource
}

/** 사진 근거의 원문 필드(17-5). */
export type PhotoSource = {
  /** 목적지 경로 `{couple_id}/{issue_id}/{entry_id}.{ext}`(§17-0-10-D) - 입력 조립이 처음부터 싣는다. 사후 치환은 없다. */
  readonly path: string
  /** 촬영 시각 ISO8601. 시각을 모르는 사진은 날짜만("2026-12-21" · R204-2) - 00:00을 지어내지 않는다. */
  readonly at: string
}

export interface PhotoRecord extends ScopedRecord {
  readonly kind: 'photo'
  readonly source: PhotoSource
}

/** 두 사람이 남긴 메모 · 그림. `id`(`data_entries.id`)는 입력 조립이 늘 채운다 - ink만 읽고, 저장 스키마(`UserNoteSchema`)에는 없어 저장되지 않는다. */
export type NoteSource = UserNote & { readonly id?: string }

/** 데이트 한 건의 정거장(17-1). 사진·유저 기록은 입력 조립이 채운다. */
export type DateStopSource = {
  /** `date_stops.id` - 입력 조립이 늘 채운다. ink만 읽고, v2.2.0의 요청과 저장 내용에는 싣지 않는다. */
  readonly id?: string
  readonly seq: number
  /** 표시용 문자열 "14:20". 모르면 칸째 없다(R204-2). */
  readonly time?: string
  readonly placeName: string | null
  readonly lat: number | null
  readonly lng: number | null
  readonly photos: readonly PhotoRef[]
  readonly userNotes: readonly NoteSource[]
}

/** 데이트 레코드의 원문 필드(17-1·17-5). */
export type DateSource = {
  /** "2026-08-19". */
  readonly dateOn: string
  readonly region: string | null
  /** 17-1 "그때 그 시절" 재소환 사유. 재소환이 아니면 null. */
  readonly recallReason: 'anniversary' | 'sparse_month' | 'never_featured' | null
  readonly stops: readonly DateStopSource[]
  /**
   * 정거장에 속하지 않고 데이트에만 묶인 사진·유저 기록(§17-0-9-F "`date_stop_id` 우선, null이면 `date_id`로 데이트
   * 단위에 붙인다"). 입력 조립은 항상 채운다. 선택 필드인 것은 이 필드가 생기기 전의 코너 코드·시험이 그대로
   * 컴파일되게 하려는 것뿐이다. 코너가 이 값을 지면에 쓸지는 코너 기획의 몫이다.
   */
  readonly dateLevel?: {
    readonly photos: readonly PhotoRef[]
    readonly userNotes: readonly NoteSource[]
  }
}

export interface DateRecord extends ScopedRecord {
  readonly kind: 'date'
  readonly source: DateSource
}

// ---------------------------------------------------------------------------
// 프롬프트 공통부
// ---------------------------------------------------------------------------

/**
 * 공통 원칙 - 세 코너가 같은 문구를 쓴다(system 블록 1, 정적). 캐시 표시를 붙인다 - 이 블록까지가 코너와
 * 무관한 접두라 세 코너가 같은 접두를 공유한다. 요청마다 달라지는 내용은 이 안에 두지 않는다.
 */
export const COMMON_PRINCIPLES_BLOCK: PromptBlock = {
  text: [
    '너는 커플의 기록으로 매거진 지면을 만드는 편집자다. 평론가도 심판도 아니다.',
    '',
    '원칙',
    '- 고르고, 배치하고, 이어 붙인다. 좋다·나쁘다를 말하지 않는다.',
    '- 점수, 등급, 평가, 판정, 조언, 예측, 원인 지목을 쓰지 않는다. 그런 값을 담을 키도 만들지 않는다.',
    '- 두 사람의 기록이 주인공이다. 두 사람이 남긴 글·그림이 있으면 AI는 물러난다.',
    '- 원문은 고치지 않는다. 입력의 메시지·데이트·사진은 id로만 가리킨다. 원문 텍스트는 출력에 옮겨 적지도, 요약하거나 다시 풀어 쓰지도 않는다. 원문은 파이프라인이 id로 채운다.',
    '- 입력에 없는 id, 장소, 사실을 만들지 않는다. 사진은 입력에 찍힌 시각이나 장수만 있고 내용이 없다. 사진 속 모습을 짐작해 쓰지 않는다.',
    '- 재료가 맞지 않으면 억지로 채우지 말고 지시된 빈 결과를 낸다. 억지로 채운 지면은 빈 지면보다 나쁘다.',
    '- 감상하지 않는다. 상황과 정황만 담백하게 쓴다.',
    '- 두 사람을 가리킬 때는 "두 사람"이라고 씁니다. "두 분", "유저", "사용자"는 쓰지 않습니다.',
    '- 출력은 JSON 객체 하나뿐이다. 코드 펜스나 설명 문장을 붙이지 않는다.',
    '- 출력 JSON의 키는 코너 지시에 적힌 것만 쓴다. 다른 키를 만들지 않는다.',
    '',
    '쓰기 전의 판단 기준',
    '- 쓴 문장을 두 사람이 각자 읽는다고 생각한다. 한쪽이라도 불편해질 여지가 있으면 쓰지 않는다.',
    '- 쓰지 않는 것: 잘잘못 판정, 한쪽 편들기, 관계에 대한 진단·훈수, 특정인의 행동·태도를 문제 삼기, 데이터가 없는데 지어내기.',
    '- 쓰는 것: 입력에서 확인되는 사실의 서술, 두 사람 모두에게 해당하는 서술.',
    '- 쓰지 않는 문장의 예: "한쪽이 먼저 사과했어야 했습니다"(잘잘못 판정), "한쪽의 서운함이 이해되는 상황입니다"(편들기), "두 사람은 대화가 부족합니다"(관계 진단), "답장에 소홀해졌습니다"(특정인의 태도 문제 삼기).',
    '',
    '말투 (칸마다 정해져 있다 - 코너 지시가 칸마다 어느 쪽인지 적는다)',
    '- 글 칸(리드, 본문, 마무리): 모든 문장을 합니다체(~습니다, ~입니다)로 끝낸다.',
    '- 라벨 칸(헤드라인, 제목, 신호 값, 캡션, 정황, 근거): 명사형("~한 날", "양평역 앞 시장")이나 연결형("~있어서")으로 끝낸다. ~다체(~했다, ~이다)와 반말은 쓰지 않는다.',
    '- 질문 칸(맞춤 질문): 해요체(~요?, ~까요?, ~나요?)로 끝낸다.',
    '- 반말은 어느 칸에도 쓰지 않는다. 원문을 따옴표로 인용한 부분은 말투 규칙의 대상이 아니다.',
    '',
    '숫자와 시각',
    '- 시각은 입력의 시각 값 그대로 쓴다. 반올림하거나 어림하지 않는다(13:10을 "오후 1시"로 쓰지 않는다).',
    '- 시각은 앞말 + 12시간제 숫자로 쓴다. 앞말은 "오전"/"오후", 또는 시간대 "새벽"(00:00~05:59) · "아침"(06:00~10:59) · "낮"(11:00~16:59) · "저녁"(17:00~20:59) · "밤"(21:00~02:59) 중 그 시각이 드는 것이다. 정각이면 "오후 4시"처럼 분을 뺀다. 12:00은 "정오", 00:00은 "자정"으로 써도 된다. 앞말 없는 시각("7시"), "13시 10분"·"13:10" 같은 24시 표기, "반"은 쓰지 않는다. 예: 13:10 -> "오후 1시 10분" 또는 "낮 1시 10분", 12:30 -> "낮 12시 30분", 19:00 -> "저녁 7시", 11:20 -> "오전 11시 20분".',
    '- 날짜와 개수(사진 n장 등)도 입력에 있는 값만 쓴다. 입력에 없는 숫자를 만들지 않는다.',
    '- 요일은 입력 레코드의 weekday 칸에서만 가져다 쓴다. 메시지 문맥으로 요일을 짐작하지 않는다. 낱개 요일("토요일")을 쓸 때는 그 날짜를 같은 문장에 함께 쓴다. 묶음("평일", "주말", "토요일마다")은 그 문장의 날짜나 그 칸의 근거 레코드 날짜가 모두 그 조건에 맞을 때만 쓴다.',
  ].join('\n'),
  cacheBreakpoint: true,
}

/** 입력 레코드 한 건을 한 줄 JSON으로 - 따옴표·개행이 안전하게 이스케이프된다. */
export function jsonLine(value: unknown): string {
  return JSON.stringify(value)
}

/** 채팅 메시지를 프롬프트에 싣는 줄. LLM은 이 `id`로만 메시지를 가리킨다. */
export function messageLine(record: ChatMessageRecord): string {
  // 84-c(R133-5 ③): 요일은 엔진이 KST로 계산해 싣는다 - 모델이 문맥으로 짐작하지 않게.
  return jsonLine({
    id: record.id,
    speaker: record.source.speaker,
    at: record.source.at,
    weekday: kstWeekdayOf(record.source.at),
    text: record.source.text,
  })
}

/** 날짜만 있는 값인가 - 시각을 모른다는 표시다. 값이 00:00인지로 가리지 않는다(진짜 자정은 시각까지 적혀 있다). */
export function isDateOnly(at: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(at)
}

/** 사진을 프롬프트에 싣는 줄(17-5). 시각을 모르면 시각 칸(`at`) 없이 날짜만 보낸다. */
export function photoLine(record: PhotoRecord): string {
  const at = record.source.at
  return jsonLine({ id: record.id, ...(isDateOnly(at) ? { date: at } : { at }), weekday: kstWeekdayOf(at) })
}

/** 레코드를 시각 오름차순으로(같으면 id) - 프롬프트에 싣는 순서를 입력 순서와 무관하게 결정론으로 만든다. */
export function inChronologicalOrder<T extends ScopedRecord>(records: readonly T[]): T[] {
  return [...records].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/**
 * 데이트를 프롬프트에 싣는 줄. 유저 기록(`userNotes`)은 있으면 그 구간에 AI가 쓰지 않는다는 신호이고, 내용은
 * 제목·질문을 만드는 맥락으로만 쓴다. `includeRecalled`: 17-1만 재소환 표시를 싣는다.
 *
 * `includeDateLevel`: 17-1만 데이트 단위 사진·유저 기록(`DateSource.dateLevel`)을 읽기 전용 맥락으로 싣는다
 * (§17-0-9-F-2, r59). 정거장에 속하지 않고 데이트 하루에 묶인 것이라 `stops` 밖 `dateLevel` 키에 둔다. 모양은 구간과
 * 같다(`photoCount`, `userNotes` = 메모는 `{type,text}`, 그림은 `{type}`). 출력에 쓰이는 값이 아니다 - 저장 스키마에
 * 옮겨 적는 선언(`copy`)에 없고, 지면에 인용하는 방식은 M1c 뒤에 정한다. 17-5는 싣지 않는다(프롬프트가 바뀌지 않는다).
 */
export function dateLine(record: DateRecord, includeRecalled: boolean, includeDateLevel = false): string {
  const dateLevel = record.source.dateLevel
  return jsonLine({
    id: record.id,
    dateOn: record.source.dateOn,
    weekday: weekdayOf(record.source.dateOn),
    region: record.source.region,
    ...(includeRecalled ? { recalled: record.recalled === true } : {}),
    stops: record.source.stops.map((s) => ({
      seq: s.seq,
      time: s.time,
      placeName: s.placeName,
      photoCount: s.photos.length,
      userNotes: s.userNotes.map((n) => (n.type === 'memo' ? { type: n.type, text: n.text } : { type: n.type })),
    })),
    ...(includeDateLevel && dateLevel !== undefined
      ? {
          dateLevel: {
            photoCount: dateLevel.photos.length,
            userNotes: dateLevel.userNotes.map((n) => (n.type === 'memo' ? { type: n.type, text: n.text } : { type: n.type })),
          },
        }
      : {}),
  })
}
