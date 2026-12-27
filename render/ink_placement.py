"""ink 사진 배치 (위임 m20-i2d ①) - 자리마다 사진 한 장과 자르는 위치를 정한다. 지금 판 · garden 길은 이 모듈을 부르지 않는다.

  자리의 조건  `render/issue/ink/slots/PHOTO_SLOTS.json`. 데이트 여섯 자리의 정류장과 채우는 차례는 위임 0절 · 1절
  읽은 값     I2 다의 배치 임시 파일(상자 · 종류 · 사람 수 · 글자를 얹지 못할 까닭). 파일이 없으면 사진 동의가 없는 길이다(6절)
  잰 값       사진마다 한 번만 받아 잰다. 지면을 다시 짜도 다시 재지 않는다
  결과        자리 id · 사진 · 가로와 세로 백분율(소수 한 자리). 고른 까닭은 저장하지 않는다

AI · 네트워크 · 시계 · 난수 0. 같은 재료면 사진이 들어온 차례와 상관없이 같은 배치다.
"""

from __future__ import annotations

import collections
import datetime as _dt
import json
import math
import re
import sys
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Iterator, Optional

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
SLOTS_FILE = HERE / 'issue' / 'ink' / 'slots' / 'PHOTO_SLOTS.json'

# 묶음 - 앞의 둘이 기록에 묶인 자리
COUPLE, ARTICLE, ONDOLOG = 0, 1, 2

LOOSE_CROP = 0.60           # R210-7 - 두 사람이 붙인 자리는 여기까지 잘라도 싣는다
SAFE_CROP = 0.15            # 6절 - 읽지 못한 사진에서 얼굴이 걸릴 수 있다고 보는 비율
FACE_MIN = 0.05             # R210-8 - 사진 짧은 변의 5%보다 작은 얼굴은 보지 않는다
TRIM_MM = 5.0
MIN_DPI = 150
COVER_MIN_PX = 1600         # R210-9 - 지금 판의 1,170px(`compose.COVER_MIN_SHORT_SIDE_PX`)과 따로
FULL_MIN_PX = 1240
CONTRAST_MIN = 3.0          # 틀 감사(`tools/check.py`)와 같은 값
TITLE_CONTRAST_MIN = 2.7    # R221-2 - `tm-opener`의 첫 글자 영역(80pt 고정 제목 "이달의 우리")만. tm-river 2.72
WRITING_MUCH = 0.10
CROP_STEP = 0.05
PEOPLE_MANY = 3

# 견본 사진으로 정한 문턱(보고 3번의 표)
COVER_TONE_MIN = 0.35       # 창(쪽 x 110~210mm)과 제호 구멍(x 48~110mm)의 평균 밝기. cover-rose 0.46 · 0.39
OPENER_TONE_MAX = 0.60      # tm-river 0.56
DARK_TONE_MAX = 0.35        # tm-exhibit 0.15 / 떨어져야 하는 da-apt 0.39 · da-park 0.46
BLACK_TONE_MAX = 0.08       # R221-3 - 거의 검은 사진 = 밝기와 표준편차가 둘 다 이보다 낮을 때. p16 0.05 · 0.04, p28 0.05 · 0.04 / 남는 p34 0.08 · 0.10
BLACK_EVEN_MAX = 0.06
EVEN_MAX = 0.15             # 글자 영역 안 밝기의 표준편차. tm-river 0.12 · tm-exhibit 0.03 / da-park 0.23
EVEN_MAX_NO_CONSENT = 0.12  # 사진 동의가 없으면 더 엄하게(6절)
SHARP_MIN = 3.0             # 이보다 흐리면 뒤로. 견본에서 가장 흐린 guest-dessert 3.4

VIEW_PX = 384               # 화면을 재는 축소본의 긴 변
SHARP_PX = 1280             # 또렷한 정도를 재는 크기 - 크기가 다르면 견줄 수 없다
UNKNOWN_SIZE = (1800, 2400) # 저장된 크기가 없고 파일도 없을 때(지면만 짜는 길)

# 표지 - SVG의 사진 상자(틀 `cover-photo.html`)와 쪽에 보이는 창
COVER_BOX = (334.125, 445.5)
COVER_AT = (48.0, -74.25)
COVER_WINDOW = (110.0, 0.0, 210.0, 297.0)
COVER_HOLE = (48.0, 0.0, 110.0, 297.0)
STOP_TALL, STOP_WIDE = (95.0, 157.4), (95.0, 92.6)

