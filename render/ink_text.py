"""ink 지면의 글자 - 컬러 이모지 글꼴(ROADMAP R224-2) · 글꼴에 없는 글자 찾기 · 한 지면에 같은 문장 두 번(R224-7). `ink_page.py`가 부른다.

이모지 글꼴은 이모지가 있는 지면에만 이름 줄에 붙인다 - 이모지가 없는 지면의 HTML은 글꼴을 넣기 전과 바이트까지 같다.
넓은 이름(`serif` · `sans-serif`) **바로 앞**에 둔다. 그 뒤에 두면 ☎ · ☺ 같은 글자에 윈도우 글꼴(맑은 고딕 · 바탕)이 먼저 낀다(크로미움 156에서 확인).
본문 글꼴은 늘 앞이라 숫자 · # · * · ♡ · ♥ · ★는 본문 글꼴로 찍힌다.
"""

from __future__ import annotations

import json
import re
from typing import Any

from bs4 import BeautifulSoup, NavigableString, Tag

EMOJI_FONT = 'Noto Color Emoji'
# 유니코드 `Emoji` 속성(BMP · 숫자 # * © ® 제외)과 그 위 평면의 그림 글자 · 꾸밈 문자
EMOJI_RE = re.compile(
    '[\u203c\u2049\u2122\u2139\u2194-\u2199\u21a9\u21aa\u231a\u231b\u2328\u23cf\u23e9-\u23f3\u23f8-\u23fa\u24c2\u25aa\u25ab\u25b6\u25c0\u25fb-\u25fe'
    '\u2600-\u2604\u260e\u2611\u2614\u2615\u2618\u261d\u2620\u2622\u2623\u2626\u262a\u262e\u262f\u2638-\u263a\u2640\u2642\u2648-\u2653\u265f\u2660\u2663'
    '\u2665\u2666\u2668\u267b\u267e\u267f\u2692-\u2697\u2699\u269b\u269c\u26a0\u26a1\u26a7\u26aa\u26ab\u26b0\u26b1\u26bd\u26be\u26c4\u26c5\u26c8\u26ce'
    '\u26cf\u26d1\u26d3\u26d4\u26e9\u26ea\u26f0-\u26f5\u26f7-\u26fa\u26fd\u2702\u2705\u2708-\u270d\u270f\u2712\u2714\u2716\u271d\u2721\u2728\u2733\u2734'
    '\u2744\u2747\u274c\u274e\u2753-\u2755\u2757\u2763\u2764\u2795-\u2797\u27a1\u27b0\u27bf\u2934\u2935\u2b05-\u2b07\u2b1b\u2b1c\u2b50\u2b55\u3030\u303d'
    '\u3297\u3299\ufe0f\u20e3\U0001f000-\U0001faff]')
_FAMILY = re.compile(r'(font-family:\s*)([^;]+)')
_GENERIC = re.compile(r'\s*,\s*(serif|sans-serif|monospace)\s*$')


def _with_emoji(families: str, quote: str) -> str:
    if EMOJI_FONT in families:
        return families
    m = _GENERIC.search(families)
    name = f'{quote}{EMOJI_FONT}{quote}'
    return f'{families[:m.start()]}, {name}, {m.group(1)}' if m else f'{families.rstrip()}, {name}'


def add_emoji_font(soup: BeautifulSoup) -> bool:
    """이모지가 있는 지면이면 글꼴 이름 줄마다 이모지 글꼴을 더한다. 없으면 아무것도 바꾸지 않는다."""
    if not EMOJI_RE.search(soup.body.get_text('') if soup.body else soup.get_text('')):
        return False
    for el in soup.select('[style*="font-family"]'):
        el['style'] = _FAMILY.sub(lambda m: m.group(1) + _with_emoji(m.group(2), "'"), el['style'])
    for el in soup.select('[font-family]'):
        el['font-family'] = _with_emoji(el['font-family'], '')
    return True


# 글자(눈에 보이는 한 글자)마다 싸서 어느 글꼴로 찍혔는지 묻는다. 지면을 바꾸므로 찍은 다음에만 부른다
WRAP_JS = r"""() => { const seg = new Intl.Segmenter('ko', {granularity: 'grapheme'}); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const nodes = [];
  while (w.nextNode()) if (!w.currentNode.parentElement.closest('script, style') && w.currentNode.data.trim()) nodes.push(w.currentNode);
  for (const n of nodes) { const svg = n.parentElement.namespaceURI.endsWith('svg'); const f = document.createDocumentFragment(); let any = false;
    for (const {segment: s} of seg.segment(n.data)) { if (/^[\s가-힣A-Za-z0-9.,:;!?'"()\-·]$/.test(s)) { f.append(s); continue; }
      const e = svg ? document.createElementNS('http://www.w3.org/2000/svg', 'tspan') : document.createElement('span'); e.setAttribute('data-glyph', s); e.textContent = s; f.append(e); any = true; }
    if (any) n.replaceWith(f); } }"""


