"""ink 틀(`render/issue/ink/`)의 렌더러 일 (위임 m20-i1 가-2 ① ② ⑩ ⑫ · 가-4). 지금 판 · garden 길은 이 모듈을 부르지 않는다. 네트워크 0.

  1 채우기    `html[data-side]`만 쪽 짝으로 바꾼다(`data-native`는 건드리지 않는다). 변형은 `ink_compose`가 정한 이름(`computed._variants`)
  2 재서 정하기 `settle` - 지면을 그려 재야 아는 것(다정한 말들 높이 · 우리 사이 long · 정류장 · 게스트 grid · 리그 compact)을 정하고 **다시 짠다**.
              그래서 쪽 수 · 목차 · 발행 노트의 수가 늘 실린 것과 같다
  3 사진      칸 × 디지털 DPI JPEG(메타 0). 표지는 SVG `<image href>`. 틀 그림(`assets/`)은 작업 폴더 사본만 놓인 크기 300DPI로 줄인다
  4 검사      디자인 `tools/check.py`의 AUDIT · FITBOX · 잉크 겹침 JS를 그대로 읽는다. **하나라도 걸리면 그 호는 멈춘다**(지금 판처럼 기록만 하는 종류 0)
"""

from __future__ import annotations

import io
import re
import sys
from pathlib import Path
from typing import Any, Callable, Optional

sys.dont_write_bytecode = True

from bs4 import BeautifulSoup, NavigableString  # noqa: E402

import ink_placement as placing  # noqa: E402
import ink_slots  # noqa: E402
import ink_text  # noqa: E402
import measured  # noqa: E402
from slot_fill import optional_times  # noqa: E402
from facts import as_list  # noqa: E402
from garden_page import GardenError, leak_check, set_side  # noqa: E402  (R186-1 - 같은 일은 한 벌)

HERE = Path(__file__).resolve().parent
INK_THEME = 'ink'
INK_DIR = HERE / 'issue' / 'ink'
INK_PAGES_DIR = INK_DIR / 'pages'
INK_ASSETS = ('ink.css', 'fonts-ink.css', 'fonts', 'assets')   # 작업 폴더로 복사하는 것 전부 - 견본(images/) · 도구 · 문서 0
AUDIT_ARGS = (10, 10, 10.5, 10.5, 10)   # 디자인 check.py SAFE · TOP · BOT · FLOOR(mm) - 시험이 대조한다
EXTRA_KINDS = ('broken-image', 'clipped', 'hidden')
LAYOUT_KINDS = frozenset({'overflow', 'overset', 'safe', 'floor', 'overlap', 'over', 'cross', 'clipped'})   # 재서 정하기가 받는 종류(자리가 모자라 생기는 것)
SETTLE_STEMS = frozenset({'sweet-words', 'interview', 'da-opener', 'da-stops', 'da-night', 'da-close', 'colophon-errata', 'guest-open', 'guest-q', 'guest-q-b', 'league-report', 'dna-hearts',
                           'tm-opener', 'tm-story', 'tm-story-dark', 'tm-story-pair'})
MAX_SETTLE = 12
ASSET_DPI = 300
OVERLAP_MM2 = 0.5
SPONSOR_PREFIX = 'sponsor-'   # 작업 폴더의 협찬 로고 이름 앞 - 두 사람의 사진과 가른다
MM_PER_PX = 25.4 / 96


class InkError(Exception):
    """ink 지면을 만들 수 없다 - 호출부가 렌더를 멈춘다."""


# ---------------------------------------------------------------------------
# 디자인 검사 JS - 고치지 않고 읽는다
# ---------------------------------------------------------------------------

def tool_js(name: str) -> str:
    src = (INK_DIR / 'tools' / 'check.py').read_text(encoding='utf-8')
    m = re.search(rf'^{name}\s*=\s*r"""(.*?)"""', src, re.DOTALL | re.M)
    if not m:
        raise InkError(f'ink 검사 JS(tools/check.py {name})를 찾을 수 없다')
    return m.group(1)


