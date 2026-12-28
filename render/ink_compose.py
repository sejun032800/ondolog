"""ink(v4.2.7) 호 짜기 - 40쪽 순서 · 변형 · 넘침 · 렌더러 계산 값 (위임 m20-i1 가-2 ③ ~ ⑨ · ⑬ ~ ⑳). 순수 계산 - 파일 · 네트워크 0.

지금 판 · garden은 이 모듈을 부르지 않는다(`compose.compose_issue`가 ink 호만 여기로 보낸다). 2.0-NF의 저장 칸(게스트 진술 꼴 · 25쪽 대화 칸 · 셋로그 장소 ·
이름표 · 협찬 여러 자리)을 잇고, 아직 저장되지 않는 값(어깨너머 요일 · 시간대 비율 · 성격 검사를 한 달 · 매치 리포트의 횟수 칸)은 **비워 둔다**.
  칸이 비어 지면이 서지 않는 코너(옛 꼴의 특별 게스트 · 어깨너머)는 코너째 빼고 발행 노트 한 줄 + `report['inkMissing']`에 이유를 적는다.

지면을 재야 아는 것(다정한 말들 높이 · 우리 사이 long · 정류장 넘침 · 게스트 grid · 리그 compact)은 `ink_page.settle`이 재서
`measured.active`의 `ink:` 열쇠로 돌려주고, 이 모듈이 그 값으로 다시 짠다. 그래서 발행 노트의 수는 늘 마지막 짜임에서 나온다(⑫).
"""

from __future__ import annotations

import collections
import datetime as _dt
import hashlib
import re
import sys
from html import escape
from pathlib import Path
from typing import Any, Optional

sys.dont_write_bytecode = True

import garden_fields as gf  # noqa: E402
import ink_calendar as ical  # noqa: E402
import ink_charts as charts  # noqa: E402
import ink_placement as placing  # noqa: E402
import league20  # noqa: E402
import measured  # noqa: E402
import outside20  # noqa: E402
import participation20  # noqa: E402
import page_plan  # noqa: E402
from facts import (UNNAMED_PLACE, as_dict, as_list, is_blank, memo_notes, place_label, valid_photos, ymd_dot)  # noqa: E402

