/**
 * 각자의 하루(N01 기록하기 · N02 이번 달) - 위임 `m20-b` ③ ④ · 디자인 N-R20 2-3 · MASTER 17-7.
 *
 * - 사진 한 장 + 한 문장(60자) · 30초 안에 끝나는 화면(태그 · 컨디션 입력 0). 사진 고르기 · 읽기 · 위치 지우기는 피드와 같은 길(`pickFeedPhotos`).
 * - 시각 = EXIF 촬영 시각(없으면 남긴 시각) · 위치는 싣지 않는다(지금 앱은 GPS를 읽지 않는다). 지면은 시각만.
 * - 그날 데이트 기록이 있으면 "오늘은 함께한 하루에 담겨요" 안내만 - 막지 않는다(17-7 "조건을 걸지 않는다").
 * - N02 알림 칸(매일 한 번 · 기본 꺼짐 · R163-5): `notification_settings.setlog`(M8 · R163-3)에 **저장만** 한다. 발송은 2.0-C.
 *   시각 고르기는 없다(저장 칸이 켬/끔 하나 - 디자인의 `{시각}`은 2.0-C 발송 묶음).
 */
import { useCallback, useEffect, useState } from 'react'
import { useAuthStore } from '../../auth/stores'
import { useCoupleStore } from '../../stores/coupleStore'
import type { Nav } from '../../navigation'
import { useRouteParams } from '../../navigation'
import { PrimaryButton } from '../../ui'
import { pickFeedPhotos, readStagedBytes, releaseStaged, type StagedPhoto } from '../feed/feedPhotoStage'
import { skyClock } from '../sky/skyMath'
import { ListGroup, ListRow, SettingsFrame, SettingsSkeletonBlock, Toggle } from '../settings/parts'
import { kstMonthRange } from './ProductionScreen'
import { SETLOG_TEXT_MAX, hasDateOn, loadMonthSetlogs, looseDb, readSetlogNotify, saveSetlog, saveSetlogNotify, type SetlogItem } from './participationApi'
import { loadNames } from './participationNames'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

export const SETLOG_COPY = {
  title: '각자의 하루',
  recordHead: (md: string) => `각자의 하루 · ${md}`,
  recordTitle: (me: string) => `데이트가 없던 오늘,\n${me}님의 하루는요?`,
  noDate: '오늘은 함께한 하루 기록이 없어요',
  hasDate: '오늘은 함께한 하루에 담겨요',
  photo: '오늘 찍은 사진 한 장',
  sentence: '한 문장',
  together: (partner: string) => `${partner}님도 오늘의 하루를 남기면 잡지에 나란히 실려요.`,
  save: '남기기',
  monthHead: (m: number) => `각자의 하루 · ${m}월`,
  monthTitle: '이번 달에 남긴 하루',
  recordToday: '오늘 기록하기',
  saveFailed: '남기지 못했어요. 다시 시도해주세요.',
  loadFailed: '불러오지 못했어요. 다시 시도해주세요.',
  notifyHead: '알림',
  notifyLabel: '매일 한 번 알려 주기',
  notifyDesc: '데이트가 없던 날에만 · 처음에는 꺼져 있어요. 켜면 하루 한 번만 보내요.',
  notifyFailed: '알림 설정을 바꾸지 못했어요. 다시 시도해주세요.',
} as const

/** "10월 14일 화요일"(KST). */
export function kstDayLabel(now: Date): { day: string; label: string; md: (iso: string) => string } {
  const k = new Date(now.getTime() + 9 * 3_600_000)
  const day = k.toISOString().slice(0, 10)
  const md = (iso: string) => {
    const x = new Date(Date.parse(iso) + 9 * 3_600_000)
    return `${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일`
  }
  return { day, label: `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${WEEKDAYS[k.getUTCDay()]}요일`, md }
}

let idSeq = 0
function newEntryId(): string {
  idSeq += 1
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `00000000-0000-4000-8000-${String(Date.now() + idSeq).padStart(12, '0').slice(-12)}`
}