def ink_overlap(page: Any, solo_js: str, cand: list) -> list:
    """디자인 `ink_overlap`과 같은 셈 - 두 요소만 따로 찍어 잉크가 0.5mm² 넘게 겹치는 쌍만. (그림은 배율 1로 찍는다)"""
    from PIL import Image, ImageChops
    out = []
    for c in cand:
        shots = []
        for pair in ((c['a'], None), (None, c['b'])):
            page.evaluate(solo_js, list(pair))
            shots.append(Image.open(io.BytesIO(page.screenshot(scale='css'))).convert('L').point(lambda v: 255 if v < 160 else 0))
        mm2 = ImageChops.multiply(*shots).histogram()[255] * MM_PER_PX ** 2
        if mm2 > OVERLAP_MM2:
            out.append({**{k: v for k, v in c.items() if k not in ('a', 'b')}, 'ink_mm2': round(mm2, 2)})
    page.evaluate("() => { const s = document.getElementById('__solo'); if (s) s.remove(); }")
    return out


def audit_ink(page: Any, side: str, js: dict, extra_js: str) -> list:
    """열린 ink 지면 하나 - 디자인 검사 + 깨진 그림 · 잘림 · 숨김. 후보(`overlap?` · `over?`)는 잉크로 확인해 올린다."""
    page.evaluate('document.fonts.ready.then(() => true)')
    found = page.evaluate(js['AUDIT'], [side, *AUDIT_ARGS])
    out = [f for f in found if f['k'] not in ('overlap?', 'over?')]
    for kind in ('overlap', 'over'):
        cand = [f for f in found if f['k'] == kind + '?']
        if cand:
            out += [{**f, 'k': kind} for f in ink_overlap(page, js['INK_SOLO'], cand)]
    # `hidden`의 지면 뿌리(.pg)는 뺀다 - 큰 장식 글자(.deco)가 종이 밖으로 나가는 틀의 꼴이다. 글자가 종이를 넘는 것은 디자인 검사 `overflow`가 본다
    return out + [f for f in page.evaluate(extra_js) if f['k'] in EXTRA_KINDS and not (f['k'] == 'hidden' and 'pg' in str(f.get('cls')).split())]


def _scripts() -> tuple:
    from page_audit import EXTRA_JS
    return {k: tool_js(k) for k in ('AUDIT', 'FITBOX', 'INK_SOLO')}, EXTRA_JS


# ---------------------------------------------------------------------------
# 채우기
# ---------------------------------------------------------------------------

def choose(spec: Any, names: frozenset) -> str:
    hit = [v for v in spec.computed.get('_variants', ()) if v in names]
    if len(hit) != 1:
        raise InkError(f'변형을 고를 수 없다 ({spec.stem}: {sorted(names)})')
    return hit[0]


# 글자마다 줄을 바꾸는 칸(`word-break: break-all`)에서 갈라지면 안 되는 덩어리 - 숫자와 바로 뒤의 세는 말("12월" · "40분"), 이어진 로마자 낱말
KEEP_WHOLE = re.compile(r"[A-Za-z0-9]+(?:['’.,:&_-][A-Za-z0-9]+)*(?:(?<=\d)(?:시간|개월|주년|주일|학년|호선|퍼센트|[가-힣%℃]))?")
KEEP_WHOLE_MAX = 24   # 이보다 길면 칸보다 넓을 수 있어 묶지 않는다


def keep_whole(soup: BeautifulSoup) -> None:
    """그런 칸의 글자를 덩어리마다 줄바꿈 금지로 싼다. 글자는 바꾸지 않는다."""
    for el in soup.select('[style*="word-break: break-all"]'):
        for node in [n for n in el.find_all(string=True) if KEEP_WHOLE.search(n)]:
            at, out, text = 0, [], str(node)
            for m in KEEP_WHOLE.finditer(text):
                if not 1 < len(m.group()) <= KEEP_WHOLE_MAX:
                    continue
                whole = soup.new_tag('span', style='white-space: nowrap')
                whole.string = m.group()
                out += [NavigableString(text[at:m.start()]), whole]
                at = m.end()
            if out:
                node.replace_with(*[x for x in (*out, NavigableString(text[at:])) if str(x)])


