import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MemoryRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { SkyLayer, viewOffsetPt, type SkyState } from './ui'
import { INTRO_MS } from './app/introTiming'
import { PANO_SRC } from './features/sky/tourMath'
import { useAppNav, type Nav } from './navigation'
import { handleHardwareBack } from './platform/backStack'
import { callbackInbox, hasExchanged, isCallbackUrl, parseCallback } from './auth/callback'
import { useBootSession } from './auth/useBootSession'
import { IS_TRIAL_BUILD } from './config/env'
import { useListenerCount, useTrialDiag } from './platform/trialDiag'
import { AccountProblemHost, RenderGuard } from './components/AccountProblem'
import { useAuthStore, useNoticeStore } from './auth/stores'
import { saveLastTab } from './cache/deviceCache'
import { useAccountProblemStore } from './stores/accountProblemStore'
import { defaultBridge, type NativeBridge } from './platform/bridge'
import { ALL_ROUTES, isTabRoute, routeOfPathname, type ScreenName } from './app/routes'
import { ROUTE_ELEMENTS } from './app/routeTable'
import { setInviteEntry, setPendingInviteStep } from './app/inviteEntry'
import { SheetHost } from './app/sheets'
import { useAccountData } from './app/useAccountData'
import { usePhotoQueueResume } from './photoQueue/usePhotoQueueResume'
import { useChatQueueResume } from './features/chat/useChatQueueResume'
import { useFileQueueResume } from './features/feed/fileDelete'
import { ViewerHost } from './features/magazine/ViewerHost'
import { useKeyboardOpen } from './platform/useKeyboardOpen'
import { useStartDateRecheck } from './couple/useStartDateRecheck'
import { useDissolutionNotice } from './features/settings/useDissolutionNotice'
import { useNicknameNotice } from './couple/useNicknameNotice'
import { usePushSetup } from './push/usePushSetup'
import { PushBand } from './push/PushBand'
import { ConnectionBanner } from './components/ConnectionBanner'
import { ToastHost } from './components/ToastHost'
import { useSheetStore } from './stores/sheetStore'
import { TabBar } from './tabs/TabBar'
import { Skeleton } from './components/Skeleton'
import { setErrorScreen } from './errorLog/errorLog'

/** 화면별 하늘(앱 SkyBackground의 view/veil 값). 하늘은 화면을 넘어 하나로 이어진다. */
function skyFor(screen: ScreenName | null, introPhase: 'splash' | 'start', panned: boolean, prev: SkyState): SkyState {
  switch (screen) {
    case 'intro':
      // A01 → A02: 지평선(main)에서 고개를 들어 밤하늘 쪽으로 천천히 올려다본다.
      return { visible: true, offset: panned ? viewOffsetPt.pullStart : viewOffsetPt.main, veil: introPhase === 'start' ? 0.42 : 0.3, bottomVeil: introPhase === 'start', moveMs: INTRO_MS.skyMove }
    case 'brief':
      return { visible: true, offset: viewOffsetPt.sky, veil: 0.7, bottomVeil: false, moveMs: 1800 }
    case 'share-card':
      // A09: 유성 하늘이 그대로 보이는 전체 화면 카드(보드 A09). 장막은 글자가 읽힐 만큼만.
      return { visible: true, offset: viewOffsetPt.sky, veil: 0.12, bottomVeil: false, moveMs: 1200, meteors: true }
    case 'auth':
    case 'callback':
      return { visible: true, offset: viewOffsetPt.sky, veil: 0, bottomVeil: true, moveMs: 1600 }
    case 'main':
      // 메인 탭: 지평선 시점(main), 장막 .42 + 하단 장막(보드 B01~B06 · R22-1). 끌어내리기 · 하늘(C) · 유성은 이번 범위에 없다.
      return { visible: true, offset: viewOffsetPt.main, veil: 0.42, bottomVeil: true, moveMs: 1200, meteors: false }
    default:
      return { ...prev, visible: false, meteors: false }
  }
}

/**
 * 한 번 보이고 사라지는 알림(기존 계정 안내 등). 약 3초 뒤 닫히고, 눌러도 닫히고, 알림이 도착한 화면에서 다른 화면(탭 이동 포함)으로 옮기면 바로 닫힌다(D10 · R74-5).
 * 도착 화면 = 콜백 화면을 벗어난 첫 화면 - 알림은 로그인 직후 켜지고 곧 계정 화면으로 이동하므로, 그 이동은 "옮김"으로 세지 않는다.
 */
