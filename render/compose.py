"""조판 구성 - 호 하나를 지면 목록(어느 지면 · 어떤 데이터 · 어떤 코너 밖 값)으로 짠다 (위임: 55-2, 55-3).

네트워크·파일을 모른다. 입력은 이미 읽어 온 호·커플·코너 행이고, 출력은 `Composition`이다. 채움은 `slot_fill`, 렌더는 `render_issue`가 한다.

원본
  - 지면·슬롯·코너 밖 값의 이름과 계산: `render/issue/README.md` v1.2.3 §2·§3·§5·§9·§10·§11·§12 (높이는 `render/issue/measure.json` - `heights.py`)
  - 지면 순서·폴백·스킵: `docs/ONDOLOG_CORNER_LAYOUT.md` §3-0·§3-3·§4·§6
  - 표지: `docs/ONDOLOG_MASTER.md` 9-5 r64 · ROADMAP R22-3
  - 결정: R25-3(목차·목차/뒤표지 사진) · R26-4(재소환 사유) · R26-5(`@da.lead` 숫자 · 고정 틀 문장) · R26-6(`@sw.openerPhoto`)

**없는 값을 만들지 않는다.** content와 README §2·§9의 계산에 없는 값은 지면에 넣지 않는다(R25-4). 모자라면 비워 두고(줄 삭제),
지면 HTML이 비운 값을 받지 못하는 곳은 `Composition.report`가 아니라 완료 보고의 "막힌 슬롯"이다.
원문(유저 메모·채팅 인용)은 고치지 않는다 - 줄바꿈 외에 요약·교정·말투 다듬기를 하지 않는다. **자르지도 않는다(R29-3)**: 지면에 들어가지 않으면
면을 나누고, 나눌 수 없는 자리(한 대화가 한 면 초과 · 한 구간이 한 면 초과)에서는 `ComposeError`로 렌더를 멈춘다.

이 파일의 숫자 상수는 문서가 정한 값이다(출처를 곁에 적었다).
"""

from __future__ import annotations

import copy
import re
import sys
from dataclasses import dataclass, field
from typing import Any, Optional

sys.dont_write_bytecode = True

from romanize import romanize_place  # noqa: E402
from compose20 import LABELS20, SKIP20_LITTLE_CHAT, SKIP20_NO_PERSONALITY, Pages20, is_issue20  # noqa: E402  (2.0-A1 새 지면 - appendix가 있는 호만)
import league20  # noqa: E402  (2.0-A2 연애리그 별지 - 2.0 호에서 league_monthly가 ready일 때만)
import participation20  # noqa: E402  (2.0-B 각자의 하루 · 우리 사이 - 2.0 호에서 그 행이 ready일 때만)
import outside20  # noqa: E402  (2.0-C 특별 게스트 · 어깨너머 · 협찬 - 빠짐 줄 판정 R166-2)
from page_plan import BODY_PAGE_CAP, REDUCE_ORDER, plan_pages  # noqa: E402  (2.0-A1 쪽 수 규칙)
from promise_check import promise_violations, visible_strings  # noqa: E402  (R157-7 약속 문장 금지)
import measured  # noqa: E402  (88-b 렌더 되받기 - 그린 결과로 잰 높이)
import garden_fields  # noqa: E402  (H3 필드 9 - 이미 실린 값에서 계산)
import garden_compose as gc  # noqa: E402  (H3b - garden 꼴 · 나누기 · 필드 둘. 지금 판 길은 부르지 않는다)
import heights  # noqa: E402  (README v1.2.3 §12 - 높이의 원본은 실측 표 `measure.json`이다. 값을 여기 옮겨 적지 않는다)
from facts import (  # noqa: E402  (호의 사실 - 지면의 수치 · 목록은 모두 여기서 한 번 계산한다. 아래 이름은 compose에서도 쓸 수 있게 다시 내보낸다)
    ARTICLE_PHOTOS, PHOTOS_PER_STOP, PLACES_CAP, UNNAMED_PLACE, FactsError, IssueFacts, article_photo_view, article_photos, article_stops_view,
    as_dict, as_list, build_facts, caption_memo_count, first_photo_any, first_photo_path, has_photo, hero_photo_path, hero_stop_index, is_blank,
    memo_notes, mmdd_dot, place_label, ratio_label, shown_photos_of_stop, stop_photo_counts, this_month_photo, valid_photos, ymd_dot,
)

THEMES = ('basic', 'hip', 'neon', 'lovely', 'night', 'ondol')
# H3(R182-5 · R181-11) - garden 틀(`render/issue/garden/`)은 고를 수 있는 테마로만 더한다. 기본은 지금 판(v2.2.0) 그대로 -
# 기본 전환은 H4에서 PM 승인 뒤. 6테마 목록(`THEMES`)은 지금 판 테마 그대로 두고(시험 · 앱 값), 렌더러가 받는 이름만 하나 더한다.
GARDEN_THEME = heights.GARDEN_THEME
INK_THEME = 'ink'   # m20-i1 - 고를 수 있는 테마(기본 아님 · 로컬 전용). 지면 짜기는 `ink_compose` 한 곳
SELECTABLE_THEMES = THEMES + (GARDEN_THEME, INK_THEME)
CORNER_ORDER = ('date_archive', 'sweet_words', 'this_month')  # CORNER_LAYOUT §6 (연애 DNA·연애리그 없음)
CORNER_LABELS = {'date_archive': '데이트 아카이브', 'sweet_words': '다정한 말들', 'this_month': '이달의 우리'}

# README v1.2.3 §5 · §12 - 판면 가용 높이 · 구간 높이 · 인용 가용 높이는 실측 표(`render/issue/measure.json`)에서 읽는다(`heights.py`).
# v1.2.2의 규칙 문장(stop 높이표 + 메모 50자마다 29px, 대화 113 + 64 x 턴 + 35자마다 22px, 844 / 781)은 디자인이 폐기했다(D10).
TIMELINE_CAPACITY_PX = heights.TIMELINE_CAPACITY_PX
TIMELINE_MAX_PAGES = 2          # CORNER_LAYOUT §3-1 "타임라인 1~2면", §4 "배열이 예상보다 김: 상한까지만"
SIGNALS_CAP = 3                 # CORNER_LAYOUT §3-4 "요약 수치 3개"
QUOTE_MAX_CAPACITY_PX = heights.quote_capacity(0)   # 단문이 없는 면의 인용 가용 높이 - 한 대화가 이보다 크면 어느 면에도 들어가지 않는다
COVER_MIN_SHORT_SIDE_PX = 1170  # MASTER 9-5 r64 - 페이지 이미지 가로 폭
COVER_MAX_LINES = 3             # MASTER 9-5 r64 - 표제 3줄
COVER_LINE_CHARS = 6            # MASTER 9-5 r64 - 줄당 6자
EVIDENCE_EXCERPT_MAX = 15       # README §9 `.evidence` - 15자 초과면 날짜만

MONTHS_EN = ('January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
             'November', 'December')
QUESTION_TYPE_KO = {'rating': '평가', 'recall': '회상', 'suggestion': '제안'}  # README §9 `.type`

SKIP_REASON_KO = {  # CORNER_LAYOUT §3-0 "스킵 사유를 유저 언어로" - 감정적 해석을 덧붙이지 않는다
    ('sweet_words', 'insufficient_input'): '인용할 만한 대화를 찾지 못했습니다',
    ('date_archive', 'insufficient_input'): '실을 만한 데이트 기록을 찾지 못했습니다',
    ('this_month', 'insufficient_input'): '실을 만한 기록을 찾지 못했습니다',
}
SKIP_REASON_OTHER = '이번 호에 싣지 못했습니다'
# 2.0-D 변형 기준(README v2.0.0 §3) - 목차 short는 8항목까지 · 발행 노트 rows는 재료 5줄까지
CONTENTS_SHORT_MAX = 8
NOTE_ROWS_MAX = 5
# R164-4 - "쪽 수에 맞추어 줄인 것" 줄의 이름(R158-5 줄이는 순서 `REDUCE_ORDER` 차례로 · 실제로 줄인 것만)
REDUCTION_NOTE_LABELS = {'photo_break': '사진 한 장', 'colophon': '판권', 'next_month': '다음 달', 'postcards': '엽서',
                         'each_day': '각자의 하루 1면', 'between_us': '우리 사이 1면', 'date_articles': '데이트 기사'}
# R171-4 ⑦ - 데이트 기사 줄이기 차례: 재료(사진 + 기록 + 구간)가 적은 기사부터. 재료가 같으면 날짜가 늦은 기사부터 뺀다(상수 - 시험이 고정)
DATE_DROP_TIE_LATER_FIRST = True
REDUCTION_NOTE_HEAD = '쪽 수에 맞추어 줄인 것'
# R174-3 - 발행 노트 목록이 10줄을 넘을 때 재료 없음 이유로 빠진 코너를 한 줄로 묶는 머리(사실 · 판정 0)
NOTE_MATERIAL_GROUP_HEAD = '재료가 모이지 않아 빠진 코너'
# R164-5 - 발행 노트 목록(싣지 않은 것 + 빠진 코너)이 한 면에 들어가는 줄 수. v2.1.0(묶음 6 #2 · R165-3 · R166-3 · R170-3)부터
# 재소환 사진 줄이 있어도 없어도 10줄(grid 변형 · 재료 표 9줄 · 문장 출처 막대 · 한 줄 목록 · 두 목록 머리 모두 있음 - 렌더 PC 실측은
# `render/tests/test_note165.py` `CapacityMeasured`가 Chromium으로 고정). 넘치면 이유가 같은 빠진 코너끼리만 한 줄로 묶고, 그래도 넘치면
# 렌더를 멈춘다(줄 자르기 0). 실제 넘침은 렌더 뒤 지면 검사가 따로 막는다.
NOTE_LIST_MAX_LINES = 10
NOTE_LIST_MAX_LINES_NO_RECALLED = 10
# 판권 '조판' 줄 - 틀 판(디자인 `measure.py`가 `measure.json`에 적는 판 이름)
TEMPLATE_VERSION = str(heights.MEASURE.get('version') or '')


def template_version() -> str:
    """H3 ⑦ - 그 호 테마의 높이표가 적은 틀 판(지금 판 "v2.2.0" · garden "garden v3.1.0" → 판권 '조판' 줄 "틀 garden v3.1.0")."""
    return str(heights.MEASURE.get('version') or '')


class ComposeError(Exception):
    """호를 짤 수 없다 - 재료가 계약을 어긴다(예: featured 기사가 없다). 고치지 않고 알린다.

    원문이 나눌 수 없는 자리에서 넘칠 때도 이 오류다(R29-3) - 자르지 않고 렌더를 멈춰 운영자에게 넘긴다.
    """


# ---------------------------------------------------------------------------
# 결과
# ---------------------------------------------------------------------------

@dataclass
class PageSpec:
    stem: str                                  # `render/issue/pages/<stem>.html`
    corner: Optional[dict] = None              # 코너 봉투(보기용 사본)
    computed: dict = field(default_factory=dict)  # `@이름` 값
    bind: dict = field(default_factory=dict)   # `[i]`·`[featured]`
    corner_type: Optional[str] = None
    widths: dict = field(default_factory=dict)  # `data-width` 경로 -> 숫자 폭(0~100). 디자인 `resolve.js`의 `cfg.width`와 같은 역할 - 글자(`34%`)와 따로 맡긴다 (R48-6)
    side: Optional[str] = None                  # H3 Q7 - 쪽 짝 'L' / 'R'(본지 장 번호 홀수 = R). garden 틀만 `html[data-side]`로 받는다(지금 판 틀은 자리 없음)


@dataclass
class Composition:
    pages: list
    theme: str
    shown_photos: list                         # 지면에 실린 사진 경로(목적지 경로), 중복 없이 지면 순서
    sentences: list                            # [{'who','kind','source','sentences'}] - 발행 노트 근거
    report: dict


# ---------------------------------------------------------------------------
# 작은 도구
# ---------------------------------------------------------------------------

def code_points(s: str) -> int:
    return len(s)  # Python str은 코드포인트 단위다


def count_sentences(text: Any) -> int:
    """문장 수. 마침표·물음표·느낌표·말줄임표·줄바꿈 뒤에서 끊고, 비어 있지 않은 조각을 센다. 글자가 있으면 최소 1."""
    if not isinstance(text, str) or text.strip() == '':
        return 0
    parts = re.split(r'(?<=[.!?…。])\s+|\n+', text.strip())
    return max(1, len([p for p in parts if p.strip() != '']))


def mmdd_hhmm(value: Any) -> str:
    """ISO 시각(+09:00 표기 그대로) -> `08.11 23:40`. 모양이 아니면 빈 값."""
    if isinstance(value, str):
        m = re.match(r'^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})', value)
        if m:
            return f'{m.group(1)}.{m.group(2)} {m.group(3)}:{m.group(4)}'
    return ''


def source_stamp(at: Any, year: Optional[int], recalled_days: Any = (), fallback: Any = None) -> Any:
    """출처 날짜 · 시각(R50-2 #9) - 근거 날짜와 같은 규칙. `09.22 09:20`, 이 호의 연도와 다른 해이거나 재소환 기사의 날짜만 `2025.09.20 09:20`.

    ISO 시각이 아니면 `fallback`을 그대로 돌려준다(값을 지어내지 않는다).
    """
    if isinstance(at, str):
        m = re.match(r'^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})', at)
        day = mmdd_or_ymd(at, year, recalled_days)
        if m and day:
            return f'{day} {m.group(1)}:{m.group(2)}'
    return fallback


_DISPLAY_STAMP = re.compile(r'^\s*\d{4}\.\d{2}\.\d{2}\s+\d{2}:\d{2}')
_DISPLAY_WORD = re.compile(r'^(,\s*)(' + '|'.join(garden_fields.TIME_OF_DAY_WORDS) + r')(\s+대화 중)')


def quote_display(display: Any, at: Any, year: Optional[int], recalled_days: Any = ()) -> Any:
    """`attribution.display`(`2026.09.22 09:20, 아침 대화 중`)의 앞 날짜 · 시각을 `source_stamp` 규칙으로 바꾼다. 뒤의 정황 말(`, 아침 대화 중`)은 그대로 둔다. 모양이 맞지 않으면 그대로."""
    if not isinstance(display, str):
        return display
    m = _DISPLAY_STAMP.match(display)
    stamp = source_stamp(at, year, recalled_days)
    if not m or not stamp:
        return display
    # H3b ⑧(R185-5) - 정황 말의 시간대 낱말(`, 아침 대화 중`의 "아침")은 `attribution.at`에서 지면 함수 하나(`garden_fields.time_of_day_word`)로
    # 다시 정한다 - 저장 글자가 옛 경계(05시 = 아침)로 만들어졌어도 지면은 한 표를 따른다. 낱말 밖 글자는 그대로
    rest = display[m.end():]
    word = garden_fields.word_at(at)
    if word:
        rest = _DISPLAY_WORD.sub(lambda w: w.group(1) + word + w.group(3), rest, count=1)
    return stamp + rest


def month_of_label(label: Any) -> Optional[str]:
    """`2026년 8월` -> `8월`."""
    if isinstance(label, str):
        m = re.search(r'(\d{1,2})월', label)
        if m:
            return f'{int(m.group(1))}월'
    return None


