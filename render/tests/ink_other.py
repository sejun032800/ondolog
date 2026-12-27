"""견본과 겹치는 값이 하나도 없는 ink 합성 권 - **시험 전용**(위임 m20-i1e ② 시험 8 · 견본 값이 남은 곳 찾기).

12월 합성 권(`ink_december.py`)의 꼴을 그대로 쓰고 값만 모두 바꾼다 - 이름 · 문장(글자마다 다른 글자로, 받침과 길이는 그대로) · 날짜(2028년 6월) · 시각 · 숫자.
`volumes()`는 재료의 양까지 다른 세 권을 준다 - 견본의 글자나 자리 값이 **세 권 모두에서** 보이는 칸이 남은 칸이다(`test_i1e_leftover.py`).

"""

from __future__ import annotations

import copy
import re
import sys

sys.dont_write_bytecode = True

import ink_december as dec

ISSUE_ROW = {'period_start': '2028-06-01', 'period_end': '2028-06-30', 'ordinal': 7}
COUPLE_ROW = {'relationship_start_date': '2025-10-20'}   # 2028-07-15가 1000일째
MATERIALS = {'messages': 846, 'photos': 71, 'dates': 5, 'memos': 34}
KEEP = {'path', 'photoPath', 'id', 'ref', 'key', 'kind', 'type', 'source', 'corner_type', 'stat', 'coeffVersion', 'status', 'gender', 'width', 'height', 'seq', 'no', 'icon', 'edition',
        'word', 'authorId', 'cornerName', 'firstIssue', 'sizeBytes'}


def word(s: str) -> str:
    """한글은 첫소리와 가운뎃소리를 옮긴다(받침은 그대로), 숫자는 다른 숫자로."""
    out = []
    for c in s:
        k = ord(c) - 0xAC00
        if 0 <= k < 11172:
            first, mid, last = k // 588, k % 588 // 28, k % 28
            c = chr(0xAC00 + ((first + 7) % 19) * 588 + ((mid + 4) % 21) * 28 + last)
        elif c.isdigit():
            c = str((int(c) + 3) % 9 + 1)
        elif c.isascii() and c.isalpha():
            base = 65 if c.isupper() else 97
            c = chr(base + (ord(c) - base + 5) % 26)
        out.append(c)
    return ''.join(out)


def day(m: re.Match) -> str:
    y, mo, d = map(int, m.groups())
    if (y, mo) == (2026, 12):
        return f'2028-06-{(d + 8) % 28 + 1:02d}'
    return f'2028-07-{d:02d}'


def clock(m: re.Match) -> str:
    return f'{(int(m.group(1)) + 1) % 24:02d}:{(int(m.group(2)) + 7) % 60:02d}'


def text(s: str) -> str:
    if re.match(r'^\d{4}-\d\d-\d\d', s):
        return re.sub(r'T(\d\d):(\d\d)', lambda m: 'T' + clock(m), re.sub(r'(\d{4})-(\d\d)-(\d\d)', day, s))
    if re.fullmatch(r'\d{1,2}:\d\d', s):
        return clock(re.match(r'(\d{1,2}):(\d\d)', s))
    if s in ('2027-01',):
        return '2028-07'
    m = re.fullmatch(r'12월 (\d)주차', s)
    if m:
        return f'6월 {int(m.group(1)) + 2}주차'
    if re.fullmatch(r'2026년 12월', s):
        return '2028년 6월'
    return word(s)


def numbers(v) -> set:
    if isinstance(v, dict):
        return set().union(*[numbers(x) for x in v.values()]) if v else set()
    if isinstance(v, list):
        return set().union(*[numbers(x) for x in v]) if v else set()
    if isinstance(v, str):
        return {int(x) for x in re.findall(r'\d+', v)}
    return {v} if isinstance(v, (int, float)) and not isinstance(v, bool) else set()


def swap(v, taken: set, key: str = ''):
    if key in KEEP or v is None or isinstance(v, bool):
        return v
    if isinstance(v, dict):
        return {k: swap(x, taken, k) for k, x in v.items()}
    if isinstance(v, list):
        return [swap(x, taken, key) for x in v]
    if isinstance(v, str):
        return text(v)
    if key == 'position':
        return (v + 2) % 7
    if isinstance(v, (int, float)):
        return next(x for x in [*range(int(v) + 3, 100), *range(int(v), 0, -1)] if x not in taken)   # 그 코너의 견본에 없는 수
    return v


NAMES = [word(n) for n in dec.NAMES]
LEAGUE_WEEKS = 5