SHADES = {   # 틀이 사진 위에 덮는 그늘 [(위 mm, 아래 mm, 위 알파, 아래 알파, 색)] - `tm-opener.html`. 시험이 틀과 대조한다
    'tm-opener': ((0.0, 80.0, 0.28, 0.0, (20, 24, 40)), (167.0, 297.0, 0.0, 0.62, (14, 18, 30))),
}
TRIMS = {    # 재단선까지 닿는 변(원래 쪽에서). 왼쪽 · 위 · 오른쪽 · 아래
    'tm-opener': 'LTRB', 'tm-story-dark': 'LTRB', 'da-night': 'LR', 'da-close-big': 'TR',
}
TEXT_SLOTS = frozenset({'cover', 'tm-opener', 'tm-story-dark'})


class PlacementError(Exception):
    """배치할 수 없다 - 호출부가 렌더를 멈춘다."""


@dataclass(frozen=True)
class SlotRule:
    id: str
    box: tuple
    at: tuple            # 틀의 object-position (0~1)
    max_crop: float
    order: int
    text: tuple
    native: str
    flips: bool


def _rules() -> dict:
    out = {}
    for s in json.loads(SLOTS_FILE.read_text(encoding='utf-8'))['slots']:
        x, y = (float(v) / 100 for v in re.findall(r'([\d.]+)%', s['object_position'])[:2])
        box = COVER_BOX if s['id'] == 'cover' else tuple(float(v) for v in s['box_mm'])
        out[s['id']] = SlotRule(s['id'], box, (x, y), float(s['max_crop']), int(s['fill_order']), tuple(map(tuple, s['text_areas'])), s['mirror']['native_side'], bool(s['mirror']['text_areas_flip']))
    return out


RULES = _rules()


@dataclass
class Photo:
    path: str
    w: int
    h: int
    day: Optional[_dt.date] = None
    minute: Optional[int] = None
    place: str = ''
    read: Optional[dict] = None     # 읽은 값 - 상자는 0~1
    view: Any = None                # 축소본(sRGB 0~1). None = 재지 않음
    sharp: Optional[float] = None

    @property
    def id(self) -> str:
        return Path(self.path).stem

    @property
    def early(self) -> tuple:
        return (str(self.day or '9999'), 9999 if self.minute is None else self.minute, self.id)


@dataclass(frozen=True)
class Pick:
    path: str
    x: float
    y: float
    box: tuple                 # mm
    small: bool = False        # 150DPI보다 낮다(두 사람이 붙인 자리만)
    reused: bool = False


@dataclass
class Want:
    """지면이 바라는 자리 하나(또는 `da-stops` 한 면). `tiers` = 앞의 것에서 찾고 없으면 다음."""
    key: str
    id: str
    group: int
    tiers: list
    after: Optional[str] = None
    lead: bool = False                      # 대표 데이트(5절)
    second: Optional[str] = None            # `da-stops` - 둘째 칸의 열쇠. `tiers`는 정류장마다의 사진
    reuse: bool = False                     # 이미 실린 사진도 된다(`guess`)


@dataclass
class Fit:
    x: float
    y: float
    crop: float
    small: bool


# ---------------------------------------------------------------------------
# 한 장을 한 자리에 - 2절 · 7절
# ---------------------------------------------------------------------------

def crop_of(w: float, h: float, box: tuple) -> float:
    """상자를 채울 때 잘려 나가는 비율."""
    a, b = w / h, box[0] / box[1]
    return max(0.0, 1 - min(a / b, b / a))


def _linear(c: Any) -> Any:
    import numpy as np
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def white_contrast(area: Any) -> float:
    """흰 글자와 그 자리 평균 밝기의 대비(틀 감사와 같은 식)."""
    return 1.05 / (float((_linear(area) @ [0.2126, 0.7152, 0.0722]).mean()) + 0.05)


def _gray(area: Any) -> Any:
    return area @ [0.299, 0.587, 0.114]


def _part(view: Any, x0: float, y0: float, x1: float, y1: float) -> Any:
    h, w = view.shape[:2]
    a, b = min(w - 1, max(0, round(x0 * w))), min(h - 1, max(0, round(y0 * h)))
    return view[b:max(b + 1, round(y1 * h)), a:max(a + 1, round(x1 * w))]


def shaded(view: Any, slot: str, height: float = 297.0) -> Any:
    """틀이 덮는 그늘까지 합친 색."""
    import numpy as np
    y = (np.arange(view.shape[0]) + 0.5) / view.shape[0] * height
    for top, bottom, a0, a1, color in SHADES.get(slot, ()):
        k = (y - top) / (bottom - top)
        alpha = np.where((k >= 0) & (k <= 1), a0 + (a1 - a0) * k, 0.0)[:, None, None]
        view = view * (1 - alpha) + np.array(color) / 255 * alpha
    return view