def mmdd_or_ymd(value: Any, year: Optional[int], recalled_days: Any = ()) -> str:
    """근거 날짜 표기(README §11 ⑤) - `08.22`. 연도는 적지 않는다. 재소환 기사의 날짜(다른 해 포함)만 `2025.08.20`처럼 연도를 붙인다.

    `year`는 이 호의 연도, `recalled_days`는 재소환 기사의 `dateOn` 모음이다. 모양이 아니면 빈 값.
    """
    full = ymd_dot(value)
    if not full:
        return ''
    day_key = full.replace('.', '-')
    if (year is not None and int(full[0:4]) != year) or day_key in recalled_days:
        return full
    return full[5:]


def hhmm(value: Any) -> Any:
    """시각 표기(README §11 ③) - 24시간 `14:20`, 자정은 `00:00`. `9:05`·`14:20:00`·ISO 시각을 받는다. 모양이 아니면 **있는 그대로** 돌려준다(값을 지어내지 않는다)."""
    if isinstance(value, str):
        m = re.match(r'^\s*(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*$', value) or re.match(r'^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})', value)
        if m and int(m.group(1)) < 24 and int(m.group(2)) < 60:
            return f'{int(m.group(1)):02d}:{m.group(2)}'
    return value


ORDINALS_EN = ('One', 'Two', 'Three', 'Four', 'Five')


def ordinal_en(number: int) -> str:
    """기사 순번의 영문 서수 - `One`~`Five`, 여섯째부터는 숫자(README §10 `@da.featuredOrdinalEn`)."""
    return ORDINALS_EN[number - 1] if 1 <= number <= len(ORDINALS_EN) else str(number)


def conversation_height(main: dict) -> int:
    """대화 하나(정황 + 출처 + 턴들)의 높이(README v1.2.3 §12 식 - `measure.json`). 줄 수는 표의 '글자 수 이상인 첫 칸', 줄바꿈 조각마다 따로."""
    turns = [t for t in as_list(main.get('turns')) if isinstance(t, dict)]
    return heights.conversation_height(main.get('context'), [t.get('text') for t in turns])


def pack_quotes(sizes: list, sub_count: int, names: Optional[list] = None) -> list:
    """대화 높이 목록 -> 면별 대화 번호 목록(README §12). **대화 단위**로 앞에서부터 채우고 한 대화를 두 면에 쪼개지 않는다.

    가용 높이(README v1.2.3 §12)는 그 면의 단문 수가 정한다 - 0개 940 · 1~3개 841 · 4개 이상 778(`measure.json`). 단문은 마지막 면에만 실리므로
    앞 면은 단문 0개 기준, 마지막 면만 단문 수 기준이다. 한 대화가 가용 높이를 넘으면 `ComposeError`(어느 대화 · 높이 · 가용 높이) - 자르지 않는다(R29-3).
    """
    names = names or [f'{i + 1}번째 대화' for i in range(len(sizes))]
    for i, h in enumerate(sizes):
        if h > heights.quote_capacity(0):   # H3 - 그 호 테마의 높이표(`heights.activate`) - 지금 판은 `QUOTE_MAX_CAPACITY_PX`와 같은 값
            raise ComposeError(f'{names[i]}이(가) 한 면을 넘는다 (높이 {h}px, 가용 {heights.quote_capacity(0)}px) - 한 대화를 두 면에 쪼개지 않는다')
    pages: list = [[]]
    used = 0
    for i, h in enumerate(sizes):
        if pages[-1] and used + h > heights.quote_capacity(0):
            pages.append([])
            used = 0
        pages[-1].append(i)
        used += h
    last_cap = heights.quote_capacity(sub_count)
    if sum(sizes[i] for i in pages[-1]) > last_cap:
        moved = pages[-1].pop()      # 단문과 함께 실리는 마지막 면이 넘치면 마지막 대화만 따로 한 면에 둔다
        if sizes[moved] > last_cap:
            raise ComposeError(f'{names[moved]}이(가) 한 면을 넘는다 (높이 {sizes[moved]}px, 가용 {last_cap}px - 단문 {sub_count}개와 함께 실리는 면)')
        if not pages[-1]:
            pages.pop()
        pages.append([moved])
    return pages


def split_headline(text: Any) -> Optional[list]:
    """표제를 3줄·줄당 6자 이내로 띄어쓰기에 맞게 나눈다. 못 나누면 None (MASTER 9-5 r64).

    줄 길이는 그 줄의 글자 수(줄 안의 띄어쓰기 포함)다. 단어는 쪼개지 않는다. 앞에서부터 채우는 방식이 줄 수가 가장 적다.
    """
    if not isinstance(text, str):
        return None
    words = text.split()
    if not words:
        return None
    lines: list = []
    for word in words:
        if code_points(word) > COVER_LINE_CHARS:
            return None
        if lines and code_points(lines[-1]) + 1 + code_points(word) <= COVER_LINE_CHARS:
            lines[-1] = f'{lines[-1]} {word}'
        else:
            lines.append(word)
    return lines if len(lines) <= COVER_MAX_LINES else None


# ---------------------------------------------------------------------------
# 데이트 아카이브
# ---------------------------------------------------------------------------

def stop_height(stop: dict) -> int:
    """타임라인 구간 하나의 높이(README v1.2.3 §12 식 - `measure.json`) = max(왼쪽 단, 오른쪽 단) + 여백.
    지면이 그리는 메모는 첫 메모 하나이고, 메모가 없을 때만 AI 캡션을 그린다. 장소 이름이 길면 왼쪽 단이 높이를 정할 수 있다."""
    photos = min(len(valid_photos(stop)), PHOTOS_PER_STOP)
    memos = memo_notes(stop)
    predicted = heights.timeline_stop_height(photos, memos[0]['text'] if memos else None,
                                             None if memos else stop.get('aiCaption'), stop.get('placeName'))
    return measured.bump(stop.get('_fbKey'), predicted)   # 88-b: 그린 결과가 예측보다 컸던 구간은 잰 높이로


def garden_stop_height(stop: dict) -> int:
    """H3b - garden rows 정류장 높이(`heights.garden_stop_height` · 틀 README §10 `timeline.stop`). 되받기 열쇠는 지금 판과 같다."""
    photos = min(len(valid_photos(stop)), PHOTOS_PER_STOP)
    memos = memo_notes(stop)
    predicted = heights.garden_stop_height(photos, memos[0]['text'] if memos else None,
                                           None if memos else stop.get('aiCaption'), stop.get('placeName'))
    return measured.bump(stop.get('_fbKey'), predicted)


def split_timeline(stops: list) -> tuple:
    """README §5 - stop 높이를 앞에서부터 더해 953px을 넘으면 다음 면. (면별 stop 목록, 싣지 못한 stop 목록).

    한 구간만으로 한 면을 넘으면 `ComposeError` - 구간은 쪼갤 수 없고 원문 메모를 줄이지 않는다(R29-3).
    """
    pages: list = [[]]
    used = 0
    dropped: list = []
    for stop in stops:
        h = stop_height(stop)
        cap = heights.TIMELINE_CAPACITY_PX   # H3 - 그 호 테마의 높이표 - 지금 판은 `TIMELINE_CAPACITY_PX`와 같은 값
        if h > cap:
            raise ComposeError(f"타임라인의 한 구간({stop.get('time') or '시각 모름'} {stop.get('placeName') or '장소 없음'})이 한 면을 넘는다 "
                               f'(높이 {h}px, 가용 {cap}px) - 구간을 두 면에 쪼개지 않는다')
        if pages[-1] and used + h > cap:
            if len(pages) >= TIMELINE_MAX_PAGES:
                dropped.append(stop)
                continue
            pages.append([])
            used = 0
        pages[-1].append(stop)
        used += h
    pages = [p for p in pages if p]
    if len(pages) == 2:   # v1.2.3 #9 · D11 - 두 면이면 순서를 지킨 채 두 면 높이 차가 가장 작게 다시 나눈다(둘째 면 아래 절반이 비던 것)
        seq = pages[0] + pages[1]
        hs = [stop_height(s) for s in seq]
        best = None
        for k in range(1, len(seq)):
            a, b = sum(hs[:k]), sum(hs[k:])
            if a <= heights.TIMELINE_CAPACITY_PX and b <= heights.TIMELINE_CAPACITY_PX and (best is None or abs(a - b) < best[0]):
                best = (abs(a - b), k)
        if best:
            pages = [seq[:best[1]], seq[best[1]:]]
    return pages, dropped


# 84-h에서 넣은 0인 조각 빼기 - 디자인 v1.2.4 README §11 ⑬으로 확정(88- E4 대조: 리드 둘째 문장 · `@da.records` · `@da.routeSummary` · 발행 노트 같음)
# 숫자를 문장 · 머리에 끼우는 자리에서 0인 조각은 문장에서 뺀다. 틀(`render/issue/`)의 예시 문장은 그대로 - 렌더러가 넣는 값만 바뀐다.

# R172-3(동결 예외 - `@da.lead` 이 문장 한 곳) - 지역이 `DA_LEAD_REGION_LIST_MAX`곳을 넘으면 나열 대신 결정론 요약 `수원 · 강릉 등 24곳`.
# N = 4: 틀 `da-opener` `@da.lead` 상자(clamp2 · 2줄 43px - 2.0-X2 B 감사 `have 43`)를 렌더 PC Chromium으로 잰 값. 테마 6종 같음.
#   가장 긴 지역 이름 기준(`DA_LEAD_REGION_NAME_BASIS` 6자 - 지역 칸은 '연남동' 등 대표 지역 · 앱 입력 상한 없음) + 나머지 숫자 최대 자리
#   (12월 · 31번 · 999곳 · 999장 · 999개): 6자 이름 4곳 = 2줄(43px) · 5곳 = 3줄(65px). 2자 이름은 10곳 · 3자 7곳 · 5자 4곳 · 7자 3곳까지 2줄.
#   시험 `render/tests/test_r172_cleanup.py` LeadBoxMeasured가 이 조합으로 넘침 0을 고정한다.
# 앞에 오는 지역 = 그달(재소환 제외) 데이트가 많은 순, 같으면 먼저 간 순(`DA_LEAD_REGION_TIE_EARLIER_FIRST`), 그래도 같으면 요약 목록 순.
# 요약의 "등 N곳" N = 그달 지역 수(호의 사실 `regionCount`와 대조 - `local_volumes.facts_check`).
DA_LEAD_REGION_LIST_MAX = 4
DA_LEAD_REGION_NAME_BASIS = 6
DA_LEAD_SUMMARY_HEAD = 2
DA_LEAD_REGION_TIE_EARLIER_FIRST = True


def lead_region_order(regions: list, articles: list) -> list:
    """R172-3 - 요약 앞에 놓을 지역 순서. `articles`는 데이트 아카이브 기사 전체(⑦로 뺀 기사 포함 - 그달 데이트 수를 센다)."""
    count: dict = {}
    first: dict = {}
    for a in articles:
        if not isinstance(a, dict) or a.get('recalled') is True:
            continue
        reg = a.get('region').strip() if isinstance(a.get('region'), str) else ''
        if not reg:
            continue
        count[reg] = count.get(reg, 0) + 1
        day = str(a.get('dateOn') or '').replace('-', '')
        day_n = int(day) if day.isdigit() else 99999999
        first[reg] = min(first.get(reg, day_n), day_n)
    sign = 1 if DA_LEAD_REGION_TIE_EARLIER_FIRST else -1
    return [r for _, r in sorted(enumerate(regions), key=lambda x: (-count.get(x[1], 0), sign * first.get(x[1], 99999999), x[0]))]


def lead_where(regions: list, place_count: int, region_order: Optional[list] = None) -> str:
    """`@da.lead` 둘째 문장의 장소 조각. 지역이 `DA_LEAD_REGION_LIST_MAX`곳 이하면 지금 그대로(`연남동, 성수동, 3곳`), 넘으면 `수원 · 강릉 등 24곳`(R172-3)."""
    if place_count <= 0:
        return ''
    if len(regions) <= DA_LEAD_REGION_LIST_MAX:
        return f"{''.join(r + ', ' for r in regions)}{place_count}곳"
    head = (region_order if region_order is not None else regions)[:DA_LEAD_SUMMARY_HEAD]
    return f"{' · '.join(head)} 등 {len(regions)}곳"


# D7(R177-1 · 디자인 v2.2.0 G5 · README §2 `@da.regionLine`) - 데이트 아카이브 오프너 지역 줄. 지역이 `DA_REGION_LINE_MAX`곳 이하면 지금 그대로
# (`연남동, 성수동 · 2026년 8월` - 바이트 같음 · 위임 m20-d7i ⑤), 넘으면 `연희 · 망원 · 수원 · 강릉 외 20곳 · 2026년 8월`.
# 앞 4곳 순서 = `@da.lead`와 같은 함수(`lead_region_order` - 그달 데이트가 많은 순 → 먼저 간 순) · 구분자 " · " · N = 나머지 지역 수(사실 대조).
# 요약 없이 6자 × 8곳이면 활자 변형에서 첫 문장과 겹친다(디자이너 재현) - 요약 뒤 사진 변형 1줄 · 활자 변형 3줄(지역 2 + 달 1).
DA_REGION_LINE_MAX = 4
DA_REGION_LINE_SEP = ' · '


def region_line_regions(regions: list, region_order: Optional[list] = None) -> str:
    """`@da.regionLine`의 지역 조각(달 앞). 4곳 이하는 `, `로 지금 순서 그대로, 5곳 이상은 `앞 4곳 외 N곳`."""
    if len(regions) <= DA_REGION_LINE_MAX:
        return ', '.join(regions)
    head = (region_order if region_order is not None else regions)[:DA_REGION_LINE_MAX]
    return f'{DA_REGION_LINE_SEP.join(head)} 외 {len(regions) - DA_REGION_LINE_MAX}곳'


def region_line_text(regions: list, label: Any, region_order: Optional[list] = None) -> str:
    """`@da.regionLine` 전체 - 지역 조각 + ` · ` + 달. 지역이 없으면 달만."""
    return f'{region_line_regions(regions, region_order)} · {label}' if regions else str(label or '')


def lead_text(month: str, period_dates: int, regions: list, place_count: int, photos: int, memos: int,
              region_order: Optional[list] = None) -> str:
    """`@da.lead` 두 문장. 둘째 문장의 0인 조각을 뺀다:
    사진 · 메모 둘 다 있으면 `…남긴 N장의 사진과 M개의 메모를 그대로 실었습니다.` / 하나만이면 그 조각만(`…남긴 N장의 사진을 …`) /
    둘 다 0이면 `…N곳을 거쳤습니다.` / 장소도 0이면 둘째 문장 없음. 장소가 0이면 `N곳을 거치며`를 뺀다(지역 이름도 함께 - 지역은 장소에서 온다).
    R172-3: 지역이 `DA_LEAD_REGION_LIST_MAX`곳을 넘으면 장소 조각만 요약(`lead_where`)."""
    first = f'{month}에 두 사람이 함께 보낸 날은 {period_dates}번이었습니다.'
    where = lead_where(regions, place_count, region_order)
    things = [t for n, t in ((photos, f'{photos}장의 사진'), (memos, f'{memos}개의 메모')) if n > 0]
    if things:
        obj = '과 '.join(things) + ('를' if things[-1].endswith('메모') else '을')
        second = f"{where + '을 거치며 ' if where else ''}남긴 {obj} 그대로 실었습니다."
    elif where:
        second = f'{where}을 거쳤습니다.'
    else:
        return first
    return f'{first} {second}'


