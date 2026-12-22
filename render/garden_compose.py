"""garden v3.1.0 지면 짜기 - 렌더러가 고르는 꼴 · 나누기 · 필드 둘 (위임 m20-h3b ② ④ ⑥ ⑦ · ROADMAP R184-5 · R185-3 · R185-4).

지금 판(v2.2.0) 길은 이 모듈을 부르지 않는다 - `compose`가 테마가 garden인 호에서만 부른다. 모두 순수 함수(같은 입력 -> 같은 출력) ·
값은 이미 실린 값에서만(지어내는 값 0) · 네트워크 · 파일 0. 높이는 `heights`(garden 표가 활성일 때)만 읽는다.

  quote_plan          다정한 말들 - 대화마다 한 면 · 꼴 one → compact → 그래도 넘치면 그 대화를 빼고 다음 후보(R185-4) · 짧은 말은 면마다 0 ~ 2줄
  split_timeline      타임라인 - 기사 첫 정류장 = lead(메모 줄 ≤ memoMaxLines) · 이어지는 정류장 = rows(정류장 + gap) · 면 첫 번호 --st0 · --ph0
  regions_of          장소 도식 - @da.places를 지역별로 묶은 @da.regions(이어진 같은 지역끼리 · 순서 그대로 · 좌표 0)
  scatter             기사 지역 흩뿌림 - 제목이 그 기사 지역 이름(2 ~ 4자)으로 시작하면 글자 목록 + 나머지 제목
  corners_line        목차 "N CORNERS + 1 SUPPLEMENT"(최종 목차 줄에서 셈 · 별지가 없으면 앞 조각만)
  by_with_date        표지 이 달의 말 "이름 · MM.DD"(그 말이 오간 대화의 날짜 · 없으면 이름만)
  topic_split         어림짐작 08 - 문장 끝 "N%쯤" 구절을 숫자 칸으로 옮겨 쓴다(값 그대로)
  num_variant         숫자 세 자리 이상 = num3
"""

from __future__ import annotations

import re
import sys
from typing import Any, Callable, Optional

sys.dont_write_bytecode = True

import heights  # noqa: E402

LEAD, ROWS = 'lead', 'rows'
LONG_QUOTE_NOTE = '한 면보다 긴 대화 {n}편은 싣지 않았습니다'   # R185-4 - 다정한 말들 노트 줄에 합친다(코너당 한 줄 · R165-1)
# 목차 줄 data-key(틀 `contents.html` 원 색) - corner_type -> 열쇠
TOC_KEYS = {'date_archive': 'date', 'sweet_words': 'sweet', 'this_month': 'month', 'love_dna': 'dna', 'rough_guess': 'guess',
            'appendix': 'appendix', 'next_month': 'next', 'colophon': 'colophon', 'offline_setlog': 'setlog', 'couple_interview': 'interview',
            'special_guest': 'guest', 'over_shoulder': 'os', 'sponsored': 'sponsor'}


class GardenComposeError(Exception):
    """garden 꼴로 짤 수 없다 - 호출부가 `ComposeError`로 바꿔 렌더를 멈춘다(R152-2)."""


# ---------------------------------------------------------------------------
# ⑦ 다정한 말들 (R185-4)
# ---------------------------------------------------------------------------

