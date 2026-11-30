/**
 * 우리 사이(L01 이번 주 · L02 답하기 · L03 기다림 · L04 열림) - 위임 `m20-b` ④ · 디자인 N-R20 2-2 · MASTER 17-6 · R157-8 a · R157-9.
 *
 * - 화면을 열면 이번 주 회차를 연다(`fn_interview_current_round` - 없으면 서버가 만든다 · cron 0).
 * - 상대의 답 · 진행 여부(답했는지)는 **보이지 않는다**: 공개 전에는 서버(RLS)가 상대 행을 주지 않고, 이 화면도 묻지 않는다. 잠금 칸 "함께 열려요".
 * - 답 · 짐작 각 150자 · 남은 글자 수 · 공개 뒤에는 고칠 수 없다는 안내 한 줄. 재촉 · "콕 찌르기" · 마감 리마인드 0.
 * - 모든 문항에 내 답 · 짐작을 다 쓰면 보낸다(L03 "네 문항 모두 답했어요"). 일부만 쓰고 보내는 길도 둔다(MASTER "일부 문항만 = 완료 문항만 게재").
 * - 열림(L04)은 지면과 같은 짝: 그 사람의 답 + 바로 아래 상대의 짐작. ○ × · 점수 · "몇 개 맞혔어요" 0.
 */
import { useCallback, useEffect, useState } from 'react'
import { INTERVIEW_V0, interviewWeekLabel, interviewWeekMonth, kstDate } from '@/engine/interviewRounds'
import { useAuthStore } from '../../auth/stores'
import { useCoupleStore } from '../../stores/coupleStore'
import type { Nav } from '../../navigation'
import { LinkButton, PrimaryButton } from '../../ui'
import { ListGroup, ListRow, SettingsFrame, SettingsSkeletonBlock } from '../settings/parts'
import {
  ANSWER_MAX, loadRevealedAnswers, loadRound, looseDb, openCurrentRound, saveAnswer, submitRound,
  type InterviewRound, type MyAnswer, type RevealedAnswer, type RoundQuestion,
} from './participationApi'
import { loadNames } from './participationNames'

export const INTERVIEW_COPY = {
  title: '우리 사이',
  listTitle: (n: number) => `이번 주 ${NUM_WORD[n] ?? n} 가지 질문`,
  listBody: (partner: string) => `내 답을 쓰고, ${partner}님이 뭐라고 답할지 짐작해 보세요. 두 사람이 모두 답하면 함께 열려요.`,
  both: '내 답 · 짐작 모두 씀',
  ownOnly: '내 답만 씀',
  guessOnly: '짐작만 씀',
  notYet: '아직',
  aiBasis: (basis: string) => `AI 질문 · ${basis}`,
  locked: (partner: string) => `${partner}님의 답은 두 사람이 모두 답한 뒤에 보여요`,
  start: '답하기',
  continue: '이어서 답하기',
  sendPartial: '여기까지 보낼래요',
  own: '내 답',
  guessLabel: (partner: string) => `${partner}님은 뭐라고 답할까요?`,
  guessHint: '짐작해서 써 주세요',
  guessNote: '짐작은 맞히는 게 아니에요. 잡지에는 두 답이 나란히 실려요.',
  lockNote: '두 사람의 답이 열린 뒤에는 고칠 수 없어요.',
  next: '다음 질문',
  done: '다 썼어요',
  waitTitleAll: (n: number) => `${NUM_WORD[n] ?? n} 문항 모두 답했어요`,
  waitTitleSome: '내 답을 보냈어요',
  waitBody: (partner: string) => `${partner}님도 답하면 두 사람의 답이 함께 열려요. 한쪽만 먼저 열리지 않아요.`,
  partnerAnswer: (partner: string) => `${partner}님의 답`,
  together: '함께 열려요',
  carry: '이번 주가 끝날 때까지 답이 모이지 않으면 이 회차는 다음 주로 넘어가요',
  edit: '내 답 고치기',
  openTitle: '서로의 답이 열렸어요',
  guessOf: (who: string, text: string) => `${who}님의 짐작 — ${text}`,
  printed: (month: number) => `이 답은 ${month}월호 「우리 사이」에 실려요`,
  loadFailed: '불러오지 못했어요. 다시 시도해주세요.',
  saveFailed: '저장하지 못했어요. 다시 시도해주세요.',
} as const
const NUM_WORD: Record<number, string> = { 1: '한', 2: '두', 3: '세', 4: '네' }

