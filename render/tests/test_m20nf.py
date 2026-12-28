"""2.0-NF ② · ④(위임 m20-nf) 렌더 - 새 저장 칸이 들어와도 v2.2.0은 글자까지 같다 · ink는 계약 꼴의 값으로 지면을 채운다. 합성 재료만. 브라우저 0."""

from __future__ import annotations

import copy
import datetime as dt
import re
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

from bs4 import BeautifulSoup  # noqa: E402

import fixtures as fx  # noqa: E402
import ink_charts as charts  # noqa: E402
import ink_compose as ic  # noqa: E402
import ink_december as dec  # noqa: E402
import ink_page as ip  # noqa: E402
import local_volumes as lv  # noqa: E402
import measured  # noqa: E402
import render_issue as r  # noqa: E402
from compose import compose_issue  # noqa: E402

THEMES = ('basic', 'lovely', 'ondol', 'garden')
TEMPLATES = {t: r.load_templates(r.pages_dir_for(t)) for t in THEMES}
STATEMENTS = ('둘이 함께 있으면 시험 문장 가다.', '먼저 연락하는 쪽은 늘 시험 문장 나다.', '시험 문장 다다.')
MARKS = {'relation': '표식관계', 'cheer': '표식응원', 'side': '표식편이름', 'roman': 'Markroman', 'place': '표식장소', 'second': '표식둘째상점'}


def payload(sc, t):
    return next(x for x in sc['corners'] if x['corner_type'] == t)['content']['payload']


def materials(sc):
    for x in sc['corners']:
        nm = ((x.get('content') or {}).get('payload') or {}).get('noteMaterials')
        if nm:
            return nm
    raise AssertionError('발행 노트 재료가 없다')


def compose(sc):
    return compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': sc['theme']}, [fx.A, fx.B], sc['corners'], sc.get('materials', lv.MATERIALS))


def html(comp):
    return [r.fill_page(p, comp.theme, TEMPLATES[comp.theme]) for p in comp.pages]


def add_cells(sc):
    """엔진 ②가 더하는 선택 칸을 모두 넣는다(옛 칸은 그대로)."""
    p = payload(sc, 'love_dna')
    p['score']['chatDeltaParts'] = {'reply': 6, 'balance': 3}
    p['chat'] = {'initiation': {'a': 52, 'b': 48}, 'replyMedian': {'a': 7, 'b': 12}, 'replyTrendLine': '첫째 주보다 넷째 주의 간격이 짧았습니다.',
                 'replyWeekly': [{'weekLabel': '9월 1주차', 'a': 9, 'b': None}, {'weekLabel': '9월 2주차', 'a': 0.5, 'b': 12}]}
    for col in payload(sc, 'offline_setlog')['columns']:
        col['entries'][0]['placeName'] = MARKS['place']
    ad = payload(sc, 'sponsored')
    blank = {k: None for k in ('nameEn', 'category', 'area', 'benefit', 'logo', 'word')}
    ad['sponsors'] = [{**blank, 'slotNo': 1, 'name': ad['brand'], 'headline': ad['headline'], 'body': ad['body'], 'image': ad['image']},
                      {**blank, 'slotNo': 2, 'name': MARKS['second'], 'headline': '문구', 'body': None, 'image': None}]
    row = next((x for x in sc['corners'] if x['corner_type'] == 'colophon'), None)
    if row:
        row['content']['payload'].setdefault('colophon', {})['people'] = [
            {'name': fx.A, 'sideLabel': MARKS['side'], 'romanName': MARKS['roman'], 'gender': 'male'}, {'name': fx.B}]
    return row is not None


def statement_guest():
    """새 꼴 - 보낸 차례대로 넷(칸 값은 일부러 거꾸로) · 넷째는 칸만."""
    def person(k, position, text):
        return {'nickname': f'시험손님{k}', 'relation': MARKS['relation'], 'answers': [{'text': f'{text}{i}' if text else '', 'position': position} for i in range(3)]}
    return {'milestone': {'label': '500일', 'date': '2026-09-27'},
            'questions': [{'ref': ref, 'text': t, 'seq': k, 'statement': t} for k, (ref, t) in enumerate(zip('abc', STATEMENTS), 1)],
            'responses': [person(1, 6, '먼저 온 글'), person(2, 3, '둘째 글'), person(3, 0, '셋째 글'), person(4, 2, '')],
            'cheers': [{'message': MARKS['cheer'], 'author': '시험손님1'}], 'responderCount': 4}


