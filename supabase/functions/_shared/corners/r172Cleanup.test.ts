/// <reference types="jest" />
/**
 * 2.0-P 정리 묶음(ROADMAP r172 R172-2 · R172-4 · R172-5) - 코너 응답 처리 · 프롬프트(가짜 응답 · LLM 0).
 * ② 데이트 아카이브 첫 문장 요약(R172-3)은 렌더러 쪽이라 `render/tests/test_r172_cleanup.py`.
 */
import { processCornerResponse, runCornerModule } from '../cornerPipeline.ts'
import { thisMonthModule, type ThisMonthInput } from './thisMonth.ts'
import { loveDnaModule, type LoveDnaFactsInput } from './loveDna.ts'
import { LEAGUE_VALUE_RULES } from './leagueMonthly.ts'
import { INTERVIEW_Q4_VALUE_RULES } from './interviewQ4.ts'
import { COMMON_PRINCIPLES_BLOCK } from './cornerCommon.ts'
import CAPS_JSON from '../../../../render/tests/tm_article_caps.json'
import { CHAT_MESSAGES, DATE_THIS_1, DATE_THIS_2, MONTHLY_CONTEXT, PHOTOS, scriptedLlmClient } from '../testFixtures/cornerFixtures.ts'
import {
  ATTACHMENT_GUESS_ENDINGS,
  DATE_ARCHIVE_VALUE_RULES,
  LOVE_DNA_VALUE_RULES,
  ROUGH_GUESS_VALUE_RULES,
  SWEET_WORDS_VALUE_RULES,
  THIS_MONTH_ARTICLE_BODY_CAPS,
  THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX,
  THIS_MONTH_VALUE_RULES,
  TWO_PEOPLE_BANNED,
  findGuessEndings,
  findValueViolations,
  thisMonthArticleVariant,
  type ValueRule,
} from '../../../../src/engine/corners/valueChecks.ts'

// ---------------------------------------------------------------------------
// ① 두 사람의 결 - 애착 짝 본문 짐작 문장 0(R172-2)
// ---------------------------------------------------------------------------

const FACTS: LoveDnaFactsInput = {
  score: { base: 61, chatDelta: 23, chatApplied: true, total: 84, coeffVersion: 'dna_v0', previousTotal: 86, delta: -2, firstIssue: false },
  partners: [{ name: '세준', labelKo: null }, { name: '서영', labelKo: null }],
  bigFive: [
    { key: 'o', label: '개방성', a: 62, b: 74, gap: 12, relation: 'close' },
    { key: 'c', label: '성실성', a: 70, b: 42, gap: 28, relation: 'apart' },
    { key: 'e', label: '외향성', a: 78, b: 24, gap: 54, relation: 'apart' },
    { key: 'a', label: '우호성', a: 55, b: 48, gap: 7, relation: 'close' },
    { key: 'n', label: '감정의 진폭', a: 38, b: 61, gap: 23, relation: 'apart' },
  ],
  sternberg: { intimacy: { a: 70, b: 70, shared: 70 }, passion: { a: 60, b: 60, shared: 60 }, commitment: { a: 75, b: 75, shared: 75 } },
  attachment: { a: 'anxious', b: 'fearful', pairLabel: '마음이 크게 오가는 짝' },
  actionTipsAllowed: false,
}
const FACT_BODY = "두 사람의 조합은 '애틋함, 온 마음'과 '파도, 밀물썰물'이라는 말로 적혀 있습니다."
const DNA_OK = {
  explain: '일치율 84는 성격 검사로 정한 기저 61에 이번 달 대화의 결 23을 더해 나왔습니다.',
  attachmentCombo: { body: FACT_BODY },
  strengths: ['개방성은 세준님 62, 서영님 74입니다.', '우호성은 세준님 55, 서영님 48입니다.'],
  complements: ['외향성은 세준님 78, 서영님 24로 세준님 쪽이 높습니다.', '성실성은 세준님 70, 서영님 42입니다.'],
  tryTogether: [],
}
const dna = (over: Record<string, unknown>) => processCornerResponse(loveDnaModule, JSON.stringify({ ...DNA_OK, ...over }), { facts: FACTS }, MONTHLY_CONTEXT)
const detail = (r: { ok: boolean; detail?: string }) => (r.ok ? '' : r.detail ?? '')

