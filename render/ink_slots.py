"""ink v4.2.7 빈칸 채우기 (위임 m20-i1 가-2 ①). `slot_fill`의 해석 순서를 그대로 쓰고, ink 틀에만 있는 네 가지를 더한다. 틀 파일은 고치지 않는다.

  자리로 채우기   ink 틀에는 `data-slot` 이름이 경로가 아니라 설명인 칸이 있다("순번" · "|a − b|" · "고정 문장 + …"). 그런 칸은 모두 `data-sid`가 있어,
                  렌더러가 `computed['sid'] = {'p26.018': 값}`으로 자리마다 값을 준다. 값이 없는 설명 칸은 비운다(견본 글자를 남기지 않는다).
  고정 자식 지키기  칸 안에 고정 표식(`data-const` - AI · % · 여는 따옴표)이나 안쪽 칸이 있으면 글자만 바꾼다. 값이 목록이면 글자 토막마다 하나(None = 틀 글자 그대로).
                  값이 비면 표식까지 비운다(표식만 남지 않게).
  SVG 사진        표지는 `<image data-src>`다 - `src`가 아니라 `href`에 넣는다.
  되풀이 견본      `data-repeat`의 틀은 첫 자식 하나가 원칙인데, ink 틀에는 둘째 뒤 견본에만 있는 칸이 있다. 버리지 않고 항목에 맞는 견본을 쓴다(`sample_for`).
  고정 글자 바꾸기  `computed['swap'] = {자리: [(틀의 글자, 새 글자), …]}` - 틀이 고정 글자로 적어 둔 것 가운데 그달 값에 따라 달라지는 토막. 틀에 그 글자가 없으면 멈춘다.
  묶음 빼기        `computed['drops'] = [(자리, 위로 몇 칸)]` - 값이 없는 항목을 제목 · 설명 · 막대까지 통째로 뺀다(바로 앞의 빈칸 상자도 함께). 자리 = sid나 CSS 선택자.
  그래프          `computed['charts'] = {'p25.001': SVG 안쪽 | None}` - 다시 그린 안쪽으로 바꾼다. None이면 그래프째 뺀다(견본 모양을 남기지 않는다).
"""

from __future__ import annotations

import re
import sys
from typing import Any, Optional

sys.dont_write_bytecode = True

from bs4 import BeautifulSoup, NavigableString, Tag  # noqa: E402

from slot_fill import Context, SlotFiller, _clone, _set_text, _text, is_empty, resolve  # noqa: E402

SLOT_PATH = re.compile(r'^(?:@|\.)?[A-Za-z]\w*(?:\[\w+\])*(?:\.[A-Za-z]\w*(?:\[\w+\])*)*$|^\.$')


class InkSlotError(ValueError):
    """ink 칸을 채울 수 없다 - 호출부가 렌더를 멈춘다."""


def is_path(name: str) -> bool:
    """`data-slot` 이름이 경로인가(아니면 설명 - 자리로만 채운다)."""
    return SLOT_PATH.match(name.strip()) is not None


def text_runs(el: Tag) -> list:
    """요소 바로 아래 글자 토막 - 자식 태그(`br` 제외) 사이마다 하나. 빈 글자만 있는 토막은 세지 않는다. [[노드, …], …]"""
    runs: list = []
    cur: list = []
    for c in list(el.children):
        if isinstance(c, Tag) and c.name != 'br':
            runs.append(cur)
            cur = []
        else:
            cur.append(c)
    runs.append(cur)
    return [r for r in runs if any(isinstance(n, NavigableString) and str(n).strip() for n in r)]


def _lines(soup: BeautifulSoup, text: str) -> list:
    out: list = []
    for i, line in enumerate(text.replace('\r\n', '\n').replace('\r', '\n').split('\n')):
        if i:
            out.append(soup.new_tag('br'))
        out.append(NavigableString(line))
    return out


def _slots(el: Tag) -> dict:
    return {e['data-slot']: e for e in [el, *el.select('[data-slot]')] if e.has_attr('data-slot')}


_CROP = re.compile(r'object-position:\s*[^;]+')


def _photos(el: Tag) -> list:
    return [e for e in [el, *el.select('img[data-src]')] if e.name == 'img' and e.has_attr('data-src')]