def route_summary(region_count: int, place_count: int) -> str:
    """`@da.routeSummary` - `2개 지역 · 6개 장소`. 0인 조각은 뺀다(`0개 지역 · 6개 장소` -> `6개 장소`). 둘 다 0이면 빈 글자."""
    pieces = [t for n, t in ((region_count, f'{region_count}개 지역'), (place_count, f'{place_count}개 장소')) if n > 0]
    return ' · '.join(pieces)


# H3 ⑥(R180-6 · R181-11) - AI 표식은 "AI 정리" 하나. `@da.records`는 렌더러가 조립하는 글자라 지금 판(v2.2.0)과 garden 모두 바꾼다
RECORDS_AI_LABEL = 'AI 정리'


def records_line(memos_total: int, ai_captions: int) -> str:
    """`@da.records` - `남긴 기록 · 메모 2 · AI 정리 1`. 0인 조각은 뺀다(`메모 0 · AI 정리 1` -> `AI 정리 1`). 둘 다 0이면 빈 글자(칸째 빠짐 - 틀 data-optional).
    숫자는 지면에 실린 AI 캡션 수(R50-4) 그대로 - 표식 낱말만 "AI 정리"(R180-6)."""
    pieces = [t for n, t in ((memos_total, f'메모 {memos_total}'), (ai_captions, f'{RECORDS_AI_LABEL} {ai_captions}')) if n > 0]
    return ('남긴 기록 · ' + ' · '.join(pieces)) if pieces else ''


def photo_note(total: int, shown: int) -> str:
    """README §10 `@da.articlePhotoNote` - 실린 수 < 전체면 `그날 남은 사진 {전체}장 중 {실린}장`, 같으면 `그날 남은 사진 {실린}장`. 0이면 빈 값."""
    if shown <= 0:
        return ''
    return f'그날 남은 사진 {total}장 중 {shown}장' if shown < total else f'그날 남은 사진 {shown}장'


# ---------------------------------------------------------------------------
# 구성
# ---------------------------------------------------------------------------

