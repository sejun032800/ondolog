"""매거진 2.0 지면 짜기 - 두 사람의 결 · 어림짐작 · 부록 · 사진 한 장 · 다음 달 · 판권과 정오 (위임 m20-a1 ⑥ ⑦ ⑧ · 2.0-D F3 F6 F7).

**디자인 v2.0.0 틀(`render/issue/pages/`)용**이다(2.0-D에서 A1 임시 틀을 바꿈). 틀이 읽는 경로(README §2 v2.0.0 표 · §13)에 맞춰
**지면용 보기(view)**를 만든다 - 저장된 content(계약 `docs/magazine-2-0/contracts/`)는 바꾸지 않고, 렌더러가 틀의 모양으로 옮겨 담기만 한다.
(예: 저장 `bigFive[]{key, a, b}` -> 틀 `payload.partners[i].bigFive.{o c e a n}` · 저장 `items[]` -> 틀 `payload.estimates` · `payload.measured`)

켜지는 조건: 호에 `appendix` 코너가 ready다(= 2.0 파이프라인이 만든 호). 그 행이 없는 호(2.0 전 호 · 시드 11권)는 이 파일을
지나지 않는다.

없는 값을 만들지 않는다: 숫자 · 날짜는 content의 것(엔진이 계산), 문장은 content의 LLM 칸 · 사용자 원문 · 틀의 고정 문구뿐이다.
content에 없는 판권 줄(글 · 사진 · 조판)은 빈 값 -> 틀이 줄째 뺀다(`data-optional`). 원문(사진에 남긴 글)은 자르지 않는다(R29-3).
"""

from __future__ import annotations

import calendar
import datetime as _dt
import re
import sys
from typing import Any

sys.dont_write_bytecode = True

from facts import as_dict, as_list  # noqa: E402
import garden_fields  # noqa: E402  (H3 필드 9)
import garden_compose as gc  # noqa: E402  (H3b - garden 08 숫자 칸)

CORNER20_ORDER = ('love_dna', 'rough_guess', 'appendix')
# 2.0-B(위임 m20-b · R158-6): 각자의 하루 · 우리 사이 + 부속 제 행. **옛 호(2.0-B 전)는 부속이 `appendix` 행 안**이다 -
# `Pages20`이 두 모양을 같은 보기(`self.appendix` - 칸 이름이 같다)로 합쳐 읽는다(데이터 이전 0 · 출력 바이트 같음).
SUPPLEMENT20B_TYPES = ('photo_break', 'next_month', 'colophon', 'publication_note')
PARTICIPATION20B_TYPES = ('offline_setlog', 'couple_interview')
# 2.0-C(위임 m20-c): 특별 게스트 · 어깨너머 · 협찬 - 그달에 열린 코너만 행이 있다(`render/outside20.py` · R166-2)
OUTSIDE20C_TYPES = ('special_guest', 'over_shoulder', 'sponsored')
READY20_TYPES = CORNER20_ORDER + SUPPLEMENT20B_TYPES + PARTICIPATION20B_TYPES + OUTSIDE20C_TYPES
# 코너 이름 · 지면 제목 - `src/types/corners/cornerTitles.ts` `NEW_PAGE_TITLES`와 같다(시험이 대조)
LABELS20 = {
    'love_dna': ('우리의 연애 DNA', '두 사람의 결'),
    'rough_guess': ('얼렁뚱땅 어림짐작', '어림짐작'),
    'appendix': ('잡지 부록', '부록'),
    'photo_break': ('사진 한 장', '사진 한 장'),
    'next_month': ('다음 달', '다음 달'),
    'colophon': ('판권과 정오', '판권과 정오'),   # R158-3의 6 - 제목 표 · 러닝헤드 모두
    # 2.0-B - `src/types/corners/cornerTitles.ts` `PARTICIPATION_PAGE_TITLES`(코너 이름 = 지면 제목 - "셋로그" · "인터뷰"는 내부 이름)
    'offline_setlog': ('각자의 하루', '각자의 하루'),
    'couple_interview': ('우리 사이', '우리 사이'),
    # 2.0-C - `src/types/corners/cornerTitles.ts` `OUTSIDE_PAGE_TITLES`
    'special_guest': ('특별 게스트', '특별 게스트'),
    'over_shoulder': ('어깨너머', '어깨너머'),
    'sponsored': ('협찬', '협찬'),
}
# 빠진 코너 문장 - 기획서 2절 4. 그대로(두 사람의 결). 어림짐작의 채팅 부족 문장은 A1 메인 세션 안(R158-3 수락).
SKIP20_NO_PERSONALITY = '성격 정보가 아직 없어 싣지 않았습니다'
SKIP20_LITTLE_CHAT = '이번 달 대화가 적어 싣지 않았습니다'
CHAT_NOT_APPLIED = '채팅 반영 전'
WEEKDAYS = ('일', '월', '화', '수', '목', '금', '토')
MONTHS_EN = ('JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER')
MINUS = '−'   # README §2 `@dna.chatDeltaText` - 마이너스는 U+2212

