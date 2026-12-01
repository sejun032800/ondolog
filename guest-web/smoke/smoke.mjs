/**
 * 게스트 웹 WebKit smoke(위임 m20-c ④) - 로컬 정적 서버 + Playwright WebKit(web/node_modules의 @playwright/test - 새 패키지 0).
 * Supabase 받기 함수는 가짜(page.route) · config.js도 가짜(디스크에 쓰지 않음) - 원격 0 · 키 0.
 * 확인: W01 보기 · 글자 수 · 보내기 → W02 · 닫힘 W03 · 가득 참 W04 · 없는 링크 · 글자 수 넘침 거부 · 토큰이 화면에 없음 ·
 *       밖으로 나간 요청 = 받기 함수 하나(그 밖의 도메인 0) · 쿠키 0. 이 컴퓨터의 WebKit ≠ iOS Safari(실기기 대체 아님).
 * 사용(저장소 루트): node guest-web/smoke/smoke.mjs
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const req = createRequire(path.resolve(root, '..', 'web', 'package.json'))
const { webkit } = req('@playwright/test')

const TOKEN = 'ab'.repeat(32)
const SUPA = 'https://smoketest.supabase.co'
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }
const server = http.createServer((q, s) => {
  const p = decodeURIComponent((q.url || '/').split('?')[0])
  const file = path.join(root, p === '/' ? 'index.html' : p)
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { s.writeHead(404); return s.end() }
  s.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(s)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}/`

let failures = 0
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failures += 1 }

const OPEN = { state: 'open', names: ['세준', '서영'], milestoneLabel: '500일', issueMonth: 10,
  questions: [{ ref: 'g1', text: '두 사람을 처음 함께 봤을 때 어땠어요?' }, { ref: 'g2', text: '두 사람 하면 떠오르는 장면이 있나요?' }, { ref: 'custom', text: '우리한테 해 주고 싶은 말이 있다면요?' }],
  remaining: 7, closesOn: '2026-10-21' }

async function open(browser, view, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const outbound = []
  let lastBody = null
  await page.route('**/*', (route) => {
    const u = route.request().url()
    if (u.startsWith(base)) {
      if (u.endsWith('/config.js')) return route.fulfill({ contentType: 'text/javascript', body: `window.ONDOLOG_GUEST={supabaseUrl:'${SUPA}',publishableKey:'sb_publishable_smoke'}` })
      return route.continue()
    }
    outbound.push(u)
    if (u === `${SUPA}/rest/v1/rpc/fn_guest_receive`) {
      lastBody = route.request().postDataJSON()
      const sub = lastBody.p_submission
      const body = sub ? (opts.onSubmit ? opts.onSubmit(sub) : { state: 'sent', names: ['세준', '서영'], issueMonth: 10 }) : view
      if (body === 400) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"code":"22023"}' })
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    }
    return route.abort()
  })
  await page.goto(`${base}${opts.hash === undefined ? `#${TOKEN}` : opts.hash}`)
  return { ctx, page, outbound, body: () => lastBody }
}

const browser = await webkit.launch()
try {
  // W01 · W02
  {
    const { ctx, page, outbound, body } = await open(browser, OPEN)
    await page.waitForSelector('#form:not([hidden])')
    check('W01 제목 · 이름 · 질문 3', (await page.textContent('#title')) === '세준과 서영의 500일에 한마디 남겨 주세요' && (await page.locator('#questions textarea').count()) === 3)
    check('W01 맨 위 안내 · 고지 링크 자리', ((await page.textContent('#notice')) || '').includes('두 사람의 잡지에 실릴 수 있어요') && (await page.getAttribute('#privacy', 'href')) === 'privacy.html')
    check('토큰이 화면 글자에 없음', !((await page.textContent('body')) || '').includes(TOKEN))
    await page.fill('#nickname', '회사 동기 민수')
    await page.fill('#a-g1', '처음부터 편해 보였어요')
    check('글자 수 표시', (await page.textContent('.count[data-for="nickname"]')) === '8 / 20' && (await page.textContent('.count[data-for="a-g1"]')) === '12 / 100')
    check('입력 상한(닉네임 20 · 답 100)', (await page.getAttribute('#nickname', 'maxlength')) === '20' && (await page.getAttribute('#a-g1', 'maxlength')) === '100')
    await page.click('#send')
    await page.waitForSelector('#sent:not([hidden])')
    check('W02 보냄 · 이름 · 월호', ((await page.textContent('#sent')) || '').includes('세준 · 서영 두 사람이 함께 읽고 골라요') && ((await page.textContent('#sentMonth')) || '').includes('10월호'))
    const b = body()
    check('보낸 값 = 토큰 · 닉네임 · 답한 질문만', b.p_token === TOKEN && b.p_submission.nickname === '회사 동기 민수' && JSON.stringify(Object.keys(b.p_submission.answers)) === '["g1"]')
    check('밖으로 나간 요청 = 받기 함수뿐', outbound.every((u) => u === `${SUPA}/rest/v1/rpc/fn_guest_receive`) && outbound.length === 2)
    check('쿠키 0', (await ctx.cookies()).length === 0)
    await ctx.close()
  }
  // 빈 닉네임 · 빈 답 · 서버 거부(22023)
  {
    const { ctx, page } = await open(browser, OPEN, { onSubmit: () => 400 })
    await page.waitForSelector('#form:not([hidden])')
    await page.click('#send')
    check('빈 닉네임 거부(보내지 않음)', !(await page.isHidden('#error')) && (await page.isHidden('#sent')))
    await page.fill('#nickname', '친구')
    await page.click('#send')
    check('빈 답 거부', ((await page.textContent('#error')) || '').includes('질문 하나에는'))
    await page.fill('#a-g2', '가')
    await page.click('#send')
    await page.waitForFunction(() => document.getElementById('error').textContent.includes('글자 수'))
    check('서버 거부(22023) → 다시 쓸 수 있음', !(await page.isDisabled('#send')))
    await ctx.close()
  }
  // W03 · W04 · 없는 링크
  for (const [name, view, sel, text] of [
    ['W03 닫힌 링크', { state: 'closed', closesOn: '2026-10-21' }, '#closed', '10월 21일까지 열려 있었어요.'],
    ['W04 가득 참', { state: 'full' }, '#full', '글이 모두 모였어요'],
    ['없는 링크(서버 invalid)', { state: 'invalid' }, '#invalid', '열 수 없는 링크예요'],
  ]) {
    const { ctx, page } = await open(browser, view)
    await page.waitForSelector(`${sel}:not([hidden])`)
    check(name, ((await page.textContent(sel)) || '').includes(text) && (await page.isHidden('#form')))
    await ctx.close()
  }
  {
    const { ctx, page, outbound } = await open(browser, OPEN, { hash: '#짧은토큰' })
    await page.waitForSelector('#invalid:not([hidden])')
    check('모양이 틀린 토큰 = 요청 0 · 없는 링크', outbound.length === 0)
    await ctx.close()
  }
} finally {
  await browser.close()
  server.close()
}
console.log(failures === 0 ? '\n게스트 웹 smoke 전부 통과' : `\n게스트 웹 smoke 실패 ${failures}`)
process.exit(failures === 0 ? 0 : 1)