class NewCellsInV220(unittest.TestCase):
    def test_same_html_with_and_without_new_cells(self):
        for theme in THEMES:
            with self.subTest(theme=theme):
                sc = fx.m20c_scenario(theme, guest='four', over_shoulder='open', sponsored=True, setlog='both')
                plain = html(compose(copy.deepcopy(sc)))
                self.assertTrue(add_cells(sc), '판권 행이 없다')
                self.assertEqual(html(compose(sc)), plain)

    def test_statement_guest_keeps_sent_order_and_prints_no_new_cells(self):
        for theme in THEMES:
            with self.subTest(theme=theme):
                sc = fx.m20c_scenario(theme, guest='four')
                next(x for x in sc['corners'] if x['corner_type'] == 'special_guest')['content']['payload'] = statement_guest()
                text = ' '.join(r.output_visible_text(h) for h in html(compose(sc)))
                at = [text.index(w) for w in ('먼저 온 글0', '둘째 글0', '셋째 글0')]
                self.assertEqual(at, sorted(at))
                self.assertIn(STATEMENTS[0], text)
                for k in ('relation', 'cheer'):
                    self.assertNotIn(MARKS[k], text)
                self.assertNotIn('시험손님4', text)   # 칸만 고른 사람 - 이 틀에는 자리가 없다(빈 카드 0)

    def test_marks_only_and_left_answers_leave_one_line(self):
        sc = fx.m20c_scenario('basic', guest='four')
        row = next(x for x in sc['corners'] if x['corner_type'] == 'special_guest')
        row['content']['payload'] = statement_guest()
        row['content']['payload']['responses'] = row['content']['payload']['responses'][3:]
        lines = lambda: [x for x in next(p for p in compose(sc).pages if p.stem == 'note').computed['note']['notUsed'] if x.startswith('특별 게스트')]  # noqa: E731
        self.assertEqual(lines(), ['특별 게스트 — 글 없이 칸만 고른 답 1명분을 싣지 않음'])
        row['content']['payload'] = fx.guest_content(4)['payload']
        self.assertEqual(lines(), [])
        materials(sc)['guest'] = {'textsLeft': 2, 'marksLeft': 1}
        self.assertEqual(lines(), ['특별 게스트 — 두 사람이 고른 답 가운데 이 지면에 담기지 않은 3개'])
        row.update(status='skipped', skip_reason='insufficient_input', content={})
        self.assertEqual(lines(), ['특별 게스트 — 두 사람이 고른 답 가운데 이 지면에 담기지 않은 3개'])


class NewCellsInInk(unittest.TestCase):
    @staticmethod
    def ink(sc):
        return compose_issue({**fx.ISSUE_ROW, 'ordinal': 3, **dec.ISSUE_ROW}, {**fx.COUPLE_ROW, 'magazine_theme': 'ink', **dec.COUPLE_ROW}, dec.NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))

    def test_new_cells_do_not_stop_the_volume(self):
        sc = fx.m20c_scenario('basic', guest='four', over_shoulder='open', sponsored=True, setlog='both')
        add_cells(sc)
        comp = compose_issue({**fx.ISSUE_ROW, 'ordinal': 3}, {**fx.COUPLE_ROW, 'magazine_theme': 'ink'}, lv.NAMES, sc['corners'], lv.MATERIALS)
        self.assertIn('dna-match', [p.stem for p in comp.pages])

    def test_guest_texts_keep_the_stored_order(self):
        sc = dec.scenario()
        people = payload(sc, 'special_guest')['responses']
        for p in (p for p in self.ink(sc).pages if p.stem.startswith('guest-')):
            k = p.computed['_question']
            stored = [x['nickname'] for x in people if x['answers'][k].get('text')]
            self.assertEqual([x['nickname'] for x in p.computed['guest']['qResponses']], stored)


INK_T = r.load_templates(ip.INK_PAGES_DIR)


def ink(sc, couple=None, issue=None, values=None):
    with measured.active(values or {}):
        return compose_issue({**fx.ISSUE_ROW, **dec.ISSUE_ROW, **(issue or {})}, {**fx.COUPLE_ROW, 'magazine_theme': 'ink', **dec.COUPLE_ROW, **(couple or {})}, dec.NAMES, sc['corners'],
                             sc.get('materials', lv.MATERIALS))