def fill_page(spec: Any, templates: dict) -> str:
    if spec.stem not in templates:
        raise InkError(f'지면 HTML이 없다 ({spec.stem})')
    try:
        html = ink_slots.fill_ink(optional_times(templates[spec.stem], spec.stem, spec.corner, spec.computed), spec.corner, spec.computed, spec.bind, chooser=lambda names, _scope: choose(spec, names), widths=spec.widths)
        html = set_side(html, spec.side)
    except (ink_slots.InkSlotError, GardenError) as e:
        raise InkError(f'ink 지면을 채울 수 없다 ({spec.stem}): {e}') from None
    soup = BeautifulSoup(html, 'html.parser')
    for img in soup.select('img[data-src]'):
        img['alt'] = ''   # 틀의 alt는 견본 사진을 설명한다 - 두 사람의 사진에 남의 설명을 달지 않는다
    place_photos(soup, spec)
    twice = ink_text.drop_repeats(soup, templates[spec.stem], spec.computed.get('_people') or [], (spec.corner or {}).get('payload'))
    if twice:
        raise InkError(f'한 지면에 같은 문장이 두 번 있다 ({spec.stem}): {twice}')
    keep_whole(soup)
    if spec.computed.get('_leadByCode'):   # 틀은 여는 글에 늘 AI 표시를 단다 - 코드가 만든 글이면 뗀다
        for el in soup.select('[data-slot="@da.lead"] [data-const]'):
            el.decompose()
    if spec.stem.startswith('guest-') and not spec.corner['payload'].get('cheers'):   # 응원이 없는 면 - 틀의 고정 제목("응원의 한마디")만 남지 않게
        for el in soup.select('[data-const]'):
            if el.get_text().startswith('TO THE TWO OF YOU'):
                el.parent.decompose()
                break
    ink_text.add_emoji_font(soup)
    return str(soup)


def place_photos(soup: BeautifulSoup, spec: Any) -> None:
    """배치가 정한 자르는 위치 - `object-position`을 바꾸거나 더한다. 표지는 SVG라 사진 상자의 네 수. `da-stops`는 사진 수에 맞춘 칸 높이."""
    crops = spec.computed.get('_crops') or {}
    for img in soup.select('img[data-src]'):
        at = crops.get(img.get('src'))
        if at is None:
            continue
        rest = [x.strip() for x in (img.get('style') or '').split(';') if x.strip() and not x.strip().startswith('object-position')]
        img['style'] = '; '.join([*rest, f'object-position: {at[0]:g}% {at[1]:g}%'])
    rect = spec.computed.get('_coverRect')
    if rect:
        for el in soup.select('image[data-src="@cover.photo"]'):
            el.attrs.update({k: f'{v:g}' for k, v in zip(('x', 'y', 'width', 'height'), rect)})
    boxes = spec.computed.get('_stopBoxes')
    if boxes:   # 두 장이 다 있으면 틀 그대로
        cells = iter(soup.select('.pcol .ph'))
        for n, h in enumerate(boxes):
            if h is not None:
                next(cells)['style'] = f'flex: 0 0 {h:g}mm' + (f'; margin-top: {placing.STOP_TALL[1] + 8:g}mm' if n else '')


def _write(work: Path, spec: Any, n: int, templates: dict, local: dict, render: Any) -> Path:
    html = fill_page(spec, templates)
    for dest, rel in local.items():
        html = html.replace(f'src="{dest}"', f'src="{rel}"').replace(f'href="{dest}"', f'href="{rel}"')
    if render.SAMPLE_MARK in html:
        raise InkError(f'결과 HTML에 견본 사진 경로가 남았다 ({spec.stem})')
    found = render.output_promise_violations(spec.stem, html)
    if found:
        raise InkError(f'약속 문장 금지 - {spec.stem}: {found}')
    found = render.league_output_violations(spec.stem, html)
    if found:
        raise InkError(f'리그 지면 금지 낱말 - {spec.stem}: {found}')
    for el in BeautifulSoup(html, 'html.parser').select('img[src], image[href]'):
        src = el.get('src') or el.get('href')
        if not src.startswith(('../photos/', '../assets/')) or not (work / 'pages' / src).resolve().is_file():
            raise InkError(f'지면의 그림이 작업 폴더의 것이 아니다 ({spec.stem}: {src})')
    f = work / 'pages' / f'{n:02d}-{spec.stem}.html'
    f.write_text(html, encoding='utf-8', newline='\n')
    return f


def fetch_photo(dest: str, work: Path, issue: dict, fetch: Callable, local: dict, may_miss: bool) -> Optional[bytes]:
    """후보 사진 하나를 목적지에서 받아 작업 폴더에 둔다 - 배치가 사진마다 한 번 부른다. `may_miss`(저장된 배치로 다시 찍기)면 지워진 사진은 None."""
    import render_issue as render
    parts = dest.split('/')
    if len(parts) != 3 or parts[0] != issue['couple_id'] or parts[1] != issue['id']:
        raise InkError(f'content의 사진 경로가 이 호의 목적지 경로가 아니다 ({dest})')
    data = fetch(dest)
    if data is None:
        if may_miss:
            return None
        raise InkError(f'목적지에 사진이 없다 - 복제(P7)가 먼저다 ({dest})')
    name = render.ascii_name(parts[2])
    (work / 'photos' / name).write_bytes(data)
    local[dest] = f'../photos/{name}'
    return data


