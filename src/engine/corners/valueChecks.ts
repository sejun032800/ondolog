/**
 * 값 검사 최소판 (ROADMAP r124 R124-4) - **온도록(AI)이 쓴 문장 칸**의 길이 상한과 금지 표현.
 * 위임: .claude/state/prompts/phase-7/84-a-dispatch-llm-safety.md §6
 *
 * - 대상은 LLM 출력의 AI 문장 칸뿐이다. 유저 원문(메시지 · 메모)은 고치지도 거르지도 않는다(CLAUDE.md "원문 우선").
 * - 걸리면 골격이 `schema_invalid`로 기록한다 → 기존 정책대로 1회 재요청 → 그래도 걸리면 코너 실패(`pipelineContracts.ts`).
 * - 금지 표현은 **이미 문서에 있는 정책어만** 쓴다(새 단어를 지어내지 않는다 - 근거 줄을 항목 옆에 둔다).
 *   키 이름 검사(`forbiddenKeys.ts`)와 따로다 - 그쪽은 키, 이쪽은 값.
 * - 말투(해요체) 검사는 84-c(R124-4). 길이는 코드포인트로 센다(`storedContent.ts` `codePointLength`와 같은 셈).
 * 순수 함수(시계 · 난수 0).
 */

/** 한 칸의 규칙. `path`는 LLM 출력 안의 경로(`articles[].title` 꼴 - `[]`는 배열의 모든 항목). */
export interface ValueRule {
  readonly path: string
  readonly maxLength: number
}

/**
 * 금지 표현 - 문서에 있는 정책어 그대로(부분 문자열로 찾는다).
 * 근거:
 * - `불안형` · `회피형` · `혼란형`: MASTER §10-5-3 2992줄 "애착 유형명(불안형·회피형·혼란형)을 그대로 쓰면 유저가 상처받고 … 이름은 전부 재프레이밍"
 * - `잘잘못` · `편들기` · `진단` · `훈수`: MASTER §3-7 418~420줄 금지 칸("잘잘못 판정" · "한쪽 편들기" · "관계에 대한 진단·훈수")
 * - `판정` · `평가` · `점수` · `등급` · `순위`: MASTER §17-0-4 금지 키 표의 한국어 항목(코드 원본 `forbiddenKeys.ts:35-36` '점수·등급' · '판정·진단' 갈래) - 원칙 ①
 *   "AI가 판정하지 않는다"를 값에도 적용(R124-4 "진단 · 평가 단어")
 */
export const FORBIDDEN_VALUE_EXPRESSIONS: readonly string[] = [
  '불안형',
  '회피형',
  '혼란형',
  '잘잘못',
  '편들기',
  '진단',
  '훈수',
  '판정',
  '평가',
  '점수',
  '등급',
  '순위',
]

/**
 * 84-g(ROADMAP r143 R143-3 ①) 지면에서 두 사람을 가리키는 낱말 - "두 사람"으로 쓴다(프롬프트 공통 원칙과 같은 기준, R134-1 · R172-5).
 * 부분 문자열로 찾는다("사용자 이름"처럼 붙은 말도 걸림). **따옴표 안 원문 인용은 검사 밖**(84-c `stripQuoted`와 같은 규칙) -
 * 원문 칸(메시지 · 메모)은 애초에 값 규칙의 대상 칸이 아니다. 어기면 위와 같이 재요청 1회 → 빠짐.
 * 위 정책어 목록은 84-a 그대로(따옴표 제외를 새로 더하지 않음).
 * R172-5: "두 분"(`TWO_PEOPLE_BANNED`)도 이 목록과 같은 자리에서 본다 - 값 규칙이 있는 **모든 코너**의 AI 문장 칸.
 */
export const FORBIDDEN_PERSON_EXPRESSIONS: readonly string[] = ['유저', '사용자']

/** R171-5 · R172-5 - 잡지 전체 호칭: 두 사람을 함께 부를 때 "두 분"은 쓰지 않고 "두 사람"으로(지면은 두 사람을 3인칭으로 쓰는 글). 상수 하나 - 모든 코너가 이 값을 쓴다. */
export const TWO_PEOPLE_BANNED = '두 분'