describe('① 애착 짝 본문 - 짐작 꼴 끝맺음이면 다시 받기(R172-2)', () => {
  it('목록은 상수 하나(네 꼴)', () => {
    expect([...ATTACHMENT_GUESS_ENDINGS]).toEqual([' 수 있', ' 것입니다', ' 겁니다', '지도 모릅니다'])
  })

  it('2.0-X2 실측 원문(둘째 문장 "…오갈 수 있습니다")은 걸린다 · 사실 문장은 통과', () => {
    const x2 = `${FACT_BODY} 일상에서는 다가서는 때와 물러서는 때가 오갈 수 있습니다.`
    const r = dna({ attachmentCombo: { body: x2 } })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toBe('schema_invalid')
      expect(r.detail).toContain('attachmentCombo.body: 짐작 꼴 「~ㄹ 수 있」')
      expect(r.detail).not.toContain('다가서는')   // 문장 0 - 칸 · 꼴만
    }
    expect(dna({}).ok).toBe(true)
  })

  it('네 꼴 모두 걸림 · 받침 ㄹ이 아니면 통과 · 따옴표 안 원문 인용은 통과', () => {
    expect(findGuessEndings('다가서는 때와 물러서는 때가 오갈 수 있습니다.')).toEqual(['~ㄹ 수 있'])
    expect(findGuessEndings('서로 기다려 줄 때가 있을 겁니다.')).toEqual(['~ㄹ 겁니다'])
    expect(findGuessEndings('마음이 크게 오가는 날이 많을 것입니다.')).toEqual(['~ㄹ 것입니다'])
    expect(findGuessEndings('조용한 시간이 길어질지도 모릅니다.')).toEqual(['~ㄹ지도 모릅니다'])
    expect(findGuessEndings(FACT_BODY)).toEqual([])
    expect(findGuessEndings('두 사람의 결을 부르는 말이 적힌 것입니다.')).toEqual([])   // "적힌" - 받침 ㄴ
    expect(findGuessEndings("'다시 갈 수 있을까'라는 말이 적혀 있습니다.")).toEqual([])
    for (const body of ['두 사람 사이에 파도가 칠 수 있습니다.', '서로 기다려 줄 때가 있을 겁니다.', '날이 많을 것입니다.', '길어질지도 모릅니다.']) {
      expect(detail(dna({ attachmentCombo: { body } }))).toMatch(/짐작 꼴/)
    }
  })

  it('다른 칸(다른 점)과 다른 코너(이달의 우리)의 같은 끝맺음은 검사하지 않는다', () => {
    const r = dna({ complements: ['외향성은 세준님 78, 서영님 24로 달라질 수 있습니다.', DNA_OK.complements[1]] })
    expect(detail(r)).not.toMatch(/짐작 꼴/)
    expect(r.ok).toBe(true)
    const tmOk = tmOutput([{ body: '연남동 골목은 다음에도 다시 걸을 수 있습니다.', photo: false }, { body: '비가 오던 아침에 오간 대화가 있었습니다.', photo: false }])
    expect(processCornerResponse(thisMonthModule, JSON.stringify(tmOk), TM_INPUT, MONTHLY_CONTEXT).ok).toBe(true)
  })

  it('프롬프트 - 기록에 있는 결 말 · 값만 · 짐작 꼴 금지 · 실측 원문이 나쁜 예', () => {
    const sys = loveDnaModule.buildRequest({ facts: FACTS }, MONTHLY_CONTEXT).system.map((b) => b.text).join('\n')
    expect(sys).toContain('기록에 있는 결 말(입력의 attachmentWords)과 값만 담백하게 쓴다')
    expect(sys).toContain('"~ㄹ 수 있습니다", "~ㄹ 때가 있을 겁니다", "~ㄹ 것입니다", "~ㄹ지도 모릅니다"로 끝내지 않는다')
    expect(sys).toContain('나쁜 예: "일상에서는 다가서는 때와 물러서는 때가 오갈 수 있습니다."')
    expect(sys).not.toContain('어떻게 드러날 수 있는지')
  })
})

// ---------------------------------------------------------------------------
// ③ 이달의 우리 소기사 상한 - 변형별(R172-4)
// ---------------------------------------------------------------------------