def fetch_media(composition: Any, work: Path, fetch: Callable, local: dict, render: Any) -> None:
    for dest in getattr(composition, 'sponsor_media', []):   # 협찬 로고 - 운영자가 같은 버킷의 `sponsor/`에 올린 그림(호마다 복제하지 않는다)
        if dest in local:
            continue
        if not render.SPONSOR_PATH.fullmatch(dest):
            raise InkError('협찬 그림의 경로가 아니다')
        data = fetch(dest)
        if data is None:
            raise InkError(f'협찬 그림이 없다 ({dest})')
        name = SPONSOR_PREFIX + render.ascii_name(dest.rsplit('/', 1)[1])
        (work / 'photos' / name).write_bytes(data)
        local[dest] = f'../photos/{name}'


# ---------------------------------------------------------------------------
# 재서 정하기
# ---------------------------------------------------------------------------

LIMIT_JS = r"""() => [...document.querySelectorAll('[data-fit-bottom]')].some(b => b.getBoundingClientRect().bottom > parseFloat(b.dataset.fitBottom) * 96 / 25.4 + 0.5)"""


def tag_steps(spec: Any, q: int, found: list, now: dict, single: bool) -> dict:
    """잰 결과의 글자(`found`)가 O—X 이름표의 것이면 그 칸만 이름을 하나 줄인다(사람은 "외 N명"으로 남는다). `single` = 한 사람 칸(관계를 비운다)."""
    parts = [x.strip() for t in found for x in str(t).split(' ∩ ') if len(x.strip()) > 1]
    tags = [t for t in spec.computed['guest'].get('lineTags', []) if (t['count'] == 1) == single]
    hit = [t for t in tags if any(t['nickname'].startswith(x) for x in parts)] or [t for t in tags if any(t['relation'].startswith(x) for x in parts)]
    out = {}
    for t in hit:
        key = f"ink:guestTag:{q}:{t['cell']}"
        cap = now.get(key)
        cap = min(t['count'], 4 if t['relation'] else 3) if cap is None else cap - 1
        if cap >= 0:
            out[key] = cap
    return out


# 이달의 우리 - 칸마다 아래 끝(mm)이 자리를 넘은 만큼. 자리는 틀의 상자에서 읽는다(쪽 번호 위 3mm까지).
TM_JS = r"""() => { const mm = 25.4 / 96, out = {}; const q = s => document.querySelector(s); const bottom = e => e ? e.getBoundingClientRect().bottom * mm : 0;
  const text = e => { if (!e) return null; const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return b.height ? {top: b.top * mm, bottom: b.bottom * mm} : null; };
  const folio = q('.folio').getBoundingClientRect().top * mm - 3; const a = q('[data-repeat="@tm.bodyParasA"]'), b = q('[data-repeat="@tm.bodyParasB"]');
  const lead = q('[data-slot="payload.theme.lead"]'), pair = q('[data-repeat="@tm.pairArticles"]'), dark = q('[data-slot="@tm.storyLabel"]');
  if (lead) out.lead = bottom(lead) - folio;
  if (pair) out.stack = Math.max(bottom(pair) - 9.5, bottom(q('[data-slot="payload.closing"]'))) - folio;
  else if (a && dark) { const head = text(dark.parentElement); const t = text(a); out.left = t && head ? head.bottom + 4 - t.top : -1; const u = text(b); out.right = u && head ? head.bottom + 4 - u.top : -1; }
  else if (a) { const end = a.parentElement.parentElement.getBoundingClientRect().bottom * mm; out.left = bottom(a) - 3 - end; out.right = bottom(b.parentElement) - end; }
  // 사진 설명은 세로로 선 칸이다 - 줄 수를 세어 자리(한 줄이나 두 줄)와 견준다
  const caps = [...document.querySelectorAll('[data-slot$="photoAiCaption"], [data-slot^="@tm.pairPhotoCaption"]')].filter(e => e.textContent.trim());
  const cap = caps.flatMap((e, n) => { const r = document.createRange(); r.selectNodeContents(e); const rows = new Set([...r.getClientRects()].filter(b => b.height > 0.5).map(b => Math.round(b.left)));
    return rows.size > (e.dataset.slot === '@tm.pairPhotoCaption[0]' ? 1 : 2) ? [{k: 'tm:cap', t: 'tm:cap:' + n, over: rows.size}] : []; });
  return cap.concat(Object.entries(out).filter(([, v]) => v > 0.2).map(([k, v]) => ({k: 'tm:' + k, t: 'tm:' + k, over: +v.toFixed(1)}))); }"""