INK_THEME = 'ink'
WEEKDAYS = '월화수목금토일'
MONTHS_ABBR = ('JAN.', 'FEB.', 'MAR.', 'APR.', 'MAY', 'JUN.', 'JUL.', 'AUG.', 'SEP.', 'OCT.', 'NOV.', 'DEC.')
SEASONS = ('WINTER', 'WINTER', 'SPRING', 'SPRING', 'SPRING', 'SUMMER', 'SUMMER', 'SUMMER', 'AUTUMN', 'AUTUMN', 'AUTUMN', 'WINTER')
COUNT_KO = ('', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열')
WEEK_KO = ('', '첫째 주', '둘째 주', '셋째 주', '넷째 주', '다섯째 주', '여섯째 주')
CIRCLED = '①②③④⑤⑥⑦⑧⑨'

SW_MANY_MAX = 13                # README §6-2 다정한 말 many 상한
SW_FEW_MAX = 2                  # README §1 few 1 ~ 2개
STOPS_WITH_PHOTO = 2            # README §6-2 정류장 - 사진 있음 2곳
STOPS_NO_PHOTO = 4              # README §6-2 정류장 - 사진 0 4곳
LATE_HOUR = 16                  # 밤 면의 후보가 되는 시각(견본 12월호 - 4:30 낮 그림 공방이 밤 면에 든다)
SETLOG_A_MAX, SETLOG_B_MAX = 6, 3     # ⑲
IV_MAX_PAGES = 2
IV_NORMAL_Q, IV_LONG_Q = 4, 2
LEAGUE_CHANGES_MAX = 2          # README §6-2 연애리그 해설 2
LEAGUE_COMPACT_CHARS = 150      # README §6-4 - 해설 2개 합 150자를 넘으면 compact
GUEST_QUESTIONS_MAX = 3
GUEST_TEXTS_MAX = 4             # R199-6 한 문장에 글 넷 - 넘치면 늦게 답한 글부터 통째로 뺀다
GUEST_CHEERS_MAX = 2            # 응원은 면마다 둘
GUEST_TAG_NAMES_MAX = 4         # ⑳ 한 칸 5명 이상이면 이름 넷 + "외 N명"
SPONSOR_FIRST, SPONSOR_MORE = 5, 5
SPONSOR_KINDS = ' 반지를 맞추고, 하룻밤 묵고, 사진을 남기고, 편지를 부치는 곳까지.'   # 틀 34쪽 견본의 둘째 문장
SPONSOR_ONE_PAGE = 4            # ⑤ 4곳 이하는 1쪽
SECOND_DATE_UNDER = 28          # ⑯ 본지가 28쪽보다 얇을 때만 둘째 데이트
MEMO_SLOTS = 2                  # R205-3 정류장에 싣는 메모 - 먼저 남긴 것부터 둘까지. 셋째부터는 늘 노트가 센다
MEMO_PAIR_MAX = {'da-opener': (390, 390), 'da-stops': (450, 480), 'da-night': (320, 1200), 'da-close': (290, 290)}   # README §6-4 두 메모를 더한 글자 수(띄어쓰기 포함) - (사진이 있는 면, 없는 면)
ERRATA_LONG_ROWS, ERRATA_LONG_CHARS, ERRATA_CHARS_MAX = 6, 300, 1850   # README §6-4 - 6건 이상이거나 300자를 넘으면 `long`, 1,850자를 넘으면 멈춘다
NEXT_ROWS_MAX = 5               # 틀 `next-max` - 다음 달 면의 날짜 줄은 다섯까지
VENN_NEAR = 10                  # 틀 고정 문구 "두 값의 차이가 10 이하면 닮은 점"

RUN_DA = 'DATE ARCHIVE — 함께한 하루 · ARTICLE {n:02d}'
RUN_TM = 'THIS MONTH, US — 이달의 우리 · STORY {s}'
RUN_GUEST = 'SPECIAL GUEST — 특별 게스트 · {label} · QUESTION {k:02d} / {n:02d}'
AI_NOTICE = '수집 기간 {period}. 두 사람이 남긴 대화, 사진, 기록으로 만들었습니다. 모은 양과 실제로 실은 양을 나란히 적었습니다.'
IV_INTRO = '온도록의 질문의 답과, 상대방의 답을 예측해서 비교해보는 시간입니다.'
IV_TYPES = {'q1': '취향형 · 고정 질문', 'q2': '관찰형 · 고정 질문', 'q3': '관계형 · 고정 질문', 'q4': 'AI 맞춤 질문'}   # MASTER §17 회차 구성 표
GUEST_INTRO = '사귄 지 {label}. 두 사람을 아는 {n} 분에게 같은 문장을 보내고, 얼마나 그렇다고 생각하는지 선 위에 직접 표시해 달라고 했습니다.'
GUEST_HOW_MANY = '주변인들에게 ‘우리’에 대해 궁금한 점을 선택해 주셨고, 많은 분들이 답변을 남겼습니다.'
GUEST_HOW_FEW = '주변인들에게 ‘우리’에 대해 궁금한 점을 선택해 주셨고, 지인이 답변을 남겼습니다.'   # ⑳ R199-10
DNA_PREV_FIRST = '지난 호와의 차이 — 첫 호라 견줄 지난 호가 없습니다'   # ⑨ R189-7
NEXT_NO_GUEST = '특별 게스트 링크는 열리지 않습니다\n(기념일이 없는 달)'   # 틀 38쪽의 글자 - 링크는 기념일이 있는 달에만 열린다
DNA_BALANCE = '주고받기 점수는 두 사람이 번갈아 주고받은 비율로 셉니다.'   # R217-2 - 뒤에 "이달은 N%였습니다."(저장된 칸이 있는 호만)
GUEST_ALL, GUEST_SOME = '보내 주신 글은 모두 원문 그대로 실었습니다.', '실은 글은 모두 원문 그대로입니다.'   # R199-10 · R216-5
HEARTS_LEAD = '스턴버그의 세 가지 마음에 두 사람의 값을 나란히 놓았습니다.'
TYPESET = '서체 · Pretendard · KoPub바탕체 · 배민 도현체 · Anton\nSaira Semi Condensed · Cormorant Garamond'
EMOJI_MIN = 5   # 29쪽 06 - 이모지가 든 메시지가 두 사람을 합쳐 이보다 적으면 항목을 뺀다(R224-3)
ROUGH_SIMILAR = 10   # 엔진 `ROUGH_GUESS_V0.similarPercentPoints`와 같은 값(시험이 대조)
OVER_OFTEN, OVER_RARER = ' 열 번 중 여덟 번은 사진이 남았습니다.', ' 사진보다는 드물게 남았습니다.'   # 틀 33쪽의 고정 글자 가운데 그달 비율에 달린 문장
RALLY_TEXT = '1분 안에 이어진 왕복이 가장 길었던 때'
MATCH_MONTH = {'possession': 'possession', 'shots_on_target': 'shots', 'give_take_balance': 'received', 'late_night': 'lateNight', 'assists': 'assists'}   # 틀의 줄 → `matchMonth`의 칸
MISSING = {
    'special_guest': '옛 꼴의 초대다 - 질문 문장(진술) · O—X 칸 값이 없다',
    'over_shoulder': '요일 · 시간대 비율이 아직 저장되지 않는다',
}


def label_key(path: str) -> str:
    """재서 뺀 짧은 말의 열쇠 - 화면에 찍히므로 사진의 경로를 그대로 쓰지 않는다."""
    return 'ink:noLabel:' + hashlib.sha1(path.encode('utf-8')).hexdigest()[:12]


class InkComposeError(ValueError):
    """ink 호를 짤 수 없다 - `compose_issue`가 `ComposeError`로 바꿔 멈춘다."""


# ---------------------------------------------------------------------------
# 작은 계산 (IMPLEMENT_APP §5)
# ---------------------------------------------------------------------------

def day_of(value: Any) -> Optional[_dt.date]:
    try:
        return _dt.date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def weekday_ko(d: _dt.date) -> str:
    return WEEKDAYS[d.weekday()]


def md(d: _dt.date) -> str:
    return f'{d.month}월 {d.day}일'


def md_week(d: _dt.date) -> str:
    return f'{md(d)} {weekday_ko(d)}요일'


def count_ko(n: int) -> str:
    return COUNT_KO[n] if 1 <= n <= 10 else str(n)


def has_final(word: str) -> bool:
    """받침이 있는가(이/가 · 을/를). 한글이 아니면 숫자 읽기 · 없음으로."""
    if not word:
        return False
    c = word[-1]
    if '가' <= c <= '힣':
        return (ord(c) - 0xAC00) % 28 != 0
    return c in '013678'


def two_lines(name: str) -> str:
    """긴 이름을 두 줄로 - 붙임표 · 빈칸 뒤, 없으면 가운데. 3자까지는 그대로."""
    if len(name) <= 3:
        return name
    k = next((i + 1 for i, c in enumerate(name[:-1]) if c in '- '), (len(name) + 1) // 2)
    return f'{name[:k].rstrip()}\n{name[k:]}'


def cover_title(headline: str) -> str:
    """표지 제목 - 끝의 "."은 저장 값이 아니라 표지의 꼴이다(이달의 우리 첫 면에는 없다). 이미 부호로 끝나면 붙이지 않는다."""
    return f'{headline}.' if headline and headline[-1].isalnum() else headline


def month_mondays(y: int, m: int) -> tuple:
    """(그 달의 첫 월요일, 월요일 수) - 우리 사이 질문은 월요일마다 온다(R205-7)."""
    first = _dt.date(y, m, 1)
    monday = first + _dt.timedelta(days=-first.weekday() % 7)
    return monday, (ical.month_end(y, m) - monday).days // 7 + 1


def pads_with_love(total: int, has_love: bool, has_month: bool) -> bool:
    """R205-2 - 4의 배수에서 딱 한 쪽 모자라고, `break-love`를 아직 쓰지 않았고, 이달의 우리가 있는 권만 한 쪽 넣는다(넣으면 늘 4의 배수다)."""
    return total % page_plan.PAGE_MULTIPLE == page_plan.PAGE_MULTIPLE - 1 and not has_love and has_month


def pads_with_days(total: int, has_love: bool, has_days: bool, digits: int) -> bool:
    """R210-4 - 한 쪽 모자란 권이 `break-love`를 이미 썼으면 `break-days`로 채운다. 이미 썼거나 날수가 1 ~ 4자리가 아니면(사귄 날 없음 · 다섯 자리) 모자란 채 둔다."""
    return total % page_plan.PAGE_MULTIPLE == page_plan.PAGE_MULTIPLE - 1 and has_love and not has_days and 1 <= digits <= 4


def minute_text(minutes: Any) -> str:
    """답장 간격(분) - '3분' · 1분보다 짧으면 '1분 미만'. 값이 없으면 빈 글자(문장에서 그 사람을 뺀다)."""
    if isinstance(minutes, bool) or not isinstance(minutes, (int, float)):
        return ''
    return '1분 미만' if minutes < 1 else f'{int(minutes + 0.5)}분'


def session_gap_hours() -> int:
    """대화 묶음을 가르는 시간 - 29쪽의 설명이 계산의 상수(`CHAT_METRICS_V0.sessionGapMs`)를 그대로 읽는다(글자로 한 번 더 적지 않는다)."""
    src = (Path(__file__).resolve().parents[1] / 'src' / 'engine' / 'chatMetrics.ts').read_text(encoding='utf-8')
    m = re.search(r'^\s*sessionGapMs:\s*(\d+) \* 60 \* 60 \* 1000,', src, re.M)
    if not m:
        raise InkComposeError('대화 묶음의 시간(chatMetrics.ts sessionGapMs)을 읽을 수 없다')
    return int(m.group(1))


def pair_bar_widths(a: Any, b: Any) -> tuple:
    """31쪽 막대 폭(%) - 틀 견본의 규칙: 두 사람 몫 × 160(47 : 53 → 75 · 85). 큰 쪽이 칸을 넘으면 큰 쪽을 100으로 두고 비례를 지킨다. 값이 없으면 0."""
    try:
        x, y = float(a), float(b)
    except (TypeError, ValueError):
        return 0, 0
    if min(x, y) < 0 or x + y <= 0:
        return 0, 0
    scale = min(160 / (x + y), 100 / max(x, y))
    return round(x * scale), round(y * scale)


def logo_svg(path: Any) -> Optional[str]:
    """협찬 로고 칸(viewBox 0 0 100 60)의 안쪽 - 운영자가 올린 그림 그대로 · 비율 유지. 없으면 None(칸째 빠지고 업체 이름만)."""
    return f'<image height="60" href="{escape(path, quote=True)}" preserveAspectRatio="xMidYMid meet" width="100" x="0" y="0"></image>' if isinstance(path, str) and path else None


def ordinal_en(n: int) -> str:
    suffix = 'TH' if 10 <= n % 100 <= 20 else {1: 'ST', 2: 'ND', 3: 'RD'}.get(n % 10, 'TH')
    return f'{n}{suffix}'


def issue_ordinal(issue: dict, rows: list) -> int:
    """⑦ 호 번호(R187-2) - 그 커플이 발행한 호 가운데 이 호의 차례. 같은 종류 · 같은 기간을 다시 만든 호는 한 번만 센다.
    발행 전이면 "지금 발행하면 몇 번째인지"(발행한 다른 호의 수 + 1). 발행일은 쓰지 않는다."""
    key = lambda r: (str(r.get('issue_type')), str(r.get('period_start')), str(r.get('period_end')))  # noqa: E731
    mine = key(issue)
    done = {key(r) for r in rows if r.get('published_at')} - {mine}
    if issue.get('published_at'):   # 이미 발행한 호를 다시 그릴 때 - 그 뒤에 나온 호가 번호를 밀지 않게
        done = {k for k in done if (k[2], k[1]) < (mine[2], mine[1])}
    return len(done) + 1


def clock_word(hhmm: Any) -> str:
    """정류장 시각 - '14:20' -> '2:20 낮'(⑧). 낱말은 `garden_fields.time_of_day_word` 하나(R185-5)."""
    m = re.match(r'^(\d{1,2}):(\d{2})', str(hhmm or ''))
    if not m or int(m.group(1)) > 23:
        return ''
    h = int(m.group(1))
    return f'{h % 12 or 12}:{m.group(2)} {gf.time_of_day_word(h)}'


def hour_of(stop: dict) -> Optional[int]:
    m = re.match(r'^(\d{1,2}):', str(stop.get('time') or ''))
    return int(m.group(1)) if m and int(m.group(1)) < 24 else None


def _minute_of(hhmm: Any) -> int:
    h, m = str(hhmm or '0:0').split(':')[:2]
    return int(h) * 60 + int(m)


def split_paragraphs(body: Any) -> tuple:
    """⑭ 본문 문단을 글자 수 절반에 가장 가까운 문단 경계에서 두 단으로. 문단이 하나면 A에 두고 B는 비운다."""
    paras = [p.strip() for p in re.split(r'\n+', str(body or '')) if p.strip()]
    if len(paras) < 2:
        return [{'text': p} for p in paras], []
    total = sum(len(p) for p in paras)
    best = min(range(1, len(paras)), key=lambda k: (abs(sum(len(p) for p in paras[:k]) - total / 2), k))
    return [{'text': p} for p in paras[:best]], [{'text': p} for p in paras[best:]]


def line_tags(answers: list, limits: Optional[dict] = None) -> list:
    """⑬ ⑳ O—X 이름표 - 칸(`position` 0 ~ 6) 순, 같은 칸은 이름표 하나(이름 · 관계를 같은 순서로 ` · `). 5명 이상이면 이름 넷 + "외 N명" · 관계 비움.
    `limits`(칸 → 이름 수) - 재 보니 이름표가 다른 글자에 닿은 칸만: 관계를 비우고 이름을 그 수까지(나머지는 "외 N명"), 0이면 이름 없이 "N명". 사람은 빠지지 않는다."""
    cells: dict = {}
    for a in answers:
        c = a.get('position')
        if isinstance(c, int) and not isinstance(c, bool) and 0 <= c <= 6:
            cells.setdefault(c, []).append(a)
    out = []
    for c in sorted(cells):
        people = cells[c]
        cap = (limits or {}).get(c)
        if cap is not None:
            rest = len(people) - cap
            names = f'{len(people)}명' if cap == 0 else ' · '.join(p['nickname'] for p in people[:cap]) + (f' 외 {rest}명' if rest > 0 else '')
            relation = ''
        elif len(people) > GUEST_TAG_NAMES_MAX:
            names = ' · '.join(p['nickname'] for p in people[:GUEST_TAG_NAMES_MAX]) + f' 외 {len(people) - GUEST_TAG_NAMES_MAX}명'
            relation = ''
        else:
            names = ' · '.join(p['nickname'] for p in people)
            relation = ' · '.join(p['relation'] for p in people if p.get('relation'))
        out.append({'positionPct': round(c / 6 * 100, 4), 'nickname': names, 'relation': relation, 'cell': c, 'count': len(people)})
    return out


def _size(p: dict) -> Optional[tuple]:
    w, h = p.get('width'), p.get('height')
    return (int(w), int(h)) if isinstance(w, (int, float)) and isinstance(h, (int, float)) and w > 0 and h > 0 else None


def _views(corner: Optional[dict], payload: dict, **top: Any) -> dict:
    return {**as_dict(corner), 'payload': payload, **top}


# ---------------------------------------------------------------------------
# 호 하나
# ---------------------------------------------------------------------------

class InkIssue:
    def __init__(self, b: Any, PageSpec: Any, book: Any = None, placed: Optional[dict] = None, last: bool = True) -> None:
        self.b, self.PageSpec = b, PageSpec
        # 사진 배치 {자리: Pick | None(비움)}. 아직 정하지 않은 자리는 첫 후보가 있다고 보고 쪽을 센다. `last`면 정하지 않은 자리도 비운다
        self.book, self.placed, self.last_round = book or placing.Book(), placed or {}, last
        self.wants: list = []
        self.originals: list = []
        self.names = [n for n in b.names if n] + ['', '']
        self.names = self.names[:2]
        self.y, self.m = b.end_year, b.end_month
        self.last = day_of(b.issue['period_end'])
        self.first = day_of(b.issue['period_start'])
        self.start = day_of(b.couple.get('relationship_start_date'))
        n = b.issue.get('ordinal')
        if not isinstance(n, int) or isinstance(n, bool) or n < 1:
            raise InkComposeError('ink 호 번호(발행한 호의 수)를 받지 못했다')
        self.ordinal = n
        self.missing: list = []        # [(코너, 이유)] - 필드가 없어 서지 못한 코너
        self.not_used: dict = {}       # 코너 -> 발행 노트 한 줄(코너당 한 줄)
        self.toc: list = []
        self.variants: dict = {}       # 보고용 - 지면마다 고른 변형
        self.rows = {t: c for t, c in b.corner_rows.items()}
        self.r = {t: c['content'] for t, c in self.rows.items() if c.get('status') == 'ready' and isinstance(c.get('content'), dict)}
        ap = dict(as_dict(as_dict(self.r.get('appendix')).get('payload')))
        for t in ('photo_break', 'next_month', 'colophon', 'publication_note'):
            ap.update(as_dict(as_dict(self.r.get(t)).get('payload')))
        self.appendix = ap
        self.nm = as_dict(ap.get('noteMaterials'))
        self.labels = {str(x.get('name')): x for x in (as_dict(v) for v in as_list(as_dict(ap.get('colophon')).get('people')))}   # 호를 만들 때의 이름표(편 이름 · 로마자 이름 · 성별)
        self.sponsor_media: list = []
        self._photos()

    # -- 공통 ---------------------------------------------------------------

    def ink_text(self, t: str) -> bool:
        """ink에 맞춰 쓴 글인가(`edition`) - 아니면 옛 호의 글이라 지금까지의 꼴 그대로 놓는다."""
        return as_dict(self.r.get(t)).get('edition') == INK_THEME

    def payload(self, t: str) -> dict:
        return as_dict(as_dict(self.r.get(t)).get('payload'))

    def page(self, stem: str, corner: Any = None, variant: Any = (), corner_type: Any = None, bind: Any = None, widths: Any = None, **computed: Any) -> Any:
        if variant:
            self.variants.setdefault(stem, []).append('/'.join(variant))
        return self.PageSpec(stem, corner, {**computed, '_variants': tuple(variant)}, dict(bind or {}), corner_type, dict(widths or {}))

    def say(self, kind: str, source: str, text: Any, people: bool = False) -> None:
        self.b.say('people' if people else 'ondolog', kind, source, text)
        if people and not is_blank(text):
            self.originals.append(str(text))   # 그린 뒤 지면에 그대로 있는지 대조한다(`ink_page.missing_originals`)

    def side_label(self, who: str) -> str:
        """'남자친구편' - 편 이름이 없으면 이름('세준편')."""
        side = str(as_dict(self.labels.get(who)).get('sideLabel') or who)
        return side if not side or side.endswith('편') else f'{side}편'

    def roman(self, who: str) -> str:
        return str(as_dict(self.labels.get(who)).get('romanName') or '')

    def day_no(self, d: _dt.date) -> Optional[int]:
        """사귄 날을 1일로 센 날수. 사귄 날이 없거나 앞선 날이면 None."""
        return (d - self.start).days + 1 if self.start and d >= self.start else None

    # -- 사진 ---------------------------------------------------------------

    def _photos(self) -> None:
        """경로마다 (날짜 · 시각 · 장소) - 같은 사진은 어느 지면에서도 같은 설명(⑦)."""
        self.meta: dict = {}
        self.articles = [a for a in as_list(self.payload('date_archive').get('articles')) if isinstance(a, dict)]
        for a in self.articles:
            for s in as_list(a.get('stops')):
                for p in valid_photos(as_dict(s)):
                    place = place_label(as_dict(s))
                    self.meta.setdefault(p['path'], {'at': p.get('capturedAt'), 'place': '' if place == UNNAMED_PLACE else place, 'day': a.get('dateOn'), 'size': _size(p)})
        setlog = self.payload('offline_setlog')
        for col in as_list(setlog.get('columns')):
            for e in as_list(as_dict(col).get('entries')):
                p = as_dict(as_dict(e).get('photo'))
                if isinstance(p.get('path'), str):
                    m = re.match(r'^(\d{1,2}):(\d{2})', str(as_dict(e).get('time') or ''))
                    at = f"{str(setlog.get('day'))[:10]}T{int(m.group(1)):02d}:{m.group(2)}:00+09:00" if m and setlog.get('day') else None
                    self.meta.setdefault(p['path'], {'at': p.get('capturedAt') or at, 'place': as_dict(e).get('placeName') or '', 'day': setlog.get('day'), 'size': _size(p)})
        for p in as_list(self.appendix.get('postcards')):
            if isinstance(p, dict) and isinstance(p.get('path'), str):
                self.meta.setdefault(p['path'], {'at': p.get('capturedAt'), 'place': '', 'day': p.get('capturedAt'), 'size': _size(p)})
        for a in as_list(self.payload('this_month').get('articles')):   # 근거의 시각은 날짜까지만 쓴다
            for e in as_list(as_dict(a).get('evidence')):
                e = as_dict(e)
                if e.get('type') == 'photo' and isinstance(e.get('photoPath'), str):
                    m = self.meta.setdefault(e['photoPath'], {'at': None, 'place': '', 'day': str(e.get('at') or '')[:10]})
                    if self.ink_text('this_month'):   # ink에 맞춘 글은 그곳 이름 · 찍은 사람 · 시각(모르면 날짜만)을 함께 저장한다
                        m.update(place=e.get('placeName') or m['place'], by=e.get('takenBy') or '', at=m['at'] or (e.get('at') if gf.kst_time(e.get('at')) else None), line=True)
        self.period_articles = [a for a in self.articles if not a.get('recalled') and str(self.first) <= str(a.get('dateOn')) <= str(self.last)]
        # 온도록이 고르는 자리의 후보 - 그달의 데이트와 각자의 하루 사진(I2 라 1절)
        own = [p['path'] for a in self.period_articles for s in as_list(a.get('stops')) for p in valid_photos(as_dict(s))]
        self.date_pool = [p for p in dict.fromkeys(own) if self.in_month(p)]
        diary = [as_dict(as_dict(e).get('photo')).get('path') for c in as_list(self.payload('offline_setlog').get('columns')) for e in as_list(as_dict(c).get('entries'))]
        self.month_pool = list(dict.fromkeys([*self.date_pool, *(p for p in diary if isinstance(p, str) and self.in_month(p))]))
        self.card_pool = self.month_pool
        if self.book.load is None:   # 사진을 받지 않고 지면만 짜는 길 - 엽서는 저장된 두 장(위임 0절 10)이고, 다른 자리가 가져가지 않는다
            self.card_pool = [x['path'] for x in as_list(self.appendix.get('postcards')) if isinstance(x, dict) and isinstance(x.get('path'), str)][:2]
            self.month_pool = [p for p in self.month_pool if p not in self.card_pool]

    def in_month(self, path: str) -> bool:
        d = self.photo_day(path)
        return d is not None and self.first <= d <= self.last

    def photo_day(self, path: str) -> Optional[_dt.date]:
        m = self.meta.get(path) or {}
        k = gf.kst_time(m.get('at'))
        return k.date() if k else day_of(m.get('day'))

    def photo_minute(self, path: str) -> Optional[int]:
        k = gf.kst_time((self.meta.get(path) or {}).get('at'))
        return k.hour * 60 + k.minute if k else None

    def photo_label(self, path: str) -> str:
        """사진에서 확인된 짧은 말(I2 다). 한 지면에서라도 칸을 넘었으면 모든 지면에서 뺀다."""
        return '' if measured.get(label_key(path)) else self.book.label(path)

    def cap_label(self, path: str) -> dict:
        """짧은 말이 찍히는 달력 · 어림짐작 - 칸을 넘는지 재라는 표시."""
        return {'_capLabel': label_key(path)} if path and self.photo_label(path) else {}

    def caption(self, path: str, one_line: bool = False) -> str:
        """사진 설명 한 벌 - '{장소}\\n12.09 6:57 저녁'. 모르는 조각은 뺀다(촬영자는 저장되지 않아 적지 않는다)."""
        m = self.meta.get(path) or {}
        k = gf.kst_time(m.get('at'))
        if m.get('line'):   # ink에 맞춘 글(I2 나 9절) - "강가 계단 — 12.09 오후 6:57 · 다영 촬영". 모르는 칸은 가운뎃점까지 뺀다
            d = self.photo_day(path)
            day = ' '.join(x for x in (f'{d:%m.%d}' if d else '', f"{'오전' if k.hour < 12 else '오후'} {k.hour % 12 or 12}:{k.minute:02d}" if k else '') if x)
            label, head = self.photo_label(path), self.place_line(path)
            return ('\n' if label and not one_line else ' — ').join(x for x in (head, ' · '.join(x for x in (day, f"{m['by']} 촬영" if m.get('by') else '') if x)) if x)
        when = f'{k:%m.%d} {clock_word(f"{k.hour}:{k.minute:02d}")}' if k else (f'{self.photo_day(path):%m.%d}' if self.photo_day(path) else '')
        return '\n'.join(x for x in (m.get('place') or '', when) if x)

    def place_line(self, path: str) -> str:
        """'그곳 이름, 짧은 말' - 이달의 우리 · 달력 · 어림짐작이 같이 쓴다. 짧은 말에 그곳 이름이 이미 있으면 한 번만, 없는 것은 뺀다."""
        place, label = (self.meta.get(path) or {}).get('place') or '', self.photo_label(path)
        return label if place and place in label else ', '.join(x for x in (place, label) if x)

    def date_text(self, path: str) -> str:
        d = self.photo_day(path)
        return f'{d:%Y.%m.%d} {weekday_ko(d)}요일' if d else ''

    def use(self, path: Optional[str]) -> str:
        if not path:
            return ''
        self.b.show(path)
        return path

    def slot(self, sid: str, tiers: list, group: int = placing.ONDOLOG, **more: Any) -> tuple:
        """자리 하나를 바라고, 배치가 정한 (열쇠, 사진)을 받는다. 같은 자리가 또 나오면 `da-hero:2`처럼 센다. 고르는 일은 `ink_placement` 한 곳."""
        n = 1 + sum(1 for w in self.wants if w.id == sid)
        key = sid if n == 1 else f'{sid}:{n}'
        tiers = [list(dict.fromkeys(p for p in t if p)) for t in tiers]
        self.wants.append(placing.Want(key, sid, group, tiers, **more))
        return key, self.at(key, [p for t in tiers for p in t])

    def at(self, key: str, paths: list) -> str:
        if key not in self.placed and not self.last_round:
            return self.use(next(iter(paths), None))
        pick = self.placed.get(key)
        return self.use(pick.path) if pick and pick.path in paths else ''

    def stops_slot(self, photos: list) -> tuple:
        """`da-stops` 한 면 - 정류장마다의 사진. 한 면에 놓을 칸이 둘뿐이라 사진이 있는 앞의 두 곳까지. -> (열쇠들, 놓인 사진들, 칸 높이)"""
        have = [t for t in photos if t][:2]
        if not have:
            return [], [], None
        n = 1 + sum(1 for w in self.wants if w.id == 'da-stop-1')
        keys = [sid if n == 1 else f'{sid}:{n}' for sid in ('da-stop-1', 'da-stop-2')][:len(have)]
        self.wants.append(placing.Want(keys[0], 'da-stop-1', placing.COUPLE, have, lead=self.leading, second=keys[1] if len(keys) > 1 else None))
        got = [self.at(k, t if k not in self.placed else [p for x in have for p in x]) for k, t in zip(keys, have)]
        boxes = [self.placed[k].box[1] if p and self.placed.get(k) else None for k, p in zip(keys, got)]
        return keys, got, None if all(got) and len(got) == 2 else boxes

    # -- 함께한 하루 ---------------------------------------------------------

    def pick_dates(self) -> None:
        """⑯ 대표 한 편(`featured`) + 둘째 후보(재료가 가장 많은 다른 데이트 · 같으면 앞 날짜)."""
        from compose import article_material
        featured = [a for a in self.articles if a.get('featured') is True]
        if self.articles and not featured:
            raise InkComposeError('대표 데이트(featured)가 없다')
        self.lead = featured[0] if featured else None
        rest = [a for a in self.period_articles if a is not self.lead]
        self.second = min(rest, key=lambda a: (-article_material(a), str(a.get('dateOn')))) if rest else None
        self.printed_dates: list = []
        self.memos_used = self.memos_left = self.memo_pairs = 0

    def stop_view(self, n: int, s: dict, counted: bool = True, limit: int = 0, key: str = '') -> dict:
        """정류장 하나. 먼저 남긴 메모부터 둘까지 싣고(이어 붙이지 않는다 · R205-3) 나머지는 발행 노트가 센다. 그림만 있는 기록은 글 메모가 아니다.
        둘째는 **첫 메모만으로 면을 다 나눈 뒤**(`ink:memo2`) 두 메모의 합이 `limit` 안이고, 재 보니 넘쳐서 뺀 것(`ink:memo2:{key}` = 0)이 아닐 때만 놓는다. 첫 메모는 빼지 않는다.
        `counted`가 거짓(다시 부른 옛 데이트)이면 이달의 메모 수에 넣지 않는다."""
        memos = memo_notes(s)   # 저장 차례 = 남긴 차례(`inputAssembly.ts` notesOf)
        fits = len(memos) >= MEMO_SLOTS and sum(len(str(m['text'])) for m in memos[:MEMO_SLOTS]) <= limit
        self.memo_pairs += fits
        both = fits and bool(measured.get('ink:memo2')) and measured.get(f'ink:memo2:{key}') is None
        shown = memos[:MEMO_SLOTS if both else 1]
        if counted:
            self.memos_used += len(shown)
            self.memos_left += len(memos) - len(shown)
        notes = [{'text': str(m['text']), 'authorName': f"— {m['authorName']}의 메모" if m.get('authorName') else ''} for m in shown]
        for x in notes:
            self.say('memo', 'date_archive.userNotes', x['text'], people=True)
        self.say('caption', 'date_archive.aiCaption', s.get('aiCaption'))
        return {'seq': f'{n:02d}', 'placeName': place_label(s), 'time': clock_word(s.get('time')), 'userNotes': notes, 'aiCaption': s.get('aiCaption') or '',
                '_pair': (f'ink:memo2:{key}', notes[1]['text']) if both else None}

    def day_end(self, a: dict, last: dict) -> str:
        """하루의 끝 = 마지막 정류장 시각과 그 정류장에서 그날 찍은 마지막 사진 시각 가운데 늦은 쪽. 모르면 빈 값(R204-2)."""
        times = [str(last.get('time'))] if hour_of(last) is not None else []
        for p in valid_photos(last):
            k = gf.kst_time(p.get('capturedAt'))
            if k and str(k.date()) == str(a.get('dateOn')):
                times.append(f'{k.hour:02d}:{k.minute:02d}')
        return max((t.zfill(5) for t in times), default='')

    def date_pages(self, a: dict, no: int, short: bool = False) -> list:
        """④쪽 묶음: 여는 면(첫 정류장) → 정류장(느는 면) → 밤 → 끝(마지막 정류장 + 세 물음). `short`면 여는 면과 끝만(줄이는 순서의 마지막 단계)."""
        stops = [s for s in as_list(a.get('stops')) if isinstance(s, dict)]
        i = self.articles.index(a)
        corner = self.r['date_archive']
        if as_list(a.get('titleLines')):   # 두 줄로 나눠 저장한 제목
            corner = _views(corner, {**self.payload('date_archive'), 'articles': [{**x, 'title': '\n'.join(as_list(x.get('titleLines')))} if x is a else x for x in as_list(self.payload('date_archive').get('articles'))]})
        view = lambda x, stem, photo: self.stop_view(x + 1, stops[x], a in self.period_articles, MEMO_PAIR_MAX[stem][0 if photo else 1], f'{no}:{x}')  # noqa: E731
        pairs = lambda *views: [v['_pair'] for vs in views for v in vs if v['_pair']]  # noqa: E731
        key = f'ink:stops:{no}'
        n = len(stops)
        run = {'runHead': RUN_DA.format(n=no)}
        idx = list(range(n))
        late = [k for k in idx if (hour_of(stops[k]) or 0) >= LATE_HOUR or (hour_of(stops[k]) is not None and hour_of(stops[k]) < 3)]
        dark = [k for k in idx if hour_of(stops[k]) is not None and gf.time_of_day_word(hour_of(stops[k])) in ('저녁', '밤')]
        last = [n - 1] if n >= 2 else []
        close = [n - 2] if n >= 3 else []
        mid = idx[1:-2] if n >= 3 else []
        night: list = []
        if dark:
            cand = [k for k in mid if k in late]
            if cand:
                night = [cand[-1]]
                mid.remove(cand[-1])
            elif close and close[0] in late:
                night, close = close, []
        if short:
            mid, night = [], []
        photo_of = {k: [p['path'] for p in valid_photos(stops[k])] for k in idx}
        self.leading = a is self.lead
        date = {'group': placing.COUPLE, 'lead': self.leading}
        used: list = []

        printed = [0][:n] + mid + night + close + last
        pages: list = []
        # 여는 면
        hero_key, hero = self.slot('da-hero', [photo_of[0]], **date) if n else ('', '')
        used.append(hero)
        opener_view = [view(0, 'da-opener', hero)] if n else []
        # 정류장
        body = []
        groups: list = []
        room = int(measured.get(key) or STOPS_WITH_PHOTO)
        k = 0
        while k < len(mid):
            size = min(room, STOPS_WITH_PHOTO)
            chunk = mid[k:k + size]
            if not any(photo_of.get(x) for x in mid[k:k + STOPS_NO_PHOTO]):
                chunk = mid[k:k + (STOPS_NO_PHOTO if measured.get(key) is None else size)]
            groups.append(chunk)
            k += len(chunk)
        for chunk in groups:
            keys, got, boxes = self.stops_slot([photo_of[x] for x in chunk])
            used += got
            photos = [{'path': p} for p in got if p]
            here = [view(x, 'da-stops', photos) for x in chunk]
            body.append(self.page('da-stops', corner, ('photos' if photos else 'photos-0',), 'date_archive', {'i': i, 'featured': i},
                                  da={**run, 'pageStops': here, 'pagePhotos': photos}, _group=key, _slots=keys, _stopBoxes=boxes, _memo2=pairs(here)))
        if night:
            night_key, night_photo = self.slot('da-night', [photo_of[night[0]]], **date)
            used.append(night_photo)
            here = [view(x, 'da-night', night_photo) for x in night]
            body.append(self.page('da-night', corner, (), 'date_archive', {'i': i, 'featured': i}, da={
                **run, 'eveningLine': f'해가 기운 뒤의 {count_ko(len([x for x in late if x in printed]))} 곳',
                'nightStops': here, 'nightPhoto': night_photo}, _slots=[night_key], _memo2=pairs(here)))
        # 끝 면 - 큰 칸은 끝 바로 앞 정류장, 작은 칸은 마지막 정류장. 정류장이 둘뿐이면 두 칸 모두 마지막 정류장의 사진
        close_photo = last_photo = ''
        close_keys: list = []
        if last:
            big_key, close_photo = self.slot('da-close-big', [photo_of[(close or last)[0]]], **date)
            small_key, last_photo = self.slot('da-close-small', [photo_of[last[0]]], after=big_key, **date)
            last_photo = '' if last_photo == close_photo else last_photo   # 정하기 전에는 두 칸의 첫 후보가 같을 수 있다
            used += [close_photo, last_photo]
            close_keys = [big_key, small_key]
        final = stops[-1] if n else {}
        # AI 표시 - 누가 쓴 물음인지 저장돼 있으면 그대로(고정 · 대체 물음에는 붙이지 않는다), 옛 호는 셋째 물음만 AI가 썼다
        by_ai = lambda q: q['source'] == 'ai' if q.get('source') else q.get('type') == 'suggestion'  # noqa: E731
        asked = [{**as_dict(q), 'aiMark': 'AI' if by_ai(as_dict(q)) else ''} for q in as_list(a.get('closingQuestions'))]
        views = as_list(as_dict(corner['payload']).get('articles'))
        close_corner = _views(corner, {**self.payload('date_archive'), 'articles': [{**x, 'closingQuestions': asked} if k == i else x for k, x in enumerate(views)]})
        above, below = ([view(x, 'da-close', close_photo or last_photo) for x in xs] for xs in (close, last))
        title = {} if len(asked) == 3 else {'swap': {'.lastq > [data-const]': [('세 물음', f'{count_ko(len(asked))} 물음')]}} if asked else {'drops': [('.lastq', 0)]}   # 틀의 제목은 "세 물음"으로 적혀 있다
        tail = self.page('da-close', close_corner, ('photos' if close_photo or last_photo else 'photos-0',), 'date_archive', {'i': i, 'featured': i}, da={
            **run, 'closeStops': above, 'lastStops': below,
            'closePhotos': [close_photo, last_photo],
            'lastPhotoCaption': ' · '.join(x for x in (f'{n:02d}', clock_word(final.get('time')), '이날의 마지막 사진') if x) if last_photo else ''}, _slots=close_keys, _memo2=pairs(above, below), **title)
        d = day_of(a.get('dateOn'))
        where = [place_label(stops[x]) for x in ([0, n - 1] if n >= 2 else [])]
        lead = f'두 사람은 {count_ko(len(printed))} 곳을 거쳤습니다.'
        if where and UNNAMED_PLACE not in where:
            lead = f'{where[0]}에서 시작해 {where[1]}까지, {lead}'
        opening = a.get('opening')
        if not is_blank(opening):
            lead = str(opening)
        start, end = next((str(s['time']) for s in stops if hour_of(s) is not None), ''), next((t for t in (self.day_end(a, s) for s in reversed(stops)) if t), '')
        sw, ew = clock_word(start).split(' '), clock_word(end).split(' ')
        if not is_blank(opening) or not self.ink_text('date_archive'):   # ink의 글에서 코드가 만든 여는 글은 AI 글로 세지 않는다
            self.say('dateLead', '@da.lead', lead)
        for q in as_list(a.get('closingQuestions')):
            self.say('question', 'date_archive.closingQuestions', as_dict(q).get('text'))
        region = a.get('region')
        pages.append(self.page('da-opener', corner, (), 'date_archive', {'i': i, 'featured': i}, da={
            **run, 'articleOrdinalEn': f'ARTICLE {no:02d}',
            'dateRegionLine': ' · '.join(x for x in (f'{d:%Y.%m.%d} {weekday_ko(d)}요일' if d else '', region if isinstance(region, str) else '') if x),
            'lead': lead, 'startTime': sw[0], 'startWordLine': f'시작 · {sw[1]}' if len(sw) > 1 else '',
            'endTime': ew[0], 'endWordLine': f'종료 · {ew[1]}' if len(ew) > 1 else '',
            'stopCount': str(len(printed)), 'photoCount': str(len({p for p in used if p})), 'articleHero': hero, 'openerStops': opener_view}, _slots=[hero_key] if hero_key else [], _memo2=pairs(opener_view),
            _leadByCode=is_blank(opening) and self.ink_text('date_archive')))
        self.printed_dates.append({'article': a, 'stops': len(printed), 'droppedStops': n - len(printed)})
        return pages + body + [tail]

    # -- 다정한 말들 ----------------------------------------------------------

    def sweet_pages(self) -> list:
        p = self.payload('sweet_words')
        items = []
        for m in as_list(p.get('main')):
            for t in as_list(as_dict(m).get('turns')):
                t = as_dict(t)
                items.append((t.get('at') or as_dict(as_dict(m).get('attribution')).get('at'), t.get('speaker'), t.get('text'), t.get('messageId')))
        for s in as_list(p.get('sub')):
            s = as_dict(s)
            items.append((as_dict(s.get('attribution')).get('at'), s.get('speaker'), s.get('text'), s.get('messageId')))
        items = [x for x in items if not is_blank(x[2])]
        order = sorted(range(len(items)), key=lambda k: (str(gf.kst_time(items[k][0]) or ''), k))
        items = [items[k] for k in order]
        self.sweet_total = len(items)
        over_count = max(0, len(items) - SW_MANY_MAX)
        items = items[over_count:]   # README §6-2 - 지난 말부터
        cut = int(measured.get('ink:sweet') or 0)   # ⑫ 재서 뺀 수(끝 항목부터)
        items = items[:len(items) - cut] if cut else items
        self.sweet_used = len(items)
        self.sweet_ids = [x[3] or f'sweet-{n}' for n, x in enumerate(items)]   # 발행 노트의 인용 수 - 서로 다른 메시지로 센다
        if not items:
            return []
        parts = ([f'지면 상한을 넘은 말 {over_count}개'] if over_count else []) + ([f'지면 높이를 넘은 말 {cut}개'] if cut else [])
        if parts:
            self.not_used['sweet_words'] = '다정한 말들 — ' + ' · '.join(parts)
        view = []
        for at, who, text, _id in items:
            k = gf.kst_time(at)
            view.append({'text': f'{text} ', 'dateLine': ' — '.join(x for x in (f'{k:%y.%m.%d}' if k else '', who or '') if x)})
            self.say('quote', 'sweet_words', text, people=True)
        return [self.page('sweet-words', self.r['sweet_words'], ('few' if len(view) <= SW_FEW_MAX else 'many',), 'sweet_words', sw={'items': view})]

    # -- 이달의 우리 ----------------------------------------------------------

    def article_slot(self, i: int, a: dict) -> tuple:
        """기사 사진 - 근거에 든 그달 사진. 없으면 근거에 든 그곳에서 같은 날 찍은 데이트 사진."""
        ev = [as_dict(e) for e in as_list(a.get('evidence'))]
        own = [e['photoPath'] for e in ev if e.get('type') == 'photo' and isinstance(e.get('photoPath'), str) and self.in_month(e['photoPath'])]
        spots = {(str(e.get('at') or '')[:10] if not gf.kst_time(e.get('at')) else str(gf.kst_time(e.get('at')).date()), e['placeName']) for e in ev if e.get('placeName')}
        near = [p for p in self.date_pool if (str(self.photo_day(p)), self.meta[p].get('place')) in spots and p not in own]
        return self.slot(('tm-story', 'tm-story-dark', 'tm-pair-1', 'tm-pair-2')[i], [own, near], placing.ARTICLE)

    def opener_slot(self, p: dict, arts: list) -> tuple:
        """여는 면 - 기사들의 근거에 든 사진과, 테마의 장소에서 찍은 사진 안에서만."""
        own = [e['photoPath'] for a in arts for e in map(as_dict, as_list(a.get('evidence'))) if e.get('type') == 'photo' and isinstance(e.get('photoPath'), str) and self.in_month(e['photoPath'])]
        places = {as_dict(s).get('value') for s in as_list(as_dict(p.get('theme')).get('signals')) if as_dict(s).get('kind') == 'place'}
        return self.slot('tm-opener', [own + [x for x in self.month_pool if self.meta[x].get('place') in places]])

    def month_pages(self) -> list:
        """⑰ 2편 = story → dark · 3편 = + pair에 하나 · 4편 = pair에 둘."""
        p = self.payload('this_month')
        arts = [as_dict(a) for a in as_list(p.get('articles'))]
        if len(arts) > 4:
            raise InkComposeError(f'이달의 우리 기사가 {len(arts)}편 - ink 틀은 넷까지다')
        if self.ink_text('this_month'):
            return self.month_pages_ink(p, arts)
        view, keys = [], []
        for i, a in enumerate(arts):
            key, photo = self.article_slot(i, a)
            keys.append(key)
            quote = as_dict(a.get('quote'))
            said = str(quote.get('text') or '')   # 저장은 원문 그대로 - 따옴표는 지면이 붙인다
            self.say('quote', 'this_month.articles.quote', said, people=True)
            quote = {**quote, 'text': said if is_blank(said) or said.startswith('“') else f'“{said}”'}
            view.append({**a, 'quote': quote, 'photo': photo, 'photoAiCaption': self.caption(photo) if photo else '',
                         'evidence': self.b.evidence_line(as_list(a.get('evidence')), self.y).replace('근거 · ', '', 1)})
            self.say('article', 'this_month.articles', a.get('body'))
        corner = _views(self.r['this_month'], {**p, 'articles': view})
        theme = as_dict(p.get('theme'))
        self.say('lead', 'this_month.lead', theme.get('lead'))
        opener_key, opener = self.opener_slot(p, arts)
        out = [self.page('tm-opener', corner, (), 'this_month', tm={'openerPhoto': opener, 'themeLabel': f'THEME OF {gf.MONTHS_EN_UPPER[self.m - 1]}'}, _slots=[opener_key])]
        for i, stem in list(enumerate(('tm-story', 'tm-story-dark')))[:len(view)]:
            pa, pb = split_paragraphs(view[i].get('body'))
            out.append(self.page(stem, corner, (), 'this_month', {'i': i}, tm={
                'runHead': RUN_TM.format(s=f'{i + 1:02d}'), 'storyLabel': f'STORY {i + 1:02d}', 'bodyParasA': pa, 'bodyParasB': pb}, _slots=[keys[i]]))
        if len(view) > 2:
            pair = view[2:]
            out.append(self.page('tm-story-pair', corner, (), 'this_month', {'i': 2}, tm={
                'runHead': RUN_TM.format(s=' · '.join(f'{k + 3:02d}' for k in range(len(pair)))),
                'pairPhotos': [a['photo'] for a in pair], 'pairPhotoCaption': [a['photoAiCaption'].replace('\n', ' — ', 1) if k == 0 else a['photoAiCaption'] for k, a in enumerate(pair)],
                'pairArticles': [{'storyLabel': f'STORY {k + 3:02d}', 'title': a.get('title'), 'body': a.get('body')} for k, a in enumerate(pair)]}, _slots=keys[2:]))
            self.say('closing', 'this_month.closing', p.get('closing'))
        return out

    def month_pages_ink(self, p: dict, arts: list) -> list:
        """ink에 맞춘 글(I2 나 7 · 9절) - 두 줄 제목 · 왼쪽과 오른쪽 · 부제 · 두 마디 인용이 저장돼 있다. 넘친 칸만 짧은 판(`ink:tmShort:칸`)으로 놓는다."""
        self.tm_short: list = []

        def pick(slot: str, full: Any, short: Any) -> str:
            if is_blank(short) or is_blank(full):
                return str(full or '')
            if measured.get(f'ink:tmShort:{slot}'):
                return str(short)
            self.tm_short.append(slot)   # 아직 짧은 판으로 바꿀 수 있는 칸
            return str(full)

        view, keys = [], []
        for i, a in enumerate(arts):
            key, photo = self.article_slot(i, a)
            keys.append(key)
            quote = as_dict(a.get('quote'))
            said = [str(x) for x in (quote.get('text'), as_dict(quote.get('second')).get('text')) if not is_blank(x)]
            for x in said:
                self.say('quote', 'this_month.articles.quote', x, people=True)
            view.append({**a, 'title': '\n'.join(as_list(a.get('titleLines'))) or a.get('title'), 'quote': {**quote, 'text': '\n'.join(f'“{x}”' for x in said)}, 'photo': photo,
                         'photoAiCaption': self.caption(photo, one_line=i == 2) if photo else '', 'evidence': a.get('evidenceLine') or '',
                         'left': pick(f'{i}:left', a.get('left') or a.get('body'), a.get('leftShort')), 'right': pick(f'{i}:right', a.get('right'), a.get('rightShort'))})
        theme = as_dict(p.get('theme'))
        lead = pick('lead', theme.get('lead'), theme.get('leadShort'))
        closing = pick('closing', p.get('closing'), p.get('closingShort'))
        # 셋째와 넷째는 큰 인용 자리 하나를 함께 쓴다 - 있는 쪽의 것을 놓는다
        pair = view[2:]
        pair_quote = next((a['quote'] for a in pair if a['quote']['text']), {})
        items = [*view[:2], *([{**pair[0], 'quote': pair_quote}] if pair else []), *pair[1:]]
        corner = _views(self.r['this_month'], {**p, 'theme': {**theme, 'headline': '\n'.join(as_list(theme.get('headlineLines'))) or theme.get('headline'), 'lead': lead}, 'closing': closing, 'articles': items})
        if not theme.get('headlineByCode'):
            self.say('headline', 'this_month.headline', theme.get('headline'))
        if not theme.get('leadByCode'):   # 코드가 장부로 만든 글은 AI 글로 세지 않는다(테마 제목과 같다)
            self.say('lead', 'this_month.lead', lead)
        for a in view:
            self.say('article', 'this_month.articles', '\n\n'.join(x for x in (a['left'], a['right']) if x))
        left = lambda *slots: {'_tmSlots': [s for s in slots if s in self.tm_short]}  # noqa: E731
        labels = lambda arts_: {'_tmLabels': [label_key(a['photo']) if a['photo'] and self.photo_label(a['photo']) else '' for a in arts_ if a['photo']]}  # noqa: E731
        opener_key, opener = self.opener_slot(p, arts)
        out = [self.page('tm-opener', corner, (), 'this_month', tm={'openerPhoto': opener, 'themeLabel': f'THEME OF {gf.MONTHS_EN_UPPER[self.m - 1]}'}, _slots=[opener_key], **left('lead'))]
        paras = lambda text: [{'text': x} for x in text.split('\n\n') if x]  # noqa: E731
        for i, stem in list(enumerate(('tm-story', 'tm-story-dark')))[:len(view)]:
            out.append(self.page(stem, corner, (), 'this_month', {'i': i}, tm={'runHead': RUN_TM.format(s=f'{i + 1:02d}'), 'storyLabel': f'STORY {i + 1:02d}',
                                                                               'bodyParasA': paras(view[i]['left']), 'bodyParasB': paras(view[i]['right'])}, _slots=[keys[i]], **left(f'{i}:left', f'{i}:right'), **labels([view[i]])))
        if pair:
            out.append(self.page('tm-story-pair', corner, (), 'this_month', {'i': 2}, tm={
                'runHead': RUN_TM.format(s=' · '.join(f'{k + 3:02d}' for k in range(len(pair)))), 'pairPhotos': [a['photo'] for a in pair], 'pairPhotoCaption': [a['photoAiCaption'] for a in pair],
                'pairArticles': [{'storyLabel': f'STORY {k + 3:02d}', 'title': a['title'], 'body': a['left']} for k, a in enumerate(pair)]}, _slots=keys[2:], **left('2:left', '3:left', 'closing'), **labels(pair)))
            if not p.get('closingByCode'):
                self.say('closing', 'this_month.closing', closing)
        # 발행 노트의 인용 수 - 큰 인용은 놓인 것, 본문 속 인용은 놓인 판에 그 원문이 있을 때만
        said_in = ' '.join(x for a in view for x in (a['left'], a['right']))
        big = {q for a in [*view[:2], *([{'quote': pair_quote}] if pair else [])] for q in (a['quote'].get('messageId'), as_dict(a['quote'].get('second')).get('messageId')) if q}
        texts = {e['messageId']: str(e.get('excerpt') or '') for a in arts for e in map(as_dict, as_list(a.get('evidence'))) if e.get('messageId')}
        self.month_quotes = {q for q in as_list(p.get('quotedMessageIds')) if q in big or (texts.get(q) and f"‘{texts[q].rstrip('.')}’" in said_in)}
        return out

    # -- 각자의 하루 ----------------------------------------------------------

    def setlog_pages(self, pages_max: int = 4) -> list:
        """⑲ 기록이 더 많은 사람(같으면 이름 차례)이 `side-a`(6개까지) · 다른 사람이 `side-b`(3개까지). 표는 두 면에 실린 기록만."""
        p = self.payload('offline_setlog')
        cols = [as_dict(c) for c in as_list(p.get('columns'))][:2]
        entries = [[as_dict(e) for e in as_list(c.get('entries'))] for c in cols]
        if not any(entries):
            return []
        order = sorted(range(len(cols)), key=lambda i: (-len(entries[i]), str(cols[i].get('name'))))
        shown: dict = {}
        for rank, i in enumerate(order):
            cap = (SETLOG_A_MAX, SETLOG_B_MAX)[rank]
            es = entries[i]
            keep = participation20.even_pick([_minute_of(e.get('time')) for e in es], cap) if len(es) > cap else list(range(len(es)))
            shown[i] = [{**es[k], '_k': k, 'seq': str(n)} for n, k in enumerate(keep, 1)]
        self.setlog_total = max(int(as_dict(self.nm.get('setlog')).get('entries') or 0), sum(len(e) for e in entries))
        self.setlog_used = sum(len(v) for v in shown.values())
        if self.setlog_used < self.setlog_total:
            self.not_used['offline_setlog'] = f'각자의 하루 — 기록 {self.setlog_total}건 중 {self.setlog_used}건 실음'
        en = {'male': 'HIS DAY', 'female': 'HER DAY'}   # 성별을 적지 않았거나 그 밖이면 비운다
        day = day_of(p.get('day'))
        stamp = f'{MONTHS_ABBR[day.month - 1]} {day.day}' if day else ''
        paths = {i: [as_dict(e.get('photo')).get('path') and {'path': e['photo']['path'], 'seq': e['seq']} for e in shown[i]] for i in shown}
        paths = {i: [x for x in v if x] for i, v in paths.items()}
        a = order[0]
        bb = order[1] if len(order) > 1 and entries[order[1]] else None
        full = pages_max >= 4
        seq_of = {x['path']: x['seq'] for v in paths.values() for x in v}
        mine, other = [x['path'] for x in paths[a]], [x['path'] for x in paths[bb]] if bb is not None else []

        def place(sid: str, *tiers: list) -> tuple:
            key, p = self.slot(sid, list(tiers), placing.COUPLE)
            return key, {'path': p, 'seq': seq_of.get(p, '')}

        side_a = [place('setlog-a', mine)]
        side_b = [place(s, other) for s in ('setlog-b-1', 'setlog-b-2')] if bb is not None else []
        table = [place('setlog-table', mine + other)] if full else []
        opener = [place(s, mine, other) for s in ('setlog-open-1', 'setlog-open-2', 'setlog-open-3')] if full else []
        table_photo = table[0][1] if table and table[0][1]['path'] else None
        keys_of, pics_of = (lambda xs: [k for k, _x in xs]), (lambda xs: [x for _k, x in xs])
        ov = as_dict(p.get('overlap'))
        pos = {i: {e['_k']: e for e in shown[i]} for i in shown}
        both = None
        if len(cols) == 2 and isinstance(ov.get('a'), int) and isinstance(ov.get('b'), int):
            ea, eb = pos[0].get(ov['a']), pos[1].get(ov['b'])
            both = (ea, eb) if ea and eb else None
        label = lambda e: e.get('placeName') or e.get('shortLabel') or (f'{gf.time_of_day_word(int(str(e["time"])[:2]))} 기록' if hour_of(e) is not None else '')  # noqa: E731

        def cell(e: Optional[dict]) -> dict:
            return {'time': e['time'], 'seq': e['seq'], 'shortLabel': e.get('shortLabel') or label(e)} if e else {}

        rows = []   # 기록마다 한 줄(⑲ - 6 + 3 = 9줄). 같은 시간대 표시는 둘 가운데 먼저인 줄에 한 번
        mark = min(both, key=lambda e: (str(e['time']), e is both[1])) if both else None
        for i in shown:
            for e in shown[i]:
                pair = (e, None) if i == 0 else (None, e)
                rows.append((str(e['time']), i, {'a': cell(pair[0]), 'b': cell(pair[1]), 'overlapMark': '같은 시간대' if e is mark else ''}))
        rows.sort(key=lambda r: (r[0], r[1]))
        line = re.sub(r'^같은 시간대\s*·\s*', '', str(p.get('overlapLine') or '')) if both else ''
        corner = _views(self.r['offline_setlog'], {**p, 'overlapLine': line})

        def col(i: int, photos: list) -> dict:
            who = str(cols[i].get('name') or '')
            es = shown[i]
            for e in es:
                self.say('setlog', 'offline_setlog', e.get('text'), people=True)
            pics = len([1 for e in es if as_dict(e.get('photo')).get('path')])
            texts = len([1 for e in es if not is_blank(e.get('text'))])
            return {'dayEn': en.get(as_dict(self.labels.get(who)).get('gender'), ''), 'relationLabel': f'— {self.side_label(who)}' if who else '',
                    'headEn': ', '.join(x for x in (self.roman(who) or who, stamp) if x),
                    'recordsLine': f'{pics}장' + (' · 한두 문장씩' if texts == len(es) else '') if pics else f'{len(es)}건',
                    'entries': [{'seq': e['seq'], 'time': e['time'], 'placeName': e.get('placeName') or '', 'text': e.get('text') or ''} for e in es],
                    'photos': photos, 'photoSeq': photos[1]['seq'] if len(photos) > 1 else ''}

        spec = lambda stem, i=None, **c: self.page(stem, corner, (), 'offline_setlog', {'i': i} if i is not None else {}, **c)  # noqa: E731
        out = [spec('setlog-side-a', a, setlog={'col': col(a, pics_of(side_a))}, _slots=keys_of(side_a))]
        if full:
            ranges = []
            for i in range(len(cols)):
                k, side = len(shown.get(i, [])), self.side_label(str(cols[i].get('name') or ''))
                marks = f'{CIRCLED[0]}–{CIRCLED[k - 1]}' if k > 1 else (CIRCLED[0] if k else '')
                ranges.append({'rangeLabel': ' '.join(x for x in (side, marks) if x) if k else ''})
            table_corner = _views(corner, {**corner['payload'], 'columns': [{**c, 'name': c.get('name') if entries[i] else ''} for i, c in enumerate(cols)]})
            out.append(self.page('setlog-table', table_corner, (), 'offline_setlog', setlog={
                'tablePhoto': table_photo or {}, 'tableHead': f"{p.get('dayText')} · 시간순", 'cols': ranges, 'timeline': [r[2] for r in rows]}, _slots=keys_of(table)))
        if bb is not None:
            out.append(spec('setlog-side-b', bb, setlog={'col': col(bb, pics_of(side_b))}, _slots=keys_of(side_b)))
        if any(x['path'] for x in pics_of(opener)):
            out.insert(0, spec('setlog-opener', setlog={'openerPhotos': pics_of(opener)}, _slots=keys_of(opener)))
        self.toc_setlog = ' · '.join(x for x in ('오프라인 셋로그', str(p.get('dayText') or ''), '같은 시간대' if both else '') if x)
        return out

    # -- 우리 사이 ------------------------------------------------------------

    def _round_line(self, rounds: list) -> tuple:
        """회차 칸에 놓을 회차 [(시작일, 회차 | None = 아직 열리지 않음)]와 회차 수. 열리지 않은 회차는 내용이 저장되지 않는다 - 이달 회차 수(`noteMaterials.interview.monthRounds`)만 안다.

        그 수가 이달의 주 수와 같을 때만 빈 주를 열리지 않은 회차로 놓는다. 다르면 어느 주가 빠졌는지 모르므로 저장된 회차만 놓고, 수는 문장에만 쓴다."""
        line = [(day_of(r.get('periodStart')), r) for r in rounds]
        own = {d: r for d, r in line if r.get('carried') is not True}
        carried = [x for x in line if x[1].get('carried') is True]
        n = int(as_dict(self.nm.get('interview')).get('monthRounds') or 0)
        total = len(carried) + max(n, len(line) - len(carried))
        if n > len(own) and own and None not in own:
            step = _dt.timedelta(days=7)
            d = min(own)
            while (d - step + _dt.timedelta(days=3)).month == self.m:   # 회차의 달 = 시작 사흘 뒤가 든 달(`interviewRounds.ts` interviewWeekMonth)
                d -= step
            weeks = []
            while (d + _dt.timedelta(days=3)).month == self.m:
                weeks.append(d)
                d += step
            if len(weeks) == n and set(own) <= set(weeks) and len(carried) + n <= 5:   # 회차 칸은 다섯까지
                line = carried + [(w, own.get(w)) for w in weeks]
        return line, total

    def interview_pages(self, pages_max: int = IV_MAX_PAGES) -> list:
        p = self.payload('couple_interview')
        rounds = [as_dict(r) for r in as_list(p.get('rounds')) if as_list(as_dict(r).get('questions'))]
        if not rounds:
            return []
        head_rounds, total = self._round_line(rounds)
        plan: list = []   # [(회차 번호, 회차, 질문들, 변형)]
        for r in rounds:
            k = next(n for n, (_d, x) in enumerate(head_rounds, 1) if x is r)
            qs = [as_dict(q) for q in as_list(r.get('questions'))]
            long = bool(measured.get(f'ink:ivLong:{k}')) or len(qs) > IV_NORMAL_Q
            size = IV_LONG_Q if long else IV_NORMAL_Q
            chunks = [qs[x:x + size] for x in range(0, len(qs), size)]
            if len(plan) + len(chunks) > pages_max:   # 회차째 뺀다(원문은 자르지 않는다)
                if not plan and chunks:
                    if pages_max < IV_MAX_PAGES:   # 1쪽으로 줄일 수 없는 긴 첫 회차 - 줄이지 않는다
                        plan += [(k, r, c, 'long' if long else 'normal') for c in chunks]
                    else:
                        raise InkComposeError(f'우리 사이 한 회차가 {len(chunks)}쪽 - {pages_max}쪽을 넘는다')
                break
            plan += [(k, r, c, 'long' if long else 'normal') for c in chunks]
        shown = len({x[0] for x in plan})
        self.iv_all = sum(1 for r in rounds for q in as_list(r.get('questions')) for a in as_list(as_dict(q).get('answers'))
                          for f in ('own', 'predicted') if not is_blank(as_dict(a).get(f)))
        self.iv_used = 0
        if shown < total:
            self.not_used['couple_interview'] = f'우리 사이 — {total}회차 중 {shown}회차 실음'

        def when(r: dict) -> tuple:
            d = day_of(r.get('periodStart'))
            return (d, d + _dt.timedelta(days=6)) if d else (None, None)

        def title(k: int, r: dict) -> str:
            m = re.match(r'^(\d+)월\s*(\d)주차$', str(r.get('label') or ''))
            if not m or not 1 <= int(m.group(2)) <= 6:
                return f'{k}회차의\n질문들.'
            month = '' if int(m.group(1)) == self.m else f'{m.group(1)}월 '
            return f'{month}{WEEK_KO[int(m.group(2))]}의\n질문들.'

        out = []
        for pg, (k, r, qs, var) in enumerate(plan):
            view, originals = [], []
            for q in qs:
                ans = [as_dict(x) for x in as_list(q.get('answers'))][:2]
                ref = str(q.get('ref') or '')
                items = []
                for x, a in enumerate(ans):
                    other = ans[1 - x] if len(ans) == 2 else {}
                    guess = other.get('predicted')
                    items.append({'name': a.get('name'), 'own': a.get('own') or '', 'predictedByPartner': guess or '',
                                  'partnerName': f"— {other.get('name')}" if not is_blank(guess) else ''})
                    for t in (a.get('own'), guess):
                        if not is_blank(t):
                            self.iv_used += 1
                            originals.append(str(t))
                            self.say('answer', 'couple_interview', t, people=True)
                self.say('question', 'couple_interview.questions', q.get('text'))
                number = int(ref[1]) if re.match(r'^q\d$', ref) else len(view) + 1
                view.append({'seq': f'{number:02d}', 'typeLabel': q.get('typeLabel') or IV_TYPES.get(ref, ''), 'aiMark': 'AI' if ref == 'q4' else '',
                             'text': q.get('text'), 'answers': items})
            head = []
            for n, (s, x) in enumerate(head_rounds, 1):
                e = s + _dt.timedelta(days=6) if s else None
                head.append({'currentMark': '●' if n == k else '', 'pendingMark': '●' if x is None else '', 'label': f'{n}회차', 'rangeText': f'[ {s:%m.%d} — {e:%m.%d} ]' if s else ''})
            s, e = when(r)
            intro = IV_INTRO if pg == 0 else (f'{total}회차 중 {shown}회차를 실었습니다.' if k != plan[pg - 1][0] else IV_INTRO)
            corner = _views(self.r['couple_interview'], {**p, 'rounds': head}, questions=view)
            out.append(self.page('interview', corner, ('r4' if len(head_rounds) <= 4 else 'r5', var), 'couple_interview', iv={
                'roundTitle': title(k, r), 'roundRange': f'{k}회차' + (f' · {md_week(s)} — {md_week(e)}' if s else ''), 'introLine': intro},
                _originals=originals, _required=[], _round=k))
        self.toc_iv = f"인터뷰 · {'·'.join(str(x) for x in sorted({x[0] for x in plan}))}회차 · 본인의 답과 짐작한 답"
        return out

    # -- 특별 게스트 ----------------------------------------------------------

    def guest_pages(self) -> list:
        """새 꼴(진술) - 이름표는 승인된 사람 모두 · 글은 문장마다 넷 · 응원은 면마다 둘. 넘치면 늦게 답한 글부터 통째로 빼고(저장된 차례 = 보낸 차례 · 다시 섞지 않는다) 노트가 센다.
        사람 수 문장은 다 뺀 **뒤에** 지면에 남은 사람(이름표 · 글 · 응원 가운데 하나라도)으로 센다."""
        p = self.payload('special_guest')
        qs = [as_dict(q) for q in as_list(p.get('questions'))][:GUEST_QUESTIONS_MAX]
        people = [as_dict(x) for x in as_list(p.get('responses'))]
        placed = lambda a: isinstance(a.get('position'), int) and not isinstance(a.get('position'), bool)  # noqa: E731
        answers = [[as_dict(a) for a in (as_list(x.get('answers')) + [{}] * len(qs))[:len(qs)]] for x in people]
        if not qs or any(is_blank(q.get('statement')) for q in qs) or not any(placed(a) for row in answers for a in row):
            self.missing.append(('special_guest', MISSING['special_guest']))
            return []
        cheers = [as_dict(x) for x in as_list(p.get('cheers')) if not is_blank(as_dict(x).get('message'))]
        total = sum(1 for row in answers for a in row if not is_blank(a.get('text'))) + len(cheers)
        rows_of, texts_of = [], []
        for k in range(len(qs)):
            rows = [{'nickname': str(x.get('nickname') or ''), 'relation': str(x.get('relation') or ''), 'position': row[k].get('position'), 'text': row[k].get('text') or '', '_who': n}
                    for n, (x, row) in enumerate(zip(people, answers))]
            rows_of.append(rows)
            texts_of.append([x for x in rows if not is_blank(x['text'])][:int(measured.get(f'ink:guestTexts:{k}') or GUEST_TEXTS_MAX)])
        shown_cheers = cheers[:GUEST_CHEERS_MAX * (len(qs) - 1)]   # 응원 자리는 둘째 · 셋째 면에만
        there = {x['_who'] for rows in rows_of for x in rows if placed(x)} | {x['_who'] for texts in texts_of for x in texts}
        full = sum(1 for n in there if all(placed(a) for a in answers[n]))
        # 응원만 실린 사람 - 응원에는 "관계 닉네임"만 저장된다. 이름표에 있는 사람의 것을 하나씩 덜고 남은 응원
        known = collections.Counter(' '.join(str(y) for y in (people[n].get('relation'), people[n].get('nickname')) if y) for n in there)
        only = 0
        for x in shown_cheers:
            who = str(x.get('author') or '')
            if known[who] > 0:
                known[who] -= 1
            else:
                only += 1
        n = len(there) + only
        label = str(as_dict(p.get('milestone')).get('label') or '')
        intro = f'질문은 {count_ko(len(qs))} 개. 두 사람이 직접 고른 문장입니다. ' + (
            f'{count_ko(n)} 분이 모두 답해 주셨습니다.' if full == n else f'{count_ko(n)} 분 중 {count_ko(full)} 분이 모두 답해 주셨습니다.' if full else f'{count_ko(n)} 분이 답해 주셨습니다.')
        specs = []
        used = len(shown_cheers)
        view_q = [{**q, 'seq': f'{k:02d}'} for k, q in enumerate(qs, 1)]
        for k, stem in zip(range(len(qs)), ('guest-open', 'guest-q', 'guest-q-b')):
            texts = texts_of[k]
            used += len(texts)
            for x in texts:
                self.say('guest', 'special_guest', x['text'], people=True)
            slot = shown_cheers[GUEST_CHEERS_MAX * (k - 1):GUEST_CHEERS_MAX * k] if k else []
            for x in slot:
                self.say('guest', 'special_guest.cheers', x['message'], people=True)
            spots = [self.slot(f'{x}-{j}', [self.month_pool]) for x in (('guest-open', 'guest-q', 'guest-qb')[k],) for j in (1, 2)]
            corner = _views(self.r['special_guest'], {**p, 'questions': view_q, 'cheers': [{'message': x['message'], 'author': f"— {x.get('author')}"} for x in slot]})
            specs.append((stem, corner, 'grid' if measured.get(f'ink:guestGrid:{k}') else 'scatter', k, {
                'runHead': RUN_GUEST.format(label=label, k=k + 1, n=len(qs)), 'introLine': GUEST_INTRO.format(label=label, n=count_ko(n)),
                'qIntroLine': intro, 'howLine2': GUEST_HOW_FEW if n <= 2 else GUEST_HOW_MANY,
                '_slots': [x for x, _p in spots], 'photos': [{'path': x} for _k, x in spots], 'qResponses': [{x: v for x, v in t.items() if x != '_who'} for t in texts], 'lineTags': line_tags(rows_of[k], {c: measured.get(f'ink:guestTag:{k}:{c}') for c in range(7)})}))
        self.guest_total, self.guest_used = total, used
        unapproved = self.nm.get('guestTextUnapproved')   # 승인하지 않은 글도 뺀 글이다(R216-5). 모르는 옛 호는 문장을 쓰지 않는다
        some = unapproved is True or used < total or outside20.guest_left(self.nm)[0] > 0
        line = f'이번 호에는 {count_ko(n)} 분이 답해 주셨습니다.' + (f'\n{GUEST_SOME if some else GUEST_ALL}' if isinstance(unapproved, bool) else '')
        self.toc_guest = f'{label} · 질문 {len(qs)}개 · {count_ko(n)} 분의 답' + ('과 응원' if shown_cheers else '')
        return [self.page(stem, corner, (var,), 'special_guest', {'i': k}, guest={**{x: v for x, v in g.items() if x != '_slots'}, 'responderLine': line}, _question=k, _slots=g['_slots']) for stem, corner, var, k, g in specs]

    def guest_note(self) -> None:
        """발행 노트의 특별 게스트 한 줄 - 지면에서 넘친 글 + 코너에 담기지 않은 답(`noteMaterials.guest` - 다른 링크 · 다른 꼴 · 코너가 빠진 달의 응원). 수만 적는다."""
        texts, marks = outside20.guest_left(self.nm)
        self.guest_total += texts
        parts = []
        if self.guest_used < self.guest_total:
            parts.append(f'글 {self.guest_total}개 중 {self.guest_used}개 실음' if self.guest_used else f'두 사람이 고른 글 {self.guest_total}개를 싣지 않음')
        if marks:
            parts.append(f'글 없이 칸만 고른 답 {marks}개를 싣지 않음')
        if parts:
            self.not_used['special_guest'] = '특별 게스트 — ' + ' · '.join(parts)

    # -- 두 사람의 결 ----------------------------------------------------------

    def _measured_items(self) -> dict:
        return {str(x.get('key')): x for x in (as_dict(i) for i in as_list(self.payload('rough_guess').get('items'))) if x.get('source') == 'measured'}

    def chat_weeks(self) -> Optional[int]:
        """대화가 오간 주의 수(R221-5) - 3 · 25 · 30 · 31쪽이 모두 이 값을 읽는다. 엔진 `splitLeagueWeeks`의 주에서 센 값."""
        got = as_dict(self.nm.get('league')).get('chatWeekCount')
        return got if got is not None else as_dict(self.payload('league_monthly').get('season')).get('chatWeekCount')

    def _match_item(self, key: str) -> Optional[dict]:
        for x in as_list(as_dict(self.payload('league_monthly').get('matchReport')).get('items')):
            if as_dict(x).get('key') == key and as_dict(x).get('measured') is True:
                return x
        return None

    @staticmethod
    def _pair_text(item: Optional[dict]) -> tuple:
        """리포트 항목의 두 사람 값 - 새 필드(`.a` · `.b`)가 있으면 그 값, 없으면 "42 : 58" 꼴만 가른다."""
        if not item:
            return None, None
        if item.get('a') is not None and item.get('b') is not None:
            return str(item['a']), str(item['b'])
        m = re.match(r'^(\d+)%?\s*:\s*(\d+)%?$', str(item.get('valueText') or ''))
        return (m.group(1), m.group(2)) if m else (None, None)

    @staticmethod
    def _minutes(seconds: Any) -> str:
        """막대 옆 값 - 제목이 "답장 간격 · 분"이라 분은 숫자만. 1분보다 짧으면 `<1`(R217-4 · 오른쪽 문장은 "1분 미만" 그대로)."""
        text = minute_text(seconds / 60 if isinstance(seconds, (int, float)) and not isinstance(seconds, bool) else None)
        return '<1' if text == '1분 미만' else text[:-1]

    def dna_pages(self) -> list:
        from compose20 import attachment_names_in, signed_delta_text
        p = self.payload('love_dna')
        s = as_dict(p.get('score'))
        applied = s.get('chatApplied') is True
        total_delta, split = s.get('chatDelta'), as_dict(s.get('chatDeltaParts'))
        base, total = s.get('base'), s.get('total')
        for key in ('attachmentCombo', 'strengths', 'complements', 'explain'):
            found = attachment_names_in(str(p.get(key)))
            if found:
                raise InkComposeError(f'두 사람의 결 지면에 애착 유형 이름이 있다 ({key})')
        a, bb = self.names
        two = isinstance(total_delta, (int, float)) and not isinstance(total_delta, bool)
        if applied and two:
            word = str(abs(total_delta))
            title = f"성격에서 {base},\n대화에서 {word}{'을' if has_final(word) else '를'} {'더해' if total_delta >= 0 else '빼'}"
        else:
            title = f'성격에서 {base}'
        month_test = p.get('testMonth')
        weeks = self.chat_weeks()
        chat_part = f'{self.m}월 대화 {weeks}주' if weeks else f'{self.m}월 대화'
        reply = self._measured_items().get('reply_speed')
        talk = self._measured_items().get('talk_first')
        chat = as_dict(p.get('chat'))
        if 'replyMedian' in chat:
            medians = [minute_text(as_dict(chat['replyMedian']).get(k)) for k in ('a', 'b')]
        else:   # 2.0-NF 전 호 - 어림짐작 4번에 저장된 글자
            medians = [str(as_dict(as_dict(reply).get(k)).get('display') or '') for k in ('a', 'b')]
        weekly = [as_dict(w) for w in as_list(chat.get('replyWeekly'))]
        said = ', '.join(f'{who} {v}' for who, v in zip((a, bb), medians) if v)
        trend = chat.get('replyTrendLine') if sum(1 for w in weekly if w.get('a') is not None or w.get('b') is not None) >= 2 else None
        median_line = f'한 달 중앙값은 {said}입니다.' + (f' {trend}' if trend else '') if said else ''
        chart = charts.reply_chart([w.get('a') for w in weekly], [w.get('b') for w in weekly], self.names) if weekly else None
        ia, ib = (as_dict(talk.get(k)).get('value') if talk else None for k in ('a', 'b'))
        if as_dict(chat.get('initiation')):
            ia, ib = chat['initiation'].get('a'), chat['initiation'].get('b')
        va, vb = (as_dict(chat.get('received')).get(k) for k in ('a', 'b'))   # 답장을 받은 비율(한 달) - 31쪽은 같은 뜻의 값(ink 호는 같은 한 달 · 옛 호는 마지막 주)
        turns = chat.get('turnTakingPercent')   # 점수에 쓴 한 달 T(자르기 전) - 칸이 없는 옛 호는 앞 문장만
        prev = DNA_PREV_FIRST if self.ordinal == 1 or s.get('firstIssue') is True or s.get('previousTotal') is None else (
            f"지난 호와의 차이 — {signed_delta_text(s.get('delta'))} · 지난 호 {s.get('previousTotal')}")
        if prev == DNA_PREV_FIRST and self.ordinal > 1:   # 첫 호가 아닌데 견줄 값이 없다 - 사실이 아닌 문장을 쓰지 않는다
            prev = '지난 호와의 차이 — 견줄 지난 호의 값이 없습니다'
        pending = '이번 호의 일치율은 성격 검사 다섯 문항으로만 셌습니다. ' + (
            '대화가 두 주보다 적게 쌓여 답장 간격과 주고받기 비율은 넣지 않았습니다.' if isinstance(weeks, int) and weeks < 2 else '답장 간격과 주고받기 비율은 넣지 않았습니다.')
        both_month = f'(두 사람 모두 {month_test} 응답)' if month_test else ''
        basis = f'근거 — 성격 검사 5문항{both_month}' + (f' · {chat_part}. 대화의 양은 일치율에 넣지 않습니다.' if applied else '')
        self.say('explain', 'love_dna.explain', p.get('explain'))
        view = {**p, 'score': {**s, 'chatDelta': {k: signed_delta_text(split[k]) for k in ('reply', 'balance') if split.get(k) is not None}}}
        corner = _views(self.r['love_dna'], view)
        sid = {'p25.025': '01', 'p25.029': '02', 'p25.032': DNA_BALANCE + (f' 이달은 {turns}%였습니다.' if turns is not None else ''), 'p25.034': _s(ia), 'p25.037': _s(ib), 'p25.039': _s(va), 'p25.042': _s(vb)}
        for k, v in (('p25.035', a), ('p25.036', bb)):
            sid[k] = v if ia is not None else ''
        for k, v in (('p25.040', a), ('p25.041', bb)):
            sid[k] = v if va is not None else ''
        dna_key, dna_photo = self.slot('dna', [self.date_pool])
        alone = {} if applied else {   # R219-3 - 25쪽이 "아직"인 달에는 대화를 더했다고 쓰지 않는다
            'swap': {'p23.004': [('나란히 놓고,', '나란히 놓고'), ('이번 달 대화의 리듬을 더해 일치율을 셉니다.', '일치율을 셉니다.\n이번 호에는 대화를 넣지 않았습니다.')]}, 'drops': [('p23.005', 0)]}
        out = [self.page('dna-opener', corner, (), 'love_dna', dna={'openerPhoto': dna_photo}, _slots=[dna_key], **alone),
               self.page('dna-match', corner, ('chat' if applied else 'chat-pending',), 'love_dna',
                         widths={k: v for k, v in (('@dna.initiationA', ia), ('@dna.receivedA', va)) if v is not None},
                         sid=sid if applied else {}, charts={'p25.001': chart} if applied else {},
                         dna={'matchTitle': title, 'whenWhatLine': f'{self.y}.{self.m:02d} · 성격 검사' + (f' + {chat_part}' if applied else ''),
                              'previousLine': prev, 'replyMedianLine': median_line, 'pendingLine': pending, 'basisLine': basis})]
        out.append(self._traits(corner, p, month_test))
        out.append(self._hearts(corner, p, month_test))
        self.toc_dna = f'연애 DNA · 일치율 {total} · 다섯 가지 성향 · 세 가지 마음'
        return out

    def _axes(self, p: dict) -> list:
        """[(이름, a, b)] 다섯. 틀의 다섯째 축은 "정서 안정성"이라 엔진의 n(감정의 진폭)을 100에서 뺀 값(엔진 `emotional_stability`와 같은 식)으로 놓는다."""
        by = {x.get('key'): x for x in (as_dict(v) for v in as_list(p.get('bigFive')))}
        out = []
        for key, name in (('o', '개방성'), ('c', '성실성'), ('e', '외향성'), ('a', '친화성'), ('n', '정서 안정성')):
            a, bb = by.get(key, {}).get('a'), by.get(key, {}).get('b')
            if not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (a, bb)):
                raise InkComposeError(f'두 사람의 결에 성향 값이 없다 ({key})')
            out.append((name, 100 - a, 100 - bb) if key == 'n' else (name, a, bb))
        return out

    def _traits(self, corner: dict, p: dict, month_test: Any) -> Any:
        sid = {'p26.011': self.names[0], 'p26.012': self.names[1],
               'p26.064': '근거 — 빅5 문항' + (f', 두 사람의 {month_test} 응답' if month_test else '') + ' · 값은 모두 정수입니다.'}
        svg = {}
        for k, (_name, a, bb) in enumerate(self._axes(p)):
            n = 14 + 10 * k
            sid.update({f'p26.{n:03d}': f'{k + 1:02d}', f'p26.{n + 4:03d}': f'● {self.names[0]}', f'p26.{n + 5:03d}': str(a),
                        f'p26.{n + 6:03d}': f'○ {self.names[1]}', f'p26.{n + 7:03d}': str(bb), f'p26.{n + 9:03d}': str(abs(a - bb))})
            svg[f'p26.{k + 1:03d}'] = charts.trait_scale(a, bb)
        return self.page('dna-traits', corner, (), 'love_dna', sid=sid, charts=svg)

    def _hearts(self, corner: dict, p: dict, month_test: Any) -> Any:
        st = as_dict(p.get('sternberg') or p.get('sternbergOverlap'))
        vals = [(name, as_dict(st.get(k)).get('a'), as_dict(st.get(k)).get('b')) for k, name in (('intimacy', '친밀'), ('passion', '열정'), ('commitment', '헌신'))]
        if any(v is None for x in vals for v in x[1:]):
            raise InkComposeError('두 사람의 결에 세 가지 마음 값이 없다')
        a, bb = self.names
        body = charts.heart_triangle([x[1] for x in vals], [x[2] for x in vals])
        floor = charts.heart_floor([x[1] for x in vals], [x[2] for x in vals])
        lead = HEARTS_LEAD + (f' 세 값이 모두 높아 그래프는 {floor}에서 100 사이를 넓혀 그렸습니다.' if floor else '')
        sid = {'p27.008': a, 'p27.009': bb, 'p27.010': lead, 'p27.038': '04', 'p27.060': a, 'p27.061': bb,
               'p27.062': '근거 — 스턴버그 · 애착 문항' + (f', 두 사람의 {month_test} 응답' if month_test else '') + ' · 두 값과 차이를 적었습니다.'}
        for k, (_n, x, y) in enumerate(vals):
            n = 11 + 8 * k
            sid.update({f'p27.{n:03d}': f'{k + 1:02d}', f'p27.{n + 4:03d}': f'● {a}', f'p27.{n + 5:03d}': str(x), f'p27.{n + 6:03d}': f'○ {bb}', f'p27.{n + 7:03d}': str(y)})
        wrap = bool(measured.get('ink:vennWrap'))   # 긴 이름이 원에 닿으면 이름표를 두 줄로(재서 정하기)
        if wrap:
            sid.update({'p27.060': two_lines(a), 'p27.061': two_lines(bb)})
        rows = self._axes(p) + vals
        venn = {'near': [(n, x, y) for n, x, y in rows if abs(x - y) <= VENN_NEAR], 'a': [(n, x, y) for n, x, y in rows if x - y > VENN_NEAR],
                'b': [(n, x, y) for n, x, y in rows if y - x > VENN_NEAR],
                'heads': [f"{two_lines(w) if wrap else w}{'이' if has_final(w) else '가'} 높은 값" for w in (a, bb)]}
        head = as_dict(p.get('attachmentCombo')).get('headline')
        self.say('attachment', 'love_dna.attachmentCombo', head)
        view = _views(corner, {**corner['payload'], 'attachmentCombo': {'headline': f'“{head}”' if head and not str(head).startswith('“') else (head or '')}})
        return self.page('dna-hearts', view, (), 'love_dna', sid=sid, charts={'p27.001': body}, venn=venn)

    # -- 어림짐작 -------------------------------------------------------------

    def rough_pages(self) -> list:
        p = self.payload('rough_guess')
        items = {int(x['no']): x for x in (as_dict(i) for i in as_list(p.get('items'))) if isinstance(x.get('no'), int)}
        topic = as_dict(p.get('monthlyTopic'))
        t8 = as_dict(topic.get('item'))
        day = as_dict(p.get('busiestDay'))
        if 6 in items and as_dict(p.get('emojiMessages')):   # R224-3 - 이모지가 든 메시지를 나눈 값. 칸이 없는 옛 호는 저장된 비율 그대로
            items[6] = self._emoji_share(items[6], p['emojiMessages'])
            if items[6] is None:
                del items[6]
        a, bb = self.names
        title = lambda n, x: f"{n:02d} {x.get('label')}"  # noqa: E731
        line = lambda x: str(x.get('line') or '')  # noqa: E731
        sid: dict = {'p28.008': [f'두 사람의 성격 검사와 {self.m}월의 대화 기록으로\n연애 속 찰나의 반응을 어림해 보았습니다.\n', None, None]}
        bars: dict = {}
        drops: list = []
        for n, head, body in ((1, 'p28.013', 'p28.016'), (2, 'p28.017', 'p28.020'), (3, 'p28.021', 'p28.024')):
            x = items.get(n) or {}
            sid[head] = title(n, x) if x else ''
            sid[body] = '두 사람 비슷합니다' if x.get('similar') else line(x)
            if not sid[body]:   # 값이 없는 항목은 제목 · 설명 · "짐작" 배지까지 통째로
                drops.append((head, 1))
        sid['p28.023'] = str(items.get(3, {}).get('detail') or ('차이가 10%p 아래입니다.' if items.get(3, {}).get('similar') else ''))
        sid.update({'p28.027': f"08 {topic.get('title')}" if topic.get('title') else '', 'p28.030': '두 사람 비슷합니다' if t8.get('similar') and not line(t8) else line(t8),
                    'p28.029': f'열두 주제 가운데 {self.m}월에 뽑힌 주제입니다. 한 해 동안 같은 주제는 다시 나오지 않습니다.' if topic else ''})
        if not sid['p28.030']:
            drops += [('p28.027', 1), ('p28.025', 1)]   # 항목과 "이달의 어림짐작" 머리
        short = {1: '고백', 2: '물러섬', 3: '기념일'}

        def bar(name_sid: str, val_sid: str, n: int, who: Any, tail: str, pct: Any) -> None:
            ok = isinstance(pct, (int, float)) and not isinstance(pct, bool) and who
            sid[name_sid], sid[val_sid] = (f'{n:02d} {who} · {tail}', str(pct)) if ok else ('', '')
            bars[val_sid] = pct if ok else None

        for n, (x1, x2) in ((1, ('p28.033', 'p28.034')), (2, ('p28.035', 'p28.036')), (3, ('p28.037', 'p28.038'))):
            x = items.get(n) or {}
            both = as_dict(x.get('a')).get('percent') is not None
            bar(x1, x2, n, as_dict(x.get('a')).get('name') if both else x.get('subject'), short[n], x['a']['percent'] if both else x.get('percent'))
        x3 = as_dict(as_dict(items.get(3)).get('b'))
        bar('p28.039', 'p28.040', 3, x3.get('name'), short[3], x3.get('percent'))
        bar('p28.041', 'p28.042', 8, t8.get('subject'), str(topic.get('barLabel') or '주제'), t8.get('percent'))
        if all(v is None for v in bars.values()):
            drops.append(('p28.031', 2))   # 막대가 하나도 없으면 그 단째
        out = [self.page('rough-guess', self.r['rough_guess'], (), 'rough_guess', sid=sid, bars=bars, drops=drops)]
        meas = {n: items[n] for n in (4, 5, 6) if items.get(n, {}).get('source') == 'measured'}
        if meas or day:
            out.append(self._rough_measured(meas, items, day, bool(topic)))
        self.say('roughGuess', 'rough_guess.busiestDay.line', day.get('line'))
        self.toc_rough = f'재미로 보는 지면 · {len(items) + bool(day) + bool(topic)}항목'
        return out

    def _emoji_share(self, item: dict, count: dict) -> Optional[dict]:
        """29쪽 06 - 두 사람을 합쳐 `EMOJI_MIN`보다 적으면 None(항목을 뺀다). 뜻이 있는 만큼 모였을 때만 100으로 나눈다."""
        n = [int(count.get(k) or 0) for k in ('a', 'b')]
        if sum(n) < EMOJI_MIN:
            return None
        pa = int(n[0] * 100 / sum(n) + 0.5)
        similar = abs(2 * pa - 100) < ROUGH_SIMILAR
        text = f'두 사람 비슷합니다 — {max(pa, 100 - pa)} : {min(pa, 100 - pa)}' if similar else self._shares(pa, 100 - pa)   # 비슷할 때의 차례 = 왼쪽 막대의 차례(큰 쪽부터)
        return {**item, 'similar': similar, 'a': {'name': self.names[0], 'value': pa}, 'b': {'name': self.names[1], 'value': 100 - pa}, 'text': text, 'byMessage': True}

    def _shares(self, a: Any, b: Any) -> str:
        """29쪽 05 · 06이 비슷하지 않을 때의 결과 - "다영님 62 : 하준님 38"(큰 쪽이 앞)."""
        return ' : '.join(f'{who}님 {v:g}' for who, v in sorted(zip(self.names, (a, b)), key=lambda t: -t[1]))

    def _rough_measured(self, meas: dict, items: dict, day: dict, topic: bool) -> Any:
        a, bb = self.names
        rng = [n for n in (4, 5, 6) if n in meas] + ([7] if day else [])
        span = f'{rng[0]:02d}–{rng[-1]:02d}' if rng == list(range(rng[0], rng[-1] + 1)) and len(rng) > 1 else ' · '.join(f'{n:02d}' for n in rng)
        est = [f'{n:02d}' for n in sorted(items) if items[n].get('source') == 'estimate'] + (['08'] if topic else [])
        guess_key, photo = self.slot('guess', [self.month_pool], reuse=True)
        place, when = self.place_line(photo) if photo else '', self.photo_day(photo) if photo else None
        sid: dict = {
            'p29.006': [f' · {place}'] if place else [''], 'p29.007': f'{when:%y.%m.%d}' if when else '',
            'p29.008': f"성격으로 어림한 {' · '.join(est)}은 앞쪽에, 실제 대화에서 센 {span}{'은' if has_final(span) else '는'} 이쪽에 실었습니다." if est else '',
            'p29.009': f'{a} · {bb}', 'p29.010': [f'{md(self.first)} – {md(self.last)}\n{span}{"을" if has_final(span) else "를"} 실었습니다\n', None]}
        if rng == [4, 5, 6, 7]:
            sid['p29.010'][0] = f'{md(self.first)} – {md(self.last)}\n대화 기록이 넉넉해 04–07을 함께 실었습니다\n'
        bars: dict = {}
        r = meas.get(4) or {}
        sec = [as_dict(r.get(k)).get('value') for k in ('a', 'b')]
        ok = all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in sec)
        scale = max(600, *(sec if ok else [0]))
        for (ns, vs), who, v in zip((('p29.015', 'p29.016'), ('p29.017', 'p29.018')), (a, bb), sec):
            sid[ns], sid[vs], bars[vs] = (who, self._minutes(v), v / scale * 100) if ok else ('', '', None)
        for n, label, cells in ((5, '05 먼저 말 건 쪽', (('p29.019', 'p29.020'), ('p29.021', 'p29.022'))), (6, '06 이모지', (('p29.023', 'p29.024'), ('p29.025', 'p29.026')))):
            x = meas.get(n) or {}
            vals = [(who, as_dict(x.get(k)).get('value')) for who, k in ((a, 'a'), (bb, 'b'))]
            if n == 6 and all(isinstance(v, (int, float)) for _, v in vals):
                vals.sort(key=lambda t: -t[1])
            for (ns, vs), (who, v) in zip(cells, vals):
                good = isinstance(v, (int, float)) and not isinstance(v, bool)
                sid[ns], sid[vs], bars[vs] = (f'{label} · {who}', f'{v:g}', v) if good else ('', '', None)
        say = lambda x: ('두 사람 비슷합니다' if x.get('similar') else str(x.get('line') or ''))  # noqa: E731
        ratio = lambda x: ' : '.join(f"{as_dict(x.get(k)).get('value'):g}" for k in ('a', 'b')) if x else ''  # noqa: E731
        six = {'a': {'value': vals[0][1]}, 'b': {'value': vals[1][1]}} if as_dict(meas.get(6)).get('similar') else meas.get(6)   # 비슷할 때는 막대의 차례(큰 쪽부터) - `vals`는 위의 06
        sid.update({
            'p29.037': f"04 {r.get('label')}" if r else '', 'p29.041': self._reply_result(sec) if ok else '',
            'p29.042': f"05 {meas[5].get('label')}" if 5 in meas else '', 'p29.045': f'{say(meas[5])} — {ratio(meas[5])}' if 5 in meas else '',
            'p29.046': f"06 {meas[6].get('label')}" if 6 in meas else '', 'p29.049': f'{say(meas[6])} — {ratio(six)}' if 6 in meas else '',
            'p29.050': '07 가장 말이 많았던 날' if day else '', })
        first = [as_dict(as_dict(meas.get(5)).get(k)).get('value') for k in ('a', 'b')]
        if 5 in meas and not meas[5].get('similar') and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in first):
            sid['p29.045'] = self._shares(*first)
        for n, k in ((5, 'p29.045'), (6, 'p29.049')):   # 문장이 함께 오면 그 문장 그대로
            if meas.get(n, {}).get('text'):
                sid[k] = meas[n]['text']
        drops = [] if ok else [('p29.014', 0), ('p29.015', 2)]
        drops += [(k, 1) for k, there in (('p29.037', 4 in meas), ('p29.042', 5 in meas), ('p29.046', 6 in meas), ('p29.050', bool(day)), ('p29.012', bool(meas))) if not there]
        swap = {'p29.044': [('하루의 첫 메시지를 누가 보냈는지 셌습니다.', f'{count_ko(session_gap_hours())} 시간 쉰 뒤 먼저 말을 건 쪽을 셌습니다.')]} if 5 in meas else {}   # R224-4
        if meas.get(6, {}).get('byMessage'):
            swap['p29.048'] = [('두 사람이 보낸 이모지를 나눠 셌습니다.', '이모지가 든 메시지를 나눠 셌습니다.')]
        d = day_of(day.get('date'))
        view = _views(self.r['rough_guess'], {'busiestDay': {'dateText': md_week(d) if d else '', 'line': day.get('line') or ''}})
        return self.page('rough-guess-measured', view, (), 'rough_guess', sid=sid, bars=bars, drops=drops, swap=swap, guess={'photo': photo}, _slots=[guess_key], **self.cap_label(photo))

    def _reply_result(self, seconds: list) -> str:
        """29쪽 04의 두 줄(R224-5) - 견주는 것은 지면에 **찍히는 분**이다. 둘 다 1분 미만이면 같은 것."""
        a, b = (minute_text(v / 60) for v in seconds)
        if a == b:
            return f'두 사람 비슷합니다\n중앙값 {a}'
        return f'{self.names[0] if seconds[0] < seconds[1] else self.names[1]}님 답장이 조금 더 빠릅니다\n중앙값 {a} · {b}'

    # -- 연애리그 -------------------------------------------------------------

    def league_pages(self) -> list:
        p = self.payload('league_monthly')
        cards = [as_dict(c) for c in as_list(as_dict(p.get('current')).get('cards'))][:2]
        if len(cards) != 2:
            raise InkComposeError('연애리그 선수 카드가 둘이 아니다')
        weeks = [as_dict(w) for w in as_list(p.get('weeklyCards'))]
        chat = p.get('chatApplied') is True
        count = self.chat_weeks()
        nm = [str(c.get('name') or '') for c in cards]
        sid: dict = {'p30.006': f'SEASON {self.y} · {MONTHS_ABBR[self.m - 1]}',
                     'p30.009': '성격 검사' + (f' + {self.m}월 대화 {count}주' if chat else '')}
        svg: dict = {}
        for c, card in enumerate(cards):
            st = as_dict(card.get('stats'))
            o = 11 + 22 * c
            sid.update({f'p30.{o:03d}': _s(card.get('ovr')), f'p30.{o + 2:03d}': nm[c], f'p30.{o + 3:03d}': self.roman(nm[c])})
            for k, key in enumerate(league20.STAT_KEYS):
                sid[f'p30.{o + 6 + 3 * k:03d}'] = _s(st.get(key))   # 틀의 첫 카드 DEF 칸은 이름이 `.ovr`로 적혀 있어 자리로 채운다
            svg[f'p30.{c + 1:03d}'] = charts.radar(st)
        chat_weeks = [w for w in weeks if w.get('chatWeek') is not False and len(as_list(w.get('cards'))) == 2] if chat else []
        labels = [self._week_label(w.get('weekLabel')) for w in chat_weeks]
        # 가로 칸은 그달의 모든 주 - 대화가 없는 주는 자리만 둔다(None)
        series = {key: [[as_dict(as_dict(w['cards'][c]).get('stats')).get(key) if w in chat_weeks else None for w in weeks] for c in (0, 1)] for key in ('pus', 'emp')}
        seen = {key: [v for s_ in ser for v in s_ if v is not None] for key, ser in series.items()}
        good = {key: len(chat_weeks) >= 2 and len(v) == 2 * len(chat_weeks) and all(isinstance(x, (int, float)) for x in v) for key, v in seen.items()}
        ticks = charts.weekly_ticks([x for key, v in seen.items() if good[key] for x in v]) if any(good.values()) else None   # 두 그래프가 같은 눈금
        for key, target in (('pus', 'p30.003'), ('emp', 'p30.004')):
            svg[target] = charts.weekly_chart(*series[key], nm, ticks, None) if good[key] else None
        corner = self.r['league_monthly']
        out = [self.page('league-cards', corner, (), 'league_monthly', sid=sid, charts=svg)]

        rep = as_dict(p.get('matchReport'))
        item = {str(x.get('key')): x for x in (as_dict(i) for i in as_list(rep.get('items')))}
        month = as_dict(p.get('matchMonth'))   # R222-2 - ink로 만든 호의 한 달치 값. 없는 옛 호는 저장된 마지막 주 값 그대로
        rid = {'p31.004': nm[0], 'p31.006': nm[1]}
        pair_bars: dict = {}
        drops: list = []
        shown_items = 0
        for key, (x, y) in {'possession': ('p31.010', 'p31.012'), 'shots_on_target': ('p31.016', 'p31.017'), 'give_take_balance': ('p31.023', 'p31.025'),
                            'late_night': ('p31.032', 'p31.034'), 'assists': ('p31.038', 'p31.039')}.items():
            if month:
                va, vb = (_s(as_dict(month.get(MATCH_MONTH[key])).get(k)) or None for k in ('a', 'b'))   # 받은 답장은 25쪽과 같은 값이라 바꿔 놓지 않는다
            else:
                it = item.get(key) if item.get(key, {}).get('measured') is True else None
                va, vb = self._pair_text(it)
                if key in ('late_night', 'assists', 'shots_on_target') and it and it.get('a') is None:
                    va = vb = None   # 틀의 설명(메시지 비율 · 횟수)과 저장된 값(두 사람 합 · 비율)이 다른 셈이라 놓지 않는다
                if key == 'give_take_balance':   # 저장된 값 = 각자가 **답한** 비율(`leagueSeason.ts` answeredShareOf) · 틀의 설명 = "받은 답장의 비율" - 받은 사람 쪽에 놓는다(R211-4)
                    va, vb = vb, va
            if va is None or vb is None:   # 셀 것이 없는 비율(그 사람이 보낸 메시지 0)도 여기서 빠진다 - 견줄 두 값이 없다
                drops.append((x, 2))
                continue
            shown_items += 1
            rid[x], rid[y] = va, vb
            pair_bars[(x, y)] = pair_bar_widths(va, vb)
        rally, sub = item.get('pass_accuracy') or {}, item.get('substitution') or {}
        if month:
            best = as_dict(month.get('rally'))
            on = day_of(best.get('date'))
            rid['p31.019'], rid['p31.020'] = RALLY_TEXT + (f' · {md(on)}' if on else ''), f"{best.get('roundTrips') or 0} 왕복"
        elif rally.get('rallyText'):
            rid['p31.019'], rid['p31.020'] = rally.get('descText') or '', rally['rallyText']
        else:
            ok = rally.get('measured') is True
            rid['p31.019'], rid['p31.020'] = (rally.get('label') or '', rally.get('valueText') or '') if ok else ('', '')
        rid['p31.029'] = f"{month.get('switches') or 0}번" if month else sub.get('countText') or ''
        for value in ('p31.020', 'p31.029'):
            if rid[value]:
                shown_items += 1
            else:
                drops.append((value, 1))
        rows = []
        if len(chat_weeks) >= 2:
            for key, label in (('pus', '먼저 말을 건 비율'), ('emp', '답장 리듬 · 주고받기(두 사람 공통)')):
                row = {'statKey': key.upper(), 'label': label}
                for c, side in ((0, 'a'), (1, 'b')):
                    f, t = (as_dict(as_dict(w['cards'][c]).get('stats')).get(key) for w in (chat_weeks[0], chat_weeks[-1]))
                    row[side] = {'fromTo': f'{f} → {t}', 'deltaText': '' if f == t else f"{'▲' if t > f else '▼'}{abs(t - f)}"}
                rows.append(row)
        told: set = set()
        written = [c for c in (as_dict(x) for x in as_list(p.get('statChanges'))) if not is_blank(c.get('explanation'))]
        changes = []
        for c in written:   # AI가 같은 문장을 두 번 냈으면 하나만(R224-7)
            key = ' '.join(str(c.get('explanation') or '').split())
            if key not in told:
                told.add(key)
                changes.append(c)
        cap = int(measured.get('ink:leagueChanges') or LEAGUE_CHANGES_MAX)
        shown = changes[:cap]
        if len(shown) < len(written):
            self.not_used['league_monthly'] = f'연애리그 — 변동 해설 {len(written)}개 중 {len(shown)}개 실음'
        for c in shown:
            self.say('leagueChange', 'league_monthly.statChanges', c['explanation'])
        compact = sum(len(str(c['explanation'])) for c in shown) > LEAGUE_COMPACT_CHARS or bool(measured.get('ink:leagueCompact'))
        span = f'{labels[0]} → {labels[-1]}' if rows else ''
        note = ''
        if rows:
            j = lambda w: '과' if has_final(w) else '와'  # noqa: E731
            note = ('첫 호라 지난 호와 견준 값은 없습니다. ' if self.ordinal == 1 else '') + f'이 호의 ▲▼는 {self.m}월 {labels[0]}{j(labels[0])} {labels[-1]}를 견준 값입니다.'
        if not shown:   # 해설이 없으면 "왜 움직였나"의 제목도(견준 값의 설명도 없으면 단째)
            drops.append(('p31.063', 1 if note else 2))
        head = f'{self.m}월 · {count}주' if month else rep.get('weekLabel')
        view = _views(corner, {**p, 'statBreakdown': rows, 'statChanges': shown, 'matchReport': {**rep, 'weekLabel': f'{head} · 두 사람의 대화' if head else ''}})
        out.append(self.page('league-report', view, ('compact' if compact else 'regular',), 'league_monthly', sid=rid, pairBars=pair_bars, drops=drops, league={
            'sectionNo': ['01', '02'], 'breakdownHead': f'무엇이 움직였나 · {span}' if span else '무엇이 움직였나', 'compareNote': note}))
        self.toc_league = f'선수 카드 · 매치 리포트 {shown_items}항목'
        return out

    def _week_label(self, label: Any) -> str:
        m = re.search(r'(\d)주차$', str(label or ''))
        return WEEK_KO[int(m.group(1))] if m and 1 <= int(m.group(1)) <= 6 else str(label or '')

    # -- 어깨너머 · 협찬 -------------------------------------------------------

    def over_pages(self) -> list:
        p = self.payload('over_shoulder')
        cells = {str(c.get('key')): c for c in (as_dict(x) for x in as_list(p.get('cells')))}
        week, hours = as_list(p.get('weekday')), as_list(p.get('photoHours'))
        chart = charts.weekday_bars(week) if week else None
        if chart is None or len(hours) != 7:
            self.missing.append(('over_shoulder', MISSING['over_shoulder']))
            return []
        pct = lambda k: str(cells.get(k, {}).get('valueText') or '').rstrip('%')  # noqa: E731
        top = max(range(7), key=lambda i: week[i])
        nums = [h for h in hours if isinstance(h, (int, float)) and not isinstance(h, bool)]
        names = ('아침 6–9시', '오전 9시–낮 12시', '낮 12–3시', '오후 3–6시', '저녁 6–9시', '밤 9시–자정', '새벽 0–6시')
        best = max((i for i in range(7) if hours[i] in nums), key=lambda i: hours[i])
        scale = max(30, max(nums))
        gone = [name.split(' ')[0] for name, h in zip(names, hours) if h not in nums]
        cut = ' · '.join(gone)
        ratio = {k: _number(pct(k)) for k in ('date_photo', 'date_memo', 'setlog_couples')}
        often = None if ratio['date_photo'] is None else int(ratio['date_photo'] / 10 + 0.5)
        swap = {} if often is None else {'p33.024': [(OVER_OFTEN, f' 열 번 중 {count_ko(often)} 번은 사진이 남았습니다.' if 1 <= often <= 9 else '')]}   # R219-4
        if ratio['date_memo'] is not None and not (ratio['date_photo'] is not None and ratio['date_memo'] < ratio['date_photo']):
            swap['p33.027'] = [(OVER_RARER, '')]
        # 20쌍에 못 미쳐 값이 없는 비율은 큰 숫자의 칸과 설명을 통째로 뺀다
        drops = [x for key, xs in (('date_photo', (('p33.010', 1), ('p33.022', 2))), ('date_memo', (('p33.014', 1), ('p33.025', 2))), ('setlog_couples', (('p33.018', 1), ('p33.034', 2)))) if ratio[key] is None for x in xs]
        if len(drops) == 6:
            drops.append(('p33.009', 1))
        sid = {'p33.004': f'{gf.MONTHS_EN_UPPER[self.m - 1]} {self.y}', 'p33.007': [f'{self.m}월, 활성 커플 ', None],
               'p33.010': '01', 'p33.011': pct('date_photo'), 'p33.014': '02', 'p33.015': pct('date_memo'), 'p33.018': '05', 'p33.019': pct('setlog_couples'),
               'p33.022': '01', 'p33.025': '02', 'p33.028': '03', 'p33.031': '04', 'p33.034': '05', 'p33.037': '03', 'p33.040': '04',
               'p33.030': f'{self.m}월에 오간 대화를 요일별로 나눈 분포입니다. {WEEKDAYS[top]}요일이 {week[top]}%로 가장 많았습니다.',
               'p33.033': f'하루를 {"여섯" if hours[6] is None else "일곱"} 칸으로 나눠 사진이 찍힌 시각을 셌습니다. {names[best]}가 가장 많았습니다.',
               'p33.064': f'— {cut} 칸은 20쌍에 못 미쳐 지웠습니다' if cut else '',
               'p33.065': f"근거 — {self.m}월 1–{self.last.day}일 · 활성 커플 {p.get('activeCouplesText')} · 칸마다 20쌍 이상 · 모두 비율과 분포 · 다른 커플의 글 · 사진 · 잡지와 순위는 싣지 않습니다"}
        cells_of = {s: h if h in nums else None for s, h in zip(('p33.045', 'p33.048', 'p33.051', 'p33.054', 'p33.057', 'p33.060', 'p33.063'), hours)}
        self.toc_over = f'다른 커플들의 기록 · 익명 집계 {len(cells)}개'
        c = self.r['over_shoulder']
        return [self.page('over-opener', c, (), 'over_shoulder'),
                self.page('over-stats', c, (), 'over_shoulder', sid=sid, hours=(cells_of, scale), swap=swap, drops=drops, charts={'p33.002': chart}, os={'activeCouplesText': re.sub(r'쌍$', '', str(p.get('activeCouplesText') or ''))})]

    def sponsor_pages(self) -> list:
        """⑤ 0곳이면 지면 0 · 4곳 이하는 1쪽 · 그 위는 2쪽(5 + 나머지). 지금 저장된 한 곳(brand · headline · body)은 첫 자리에 놓는다."""
        p = self.payload('sponsored')
        items = [as_dict(x) for x in as_list(p.get('sponsors'))]
        if not items and not is_blank(p.get('brand')):
            items = [{'name': p.get('brand'), 'body': '\n'.join(str(p[k]) for k in ('headline', 'body') if not is_blank(p.get(k)))}]
        items = [x for x in items if not is_blank(x.get('name'))]
        if not items:
            return []
        if len(items) > SPONSOR_FIRST + SPONSOR_MORE:
            raise InkComposeError(f'협찬이 {len(items)}곳 - 틀은 {SPONSOR_FIRST + SPONSOR_MORE}곳까지다')
        extra = '' if is_blank(p.get('monthLine')) else str(p['monthLine']).strip()
        out = []
        for stem, chunk, prefix, icons in (('sponsored', items[:SPONSOR_FIRST], 'p34', ((0, 1), (1, 2), (4, 3), (2, 4), (3, 5))),
                                           ('sponsored-more', items[SPONSOR_FIRST:], 'p35', ((0, 1), (1, 2), (2, 3), (3, 4), (4, 5)))):
            if not chunk:
                continue
            view = _views(self.r['sponsored'], {**p, 'sponsors': chunk})
            tags = {k: ' · '.join(str(y) for y in (x.get('category'), x.get('area')) if y) for k, x in enumerate(chunk)}
            at = (('p34.018', 0), ('p34.025', 1), ('p34.032', 4), ('p34.039', 2), ('p34.046', 3)) if prefix == 'p34' else (
                ('p35.016', 0), ('p35.023', 1), ('p35.030', 2), ('p35.037', 3), ('p35.044', 4))
            sid = {s: tags.get(k, '') for s, k in at}
            words = [x.get('word') or '' for x in chunk if x.get('word')]
            logos = [as_dict(x.get('logo')).get('path') for x in chunk]
            self.sponsor_media += [x for k, _ in icons for x in logos[k:k + 1] if x]
            svg = {f'{prefix}.{n:03d}': logo_svg(logos[k]) if k < len(chunk) else None for k, n in icons}
            svg = {s_: v for (s_, v), (k, _n) in zip(svg.items(), icons) if k >= len(chunk) or chunk[k].get('icon') != 'template'}   # 'template' = 틀의 견본 그림 그대로(시험 권만)
            # 틀의 고정 글자 가운데 그달 협찬에 달린 것 - 34쪽 둘째 문장은 운영자가 적었을 때만(R219-5) · 35쪽의 수는 두 면에 실린 곳 전부
            swap = {'p35.047': [('열 곳은', f'{count_ko(len(items))} 곳은')]} if prefix == 'p35' else {'p34.009': [(SPONSOR_KINDS, f' {extra}' if extra else '')]}
            out.append(self.page(stem, view, (), 'sponsored', sid=sid, charts=svg, swap=swap, sponsor={'words': words + [''] * 4}))
        self.toc_sponsor = f'{count_ko(len(items))} 곳'
        return out

    # -- 부록 · 다음 달 · 정오 · 뒤표지 ------------------------------------------

    def next_month(self) -> Optional[tuple]:
        cal = as_dict(self.appendix.get('calendar'))
        m = re.match(r'^(\d{4})-(\d{2})', str(cal.get('month') or as_dict(self.appendix.get('nextMonth')).get('month') or ''))
        return (int(m.group(1)), int(m.group(2))) if m else None

    def milestones_in(self, y: int, m: int) -> list:
        """그 달의 기념일 [(날, 이름)] - 저장된 표식 + 사귄 날에서 센 100일 · 해 단위. 같은 날 같은 이름은 한 번."""
        out = {}
        marks = as_list(as_dict(self.appendix.get('calendar')).get('marks')) + as_list(as_dict(self.appendix.get('nextMonth')).get('milestones'))
        for x in marks:
            d = day_of(as_dict(x).get('date'))
            if d and (d.year, d.month) == (y, m) and x.get('label'):
                out[(d, str(x['label']))] = True
        if self.start:
            for d, label in ical.milestones(self.start, _dt.date(y, m, 1), ical.month_end(y, m)):
                out[(d, label)] = True
        return sorted(out)

    def calendar_page(self) -> list:
        nx = self.next_month()
        if 'appendix' not in self.r or nx is None:
            return []
        y, m = nx
        first, last = _dt.date(y, m, 1), ical.month_end(y, m)
        hol = ical.holidays_in(y, m)
        miles = self.milestones_in(y, m)
        cells: list = [{'day': '', 'holiday': '', 'dayCount': '', 'mark': ''} for _ in range(first.weekday())]
        d = first
        while d <= last:
            n = self.day_no(d)
            cells.append({'day': str(d.day), 'holiday': hol.get(d, ''), 'dayCount': f'{n}일' if n else '',
                          'mark': '●' if d in hol or any(x[0] == d for x in miles) else ''})
            d += _dt.timedelta(days=1)
        while len(cells) % 7:
            cells.append({'day': '', 'holiday': '', 'dayCount': '', 'mark': ''})
        a, z = self.day_no(first), self.day_no(last)
        lead = (f'날짜마다 두 사람이 함께한 날수를 작게 적어 두었습니다. {m}월 1일은 {a}일째, 마지막 날은 {z}일째입니다. ' if a and z else '') + '잘라서 책상 위에 세워 두어도 좋습니다.'
        calendar_key, photo = self.slot('calendar', [self.month_pool])
        when = self.date_text(photo) if photo else ''
        run = ical.holiday_line(y, m)
        if not ical.known(y):
            run = ''
        nexts = [ical.next_holiday_line(last)] + ([self._next_milestone(last)] if self.start else [])
        mile = ' · '.join(f'{md(x)} {lab}' for x, lab in miles) or (f'{m}월에는 100일 단위 · 해 단위 기념일이 없습니다' if self.start else '')
        en = gf.MONTHS_EN_UPPER[m - 1]
        self.calendar_used = 1 if photo else 0
        return [self.page('appendix-calendar', self.r['appendix'], (), 'appendix',
                          sid={'p36.002': 'APPENDIX — 부록', 'p36.003': f'{en} {y}', 'p36.004': f'다음 달,\n{m}월의 달력', 'p36.006': en,
                               'p36.009': when, 'p36.010': self.place_line(photo) if photo else ''},
                          calendar={'monthNum': f'{m:02d}', 'monthEn': en, 'yearText': str(y), 'leadLine': lead,
                                    'photo': photo,
                                    'holidayLine': run, 'milestoneLine': mile, 'nextLine': ' · '.join(x for x in nexts if x),
                                    'weeks': [{'days': cells[i:i + 7]} for i in range(0, len(cells), 7)]}, _slots=[calendar_key], **self.cap_label(photo))]

    def _next_milestone(self, after: _dt.date, sep: str = ' ') -> str:
        """`after` 뒤에 처음 오는 100일 · 해 단위 날. 지면이 적는 해(`after`의 해)와 다르면 연도를 붙인다."""
        found = ical.milestones(self.start, after + _dt.timedelta(days=1), max(after, self.start) + _dt.timedelta(days=100)) if self.start else []
        if not found:
            return ''
        d, label = found[0]
        return f"{f'{d.year}년 ' if d.year != after.year else ''}{md(d)}{sep}{label}"

    def postcard_page(self) -> list:
        if 'appendix' not in self.r:
            return []
        one_key, one = self.slot('postcard-1', [self.card_pool])
        two_key, two = self.slot('postcard-2', [self.card_pool], after=one_key)
        two = '' if two == one else two
        keys, cards = [one_key, two_key], [x for x in (one, two) if x]
        if not cards:
            return []
        view = [{'path': x, 'dateText': self.date_text(x), 'place': (self.meta.get(x) or {}).get('place') or ''} for x in cards]
        self.postcards_used = len(view)
        lead = f'이달에 남긴 사진 {count_ko(len(view))} 장을 엽서로 만들었습니다. 점선을 따라 오려, 뒷면에 한 줄 적어 서로에게 건네 보세요.'
        return [self.page('appendix-postcards', self.r['appendix'], (), 'appendix', appendix={'leadLine': lead, 'postcards': view}, _slots=keys)]

    def next_page(self) -> list:
        """다음 달 - 기념일이 없는 달에도 싣는다(R210-3 · 저장된 `nextMonth`가 비어도 달은 부록 달력에서). 사귄 날을 모르면 기념일을 세지 않는다."""
        nm = as_dict(self.appendix.get('nextMonth'))
        nx = self.next_month()
        if nx is None:
            return []
        y, m = nx
        first, last = _dt.date(y, m, 1), ical.month_end(y, m)
        hol, miles = ical.holidays_in(y, m), self.milestones_in(y, m)
        days: dict = {}
        for d, name in hol.items():
            days.setdefault(d, []).append(name)
        for d, label in miles:
            days.setdefault(d, []).append(label)
        monday, mondays = month_mondays(y, m)
        fixed = {monday, last}   # 늘 적는 두 줄 - 남는 줄에 공휴일 · 기념일을 앞에서부터
        rows = []
        for d in sorted(fixed | set(sorted(set(days) - fixed)[:NEXT_ROWS_MAX - len(fixed)])):
            words = days.get(d, []) + ([f'{m}월의 마지막 날'] if d == last else [])
            n = self.day_no(d)
            if n and words and not any(w == f'{n}일' for w in words):
                words.append(f'{n}일째')
            if d == monday:
                words.append(f'우리 사이 첫 질문 · 월요일마다 {mondays}번')
            rows.append({'dateText': f'{d:%m.%d} {weekday_ko(d)}', 'label': ' · '.join(words)})
        sundays = sum(1 for k in range(last.day) if (first + _dt.timedelta(days=k)).weekday() == 6)
        opening = [{'text': str(as_dict(x).get('text') or x)} for x in as_list(nm.get('openingCorners')) if x] or ([{'text': NEXT_NO_GUEST}] if self.start and not miles else [])
        nxt = self._next_milestone(last, ' · ')
        self.toc_next = f"{m}월 · {last.day}일 · " + (f'기념일 {len(miles)}번' if miles else '기념일 없음' if self.start else '날짜와 공휴일')
        corner = _views(self.r.get('appendix'), {'milestones': [{'label': f'{md(d)} · {lab}'} for d, lab in miles], 'openingCorners': opening})
        return [self.page('next', corner, (), 'next_month', next={
            'yearMonthLine': f'{y}년 {m}월,', 'monthLine': f'{m}월 · {last.day}일 · 일요일 {sundays}번', 'dates': rows,
            'milestoneHead': f'관계 기념일 {len(miles)}번' if miles or self.start else '', 'milestoneNote': f'{m}월에는 100일 단위 · 해 단위\n기념일이 없습니다' if not miles and self.start else '',
            'nextMilestoneLine': f'다음 기념일 · {nxt}' if nxt else '', 'openingHead': f'{m}월에 열리는 것' if opening else ''})]

    def errata_rows(self) -> list:
        c = as_dict(self.appendix.get('colophon'))
        return [{'where': as_dict(e).get('where') or '', 'text': as_dict(e).get('text')} for e in as_list(c.get('errata')) if as_dict(e).get('text')]

    def errata_page(self) -> list:
        """정오 - 6건 이상이거나 300자(쪽 이름 포함)를 넘으면 `long`, 1,850자를 넘으면 줄이지 않고 호를 멈춘다(R212-5). 첫 호와 0건은 늘 `normal`."""
        rows = self.errata_rows()
        size = sum(len(str(x['where'])) + len(str(x['text'])) for x in rows)
        if size > ERRATA_CHARS_MAX:
            raise InkComposeError(f'정오가 {size}자 - 한도 {ERRATA_CHARS_MAX}자를 넘는다. 정오는 줄이거나 빼지 않는다(운영자가 나눠 적는다)')
        is_long = self.ordinal > 1 and bool(rows) and (len(rows) >= ERRATA_LONG_ROWS or size > ERRATA_LONG_CHARS or bool(measured.get('ink:errataLong')))
        first = f'이번 {self.m}월호는 두 사람의 첫 호라, 바로잡을 지난 호가 없습니다.' if self.ordinal == 1 else ''
        return [self.page('colophon-errata', _views(self.r.get('appendix'), {'errata': rows}), ('long' if is_long else 'normal',), 'colophon', errata={'firstIssueLine': first}, _first=self.ordinal == 1)]

    def back_page(self, headline: str) -> Any:
        a, bb = self.names
        crossed = [lab for d, lab in (ical.milestones(self.start, self.first, self.last) if self.start else [])]
        if headline and crossed:
            word = crossed[-1]
            closing = f"{headline},\n두 사람은 {word}{'을' if has_final(word) else '를'} 지났습니다."
        else:
            closing = headline or f'{self.m}월의 온도를\n여기에 두고 갑니다'
        self.say('fixedFrame', '@back.closing', closing.replace('\n', ' '))
        versions = []
        v = as_dict(self.payload('love_dna').get('score')).get('coeffVersion')
        if v:
            versions.append(f'일치율 {v}')
        lv = self.payload('league_monthly').get('coeffVersion') or self.payload('league_monthly').get('version')
        if lv:
            versions.append(f'연애리그 {lv}')
        period = (f'{self.y}년 {self.m}월 {self.first.day}일 – {self.last.day}일' if self.first.month == self.last.month
                  else f'{self.first.year}년 {md(self.first)} – {md(self.last)}')
        lines = [f'{self.m}월호 · {period}', f"글 · {', '.join(n for n in (a, bb) if n)} · 정리 · 온도록", '사진 · 두 사람의 기록', '펴낸 곳 · 온도록',
                 *([f"계산의 판 · {' · '.join(versions)}"] if versions else []), TYPESET]
        return self.page('back', None, (), sid={'p40.007': ' · '.join(self.roman(n) or n for n in (a, bb) if n), 'p40.008': '\n'.join(lines)}, back={'closing': closing})

    # -- 발행 노트 -------------------------------------------------------------

    def photo_counts(self, shown: set) -> tuple:
        """(모은 사진, 실은 사진) - 실은 사진 = ink 지면에 놓인 서로 다른 사진(두 지면에 실려도 하나 · 다시 부른 옛 데이트의 사진은 이달 것이 아니라 뺀다).
        각자의 하루 사진은 따로 저장돼(`entry_type = 'setlog'`) 호의 사진 수(`collect_materials`)에 없다 - 지면에는 놓이므로 모은 쪽에도 더한다."""
        paths = lambda arts: {p['path'] for a in arts for s in as_list(a.get('stops')) for p in valid_photos(as_dict(s))}  # noqa: E731
        now = paths(self.period_articles)
        used = shown - (paths(self.articles) - now)
        stored = [as_dict(e) for c in as_list(self.payload('offline_setlog').get('columns')) for e in as_list(as_dict(c).get('entries'))]
        no_photo = sum(1 for e in stored if not as_dict(e.get('photo')).get('path'))
        setlog = max(int(as_dict(self.nm.get('setlog')).get('entries') or 0), len(stored)) - no_photo
        photos = self.b.materials.get('photos')
        return (int(photos) + setlog if photos else len(now | used)), len(used)

    def note_values(self, shown: set) -> dict:
        """마지막 짜임에서 센다(⑫). 코너당 한 줄 · 10줄(R166-3 - `compose.fit_note_lists`)."""
        import compose as c
        self.guest_note()
        mat = self.b.materials
        printed = [x['article'] for x in self.printed_dates]
        in_period = [a for a in printed if a in self.period_articles]

        def row(label: str, collected: int, used: int, unit: str, **extra: Any) -> dict:
            if used > collected:
                raise InkComposeError(f'발행 노트 {label} - 실은 수({used})가 모은 수({collected})보다 많다')
            return {'label': label, 'collected': str(collected), 'unit': unit, 'used': str(used), **extra}

        photos_all, photos_used = self.photo_counts(shown)
        rows, vols = [], []
        n_dates, n_memos = int(mat.get('dates') or 0), int(mat.get('memos') or 0)
        if n_dates:
            rows.append(row('데이트', n_dates, len(in_period), '번'))
        if n_memos:
            rows.append(row('메모', n_memos, self.memos_used, '개'))
        pers = as_dict(self.nm.get('personality'))
        if pers:
            have = sum(1 for k in ('a', 'b') if pers.get(k) is True)
            rows.append(row('성격 정보', have, have if ('love_dna' in self.shown_corners or 'rough_guess' in self.shown_corners) else 0, '명'))
        entries = int(as_dict(self.nm.get('setlog')).get('entries') or 0)
        if getattr(self, 'setlog_total', 0) or entries:
            rows.append(row('각자의 하루', max(entries, getattr(self, 'setlog_total', 0)), getattr(self, 'setlog_used', 0), '건'))
        if getattr(self, 'guest_total', 0):
            rows.append(row('게스트 글', self.guest_total, self.guest_used, '개'))
        cards, cal = getattr(self, 'postcards_used', 0), getattr(self, 'calendar_used', 0)
        if 'appendix' in self.r and self.nm.get('photosCollected') is not None and (cards or cal):
            two = {'used2Sep': '·', 'used2Pre': '달력', 'used2': str(cal), 'unit2': '장'} if cards and cal else {}
            rows.append(row('부록 사진', int(self.nm['photosCollected']), cards or cal, '장', usedPre='엽서' if cards else '달력', **two))
        if photos_all:
            twice = {'usedPre': f'다시 실은 사진 {self.twice}장 · 서로 다른'} if self.twice else {}
            vols.append(row('사진', photos_all, photos_used, '장', **twice))
        if mat.get('messages'):
            vols.append(row('대화', int(mat['messages']), len({*getattr(self, 'sweet_ids', ()), *getattr(self, 'month_quotes', ())}), '개', usedPre='인용'))
        answers = max(self.iv_all, int(as_dict(self.nm.get('interview')).get('answersCollected') or 0))   # R211-4 - 한 사람만 답한 회차의 답도 모은 수(없던 호는 지금 셈)
        if answers:
            vols.append(row('우리 사이 답', answers, self.iv_used, '개'))
        lg = as_dict(self.nm.get('league'))
        if lg:
            chat = int(lg.get('chatWeekCount') or 0)
            vols.append(row('대화가 오간 주', chat, chat if 'league_monthly' in self.shown_corners and lg.get('chatApplied') is True else 0, '주',
                            collectedPre=f"{int(lg.get('weekCount') or 0)}주 중", usedPre='관측'))
        lines = []
        if printed and n_dates:
            rest = [a for a in self.period_articles if a not in in_period]
            places = {place_label(as_dict(s)) for a in rest for s in as_list(a.get('stops'))} - {UNNAMED_PLACE}
            stops = sum(x['droppedStops'] for x in self.printed_dates)
            pics = photos_all - photos_used
            parts = [(n_dates - len(in_period), '데이트 {}'), (pics, '사진 {}장'), (max(n_memos - self.memos_used, self.memos_left), '메모 {}개'), (len(places), '장소 {}곳'), (stops, '정류장 {}곳')]
            kinds = [f.format(v) for v, f in parts if v > 0]
            if kinds:
                lines.append(f"데이트 아카이브 — 싣지 않은 {' · '.join(kinds)}")
        for t in ('sweet_words', 'offline_setlog', 'couple_interview', 'special_guest', 'league_monthly'):
            if t in self.not_used:
                lines.append(self.not_used[t])
        lines += self.reduced_line
        note = {'materials': rows, 'volumes': vols, 'notUsed': lines, 'emptyCorners': self.empty_lines(c), 'aiNotice': AI_NOTICE.format(period=f'{md(self.first)} ~ {md(self.last)}')}
        note['emptyCorners'] = c.fit_note_lists(note)
        return note

    def empty_lines(self, c: Any) -> list:
        """빠진 코너 - 코너당 한 줄. 이유 글자는 지금 판이 쓰는 것 그대로. 필드가 없어 서지 못한 코너도 한 줄(협찬 0곳은 줄 0)."""
        b, out = self.b, []
        for t in c.CORNER_ORDER:
            row = b.corner_rows.get(t)
            if row is not None and t not in self.shown_corners:
                why = c.SKIP_REASON_KO.get((t, row.get('skip_reason'))) if row.get('status') == 'skipped' else None
                out.append(f'{c.CORNER_LABELS[t]} — {why or c.SKIP_REASON_OTHER}')
        out += participation20.empty_lines(b)
        gone = [t for t, _ in self.missing]
        if 'special_guest' in gone:
            out.append(f'특별 게스트 — {c.SKIP_REASON_OTHER}')
        else:
            out += outside20.empty_lines(b, (outside20.GUEST_TYPE,))
        pers = as_dict(self.nm.get('personality'))
        both = pers.get('a') is True and pers.get('b') is True
        for t in ('love_dna', 'rough_guess'):
            row = b.corner_rows.get(t)
            if row is None or t in self.r:
                continue
            why = None
            if row.get('status') == 'skipped':
                why = c.SKIP20_NO_PERSONALITY if not both else (c.SKIP20_LITTLE_CHAT if t == 'rough_guess' else None)
            out.append(f'{c.LABELS20[t][0]} — {why or c.SKIP_REASON_OTHER}')
        out += league20.empty_line(b, self.appendix, c.SKIP20_NO_PERSONALITY, c.SKIP_REASON_OTHER)
        if 'over_shoulder' in gone:
            out.append(f'어깨너머 — {c.SKIP_REASON_OTHER}')
        else:
            out += outside20.empty_lines(b, (outside20.OVER_SHOULDER_TYPE,))
        return out