def text_areas(rule: SlotRule, side: str) -> list:
    """글자 영역 - 틀이 원래 쪽과 반대 쪽에 놓이면 좌우를 뒤집는다(사진은 뒤집지 않는다)."""
    flip = rule.flips and side != rule.native
    return [(1 - x1, y0, 1 - x0, y1) if flip else (x0, y0, x1, y1) for x0, y0, x1, y1 in rule.text]


def safe_zone(rule: SlotRule, box: tuple, side: str) -> tuple:
    """얼굴이 통째로 들어와야 하는 곳(상자의 0~1). 재단선에 닿는 변은 5mm 안쪽, 표지는 쪽에 보이는 창 안."""
    if rule.id == 'cover':
        x0, y0, x1, y1 = COVER_WINDOW
        return ((x0 - COVER_AT[0]) / box[0], (y0 + TRIM_MM - COVER_AT[1]) / box[1], (x1 - TRIM_MM - COVER_AT[0]) / box[0], (y1 - TRIM_MM - COVER_AT[1]) / box[1])
    edges = TRIMS.get(rule.id, '')
    if side != rule.native:
        edges = edges.translate(str.maketrans('LR', 'RL'))
    m = lambda e, size: TRIM_MM / size if e in edges else 0.0  # noqa: E731
    return m('L', box[0]), m('T', box[1]), 1 - m('R', box[0]), 1 - m('B', box[1])


def big_faces(p: Photo) -> list:
    """검사할 얼굴 상자(0~1). 배경에 지나가는 작은 얼굴은 뺀다."""
    short = min(p.w, p.h)
    return [f for f in (p.read or {}).get('faces', ()) if min((f[2] - f[0]) * p.w, (f[3] - f[1]) * p.h) >= FACE_MIN * short - 1e-6]


def _holds(a: float, b: float, lo: float, hi: float) -> bool:
    """주인공이 화면 안에 있다 - 통째로 들어오거나, 화면보다 커서 화면을 가득 채운다."""
    return (a >= lo - 1e-6 and b <= hi + 1e-6) or (a <= lo + 1e-6 and b >= hi - 1e-6)


def fit(p: Photo, rule: SlotRule, box: tuple, side: str, group: int, consent: bool) -> Any:
    """들어가면 `Fit`, 아니면 까닭의 종류(글자)."""
    crop = crop_of(p.w, p.h, box)
    loose = group == COUPLE
    if crop > (max(LOOSE_CROP, rule.max_crop) if loose else rule.max_crop) + 1e-9:
        return 'crop'
    read = p.read
    if not loose:
        if read and read.get('skip'):
            return 'skip'
        if consent and read is None and (rule.id in TEXT_SLOTS or crop > SAFE_CROP + 1e-9):
            return 'unread'
    wide = p.w / p.h > box[0] / box[1]   # 넓은 사진은 좌우가, 긴 사진은 위아래가 잘린다
    kept = 1 - crop
    px = (p.w * kept, p.h) if wide else (p.w, p.h * kept)
    small = px[0] / (box[0] / 25.4) < MIN_DPI - 1e-6
    if rule.id == 'cover':
        if min(p.w, p.h) < COVER_MIN_PX:
            return 'size'
    elif rule.id in TEXT_SLOTS:
        if round(min(px)) < FULL_MIN_PX:
            return 'size'
    elif small and not loose:
        return 'size'

    axis = 0 if wide else 1
    free = crop
    subject = (read or {}).get('subject')
    faces = big_faces(p)
    home = rule.at[axis]
    if free < 1e-6:
        spots = [round(home * 100, 1)]
    elif subject is None and not faces:
        spots = [round(home * 100, 1)]
    else:
        want = home * free if subject is None else (subject[axis] + subject[axis + 2]) / 2 - home * kept
        want = min(max(want / free, 0.0), 1.0) * 100
        spots = sorted((n / 10 for n in range(1001)), key=lambda v: (round(abs(v - want), 6), v))
    zone = safe_zone(rule, box, side)
    areas = text_areas(rule, side)
    why, seen = 'face', set()
    for at in spots:
        start = at / 100 * free

        def seat(b: tuple) -> list:
            """사진의 상자 -> 잘린 화면(0~1)."""
            out = list(b)
            for k in (axis, axis + 2):
                out[k] = (b[k] - start) / kept
            return out
        boxes = [seat(f) for f in faces]
        if any(b[0] < zone[0] - 1e-6 or b[1] < zone[1] - 1e-6 or b[2] > zone[2] + 1e-6 or b[3] > zone[3] + 1e-6 for b in boxes):
            continue
        if any(b[0] < x1 and b[2] > x0 and b[1] < y1 and b[3] > y0 for b in boxes for x0, y0, x1, y1 in areas):
            continue
        if subject is not None and (rule.id == 'cover' or crop > rule.max_crop + 1e-9):
            s = seat(subject)
            frame = ((COVER_WINDOW[0] - COVER_AT[0]) / box[0], (COVER_WINDOW[1] - COVER_AT[1]) / box[1], (COVER_WINDOW[2] - COVER_AT[0]) / box[0], (COVER_WINDOW[3] - COVER_AT[1]) / box[1]) if rule.id == 'cover' else (0.0, 0.0, 1.0, 1.0)
            if not (_holds(s[0], s[2], frame[0], frame[2]) and _holds(s[1], s[3], frame[1], frame[3])):
                why = 'subject'
                continue
        dark = group == ONDOLOG or rule.id == 'tm-story-dark'   # 거의 검은 사진을 보는 자리 - 두 사람의 기록과 작은 기사 사진은 그대로 싣는다
        if (dark or rule.id in TEXT_SLOTS) and p.view is not None:
            rows = p.view.shape[1 - axis]
            cut = round(start * rows)
            if cut in seen:   # 축소본에서 같은 화면이다
                continue
            seen.add(cut)
            bad = ('black' if dark and _black(_cropped(p.view, axis, start, kept)) else '') or (_tone(p, rule, areas, axis, start, kept, consent) if rule.id in TEXT_SLOTS else '')
            if bad:
                why = bad
                continue
        x, y = (round(v * 100, 1) for v in rule.at)
        return Fit(at if axis == 0 else x, at if axis == 1 else y, crop, loose and small)   # 작은 것을 뒤로 하고 세는 일은 두 사람이 붙인 자리만(R220-4)
    return why


