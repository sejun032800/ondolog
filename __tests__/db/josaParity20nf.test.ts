/**
 * @jest-environment node
 *
 * 2.0-NF ② 이름 뒤 "이다/다" - TS(`src/utils/josa.ts`)와 DB(`guest_statement_text`)에 같은 이름을 넣어 글자까지 견준다(PGlite · 원격 0).
 */
import { closeAllServers, createMigratedDb, type PgClient } from '../../scripts/db/pgliteMigrations'
import { fillNameTemplate, idaSuffix, withIda } from '../../src/utils/josa'

jest.setTimeout(60_000)
let db: PgClient
beforeAll(async () => { db = (await createMigratedDb()).db }, 180_000)
afterAll(async () => {
  await db?.close()
  await closeAllServers()
})

const NAMES = {
  '받침 없음': ['지호', '서아', '가', '히', '나래 ', ' 민수'],
  '받침 있음': ['세준', '서영', '각', '힣', '하람 '],
  'ㄹ 받침': ['한결', '별', '가을', '이슬'],
  영문: ['Jun', 'Amy', 'sejun', 'É'],
  숫자: ['지호2', '7', '세준10', '３'],
  '기호 · 그 밖': ['지호!', '(세준)', '하람♥', '지호🙂', 'ㅋㅋ', '지ㅏ', '美', 'さくら', '지호.', '세준~', '지호\t'],
} as const

describe('조사 함수 대조', () => {
  it.each(Object.entries(NAMES))('%s로 끝나는 이름 - 풀 30문장 모두 같은 글자', async (_kind, names) => {
    const pool = (await db.query<{ code: string; text: string }>('select code, text from guest_statements order by code')).rows
    expect(pool).toHaveLength(30)
    for (const name of names) {
      const sql = (await db.query<{ code: string; t: string }>('select code, public.guest_statement_text(code, $1) as t from guest_statements order by code', [name])).rows
      expect(pool.map((p) => fillNameTemplate(p.text, name))).toEqual(sql.map((r) => r.t))
    }
  })

  it('한글 음절 전체의 끝소리(한 초성 · 588자)와 음절 구간의 양 끝', async () => {
    const chars = [...Array.from({ length: 588 }, (_, i) => String.fromCodePoint(0xac00 + i)), '힣', String.fromCodePoint(0xabff), String.fromCodePoint(0xd7a4)]
    const sql = (await db.query<{ t: string }>(`select public.guest_statement_text('B01', c) as t from unnest($1::text[]) with ordinality as x(c, n) order by n`, [chars])).rows
    expect(sql.map((r) => r.t)).toEqual(chars.map((c) => fillNameTemplate('먼저 연락하는 쪽은 늘 {이름}이다.', c)))
  })

  it('보기: 지호다 · 세준이다 · 한결이다 · Jun이다 · 지호2이다', () => {
    expect(['지호', '세준', '한결', 'Jun', '지호2'].map(withIda)).toEqual(['지호다', '세준이다', '한결이다', 'Jun이다', '지호2이다'])
    expect(idaSuffix('')).toBe('이다')
  })
})