type Mode = { kind: 'list' } | { kind: 'edit'; index: number } | { kind: 'wait' } | { kind: 'open' }

export function answerState(a: MyAnswer | undefined): 'both' | 'ownOnly' | 'guessOnly' | 'notYet' {
  if (!a) return 'notYet'
  if (a.own && a.predicted) return 'both'
  if (a.own) return 'ownOnly'
  if (a.predicted) return 'guessOnly'
  return 'notYet'
}

/** 열린 회차가 실리는 호의 달(엔진 규칙 - max(회차의 달, 공개된 달) · 이월 1호까지). 실리지 않으면 null. */
export function printedMonth(round: Pick<InterviewRound, 'periodStart' | 'revealedAt'>, hasCommon: boolean): number | null {
  if (!round.revealedAt || !hasCommon) return null
  const idx = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1
  const week = idx(interviewWeekMonth(round.periodStart))
  const print = Math.max(week, idx(kstDate(round.revealedAt).slice(0, 7)))
  return print - week <= INTERVIEW_V0.carryoverIssues ? (print % 12) + 1 : null
}

/** 답 한 칸 - 원문은 줄이거나 자르지 않는다(줄바꿈 그대로). */
function AnswerBlock({ who, text, guess, testId }: { who: string; text: string; guess?: string; testId?: string }) {
  return (
    <div className="ivAnswer" data-testid={testId}>
      <span className="t-caption c-mute">{who}</span>
      <p className="t-sub c-text ivText">{text}</p>
      {guess ? <p className="t-caption c-mute ivText">{guess}</p> : null}
    </div>
  )
}

function Counter({ text }: { text: string }) {
  return <span className="t-caption c-mute ivCount">{`${Array.from(text).length} / ${ANSWER_MAX}`}</span>
}