export const NOTICE_MS = 3000
export function NoticeBanner() {
  const message = useNoticeStore((s) => s.message)
  const { pathname } = useLocation()
  const landedAt = useRef<string | null>(null)
  useEffect(() => {
    if (!message) { landedAt.current = null; return }
    if (routeOfPathname(pathname) === 'callback') return
    if (landedAt.current === null) landedAt.current = pathname
    else if (landedAt.current !== pathname) useNoticeStore.getState().clear()
  }, [message, pathname])
  useEffect(() => {
    if (!message) return
    const t = window.setTimeout(() => useNoticeStore.getState().clear(), NOTICE_MS)
    return () => window.clearTimeout(t)
  }, [message])
  if (!message) return null
  return (
    <div className="notice" role="status" onClick={() => useNoticeStore.getState().clear()}>{message}</div>
  )
}

function Shell({ bridge }: { bridge: NativeBridge }) {
  const location = useLocation()
  const { nav, canGoBack } = useAppNav()
  const screen = routeOfPathname(location.pathname)
  const onTab = isTabRoute(screen)
  const bootDone = useBootSession(nav)
  useAccountData(screen)
  // 사진 영속 큐(채팅 사진 · 스토리): 앱을 켜면(로그인 + 커플 확인) 남은 사진을 이어서 보내고, 앱이 다시 보이면 바로 이어 보낸다.
  usePhotoQueueResume()
  // 글 큐도 같은 방식(앱 시작 · 복귀에 이어 보냄)이고, 글 · 사진 큐의 대기 유무를 I02 띠에 알린다(채팅 화면에서 띠가 자리를 내준다).
  useChatQueueResume()
  // 76-g P1: 지운 사진 파일 중 지우지 못한 것(오프라인 등)을 앱 시작 · 복귀 · 다시 연결 때 다시 지운다.
  useFileQueueResume()
  // 채팅에서 키보드가 열리면 탭 바를 비킨다(입력줄이 키보드 바로 위에 붙게).
  const keyboardOpen = useKeyboardOpen()
  // 상대가 고친 사귄 날짜는 다음에 앱을 열거나(시작 · 복귀) 메인으로 돌아올 때 확인 화면(A20)으로 한 번 보인다(76-r F1).
  useStartDateRecheck(nav, onTab, screen === 'main')
  // R101-5: 상대가 바꾼 커플 닉네임도 같은 때 앱 안에 한 번(78-).
  useNicknameNotice(nav, onTab, screen === 'main')
  // 78- 푸시: 권한 · 토큰 등록 · 앞에 있을 때 띠(I07) · 누른 알림의 갈 곳.
  usePushSetup(nav, screen, bootDone)
  // 상대가 해제(또는 탈퇴)를 요청했으면 내가 앱에 들어올 때 처음 한 번 커플 화면(H14 유예 화면)을 보인다(앱 안 표시뿐, 푸시 없음).
  useDissolutionNotice(nav, onTab)
  // I01 커플 게이트의 두 버튼(+ 이후 커플 전용 기능)이 초대 · 코드 입력 화면으로 가는 입구. 이미 그 화면이면 다시 쌓지 않는다.
  const inviteScreenRef = useRef(screen)
  inviteScreenRef.current = screen
  useEffect(() => {
    setInviteEntry((step) => {
      if (inviteScreenRef.current === 'couple-invite') return
      setPendingInviteStep(step)
      nav.push('couple-invite', { urgent: true })
    })
    return () => setInviteEntry(null)
  }, [nav])
  // 76-0-2: 마지막으로 있던 탭을 기기에 남긴다(카메라 복귀로 웹뷰가 다시 시작돼도 그 탭으로 - `useBootSession`). 앱이 가려질 때(카메라로 나감)도 시각을 새로 한다.
  const sessionUserId = useAuthStore((s) => s.userId)
  useEffect(() => {
    if (!sessionUserId || !isTabRoute(screen)) return
    saveLastTab(sessionUserId, screen)
    const onHide = () => { if (document.visibilityState === 'hidden') saveLastTab(sessionUserId, screen) }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [sessionUserId, screen])
  // 경로가 바뀌면(탭을 떠남 포함) 열려 있던 시트도 닫는다 - 다른 화면으로 따라오지 않는다(B4).
  useEffect(() => { useSheetStore.getState().closeAll() }, [location.pathname])
  const [introPhase, setIntroPhase] = useState<'splash' | 'start'>('splash')
  const [panned, setPanned] = useState(false)
  const skyRef = useRef<SkyState>({ visible: true, offset: viewOffsetPt.main, veil: 0.3, bottomVeil: false, moveMs: 0 })
  const sky = skyFor(screen, introPhase, panned, skyRef.current)
  skyRef.current = sky

  // 하늘 이미지·글꼴이 다 준비된 뒤에 인트로를 시작한다(모바일 첫 접속에서 이미지가 늦게 떠 산을 못 보는 문제).
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let done = false
    const go = () => { if (!done) { done = true; setReady(true) } }
    const img = new Image()
    const imgP = new Promise<void>((r) => { img.onload = () => r(); img.onerror = () => r() })
    img.src = PANO_SRC   // 2.0-Z(R178-6): 공용 하늘 · C01 · 둘러보기가 같이 쓰는 360° 원본 한 파일(index.html 미리 읽기와 같은 주소)
    const imgDecoded = imgP.then(() => (img.decode ? img.decode().catch(() => {}) : undefined))
    Promise.all([imgDecoded, document.fonts?.ready ?? Promise.resolve()]).then(go)
    const fallback = setTimeout(go, 6000)
    return () => clearTimeout(fallback)
  }, [])
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => setPanned(true), 250)
    return () => clearTimeout(t)
  }, [ready])

  // 첫 화면(바탕색 = 스플래시와 같은 색)이 그려진 다음 스플래시를 걷는다. 못 걷는 경우를 대비해 3초 뒤에도 한 번 더.
  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => bridge.hideSplash()))
    const fallback = window.setTimeout(() => bridge.hideSplash(), 3000)
    return () => { cancelAnimationFrame(raf); window.clearTimeout(fallback) }
  }, [bridge])

  // 하드웨어 뒤로 가기 = 앱 안 뒤로 가기. 첫 화면에서만 앱 종료.
  // 안내 화면(AccountProblemHost)이 덮고 있으면 그 뒤 화면으로 가지 않고 앱을 닫는다(덮개는 다시 시도 · 로그아웃으로만 벗는다).
  useEffect(() => bridge.onBackButton(() => {
    if (useAccountProblemStore.getState().problem) { bridge.exitApp(); return }
    handleHardwareBack({ canGoBack, goBack: nav.back, exitApp: bridge.exitApp })
  }), [bridge, canGoBack, nav])

  // 앱 링크(ondolog://auth/callback)로 돌아오면: 코드는 메모리 한 칸에만 넣고, 브라우저를 닫고, 콜백 화면으로 간다.
  // 이미 콜백 화면이면(다시 시도) 그 자리를 바꾼다. 코드 · 주소는 라우터 경로 · 화면 · 로그에 남지 않는다.
  // 74-h2 ①-b: 리스너는 **앱 생애에 한 번만** 등록한다(deps는 `bridge`뿐). `nav`는 화면을 옮길 때마다 새 함수가 되므로(react-router `useNavigate`가 경로가 바뀌면 새로 만들어진다)
  // ref로 읽는다 - 안 그러면 화면을 옮길 때마다 해제 -> 재등록이 일어나고, 해제가 비동기라 잠깐 두 리스너가 같이 살아 같은 링크를 두 번 받을 수 있다.
  const screenRef = useRef(screen)
  screenRef.current = screen
  const navRef = useRef(nav)
  navRef.current = nav
  useEffect(() => {
    if (IS_TRIAL_BUILD) useListenerCount.getState().inc()
    const off = bridge.onAppUrlOpen((url) => {
      if (!isCallbackUrl(url)) return
      const params = parseCallback(url)
      const seq = IS_TRIAL_BUILD ? useTrialDiag.getState().bumpLink() : 0
      bridge.closeBrowser()
      // 같은 코드의 앱 링크가 두 번 들어와도 한 번만 처리한다.
      if (params.code && hasExchanged(params.code)) return
      if (!callbackInbox.accept(params)) return
      if (IS_TRIAL_BUILD && seq > 0 && (!params.code || params.failed)) useTrialDiag.getState().record('link', params.failed ? 'error_param' : 'no_code')
      if (screenRef.current === 'callback') navRef.current.replace('callback')
      else navRef.current.push('callback', { urgent: true })
    })
    return () => { if (IS_TRIAL_BUILD) useListenerCount.getState().dec(); off() }
  }, [bridge])

  // 80-: 오류 기록의 화면 이름 = 지금 라우트 이름(메시지 · 내용 0). effect가 아니라 그리기 중에 바꾼다 - 새 화면이 그리다 깨지면(render_crash)
  // effect는 아직 돌지 않아 이전 화면 이름이 남는다(스모크 "오류 경계"가 잡은 것). 모듈 값 하나를 같은 값으로 덮는 일이라 여러 번 그려져도 같다.
  setErrorScreen(screen)

  // 폰 프레임 크기(PC) / 전체 화면(모바일)
  const [mobile, setMobile] = useState(false)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const fit = () => {
      const w = window.innerWidth, h = window.innerHeight
      const m = w <= 560 || (w < h && w <= 820 && 'ontouchstart' in window)
      setMobile(m)
      setScale(m ? 1 : Math.min(1, (h - 40) / 844, (w - 32) / 390))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  // A-10 D10 · W2: 아래 주 버튼을 덮지 않게 - 메인 탭 · 탭 밖 화면(푸터 버튼) · 시트가 열려 있을 때(저장 버튼)는 위쪽. 그 밖의 탭은 보드 I06대로 탭 바 위.
  const sheetOpen = useSheetStore((s) => s.current !== null)
  const toastAtTop = !onTab || screen === 'main' || sheetOpen

  const onPhase = useCallback((p: 'splash' | 'start') => setIntroPhase(p), [])

  return (
    <div className={`stage ${mobile ? 'mobile' : ''}`}>
      <div className="phone" style={{ transform: mobile ? undefined : `scale(${scale})` }}>
        <div style={{ position: 'absolute', inset: 0, opacity: ready ? 1 : 0, transition: 'opacity 600ms ease' }}>
          <SkyLayer sky={sky} />
        </div>
        <div key={location.key} style={{ position: 'absolute', inset: 0 }} data-screen={screen ?? 'unknown'}>
          <RenderGuard nav={nav}><ScreenRoutes nav={nav} bridge={bridge} ready={ready && bootDone} onPhase={onPhase} /></RenderGuard>
        </div>
        {onTab && !(screen === 'chat' && keyboardOpen) ? <TabBar active={screen} onSelect={(tab) => { if (tab !== screen) nav.replace(tab) }} /> : null}
        <SheetHost />
        <ViewerHost bridge={bridge} />
        <ConnectionBanner inChat={screen === 'chat'} />
        <ToastHost aboveTabBar={onTab} top={toastAtTop} />
        <NoticeBanner />
        <PushBand nav={nav} screen={screen} />
        <AccountProblemHost nav={nav} />
        <div className="grain" />
      </div>
    </div>
  )
}