const TM_INPUT: ThisMonthInput = { messages: CHAT_MESSAGES, photos: PHOTOS, dates: [DATE_THIS_1, DATE_THIS_2] }
const TITLES = ['연남동의 하루', '아침 인사', '성수동의 오후', '두 번째 골목']
const EVIDENCE = [
  { type: 'date', dateId: 'd-1' },
  { type: 'message', messageId: 'm-1' },
  { type: 'date', dateId: 'd-2' },
  { type: 'message', messageId: 'm-2' },
]
function tmOutput(arts: readonly { body: string; photo: boolean }[]) {
  return {
    kind: 'theme',
    theme: {
      headline: '새로운 동네를 다닌 달',
      lead: '이번 달에는 연남동과 성수동에 다녀온 기록이 남았습니다.',
      polarity: 'neutral',
      signals: [{ kind: 'place', value: '연남동', evidence: [{ type: 'date', dateId: 'd-1' }] }],
    },
    articles: arts.map((a, i) => ({
      title: TITLES[i],
      body: a.body,
      evidence: a.photo ? [EVIDENCE[i], { type: 'photo', photoId: i % 2 === 0 ? 'p-1' : 'p-2' }] : [EVIDENCE[i]],
    })),
    closing: '다음 달에도 새로운 곳을 찾아가 봅니다.',
  }
}
const body = (n: number) => ('연남동 골목에서 오래 걸었습니다. ').repeat(20).slice(0, n - 5) + '있습니다.'
const SHARED = CAPS_JSON as unknown as {
  caps: Record<string, number>
  cases: { articles: number; photoAt: number[]; variant: string }[]
}
const shape = (n: number, photoAt: readonly number[]) =>
  Array.from({ length: n }, (_, i) => ({ evidence: photoAt.includes(i) ? [{ type: 'date' }, { type: 'photo' }] : [{ type: 'message' }] }))

describe('③ 이달의 우리 소기사 상한 - 변형별 표(R172-4)', () => {
  it('상한표 = PM 표 = 렌더러와 같은 표(tm_article_caps.json) · 스키마 = 표의 최댓값 250(R173-1)', () => {
    expect({ ...THIS_MONTH_ARTICLE_BODY_CAPS }).toEqual({ 'photo-grid-2': 120, 'photo-grid-3': 75, 'photo-grid-4': 120, single: 250 })
    expect({ ...THIS_MONTH_ARTICLE_BODY_CAPS }).toEqual(SHARED.caps)
    expect(THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX).toBe(250)
    expect(THIS_MONTH_VALUE_RULES.find((r) => r.path === 'articles[].body')?.maxLength).toBe(250)
  })

  it('변형 계산 = 렌더러가 고르는 변형(같은 사례 표 - 렌더러 쪽은 test_r172_cleanup.py)', () => {
    for (const c of SHARED.cases) expect([c, thisMonthArticleVariant(shape(c.articles, c.photoAt))]).toEqual([c, c.variant])
  })

  const VARIANTS: readonly [string, readonly { photo: boolean }[], number][] = [
    ['사진 3편 격자', [{ photo: true }, { photo: false }, { photo: false }], 75],
    ['사진 2편 격자', [{ photo: false }, { photo: true }], 120],
    ['사진 4편 격자', [{ photo: true }, { photo: false }, { photo: true }, { photo: false }], 120],
    ['사진 없는 한 단(2편)', [{ photo: false }, { photo: false }], 250],
    ['사진 없는 한 단(3편)', [{ photo: false }, { photo: false }, { photo: false }], 250],
    ['사진 없는 한 단(4편)', [{ photo: false }, { photo: false }, { photo: false }, { photo: false }], 250],
  ]
  for (const [name, arts, cap] of VARIANTS) {
    it(`${name}: 상한 ${cap} 이하 통과 · ${cap + 1}이면 schema_invalid(그 변형의 상한)`, () => {
      const at = (n: number) => tmOutput(arts.map((a, i) => ({ photo: a.photo, body: i === arts.length - 1 ? body(n) : body(Math.min(cap, 60)) })))
      expect(processCornerResponse(thisMonthModule, JSON.stringify(at(cap)), TM_INPUT, MONTHLY_CONTEXT).ok).toBe(true)
      const over = processCornerResponse(thisMonthModule, JSON.stringify(at(cap + 1)), TM_INPUT, MONTHLY_CONTEXT)
      expect(over.ok).toBe(false)
      if (!over.ok) {
        expect(over.reason).toBe('schema_invalid')
        // 한 단(250) = 스키마 상한이라 스키마가 먼저 막는다 - 나머지 변형은 답을 받은 뒤 검사가 그 변형의 상한으로
        if (cap < THIS_MONTH_ARTICLE_BODY_SCHEMA_MAX) {
          expect(over.detail).toContain(`articles[${arts.length - 1}].body: 길이 ${cap + 1} > 상한 ${cap}(${name.replace(/\(.*\)$/, '')} · R172-4)`)
        } else {
          expect(over.detail).toMatch(/250/)
        }
      }
    })
  }

  it('넘으면 다시 받기(1회) - 원문 자르기 0 · 틀 그대로(사진 3편 격자 100자 → 다시 받은 70자)', async () => {
    const three = (n: number) => tmOutput([{ photo: true, body: body(n) }, { photo: false, body: body(50) }, { photo: false, body: body(50) }])
    const client = scriptedLlmClient([JSON.stringify(three(100)), JSON.stringify(three(70))])
    const r = await runCornerModule(thisMonthModule, { input: TM_INPUT, context: MONTHLY_CONTEXT, llmClient: client })
    expect(client.requests.length).toBe(2)
    expect(client.requests[1].user[client.requests[1].user.length - 1].text).toContain('articles[0].body: 길이 100 > 상한 75(사진 3편 격자 · R172-4)')
    expect(r.outcome).toBe('success')
    if (r.outcome === 'success') expect((r.content.payload as { articles: { body: string }[] }).articles[0].body).toBe(body(70))
  })

  it('프롬프트 - 편수 · 사진에 따른 상한표', () => {
    const sys = thisMonthModule.buildRequest(TM_INPUT, MONTHLY_CONTEXT).system.map((b) => b.text).join('\n')
    expect(sys).toContain('사진 근거가 있는 편이 하나라도 있으면 격자다 - 2편이면 각 body 120자 이내, 3편이면 각 75자 이내, 4편이면 각 120자 이내.')
    expect(sys).toContain('사진 근거가 하나도 없으면 한 단이다 - 각 body 250자 이내.')
  })
})

