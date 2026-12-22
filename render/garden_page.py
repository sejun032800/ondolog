"""garden 틀(`render/issue/garden/`)의 렌더러 일 (위임 m20-h3 ① 1 ~ 7 · garden README §2 · §12 · ROADMAP R181-6 · R181-7 · R181-11 · R182-5).

지금 판(v2.2.0) 길은 이 모듈을 부르지 않는다 - garden 테마 호만(`render_issue`가 `composition.theme == 'garden'`일 때). 네트워크 0.

  1 지면 검사 - 판면은 테마 값(`measure.json theme.safePx[L/R]`), 재단 하한 10mm는 렌더러 상수(허용 요소 포함 모든 글자),
    6.45pt 미만 글자 = 실패, 대비는 질감 층 최악 낱알(`theme.grain`)을 섞은 바탕. 판정 JS는 디자인 `tools/check.py`의 `AUDIT`을 그대로 읽는다
  2 쪽 짝 - `html[data-side]`(compose가 정한 `PageSpec.side`) · 오프너 꼴은 compose(`spread_opener`)
  4 `data-fit` - 고정 글자(표지 · 활자 표지 ONDOLOG · 목차 CONTENTS)만. 렌더러가 재서 `font-size` · `letter-spacing`을 인라인으로 쓴다(R181-7)
  5 서체 링크 - v3.1.0은 서체 CSS가 `fonts.css` 하나(R184-1 · H3b ①). 서체판 고르기(OFL · REATIC)는 없앴다 - 틀 링크가 `fonts.css`가 아니면 멈춘다
  H3b 서식 span(README §12 "서식만 하는 일" · 값은 그대로) · 표제 줄 나누기 + 마지막 줄 `.ac`(R184-5 ① ②) · 목차 줄 열쇠 · 사진 없는 코너 원(④) ·
       목차 "N CORNERS + 1 SUPPLEMENT"(R185-3 (가)) · 면 첫 번호 `--st0` · `--ph0` · 발행 노트 std → dense(렌더러가 재서)
  끼임 검사 - 실제로 쓰인 글꼴이 웹 글꼴이 아니면(시스템 대체 서체) 실패(R181-11 · CDP `CSS.getPlatformFontsForNode`)
"""

from __future__ import annotations

import ast
import json
import re
import sys
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
GARDEN_DIR = HERE / 'issue' / 'garden'
GARDEN_PAGES_DIR = GARDEN_DIR / 'pages'
GARDEN_TOOLS_DIR = GARDEN_DIR / 'tools'
GARDEN_MEASURE = GARDEN_DIR / 'measure.json'
# 작업 폴더로 복사하는 것 - 견본 그림(images/) · 도구는 복사하지 않는다. 질감(textures/)은 garden.css가 상대 경로로 읽는다
GARDEN_ASSETS = ('garden.css', 'fonts.css', 'fonts', 'textures')
FONTSET = 'fonts.css'   # H3b ① - v3.1.0 서체 CSS 한 개(Michroma 공식 판 · OFL 1.1)
FLOOR_MM = 10                   # 1 - 재단 안전 하한(렌더러 상수 · 테마와 무관 · 허용 요소도 예외 없음)
TINY_PT = 6.45                  # 1 - garden 최소 활자(실패)
PX_PER_MM = 96 / 25.4
SIDES = ('L', 'R')


class GardenError(Exception):
    """garden 지면을 만들 수 없다 - 호출부가 렌더를 멈춘다."""


# ---------------------------------------------------------------------------
# 2 · 5 - 채운 HTML에 쪽 짝 · 서체판
# ---------------------------------------------------------------------------

def set_side(html: str, side: Any) -> str:
    """`<html data-side>` 값을 쪽 짝으로. 틀에 자리가 없거나 짝이 L · R이 아니면 멈춘다(틀 기본값은 견본용)."""
    if side not in SIDES:
        raise GardenError(f'쪽 짝이 L · R이 아니다 ({side!r})')
    out, n = re.subn(r'(<html\b[^>]*\bdata-side=")[^"]*(")', rf'\g<1>{side}\g<2>', html, count=1)
    if n != 1:
        raise GardenError('지면에 <html data-side>가 없다')
    return out


def check_fontset(html: str) -> str:
    """H3b ① - `<link data-fontset>`가 하나이고 `../fonts.css`인지만 본다(바이트 그대로 돌려줌). 아니면 멈춘다(서체판 바꿔 끼우기 0)."""
    tags = list(re.finditer(r'<link\b[^>]*\bdata-fontset\b[^>]*>', html))   # 채운 뒤에는 속성 차례가 바뀐다(BeautifulSoup) - 태그째 찾는다
    if len(tags) != 1:
        raise GardenError(f'지면에 서체 링크(<link data-fontset>)가 하나가 아니다 ({len(tags)})')
    if f'href="../{FONTSET}"' not in tags[0].group(0):
        raise GardenError(f'서체 링크가 ../{FONTSET}가 아니다 - v3.1.0 틀이 아니다')
    return html