class InkFiller(SlotFiller):
    def __init__(self, soup: BeautifulSoup, ctx: Context, chooser: Any = None) -> None:
        super().__init__(ctx, chooser)
        self.soup = soup
        computed = ctx.computed if isinstance(ctx.computed, dict) else {}
        self.by_sid = computed.get('sid') or {}
        self.charts = computed.get('charts') or {}
        self.unnamed: list = []   # 값을 받지 못한 설명 칸(시험 · 보고용)

    def handle(self, el: Tag, scope: Any) -> tuple:
        sid = el.get('data-sid')
        if el.name == 'svg' and sid in self.charts:
            body = self.charts[sid]
            if body is None:
                el.decompose()
                return 0, 1
            el.clear()
            for child in list(BeautifulSoup(body, 'html.parser').children):
                el.append(child.extract())
            return 1, 0
        return super().handle(el, scope)

    def slot_value(self, el: Tag, scope: Any) -> Any:
        sid, name = el.get('data-sid'), el['data-slot']
        if sid in self.by_sid:
            return self.by_sid[sid]
        if not is_path(name):
            self.unnamed.append((sid, name))
            return None
        return resolve(name, scope, self.ctx)

    def put_text(self, el: Tag, value: Any, scope: Any) -> None:
        if not any(c.name != 'br' for c in el.find_all(True, recursive=False)):
            _set_text(el, value)
            return
        runs = text_runs(el)
        values = list(value) if isinstance(value, (list, tuple)) else [value]
        if len(values) != len(runs):
            raise InkSlotError(f'칸 {el.get("data-sid") or el["data-slot"]}: 글자 토막 {len(runs)}개에 값 {len(values)}개')
        for nodes, v in zip(runs, values):
            if v is None:
                continue
            for new in _lines(self.soup, _text(v)):
                nodes[0].insert_before(new)
            for n in nodes:
                n.extract()
        for child in el.find_all(True, recursive=False):   # 칸 안의 칸(게시 날짜 · 활성 커플 수)
            if child.has_attr('data-slot'):
                self.handle(child, scope)

    def samples(self, children: list, template: Tag) -> list:
        return [template, *(_clone(c) for c in children[1:])]

    def sample_for(self, samples: list, item: Any, index: int, count: int) -> Tag:
        """항목에 맞는 견본. 첫 견본에서 시작해, 거기에 없는 것만 다른 견본에서 가져온다(틀 파일은 그대로).

        ① 첫 견본에 없는 칸에 값이 있으면 그 칸까지 다 있는 견본  ② 상자 꼴(칸 사이 선 · 여백)은 첫째 · 가운데 · 끝 자리대로
        ③ 사진을 자르는 위치(`object-position`)는 같은 차례 견본의 것(견본보다 많으면 고른 견본 그대로)"""
        base = samples[0]
        if len(samples) == 1 or not isinstance(item, dict):
            return _clone(base)
        value = lambda name: resolve(name, item, self.ctx)  # noqa: E731
        first, pick = _slots(base), base
        extra = {n for s in samples[1:] for n in _slots(s)} - set(first)
        need = {n for n in extra if is_path(n) and not is_empty(value(n))}
        if need:
            pick = next((s for s in samples if set(_slots(s)) >= set(first) | need), base)
        out = _clone(pick)
        if index < len(samples):
            for img, at in zip(_photos(out), _photos(samples[index])):
                crop = _CROP.search(at.get('style') or '')
                if crop and _CROP.search(img.get('style') or ''):
                    img['style'] = _CROP.sub(lambda _: crop.group(0), img['style'], count=1)
        place = samples[0] if index == 0 else samples[-1] if index == count - 1 else samples[1]
        if place.name == out.name:
            if place.get('style'):
                out['style'] = place['style']
            else:
                out.attrs.pop('style', None)
        return out

    def put_src(self, el: Tag, value: Optional[str]) -> None:
        attr = 'href' if el.name == 'image' else 'src'
        if value is None:
            el.attrs.pop(attr, None)
        else:
            el[attr] = value


def _at(soup: BeautifulSoup, where: str) -> Optional[Tag]:
    return soup.select_one(f'[data-sid="{where}"]' if re.fullmatch(r'p\d\d\.\d{3}', where) else where)