# 애착 유형 이름 - 어느 지면에도 싣지 않는다(R158-8 ① · MASTER 10-5-3 재프레이밍). 두 사람의 결 문장 칸 검사 · 시험이 같은 목록을 쓴다
ATTACHMENT_TYPE_NAMES = ('안정형', '불안형', '회피형', '혼란형', '공포회피형', '불안정형', '거부회피형', '몰입형')

# 판권 고정 줄(틀 · 렌더러가 아는 사실만)
COLOPHON_FONTS = 'Pretendard · 마루부리'   # `render/issue/fonts/` 그대로
# R160-4 판권 줄 상수 - 지어내지 않고 구조상 늘 참인 것만. 사람별 사진가 줄 · content의 writers/photographers 칸은 두지 않는다
#   글 = "{두 사람 이름} · 정리 온도록" · 사진 = "두 사람의 기록" · 펴낸 곳 = "온도록"(틀 `colophon.html` v2.1.0 칸 이름도 "펴낸 곳")
COLOPHON_WRITERS = '{names} · 정리 온도록'
COLOPHON_PHOTOGRAPHERS = '두 사람의 기록'
COLOPHON_PUBLISHER = '온도록'


def ready20(b: Any) -> dict:
    return {t: c['content'] for t, c in b.corner_rows.items()
            if t in READY20_TYPES and c.get('status') == 'ready' and isinstance(c.get('content'), dict)}


def is_issue20(b: Any) -> bool:
    return 'appendix' in ready20(b)


def _md(date: Any) -> str:
    """'2026-10-13' -> '10월 13일'."""
    if isinstance(date, str) and len(date) >= 10:
        return f'{int(date[5:7])}월 {int(date[8:10])}일'
    return ''


def _md_weekday(date: Any) -> str:
    """'2026-10-13' -> '10월 13일 화요일'."""
    if not (isinstance(date, str) and len(date) >= 10):
        return ''
    d = _dt.date(int(date[0:4]), int(date[5:7]), int(date[8:10]))
    return f'{d.month}월 {d.day}일 {WEEKDAYS[(d.weekday() + 1) % 7]}요일'


def _kst_mmdd(iso: Any) -> str:
    """ISO 시각(오프셋 포함) -> KST 'MM.DD'(엔진 `kstMmDd`와 같은 꼴 - README §2 `@appendix.postcards` 캡션)."""
    if not isinstance(iso, str):
        return ''
    day = re.fullmatch(r'\d{4}-(\d{2})-(\d{2})', iso)   # 시각을 모르는 사진 - 저장된 날짜 그대로(R204-2)
    if day:
        return f'{day[1]}.{day[2]}'
    t = _dt.datetime.fromisoformat(iso.replace('Z', '+00:00'))
    if t.tzinfo is None:
        return ''
    k = t.astimezone(_dt.timezone(_dt.timedelta(hours=9)))
    return f'{k.month:02d}.{k.day:02d}'


def _num(n: Any) -> str:
    if isinstance(n, float) and n.is_integer():
        n = int(n)
    return str(n)


