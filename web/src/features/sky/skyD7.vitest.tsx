/**
 * D7(R177-2 · R177-3 · R177-4) - C01 하늘 원천 = 360° 원본 0°~45° 한 파일 · 덮는 층 = 보드 17-d.
 *  - 원천 · 구간(기하)이 둘러보기 yaw 0과 같은지: 같은 파일 · 같은 폭 · 높이 · 아래 끝 자리(화면 폭 390pt 기준).
 *  - 1.08배 · 60초 흐름(`.skyDrift` - R151-2)은 그대로라 C01과 둘러보기의 **화면 픽셀**은 같지 않다(보고에 사실로 - 위임 정정 2026-12-06).
 *  - 덮는 층 값 = 보드 `N-R17b-Our-Sky-3.dc.html` `.pano::after` 그대로.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { SkyLayer } from '../../ui'
import { C01Sky } from './C01Sky'
import { BAND_BOTTOM_PT, BOARD_VEIL, C01_PANO, CIRC_PT, PANO_HEIGHT_PT, PANO_PX, PANO_SCALE, PANO_SRC, WINDOW_PT } from './tourMath'

const root = path.join(__dirname, '../../../..')
const css = fs.readFileSync(path.join(root, 'web/src/styles.css'), 'utf8')
const board = fs.readFileSync(path.join(root, 'docs/design/nocturne/N-R17b-Our-Sky-3.dc.html'), 'utf8')

afterEach(() => cleanup())

describe('D7 C01 = 원본 0°~45°(둘러보기 yaw 0과 같은 원천 · 구간)', () => {
  it('원본 크기 3896 × 1136 · 배율 1.25(make_sky_pano.py `S`) · 들어가는 창 = 가로 0 ~ 487.5px(≈ 45°) · 지평선 위 0 ~ 974px', () => {
    expect(PANO_PX).toEqual({ width: 3896, height: 1136 })
    const make = fs.readFileSync(path.join(root, 'docs/design/nocturne/tools/make_sky_pano.py'), 'utf8')
    expect(make).toMatch(/^S = 1\.25$/m)
    expect(PANO_SCALE).toBe(1.25)
    expect(WINDOW_PT * PANO_SCALE).toBe(487.5)
    expect(Math.round((WINDOW_PT / CIRC_PT) * 360 * 100) / 100).toBe(45.05)
    expect(Math.round(779 * PANO_SCALE)).toBe(974)
  })

  it('C01_PANO = 둘러보기 띠 사본 0번과 같은 기하(같은 파일 · 폭 · 높이 · 아래 끝) - 화면 폭 390pt = 100cqw', () => {
    expect(C01_PANO.src).toBe(PANO_SRC)
    for (const screenW of [390, 360, 430]) {
      const s = screenW / WINDOW_PT
      const h = 844 * s + 37   // 아무 화면 높이 - 둘 다 아래 끝에 맞춘다
      const tour = { left: 0, top: h - BAND_BOTTOM_PT * s, width: CIRC_PT * s, height: PANO_HEIGHT_PT * s }   // SkyTour panoStyle(0)
      const cqw = screenW / 100
      const c01 = { left: 0, top: h - C01_PANO.bottomCqw * cqw, width: C01_PANO.widthCqw * cqw, height: C01_PANO.heightCqw * cqw }
      for (const k of ['left', 'top', 'width', 'height'] as const) expect(c01[k]).toBeCloseTo(tour[k], 6)
    }
  })

  it('C01Sky: 원본 한 장(sky_world 0) · 보드 덮는 층(진한 ink 막 0) · 공용 SkyLayer는 같은 원본(2.0-Z R178-6) · 막 opacity 그대로', () => {
    const { container } = render(<C01Sky />)
    const img = screen.getByTestId('sky-pano-window') as HTMLImageElement
    expect(img.getAttribute('src')).toBe(PANO_SRC)
    // 크기 · 자리(cqw)는 jsdom이 버린다 - 실제 배치는 WebKit 스모크 「D7 하늘 원천 한 파일」이 둘러보기 사본 0번과 대조한다
    expect(container.querySelectorAll('img[src*="sky_world"]')).toHaveLength(0)
    expect(screen.getByTestId('sky-board-veil').getAttribute('style')).toBeNull()   // opacity 0.3 막 아님
    cleanup()
    const other = render(<SkyLayer sky={{ visible: true, offset: 1156, veil: 0.42, bottomVeil: true, moveMs: 0 }} />)
    expect(other.container.querySelectorAll('img[src*="sky_world"]')).toHaveLength(0)
    expect(other.container.querySelectorAll(`img[src="${PANO_SRC}"]`)).toHaveLength(1)
    expect(other.container.querySelector('.veil')?.getAttribute('style')).toContain('opacity: 0.42')
  })
})

describe('D7 덮는 층 = 보드 17-d(R177-4)', () => {
  it('보드 값 그대로: 위 150pt 진남(10,8,20) α .55 → 0 + 보랏빛 막(75,65,90) α .18 - C01 · 둘러보기 같은 값', () => {
    expect(board).toContain('.pano::after{content:\'\';position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,8,20,.55) 0,rgba(10,8,20,0) 150px),rgba(75,65,90,.18)}')
    expect(BOARD_VEIL).toEqual({ topPt: 150, topAlpha: 0.55, film: 'rgba(75,65,90,.18)' })
    expect(css).toContain('.sky .veil.board { background: linear-gradient(180deg, rgba(10,8,20,.55) 0, rgba(10,8,20,0) calc(150cqw / 3.9)), rgba(75,65,90,.18); }')
    expect(css).toContain('.skyBandVeil { position: absolute; background: linear-gradient(180deg, rgba(10,8,20,.55) 0, rgba(10,8,20,0) var(--veilTop, 150px)), rgba(75,65,90,.18); pointer-events: none; }')
    expect(css).not.toMatch(/\.skyBandVeil \{[^}]*opacity: \.3/)
  })

  it('R151-2 그대로: C01 하늘 층은 1.08배 · 60초 흐름 안(화면 픽셀은 둘러보기와 다름 - 원천 · 구간만 같음)', () => {
    expect(css).toContain('.skyDrift { position: absolute; inset: 0; transform: scale(1.08); will-change: transform; animation: skyDrift 60s ease-in-out infinite alternate; }')
  })
})