def _number(text: Any) -> Optional[float]:
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def _s(v: Any) -> str:
    return '' if v is None else f'{v:g}' if isinstance(v, float) else str(v)


# ---------------------------------------------------------------------------
# 한 권
# ---------------------------------------------------------------------------

PLACE_ROUNDS = 3


def compose_ink(b: Any) -> Any:
    """`compose._Builder` 하나로 ink 호를 짠다. 결과는 `compose.Composition`.
    사진 배치와 지면 짜기가 서로를 바꾼다(빈 자리 때문에 면이 빠지면 쪽 짝이 바뀐다) - 같은 배치가 나올 때까지, 많아야 세 번."""
    book = placing.current()
    k, out = _compose_round(b, book, {}, False)
    board = None
    for n in range(1, PLACE_ROUNDS + 1):
        sides = {key: p.side for p in out.pages if p.stem != 'contents' for key in p.computed.get('_slots', ())}
        info = {path: {'day': k.photo_day(path), 'minute': k.photo_minute(path), 'place': as_dict(k.meta.get(path)).get('place'), 'size': as_dict(k.meta.get(path)).get('size')}
                for w in k.wants for t in w.tiers for path in t}
        fresh = book.place(k.wants, sides, info)
        if board is not None and fresh.decided() == board.decided():
            break
        board = fresh
        k, out = _compose_round(b, book, board.decided(), n == PLACE_ROUNDS)
    _place_on_pages(k, out, board, info)
    return out


