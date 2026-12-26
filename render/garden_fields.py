"""필드 9 - 렌더러가 **이미 실린 값에서** 계산하는 지면 값 (위임 m20-h3 ② · ROADMAP r182 R182-3). 지어내는 값 0 · 엔진 · 계약 변경 0.

네트워크 · 파일을 모른다(시간대 표 대조 시험만 TS 원본을 읽는다). 모두 순수 함수 - 같은 입력 -> 같은 출력.

  Q1 `@issue.monthEn`          영문 달 이름 + 연도 "SEPTEMBER 2026" - **호의 달**(호 기간 끝 달 = `@issue.month`와 같은 달)에서. 발행일 아님(R21-3 밖)
  Q2 `@toc[].thumb`            목차 줄 썸네일 = 그 코너에 **실린** 첫 사진(쪽 계획 · 줄이기 뒤 최종 지면에서). 없으면 빈 값(자리째 빠짐)
  Q3 `@next.days` · `.sundays` · `.milestoneCount`   다음 달 일수 · 일요일 수 · 관계 기념일 수(`@next.monthLine`과 같은 계산)
  Q4 `payload.monthlyTopic.percentText`   어림짐작 08 숫자 = 문장 안 퍼센트와 **같은 값**(사실 대조 - 다르거나 없으면 빈 값)
  Q5 `payload.date`(사진 한 장)  그 사진의 기록 날짜(`capturedAt` KST) "MM.DD" · 없으면 빈 값(큰 날짜째 빠짐)
  Q6 `@cover.corners[]`        표지 코너 목록 + 쪽 번호 = 최종 쪽 계획(줄이기 뒤) 목차의 앞 4코너
  Q7 좌우 · 탭                  `PageSpec.side`(쪽 짝 - 표지 = 1장 = 오른쪽 면) · 탭 자리는 지면 파일에 박혀 있다(틀 README §5 - 필드 불필요)
  Q8 `.clock.time` · `.clock.word`(다정한 말들 인용)   12시간 "h:mm" 큰 숫자 + 시간대 낱말(단위 자리) · 24시간 표기 0(R134-2)
                               시간대 경계 = R185-5 표 하나(`TIME_OF_DAY_LABELS` · 엔진 `timeOfDayLabel.ts`와 같은 표 - 시험 대조)
  Q9 쪽 번호 꼴                 값은 지금처럼 "04"(두 자리) - 꼴(자간)은 테마 CSS가 정한다(지금 판 `.3em` → "0 4" · garden `.02em` → "04")

**지금 판(v2.2.0) 틀과 garden 틀 모두 Q1 ~ Q6 · Q8 값을 받을 자리(슬롯)가 아직 없다**(garden README §12 "필드 질문 - 그리지 않음"). 값은 계산해
`computed` · 보기 사본에 넣어 두고(지면 출력 0 · 바이트 0), 자리는 디자인 묶음이 정한다.
"""

from __future__ import annotations

import datetime as _dt
import re
import sys
from typing import Any, Optional

sys.dont_write_bytecode = True

MONTHS_EN_UPPER = ('JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER')
KST = _dt.timezone(_dt.timedelta(hours=9))

# Q8 · H3b ⑧(ROADMAP R185-5) - 시간대 낱말 표 하나: 밤 00:00 ~ 02:59 · 새벽 03:00 ~ 05:59 · 아침 06:00 ~ 10:59 · 낮 11:00 ~ 16:59 ·
# 저녁 17:00 ~ 20:59 · 밤 21:00 ~ 23:59. 경계는 앞쪽 포함 · 뒤쪽 배타. **매거진 지면의 시각 낱말은 모두 `time_of_day_word` 하나**를 쓴다
# (다정한 말들 큰 시각 `clock12` · 출처 줄 "…, 아침 대화 중"의 낱말 `compose.quote_display` - 지금 판 · garden 모두).
# 원본 표는 엔진 쪽 `supabase/functions/_shared/timeOfDayLabel.ts` `TIME_OF_DAY_LABELS`(입력 조립이 저장 글자 `attribution.display`를 만들 때) -
# 시험(`tests/test_h3_garden.py` `test_q8_table_equals_ts_source`)이 두 표가 같은지 대조한다.
TIME_OF_DAY_LABELS = ((0, '밤'), (3, '새벽'), (6, '아침'), (11, '낮'), (17, '저녁'), (21, '밤'))
TIME_OF_DAY_WORDS = ('새벽', '아침', '낮', '저녁', '밤')

