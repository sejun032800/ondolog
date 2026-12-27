/**
 * 사진을 보내기 직전의 확인(I2 다 ②) - 사진이나 사진 설명이 든 요청마다 부른다.
 *
 * 참은 저장소가 정확히 `true`를 돌려줄 때뿐이다. 함수가 없거나 · 오류이거나 · 늦거나 · 다른 값이면 거짓이다.
 * 설정값과 환경 변수는 읽지 않는다. 동의 표(`2.0-PA`)가 아직 없어 실제 저장소에는 이 함수가 없고, 그래서 실제 커플의 사진은 늘 0장이다.
 */
import type { OpsStore } from './opsStore.ts'

export const CONSENT_TIMEOUT_MS = 5_000

export async function photoConsent(store: Pick<OpsStore, 'photoConsent'>, coupleId: string, timeoutMs: number = CONSENT_TIMEOUT_MS): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    if (typeof store.photoConsent !== 'function') return false
    const late = new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), timeoutMs) })
    return (await Promise.race([store.photoConsent(coupleId), late])) === true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