def signed_delta_text(v: Any) -> str:
    """README §2 `@dna.chatDeltaText` - "+6.4" · "−3.0" · "0.0". 저장값 정밀도(소수 2자리)를 줄이지 않는다 - 숫자 대조가 저장값과 같게.
    R171-6 - 2.0-X2부터 엔진이 정수로 저장한다(total 반올림 − 기저) → 정수는 소수점 없이("+23" · "−4" · "0")."""
    if not isinstance(v, (int, float)) or isinstance(v, bool):
        return ''
    if float(v).is_integer():
        return ('+' if v > 0 else MINUS if v < 0 else '') + str(abs(int(v)))
    body = f'{abs(v):.2f}'.rstrip('0')
    if body.endswith('.'):
        body += '0'
    return ('+' if v > 0 else MINUS if v < 0 else '') + body


def attachment_names_in(text: Any) -> list:
    if not isinstance(text, str):
        return []
    return [n for n in ATTACHMENT_TYPE_NAMES if n in text]


class Pages20:
    """2.0 지면 묶음. 사진 한 장 후보는 쪽 수 규칙이 몇 면을 쓸지 정한 뒤에 `photo_break_pages(k)`로 꺼낸다."""

    def __init__(self, b: Any) -> None:
        from compose import PageSpec  # noqa: E402  (순환 import 피함)
        self.PageSpec = PageSpec
        self.b = b
        self.r = ready20(b)
        row = self.r['appendix']
        # R158-6 - 옛 모양(부속이 부록 행 안)과 새 모양(부속이 제 행)을 한 보기로. 제 행이 있으면 그 칸이 앞선다(새 호는 부록 행에 그 칸이 없다)
        merged = dict(as_dict(row.get('payload')))
        for t in SUPPLEMENT20B_TYPES:
            if t in self.r:
                merged.update(as_dict(self.r[t].get('payload')))
        self.appendix_content = {**row, 'payload': merged}
        self.appendix = merged
        self.header = as_dict(row.get('header'))
        self.period_label = self.header.get('periodLabel')
        self.toc: list = []
        self.postcards_shown = 0

    def _corner(self, payload: dict) -> dict:
        """부속 지면(사진 한 장 · 다음 달 · 판권)의 코너 봉투 - 머리(`header.periodLabel`)는 부록 행의 것."""
        return {'header': dict(self.header), 'payload': payload}

    # -- 두 사람의 결 ------------------------------------------------------

    def dna_pages(self) -> list:
        if 'love_dna' not in self.r:
            return []
        b, c = self.b, self.r['love_dna']
        p = as_dict(c.get('payload'))
        s = as_dict(p.get('score'))
        axes = {as_dict(x).get('key'): as_dict(x) for x in as_list(p.get('bigFive'))}
        partners = []
        for i, x in enumerate(as_list(p.get('partners'))[:2]):
            side = 'a' if i == 0 else 'b'
            partners.append({**as_dict(x), 'bigFive': {k: axes.get(k, {}).get(side) for k in ('o', 'c', 'e', 'a', 'n')}})
        stern = as_dict(p.get('sternberg'))
        combo = as_dict(p.get('attachmentCombo'))
        view = {
            **p,
            'partners': partners,
            # 저장 `sternberg{k:{a,b,shared}}` -> 틀 `sternbergOverlap{k:{a,b}}`(세 축의 점 - README §13-2). note(AI)는 계약에 없어 빈 값(줄째 빠짐)
            'sternbergOverlap': {k: {'a': as_dict(stern.get(k)).get('a'), 'b': as_dict(stern.get(k)).get('b')} for k in ('intimacy', 'passion', 'commitment')},
            # R158-8 ① - 짝 이름은 엔진의 조합 문장(`attachment.pairLabel`). 애착 유형 이름은 싣지 않는다.
            # R171-7 - 표제 = 그 짝 문장(틀 `.pair` 자리) · AI 표제 칸(`.hd`)은 비운다(LLM이 표제를 쓰지 않는다 - 옛 호의 AI 표제도 싣지 않음)
            'attachmentCombo': {**combo, 'headline': '', 'pairLabel': as_dict(p.get('attachment')).get('pairLabel') or ''},
        }
        corner = {'header': as_dict(c.get('header')), 'payload': view}
        # R158-8 ① ② - AI · 엔진 문장 칸에 애착 유형 이름이 있으면 싣지 않고 멈춘다(원문 칸은 이 지면에 없다)
        ai_texts = [p.get('explain'), combo.get('body'), view['attachmentCombo']['pairLabel'],
                    *as_list(p.get('strengths')), *as_list(p.get('complements')), *as_list(p.get('actionTips'))]
        for t in ai_texts:
            if attachment_names_in(t):
                from compose import ComposeError  # noqa: E402
                raise ComposeError(f'두 사람의 결 - 애착 유형 이름을 싣지 않는다(R158-8): {attachment_names_in(t)}')
        # 문장 출처 막대 - 두 사람의 결 AI 문장(설명 · 해설 · 강점 · 보완 · 팁)
        b.say('ondolog', 'dna', 'love_dna.explain', p.get('explain'))
        b.say('ondolog', 'dna', 'love_dna.attachmentCombo.body', combo.get('body'))
        for k in ('strengths', 'complements', 'actionTips'):
            for t in as_list(p.get(k)):
                b.say('ondolog', 'dna', f'love_dna.{k}', t)
        self.toc.append(('love_dna', f"지표 · 일치율 {_num(s.get('total'))}" + ('' if s.get('chatApplied') else f' · {CHAT_NOT_APPLIED}')))
        computed = {'dna': {'chatDeltaText': signed_delta_text(s.get('chatDelta')) if s.get('chatApplied') else ''}}
        tips = [{'text': t} for t in as_list(p.get('actionTips'))]
        axes_corner = {'header': corner['header'], 'payload': {**view, 'actionTips': tips}}
        return [self.PageSpec('dna-figure', corner, computed, {}, 'love_dna'),
                self.PageSpec('dna-axes', axes_corner, dict(computed), {}, 'love_dna')]

    # -- 어림짐작 ----------------------------------------------------------

    def rough_pages(self) -> list:
        if 'rough_guess' not in self.r:
            return []
        b, c = self.b, self.r['rough_guess']
        p = as_dict(c.get('payload'))
        items = [as_dict(x) for x in as_list(p.get('items'))]
        # R158-9 - 짐작(◇)과 셈(◆)을 나눈 틀 모양. 저장은 `items[]` 그대로(계약 갱신은 2.0-D · 저장 모양은 다음 엔진 위임)
        estimates = [{'key': x.get('key'), 'label': x.get('label'), 'subject': x.get('subject'), 'percent': x.get('percent'),
                      'similar': bool(x.get('similar'))} for x in items if x.get('source') == 'estimate']
        by_key = {x.get('key'): x for x in items if x.get('source') == 'measured'}

        def pair(key: str, percent: bool) -> dict:
            x = by_key.get(key)
            if x is None:
                return {}
            a, bb = as_dict(x.get('a')), as_dict(x.get('b'))
            if percent:
                return {'a': {'name': a.get('name'), 'percent': a.get('value'), 'percentText': a.get('display')},
                        'b': {'name': bb.get('name'), 'percentText': bb.get('display')}, 'similar': bool(x.get('similar'))}
            return {'a': {'name': a.get('name'), 'text': a.get('display')}, 'b': {'name': bb.get('name'), 'text': bb.get('display')},
                    'similar': bool(x.get('similar'))}

        day = as_dict(p.get('busiestDay'))
        topic = as_dict(p.get('monthlyTopic'))
        view = {
            'disclaimer': p.get('disclaimer'),
            'estimates': estimates,
            'measured': {'reply': pair('reply_speed', False), 'talkFirst': pair('talk_first', True), 'emoji': pair('emoji_more', True)},
            'busiestDay': {'dateText': _md(day.get('date')), 'line': day.get('line') or ''},
            # H3 Q4 - 08 숫자 = 문장 안 퍼센트와 같은 값일 때만(사실 대조 · 문장은 "쯤" 그대로)
            'monthlyTopic': {'title': topic.get('title'), 'text': as_dict(topic.get('item')).get('line'),
                             'percentText': garden_fields.topic_percent(as_dict(topic.get('item')))},
        }
        if b.garden:   # H3b Q4 - garden 08: 문장 끝 "N%쯤"을 숫자 칸(`payload.monthlyTopic.percent` "89%")으로 옮겨 쓴다(값 그대로 · 같을 때만)
            view['monthlyTopic'].update(gc.topic_split(view['monthlyTopic']['text'], view['monthlyTopic']['percentText']))
        b.say('ondolog', 'roughGuess', 'rough_guess.busiestDay.line', day.get('line'))   # 7번 한 줄(LLM)만 - 1~6 · 8번 줄은 계산 결과(집계 수치)
        n = len(items) + (1 if day else 0) + (1 if topic else 0)
        self.toc.append(('rough_guess', f'재미 · {n}항목'))
        return [self.PageSpec('rough-guess', {'header': as_dict(c.get('header')), 'payload': view}, {}, {}, 'rough_guess')]

    # -- 부록 · 부속 ----------------------------------------------------------

    def postcard_cards(self) -> list:
        return [x for x in as_list(self.appendix.get('postcards')) if isinstance(x, dict) and isinstance(x.get('path'), str)]

    def has_next_month(self) -> bool:
        return bool(as_dict(self.appendix.get('nextMonth')))

    def calendar_values(self) -> dict:
        cal = as_dict(self.appendix.get('calendar'))
        month = str(cal.get('month') or '')
        marks = {m.get('date'): m.get('label') for m in as_list(cal.get('marks')) if isinstance(m, dict)}
        first = int(cal.get('firstWeekday') or 0)
        days = int(cal.get('days') or 0)
        cells = [{'day': '', 'mark': ''} for _ in range(first)]
        for d in range(1, days + 1):
            cells.append({'day': str(d), 'mark': marks.get(f'{month}-{d:02d}') or ''})
        while len(cells) % 7:
            cells.append({'day': '', 'mark': ''})
        mn = int(cal.get('monthNumber') or 0)
        return {
            'monthNum': str(mn), 'yearText': str(cal.get('year') or ''), 'monthEn': MONTHS_EN[mn - 1] if 1 <= mn <= 12 else '',
            'milestoneLine': ', '.join(f'{_md(d)} · {lab}' for d, lab in marks.items()),
            # 사귄 날이 없는지는 content에 없다(기념일 0과 구별 못 함) - 지어내지 않고 빈 값(줄째 빠짐)
            'noStartNote': '',
            'weeks': [{'days': cells[i:i + 7]} for i in range(0, len(cells), 7)],
        }

    def appendix_pages(self, postcards: bool = True) -> list:
        """달력 1면 + 엽서 1면(사진이 있을 때). `postcards=False`면 엽서 면을 뺀다(쪽 수 규칙 ④ - 36쪽 넘을 때)."""
        b = self.b
        cal = as_dict(self.appendix.get('calendar'))
        pages = [self.PageSpec('appendix-calendar', self.appendix_content, {'calendar': self.calendar_values()}, {}, 'appendix')]
        cards = self.postcard_cards() if postcards else []
        for x in cards:
            b.show(x['path'])
        if cards:
            pc = [{'path': x['path'], 'caption': _kst_mmdd(x.get('capturedAt'))} for x in cards]
            pages.append(self.PageSpec('appendix-postcard', self.appendix_content, {'appendix': {'postcards': pc}}, {}, 'appendix'))
        self.toc.append(('appendix', f"달력 · {cal.get('monthNumber')}월" + (f' · 사진 엽서 {len(cards)}장' if cards else '')))
        self.postcards_shown = len(cards)
        return pages

    def next_month_pages(self) -> list:
        nm = as_dict(self.appendix.get('nextMonth'))
        if not nm:
            return []
        month = str(nm.get('month') or '')
        miles = [{'dateText': _md_weekday(m.get('date')), 'label': m.get('label')} for m in as_list(nm.get('milestones')) if isinstance(m, dict)]
        opening = [{'text': t} for t in as_list(nm.get('openingCorners')) if isinstance(t, str) and t]
        y, mo = int(month[0:4]), int(month[5:7])
        days = calendar.monthrange(y, mo)[1]
        sundays = sum(1 for d in range(1, days + 1) if _dt.date(y, mo, d).weekday() == 6)
        computed = {'next': {'monthNum': str(mo), 'monthLine': f'{y}년 {mo}월 · {days}일 · 일요일 {sundays}번',
                             # H3 Q3 - 다음 달 숫자 셋(일수 · 일요일 수 · 관계 기념일 수) - monthLine과 같은 계산 · 기념일 = 이 지면에 싣는 목록 수
                             **garden_fields.next_numbers(days, sundays, len(miles)),
                             # H3b Q3 - garden 틀 슬롯 이름(`@next.yearMonth` · `@next.anniversaryCount`)
                             'yearMonth': f'{y}년 {mo}월', 'anniversaryCount': str(len(miles)),
                             # 기념일 · 열 코너가 모두 없을 때만(README §2) - 지금은 기념일이 없으면 면째 빠지므로 늘 빈 값
                             'emptyLine': '' if (miles or opening) else '다음 달에는 표시할 기념일이 없습니다'}}
        self.toc.append(('next_month', f'기념일 {len(miles)}'))
        return [self.PageSpec('next', self._corner({'milestones': miles, 'openingCorners': opening}), computed, {}, 'next_month')]

    def errata(self) -> list:
        """⓪-b(R165-7) 지난 호 정정 - 운영 스크립트 길로만. 글이 있는 줄만."""
        c = as_dict(self.appendix.get('colophon'))
        return [{'where': as_dict(e).get('where'), 'text': as_dict(e).get('text')} for e in as_list(c.get('errata')) if as_dict(e).get('text')]

    def has_errata(self) -> bool:
        return bool(self.errata())

    def colophon_pages(self, theme: str, versions: list, template_version: str, margin_page: bool = False) -> list:
        """판권과 정오(디자인 v2.1.0 · R170-5). 정오가 있으면 2면(판권 `two` + 정오 `list`) · 없으면 1면(`one`) ·
        쪽 수 맞춤의 "판권 여백"(`margin_page`)이면 2면(판권 `two` + 정오 `none` - "이번 호에서 바로잡을 내용은 없습니다" + 창구).
        정정 창구는 1면이면 판권 면 · 2면이면 정오 면 아래(틀이 정함). 정오 목록이 넘치면 지면 검사 실패(자르기 0 · R152-2)."""
        c = as_dict(self.appendix.get('colophon'))
        corr = as_dict(c.get('correction'))
        # H3 ⑥(R181-8 · R158-3 정정) - 판권 줄은 "○○○○년 ○월호"만. 호 번호 · 발행일은 어느 지면에도 찍지 않는다(R21-3 - 번호는 발행 순서로
        # 정해지고 앱이 VolBadge로 얹는다). content의 `editionNumber`는 읽지 않는다(지금 판 · garden 모두)
        issue_label = f"{c.get('editionLabel')}"
        computed = {'colophon': {
            'issueLabel': issue_label,
            'names': ' · '.join(x for x in [c.get('nickname'), c.get('names')] if x),
            # R160-4 - 두 사람 이름이 없으면(content에 없음) 글 줄째 빠짐. 사진 · 펴낸 곳은 늘 참인 상수
            'writers': COLOPHON_WRITERS.format(names=c.get('names')) if c.get('names') else '',
            'photographers': COLOPHON_PHOTOGRAPHERS,
            'maker': COLOPHON_PUBLISHER,
            'typeset': f'틀 {template_version}' if template_version else '',
            'fonts': COLOPHON_FONTS,
            'themeLabel': theme or '',
            'versions': ' · '.join(v for v in versions if v),
        }}
        errata = self.errata()
        two = bool(errata) or margin_page
        computed['colophon']['pages'] = 2 if two else 1   # 변형 고르기(`compose.choose_variant` - one / two)만 읽는다(슬롯 0)
        payload = {'correction': f"바로잡을 내용은 {corr.get('path')}로 알려 주세요. {corr.get('email')}", 'errata': errata}
        self.toc.append(('colophon', '발행 정보 · 정정 창구'))
        first = self.PageSpec('colophon', self._corner(payload), computed, {}, 'colophon')
        if not two:
            return [first]
        second = self.PageSpec('colophon-errata', self._corner(payload), {'colophon': dict(computed['colophon'])}, {}, 'colophon')
        return [first, second]

    # -- 사진 한 장 --------------------------------------------------------

    def photo_break_candidates(self) -> list:
        return [x for x in as_list(self.appendix.get('photoBreaks')) if isinstance(x, dict) and isinstance(as_dict(x.get('photo')).get('path'), str)]

    def photo_break_pages(self, k: int) -> list:
        pages = []
        for x in self.photo_break_candidates()[:k]:
            photo = as_dict(x.get('photo'))
            self.b.show(photo['path'])
            if x.get('captionSource') == 'note':
                self.b.say('people', 'photoBreak', 'appendix.photoBreaks.caption', x.get('caption'))   # 사용자 원문
            # corner_type 없음 - 쉼 지면은 목차에 들지 않는다. 변형 land/port는 사진 비율(compose.choose_variant)
            payload = {'photo': {'path': photo['path'], 'width': photo.get('width'), 'height': photo.get('height')}, 'caption': x.get('caption'),
                       'date': garden_fields.kst_mmdd(photo.get('capturedAt'))}   # H3 Q5 - 그 사진의 기록 날짜 MM.DD(없으면 빈 값 - 큰 날짜째 빠짐)
            payload['photo']['dateLabel'] = payload['date']   # H3b Q5 - garden 틀 슬롯 `payload.photo.dateLabel`(같은 값)
            pages.append(self.PageSpec('photo-break', self._corner(payload), {}, {}, None))
        return pages

    # -- 발행 노트 ----------------------------------------------------------

    def note_rows(self, photo_breaks: int) -> list:
        """재료 표 새 줄(⑥) - 성격 정보 · 대화 묶음 · 부록 사진. 발행 노트 `@note.materials`에 그대로 더한다(README v2.0.0 §10 ③ 발행 노트)."""
        m = as_dict(self.appendix.get('noteMaterials'))
        pers = as_dict(m.get('personality'))
        have = sum(1 for k in ('a', 'b') if pers.get(k) is True)
        used_people = 2 if ('love_dna' in self.r or 'rough_guess' in self.r) else 0
        sessions = int(m.get('chatSessions') or 0)
        return [
            {'label': '성격 정보', 'collected': f'{have}명', 'used': f'{used_people}명'},
            {'label': '대화 묶음', 'collected': f'{sessions}개', 'used': f"지표 {sessions if 'rough_guess' in self.r else 0}개"},
            {'label': '부록 사진', 'collected': f"{int(m.get('photosCollected') or 0)}장", 'used': f'엽서 {self.postcards_shown}장 · 사진 한 장 {photo_breaks}장'},
        ]

    def empty_lines(self) -> list:
        pers = as_dict(as_dict(self.appendix.get('noteMaterials')).get('personality'))
        both = pers.get('a') is True and pers.get('b') is True
        out = []
        for t in ('love_dna', 'rough_guess'):
            row = self.b.corner_rows.get(t)
            if row is None or t in self.r:
                continue
            if row.get('status') == 'skipped':
                reason = SKIP20_NO_PERSONALITY if not both else (SKIP20_LITTLE_CHAT if t == 'rough_guess' else None)
            else:
                reason = None
            from compose import SKIP_REASON_OTHER  # noqa: E402
            out.append(f'{LABELS20[t][0]} — {reason or SKIP_REASON_OTHER}')
        return out

    def coeff_versions(self) -> list:
        """판권 '계산 기준' - 이 호에 쓴 계수 · 지표 판(content에 있는 것만)."""
        out = []
        dna = as_dict(as_dict(self.r.get('love_dna')).get('payload'))
        v = as_dict(dna.get('score')).get('coeffVersion')
        if v:
            out.append(str(v))
        mv = as_dict(self.appendix.get('noteMaterials')).get('chatMetricsVersion')
        if mv and 'rough_guess' in self.r:
            out.append(str(mv))
        return out
