/**
 * I2 가 - 지금 나가는 호의 결과가 바뀌지 않는다는 근거: 제품 코드에서 사실 장부 모듈을 부르는 곳이 없다.
 * I2 나 2부에서 코너에 연결하면 이 시험은 지운다. 1부의 짧은 이름 검사는 장부가 아니라 조사 표(`koreanCount.ts`)만 쓴다.
 */
import * as fs from 'fs'
import * as path from 'path'

const ROOT = path.resolve(__dirname, '../..')
const OWN = new Set(['factLedger.ts', 'factText.ts', 'koreanCount.ts', 'sunset.ts'])
const IMPORT = /(?:from|import|require)\s*\(?\s*['"][^'"]*(?:factLedger|factText|koreanCount|corners\/sunset|\.\/sunset)(?:\.ts)?['"]/

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === 'node_modules' || e.name === 'dist') return []
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return sources(p)
    return /\.(?:ts|tsx|mjs|js)$/.test(e.name) && !/\.(?:test|vitest)\.tsx?$/.test(e.name) ? [p] : []
  })
}

it('제품 코드가 새 모듈을 부르지 않는다(모듈끼리는 뺀다)', () => {
  const files = ['src', 'app', 'supabase/functions', 'scripts', 'web/src'].flatMap((d) => sources(path.join(ROOT, d)))
  expect(files.length).toBeGreaterThan(100)
  const own = files.filter((f) => path.basename(path.dirname(f)) === 'corners' && OWN.has(path.basename(f)))
  expect(own).toHaveLength(4)
  expect(own.filter((f) => IMPORT.test(fs.readFileSync(f, 'utf8'))).length).toBeGreaterThan(0) // 찾는 식이 실제로 잡는지
  const josaOnly = files.filter((f) => path.basename(f) === 'setlogLabel.ts')
  expect(josaOnly.map((f) => fs.readFileSync(f, 'utf8').match(new RegExp(IMPORT, 'g')))).toEqual([["from './koreanCount'"]])
  expect(files.filter((f) => !own.includes(f) && !josaOnly.includes(f) && IMPORT.test(fs.readFileSync(f, 'utf8')))).toEqual([])
})
