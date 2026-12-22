import sys; sys.dont_write_bytecode = True  # tools/ 에 __pycache__ 를 남기지 않는다
"""garden 지면 감사 · 미리보기 — 지면 × 변형 × 좌우 × 서체판 × 렌더 PC 흉내.  README §11

  python3 tools/check.py                    # 전부 감사(OFL판). 0이어야 한다
  python3 tools/check.py --photos            # 합성 견본 그림을 보이게(기본은 사진 0)
  python3 tools/check.py --png _preview     # 미리보기 PNG도 쓴다
  python3 tools/check.py note-10 contents-long   # 고른 경우만

판정 (하나라도 있으면 실패)
  overflow  종이(794 x 1123px) 밖으로 나간 상자
  overset   위 · 아래가 모두 박힌 상자(.ab)의 내용이 상자보다 큼(판면 초과 — 종이에는 들어가도)
  safe      판면 밖 글자 — garden 판면(L: 13/18 · R: 18/13 · 위 14 · 아래 16mm). 허용: .run · .folio · .tab(엄지 탭 · v3.1.0) · .ph 안 · [data-margin]
  floor     재단 하한(바깥 · 위 · 아래 10mm) 안의 글자 — 허용 요소도 예외 없음(렌더러 상수)
  tiny      6.45pt(8.6px) 미만 글자
  contrast  대비 3.0 미만 — 바탕 = 상자 색 · 그라데이션 각 색 × 질감 층 최악 낱알(회색 60 · 250, 알파 9.2% — v3.1.0 질감). 사진 위 글자 제외
  overlap   서로 다른 글자 요소의 글자 상자(글꼴 ascent · descent 상자)가 겹침. 큰 숫자(32px 이상)는 위아래 3px 키워 잰다(R171-1)
  leak      실제로 쓰인 글꼴이 웹 글꼴이 아님(시스템 대체 서체 끼임 · R181-11)
렌더 PC 흉내: --grow 3 · 4 → 글자 줄마다 3 · 4px를 더한다(env3 · 묶음 6~7과 같은 방법)
"""
import argparse, asyncio, json, pathlib, os
from playwright.async_api import async_playwright

G = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(G / 'tools'))
from cases import CASES  # noqa: E402

JS = (G / 'tools' / 'resolve.js').read_text()
MM = 96 / 25.4
SAFE = {'L': (13, 18), 'R': (18, 13)}    # (왼쪽, 오른쪽) mm
TOP, BOT, FLOOR = 14, 16, 10

FIT = r"""() => { const out = []; document.querySelectorAll('[data-fit]').forEach(el => {
  // data-fit — 고정 글자(ONDOLOG · CONTENTS)만(R181-7). 렌더러가 할 일(README §2):
  //  1) 한 줄로 두고 글자 폭을 상자 폭에 맞추는 글자 크기를 구한다
  //  2) 그 크기가 --fit-max(높이 상한)보다 크면 상한으로 두고, 남는 폭은 자간으로 고르게 나눈다(글자 수로 나눔 — 끝 글자 뒤 자간도 상자 안)
  el.style.whiteSpace = 'nowrap'; el.style.display = 'block'; el.style.letterSpacing = '0px';
  const box = el.getBoundingClientRect().width; const r = document.createRange(); r.selectNodeContents(el);
  const fs = parseFloat(getComputedStyle(el).fontSize); const w = r.getBoundingClientRect().width;
  const max = parseFloat(getComputedStyle(el).getPropertyValue('--fit-max')) * 96 / 72 || 1e9;
  let size = fs * box / w * 0.995; let ls = 0;
  if (size > max) { size = max; el.style.fontSize = size + 'px'; const w2 = r.getBoundingClientRect().width; const n = el.textContent.trim().length;
    ls = (box * 0.995 - w2) / n; el.style.letterSpacing = ls.toFixed(2) + 'px'; }
  else el.style.fontSize = size.toFixed(2) + 'px';
  out.push([el.textContent.trim(), +(size * .75).toFixed(1), +ls.toFixed(1)]); }); return out; }"""