def _cropped(view: Any, axis: int, start: float, kept: float) -> Any:
    return _part(view, start, 0, start + kept, 1) if axis == 0 else _part(view, 0, start, 1, start + kept)


def _black(view: Any) -> bool:
    g = _gray(view)
    return float(g.mean()) < BLACK_TONE_MAX and float(g.std()) < BLACK_EVEN_MAX


def _tone(p: Photo, rule: SlotRule, areas: list, axis: int, start: float, kept: float, consent: bool) -> str:
    """글자가 얹히는 자리의 밝기 · 고르기 · 대비 - 잘린 뒤의 화면에서. 괜찮으면 빈 글자."""
    view = _cropped(p.view, axis, start, kept)
    if rule.id == 'cover':
        for x0, y0, x1, y1 in (COVER_WINDOW, COVER_HOLE):
            seen = _part(view, (x0 - COVER_AT[0]) / COVER_BOX[0], (y0 - COVER_AT[1]) / COVER_BOX[1], (x1 - COVER_AT[0]) / COVER_BOX[0], (y1 - COVER_AT[1]) / COVER_BOX[1])
            if float(_gray(seen).mean()) < COVER_TONE_MIN:
                return 'tone'
        return ''
    if float(_gray(view).mean()) > (DARK_TONE_MAX if rule.id == 'tm-story-dark' else OPENER_TONE_MAX):
        return 'tone'
    view = shaded(view, rule.id)
    limit = EVEN_MAX if consent else EVEN_MAX_NO_CONSENT
    for n, a in enumerate(areas):
        part = _part(view, *a)
        if float(_gray(part).std()) > limit:
            return 'uneven'
        if white_contrast(part) < (TITLE_CONTRAST_MIN if rule.id == 'tm-opener' and n == 0 else CONTRAST_MIN):
            return 'contrast'
    return ''


def cover_rect(p: Photo, x: float, y: float) -> tuple:
    """SVG `<image>`의 x · y · width · height(mm) - 상자를 채운 사진 전체를 백분율 자리에 놓는다."""
    scale = max(COVER_BOX[0] / p.w, COVER_BOX[1] / p.h)
    w, h = p.w * scale, p.h * scale
    return tuple(round(v, 3) for v in (COVER_AT[0] - (w - COVER_BOX[0]) * x / 100, COVER_AT[1] - (h - COVER_BOX[1]) * y / 100, w, h))


def one_stop_box(p: Photo) -> tuple:
    """R219-2 - 사진이 한 장인 정류장 면의 칸: 둘 가운데 덜 잘리는 크기."""
    return STOP_TALL if crop_of(p.w, p.h, STOP_TALL) < crop_of(p.w, p.h, STOP_WIDE) else STOP_WIDE


