"""슬롯 채움 모듈 - 지면 HTML의 슬롯 표시를 데이터로 채운다 (위임: 55-1, 55-2. 문법의 원본은 `render/issue/README.md` v1.1.1 §2·§3).

지면 HTML의 구조는 고치지 않는다. 이 모듈이 하는 일은 여섯 표시를 처리하는 것뿐이다.

    data-variant  같은 부모 아래 형제 중 이름이 고른 값과 같은 것 하나만 남긴다(고르는 기준은 README §3 - 호출부가 정한다)
    data-repeat   **컨테이너**에 붙는다. 첫 자식이 항목 틀이다 - 항목마다 복제하고, 나머지 견본 자식은 지운다
    data-if       값이 참일 때만 남긴다(`!경로`는 반대)
    data-optional 안의 슬롯 값(`data-slot`·`data-src` 모두)이 전부 비면 요소째 지운다
                  (값이 `src`면 사진 묶음 - 안의 사진이 하나도 없으면 글자가 있어도 지운다. ink 틀에만 있다)
    data-slot     요소의 글자를 값으로 바꾼다(줄바꿈은 `<br>`)
    data-src      `<img>`의 `src`를 사진 경로로 바꾼다 (`data-src="."`는 반복 항목 자체가 경로)
    data-width    값(0~100)을 그 요소의 `width:%`로 바꾼다(55-3, README v1.2.2 §2). 값이 없거나 범위 밖이거나 숫자가 아니면(`"34%"` 포함) **그 요소를 지운다** -
                  렌더를 실패시키지 않는다. 박힌 폭을 남기면 고치려던 결함(R29-1)이 그대로 남는다.

해석 순서는 **variant -> repeat -> if -> optional -> width**이다(README §2, R25-2). 한 요소 안에서도, 요소와 자손 사이에서도 이 순서다.
  - 지울 변형 안의 반복은 복제되지 않는다(variant를 부모가 자손보다 먼저 고르므로 그 가지는 방문하지 않는다).
  - `if`로 지운 가지의 빈 슬롯은 `optional` 판정에 세지 않는다(그 가지는 이미 트리에 없다).

경로 (README §2·§9)
  - `.`              현재 범위(반복 항목) 자신
  - `.a.b[0].c`      `.`으로 시작하면 현재 범위(반복 항목)에서 내려간다
  - `@이름.a.b`      `@`로 시작하면 렌더러가 계산해 넣는 코너 밖 값(`computed`)이다
  - `payload.x[i]`   그 밖은 **코너 봉투**(`header.*`·`payload.*`) 기준이다 - 반복 안에서도 봉투에서 시작한다
  - `[숫자]` 배열 번호, `[featured]`·`[i]`는 호출부가 묶어 준 번호(`bind`), `.length`는 배열 길이(`payload.articles.length`)

표시는 지우지 않는다 - 지면 CSS가 `[data-repeat=".turns"]`·`[data-variant="grid-2"]`로 속성을 읽는다(`base.css`·`tm-articles.html`).

비어 있는 값: None · 빈 문자열(공백뿐 포함) · 빈 배열 · 빈 객체. `0`·`False`는 값이 있다고 본다. `data-if`는 거기에 `False`를 거짓으로 더한다.
"""

from __future__ import annotations

import re
import sys

sys.dont_write_bytecode = True

from typing import Any, Callable, Optional

from bs4 import BeautifulSoup, NavigableString, Tag

# 변형 고르기: (같은 부모 아래 변형 이름들, 그 부모의 범위) -> 고른 이름. 못 고르면 None(모두 지운다).
VariantChooser = Callable[[frozenset, Any], Optional[str]]


def is_empty(value: Any) -> bool:
    """슬롯 값이 비었는가. `0`·`False`는 값이 있다."""
    if value is None:
        return True
    if isinstance(value, str):
        return value.strip() == ''
    if isinstance(value, (list, tuple, dict)):
        return len(value) == 0
    return False


