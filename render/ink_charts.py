"""ink v4.2.7 그래프 다시 그리기 (위임 m20-i1 가-2 ①). 틀의 SVG는 견본 값으로 그려져 있어, 그달 값으로 **안쪽만** 다시 만든다.

모두 순수 함수 - 값 -> SVG 안쪽 글자. 자리 · 굵기 · 색 · 글자 크기는 틀의 값 그대로다(시험이 견본 값으로 다시 그려 틀과 대조한다).
값이 모자라면 None - 호출부가 그래프째 뺀다(견본 모양을 남기지 않는다). 네트워크 · 파일 0.
"""

from __future__ import annotations

import math
import sys
from html import escape
from typing import Any, Optional

sys.dont_write_bytecode = True

INK, GRID, SOFT, REST = '#141414', '#E2E2E2', '#8E8E8E', '#CFCFCF'
NUM_FONT = 'Saira Semi Condensed, Pretendard'
KO_FONT = 'Pretendard'
DASH = '1.2 1'


def _num(v: Any) -> Optional[float]:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v:
        return None
    return float(v)


def _nums(values: Any) -> Optional[list]:
    out = [_num(v) for v in values or []]
    return out if out and all(v is not None for v in out) else None


def _plain(v: float) -> str:
    return f'{v:g}'


def _line(x1: float, y1: float, x2: float, y2: float, stroke: str, width: float) -> str:
    return f'<line stroke="{stroke}" stroke-width="{width:g}" x1="{x1:.2f}" x2="{x2:.2f}" y1="{y1:.2f}" y2="{y2:.2f}"></line>'


def _text(x: float, y: float, s: str, size: float, fill: str = INK, font: str = NUM_FONT, anchor: str = '', extra: str = '') -> str:
    a = f' text-anchor="{anchor}"' if anchor else ''
    return f'<text fill="{fill}" font-family="{font}" font-size="{size:g}"{a}{extra} x="{x:.2f}" y="{y:.2f}">{escape(s)}</text>'


def _dot(x: float, y: float, solid: bool, r: float, r_open: float, w_open: float) -> str:
    if solid:
        return f'<circle cx="{x:.2f}" cy="{y:.2f}" fill="{INK}" r="{r:g}"></circle>'
    return f'<circle cx="{x:.2f}" cy="{y:.2f}" fill="#FFFFFF" r="{r_open:g}" stroke="{INK}" stroke-width="{w_open:g}"></circle>'


def _points(pts: list) -> str:
    return ' '.join(f'{x:.2f},{y:.2f}' for x, y in pts)


def _polyline(pts: list, solid: bool) -> str:
    dash = '' if solid else f' stroke-dasharray="{DASH}"'
    return f'<polyline fill="none" points="{_points(pts)}" stroke="{INK}"{dash} stroke-width="0.4"></polyline>'


def _spread(ys: list, gap: float) -> list:
    """마지막 점 옆 이름 둘의 높이 - 너무 붙으면 가운데를 두고 벌린다(글자 겹침 0)."""
    if len(ys) != 2 or abs(ys[0] - ys[1]) >= gap:
        return ys
    mid = (ys[0] + ys[1]) / 2
    first_up = ys[0] <= ys[1]
    return [mid - gap / 2, mid + gap / 2] if first_up else [mid + gap / 2, mid - gap / 2]


def _runs(xs: list, vals: list, y: Any) -> list:
    """값이 이어지는 구간마다 점의 목록 - 값이 없는 주(None)에서 끊는다."""
    runs: list = [[]]
    for x, v in zip(xs, vals):
        if v is None:
            runs.append([])
        else:
            runs[-1].append((x, y(v)))
    return runs


def reply_chart(a: Any, b: Any, names: list) -> Optional[str]:
    """두 사람의 결 - 주마다 답장 시간 중앙값(분) 두 선(R197-8). viewBox 0 0 84 46.
    값이 없는 주(None)는 점도 없고 선도 잇지 않는다. 값이 있는 주가 둘보다 적으면 그리지 않는다. 이름은 그 사람의 마지막 점 옆(값이 하나도 없는 사람은 이름도 없다)."""
    a, b = ([_num(v) for v in x or []] for x in (a, b))
    if len(a) != len(b) or sum(1 for x, y_ in zip(a, b) if x is not None or y_ is not None) < 2:
        return None
    seen = [v for v in a + b if v is not None]
    top = max(seen)
    step = next((s for s in (2, 5, 10, 15, 30, 60, 120, 240, 480) if s * 4 >= top), None)
    if step is None or min(seen) < 0:
        return None

    def y(v: float) -> float:
        return 38 - v / (step * 4) * 34
    xs = [14 + 62 * i / (len(a) - 1) for i in range(len(a))]
    out = []
    for k in range(5):
        yy = y(step * k)
        out += [_line(6, yy, 84, yy, GRID, 0.2), _text(3.6, yy + 0.9, str(step * k), 2.6, SOFT, anchor='end')]
    out += [_text(x, 44, f'W{i}', 2.8, anchor='middle', extra=' letter-spacing="0.3"') for i, x in enumerate(xs, 1)]
    for vals, solid in ((a, True), (b, False)):
        runs = _runs(xs, vals, y)
        out += [_polyline(run, solid) for run in runs if len(run) > 1]
        out += [_dot(px, py, solid, 1, 0.95, 0.35) for run in runs for px, py in run]
    last = [next(((x, y(v)) for x, v in zip(reversed(xs), reversed(vals)) if v is not None), None) for vals in (a, b)]
    if all(last) and last[0][0] == last[1][0]:
        last = [(p[0], yy) for p, yy in zip(last, _spread([p[1] for p in last], 3.6))]
    out += [_text(p[0] + 2, p[1] + 1, n, 2.6, font=KO_FONT) for p, n in zip(last, names) if p]
    return ''.join(out)