# ---------------------------------------------------------------------------
# 여럿 가운데 하나 - 3절
# ---------------------------------------------------------------------------

def much_writing(p: Photo, rule: SlotRule, f: Fit, box: tuple) -> bool:
    kept = 1 - f.crop
    axis = 0 if p.w / p.h > box[0] / box[1] else 1
    lo = (f.x if axis == 0 else f.y) / 100 * f.crop
    total = 0.0
    for b in (p.read or {}).get('writing', ()):
        a = [max(0.0, b[0]), max(0.0, b[1]), min(1.0, b[2]), min(1.0, b[3])]
        a[axis], a[axis + 2] = max(a[axis], lo), min(a[axis + 2], lo + kept)
        total += max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    return total / kept > WRITING_MUCH


def liking(p: Photo, rule: SlotRule, f: Fit, box: tuple, big_kind: Optional[str]) -> int:
    """표의 "먼저"와 "뒤로" - 0이 먼저."""
    r = p.read
    if r is None:
        return 1
    kind, faces = r.get('kind'), bool(big_faces(p))
    sid = rule.id
    if sid == 'cover':
        if faces or much_writing(p, rule, f, box):
            return 3
        if kind not in ('view', 'object') or r.get('people') != 0:
            return 2
        s = r.get('subject')
        if s is None:
            return 1
        rect = cover_rect(p, f.x, f.y)
        cx, cy = rect[0] + (s[0] + s[2]) / 2 * rect[2], rect[1] + (s[1] + s[3]) / 2 * rect[3]
        return 0 if cx >= 105 and cy >= 148.5 else 1
    if sid == 'da-hero':
        return 0 if kind in ('view', 'place') else 2 if kind == 'food' else 1
    if sid in ('da-night', 'da-close-big'):
        return {'view': 0, 'place': 1}.get(kind, 2)
    if sid == 'da-close-small':
        return 1 if big_kind is not None and kind == big_kind else 0
    if sid == 'tm-opener' or sid.startswith('postcard-'):
        return 2 if faces else 0 if kind == 'view' else 1
    if sid.startswith('guest-'):
        return 0 if kind in ('object', 'food', 'hands') else 1
    if sid == 'calendar':
        return 2 if faces or much_writing(p, rule, f, box) else 0 if kind in ('view', 'place') else 1
    return 1


# ---------------------------------------------------------------------------
# 한 권 - 0절 5 · 4절
# ---------------------------------------------------------------------------

def _turn(sid: str) -> float:
    """온도록이 고르는 자리의 차례 = `fill_order`. `dna`만 게스트 여섯 앞으로 - 데이트 기록의 손 사진만 받아 고를 것이 가장 적다(R221-4)."""
    return min(r.order for r in RULES.values() if r.id.startswith('guest-')) - 0.5 if sid == 'dna' else RULES[sid].order


