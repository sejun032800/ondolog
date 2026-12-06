/**
 * 라우터가 그리는 화면 표. 키 = 화면 이름(`routes.ts`) - 모든 경로가 키이므로 여기에 없는 경로는 라우터에도 없다.
 * `App.tsx`는 이 표로만 `<Route>`를 만든다. 뒤로 가기 규칙표(`backRules.ts`)와 키가 같아야 하고, `backRules.vitest.ts`가 둘을 맞춰 본다.
 *
 * 새 화면을 더할 때: `routes.ts`에 이름 -> 여기에 그리는 법 -> `backRules.ts`에 규칙 -> HANDOFF 화면 대응표.
 * 탭 화면은 `tabs/`, 스택 화면은 `features/<영역>/`에 파일을 둔다.
 */
import { lazy, useState, type ComponentType, type LazyExoticComponent, type ReactElement } from 'react'
import {
  AuthScreen, BasicInfoScreen, CallbackScreen, ConsentScreen, IntroScreen, LoveQuizScreen, MbtiScreen,
  ResultBriefScreen, ResultDetailScreen, ShareCardScreen, UnderageScreen,
} from '../screens'
import { consumeInviteStep } from './inviteEntry'
import { InviteScreen } from '../features/couple/InviteScreen'
import { StartDateScreen } from '../features/couple/StartDateScreen'
import { NicknameNoticeScreen } from '../features/couple/NicknameNoticeScreen'
import { PushPermissionScreen } from '../push/PushPermissionScreen'
import { DateDetailScreen } from '../features/feed/DateDetailScreen'
import { StopEditScreen } from '../features/feed/StopEditScreen'
import type { Nav } from '../navigation'
import type { NativeBridge } from '../platform/bridge'
import { ChatTab } from '../tabs/ChatTab'
import { FeedTab } from '../tabs/FeedTab'
import { MagazineTab } from '../tabs/MagazineTab'
import { MainTab } from '../tabs/MainTab'
import { SettingsTab } from '../tabs/SettingsTab'
import type { ScreenName } from './routes'

/**
 * D2-b(R176-2): 첫 화면(인트로 · 탭)에 필요 없는 큰 화면 묶음 3개는 처음 열 때 읽는다(`React.lazy`). 나뉜 조각도 앱 안 파일이다(네트워크 0 · 오프라인 그대로).
 *  - 하늘(C03 ~ C10 · `SkyScreen` + 둘러보기 · 유성) - 화면 하나로 가장 큼
 *  - 매거진 만들기 화면 3(제작 현황 + 게스트 · 인터뷰 · 셋로그)
 *  - 설정 하위 화면 11(H03 ~ H19 · 알림 설정) - 설정 탭(H01)은 그대로 처음부터
 * 읽는 동안은 `App.tsx`의 `Suspense`가 I03 뼈대를 보이고, 읽기가 실패하면 그 바깥 `RenderGuard`(공통 오류 화면)가 받는다.
 * 같은 묶음의 화면은 한 `import()`를 함께 쓴다(하나를 열면 묶음 전체가 한 번에 읽힌다).
 */
// 화면마다 props가 달라 묶음 모듈의 값 형(M[K])을 그대로 넘긴다 - 표의 JSX가 props 형 검사를 그대로 받는다.
function lazyNamed<M extends Record<K, ComponentType<any>>, K extends keyof M>(load: () => Promise<M>, name: K): LazyExoticComponent<M[K]> {
  return lazy(() => load().then((m) => ({ default: m[name] })))
}
const loadSky = () => import('../features/sky/SkyScreen')
const loadMagazineMake = () => import('./lazyMagazineMake')
const loadSettingsSub = () => import('./lazySettingsSub')
/** 시험 보조(`testSupport.preloadLazyScreens`)가 가짜 시계 시험 전에 조각을 미리 읽는 데 쓴다 - 앱은 부르지 않는다. */
export const LAZY_SCREEN_LOADERS: ReadonlyArray<() => Promise<unknown>> = [loadSky, loadMagazineMake, loadSettingsSub]
const SkyScreen = lazyNamed(loadSky, 'SkyScreen')
const ProductionScreen = lazyNamed(loadMagazineMake, 'ProductionScreen')
const InterviewScreen = lazyNamed(loadMagazineMake, 'InterviewScreen')
const SetlogScreen = lazyNamed(loadMagazineMake, 'SetlogScreen')
const AboutScreen = lazyNamed(loadSettingsSub, 'AboutScreen')
const CoupleScreen = lazyNamed(loadSettingsSub, 'CoupleScreen')
const NotifySettingsScreen = lazyNamed(loadSettingsSub, 'NotifySettingsScreen')
const PersonalityScreen = lazyNamed(loadSettingsSub, 'PersonalityScreen')
const PrivacyScreen = lazyNamed(loadSettingsSub, 'PrivacyScreen')
const ProfileScreen = lazyNamed(loadSettingsSub, 'ProfileScreen')
const RetestScreen = lazyNamed(loadSettingsSub, 'RetestScreen')
const SettingsResultScreen = lazyNamed(loadSettingsSub, 'SettingsResultScreen')
const UnlinkScreen = lazyNamed(loadSettingsSub, 'UnlinkScreen')
const WithdrawCancelScreen = lazyNamed(loadSettingsSub, 'WithdrawCancelScreen')
const WithdrawScreen = lazyNamed(loadSettingsSub, 'WithdrawScreen')