def page(comp, stem):
    return next(p for p in comp.pages if p.stem == stem)


def soup(comp, stem):
    return BeautifulSoup(ip.fill_page(page(comp, stem), INK_T), 'html.parser')


def at(doc, sid):
    el = doc.select_one(f'[data-sid="{sid}"]')
    return el.get_text() if el else None


def note(comp):
    return page(comp, 'note').computed['note']


def volume(note_, label):
    return next((x for x in note_['volumes'] + note_['materials'] if x['label'] == label), None)


class ReplyShare(unittest.TestCase):
    """25쪽 "답장을 받은 비율"과 31쪽 "받은 답장의 비율" - 저장된 연애리그 값은 각자가 답한 비율이라 31쪽에서만 바꿔 놓는다."""

    def test_same_person_is_larger_on_both_pages(self):
        for answered, received in (('90 : 10', (10, 90)), ('10 : 90', (90, 10)), ('100 : 0', (0, 100)), ('50 : 50', (50, 50))):   # 같은 주만 있는 달 - 엔진 값은 m20nfEngines.test.ts가 맞춘다
            sc = dec.scenario()
            payload(sc, 'love_dna')['chat']['received'] = dict(zip('ab', received))
            next(x for x in payload(sc, 'league_monthly')['matchReport']['items'] if x['key'] == 'give_take_balance')['valueText'] = answered
            payload(sc, 'league_monthly').pop('matchMonth')   # 한 달치 칸이 없는 옛 호
            comp = ink(sc)
            dna, report = soup(comp, 'dna-match'), soup(comp, 'league-report')
            self.assertEqual((at(dna, 'p25.039'), at(dna, 'p25.042')), tuple(map(str, received)))
            self.assertEqual((at(report, 'p31.023'), at(report, 'p31.025')), tuple(f'{x}%' for x in received))
            self.assertEqual((at(report, 'p31.010'), at(report, 'p31.012')), ('47%', '53%'))   # 점유율은 그대로

    def test_bars_follow_the_numbers(self):
        self.assertEqual([ic.pair_bar_widths(*x) for x in (('47', '53'), ('38', '45'), ('49', '51'), ('14', '19'), ('21', '34'))], [(75, 85), (73, 87), (78, 82), (68, 92), (61, 99)])   # 틀 견본 다섯 줄
        self.assertEqual([ic.pair_bar_widths(*x) for x in (('30', '70'), ('100', '0'), (None, None), ('0', '0'), ('', ''))], [(43, 100), (100, 0), (0, 0), (0, 0), (0, 0)])
        sc = dec.scenario()
        payload(sc, 'league_monthly').pop('matchMonth')
        items = payload(sc, 'league_monthly')['matchReport']['items']
        next(x for x in items if x['key'] == 'give_take_balance')['valueText'] = '70 : 30'
        next(x for x in items if x['key'] == 'possession')['measured'] = False
        doc = soup(ink(sc), 'league-report')
        width = lambda sid, step: re.match(r'width: (\d+)%', getattr(doc.select_one(f'[data-sid="{sid}"]'), step)('div').find('div')['style']).group(1)  # noqa: E731
        self.assertEqual((width('p31.023', 'find_next_sibling'), width('p31.025', 'find_previous_sibling')), ('43', '100'))
        self.assertIsNone(doc.select_one('[data-sid="p31.010"]'))   # 값이 없는 줄은 제목 · 막대까지 통째로 빠진다

    def test_no_reply_no_names(self):
        sc = dec.scenario()
        del payload(sc, 'love_dna')['chat']['received']
        doc = soup(ink(sc), 'dna-match')
        self.assertEqual([at(doc, f'p25.0{n}') or '' for n in (39, 40, 41, 42)], [''] * 4)