# ---------------------------------------------------------------------------
# 4 - data-fit (고정 글자만 · 렌더러가 재서 쓴다)
# ---------------------------------------------------------------------------

# 디자인 `tools/check.py` FIT과 같은 셈(한 줄로 두고 상자 폭에 맞는 크기 · --fit-max 넘으면 상한 + 남는 폭을 글자 수로 나눈 자간).
# 다른 점: 값을 돌려받아 HTML에 인라인으로 쓴다(PDF · 검사 · 쪽 그림이 같은 값을 본다)
FIT_JS = r"""() => { const out = []; document.querySelectorAll('[data-fit]').forEach(el => {
  el.style.whiteSpace = 'nowrap'; el.style.display = 'block'; el.style.letterSpacing = '0px';
  const box = el.getBoundingClientRect().width; const r = document.createRange(); r.selectNodeContents(el);
  const fs = parseFloat(getComputedStyle(el).fontSize); const w = r.getBoundingClientRect().width;
  const max = parseFloat(getComputedStyle(el).getPropertyValue('--fit-max')) * 96 / 72 || 1e9;
  let size = fs * box / w * 0.995; let ls = 0;
  if (size > max) { size = max; el.style.fontSize = size + 'px'; const w2 = r.getBoundingClientRect().width; const n = el.textContent.trim().length;
    ls = (box * 0.995 - w2) / n; }
  out.push({text: el.textContent.trim(), px: +size.toFixed(2), ls: +ls.toFixed(2), box: +box.toFixed(1)}); }); return out; }"""
FIT_TAG_RE = re.compile(r'<[a-zA-Z][^>]*\bdata-fit\b[^>]*>')


def fit_style(px: float, ls: float) -> str:
    return f'white-space:nowrap;display:block;font-size:{px:.2f}px;letter-spacing:{ls:.2f}px'


def write_fit(html: str, values: list) -> str:
    """`data-fit` 요소마다 잰 값을 인라인 `style`로(차례대로). 수가 다르거나 이미 style이 있으면 멈춘다(틀이 바뀜)."""
    tags = list(FIT_TAG_RE.finditer(html))
    if len(tags) != len(values):
        raise GardenError(f'data-fit 자리와 잰 값의 수가 다르다 ({len(tags)} != {len(values)})')
    out, last = [], 0
    for m, v in zip(tags, values):
        tag = m.group(0)
        if re.search(r'\sstyle=', tag):
            raise GardenError('data-fit 요소에 style이 이미 있다 - 틀이 바뀌었으면 이 일을 다시 본다')
        out.append(html[last:m.start()])
        out.append(tag[:-1].rstrip('/') + f' style="{fit_style(v["px"], v["ls"])}">')
        last = m.end()
    out.append(html[last:])
    return ''.join(out)


# H3b ① - 표제가 낱말 5개 이상이면 balance 그대로 두고 **마지막 줄을 재서** `.ac`로 감싼다(R184-5 ①). 글자(<br> = 1자)의 위치마다 줄 위끝을
# 재서 마지막 줄 첫 글자 차례를 돌려준다 - 감싸기는 파이썬(`garden_format.wrap_last_line`)이 HTML에 한다(색만 바뀌어 줄바꿈은 그대로)
AC_JS = r"""() => [...document.querySelectorAll('[data-ac-measure]')].map(el => {
  const units = []; const walk = n => { n.childNodes.forEach(k => { if (k.nodeType === 3) { for (let i = 0; i < k.data.length; i++) units.push([k, i]); }
    else if (k.nodeName === 'BR') units.push([null, 0]); else walk(k); }); }; walk(el);
  const r = document.createRange(); const tops = units.map(([k, i]) => { if (!k || !k.data[i].trim()) return null;
    r.setStart(k, i); r.setEnd(k, i + 1); const b = r.getClientRects(); return b.length ? b[0].top : null; });
  const last = Math.max(...tops.filter(t => t !== null)); let start = tops.findIndex(t => t !== null && Math.abs(t - last) < 2);
  while (start > 0 && units[start - 1][0] && !units[start - 1][0].data[units[start - 1][1]].trim()) start--;   // 줄 앞 공백도 그 줄
  return start; })"""