class Board:
    """바라는 자리 목록 -> 자리마다의 사진."""

    def __init__(self, photos: dict, consent: bool, sides: dict, memo: Optional[dict] = None) -> None:
        self.photos, self.consent, self.sides = photos, consent, sides
        self.memo = {} if memo is None else memo
        self.picks: dict = {}
        self.empty: dict = {}
        self.why: dict = {}       # 까닭 한 줄에 쓸 것 - 메모리에만 있다
        self.used: set = set()
        self.days: collections.Counter = collections.Counter()

    def decided(self) -> dict:
        """{자리: Pick | None(비움)}."""
        return {**{k: None for k in self.empty}, **self.picks}

    def fit(self, path: str, w: Want, sid: str, box: Optional[tuple] = None) -> Any:
        rule = RULES[sid]
        box = box or rule.box
        side = self.sides.get(w.key) or rule.native
        key = (path, sid, box, side, w.group)
        if key not in self.memo:
            self.memo[key] = fit(self.photos[path], rule, box, side, w.group, self.consent)
        return self.memo[key]

    def rank(self, path: str, w: Want, sid: str, f: Fit, box: tuple) -> tuple:
        p, r = self.photos[path], self.photos[path].read
        big = self.photos[self.picks[w.after].path].read if w.after in self.picks else None
        far = 0
        if sid == 'postcard-2' and w.after in self.picks:   # 두 엽서는 서로 다른 장소 - 모르는 곳은 뒤로
            far = 0 if p.place and self.photos[self.picks[w.after].path].place else 1
        return (
            f.small,
            not self.consent and w.group != COUPLE and f.crop > SAFE_CROP + 1e-9,
            self.consent and w.group == ONDOLOG and (r is None or r.get('people') is None or r['people'] >= PEOPLE_MANY),
            self.consent and r is None,
            liking(p, RULES[sid], f, box, (big or {}).get('kind')) + far,
            math.floor(f.crop / CROP_STEP + 1e-6),
            p.sharp is not None and p.sharp < SHARP_MIN,
            self.days[p.day],
            *p.early,
        )

    def best(self, tier: list, w: Want, sid: str, boxes: Optional[list] = None, taken: bool = False) -> tuple:
        """(사진, Fit, 상자) 또는 (None, 까닭들, None)."""
        rule, found, whys = RULES[sid], [], collections.Counter()
        for path in dict.fromkeys(tier):
            if path in self.used and not taken:
                whys['used'] += 1
                continue
            if path not in self.photos:
                whys['gone'] += 1
                continue
            if sid == 'dna' and (self.photos[path].read or {}).get('kind') != 'hands':
                whys['kind'] += 1
                continue
            if sid == 'postcard-2' and w.after in self.picks:
                other = self.photos[self.picks[w.after].path].place
                if other and other == self.photos[path].place:
                    whys['place'] += 1
                    continue
            box = one_stop_box(self.photos[path]) if boxes == ['one'] else rule.box
            use = ('da-stop-1' if box == STOP_TALL else 'da-stop-2') if boxes == ['one'] else sid
            f = self.fit(path, w, use, box)
            if isinstance(f, str):
                whys[f] += 1
                continue
            found.append((self.rank(path, w, use, f, box), path, f, box))
        if not found:
            return None, whys, None
        rank, path, f, box = min(found, key=lambda x: x[0])
        self.why[w.key] = {'crop': f.crop, 'of': len(found), 'seen': len(set(tier)), 'rank': rank}
        return path, f, box

    def put(self, key: str, path: str, f: Fit, box: tuple, reused: bool = False) -> None:
        self.picks[key] = Pick(path, f.x, f.y, box, f.small, reused)
        self.empty.pop(key, None)
        self.used.add(path)
        self.days[self.photos[path].day] += 1

    def leave(self, key: str, whys: Any) -> None:
        self.empty[key] = sorted(whys) or ['none']

    def options(self, w: Want) -> int:
        """지금 고를 수 있는 사진의 수 - 적은 자리부터 채운다."""
        free = lambda tier, sid: sum(1 for p in set(tier) if p in self.photos and p not in self.used and not isinstance(self.fit(p, w, sid), str))  # noqa: E731
        if w.second:
            return min((free(t, s) for t, s in zip(w.tiers, ('da-stop-1', 'da-stop-2')) if t), default=0)
        if w.id == 'da-stop-1':   # 한 장뿐인 면 - 두 크기 가운데 하나라도 되는 사진
            return sum(1 for p in {p for t in w.tiers for p in t} if p in self.photos and p not in self.used
                       and any(not isinstance(self.fit(p, w, s), str) for s in ('da-stop-1', 'da-stop-2')))
        return free([p for t in w.tiers for p in t], w.id)

    def stops_page(self, w: Want) -> None:
        """`da-stops` 한 면 - 두 장이면 두 칸, 한 장이면 덜 잘리는 칸 하나를 위에(R219-2)."""
        have = [t for t in w.tiers if t]
        whys: collections.Counter = collections.Counter()
        order = have
        if len(have) >= 2:
            a = self.best(have[0], w, 'da-stop-1')
            b = self.best([p for p in have[1] if p != a[0]], w, 'da-stop-2')
            if a[0] and b[0]:
                self.put(w.key, *a)
                self.put(w.second, *b)
                return
            whys += b[1] if a[0] else a[1]
            order = [have[1], have[0]] if b[0] else have
        for tier in order:
            path, f, box = self.best(tier, w, 'da-stop-1', ['one'])
            if path:
                self.put(w.key, path, f, box)
                break
            whys += f
        else:
            self.leave(w.key, whys)
        if len(have) >= 2:
            self.leave(w.second, whys)

    def one(self, w: Want, tiers: list) -> bool:
        whys: collections.Counter = collections.Counter()
        for tier in tiers:
            path, f, box = self.best(tier, w, w.id)
            if path:
                self.put(w.key, path, f, box)
                return True
            whys += f
        self.leave(w.key, whys)
        return False

    def run(self, wants: list) -> 'Board':
        bound = [w for w in wants if w.group != ONDOLOG]
        held = {p for w in bound for t in w.tiers for p in t}
        left = list(bound)
        while left:
            waiting = {w.key for w in left}
            ready = [w for w in left if w.after not in waiting]
            w = min(ready, key=lambda v: (self.options(v), v.group, RULES[v.id].order, v.key))
            left.remove(w)
            self.stops_page(w) if w.id == 'da-stop-1' else self.one(w, w.tiers)
        for w in sorted((w for w in wants if w.group == ONDOLOG), key=lambda v: (_turn(v.id), v.key)):
            every = [p for t in w.tiers for p in t]
            if self.one(w, [[p for p in every if p not in held], [p for p in every if p in held]]):
                continue
            again = []
            if w.id == 'cover':   # 5절 - 표지만: 대표 데이트의 사진을 두 번 싣는다
                again = [self.picks[k].path for v in bound if v.lead for k in (v.key, v.second) if k in self.picks]
            elif w.reuse:
                again = [p for p in every if p in self.used]
            path, f, box = self.best(again, w, w.id, taken=True)
            if path:
                self.put(w.key, path, f, box, reused=True)
        return self