def _place_on_pages(k: InkIssue, out: Any, board: Any, info: dict) -> None:
    """자르는 위치를 지면에 넘기고, `placement.json`에 적을 줄과 운영 기록(수와 종류만)을 만든다."""
    slots, skips = [], 0
    for page in out.pages:
        crops = {}
        for key in page.computed.get('_slots', ()):
            pick = board.picks.get(key)
            if pick is None:
                continue
            crops[pick.path] = (pick.x, pick.y)
            photo = board.photos[pick.path]
            if key == 'cover' and page.stem == 'cover-photo':
                page.computed['_coverRect'] = placing.cover_rect(photo, pick.x, pick.y)
            if key != 'cover' or page.stem == 'cover-photo':
                skips += bool((photo.read or {}).get('skip'))
                slots.append({'slot': key, 'photo': pick.path, 'x': pick.x, 'y': pick.y, 'label': k.photo_label(pick.path) if page.stem.startswith('tm-story') or page.computed.get('_capLabel') else ''})
        page.computed['_crops'] = crops
    out.placement = slots
    out.board = board   # 보고용(메모리) - 파일에 적지 않는다
    placed = {s['slot'] for s in slots}
    out.report['ink']['placement'] = {
        'consent': k.book.consent, 'placed': len(slots), 'empty': [{'slot': x, 'why': board.empty.get(x, ['none'])} for w in k.wants for x in (w.key, w.second) if x and x not in placed],
        'under150': sum(1 for s in slots if board.picks[s['slot']].small), 'skipShown': skips, 'coverReused': bool(board.picks.get('cover') and board.picks['cover'].reused)}


