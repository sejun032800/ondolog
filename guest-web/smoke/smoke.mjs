/**
 * 게스트 웹 WebKit smoke(위임 m20-c ④) - 로컬 정적 서버 + Playwright WebKit(web/node_modules의 @playwright/test - 새 패키지 0).
 * Supabase 받기 함수는 가짜(page.route) · config.js도 가짜(디스크에 쓰지 않음) - 원격 0 · 키 0.
 * 확인: W01 보기 · 글자 수 · 보내기 → W02 · 닫힘 W03 · 가득 참 W04 · 없는 링크 · 글자 수 넘침 거부 · 토큰이 화면에 없음 ·
 *       밖으로 나간 요청 = 받기 함수 하나(그 밖의 도메인 0) · 쿠키 0. 이 컴퓨터의 WebKit ≠ iOS Safari(실기기 대체 아님).
 * 실기기 뒤(2.0-C 11부): 부르지 못함(config 문법 · 모양 오류 · HTTP 401 · 네트워크 끊김) = #error(#invalid 아님) · 첫 보기 400 = #invalid ·
 *       앱 `guestLink`(web/src/features/magazine/guestApi.ts - esbuild로 그 파일을 그대로 묶음)가 만든 링크로 열어 app.js가 토큰을 읽음 ·
 *       config.js는 config.sample.js를 채운 꼴 · 그 꼴이 node --check 통과(따옴표 빠지면 거부) · _headers CSP = <meta> CSP + frame-ancestors.
 * 사용(저장소 루트): node guest-web/smoke/smoke.mjs
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const req = createRequire(path.resolve(root, '..', 'web', 'package.json'))
const { webkit } = req('@playwright/test')
const esbuild = req('esbuild')

const TOKEN = 'ab'.repeat(32)
const SUPA = 'https://smoketest.supabase.co'
// 앱 링크 시험용 게스트 웹 주소(가짜 · page.route가 로컬 파일로 답함 - 밖으로 나가지 않음)
const SITE = 'https://guest-smoke.pages.dev'
const KEY = 'sb_publishable_smoke'
/** config.sample.js를 채운 꼴(올리기 때 Proteur가 하는 그대로 - 따옴표 안에 값). */
const SAMPLE = fs.readFileSync(path.join(root, 'config.sample.js'), 'utf8')
const fillConfig = (url, key) => SAMPLE.replace("supabaseUrl: ''", `supabaseUrl: '${url}'`).replace("publishableKey: ''", `publishableKey: '${key}'`)
const CONFIG = fillConfig(SUPA, KEY)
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
const localFile = (u) => {
  const p = decodeURIComponent(new URL(u).pathname)
  const file = path.join(root, p === '/' ? 'index.html' : p)
  return file.startsWith(root) && fs.existsSync(file) && !fs.statSync(file).isDirectory() ? file : null
}

let failures = 0
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failures += 1 }

const OPEN = { state: 'open', names: ['세준', '서영'], milestoneLabel: '500일', issueMonth: 10,
  questions: [{ ref: 'g1', text: '두 사람을 처음 함께 봤을 때 어땠어요?' }, { ref: 'g2', text: '두 사람 하면 떠오르는 장면이 있나요?' }, { ref: 'custom', text: '우리한테 해 주고 싶은 말이 있다면요?' }],
  remaining: 7, closesOn: '2026-10-21' }

async function open(browser, view, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const outbound = []
  const consoleText = []
  page.on('console', (m) => consoleText.push(m.text()))
  let lastBody = null
  await page.route('**/*', (route) => {
    const u = route.request().url()
    if (u.startsWith(base) || u.startsWith(`${SITE}/`)) {
      if (new URL(u).pathname === '/config.js') return route.fulfill({ contentType: 'text/javascript', body: opts.config ?? CONFIG })
      if (u.startsWith(base)) return route.continue()
      const file = localFile(u)
      return file ? route.fulfill({ path: file, contentType: TYPES[path.extname(file)] }) : route.fulfill({ status: 404, body: '' })
    }
    outbound.push(u)
    if (u === `${SUPA}/rest/v1/rpc/fn_guest_receive`) {
      lastBody = route.request().postDataJSON()
      const sub = lastBody.p_submission
      const body = sub ? (opts.onSubmit ? opts.onSubmit(sub) : { state: 'sent', names: ['세준', '서영'], issueMonth: 10 }) : view
      if (body === 'abort') return route.abort('internetdisconnected')
      if (body === 400) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"code":"22023"}' })
      if (body === 401) return route.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"Invalid API key"}' })
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    }
    return route.abort()
  })
  await page.goto(opts.url ?? `${base}${opts.hash === undefined ? `#${TOKEN}` : opts.hash}`)
  return { ctx, page, outbound, consoleText, body: () => lastBody }
}

