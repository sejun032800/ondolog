/**
 * 지어낸 12월 재료에 맞춘 이달의 우리(ink)의 **지어낸 응답** 한 벌(I2 나 2부). 실제 LLM 응답이 아니다.
 * 요청 본문을 읽어 번호를 붙인다 - `F:뜻` = 사실 번호, `D:기록id` · `T:기록id` = 그 기록의 날짜 · 시각 번호.
 */
export type MonthStep = 'pick' | 'check' | 'write' | 'review'
export interface MonthAsk {
  readonly system: string
  readonly user: string
}
export interface Sentence { x: string; e: string[]; k: number }
export interface WriteReply { headline?: string[]; lead?: Sentence[]; articles?: { slot: number; title: string[]; left: Sentence[]; right?: Sentence[] }[]; closing?: Sentence[]; [extra: string]: unknown }
export interface PickReply {
  kind: string; subject: string; polarity: string; conflicts?: { from: string; to: string }[]; groups: { name: string; stopIds: string[] }[]; words: string[]
  signals: { kind: string; value: string; evidence: string[] }[]
  articles: { slot: number; angle: string; evidence: string[]; quoteIds: string[][]; shortIds: string[] }[]
}
export interface CheckReply { places: { n: number; v: string }[]; quotes: { n: number; v: string }[] }
export interface ReviewReply { checks: { n: number; v: string; r: number }[] }

/** 어느 단계의 요청인가. 이달의 우리(ink)의 요청이 아니면 null. */
export function monthStepOf(ask: MonthAsk): MonthStep | null {
  if (ask.system.includes('코너: 이달의 우리 (1단계')) return 'pick'
  if (ask.system.includes('코너: 이달의 우리 (2단계')) return 'write'
  if (ask.system.startsWith('기록을 견주어 두 가지를 확인한다')) return 'check'
  return ask.system.startsWith('잡지에 실릴 문장을 기록과 견주어') ? 'review' : null
}

const s = (x: string, e: string, k: 0 | 1): Sentence => ({ x, e: e === '' ? [] : e.split(' | '), k })

export const pickReply = (): PickReply => ({
  kind: 'theme', subject: '강', polarity: 'neutral',
  conflicts: [{ from: 'm127', to: 'm134' }],
  // 과천의 물가까지 넣은 묶음 - 쓰기 전 확인이 빼야 한다
  groups: [{ name: '강', stopIds: ['d05-s2', 'd06-s5', 'd09-s1', 'd12-s3', 'd14-s2', 'd19-s2', 'd19-s4', 'd20-s2', 'd23-s1', 'd27-s2', 'd30-s2'] }],
  words: ['무서운 이야기', '핫팩', '라면'],
  signals: [{ kind: 'place', value: '강가 계단', evidence: ['d09', 'd12', 'd19', 'd23', 'd27'] }, { kind: 'keyword', value: '무서운 이야기', evidence: ['m040', 'm072', 'm188'] }],
  articles: [
    { slot: 1, angle: '강가 계단에서 되풀이된 저녁', evidence: ['d09', 'd19', 'd23', 'd27', 'm067', 'm070', 'm072', 'm163', 'm164', 'm169'], quoteIds: [['m068', 'm069'], ['m072']], shortIds: [] },
    { slot: 2, angle: '전시를 보고 강으로 나온 하루', evidence: ['d14', 'm117', 'm118', 'm119', 'm120'], quoteIds: [['d14-s1-memo1']], shortIds: [] },
    { slot: 3, angle: '되풀이해 들른 북카페', evidence: ['d05', 'd06', 'd20', 'd27', 'm152', 'm154'], quoteIds: [['m055']], shortIds: ['m156'] },
    { slot: 4, angle: '비가 와서 강에 가지 않은 날', evidence: ['d21', 'm157', 'm158', 'm159'], quoteIds: [], shortIds: ['m162'] },
  ],
})

/** 물은 것마다 "yes" - 과천의 물가만 "no". */
export function checkReply(ask: MonthAsk): CheckReply {
  const rows = rowsOf(ask)
  return {
    places: rows.filter((r) => typeof r.n === 'number' && r.place !== undefined).map((r) => ({ n: r.n as number, v: String(r.place).includes('과천') ? 'no' : 'yes' })),
    quotes: rows.filter((r) => typeof r.n === 'number' && r.quote !== undefined).map((r) => ({ n: r.n as number, v: 'yes' })),
  }
}