class _Builder:
    def __init__(self, issue: dict, couple: dict, names: list, corners: list, materials: Optional[dict],
                 region_articles: Optional[list] = None) -> None:
        self.issue = issue
        # R172-3 - `@da.lead` 지역 순서를 셀 기사(⑦로 기사를 빼기 전 전체). None이면 지면의 기사
        self.region_articles = region_articles
        self.couple = couple
        self.names = names
        self.materials = materials or {}
        self.theme = couple.get('magazine_theme') or 'basic'
        if self.theme not in SELECTABLE_THEMES:
            raise ComposeError(f'테마가 6종 + garden + ink 밖이다 ({self.theme})')

        by_type = {}
        for c in corners:
            by_type.setdefault(c['corner_type'], c)
        self.corner_rows = by_type
        self.ready = {t: c['content'] for t, c in by_type.items()
                      if t in CORNER_ORDER and c.get('status') == 'ready' and isinstance(c.get('content'), dict)}
        end = str(issue['period_end'])
        start = str(issue['period_start'])
        self.end_year, self.end_month = int(end[0:4]), int(end[5:7])
        self.start_month, self.start_day = int(start[5:7]), int(start[8:10])
        self.end_day = int(end[8:10])
        self.sentences: list = []
        # 렌더 보고의 숫자(R84-1 · R84-2) - 날짜 · id · 파일 이름 없이 개수만
        self.report: dict = {'decisions': [], 'droppedArticles': 0, 'heroFallbackArticles': 0}
        self.shown: list = []  # 지면에 실린 사진(날짜 아카이브 안), 지면 순서·중복 없음
        self.facts: Optional[IssueFacts] = None   # 호의 사실 - 데이트 아카이브가 없으면 None

    # -- 기록 ----------------------------------------------------------------

    def say(self, who: str, kind: str, source: str, text: Any) -> None:
        n = count_sentences(text)
        if n > 0:
            self.sentences.append({'who': who, 'kind': kind, 'source': source, 'sentences': n})

    def decide(self, text: str) -> None:
        self.report['decisions'].append(text)

    def show(self, path: Optional[str]) -> None:
        if path and path not in self.shown:
            self.shown.append(path)

    # -- 호 전체 값 -----------------------------------------------------------

    def issue_values(self) -> dict:
        return {
            'month': f'{self.end_month}월호',
            'period': f'{self.start_month}월 {self.start_day}일 ~ {self.end_month}월 {self.end_day}일',
            'monthEn': garden_fields.month_en(self.end_year, self.end_month),   # H3 Q1 - 호의 달(발행일 아님 · R21-3 밖)
            'nickname': self.couple.get('nickname') or '',
            'names': ' · '.join(n for n in self.names if n),
        }

    def ensure_facts(self) -> None:
        """데이트 아카이브 지면이 없는 호의 호의 사실 - 기사 없이 대화 · 이달의 우리 수치와 노트 표만 든다."""
        if self.facts is not None:
            return
        sw_row, tm_row = self.ready.get('sweet_words'), self.ready.get('this_month')
        try:
            self.facts = build_facts(articles=[], fi=-1, kept_stops=[], dropped_stops=[], materials=self.materials, summary=None,
                                     sweet_payload=self.sweet_payload_for_facts(),
                                     this_month_payload=as_dict(tm_row).get('payload') if tm_row else None)
        except FactsError as e:
            raise ComposeError(f"호 {self.issue.get('id')}: {e}") from None

    # -- H3b garden 다정한 말들 계획(R185-4) ---------------------------------------

    @property
    def garden(self) -> bool:
        return self.theme == GARDEN_THEME

    def garden_quote_plan(self) -> Optional[dict]:
        """garden 호만 - 대화마다 한 면 · one → compact → 빼기(`garden_compose.quote_plan`). 호의 사실(실린 대화 수)이 이 계획을 따른다."""
        if not self.garden or 'sweet_words' not in self.ready:
            return None
        if getattr(self, '_gq', None) is None:
            payload = as_dict(self.ready['sweet_words'].get('payload'))
            mains = [m for m in as_list(payload.get('main')) if isinstance(m, dict)]
            subs = [s for s in as_list(payload.get('sub')) if isinstance(s, dict)]
            texts = [[as_dict(t).get('text') for t in as_list(m.get('turns')) if isinstance(t, dict)] for m in mains]
            try:
                self._gq = gc.quote_plan(texts, len(subs))
            except gc.GardenComposeError as e:
                raise ComposeError(f"호 {self.issue.get('id')}: {e}") from None
        return self._gq

    def sweet_payload_for_facts(self) -> Optional[dict]:
        """호의 사실이 세는 다정한 말들 - 지금 판은 저장 payload 그대로. garden은 실린 대화만(R185-4로 뺀 대화는 '싣지 않은 대화'로 센다)."""
        row = self.ready.get('sweet_words')
        if not row:
            return None
        payload = as_dict(row).get('payload')
        plan = self.garden_quote_plan()
        if plan is None:
            return payload
        mains = [m for m in as_list(as_dict(payload).get('main')) if isinstance(m, dict)]
        kept = [mains[p['main']] for p in plan['pages']]
        return {**as_dict(payload), 'main': kept, 'sub': as_list(as_dict(payload).get('sub')) if kept else []}

    # -- 데이트 아카이브 --------------------------------------------------------

    def date_archive_pages(self) -> list:
        content = self.ready['date_archive']
        payload = as_dict(content.get('payload'))
        articles = [a for a in as_list(payload.get('articles')) if isinstance(a, dict)]
        if not articles:
            raise ComposeError('date_archive에 기사가 없다')
        featured = [i for i, a in enumerate(articles) if a.get('featured') is True]
        if len(featured) != 1:
            raise ComposeError(f'date_archive의 featured 기사가 정확히 1개가 아니다 ({len(featured)})')

        # v1.2.3(R136-2 ① · D3): 임시 규칙 R84-2 "사진 0 기사 빼기"는 없앴다 - 사진이 없는 일반 기사는 `da-article` `hero-none`(글만 있는 기사)으로 싣는다.
        # 사진 없는 대표 기사는 그대로 활자 오프너(`type-only`)다. 보고 칸 `droppedArticles`는 늘 0이다(지난 보고와 맞대기 위해 남긴다).
        self.report['droppedArticles'] = 0
        fi = featured[0]
        art = articles[fi]
        self.da = {'articles': articles, 'fi': fi}
        label = as_dict(content.get('header')).get('periodLabel')
        month = month_of_label(label) or f'{self.end_month}월'
        summary = as_dict(payload.get('summary'))

        stops = [s for s in as_list(art.get('stops')) if isinstance(s, dict)]
        known_times = [s['time'] for s in stops if not is_blank(s.get('time'))]   # 시각을 모르는 정류장은 시작 · 종료에서 뺀다(R204-2)
        first_time = hhmm(known_times[0]) if known_times else None   # README §11 ③ `14:20`
        last_time = hhmm(known_times[-1]) if known_times else None

        # 타임라인 분할(README §5) - 메모 없는 그림 메모 stop은 보기 사본에서 메모로 세지 않는다.
        # 구간 라벨 `사진 3 / 4`(R50-2)의 숫자는 호의 사실(`facts.stop_photo_counts`)에서 온다 - 여기서 세지 않는다.
        view_stops = []
        for n_stop, s in enumerate(stops):
            v = copy.deepcopy(s)
            v['_fbKey'] = f'tl:{n_stop}'   # 88-b 되받기 열쇠(지면에 그리지 않는 칸)
            v['userNotes'] = memo_notes(s)
            # 84-d2(R138-4) - 이름 없는 경유지 = "이름을 남기지 않은 곳"(README v1.2.3 §10 ① 확정 - 타임라인 · 장소 목록 · 경로 모두 같은 말).
            # 틀의 장소 줄은 data-optional이라 빈 값이면 줄째 빠졌다. 구간 높이도 이 글자로 잰다(`stop_height`가 보기 사본을 잰다)
            v['placeName'] = place_label(s)
            v['time'] = hhmm(v.get('time'))
            shown_n, total_n = stop_photo_counts(s)
            v['photoLabel'] = ratio_label(shown_n, total_n) if total_n > 0 else ''   # 사진이 0이면 라벨 값이 비고 지면이 라벨째 뺀다 (R51-5)
            view_stops.append(v)
        tl_split = None
        try:
            if self.garden:   # H3b ④ - 기사 첫 정류장 lead · 이어지는 정류장 rows(garden 높이표 식)
                tl_split = gc.split_timeline(view_stops, garden_stop_height, lambda s: (memo_notes(s) or [{}])[0].get('text'), TIMELINE_MAX_PAGES,
                                             lambda s: min(len(valid_photos(s)), PHOTOS_PER_STOP))
                tl_pages, dropped_stops = tl_split['pages'], tl_split['dropped']
            else:
                tl_pages, dropped_stops = split_timeline(view_stops)
        except (ComposeError, gc.GardenComposeError) as e:
            raise ComposeError(f"호 {self.issue.get('id')}: {e}") from None
        kept_stops = [s for p in tl_pages for s in p]

        # 히어로(R84-1, R48-3 ①을 바꿈): 대표 · 일반 기사 모두 사진이 있는 첫 구간의 첫 사진(`hero_photo_path` -> `@da.articleHero`). 기사 하나 때문에 호를 멈추지 않는다(R84-3) -
        # 사진 없는 일반 기사는 `hero-none`. 첫 구간에 사진이 없어 뒤 구간 사진을 쓴 기사 수만 보고한다.
        self.report['heroFallbackArticles'] = sum(1 for a in articles if has_photo(a) and first_photo_path(a) is None)

        # 호의 사실 - 이 아래의 모든 수치 · 목록은 여기서 읽는다 (R50-2)
        sw_row = self.ready.get('sweet_words')
        tm_row = self.ready.get('this_month')
        try:
            facts = build_facts(articles=articles, fi=fi, kept_stops=kept_stops, dropped_stops=dropped_stops, materials=self.materials,
                                summary=summary, sweet_payload=self.sweet_payload_for_facts(),
                                this_month_payload=as_dict(tm_row).get('payload') if tm_row else None)
        except FactsError as e:
            raise ComposeError(f"호 {self.issue.get('id')}: {e}") from None
        self.facts = facts
        lead_f = facts.lead

        # 실린 사진 - 지면 순서(오프너 -> 타임라인 -> 기사). 오프너 사진은 대표 기사 전체 stop의 첫 사진이다(§10)
        opener_photo = first_photo_any(art)
        self.show(opener_photo)
        for s in kept_stops:
            for p in shown_photos_of_stop(s):
                self.show(p['path'])
        others = [(i, a) for i, a in enumerate(articles) if i != fi]
        for i, a in others:
            self.show(hero_photo_path(a))
            for p in article_photos(a):
                self.show(p['path'])

        # @da.lead - 지면에 실제로 실린 것만 센다(R26-5): 데이트는 이번 기간 모은 양, 사진 · 메모는 이번 기간 기사 중 실린 것(재소환은 따로)
        regions = facts.regions
        # 84-h(R145-3): 0인 조각(사진 0장 · 메모 0개 · 장소 0곳)은 문장에서 뺀다 - `lead_text`
        # R172-3 - 지역이 많으면 요약(앞 지역 = 그달 데이트가 많은 순 · ⑦로 뺀 기사도 센다 - `region_articles`)
        region_order = lead_region_order(regions, self.region_articles if self.region_articles is not None else articles)
        lead = lead_text(month, facts.period_dates, regions, facts.place_count, len(facts.photos_shown_period), facts.memos_shown_period,
                         region_order)
        route_headline = f'{month}에 두 사람이 그린 지도'
        self.say('ondolog', 'fixedFrame', '@da.lead', lead)
        self.say('ondolog', 'fixedFrame', '@da.routeHeadline', route_headline)

        records = records_line(lead_f.memos_total, lead_f.ai_captions_shown)   # 84-h: `메모 0 · AI 정리 1` -> `AI 정리 1`

        places = facts.places[:PLACES_CAP]
        self.omitted_places = len(facts.places) - len(places)
        article_no = f'{fi + 1:02d}'

        region_en = romanize_place(art['region']) if isinstance(art.get('region'), str) else None
        da_common = {
            'regionLine': region_line_text(regions, label, region_order),   # D7 - 5곳 이상이면 "앞 4곳 외 N곳"
            'lead': lead,
            'featuredDate': ymd_dot(art.get('dateOn')),
            'regionEn': region_en or '',
            'featuredOrdinalEn': ordinal_en(fi + 1),   # 대표 기사도 실제 순번(첫 기사가 아닐 수 있다)
            'openerPhoto': opener_photo or '',
            'startTime': first_time or '',
            'endTime': last_time or '',
            'stopCount': lead_f.stop_count,
            'photoCount': lead_f.photos_total or '',   # 0이면 빈 값 -> 칸째 뺀다 (R51-5)
            'records': records,
            'route': lead_f.route,   # H3 - garden 오프너 오른쪽 면 "그날 거친 곳"(타임라인 `@da.route`와 같은 값 · 지금 판 오프너에는 자리 없음)
        }

        # 보기 사본 - 원본 content는 건드리지 않는다
        def view_copy() -> dict:
            return copy.deepcopy(content)

        pages = []
        # 오프너
        v = view_copy()
        if self.garden:   # H3b - garden 오프너 오른쪽 면 정류장 목록(`.placeName` - 타임라인과 같은 말 "이름을 남기지 않은 곳")
            for s in as_list(v['payload']['articles'][fi].get('stops')):
                if isinstance(s, dict):
                    s['placeName'] = place_label(s)
        pages.append(PageSpec('da-opener', v, {'da': da_common}, {'featured': fi, 'i': fi}, 'date_archive'))
        self.say('ondolog', 'headline', 'date_archive.featured.title', art.get('title'))

        # 타임라인 1~2면
        for page_stops in tl_pages:
            v = view_copy()
            v['payload']['articles'][fi]['stops'] = page_stops
            computed = {'da': {
                'articleNo': article_no,
                'startTime': first_time or '',
                'endTime': last_time or '',
                'route': lead_f.route,
                'totals': timeline_totals(lead_f),
            }}
            if tl_split is not None:   # H3b ④ - 꼴(lead / rows) · 면 첫 번호(정류장 --st0 · 사진 --ph0 = 기사 안 앞 면에서 이어지는 수)
                k = len([p_ for p_ in pages if p_.stem == 'da-timeline'])
                computed['daForm'] = tl_split['forms'][k]
                computed['bodyVars'] = {'--st0': tl_split['st0'][k], '--ph0': tl_split['ph0'][k]}
            pages.append(PageSpec('da-timeline', v, computed, {'featured': fi, 'i': fi}, 'date_archive'))
        for s in kept_stops:
            notes = as_list(s.get('userNotes'))
            if notes:
                self.say('people', 'userNotes', 'date_archive.stop.userNotes[0].text', notes[0].get('text'))
            elif not is_blank(s.get('aiCaption')):
                self.say('ondolog', 'aiCaption', 'date_archive.stop.aiCaption', s.get('aiCaption'))
        self.timeline_dropped = dropped_stops
        self.timeline_page_count = len(tl_pages)

        # 이동 경로 + 세 물음 - 이번 달 경로이므로 재소환 장소는 없다 (R50-3)
        v = view_copy()
        v_art = v['payload']['articles'][fi]
        for q in as_list(v_art.get('closingQuestions')):
            if isinstance(q, dict):
                q['type'] = QUESTION_TYPE_KO.get(q.get('type'), q.get('type'))
        computed = {'da': {
            'routeSummary': route_summary(facts.region_count, facts.place_count),   # 84-h: `0개 지역 · 6개 장소` -> `6개 장소`
            'routeHeadline': route_headline,
            'places': places,
        }}
        if self.garden:   # H3b ②-③(R184-5 ③) - 장소 도식: 지역별로 묶은 장소(순서 그대로 · 좌표 0)
            computed['da']['regions'] = gc.regions_of(places)
        pages.append(PageSpec('da-places', v, computed, {'featured': fi, 'i': fi}, 'date_archive'))
        for q in as_list(art.get('closingQuestions')):
            if isinstance(q, dict):
                self.say('ondolog', 'closingQuestions', 'date_archive.closingQuestions.text', q.get('text'))
                self.say('ondolog', 'closingQuestions', 'date_archive.closingQuestions.basis', q.get('basis'))

        # 두 번째 기사부터
        for i, a in others:
            v = view_copy()
            va = v['payload']['articles'][i]
            # v1.2.3(D2): 히어로는 `@da.articleHero`로 받는다 - 보기 사본에서 히어로 구간을 맨 앞으로 옮기던 처리(R84-1 임시)는 없앴다.
            years =self.end_year - int(str(a.get('dateOn') or '0000')[0:4]) if re.match(r'^\d{4}', str(a.get('dateOn') or '')) else 0
            # R26-4: anniversary만 "N년 전 이맘때". 나머지 사유는 빈 값(줄 삭제)
            va['recallReason'] = f'{years}년 전 이맘때' if (a.get('recalled') is True and a.get('recallReason') == 'anniversary' and years > 0) else None
            af = facts.article(i)
            a_photos = article_photos(a) if has_photo(a) else []
            # hero-none(사진 0) - 구간 목록. §12 가용 높이에 들어가는 데까지, 나머지 구간은 발행 노트 '싣지 않은 것'(호의 사실이 같은 함수로 센다)
            a_stops = [] if has_photo(a) else article_stops_view(a)[0]
            computed = {'da': {
                'articleNo': f'{i + 1:02d}',
                'articleOrdinalEn': ordinal_en(i + 1),
                'articlePhotoNote': photo_note(af.photos_total, af.photos_shown),
                'articleDate': ymd_dot(a.get('dateOn')),
                'articleRoute': af.route,
                'articlePhotoCount': af.photos_total or '',   # 0이면 빈 값 -> 칸째 뺀다 (R51-5)
                'articleNoteCount': af.memos_total or '',
                'articleStopCount': af.stop_count,
                'articleCaptionCount': af.ai_captions_shown if af.ai_captions_shown > 0 else '',   # 실린 수만, 0이면 빈 값 -> 칸째 뺀다 (R50-4)
                'articlePhotos': a_photos,
                'articleHero': hero_photo_path(a) or '',
                'articleStops': a_stops,
            }}
            if self.garden and has_photo(a) and a.get('recalled') is not True:
                sc = gc.scatter(a.get('title'), a.get('region'))   # H3b ③ - 제목이 지역 이름(2 ~ 4자)으로 시작하면 hero-scatter
                if sc is not None:
                    computed['da'].update({'articleRegionChars': sc['chars'], 'articleTitleRest': sc['rest']})
                    computed['daArticleForm'] = 'hero-scatter'
            pages.append(PageSpec('da-article', v, computed, {'featured': fi, 'i': i}, 'date_archive'))
            self.say('ondolog', 'headline', 'date_archive.article.title', a.get('title'))
            for p in a_photos:   # v1.2.3(D4): 사진 캡션 칸 = 그 구간의 메모(원문) 또는 AI 캡션(라벨 줄, 온도록 문장)
                if p['caption']:
                    self.say('people', 'userNotes', 'date_archive.article.photoCaption', p['caption'])
                elif p['aiCaption']:
                    self.say('ondolog', 'aiCaption', 'date_archive.article.photoAiCaption', p['aiCaption'])
            for st in a_stops:
                if st['userNotes']:
                    self.say('people', 'userNotes', 'date_archive.article.stop.userNotes[0].text', st['userNotes'][0]['text'])
                elif st['aiCaption']:
                    self.say('ondolog', 'aiCaption', 'date_archive.article.stop.aiCaption', st['aiCaption'])
        return pages

    # -- 다정한 말들 -----------------------------------------------------------

    def sweet_words_pages(self, opener_photo: Optional[str]) -> list:
        content = self.ready['sweet_words']
        payload = as_dict(content.get('payload'))
        mains = [m for m in as_list(payload.get('main')) if isinstance(m, dict)]
        subs = [s for s in as_list(payload.get('sub')) if isinstance(s, dict)]
        if not mains:
            raise ComposeError('sweet_words에 main이 없다')
        sw_computed = {'sw': {'openerPhoto': opener_photo or ''}}
        recalled_days = self.facts.recalled_days if self.facts else set()

        def view(main_slice: list, sub_slice: list) -> dict:
            v = copy.deepcopy(content)
            main_view = copy.deepcopy(main_slice)
            for m in main_view:   # 출처 날짜 = 근거 날짜 규칙 (R50-2 #9, R48-3 ④ 임시값을 대체)
                att = as_dict(m.get('attribution'))
                # H3 Q8 - 큰 시각 = 12시간 "h:mm" + 시간대 낱말(단위 자리) · 24시간 표기 0(R134-2) · 출처 줄과 같은 시각(`attribution.at`)
                m['clock'] = garden_fields.clock12(att.get('at'))
                att['display'] = quote_display(att.get('display'), att.get('at'), self.end_year, recalled_days)
                m['attribution'] = att
            v['payload']['main'] = main_view
            sub_view = copy.deepcopy(sub_slice)
            for s in sub_view:
                att = as_dict(s.get('attribution'))
                att['at'] = source_stamp(att.get('at'), self.end_year, recalled_days, fallback='')   # 지면 표기 `08.11 23:40`
                s['attribution'] = att
            v['payload']['sub'] = sub_view
            return v

        pages = [PageSpec('sw-opener', copy.deepcopy(content), dict(sw_computed), {}, 'sweet_words')]
        plan = self.garden_quote_plan()
        if plan is not None:
            return self.garden_quote_pages(content, mains, subs, plan, view, pages)
        # 인용면 나눔(README v1.2.3 §12) - 대화 높이를 더해 가용 높이(단문 0개 940 · 1~3개 841 · 4개 이상 778)를 넘으면 **대화 단위로** 다음 면. 단문은 마지막 면에만.
        names = [f"{i + 1}번째 대화({str(m.get('context') or '')[:20]})" for i, m in enumerate(mains)]
        try:
            groups = pack_quotes([measured.bump(f'qt:{n_m}', conversation_height(m)) for n_m, m in enumerate(mains)], len(subs), names)
        except ComposeError as e:
            raise ComposeError(f"호 {self.issue.get('id')}: 다정한 말들 {e}") from None
        for n, group in enumerate(groups):
            last = n == len(groups) - 1
            qv = view([mains[i] for i in group], subs if last else [])
            for m_view, i_m in zip(qv['payload']['main'], group):
                m_view['_fbKey'] = f'qt:{i_m}'   # 88-b 되받기 열쇠(지면에 그리지 않는 칸)
            pages.append(PageSpec('sw-quotes', qv, {}, {}, 'sweet_words'))
        self.quote_page_count = len(groups)
        for m in mains:
            self.say('ondolog', 'context', 'sweet_words.main.context', m.get('context'))
            for t in as_list(m.get('turns')):
                self.say('people', 'turns', 'sweet_words.main.turns.text', as_dict(t).get('text'))
        for s in subs:
            self.say('people', 'sub', 'sweet_words.sub.text', s.get('text'))
        return pages

    def garden_quote_pages(self, content: dict, mains: list, subs: list, plan: dict, view: Any, pages: list) -> list:
        """H3b ⑦(R185-4) - 대화마다 한 면(one / compact) · 짧은 말은 계획대로 면마다 0 ~ 2줄 · 한 면보다 긴 대화는 빼고 다음 후보.
        큰 시각 · 시간대 낱말(Q8)은 `attribution.clock` · `.part`(틀 슬롯 이름). 실린 대화가 0이면 코너째 빠진다(지면 0 · 목차 0 · 노트 빠짐 줄)."""
        self.quote_dropped = len(plan['dropped'])
        if not plan['pages']:
            self.quote_page_count = 0
            self.sweet_all_dropped = True
            return []
        for page in plan['pages']:
            i_m = page['main']
            a, z = page['subs']
            qv = view([mains[i_m]], subs[a:z])
            m_view = qv['payload']['main'][0]
            m_view['_fbKey'] = f'qt:{i_m}'
            att = as_dict(m_view.get('attribution'))
            att['clock'] = as_dict(m_view.get('clock')).get('time') or ''
            att['part'] = as_dict(m_view.get('clock')).get('word') or ''
            m_view['attribution'] = att
            pages.append(PageSpec('sw-quotes', qv, {'swForm': page['form']}, {}, 'sweet_words'))
        self.quote_page_count = len(plan['pages'])
        kept = [mains[p['main']] for p in plan['pages']]
        for m in kept:
            self.say('ondolog', 'context', 'sweet_words.main.context', m.get('context'))
            for t in as_list(m.get('turns')):
                self.say('people', 'turns', 'sweet_words.main.turns.text', as_dict(t).get('text'))
        for s in subs:
            self.say('people', 'sub', 'sweet_words.sub.text', s.get('text'))
        return pages

    # -- 이달의 우리 -------------------------------------------------------------

    def this_month_pages(self) -> list:
        content = self.ready['this_month']
        payload = as_dict(content.get('payload'))
        articles = [a for a in as_list(payload.get('articles')) if isinstance(a, dict)]
        theme = as_dict(payload.get('theme'))

        lead = copy.deepcopy(content)
        lead['payload']['theme']['signals'] = self.signal_cells(as_list(theme.get('signals')))

        view = copy.deepcopy(content)
        # README §11 ⑤ - 근거 날짜는 `08.22`, 재소환 기사의 날짜만 연도를 붙인다
        recalled_days = self.facts.recalled_days if self.facts else set()
        # README §11 ④ - `.seq`는 두 자리 `01`. seq가 0부터면 +1 해서 쓴다
        seqs = [a['seq'] for a in view['payload']['articles'] if isinstance(a.get('seq'), int)]
        seq_shift = 1 if seqs and min(seqs) == 0 else 0
        for a in view['payload']['articles']:
            a['seq'] = f"{a['seq'] + seq_shift:02d}" if isinstance(a.get('seq'), int) else None
            # v1.2.3 #18 · D6 = R44-9(R124-7): 근거가 사진인 소기사에만 그 사진(evidence를 한 줄로 바꾸기 **전에** 읽는다). 남는 사진으로 채우지 않는다
            a['photo'] = this_month_photo(as_list(a.get('evidence')))
            a['photoAiCaption'] = self.photo_ai_caption(a['photo'])
            a['evidence'] = self.evidence_line(as_list(a.get('evidence')), self.end_year, recalled_days)
            if a['photoAiCaption']:
                self.say('ondolog', 'aiCaption', 'this_month.article.photoAiCaption', a['photoAiCaption'])
        self.say('ondolog', 'headline', 'this_month.theme.headline', theme.get('headline'))
        self.say('ondolog', 'lead', 'this_month.theme.lead', theme.get('lead'))
        for a in articles:
            self.say('ondolog', 'headline', 'this_month.article.title', a.get('title'))
            self.say('ondolog', 'body', 'this_month.article.body', a.get('body'))
            for ev in as_list(a.get('evidence')):
                ev = as_dict(ev)
                if ev.get('type') == 'message' and isinstance(ev.get('excerpt'), str) and 0 < code_points(ev['excerpt']) <= EVIDENCE_EXCERPT_MAX:
                    self.say('people', 'evidenceExcerpt', 'this_month.evidence.excerpt', ev['excerpt'])
        self.say('ondolog', 'closing', 'this_month.closing', payload.get('closing'))
        return [PageSpec('tm-lead', lead, {}, {}, 'this_month'), PageSpec('tm-articles', view, {}, {}, 'this_month')]

    def photo_ai_caption(self, path: str) -> str:
        """이달의 우리 사진 위 한 줄(README v1.2.3 §11 ②) - 그 사진이 속한 데이트 아카이브 구간의 AI 캡션. 그 구간에 메모가 있으면(메모는 원문이라 한 줄 칸에 싣지 않는다) 빈 값."""
        if not path:
            return ''
        for a in (getattr(self, 'da', None) or {}).get('articles', []):
            for s in as_list(a.get('stops')):
                if isinstance(s, dict) and any(p['path'] == path for p in valid_photos(s)):
                    c = s.get('aiCaption')
                    return c.strip() if (not memo_notes(s) and isinstance(c, str)) else ''
        return ''

    def signal_cells(self, signals: list) -> list:
        """이달의 우리 리드의 숫자 칸 (R51-4) - 생성 콘텐츠는 **어떤 칸을 보일지**(`kind` · `value`와 순서)만 정한다.
        숫자와 라벨은 생성이 준 `count` · `value`가 아니라 호의 사실(`IssueFacts.signal`)이 만든다(지역 칸 = `{지역}에서 보낸 날`, R52-2). 기록에서 셀 수 없는 칸은 보이지 않는다. 보이는 칸은 `SIGNALS_CAP`개까지."""
        cells = []
        for s in signals:
            if not isinstance(s, dict) or not isinstance(s.get('value'), str):
                continue
            found = self.facts.signal(s.get('kind'), s.get('value')) if self.facts else None
            if found is None:
                self.decide(f"이달의 우리 숫자 칸 「{s.get('value')}」({s.get('kind')})은 기록에서 셀 수 없어 보이지 않는다 (R51-4)")
                continue
            cells.append({**s, 'count': found[0], 'value': found[1]})   # 숫자도 라벨도 호의 사실이 만든다 (R52-2)
        return cells[:SIGNALS_CAP]

    @staticmethod
    def evidence_line(evidence: list, year: Optional[int] = None, recalled_days: Any = ()) -> str:
        """README §9 `.evidence` / CORNER_LAYOUT §3-4 - `근거 · ...` 한 줄.

        message -> excerpt를 따옴표로(15자 초과면 날짜만) · photo -> `사진 n장`(사진 근거는 개수를 합쳐 한 번) · date -> 날짜.
        날짜 표기는 `08.22` - 연도는 재소환 기사의 날짜(또는 이 호의 연도 `year`와 다른 해)에만 붙인다(README §11 ⑤).
        `metric`은 저장 스키마에 없다.

        84-g ②(ROADMAP r143 R143-3 ②): 메시지 근거가 **둘 이상의 날짜**에 걸치면 발췌마다 그 메시지 날짜를 붙인다(`09.25 “…” · 09.26 “…”`).
        이때 발췌 없이 날짜만 서는 메시지 근거는, 같은 날짜가 이미 발췌 앞에 붙었으면 다시 쓰지 않는다. 메시지 날짜가 하나뿐이면 84-g 전과 같다.
        """
        def message_day(ev: dict) -> str:
            return (mmdd_or_ymd(ev.get('at'), year, recalled_days)
                    or mmdd_or_ymd(as_dict(ev.get('attribution')).get('at'), year, recalled_days))

        def shown_excerpt(ev: dict) -> Optional[str]:
            ex = ev.get('excerpt')
            return ex if isinstance(ex, str) and ex.strip() and code_points(ex) <= EVIDENCE_EXCERPT_MAX else None

        messages = [ev for ev in evidence if isinstance(ev, dict) and ev.get('type') == 'message']
        per_excerpt_day = len({d for d in (message_day(ev) for ev in messages) if d}) >= 2
        dated_excerpt_days = {message_day(ev) for ev in messages if shown_excerpt(ev) is not None} if per_excerpt_day else set()
        parts: list = []
        photo_at: Optional[int] = None
        photos = 0
        for ev in evidence:
            if not isinstance(ev, dict):
                continue
            kind = ev.get('type')
            if kind == 'message':
                ex = shown_excerpt(ev)
                day = message_day(ev)
                if ex is not None:
                    parts.append(f'{day} “{ex}”' if per_excerpt_day and day else f'“{ex}”')
                elif day and day not in dated_excerpt_days:
                    parts.append(day)
            elif kind == 'photo':
                photos += 1
                if photo_at is None:
                    photo_at = len(parts)
                    parts.append('')
            elif kind == 'date':
                day = mmdd_or_ymd(ev.get('at'), year, recalled_days)
                if day:
                    parts.append(day)
        if photo_at is not None:
            parts[photo_at] = f'사진 {photos}장'
        parts = [p for p in parts if p]
        return ('근거 · ' + ' · '.join(parts)) if parts else ''