def quote_plan(turn_texts: list, n_subs: int) -> dict:
    """대화마다 턴 글자 목록 -> 면 계획. 한 면에 대화 하나(시안 · 대화를 쪼개지 않음 · 원문 자르기 0).

    1) 대화가 짧은 말 없는 compact 면(`quotes.compact.capacity.sub0`)에도 넘치면 그 대화를 빼고 다음 후보(R185-4 (다))
    2) 짧은 말(`payload.sub`)은 면마다 0 ~ 2줄 - 앞 면부터 돌아가며 한 줄씩 나눈다(그 면의 대화가 one 또는 compact로 들어갈 때만) ·
       나눈 수대로 차례를 지켜 싣는다. 다 싣지 못하면 멈춘다(짧은 말을 빼는 규칙은 없다)
    3) 꼴 = 그 면 짧은 말 수의 가용 높이에 one이 들어가면 one · 아니면 compact

    돌려주는 것 {'pages': [{'main': i, 'form': 'one'|'compact', 'subs': (시작, 끝)}], 'dropped': [i], 'heights': {...}}."""
    h = {f: [heights.garden_conversation_height(f, t) for t in turn_texts] for f in heights.GARDEN_QUOTE_FORMS}
    kept = [i for i in range(len(turn_texts)) if h['compact'][i] <= heights.garden_quote_capacity('compact', 0)]
    dropped = [i for i in range(len(turn_texts)) if i not in kept]

    def fits(i: int, k: int) -> bool:
        return any(h[f][i] <= heights.garden_quote_capacity(f, k) for f in heights.GARDEN_QUOTE_FORMS)

    counts = [0] * len(kept)
    left = n_subs if kept else 0
    for _round in range(heights.GARDEN_SUBS_PER_PAGE):
        for p, i in enumerate(kept):
            if left and fits(i, counts[p] + 1):
                counts[p] += 1
                left -= 1
    if left:
        raise GardenComposeError(f'다정한 말들 짧은 말 {n_subs}개 중 {left}개가 들어갈 면이 없다 '
                                 f'(대화 면 {len(kept)} x 면마다 {heights.GARDEN_SUBS_PER_PAGE}줄 · 대화 높이 때문에 줄인 면 포함)')
    pages, at = [], 0
    for p, i in enumerate(kept):
        form = 'one' if h['one'][i] <= heights.garden_quote_capacity('one', counts[p]) else 'compact'
        pages.append({'main': i, 'form': form, 'subs': (at, at + counts[p])})
        at += counts[p]
    return {'pages': pages, 'dropped': dropped, 'heights': h}


# ---------------------------------------------------------------------------
# ④ 타임라인 lead / rows
# ---------------------------------------------------------------------------

def split_timeline(stops: list, stop_height: Callable[[dict], int], lead_memo: Callable[[dict], Any], max_pages: int,
                   photos_of: Callable[[dict], int]) -> dict:
    """기사 첫 정류장 = lead 한 면(메모 줄 ≤ `timeline.lead.memoMaxLines`) · 이어지는 정류장 = rows 면(Σ정류장 + gap ≤ capacity).
    면은 `max_pages`까지(CORNER_LAYOUT §3-1 "1~2면") - 넘는 정류장은 싣지 않는다(지금 판 `split_timeline`과 같은 규칙 · 발행 노트가 센다).
    rows만 두 면이면 지금 판처럼 두 면 높이 차가 가장 작게 다시 나눈다. 한 정류장이 한 면을 넘으면 멈춘다(쪼개기 0).
    돌려주는 것 {'pages': [[stop]], 'forms': ['lead'|'rows'], 'dropped': [stop], 'st0': [int], 'ph0': [int]}."""
    cap = heights.TIMELINE_CAPACITY_PX
    pages: list = []
    forms: list = []
    rest = list(stops)
    if rest and heights.garden_lead_fits(lead_memo(rest[0])):
        pages.append([rest[0]])
        forms.append(LEAD)
        rest = rest[1:]
    dropped: list = []
    cur: list = []
    cur_h: list = []
    rows_pages: list = []
    for s in rest:
        hh = stop_height(s)
        if hh > cap:
            raise GardenComposeError(f"타임라인의 한 구간({s.get('time')} {s.get('placeName') or '장소 없음'})이 한 면을 넘는다 "
                                     f'(높이 {hh}px, 가용 {cap}px) - 구간을 두 면에 쪼개지 않는다')
        if cur and heights.garden_timeline_page_height(cur_h + [hh]) > cap:
            if len(pages) + len(rows_pages) + 1 >= max_pages:
                dropped.append(s)
                continue
            rows_pages.append(cur)
            cur, cur_h = [], []
        cur.append(s)
        cur_h.append(hh)
    if cur:
        rows_pages.append(cur)
    if len(rows_pages) == 2:   # 지금 판 D11과 같다 - 순서를 지킨 채 두 면 높이 차가 가장 작게
        seq = rows_pages[0] + rows_pages[1]
        hs = [stop_height(s) for s in seq]
        best = None
        for k in range(1, len(seq)):
            a, b = heights.garden_timeline_page_height(hs[:k]), heights.garden_timeline_page_height(hs[k:])
            if a <= cap and b <= cap and (best is None or abs(a - b) < best[0]):
                best = (abs(a - b), k)
        if best:
            rows_pages = [seq[:best[1]], seq[best[1]:]]
    pages += rows_pages
    forms += [ROWS] * len(rows_pages)
    st0, ph0, n_st, n_ph = [], [], 0, 0
    for p in pages:
        st0.append(n_st)
        ph0.append(n_ph)
        n_st += len(p)
        n_ph += sum(photos_of(s) for s in p)
    return {'pages': pages, 'forms': forms, 'dropped': dropped, 'st0': st0, 'ph0': ph0}