// ---------------------------------------------------------------------------
// ④ 잡지 전체 호칭 "두 사람"(R172-5)
// ---------------------------------------------------------------------------

/** 경로(`articles[].title` 꼴)에 값 하나를 둔 객체. */
function objectAt(p: string, value: string): Record<string, unknown> {
  const parts = p.split('.')
  const build = (i: number): unknown => {
    if (i === parts.length) return value
    const raw = parts[i]
    const isArray = raw.endsWith('[]')
    const key = isArray ? raw.slice(0, -2) : raw
    const child = build(i + 1)
    return { [key]: isArray ? [child] : child }
  }
  return build(0) as Record<string, unknown>
}

describe('④ "두 분" → "두 사람"(R172-5)', () => {
  const ALL: readonly [string, readonly ValueRule[]][] = [
    ['데이트 아카이브', DATE_ARCHIVE_VALUE_RULES],
    ['다정한 말들', SWEET_WORDS_VALUE_RULES],
    ['이달의 우리', THIS_MONTH_VALUE_RULES],
    ['두 사람의 결', LOVE_DNA_VALUE_RULES],
    ['어림짐작', ROUGH_GUESS_VALUE_RULES],
    ['연애리그', LEAGUE_VALUE_RULES],
    ['우리 사이 Q4', INTERVIEW_Q4_VALUE_RULES],
  ]
  it('모든 코너의 AI 문장 칸 - "두 분"이면 값 검사에 걸림(상수 하나) · "두 사람"은 통과', () => {
    expect(TWO_PEOPLE_BANNED).toBe('두 분')
    for (const [, rules] of ALL) {
      for (const rule of rules) {
        expect(findValueViolations(objectAt(rule.path, '두 분'), [rule])).toEqual([`${rule.path}: "두 분" 대신 "두 사람"(R172-5)`])
        expect(findValueViolations(objectAt(rule.path, '두 사람'), [rule])).toEqual([])
      }
    }
  })

  it('코너 응답 처리 - 이달의 우리 "두 분" → 다시 받기 · 두 사람의 결 "두 분" → 다시 받기', () => {
    const tm = tmOutput([{ photo: false, body: '연남동 골목을 두 분이 오래 걸었습니다.' }, { photo: false, body: '비가 오던 아침에 오간 대화가 있었습니다.' }])
    expect(detail(processCornerResponse(thisMonthModule, JSON.stringify(tm), TM_INPUT, MONTHLY_CONTEXT))).toContain('articles[].body: "두 분" 대신 "두 사람"(R172-5)')
    expect(detail(dna({ explain: '두 분의 일치율 84는 기저 61에 대화 23을 더해 나왔습니다.' }))).toContain('explain: "두 분" 대신 "두 사람"(R172-5)')
  })

  it('3코너 공통 원칙 - "두 사람"만(금지 줄 말고 "두 분" 0)', () => {
    expect(COMMON_PRINCIPLES_BLOCK.text).toContain('- 두 사람을 가리킬 때는 "두 사람"이라고 씁니다. "두 분", "유저", "사용자"는 쓰지 않습니다.')
    expect(COMMON_PRINCIPLES_BLOCK.text.replace('"두 분", "유저", "사용자"는 쓰지 않습니다.', '')).not.toContain('두 분')
    expect(COMMON_PRINCIPLES_BLOCK.text).toContain('"두 사람은 대화가 부족합니다"(관계 진단)')
    const tmSys = thisMonthModule.buildRequest(TM_INPUT, MONTHLY_CONTEXT).system.map((b) => b.text).join('\n')
    expect(tmSys).toContain('"더 깊어질 두 사람의 관계"(예측)')
  })
})