def is_truthy(value: Any) -> bool:
    """`data-if` 판정 - 비어 있지 않고 `False`가 아니다."""
    return not is_empty(value) and value is not False


class Context:
    """경로 해석에 필요한 세 뿌리: 코너 봉투 · 코너 밖 값 · 번호 묶음."""

    def __init__(self, corner: Any = None, computed: Any = None, bind: Optional[dict] = None, widths: Optional[dict] = None) -> None:
        self.corner = corner
        self.computed = computed if computed is not None else {}
        self.bind = bind or {}
        self.widths = widths or {}   # `data-width` 경로 -> 숫자 폭. 디자인 resolve.js의 `cfg.width`(글자 `cfg.text`와 따로)와 같은 역할


_SEGMENT = re.compile(r'^([^\[\]]*)((?:\[[^\[\]]+\])*)$')
_BRACKET = re.compile(r'\[([^\[\]]+)\]')


def _step(current: Any, key: str, ctx: Context) -> Any:
    """한 걸음. 못 가면 None(던지지 않는다 - 지면이 값을 요구해도 지어내지 않는다)."""
    if isinstance(current, dict):
        return current.get(key)
    if isinstance(current, (list, tuple)):
        if key == 'length':
            return len(current)
        if key.isdigit():
            index = int(key)
            return current[index] if index < len(current) else None
        if key in ctx.bind:
            index = ctx.bind[key]
            return current[index] if isinstance(index, int) and 0 <= index < len(current) else None
        return None
    return None


def resolve(path: str, scope: Any, ctx: Context) -> Any:
    """경로 -> 값. 없는 경로는 None."""
    path = path.strip()
    if path == '.':
        return scope
    if path.startswith('@'):
        current: Any = ctx.computed
        rest = path[1:]
    elif path.startswith('.'):
        current = scope
        rest = path[1:]
    else:
        current = ctx.corner
        rest = path
    for part in rest.split('.'):
        m = _SEGMENT.match(part)
        if m is None or (m.group(1) == '' and m.group(2) == ''):
            return None
        name, brackets = m.group(1), m.group(2)
        if name != '':
            current = _step(current, name, ctx)
            if current is None:
                return None
        for key in _BRACKET.findall(brackets):
            current = _step(current, key.strip(), ctx)
            if current is None:
                return None
    return current


_WIDTH_TEXT = re.compile(r'^\d+(?:\.\d+)?$')


def parse_width(value: Any) -> Optional[float]:
    """`data-width` 값 -> 0~100 숫자. 없거나(None) 숫자가 아니거나 범위 밖이면 None(그 요소를 지운다).

    숫자 또는 숫자 글자(`34`)만 받는다. `34%` 같은 문자열은 받지 않는다 - 요소를 지운다(R48-6, 디자인 `resolve.js`의 `Number("34%")`는 NaN이라 같다).
    그 밖의 글자(`abc`)·`True`·`NaN`·빈 글자도 숫자가 아니다. 지면이 폭과 `34%` 글자를 같은 경로로 맡기는 자리(`@note.ratioPeople`)는
    호출부가 폭을 `widths`로 따로 숫자로 건넨다(`resolve.js`의 `cfg.width` / `cfg.text` 분리와 같다).
    """
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        number = float(value)
    elif isinstance(value, str):
        text = value.strip()
        if not _WIDTH_TEXT.match(text):
            return None
        number = float(text.rstrip('%'))
    else:
        return None
    if number != number or number < 0 or number > 100:  # NaN · 범위 밖
        return None
    return number


def _split_declarations(style: str) -> list:
    """`style` 속성을 선언 단위로 나눈다 - 괄호 안의 `;`은 나누지 않는다."""
    parts, depth, cur = [], 0, []
    for ch in style:
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth = max(0, depth - 1)
        if ch == ';' and depth == 0:
            parts.append(''.join(cur))
            cur = []
        else:
            cur.append(ch)
    parts.append(''.join(cur))
    return [p.strip() for p in parts if p.strip()]