COVER_CORNERS_MAX = 4   # Q6 - 표지 오른쪽 아래 4줄(시안 1쪽 · R182-3)


def month_en(year: int, month: int) -> str:
    """Q1 - (2026, 9) -> "SEPTEMBER 2026". 달이 1 ~ 12 밖이면 빈 값(지어내지 않음)."""
    if not (isinstance(year, int) and isinstance(month, int) and 1 <= month <= 12):
        return ''
    return f'{MONTHS_EN_UPPER[month - 1]} {year}'


def next_numbers(days: int, sundays: int, milestones: int) -> dict:
    """Q3 - 다음 달 숫자 셋(글자). `@next.monthLine`("2026년 10월 · 31일 · 일요일 4번")과 같은 값에서."""
    return {'days': str(days), 'sundays': str(sundays), 'milestoneCount': str(milestones)}


_PERCENT = re.compile(r'(\d{1,3})\s*%')


def topic_percent(item: Any) -> str:
    """Q4 - 어림짐작 08(`monthlyTopic.item`)의 숫자. 저장된 `percent`(정수)와 문장(`line`) 안 퍼센트가 **하나이고 같을 때만** 그 숫자 글자.
    비슷함(`percent` null) · 문장에 숫자 없음 · 숫자가 다르거나 둘 이상이면 빈 값 - 문장과 다른 숫자를 따로 싣지 않는다(사실 대조)."""
    if not isinstance(item, dict):
        return ''
    p = item.get('percent')
    if isinstance(p, bool) or not isinstance(p, int):
        return ''
    found = _PERCENT.findall(item.get('line') or '') if isinstance(item.get('line'), str) else []
    if len(found) != 1 or int(found[0]) != p:
        return ''
    return str(p)


def kst_mmdd(iso: Any) -> str:
    """Q5 - ISO 시각(오프셋 포함) -> KST "MM.DD". 오프셋이 없거나 모양이 아니면 빈 값(시간대를 짐작하지 않는다)."""
    if not isinstance(iso, str):
        return ''
    day = re.fullmatch(r'\d{4}-(\d{2})-(\d{2})', iso)   # 시각을 모르는 사진 - 저장된 날짜 그대로(R204-2)
    if day:
        return f'{day[1]}.{day[2]}'
    try:
        t = _dt.datetime.fromisoformat(iso.replace('Z', '+00:00'))
    except ValueError:
        return ''
    if t.tzinfo is None:
        return ''
    k = t.astimezone(KST)
    return f'{k.month:02d}.{k.day:02d}'


def time_of_day_word(hour: int) -> str:
    """Q8 - KST 시(0 ~ 23) -> 시간대 낱말(`TIME_OF_DAY_LABELS`)."""
    word = TIME_OF_DAY_LABELS[0][1]
    for start, label in TIME_OF_DAY_LABELS:
        if hour >= start:
            word = label
    return word


def kst_time(iso: Any) -> Optional[_dt.datetime]:
    """ISO 시각(오프셋 포함) -> KST datetime. 오프셋이 없거나 모양이 아니면 None(시간대를 짐작하지 않는다)."""
    if not isinstance(iso, str):
        return None
    try:
        t = _dt.datetime.fromisoformat(iso.replace('Z', '+00:00'))
    except ValueError:
        return None
    if t.tzinfo is None:
        return None
    return t.astimezone(KST)


def word_at(iso: Any) -> str:
    """ISO 시각 -> 시간대 낱말(`time_of_day_word`). 시각을 읽을 수 없으면 빈 값."""
    k = kst_time(iso)
    return time_of_day_word(k.hour) if k is not None else ''


