"""쪽 수 규칙 - 본지 4의 배수 · 상한 36쪽 (기획서 3절 · 계약 README 공통 규칙 7, 위임 m20-a1 ⑦ · ROADMAP r158 R158-5). 순수 함수 - 파일 · 네트워크 0.

본지 = 표지부터 뒤표지까지 모든 면(별지 - 연애리그 A2 - 제외). 지면 순서는 `compose.py`가 정하고, 이 파일은 **몇 면을 더하거나 빼는지**만 정한다.

모자랄 때(4의 배수까지 p면, p = 1 · 2 · 3)
  1. 사진 한 장(최대 2면, 쓸 사진이 있는 만큼) - 기획서 "사진 한 장 → 판권 여백" 순서
  2. 판권 여백 1면 - 「판권과 정오」를 두 면(판권 / 정오)으로 나눈다. 빈 쪽이 아니라 정정 창구 안내가 실린 면이다
  3. 그래도 모자라면(사진이 모자람) **빈 쪽을 만들지 않고** 4의 배수가 아닌 채로 둔다 - `short`에 모자란 면 수를 남긴다
     (R158-3 수락 · 근거: 빈 쪽 0 원칙이 4의 배수보다 앞선다. 4의 배수는 실물 호 대비이고 지금 발행물은 디지털 PDF다)
넘칠 때(36 초과) - R158-5 순서표 `REDUCE_ORDER`(한 면씩, 앞 단계가 바닥에 닿아야 다음 단계)
  ① 사진 한 장 2 → 1 → 0면
  ② 판권과 정오 2 → 1면
  ③ 「다음 달」 빼기
  ④ 부록 엽서 면 빼기
  ⑤ 각자의 하루 2 → 1면 · ⑥ 우리 사이 2 → 1면 - 2.0-B(위임 m20-b 0-3 (가): 지금 틀 한 면으로 그린다 - 한 열 3조각 · 앞 문항부터)
  ⑦ 데이트 아카이브 기사(대표 기사 밖의 `da-article` 면) 줄이기 - **36쪽을 넘을 때만**(ROADMAP r171 R171-4). 몇 면을 뺄지만 여기서 정하고,
     어느 기사를 뺄지(재료가 적은 데이트부터 · 동점 규칙 상수)는 호출부(`compose.choose_date_drops`)가 정한다. 기사째 빼고 원문은 자르지 않는다
  ⑧ 그래도 넘으면 `over`로 알리고 호출부(compose)가 렌더를 멈춘다(실패 - 조용히 넘기지 않음)
  지금 짜임에서 ①②는 "모자랄 때 채우는 면"이라 36을 넘는 호에서는 이미 0면 · 1면이다 - 실제로 줄어드는 것은 ③④부터.
  기획서의 "이달의 우리 기사 줄이기"는 쪽 수가 줄지 않아 순서에서 지웠다(R158-5).
"""

from __future__ import annotations

import sys
from dataclasses import dataclass

sys.dont_write_bytecode = True

PAGE_MULTIPLE = 4      # 기획서 3절 - 실물 호(중철 · 무선 제본) 대비
BODY_PAGE_CAP = 36     # 기획서 3절 - 본지 상한(별지 제외)
PHOTO_BREAK_MAX = 2    # 기획서 3절 - 사진 한 장 최대 2면
THEME_PAGE_CAPS = {'ink': 40}   # m20-i1 ④ - 테마별 상한(ink는 연애리그까지 본지다). 여기 없는 테마(지금 판 6종 · garden)는 `BODY_PAGE_CAP` 그대로


def cap_for(theme) -> int:
    return THEME_PAGE_CAPS.get(theme, BODY_PAGE_CAP)


# R158-5 줄이는 순서: (부분 이름, 줄일 수 있는 바닥 면 수). 앞에서부터 한 면씩 바닥까지 줄인 뒤 다음으로 간다.
REDUCE_ORDER: tuple = (
    ('photo_break', 0),   # ① 사진 한 장 2 → 1 → 0
    ('colophon', 1),      # ② 판권과 정오 2 → 1
    ('next_month', 0),    # ③ 「다음 달」 빼기
    ('postcards', 0),     # ④ 부록 엽서 면 빼기
    ('each_day', 1),      # ⑤ 각자의 하루 2 → 1 (2.0-B)
    ('between_us', 1),    # ⑥ 우리 사이 2 → 1 (2.0-B)
    ('date_articles', 0), # ⑦ 데이트 아카이브 기사 면(대표 기사 밖) - 36쪽을 넘을 때만(R171-4)
)