def _apply_width(el: Tag, percent: float) -> None:
    """요소의 `width`를 값으로 바꾼다(`resolve.js`와 같게 `flex:none`도). 박혀 있던 `width`·`flex` 선언은 지운다. `min-width` 같은 다른 선언은 둔다."""
    kept = [d for d in _split_declarations(el.get('style', ''))
            if d.split(':', 1)[0].strip().lower() not in ('width', 'flex')]
    kept.append(f'width:{percent:g}%')
    kept.append('flex:none')
    el['style'] = ';'.join(kept)


def _text(value: Any) -> str:
    if isinstance(value, bool):
        return 'true' if value else 'false'
    return str(value)


_BR_SOUP = BeautifulSoup('', 'html.parser')


def _set_text(el: Tag, value: Any) -> None:
    """요소의 글자를 값으로 바꾼다. 줄바꿈은 `<br>` - 원문의 줄을 그대로 둔다."""
    el.clear()
    lines = _text(value).replace('\r\n', '\n').replace('\r', '\n').split('\n')
    for i, line in enumerate(lines):
        if i > 0:
            el.append(_BR_SOUP.new_tag('br'))
        el.append(NavigableString(line))


def _count_slots(el: Tag) -> int:
    n = 0
    for d in [el, *el.find_all(True)]:
        if d.has_attr('data-slot') or d.has_attr('data-src'):
            n += 1
    return n


def _clone(el: Tag) -> Tag:
    return BeautifulSoup(str(el), 'html.parser').find(True)


Tally = tuple  # (값이 찬 슬롯 수, 빈 슬롯 수)