# ---------------------------------------------------------------------------
# 호 전체
# ---------------------------------------------------------------------------

def article_material(article: dict) -> int:
    """R171-4 - 데이트 기사 하나의 재료 수 = 구간 수 + 구간 사진 + 구간 기록(두 사람이 남긴 메모 · 그림)."""
    stops = [s for s in as_list(article.get('stops')) if isinstance(s, dict)]
    return len(stops) + sum(len(as_list(s.get('photos'))) + len(as_list(s.get('userNotes'))) for s in stops)


def choose_date_drops(articles: list, pages_by_article: dict, need: int) -> list:
    """R171-4 ⑦ - 대표 기사 밖에서 재료가 적은 기사부터(동점이면 `DATE_DROP_TIE_LATER_FIRST`) 면 수 합이 `need` 이상이 될 때까지. 돌려주는 것 = dateId 목록."""
    cand = [(i, a) for i, a in enumerate(articles) if a.get('featured') is not True and pages_by_article.get(i, 0) > 0]
    cand.sort(key=lambda x: (article_material(x[1]), (-1 if DATE_DROP_TIE_LATER_FIRST else 1) * int(str(x[1].get('dateOn') or '0').replace('-', '') or 0)))
    out, got = [], 0
    for i, a in cand:
        if got >= need:
            break
        out.append(a.get('dateId'))
        got += pages_by_article[i]
    return out


def _without_dates(corners: list, drop: tuple) -> list:
    """데이트 아카이브 content에서 그 데이트 기사를 기사째 뺀 사본(원문 · 다른 기사 그대로). 발행 노트 "싣지 않은 데이트" 수는 호의 사실이 다시 센다."""
    out = []
    for c in corners:
        if c.get('corner_type') == 'date_archive' and isinstance(c.get('content'), dict):
            c = copy.deepcopy(c)
            pl = as_dict(c['content'].get('payload'))
            pl['articles'] = [a for a in as_list(pl.get('articles')) if not (isinstance(a, dict) and a.get('dateId') in drop)]
        out.append(c)
    return out


def assert_edition(theme: Any, corners: list) -> None:
    """ink에 맞춘 글(`edition: 'ink'`)은 ink 틀로만 찍는다 - 긴 글이 옛 틀에서 넘친다. 옛 글을 ink로 찍는 것은 된다."""
    found = sorted({str(c.get('corner_type')) for c in corners if c.get('status') == 'ready' and as_dict(c.get('content')).get('edition') == INK_THEME})
    if found and theme != INK_THEME:
        raise ComposeError(f"ink로 쓴 호다({', '.join(found)}) - ink 틀로만 찍는다(지금 테마 {theme})")