const WRITE = (): WriteReply => ({
  headline: ['두 사람이 좋아한', '밤의 강'],
  lead: [
    s('{m}에 두 사람이 가장 자주 간 곳은 {F:이달 가장 자주 간 곳}입니다.', 'F:이달 가장 자주 간 곳', 1),
    s('강에 간 날은 {F:강에 간 날 수}이고, 그중 {F:해 진 뒤 강에 간 날 수}은 해가 진 뒤였습니다.', 'F:강에 간 날 수 | F:해 진 뒤 강에 간 날 수', 1),
    s('빨간 문 북카페에 간 날은 {F:빨간 문 북카페에 간 날 수}입니다.', 'F:빨간 문 북카페에 간 날 수', 1),
    s('데이트에 남긴 메모는 {F:데이트에 남긴 메모 수}입니다.', 'F:데이트에 남긴 메모 수', 0),
    s('무서운 이야기가 오간 계단과 전시를 본 하루, 북카페, 비 온 날의 학교 앞을 차례로 담았습니다.', 'a1 | a2 | a3 | a4', 1),
  ],
  articles: [
    {
      slot: 1, title: ['강가 계단의', '무서운 이야기'],
      left: [
        s('두 사람이 {m}에 강에 간 날은 {F:강에 간 날 수}입니다.', 'F:강에 간 날 수', 1),
        s('그중 해가 진 뒤에 간 날은 {F:해 진 뒤 강에 간 날 수}입니다.', 'F:해 진 뒤 강에 간 날 수', 1),
        s('{D:d09} {T:d09-s1}, 두 사람은 강가 계단에 도착했습니다.', 'd09 | D:d09 | T:d09-s1', 1),
        s('{p2}는 그 전에 핫팩을 {q:m067:두 개} 샀다고 알렸습니다.', 'm067', 0),
        s('{D:d09} {T:m072}에도 대화는 무서운 이야기로 이어졌습니다.', 'm072 | D:d09 | T:m072', 1),
        s('{p2}는 {p1}가 화면 대신 강을 보았다고 적었습니다.', 'm070', 0),
        s('{D:d19}에는 시장 골목을 지나 {T:d19-s2}에 강가 계단으로 갔습니다.', 'd19 | D:d19 | T:d19-s2', 1),
        s('강변 편의점에 들른 뒤 {T:d19-s4}에는 계단으로 돌아왔습니다.', 'd19 | T:d19-s4', 0),
        s('무서운 이야기가 나온 메시지는 {F:‘무서운 이야기’가 나온 메시지 수}입니다.', 'F:‘무서운 이야기’가 나온 메시지 수', 1),
      ],
      right: [
        s('강에서 찍은 가장 늦은 사진은 {D:d23} {F:강에서 찍은 가장 늦은 사진의 시각(12월 23일)}에 남았습니다.', 'd23 | D:d23 | F:강에서 찍은 가장 늦은 사진의 시각(12월 23일)', 1),
        s('계단에 도착한 시각은 {T:d23-s1}입니다.', 'd23 | T:d23-s1', 1),
        s('밤이 깊어 {p1}는 발이 얼었다고 적었습니다.', 'm169', 0),
        s('{D:d27}에는 북카페를 거쳐 {T:d27-s2}에 강가 계단으로 갔습니다.', 'd27 | D:d27 | T:d27-s2', 0),
        s('강에서 찍은 사진은 {F:강에서 찍은 사진 수}입니다.', 'F:강에서 찍은 사진 수', 1),
      ],
    },
    {
      slot: 2, title: ['전시장에서', '강으로 간 날'],
      left: [
        s('{D:d14:요일} {T:d14-s1}, 두 사람은 애니메이션 전시장에 도착했습니다.', 'd14 | D:d14 | T:d14-s1', 1),
        s('아침에는 {p2}가 전시 시각을 확인했고, {p1}는 여의도 역에서 만나자고 답했습니다.', 'm117 | m118', 0),
        s('전시장에서 찍은 사진은 {T:p17}에 남았습니다.', 'p17 | d14 | T:p17', 1),
      ],
      right: [
        s('{T:d14-s2}, 두 사람은 한강공원으로 갔습니다.', 'd14 | T:d14-s2', 1),
        s('{D:d14}의 마지막 사진은 {F:12월 14일 마지막 사진의 시각}에 찍었습니다.', 'd14 | D:d14 | F:12월 14일 마지막 사진의 시각', 1),
        s('밤에는 {p1}가 {p2}에게 추천받은 노래를 들었다고 적었습니다.', 'm119', 0),
        s('{p2}는 노을을 볼 때 듣기 좋은 노래라고 답했습니다.', 'm120', 0),
      ],
    },
    {
      slot: 3, title: ['빨간 문 북카페의 창가'],
      left: [
        s('두 사람이 {m}에 빨간 문 북카페에 간 날은 {F:빨간 문 북카페에 간 날 수}입니다.', 'F:빨간 문 북카페에 간 날 수', 1),
        s('북카페에 간 뒤 같은 날 강에도 간 날은 {F:빨간 문 북카페에 간 뒤 같은 날 강에도 간 날 수}입니다.', 'F:빨간 문 북카페에 간 뒤 같은 날 강에도 간 날 수', 1),
        s('{D:d20} {T:m154}, {p1}는 피자와 파스타 이야기를 적었습니다.', 'm154 | D:d20 | T:m154', 0),
        s('빨간 문 북카페에서 찍은 사진은 {F:빨간 문 북카페에서 찍은 사진 수}입니다.', 'F:빨간 문 북카페에서 찍은 사진 수', 1),
      ],
    },
    {
      slot: 4, title: ['비 온 날의 학교 앞'],
      left: [
        s('{D:d21:요일}에는 비가 와서 강에 가지 않았습니다.', 'm157 | m158 | D:d21', 1),
        s('{T:d21-s1}에 {p1}가 {p2}의 학교 앞으로 갔습니다.', 'd21 | m159 | T:d21-s1', 1),
        s('두 사람은 {T:d21-s2}에 학교 앞 카페로 옮겼습니다.', 'd21 | T:d21-s2', 0),
        s('밤에는 {p1}가 {w:m162}라고 적었습니다.', 'm162', 1),
      ],
    },
  ],
  closing: [s('{m}에 강에 마지막으로 간 날은 {F:이달 강에 마지막으로 간 날}입니다.', 'F:이달 강에 마지막으로 간 날', 1), s('{m:다음}에는 어디에서 만날까요.', '', 1)],
})