def _compose_round(b: Any, book: Any, placed: dict, last: bool) -> tuple:
    import compose as c
    k = InkIssue(b, c.PageSpec, book, placed, last)
    k.pick_dates()
    ready = [t for t in k.r if t not in ('appendix', 'photo_break', 'next_month', 'colophon', 'publication_note')]
    if not ready:
        raise InkComposeError('ready 코너가 없어 지면을 만들지 않는다')

    b.da = {'articles': k.articles, 'fi': k.articles.index(k.lead) if k.lead else 0}

    def build(second: bool, setlog_max: int = 4, iv_max: int = IV_MAX_PAGES, date_short: bool = False) -> dict:
        """코너마다 지면을 새로 짠다(쪽 수 · 사진 · 노트의 수가 늘 같은 짜임에서 나오게)."""
        b.shown.clear()
        b.sentences.clear()
        k.originals.clear()
        k.wants.clear()
        k.__dict__.update(memos_used=0, memos_left=0, memo_pairs=0, printed_dates=[], missing=[], not_used={}, variants={})
        for name in ('setlog_total', 'setlog_used', 'guest_total', 'guest_used', 'iv_all', 'iv_used', 'sweet_used', 'postcards_used', 'calendar_used'):
            k.__dict__[name] = 0
        k.sponsor_media = []
        k.slot('cover', [k.month_pool])
        parts: dict = {}
        if k.lead:
            parts['date_archive'] = k.date_pages(k.lead, 1, date_short)
            if second and k.second:
                parts['date_archive'] += k.date_pages(k.second, 2)
        for t, fn in (('sweet_words', k.sweet_pages), ('this_month', k.month_pages), ('offline_setlog', lambda: k.setlog_pages(setlog_max)),
                      ('couple_interview', lambda: k.interview_pages(iv_max)), ('special_guest', k.guest_pages), ('love_dna', k.dna_pages), ('rough_guess', k.rough_pages),
                      ('league_monthly', k.league_pages), ('over_shoulder', k.over_pages), ('sponsored', k.sponsor_pages)):
            if t in k.r:
                parts[t] = fn()
        parts['calendar'] = k.calendar_page()
        parts['postcards'] = k.postcard_page()
        parts['next_month'] = k.next_page()
        parts['colophon'] = k.errata_page()
        return {t: v for t, v in parts.items() if v}

    days = k.day_no(k.last)
    crossed = ical.milestones(k.start, k.first, k.last) if k.start else []
    number = int(re.sub(r'\D', '', crossed[-1][1])) if crossed and crossed[-1][1].endswith('일') else days
    digits = len(str(number)) if number else 0

    def plan_of(parts: dict) -> Any:
        fixed = 4 + sum(len(v) for t, v in parts.items() if t not in ('colophon', 'next_month', 'postcards', 'offline_setlog', 'couple_interview', 'date_archive'))
        n = lambda t: len(parts.get(t, []))  # noqa: E731
        first_date = n('date_archive') if not k.second or len(k.printed_dates) < 2 else 2
        extra = n('date_archive') - first_date
        return page_plan.plan_ink(fixed + extra, {
            'break_love': 1, 'break_days': 1 if 1 <= digits <= 4 else 0, 'colophon': n('colophon'), 'next_month': n('next_month'), 'postcards': n('postcards'),
            'each_day': n('offline_setlog'), 'between_us': n('couple_interview'), 'date_archive': first_date}, keep_colophon=bool(k.errata_rows()))

    parts = build(False)
    plan = plan_of(parts)
    second = False
    if plan.total < SECOND_DATE_UNDER and k.second:   # ⑯ 얇은 호만 - 둘째 데이트를 더하고 쪽 수 · 목차 · 노트를 다시 센다
        second = True
        parts = build(True)
        plan = plan_of(parts)
    now = plan.parts
    if plan.over:
        raise InkComposeError(f"본지가 {page_plan.cap_for(INK_THEME)}쪽을 {plan.over}쪽 넘는다 - 줄이는 순서를 다 써도 넘는다")
    trimmed = {t: x for t, x in (('offline_setlog', 'each_day'), ('couple_interview', 'between_us'), ('date_archive', 'date_archive')) if now[x] < len(parts.get(t, [])) and not (t == 'date_archive' and second)}
    if trimmed:
        parts = build(second, 2 if 'offline_setlog' in trimmed else 4, now['between_us'] if 'couple_interview' in trimmed else IV_MAX_PAGES, 'date_archive' in trimmed)
    for t, x in (('next_month', 'next_month'), ('postcards', 'postcards'), ('colophon', 'colophon')):
        if now[x] == 0 and t in parts:
            parts.pop(t)
            if t == 'postcards':
                k.postcards_used = 0
                k.wants[:] = [w for w in k.wants if not w.id.startswith('postcard-')]
    k.shown_corners = set(parts)
    cover = k.at('cover', next((w.tiers[0] for w in k.wants if w.id == 'cover'), []))

    steps = list(plan.reductions)
    padded = padded_days = False
    drawn = 4 + sum(len(v) for v in parts.values()) + now['break_love'] + now['break_days']   # 줄여 다시 짠 권은 계획보다 얇을 수 있다 - 실제 면으로 센다
    if pads_with_love(drawn, now['break_love'] > 0, 'this_month' in parts):
        padded = True
        drawn += 1
        steps = [x for x in steps if x != 'break_love']
    elif pads_with_days(drawn, now['break_love'] > 0, now['break_days'] > 0, digits):
        padded_days = True
        drawn += 1
        steps = [x for x in steps if x != 'break_days']
    love = [k.page('break-love', None, ())] if now['break_love'] or padded else []
    brk = [k.page('break-days', None, (f'd{4 if digits == 4 else 3}',), breakDays={'number': str(number)})] if now['break_days'] or padded_days else []

    # 차례(③) - 목차 줄이 있는 코너와 쉼 면
    order = [('date_archive', parts.get('date_archive')), ('sweet_words', parts.get('sweet_words')), ('this_month', parts.get('this_month')), (None, love),
             ('offline_setlog', parts.get('offline_setlog')), ('couple_interview', parts.get('couple_interview')), ('special_guest', parts.get('special_guest')), (None, brk),
             ('love_dna', parts.get('love_dna')), ('rough_guess', parts.get('rough_guess')), ('league_monthly', parts.get('league_monthly')),
             ('over_shoulder', parts.get('over_shoulder')), ('sponsored', parts.get('sponsored')),
             ('appendix', (parts.get('calendar') or []) + (parts.get('postcards') or [])), ('next_month', parts.get('next_month')), ('colophon', parts.get('colophon'))]
    if padded_days:
        order = move_days(order, 3)
    headline = as_dict(k.payload('this_month').get('theme')).get('headline') if 'this_month' in parts else None
    headline = headline if isinstance(headline, str) else ''
    contents = k.page('contents', None, ('with-photo' if cover else 'type-only',), cover={'photo': cover}, _slots=['cover'])
    pages = [k.page('cover-photo', None, (), cover={'photo': cover, 'headline': cover_title(headline.replace('\n', ' ').strip() or f'{k.m}월의 두 사람')}, _slots=['cover']),
             contents, k.page('note', None, ())]
    firsts: dict = {'publication_note': 3}
    for t, ps in order:
        if ps and t:
            firsts[t] = len(pages) + 1
        pages += ps or []
    pages.append(k.back_page(headline.replace('\n', ' ')))
    toc = _toc(k, parts, firsts, headline.replace('\n', ' '))
    contents.computed['sid'] = {'p02.010': str(len([t for t in firsts if t not in NOT_CORNERS]))}
    iv = _issue_values(k)
    for n, p in enumerate(pages, 1):
        p.side = gf.side_of(n)
        p.computed.update(issue=iv, page=f'{n:02d}', toc=toc)
    if len(pages) != drawn or (drawn != plan.total + padded + padded_days and not trimmed):
        raise InkComposeError(f'쪽 수가 계획과 다르다 ({len(pages)} != {plan.total})')
    k.reduced_line = _reduction_line(tuple(steps))
    # 실린 사진 - 마지막에 남은 지면의 자리에서만 센다. 목차는 표지와 같은 사진이라 따로 세지 않는다
    on = [(key, k.placed[key].path) for p in pages if p.stem != 'contents' for key in p.computed.get('_slots', ()) if k.placed.get(key)]
    b.shown[:] = list(dict.fromkeys(path for _key, path in on))
    k.twice = len(on) - len({path for _key, path in on})
    note = k.note_values(set(b.shown))
    pages[2].computed['note'] = note
    k.say('fixedFrame', '@note.aiNotice', note['aiNotice'])
    for p in pages:
        if p.stem in ('next', 'note', 'back', 'league-report', 'dna-match'):
            text = {x: v for x, v in p.computed.items() if x not in ('issue', 'toc')}
            found = c.promise_violations(' '.join(c.visible_strings(text)))
            if found:
                raise InkComposeError(f'약속 문장 금지 - {p.stem}: {found}')
    report = {**b.report, 'theme': b.theme, 'cover': 'cover-photo' if cover else 'cover-type', 'coverPhoto': cover or None, 'coverHeadlineFrom': 'theme.headline' if headline else 'none',
              'coverHeadlineUnsplit': headline, 'facts': None, 'pages': [{'n': i, 'stem': p.stem} for i, p in enumerate(pages, 1)], 'toc': toc,
              'quotePages': len(parts.get('sweet_words', [])), 'timelinePages': len(parts.get('date_archive', [])),
              'timelineDroppedStops': sum(x['droppedStops'] for x in k.printed_dates), 'omittedPlaces': 0,
              'absentCorners': [t for t in c.CORNER_ORDER if t in b.corner_rows and t not in parts], 'sentences': c._sentence_summary(b.sentences),
              'pagePlan': {'base': plan.base, 'total': len(pages), 'cap': page_plan.cap_for(INK_THEME), 'short': -len(pages) % page_plan.PAGE_MULTIPLE, 'multipleOf4': len(pages) % 4 == 0,
                           'reductions': steps},
              'ink': {'variants': k.variants, 'missing': [{'corner': t, 'why': w} for t, w in k.missing], 'datesPrinted': len(k.printed_dates),
                      'datesTotal': len(k.period_articles), 'secondDate': second, 'sweet': {'total': getattr(k, 'sweet_total', 0), 'used': k.sweet_used,
                                                                                          'heightDropped': int(measured.get('ink:sweet') or 0)}, 'issueOrdinal': k.ordinal}}
    out = c.Composition(pages, b.theme, list(b.shown), b.sentences, report)
    out.originals = list(k.originals)
    for p in out.pages:   # 같은 문장 찾기(`ink_text.drop_repeats`)가 두 사람 · 게스트의 원문은 보지 않는다
        p.computed['_people'] = out.originals
    out.memo_pairs = k.memo_pairs   # 한도 안의 둘째 메모가 있는 정류장 수 - 있으면 `ink_page.settle`이 면을 나눈 뒤 한 번 더 잰다
    out.sponsor_media = list(dict.fromkeys(k.sponsor_media))   # 협찬 로고 - 두 사람의 사진이 아니라 사진 수에 세지 않는다
    return k, out