def compose_issue(issue: dict, couple: dict, names: list, corners: list, materials: Optional[dict] = None,
                  _date_drop: tuple = ()) -> Composition:
    """호 하나를 지면 목록으로 짠다. `corners`는 `corners` 행(corner_type · status · content · skip_reason · last_error).
    `_date_drop`은 R171-4 ⑦이 한 번 더 부를 때만(36쪽을 넘어 뺀 데이트 기사 dateId) - 호출부가 넘기지 않는다."""
    # H3 - 이 호 테마의 높이표(garden = `issue/garden/measure.json` · 그 밖 = 지금 판 표). 지면 나누기 · 되받기 · 판권 '조판' 줄이 같은 표를 읽는다
    assert_edition(as_dict(couple).get('magazine_theme'), corners)
    heights.activate(as_dict(couple).get('magazine_theme'))
    if as_dict(couple).get('magazine_theme') == INK_THEME:   # m20-i1 ② - ink 호는 여기서 갈라진다(아래 지금 판 · garden 길은 그대로)
        import ink_compose  # noqa: E402  (순환 import 피함)
        try:
            return ink_compose.compose_ink(_Builder(issue, couple, names, corners, materials))
        except (ink_compose.InkComposeError, FactsError) as e:
            raise ComposeError(f'ink: {e}') from None
    region_articles = None
    if _date_drop:
        region_articles = [a for c in corners if c.get('corner_type') == 'date_archive' and isinstance(c.get('content'), dict)
                           for a in as_list(as_dict(c['content'].get('payload')).get('articles'))]
        corners = _without_dates(corners, _date_drop)
    b = _Builder(issue, couple, names, corners, materials, region_articles)
    if not b.ready:
        raise ComposeError('ready 코너가 없어 지면을 만들지 않는다')

    # 코너별 지면 (대체 지면을 만들지 않는다 - skipped·미완 코너는 지면과 목차에서 빠진다, §4)
    da_pages = b.date_archive_pages() if 'date_archive' in b.ready else []
    if b.theme == GARDEN_THEME and da_pages:
        da_pages[0].computed['daShape'] = 'single'   # H3 ② - garden 오프너 꼴(펼침이 되면 `spread_opener`가 spread-1 · spread-2로 바꾼다)
    # 이달의 우리 소기사 사진(v1.2.3 D6) - 지면 순서상 데이트 아카이브 뒤(다정한 말들은 사진이 없다). 뒤표지 사진의 집합(실린 사진)에 든다(R136-2 ②).
    # 데이트 아카이브가 없는 호도 같다 - 근거가 사진인 소기사의 사진은 실린 사진이다
    if 'this_month' in b.ready:
        for ta in as_list(as_dict(b.ready['this_month'].get('payload')).get('articles')):
            b.show(this_month_photo(as_dict(ta).get('evidence')) or None)
    cover_ref = _cover_photo_ref(b)
    cover_photo = cover_ref['path'] if cover_ref else None
    # 표지 사진이 실린 사진에 든다(표지가 쓰는 사진도 지면에 실린 것이다)
    shown_date = list(b.shown)
    cover_is_photo = bool(cover_ref and min(cover_ref['width'], cover_ref['height']) >= COVER_MIN_SHORT_SIDE_PX)
    cover_photo_used = cover_photo if cover_is_photo else None
    if cover_photo_used:
        b.show(cover_photo_used)

    # README §2 `@contents.photo` = 데이트 아카이브에 실린 사진 중 표지가 아닌 첫 사진 · `@back.photo` = 실린 사진 중 마지막(R136-2 ② - 이달의 우리 소기사 사진일 수 있다)
    pool = [p for p in shown_date if p != cover_photo_used]
    da_pool = [p for p in pool if p in set(_da_paths(b))]
    contents_photo = da_pool[0] if da_pool else None
    back_photo = pool[-1] if pool else None
    used_up = {contents_photo, back_photo, cover_photo_used}
    sw_opener_photo = next((p for p in b.shown if p not in used_up), None)  # README §9 `@sw.openerPhoto`

    b.ensure_facts()   # 데이트 아카이브가 없는 호도 대화 · 이달의 우리 수치는 호의 사실에서 읽는다
    sw_pages = b.sweet_words_pages(sw_opener_photo) if 'sweet_words' in b.ready else []
    tm_pages = b.this_month_pages() if 'this_month' in b.ready else []

    body_pages = {'date_archive': da_pages, 'sweet_words': sw_pages, 'this_month': tm_pages}
    ordered = [t for t in CORNER_ORDER if body_pages[t]]
    sections = [(t, body_pages[t]) for t in ordered]

    # 2.0-A1(위임 m20-a1 ⑦ ⑧) · 2.0-D(디자인 v2.0.0 틀): `appendix` 코너가 ready인 호만 - 새 지면 · 쪽 수 규칙(4의 배수 · 36쪽).
    # 그 밖의 호는 이 가지를 지나지 않는다.
    p20 = Pages20(b) if is_issue20(b) else None
    if p20 is None and opener_spread_possible(b.theme, da_pages):
        spread_opener(da_pages)   # H3 - 쪽 수 규칙(36쪽 · 4의 배수)이 없는 옛 호는 왼쪽 면이면 늘 펼침(다음 면이 늘 남는다)
    plan = None
    league = None
    league_pages: list = []
    if p20 is not None:
        # 2.0-A2 별지 - 본지 쪽 수(4의 배수 · 36쪽) 밖. 해설 면 변동 항목 맞추기(F4)가 발행 노트 "싣지 않은 것"보다 먼저
        league = league20.LeaguePages(b, PageSpec)
        league_pages = league.pages()
        # 2.0-B 각자의 하루 · 우리 사이(행이 ready인 호만 - 그 밖의 호는 0면) - 쪽 수 규칙 ⑤ ⑥이 면 수를 정하므로 먼저 짠다
        setlog = participation20.SetlogPages(b, PageSpec, p20.r['offline_setlog']) if 'offline_setlog' in p20.r else None
        interview = participation20.InterviewPages(b, PageSpec, p20.r['couple_interview']) if 'couple_interview' in p20.r else None
        sl_pages = setlog.pages() if setlog else []
        iv_pages = interview.pages() if interview else []
        # 2.0-C - 그달에 열린 바깥 코너(행이 ready일 때만 - 열리지 않은 달은 행 0 · 노트 줄 0 R166-2)
        guest = outside20.GuestPages(b, PageSpec, p20.r['special_guest']) if 'special_guest' in p20.r else None
        gs_pages = guest.pages() if guest else []
        os_pages = outside20.over_shoulder_pages(b, PageSpec, p20.r['over_shoulder']) if 'over_shoulder' in p20.r else []
        sp_pages = outside20.sponsored_pages(b, PageSpec, p20.r['sponsored']) if 'sponsored' in p20.r else []
        dna, rough = p20.dna_pages(), p20.rough_pages()
        n_postcards = 1 if p20.postcard_cards() else 0
        n_next = 1 if p20.has_next_month() else 0
        # 2.0-D: 새 재료 줄은 발행 노트 `@note.materials`에 그대로 든다(틀 `grid` 변형 - 「발행 노트 · 이어서」 임시 면은 없앴다)
        # + 부록 달력 1 · 엽서 + 다음 달 + 판권과 정오(정오가 있으면 2 · 없으면 1) + 뒤표지 1
        # v2.1.0(R170-5) - 정오(errata)가 있는 호는 판권과 정오가 늘 2면(판권 `two` + 정오 `list`) - 그 둘째 면은 채움이 아니라 고정 면이다.
        # 정오가 없으면 1면(`one`)이고, 쪽 수 맞춤의 "판권 여백"(사진 한 장 다음)이 둘째 면(정오 `none`)을 붙인다.
        has_errata = p20.has_errata()
        base_count = (3 + sum(len(ps) for _, ps in sections) + len(sl_pages) + len(iv_pages) + len(gs_pages) + len(dna) + len(rough)
                      + len(os_pages) + len(sp_pages) + 1 + n_postcards + n_next + (2 if has_errata else 1) + 1)
        plan = plan_pages(base_count, len(p20.photo_break_candidates()), n_next, n_postcards, colophon_split_ok=not has_errata,
                          each_day_pages=len(sl_pages), between_us_pages=len(iv_pages),
                          date_article_pages=sum(1 for p_ in da_pages if p_.stem == 'da-article'))
        if opener_spread_possible(b.theme, da_pages):
            # H3 ②(R181-6 · garden README §3) - 오프너가 왼쪽 면에서 시작하고 **다음 면이 남으면** 펼침(1면 → 2면). "남는다" =
            # 한 면을 더해도 36쪽 안이라 줄이는 순서(R158-5)를 하나도 쓰지 않고, 4의 배수 모자람(`short`)도 1면일 때보다 늘지 않는다.
            # 아니면 `single`(지금 판과 같은 1쪽) - 펼침 때문에 다른 지면이 줄거나 빈 쪽 모자람이 생기지 않는다
            plan2 = plan_pages(base_count + 1, len(p20.photo_break_candidates()), n_next, n_postcards, colophon_split_ok=not has_errata,
                               each_day_pages=len(sl_pages), between_us_pages=len(iv_pages),
                               date_article_pages=sum(1 for p_ in da_pages if p_.stem == 'da-article'))
            if plan2.over == 0 and not plan2.reductions and plan2.short <= plan.short:
                plan = plan2
                spread_opener(da_pages)
        # R171-4 ⑦ - 36쪽을 넘어 데이트 기사 면을 줄여야 하면 기사째 빼고 처음부터 다시 짠다(한 번만 - 다시 짠 호는 ⑦을 다시 부르지 않는다)
        n_da_article = sum(1 for p_ in da_pages if p_.stem == 'da-article')
        if plan.date_article_pages < n_da_article and not _date_drop:
            pages_by = {}
            for p_ in da_pages:
                if p_.stem == 'da-article':
                    i_ = as_dict(p_.bind).get('i')
                    pages_by[i_] = pages_by.get(i_, 0) + 1
            drop = choose_date_drops(b.da['articles'], pages_by, n_da_article - plan.date_article_pages)
            return compose_issue(issue, couple, names, corners, materials, _date_drop=tuple(drop))
        if plan.over:   # R158-5 ⑦ - ①~⑥을 다 줄여도 넘는다
            raise ComposeError(f'본지가 {BODY_PAGE_CAP}쪽을 {plan.over}쪽 넘는다 - 줄이는 순서(사진 한 장 · 판권과 정오 · 다음 달 · 엽서 · 각자의 하루 · 우리 사이)를 다 써도 넘는다(R158-5)')
        # ⑤ ⑥ - 1면 변형(각자의 하루 한 열 3조각 · 우리 사이 앞 문항부터)
        if setlog and plan.each_day_pages < len(sl_pages):
            sl_pages = setlog.pages(max_pages=plan.each_day_pages)
        if interview and plan.between_us_pages < len(iv_pages):
            iv_pages = interview.pages(max_pages=plan.between_us_pages)
        # 목차 차례 = 지면 차례 - 각자의 하루 · 우리 사이는 두 사람의 결보다 앞(기획서 3절)
        p20.toc[0:0] = [x.toc for x in (setlog, interview) if x is not None and x.toc and (sl_pages if x is setlog else iv_pages)]
        if guest is not None and gs_pages and guest.toc:   # 특별 게스트 = 우리 사이 뒤 · 두 사람의 결 앞(기획서 3절)
            p20.toc.insert(len([x for x in (setlog, interview) if x is not None and x.toc and (sl_pages if x is setlog else iv_pages)]), guest.toc)
        if os_pages:   # 어깨너머 · 협찬 = 어림짐작 뒤 · 부록 앞(부록 목차 줄은 아래에서 붙는다)
            p20.toc.append(('over_shoulder', f"숫자 · {len(as_list(as_dict(p20.r['over_shoulder'].get('payload')).get('cells')))}칸"))
        if sp_pages:
            p20.toc.append(('sponsored', '협찬 지면'))
        # 목차 차례 = 부르는 차례(두 사람의 결 → 어림짐작 → 부록 → 다음 달 → 판권과 정오)라 쪽 수가 정해진 뒤에 부른다
        appx = p20.appendix_pages(postcards=not plan.drop_postcards)
        nxt = [] if plan.drop_next_month else p20.next_month_pages()
        breaks = p20.photo_break_pages(plan.photo_breaks)
        colophon = p20.colophon_pages(b.theme, p20.coeff_versions(), template_version(), margin_page=plan.colophon_split)
        # 지면 순서(기획서 3절): … 이달의 우리 → [사진 한 장] → 두 사람의 결 → 어림짐작 → [사진 한 장] → 부록 → 다음 달 → 판권과 정오 → 뒤표지
        # 2.0-B: 이달의 우리 → 각자의 하루 → 우리 사이 → [사진 한 장] → 두 사람의 결 … (두 코너가 없는 호는 지금과 같다)
        # 2.0-C: 우리 사이 → 특별 게스트 → [사진 한 장] → 두 사람의 결 → 어림짐작 → 어깨너머 → 협찬 → [사진 한 장] → 부록 …
        tail = [('offline_setlog', sl_pages), ('couple_interview', iv_pages), ('special_guest', gs_pages),
                ('photo_break', breaks[:1]), ('love_dna', dna), ('rough_guess', rough),
                ('over_shoulder', os_pages), ('sponsored', sp_pages), ('photo_break', breaks[1:2]),
                ('appendix', appx), ('next_month', nxt), ('colophon', colophon)]
        sections += [(k, ps) for k, ps in tail if ps]

    # 쪽 번호(README §11 ⑦) - **표지를 뺀 본문 기준 1부터**: 목차 01, 발행 노트 02, 이후 지면 순서. 표지 2종과 뒤표지에는 폴리오가 없다.
    # 빠진 코너는 번호를 다시 매긴다. (쪽 번호 = 표지부터 센 장 번호 - 1)
    stems = ['cover', 'contents', 'note']
    first_page = {}
    for t, ps in sections:
        first_page.setdefault(t, len(stems))   # 이 코너 첫 지면의 쪽 번호 = (len(stems) + 1) - 1
        stems.extend(['body'] * len(ps))
    stems.append('back')

    iv = b.issue_values()
    cover = _cover_values(b, cover_photo_used if cover_is_photo else None)
    if b.garden:   # H3b ⑥(나) - 표지 이 달의 말 "이름 · MM.DD"(그 말이 오간 대화 main[0]의 attribution.at · 없으면 이름만)
        day = garden_fields.kst_mmdd(as_dict(_cover_main(b).get('attribution')).get('at'))
        cover['type']['headline'] = cover['photo']['headline']   # 표제 줄은 렌더러가 낱말로 나눈다(R184-5 ② - 6자 줄 나눔을 쓰지 않음)
        for k in ('photo', 'type'):
            for key in ('quoteBy', 'headlineBy', 'heldQuoteBy'):
                cover[k][key] = gc.by_with_date(cover[k][key], day)
    toc = []
    toc_keys = []   # H3 Q2 - 목차 줄과 같은 차례의 corner_type(썸네일을 그 코너에서 찾는다 · 지면 출력 0)
    for t in ordered:
        payload = as_dict(b.ready[t].get('payload'))
        header = as_dict(b.ready[t].get('header'))
        toc.append({'title': header.get('cornerName') or CORNER_LABELS[t], 'desc': toc_desc(b, t, payload, header),
                    'page': f'{first_page[t]:02d}'})
        toc_keys.append(t)
    if p20 is not None:
        for key, desc in p20.toc:
            toc.append({'title': LABELS20[key][0], 'desc': desc, 'page': f'{first_page[key]:02d}'})
            toc_keys.append(key)

    closing = f'{b.end_month}월의 온도를\n여기에 두고 갑니다'
    b.say('ondolog', 'fixedFrame', '@back.closing', closing.replace('\n', ' '))

    base = {'issue': iv, 'toc': toc}
    pages: list = []
    cover_stem = 'cover-photo' if cover_is_photo else 'cover-type'
    cover_computed = {**base, 'cover': {**cover['photo' if cover_is_photo else 'type'],
                                        'corners': garden_fields.cover_corners(toc)}}   # H3 Q6 - 최종 목차(줄이기 뒤)의 앞 4코너 + 쪽 번호
    pages.append(PageSpec(cover_stem, None, cover_computed, {}, None))
    pages.append(PageSpec('contents', None, {**base, 'contents': {'photo': contents_photo or ''}}, {}, None))
    note_index = len(pages)
    pages.append(PageSpec('note', None, {}, {}, None))  # 발행 노트는 마지막에 채운다(실린 것을 센 뒤)
    for _t, ps in sections:
        pages.extend(ps)
    pages.append(PageSpec('back', None, {**base, 'back': {
        'photo': back_photo or '', 'closing': closing}}, {}, None))   # R50-5: 다음 호를 약속하는 표시(NEXT ISSUE)는 싣지 않는다

    for n, p in enumerate(pages, 1):  # 폴리오는 표지·뒤표지 외 전부에 있다 - 표지(1장)를 뺀 번호
        p.computed.setdefault('issue', iv)
        if n > 1:
            p.computed['page'] = f'{n - 1:02d}'
    assert len(pages) == len(stems)
    for n, p in enumerate(pages, 1):   # H3 Q7 - 쪽 짝(표지 = 1장 = 오른쪽 면). garden 틀만 받는다(`render_issue.fill_page`)
        p.side = garden_fields.side_of(n)
    # H3 Q2 - 목차 줄 썸네일 = 그 코너에 실린 첫 사진(최종 지면 · 줄이기 뒤). 없으면 빈 값(자리째 빠짐)
    garden_fields.toc_with_thumbs(toc, toc_keys, garden_fields.toc_thumbs(pages, b.shown))
    if b.garden:
        # H3b ②-④ 목차 줄 열쇠(원 색 · 사진 없는 코너 = 묶음 색 원) · ⑥(가) "N CORNERS + 1 SUPPLEMENT"(최종 목차 줄 · 별지는 실릴 때만)
        pages[1].computed['contents'].update({'keys': [gc.TOC_KEYS.get(k, '') for k in toc_keys],
                                              'cornersLine': gc.corners_line(len(toc), bool(league_pages))})
        # Q6 - 표지 코너 목록(틀 슬롯 `@cover.toc`)
        pages[0].computed['cover']['toc'] = pages[0].computed['cover']['corners']
    # 2.0-A2 별지 2면은 뒤표지 뒤(기획서 3절 "본지 + 별지") - 폴리오는 "별지 1 · 2"(쪽 번호 · 목차 밖)
    for k, p_ in enumerate(league_pages, 1):
        p_.computed.setdefault('issue', iv)
        p_.side = garden_fields.side_of(k)   # H3 Q7 - 별지는 따로 한 장(앞면 R · 뒷면 L)
    pages.extend(league_pages)

    note = _note_values(b, pages)
    if p20 is not None:   # ⑥ 발행 노트 새 줄 - 재료 표(`@note.materials`에 더함 · 6줄 이상이면 틀 `grid`) · 빠진 코너
        note['materials'] = list(note['materials']) + p20.note_rows(plan.photo_breaks if plan else 0)
        lines = p20.empty_lines()
        # 2.0-A2 리그 - 재료 줄(주 수만) · 빠진 코너 한 줄 · 해설 면에서 뺀 변동 항목(F4)
        note['materials'] = list(note['materials']) + league20.note_row(p20.appendix, bool(league_pages))
        # 2.0-C(R166-2) - 그달에 열리지 않은 바깥 코너는 줄 0 · 열린 달 재료 없음만 한 줄. 기획서 3절 순서
        # (우리 사이 → 특별 게스트 → 두 사람의 결 → 어림짐작 → 어깨너머 → 협찬 · 별지 리그는 끝)
        lines = (outside20.empty_lines(b, (outside20.GUEST_TYPE,)) + lines
                 + outside20.empty_lines(b, (outside20.OVER_SHOULDER_TYPE, outside20.SPONSORED_TYPE)))
        lines = lines + league20.empty_line(b, p20.appendix, SKIP20_NO_PERSONALITY, SKIP_REASON_OTHER)
        # 2.0-B - 재료 줄(셋로그 기록 · 인터뷰 회차 "n회 중 m회") · 빠진 코너 한 줄 · 지면에 들어가지 않은 조각 · 회차
        note['materials'] = list(note['materials']) + participation20.note_rows(as_dict(p20.appendix.get('noteMaterials')), setlog, interview)
        lines = participation20.empty_lines(b) + lines
        note['emptyCorners'] = list(note['emptyCorners']) + lines
        # R164-4 - 싣지 않은 것은 코너마다 한 줄("기록 n건 중 m건 실음" · "n회차 중 m회차 실음") + 쪽 수에 맞추어 줄인 것 한 줄
        nm = as_dict(p20.appendix.get('noteMaterials'))
        dropped = (setlog.not_used_line(int(as_dict(nm.get('setlog')).get('entries') or 0)) if setlog is not None else [])
        dropped += interview.not_used_line() if interview is not None else []
        dropped += outside20.guest_left_line(guest.not_used_line() if guest is not None else [], nm)
        dropped += league.not_used_line() if league is not None else []
        dropped += reduction_note_line((tuple(plan.reductions) + (('date_articles',) if _date_drop else ())) if plan else ())
        note['notUsed'] = list(note['notUsed']) + dropped
        note['emptyCorners'] = fit_note_lists(note)
    # R157-7 약속 문장 금지 - 뒤표지 · 발행 노트 · 다음 달(사실은 허용, 약속 문장은 0). 걸리면 렌더를 멈춘다
    for page_ in [pages[-1], *[p_ for p_ in pages if p_.stem in ('next', 'colophon', 'colophon-errata')]]:
        found = promise_violations(' '.join(visible_strings(page_.computed)))
        if found:
            raise ComposeError(f'약속 문장 금지 - {page_.stem}: {found}')
    found = promise_violations(' '.join(visible_strings(note)))
    if found:
        raise ComposeError(f'약속 문장 금지 - note: {found}')
    pages[note_index].computed.update({'note': note})
    pages[note_index].widths = dict(getattr(b, 'note_widths', {}))

    report = dict(b.report)
    report.update({
        'theme': b.theme,
        'cover': cover_stem,
        'coverPhoto': cover_photo_used,
        'coverHeadlineFrom': cover['headlineFrom'],
        'coverHeadlineUnsplit': cover['headlineUnsplit'],
        'quotePages': getattr(b, 'quote_page_count', 0),
        'leadCounts': {'photos': len(b.facts.photos_shown_period) if b.facts else 0, 'memos': b.facts.memos_shown_period if b.facts else 0},
        'leadPhotoPaths': list(b.facts.photos_shown_period) if b.facts else [],
        'facts': b.facts.to_report() if b.facts else None,
        'contentsPhoto': contents_photo, 'backPhoto': back_photo, 'swOpenerPhoto': sw_opener_photo,
        'pages': [{'n': i, 'stem': p.stem} for i, p in enumerate(pages, 1)],
        'toc': toc,
        **({'quoteDroppedLong': int(getattr(b, 'quote_dropped', 0) or 0)} if b.garden else {}),   # H3b ⑦ - garden만(지금 판 보고 그대로)
        'timelinePages': getattr(b, 'timeline_page_count', 0),
        'timelineDroppedStops': len(getattr(b, 'timeline_dropped', [])),
        'omittedPlaces': getattr(b, 'omitted_places', 0),
        'absentCorners': [t for t in CORNER_ORDER if t in b.corner_rows and t not in b.ready],
        'sentences': _sentence_summary(b.sentences),
    })
    if plan is not None:
        report['pagePlan'] = {'base': plan.base, 'photoBreaks': plan.photo_breaks, 'colophonSplit': plan.colophon_split,
                              'total': plan.total, 'short': plan.short, 'multipleOf4': plan.total % 4 == 0}
        if plan.reductions or _date_drop:   # R158-5 - 36쪽을 넘어 줄인 차례(없으면 키 0 - 넘치지 않은 호의 보고는 그대로)
            report['pagePlan']['reductions'] = list(plan.reductions) + (['date_articles'] * len(_date_drop))
        if _date_drop:   # R171-4 ⑦ - 뺀 데이트 기사 수(숫자만)
            report['pagePlan']['dateArticlesDropped'] = len(_date_drop)
    if p20 is not None and (setlog is not None or interview is not None):   # 2.0-B(키는 두 코너 중 하나라도 있는 호만)
        report['participation'] = {'setlogPages': len(sl_pages), 'setlogShown': setlog.shown if setlog else 0, 'setlogDropped': setlog.dropped if setlog else 0,
                                   'interviewPages': len(iv_pages), 'interviewRounds': interview.printed if interview else 0,
                                   'interviewDroppedRounds': len(interview.dropped_rounds) if interview else 0}
    if league_pages:   # 2.0-A2 별지(키는 별지가 있는 호만 - 없는 호의 보고는 그대로)
        report['leagueSheet'] = {'pages': len(league_pages), 'statChangesShown': len(league_pages[1].corner['payload']['statChanges']),
                                 'statChangesDropped': len(league.dropped) if league else 0}
    return Composition(pages, b.theme, list(b.shown), b.sentences, report)