/** 앱 링크 만들기 함수 - 앱 원본 파일을 그대로 묶어 부른다(사본 0 · `@/` = 저장소 src). */
async function loadGuestLink() {
  const srcRoot = path.resolve(root, '..', 'src')
  const out = await esbuild.build({
    entryPoints: [path.resolve(root, '..', 'web', 'src', 'features', 'magazine', 'guestApi.ts')],
    bundle: true, format: 'esm', platform: 'neutral', write: false, logLevel: 'silent',
    plugins: [{ name: 'at-alias', setup(b) { b.onResolve({ filter: /^@\// }, (a) => ({ path: `${path.join(srcRoot, a.path.slice(2))}.ts` })) } }],
  })
  const mod = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)
  return mod.guestLink
}

/** node --check 결과(0 = 문법 통과). 임시 파일은 OS 임시 폴더에만 · 바로 지움. */
function nodeCheck(text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guest-config-'))
  const file = path.join(dir, 'config.js')
  try {
    fs.writeFileSync(file, text)
    return spawnSync(process.execPath, ['--check', file], { stdio: 'ignore' }).status
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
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
    check('빈 닉네임 거부(보내지 않음)', !(await page.isHidden('#sendError')) && (await page.isHidden('#sent')))
    await page.fill('#nickname', '친구')
    await page.click('#send')
    check('빈 답 거부', ((await page.textContent('#sendError')) || '').includes('질문 하나에는'))
    await page.fill('#a-g2', '가')
    await page.click('#send')
    await page.waitForFunction(() => document.getElementById('sendError').textContent.includes('글자 수'))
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
  // 첫 보기 400(22023) → 없는 링크(빈 양식 0)
  {
    const { ctx, page } = await open(browser, 400)
    await page.waitForSelector('#invalid:not([hidden])')
    check('첫 보기 400 → 없는 링크 · 빈 양식 0', (await page.isHidden('#form')) && (await page.isHidden('#error')))
    await ctx.close()
  }
  // 부르지 못함 → #error(링크 탓 아님) · 원인 낱말 · 토큰은 화면에 0 · 토큰은 콘솔에 0
  const CAUSE = /config|http|401|syntax|network|fetch|supabase|publishable/i
  for (const [name, view, opts, calls] of [
    ['config 문법 오류(따옴표 빠짐) → 부르지 못함', OPEN, { config: CONFIG.replace(`'${SUPA}'`, SUPA) }, 0],
    ['config 모양 오류(주소 끝 /) → 부르지 못함', OPEN, { config: fillConfig(`${SUPA}/`, KEY) }, 0],
    ['config 빈 키 → 부르지 못함', OPEN, { config: fillConfig(SUPA, '') }, 0],
    ['HTTP 401 → 부르지 못함', 401, {}, 1],
    ['네트워크 끊김 → 부르지 못함', 'abort', {}, 1],
  ]) {
    const { ctx, page, outbound, consoleText } = await open(browser, view, opts)
    await page.waitForSelector('#error:not([hidden])')
    const text = (await page.textContent('#error')) || ''
    const bodyText = (await page.textContent('body')) || ''
    check(name, text.includes('지금은 열 수 없어요') && text.includes('잠시 뒤 다시 열어 주세요') && (await page.isHidden('#invalid')) && (await page.isHidden('#form')) && outbound.length === calls)
    check(`${name} - 원인 낱말 · 토큰 화면 0 · 토큰 콘솔 0`, !CAUSE.test(bodyText) && !bodyText.includes(TOKEN) && consoleText.every((t) => !t.includes(TOKEN)))
    await ctx.close()
  }
  check('app.js에 console 호출 0', !/\bconsole\./.test(fs.readFileSync(path.join(root, 'app.js'), 'utf8')))
  // 앱 guestLink가 만든 링크 그대로 → app.js가 토큰을 읽음(앱 함수 ↔ 웹 파서 한 시험)
  {
    const guestLink = await loadGuestLink()
    const appToken = '0885' + '1c'.repeat(30)
    const link = guestLink(appToken, { VITE_GUEST_WEB_URL: SITE })
    check('앱 링크 모양(주소 끝 / 유무 같음)', link === guestLink(appToken, { VITE_GUEST_WEB_URL: `${SITE}/` }) && link === `${SITE}/#${appToken}`)
    const { ctx, page, body } = await open(browser, OPEN, { url: link })
    await page.waitForSelector('#form:not([hidden])')
    check('앱 링크로 열기 → app.js가 읽은 토큰 = 앱 토큰', body()?.p_token === appToken)
    await ctx.close()
  }
} finally {
  await browser.close()
  server.close()
}
// 올리기 전 확인(파일만 · 브라우저 0)
check('config.sample.js 채운 꼴 = node --check 통과', nodeCheck(CONFIG) === 0)
check('따옴표 빠진 config = node --check 거부', nodeCheck(CONFIG.replace(`'${SUPA}'`, SUPA)) !== 0)
{
  const metaCsp = (html) => /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? ''
  const index = metaCsp(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))
  const privacy = metaCsp(fs.readFileSync(path.join(root, 'privacy.html'), 'utf8'))
  const lines = fs.readFileSync(path.join(root, '_headers'), 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'))
  const header = (lines.find((l) => /^\s+Content-Security-Policy:/.test(l)) || '').replace(/^\s+Content-Security-Policy:\s*/, '')
  check('_headers = 규칙 /* 하나 · CSP = index <meta> + frame-ancestors none', lines[0] === '/*' && lines.length === 2 && index !== '' && header === `${index}; frame-ancestors 'none'`)
  check('<meta> CSP에 frame-ancestors 0(index · privacy)', index !== '' && privacy !== '' && !/frame-ancestors/.test(index + privacy))
}
console.log(failures === 0 ? '\n게스트 웹 smoke 전부 통과' : `\n게스트 웹 smoke 실패 ${failures}`)
process.exit(failures === 0 ? 0 : 1)