/**
 * 따옴표 안의 글(원문 인용)을 지운다 - `contentChecks.ts` `stripQuoted`와 **같은 따옴표 여섯 쌍**(시험
 * `supabase/functions/_shared/corners/personWords84g.test.ts`가 두 함수의 결과가 같은지 본다). 이 폴더 파일은 서로 가져오지 않는다(Deno는 `.ts` 확장자를
 * 요구하고 루트 tsc는 막는다 - 각 파일이 자기 완결).
 */
const QUOTED: readonly RegExp[] = [/"[^"]*"/g, /'[^']*'/g, /“[^”]*”/g, /‘[^’]*’/g, /「[^」]*」/g, /『[^』]*』/g]
export function withoutQuoted(text: string): string {
  let out = text
  for (const p of QUOTED) out = out.replace(p, ' ')
  return out
}

/** 코드포인트 길이(이모지 한 개 = 1). */
export function codePointCount(value: string): number {
  return Array.from(value).length
}

/** 경로의 값들(문자열만). 없는 칸 · 문자열이 아닌 값은 건너뛴다(모양 검사는 Zod가 한다). */
export function valuesAt(root: unknown, path: string): string[] {
  let current: unknown[] = [root]
  for (const raw of path.split('.')) {
    const isArray = raw.endsWith('[]')
    const key = isArray ? raw.slice(0, -2) : raw
    const next: unknown[] = []
    for (const node of current) {
      if (node === null || typeof node !== 'object' || Array.isArray(node)) continue
      const child = (node as Record<string, unknown>)[key]
      if (isArray) {
        if (Array.isArray(child)) next.push(...child)
      } else if (child !== undefined) {
        next.push(child)
      }
    }
    current = next
  }
  return current.filter((v): v is string => typeof v === 'string')
}

/** 위반 목록(빈 배열이면 통과). 문장 전문은 넣지 않는다 - 칸 · 길이 · 표현만. */
export function findValueViolations(llmOutput: unknown, rules: readonly ValueRule[]): string[] {
  const violations: string[] = []
  for (const rule of rules) {
    for (const value of valuesAt(llmOutput, rule.path)) {
      const length = codePointCount(value)
      if (length > rule.maxLength) violations.push(`${rule.path}: 길이 ${length} > 상한 ${rule.maxLength}`)
      for (const word of FORBIDDEN_VALUE_EXPRESSIONS) {
        if (value.includes(word)) violations.push(`${rule.path}: 금지 표현 「${word}」`)
      }
      const unquoted = withoutQuoted(value)
      for (const word of FORBIDDEN_PERSON_EXPRESSIONS) {
        if (unquoted.includes(word)) violations.push(`${rule.path}: 금지 표현 「${word}」(두 사람으로)`)
      }
      if (unquoted.includes(TWO_PEOPLE_BANNED)) violations.push(`${rule.path}: "${TWO_PEOPLE_BANNED}" 대신 "두 사람"(R172-5)`)
    }
  }
  return violations
}

// ---------------------------------------------------------------------------
// 코너별 AI 문장 칸과 상한 (근거는 HANDOFF `84-a` 결정 기록 표와 같다)
// ---------------------------------------------------------------------------

/**
 * 17-1 데이트 아카이브.
 * - title 20: MASTER §9-7-2(확정) - LLM 스키마에도 이미 있음(`dateArchive.ts:73`)
 * - caption 30: R136-3(84-d) - 디자인 v1.2.3 README §10 ① "캡션 상한이 따로 있다면 30자 이하를 권한다"(이달의 우리 사진 위 한 줄 · 기사 사진 캡션 3줄).
 *   이전 50(84-a)은 v1.2.2의 "메모 50자 기준 높이 표"에서 왔고, 그 표는 v1.2.3에서 실측 표로 바뀌었다
 * - tailoredQuestion.text 60 · basis 100: 문서 근거 없음 - **임시 상한**(da-places 3열 물음 칸, 84-b 실측 뒤 PM 확정)
 */