@dataclass(frozen=True)
class Reduction:
    parts: dict            # 줄인 뒤 부분별 면 수
    steps: tuple           # 한 면씩 줄인 차례(부분 이름)
    total: int
    over: int              # 다 줄여도 상한을 넘는 면(0이면 통과)


def reduce_to_cap(fixed: int, parts: dict, cap: int = BODY_PAGE_CAP, order: tuple = REDUCE_ORDER) -> Reduction:
    """`fixed` = 줄일 수 없는 면 수 · `parts` = 줄일 수 있는 부분의 지금 면 수(`REDUCE_ORDER`에 없는 이름은 받지 않는다).

    합이 `cap`을 넘으면 `REDUCE_ORDER` 차례로 한 면씩 바닥까지 줄인다. 다 줄여도 넘으면 `over` > 0(호출부가 실패로 멈춘다).
    """
    known = {k for k, _ in order}
    unknown = set(parts) - known
    if unknown:
        raise ValueError(f'줄이는 순서표에 없는 부분: {sorted(unknown)}')
    now = dict(parts)
    total = fixed + sum(now.values())
    steps: list = []
    for key, floor in order:
        while total > cap and now.get(key, 0) > floor:
            now[key] -= 1
            total -= 1
            steps.append(key)
    return Reduction(now, tuple(steps), total, max(0, total - cap))


@dataclass(frozen=True)
class PagePlan:
    base: int              # 채우기 · 줄이기 전 면 수
    photo_breaks: int      # 넣을 사진 한 장 면 수
    colophon_split: bool   # 판권 여백(판권과 정오를 두 면으로)
    total: int
    short: int             # 4의 배수까지 모자란 면(빈 쪽을 만들지 않아 남은 것)
    over: int              # 다 줄여도 상한 36을 넘은 면
    drop_next_month: bool = False   # ③ 「다음 달」을 뺐다
    drop_postcards: bool = False    # ④ 부록 엽서 면을 뺐다
    reductions: tuple = ()          # 한 면씩 줄인 차례(R158-5 순서표 이름)
    each_day_pages: int = 0         # ⑤ 뒤 각자의 하루 면 수(2.0-B)
    between_us_pages: int = 0       # ⑥ 뒤 우리 사이 면 수(2.0-B)
    date_article_pages: int = 0     # ⑦ 뒤 데이트 기사 면 수(R171-4 - 줄이지 않았으면 받은 값 그대로)