# 달력 · 어림짐작의 사진 설명 - 달력은 날짜와 그곳이 한 줄에. 어림짐작의 세로 한 줄은 샘플 문장의 길이(68.4mm)까지 - 틀에 적힌 높이는 64mm지만 샘플부터 넘는다
CAP_JS = r"""() => { const g = document.querySelector('[data-sid="p29.006"]');
  if (g) { const q = document.createRange(); q.selectNodeContents(g); return q.getBoundingClientRect().height > 68.9 * 96 / 25.4; }
  return ['p36.009', 'p36.010'].some(s => { const e = document.querySelector(`[data-sid="${s}"]`), q = document.createRange(); if (!e) return false; q.selectNodeContents(e);
    return new Set([...q.getClientRects()].filter(b => b.width > 0.5).map(b => Math.round(b.top))).size > 1; }); }"""


def tm_over(stem: str, ready: list, found: list) -> list:
    """넘친 칸 가운데 아직 짧은 판이 남은 칸. 셋째 · 넷째 · 맺음은 한 줄기라 한 번에 하나씩(셋째 → 넷째 → 맺음)."""
    if 'tm:stack' in found:
        return ready[:1]
    return [s for s in ready if f"tm:{s.rsplit(':', 1)[-1]}" in found]


def next_step(spec: Any, dropped: int, bad: bool, now: dict, found: Any = ()) -> dict:
    """잰 결과 하나 -> 바꿀 값(없으면 빈 묶음 = 이 지면은 그대로). 순수 - 시험이 따로 본다. 정할 것이 더 없으면 마지막 검사가 멈춘다."""
    stem, var = spec.stem, spec.computed.get('_variants', ())
    if stem == 'sweet-words':
        return {'ink:sweet': int(now.get('ink:sweet') or 0) + dropped} if dropped else {}
    if not bad:
        return {}
    if stem.startswith('da-') and now.get('ink:memo2'):   # 면은 첫 메모만으로 이미 나눴다 - 넘치면 둘째 메모만 하나씩 뺀다(정류장 · 첫 메모 · 사진은 그대로)
        pairs = spec.computed.get('_memo2') or []
        hit = [key for key, text in pairs if any(len(x) > 3 and x in ' '.join(text.split()) for t in found for x in (y.strip() for y in str(t).split(' ∩ ')))]
        return {(hit or [key for key, _t in pairs])[-1]: 0} if pairs else {}
    if stem == 'colophon-errata':   # 한 단에 넘친 정오는 판 폭 두 단으로. 첫 호와 0건은 늘 `normal`
        return {'ink:errataLong': 1} if 'normal' in var and as_list(spec.corner['payload'].get('errata')) and not spec.computed.get('_first') else {}
    if stem.startswith('tm-'):   # 넘친 칸만 짧은 판으로(I2 나 7절). 짧은 판도 넘치면 그대로 두고 마지막 검사가 멈춘다
        # 사진 설명이 넘치면 짧은 말만 뺀다(I2 다 ③) - 그곳 이름은 자르지 않는다
        labels = spec.computed.get('_tmLabels', [])
        drop = {key: 1 for n, key in enumerate(labels) if key and f'tm:cap:{n}' in found}
        return {**{f'ink:tmShort:{s}': 1 for s in tm_over(stem, spec.computed.get('_tmSlots', []), list(found))}, **drop}
    if stem == 'interview':
        return {f"ink:ivLong:{spec.computed['_round']}": 1} if 'normal' in var else {}
    if stem == 'da-stops':
        size = len(spec.computed['da']['pageStops'])
        return {spec.computed['_group']: size - 1} if size > 1 else {}
    if stem == 'dna-hearts':   # 긴 이름이 두 원의 선에 닿는다 - 이름표를 두 줄로
        return {'ink:vennWrap': 1}
    if stem.startswith('guest-'):
        q, shown = spec.computed['_question'], len(spec.computed['guest']['qResponses'])
        tags = tag_steps(spec, q, list(found), now, single=False)
        if tags:   # 이름표가 닿았으면 글은 건드리지 않는다
            return tags
        if 'scatter' in var:
            return {f'ink:guestGrid:{q}': 1}
        tags = tag_steps(spec, q, list(found), now, single=True)
        if tags:
            return tags
        return {f'ink:guestTexts:{q}': shown - 1} if shown > 1 else {}   # 네 칸 꼴로도 넘치면 늦게 답한 글부터 통째로
    if stem == 'league-report':
        if 'regular' in var:
            return {'ink:leagueCompact': 1}
        shown = len(spec.corner['payload']['statChanges'])
        return {'ink:leagueChanges': shown - 1} if shown > 1 else {}
    return {}


