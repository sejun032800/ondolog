"""ink 달력 상수 · 날짜 셈 (위임 m20-i1 가-3 공휴일 표 · 가-2 ⑦). 순수 계산 - 파일 · 네트워크 0.

공휴일 표는 2026 · 2027년만이다(그 밖의 해는 공휴일 줄을 비운다 - 짐작하지 않는다). 출처(정부 발표):
  2026년  우주항공청 「2026년도 월력요항」 + 인사혁신처 보도자료 2026-02-03 "제헌절, 18년 만에 공휴일 재지정"(7/17)
          + 「공휴일에 관한 법률」 개정에 따른 노동절(5/1) · 제9회 전국동시지방선거일(6/3)
  2027년  우주항공청 「2027년도 월력요항」(2026-06-29 발표) - 일요일을 뺀 공휴일 20일(일요일 52일과 더해 72일)
대체공휴일은 이름을 "대체공휴일"로 적는다. 뒤에 정해지는 임시공휴일은 넣지 않는다(정해지면 이 표에 더한다).
"""

from __future__ import annotations

import calendar as _cal
import datetime as _dt
import sys

sys.dont_write_bytecode = True

ALT = '대체공휴일'
HOLIDAYS: dict = {
    2026: {(1, 1): '신정', (2, 16): '설 연휴', (2, 17): '설날', (2, 18): '설 연휴', (3, 1): '삼일절', (3, 2): ALT, (5, 1): '노동절', (5, 5): '어린이날',
           (5, 24): '부처님오신날', (5, 25): ALT, (6, 3): '지방선거일', (6, 6): '현충일', (7, 17): '제헌절', (8, 15): '광복절', (8, 17): ALT,
           (9, 24): '추석 연휴', (9, 25): '추석', (9, 26): '추석 연휴', (10, 3): '개천절', (10, 5): ALT, (10, 9): '한글날', (12, 25): '성탄절'},
    2027: {(1, 1): '신정', (2, 6): '설 연휴', (2, 7): '설날', (2, 8): '설 연휴', (2, 9): ALT, (3, 1): '삼일절', (5, 1): '노동절', (5, 3): ALT, (5, 5): '어린이날',
           (5, 13): '부처님오신날', (6, 6): '현충일', (7, 17): '제헌절', (7, 19): ALT, (8, 15): '광복절', (8, 16): ALT,
           (9, 14): '추석 연휴', (9, 15): '추석', (9, 16): '추석 연휴', (10, 3): '개천절', (10, 4): ALT, (10, 9): '한글날', (10, 11): ALT, (12, 25): '성탄절', (12, 27): ALT},
}
WEEKDAYS = '월화수목금토일'
RUN_KO = {3: '사흘', 4: '나흘', 5: '닷새', 6: '엿새', 7: '이레'}
_ONE = _dt.timedelta(days=1)


def known(year: int) -> bool:
    return year in HOLIDAYS


def holiday(d: _dt.date) -> str:
    return HOLIDAYS.get(d.year, {}).get((d.month, d.day), '')


def month_end(y: int, m: int) -> _dt.date:
    return _dt.date(y, m, _cal.monthrange(y, m)[1])


def holidays_in(y: int, m: int) -> dict:
    return {_dt.date(y, mm, dd): name for (mm, dd), name in HOLIDAYS.get(y, {}).items() if mm == m}


def _off(d: _dt.date) -> bool:
    return d.weekday() >= 5 or bool(holiday(d))


def off_run(d: _dt.date) -> tuple:
    """그 날이 든 이어진 쉬는 날(주말 + 공휴일)의 처음 · 끝."""
    a = z = d
    while _off(a - _ONE):
        a -= _ONE
    while _off(z + _ONE):
        z += _ONE
    return a, z


def holiday_line(y: int, m: int) -> str:
    """"1월 1일 금요일 신정 · 1일부터 3일까지 사흘 연휴". 공휴일이 없으면 빈 글자(줄째 빠짐). 연휴는 사흘 이상이고 그 달 안에서 끝날 때만."""
    days = sorted(holidays_in(y, m))
    if not days:
        return ''
    parts = []
    seen: set = set()
    for d in days:
        if d in seen:
            continue
        group = [d]
        while group[-1] + _ONE in days:
            group.append(group[-1] + _ONE)
        seen.update(group)
        name = _group_name(group)
        parts.append(f'{m}월 {d.day}일 {WEEKDAYS[d.weekday()]}요일 {name}' if len(group) == 1 else f'{m}월 {group[0].day}–{group[-1].day}일 {name}')
    if len(parts) == 1:
        a, z = off_run(days[0])
        n = (z - a).days + 1
        if n in RUN_KO and a.month == z.month == m and '연휴' not in parts[0]:
            parts.append(f'{a.day}일부터 {z.day}일까지 {RUN_KO[n]} 연휴')
    return ' · '.join(parts)


def _group_name(group: list) -> str:
    names = [holiday(d) for d in group]
    for feast in ('설', '추석'):
        if any(n.startswith(feast) for n in names):
            return f'{feast} 연휴'
    return ' · '.join(dict.fromkeys(names))


def next_holiday_line(after: _dt.date) -> str:
    """그 날 뒤에 처음 오는 공휴일 - "2월 6–9일 설 연휴". 표에 없는 해로 넘어가면 빈 글자."""
    d = after + _ONE
    while known(d.year):
        if holiday(d):
            group = [d]
            while holiday(group[-1] + _ONE) and (group[-1] + _ONE).month == d.month:
                group.append(group[-1] + _ONE)
            span = f'{d.day}일' if len(group) == 1 else f'{d.day}–{group[-1].day}일'
            return f'{d.month}월 {span} {_group_name(group)}'
        d += _ONE
    return ''


def milestones(start: _dt.date, first: _dt.date, last: _dt.date) -> list:
    """[(날, "500일" · "2주년")] - 사귄 날을 1일로 센 100일 단위 + 해 단위. 날짜 순. 2월 29일의 해 단위는 2월 28일."""
    out = []
    d = max(first, start)
    while d <= last:
        n = (d - start).days + 1
        if n % 100 == 0:
            out.append((d, f'{n}일'))
        years = d.year - start.year
        if years > 0:
            day = min(start.day, month_end(d.year, start.month).day)
            if (d.month, d.day) == (start.month, day):
                out.append((d, f'{years}주년'))
        d += _ONE
    return out