def scenario() -> dict:
    """재료가 넉넉한 권 - 협찬 10곳 · 질문 셋 · 다섯 주 가운데 한 주는 대화 없음."""
    sc = dec.scenario()
    for row in sc['corners']:
        row['content'] = swap(row['content'], numbers(row['content']))
    get = lambda t: payload(sc, t)  # noqa: E731
    # 뜻이 서로 묶인 값은 손으로 맞춘다
    d = get('love_dna')
    d['score'].update(base=59, chatDelta=5, chatDeltaParts={'reply': 3, 'balance': 2}, total=64, firstIssue=False)
    d['testMonth'] = '1월'
    d['chat'].update(turnTakingPercent=87, received={'a': 57, 'b': 43}, initiation={'a': 39, 'b': 61}, replyMedian={'a': 12, 'b': 8}, replyTrendLine='첫째 주보다 다섯째 주의 간격이 길었습니다.',
                     replyWeekly=[{'weekLabel': f'6월 {k}주차', 'a': x, 'b': y} for k, (x, y) in enumerate(((9, 10), (None, None), (11, 2), (8, 14), (13, 12)), 1)])
    d['bigFive'] = [{**x, 'a': va, 'b': vb} for x, (va, vb) in zip(d['bigFive'], ((31, 47), (88, 53), (19, 92), (65, 24), (57, 38)))]
    d['sternberg'] = {k: {'a': va, 'b': vb, 'shared': min(va, vb)} for k, (va, vb) in {'intimacy': (34, 61), 'passion': (47, 21), 'commitment': (58, 66)}.items()}
    lg = get('league_monthly')
    lg['season'] = {'label': '2028년 6월', 'weekCount': 5, 'chatWeekCount': 4}
    for card, ovr, st in zip(lg['current']['cards'], (63, 54), ((67, 58, 47, 39, 59, 51), (69, 52, 33, 64, 41, 57))):
        card.update(ovr=ovr, stats=dict(zip(('pus', 'emp', 'att', 'def', 'tac', 'rea'), st)))
    cards = lg['current']['cards']
    stats = lambda i, w: {**cards[i]['stats'], 'pus': (52, 0, 57, 61, 66)[w] + 3 * i, 'emp': (49, 0, 55, 54, 58)[w] - 6 * i}  # noqa: E731
    lg['weeklyCards'] = [{'weekLabel': f'6월 {w + 1}주차', 'chatWeek': w != 1, 'cards': [{**cards[i], 'stats': stats(i, w)} for i in (0, 1)]} for w in range(5)]
    lg['matchMonth'] = {'possession': {'a': 61, 'b': 39}, 'shots': {'a': 11, 'b': 17}, 'received': {'a': 57, 'b': 43}, 'lateNight': {'a': 6, 'b': 9}, 'assists': {'a': 3, 'b': 5},
                        'rally': {'roundTrips': 16, 'date': '2028-06-19'}, 'switches': 3}
    lg['matchReport'].update(weekLabel='6월 · 5주')
    lg['statChanges'][0].update(name=NAMES[0], stat='emp')
    g = get('rough_guess')
    names = {x['no']: x['label'] for x in dec.rough_guess()['payload']['items']}   # 항목 이름은 엔진의 고정 글자다
    six = {x['no']: x for x in g['items']}
    for n, x in six.items():
        x['label'] = names[n]
    six[3].update(similar=False, line=word('기념일은 이쪽이 챙깁니다'), a={'name': NAMES[0], 'percent': 45}, b={'name': NAMES[1], 'percent': 73})
    for n, (va, vb, da, db) in {4: (720, 480, '12분', '8분'), 5: (39, 61, '39', '61'), 6: (74, 26, '74', '26')}.items():
        six[n].pop('text', None)
        six[n].update(a={'name': NAMES[0], 'value': va, 'display': da}, b={'name': NAMES[1], 'value': vb, 'display': db}, similar=False, line=f'{NAMES[n % 2]}님 {da} · {db}')
    guest = get('special_guest')
    guest.update(milestone={'label': '900일', 'date': '2028-06-06'}, responderCount=3, cheers=guest['cheers'][:3], responses=guest['responses'][:3])
    o = get('over_shoulder')
    o.update(activeCouples=3096, activeCouplesText='3,096쌍', weekday=[16, 11, 8, 23, 10, 17, 9], photoHours=[8, 11, 10, 16, 31, 7, 17])
    for x, v in zip(o['cells'], (61, 74, 28, 24, 35)):
        x.update(valueText=f'{v}%', nText='3,096쌍')
    get('sponsored').pop('monthLine')
    for x, w in zip(get('sponsored')['sponsors'], ('Tent', 'Lamp', 'Kiln', 'Moss', 'Pine', 'Salt', 'Wool', 'Rice', 'Clay', 'Oak')):
        x['word'] = w if x['word'] else ''
    iv = get('couple_interview')
    iv['rounds'] = [{**x, 'label': f'6월 {k}주차', 'periodStart': day_} for x, k, day_ in zip(iv['rounds'], (2, 3), ('2028-06-05', '2028-06-12'))]
    log = get('offline_setlog')
    log['columns'][0]['entries'].pop()
    log['columns'][1]['entries'] = log['columns'][1]['entries'][:2]
    a = get('appendix')
    a['noteMaterials'] = {'personality': {'a': True, 'b': False}, 'photosCollected': 37, 'setlog': {'entries': 15, 'days': 5, 'shown': 5},
                          'interview': {'monthRounds': 5, 'openedInMonth': 3, 'printed': 2, 'carriedIn': 0, 'answersCollected': 56},
                          'league': {'weekCount': 5, 'chatWeekCount': 4, 'chatApplied': True}, 'guestTextUnapproved': True}
    a['errata'] = [{'where': '6쪽', 'text': '사진 설명의 날짜를 바로잡습니다.'}, {'where': '11쪽', 'text': '이름 한 자가 잘못 적혔습니다.'}]
    a['colophon'] = {'people': [{'name': NAMES[0], 'sideLabel': '짝꿍 하나', 'romanName': 'DOYUN', 'gender': 'female'}, {'name': NAMES[1], 'sideLabel': '짝꿍 둘', 'romanName': 'GAEUL', 'gender': 'male'}],
                     'errata': a.pop('errata')}
    return {'corners': sc['corners'], 'materials': MATERIALS}


