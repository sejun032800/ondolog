/**
 * K02 제작 현황 · K01 "두 사람이 채울 것 N" - 코너마다 상태 칩 하나(결정론 · 순수 함수 · 위임 `m20-b` 0-1 · R158-12).
 *
 * 칩 4가지(디자인 N-R20 K02): 두 사람 차례(`action` - 답하기 › · 기록하기 ›) · 준비됨(`ready`) · 모으는 중(`collecting`) · 대기 중(`waiting` + 이유 한 줄).
 * 우리 사이는 **상대 진행 여부를 드러내지 않는다**(디자인 L03): 내가 보냈으면 "함께 열려요"(`together`) - 상대가 보냈는지는 입력에도 없다.
 * 대기 이유는 발행 노트 빠짐 문장과 같은 뜻을 해요체로(디자인 문구표 K02 "대기 이유"). 재촉 · 약속 · 판정 말 0.
 * 특별 게스트 줄(R163-8 · R164-7): 2.0-C에서 켬(`SHOW_GUEST_ROW = true`). 기념일 없는 달 = 대기 "다음 기념일이 있는 달에 열려요" ·
 *   기념일 달 링크 없음 = 두 사람 차례(링크 만들기 ›) · 링크 열림 = 모으는 중(받은 글 n / 10) · 닫힘 = 두 사람 차례(고르기 ›).
 */

export type ChipKind = 'action' | 'ready' | 'collecting' | 'waiting' | 'together'

export interface ProductionRow {
  key: 'couple_interview' | 'offline_setlog' | 'special_guest' | 'date_archive' | 'sweet_words' | 'love_dna' | 'rough_guess' | 'league' | 'over_shoulder'
  title: string
  line: string
  chip: ChipKind
  /** 칩 글자. */
  chipLabel: string
  group: 'together' | 'auto'
}

export interface ProductionInput {
  /** 이번 주 회차 - 내 제출 여부 · 공개 여부 · 문항 수. 회차가 아직 없으면 null(열면 만들어진다 - 내 차례). */
  interview: { submittedByMe: boolean; revealed: boolean; questionCount: number } | null
  setlogMonthCount: number
  counts: { messages: number; photos: number; dates: number } | null
  personality: { me: boolean; partner: boolean }
  /** 이번 달 대화가 오간 주 수(KST 월요일 시작). 못 셌으면 null. */
  chatWeeks: number | null
  /** 2.0-C 특별 게스트 - 이번 달 기념일(없으면 null · 생일 0) · 이번 달 링크(없으면 null). 없으면(옛 호출) 기념일 없는 달로 본다. */
  guest?: { milestone: { date: string; label: string } | null; invite: { open: boolean; received: number } | null }
}

/** 특별 게스트 줄 표시(R163-8 · R164-7) - 2.0-C에서 켬. */
export const SHOW_GUEST_ROW = true

/** 어림짐작 채팅 하한(MASTER 17-9 "채팅 30건 미만이면 4 · 5 · 6 · 7 제외" - 엔진 `ROUGH_GUESS_V0.minMessages`와 같은 값). */
export const ROUGH_GUESS_MIN_MESSAGES = 30
/** 연애리그 발행 조건(기획서 1절 #5 "채팅이 있는 주가 2주 이상"). */
export const LEAGUE_MIN_CHAT_WEEKS = 2

export const PRODUCTION_COPY = {
  title: '제작 현황',
  together: '두 사람이 채우는 것',
  auto: '자동으로 모이는 것',
  answer: '답하기 ›',
  record: '기록하기 ›',
  ready: '준비됨',
  collecting: '모으는 중',
  waiting: '대기 중',
  openTogether: '함께 열려요',
  noPersonality: '성격 정보가 아직 없어요',
  leagueWait: '대화가 오간 주가 두 주가 되면 실려요',
  overShoulderWait: '함께하는 커플이 더 모이면 열려요',
  guestWait: '다음 기념일이 있는 달에 열려요',
  guestMake: '링크 만들기 ›',
  guestPick: '고르기 ›',
  guestReceived: (n: number) => `받은 글 ${n} / 10`,
  collectingChat: '대화 기록을 모으는 중',
  collectingDates: '데이트 기록을 모으는 중',
  entry: '제작 현황 ›',
  toFill: '두 사람이 채울 것',
} as const

