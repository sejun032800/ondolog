/**
 * 시간대 라벨 — 메시지 시각에서 "아침"·"저녁" 같은 라벨을 만든다
 * (docs/ONDOLOG_MASTER.md §17-0-7 "17-4 시간대 라벨", r45).
 *
 * 예: "— 2026.08.22 09:20, 아침 대화 중"의 "아침". **파이프라인이 결정론적으로 만든다. LLM이 쓰지 않는다.**
 * 이 함수는 라벨 하나만 만든다. 표기 문자열 전체를 조립하는 것은 입력 조립의 일이고, 그때 같은 함수를
 * 부른다(기간 판정을 한 함수에 둔 것과 같은 이유). 3단계에서는 코너 픽스처가 이 함수로 표기값을 만들어
 * 표기 형식을 입력 조립 전에 시험한다.
 *
 * ── 한국 시간은 고정 오프셋 +09:00으로 계산한다 ──────────────────────────
 * 실행 환경의 시간대에 기대지 않는다. Edge Function은 UTC로, 개발 기기는 한국 시간으로 돌아 같은 코드가
 * 다른 라벨을 낼 수 있기 때문이다. 한국은 일광 절약 시간이 없어 고정 오프셋이 정확하다. 그래서 이
 * 파일은 `getHours()`·`toLocale*`·`Intl` 같은 **실행 환경 시간대를 읽는 호출을 쓰지 않는다** - 순간(밀리초)에
 * 오프셋을 더한 뒤 `getUTC*`만 읽는다.
 *
 * 위치는 `supabase/functions/_shared/`다. `src/engine/`에 두지 않는다 - 시각을 날짜로 읽는 일이 정적
 * 규칙 A(결정론 금지 식별자)와 부딪힌다(r45).
 *
 * ── 라벨과 경계 (ROADMAP R185-5 · R134-2 구간 - 매거진 지면의 모든 시각 낱말이 이 표 하나) ──────────
 * | 라벨 | 한국 시간 |
 * |---|---|
 * | 밤 | 00:00 – 02:59 (R134-2가 00–02시에 밤 · 새벽 둘 다 허용한 것 중 "밤"으로 고정 - R185-5) |
 * | 새벽 | 03:00 – 05:59 |
 * | 아침 | 06:00 – 10:59 |
 * | 낮 | 11:00 – 16:59 |
 * | 저녁 | 17:00 – 20:59 |
 * | 밤 | 21:00 – 23:59 |
 *
 * 경계는 앞쪽 포함·뒤쪽 배타다(06:00은 아침, 05:59:59.999는 새벽). 2026-12 H3b 전에는 새벽 00–04 · 아침 05–10(§17-0-7 옛 표)이었다 -
 * 05시 경계를 R185-5대로 고쳤다. 렌더러(`render/garden_fields.py` `TIME_OF_DAY_LABELS`)는 이 표를 옮겨 적고 시험이 두 표가 같은지 대조한다.
 * 라벨 문구는 디자인이 바꿀 수 있다 - 문구는 `TIME_OF_DAY_LABELS` 한 곳에만 둔다.
 */

export type TimeOfDayLabel = '새벽' | '아침' | '낮' | '저녁' | '밤'

/** 한국 표준시 고정 오프셋(분). 일광 절약 시간이 없다. */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/**
 * 시작 시각(한국 시간, 시)이 작은 것부터. 각 구간은 `[startHour, 다음 startHour)`.
 * 문구를 바꿀 때는 `label`만 고친다.
 */
export const TIME_OF_DAY_LABELS: readonly { readonly startHour: number; readonly label: TimeOfDayLabel }[] = [
  { startHour: 0, label: '밤' },
  { startHour: 3, label: '새벽' },
  { startHour: 6, label: '아침' },
  { startHour: 11, label: '낮' },
  { startHour: 17, label: '저녁' },
  { startHour: 21, label: '밤' },
]

/**
 * 순간 `at`의 한국 시간 시각으로 라벨을 정한다. 실행 환경의 시간대와 무관하다.
 * 날짜가 아닌 값은 추측하지 않고 던진다(`RangeError`).
 */
export function timeOfDayLabel(at: Date): TimeOfDayLabel {
  const ms = at.getTime()
  if (Number.isNaN(ms)) {
    throw new RangeError('timeOfDayLabel: 날짜가 아닌 값')
  }
  // 오프셋을 더한 가상의 UTC 시각에서 `getUTCHours`를 읽는다 - 이 값은 한국 시간의 시(時)다.
  const hourInKorea = new Date(ms + KST_OFFSET_MS).getUTCHours()
  let label: TimeOfDayLabel = TIME_OF_DAY_LABELS[0].label
  for (const band of TIME_OF_DAY_LABELS) {
    if (hourInKorea >= band.startHour) label = band.label
  }
  return label
}