GROW = r"""(n) => {
  // 렌더 PC 흉내 — 글자를 담은 **블록 상자**(가장 가까운 inline 아닌 조상)마다 그 안의 줄 수 × n px를 아래 여백으로 더한다.
  // 글자 줄이 n px씩 큰 것과 같다. 인라인 요소는 건드리지 않는다(인라인을 블록으로 바꾸면 같은 줄의 다른 글자와 겹쳐 보이는 거짓 결과가 난다)
  const blocks = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let t; while ((t = w.nextNode())) { if (!t.textContent.trim()) continue; let e = t.parentElement;
    while (e && e !== document.body && ['inline', 'contents'].includes(getComputedStyle(e).display)) e = e.parentElement;
    if (e && e !== document.body) blocks.add(e); }
  const add = [...blocks].map(e => { const r = document.createRange(); r.selectNodeContents(e);
    const lines = new Set([...r.getClientRects()].filter(q => q.width >= 1).map(q => Math.round(q.bottom))).size; return [e, lines]; });
  add.forEach(([e, l]) => { const cs = getComputedStyle(e); e.style.paddingBottom = (parseFloat(cs.paddingBottom) + l * n) + 'px'; });
  return add.length; }"""

AUDIT = r"""([side, safeL, safeR, top, bot, floor]) => {
  const W = 794, H = 1123, out = [];
  const isOuterLeft = side === 'L';
  const lum = c => { let m = c.match(/[\d.]+/g).map(Number); if (/^color\(srgb/.test(c)) m = m.map(v => v * 255);
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const rgb = c => { let m = c.match(/[\d.]+/g).map(Number); if (/^color\(srgb/.test(c)) m = m.map(v => v * 255); return m; };
  const alpha = c => { const m = c.match(/[\d.]+/g).map(Number); return /rgba|color\(/.test(c) && m.length > 3 ? m[3] : 1; };
  const bgsOf = el => { let n = el;
    while (n && n !== document.documentElement) { const cs = getComputedStyle(n);
      if (/gradient/.test(cs.backgroundImage)) { const cols = cs.backgroundImage.match(/rgba?\([^)]+\)/g) || []; if (cols.length) return cols; }
      const b = cs.backgroundColor; if (b && alpha(b) > 0.5) return [b]; n = n.parentElement; }
    return [getComputedStyle(document.body).backgroundColor]; };
  // 가로 그라데이션(90deg · 시안 알약 · 띠)은 글자 상자가 놓인 가로 구간의 색만 본다(구간 양 끝의 보간 색 + 구간 안 색 멈춤).
  // 다른 각도는 모든 색 멈춤(보수적). v3.1.0 — 시안 그라데이션 값을 되살리며 더함(README §7)
  const gradCols = (e, bi, q) => {
    const all = bi.match(/rgba?\([^)]+\)/g) || [];
    const m = bi.match(/^linear-gradient\(90deg,\s*(.*)\)$/);
    if (!m) return all;
    const stops = [...m[1].matchAll(/(rgba?\([^)]+\))\s+([\d.]+)%/g)].map(s => [rgb(s[1]), +s[2] / 100]);
    if (stops.length < 2) return all;
    const r = e.getBoundingClientRect(); const f0 = Math.max(0, (q.left - r.left) / r.width), f1 = Math.min(1, (q.right - r.left) / r.width);
    const at = f => { for (let i = 1; i < stops.length; i++) if (f <= stops[i][1]) { const [a, pa] = stops[i - 1], [b, pb] = stops[i]; const k = pb > pa ? (f - pa) / (pb - pa) : 0;
        return 'rgb(' + a.slice(0, 3).map((v, j) => v + (b[j] - v) * k).join(',') + ')'; } const z = stops[stops.length - 1][0]; return 'rgb(' + z.slice(0, 3).join(',') + ')'; };
    return [at(f0), at(f1), ...stops.filter(s => s[1] > f0 && s[1] < f1).map(s => 'rgb(' + s[0].slice(0, 3).join(',') + ')')];
  };
  const GA = 26 / 255 * 0.9;  // 질감 층 최대 덮음 (v3.1.0 · make_grain.py ALPHA_MAX 26)
  const mix = (c, g) => { const m = rgb(c); return 'rgb(' + m.slice(0, 3).map(v => v * (1 - GA) + g * GA).join(',') + ')'; };
  const photos = [...document.querySelectorAll('.ph')].map(p => p.getBoundingClientRect());
  const textEls = [...document.querySelectorAll('body *')].filter(el => !el.closest('svg') &&
    [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && getComputedStyle(el).visibility !== 'hidden');
  // 글자 상자 — 넘침을 숨기는 조상(.clamp* · .ph)의 상자로 자른다(보이지 않는 줄은 세지 않는다)
  const clipOf = el => { let c = {left: -1e9, top: -1e9, right: 1e9, bottom: 1e9}; let n = el.parentElement;
    while (n && n !== document.body) { const cs = getComputedStyle(n); if (cs.overflow !== 'visible') { const q = n.getBoundingClientRect();
        c = {left: Math.max(c.left, q.left), top: Math.max(c.top, q.top), right: Math.min(c.right, q.right), bottom: Math.min(c.bottom, q.bottom)}; }
      n = n.parentElement; } return c; };
  const rectsOf = el => { const rs = []; const c0 = clipOf(el); const own = getComputedStyle(el);
    const c = own.overflow !== 'visible' ? (q => ({left: Math.max(c0.left, q.left), top: Math.max(c0.top, q.top), right: Math.min(c0.right, q.right), bottom: Math.min(c0.bottom, q.bottom)}))(el.getBoundingClientRect()) : c0;
    el.childNodes.forEach(n => { if (n.nodeType !== 3 || !n.textContent.trim()) return;
      const r = document.createRange(); r.selectNodeContents(n); [...r.getClientRects()].forEach(q => { if (q.width < 1) return;
        const l = Math.max(q.left, c.left), t = Math.max(q.top, c.top), rr = Math.min(q.right, c.right), b = Math.min(q.bottom, c.bottom);
        if (rr - l >= 1 && b - t >= 1) rs.push({left: l, top: t, right: rr, bottom: b, width: rr - l, height: b - t}); }); }); return rs; };
  document.querySelectorAll('body *').forEach(el => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
    if (el.closest('.tab')) return;
    if (r.bottom > H + 0.5 || r.right > W + 0.5 || r.top < -0.5 || r.left < -0.5) {
      if (!el.closest('.ph,.bleed')) out.push({k: 'overflow', t: el.tagName + '.' + el.className, box: [r.left, r.top, r.right, r.bottom].map(Math.round)}); } });
  const info = [];
  textEls.forEach(el => { const cs = getComputedStyle(el); const fs = parseFloat(cs.fontSize); const rs = rectsOf(el);
    const txt = el.textContent.trim().slice(0, 24);
    if (fs < 8.6) out.push({k: 'tiny', t: txt, px: +fs.toFixed(2), pt: +(fs * .75).toFixed(2)});
    const onArt = !!el.closest('.ph') || rs.some(q => photos.some(p => q.left < p.right - 2 && q.right > p.left + 2 && q.top < p.bottom - 2 && q.bottom > p.top + 2));
    if (!onArt && cs.opacity !== '0') { const a = lum(cs.color);
      let worst = 99, wb = '';
      // 바탕 = 글자 상자 가운데 점 아래에 실제로 깔린 것(형제 색 면 · 띠 포함 — elementsFromPoint)
      const under = new Set(); rs.forEach(q => { const x = (q.left + q.right) / 2, y = (q.top + q.bottom) / 2;
        for (const e of document.elementsFromPoint(x, y)) { const c = getComputedStyle(e);
          if (/gradient/.test(c.backgroundImage)) { gradCols(e, c.backgroundImage, q).forEach(v => under.add(v)); break; }
          if (alpha(c.backgroundColor) > 0.5) { under.add(c.backgroundColor); break; } } });
      if (!under.size) bgsOf(el).forEach(v => under.add(v));
      [...under].forEach(b => [60, 250].forEach(g => { const L = lum(mix(b, g)); const r = (Math.max(a, L) + .05) / (Math.min(a, L) + .05); if (r < worst) { worst = r; wb = b + '/' + g; } }));
      if (worst < 3.0) out.push({k: 'contrast', t: txt, r: +worst.toFixed(2), fg: cs.color, bg: wb}); }
    const allowed = !!el.closest('.run,.folio,.tab,.ph,[data-margin]');
    const sl = safeL * 3.7795, sr = W - safeR * 3.7795, st = top * 3.7795, sb = H - bot * 3.7795, fl = floor * 3.7795;
    for (const q of rs) {
      if (!allowed && (q.left < sl - .5 || q.right > sr + .5 || q.top < st - .5 || q.bottom > sb + .5)) {
        out.push({k: 'safe', t: txt, box: [q.left, q.top, q.right, q.bottom].map(Math.round)}); break; }
    }
    for (const q of rs) {
      const outerBad = isOuterLeft ? q.left < fl - .5 : q.right > W - fl + .5;
      if (outerBad || q.top < fl - .5 || q.bottom > H - fl + .5) { out.push({k: 'floor', t: txt, box: [q.left, q.top, q.right, q.bottom].map(Math.round)}); break; }
    }
    const pad = fs >= 32 ? 3 : 0;
    info.push([el, rs.map(q => ({l: q.left, r: q.right, t: q.top - pad, b: q.bottom + pad})), txt]);
  });
  document.querySelectorAll('.ab').forEach(el => { const st = getComputedStyle(el);
    if (st.bottom !== 'auto' && st.top !== 'auto' && el.scrollHeight - el.clientHeight > 2)
      out.push({k: 'overset', t: el.className, need: el.scrollHeight, have: el.clientHeight}); });
  for (let i = 0; i < info.length; i++) for (let j = i + 1; j < info.length; j++) {
    const [ea, ra, ta] = info[i], [eb, rb, tb] = info[j];
    if (ea.contains(eb) || eb.contains(ea)) continue;
    let hit = null;
    for (const a of ra) { for (const b of rb) { const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (ox > 1 && oy > 1) { hit = [ox, oy]; break; } } if (hit) break; }
    if (hit) out.push({k: 'overlap', t: ta + ' ∩ ' + tb, ox: +hit[0].toFixed(1), oy: +hit[1].toFixed(1)});
  }
  return out;
}"""


