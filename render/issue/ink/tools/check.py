import sys; sys.dont_write_bytecode = True  # tools/ 에 __pycache__ 를 남기지 않는다
"""ink 지면 감사 (garden check.py를 ink에 맞춘 판 · v4.1.0)

garden 지면 감사 · 미리보기 — 지면 × 변형 × 좌우 × 서체판 × 렌더 PC 흉내.  README §11

  python3 tools/check.py                    # 전부 감사(OFL판). 0이어야 한다
  python3 tools/check.py --png _preview     # 미리보기 PNG도 쓴다
  python3 tools/check.py note-10 contents-long   # 고른 경우만

판정 (하나라도 있으면 실패)
  overflow  종이(794 x 1123px) 밖으로 나간 상자
  overset   위 · 아래가 모두 박힌 상자(.ab)의 내용이 상자보다 큼(판면 초과 — 종이에는 들어가도)
  safe      판면 밖 글자 — garden 판면(L: 13/18 · R: 18/13 · 위 14 · 아래 16mm). 허용: .run · .folio · .ph 안 · [data-margin]
  floor     재단 하한(바깥 · 위 · 아래 10mm) 안의 글자 — 허용 요소도 예외 없음(렌더러 상수)
  tiny      6.5pt(8.67px) 미만 글자(v4.2.2 · 6.45 → 6.5)
  over      글자가 그림 · 큰 장식 글자 위에 놓임(v4.2.2 · 일부러 얹은 곳은 data-over="ok" · data-under="ok")
  orphan    사진 없이 남은 설명 · 번호(v4.2.2 · 사진 묶음 .phg data-optional="src")
  contrast  대비 3.0 미만 — 바탕 = 상자 색 · 그라데이션 각 색 × 질감 층 최악 낱알(회색 30 · 250, 알파 11.6%). 사진 위 글자 제외
  overlap   서로 다른 글자 요소의 글자 상자(글꼴 ascent · descent 상자)가 겹침. 큰 숫자(32px 이상)가 낀 쌍은 상자 겹침을 후보로 두고
            두 요소만 따로 찍어 잉크(픽셀)가 0.5mm² 넘게 겹칠 때만 실패(ink v4.1)
  tight     data-clear="2" 상자의 글자 끝줄이 바로 아래 다른 글자와 2mm 안으로 붙음(v4.2.7 · 겹치지 않아도 걸림 · --grow 0에서만)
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
SAFE = {"L": (10, 10), "R": (10, 10)}    # ink 판면 — 좌우 13mm(대칭) · 위아래 10.5mm(쪽 머리 · 쪽 띠 자리까지). README §5
TOP, BOT, FLOOR = 10.5, 10.5, 10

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

FITBOX = r"""() => { const out = [];
  // data-fit-bottom="168mm" — 이 상자의 아래 끝이 값을 넘으면 안의 반복(data-repeat)에서 끝 항목부터 통째로 뺀다(최소 1개). 렌더러가 같은 일을 한다(README §6-4)
  document.querySelectorAll('[data-fit-bottom]').forEach(box => { const lim = parseFloat(box.dataset.fitBottom) * 96 / 25.4;
    const rep = [...box.querySelectorAll('[data-repeat]')].find(r => r.offsetParent !== null); if (!rep) return; let n = 0;
    while (box.getBoundingClientRect().bottom > lim + 0.5 && rep.children.length > 1) { rep.lastElementChild.remove(); n++; }
    out.push(n); }); return out; }"""

AUDIT = r"""([side, safeL, safeR, top, bot, floor, grown]) => {
  const W = 794, H = 1123, out = [];
  const isOuterLeft = side === 'L';
  const lum = c => { let m = c.match(/[\d.]+/g).map(Number); if (/^color\(srgb/.test(c)) m = m.map(v => v * 255);
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const rgb = c => { let m = c.match(/[\d.]+/g).map(Number); if (/^color\(srgb/.test(c)) m = m.map(v => v * 255); return m; };
  const alpha = c => { const m = c.match(/[\d.]+/g).map(Number); return /rgba|color\(/.test(c) && m.length > 3 ? m[3] : 1; };
  const bgsOf = el => { let n = el;
    while (n && n !== document.documentElement) { const cs = getComputedStyle(n);
      if (/gradient/.test(cs.backgroundImage)) { const cols = (cs.backgroundImage.match(/rgba?\([^)]+\)/g) || []).filter(v => alpha(v) > 0.05); if (cols.length) return cols; }
      const b = cs.backgroundColor; if (b && alpha(b) > 0.5) return [b]; n = n.parentElement; }
    return [getComputedStyle(document.body).backgroundColor]; };
  const GA = 0;  // ink에는 종이 질감 층이 없다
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
        if (rr - l >= 1 && b - t >= 1) rs.push({left: l, top: t, right: rr, bottom: b, width: rr - l, height: b - t}); }); });
    // v4.2.1 — Saira는 글꼴 상자(ascent 113.5% · descent 43.9%)가 숫자보다 훨씬 크다. 렌더 지표는 캔버스 그대로 두고, 감사만 숫자 높이(ascent 89.8% · descent 20.2%)로 줄여 잰다
    if (/^"?Saira/.test(own.fontFamily)) { const f = parseFloat(own.fontSize) * 0.237; rs.forEach(q => { q.top += f; q.bottom -= f; q.height = Math.max(0, q.bottom - q.top); }); }
    return rs.filter(q => q.height >= 1); };
  document.querySelectorAll('body *').forEach(el => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
    if (el.closest('.tab')) return;
    if (r.bottom > H + 0.5 || r.right > W + 0.5 || r.top < -0.5 || r.left < -0.5) {
      if (!el.closest('.ph,.bleed,.deco')) out.push({k: 'overflow', t: el.tagName + '.' + el.className, box: [r.left, r.top, r.right, r.bottom].map(Math.round)}); } });
  const info = [];
  textEls.forEach(el => { const cs = getComputedStyle(el); const fs = parseFloat(cs.fontSize); const rs = rectsOf(el);
    const txt = el.textContent.trim().slice(0, 24);
    if (fs < 8.66) out.push({k: 'tiny', t: txt, px: +fs.toFixed(2), pt: +(fs * .75).toFixed(2)});
    const onArt = !!el.closest('.ph') || rs.some(q => photos.some(p => q.left < p.right - 2 && q.right > p.left + 2 && q.top < p.bottom - 2 && q.bottom > p.top + 2));
    const blend = (() => { let n = el; while (n && n !== document.body) { if (getComputedStyle(n).mixBlendMode !== 'normal') return true; n = n.parentElement; } return false; })();
    if (!onArt && !blend && cs.opacity !== '0' && !el.closest('.deco')) { const a = lum(cs.color);
      let worst = 99, wb = '';
      // 바탕 = 글자 상자 가운데 점 아래에 실제로 깔린 것(형제 색 면 · 띠 포함 — elementsFromPoint)
      const under = new Set(); rs.forEach(q => { const x = (q.left + q.right) / 2, y = (q.top + q.bottom) / 2;
        for (const e of document.elementsFromPoint(x, y)) { const c = getComputedStyle(e);
          if (e.closest('.rules')) continue;
          if (/repeating-linear-gradient/.test(c.backgroundImage) && /transparent|rgba\(0, 0, 0, 0\)/.test(c.backgroundImage)) { if (alpha(c.backgroundColor) > 0.5) { under.add(c.backgroundColor); break; } continue; }
          if (/gradient/.test(c.backgroundImage)) { (c.backgroundImage.match(/rgba?\([^)]+\)/g) || []).filter(v => alpha(v) > 0.05).forEach(v => under.add(v)); if (alpha(c.backgroundColor) > 0.5) under.add(c.backgroundColor); break; }
          if (alpha(c.backgroundColor) > 0.5) { under.add(c.backgroundColor); break; } } });
      if (!under.size) bgsOf(el).forEach(v => under.add(v));
      [...under].forEach(b => [30, 250].forEach(g => { const L = lum(mix(b, g)); const r = (Math.max(a, L) + .05) / (Math.min(a, L) + .05); if (r < worst) { worst = r; wb = b + '/' + g; } }));
      if (worst < 3.0) out.push({k: 'contrast', t: txt, r: +worst.toFixed(2), fg: cs.color, bg: wb}); }
    const allowed = !!el.closest('.run,.folio,.ph,[data-margin],.deco');
    if (el.closest('.deco')) { info.push([el, [], txt]); return; }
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
    if (hit) {
      // ink v4.1 — 큰 숫자(32px 이상)가 낀 쌍은 글자 상자(글꼴 ascent · descent)가 실제 글자보다 훨씬 커서 후보로만 둔다.
      // 파이썬 쪽이 두 요소만 따로 찍어 **잉크(픽셀)가 실제로 겹치는지** 확인하고, 겹치면 overlap으로 올린다
      const big = Math.max(parseFloat(getComputedStyle(ea).fontSize), parseFloat(getComputedStyle(eb).fontSize)) >= 32;
      if (big) { ea.setAttribute('data-ck', 'a' + i); eb.setAttribute('data-ck', 'b' + j);
        out.push({k: 'overlap?', a: 'a' + i, b: 'b' + j, t: ta + ' ∩ ' + tb, ox: +hit[0].toFixed(1), oy: +hit[1].toFixed(1)}); }
      else out.push({k: 'overlap', t: ta + ' ∩ ' + tb, ox: +hit[0].toFixed(1), oy: +hit[1].toFixed(1)});
    }
  }
  // v4.2.1 — 글자 위를 지나는 선 · SVG(cross) · 빈 표식(emptymark) — 묶음 11b §3
  const lines = [];
  document.querySelectorAll('body *').forEach(el => { if (el.closest('svg') || el.closest('.deco,.rules,[data-cross="ok"]')) return; const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return; const r = el.getBoundingClientRect(); if (r.width < 1 && r.height < 1) return;
    const bgOn = alpha(cs.backgroundColor) > 0.3;
    if (bgOn && (r.height <= 2.5 || r.width <= 2.5) && !el.childElementCount && !el.textContent.trim()) lines.push({el, l: r.left, t: r.top, r: r.right, b: r.bottom});
    for (const S of ['Top', 'Bottom', 'Left', 'Right']) { const w = parseFloat(cs['border' + S + 'Width']);
      if (!(w > 0) || cs['border' + S + 'Style'] === 'none' || alpha(cs['border' + S + 'Color']) <= 0.3) continue;
      if (S === 'Top') lines.push({el, l: r.left, t: r.top, r: r.right, b: r.top + w}); else if (S === 'Bottom') lines.push({el, l: r.left, t: r.bottom - w, r: r.right, b: r.bottom});
      else if (S === 'Left') lines.push({el, l: r.left, t: r.top, r: r.left + w, b: r.bottom}); else lines.push({el, l: r.right - w, t: r.top, r: r.right, b: r.bottom}); } });
  const core = q => { const h = q.b - q.t; return {l: q.l + 1, r: q.r - 1, t: q.t + h * 0.22, b: q.b - h * 0.2}; };
  const svgPts = []; document.querySelectorAll('svg path, svg line, svg polyline, svg polygon, svg circle, svg ellipse').forEach(g => {
    if (g.closest('.deco,.rules,[data-cross="ok"]')) return; const cs = getComputedStyle(g); if (cs.stroke === 'none' || parseFloat(cs.strokeWidth) === 0 || cs.visibility === 'hidden') return;
    let L = 0; try { L = g.getTotalLength(); } catch (e) { return; } const m = g.getScreenCTM(); if (!m || !(L > 0)) return; const n = Math.min(400, Math.max(20, Math.ceil(L * Math.hypot(m.a, m.b) / 2)));
    for (let k = 0; k <= n; k++) { const p = g.getPointAtLength(L * k / n); svgPts.push({g, x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f}); } });
  for (const [el, rs, txt] of info) { if (!rs.length || el.closest('.deco,[data-cross="ok"]') || parseFloat(getComputedStyle(el).fontSize) >= 32) continue; let hit = null;
    for (const q0 of rs) { const q = core(q0);
      for (const ln of lines) { if (ln.el.contains(el) || el.contains(ln.el)) continue;
        if (Math.min(q.r, ln.r) - Math.max(q.l, ln.l) > 1 && Math.min(q.b, ln.b) - Math.max(q.t, ln.t) > 0) { hit = 'line ' + ln.el.tagName + ' ' + [ln.l, ln.t, ln.r, ln.b].map(Math.round).join(',') + ' q ' + [q.l, q.t, q.r, q.b].map(Math.round).join(','); break; } }
      if (hit) break;
      for (const p of svgPts) { if (p.g.closest('svg').contains(el)) continue; if (p.x > q.l && p.x < q.r && p.y > q.t && p.y < q.b) { hit = 'svg ' + p.g.tagName + ' ' + Math.round(p.x) + ',' + Math.round(p.y) + ' sv ' + [...Object.values(p.g.closest('svg').getBoundingClientRect().toJSON())].slice(0,4).map(Math.round).join(','); break; } }
      if (hit) break; }
    if (hit) out.push({k: 'cross', t: txt, by: hit}); }
  document.querySelectorAll('body *').forEach(el => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('svg')) return;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || r.width > 60 || r.height > 40) return;
    const pill = parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderTopLeftRadius) > 0 && (parseFloat(cs.paddingLeft) > 0 || el.classList.contains('ai'));
    if ((pill || el.classList.contains('ai')) && !el.textContent.trim() && !el.querySelector('img,svg')) out.push({k: 'emptymark', t: el.tagName + '.' + el.className, box: [r.left, r.top, r.right, r.bottom].map(Math.round)}); });
  // v4.2.2 — 글자가 그림 · 큰 장식 글자 위에 놓임(over) · 사진 없이 남은 설명(orphan) — 묶음 11c §1-8
  //  over: 글자 상자 안 다섯 점에서 아래로 쌓인 것(elementsFromPoint)을 보아, 불투명한 바탕을 만나기 전에 그림(img · .ph) 또는 큰 글자(60px 이상)가 깔려 있으면 걸림.
  //        일부러 얹은 글자는 [data-over="ok"](글자 쪽) · 글자를 얹어도 되는 그림은 [data-under="ok"](그림 쪽)로 뺀다
  const isUnder = e => { if (e.closest('[data-under="ok"]')) return false; const c = getComputedStyle(e); if (c.visibility === 'hidden') return false;
    if (e.tagName === 'IMG') return e.complete && e.naturalWidth > 0;
    if (e.classList.contains('ph')) return !!e.querySelector('img') && [...e.querySelectorAll('img')].some(i => i.complete && i.naturalWidth > 0 && getComputedStyle(i).visibility !== 'hidden');
    if (!(parseFloat(c.fontSize) >= 60)) return false;
    // 큰 글자는 상자가 아니라 글자 모양 둘레(글자 칸을 위아래 18%씩 줄인 것)로 본다
    return [...e.childNodes].some(n => { if (n.nodeType !== 3 || !n.textContent.trim()) return false; const r = document.createRange(); r.selectNodeContents(n);
      const sa = /^"?Saira/.test(c.fontFamily) ? parseFloat(c.fontSize) * 0.237 : 0;
      return [...r.getClientRects()].some(q => { const h = q.bottom - q.top, w = q.right - q.left; const dv = Math.max(sa, h * .18);
        return __x > q.left + w * .04 && __x < q.right - w * .04 && __y > q.top + dv && __y < q.bottom - dv; }); }); };
  let __x = 0, __y = 0;
  for (const [el, rs, txt] of info) { if (!rs.length || el.closest('.ph,.deco,[data-over="ok"],.folio,.run') || parseFloat(getComputedStyle(el).fontSize) >= 32) continue; let hit = null;
    for (const q of rs) { const pts = [[.5, .5], [.2, .3], [.8, .3], [.2, .7], [.8, .7]].map(([u, v]) => [q.l + (q.r - q.l) * u, q.t + (q.b - q.t) * v]);
      for (const [x, y] of pts) { __x = x; __y = y; for (const e of document.elementsFromPoint(x, y)) { if (e === el || el.contains(e)) continue;
          if (isUnder(e) && !e.contains(el)) { hit = (e.tagName === 'IMG' || e.classList.contains('ph')) ? 'img ' + (e.getAttribute('data-asset') || e.getAttribute('data-src') || '') : {glyph: e}; break; }
          const c = getComputedStyle(e); if (alpha(c.backgroundColor) > 0.5 || (/gradient/.test(c.backgroundImage) && !/transparent/.test(c.backgroundImage))) break; }
        if (hit) break; }
      if (hit) break; }
    if (hit && hit.glyph) { const n = (window.__ovn = (window.__ovn || 0) + 1);
      // 큰 글자 위: 상자로는 후보만 — 두 요소만 따로 찍어 잉크가 실제로 겹칠 때만 걸림(overlap?과 같은 방법)
      el.setAttribute('data-ck', 'oa' + n); if (!hit.glyph.getAttribute('data-ck')) hit.glyph.setAttribute('data-ck', 'ob' + n);
      out.push({k: 'over?', a: 'oa' + n, b: hit.glyph.getAttribute('data-ck'), t: txt + ' ∩ ' + hit.glyph.textContent.trim().slice(0, 4)}); }
    else if (hit) out.push({k: 'over', t: txt, on: hit}); }
  // v4.2.7 — tight: 겹치지는 않지만 바짝 붙은 글자(묶음 12b). 아래에 있고 가로로 겹치는 글자와의 세로 간격만 본다
  if (!grown) document.querySelectorAll('[data-clear]').forEach(box => { const need = parseFloat(box.dataset.clear) * 96 / 25.4;
    const mine = info.filter(([e]) => box.contains(e)), rest = info.filter(([e]) => !box.contains(e) && !e.closest('.deco,.folio')); let hit = null;
    for (const [, ra, ta] of mine) for (const a of ra) for (const [, rb, tb] of rest) for (const b of rb) { const gap = b.t - a.b;
      if (b.b > a.b && gap < need && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && (!hit || gap < hit.gap)) hit = {gap, t: ta + ' ↕ ' + tb}; }
    if (hit) out.push({k: 'tight', t: hit.t, mm: +(hit.gap * 25.4 / 96).toFixed(2)}); });
  //  orphan: 사진 설명 슬롯(이름에 photo · caption · takenAt)이 글자를 가졌는데, 그 사진 묶음(.phg)이나 지면에 보이는 사진이 없음
  const shown = i => i.complete && i.naturalWidth > 0 && getComputedStyle(i).visibility !== 'hidden';
  const pagePhotos = [...document.querySelectorAll('img[data-src]')].filter(shown).length;
  document.querySelectorAll('[data-slot]').forEach(el => { if (el.tagName === 'IMG' || !el.textContent.trim() || el.closest('.ph')) return;
    if (!/photo[\w\[\]]*\.(takenAt|placeName|caption|seq)|photo(caption|seq)|photos?\[\d*\]\.seq/i.test(el.dataset.slot)) return; const g = el.closest('.phg');
    const ok = g ? [...g.querySelectorAll('img')].some(shown) : pagePhotos > 0;
    if (!ok) out.push({k: 'orphan', t: el.textContent.trim().slice(0, 24), slot: el.dataset.slot}); });
  document.querySelectorAll('.phg').forEach(g => { if (![...g.querySelectorAll('img')].some(shown) && g.textContent.trim())
    out.push({k: 'orphan', t: g.textContent.trim().slice(0, 24), slot: '.phg'}); });
  return out;
}"""


INK_SOLO = r"""([a, b]) => { let st = document.getElementById('__solo'); if (!st) { st = document.createElement('style'); st.id = '__solo'; document.head.appendChild(st); }
  const hide = '*{color:transparent !important;-webkit-text-stroke:0 !important;text-shadow:none !important} svg text{fill:transparent !important} img,svg,.ph,[style*="background"]{visibility:hidden !important}';
  const show = s => s ? `[data-ck="${s}"]{color:#000 !important;visibility:visible !important}` : '';
  st.textContent = hide + show(a) + show(b); }"""


async def ink_overlap(pg, cand):
    """후보 쌍마다 두 글자 요소를 따로 찍어 잉크가 겹친 넓이(mm²)를 잰다. 0.5mm² 넘으면 겹침"""
    import io
    from PIL import Image, ImageChops
    out = []
    for c in cand:
        shots = []
        for sel in ((c['a'], None), (None, c['b'])):
            await pg.evaluate(INK_SOLO, list(sel))
            shots.append(Image.open(io.BytesIO(await pg.screenshot())).convert('L').point(lambda v: 255 if v < 160 else 0))
        both = ImageChops.multiply(*shots)
        px = sum(1 for v in (both.get_flattened_data() if hasattr(both, 'get_flattened_data') else both.getdata()) if v)
        mm2 = px * (25.4 / 96) ** 2
        if mm2 > 0.5:
            out.append({'k': 'overlap', 't': c['t'], 'ink_mm2': round(mm2, 2)})
    await pg.evaluate("() => { const s = document.getElementById('__solo'); if (s) s.remove(); }")
    return out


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


async def open_case(pg, name, cfg, side, fontset, reatic_dir):
    page = cfg.get('page', name)
    await pg.goto((G / 'pages' / f'{page}.html').as_uri(), wait_until='networkidle')
    # v4.2.3(PE 11d) — 견본 사진(images/sample)은 저장소에 없다. 사진 칸(img[data-src])이 안 열리면 회색 자리 그림으로 바꿔 끼운다:
    # 렌더러에는 그달 사진이 들어오므로, 사진이 없는 저장소에서 돌려도 '사진 없이 남은 설명(orphan)'이 거짓으로 걸리지 않게. 사진 0인 경우는 cfg.src로 따로 잰다
    await pg.evaluate("""async () => { const PH = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#9a9a9a"/></svg>');
      const bad = [...document.images].filter(im => !im.complete || !im.naturalWidth);
      await Promise.all(bad.map(im => im.hasAttribute('data-src') ? new Promise(r => { im.onload = im.onerror = r; im.src = PH; }) : (im.style.visibility = 'hidden', 0))); }""")
    await pg.evaluate("s => document.documentElement.setAttribute('data-side', s)", side)
    await pg.add_script_tag(content=JS)
    # 빈 값('')은 렌더러처럼 data-optional이 줄째 지우게 — resolve.js의 empty(선택자 안 슬롯 비움)로 넘긴다
    cfg = {**cfg, 'empty': list(cfg.get('empty', [])) + [f'[data-slot="{k}"]' for k, v in (cfg.get('text') or {}).items() if v == '']}
    await pg.evaluate("c => window.__resolve(c)", cfg)
    # ink 미리보기 — 반복 안 data-width 값을 항목마다 다르게(렌더러는 항목 값대로 넣는다): cfg.widthSeq = {이름: [값, ...]}
    # 미리보기 — 같은 이름 슬롯에 항목마다 다른 값(textSeq) · 줄바꿈 있는 값(html). 렌더러는 데이터대로 넣는다
    if cfg.get('textSeq') or cfg.get('html'):
        await pg.evaluate("([seq, one]) => { for (const [k, vs] of Object.entries(seq || {})) [...document.querySelectorAll(`[data-slot=\"${k}\"]`)].forEach((e, i) => { if (vs[i] != null) e.innerHTML = vs[i]; });"
                          " for (const [k, v] of Object.entries(one || {})) document.querySelectorAll(`[data-slot=\"${k}\"]`).forEach(e => { e.innerHTML = v; }); }", [cfg.get('textSeq'), cfg.get('html')])
    # v4.2.6 — 반복 문법이 없는 칸(겹친 원의 항목)은 렌더러가 만든 HTML을 흉내 내어 넣는다: cfg.dom = {선택자: innerHTML}
    if cfg.get('dom'):
        await pg.evaluate("(d) => { for (const [k, v] of Object.entries(d)) document.querySelectorAll(k).forEach(e => { e.innerHTML = v; }); }", cfg['dom'])
    if cfg.get('widthSeq'):
        await pg.evaluate("(seq) => { for (const [k, vs] of Object.entries(seq)) [...document.querySelectorAll(`[data-width=\"${k}\"]`)].forEach((e, i) => { if (vs[i] != null) e.style.width = vs[i] + '%'; }); }", cfg['widthSeq'])
    await pg.evaluate("document.fonts.ready.then(() => 1)")
    await pg.evaluate(FIT)
    await pg.wait_for_timeout(40)


async def run(args):
    names = args.names or list(CASES)
    findings, fonts_used, leaks = {}, {}, {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 794, 'height': 1123}, device_scale_factor=args.scale)
        if args.fontset == 'reatic':
            # 서체판 링크 한 줄을 바꾼 것과 같다 — fonts-ofl.css 요청에 fonts-reatic.css를 돌려준다. REATIC 5개는 fonts/에 있어야 한다(허락 뒤)
            css = (G / 'fonts-reatic.css').read_text(encoding='utf-8')
            await ctx.route('**/fonts-ofl.css', lambda route: route.fulfill(body=css, content_type='text/css'))
            if args.reatic_dir:   # fonts/에 넣지 않고 다른 폴더에서 가져올 때(느림)
                rd = pathlib.Path(args.reatic_dir)
                await ctx.route('**/fonts/REATIC-*.otf', lambda route: route.fulfill(path=str(rd / route.request.url.rsplit('/', 1)[1]), content_type='font/otf'))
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
                    fitted = await pg.evaluate(FITBOX)  # v4.2.2 — 높이로 싣기(R190-6): 렌더러처럼 넘치는 항목을 끝에서부터 통째로 뺀다
                    res = await pg.evaluate(AUDIT, [side, *SAFE[side], TOP, BOT, FLOOR, bool(grow)])
                    cand = [r for r in res if r['k'] == 'overlap?']
                    ov = [r for r in res if r['k'] == 'over?']
                    res = [r for r in res if r['k'] not in ('overlap?', 'over?')] + (await ink_overlap(pg, cand) if cand else [])
                    if ov:
                        res += [{**r, 'k': 'over'} for r in await ink_overlap(pg, ov)]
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
    print(f'=== ink check · fontset={args.fontset} · grow={args.grow} · cases={len(names)} · findings={n} · leaks={len(leaks) if args.leak else "not run"} ===')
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
    ap.add_argument('--fontset', default='ink', choices=['ink'])
    ap.add_argument('--reatic-dir', default='')
    ap.add_argument('--grow', type=int, nargs='*', default=[0, 3, 4])
    ap.add_argument('--png', default='')
    ap.add_argument('--scale', type=float, default=1)
    ap.add_argument('--leak', action=argparse.BooleanOptionalAction, default=True)  # v4.2.2: 기본으로 켬 · 끄려면 --no-leak
    ap.add_argument('--json', default='')
    ap.add_argument('--jobs', type=int, default=6)
    sys.exit(asyncio.run(run(ap.parse_args())))