export function productionRows(input: ProductionInput, opts: { showGuest?: boolean } = {}): ProductionRow[] {
  const C = PRODUCTION_COPY
  const both = input.personality.me && input.personality.partner
  const m = input.counts?.messages ?? 0
  const iv = input.interview
  const n = iv?.questionCount ?? 3
  const rows: ProductionRow[] = [
    iv?.revealed
      ? { key: 'couple_interview', title: '우리 사이', line: '서로의 답이 열렸어요', chip: 'ready', chipLabel: C.ready, group: 'together' }
      : iv?.submittedByMe
        ? { key: 'couple_interview', title: '우리 사이', line: `이번 주 질문 ${n}개`, chip: 'together', chipLabel: C.openTogether, group: 'together' }
        : { key: 'couple_interview', title: '우리 사이', line: `이번 주 질문 ${n}개 · 내 차례예요`, chip: 'action', chipLabel: C.answer, group: 'together' },
    { key: 'offline_setlog', title: '각자의 하루', line: `이번 달 ${input.setlogMonthCount}건 · 데이트 없던 날의 하루`, chip: 'action', chipLabel: C.record, group: 'together' },
    ...((opts.showGuest ?? SHOW_GUEST_ROW)
      ? [guestRow(input.guest)]
      : []),
    input.counts && input.counts.dates > 0
      ? { key: 'date_archive', title: '함께한 하루', line: `데이트 ${input.counts.dates} · 사진 ${input.counts.photos}`, chip: 'ready', chipLabel: C.ready, group: 'auto' }
      : { key: 'date_archive', title: '함께한 하루', line: C.collectingDates, chip: 'collecting', chipLabel: C.collecting, group: 'auto' },
    m > 0
      ? { key: 'sweet_words', title: '다정한 말들', line: `대화 ${m}`, chip: 'ready', chipLabel: C.ready, group: 'auto' }
      : { key: 'sweet_words', title: '다정한 말들', line: C.collectingChat, chip: 'collecting', chipLabel: C.collecting, group: 'auto' },
    both
      ? { key: 'love_dna', title: '두 사람의 결', line: '성격 정보 두 사람 모두 있음', chip: 'ready', chipLabel: C.ready, group: 'auto' }
      : { key: 'love_dna', title: '두 사람의 결', line: C.noPersonality, chip: 'waiting', chipLabel: C.waiting, group: 'auto' },
    !both
      ? { key: 'rough_guess', title: '어림짐작', line: C.noPersonality, chip: 'waiting', chipLabel: C.waiting, group: 'auto' }
      : m >= ROUGH_GUESS_MIN_MESSAGES
        ? { key: 'rough_guess', title: '어림짐작', line: `대화 ${m}`, chip: 'ready', chipLabel: C.ready, group: 'auto' }
        : { key: 'rough_guess', title: '어림짐작', line: C.collectingChat, chip: 'collecting', chipLabel: C.collecting, group: 'auto' },
    both && input.chatWeeks !== null && input.chatWeeks >= LEAGUE_MIN_CHAT_WEEKS
      ? { key: 'league', title: '연애리그 · 별지', line: `대화가 오간 주 ${input.chatWeeks}주`, chip: 'ready', chipLabel: C.ready, group: 'auto' }
      : { key: 'league', title: '연애리그 · 별지', line: both ? C.leagueWait : C.noPersonality, chip: 'waiting', chipLabel: C.waiting, group: 'auto' },
    { key: 'over_shoulder', title: '어깨너머', line: C.overShoulderWait, chip: 'waiting', chipLabel: C.waiting, group: 'auto' },
  ]
  return rows
}

function guestRow(g: ProductionInput['guest']): ProductionRow {
  const C = PRODUCTION_COPY
  const base = { key: 'special_guest' as const, title: '특별 게스트', group: 'together' as const }
  const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`
  if (g?.invite?.open) return { ...base, line: C.guestReceived(g.invite.received), chip: 'collecting', chipLabel: C.collecting }
  if (g?.invite) return { ...base, line: C.guestReceived(g.invite.received), chip: 'action', chipLabel: C.guestPick }
  if (g?.milestone) return { ...base, line: `${md(g.milestone.date)} · ${g.milestone.label}`, chip: 'action', chipLabel: C.guestMake }
  return { ...base, line: C.guestWait, chip: 'waiting', chipLabel: C.waiting }
}

/** K01 "두 사람이 채울 것 N" - 지금 내 차례인 코너 수(재촉 문구 0 · 수만). */
export function toFillCount(rows: readonly ProductionRow[]): number {
  return rows.filter((r) => r.chip === 'action').length
}

/** 이번 달(KST)의 대화가 오간 주 수 - 월요일 시작. 메시지 시각 목록에서 센다. */
export function chatWeeksOf(sentAts: readonly string[]): number {
  const weeks = new Set<number>()
  for (const at of sentAts) {
    const ms = Date.parse(at)
    if (Number.isNaN(ms)) continue
    const day = Math.floor((ms + 9 * 3_600_000) / 86_400_000)
    weeks.add(Math.floor((day + 3) / 7))   // 1970-01-01은 목요일 - +3이면 월요일에 주가 바뀐다
  }
  return weeks.size
}