def clock12(iso: Any) -> dict:
    """Q8 - ISO 시각 -> {'time': '6:02', 'word': '저녁'}(KST · 12시간 · 앞자리 0 없음 · 0시 · 12시 = "12"). 오프셋이 없거나 모양이 아니면 빈 dict."""
    k = kst_time(iso)
    if k is None:
        return {}
    h12 = k.hour % 12 or 12
    return {'time': f'{h12}:{k.minute:02d}', 'word': time_of_day_word(k.hour)}


def cover_corners(toc: list) -> list:
    """Q6 - 최종 목차(줄이기 뒤 쪽 번호)의 앞 4코너 [{title, page}]."""
    return [{'title': t.get('title'), 'page': t.get('page')} for t in toc[:COVER_CORNERS_MAX] if isinstance(t, dict)]


# Q2 - 지면마다 **그 지면에 그려지는** 사진(지면 순서). 지면 파일의 `data-src` 자리와 같은 값을 읽는다(틀 · 지금 판과 garden 슬롯 경로가 같다).
# 협찬 이미지(운영자가 넣은 그림)는 두 사람의 기록 사진이 아니라 넣지 않는다(R21-2 복제 범위 밖). 표지 · 목차 · 뒤표지 · 사진 한 장은 목차 줄이 없다.
def _photos_of_page(spec: Any) -> list:
    stem, c = spec.stem, spec.computed or {}
    payload = (spec.corner or {}).get('payload') if isinstance(spec.corner, dict) else None
    payload = payload if isinstance(payload, dict) else {}
    out: list = []

    def add(v: Any) -> None:
        if isinstance(v, str) and v.strip():
            out.append(v)
    if stem == 'da-opener':
        add((c.get('da') or {}).get('openerPhoto'))
    elif stem == 'da-timeline':
        fi = (spec.bind or {}).get('featured')
        arts = payload.get('articles') or []
        if isinstance(fi, int) and 0 <= fi < len(arts):
            for s in arts[fi].get('stops') or []:
                for p in (s.get('photos') or [])[:3]:
                    add(p.get('path') if isinstance(p, dict) else None)
    elif stem == 'da-article':
        d = c.get('da') or {}
        add(d.get('articleHero'))
        for p in d.get('articlePhotos') or []:
            add(p.get('path') if isinstance(p, dict) else None)
    elif stem == 'sw-opener':
        add((c.get('sw') or {}).get('openerPhoto'))
    elif stem == 'tm-articles':
        for a in payload.get('articles') or []:
            add(a.get('photo') if isinstance(a, dict) else None)
    elif stem == 'setlog':
        for col in payload.get('columns') or []:
            for e in (col.get('entries') or []) if isinstance(col, dict) else []:
                add(((e.get('photo') or {}).get('path')) if isinstance(e, dict) else None)
    elif stem == 'appendix-postcard':
        for p in (c.get('appendix') or {}).get('postcards') or []:
            add(p.get('path') if isinstance(p, dict) else None)
    return out


def toc_thumbs(pages: list, shown: list) -> dict:
    """Q2 - 코너(corner_type) -> 그 코너에 실린 첫 사진(최종 지면 순서 · 실린 사진 목록 `shown` 안의 것만). 사진이 없는 코너는 키 0."""
    allowed = set(shown)
    out: dict = {}
    for spec in pages:
        ct = spec.corner_type
        if not ct or ct in out:
            continue
        for path in _photos_of_page(spec):
            if path in allowed:
                out[ct] = path
                break
    return out


def side_of(sheet: int) -> str:
    """Q7 - 쪽 짝. 본지 장 번호(표지 = 1)가 홀수면 오른쪽 면 R, 짝수면 왼쪽 면 L(표지는 오른쪽 면 · 펼침은 왼쪽 면에서 시작 - R181-6)."""
    return 'R' if sheet % 2 == 1 else 'L'


def toc_with_thumbs(toc: list, keys: list, thumbs: dict) -> None:
    """Q2 - 목차 줄마다 `thumb`(없으면 빈 값). `keys` = 목차 줄과 같은 차례의 corner_type."""
    for row, key in zip(toc, keys):
        row['thumb'] = thumbs.get(key, '')