# ---------------------------------------------------------------------------
# 사진과 읽은 값 - 한 번만 받아 한 번만 잰다
# ---------------------------------------------------------------------------

def read_layout(text: str, issue_id: str) -> tuple:
    """배치 임시 파일 -> ({사진 id: 읽은 값(0~1)}, {사진 id: 확인된 짧은 말}). 사진 동의가 없다고 적힌 파일이면 (None, {})."""
    try:
        data = json.loads(text)
        if data['version'] != 1 or data['issueId'] != issue_id:
            raise PlacementError('배치 임시 파일이 이 호의 것이 아니거나 판이 다르다')
        if data.get('consent') is False:
            return None, {}
        reads, labels = {}, {}
        for p in data['photos']:
            to = lambda b: tuple(v / (p['width'] if k % 2 == 0 else p['height']) for k, v in enumerate(b))  # noqa: E731,B023
            reads[p['id']] = {'kind': p['kind'], 'people': p['people'], 'skip': p['skip'], 'subject': to(p['subject']) if p['subject'] else None,
                              'faces': [to(b) for b in p['faces']], 'writing': [to(b) for b in p['writing']]}
            if p.get('label'):
                labels[p['id']] = str(p['label'])
    except (KeyError, TypeError, ValueError, ZeroDivisionError):
        raise PlacementError('배치 임시 파일을 읽을 수 없다') from None
    return reads, labels


def read_stored(text: str, issue_id: str) -> dict:
    """`placement.json` -> {자리: {photo, x, y, label?}}."""
    try:
        data = json.loads(text)
        if data['version'] != 1 or data['issueId'] != issue_id:
            raise PlacementError('placement.json이 이 호의 것이 아니거나 판이 다르다')
        out = {}
        for s in data['slots']:
            x, y = float(s['x']), float(s['y'])
            if s['slot'].split(':')[0] not in RULES or not isinstance(s['photo'], str) or not (0 <= x <= 100 and 0 <= y <= 100):
                raise PlacementError('placement.json의 자리나 백분율이 틀렸다')
            out[s['slot']] = {'photo': s['photo'], 'x': x, 'y': y, 'label': str(s.get('label') or '')}
    except (KeyError, TypeError, ValueError, AttributeError):
        raise PlacementError('placement.json을 읽을 수 없다') from None
    return out


def measure(data: bytes) -> tuple:
    """원본 바이트 -> (바로 세운 가로, 세로, 축소본, 또렷한 정도)."""
    import io

    import numpy as np
    from PIL import Image
    from photo_fit import _open_upright
    from photo_measure import sharpness
    im = _open_upright(data)
    size = im.size
    small = lambda edge: im if max(im.size) <= edge else im.resize(tuple(max(1, round(v * edge / max(im.size))) for v in im.size), Image.Resampling.LANCZOS)  # noqa: E731
    buf = io.BytesIO()
    mid = small(SHARP_PX)
    mid.save(buf, 'PNG', compress_level=0)
    im = mid
    return (*size, np.asarray(small(VIEW_PX), float) / 255, sharpness(buf.getvalue()))


WAYS = {'read': '읽은 값으로', 'no_consent': '동의 없음', 'no_file': '임시 파일 없음', 'stored': '저장된 배치로'}


