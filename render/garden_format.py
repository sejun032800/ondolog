"""garden v3.1.0 서식 - 채운 지면 HTML에 span만 넣는다 (위임 m20-h3b ① ② ③ · 틀 README §12 "서식만 하는 일" · ROADMAP R184-5).

**값은 그대로다.** 글자를 바꾸거나 빼거나 더하지 않는다 - 글자를 나눠 감싸기만 한다(사실 대조는 span 밖 글자 · 이어 붙인 글자로 한다).
예외 둘은 틀에 슬롯이 없어 렌더러가 글자를 넣는 자리다(값은 compose가 이미 실린 값에서 셈): 목차 "N CORNERS + 1 SUPPLEMENT"(R185-3 (가)) ·
사진 없는 목차 줄의 빈 원(R184-5 ④ - 글자 0). 지금 판(v2.2.0) 길은 이 모듈을 부르지 않는다. 네트워크 · 파일 0 · 순수 함수.

  number_spans     `.nu` 숫자 칸 - 숫자 덩어리 `<span class="n">` · 나머지 `<span class="u">`(앞 글자는 그대로)
  list_spans       발행 노트 목록 줄 `.li` - 첫 " — "에서 나눠 `<b>이름</b><span>내용</span>`
  weekday_spans    다음 달 날짜 `.md` - 마지막 낱말(요일)을 `<span class="wd">`
  year_spans       그때 그 시절 날짜(`.big` `@da.articleDate`) - 해 `<span class="y">` · 월.일 `<span class="d">`
  title_lines      표제 - 낱말 4개 이하 = 한 줄에 한 낱말(한 글자 낱말은 앞 낱말과 한 줄) + 마지막 줄 `<span class="ac">` ·
                   넘으면 그대로(balance) 두고 `data-ac-measure` 표시 - 마지막 줄은 렌더러가 재서 감싼다(`garden_page.apply_measured`)
  contents_rows    목차 줄 `data-key`(코너 열쇠 - 원 색) · 사진 없는 코너 = 빈 원 · 오른쪽 위 "The Couple Magazine" 자리에 코너 수 줄
  body_vars        `<body style="--st0:N;--ph0:M">`(타임라인 면 첫 번호)
"""

from __future__ import annotations

import re
import sys
from typing import Any, Optional

sys.dont_write_bytecode = True

from bs4 import BeautifulSoup, NavigableString, Tag  # noqa: E402

TITLE_WORDS_MAX = 4   # R184-5 ② - 낱말 4개 이하 = 한 줄에 한 낱말
AC_MEASURE = 'data-ac-measure'
# 표제 자리(README §12 "표지 · 이달의 우리 · 데이트 오프너 · 기사 · 다정한 말들 · 그때 그 시절") - 지면 · 슬롯 경로
TITLE_SLOTS = {
    'cover-photo': ('@cover.headline',),
    'cover-type': ('@cover.headline',),
    'tm-lead': ('payload.theme.headline',),
    'da-opener': ('payload.articles[featured].title',),
    'da-article': ('payload.articles[i].title', '@da.articleTitleRest'),
    'sw-opener': ('header.title',),
}
CONTENTS_STRAP_FIXED = 'The Couple Magazine'   # 틀 v3.1.0 목차 오른쪽 위 고정 글자(§14 "코너 수 필드 없음") - R185-3 (가)로 코너 수 줄이 이 자리에 든다

_NUM = re.compile(r'^(\D*?)(\d[\d,.]*)(.*)$', re.S)


def _soup(html: str) -> BeautifulSoup:
    return BeautifulSoup(html, 'html.parser')


def _plain(el: Tag) -> Optional[str]:
    """요소 안이 글자 하나뿐이면 그 글자(자식 태그가 있으면 None - 이미 서식이 있거나 틀 글자)."""
    kids = list(el.children)
    if len(kids) == 1 and isinstance(kids[0], NavigableString):
        return str(kids[0])
    if not kids:
        return ''
    return None


def _span(soup: BeautifulSoup, cls: Optional[str], text: str, name: str = 'span') -> Tag:
    t = soup.new_tag(name)
    if cls:
        t['class'] = cls
    t.string = text
    return t


def number_spans(soup: BeautifulSoup) -> int:
    n = 0
    for el in soup.select('.nu'):
        text = _plain(el)
        m = _NUM.match(text) if text else None
        if not m:
            continue
        pre, num, unit = m.groups()
        el.clear()
        if pre:
            el.append(NavigableString(pre))
        el.append(_span(soup, 'n', num))
        if unit:
            el.append(_span(soup, 'u', unit))
        n += 1
    return n


def list_spans(soup: BeautifulSoup) -> int:
    n = 0
    for el in soup.select('.li'):
        text = _plain(el)
        if not text or ' — ' not in text:
            continue
        name, rest = text.split(' — ', 1)
        el.clear()
        el.append(_span(soup, None, name, 'b'))
        el.append(_span(soup, None, rest))
        n += 1
    return n


def weekday_spans(soup: BeautifulSoup) -> int:
    n = 0
    for el in soup.select('.nx .md, .md[data-slot]'):
        text = _plain(el)
        if not text or ' ' not in text.strip():
            continue
        head, last = text.rsplit(' ', 1)
        el.clear()
        el.append(NavigableString(head + ' '))
        el.append(_span(soup, 'wd', last))
        n += 1
    return n


_YMD = re.compile(r'^(\d{4})\.(\d{2}\.\d{2})$')


