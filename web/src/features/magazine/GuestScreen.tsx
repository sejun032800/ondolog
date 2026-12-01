/**
 * 2.0-C 특별 게스트 P01 ~ P03(위임 `m20-c` ② · 디자인 N-R20 P01 · P02 · P03 · 현재 앱 우선 R125 - 지금 앱 부품만).
 *
 * - P01 링크 만들기: 기념일 · 닫히는 날짜(만든 날 + 7일과 이달 말 중 이른 날) · 고정 질문 G1 · G2 켜고 끄기 · 커플 질문 1(60자) + 안내 문장.
 * - P02 열린 링크: 받은 글 n / 10 · 닫히는 날 · 링크(가운데 줄임) · 복사 · 공유 · **지금 링크 닫기**(즉시 무효화).
 * - P03 함께 고르기: 받은 글 전부(금칙어 글은 서버가 뺌) · 내 "실을래요 / 싣지 않을래요" · 상대가 고른 것 표시(인터뷰와 다름 - 함께 고르는 일).
 *   두 사람이 모두 "실을래요"인 글만 지면에. 기본은 미승인.
 * 새 라우트를 만들지 않는다 - 제작 현황 화면(`magazine-production`) 안 하위 보기(라우트를 더하면 서버 `log_app_error` 허용 목록이 바뀌어야 해서 - 범위 밖).
 * 토큰은 화면 · 로그 · 오류 기록에 찍지 않는다(링크 줄은 가운데 줄임 · 복사 · 공유만 전체).
 */
import { useEffect, useState } from 'react'
import { GUEST_CUSTOM_QUESTION_HINT, GUEST_FIXED_QUESTIONS, GUEST_LIMITS, guestClosesOn, guestExpiresAt } from '@/engine/guest20c'
import { useAuthStore } from '../../auth/stores'
import { useCoupleStore } from '../../stores/coupleStore'
import { PrimaryButton } from '../../ui'
import { ListGroup, ListRow, SettingsFrame, SettingsSkeletonBlock, Toggle } from '../settings/parts'
import {
  createInvite, guestLink, iAmUserA, inviteOpen, loadMonthInvite, loadResponses, monthMilestone, revokeInvite, setApproval, shortLink,
  type GuestInviteView, type GuestResponseView,
} from './guestApi'
import { looseDb } from './participationApi'
import { loadNames } from './participationNames'
import { kstMonthRange } from './ProductionScreen'

export const GUEST_COPY = {
  kicker: '특별 게스트',
  makeTitle: '두 사람을 아는 분들께 한마디를 받아요',
  makeBody: (days: number) => `기념일이 있는 달에만 열 수 있어요. 남은 날 ${days}일.`,
  fixed: '정해진 질문',
  customLabel: '우리가 묻고 싶은 것 (선택)',
  customPlaceholder: '우리한테 해 주고 싶은 말이 있다면요?',
  customHint: GUEST_CUSTOM_QUESTION_HINT,
  makeNote: (closes: string) => `링크는 ${closes}에 닫혀요 — 만든 날부터 7일과 이달 말 중 먼저 오는 날`,
  makeNote2: `글은 ${GUEST_LIMITS.maxResponses}개까지 받아요 · 두 사람이 모두 고른 글만 실려요`,
  make: '링크 만들기',
  openTitle: '링크가 열려 있어요',
  received: '받은 글',
  closesOn: '닫히는 날',
  copy: '복사',
  share: '공유하기',
  copied: '복사했어요',
  noHost: '링크 주소가 아직 정해지지 않았어요',
  pickRow: '받은 글 고르기',
  pickLine: (mine: number, partner: string, theirs: number) => `내가 ${mine}개 고름 · ${partner} ${theirs > 0 ? `${theirs}개 고름` : '아직'}`,
  see: '보기 ›',
  close: '지금 링크 닫기',
  closeConfirm: '링크를 닫으면 더는 글을 받을 수 없어요. 닫을까요?',
  closedTitle: '링크가 닫혔어요',
  closedBody: (d: string) => `${d}까지 열려 있었어요.`,
  pickTitle: '실을 글을 함께 골라요',
  pickBody: '두 사람이 모두 "실을래요"를 고른 글만 잡지에 실려요. 고르지 않은 글은 호가 나온 뒤 지워져요.',
  yes: '실을래요',
  no: '싣지 않을래요',
  partnerYes: (n: string) => `${n} ✓ 실을래요`,
  partnerNot: (n: string) => `${n} · 아직 고르지 않음`,
  noResponses: '아직 받은 글이 없어요',
  waitTitle: '특별 게스트',
  waitBody: '기념일이 있는 달에 열려요',
  failed: '불러오지 못했어요. 다시 시도해주세요.',
  saveFailed: '저장하지 못했어요. 다시 시도해주세요.',
} as const

const mdText = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const daysUntil = (date: string, nowMs: number) => {
  const today = new Date(nowMs + 9 * 3_600_000).toISOString().slice(0, 10)
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
}

type View = 'main' | 'pick'