# H3b ④ - 발행 노트 std → dense: std(시안)로 그려 위 · 아래가 박힌 상자(.ab)가 넘치면 dense(README §12 · measure.json forms.rule). 판정은 디자인 AUDIT overset과 같다
OVERSET_JS = r"""() => [...document.querySelectorAll('.ab')].filter(el => { const st = getComputedStyle(el);
  return st.bottom !== 'auto' && st.top !== 'auto' && el.scrollHeight - el.clientHeight > 2; }).map(el => el.className)"""
NOTE_STD = '<i data-variant="std"></i>'
NOTE_DENSE = '<i class="dense" data-variant="dense"></i>'


def wrap_measured_titles(html: str, starts: list) -> str:
    from bs4 import BeautifulSoup
    import garden_format
    soup = BeautifulSoup(html, 'html.parser')
    els = soup.find_all(attrs={garden_format.AC_MEASURE: True})
    if len(els) != len(starts):
        raise GardenError(f'표제 마지막 줄 자리와 잰 값의 수가 다르다 ({len(els)} != {len(starts)})')
    for el, start in zip(els, starts):
        if not isinstance(start, int) or start < 0 or not garden_format.wrap_last_line(el, soup, start):
            raise GardenError('표제 마지막 줄을 찾지 못했다')
        del el[garden_format.AC_MEASURE]
    return str(soup)


def apply_fit(page_files: list, viewport: dict) -> list:
    """작업 폴더의 garden 지면 중 렌더러가 재야 하는 것만 열어 재고 HTML에 쓴다. 결과: [{file, fits?, acLines?, noteForm?}] - 보고용.
      `data-fit`(고정 글자 · R181-7) · H3b 표제 마지막 줄 `.ac`(낱말 5개 이상) · H3b 발행 노트 std / dense."""
    def needs(text: str) -> bool:
        return 'data-fit' in text or 'data-ac-measure' in text or NOTE_STD in text
    targets = [f for f in page_files if needs(f.read_text(encoding='utf-8'))]
    if not targets:
        return []
    from playwright.sync_api import sync_playwright
    report = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_context(viewport=viewport).new_page()

            def load(f: Path) -> None:
                page.goto(f.as_uri(), wait_until='networkidle')
                page.evaluate('document.fonts.ready.then(() => true)')
            for f in targets:
                row: dict = {'file': f.name}
                html = f.read_text(encoding='utf-8')
                if NOTE_STD in html:
                    load(f)
                    if page.evaluate(OVERSET_JS):
                        html = html.replace(NOTE_STD, NOTE_DENSE, 1)
                        f.write_text(html, encoding='utf-8', newline='\n')
                        row['noteForm'] = 'dense'
                    else:
                        row['noteForm'] = 'std'
                if 'data-ac-measure' in html:
                    load(f)
                    starts = page.evaluate(AC_JS)
                    html = wrap_measured_titles(html, starts)
                    f.write_text(html, encoding='utf-8', newline='\n')
                    row['acLines'] = len(starts)
                if 'data-fit' in html:
                    load(f)
                    values = page.evaluate(FIT_JS)
                    f.write_text(write_fit(html, values), encoding='utf-8', newline='\n')
                    row['fits'] = [{'text': v['text'], 'pt': round(v['px'] * 0.75, 1), 'lsPx': v['ls']} for v in values]
                report.append(row)
        finally:
            browser.close()
    return report


# ---------------------------------------------------------------------------
# 1 - 지면 검사(garden) · 끼임 검사
# ---------------------------------------------------------------------------

def _check_source() -> str:
    return (GARDEN_TOOLS_DIR / 'check.py').read_text(encoding='utf-8')


def designer_audit_js() -> str:
    """디자인 `tools/check.py`의 `AUDIT`(판정 JS)을 그대로 읽는다 - 고치지 않는다. 없으면 멈춘다(검사 없이 garden을 내보내지 않는다)."""
    m = re.search(r'AUDIT\s*=\s*r"""(.*?)"""', _check_source(), re.DOTALL)
    if not m:
        raise GardenError('garden 검사 JS(tools/check.py AUDIT)를 찾을 수 없다')
    return m.group(1)


def designer_constants() -> dict:
    """디자인 도구의 판면 상수(mm) - 렌더러 값(measure.json)과 대조할 때만."""
    src = _check_source()
    safe = ast.literal_eval(re.search(r'^SAFE\s*=\s*(\{[^\n]*\})', src, re.M).group(1))
    top, bot, floor = ast.literal_eval(re.search(r'^TOP,\s*BOT,\s*FLOOR\s*=\s*([^\n#]*)', src, re.M).group(1))
    return {'safe': safe, 'top': top, 'bot': bot, 'floor': floor}


