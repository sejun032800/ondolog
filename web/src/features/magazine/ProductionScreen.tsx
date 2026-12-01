/**
 * K02 제작 현황(위임 `m20-b` 0-1 · ④ · 디자인 N-R20 K02 · R158-12). 매거진 탭(서재) 맨 위 "이번 달" 카드에서 들어온다(`ProductionEntry`).
 * 현재 앱 우선(R125): 화면 틀 · 줄 목록 · 칩은 지금 앱 부품(`SettingsFrame` · `ListGroup` · `ListRow` · `.chip`)을 쓴다. 디자인 시안은 흐름 · 문구만.
 * 상태는 `productionRows`(순수 · 결정론). 우리 사이 칩은 상대 진행 여부를 드러내지 않는다(내가 보냈으면 "함께 열려요").
 * 이 화면은 회차를 만들지 않는다 - 이번 주 회차가 이미 있으면 읽기만(만드는 것은 우리 사이 화면을 열 때 · `fn_interview_current_round`).
 */
import { useEffect, useState } from 'react'
import { countMaterials } from '@/services/magazineApi'
import { interviewWeekStart } from '@/engine/interviewRounds'
import { getSupabase } from '../../auth/client'
import { useAuthStore } from '../../auth/stores'
import { useCoupleStore } from '../../stores/coupleStore'
import type { Nav } from '../../navigation'
import { ListGroup, ListRow, SettingsFrame, SettingsSkeletonBlock } from '../settings/parts'
import { loadMonthSetlogs, looseDb } from './participationApi'
import { GuestScreen } from './GuestScreen'
import { inviteOpen, loadMonthInvite, monthMilestone } from './guestApi'
import { PRODUCTION_COPY, chatWeeksOf, productionRows, type ProductionInput, type ProductionRow } from './productionStatus'

/** KST 이번 달 [시작, 끝) - ISO 시각과 'YYYY-MM-DD' 둘 다. */
export function kstMonthRange(now: Date): { startDate: string; endDate: string; startIso: string; endIso: string; month: number } {
  const k = new Date(now.getTime() + 9 * 3_600_000)
  const y = k.getUTCFullYear()
  const m = k.getUTCMonth()
  const startDate = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)
  const next = new Date(Date.UTC(y, m + 1, 1)).toISOString().slice(0, 10)
  const endDate = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10)
  return { startDate, endDate, startIso: new Date(`${startDate}T00:00:00+09:00`).toISOString(), endIso: new Date(`${next}T00:00:00+09:00`).toISOString(), month: m + 1 }
}

/** 이번 주 회차의 내 상태(회차를 만들지 않는다). 회차가 없으면 null. */
export async function weekInterviewState(coupleId: string, me: string, now: Date): Promise<ProductionInput['interview']> {
  const db = looseDb()
  if (!db) return null
  const start = interviewWeekStart(now.getTime())
  const r = await db.from('interview_rounds').select('id, status, generated_question').eq('couple_id', coupleId).eq('period_start', start).maybeSingle()
  if (r.error || !r.data) return null
  const row = r.data as { id: string; status: string; generated_question: unknown }
  const a = await db.from('interview_answers').select('id').eq('round_id', row.id).eq('user_id', me).not('submitted_at', 'is', null).limit(1)
  return { submittedByMe: !a.error && (a.data ?? []).length > 0, revealed: row.status === 'revealed', questionCount: 3 + (row.generated_question ? 1 : 0) }
}