class SlotFiller:
    def __init__(self, ctx: Context, chooser: Optional[VariantChooser] = None) -> None:
        self.ctx = ctx
        self.chooser = chooser

    # -- 한 요소 ------------------------------------------------------------

    def handle(self, el: Tag, scope: Any) -> Tally:
        """요소 하나: (부모가 이미 variant를 골랐다) -> repeat -> if -> 슬롯·자손 -> optional."""
        filled = empty = 0

        # 2. repeat: 컨테이너. 첫 자식이 틀이다.
        if el.has_attr('data-repeat'):
            filled, empty = self._expand_repeat(el, scope)
            return self._finish(el, scope, filled, empty, children_done=True)

        return self._finish(el, scope, 0, 0, children_done=False)

    def _finish(self, el: Tag, scope: Any, filled: int, empty: int, children_done: bool) -> Tally:
        # 3. if
        if el.has_attr('data-if'):
            expr = el['data-if'].strip()
            negate = expr.startswith('!')
            value = resolve(expr[1:] if negate else expr, scope, self.ctx)
            keep = is_truthy(value)
            if negate:
                keep = not keep
            if not keep:
                el.decompose()
                return 0, 0  # 지운 가지의 슬롯은 어떤 optional 판정에도 세지 않는다

        # 슬롯: 요소 자신
        if el.has_attr('data-slot'):
            value = self.slot_value(el, scope)
            if is_empty(value):
                el.clear()
                empty += 1
            else:
                self.put_text(el, value, scope)
                filled += 1
        group = self._photo_group(el)   # 사진 묶음(ink) - 자손을 처리하기 전에 센다
        if el.has_attr('data-src'):
            value = resolve(el['data-src'], scope, self.ctx)
            if is_empty(value):
                self.put_src(el, None)
                empty += 1
            else:
                self.put_src(el, _text(value))
                filled += 1

        # 자손 (repeat 컨테이너의 자식은 이미 처리됐다)
        if not children_done and not el.has_attr('data-slot'):
            self._apply_variants(el, scope)
            for child in [c for c in el.children if isinstance(c, Tag)]:
                f, e = self.handle(child, scope)
                filled += f
                empty += e

        # 4. optional: 안의 슬롯 값이 전부 비면 요소째 지운다. 슬롯이 하나도 없으면 판정하지 않는다.
        #    지운 요소의 빈 슬롯은 부모에게 그대로 올린다 - 디자인 `resolve.js`는 바깥 optional을 **안의 모든 슬롯**으로 판정한다.
        #    v1.2.3 틀의 겹친 optional("줄의 두 칸이 다 빠지면 줄도 빠진다", 84-d)이 이 규칙으로 선다. 0, 0을 돌려주면 빈 줄 틀이 남는다.
        #    m20-i1 ⑪: 값이 `src`면 사진 묶음이다 - 안의 사진(`data-src`)이 하나도 없으면 글자가 남아 있어도 묶음째 지운다(`resolve.js` 3단계와 같다).
        if group:
            if not any(d.has_attr('src') or d.has_attr('href') for d in [el, *el.select('[data-src]')] if d.has_attr('data-src')):
                el.decompose()
                return 0, filled + empty
        elif el.has_attr('data-optional') and empty > 0 and filled == 0:
            el.decompose()
            return 0, empty

        # 5. width: optional 다음이다 - 지워질 요소의 폭을 계산할 이유가 없다. 값이 없으면 그 요소를 지운다(실패 아님).
        #    지운 요소 안의 슬롯은 부모의 optional 판정에 이미 세어졌다(`resolve.js`도 optional 다음에 지운다).
        if el.has_attr('data-width'):
            path = el['data-width'].strip()
            percent = parse_width(self.ctx.widths[path] if path in self.ctx.widths else resolve(path, scope, self.ctx))
            if percent is None:
                el.decompose()
            else:
                _apply_width(el, percent)
        return filled, empty

    # -- 틀마다 다를 수 있는 자리 (m20-i1 - ink가 `ink_slots.InkFiller`에서 바꾼다. 지금 판 · garden은 이 값 그대로) ------------------

    def slot_value(self, el: Tag, scope: Any) -> Any:
        return resolve(el['data-slot'], scope, self.ctx)

    def put_text(self, el: Tag, value: Any, scope: Any) -> None:
        _set_text(el, value)

    def put_src(self, el: Tag, value: Optional[str]) -> None:
        if value is not None:
            el['src'] = value
        elif el.has_attr('src'):
            del el.attrs['src']

    def samples(self, children: list, template: Tag) -> list:
        """되풀이 상자의 견본 - 첫 자식 하나가 틀이다(ink는 견본 전부를 본다)."""
        return [template]

    def sample_for(self, samples: list, item: Any, index: int, count: int) -> Tag:
        """항목 하나에 쓸 틀의 새 복제본."""
        return _clone(samples[0])

    @staticmethod
    def _photo_group(el: Tag) -> bool:
        """`data-optional="src"` 상자인가 - 안에 사진 자리가 하나도 없으면 묶음으로 보지 않는다(`resolve.js`의 `srcs.length`)."""
        return el.get('data-optional') == 'src' and (el.has_attr('data-src') or el.select_one('[data-src]') is not None)

    # -- repeat -------------------------------------------------------------------

    def _expand_repeat(self, el: Tag, scope: Any) -> Tally:
        items = resolve(el['data-repeat'], scope, self.ctx)
        if not isinstance(items, (list, tuple)):
            items = []
        children = [c for c in el.children if isinstance(c, Tag)]
        if not children:
            return 0, 0
        template = _clone(children[0])
        samples = self.samples(children, template)
        for c in children:  # 첫 자식이 틀이다 - 틀과 나머지 견본을 치우고 항목마다 새로 놓는다
            c.decompose()
        template_slots = _count_slots(template)

        filled = empty = 0
        for n, item in enumerate(items):
            clone = self.sample_for(samples, item, n, len(items))
            el.append(clone)
            if template_slots == 0 and not isinstance(item, (dict, list, tuple)):
                # 값이 글자 하나인 배열(`@note.notUsed` 등) - 틀 요소의 글자가 곧 항목이다(README §2).
                if is_empty(item):
                    clone.decompose()
                    continue
                _set_text(clone, item)
                filled += 1
                continue
            f, e = self.handle(clone, item)
            filled += f
            empty += e
        if not items:
            empty += template_slots  # 항목이 없는 반복은 그 안의 슬롯이 전부 빈 것으로 센다(optional 판정용)
            if template_slots == 0:
                # R165-2 - 값이 글자 하나인 배열(`@note.notUsed` · `@note.emptyCorners`)은 틀 요소 글자가 곧 슬롯이다 - 항목이 없으면
                # 빈 슬롯 하나로 센다. 그래야 바깥 `data-optional`(목록 제목 포함)이 줄째 빠진다(빈 자리 문구 0). 디자인 `resolve.js`는
                # 이 경우를 판정하지 않는다(미리 보기 차이 - HANDOFF 묶음 6 모음)
                empty += 1
        return filled, empty

    # -- variant ------------------------------------------------------------------

    def _apply_variants(self, parent: Tag, scope: Any) -> None:
        """같은 부모 아래 `data-variant` 형제 하나만 남긴다. 부모가 자손보다 먼저 한다."""
        group = [c for c in parent.children if isinstance(c, Tag) and c.has_attr('data-variant')]
        if not group:
            return
        names = frozenset(c['data-variant'].strip() for c in group)
        chosen = self.chooser(names, scope) if self.chooser is not None else None
        for c in group:
            if chosen is None or c['data-variant'].strip() != chosen:
                c.decompose()


