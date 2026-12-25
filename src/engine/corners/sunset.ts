/**
 * 서울의 일몰 · 일출 시각 - 날짜만으로 계산한다(R197-1 · I2 가 ②). NOAA 태양 위치 식(저정밀 판 · 1분 안팎). 위치는 받지 않는다.
 * 순수 함수 - 시계 · 난수 · 네트워크 0.
 */

const SEOUL = { lat: 37.5665, lon: 126.978 } as const
const KST_MINUTES = 540
const DAY_MS = 86_400_000
const rad = (d: number): number => (d * Math.PI) / 180
const deg = (r: number): number => (r * 180) / Math.PI

/** "해 진 뒤" = 일몰에서 이만큼 지난 때부터(R197-1 - 지역 차이를 생각한 여유). */
export const AFTER_DARK_MARGIN_MINUTES = 30

/** 'YYYY-MM-DD'의 서울 일몰(한국 시간, 0시부터의 분 · 소수). */
export function seoulSunsetMinute(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  // 그날 한국 시간 18시 무렵의 율리우스 세기
  const t = (Date.UTC(y, m - 1, d, 9) / DAY_MS + 2440587.5 - 2451545) / 36525
  const meanLon = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360
  const anomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t)
  const ecc = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
  const center =
    Math.sin(rad(anomaly)) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(rad(2 * anomaly)) * (0.019993 - 0.000101 * t) +
    Math.sin(rad(3 * anomaly)) * 0.000289
  const omega = 125.04 - 1934.136 * t
  const appLon = meanLon + center - 0.00569 - 0.00478 * Math.sin(rad(omega))
  const obliquity = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(rad(omega))
  const decl = Math.asin(Math.sin(rad(obliquity)) * Math.sin(rad(appLon)))
  const k = Math.tan(rad(obliquity / 2)) ** 2
  const [l2, a] = [rad(2 * meanLon), rad(anomaly)]
  const eqTime =
    4 * deg(k * Math.sin(l2) - 2 * ecc * Math.sin(a) + 4 * ecc * k * Math.sin(a) * Math.cos(l2) - 0.5 * k * k * Math.sin(2 * l2) - 1.25 * ecc * ecc * Math.sin(2 * a))
  const lat = rad(SEOUL.lat)
  const hourAngle = deg(Math.acos(Math.cos(rad(90.833)) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl)))
  return 720 - 4 * (SEOUL.lon - hourAngle) - eqTime + KST_MINUTES
}

/** 그날 `minute`(0~1439)이 "해 진 뒤"인가. 자정이 지나면 다음 날짜의 새벽이라 넣지 않는다(R197-1). */
export function isAfterDark(date: string, minute: number): boolean {
  return minute >= seoulSunsetMinute(date) + AFTER_DARK_MARGIN_MINUTES
}