def missing_glyphs(page: Any) -> list:
    """우리 글꼴에 없어 다른 글꼴이 낀 글자 - ['ᄀ U+1100', …]. 본문은 돌려주지 않는다(글자 하나씩만)."""
    page.evaluate(WRAP_JS)
    cdp = page.context.new_cdp_session(page)
    out: list = []
    try:
        cdp.send('DOM.enable')
        cdp.send('CSS.enable')
        root = cdp.send('DOM.getDocument', {'depth': 0})['root']['nodeId']
        for node in cdp.send('DOM.querySelectorAll', {'nodeId': root, 'selector': '[data-glyph]'})['nodeIds']:
            fonts = cdp.send('CSS.getPlatformFontsForNode', {'nodeId': node}).get('fonts', [])
            if any(not f.get('isCustomFont') for f in fonts):
                attrs = cdp.send('DOM.getAttributes', {'nodeId': node})['attributes']
                s = attrs[attrs.index('data-glyph') + 1]
                label = f"{s} {' '.join(f'U+{ord(ch):04X}' for ch in s)}"
                if label not in out:
                    out.append(label)
    finally:
        cdp.detach()
    return out


# ---------------------------------------------------------------------------
# 한 지면에 같은 문장 두 번
# ---------------------------------------------------------------------------

_BLOCK = frozenset(('div', 'p', 'section', 'article', 'figure', 'figcaption', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'table', 'tr', 'td', 'th', 'header', 'footer', 'main', 'svg', 'text'))
_SENTENCE = re.compile(r'[^.!?…]*[.!?…]+["”’)]*')
SENTENCE_MIN = 8   # 이보다 짧은 것("좋아요." 따위)은 문장으로 세지 않는다
_flat = lambda s: ' '.join(str(s).split())  # noqa: E731


def _blocks(root: Tag) -> list:
    """[(글자 마디들, 이어 붙인 글)] - 줄바꿈 · 안쪽 꾸밈으로 갈라진 문장도 한 문장으로 읽는다."""
    out: list = []
    now: list = []

    def close() -> None:
        if now:
            out.append((list(now), ''.join(' ' if x is None else str(x) for x in now)))
            now.clear()

    def walk(el: Tag) -> None:
        for ch in el.children:
            if isinstance(ch, Tag):
                if ch.name in ('script', 'style'):
                    continue
                if ch.name == 'br':
                    now.append(None)
                elif ch.name in _BLOCK or ch.get_text().strip() == 'AI':   # AI 표시는 뒤 문장의 글자가 아니다
                    close()
                    walk(ch)
                    close()
                else:
                    walk(ch)
            elif type(ch) is NavigableString:
                now.append(ch)
    walk(root)
    close()
    return out


def sentences(text: str) -> list:
    return [s for s in (_flat(m.group()) for m in _SENTENCE.finditer(text)) if len(s) >= SENTENCE_MIN and re.search('[가-힣]', s)]


def _fixed(template: str) -> set:
    soup = BeautifulSoup(template, 'html.parser')
    return {s for el in soup.select('[data-const]') for _n, text in _blocks(el) for s in sentences(text)}


def drop_repeats(soup: BeautifulSoup, template: str, originals: list, payload: Any) -> list:
    """같은 문장이 두 번 나오면 - AI의 글(저장된 코너에 있는 문장)은 뒤의 것을 지우고, 코드의 글은 그 문장을 돌려준다(호출부가 멈춘다).
    틀의 고정 글자와 두 사람이 쓴 원문은 보지 않는다. 이름 · 숫자 · "두 사람 비슷합니다" 같은 결과 줄은 마침표가 없어 문장이 아니다."""
    root = soup.body or soup
    fixed, said = _fixed(template), _flat(' '.join(str(x) for x in originals))
    stored = _flat(json.dumps(payload, ensure_ascii=False).replace('\\n', ' '))
    whole = {_flat(x) for x in originals}
    seen: set = set()
    left: list = []
    own = lambda n: n is not None and len(_flat(n)) > 0 and (_flat(n) in whole or (len(_flat(n)) >= SENTENCE_MIN and _flat(n) in said))  # noqa: E731
    for nodes, _text in _blocks(root):
        text = ''.join(' ' if n is None else '\0' if own(n) else str(n) for n in nodes)   # 원문 앞뒤는 다른 글이다(인터뷰의 이름 + 답)
        for s in (x for part in text.split('\0') for x in sentences(part)):
            if s in fixed or s in said:
                continue
            if s not in seen:
                seen.add(s)
                continue
            host = next((n for n in nodes if n is not None and s in _flat(n)), None)
            if host is None or s not in stored:
                left.append(s)
                continue
            keep = re.sub(r'\s*' + r'\s+'.join(map(re.escape, s.split())), '', str(host), count=1) if _flat(host).count(s) == 1 else _cut_last(str(host), s)
            new = NavigableString(keep)
            host.replace_with(new)
            nodes[nodes.index(host)] = new
    return left


def _cut_last(text: str, s: str) -> str:
    hits = list(re.finditer(r'\s*' + r'\s+'.join(map(re.escape, s.split())), text))
    return text[:hits[-1].start()] + text[hits[-1].end():]