async function loadInput(coupleId: string, me: string, partner: string | null, now: Date, start: string | null): Promise<ProductionInput> {
  const db = getSupabase()
  if (!db) throw new Error('no_client')
  const range = kstMonthRange(now)
  const [interview, setlogs, counts, pp, msgs] = await Promise.all([
    weekInterviewState(coupleId, me, now),
    loadMonthSetlogs(looseDb() as NonNullable<ReturnType<typeof looseDb>>, coupleId, range.startIso, range.endIso),
    countMaterials(db, coupleId, { periodStart: range.startDate, periodEnd: range.endDate }).catch(() => null),
    db.from('personality_profiles').select('user_id').in('user_id', partner ? [me, partner] : [me]),
    db.from('messages').select('sent_at').eq('couple_id', coupleId).is('deleted_at', null).gte('sent_at', range.startIso).lt('sent_at', range.endIso).limit(5000),
  ])
  // 2.0-C 특별 게스트 - 이번 달 링크 · 받은 글 수(금칙어 글은 RLS가 뺌 - 여기 수와 웹의 10개 한도 수는 다를 수 있다)
  const ldb = looseDb()
  const inv = ldb ? await loadMonthInvite(ldb, coupleId, range.startDate, range.endDate).catch(() => null) : null
  const received = inv && ldb ? await ldb.from('guest_responses').select('id').eq('invite_id', inv.id).then((r: { data: unknown[] | null }) => (r.data ?? []).length, () => 0) : 0
  const have = new Set(((pp.data ?? []) as { user_id: string }[]).map((x) => x.user_id))
  return {
    interview,
    setlogMonthCount: setlogs.length,
    counts,
    personality: { me: have.has(me), partner: partner !== null && have.has(partner) },
    chatWeeks: msgs.error ? null : chatWeeksOf(((msgs.data ?? []) as { sent_at: string }[]).map((x) => x.sent_at)),
    guest: { milestone: monthMilestone(start, now.getTime()), invite: inv ? { open: inviteOpen(inv, now.getTime()), received } : null },
  }
}

function Chip({ row }: { row: ProductionRow }) {
  return <span className={`chip prodChip ${row.chip}`} data-testid={`prod-chip-${row.key}`}>{row.chipLabel}</span>
}

/** 두 사람이 채우는 줄 - 누르면 그 입력 화면(`ListRow`는 컨트롤이 있으면 누를 수 없어 같은 모양의 버튼을 둔다). */
function PressRow({ row, onPress }: { row: ProductionRow; onPress: () => void }) {
  return (
    <button type="button" className="setRow press" onClick={onPress} data-testid={`prod-row-${row.key}`}>
      <span className="setRowText">
        <span className="setRowLabel">{row.title}</span>
        <span className="setRowDesc">{row.line}</span>
      </span>
      <Chip row={row} />
    </button>
  )
}

export function ProductionScreen({ nav }: { nav: Nav }) {
  const me = useAuthStore((s) => s.userId)
  const coupleId = useCoupleStore((s) => s.coupleId)
  const partner = useCoupleStore((s) => s.partnerId)
  const start = useCoupleStore((s) => s.relationshipStartDate)
  const [rows, setRows] = useState<ProductionRow[] | null>(null)
  const [guest, setGuest] = useState(false)
  const [tick, setTick] = useState(0)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!me || !coupleId) return
    let off = false
    loadInput(coupleId, me, partner, new Date(), start)
      .then((input) => { if (!off) setRows(productionRows(input)) })
      .catch(() => { if (!off) setError(true) })
    return () => { off = true }
  }, [me, coupleId, partner, start, tick])

  const open = (row: ProductionRow) => {
    if (row.key === 'couple_interview') nav.push('interview')
    else if (row.key === 'offline_setlog') nav.push('setlog')
    else if (row.key === 'special_guest' && row.chip !== 'waiting') setGuest(true)   // 2.0-C P01 ~ P03 - 이 화면 안 하위 보기(새 라우트 0)
  }
  if (guest) return <GuestScreen onBack={() => { setGuest(false); setTick((t) => t + 1) }} />
  const group = (g: ProductionRow['group']) => (rows ?? []).filter((r) => r.group === g)
  return (
    <SettingsFrame title={PRODUCTION_COPY.title} onBack={nav.back} testId="magazine-production">
      {error ? <p className="t-sub c-sub" role="alert">불러오지 못했어요. 다시 시도해주세요.</p> : null}
      {rows === null && !error ? <SettingsSkeletonBlock rows={4} /> : null}
      {rows ? (
        <>
          <p className="t-kicker c-mute prodHead">{PRODUCTION_COPY.together}</p>
          <ListGroup testId="prod-together">
            {group('together').map((r) => <PressRow key={r.key} row={r} onPress={() => open(r)} />)}
          </ListGroup>
          <p className="t-kicker c-mute prodHead">{PRODUCTION_COPY.auto}</p>
          <ListGroup testId="prod-auto">
            {group('auto').map((r) => <ListRow key={r.key} label={r.title} description={r.line} control={<Chip row={r} />} testId={`prod-row-${r.key}`} />)}
          </ListGroup>
        </>
      ) : null}
    </SettingsFrame>
  )
}