def settle(compose_fn: Callable, templates: dict, work: Path, issue: dict, fetch: Callable, say: Callable = lambda s: None, book: Any = None) -> tuple:
    """(composition, files, {'rounds', 'values'}) - 바꿀 것이 없을 때까지 짜고 · 그리고 · 잰다.
    둘째 메모가 있는 호는 두 번 정한다(R212-7) - 첫 메모만으로 면을 다 나눈 뒤 `ink:memo2`를 켜고, 둘째를 더해 다시 잰다."""
    import render_issue as render
    from photo_fit import PhotoFitError
    from playwright.sync_api import sync_playwright
    js, extra = _scripts()
    now: dict = {}
    local: dict = {}
    book = book or placing.Book()
    book.load = lambda dest: fetch_photo(dest, work, issue, fetch, local, book.stored is not None)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_context(viewport=render.VIEWPORT).new_page()
            since = 0   # 지금 단계가 시작된 바퀴
            for rounds in range(2 * (MAX_SETTLE + 1)):
                try:
                    with measured.active(now), placing.active(book):
                        comp = compose_fn()
                except (placing.PlacementError, PhotoFitError) as e:
                    raise InkError(f'사진을 배치할 수 없다: {e}') from None
                fetch_media(comp, work, fetch, local, render)
                for old in (work / 'pages').glob('*.html'):
                    old.unlink()
                files = [_write(work, s, n, templates, local, render) for n, s in enumerate(comp.pages, 1)]
                add: dict = {}
                for spec, f in zip(comp.pages, files):
                    cap = spec.computed.get('_capLabel')
                    if spec.stem not in SETTLE_STEMS and not cap:
                        continue
                    page.goto(f.as_uri(), wait_until='load')
                    page.evaluate('document.fonts.ready.then(() => true)')
                    if cap:   # 넘치면 그 사진의 짧은 말을 모든 지면에서 뺀다 - 그곳 이름은 자르지 않는다
                        step = {cap: 1} if page.evaluate(CAP_JS) else {}
                    elif spec.stem == 'sweet-words':
                        step = next_step(spec, sum(page.evaluate(js['FITBOX'])), False, now)
                        if not step and page.evaluate(LIMIT_JS):
                            raise InkError('다정한 말들 - 말 하나가 지면 높이를 넘는다(원문을 자르지 않는다)')
                    else:
                        if spec.stem.startswith('tm-'):
                            found = [x['t'] for x in page.evaluate(TM_JS)] if '_tmSlots' in spec.computed else []
                        else:
                            found = [x.get('t') or '' for x in audit_ink(page, spec.side, js, extra) if x['k'] in LAYOUT_KINDS]
                        step = next_step(spec, 0, bool(found), now, found)
                    add.update({k: v for k, v in step.items() if now.get(k) != v and k not in add})
                if not add and comp.memo_pairs and not now.get('ink:memo2'):
                    now['ink:memo2'], since = 1, rounds + 1
                    say(f'ink 둘째 메모를 더해 다시 잽니다 - 정류장 {comp.memo_pairs}곳')
                    continue
                if not add:
                    unused = {q.name for q in (work / 'photos').iterdir()} - {local[d].rsplit('/', 1)[1] for d in [*comp.shown_photos, *getattr(comp, 'sponsor_media', [])]}
                    for name in unused:   # 앞 바퀴에서만 쓰인 사진 - 결과 폴더에 남기지 않는다
                        (work / 'photos' / name).unlink()
                    return comp, files, {'rounds': rounds, 'values': dict(sorted(now.items()))}
                if rounds - since >= MAX_SETTLE:
                    break
                now.update(add)
                say(f'ink 재서 정하기 {rounds + 1}번째: ' + ', '.join(f'{k}={v}' for k, v in sorted(add.items())))
        finally:
            browser.close()
    raise InkError(f'재서 정하기 {MAX_SETTLE}번 뒤에도 바꿀 것이 남았다 ({sorted(now)})')


# ---------------------------------------------------------------------------
# 사진 · 틀 그림
# ---------------------------------------------------------------------------