def apply_swap(soup: BeautifulSoup, swap: dict) -> None:
    """틀의 고정 글자 토막을 바꾼다. 새 글자의 줄바꿈은 `br`이 된다."""
    for where, pairs in swap.items():
        el = _at(soup, where)
        for old, new in pairs:
            node = next((n for n in el.find_all(string=True) if old in n), None) if el is not None else None
            if node is None:
                raise InkSlotError(f'틀에 바꿀 글자가 없다 ({where}: {old})')
            node.replace_with(*[x for x in _lines(soup, str(node).replace(old, new)) if isinstance(x, Tag) or str(x)])


def _is_spacer(el: Any) -> bool:
    return isinstance(el, Tag) and el.get('aria-hidden') == 'true' and not el.get_text(strip=True) and el.find(True) is None


def apply_drops(soup: BeautifulSoup, drops: list) -> None:
    """값이 없는 항목을 통째로 뺀다 - 빈 제목 · 설명 · 배지 · 폭 0인 막대를 남기지 않는다."""
    for where, up in drops:
        el = _at(soup, where)
        if el is None:
            raise InkSlotError(f'뺄 항목이 틀에 없다 ({where})')
        for _ in range(up):
            el = el.parent
        before, after = el.find_previous_sibling(), el.find_next_sibling()
        if _is_spacer(before):
            before.decompose()
        elif before is None and _is_spacer(after):
            after.decompose()
        el.decompose()


HOUR_REST, HOUR_PEAK = '#BDBDBD', '#141414'   # 33쪽 시간대 막대 - 틀은 견본의 가장 큰 칸(오후)만 검정으로 적어 두었다


def apply_hours(soup: BeautifulSoup, hours: dict, scale: float) -> None:
    """33쪽 시간대 - `{값 칸 sid: 비율 | None}`(위에서 아래로) · `scale` = 막대가 꽉 차는 값. 가장 큰 칸(같으면 앞) 하나만 검정. 값이 없는 칸은 새벽 칸의 꼴(점선 · —), 값이 있는 칸은 막대 꼴로 맞춘다."""
    cells = {s: _at(soup, s) for s in hours}
    if None in cells.values():
        raise InkSlotError(f'시간대 칸이 틀에 없다 ({[s for s, e in cells.items() if e is None]})')
    track = {s: e.find_previous_sibling('div') for s, e in cells.items()}
    solid = next(s for s, t in track.items() if t.find('div') is not None)
    empty = next(s for s, t in track.items() if t.find('div') is None)
    forms = {True: (_clone(track[solid]), cells[solid]['style']), False: (_clone(track[empty]), cells[empty]['style'])}
    seen = [s for s, v in hours.items() if v is not None]
    peak = max(seen, key=lambda s: hours[s]) if seen else None
    for s, v in hours.items():
        bar, style = forms[v is not None]
        bar = _clone(bar)
        cells[s]['style'] = style
        track[s].replace_with(bar)
        _set_text(cells[s], '—' if v is None else f'{v:g}')
        if v is None:
            continue
        fill = bar.find('div')
        fill['style'] = f'width: {min(100.0, max(0.0, v / scale * 100)):.1f}%; height: 100%; background: {HOUR_PEAK if s == peak else HOUR_REST}'


def apply_bars(soup: BeautifulSoup, bars: dict) -> None:
    """막대 폭 - 틀에는 견본 폭이 그대로 적혀 있다. `bars = {값 칸 sid: 폭(0 ~ 100) | None}`. None이면 이름 · 값 · 막대를 줄째 뺀다."""
    for sid, pct in bars.items():
        el = soup.select_one(f'[data-sid="{sid}"]')
        if el is None:
            continue
        row = el.parent
        track = el.find_previous_sibling('div')   # 한 줄 꼴(이름 · 막대 · 값)
        block = row
        if track is None:                         # 두 줄 꼴(이름 · 값 / 막대)
            track, block = row.find_next_sibling('div'), row.parent
        fill = track.find('div') if track is not None else None
        if fill is None or 'width:' not in (fill.get('style') or ''):
            raise InkSlotError(f'막대 자리를 찾지 못했다 ({sid})')
        if pct is None:
            block.decompose()
            continue
        fill['style'] = re.sub(r'(^|;\s*)width:\s*[^;]+', lambda m: f'{m.group(1)}width: {min(100.0, max(0.0, float(pct))):g}%', fill['style'], count=1)