class ReplyMinutes(unittest.TestCase):
    def line(self, median, weekly=None, trend='첫째 주보다 넷째 주의 간격이 짧았습니다.'):
        sc = dec.scenario()
        chat = payload(sc, 'love_dna')['chat']
        chat.update(replyMedian=median, replyTrendLine=trend)
        if weekly is not None:
            chat['replyWeekly'] = [{'weekLabel': f'{k}', 'a': a, 'b': b} for k, (a, b) in enumerate(weekly, 1)]
        p = page(ink(sc), 'dna-match')
        return p.computed['dna']['replyMedianLine'], p.computed['charts']['p25.001']

    def test_missing_person_leaves_the_sentence(self):
        trend = ' 첫째 주보다 넷째 주의 간격이 짧았습니다.'
        self.assertEqual(self.line({'a': 3, 'b': 5})[0], '한 달 중앙값은 세준 3분, 서영 5분입니다.' + trend)
        self.assertEqual(self.line({'a': None, 'b': 5})[0], '한 달 중앙값은 서영 5분입니다.' + trend)
        self.assertEqual(self.line({'a': 0.5, 'b': None})[0], '한 달 중앙값은 세준 1분 미만입니다.' + trend)
        self.assertEqual(self.line({'a': None, 'b': None})[0], '')
        self.assertEqual(self.line({'a': 3, 'b': 5}, [(3, 5), (None, None), (None, None), (None, None)]), ('한 달 중앙값은 세준 3분, 서영 5분입니다.', None))

    def test_minute_text(self):
        self.assertEqual([ic.minute_text(v) for v in (0, 0.5, 0.9, 1, 1.5, 90, None, True)], ['1분 미만'] * 3 + ['1분', '2분', '90분', '', ''])

    def test_rough_guess_page_says_the_same(self):
        sc = dec.scenario()
        payload(sc, 'love_dna')['chat']['replyMedian'] = {'a': 0.8, 'b': 5}
        item = next(x for x in payload(sc, 'rough_guess')['items'] if x['key'] == 'reply_speed')
        item.pop('text')
        item.update(a={'name': dec.A, 'value': 45, 'display': '45초'}, b={'name': dec.B, 'value': 300, 'display': '5분'}, line='세준님 45초 · 서영님 5분')
        comp = ink(sc)
        doc = soup(comp, 'rough-guess-measured')
        self.assertEqual((at(doc, 'p29.016'), at(doc, 'p29.018'), at(doc, 'p29.041')), ('<1', '5', '세준님 답장이 조금 더 빠릅니다\n중앙값 1분 미만 · 5분'.replace('\n', '')))
        self.assertIn('세준 1분 미만, 서영 5분', page(comp, 'dna-match').computed['dna']['replyMedianLine'])

    def test_chart_breaks_at_empty_weeks(self):
        names = ['가', '나']
        draw = lambda a, b: charts.reply_chart(a, b, names)  # noqa: E731
        count = lambda s: (s.count('<polyline'), s.count('<circle'))  # noqa: E731
        self.assertEqual(count(draw([6, 4, 3, 3], [7, 5, 5, 4])), (2, 8))
        self.assertEqual(count(draw([6, 4, None, 3, 2], [7, None, 5, None, 4])), (2, 7))   # 가 = 두 토막 · 나 = 점만
        self.assertNotIn('>나</text>', draw([6, 4], [None, None]))
        for one in (([None, 4, None], [None, 5, None]), ([], []), ([None], [None])):
            self.assertIsNone(draw(*one))
        self.assertIn('x="57.33"', draw([6, 4, 3, None], [7, 5, 5, 4]))   # 이름은 그 사람의 마지막 점 옆