export const DATE_ARCHIVE_VALUE_RULES: readonly ValueRule[] = [
  { path: 'articles[].title', maxLength: 20 },
  { path: 'articles[].stopCaptions[].caption', maxLength: 30 },
  { path: 'articles[].tailoredQuestion.text', maxLength: 60 },
  { path: 'articles[].tailoredQuestion.basis', maxLength: 100 },
]

/**
 * 17-4 다정한 말들.
 * - context 70: 인용 폭 118mm에서 한 줄 약 35자(README §12 457줄) × 2줄 - "정황 한 문장"(`sweetWords.ts:175`)
 */
export const SWEET_WORDS_VALUE_RULES: readonly ValueRule[] = [{ path: 'main[].context', maxLength: 70 }]

/**
 * 17-5 이달의 우리.
 * - headline 16 · title 20: MASTER §9-7-2(확정) - LLM 스키마에도 이미 있음(`thisMonth.ts:81` · `:101`)
 * - lead 126: 본문 폭 132~140mm = 한 줄 38~42자(CORNER_LAYOUT §0 47줄) × 리드 3줄(CORNER_LAYOUT 161줄 리드 3줄 · 폭 140mm)
 * - closing 42: "마무리 한 줄"(`m1QualityRun.ts` review 표기) = 한 줄 42자(CORNER_LAYOUT 47줄)
 * - signals[].value 20: 숫자 칸 라벨은 렌더가 호의 사실로 다시 만든다(`compose.py:654-667`) - 제목과 같은 20
 * - body - 변형별 상한표 `THIS_MONTH_ARTICLE_BODY_CAPS`(R172-4 · 아래). 이 값 규칙 · 스키마는 변형을 모르므로 표의 최댓값(250)이고,
 *   변형별 상한은 답을 받은 뒤 `findThisMonthBodyCapViolations`가 편수 · 사진 근거로 변형을 계산해 본다.
 */

/**
 * R172-4(R171-3 예외 범위 안) - 이달의 우리 소기사 본문 상한을 **변형별로**. 변형은 틀 `tm-articles`가 고르는 모양과 같다:
 * - 사진 근거가 있는 소기사가 하나라도 있으면 **격자** - 칸 수 = 편수(렌더러 `compose.py` `choose_variant` grid-2/3/4)
 * - 사진 근거가 하나도 없으면 **한 단**(편수와 무관 - 틀 CSS `:not(:has(.art-ph))`)
 * 근거(2.0-X2 렌더 PC Chromium 실측 · 틀 본문 상자): 사진 3편 격자 clamp4 11.5px 칸 약 205px = 80자 · 사진 2 · 4편 130 · 한 단 clamp6 274 ~ 307
 * → PM 표(실측보다 여유): 80 · 120 · 260. R173-1 정정 - 낱말이 긴 글(사진 3편 77 · 2 · 4편 125 · 한 단 2 · 3편 253 · 4편 282)보다 여유: **75 · 120 · 250**
 *   (한 단 2 · 3 · 4편 모두 250). 수용은 `render/tests/test_r172_cleanup.py` Chromium 시험이 견본 셋(긴 낱말 포함) · 테마 6종으로 고정한다.
 * 렌더러와 같은 표 - `render/tests/tm_article_caps.json`(두 쪽 시험이 이 파일과 대조).
 */
export type ThisMonthArticleVariant = 'photo-grid-2' | 'photo-grid-3' | 'photo-grid-4' | 'single'
export const THIS_MONTH_ARTICLE_BODY_CAPS: Readonly<Record<ThisMonthArticleVariant, number>> = {
  'photo-grid-2': 120,
  'photo-grid-3': 75,
  'photo-grid-4': 120,
  single: 250,
}
/** 스키마 · 값 규칙의 상한 = 표의 최댓값(스키마는 변형을 모른다). */
export const THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX = Math.max(...Object.values(THIS_MONTH_ARTICLE_BODY_CAPS))