@dataclass
class Book:
    """한 호의 배치에 쓰는 것. `load`가 없으면 지면만 짜는 길 - 크기는 저장된 값, 픽셀 조건은 보지 않는다."""
    load: Optional[Callable] = None          # 목적지 경로 -> 바이트 | None
    reads: Optional[dict] = None             # None = 사진 동의가 없는 길
    labels: dict = field(default_factory=dict)
    stored: Optional[dict] = None            # 다시 찍을 때 - 고르지 않고 그대로
    way: str = 'no_file'                     # 어느 길로 찍는가(`WAYS`)
    seen: dict = field(default_factory=dict)
    memo: dict = field(default_factory=dict)

    @property
    def consent(self) -> bool:
        return self.reads is not None

    def label(self, path: str) -> str:
        if self.stored is not None:
            return next((s['label'] for s in self.stored.values() if s['photo'] == path and s['label']), '')
        return self.labels.get(Path(path).stem, '')

    def photos(self, info: dict) -> dict:
        """{경로: Photo}. `info` = {경로: {day, minute, place, size}} - 후보 전부. 받지 못한 사진은 빠진다."""
        out = {}
        wanted = info if self.stored is None else {s['photo'] for s in self.stored.values()} & set(info)
        for path in sorted(wanted):
            m = info[path]
            if path not in self.seen:
                if self.load is None:
                    self.seen[path] = (*(m.get('size') or UNKNOWN_SIZE), None, None)
                else:
                    data = self.load(path)
                    self.seen[path] = None if data is None else measure(data)
            if self.seen[path] is None:
                continue
            w, h, view, sharp = self.seen[path]
            out[path] = Photo(path, w, h, m.get('day'), m.get('minute'), m.get('place') or '', (self.reads or {}).get(Path(path).stem), view, sharp)
        return out

    def place(self, wants: list, sides: dict, info: dict) -> Board:
        photos = self.photos(info)
        board = Board(photos, self.consent, sides, self.memo)
        if self.stored is None:
            return board.run(wants)
        for w in wants:   # 저장된 그대로. 지워진 사진의 자리만 비우고 다른 사진을 옮겨 오지 않는다
            two = w.second and {w.key, w.second} <= set(self.stored)
            for key, sid in ((w.key, w.id), (w.second, 'da-stop-2')):
                if not key:
                    continue
                s = self.stored.get(key)
                if s is None:
                    board.leave(key, ['not_stored'])
                    continue
                if s['photo'] not in photos or not any(s['photo'] in t for t in w.tiers):
                    board.leave(key, ['gone'])
                    continue
                p = photos[s['photo']]
                box = one_stop_box(p) if w.id == 'da-stop-1' and not two else RULES[sid].box
                small = (p.w * (1 - crop_of(p.w, p.h, box)) if p.w / p.h > box[0] / box[1] else p.w) / (box[0] / 25.4) < MIN_DPI - 1e-6
                board.picks[key] = Pick(p.path, s['x'], s['y'], box, w.group == COUPLE and small, p.path in board.used)
                board.used.add(p.path)
        return board


_current: Optional[Book] = None


@contextmanager
def active(book: Optional[Book]) -> Iterator[None]:
    """이 블록 동안 지면 짜기가 이 책의 사진으로 배치한다."""
    global _current
    before, _current = _current, book
    try:
        yield
    finally:
        _current = before


def current() -> Book:
    return _current if _current is not None else Book()


def placement_text(issue_id: str, slots: list) -> str:
    """`placement.json` - 칸을 하나씩 골라 적는다. 상자 · 종류 · 사람 수 · 고른 까닭이 들어갈 자리가 없다."""
    return json.dumps({'version': 1, 'issueId': issue_id, 'slots': [
        {'slot': s['slot'], 'photo': s['photo'], 'x': s['x'], 'y': s['y'], **({'label': s['label']} if s.get('label') else {})} for s in slots]}, ensure_ascii=False, indent=2) + '\n'


def layout_file(issue_id: str, home: Optional[Path] = None) -> Path:
    """I2 다의 배치 임시 파일(`scripts/ops/photoLayout.ts`)."""
    if not re.fullmatch(r'[0-9A-Za-z-]+', issue_id):
        raise PlacementError('호 id의 꼴이 아니다')
    return (home or Path.home()) / '.ondolog' / 'layout' / f'{issue_id}.json'


def open_book(issue_id: str, stored: Optional[Path] = None, home: Optional[Path] = None) -> Book:
    if stored is not None:
        if not stored.is_file():
            raise PlacementError('placement.json이 없다')
        return Book(stored=read_stored(stored.read_text(encoding='utf-8'), issue_id), way='stored')
    f = layout_file(issue_id, home)
    if not f.is_file():
        return Book()
    reads, labels = read_layout(f.read_text(encoding='utf-8'), issue_id)
    return Book(reads=reads, labels=labels, way='no_consent' if reads is None else 'read')