class GuestLimits(unittest.TestCase):
    @staticmethod
    def crowd(n, cell=lambda k, q: 3, text=lambda k: f'글 {k}', cheers=0):
        sc = dec.scenario()
        p = payload(sc, 'special_guest')
        p['responses'] = [{'nickname': f'손님{k}', 'relation': '친구', 'answers': [{'text': f'{text(k)} {q}' if text(k) else '', 'position': cell(k, q)} for q in range(3)]} for k in range(n)]
        p['cheers'] = [{'message': f'응원 {k}', 'author': f'친구 손님{k}'} for k in range(cheers)]
        p['responderCount'] = n
        return sc

    def test_ten_and_thirty_in_one_cell(self):
        for n in (10, 30):
            comp = ink(self.crowd(n))
            for stem in ('guest-open', 'guest-q', 'guest-q-b'):
                g = page(comp, stem).computed['guest']
                self.assertEqual([(t['nickname'], t['relation']) for t in g['lineTags']], [(f'손님0 · 손님1 · 손님2 · 손님3 외 {n - 4}명', '')])
                self.assertEqual([x['nickname'] for x in g['qResponses']], ['손님0', '손님1', '손님2', '손님3'])
            self.assertIn(f'특별 게스트 — 글 {3 * n}개 중 12개 실음', note(comp)['notUsed'])
            self.assertIn(f"{'열' if n == 10 else 30} 분이 모두 답해 주셨습니다.", page(comp, 'guest-q').computed['guest']['qIntroLine'])   # 이름표는 모두 실린다

    def test_seven_cells(self):
        tags = page(ink(self.crowd(30, cell=lambda k, q: k % 7)), 'guest-q').computed['guest']['lineTags']
        self.assertEqual([t['nickname'].endswith(('외 1명',)) for t in tags], [True, True] + [False] * 5)
        self.assertEqual(sum(t['nickname'].count(' · ') + 1 + int((re.search(r'외 (\d+)명', t['nickname']) or [0, 0])[1]) for t in tags), 30)

    def test_only_the_touching_cell_loses_names(self):
        rows = [{'nickname': f'손{k}', 'relation': '친구', 'position': 0} for k in range(6)] + [{'nickname': '홀', 'relation': '가족', 'position': 3}]
        name = lambda cap, c=0: next((t['nickname'], t['relation']) for t in ic.line_tags(rows, {c: cap}) if t['cell'] == c)  # noqa: E731
        self.assertEqual([name(v) for v in (None, 3, 1, 0)], [('손0 · 손1 · 손2 · 손3 외 2명', ''), ('손0 · 손1 · 손2 외 3명', ''), ('손0 외 5명', ''), ('6명', '')])
        self.assertEqual((name(1, 3), name(0, 3)), (('홀', ''), ('1명', '')))
        p = page(ink(self.crowd(30, cell=lambda k, q: k % 7)), 'guest-q-b')
        tag = p.computed['guest']['lineTags'][0]['nickname']
        self.assertEqual(ip.next_step(p, 0, True, {}, [f'O ∩ {tag}']), {'ink:guestTag:2:0': 3})
        self.assertEqual(ip.next_step(p, 0, True, {'ink:guestTag:2:0': 3}, [f'O ∩ {tag}']), {'ink:guestTag:2:0': 2})
        self.assertEqual(ip.next_step(p, 0, True, {}, ['글 0 2']), {'ink:guestGrid:2': 1})   # 글이 넘친 것이면 이름표는 그대로

    def test_no_cheers_no_heading(self):
        for n, want in ((0, [False, False]), (1, [True, False]), (3, [True, True])):
            comp = ink(self.crowd(3, cheers=n))
            self.assertEqual(['TO THE TWO OF YOU' in soup(comp, s).get_text() for s in ('guest-q', 'guest-q-b')], want)

    def test_marks_only_people_have_only_the_tag(self):
        comp = ink(self.crowd(5, text=lambda k: '' if k == 1 else '글'))
        g = page(comp, 'guest-open').computed['guest']
        self.assertEqual([x['nickname'] for x in g['qResponses']], ['손님0', '손님2', '손님3', '손님4'])
        self.assertIn('외 1명', g['lineTags'][0]['nickname'])
        self.assertFalse([x for x in note(comp)['notUsed'] if x.startswith('특별 게스트')])

    def test_people_are_counted_after_the_cut(self):
        sc = self.crowd(3, cell=lambda k, q: None if k == 2 and q == 1 else 1, cheers=2)
        p = payload(sc, 'special_guest')
        p['responses'][2]['answers'][1]['text'] = ''
        intro = lambda s: page(ink(s), 'guest-q').computed['guest']['qIntroLine'].split('문장입니다. ')[1]  # noqa: E731
        self.assertEqual(intro(sc), '세 분 중 두 분이 모두 답해 주셨습니다.')
        p['cheers'].append({'message': '축하', 'author': '가족 응원만'})   # 응원만 실린 사람도 실린 사람
        self.assertEqual(intro(sc), '네 분 중 두 분이 모두 답해 주셨습니다.')
        p['cheers'] = [{'message': f'응원 {k}', 'author': f'가족 응원{k}'} for k in range(6)]   # 넷까지 실린다 - 빠진 둘은 세지 않는다
        self.assertEqual(intro(sc), '일곱 분 중 두 분이 모두 답해 주셨습니다.')
        self.assertEqual([len(page(ink(sc), s).corner['payload']['cheers']) for s in ('guest-open', 'guest-q', 'guest-q-b')], [0, 2, 2])

    def test_left_answers_are_one_line_with_numbers_only(self):
        line = lambda sc: [x for x in note(ink(sc))['notUsed'] if x.startswith('특별 게스트')]  # noqa: E731
        sc = dec.scenario()
        self.assertEqual(line(sc), [])
        materials(sc)['guest'] = {'textsLeft': 3, 'marksLeft': 0}
        self.assertEqual(line(sc), ['특별 게스트 — 글 19개 중 16개 실음'])
        materials(sc)['guest'] = {'textsLeft': 3, 'marksLeft': 2}
        self.assertEqual(line(sc), ['특별 게스트 — 글 19개 중 16개 실음 · 글 없이 칸만 고른 답 2개를 싣지 않음'])
        self.assertIn('실은 글은 모두 원문 그대로입니다.', page(ink(sc), 'guest-q-b').computed['guest']['responderLine'])
        row = next(x for x in sc['corners'] if x['corner_type'] == 'special_guest')   # 응원만 승인된 달
        row.update(status='skipped', skip_reason='insufficient_input', content={})
        materials(sc)['guest'] = {'textsLeft': 2, 'marksLeft': 0}
        comp = ink(sc)
        self.assertEqual([x for x in note(comp)['notUsed'] if x.startswith('특별 게스트')], ['특별 게스트 — 두 사람이 고른 글 2개를 싣지 않음'])
        self.assertEqual((volume(note(comp), '게스트 글')['collected'], volume(note(comp), '게스트 글')['used']), ('2', '0'))