/** 변형 이름 - 렌더러 `compose.py` `this_month_layout`과 같은 규칙(격자 칸 = 편수를 2~4로 · 사진 근거 = evidence `type: 'photo'`). */
export function thisMonthArticleVariant(articles: readonly { readonly evidence: readonly { readonly type: string }[] }[]): ThisMonthArticleVariant {
  if (!articles.some((a) => a.evidence.some((e) => e.type === 'photo'))) return 'single'
  return `photo-grid-${Math.min(Math.max(articles.length, 2), 4)}` as ThisMonthArticleVariant
}

const THIS_MONTH_VARIANT_KO: Readonly<Record<ThisMonthArticleVariant, string>> = {
  'photo-grid-2': '사진 2편 격자',
  'photo-grid-3': '사진 3편 격자',
  'photo-grid-4': '사진 4편 격자',
  single: '사진 없는 한 단',
}

/** 답을 받은 뒤 검사 - 답의 편수 · 사진 근거로 변형을 계산해 그 상한을 넘는 본문을 찾는다(넘으면 다시 받기 · 자르기 0). */
export function findThisMonthBodyCapViolations(
  articles: readonly { readonly body: string; readonly evidence: readonly { readonly type: string }[] }[],
): string[] {
  const variant = thisMonthArticleVariant(articles)
  const cap = THIS_MONTH_ARTICLE_BODY_CAPS[variant]
  const out: string[] = []
  articles.forEach((a, i) => {
    const n = codePointCount(a.body)
    if (n > cap) out.push(`articles[${i}].body: 길이 ${n} > 상한 ${cap}(${THIS_MONTH_VARIANT_KO[variant]} · R172-4)`)
  })
  return out
}

export const THIS_MONTH_VALUE_RULES: readonly ValueRule[] = [
  { path: 'theme.headline', maxLength: 16 },
  { path: 'theme.lead', maxLength: 126 },
  { path: 'theme.signals[].value', maxLength: 20 },
  { path: 'articles[].title', maxLength: 20 },
  { path: 'articles[].body', maxLength: THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX },
  { path: 'closing', maxLength: 42 },
]

/**
 * 2.0-A1 두 사람의 결(LLM 1회 - 설명 문장). 길이 = 계약 `docs/magazine-2-0/contracts/love_dna.json` `max_chars`.
 */
export const LOVE_DNA_VALUE_RULES: readonly ValueRule[] = [
  { path: 'explain', maxLength: 120 },
  // R171-7: 애착 조합 표제는 LLM이 쓰지 않는다(엔진 짝 문장 `pairLabel` 그대로) - 본문만
  { path: 'attachmentCombo.body', maxLength: 120 },
  { path: 'strengths[]', maxLength: 40 },
  { path: 'complements[]', maxLength: 40 },
  { path: 'tryTogether[]', maxLength: 40 },
]

/** 2.0-A1 어림짐작 7번 한 줄(MASTER 17-9 "한 줄, 20자 내외" · 계약 `rough_guess.json` 20). */
export const ROUGH_GUESS_VALUE_RULES: readonly ValueRule[] = [{ path: 'line', maxLength: 20 }]

/**
 * 판정 금지 낱말 - 코너별 덧붙임(부분 문자열). 근거:
 * - 두 사람의 결: CORNER_CONTENT 3-2 "\"부족\" · \"안 맞음\" 금지"(계약 `love_dna.json` complements extra_rule) · MASTER 17-2
 *   "낮은 점수를 '안 맞는다'는 판정이 아니라"
 * - 어림짐작 7번: MASTER 17-9 "판정 금지 - '다퉜습니다' 같은 서술 금지"
 */
// R160-5: 빅5 N의 지면 표시 이름은 "감정의 진폭" - "신경성"은 지면에 0(표시 규칙이라 판정 낱말 목록에 함께 둔다 · 계산 그대로)
export const LOVE_DNA_JUDGEMENT_WORDS: readonly string[] = ['부족', '안 맞', '맞지 않', '안맞', '궁합이 나쁘', '문제', '신경성']
export const ROUGH_GUESS_JUDGEMENT_WORDS: readonly string[] = ['다퉜', '다툼', '싸웠', '싸움', '갈등', '서운']

