/**
 * 2.0-Z(R178-6 · R178-3) - 웹앱 공용 하늘 = 360° 원본 0°~45° 구간(C01과 같은 파일 · 같은 크기) · 옛 그림(`sky_world`) 읽는 곳 0 · 인트로 연출 상수.
 *  - 소스 · CSS · `index.html`: 주석을 뺀 글에 옛 그림 이름 0. 빌드 결과물(출시 · 스모크)은 `smoke/run.mjs`가 같은 이름을 찾는다(`OLD_SKY_MARKERS`).
 *  - 공용 하늘 자리: 옛 화면 높이(`viewOffsetPt`)를 원본의 남는 세로 폭(844 ~ 908.8pt)에 순서대로 · 바깥은 두 끝에 묶음 · 그림 비율 그대로.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { SkyLayer, sharedSkyBottomPt, viewOffsetPt } from '../../ui'
import { INTRO_MS } from '../../app/introTiming'
// @ts-expect-error - 일반 JS 모듈(스모크 실행기와 같은 표지 목록 한 벌)
import { OLD_SKY_MARKERS as OLD_SKY_MARKERS_JS } from '../../../smoke/markers.mjs'

const OLD_SKY_MARKERS = OLD_SKY_MARKERS_JS as string[]
import { BAND_BOTTOM_PT, C01_PANO, PANO_HEIGHT_PT, PANO_SRC } from './tourMath'

const web = path.join(__dirname, '../../..')
const read = (rel: string) => fs.readFileSync(path.join(web, rel), 'utf8')
/** 주석을 뺀 글(블록 · 줄 · HTML 주석) - 주석 속 옛 이름(이력 설명)은 "읽는 곳"이 아니다. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...sourceFiles(p))
    else if (/\.(tsx?|css|mjs|js|html)$/.test(e.name) && !/\.vitest\.tsx?$/.test(e.name)) out.push(p)
  }
  return out
}

afterEach(() => cleanup())

describe('2.0-Z 웹앱이 옛 하늘 그림을 읽는 곳 0(R178-6)', () => {
  it('표지 = `sky_world` 하나(빌드 결과물 검사와 같은 값)', () => {
    expect(OLD_SKY_MARKERS).toEqual(['sky_world'])
  })

  it('web/src 소스 · CSS(시험 파일 빼고) · index.html: 주석 밖 0', () => {
    const files = [...sourceFiles(path.join(web, 'src')), path.join(web, 'index.html')]
    expect(files.length).toBeGreaterThan(100)
    const hits = files.filter((f) => OLD_SKY_MARKERS.some((m) => code(fs.readFileSync(f, 'utf8')).includes(m))).map((f) => path.relative(web, f))
    expect(hits).toEqual([])
  })

  it('web/public에 옛 그림 사본 0 · 새 원본은 있음', () => {
    const names: string[] = []
    const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name)); else names.push(e.name) } }
    walk(path.join(web, 'public'))
    expect(names.filter((n) => OLD_SKY_MARKERS.some((m) => n.includes(m)))).toEqual([])
    expect(names).toContain('sky_pano_360.jpg')
  })

  it('미리 읽기 두 곳 = 같은 원본 주소(같은 파일을 두 번 받지 않음)', () => {
    expect(read('index.html')).toContain(`<link rel="preload" href="${PANO_SRC}" as="image" />`)
    expect(code(read('src/App.tsx'))).toMatch(/img\.src = PANO_SRC/)
  })
})

describe('2.0-Z 공용 하늘 = C01과 같은 원본 · 같은 크기(R178-6)', () => {
  it('자리: sky(620) = C01 자리 844 · main(1156) = 원본 맨 아래 908.8 · 사이는 같은 비율 · 바깥은 두 끝', () => {
    expect(sharedSkyBottomPt(viewOffsetPt.sky)).toBe(BAND_BOTTOM_PT)
    expect(sharedSkyBottomPt(viewOffsetPt.main)).toBeCloseTo(PANO_HEIGHT_PT, 9)
    expect(PANO_HEIGHT_PT).toBeCloseTo(908.8, 9)
    expect(sharedSkyBottomPt(viewOffsetPt.pullStart)).toBeCloseTo(844 + ((1040 - 620) / 536) * 64.8, 9)   // ≈ 894.8
    expect(sharedSkyBottomPt(viewOffsetPt.deep)).toBe(BAND_BOTTOM_PT)
    expect(sharedSkyBottomPt(0)).toBe(BAND_BOTTOM_PT)
    expect(sharedSkyBottomPt(5000)).toBeCloseTo(PANO_HEIGHT_PT, 9)
    // 쓰는 값 순서 그대로(아래를 볼수록 원본 아래쪽) - 인트로는 main -> pullStart로 위를 올려다본다
    const used = [viewOffsetPt.main, viewOffsetPt.pullStart, viewOffsetPt.sky].map(sharedSkyBottomPt)
    expect(used[0]).toBeGreaterThan(used[1])
    expect(used[1]).toBeGreaterThan(used[2])
  })

  it('그림 한 장 = C01_PANO와 같은 파일 · 폭 · 높이(cqw - 비율 그대로) · 위 끝은 화면 위 밑으로 내려오지 않음', () => {
    const { container } = render(<SkyLayer sky={{ visible: true, offset: viewOffsetPt.sky, veil: 0.7, bottomVeil: false, moveMs: 1800 }} />)
    expect(container.querySelectorAll('img')).toHaveLength(1)
    const img = screen.getByTestId('shared-sky-pano') as HTMLImageElement
    expect(img.getAttribute('src')).toBe(C01_PANO.src)
    // jsdom은 cqw · min()을 버리므로 글로 대조 - 실제 배치는 WebKit 스모크 「2.0-Z 공용 하늘」이 C01 그림과 대조한다
    const style = img.getAttribute('style') ?? ''
    expect(C01_PANO.heightCqw / C01_PANO.widthCqw).toBeCloseTo(1136 / 3896, 9)
    expect(SkyLayer.toString()).toContain('C01_PANO.widthCqw')
    expect(SkyLayer.toString()).toContain('C01_PANO.heightCqw')
    expect(SkyLayer.toString()).toContain('translateY(min(0px, calc(100cqh - ')
    expect(style).not.toContain('sky_world')
  })

  it('덮는 층 · 별 · 아래 막은 그대로(값 = 화면별 veil · bottomVeil)', () => {
    const { container } = render(<SkyLayer sky={{ visible: true, offset: viewOffsetPt.main, veil: 0.42, bottomVeil: true, moveMs: 1200 }} />)
    expect(container.querySelector('.veil')?.getAttribute('style')).toContain('opacity: 0.42')
    expect(container.querySelector('.veil.board')).toBeNull()
    expect(container.querySelectorAll('.star')).toHaveLength(18)
    expect(container.querySelector('.bottomVeil')?.getAttribute('style')).toContain('opacity: 1')
  })
})

describe('2.0-Z 인트로 연출 상수(R178-3) - 값은 그대로 · 쓰는 곳이 상수를 읽음', () => {
  it('값: 점 1900 · 돌기 2500 · 시작 화면 5300 · 하늘 이동 6200(ms)', () => {
    expect(INTRO_MS).toEqual({ dotOn: 1900, orbit: 2500, start: 5300, skyMove: 6200 })
  })

  it('screens.tsx 타이머 · App.tsx 하늘 이동 · 스모크 기다림이 상수를 읽음(숫자 그대로 0)', () => {
    const screens = code(read('src/screens.tsx'))
    expect(screens).toContain('T(INTRO_MS.dotOn,')
    expect(screens).toContain('T(INTRO_MS.orbit,')
    expect(screens).toContain('T(INTRO_MS.start,')
    expect(screens).not.toMatch(/T\((1900|2500|5300),/)
    const app = code(read('src/App.tsx'))
    expect(app).toContain('moveMs: INTRO_MS.skyMove')
    expect(app).not.toContain('moveMs: 6200')
    const smoke = code(read('smoke/screens.smoke.ts'))
    expect(smoke).toContain('const INTRO_START_WAIT_MS = INTRO_MS.start + INTRO_BOOT_MARGIN_MS')
    expect(smoke).toContain("toBeVisible({ timeout: INTRO_START_WAIT_MS })")
    expect(smoke).not.toContain("name: '시작하기' })).toBeVisible({ timeout: 6000 })")
  })
})