class LabelsAndLogos(unittest.TestCase):
    def test_without_labels_the_name_is_used(self):
        sc = dec.scenario()
        payload(sc, 'appendix')['colophon'] = {}
        comp = ink(sc)
        col = page(comp, 'setlog-side-a').computed['setlog']['col']
        self.assertEqual((col['relationLabel'], col['headEn'], col['dayEn']), ('— 세준편', '세준, DEC. 17', ''))
        self.assertEqual(page(comp, 'back').computed['sid']['p40.007'], '세준 · 서영')
        self.assertTrue(page(comp, 'setlog-table').computed['setlog']['cols'][0]['rangeLabel'].startswith('세준편 ①'))

    def test_logo_goes_into_the_template_box_and_is_not_a_photo(self):
        sc = dec.scenario()
        ads = payload(sc, 'sponsored')['sponsors']
        plain = ink(sc)
        for x in ads:
            x.pop('icon')
        ads[0]['logo'] = {'path': 'sponsor/2026-12/one.svg'}
        ads[1]['logo'] = None
        comp = ink(sc)
        doc = soup(comp, 'sponsored')
        self.assertEqual([x['href'] for x in doc.select('image')], ['sponsor/2026-12/one.svg'])
        self.assertIsNone(doc.select_one('svg[data-sid="p34.002"]'))
        self.assertEqual(at(doc, 'p34.021'), ads[1]['name'])
        self.assertEqual((comp.sponsor_media, plain.sponsor_media), (['sponsor/2026-12/one.svg'], []))
        self.assertEqual(comp.shown_photos, plain.shown_photos)

    def test_sponsor_path_shape(self):
        for ok in ('sponsor/2026-12/one.svg', 'sponsor/2027-01/a_b-1.png'):
            self.assertTrue(r.SPONSOR_PATH.fullmatch(ok))
        for no in ('sponsor/2026-12/../x.png', 'sponsor/2026-12/a/b.png', 'other/2026-12/a.png', 'sponsor/2026-12/'):
            self.assertFalse(r.SPONSOR_PATH.fullmatch(no))


class CollectedAnswers(unittest.TestCase):
    def test_unopened_rounds_count_as_collected(self):   # R211-4
        sc = dec.scenario()
        row = volume(note(ink(sc)), '우리 사이 답')
        self.assertEqual((row['collected'], row['used']), ('48', '32'))
        del materials(sc)['interview']['answersCollected']   # 옛 호 - 지금 셈 그대로
        self.assertEqual(volume(note(ink(sc)), '우리 사이 답')['collected'], '32')


