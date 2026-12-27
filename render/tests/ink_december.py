"""12월 합성 권의 입력 - **시험 전용**(위임 m20-i1 가-4 2). 제품 코드는 이 파일을 부르지 않는다(`test_i1_ink`가 확인).

견본 글자는 옮겨 적지 않고 ink 틀(`render/issue/ink/pages/*.html`)에서 자리(sid · slot)로 읽는다 - 견본이 바뀌면 이 권도 함께 바뀐다.
2.0-NF의 칸(게스트 진술 꼴 · 응원 · 이름표 · 셋로그 장소 · 25쪽 대화 칸 · 협찬 여러 자리)은 저장 스키마(`src/types/corners/storedContent.ts`)와 같은 꼴로 준다.
아직 저장되지 않아 여기서만 주는 값: 성격 검사를 한 달(`testMonth`) / 어깨너머 요일 · 시간대 / 매치 리포트의 유효슈팅 · 늦은 밤 · 어시스트 두 사람 값과 왕복 · 교체 횟수 /
어림짐작의 두 줄 문장(`text`) / 협찬 로고 그림(틀의 견본 도형 - `icon`) / 셋로그 짧은 이름(칸은 계약에 있고 고르는 일은 I2 나).
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True

from bs4 import BeautifulSoup, NavigableString

import fixtures as fx
import ink_placement as placing
from ink_page import INK_PAGES_DIR

A, B = '세준', '서영'
START = '2025-07-31'   # 2027-01-01이 520일째 · 2026-12-12가 500일
ISSUE_ROW = {'period_start': '2026-12-01', 'period_end': '2026-12-31', 'ordinal': 1}
COUPLE_ROW = {'relationship_start_date': START}
LABELS = [{'name': A, 'sideLabel': '남자친구', 'romanName': 'SEJUN', 'gender': 'male'}, {'name': B, 'sideLabel': '여자친구', 'romanName': 'SEOYEONG', 'gender': 'female'}]
NAMES = [A, B]
MATERIALS = {'messages': 317, 'photos': 46, 'dates': 5, 'memos': 11}   # 견본(메시지 120 · 사진 64 · 데이트 3 · 메모 7)과 겹치지 않는 값 - 겹치면 견본 값이 남아도 모른다


class Sample:
    def __init__(self, stem: str) -> None:
        self.soup = BeautifulSoup((INK_PAGES_DIR / f'{stem}.html').read_text(encoding='utf-8'), 'html.parser')

    @staticmethod
    def text(el) -> str:
        out = []
        for c in el.children:
            if isinstance(c, NavigableString):
                out.append(str(c))
            elif c.name == 'br':
                out.append('\n')
            elif not c.has_attr('data-const') and not c.has_attr('data-slot'):
                out.append(Sample.text(c))
        return re.sub(r'[ \t]*\n[ \t]*', '\n', ''.join(out)).strip()

    def sid(self, sid: str) -> str:
        return self.text(self.soup.select_one(f'[data-sid="{sid}"]'))

    def slots(self, name: str) -> list:
        return [self.text(e) for e in self.soup.find_all(attrs={'data-slot': name})]


def photo(entry: str, at: str, width: int = 1800, height: int = 2400) -> dict:
    return {**fx.photo(entry, width, height), 'capturedAt': f'2026-{at}:00+09:00'}


def date_archive() -> dict:
    op, st, ni, cl = (Sample(x) for x in ('da-opener', 'da-stops', 'da-night', 'da-close'))
    times = ['11:20', '12:40', '14:10', '16:30', '19:50', '21:30']
    places = op.slots('.placeName') + st.slots('.placeName')[:2] + ni.slots('.placeName') + cl.slots('.placeName')[0:1] + cl.slots('.placeName')[-1:]
    memo = lambda s, k=0: [x for x in s.slots('.userNotes[0].text') if x][k]  # noqa: E731
    notes = [(memo(op), B), None, (memo(st), A), (memo(ni), B), (memo(cl), A), (memo(cl, -1), B)]
    stops = []
    for i, (t, p, n) in enumerate(zip(times, places, notes), 1):
        stops.append(fx.stop(i, t, p, [photo(f'dec-stop{i}', f'12-06T{"22:40" if i == 6 else t}')], [fx.memo(*n)] if n else [], st.slots('.aiCaption')[0]))
    other = lambda d, tag, n, place, note: fx.article(d, '강변 산책', '서울', [fx.stop(1, '18:10', place, [photo(f'{tag}-{k}', f'{d[5:]}T18:{10 + k}') for k in range(n)], note, '강가를 걸었습니다.')])  # noqa: E731
    main = fx.article('2026-12-06', op.slots('payload.articles[featured].title')[0], '과천, 서울', stops, featured=True)
    river = other('2026-12-19', 'dec-river', 14, '한강 계단', [fx.memo('강 건너 불빛이 유난히 가까웠다.', A)])
    night = other('2026-12-27', 'dec-night', 10, '한강 산책길', [])
    # 엽서는 그달 데이트의 사진에서, 서로 다른 장소로 고른다(I2 라)
    river['stops'][0]['photos'][10], night['stops'][0]['photos'][0] = photo('dec-card1', '12-21T14:00'), photo('dec-card2', '12-22T15:00')
    main['closingQuestions'] = [{'type': t, 'text': x} for t, x in zip(('rating', 'recall', 'suggestion'), cl.slots('.text'))]
    return fx.date_archive([main, river,
                            night], label='2026년 12월')


def sweet_words() -> dict:
    s = Sample('sweet-words')
    subs = []
    for text, line in list(zip(s.slots('.text'), s.slots('.dateLine')))[:13]:
        day, who = line.split(' — ')
        subs.append({**fx.sub(who, text, f'20{day.replace(".", "-")}T21:00:00+09:00')})
    return {**fx.sweet_words([], subs, '2026년 12월')}


def this_month() -> dict:
    op, s1, s2, pr = (Sample(x) for x in ('tm-opener', 'tm-story', 'tm-story-dark', 'tm-story-pair'))
    ev = lambda tag, at: [{'type': 'photo', 'id': f'dec-{tag}', 'at': f'2026-{at}:00+09:00', 'photoPath': fx.dest(f'dec-{tag}'), 'width': 1800, 'height': 2400, 'capturedAt': f'2026-{at}:00+09:00'}]  # noqa: E731
    quote = lambda s, k=0: {'text': s.slots('payload.articles[i].quote.text')[k], 'attribution': s.slots('payload.articles[i].quote.attribution')[k]}  # noqa: E731
    arts = [fx.tm_article(1, s1.slots('payload.articles[i].title')[0], '\n'.join(s1.slots('.text')), ev('tm1', '12-09T18:57')),
            fx.tm_article(2, s2.slots('payload.articles[i].title')[0], '\n'.join(s2.slots('.text')), ev('tm2', '12-14T17:20'))]
    arts[0].update(kicker=s1.slots('payload.articles[i].kicker')[0], quote=quote(s1))
    arts[1].update(quote=quote(s2))
    for k, (t, body) in enumerate(zip(pr.slots('.title'), pr.slots('.body'))):
        arts.append(fx.tm_article(3 + k, t, body, ev(f'tm{3 + k}', ('12-20T14:10', '12-21T15:00')[k])))
    arts[2]['quote'] = quote(pr)
    out = fx.this_month(op.sid('09.005') if op.soup.select_one('[data-sid="09.005"]') else op.slots('payload.theme.headline')[0], arts, [], pr.slots('payload.closing')[0])
    out['payload']['theme']['signals'] = [{'kind': 'place', 'value': '한강 계단', 'count': 14}]
    out['payload']['theme']['lead'] = op.slots('payload.theme.lead')[0]
    return out


def setlog() -> dict:
    a, b, t = Sample('setlog-side-a'), Sample('setlog-side-b'), Sample('setlog-table')
    cols = []
    for tag, s, who, short in (('a', a, A, [x for x in t.slots('.a.shortLabel') if x]), ('b', b, B, [x for x in t.slots('.b.shortLabel') if x])):
        cols.append({'name': who, 'entries': [
            {'time': h, 'placeName': p, 'text': x, 'shortLabel': q, 'photo': {k: v for k, v in photo(f'dec-set-{tag}{n}', f'12-17T{h}').items()}}
            for n, (h, p, x, q) in enumerate(zip(s.slots('.time'), s.slots('.placeName'), s.slots('.text'), short), 1)]})
    return {'header': {'cornerName': '각자의 하루'}, 'payload': {'day': '2026-12-17', 'dayText': a.slots('payload.dayText')[0], 'columns': cols,
                                                              'overlap': {'a': 1, 'b': 1}, 'overlapLine': a.slots('payload.overlapLine')[0], 'notShown': []}}


def interview() -> dict:
    s = Sample('interview')
    first = {k: s.slots(k) for k in ('.seq', '.typeLabel', '.text', '.name', '.own', '.predictedByPartner')}
    sys.path.insert(0, str(INK_PAGES_DIR.parent / 'tools'))
    try:
        from cases import IV2
    finally:
        sys.path.pop(0)
    second = IV2['textSeq']
    rounds = []
    for k, (src, start) in enumerate(((first, '2026-12-01'), (second, '2026-12-08')), 1):   # 3 · 4회차는 한 사람만 답해 열리지 않았다 - 저장되지 않고 회차 수에만 든다(`interviewRounds.ts`)
        qs = []
        for q in range(4):
            own, guess = src['.own'][2 * q:2 * q + 2], src['.predictedByPartner'][2 * q:2 * q + 2]
            # 틀은 답 옆에 상대의 짐작을 놓는다 - 저장은 짐작한 사람의 답 안에 있다
            qs.append({'ref': f'q{q + 1}', 'text': src['.text'][q], 'typeLabel': src['.typeLabel'][q],
                       'answers': [{'name': A, 'own': own[0], 'predicted': guess[1]}, {'name': B, 'own': own[1], 'predicted': guess[0]}]})
        rounds.append({'label': f'12월 {k}주차', 'periodStart': start, 'carried': False, 'questions': qs})
    return {'header': {'cornerName': '우리 사이'}, 'payload': {'rounds': rounds}}


PEOPLE = (('지현', '대학 동기', (0, 4, 1)), ('수아', '고등학교 친구', (1, 5, 0)), ('민호', '회사 동료', (5, 1, 2)), ('하린', '동아리 선배', (3, 2, 3)))


def guest() -> dict:
    pages = [Sample(x) for x in ('guest-open', 'guest-q', 'guest-q-b')]
    cheers = [{'message': m, 'author': who.removeprefix('— ')} for s in pages[1:] for m, who in zip(s.slots('.message'), s.slots('.author'))]
    said = [dict(zip([x for x in s.slots('.nickname')], s.slots('.text'))) for s in pages]
    for s, d in zip(pages, said):   # 글이 있는 이름표만(선 위 이름표는 글이 없다)
        box = s.soup.find(attrs={'data-repeat': '@guest.qResponses'})
        names = [Sample.text(e) for e in box.find_all(attrs={'data-slot': '.nickname'})]
        texts = [Sample.text(e) for e in box.find_all(attrs={'data-slot': '.text'})]
        d.clear()
        d.update(zip(names, texts))
    return {'header': {**fx.GUEST_HEADER, 'periodLabel': '2026년 12월'}, 'payload': {
        'milestone': {'label': '500일', 'date': '2026-12-12'}, 'responderCount': 4, 'cheers': cheers,
        'questions': [{'ref': 'abc'[k], 'seq': k + 1, 'text': s.slots('payload.questions[i].statement')[0], 'statement': s.slots('payload.questions[i].statement')[0]} for k, s in enumerate(pages)],
        'responses': [{'nickname': n, 'relation': r, 'answers': [{'text': said[k][n], 'position': cells[k]} for k in range(3)]} for n, r, cells in PEOPLE]}}


def love_dna() -> dict:
    m, h = Sample('dna-match'), Sample('dna-hearts')
    out = fx.love_dna_content(78, m.sid('p25.007'))
    p = out['payload']
    p['score'] = {'base': 71, 'chatDelta': 7, 'chatDeltaParts': {'reply': 4, 'balance': 3}, 'chatApplied': True, 'total': 78, 'coeffVersion': 'dna_v0', 'previousTotal': None, 'delta': None, 'firstIssue': True}
    p['testMonth'] = '11월'
    big = {'o': (72, 78), 'c': (81, 58), 'e': (44, 69), 'a': (70, 74), 'n': (100 - 63, 100 - 55)}
    p['bigFive'] = [{'key': k, 'label': k, 'a': v[0], 'b': v[1]} for k, v in big.items()]
    p['sternberg'] = {k: {'a': a, 'b': b, 'shared': min(a, b)} for k, (a, b) in {'intimacy': (86, 90), 'passion': (78, 82), 'commitment': (88, 76)}.items()}
    p['attachmentCombo'] = {**p.get('attachmentCombo', {}), 'headline': h.sid('p27.036')}
    p['chat'] = {'turnTakingPercent': 96, 'replyMedian': {'a': 3, 'b': 5}, 'replyTrendLine': '첫째 주보다 넷째 주의 간격이 짧았습니다.', 'initiation': {'a': 52, 'b': 48}, 'received': {'a': 49, 'b': 51},
                 'replyWeekly': [{'weekLabel': f'12월 {w}주차', 'a': x, 'b': y} for w, (x, y) in enumerate(zip((6, 4, 3, 3), (7, 5, 5, 4)), 1)]}
    return out


def rough_guess() -> dict:
    g, m = Sample('rough-guess'), Sample('rough-guess-measured')
    pair = lambda va, vb, da, db: {'a': {'name': A, 'value': va, 'display': da}, 'b': {'name': B, 'value': vb, 'display': db}}  # noqa: E731
    items = [
        {'no': 1, 'key': 'confess', 'label': '먼저 고백했을 확률', 'source': 'estimate', 'kind': 'prob', 'similar': False, 'subject': B, 'percent': 62, 'line': g.sid('p28.016')},
        {'no': 2, 'key': 'yield', 'label': '한발 먼저 물러서는 쪽', 'source': 'estimate', 'kind': 'prob', 'similar': False, 'subject': A, 'percent': 71, 'line': g.sid('p28.020')},
        {'no': 3, 'key': 'anniversary', 'label': '기념일 챙기는 정도', 'source': 'estimate', 'kind': 'prob', 'similar': True, 'line': '두 사람 비슷합니다', 'detail': g.sid('p28.023'),
         'a': {'name': A, 'percent': 84}, 'b': {'name': B, 'percent': 79}},
        {'no': 4, 'key': 'reply_speed', 'label': '답장 속도', 'source': 'measured', 'kind': 'pair', 'similar': False, 'text': m.sid('p29.041'), **pair(180, 300, '3분', '5분')},
        {'no': 5, 'key': 'talk_first', 'label': '먼저 말을 거는 쪽', 'source': 'measured', 'kind': 'pair', 'similar': True, **pair(52, 48, '52', '48')},
        {'no': 6, 'key': 'emoji', 'label': '이모지를 더 쓰는 쪽', 'source': 'measured', 'kind': 'pair', 'similar': False, 'text': m.sid('p29.049'), **pair(36, 64, '36', '64')}]
    return {'header': {'cornerName': '어림짐작'}, 'payload': {
        'items': items, 'busiestDay': {'date': '2026-12-13', 'line': m.slots('payload.busiestDay.line')[0]},
        'monthlyTopic': {'title': '메뉴 고르는 시간', 'barLabel': '메뉴', 'item': {'line': g.sid('p28.030'), 'subject': A, 'percent': 66, 'similar': False}}}}


def league() -> dict:
    c, r = Sample('league-cards'), Sample('league-report')
    keys = ('pus', 'emp', 'att', 'def', 'tac', 'rea')
    cards = [{'name': who, 'ovr': int(c.sid(f'p30.{o:03d}')), 'stats': {k: int(c.sid(f'p30.{o + 6 + 3 * n:03d}')) for n, k in enumerate(keys)}} for who, o in ((A, 11), (B, 33))]
    weeks = {'pus': ((68, 70, 71, 73), (80, 79, 79, 78)), 'emp': ((74, 75, 77, 78), (79, 80, 82, 83))}
    weekly = [{'weekLabel': f'12월 {w + 1}주차', 'chatWeek': True, 'cards': [
        {'name': cards[i]['name'], 'ovr': cards[i]['ovr'], 'stats': {**cards[i]['stats'], 'pus': weeks['pus'][i][w], 'emp': weeks['emp'][i][w]}} for i in (0, 1)]} for w in range(4)]
    item = lambda k, x, y, **m: {'key': k, 'label': k, 'measured': True, 'a': x, 'b': y, 'valueText': f'{x} : {y}', **m}  # noqa: E731
    pair = lambda k, v: {'key': k, 'label': k, 'measured': True, 'valueText': v}  # noqa: E731
    report = [pair('possession', '47 : 53'), item('shots_on_target', 38, 45), item('pass_accuracy', 0, 0, rallyText=r.sid('p31.020'), descText=r.sid('p31.019')),
              pair('give_take_balance', '51 : 49'),   # 저장 값 = 각자가 답한 비율 - 31쪽은 받은 사람 쪽에 놓아 49 : 51
              item('substitution', 0, 0, countText=r.sid('p31.029')), item('late_night', 14, 19), item('assists', 21, 34)]
    return {'header': {'cornerName': '연애리그'}, 'payload': {
        'season': {'label': '2026년 12월', 'weekCount': 4, 'chatWeekCount': 4}, 'chatApplied': True, 'coeffVersion': 'league_v0', 'current': {'cards': cards}, 'weeklyCards': weekly,
        'matchMonth': {'possession': {'a': 47, 'b': 53}, 'shots': {'a': 38, 'b': 45}, 'received': {'a': 49, 'b': 51}, 'lateNight': {'a': 14, 'b': 19}, 'assists': {'a': 21, 'b': 34},
                       'rally': {'roundTrips': 27, 'date': '2026-12-13'}, 'switches': 2},   # 한 달치(R222-2) - 견본과 같은 값이라 캔버스와 견줄 수 있다
        'matchReport': {'weekLabel': '12월 · 4주', 'items': report}, 'statBreakdown': [], 'statChanges': [{'name': A, 'stat': 'pus', 'from': 68, 'to': 73, 'delta': 5, 'explanation': r.slots('.explanation')[0]}]}}


def over_shoulder() -> dict:
    cells = [('date_photo', 82), ('date_memo', 37), ('setlog_couples', 41), ('chat_weekday', 18), ('photo_timeband', 27)]
    return {'header': {'cornerName': '어깨너머'}, 'payload': {
        'activeCouples': 1284, 'activeCouplesText': '1,284쌍', 'cells': [{'key': k, 'label': k, 'valueText': f'{v}%', 'nText': '1,284쌍'} for k, v in cells],
        'weekday': [12, 13, 13, 14, 15, 15, 18], 'photoHours': [6, 14, 22, 27, 21, 9, None], 'redactedText': None}}


def sponsored() -> dict:
    out = []
    for stem, prefix, order in (('sponsored', 'p34', (14, 21, 35, 42, 28)), ('sponsored-more', 'p35', (12, 19, 26, 33, 40))):
        s = Sample(stem)
        words = [e for k in range(4) for e in s.slots(f'@sponsor.words[{k}]')]
        for n, o in enumerate(order):
            at = lambda d: s.sid(f'{prefix}.{o + d:03d}')  # noqa: E731, B023
            cat, _, area = at(4).partition(' · ')
            out.append({'name': at(0), 'nameEn': at(1), 'category': cat, 'area': area, 'body': at(5), 'benefit': at(6), 'icon': 'template', 'word': words[n] if n < len(words) else ''})
    return {'header': {'cornerName': '협찬'}, 'payload': {'sponsors': out, 'monthLine': '반지를 맞추고, 하룻밤 묵고, 사진을 남기고, 편지를 부치는 곳까지.'}}


def appendix() -> dict:
    cards = [{**photo(f'dec-card{k}', at), 'capturedAt': f'2026-{at}:00+09:00'} for k, at in ((1, '12-21T14:00'), (2, '12-22T15:00'))]   # R207-10 - 엽서는 그달 사진
    return {'header': {'cornerName': '부록'}, 'payload': {
        'calendar': {'month': '2027-01', 'marks': []}, 'postcards': cards, 'photoBreaks': [],
        'nextMonth': None,   # 2027년 1월에는 기념일이 없다 - 엔진(`nextMonthFacts`)이 빈 값을 낸다
        'colophon': {'people': LABELS}, 'noteMaterials': {'personality': {'a': True, 'b': True}, 'photosCollected': 21, 'setlog': {'entries': 9, 'days': 3, 'shown': 7},
                                          'interview': {'monthRounds': 4, 'openedInMonth': 2, 'printed': 2, 'carriedIn': 0, 'answersCollected': 48}, 'guestTextUnapproved': False,
                                          'league': {'weekCount': 4, 'chatWeekCount': 4, 'chatApplied': True}}}}


def scenario() -> dict:
    parts = {'date_archive': date_archive(), 'sweet_words': sweet_words(), 'this_month': this_month(), 'offline_setlog': setlog(), 'couple_interview': interview(),
             'special_guest': guest(), 'love_dna': love_dna(), 'rough_guess': rough_guess(), 'league_monthly': league(), 'over_shoulder': over_shoulder(),
             'sponsored': sponsored(), 'appendix': appendix()}
    return {'corners': [fx.corner_row(t, c, seq=n) for n, (t, c) in enumerate(parts.items(), 1)], 'materials': MATERIALS}


# 캔버스와 같은 자리에 같은 견본 사진(`ONDOLOG_ink_v4_2_5_samples.zip` - v4.2.7에도 같은 사진의 파일 이름 - 사진은 저장소에 들이지 않는다)
SAMPLE_OF = {
    'dec-stop1': 'da-park', 'dec-river-8': 'cover-rose', 'dec-stop2': 'da-apt', 'dec-stop3': 'da-cafe', 'dec-stop4': 'da-paint', 'dec-stop5': 'da-night', 'dec-stop6': 'da-bar',
    'dec-river-0': 'tm-river', 'dec-tm1': 'tm-tablet', 'dec-tm2': 'tm-exhibit', 'dec-tm3': 'tm-bookcafe', 'dec-tm4': 'tm-ivy',
    'dec-set-a1': 'setlog-a-sandwich', 'dec-set-a2': 'setlog-a-meal', 'dec-set-a3': 'setlog-a-laptop', 'dec-set-a4': 'setlog-a-laundry',
    'dec-set-b1': 'setlog-b-toast', 'dec-set-b2': 'setlog-b-brick', 'dec-set-b3': 'setlog-b-dog',
    'dec-river-1': 'guest-flowers', 'dec-river-2': 'guest-typewriter', 'dec-river-3': 'guest-tickets', 'dec-river-4': 'guest-cone', 'dec-river-5': 'guest-cards', 'dec-river-6': 'guest-dessert',
    'dec-river-7': 'dna-hands', 'dec-river-9': 'calendar-cafe', 'dec-card1': 'postcard-torii', 'dec-card2': 'postcard-nanzen'}


# 샘플 40쪽의 자리 -> 이 권의 사진. 사람이 고른 배치다(29쪽은 7쪽의 사진을 다시 싣는다)
CANVAS = {
    'cover': 'dec-river-8', 'da-hero': 'dec-stop1', 'da-stop-1': 'dec-stop2', 'da-stop-2': 'dec-stop3', 'da-night': 'dec-stop4', 'da-close-big': 'dec-stop5', 'da-close-small': 'dec-stop6',
    'tm-opener': 'dec-river-0', 'tm-story': 'dec-tm1', 'tm-story-dark': 'dec-tm2', 'tm-pair-1': 'dec-tm3', 'tm-pair-2': 'dec-tm4',
    'setlog-open-1': 'dec-set-a1', 'setlog-open-2': 'dec-set-a2', 'setlog-open-3': 'dec-set-a3', 'setlog-a': 'dec-set-a4', 'setlog-table': 'dec-set-b1', 'setlog-b-1': 'dec-set-b2', 'setlog-b-2': 'dec-set-b3',
    'guest-open-1': 'dec-river-1', 'guest-open-2': 'dec-river-2', 'guest-q-1': 'dec-river-3', 'guest-q-2': 'dec-river-4', 'guest-qb-1': 'dec-river-5', 'guest-qb-2': 'dec-river-6',
    'dna': 'dec-river-7', 'guess': 'dec-stop6', 'calendar': 'dec-river-9', 'postcard-1': 'dec-card1', 'postcard-2': 'dec-card2'}


def canvas_book() -> placing.Book:
    """샘플과 같은 배치 - 고르지 않고 저장된 배치로 다시 찍는 길을 쓴다."""
    at = lambda sid: dict(zip('xy', (round(v * 100, 1) for v in placing.RULES[sid].at)))  # noqa: E731
    return placing.Book(stored={sid: {'photo': fx.dest(stem), 'label': '', **at(sid)} for sid, stem in CANVAS.items()})


def photo_bytes(folder: Path | None = None):
    """사진 - 합성 그림. `folder`(저장소 밖 견본 사진 폴더)를 주면 `SAMPLE_OF`의 사진을 쓰고, 한 장이라도 없으면 멈춘다."""
    import local_volumes as lv

    def get(dest: str) -> bytes:
        stem = Path(dest).stem
        if folder is not None:
            return (folder / f'{SAMPLE_OF[stem]}.jpg').read_bytes()
        return lv.ink_test_photo(sum(map(ord, stem)) % 80)
    return get