def trait_scale(a: Any, b: Any) -> Optional[str]:
    """성격 다섯 눈금 하나. viewBox 0 0 76 20 - 0 ~ 100."""
    a, b = _num(a), _num(b)
    if a is None or b is None or not (0 <= a <= 100 and 0 <= b <= 100):
        return None
    out = [_line(0, 10, 76, 10, REST, 0.25)]
    for t in (0, 50, 100):
        x = t * 0.76
        out += [_line(x, 8.8, x, 11.2, '#BDBDBD', 0.2), _text(x, 16.4, str(t), 2.6, SOFT, anchor='middle')]
    lo, hi = sorted((a * 0.76, b * 0.76))
    out += [_line(lo, 10, hi, 10, INK, 0.4), _dot(a * 0.76, 10, True, 1.5, 1.4, 0.4), _dot(b * 0.76, 10, False, 1.5, 1.4, 0.4)]
    return ''.join(out)


HEART_AXES = ((0, '친밀'), (120, '열정'), (240, '헌신'))   # 위 · 오른쪽 아래 · 왼쪽 아래


def heart_floor(a: Any, b: Any) -> int:
    """삼각형 눈금의 시작 - 값이 모두 45 이상이면 40, 아니면 0(그때는 "넓혀 그렸습니다" 문장도 쓰지 않는다)."""
    return 40 if min([*a, *b]) >= 45 else 0


def heart_triangle(a: Any, b: Any) -> Optional[str]:
    """마음의 모양 삼각형. viewBox 13 0 88 297. a · b = [친밀, 열정, 헌신]. 눈금은 값이 모두 45 이상이면 40부터, 아니면 0부터."""
    a, b = _nums(a), _nums(b)
    if a is None or b is None or len(a) != 3 or len(b) != 3 or not all(0 <= v <= 100 for v in a + b):
        return None
    base = heart_floor(a, b)

    def at(v: float, deg: float) -> tuple:
        r = 33 * (v - base) / (100 - base)
        return 55 + r * math.sin(math.radians(deg)), 110 - r * math.cos(math.radians(deg))
    out = []
    for k in range(1, 5):
        t = base + (100 - base) * k / 4
        ring = [at(t, d) for d, _ in HEART_AXES]
        out += [f'<polygon fill="none" points="{_points(ring)}" stroke="{GRID}" stroke-width="0.25"></polygon>',
                _text(56.4, ring[0][1] + 0.9, _plain(t), 2.4, SOFT)]
    out += [_line(55, 110, *at(100, d), GRID, 0.25) for d, _ in HEART_AXES]
    pa, pb = [at(v, d) for v, (d, _) in zip(a, HEART_AXES)], [at(v, d) for v, (d, _) in zip(b, HEART_AXES)]
    out += [f'<polygon fill="none" points="{_points(pa)}" stroke="{INK}" stroke-width="0.45"></polygon>',
            f'<polygon fill="none" points="{_points(pb)}" stroke="{INK}" stroke-dasharray="{DASH}" stroke-width="0.4"></polygon>']
    for p, q in zip(pa, pb):
        out += [_dot(*p, True, 1.1, 1, 0.35), _dot(*q, False, 1.1, 1, 0.35)]
    for x, y, anchor, (_d, name) in ((55, 73, 'middle', HEART_AXES[0]), (85.58, 131.5, 'start', HEART_AXES[1]), (24.42, 131.5, 'end', HEART_AXES[2])):
        out.append(_text(x, y, name, 3.4, font=KO_FONT, anchor=anchor, extra=' font-weight="700"'))
    return ''.join(out)


RADAR_KEYS = ('pus', 'emp', 'att', 'def', 'tac', 'rea')   # 위부터 시계 방향