def theme_values(measure: dict | None = None) -> dict:
    """measure.json `theme` - 판면 px(L · R) · 질감 최대 덮음. 값이 빠졌으면 멈춘다(기본값으로 메우지 않는다)."""
    m = measure if measure is not None else json.loads(GARDEN_MEASURE.read_text(encoding='utf-8'))
    th = m.get('theme') if isinstance(m, dict) else None
    try:
        safe = {s: {k: float(th['safePx'][s][k]) for k in ('left', 'right', 'top', 'bottom')} for s in SIDES}
        grain = float(th['grain']['effectiveMax'])
    except (TypeError, KeyError, ValueError):
        raise GardenError('garden measure.json에 theme.safePx · theme.grain.effectiveMax가 없다') from None
    return {'safePx': safe, 'grainAlpha': grain}


def audit_args(side: str, theme: dict) -> list:
    """디자인 AUDIT의 인자 [side, 왼쪽mm, 오른쪽mm, 위mm, 아래mm, 하한mm] - 판면은 measure.json px에서(mm = px / 3.7795), 하한은 렌더러 상수."""
    s = theme['safePx'][side]
    w, h = 794, 1123
    return [side, s['left'] / PX_PER_MM, (w - s['right']) / PX_PER_MM, s['top'] / PX_PER_MM, (h - s['bottom']) / PX_PER_MM, FLOOR_MM]


def audit_js_with_grain(js: str, grain_alpha: float) -> str:
    """질감 덮음 값을 measure.json `theme.grain.effectiveMax`로(디자인 JS의 `26 / 255 * 0.9` = 0.0918과 같은 값이어야 한다 - v3.1.0)."""
    out, n = re.subn(r'const GA = [^;]*;', f'const GA = {grain_alpha!r};', js, count=1)
    if n != 1:
        raise GardenError('garden 검사 JS에 질감 덮음(GA) 자리가 없다')
    return out


def audit_garden(page: Any, side: str, theme: dict, audit_js: str) -> list:
    """열린 garden 지면 하나. 결과 종류: overflow · overset · safe · floor · tiny(6.45pt 미만 - hard) · contrast · overlap(글자 상자 · 큰 숫자 ±3px)."""
    page.evaluate('document.fonts.ready.then(() => true)')
    found = page.evaluate(audit_js_with_grain(audit_js, theme['grainAlpha']), audit_args(side, theme))
    for f in found:
        if f.get('k') == 'tiny':
            f['hard'] = True   # garden - 6.45pt 미만은 실패(지금 판 7.2px 기록과 다르다)
    return found


def leak_check(page: Any) -> dict:
    """실제로 쓰인 글꼴(CDP). 웹 글꼴(`isCustomFont`)이 아닌 것이 있으면 끼임. 결과 {'used': {이름: 글자 수}, 'leaks': [이름]}."""
    cdp = page.context.new_cdp_session(page)
    try:
        cdp.send('DOM.enable')
        cdp.send('CSS.enable')
        doc = cdp.send('DOM.getDocument', {'depth': -1, 'pierce': True})
        used: dict = {}
        bad: set = set()
        stack = [doc['root']]
        while stack:
            n = stack.pop()
            if n.get('nodeType') == 1 and n.get('localName') not in ('script', 'style', 'svg', 'head', 'title'):
                try:
                    r = cdp.send('CSS.getPlatformFontsForNode', {'nodeId': n['nodeId']})
                except Exception:   # noqa: BLE001 - 글자가 없는 노드
                    r = {}
                for f in r.get('fonts', []):
                    used[f['familyName']] = used.get(f['familyName'], 0) + f['glyphCount']
                    if not f.get('isCustomFont'):
                        bad.add(f['familyName'])
            stack.extend(reversed(n.get('children') or []))
    finally:
        cdp.detach()
    return {'used': dict(sorted(used.items())), 'leaks': sorted(bad)}


def compare_with_designer(page: Any, side: str, audit_js: str, mine: list) -> dict:
    """같은 지면에서 디자인 상수(check.py SAFE · TOP · BOT · FLOOR mm)로 돈 결과와 렌더러 값(measure.json px)으로 돈 결과가 같은가."""
    c = designer_constants()
    theirs = page.evaluate(audit_js, [side, *c['safe'][side], c['top'], c['bot'], c['floor']])
    norm = lambda fs: sorted(json.dumps({k: v for k, v in f.items() if k != 'hard'}, ensure_ascii=False, sort_keys=True) for f in fs)  # noqa: E731
    a, b = norm(mine), norm(theirs)
    return {'ran': True, 'same': a == b, 'mine': len(a), 'design': len(b),
            'onlyMine': [x for x in a if x not in b][:5], 'onlyDesign': [x for x in b if x not in a][:5]}