BOX_JS = r"""() => [...document.querySelectorAll('img, image')].map(i => { const r = i.getBoundingClientRect(); const cs = getComputedStyle(i);
  const w = i.offsetWidth || r.width, h = i.offsetHeight || r.height;
  return {src: i.getAttribute('src') || i.getAttribute('href') || '', w: w, h: h, fit: i.tagName === 'IMG' ? cs.objectFit : 'cover', grade: i.getAttribute('data-grade')}; })"""


def fit_images(files: list, work: Path, dpi: float, quality: int) -> dict:
    """⑩ 사진 = 칸 × 디지털 DPI · sRGB · 메타 0(보정은 틀이 `data-grade`를 적은 칸만). 틀 그림 = 놓인 크기 300DPI를 넘는 작업 폴더 사본만 줄인다."""
    import render_issue as render
    from photo_fit import GRADES, PhotoFitError, fit_photo, metadata_found, summarize
    from playwright.sync_api import sync_playwright
    photos = work / 'photos'
    originals = {q.name for q in photos.iterdir() if q.is_file() and not q.name.startswith(SPONSOR_PREFIX)}
    made: dict = {}
    sizes: list = []
    placed: dict = {}
    slots = 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_context(viewport=render.VIEWPORT).new_page()
            for f in files:
                page.goto(f.as_uri(), wait_until='load')
                boxes = page.evaluate(BOX_JS)
                soup = BeautifulSoup(f.read_text(encoding='utf-8'), 'html.parser')
                els = soup.select('img, image')
                if [e.get('src') or e.get('href') or '' for e in els] != [b['src'] for b in boxes]:
                    raise InkError(f'지면의 그림 칸을 HTML과 맞출 수 없다 ({f.name})')
                changed = False
                for el, b in zip(els, boxes):
                    folder, name = b['src'].split('/')[1:]
                    if name.startswith(SPONSOR_PREFIX):   # 로고는 올린 그대로(투명 · SVG)
                        continue
                    if folder == 'assets':
                        w, h, fit = placed.get(name, (0, 0, b['fit']))
                        placed[name] = (max(w, b['w']), max(h, b['h']), 'cover')
                        continue
                    grade = b['grade'] if b['grade'] in GRADES else None
                    try:
                        data, (w, h) = fit_photo((photos / name).read_bytes(), (b['w'], b['h']), dpi, quality, b['fit'], grade=grade, photo_id=name if grade else '')
                    except PhotoFitError as e:
                        raise InkError(f'사진을 지면에 맞출 수 없다 ({f.name}: {e})') from None
                    if metadata_found(data):
                        raise InkError(f'줄인 사진에 메타데이터가 남았다 ({f.name})')
                    key = (name, w, h, grade)
                    if key not in made:
                        made[key] = render.ascii_name(f"{name.rsplit('.', 1)[0]}-fit-{w}x{h}{'-' + grade if grade else ''}.jpg")
                        (photos / made[key]).write_bytes(data)
                        sizes.append((w, h, len(data)))
                    el['href' if el.name == 'image' else 'src'] = f'../photos/{made[key]}'
                    slots, changed = slots + 1, True
                if changed:
                    f.write_text(str(soup), encoding='utf-8', newline='\n')
        finally:
            browser.close()
    for name in originals:
        (photos / name).unlink()
    return {'dpi': dpi, 'quality': quality, 'slots': slots, 'summary': summarize(sizes), 'assets': shrink_assets(work, placed)}


def shrink_assets(work: Path, placed: dict) -> list:
    """작업 폴더 `assets/` 사본을 놓인 크기 × 300DPI로(크면만 · 비율 그대로 · 저장소 원본은 그대로). 안 쓰는 사본은 지운다."""
    from PIL import Image
    rows = []
    for q in sorted((work / 'assets').iterdir()):
        if q.name not in placed:
            q.unlink()
            continue
        w, h, _fit = placed[q.name]
        before = q.stat().st_size
        with Image.open(q) as im:
            im.load()
            scale = max(w * MM_PER_PX / 25.4 * ASSET_DPI / im.width, h * MM_PER_PX / 25.4 * ASSET_DPI / im.height)
            if scale < 1:
                small = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                small.save(buf, 'PNG', optimize=True) if q.suffix.lower() == '.png' else small.convert('RGB').save(buf, 'JPEG', quality=88, optimize=True)
                if buf.tell() < before:
                    q.write_bytes(buf.getvalue())
        rows.append({'name': q.name, 'before': before, 'after': q.stat().st_size})
    return rows


# ---------------------------------------------------------------------------
# 그리기 · 결과 모으기
# ---------------------------------------------------------------------------

