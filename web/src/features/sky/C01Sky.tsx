/**
 * D7(R177-2 · R177-4): 하늘 화면 C01의 하늘 그림 - `sky_world.jpg`(앱 공용 `SkyLayer`) 대신 360° 원본의 0°~45° 구간.
 * 둘러보기 yaw 0 띠의 원본 사본과 같은 파일 · 같은 자리(크기 · 위치 = `tourMath.ts` `C01_PANO` · 화면 폭 390pt = 100cqw).
 * 잘라 둔 파일을 따로 만들지 않고 같은 파일을 자리로 잘라 보인다 - 원천이 한 파일이라 원본이 바뀌어도 어긋날 데가 없다.
 * 덮는 층 = 보드 17-d(`styles.css` `.veil.board`). 바깥 `.skyDrift`(1.08배 · 60초 흐름 · R151-2)는 그대로라 화면 픽셀은 둘러보기와 다르다.
 */
import { C01_PANO } from './tourMath'

export function C01Sky() {
  return (
    <div className="sky">
      <img
        className="skyPanoWindow"
        src={C01_PANO.src}
        alt=""
        draggable={false}
        data-testid="sky-pano-window"
        style={{ width: `${C01_PANO.widthCqw}cqw`, height: `${C01_PANO.heightCqw}cqw`, top: `calc(100cqh - ${C01_PANO.bottomCqw}cqw)` }}
      />
      <div className="veil board" data-testid="sky-board-veil" />
    </div>
  )
}