def move_days(order: list, front: int) -> list:
    """R210-4 - 채워 넣은 `break-days`의 자리: 다정한 말들 뒤에서 이 면이 오른쪽(홀수 쪽 · 틀의 `data-native="R"`)에 놓이는 첫 코너 경계. 왼쪽 면 자리밖에 없으면 처음 자리.
    `break-love`와 맞붙는 자리는 쓰지 않는다. `front` = 앞에 이미 놓인 쪽 수(표지 · 차례 · 발행 노트)."""
    brk = next(ps for t, ps in order if t is None and ps and ps[0].stem == 'break-days')
    rest = [(t, ps) for t, ps in order if ps is not brk and ps]
    stem = lambda x: x[1][-1].stem if x else ''  # noqa: E731
    start = max([i + 1 for i, (t, _ps) in enumerate(rest) if t in ('date_archive', 'sweet_words')], default=0)
    stop = next((i for i, (t, _ps) in enumerate(rest) if t in ('appendix', 'next_month', 'colophon')), len(rest))
    spots = [i for i in range(start, stop + 1) if 'break-love' not in (stem(rest[i - 1] if i else None), stem(rest[i] if i < len(rest) else None))] or [stop]
    pages_before = lambda i: front + sum(len(ps) for _t, ps in rest[:i])  # noqa: E731
    at = next((i for i in spots if pages_before(i) % 2 == 0), spots[0])
    return rest[:at] + [(None, brk)] + rest[at:]