def render_pages(files: list, sides: list, image_width: int, jpeg_quality: int, with_png: bool = False) -> list:
    import render_issue as render
    from playwright.sync_api import sync_playwright
    js, extra = _scripts()
    out = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            context = browser.new_context(viewport=render.VIEWPORT, device_scale_factor=image_width / render.A4_WIDTH_CSS_PX)
            for f, side in zip(files, sides):
                page = context.new_page()
                page.goto(f.as_uri(), wait_until='load')
                findings = audit_ink(page, side, js, extra)
                fonts = leak_check(page)
                pdf = page.pdf(width='210mm', height='297mm', print_background=True, margin={'top': '0', 'right': '0', 'bottom': '0', 'left': '0'}, prefer_css_page_size=True)
                image = page.locator('body').screenshot(type='jpeg', quality=jpeg_quality)
                png = page.locator('body').screenshot(type='png') if with_png else None
                if fonts['leaks']:   # 어느 글자인지까지 알린다(R224-2). 지면을 바꾸므로 다 찍은 뒤
                    chars = ink_text.missing_glyphs(page)
                    findings += [{'k': 'leak', 't': name, 'chars': chars} for name in fonts['leaks']]
                page.close()
                out.append({'file': f.name, 'pdf': pdf, 'image': image, 'png': png, 'findings': findings, 'design': {'ran': True, 'same': True}, 'fontsUsed': fonts['used'], 'side': side})
        finally:
            browser.close()
    return out


def missing_originals(composition: Any, files: list) -> int:
    """두 사람 · 게스트의 글이 지면 어딘가에 그대로 있는가 - 없는 글의 수(원문은 돌려주지 않는다)."""
    flat = lambda s: re.sub(r'\s+', '', str(s))  # noqa: E731
    text = ''.join(flat(BeautifulSoup(f.read_text(encoding='utf-8'), 'html.parser').body.get_text('')) for f in files)
    return sum(1 for s in composition.originals if flat(s) not in text)


def audit_summary(composition: Any, results: list, issue_id: str) -> dict:
    """`render_issue.audit_summary`와 같은 모양 - ink는 걸린 것이 모두 실패(`blocked`)다."""
    totals: dict = {}
    pages, blocked = [], []
    for n, (spec, res) in enumerate(zip(composition.pages, results), 1):
        for f in res['findings']:
            totals[f['k']] = totals.get(f['k'], 0) + 1
            blocked.append({'n': n, 'stem': spec.stem, 'k': f['k']})
        pages.append({'n': n, 'stem': spec.stem, 'findings': res['findings'], 'designAudit': res['design']})
    by_page = [{'n': p['n'], 'stem': p['stem'], 'found': dict(sorted({f['k']: sum(1 for g in p['findings'] if g['k'] == f['k']) for f in p['findings']}.items()))}
               for p in pages if p['findings']]
    return {'issueId': issue_id, 'theme': composition.theme, 'note': 'ink - 디자인 검사에 하나라도 걸리면 멈춘다', 'totals': totals, 'designAuditSame': True,
            'originalClipped': [], 'originalOverset': [], 'recordedClipped': [], 'oversetByPage': by_page, 'blocked': blocked, 'feedbackPages': [], 'feedbackLeft': [], 'pages': pages}


def compose_and_draw(compose_fn: Callable, work: Path, issue: dict, fetch: Callable, dpi: float, image_width: int, jpeg_quality: int, photo_quality: int,
                     say: Callable = lambda s: None, with_png: bool = False, book: Any = None) -> dict:
    """ink 호 하나 - 재서 정하기 → 사진 → 검사 · PDF · 쪽 그림. `render_issue`와 `local_volumes`가 같은 이 함수를 부른다."""
    import render_issue as render
    templates = render.load_templates(INK_PAGES_DIR)
    render.prepare_work(work, INK_THEME)
    comp, files, settled = settle(compose_fn, templates, work, issue, fetch, say, book)
    gone = missing_originals(comp, files)
    if gone:
        raise InkError(f'지면에 실려야 할 원문 {gone}개가 출력에 없다')
    photos = fit_images(files, work, dpi, photo_quality)
    results = render_pages(files, [s.side for s in comp.pages], image_width, jpeg_quality, with_png)
    return {'composition': comp, 'files': files, 'results': results, 'audit': audit_summary(comp, results, issue['id']), 'settled': settled, 'photos': photos,
            'placement': placing.placement_text(issue['id'], comp.placement)}
