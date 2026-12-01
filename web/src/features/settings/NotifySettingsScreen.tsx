/**
 * H10 알림 설정 - 설정 > 알림(보드 `N-S-H2-Settings` H10). 78- · R42-5(보낼 알림이 있는 토글만).
 *
 * 줄: 채팅(메시지 알림) · 변경 안내(사귄 날짜 · 커플 닉네임). 값 = 서버 `notification_settings`(본인만, 행이 없으면 둘 다 켬 - 78-m1).
 * 누르면 바로 바뀐 모습, 저장 실패면 되돌리고 안내(H11 마케팅 토글과 같은 방식). 읽는 동안은 토글이 눌리지 않는다.
 * 폰 권한이 꺼져 있으면 위에 안내 + [폰 설정에서 켜기]: 권한 창을 다시 띄워 보고(Android가 다시 물을 수 있을 때), 그래도 꺼져 있으면 폰 설정 경로를 글로 안내한다.
 *   (앱의 알림 설정 화면으로 바로 여는 것은 네이티브 코드가 필요해 이번 허가 밖 - 보고에 적음.)
 * 보드에서 뺀 줄: 발행 · 기념일 - 보낼 알림이 아직 없다(매거진 발행 알림은 다음).
 * 2.0-C(위임 m20-c ⑥ · R163-5 · R165-7): 매거진 칸 3 - 인터뷰 질문 도착 · 함께 열림(기본 켬) · 각자의 하루 매일(기본 꺼짐) + 시각(기본 밤 9시 · 30분 단위).
   값은 `push/notify20c.ts`(H10 칸과 따로 읽고 씀 - 한쪽이 실패해도 다른 쪽은 그대로). 재촉 종류 0.
 */
import { useEffect, useState } from 'react'
import { useAuthStore } from '../../auth/stores'
import type { Nav } from '../../navigation'
import { getPushPort, type PushPermission } from '../../push/pushPort'
import { DEFAULT_NOTIFY, readNotifySettings, saveNotifySettings, usePushStore, type NotifySettings } from '../../push/pushCore'
import { enablePushHere } from '../../push/usePushSetup'
import { DEFAULT_NOTIFY_20C, SETLOG_TIMES, readNotify20c, saveNotify20c, timeLabel, type Notify20c } from '../../push/notify20c'
import { ListGroup, ListRow, SettingsFrame, Toggle } from './parts'

export const NOTIFY_COPY = {
  title: '알림',
  messages: '채팅',
  messagesDesc: '상대가 메시지를 보내면',
  changes: '변경 안내',
  changesDesc: '사귄 날짜 · 커플 닉네임',
  magazineHead: '매거진',
  interviewQuestion: '우리 사이 질문 도착',
  interviewQuestionDesc: '월요일 오전 10시 · 이번 주 질문이 오면',
  interviewRevealed: '우리 사이 함께 열림',
  interviewRevealedDesc: '두 사람의 답이 함께 열리면',
  setlog: '각자의 하루 매일',
  setlogDesc: '데이트가 없던 날 · 아직 남기지 않은 날에만 하루 한 번',
  setlogTime: '알림 시각',
  osOff: '폰에서 온도록 알림이 꺼져 있어요',
  osOn: '폰 설정에서 켜기',
  osPath: '폰 설정 > 애플리케이션 > 온도록 > 알림에서 켜 주세요',
  saveFailed: '저장하지 못했어요. 다시 시도해주세요.',
  loadFailed: '불러오지 못했어요. 다시 시도해주세요.',
} as const