async def leak_check(page):
    """실제로 쓰인 글꼴 — CDP CSS.getPlatformFontsForNode. 웹 글꼴(isCustomFont)이 아닌 것이 하나라도 있으면 끼임"""
    cdp = await page.context.new_cdp_session(page)
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable')
    doc = await cdp.send('DOM.getDocument', {'depth': -1, 'pierce': True})
    used, bad = {}, []

    def walk(n):
        if n.get('nodeType') == 1 and n.get('localName') not in ('script', 'style', 'svg', 'head', 'title'):
            yield n['nodeId']
        for c in n.get('children', []) or []:
            yield from walk(c)
    for nid in walk(doc['root']):
        try:
            r = await cdp.send('CSS.getPlatformFontsForNode', {'nodeId': nid})
        except Exception:
            continue
        for f in r.get('fonts', []):
            used[f['familyName']] = used.get(f['familyName'], 0) + f['glyphCount']
            if not f.get('isCustomFont'):
                bad.append(f['familyName'])
    await cdp.detach()
    return used, sorted(set(bad))


PHOTOS = False   # sample.py --photos · check.py --photos 일 때만 합성 그림을 보인다


async def open_case(pg, name, cfg, side, fontset, reatic_dir):
    page = cfg.get('page', name)
    await pg.goto((G / 'pages' / f'{page}.html').as_uri(), wait_until='networkidle')
    await pg.evaluate("s => document.documentElement.setAttribute('data-side', s)", side)
    await pg.add_script_tag(content=JS)
    # 빈 값('')은 렌더러처럼 data-optional이 줄째 지우게 — resolve.js의 empty(선택자 안 슬롯 비움)로 넘긴다
    cfg = {**cfg, 'empty': list(cfg.get('empty', [])) + [f'[data-slot="{k}"]' for k, v in (cfg.get('text') or {}).items() if v == '']}
    await pg.evaluate("c => window.__resolve(c)", cfg)
    if cfg.get('css'):   # 렌더러가 넣는 면 값 흉내(예: 정류장 · 사진 번호 첫 값 --st0 · --ph0)
        await pg.add_style_tag(content=cfg['css'])
    if not PHOTOS:   # 견본 기본 = 사진 0(R184-3 ②) — 사진 칸은 바탕색 · 도형 · 테두리만 남는다
        await pg.add_style_tag(content='img[data-src]{visibility:hidden !important}')
    await pg.evaluate("document.fonts.ready.then(() => 1)")
    await pg.evaluate(FIT)
    await pg.wait_for_timeout(40)