def year_spans(soup: BeautifulSoup) -> int:
    n = 0
    for el in soup.select('.big[data-slot="@da.articleDate"]'):
        text = _plain(el)
        m = _YMD.match(text.strip()) if text else None
        if not m:
            continue
        el.clear()
        el.append(_span(soup, 'y', m.group(1)))   # 틀 견본 그대로 - 해와 월.일 사이 점은 나누는 자리(목록 줄 " — "와 같은 결)
        el.append(_span(soup, 'd', m.group(2)))
        n += 1
    return n


def title_line_list(text: str) -> Optional[list]:
    """낱말 4개 이하면 줄 목록(한 줄에 한 낱말 · 한 글자 낱말은 앞 낱말과 한 줄 - 첫 낱말이면 다음 낱말과). 넘으면 None(balance)."""
    words = text.split()
    if not words or len(words) > TITLE_WORDS_MAX:
        return None
    lines: list = []
    for w in words:
        if len(w) == 1 and lines:
            lines[-1] = f'{lines[-1]} {w}'
        else:
            lines.append(w)
    if len(lines) > 1 and len(lines[0]) == 1:   # 첫 낱말이 한 글자 - 앞 낱말이 없어 다음 낱말과 한 줄
        lines[0:2] = [f'{lines[0]} {lines[1]}']
    return lines


def _text_of(el: Tag) -> Optional[str]:
    """요소 안이 글자와 <br>뿐이면 그 글자(<br> = 줄바꿈). 아니면 None."""
    out = []
    for k in el.children:
        if isinstance(k, NavigableString):
            out.append(str(k))
        elif isinstance(k, Tag) and k.name == 'br':
            out.append('\n')
        else:
            return None
    return ''.join(out)


def title_lines(soup: BeautifulSoup, stem: str) -> int:
    n = 0
    for path in TITLE_SLOTS.get(stem, ()):
        for el in soup.find_all(attrs={'data-slot': path}):
            text = _text_of(el)
            if text is None or not text.strip():
                continue
            lines = title_line_list(text)
            if lines is None:
                el[AC_MEASURE] = ''   # 넘으면 balance 그대로 - 마지막 줄은 렌더러가 재서 감싼다
                continue
            el.clear()
            for k, line in enumerate(lines):
                if k:
                    el.append(soup.new_tag('br'))
                if k == len(lines) - 1:
                    el.append(_span(soup, 'ac', line))
                else:
                    el.append(NavigableString(line))
            n += 1
    return n


def wrap_last_line(el: Tag, soup: BeautifulSoup, start: int) -> bool:
    """글자(<br> = 1자 '\\n')의 `start`부터 끝까지를 `<span class="ac">`로 감싼다(렌더러가 잰 마지막 줄 첫 글자). 글자 · <br>는 그대로."""
    pos = 0
    kids = list(el.children)
    for k_i, k in enumerate(kids):
        size = len(str(k)) if isinstance(k, NavigableString) else 1
        if pos + size > start:
            if isinstance(k, NavigableString):
                cut = start - pos
                head, tail = str(k)[:cut], str(k)[cut:]
                k.replace_with(NavigableString(tail))
                kids = list(el.children)
                k_new = kids[k_i]
                if head:
                    k_new.insert_before(NavigableString(head))
                rest = list(el.children)[k_i + (1 if head else 0):]
            else:
                rest = kids[k_i:]
            ac = soup.new_tag('span')
            ac['class'] = 'ac'
            for r in rest:
                ac.append(r.extract())
            el.append(ac)
            return True
        pos += size
    return False


def contents_rows(soup: BeautifulSoup, keys: list, corners_line: str) -> int:
    """목차 - 줄마다 `data-key`(compose가 준 차례 · 틀 견본 열쇠를 덮음) · `.th`가 빠진 줄(사진 없는 코너)에 빈 원 · 코너 수 줄."""
    rows = soup.select('.list .row')
    if keys and len(rows) != len(keys):
        raise ValueError(f'목차 줄({len(rows)})과 열쇠({len(keys)}) 수가 다르다')
    for row, key in zip(rows, keys):
        row['data-key'] = key
        if row.select_one('.th') is None:
            circle = soup.new_tag('span')
            circle['class'] = 'th ph circle'
            row.append(circle)
    if corners_line:
        hits = [k for k in soup.select('.strap .kick') if _plain(k) == CONTENTS_STRAP_FIXED]
        if len(hits) != 1:
            raise ValueError('목차 오른쪽 위 고정 글자 자리를 찾지 못했다(틀이 바뀜)')
        hits[0].string = corners_line
    return len(rows)


def body_vars(soup: BeautifulSoup, values: dict) -> None:
    if not values:
        return
    body = soup.body
    style = ';'.join(f'{k}:{int(v)}' for k, v in values.items())
    body['style'] = (body.get('style', '').rstrip(';') + ';' + style).lstrip(';')


def format_page(html: str, stem: str, computed: Any) -> str:
    """garden 지면 하나 - 위 서식을 차례로. 바꿀 것이 없으면 들어온 바이트 그대로."""
    soup = _soup(html)
    c = computed if isinstance(computed, dict) else {}
    n = number_spans(soup) + list_spans(soup) + weekday_spans(soup) + year_spans(soup) + title_lines(soup, stem)
    if stem == 'contents':
        ct = c.get('contents') or {}
        n += contents_rows(soup, list(ct.get('keys') or []), str(ct.get('cornersLine') or ''))
    if c.get('bodyVars'):
        body_vars(soup, c['bodyVars'])
        n += 1
    if n == 0 and not soup.find(attrs={AC_MEASURE: True}):
        return html
    return str(soup)