def apply_pair_bars(soup: BeautifulSoup, bars: dict) -> None:
    """가운데에서 양쪽으로 뻗는 막대(31쪽) - `{(왼쪽 값 sid, 오른쪽 값 sid): (폭, 폭)}`. 틀에는 견본 폭이 적혀 있어 줄마다 반드시 바꾼다."""
    for (left, right), widths in bars.items():
        ends = [soup.select_one(f'[data-sid="{s}"]') for s in (left, right)]
        if None in ends:
            continue
        for track, pct in zip((ends[0].find_next_sibling('div'), ends[1].find_previous_sibling('div')), widths):
            fill = track.find('div') if track is not None else None
            if fill is None or not (fill.get('style') or '').startswith('width:'):
                raise InkSlotError(f'막대 자리를 찾지 못했다 ({left})')
            fill['style'] = re.sub(r'^width:\s*[^;]+', f'width: {pct}%', fill['style'])


def apply_venn(soup: BeautifulSoup, venn: dict) -> None:
    """27쪽 닮은 점 · 다른 점 - 틀은 견본의 분류(어느 축이 가운데인지)를 고정 글자로 적어 둔다. 그달 값으로 줄을 다시 세운다(줄 꼴은 첫 줄 복제).
    항목이 0개여도 제목과 상자는 남긴다 - 작은 꼴과 "없음"은 틀이 상자의 class와 자식 수로 고른다(v4.2.6)."""
    for head_sid, key, title in (('p27.041', 'near', None), ('p27.052', 'a', venn['heads'][0]), ('p27.057', 'b', venn['heads'][1])):
        head = soup.select_one(f'[data-sid="{head_sid}"]')
        rows = head.find_next_siblings('div')
        if title is not None:
            _set_text(head, title)
        for _ in range(len(rows), len(venn[key])):
            new = BeautifulSoup(str(rows[0]), 'html.parser').find('div')
            for x in new.select('[data-sid]'):
                del x['data-sid']
            rows[-1].insert_after(new)
            rows.append(new)
        for row, item in zip(rows, venn[key]):
            name, x, y = item
            _set_text(row.select_one('[data-const]'), name)
            _set_text(row.select_one('[data-slot]'), f'{x} · {y}')
        for row in rows[len(venn[key]):]:
            row.decompose()


def fill_ink(html: str, corner: Any = None, computed: Optional[dict] = None, bind: Optional[dict] = None,
             chooser: Any = None, widths: Optional[dict] = None, unnamed: Optional[list] = None) -> str:
    """ink 지면 하나를 채운다 - `slot_fill.fill`과 같은 계약. `unnamed`를 넘기면 값을 받지 못한 설명 칸을 거기에 담는다."""
    soup = BeautifulSoup(html, 'html.parser')
    filler = InkFiller(soup, Context(corner, computed, bind, widths), chooser)
    known = {e['data-sid'] for e in soup.select('[data-sid]')}
    stray = sorted((set(filler.by_sid) | set(filler.charts)) - known)
    if stray:
        raise InkSlotError(f'틀에 없는 자리에 값을 주었다: {stray[:5]}')
    for child in [c for c in soup.children if isinstance(c, Tag)]:
        filler.handle(child, corner)
    c = computed if isinstance(computed, dict) else {}
    if c.get('swap'):
        apply_swap(soup, c['swap'])
    if c.get('drops'):
        apply_drops(soup, c['drops'])
    if c.get('hours'):
        apply_hours(soup, *c['hours'])
    if c.get('bars'):
        apply_bars(soup, c['bars'])
    if c.get('pairBars'):
        apply_pair_bars(soup, c['pairBars'])
    if c.get('venn'):
        apply_venn(soup, c['venn'])
    if unnamed is not None:
        unnamed.extend(filler.unnamed)
    return str(soup)


__all__ = ['InkFiller', 'InkSlotError', 'fill_ink', 'is_empty', 'is_path', 'text_runs']