class NextMonth(unittest.TestCase):
    def view(self, month, start=dec.START):
        sc = dec.scenario()
        payload(sc, 'appendix')['calendar']['month'] = month
        p = page(ink(sc, {'relationship_start_date': start}), 'next')
        return p.computed['next'], [x['label'] for x in p.corner['payload']['milestones']], [x['text'] for x in p.corner['payload']['openingCorners']]

    def test_december_material_without_test_values(self):
        sc = dec.scenario()
        self.assertIsNone(payload(sc, 'appendix')['nextMonth'])
        v = page(ink(sc), 'next').computed['next']
        t = dec.Sample('next')
        for key in ('yearMonthLine', 'monthLine', 'milestoneHead', 'milestoneNote', 'nextMilestoneLine', 'openingHead'):
            self.assertEqual(v[key], t.slots(f'@next.{key}')[0], key)
        self.assertEqual((v['milestoneHead'], v['nextMilestoneLine']), ('관계 기념일 0번', '다음 기념일 · 3월 22일 · 600일'))

    def test_zero_one_two(self):
        v, miles, opening = self.view('2027-01')
        self.assertEqual((miles, opening), ([], [ic.NEXT_NO_GUEST]))
        v, miles, opening = self.view('2027-03')
        self.assertEqual((v['milestoneHead'], v['milestoneNote'], miles, opening), ('관계 기념일 1번', '', ['3월 22일 · 600일'], []))
        v, miles, _ = self.view('2027-01', '2026-01-05')   # 1월 5일 1주년 · 400일은 2월
        self.assertEqual((v['milestoneHead'], v['nextMilestoneLine']), ('관계 기념일 1번', '다음 기념일 · 2월 8일 · 400일'))
        v, miles, _ = self.view('2027-07', '2025-07-09')   # 2주년(7월 9일)과 731일째 · 700일은 6월
        self.assertEqual(miles, ['7월 9일 · 2주년'])
        v, miles, _ = self.view('2027-02', '2026-01-17')
        self.assertEqual(miles, ['2월 20일 · 400일'])
        v, miles, _ = self.view('2027-02', '2026-02-01')   # 1주년(1일)만 · 400일은 3월
        self.assertEqual(miles, ['2월 1일 · 1주년'])
        two = next(((m, s) for s in (dt.date(2024, 1, 1) + dt.timedelta(days=k) for k in range(700)) for m in [self.count(s)] if len(m) == 2), None)
        v, miles, _ = self.view('2027-01', str(two[1]))
        self.assertEqual((v['milestoneHead'], len(miles)), ('관계 기념일 2번', 2))

    @staticmethod
    def count(start):
        import ink_calendar as cal
        return cal.milestones(start, dt.date(2027, 1, 1), dt.date(2027, 1, 31))

    def test_february_year_end_and_no_holiday(self):
        self.assertTrue(self.view('2027-02')[0]['monthLine'].startswith('2월 · 28일'))
        self.assertTrue(self.view('2028-02')[0]['monthLine'].startswith('2월 · 29일'))
        v, _, _ = self.view('2027-11')   # 공휴일이 없는 달 - 첫 질문과 마지막 날 줄은 언제나
        self.assertEqual([x['dateText'][:5] for x in v['dates']][-1], '11.30')
        self.assertTrue(any('첫 질문' in x['label'] for x in v['dates']))
        v, _, _ = self.view('2026-12', '2025-10-08')   # 다음 기념일이 이듬해면 연도를 붙인다
        self.assertRegex(v['nextMilestoneLine'], r'^다음 기념일 · 2027년 \d+월 \d+일 · \d+일$')

    def test_without_a_start_date_nothing_is_counted(self):
        import compose as c
        sc = dec.scenario()   # 권을 짜면 쪽수를 맞추느라 다음 달이 빠질 수 있어 이 면만 짓는다
        k = ic.InkIssue(c._Builder({**fx.ISSUE_ROW, **dec.ISSUE_ROW}, {**fx.COUPLE_ROW, 'magazine_theme': 'ink', 'relationship_start_date': None}, dec.NAMES, sc['corners'], sc['materials']), c.PageSpec)
        p = k.next_page()[0]
        v, miles, opening = p.computed['next'], p.corner['payload']['milestones'], p.corner['payload']['openingCorners']
        self.assertEqual((v['milestoneHead'], v['milestoneNote'], v['nextMilestoneLine'], miles, opening), ('', '', '', [], []))
        self.assertTrue(v['monthLine'])