export function InterviewScreen({ nav }: { nav: Nav }) {
  const me = useAuthStore((s) => s.userId)
  const coupleId = useCoupleStore((s) => s.coupleId)
  const partnerId = useCoupleStore((s) => s.partnerId)
  const [round, setRound] = useState<InterviewRound | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [revealed, setRevealed] = useState<RevealedAnswer[]>([])
  const [mode, setMode] = useState<Mode>({ kind: 'list' })
  const [draft, setDraft] = useState({ own: '', predicted: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const partner = (partnerId && names[partnerId]) || '상대'
  const myName = (me && names[me]) || '나'

  const reload = useCallback(async () => {
    const db = looseDb()
    if (!db || !me) return
    const id = await openCurrentRound(db)
    const r = await loadRound(db, id, me)
    setRound(r)
    if (r.status === 'revealed') {
      setRevealed(await loadRevealedAnswers(db, r.id))
      setMode({ kind: 'open' })
    } else if (r.mine.some((a) => a.submittedAt)) {
      setMode((m) => (m.kind === 'edit' ? m : { kind: 'wait' }))
    }
  }, [me])

  useEffect(() => {
    if (!me) return
    let off = false
    reload().catch(() => { if (!off) setError(INTERVIEW_COPY.loadFailed) })
    const db = looseDb()
    if (db) loadNames(db, [me, partnerId]).then((n) => { if (!off) setNames(n) }).catch(() => {})
    return () => { off = true }
  }, [me, partnerId, reload])

  if (!round) {
    return (
      <SettingsFrame title={INTERVIEW_COPY.title} onBack={nav.back} testId="interview-screen">
        {error ? <p className="t-sub c-sub" role="alert">{error}</p> : <SettingsSkeletonBlock rows={4} />}
      </SettingsFrame>
    )
  }

  const qs = round.questions
  const mineOf = (ref: RoundQuestion['ref']) => round.mine.find((a) => a.ref === ref)
  const allDone = qs.every((q) => answerState(mineOf(q.ref)) === 'both')
  const anyOwn = round.mine.some((a) => a.own)
  const week = `${INTERVIEW_COPY.title} · ${interviewWeekLabel(round.periodStart)}`

  const startEdit = (index: number) => {
    const a = mineOf(qs[index].ref)
    setDraft({ own: a?.own ?? '', predicted: a?.predicted ?? '' })
    setMode({ kind: 'edit', index })
  }
  const nextUnanswered = () => Math.max(0, qs.findIndex((q) => answerState(mineOf(q.ref)) !== 'both'))

  const submit = async () => {
    const db = looseDb()
    if (!db) return
    const status = await submitRound(db, round.id)
    await reload()
    if (status === 'open') setMode({ kind: 'wait' })
  }

  const saveAndGo = async () => {
    if (mode.kind !== 'edit' || !me || !coupleId || busy) return
    const db = looseDb()
    if (!db) return
    setBusy(true)
    setError(null)
    try {
      const q = qs[mode.index]
      await saveAnswer(db, { roundId: round.id, coupleId: round.coupleId, userId: me, ref: q.ref, own: draft.own, predicted: draft.predicted, existingId: mineOf(q.ref)?.id ?? null })
      const fresh = await loadRound(db, round.id, me)
      setRound(fresh)
      const submitted = fresh.mine.some((a) => a.submittedAt)
      const done = fresh.questions.every((x) => answerState(fresh.mine.find((a) => a.ref === x.ref)) === 'both')
      if (mode.index + 1 < qs.length && !submitted) {
        const n = mode.index + 1
        const a = fresh.mine.find((x) => x.ref === qs[n].ref)
        setDraft({ own: a?.own ?? '', predicted: a?.predicted ?? '' })
        setMode({ kind: 'edit', index: n })
      } else if (done && !submitted) {
        await submit()
      } else {
        setMode(submitted ? { kind: 'wait' } : { kind: 'list' })
      }
    } catch {
      setError(INTERVIEW_COPY.saveFailed)
    } finally {
      setBusy(false)
    }
  }

  if (mode.kind === 'edit') {
    const q = qs[mode.index]
    const last = mode.index + 1 >= qs.length
    return (
      <SettingsFrame title={`${mode.index + 1} / ${qs.length}`} onBack={() => setMode(round.mine.some((a) => a.submittedAt) ? { kind: 'wait' } : { kind: 'list' })} testId="interview-edit"
        footer={<PrimaryButton label={last ? INTERVIEW_COPY.done : INTERVIEW_COPY.next} onClick={() => void saveAndGo()} disabled={busy} />}>
        <p className="t-kicker c-mute">{`Q${mode.index + 1}`}</p>
        <h2 className="t-title c-text ivQuestion">{q.text}</h2>
        {q.basis ? <p className="t-caption c-mute">{INTERVIEW_COPY.aiBasis(q.basis)}</p> : null}
        <label className="t-sub c-sub ivLabel" htmlFor="iv-own">{INTERVIEW_COPY.own}</label>
        <textarea id="iv-own" className="memoInput" maxLength={ANSWER_MAX} value={draft.own} onChange={(e) => setDraft({ ...draft, own: e.target.value })} data-testid="iv-own" />
        <Counter text={draft.own} />
        <label className="t-sub c-sub ivLabel" htmlFor="iv-guess">{INTERVIEW_COPY.guessLabel(partner)}</label>
        <textarea id="iv-guess" className="memoInput" maxLength={ANSWER_MAX} placeholder={INTERVIEW_COPY.guessHint} value={draft.predicted}
          onChange={(e) => setDraft({ ...draft, predicted: e.target.value })} data-testid="iv-guess" />
        <Counter text={draft.predicted} />
        <p className="t-caption c-mute">{INTERVIEW_COPY.guessNote}</p>
        <p className="t-caption c-mute" data-testid="iv-lock-note">{INTERVIEW_COPY.lockNote}</p>
        {error ? <p className="t-sub c-sub" role="alert">{error}</p> : null}
      </SettingsFrame>
    )
  }

  if (mode.kind === 'wait') {
    return (
      <SettingsFrame title={INTERVIEW_COPY.title} onBack={nav.back} testId="interview-wait"
        footer={<PrimaryButton label={INTERVIEW_COPY.edit} variant="ghost" onClick={() => startEdit(0)} />}>
        <p className="t-kicker c-mute">{week}</p>
        <h2 className="t-title c-text">{allDone ? INTERVIEW_COPY.waitTitleAll(qs.length) : INTERVIEW_COPY.waitTitleSome}</h2>
        <p className="t-sub c-sub">{INTERVIEW_COPY.waitBody(partner)}</p>
        {qs.map((q, i) => (
          <div key={q.ref} className="setGroup ivGroup" data-testid={`iv-wait-${q.ref}`}>
            <p className="t-sub c-text ivQ">{`Q${i + 1} ${q.text}`}</p>
            <AnswerBlock who={INTERVIEW_COPY.own} text={mineOf(q.ref)?.own ?? INTERVIEW_COPY.notYet} />
            <div className="ivAnswer ivLocked" data-testid="iv-locked">
              <span className="t-caption c-mute">{INTERVIEW_COPY.partnerAnswer(partner)}</span>
              <p className="t-sub c-mute">{INTERVIEW_COPY.together}</p>
            </div>
          </div>
        ))}
        <p className="t-caption c-mute">{INTERVIEW_COPY.carry}</p>
      </SettingsFrame>
    )
  }

  if (mode.kind === 'open') {
    const of = (uid: string | null, ref: RoundQuestion['ref']) => revealed.find((a) => a.userId === uid && a.ref === ref)
    const common = qs.some((q) => of(me, q.ref)?.own && of(partnerId, q.ref)?.own)
    const month = printedMonth(round, common)
    return (
      <SettingsFrame title={INTERVIEW_COPY.title} onBack={nav.back} testId="interview-open">
        <p className="t-kicker c-mute">{week}</p>
        <h2 className="t-title c-text">{INTERVIEW_COPY.openTitle}</h2>
        {qs.map((q, i) => {
          const a = of(me, q.ref)
          const b = of(partnerId, q.ref)
          return (
            <div key={q.ref} className="setGroup ivGroup" data-testid={`iv-open-${q.ref}`}>
              <p className="t-sub c-text ivQ">{`Q${i + 1} ${q.text}`}</p>
              {a?.own ? <AnswerBlock who={myName} text={a.own} guess={b?.predicted ? INTERVIEW_COPY.guessOf(partner, b.predicted) : undefined} /> : null}
              {b?.own ? <AnswerBlock who={partner} text={b.own} guess={a?.predicted ? INTERVIEW_COPY.guessOf(myName, a.predicted) : undefined} /> : null}
            </div>
          )
        })}
        {month ? <p className="t-caption c-mute" data-testid="iv-printed">{INTERVIEW_COPY.printed(month)}</p> : null}
      </SettingsFrame>
    )
  }

  // L01 이번 주
  return (
    <SettingsFrame title={INTERVIEW_COPY.title} onBack={nav.back} testId="interview-list"
      footer={
        <>
          <PrimaryButton label={anyOwn ? INTERVIEW_COPY.continue : INTERVIEW_COPY.start} onClick={() => startEdit(nextUnanswered())} />
          {anyOwn && !allDone ? <LinkButton label={INTERVIEW_COPY.sendPartial} onClick={() => void submit()} /> : null}
        </>
      }>
      <p className="t-kicker c-mute">{week}</p>
      <h2 className="t-title c-text">{INTERVIEW_COPY.listTitle(qs.length)}</h2>
      <p className="t-sub c-sub">{INTERVIEW_COPY.listBody(partner)}</p>
      <ListGroup testId="iv-questions">
        {qs.map((q, i) => (
          <ListRow key={q.ref} label={`Q${i + 1} ${q.text}`} description={q.basis ? INTERVIEW_COPY.aiBasis(q.basis) : INTERVIEW_COPY[answerState(mineOf(q.ref))]}
            onPress={() => startEdit(i)} testId={`iv-q-${q.ref}`} />
        ))}
      </ListGroup>
      <p className="t-caption c-mute" data-testid="iv-locked-note">{INTERVIEW_COPY.locked(partner)}</p>
    </SettingsFrame>
  )
}