# ---------------------------------------------------------------------------
# ② ③ 장소 도식 · 지역 흩뿌림
# ---------------------------------------------------------------------------

def regions_of(places: list) -> list:
    """R184-5 ③ - 장소 순서 그대로, 이어진 같은 지역끼리 한 묶음 [{'name', 'places'}]. 지역 이름은 그 데이트 기사의 `region`(없으면 빈 값 -
    지역 이름 칸만 비고 장소는 그대로). 좌표 0(지도 아님) - 번호 점 · 지역 안 실선 · 지역 사이 점선은 틀 CSS가 그린다."""
    out: list = []
    for p in places:
        name = p.get('region') or ''
        if out and out[-1]['name'] == name:
            out[-1]['places'].append(p)
        else:
            out.append({'name': name, 'places': [p]})
    return out


SCATTER_MIN, SCATTER_MAX = 2, 4


def scatter(title: Any, region: Any) -> Optional[dict]:
    """README §12 - 제목이 그 기사 지역 이름(2 ~ 4자)으로 시작하면 {'chars': [{'char'}], 'rest': 나머지 제목(앞 공백 뺌)}. 아니면 None(hero-photo).
    값은 그대로 - 지역 글자 + 나머지 = 제목(사실 대조는 이어 붙인 글자로)."""
    if not (isinstance(title, str) and isinstance(region, str)):
        return None
    region = region.strip()
    if not (SCATTER_MIN <= len(region) <= SCATTER_MAX) or not title.startswith(region):
        return None
    rest = title[len(region):]
    if not rest.strip():
        return None
    return {'chars': [{'char': ch} for ch in region], 'rest': rest.lstrip(' ')}


# ---------------------------------------------------------------------------
# ⑥ 필드 둘 (R185-3)
# ---------------------------------------------------------------------------

def corners_line(toc_rows: int, supplement: bool) -> str:
    """(가) "N CORNERS + 1 SUPPLEMENT" - N = 최종 쪽 계획(줄이기 뒤)의 목차 줄 수(본지 · Q6과 같은 원천). 별지(연애리그)가 실릴 때만 "+ 1 SUPPLEMENT"."""
    head = f'{toc_rows} CORNER' + ('S' if toc_rows != 1 else '')
    return head + (' + 1 SUPPLEMENT' if supplement else '')


def by_with_date(name: Any, mmdd: str) -> str:
    """(나) 표지 이 달의 말 "서영 · 09.22" - 날짜가 없으면 이름만. 이름이 없으면 빈 값(날짜만 싣지 않는다)."""
    if not (isinstance(name, str) and name.strip()):
        return ''
    return f'{name} · {mmdd}' if mmdd else name


_TOPIC_TAIL = re.compile(r'\s*(\d{1,3})\s*%\s*쯤\s*$')


def topic_split(line: Any, percent_text: str) -> dict:
    """Q4 - 문장 끝 "N%쯤" 구절을 숫자 칸으로 옮겨 쓴다(틀 `payload.monthlyTopic.percent` "89%" + 단위 "쯤"). 숫자가 Q4 값(`topic_percent`)과
    같을 때만 - 아니면 문장 그대로 · 숫자 칸 빈 값(칸째 빠짐)."""
    if not isinstance(line, str):
        return {'text': line, 'percent': ''}
    m = _TOPIC_TAIL.search(line)
    if not percent_text or not m or m.group(1) != percent_text:
        return {'text': line, 'percent': ''}
    return {'text': line[:m.start()].rstrip(), 'percent': f'{percent_text}%'}


def num_variant(values: list) -> str:
    """숫자 칸 중 하나라도 세 자리 이상이면 num3(이달의 우리 · 두 사람의 결 - README §4)."""
    for v in values:
        s = str(v) if isinstance(v, (int, str)) and not isinstance(v, bool) else ''
        if len(re.sub(r'\D', '', s)) >= 3:
            return 'num3'
    return 'num2'