export function SetlogScreen({ nav }: { nav: Nav }) {
  const param = useRouteParams()
  const me = useAuthStore((s) => s.userId)
  const coupleId = useCoupleStore((s) => s.coupleId)
  const partnerId = useCoupleStore((s) => s.partnerId)
  const [view, setView] = useState<'record' | 'month'>(param('view') === 'month' ? 'month' : 'record')
  const [names, setNames] = useState<Record<string, string>>({})
  const [items, setItems] = useState<SetlogItem[] | null>(null)
  const [dateToday, setDateToday] = useState(false)
  const [photo, setPhoto] = useState<StagedPhoto | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notify, setNotify] = useState<boolean | null>(null)
  const [notifyBusy, setNotifyBusy] = useState(false)
  const now = new Date()
  const today = kstDayLabel(now)
  const range = kstMonthRange(now)
  const myName = (me && names[me]) || '나'
  const partner = (partnerId && names[partnerId]) || '상대'

  const reload = useCallback(async () => {
    const db = looseDb()
    if (!db || !coupleId) return
    const r = kstMonthRange(new Date())
    setItems(await loadMonthSetlogs(db, coupleId, r.startIso, r.endIso))
  }, [coupleId])

  useEffect(() => {
    const db = looseDb()
    if (!db || !coupleId || !me) return
    let off = false
    loadNames(db, [me, partnerId]).then((n) => { if (!off) setNames(n) }).catch(() => {})
    hasDateOn(db, coupleId, kstDayLabel(new Date()).day).then((v) => { if (!off) setDateToday(v) }).catch(() => {})
    reload().catch(() => { if (!off) setError(SETLOG_COPY.loadFailed) })
    readSetlogNotify(db, me).then((v) => { if (!off) setNotify(v) }).catch(() => { if (!off) setNotify(false) })
    return () => { off = true }
  }, [coupleId, me, partnerId, reload])

  useEffect(() => () => { if (photo) releaseStaged([photo]) }, [photo])

  const choose = async () => {
    try {
      const picked = (await pickFeedPhotos(false)).filter((p) => !p.failed)
      if (picked.length === 0) return
      if (photo) releaseStaged([photo])
      setPhoto(picked[0])
      releaseStaged(picked.slice(1))   // 한 장만 - 나머지는 바로 놓는다
    } catch {
      /* 고르기를 닫았으면 그대로 */
    }
  }

  const save = async () => {
    const db = looseDb()
    if (!db || !coupleId || !me || !photo || busy) return
    setBusy(true)
    setError(null)
    try {
      await saveSetlog(db, { coupleId, userId: me, photo, text }, { readBytes: (uri) => readStagedBytes(uri), newId: newEntryId, now: () => new Date() })
      releaseStaged([photo])
      setPhoto(null)
      setText('')
      await reload()
      setView('month')
    } catch {
      setError(SETLOG_COPY.saveFailed)
    } finally {
      setBusy(false)
    }
  }

  const toggleNotify = async (next: boolean) => {
    const db = looseDb()
    if (!db || !me || notifyBusy) return
    setNotifyBusy(true)
    setError(null)
    const before = notify
    setNotify(next)
    try {
      await saveSetlogNotify(db, me, next)
    } catch {
      setNotify(before)
      setError(SETLOG_COPY.notifyFailed)
    } finally {
      setNotifyBusy(false)
    }
  }

  if (view === 'month') {
    return (
      <SettingsFrame title={SETLOG_COPY.title} onBack={nav.back} testId="setlog-month"
        footer={<PrimaryButton label={SETLOG_COPY.recordToday} onClick={() => setView('record')} />}>
        <p className="t-kicker c-mute">{SETLOG_COPY.monthHead(range.month)}</p>
        <h2 className="t-title c-text">{SETLOG_COPY.monthTitle}</h2>
        {items === null ? <SettingsSkeletonBlock rows={3} /> : (
          <ListGroup testId="setlog-list">
            {items.map((x) => (
              <ListRow key={x.id} label={x.text} description={`${today.md(x.at)} · ${skyClock(x.at)} · ${names[x.authorId] ?? ''}`} />
            ))}
          </ListGroup>
        )}
        <p className="t-kicker c-mute">{SETLOG_COPY.notifyHead}</p>
        <ListGroup testId="setlog-notify">
          <ListRow label={SETLOG_COPY.notifyLabel} description={SETLOG_COPY.notifyDesc}
            control={<Toggle value={notify ?? false} onChange={(v) => void toggleNotify(v)} disabled={notify === null || notifyBusy} label={SETLOG_COPY.notifyLabel} testId="setlog-notify-toggle" />} />
        </ListGroup>
        {error ? <p className="t-sub c-sub" role="alert">{error}</p> : null}
      </SettingsFrame>
    )
  }

  const ready = photo !== null && text.trim() !== '' && Array.from(text).length <= SETLOG_TEXT_MAX
  return (
    <SettingsFrame title={SETLOG_COPY.title} onBack={nav.back} testId="setlog-record"
      footer={<PrimaryButton label={SETLOG_COPY.save} onClick={() => void save()} disabled={!ready || busy} />}>
      <p className="t-kicker c-mute">{SETLOG_COPY.recordHead(today.label)}</p>
      <h2 className="t-title c-text slTitle">{SETLOG_COPY.recordTitle(myName)}</h2>
      <span className="chip slChip" data-testid="setlog-date-chip">{dateToday ? SETLOG_COPY.hasDate : SETLOG_COPY.noDate}</span>
      <button type="button" className="slPhoto press" onClick={() => void choose()} data-testid="setlog-photo">
        {photo ? <img src={photo.uri} alt="" /> : <span className="t-sub c-sub">{SETLOG_COPY.photo}</span>}
      </button>
      <input className="memoInput slSentence" maxLength={SETLOG_TEXT_MAX} placeholder={SETLOG_COPY.sentence} value={text} onChange={(e) => setText(e.target.value)} data-testid="setlog-text" />
      <span className="t-caption c-mute ivCount">{`${Array.from(text).length} / ${SETLOG_TEXT_MAX}`}</span>
      <p className="t-caption c-mute">{SETLOG_COPY.together(partner)}</p>
      {error ? <p className="t-sub c-sub" role="alert">{error}</p> : null}
    </SettingsFrame>
  )
}