/**
 * R171-5 - 두 사람의 결 닮은 점 · 다른 점 · 애착 조합 본문은 **사실만**(누가 어느 쪽으로 기울었는지 · 값). 차이가 관계에 주는 효과 · 이득 해석 0.
 * 2.0-X 실측 원문에서 나온 꼴("어우러집니다" · "더해 줍니다" · "폭을 넓힙니다" · "나눠 가집니다") + 같은 뜻의 꼴(부분 문자열).
 * 설명(`explain`)은 "기저에 대화의 결을 더해 나왔습니다"(계산 사실)라 이 목록을 걸지 않는다.
 */
export const LOVE_DNA_EFFECT_WORDS: readonly string[] = [
  '어우러', '더해 주', '더해줍', '더해 줍', '더합니다', '폭을 넓', '넓힙니다', '나눠 가', '나누어 가', '채워 주', '채워줍', '채웁니다', '서로를 채',
  '보완', '균형을', '조화', '시너지', '도움이 됩', '덕분', '잘 맞', '함께 가집니다', '함께 넓', '함께 만듭니다',
]

/** R171-10 - 지면 호칭. 이름 뒤 "님"은 붙여 쓴다(어림짐작 틀 `rough-guess.html:40` "{이름}님" - 3코너 지면은 호칭 없이 이름만).
 *  "두 분" → "두 사람"은 위 `TWO_PEOPLE_BANNED`(R172-5 - 모든 코너 값 검사). */
export const SPACED_HONORIFIC = /[가-힣A-Za-z0-9]\s+님(?![가-힣])/

/**
 * R172-2(R171-5 · R158-8) - 두 사람의 결 **애착 짝 본문**에 한해 짐작 꼴 끝맺음을 찾는다. 짝 본문은 기록에 있는 결 말 · 값만 쓰고,
 * 유형에서 행동을 짐작하는 문장은 0이다. 꼴은 "~ㄹ" 받침 글자 바로 뒤에 오는 아래 말(부분 문자열):
 *   "~ㄹ 수 있습니다"(` 수 있`) · "~ㄹ 때가 있을 겁니다"("있을" + ` 겁니다`) · "~ㄹ 것입니다 / 겁니다" · "~ㄹ지도 모릅니다"
 * 2.0-X2 실측 원문: "일상에서는 다가서는 때와 물러서는 때가 오갈 수 있습니다". 다른 코너 · 다른 칸은 보지 않는다. 따옴표 안 원문 인용은 검사 밖.
 */
export const ATTACHMENT_GUESS_ENDINGS: readonly string[] = [' 수 있', ' 것입니다', ' 겁니다', '지도 모릅니다']

/** 한글 음절의 받침이 ㄹ인가(유니코드 음절 = 0xAC00 + (초성 × 21 + 중성) × 28 + 종성 · ㄹ 종성 = 8). */
function hasRieulFinal(ch: string | undefined): boolean {
  if (ch === undefined) return false
  const code = ch.codePointAt(0) ?? 0
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 === 8
}

/** 짐작 꼴 끝맺음 목록(찾은 꼴 그대로 · 문장 0). 빈 배열이면 통과. */
export function findGuessEndings(text: string): string[] {
  const t = withoutQuoted(text)
  const found: string[] = []
  for (const ending of ATTACHMENT_GUESS_ENDINGS) {
    let at = t.indexOf(ending)
    while (at !== -1) {
      if (hasRieulFinal(Array.from(t.slice(0, at)).pop())) {
        found.push(`~ㄹ${ending}`)
        break
      }
      at = t.indexOf(ending, at + 1)
    }
  }
  return found
}

/** 칸 값들에서 코너별 판정 낱말을 찾는다 - "칸: 금지 표현" 꼴(문장 0). 따옴표 안 원문 인용은 검사 밖. */
export function findJudgementWords(llmOutput: unknown, paths: readonly string[], words: readonly string[]): string[] {
  const out: string[] = []
  for (const path of paths) {
    for (const value of valuesAt(llmOutput, path)) {
      const unquoted = withoutQuoted(value)
      for (const w of words) if (unquoted.includes(w)) out.push(`${path}: 판정 표현 「${w}」`)
    }
  }
  return out
}
