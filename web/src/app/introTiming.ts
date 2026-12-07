/**
 * 2.0-Z(R178-3): 온보딩 인트로(A01 스플래시 -> A02 시작) 연출 시간(ms) - 값은 그대로 옮겨 내보내기만 한다(연출 동작 변화 0).
 * 쓰는 곳: `screens.tsx` `IntroScreen` 타이머 · `App.tsx` `skyFor('intro')` 하늘 이동. 스모크(`smoke/screens.smoke.ts`)가 첫 화면 기다림을 여기서 계산한다.
 * 시간은 인트로 화면이 그려진 때부터(하늘 그림 · 글꼴 준비 = `App.tsx` `ready` 뒤).
 */
export const INTRO_MS = {
  /** 가장 밝은 점이 켜짐. */
  dotOn: 1900,
  /** 점이 글자표 둘레를 한 바퀴 돌기 시작. */
  orbit: 2500,
  /** A02 시작 화면으로 바뀜 - 문구 · [시작하기] · [이미 계정이 있어요]가 이때 그려진다. */
  start: 5300,
  /** 하늘이 지평선 시점에서 위로 천천히 올라가는 시간(`SkyState.moveMs`). 버튼을 기다리지 않는다. */
  skyMove: 6200,
} as const