DATE_TIME_SLOTS = ('@da.startTime', '@da.endTime')


def _blank_time(value: Any) -> bool:
    """보기 값 안에 시각을 모르는 정류장이나 시작 · 종료 시각이 있는가."""
    if isinstance(value, dict):
        if 'placeName' in value and ('time' in value or 'seq' in value) and is_empty(value.get('time')):
            return True
        if any(k in value and is_empty(value[k]) for k in ('startTime', 'endTime')):
            return True
        return any(_blank_time(v) for v in value.values())
    return isinstance(value, (list, tuple)) and any(_blank_time(v) for v in value)


def optional_times(html: str, stem: str, corner: Any, computed: Any) -> str:
    """모르는 시각(R204-2) - 그 자리를 앞뒤의 구분점 · 빈 줄 · 이름표까지 비운다.
    모르는 시각이 든 데이트 지면에서만 시각 칸을 `data-optional`로 바꾼다. 그 밖의 지면은 받은 글자 그대로 돌려준다."""
    if not stem.startswith('da-') or not (_blank_time(as_payload(corner)) or _blank_time(computed)):
        return html
    soup = BeautifulSoup(html, 'html.parser')
    for el in soup.select('[data-slot=".time"]'):
        el['data-optional'] = ''
    for name in DATE_TIME_SLOTS:
        for el in soup.select(f'[data-slot="{name}"]'):   # 시작과 종료를 함께 담은 줄 · 숫자와 이름표를 함께 담은 칸
            el.parent['data-optional'] = ''
    return str(soup)


def as_payload(corner: Any) -> Any:
    return corner.get('payload') if isinstance(corner, dict) else None


def fill(html: str, corner: Any = None, computed: Optional[dict] = None, bind: Optional[dict] = None,
         chooser: Optional[VariantChooser] = None, widths: Optional[dict] = None) -> str:
    """HTML 문자열 + 데이터 -> 채워진 HTML 문자열. 지면 구조는 건드리지 않는다.

    corner    코너 봉투(`header`·`payload`). 접두 없는 경로의 뿌리
    computed  코너 밖 값(`@이름`)
    bind      `[i]`·`[featured]` 같은 이름 있는 배열 번호
    chooser   변형을 고르는 함수 - 기준은 README §3(호출부가 안다)
    widths    `data-width` 경로 -> 숫자 폭(0~100). 있으면 그 경로의 폭은 이 값을 쓴다(글자와 따로 - `resolve.js`의 `cfg.width`)
    """
    soup = BeautifulSoup(html, 'html.parser')
    filler = SlotFiller(Context(corner, computed, bind, widths), chooser)
    for child in [c for c in soup.children if isinstance(c, Tag)]:
        filler.handle(child, corner)
    return str(soup)