def payload(sc: dict, t: str) -> dict:
    return next(x['content']['payload'] for x in sc['corners'] if x['corner_type'] == t)


def without(sc: dict, *types: str) -> dict:
    return {**sc, 'corners': [x for x in sc['corners'] if x['corner_type'] not in types]}


def few() -> dict:
    """재료가 적은 권 - 대화를 넣지 않은 두 사람의 결 · 연애리그, 값이 없는 어림짐작 항목, 빈 칸이 있는 어깨너머, 협찬 5곳, 물음 둘, 정류장 셋."""
    sc = without(copy.deepcopy(scenario()), 'sweet_words')
    d = payload(sc, 'love_dna')
    d['score'].update(chatDelta=None, chatDeltaParts=None, chatApplied=False, total=59)
    d.pop('chat')
    lg = payload(sc, 'league_monthly')
    lg.update(chatApplied=False, statChanges=[])
    lg['season']['chatWeekCount'] = 0
    lg['matchMonth'].update(possession={'a': 100, 'b': 0}, lateNight={'a': 4, 'b': None}, received=None, shots={'a': 0, 'b': 0}, assists={'a': 0, 'b': 0}, rally={'roundTrips': 0, 'date': None}, switches=0)
    payload(sc, 'appendix')['noteMaterials']['league'].update(chatWeekCount=0, chatApplied=False)
    g = payload(sc, 'rough_guess')
    g['items'] = [x for x in g['items'] if x['no'] in (1, 3, 5)]
    g['monthlyTopic'] = None
    o = payload(sc, 'over_shoulder')
    o['photoHours'][1] = o['photoHours'][6] = None
    o['cells'][0]['valueText'] = o['cells'][1]['valueText'] = ''
    sp = payload(sc, 'sponsored')
    sp['sponsors'] = [{k: v for k, v in x.items() if k != 'icon'} for x in sp['sponsors'][:5]]   # 견본 그림을 쓰지 않는 보통 협찬 - 로고가 없으면 자리도 비어야 한다
    da = payload(sc, 'date_archive')
    main = next(x for x in da['articles'] if x.get('featured'))
    main['closingQuestions'] = main['closingQuestions'][:2]
    main['stops'] = main['stops'][3:]
    iv = payload(sc, 'couple_interview')
    iv['rounds'] = iv['rounds'][1:]
    return sc


def many() -> dict:
    """정류장이 많고(아홉) 정오가 긴 권 - 기사 하나, 게스트 질문 하나."""
    sc = without(copy.deepcopy(scenario()), 'offline_setlog', 'over_shoulder')
    da = payload(sc, 'date_archive')
    main = next(x for x in da['articles'] if x.get('featured'))
    more = [{**copy.deepcopy(s), 'time': f'{8 + k}:3{k}'} for k, s in enumerate(main['stops'][:4])]
    for k, s in enumerate(more):
        for n, p in enumerate(s.get('photos') or []):
            p['path'] = p['path'].replace('dec-', f'dec-more{k}{n}-')
            p['capturedAt'] = f"{p['capturedAt'][:11]}{8 + k:02d}:3{k}:00+09:00"
    main['stops'] = [{**s, 'seq': n} for n, s in enumerate(more + main['stops'][:5], 1)]
    tm = payload(sc, 'this_month')
    tm['articles'] = tm['articles'][:2]
    payload(sc, 'appendix')['colophon']['errata'] = [{'where': f'{n}쪽', 'text': f'{n}째 줄의 낱말을 바로잡습니다.'} for n in range(4, 11)]
    guest = payload(sc, 'special_guest')
    guest['questions'] = guest['questions'][:1]
    guest['responses'] = [{**r, 'answers': r['answers'][:1]} for r in guest['responses']]
    return sc


def volumes() -> list:
    return [('넉넉한 권', scenario()), ('적은 권', few()), ('많은 권', many())]