REDUCED = {'break_love': None, 'break_days': None, 'colophon': '정오 창구', 'next_month': '다음 달', 'postcards': '엽서', 'each_day': '각자의 하루', 'between_us': '우리 사이', 'date_archive': '함께한 하루'}


def _reduction_line(steps: tuple) -> list:
    """쪽 수에 맞추어 줄인 것 한 줄(R164-4 문구). 쉼 면은 두 사람의 기록이 아니라 적지 않는다."""
    from compose import REDUCTION_NOTE_HEAD
    names = list(dict.fromkeys(REDUCED[s] for s in steps if REDUCED[s]))
    return [f"{REDUCTION_NOTE_HEAD} — {' · '.join(names)}"] if names else []


def _issue_values(k: InkIssue) -> dict:
    band = f'{MONTHS_ABBR[k.m - 1]} {k.y}'
    return {'month': f'{k.m}월호', 'monthEn': band, 'seasonEn': SEASONS[k.m - 1], 'ordinalEn': ordinal_en(k.ordinal), 'footerBand': f'ONDOLOG — {band}',
            'monthDigits': list(f'{k.m:02d}'), 'barcodeDigits': [{'d': d} for d in f'{k.y}{k.m:02d}{k.ordinal:03d}'], 'names': [*k.names]}