export function GuestScreen({ onBack }: { onBack: () => void }) {
  const me = useAuthStore((s) => s.userId)
  const coupleId = useCoupleStore((s) => s.coupleId)
  const partnerId = useCoupleStore((s) => s.partnerId)
  const start = useCoupleStore((s) => s.relationshipStartDate)
  const [inv, setInv] = useState<GuestInviteView | null | undefined>(undefined)
  const [responses, setResponses] = useState<GuestResponseView[]>([])
  const [partnerName, setPartnerName] = useState('상대')
  const [view, setView] = useState<View>('main')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [codes, setCodes] = useState<string[]>(['G1', 'G2'])
  const [custom, setCustom] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const nowMs = Date.now()
  const milestone = monthMilestone(start, nowMs)

  const reload = async () => {
    const db = looseDb()
    if (!db || !me || !coupleId) return
    const range = kstMonthRange(new Date())
    const i = await loadMonthInvite(db, coupleId, range.startDate, range.endDate)
    setInv(i)
    if (i) setResponses(await loadResponses(db, i, await iAmUserA(db, coupleId, me)))
    const names = await loadNames(db, [partnerId])
    if (partnerId && names[partnerId]) setPartnerName(names[partnerId])
  }
  useEffect(() => {
    let off = false
    reload().catch(() => { if (!off) { setInv(null); setError(GUEST_COPY.failed) } })
    return () => { off = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, coupleId, partnerId])

  const run = async (f: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await f()
      await reload()
    } catch {
      setError(GUEST_COPY.saveFailed)
    } finally {
      setBusy(false)
    }
  }

  if (inv === undefined) {
    return <SettingsFrame title={GUEST_COPY.kicker} onBack={onBack} testId="guest-screen"><SettingsSkeletonBlock rows={3} /></SettingsFrame>
  }

  // ── P03 함께 고르기 ──────────────────────────────────────────────────────────
  if (view === 'pick' && inv) {
    return (
      <SettingsFrame title={GUEST_COPY.kicker} onBack={() => setView('main')} testId="guest-pick">
        <p className="t-kicker c-mute">{`${GUEST_COPY.received} ${responses.length}`}</p>
        <h2 className="t-title c-text">{GUEST_COPY.pickTitle}</h2>
        <p className="t-sub c-sub">{GUEST_COPY.pickBody}</p>
        {responses.length === 0 ? <p className="t-sub c-mute" data-testid="guest-empty">{GUEST_COPY.noResponses}</p> : null}
        {responses.map((r, i) => (
          <div key={r.id} className="setGroup guestCard" data-testid={`guest-resp-${i}`}>
            {r.answers.filter((a) => a.text).map((a) => <p key={a.question} className="t-sub c-text ivText">{a.text}</p>)}
            <p className="t-caption c-mute">{`— ${r.nickname}`}</p>
            <div className="guestPickRow">
              <button type="button" className={`chip press ${r.mine ? 'on' : ''}`} aria-pressed={r.mine} disabled={busy}
                onClick={() => void run(async () => { const db = looseDb(); if (db) await setApproval(db, r.id, true) })} data-testid={`guest-yes-${i}`}>{GUEST_COPY.yes}</button>
              <button type="button" className={`chip press ${!r.mine ? 'on' : ''}`} aria-pressed={!r.mine} disabled={busy}
                onClick={() => void run(async () => { const db = looseDb(); if (db) await setApproval(db, r.id, false) })} data-testid={`guest-no-${i}`}>{GUEST_COPY.no}</button>
              <span className="t-caption c-mute" data-testid={`guest-partner-${i}`}>{r.partner ? GUEST_COPY.partnerYes(partnerName) : GUEST_COPY.partnerNot(partnerName)}</span>
            </div>
          </div>
        ))}
        {error ? <p className="t-sub c-sub" role="alert">{error}</p> : null}
      </SettingsFrame>
    )
  }

  // ── 기념일 없는 달 ───────────────────────────────────────────────────────────
  if (!milestone && !inv) {
    return (
      <SettingsFrame title={GUEST_COPY.kicker} onBack={onBack} testId="guest-screen">
        <p className="t-sub c-sub" data-testid="guest-wait">{GUEST_COPY.waitBody}</p>
      </SettingsFrame>
    )
  }

  // ── P02 열린 링크 · 닫힌 링크 ─────────────────────────────────────────────────
  if (inv) {
    const open = inviteOpen(inv, nowMs)
    const link = guestLink(inv.token)
    const mine = responses.filter((r) => r.mine).length
    const theirs = responses.filter((r) => r.partner).length
    const copy = async () => {
      if (!link) return
      try {
        await navigator.clipboard.writeText(link)
        setNote(GUEST_COPY.copied)
      } catch {
        setError(GUEST_COPY.saveFailed)
      }
    }
    const share = async () => {
      if (!link) return
      const nav = navigator as Navigator & { share?: (d: { url: string }) => Promise<void> }
      if (typeof nav.share === 'function') await nav.share({ url: link }).catch(() => undefined)
      else await copy()
    }
    return (
      <SettingsFrame title={GUEST_COPY.kicker} onBack={onBack} testId="guest-screen"
        footer={open ? <PrimaryButton label={GUEST_COPY.close} variant="ghost" disabled={busy}
          onClick={() => { if (window.confirm(GUEST_COPY.closeConfirm)) void run(async () => { const db = looseDb(); if (db) await revokeInvite(db, inv.id) }) }} /> : undefined}>
        <p className="t-kicker c-mute">{`${GUEST_COPY.kicker} · ${mdText(inv.milestoneDate)} ${inv.milestoneLabel}`}</p>
        <h2 className="t-title c-text">{open ? GUEST_COPY.openTitle : GUEST_COPY.closedTitle}</h2>
        {!open ? <p className="t-sub c-sub">{GUEST_COPY.closedBody(mdText(inv.closesOn))}</p> : null}
        <ListGroup testId="guest-stats">
          <ListRow label={GUEST_COPY.received} value={`${responses.length} / ${GUEST_LIMITS.maxResponses}`} testId="guest-count" />
          <ListRow label={GUEST_COPY.closesOn} value={mdText(inv.closesOn)} testId="guest-closes" />
        </ListGroup>
        {open ? (
          <>
            <p className="t-sub c-sub" data-testid="guest-link">{link ? shortLink(link) : GUEST_COPY.noHost}</p>
            <div className="guestPickRow">
              <PrimaryButton label={GUEST_COPY.copy} variant="ghost" disabled={!link} onClick={() => void copy()} />
              <PrimaryButton label={GUEST_COPY.share} disabled={!link} onClick={() => void share()} />
            </div>
          </>
        ) : null}
        <p className="t-kicker c-mute">{GUEST_COPY.received}</p>
        <ListGroup>
          <ListRow label={GUEST_COPY.pickRow} description={GUEST_COPY.pickLine(mine, partnerName, theirs)} value={GUEST_COPY.see}
            onPress={() => setView('pick')} testId="guest-pick-row" />
        </ListGroup>
        {note ? <p className="t-caption c-mute" role="status">{note}</p> : null}
        {error ? <p className="t-sub c-sub" role="alert">{error}</p> : null}
        {!open && milestone ? (
          <PrimaryButton label={GUEST_COPY.make} disabled={busy} onClick={() => void run(async () => { const db = looseDb(); if (db) await createInvite(db, codes, custom) })} />
        ) : null}
      </SettingsFrame>
    )
  }

  // ── P01 링크 만들기 ──────────────────────────────────────────────────────────
  const ms = milestone as { date: string; label: string }
  const closes = guestClosesOn(guestExpiresAt(new Date(nowMs).toISOString().replace(/\.\d{3}Z$/, 'Z')))
  const toggle = (c: string, on: boolean) => setCodes(on ? [...codes, c].sort() : codes.filter((x) => x !== c))
  const canMake = (codes.length > 0 || custom.trim() !== '') && !busy
  return (
    <SettingsFrame title={GUEST_COPY.kicker} onBack={onBack} testId="guest-screen"
      footer={<PrimaryButton label={GUEST_COPY.make} disabled={!canMake} onClick={() => void run(async () => { const db = looseDb(); if (db) await createInvite(db, codes, custom) })} />}>
      <p className="t-kicker c-mute" data-testid="guest-milestone">{`${GUEST_COPY.kicker} · ${mdText(ms.date)} ${ms.label}`}</p>
      <h2 className="t-title c-text">{GUEST_COPY.makeTitle}</h2>
      <p className="t-sub c-sub">{GUEST_COPY.makeBody(Math.max(0, daysUntil(ms.date, nowMs)))}</p>
      <ListGroup testId="guest-fixed">
        {(['G1', 'G2'] as const).map((c) => (
          <ListRow key={c} label={GUEST_FIXED_QUESTIONS[c]} description={GUEST_COPY.fixed}
            control={<Toggle value={codes.includes(c)} onChange={(v) => toggle(c, v)} label={GUEST_FIXED_QUESTIONS[c]} testId={`guest-q-${c}`} />} />
        ))}
      </ListGroup>
      <label className="t-sub c-sub ivLabel" htmlFor="guest-custom">{GUEST_COPY.customLabel}</label>
      <textarea id="guest-custom" className="memoInput" maxLength={GUEST_LIMITS.customQuestion} placeholder={GUEST_COPY.customPlaceholder}
        value={custom} onChange={(e) => setCustom(e.target.value)} data-testid="guest-custom" />
      <span className="t-caption c-mute ivCount">{`${Array.from(custom).length} / ${GUEST_LIMITS.customQuestion}`}</span>
      <p className="t-caption c-mute" data-testid="guest-hint">{GUEST_COPY.customHint}</p>
      <p className="t-sub c-sub" data-testid="guest-closes-note">{GUEST_COPY.makeNote(mdText(closes))}</p>
      <p className="t-sub c-sub">{GUEST_COPY.makeNote2}</p>
      {error ? <p className="t-sub c-sub" role="alert">{error}</p> : null}
    </SettingsFrame>
  )
}