/** 다시 쓰라는 자리가 있으면 그 자리만 낸다. */
export function writeReply(ask: MonthAsk): WriteReply {
  const full = WRITE()
  const slots = (/^기사: ([\d, ]+)번$/m.exec(ask.user)?.[1] ?? '').split(', ').map(Number)
  const again = ask.user.split('다시 쓸 자리와 까닭.')[1]
  const wanted = (part: string): boolean => again === undefined || again.includes(`\n- ${part}`)
  const out: WriteReply = {}
  if (wanted('headline')) out.headline = full.headline
  if (wanted('lead')) out.lead = full.lead?.map((x) => ({ ...x, e: x.e.filter((id) => !/^a\d$/.test(id) || slots.includes(Number(id[1]))) }))
  const articles = full.articles?.filter((a) => slots.includes(a.slot) && wanted(`articles의 slot ${a.slot}`)) ?? []
  if (articles.length > 0) out.articles = articles
  if (wanted('closing')) out.closing = full.closing
  return out
}

/** `F:` · `D:` · `T:`를 그 요청에 적힌 번호로. */
export function withNumbers<T>(reply: T, ask: MonthAsk): T {
  const facts = new Map(ask.user.split('\n').flatMap((l) => {
    const m = /^(f\d+) \| (.+) \| .+$/.exec(l)
    return m === null ? [] : [[m[2], m[1]] as const]
  }))
  const mark = (id: string, kind: 'd' | 't'): string => new RegExp(`"id":"${id}","d":"(d\\d+)"(?:,"t":"(t\\d+)")?`).exec(ask.user)?.[kind === 'd' ? 1 : 2] ?? `${kind}999`
  const put = (t: string): string => t
    .replace(/\{F:([^}]+)\}/g, (_a, n: string) => `{${facts.get(n) ?? 'f999'}}`).replace(/^F:(.+)$/, (_a, n: string) => facts.get(n) ?? 'f999')
    .replace(/\{([DT]):([\w-]+)((?::[^}]+)?)\}/g, (_a, k: string, id: string, rest: string) => `{${mark(id, k === 'D' ? 'd' : 't')}${rest}}`).replace(/^([DT]):([\w-]+)$/, (_a, k: string, id: string) => mark(id, k === 'D' ? 'd' : 't'))
  return JSON.parse(JSON.stringify(reply), (_k, v: unknown) => (typeof v === 'string' ? put(v) : v)) as T
}

export const rowsOf = (ask: MonthAsk): Record<string, unknown>[] => ask.user.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as Record<string, unknown>)
export const reviewReply = (ask: MonthAsk): ReviewReply => ({ checks: rowsOf(ask).map((r) => ({ n: r.n as number, v: 'yes', r: 0 })) })

/** 시험이 고칠 자리 - 몇 번째 부름인지(`round`, 1부터)와 그 요청을 받아 응답을 바꾼다. 글자를 돌려주면 그대로 낸다. */
export interface MonthPatch {
  readonly pick?: (r: PickReply, round: number) => unknown
  readonly check?: (r: CheckReply, round: number, ask: MonthAsk) => unknown
  readonly write?: (r: WriteReply, round: number) => unknown
  readonly review?: (r: ReviewReply, round: number, ask: MonthAsk) => unknown
}
export function monthInkResponder(patch: MonthPatch = {}): (ask: MonthAsk) => string | null {
  const rounds: Record<MonthStep, number> = { pick: 0, check: 0, write: 0, review: 0 }
  return (ask) => {
    const step = monthStepOf(ask)
    if (step === null) return null
    const round = (rounds[step] += 1)
    const reply = step === 'pick' ? (patch.pick?.(pickReply(), round) ?? pickReply())
      : step === 'check' ? (patch.check?.(checkReply(ask), round, ask) ?? checkReply(ask))
      : step === 'write' ? withNumbers(patch.write?.(writeReply(ask), round) ?? writeReply(ask), ask)
      : (patch.review?.(reviewReply(ask), round, ask) ?? reviewReply(ask))
    return typeof reply === 'string' ? reply : JSON.stringify(reply)
  }
}