NOT_CORNERS = ('publication_note', 'next_month', 'colophon')   # 목차 머리의 수는 코너만 센다 - 줄은 있어도 코너가 아닌 세 지면


def _toc(k: InkIssue, parts: dict, firsts: dict, headline: str) -> list:
    out = []

    def add(t: str, title: str, desc: str) -> None:
        if t in firsts:
            out.append({'page': f'{firsts[t]:02d}', 'title': title, 'desc': desc})

    n_stop = sum(x['stops'] for x in k.printed_dates)
    add('publication_note', '발행 노트', '이 호는 무엇으로 만들어졌나 · 재료')
    add('date_archive', '함께한 하루', f'데이트 아카이브 · {k.m}월의 하루 {len(k.printed_dates)}편 · 정류장 {n_stop}곳')
    add('sweet_words', '다정한 말들', f'인용 · 원문 그대로 · 다정한 말 {k.sweet_used}개')
    n_art = len(as_list(k.payload('this_month').get('articles')))
    add('this_month', '이달의 우리', ' · '.join(x for x in ('기사', headline, f'소기사 {n_art}편') if x))
    add('offline_setlog', '각자의 하루', getattr(k, 'toc_setlog', ''))
    add('couple_interview', '우리 사이', getattr(k, 'toc_iv', ''))
    add('special_guest', '특별 게스트', getattr(k, 'toc_guest', ''))
    add('love_dna', '두 사람의 결', getattr(k, 'toc_dna', ''))
    add('rough_guess', '어림짐작', getattr(k, 'toc_rough', ''))
    add('league_monthly', '연애리그', getattr(k, 'toc_league', ''))
    add('over_shoulder', '어깨너머', getattr(k, 'toc_over', ''))
    add('sponsored', '협찬', getattr(k, 'toc_sponsor', ''))
    nx = k.next_month()
    add('appendix', '부록', ' · '.join(x for x in (f'{nx[1]}월 달력' if nx and parts.get('calendar') else '', f'사진 엽서 {k.postcards_used}장' if parts.get('postcards') else '') if x))
    add('next_month', '다음 달', getattr(k, 'toc_next', ''))
    add('colophon', '정오', '바로잡습니다' if k.errata_rows() else '정정 창구')
    return out