class BreakDays(unittest.TestCase):
    """R210-4"""
    def test_rule(self):
        self.assertTrue(ic.pads_with_days(15, True, False, 3))
        for bad in ((15, False, False, 3), (15, True, True, 3), (15, True, False, 5), (15, True, False, 0), (14, True, False, 3), (16, True, False, 3)):
            self.assertFalse(ic.pads_with_days(*bad))

    def test_place_is_a_right_page_after_the_sweet_words(self):
        import compose as c
        ps = lambda *stems: [c.PageSpec(s, None, {}, {}, None, {}) for s in stems]  # noqa: E731
        brk = ps('break-days')
        for month in (4, 5):
            order = [('date_archive', ps('da-opener', 'da-close')), ('sweet_words', ps('sweet-words')), ('this_month', ps(*['tm-story'] * month)), (None, ps('break-love')), ('offline_setlog', None),
                     (None, brk), ('love_dna', ps('dna-opener')), ('appendix', ps('appendix-calendar'))]
            flat = [p for _t, x in ic.move_days(order, 3) for p in x]
            k = flat.index(brk[0])
            self.assertEqual((k + 4) % 2, 1)   # 앞의 세 쪽 + 1부터
            self.assertGreater(k, 2)
            self.assertNotIn('break-love', (flat[k - 1].stem, flat[k + 1].stem))
            self.assertEqual(len(flat), month + 7)

    def test_fifteen_page_volumes(self):
        for name in ('vol2-opener-fallback', 'vol2b-opener-typeonly', 'vol4-timeline-overflow'):
            for start, pages in ((None, 15), ('2025-06-12', 16), ('1995-01-01', 15)):   # 사귄 날 없음 · 세 자리 · 다섯 자리
                sc = dict(lv.VOLUMES)[name]()
                comp = compose_issue({**fx.ISSUE_ROW, 'ordinal': 3}, {**fx.COUPLE_ROW, 'magazine_theme': 'ink', 'relationship_start_date': start}, lv.NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))
                got = [p.stem for p in comp.pages]
                self.assertEqual((len(got), got.count('break-days'), got.count('break-love')), (pages, int(pages == 16), 1), (name, start))


class NoEmptyWords(unittest.TestCase):
    def test_no_page_prints_a_missing_value(self):
        sparse = dec.scenario()
        payload(sparse, 'love_dna')['chat'] = {'initiation': {'a': 52, 'b': 48}, 'replyMedian': {'a': None, 'b': None}, 'replyWeekly': [{'weekLabel': '1', 'a': None, 'b': None}]}
        for x in payload(sparse, 'sponsored')['sponsors']:
            x.update(nameEn=None, category=None, area=None, body=None, benefit=None, word=None, logo=None)
        for x in payload(sparse, 'special_guest')['responses']:
            x.pop('relation')
            x['answers'][1] = {'text': '', 'position': None}
        payload(sparse, 'appendix')['colophon'] = {'people': [{'name': dec.A}, {'name': dec.B}]}
        filled = [('dec', ink(dec.scenario())), ('sparse', ink(sparse)), ('sparse-no-date', ink(sparse, {'relationship_start_date': None}))]
        for name, build in lv.VOLUMES:
            sc = build()
            filled.append((name, compose_issue({**fx.ISSUE_ROW, 'ordinal': 3}, {**fx.COUPLE_ROW, 'magazine_theme': 'ink'}, lv.NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))))
        rows = [(name, p.stem, ip.fill_page(p, INK_T)) for name, comp in filled for p in comp.pages]
        for name, build in lv.VOLUMES:
            sc = build()
            comp = compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': sc['theme']}, lv.NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))
            rows += [(name, p.stem, r.fill_page(p, sc['theme'], V220_T)) for p in comp.pages]
        self.assertGreater(len(rows), 1000)
        for name, stem, h in rows:
            self.assertIsNone(re.search(r'\b(None|null|undefined|NaN)\b|(None|undefined|NaN)(?=[가-힣])', r.output_visible_text(h)), (name, stem))


V220_T = r.load_templates(r.pages_dir_for('basic'))


if __name__ == '__main__':
    unittest.main()