async def run(args):
    names = args.names or list(CASES)
    findings, fonts_used, leaks = {}, {}, {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 794, 'height': 1123}, device_scale_factor=args.scale)
        jobs = [(name, side) for name in names for side in CASES[name].get('sides', ['L', 'R'])]
        queue = asyncio.Queue()
        for j in jobs: queue.put_nowait(j)

        async def worker():
            pg = await ctx.new_page()
            while not queue.empty():
                name, side = queue.get_nowait()
                cfg = CASES[name]
                for grow in args.grow:
                    await open_case(pg, name, cfg, side, args.fontset, args.reatic_dir)
                    if grow:
                        await pg.evaluate(GROW, grow)
                    res = await pg.evaluate(AUDIT, [side, *SAFE[side], TOP, BOT, FLOOR])
                    if res:
                        findings[f'{name}/{side}/+{grow}'] = res
                    if grow == 0:
                        if args.leak:
                            used, bad = await leak_check(pg)
                            for k, v in used.items(): fonts_used[k] = fonts_used.get(k, 0) + v
                            if bad: leaks[f'{name}/{side}'] = bad
                        if args.png:
                            out = pathlib.Path(args.png); out.mkdir(parents=True, exist_ok=True)
                            await pg.screenshot(path=str(out / f'{name}__{side}__{args.fontset}.png'))
            await pg.close()
        await asyncio.gather(*[worker() for _ in range(args.jobs)])
        await b.close()
    n = sum(len(v) for v in findings.values())
    print(f'=== garden check · fontset={args.fontset} · grow={args.grow} · cases={len(names)} · findings={n} · leaks={len(leaks)} ===')
    for k, v in sorted(findings.items()):
        kinds = {}
        for it in v: kinds.setdefault(it['k'], []).append(it)
        print(f'[{k}]')
        for kind, items in kinds.items():
            print(f'  {kind} x{len(items)}: {json.dumps(items[:4], ensure_ascii=False)[:420]}')
    if args.leak:
        print('fonts used:', json.dumps(fonts_used, ensure_ascii=False))
        for k, v in leaks.items(): print('LEAK', k, v)
    if args.json:
        pathlib.Path(args.json).write_text(json.dumps({'fontset': args.fontset, 'grow': args.grow, 'cases': names,
            'findings': findings, 'fontsUsed': fonts_used, 'leaks': leaks}, ensure_ascii=False, indent=1))
    return 1 if (n or leaks) else 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('names', nargs='*')
    ap.add_argument('--photos', action='store_true')
    ap.add_argument('--fontset', default='michroma')   # v3.1.0 한 판 — 자리만 남김
    ap.add_argument('--reatic-dir', default='')
    ap.add_argument('--grow', type=int, nargs='*', default=[0, 3, 4])
    ap.add_argument('--png', default='')
    ap.add_argument('--scale', type=float, default=1)
    ap.add_argument('--leak', action='store_true')
    ap.add_argument('--json', default='')
    ap.add_argument('--jobs', type=int, default=6)
    _a = ap.parse_args()
    PHOTOS = _a.photos
    sys.exit(asyncio.run(run(_a)))
