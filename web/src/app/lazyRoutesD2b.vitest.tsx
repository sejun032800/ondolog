/**
 * D2-b(R176-2) 화면 지연 읽기 - 처음 열 때 읽는 화면 묶음 3개(`routeTable.tsx` `LAZY_SCREEN_LOADERS`).
 *  - 읽는 동안 = 공통 I03 뼈대(`route-loading`) → 다 읽으면 그 화면
 *  - 읽기 실패(조각 못 찾음) = 바깥 `RenderGuard` 공통 오류 화면(`account-problem`) + `render_crash` 한 건(종류 · 화면 이름만)
 *  - 첫 묶음에 들어가지 않게: 묶음 모듈을 정적으로 가져오는 앱 파일이 없다
 * 매거진 만들기 묶음은 이 파일에서 읽기 실패로 바꾼다(가짜) - 다른 두 묶음은 진짜로 읽는다. 원격 0.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from '../App'
import { setSupabaseForTest, type WebSupabase } from '../auth/client'
import { flushAppErrors, resetErrorLogForTest } from '../errorLog/errorLog'
import { makeFakeBridge } from '../testSupport'

vi.mock('./lazyMagazineMake', () => {
  throw new Error('chunk-missing')
})

const screenName = () => document.querySelector('[data-screen]')?.getAttribute('data-screen')

beforeEach(() => {
  localStorage.clear()
  resetErrorLogForTest()
})
afterEach(() => {
  cleanup()
  setSupabaseForTest(undefined)
  resetErrorLogForTest()
  vi.restoreAllMocks()
})

describe('D2-b 처음 열 때 읽는 화면', () => {
  it('설정 하위 화면(H19 앱 정보): 읽는 동안 I03 뼈대 → 다 읽으면 그 화면(뼈대 사라짐)', async () => {
    render(<App bridge={makeFakeBridge()} initialPath="/settings-about" />)
    expect(screenName()).toBe('settings-about')
    expect(screen.getByTestId('route-loading')).toBeTruthy()
    expect(screen.getAllByTestId('skeleton').length).toBeGreaterThan(0)
    expect(await screen.findByTestId('about-version', {}, { timeout: 4000 })).toBeTruthy()
    expect(screen.queryByTestId('route-loading')).toBeNull()
  })

  it('하늘(C03 ~ C05 화면): 읽는 동안 I03 뼈대 → 다 읽으면 뼈대가 사라진다', async () => {
    render(<App bridge={makeFakeBridge()} initialPath="/sky" />)
    expect(screen.getByTestId('route-loading')).toBeTruthy()
    await waitFor(() => expect(screen.queryByTestId('route-loading')).toBeNull(), { timeout: 4000 })
    expect(screenName()).toBe('sky')
    expect(screen.queryByTestId('account-problem')).toBeNull()
  })

  it('읽기 실패(조각 못 찾음): 공통 오류 화면이 받고 render_crash 한 건 - 빈 화면 0', async () => {
    const calls: Array<Record<string, unknown>> = []
    setSupabaseForTest({
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => { if (fn === 'log_app_error') calls.push(args); return { data: null, error: null } }),
      // 로그인 안 된 기기(세션 0) - 오류 기록 RPC만 본다.
      auth: {
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        getSession: async () => ({ data: { session: null }, error: null }),
      },
    } as unknown as WebSupabase)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<App bridge={makeFakeBridge()} initialPath="/magazine-production" />)
    expect(await screen.findByTestId('account-problem', {}, { timeout: 4000 })).toBeTruthy()
    expect(screen.queryByTestId('route-loading')).toBeNull()
    await flushAppErrors(Date.now())
    expect(calls.map((a) => [a.p_screen, a.p_kind])).toEqual([['magazine-production', 'render_crash']])
    // [다시 시도]: React.lazy는 실패한 읽기를 기억한다 - 같은 실행에서는 다시 오류 화면(빈 화면 · 멈춤 0). [로그아웃] · 앱 다시 켜기로 벗어난다.
    fireEvent.click(screen.getByText('다시 시도'))
    expect(await screen.findByTestId('account-problem')).toBeTruthy()
    expect(screenName()).toBe('magazine-production')
  })

  it('묶음 모듈은 동적 import()로만 - 앱 파일(시험 · 시험 보조 밖)이 정적으로 가져오지 않는다', () => {
    const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(d, e.name)
      return e.isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(e.name) && !/\.vitest\.tsx?$/.test(e.name) ? [p] : []
    })
    const statics: string[] = []
    for (const file of walk(srcDir)) {
      const text = fs.readFileSync(file, 'utf8')
      for (const m of text.matchAll(/^\s*(?:import|export)\s[^;\n]*?from\s+'([^']+)'/gm)) {
        const target = m[1]
        if (/(^|\/)(lazyMagazineMake|lazySettingsSub)$/.test(target) || /\/features\/sky\/SkyScreen$/.test(target)) statics.push(`${path.relative(srcDir, file)} -> ${target}`)
        if (/\/(ProductionScreen|InterviewScreen|SetlogScreen|GuestScreen)$/.test(target) && !/features[\\/]magazine[\\/]/.test(file) && !/lazyMagazineMake/.test(file)) statics.push(`${path.relative(srcDir, file)} -> ${target}`)
      }
    }
    expect(statics).toEqual([])
  })
})