def _da_paths(b: _Builder) -> list:
    """데이트 아카이브 지면에 실린 사진(오프너 · 타임라인 · 기사) - 이달의 우리 소기사 사진은 빼고."""
    if not b.facts:
        return []
    return [p for f in b.facts.articles for p in f.photos_shown_paths]


def toc_desc(b: _Builder, corner_type: str, payload: dict, header: dict) -> str:
    """목차 설명 줄(README §11 ①) - **코너가 담은 것을 종류와 개수로 적는다. 형용사를 쓰지 않는다.** 고정 틀 세 개. 개수는 호의 사실에서 읽는다(R50-2)."""
    if corner_type == 'date_archive':
        month = month_of_label(header.get('periodLabel')) or f'{b.end_month}월'
        recalled = f' · 그때 그 시절 {b.facts.articles_recalled}편' if b.facts.articles_recalled > 0 else ''   # 재소환이 없으면 뒤 조각은 없다
        return f'화보 · {month}의 하루 {b.facts.articles_period}편{recalled}'
    if corner_type == 'sweet_words':
        return '인용 · 원문 그대로'
    headline = as_dict(payload.get('theme')).get('headline')
    pieces = ['기사']
    if isinstance(headline, str) and headline.strip():
        pieces.append(headline)
    pieces.append(f'소기사 {b.facts.this_month_articles}편')
    return ' · '.join(pieces)


def _cover_photo_ref(b: _Builder) -> Optional[dict]:
    """MASTER 9-5 r64 대표 사진 사슬 - featured 첫 stop의 첫 사진 -> 그 코너 전체의 첫 사진. 없으면 None."""
    if 'date_archive' not in b.ready:
        return None
    articles, fi = b.da['articles'], b.da['fi']
    order = [fi] + [i for i in range(len(articles)) if i != fi]
    candidates = []
    first = articles[fi]
    stops = as_list(first.get('stops'))
    if stops and isinstance(stops[0], dict):
        photos = as_list(stops[0].get('photos'))
        if photos and isinstance(photos[0], dict):
            candidates.append(photos[0])
    for i in order:
        for s in as_list(articles[i].get('stops')):
            for p in as_list(as_dict(s).get('photos')):
                candidates.append(p)
    for p in candidates:
        if isinstance(p, dict) and isinstance(p.get('path'), str):
            w, h = p.get('width'), p.get('height')
            return {'path': p['path'], 'width': w if isinstance(w, (int, float)) else 0, 'height': h if isinstance(h, (int, float)) else 0}
    return None


def _cover_main(b: _Builder) -> dict:
    """표지 이 달의 말이 나온 대화(main[0]) - `_cover_values`와 같은 원천."""
    if 'sweet_words' not in b.ready:
        return {}
    mains = [m for m in as_list(as_dict(b.ready['sweet_words'].get('payload')).get('main')) if isinstance(m, dict)]
    return mains[0] if mains else {}


def _cover_values(b: _Builder, photo: Optional[str]) -> dict:
    """표지 원천(MASTER 9-5 r64). 표제 = 이달의 우리 theme.headline(3줄·줄당 6자로 나뉘지 않으면 이 달의 말) · 이 달의 말 = main[0] 첫 발화."""
    quote = speaker = None
    if 'sweet_words' in b.ready:
        mains = [m for m in as_list(as_dict(b.ready['sweet_words'].get('payload')).get('main')) if isinstance(m, dict)]
        turns = as_list(mains[0].get('turns')) if mains else []
        if turns and isinstance(turns[0], dict) and not is_blank(turns[0].get('text')):
            quote, speaker = turns[0]['text'], turns[0].get('speaker')
    headline = None
    if 'this_month' in b.ready:
        headline = as_dict(as_dict(b.ready['this_month'].get('payload')).get('theme')).get('headline')
    lines = split_headline(headline)
    from_ = 'theme.headline'
    if lines is None:
        from_ = 'quote' if quote else ('theme.headline-unsplit' if headline else 'none')
    if lines is not None:
        photo_headline, type_headline = ' '.join(lines), '\n'.join(lines)
    elif quote:
        photo_headline = type_headline = quote
    else:
        photo_headline = type_headline = headline or ''
    # 88- E3(README v1.2.4 §11 ⑭ · §10 ④ E3): 표제가 이 달의 말에서 왔으면(`headlineFrom == 'quote'`) 같은 문장을 두 번 싣지 않는다 -
    # 인용 줄(`quote` · `quoteBy`)은 빈 값(줄째 빠짐), 표제 아래 `이 달의 말 · {말한 사람}` 줄(`headlineBy`). 아니면 `headlineBy`는 빈 값.
    # (검토 diff의 `lines is None and bool(quote)`와 같은 뜻 - 위에서 `from_ = 'quote'`는 정확히 그때만 선다.)
    # `heldQuote` · `heldQuoteBy`는 슬롯이 없는 보관 값 - 표제가 잘려 이달의 우리 표제로 되돌릴 때(render_issue.settle_cover) 인용 줄을 되살린다.
    same = from_ == 'quote'
    common = {'quote': '' if same else (quote or ''), 'quoteBy': '' if same else (speaker or ''),
              'headlineBy': (speaker or '') if same else '', 'heldQuote': quote or '', 'heldQuoteBy': speaker or '',
              'temperature': ''}  # 우리의 온도는 지금 늘 없다(일 배치 전)
    return {
        'photo': {**common, 'photo': photo or '', 'headline': photo_headline},
        'type': {**common, 'headline': type_headline},
        'headlineFrom': from_,
        'headlineUnsplit': headline if isinstance(headline, str) else '',   # 표제가 이 달의 말로 바뀐 표지가 잘리면 되돌릴 원래 표제
    }


def _sentence_summary(sentences: list) -> dict:
    total = {'people': 0, 'ondolog': 0}
    by_kind: dict = {}
    for s in sentences:
        total[s['who']] += s['sentences']
        key = f"{s['who']}:{s['kind']}"
        by_kind[key] = by_kind.get(key, 0) + s['sentences']
    return {'people': total['people'], 'ondolog': total['ondolog'], 'byKind': by_kind}


NOTE_ROW_LABELS = {'dates': ('데이트', '번', '{n}번'), 'photos': ('사진', '장', '{n}장'),
                   'memos': ('메모', '개', '{n}개'), 'messages': ('대화', '개', '인용 {n}개')}


def timeline_totals(lead_f: Any) -> str:
    """타임라인 아래 합계 한 줄 - `사진 3 / 4장 · 메모 2`. 0인 조각은 뺀다(`사진 0장 · 메모 2` -> `메모 2`, R51-5). 둘 다 0이면 빈 글자."""
    pieces = []
    if lead_f.photos_total > 0:
        pieces.append(f'사진 {ratio_label(lead_f.timeline_photos_shown, lead_f.photos_total)}장')
    if lead_f.memos_total > 0:
        pieces.append(f'메모 {ratio_label(lead_f.memos_shown, lead_f.memos_total)}')
    return ' · '.join(pieces)


def legacy_not_used_lines(facts: IssueFacts, absent: frozenset = frozenset()) -> list:
    """R165-1 - 옛 3코너의 '싣지 않은 것'을 코너마다 한 줄. R174-3 - 빠진 코너(`absent` - 행이 있는데 실리지 않은 코너)는 빠짐 줄 하나만 쓰므로
    이 줄을 만들지 않는다(코너당 한 줄 R164-4 · R165-1). 재료 표(모은 양 · 게재)는 그대로. 숫자는 호의 사실(`facts.rows` · `facts.info`)의 합 그대로 - 그달 실제로 남은 종류만(0인 종류 0) ·
    정책 설명("한 구간에 3장까지" 등) 0. 종류 이름은 옛 줄의 종류 그대로(날 → 데이트 · 사진 · 메모 · 구간 · 장소 · 그림 · 대화).
      - 데이트 아카이브 — 싣지 않은 데이트 2 · 사진 49장 · 메모 31개 · 장소 27곳 (· 구간 n곳 · 그림 n개)
      - 다정한 말들 — 싣지 않은 대화 114개
      - 이달의 우리 — 옛 줄에 이 코너의 종류가 없다(사진은 호 전체 줄 · 데이트 아카이브 쪽) → 줄 0
    구간 = 사진 · 메모 항목의 `stops`(대표 기사 타임라인 밖 · 글만 있는 기사 한 면 밖) + 메모 줄이 없는 호의 안내(`article_dropped_stops`)."""
    by = {r['key']: r for r in facts.rows}
    info = {i['kind']: i['n'] for i in facts.info}
    n = lambda key: sum(i['n'] for i in by[key]['items']) if key in by else 0   # noqa: E731
    stops = sum(int(i.get('stops') or 0) for key in ('photos', 'memos') if key in by for i in by[key]['items']) + int(info.get('article_dropped_stops') or 0)
    parts = [(n('dates'), '데이트 {}'), (n('photos'), '사진 {}장'), (n('memos'), '메모 {}개'), (int(info.get('omitted_places') or 0), '장소 {}곳'),
             (stops, '구간 {}곳'), (int(info.get('drawings') or 0), '그림 {}개')]
    out = []
    kinds = [fmt.format(v) for v, fmt in parts if v > 0]
    if kinds and 'date_archive' not in absent:
        out.append(f"{CORNER_LABELS['date_archive']} — 싣지 않은 {' · '.join(kinds)}")
    if n('messages') > 0 and 'sweet_words' not in absent:
        out.append(f"{CORNER_LABELS['sweet_words']} — 싣지 않은 대화 {n('messages')}개")
    return out


# 84-c2(ROADMAP R134-5 ②) - 발행 노트 끝 AI 안내 한 줄(합니다체). **이 상수 한 곳에서만** 받는다 - 법무 검토(M4-7)에서 문장이 바뀌면 여기만 고친다.
# 자리 · 크기는 디자인 v1.2.3 #19(`note.html` 슬롯 `@note.aiNotice`)가 정했다 - 렌더러가 줄을 끼우던 84-c2 임시 처리는 없앴다(D7).
# 틀 문구처럼 '온도록이 쓴 문장' 수에는 넣지 않는다(결정 기록).
# R172-5(작은 동결 예외) - 잡지 전체 호칭 "두 사람"(틀 `note.html`의 견본 글은 렌더러가 이 문장으로 바꿔 넣는다 - 틀 변경 0).
NOTE_AI_NOTICE = '온도록이 쓴 문장은 두 사람의 기록을 바탕으로 AI가 만들었습니다. 두 사람이 남긴 말과 사진은 고치지 않았습니다.'

def reduction_note_line(reductions) -> list:
    """R164-4 - "쪽 수에 맞추어 줄인 것 — 다음 달 · 엽서 · 각자의 하루 1면 · 우리 사이 1면". 실제로 줄인 것만 · R158-5 순서대로 · 없으면 줄 0."""
    done = set(reductions or ())
    names = [REDUCTION_NOTE_LABELS[k] for k, _ in REDUCE_ORDER if k in done]
    return [f"{REDUCTION_NOTE_HEAD} — {' · '.join(names)}"] if names else []


def group_same_reason(lines: list) -> list:
    """R164-5 - 이유가 같은 빠진 코너끼리만 한 줄로("두 사람의 결 · 어림짐작 — 성격 정보가 아직 없어 싣지 않았습니다"). 처음 나온 차례 그대로 ·
    다른 이유끼리는 묶지 않는다 · "코너 — 이유" 모양이 아닌 줄은 그대로 둔다."""
    out: list = []
    at: dict = {}
    for line in lines:
        name, sep, reason = line.partition(' — ')
        if not sep:
            out.append(line)
            continue
        if reason in at:
            out[at[reason]][0].append(name)
        else:
            at[reason] = len(out)
            out.append(([name], reason))
    return [x if isinstance(x, str) else f"{' · '.join(x[0])} — {x[1]}" for x in out]


def note_list_capacity(note: dict) -> int:
    return NOTE_LIST_MAX_LINES if note.get('recalledPhotosLine') else NOTE_LIST_MAX_LINES_NO_RECALLED


def material_reasons() -> frozenset:
    """R174-3 - "재료가 모이지 않아 빠진" 이유 글자(코너마다 문장이 다르다) - 옛 3코너 insufficient_input · 각자의 하루 · 우리 사이 ·
    특별 게스트 · 어깨너머 · 대화가 적은 어림짐작 · 연애리그. 성격 정보 없음 · 싣지 못함(실패)은 재료 없음이 아니라 여기 들지 않는다."""
    return frozenset(list(SKIP_REASON_KO.values()) + [participation20.SKIP_SETLOG, participation20.SKIP_INTERVIEW, outside20.SKIP_GUEST,
                                                       outside20.SKIP_OVER_SHOULDER, SKIP20_LITTLE_CHAT, league20.SKIP_LEAGUE_LITTLE_CHAT])


def group_material_reasons(lines: list) -> list:
    """R174-3 - 재료 없음 이유(글자가 달라도)는 한 줄 "재료가 모이지 않아 빠진 코너 — 이름 · 이름" - 그 줄은 처음 나온 재료 없음 줄 자리.
    재료 없음 줄이 둘 이상일 때만 묶는다. 그 밖의 줄은 그대로(같은 글자끼리 묶기는 `group_same_reason`)."""
    reasons = material_reasons()
    names: list = []
    out: list = []
    for line in lines:
        name, sep, reason = line.partition(' — ')
        if sep and reason in reasons:
            if not names:
                out.append(None)
            names.append(name)
        else:
            out.append(line)
    if len(names) < 2:   # 하나뿐이면 묶을 것이 없다 - 그 코너의 이유 문장 그대로
        return list(lines)
    return [f"{NOTE_MATERIAL_GROUP_HEAD} — {' · '.join(names)}" if x is None else x for x in out]