def radar(stats: Any) -> Optional[str]:
    """연애리그 카드 육각형. viewBox 0 0 58 58."""
    vals = _nums([(stats or {}).get(k) for k in RADAR_KEYS]) if isinstance(stats, dict) else None
    if vals is None or not all(0 <= v <= 100 for v in vals):
        return None

    def at(r: float, i: int) -> tuple:
        t = math.radians(60 * i)
        return 29 + r * math.sin(t), 29 - r * math.cos(t)
    out = [f'<polygon fill="none" points="{_points([at(r, i) for i in range(6)])}" stroke="{GRID}" stroke-width="0.2"></polygon>' for r in (5.5, 11, 16.5, 22)]
    for i, k in enumerate(RADAR_KEYS):
        lx, ly = at(25.96, i)
        out += [_line(29, 29, *at(22, i), GRID, 0.2), _text(lx, ly + 1, k.upper(), 2.8, anchor='middle', extra=' letter-spacing="0.3"')]
    pts = [at(22 * v / 100, i) for i, v in enumerate(vals)]
    out.append(f'<polygon fill="{INK}" fill-opacity="0.08" points="{_points(pts)}" stroke="{INK}" stroke-width="0.45"></polygon>')
    out += [_dot(x, y, True, 0.9, 0.85, 0.35) for x, y in pts]
    return ''.join(out)


def weekly_ticks(values: list) -> Optional[tuple]:
    """주간 꺾은선 눈금 셋 - (아래, 간격). 두 그래프가 같은 눈금을 쓴다(값 전부에서 고른다)."""
    vals = _nums(values)
    if vals is None or min(vals) < 0 or max(vals) > 100:
        return None
    for step in (10, 15, 20, 25, 50):
        lo = min(math.floor(min(vals) / 5) * 5, 100 - 2 * step)
        if lo + 2 * step >= max(vals):
            return lo, step
    return None


def weekly_chart(a: Any, b: Any, names: list, ticks: Optional[tuple], labels: Optional[list] = None) -> Optional[str]:
    """연애리그 주간 꺾은선. viewBox 0 0 88 30. 가로 칸 = 그달의 모든 주 - 대화가 없는 주(None)는 자리만 두고 점도 없고 선도 잇지 않는다.
    대화가 있는 주가 둘보다 적으면 그리지 않는다. 마지막 점 옆 "이름 값"."""
    a, b = ([_num(v) for v in x or []] for x in (a, b))
    if ticks is None or len(a) != len(b) or any((x is None) != (y_ is None) for x, y_ in zip(a, b)) or sum(v is not None for v in a) < 2:
        return None
    lo, step = ticks

    def y(v: float) -> float:
        return 25 - (v - lo) / step * 10
    xs = [8 + 66 * i / (len(a) - 1) for i in range(len(a))]
    out = []
    for k in range(3):
        yy = 25 - 10 * k
        out += [_line(6, yy, 78, yy, GRID, 0.2), _text(4, yy + 0.9, _plain(lo + step * k), 2.5, SOFT, anchor='end')]
    last = max(i for i, v in enumerate(a) if v is not None)
    ends = _spread([y(a[last]), y(b[last])], 3.4)
    for vals, solid, name, end in ((a, True, names[0], ends[0]), (b, False, names[1], ends[1])):
        runs = _runs(xs, vals, y)
        out += [_polyline(run, solid) for run in runs if len(run) > 1]
        out += [_dot(px, py, solid, 0.9, 0.85, 0.35) for run in runs for px, py in run]
        out.append(_text(xs[last] + 2.4, end + 1, f'{name} {_plain(vals[last])}', 2.6, font=KO_FONT))
    labels = labels or [f'W{i}' for i in range(1, len(a) + 1)]
    out += [_text(x, 30.5, s, 2.6, anchor='middle') for x, s in zip(xs, labels)]
    return ''.join(out)


WEEKDAYS = ('월', '화', '수', '목', '금', '토', '일')


def weekday_bars(percents: Any) -> Optional[str]:
    """어깨너머 요일 막대. viewBox 0 0 101 38. 가장 큰 막대(같으면 앞 요일) 하나만 진하게."""
    vals = _nums(percents)
    if vals is None or len(vals) != 7 or min(vals) < 0 or max(vals) <= 0:
        return None
    k = min(1.5, 27 / max(vals))
    peak = vals.index(max(vals))
    out = []
    for i, (v, name) in enumerate(zip(vals, WEEKDAYS)):
        x, h = 4.04 + 101 / 7 * i, v * k
        out += [f'<rect fill="{INK if i == peak else REST}" height="{h:.2f}" width="6.35" x="{x:.2f}" y="{30 - h:.2f}"></rect>',
                _text(x + 3.174, 30 - h - 1.6, _plain(v), 3, anchor='middle'),
                _text(x + 3.174, 35, name, 3, font=KO_FONT, anchor='middle', extra=' font-weight="700"')]
    out.append(_line(0, 30, 101, 30, INK, 0.25))
    return ''.join(out)