function ScreenRoutes({ nav, bridge, ready, onPhase }: {
  nav: Nav; bridge: NativeBridge; ready: boolean; onPhase: (p: 'splash' | 'start') => void
}) {
  // 라우터는 `app/routeTable.tsx` 표로만 만든다(경로 = 화면 이름 = 뒤로 가기 규칙표의 키).
  // D2-b: 처음 열 때 읽는 화면(표의 `lazyNamed`)은 읽는 동안 I03 뼈대. 읽기가 실패하면 바깥 `RenderGuard`(공통 오류 화면)가 받는다.
  return (
    <Suspense fallback={<RouteLoading />}>
      <Routes>
        {ALL_ROUTES.map((name: ScreenName) => (
          <Route key={name} path={`/${name}`} element={ROUTE_ELEMENTS[name]({ nav, bridge, ready, onPhase })} />
        ))}
        <Route path="*" element={<Navigate to="/intro" replace />} />
      </Routes>
    </Suspense>
  )
}

/** 화면 조각을 읽는 동안(D2-b) - 공통 불러오는 중(I03 뼈대) 그대로. 결과 상세 화면이 읽는 동안 보이는 꼴과 같다(`screens.tsx` `detail-loading`). */
function RouteLoading() {
  return (
    <div className="screen solid" data-testid="route-loading">
      <div className="content" style={{ paddingTop: 'calc(var(--top) + 48px)', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Skeleton width="40%" height={14} />
        <Skeleton width="70%" height={36} radius={12} />
        <Skeleton height={160} radius={24} />
      </div>
    </div>
  )
}

export default function App({ bridge = defaultBridge(), initialPath = '/intro' }: { bridge?: NativeBridge; initialPath?: string }) {
  return (
    <MemoryRouter initialEntries={[initialPath]}>
      <Shell bridge={bridge} />
    </MemoryRouter>
  )
}