export interface RouteCtx {
  nav: Nav
  bridge: NativeBridge
  /** 하늘 이미지 · 글꼴 · 로그인 확인이 끝났는가(첫 화면 시작 조건). */
  ready: boolean
  onPhase: (p: 'splash' | 'start') => void
}

/** I01에서 연 초대 화면. 어느 단계로 열지는 화면이 **그려질 때 한 번** 읽는다(표의 함수는 매 렌더 불리므로 여기서 읽지 않는다). */
function CoupleInviteRoute({ nav, bridge }: { nav: Nav; bridge: NativeBridge }) {
  const [step] = useState(consumeInviteStep)
  return <InviteScreen nav={nav} bridge={bridge} mode="gate" initialStep={step} />
}

export const ROUTE_ELEMENTS: Record<ScreenName, (c: RouteCtx) => ReactElement | null> = {
  intro: (c) => (c.ready ? <IntroScreen nav={c.nav} onPhase={c.onPhase} /> : null),
  basic: (c) => <BasicInfoScreen nav={c.nav} />,
  mbti: (c) => <MbtiScreen nav={c.nav} />,
  quiz: (c) => <LoveQuizScreen nav={c.nav} />,
  brief: (c) => <ResultBriefScreen nav={c.nav} bridge={c.bridge} />,
  'share-card': (c) => <ShareCardScreen nav={c.nav} bridge={c.bridge} />,
  consent: (c) => <ConsentScreen nav={c.nav} />,
  underage: (c) => <UnderageScreen nav={c.nav} />,
  auth: (c) => <AuthScreen nav={c.nav} bridge={c.bridge} />,
  callback: (c) => <CallbackScreen nav={c.nav} bridge={c.bridge} />,
  detail: (c) => <ResultDetailScreen nav={c.nav} />,
  invite: (c) => <InviteScreen nav={c.nav} bridge={c.bridge} />,
  'start-date': (c) => <StartDateScreen nav={c.nav} />,
  'couple-invite': (c) => <CoupleInviteRoute nav={c.nav} bridge={c.bridge} />,
  'start-date-recheck': (c) => <StartDateScreen nav={c.nav} mode="recheck" />,
  'date-detail': (c) => <DateDetailScreen nav={c.nav} />,
  'stop-edit': (c) => <StopEditScreen nav={c.nav} />,
  'settings-profile': (c) => <ProfileScreen nav={c.nav} />,
  'settings-couple': (c) => <CoupleScreen nav={c.nav} />,
  'settings-unlink': (c) => <UnlinkScreen nav={c.nav} />,
  'settings-personality': (c) => <PersonalityScreen nav={c.nav} />,
  'settings-result': (c) => <SettingsResultScreen nav={c.nav} />,
  retest: (c) => <RetestScreen nav={c.nav} />,
  'settings-privacy': (c) => <PrivacyScreen nav={c.nav} />,
  'settings-about': (c) => <AboutScreen nav={c.nav} bridge={c.bridge} />,
  'settings-withdraw': (c) => <WithdrawScreen nav={c.nav} />,
  'withdraw-cancel': (c) => <WithdrawCancelScreen nav={c.nav} />,
  sky: (c) => <SkyScreen nav={c.nav} />,
  'push-permission': (c) => <PushPermissionScreen nav={c.nav} />,
  'settings-notify': (c) => <NotifySettingsScreen nav={c.nav} />,
  'nickname-recheck': (c) => <NicknameNoticeScreen nav={c.nav} />,
  'magazine-production': (c) => <ProductionScreen nav={c.nav} />,
  interview: (c) => <InterviewScreen nav={c.nav} />,
  setlog: (c) => <SetlogScreen nav={c.nav} />,
  main: (c) => <MainTab nav={c.nav} />,
  chat: (c) => <ChatTab bridge={c.bridge} />,
  feed: (c) => <FeedTab nav={c.nav} />,
  magazine: (c) => <MagazineTab nav={c.nav} />,
  settings: (c) => <SettingsTab nav={c.nav} />,
}
