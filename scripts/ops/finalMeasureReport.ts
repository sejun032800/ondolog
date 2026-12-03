/**
 * 2.0-X 마지막 실측 분석(순수 함수 - 파일 · 네트워크 0) - run 산출 + 렌더 요약 → ③ 표(숫자) · ⑤ PM 원문 확인 파일(합성 데이터).
 * 위임 `m20-x-dispatch-final-measurement.md` ③ ⑤. 규칙 위반은 고치지 않고 목록만 낸다.
 */
import type { IssueOutcome } from './finalMeasureCore.ts'
import { LOVE_DNA_EFFECT_WORDS } from '../../src/engine/corners/valueChecks.ts'

const ISSUE_TARGET_USD = 0.6
const ISSUE_CAP_USD = 2
/** Q4 문장 검사(기획 · 계약): 40자 · 해요체(요 · 요? 끝) · 추궁 꼴 0. */
const Q4_PRESSURE = /(왜|어째서|도대체|솔직히)/
const HAEYO = /요[?.!]?$/

type Usage = { input?: number; output?: number; cacheWrite?: number; cacheRead?: number; costUsd?: number; attempts?: number }

function usageOf(o: IssueOutcome): { calls: number; input: number; output: number; cacheRead: number; cacheWrite: number } {
  const u = o.corners.map((c) => (c.llm_usage ?? {}) as Usage)
  return {
    calls: (o.report?.realApiCalls ?? 0) + o.q4.reduce((s, x) => s + x.realApiCalls, 0),
    input: u.reduce((s, x) => s + (x.input ?? 0), 0),
    output: u.reduce((s, x) => s + (x.output ?? 0), 0),
    cacheRead: u.reduce((s, x) => s + (x.cacheRead ?? 0), 0),
    cacheWrite: u.reduce((s, x) => s + (x.cacheWrite ?? 0), 0),
  }
}

const payloadOf = (o: IssueOutcome, t: string): Record<string, unknown> | null => {
  const c = o.corners.find((x) => x.corner_type === t && (x.status === 'ready' || x.status === 'published'))
  const p = (c?.content as { payload?: unknown } | null | undefined)?.payload
  return p !== null && typeof p === 'object' ? (p as Record<string, unknown>) : null
}

const LLM_CORNERS = ['date_archive', 'sweet_words', 'this_month', 'love_dna', 'rough_guess', 'league_monthly']
/** R171-5 효과 · 이득 꼴 - 검사와 같은 목록. */
const EFFECT = LOVE_DNA_EFFECT_WORDS

