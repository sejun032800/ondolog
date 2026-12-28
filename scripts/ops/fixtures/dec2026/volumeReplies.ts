/**
 * 12월 재현 한 권의 **지어낸 응답**(I3) - `plan`과 시험이 실제 생성 길을 LLM 0으로 끝까지 돌 때 쓴다. 실제 LLM 응답이 아니다.
 * 이달의 우리와 데이트는 I2의 응답(`inkResponder`)이고, 여기서는 사진과 한 번에 부르는 코너의 답을 더한다.
 */
import { PHOTO_CHECK_TEXT, PHOTO_READ_TEXT } from '../../../../supabase/functions/_shared/corners/photoPrompts.ts'
import { inkResponder, type DatePatch } from './dateInkReplies.ts'
import type { MonthPatch } from './monthInkReplies.ts'

export interface WireBlock { readonly type: string; readonly text?: string; readonly source?: { readonly data: string } }
export interface WireBody {
  readonly model: string
  readonly system?: readonly { readonly text: string }[]
  readonly messages: readonly { readonly content: readonly WireBlock[] }[]
  readonly output_config?: { readonly effort?: string }
}
export const systemOf = (b: WireBody): string => (b.system ?? []).map((x) => x.text).join('\n\n')
export const blocksOf = (b: WireBody): readonly WireBlock[] => b.messages.flatMap((m) => m.content)
export const userOf = (b: WireBody): string => blocksOf(b).flatMap((x) => (x.text === undefined ? [] : [x.text])).join('\n\n')

const NOTE = { see: '나무 탁자 위에 나란히 놓인 유리컵과 접힌 냅킨', label: '탁자 위 유리컵', kind: 'object', people: 0, subject: [100, 100, 900, 900], faces: [], writing: [], skip: null }
const jsonRows = (text: string): Record<string, unknown>[] =>
  text.split('\n').filter((l) => l.startsWith('{"')).flatMap((l) => { try { return [JSON.parse(l) as Record<string, unknown>] } catch { return [] } })

/** 다정한 말들 - 재료에서 골라 둔 것 가운데 요청에 있는 것만. 이모지가 든 말 셋(m010 · m046 · m141)이 들어 있다. */
const TENDER = { main: [['m141', 'm142'], ['m122', 'm123']], sub: ['m001', 'm010', 'm020', 'm046', 'm074', 'm091'] }

const LABELS: readonly (readonly [string, string])[] = [['샌드위치', '아침 샌드위치'], ['팀 점심', '팀 점심'], ['테스트', '테스트'], ['빨래', '빨래와 통화'], ['프렌치토스트', '프렌치토스트'], ['답사', '과제 답사'], ['방석', '방석']]

export interface VolumePatch {
  readonly date?: DatePatch
  readonly month?: MonthPatch
  /** 그 단계의 답을 바꾼다. 돌려주지 않으면 지어낸 답 그대로. */
  readonly reply?: (step: string, text: string) => string | undefined
}
export function volumeResponder(patch: VolumePatch = {}): (body: WireBody) => { readonly step: string; readonly text: string } {
  const ink = inkResponder({ ...(patch.date === undefined ? {} : { date: patch.date }), ...(patch.month === undefined ? {} : { month: patch.month }) })
  const answer = (body: WireBody): { step: string; text: string } => {
    const [system, user] = [systemOf(body), userOf(body)]
    const say = (step: string, value: unknown) => ({ step, text: JSON.stringify(value) })
    if (user.includes(PHOTO_READ_TEXT)) return say('photo:read', { photos: blocksOf(body).filter((b) => b.type === 'image').map((_b, i) => ({ n: i + 1, ...NOTE })) })
    if (user.includes(PHOTO_CHECK_TEXT)) return say('photo:check', { checks: jsonRows(user).filter((r) => typeof r.text === 'string').map((r) => ({ n: r.n, v: 'yes' })) })
    if (system.includes('코너: 다정한 말들')) {
      const has = (id: string): boolean => user.includes(`"${id}"`)
      return say('sweet_words', {
        kind: 'excerpts',
        main: TENDER.main.filter((ids) => ids.every(has)).map((ids) => ({ context: '밤에 오간 대화', turns: ids.map((messageId) => ({ messageId })), conflict: false })),
        sub: TENDER.sub.filter(has).map((messageId) => ({ messageId, conflict: false })),
      })
    }
    if (system.includes('코너: 두 사람의 결')) {
      return say('love_dna', {
        explain: '성격 검사의 결과에 이번 달 대화에서 센 값을 더한 숫자입니다.', attachmentCombo: { body: '두 사람이 마음을 표현하는 방식을 성격 검사로 나란히 놓았습니다.' },
        strengths: ['가까운 축이 지면 왼쪽에 있습니다.', '두 사람의 값이 나란히 실렸습니다.'], complements: ['다른 축이 지면 오른쪽에 있습니다.', '서로 다른 결이 함께 실렸습니다.'], tryTogether: [],
      })
    }
    if (system.includes('코너: 어림짐작')) return say('rough_guess', { line: null })
    if (system.includes('코너: 연애리그')) {
      const items = [...user.matchAll(/^항목\(JSON\): (.+)$/gm)].map((m) => JSON.parse(m[1]) as { key: string; name: string; statLabel: string; evidence: { week: string } })
      return say('league', { changes: items.map((c) => ({ key: c.key, explanation: `${c.evidence.week}의 대화에서 센 값으로 ${c.name}님의 ${c.statLabel}이 움직였습니다.`, excerpt: null })) })
    }
    if (system.includes('표에 넣을 짧은 이름')) return say('setlog:label', { labels: jsonRows(user).map((r) => ({ id: r.id, label: LABELS.find(([word]) => String(r.text).includes(word))?.[1] ?? null })) })
    const mine = ink({ system, user })
    return mine === null ? { step: 'other', text: '{}' } : { step: mine.step, text: mine.text }
  }
  return (body) => {
    const a = answer(body)
    return { step: a.step, text: patch.reply?.(a.step, a.text) ?? a.text }
  }
}