export function NotifySettingsScreen({ nav }: { nav: Nav }) {
  const userId = useAuthStore((s) => s.userId)
  /** null = 읽는 중. */
  const [value, setValue] = useState<NotifySettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [permission, setPermission] = useState<PushPermission | null>(null)
  const [showPath, setShowPath] = useState(false)
  const [mag, setMag] = useState<Notify20c | null>(null)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    readNotifySettings(userId)
      .then((v) => { if (!cancelled) setValue(v) })
      .catch(() => { if (!cancelled) { setValue(DEFAULT_NOTIFY); setError(NOTIFY_COPY.loadFailed) } })
    readNotify20c(userId)
      .then((v) => { if (!cancelled) setMag(v) })
      .catch(() => { if (!cancelled) setMag(DEFAULT_NOTIFY_20C) })
    getPushPort().checkPermission().then((p) => { if (!cancelled) setPermission(p) }).catch(() => {})
    return () => { cancelled = true }
  }, [userId])

  const toggle = async (key: keyof NotifySettings, next: boolean) => {
    if (!userId || !value || busy) return
    const previous = value
    const updated = { ...value, [key]: next }
    setValue(updated)
    setBusy(true)
    setError(null)
    try {
      await saveNotifySettings(userId, updated)
    } catch {
      setValue(previous)
      setError(NOTIFY_COPY.saveFailed)
    } finally {
      setBusy(false)
    }
  }

  const toggleMag = async (next: Notify20c) => {
    if (!userId || !mag || busy) return
    const previous = mag
    setMag(next)
    setBusy(true)
    setError(null)
    try {
      await saveNotify20c(userId, next)
    } catch {
      setMag(previous)
      setError(NOTIFY_COPY.saveFailed)
    } finally {
      setBusy(false)
    }
  }

  const turnOnOs = async () => {
    try {
      const p = await getPushPort().requestPermission()
      setPermission(p)
      usePushStore.getState().setPermission(p)
      if (p === 'granted') {
        setShowPath(false)
        await enablePushHere()
      } else {
        setShowPath(true)
      }
    } catch {
      setShowPath(true)
    }
  }

  const osOff = permission === 'denied' || permission === 'prompt'
  return (
    <SettingsFrame title={NOTIFY_COPY.title} onBack={nav.back} testId="settings-notify">
      {osOff ? (
        <ListGroup testId="notify-os-off">
          <ListRow label={NOTIFY_COPY.osOff} description={showPath ? NOTIFY_COPY.osPath : undefined} />
          <ListRow label={NOTIFY_COPY.osOn} onPress={() => void turnOnOs()} testId="notify-os-on" />
        </ListGroup>
      ) : null}
      <ListGroup>
        <ListRow
          label={NOTIFY_COPY.messages}
          description={NOTIFY_COPY.messagesDesc}
          control={<Toggle value={value?.messages ?? true} onChange={(v) => void toggle('messages', v)} disabled={value === null || busy} label={NOTIFY_COPY.messages} testId="notify-messages" />}
        />
        <ListRow
          label={NOTIFY_COPY.changes}
          description={NOTIFY_COPY.changesDesc}
          control={<Toggle value={value?.changes ?? true} onChange={(v) => void toggle('changes', v)} disabled={value === null || busy} label={NOTIFY_COPY.changes} testId="notify-changes" />}
        />
      </ListGroup>
      <p className="t-kicker c-mute">{NOTIFY_COPY.magazineHead}</p>
      <ListGroup testId="notify-magazine">
        <ListRow label={NOTIFY_COPY.interviewQuestion} description={NOTIFY_COPY.interviewQuestionDesc}
          control={<Toggle value={mag?.interviewQuestion ?? true} onChange={(v) => mag && void toggleMag({ ...mag, interviewQuestion: v })} disabled={mag === null || busy} label={NOTIFY_COPY.interviewQuestion} testId="notify-interview-question" />} />
        <ListRow label={NOTIFY_COPY.interviewRevealed} description={NOTIFY_COPY.interviewRevealedDesc}
          control={<Toggle value={mag?.interviewRevealed ?? true} onChange={(v) => mag && void toggleMag({ ...mag, interviewRevealed: v })} disabled={mag === null || busy} label={NOTIFY_COPY.interviewRevealed} testId="notify-interview-revealed" />} />
        <ListRow label={NOTIFY_COPY.setlog} description={NOTIFY_COPY.setlogDesc}
          control={<Toggle value={mag?.setlog ?? false} onChange={(v) => mag && void toggleMag({ ...mag, setlog: v })} disabled={mag === null || busy} label={NOTIFY_COPY.setlog} testId="notify-setlog" />} />
        {mag?.setlog ? (
          <ListRow label={NOTIFY_COPY.setlogTime} control={
            <select className="setSelect" aria-label={NOTIFY_COPY.setlogTime} value={mag.setlogTime} disabled={busy}
              onChange={(e) => void toggleMag({ ...mag, setlogTime: e.target.value })} data-testid="notify-setlog-time">
              {SETLOG_TIMES.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
            </select>} />
        ) : null}
      </ListGroup>
      {error ? <p className="t-sub c-sub" role="alert" data-testid="notify-error">{error}</p> : null}
    </SettingsFrame>
  )
}