export function renderMeasureReport(runs: readonly IssueOutcome[], render: unknown): { report: string; originals: string } {
  const r: string[] = ['# 2.0-X 마지막 실측 - 분석(숫자 · 합성 데이터)', '']
  // ③-1 비용
  r.push('## 1. 비용 · 호출 · 토큰', '', '| 호 | 비용 | 목표 $0.6 | 상한 $2 | 실제 요청 | 입력 | 출력 | 캐시 읽기 | 캐시 쓰기 | 멈춤 |', '|---|---|---|---|---|---|---|---|---|---|')
  for (const o of runs) {
    const u = usageOf(o)
    r.push(`| ${o.key} | $${o.costUsd.toFixed(4)} | ${o.costUsd <= ISSUE_TARGET_USD ? '이하' : '넘음'} | ${o.costUsd <= ISSUE_CAP_USD ? '안' : '넘음'} | ${u.calls} | ${u.input} | ${u.output} | ${u.cacheRead} | ${u.cacheWrite} | ${o.stop ?? '-'} |`)
  }
  // ③-2 자동 검사
  r.push('', '## 2. 자동 검사(골격 검증기 - 실패 · 다시 받기)', '', '| 호 | 코너 | 상태 | 사유 | 시도 수 | 다시 받기 |', '|---|---|---|---|---|---|')
  for (const o of runs) {
    for (const c of o.corners.filter((x) => LLM_CORNERS.includes(x.corner_type))) {
      r.push(`| ${o.key} | ${c.corner_type} | ${c.status} | ${c.skip_reason ?? '-'} | ${c.generation_attempts} | ${Math.max(0, c.generation_attempts - 1)} |`)
    }
    for (const q of o.q4) r.push(`| ${o.key} | Q4 ${q.weekStart} | ${q.question ? 'ready' : 'none'} | ${q.reason} | ${q.realApiCalls} | ${Math.max(0, q.realApiCalls - 1)} |`)
  }
  // ③-3 렌더
  r.push('', '## 3. 렌더', '')
  if (Array.isArray(render)) {
    r.push('| 호 | 쪽 수 | 원문 잘림 | 원문 넘침 | 사실 어긋남 | 판면 밖 | 디자인 감사 같음 | 줄인 것 | 노트 목록 줄 | 렌더 멈춤 |', '|---|---|---|---|---|---|---|---|---|---|')
    for (const v of render as Record<string, unknown>[]) {
      r.push(`| ${v.name} | ${v.pages ?? '-'} | ${v.originalClipped ?? '-'} | ${v.originalOverset ?? '-'} | ${Array.isArray(v.facts) ? v.facts.length : '-'} | ${Array.isArray(v.safe) ? v.safe.length : '-'} | ${v.designSame ?? '-'} | ${Array.isArray(v.reductions) ? v.reductions.join(' · ') || '-' : '-'} | ${v.noteLines ?? '-'} | ${v.stopped ?? '-'} |`)
    }
  } else {
    r.push('(렌더 요약 없음)')
  }
  // ③-4 인터뷰
  r.push('', '## 4. 인터뷰', '', '| 호 | 실린 회차 | 이월 | Q4 문장 | 40자 | 해요체 | 추궁 꼴 0 | 근거(데이트 id) |', '|---|---|---|---|---|---|---|---|')
  for (const o of runs) {
    const iv = (o.report?.magazine20 as unknown as { interview?: { printed?: number; carriedIn?: number } } | null)?.interview
    const qs = o.q4.filter((q) => q.question !== null)
    if (qs.length === 0) r.push(`| ${o.key} | ${iv?.printed ?? '-'} | ${iv?.carriedIn ?? '-'} | - | - | - | - | - |`)
    for (const q of qs) {
      const t = q.question?.text ?? ''
      r.push(`| ${o.key} | ${iv?.printed ?? '-'} | ${iv?.carriedIn ?? '-'} | (원문 파일) | ${[...t].length <= 40 ? '예' : '아니오'} | ${HAEYO.test(t.trim()) ? '예' : '아니오'} | ${Q4_PRESSURE.test(t) ? '아니오' : '예'} | ${q.question?.sourceRef ? '있음' : '없음'} |`)
    }
  }
  // ③-5 리그
  r.push('', '## 5. 리그', '', '| 호 | 변동 해설 수 | 하락(▼) 해설 | 1면 statDeltas(0 아닌 칸) | 첫 호 |', '|---|---|---|---|---|')
  for (const o of runs) {
    const p = payloadOf(o, 'league_monthly')
    if (p === null) {
      r.push(`| ${o.key} | 리그 없음 | - | - | - |`)
      continue
    }
    const changes = (p.statChanges ?? []) as { delta?: number }[]
    const cards = ((p.current as { cards?: { statDeltas?: Record<string, number> | null }[] } | undefined)?.cards ?? [])
    const nonzero = cards.flatMap((c) => Object.entries(c.statDeltas ?? {}).filter(([, v]) => v !== 0).map(([k, v]) => `${k}${v > 0 ? '▲' : '▼'}${Math.abs(v)}`))
    r.push(`| ${o.key} | ${changes.length} | ${changes.filter((c) => (c.delta ?? 0) < 0).length} | ${nonzero.join(' · ') || '0'} | ${cards.every((c) => c.statDeltas == null) ? '예' : '아니오'} |`)
  }

  // ③-6 2.0-X2 고침이 실제 응답에서 지켜졌는지(R171-3 ~ R171-10) - 숫자만
  r.push('', '## 6. 2.0-X2 고침 - 실제 응답', '', '| 호 | ① 소기사 본문 최장(상한 80) · 이달의 우리 시도 | ③ 효과 꼴 | ④ 정수(total · 대화 · 지난 호) | ⑤ 표제 = 짝 문장 · 본문 이름 0 · 없는 값 0 | ⑥ 하락 인용 | ⑦ 7번 한 줄 | ⑧ "두 분" · 띄어 쓴 님 |', '|---|---|---|---|---|---|---|---|')
  for (const o of runs) {
    const tmRow = o.corners.find((c) => c.corner_type === 'this_month')
    const tm = payloadOf(o, 'this_month')
    const bodies = ((tm?.articles ?? []) as { body?: string }[]).map((a) => [...String(a.body ?? '')].length)
    const dna = payloadOf(o, 'love_dna') as { score?: Record<string, unknown>; attachment?: { pairLabel?: string }; attachmentCombo?: { headline?: string; body?: string }; strengths?: string[]; complements?: string[]; explain?: string; partners?: { name: string }[] } | null
    const effect = dna === null ? '-' : String([...(dna.strengths ?? []), ...(dna.complements ?? []), dna.attachmentCombo?.body ?? ''].filter((t) => EFFECT.some((w) => t.includes(w))).length)
    const ints = dna === null ? '-' : ['total', 'chatDelta', 'previousTotal', 'delta'].every((k) => dna.score?.[k] === null || dna.score?.[k] === undefined || Number.isInteger(dna.score?.[k])) ? '예' : '아니오'
    const body = dna?.attachmentCombo?.body ?? ''
    const pair = dna === null ? '-' : `${dna.attachmentCombo?.headline === dna.attachment?.pairLabel ? '예' : '아니오'} · ${(dna.partners ?? []).some((p) => body.includes(p.name)) ? '이름 있음' : '0'} · ${/기록에 없|부르는 말은/.test(body) ? '있음' : '0'}`
    const lg = payloadOf(o, 'league_monthly')
    const drops = ((lg?.statChanges ?? []) as { delta?: number; evidence?: { excerpt?: string | null }[] }[]).filter((c) => (c.delta ?? 0) < 0)
    const dropQuotes = lg === null ? '-' : `${drops.filter((c) => (c.evidence ?? []).some((e) => e.excerpt)).length} / ${drops.length}`
    const rg = payloadOf(o, 'rough_guess') as { busiestDay?: { line?: string | null } } | null
    const all = JSON.stringify(o.corners.filter((c) => ['love_dna', 'league_monthly', 'rough_guess'].includes(c.corner_type)).map((c) => c.content))
    r.push(`| ${o.key} | ${bodies.length ? Math.max(...bodies) : '-'} · ${tmRow?.generation_attempts ?? '-'} | ${effect} | ${ints} | ${pair} | ${dropQuotes} | ${rg === null ? '-' : rg.busiestDay?.line ? '있음' : 'null'} | ${(all.match(/두 분/g) ?? []).length} · ${(all.match(/[가-힣]\s+님(?![가-힣])/g) ?? []).length} |`)
  }

  // ⑤ PM 원문 확인 파일
  const g: string[] = ['# 2.0-X 실측 원문 - PM 확인용(합성 데이터 · 실제 사람 0 · 저장소 밖 · 커밋 0)', '']
  g.push('## 리그 하락 해설(▼) 전부', '')
  for (const o of runs) {
    const p = payloadOf(o, 'league_monthly')
    for (const c of ((p?.statChanges ?? []) as Record<string, unknown>[]).filter((x) => Number(x.delta) < 0)) {
      g.push(`- ${o.key} · ${String(c.name)} ${String(c.stat).toUpperCase()} ${c.from} → ${c.to}: ${String(c.explanation)}`)
      for (const e of (c.evidence ?? []) as Record<string, unknown>[]) if (e.excerpt) g.push(`  - 인용: ${String(e.excerpt)}`)
    }
  }
  g.push('', '## 리그 변동 해설 전부(상승 포함)', '')
  for (const o of runs) {
    for (const c of ((payloadOf(o, 'league_monthly')?.statChanges ?? []) as Record<string, unknown>[])) g.push(`- ${o.key} · ${String(c.name)} ${String(c.stat).toUpperCase()} ${c.from} → ${c.to}: ${String(c.explanation)}`)
  }
  g.push('', '## Q4 질문 전부', '')
  for (const o of runs) for (const q of o.q4) g.push(`- ${o.key} · ${q.weekStart}: ${q.question ? `${q.question.text} (근거: ${q.question.basis})` : `없음(${q.reason})`}`)
  for (const [t, title] of [['rough_guess', '어림짐작 실제 문장'], ['love_dna', '두 사람의 결(DNA 설명 · 애착 짝 문장)']] as const) {
    g.push('', `## ${title}`, '')
    for (const o of runs) {
      const p = payloadOf(o, t)
      g.push(`### ${o.key}`, '', p === null ? '(빠짐)' : '```json\n' + JSON.stringify(p, null, 1) + '\n```', '')
    }
  }
  return { report: r.join('\n') + '\n', originals: g.join('\n') + '\n' }
}