def fit_note_lists(note: dict) -> list:
    """R164-5 - 목록 줄 수(싣지 않은 것 + 빠진 코너)가 수용량을 넘으면 빠진 코너를 이유끼리 묶는다. 그래도 넘치면 멈춘다(줄 자르기 0).
    R174-3 - 묶기(10줄을 넘을 때만): 재료 없음 이유는 글자가 달라도 한 줄("재료가 모이지 않아 빠진 코너 — …") · 그 밖은 같은 글자끼리.
    돌려주는 것 = 빠진 코너 목록(넘치지 않으면 그대로)."""
    cap = note_list_capacity(note)
    empty = list(note['emptyCorners'])
    if len(note['notUsed']) + len(empty) <= cap:
        return empty
    empty = group_same_reason(group_material_reasons(empty))
    total = len(note['notUsed']) + len(empty)
    if total > cap:
        raise ComposeError(f'발행 노트 목록이 {total}줄 - 한 면 {cap}줄을 넘는다(이유가 같은 빠진 코너를 묶어도 넘침 · 줄을 자르지 않는다 R164-5)')
    return empty


def _note_values(b: _Builder, pages: list) -> dict:
    """발행 노트(CORNER_LAYOUT §3-0) - 재료 집계 · 문장 출처 · 싣지 않은 것 · 비어 있는 코너. 형용사 없는 문장만.

    표와 '싣지 않은 것'의 숫자는 모두 호의 사실(`b.facts`)에서 읽는다 - 줄마다 `모은 양 - 실제 게재 = 싣지 않은 것의 합`이다(R50-2).
    """
    summary = _sentence_summary(b.sentences)
    people, ondolog = summary['people'], summary['ondolog']
    total = people + ondolog
    # 반올림은 .5를 올린다(파이썬 `round`의 은행가 반올림을 쓰지 않는다)
    ratio_people = int(people * 100 / total + 0.5) if total > 0 else None   # 문장이 하나도 없으면 비율도 없다(막대는 지면에서 지워진다)
    # 막대 폭은 글자(`34%`)와 따로 숫자로 맡긴다 - `data-width`는 `34%` 글자를 받지 않는다(R48-6, 디자인 resolve.js와 같다)
    # v1.2.3 #6 · D7 - 막대 폭 경로는 `@note.ratioPeopleWidth` · `@note.ratioOndologWidth`(숫자), 글자 경로 `@note.ratioPeople` · `.ratioOndolog`(`34%`)와 섞지 않는다
    b.note_widths = ({'@note.ratioPeopleWidth': ratio_people, '@note.ratioOndologWidth': 100 - ratio_people} if ratio_people is not None else {})

    facts = b.facts
    rows = []
    not_used = []
    for r in facts.rows:
        label, unit, used_label = NOTE_ROW_LABELS[r['key']]
        rows.append({'label': label, 'collected': f"{r['collected']}{unit}", 'used': used_label.format(n=r['used'])})
    # R165-1 코너마다 한 줄 · 비면 목록째 빠진다(R165-2 - 빈 자리 문구 0) · R174-3 빠진 코너는 아래 빠짐 줄 하나만
    absent = frozenset(t for t in CORNER_ORDER if b.corner_rows.get(t) is not None and t not in b.ready)
    not_used.extend(legacy_not_used_lines(facts, absent))
    dropped_long = int(getattr(b, 'quote_dropped', 0) or 0)
    if dropped_long and not getattr(b, 'sweet_all_dropped', False):
        # H3b ⑦(R185-4) - 다정한 말들 줄에 합친다(코너당 한 줄 · R165-1). 그 줄이 없으면 이 문장만으로 한 줄
        head = f"{CORNER_LABELS['sweet_words']} — "
        line = gc.LONG_QUOTE_NOTE.format(n=dropped_long)
        at = next((k for k, x in enumerate(not_used) if x.startswith(head)), None)
        if at is None:
            not_used.append(head + line)
        else:
            not_used[at] = f'{not_used[at]} · {line}'

    empty = []
    for t in CORNER_ORDER:
        row = b.corner_rows.get(t)
        if row is None or t in b.ready:
            continue
        reason = SKIP_REASON_KO.get((t, row.get('skip_reason'))) if row.get('status') == 'skipped' else None
        empty.append(f'{CORNER_LABELS[t]} — {reason or SKIP_REASON_OTHER}')
    if getattr(b, 'sweet_all_dropped', False):   # H3b ⑦ - 후보가 다 빠진 다정한 말들 = 빠진 코너 한 줄(사실 - n편)
        empty.append(f"{CORNER_LABELS['sweet_words']} — {gc.LONG_QUOTE_NOTE.format(n=int(b.quote_dropped))}")

    return {
        'materials': rows,
        'ratioPeople': f'{ratio_people}%' if ratio_people is not None else '',
        'ratioOndolog': f'{100 - ratio_people}%' if ratio_people is not None else '',
        'ratioPeopleWidth': ratio_people if ratio_people is not None else '',
        'ratioOndologWidth': (100 - ratio_people) if ratio_people is not None else '',
        'sentencesPeople': f'{people}개',
        'sentencesOndolog': f'{ondolog}개',
        'notUsed': not_used,
        'emptyCorners': empty,
        # R51-2 - 이번 기간 표와 따로 한 줄. 재소환이 0이면 빈 글자(줄 없음). 숫자는 호의 사실(`photos_shown_recalled`)에서 온다
        'recalledPhotos': len(facts.photos_shown_recalled),
        'recalledPhotosLine': (f'그때 그 시절 · 지난 기록에서 다시 실은 사진 {len(facts.photos_shown_recalled)}장' if facts.photos_shown_recalled else ''),
        # 84-c2(R134-5) - 발행 노트 끝 AI 안내 한 줄. 문장은 `NOTE_AI_NOTICE` 한 곳 -> 디자인 v1.2.3 슬롯 `@note.aiNotice`(#19 · D7, 틀이 자리를 가진다)
        'aiNotice': NOTE_AI_NOTICE,
    }


# ---------------------------------------------------------------------------
# 변형 고르기 (README §3)
# ---------------------------------------------------------------------------

def tm_grid_variant(n_articles: int) -> str:
    """이달의 우리 `tm-articles` 격자 칸 수 - 편수를 2~4로(README §3). 틀 CSS가 사진 근거 유무로 격자 / 한 단을 고른다."""
    return f'grid-{min(max(n_articles, 2), 4)}'


def this_month_layout(articles: list) -> str:
    """R172-4 - 이달의 우리 소기사 지면 모양 = 본문 상한표의 열쇠. 엔진 `valueChecks.ts` `thisMonthArticleVariant`와 같은 규칙:
    사진 근거(`this_month_photo` - evidence `type: 'photo'`)가 있는 소기사가 하나라도 있으면 `photo-` + 격자 칸(`tm_grid_variant`),
    하나도 없으면 `single`(틀 CSS `:not(:has(.art-ph))` 한 단). 두 쪽 시험이 `tests/tm_article_caps.json` 표와 대조한다."""
    arts = [as_dict(a) for a in as_list(articles)]
    if not any(this_month_photo(as_list(a.get('evidence'))) for a in arts):
        return 'single'
    return 'photo-' + tm_grid_variant(len(arts))


# H3 ②(R181-6) - 데이트 아카이브 오프너의 본지 장 번호. 표지(1) · 목차(2) · 발행 노트(3) 다음이 늘 첫 코너이고, 데이트 아카이브는 첫 코너다(`CORNER_ORDER`)
OPENER_SHEET = 4
GARDEN_OPENER_SHAPES = frozenset({'spread-1', 'spread-2', 'single'})


def opener_spread_possible(theme: Any, da_pages: list) -> bool:
    """garden이고 오프너가 왼쪽 면(짝수 장)에서 시작하면 펼침을 따져 본다(다음 면이 남는지는 호출부 - 쪽 수 규칙)."""
    return (theme == GARDEN_THEME and bool(da_pages) and da_pages[0].stem == 'da-opener'
            and garden_fields.side_of(OPENER_SHEET) == 'L')


def spread_opener(da_pages: list) -> None:
    """오프너 1면을 펼침 2면(`spread-1` 왼쪽 · `spread-2` 오른쪽)으로 - 같은 데이터 · 같은 사진(420mm를 두 면에 나눔). 목록을 그 자리에서 바꾼다."""
    first = da_pages[0]
    first.computed['daShape'] = 'spread-1'
    second = PageSpec('da-opener', copy.deepcopy(first.corner), {**copy.deepcopy(first.computed), 'daShape': 'spread-2'},
                      dict(first.bind), first.corner_type)
    da_pages.insert(1, second)


def _big_numbers(page: PageSpec) -> list:
    """num2 / num3를 정하는 큰 숫자 - 이달의 우리 요약 칸(`theme.signals[].count`) · 두 사람의 결 일치율(`score.total`)."""
    payload = as_dict(as_dict(page.corner).get('payload'))
    if page.stem == 'tm-lead':
        return [as_dict(s).get('count') for s in as_list(as_dict(payload.get('theme')).get('signals'))]
    if page.stem == 'dna-figure':
        return [as_dict(payload.get('score')).get('total')]   # 190pt 히어로 숫자(일치율)
    return []


def choose_variant(page: PageSpec, names: frozenset, scope: Any) -> Optional[str]:
    """`data-variant` 형제 중 하나를 고른다 - AI가 아니라 개수가 정한다(README §3, CORNER_LAYOUT §3-1·§3-4)."""
    # H3 ③ garden 변형 셋(틀 README §3) - 지금 판 틀에는 이 이름 묶음이 없다
    if names == GARDEN_OPENER_SHAPES:   # 데이트 오프너 꼴 - 펼침(spread-1 · spread-2) / 1면(single)
        return str(as_dict(page.computed).get('daShape') or 'single')
    if names in (frozenset({'hero-photo', 'hero-none', 'recalled'}), frozenset({'hero-scatter', 'hero-photo', 'hero-none', 'recalled'})):
        # garden da-article - 재소환 + 사진 있음 = recalled · 사진 0 = hero-none · H3b 제목이 지역 이름으로 시작 = hero-scatter
        i = as_dict(page.bind).get('i')
        arts = as_list(as_dict(as_dict(page.corner).get('payload')).get('articles'))
        art = as_dict(arts[i]) if isinstance(i, int) and 0 <= i < len(arts) else {}
        if not has_photo(art):
            return 'hero-none'
        if art.get('recalled') is True:
            return 'recalled'
        return 'hero-scatter' if as_dict(page.computed).get('daArticleForm') == 'hero-scatter' and 'hero-scatter' in names else 'hero-photo'
    # H3b ④ garden 꼴 - 렌더러가 높이표로 고른 값(compose가 computed에 적음)
    if names == frozenset({'lead', 'rows'}):        # 타임라인 - 기사 첫 정류장 lead · 이어지는 정류장 rows
        return str(as_dict(page.computed).get('daForm') or 'rows')
    if names == frozenset({'one', 'compact'}):      # 다정한 말들 - one → compact(R185-4)
        return str(as_dict(page.computed).get('swForm') or 'one')
    if names == frozenset({'std', 'dense'}):        # 발행 노트 - std(시안)로 시작 · 넘치면 렌더러가 dense로 바꾼다(`garden_page.settle_note`)
        return 'std'
    if names == frozenset({'num2', 'num3'}):        # 이달의 우리 · 두 사람의 결 - 숫자 세 자리 이상이면 num3
        return gc.num_variant(_big_numbers(page))
    if page.stem == 'league-board' and names == frozenset({'chat', 'chat-pending'}):   # garden 리그 1면 - chatApplied false면 chat-pending
        return 'chat' if as_dict(as_dict(page.corner).get('payload')).get('chatApplied') is True else 'chat-pending'
    if names == frozenset({'photos-0', 'photos-1', 'photos-2', 'photos-3'}):
        return f"photos-{min(len(as_list(as_dict(scope).get('photos'))), PHOTOS_PER_STOP)}"
    if names == frozenset({'grid-2', 'grid-3', 'grid-4'}):
        return tm_grid_variant(len(as_list(as_dict(as_dict(page.corner).get('payload')).get('articles'))))
    if names == frozenset({'hero-photo', 'hero-none'}):   # v1.2.3 da-article (D1) - 그 기사(`bind.i`)에 사진이 하나라도 있으면 hero-photo
        i = as_dict(page.bind).get('i')
        arts = as_list(as_dict(as_dict(page.corner).get('payload')).get('articles'))
        return 'hero-photo' if isinstance(i, int) and 0 <= i < len(arts) and has_photo(as_dict(arts[i])) else 'hero-none'
    # 2.0-D(README v2.0.0 §3) - 목차 · 발행 노트 · 새 지면 변형
    if names == frozenset({'short', 'long'}):   # 목차 - @toc 8개 이하 short(v1.2.4 모양) · 9개 이상 long
        return 'long' if len(as_list(as_dict(page.computed).get('toc'))) > CONTENTS_SHORT_MAX else 'short'
    if names == frozenset({'rows', 'grid'}):    # 발행 노트 - 재료 5줄 이하 rows · 6줄 이상 grid
        return 'grid' if len(as_list(as_dict(as_dict(page.computed).get('note')).get('materials'))) > NOTE_ROWS_MAX else 'rows'
    if names == frozenset({'delta', 'first'}):  # 두 사람의 결 - 지난 호 값이 없으면 first
        s = as_dict(as_dict(as_dict(page.corner).get('payload')).get('score'))
        return 'first' if s.get('previousTotal') is None else 'delta'
    if names == frozenset({'chat', 'chat-pending'}):   # 두 사람의 결 - chatApplied false면 chat-pending
        s = as_dict(as_dict(as_dict(page.corner).get('payload')).get('score'))
        return 'chat' if s.get('chatApplied') is True else 'chat-pending'
    if page.stem == 'colophon' and names == frozenset({'one', 'two'}):   # v2.1.0 판권 - 정오 면이 뒤에 붙으면 two(R170-5)
        return 'two' if as_dict(as_dict(page.computed).get('colophon')).get('pages') == 2 else 'one'
    if page.stem == 'colophon-errata' and names == frozenset({'list', 'none'}):   # v2.1.0 정오 - errata 1개 이상 list · 판권 여백이면 none
        return 'list' if as_list(as_dict(as_dict(page.corner).get('payload')).get('errata')) else 'none'
    if names == frozenset({'two', 'one'}):     # 각자의 하루(2.0-B) - 기록이 있는 사람이 둘이면 two · 한쪽만이면 one(빈 열을 그리지 않음)
        return 'two' if len(as_list(as_dict(as_dict(page.corner).get('payload')).get('columns'))) >= 2 else 'one'
    if names == frozenset({'land', 'port'}):    # 사진 한 장 - 사진 가로 ≥ 세로면 land
        ph = as_dict(as_dict(as_dict(page.corner).get('payload')).get('photo'))
        w, h = ph.get('width'), ph.get('height')
        return 'land' if isinstance(w, (int, float)) and isinstance(h, (int, float)) and w >= h else 'port'
    if names == frozenset({'with-image', 'type-only'}):   # 2.0-C 협찬 - 운영자가 넣은 이미지가 있으면 with-image
        return 'with-image' if as_dict(as_dict(as_dict(page.corner).get('payload')).get('image')).get('path') else 'type-only'
    if names == frozenset({'with-photo', 'type-only'}):
        # 오프너 사진은 지면마다 원천이 다르다 - 데이트 아카이브는 대표 기사 전체 stop의 첫 사진, 다정한 말들은 쓰지 않은 첫 사진(README §3)
        group = 'da' if page.stem == 'da-opener' else 'sw'
        return 'with-photo' if not is_blank(as_dict(as_dict(page.computed).get(group)).get('openerPhoto')) else 'type-only'
    return None