def plan_pages(base: int, photo_breaks_available: int, next_month_pages: int = 0, postcard_pages: int = 0,
               colophon_split_ok: bool = True, each_day_pages: int = 0, between_us_pages: int = 0, date_article_pages: int = 0) -> PagePlan:
    """`base` = 사진 한 장 · 판권 여백 없이 짠 면 수(「다음 달」 · 엽서 면 · 판권 1면 포함).
    `photo_breaks_available` = 쓸 수 있는 사진 한 장 후보 수. `next_month_pages` · `postcard_pages` = `base`에 든 그 면 수(뺄 수 있는 것).
    `colophon_split_ok` = 판권 여백으로 판권과 정오를 두 면으로 나눌 수 있는가 - v2.1.0(R170-5)부터 렌더러는 정오가 없는 호에서 True(정오가 있는 호는 이미 2면 고정이라 False).
    `each_day_pages` · `between_us_pages` = `base`에 든 각자의 하루 · 우리 사이 면 수(2.0-B - 36쪽을 넘을 때 ⑤ ⑥으로 2 → 1).
    `date_article_pages` = `base`에 든 데이트 기사 면 수(대표 기사 밖 · R171-4 - 36쪽을 넘을 때 ⑦로 줄인다)."""
    if base < 1:
        raise ValueError('면 수는 1 이상')
    if not (0 <= next_month_pages and 0 <= postcard_pages and 0 <= each_day_pages and 0 <= between_us_pages and 0 <= date_article_pages
            and next_month_pages + postcard_pages + each_day_pages + between_us_pages + date_article_pages + 1 <= base):
        raise ValueError('뺄 수 있는 면이 base보다 많다')
    if base > BODY_PAGE_CAP:
        # 넘칠 때: 사진 한 장 0면 · 판권 1면(채우는 면은 아직 없음)에서 R158-5 순서로 줄인다
        parts = {'photo_break': 0, 'colophon': 1, 'next_month': next_month_pages, 'postcards': postcard_pages,
                 'each_day': each_day_pages, 'between_us': between_us_pages, 'date_articles': date_article_pages}
        fixed = base - 1 - next_month_pages - postcard_pages - each_day_pages - between_us_pages - date_article_pages
        red = reduce_to_cap(fixed, parts, BODY_PAGE_CAP)
        return PagePlan(base, red.parts['photo_break'], red.parts['colophon'] == 2, red.total, 0, red.over,
                        drop_next_month=next_month_pages > 0 and red.parts['next_month'] == 0,
                        drop_postcards=postcard_pages > 0 and red.parts['postcards'] == 0,
                        reductions=red.steps, each_day_pages=red.parts['each_day'], between_us_pages=red.parts['between_us'],
                        date_article_pages=red.parts['date_articles'])
    need = (-base) % PAGE_MULTIPLE
    photos = min(need, PHOTO_BREAK_MAX, max(0, photo_breaks_available))
    split = colophon_split_ok and need - photos >= 1
    total = base + photos + (1 if split else 0)
    short = need - photos - (1 if split else 0)
    if total > BODY_PAGE_CAP:   # 4의 배수로 올리다 36을 넘는 일은 없다(36은 4의 배수) - 방어
        return PagePlan(base, 0, False, base, 0, total - BODY_PAGE_CAP, each_day_pages=each_day_pages, between_us_pages=between_us_pages,
                        date_article_pages=date_article_pages)
    return PagePlan(base, photos, split, total, short, 0, each_day_pages=each_day_pages, between_us_pages=between_us_pages,
                    date_article_pages=date_article_pages)


# m20-i1 ④ - ink의 줄이는 순서(ink README §6-3). 쉼 면 둘째는 23쪽 `break-days`다(README의 "쉼 면 24"는 옛 번호 · R187-7)
INK_REDUCE_ORDER: tuple = (
    ('break_love', 0), ('break_days', 0), ('colophon', 0), ('next_month', 0), ('postcards', 0),
    ('each_day', 2), ('between_us', 1), ('date_archive', 2),
)
INK_FILL_STEPS = 5   # 4의 배수를 맞추려고 뺄 수 있는 것은 앞 다섯 단계(쉼 면 · 정오 · 다음 달 · 엽서)뿐 - 두 사람의 기록 지면은 상한을 넘을 때만 줄인다


@dataclass(frozen=True)
class InkPlan:
    base: int
    parts: dict            # 줄인 뒤 부분별 면 수
    reductions: tuple      # 한 면씩 줄인 차례
    total: int
    over: int              # 다 줄여도 상한을 넘는 면
    short: int             # 4의 배수까지 모자란 면(맞추지 못해 남은 것 - 빈 쪽은 만들지 않는다)


def plan_ink(fixed: int, parts: dict, keep_colophon: bool = False) -> InkPlan:
    """ink 호의 쪽 수 - 상한 40 · 4의 배수. `parts` = 줄일 수 있는 부분의 지금 면 수(`INK_REDUCE_ORDER`의 이름).
    `keep_colophon`이면 정오 면(바로잡을 줄이 실제로 있는 호)은 빼지 않는다."""
    order = tuple((k, max(1, f) if k == 'colophon' and keep_colophon else f) for k, f in INK_REDUCE_ORDER)
    base = fixed + sum(parts.values())
    red = reduce_to_cap(fixed, parts, cap_for('ink'), order)
    now, steps, total = dict(red.parts), list(red.steps), red.total
    extra = total % PAGE_MULTIPLE
    fill = [k for k, floor in order[:INK_FILL_STEPS] for _ in range(max(0, now.get(k, 0) - floor))]
    if red.over == 0 and extra and len(fill) >= extra:
        for k in fill[:extra]:
            now[k] -= 1
            steps.append(k)
        total -= extra
    return InkPlan(base, now, tuple(steps), total, red.over, (-total) % PAGE_MULTIPLE)
