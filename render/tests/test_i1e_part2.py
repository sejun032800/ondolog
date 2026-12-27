"""I1 마 ② 시험 - 둘째 메모 · 긴 정오 · 주고받기 문장 · 한 달치 매치 리포트 · 주의 수 · 그달에 따라 달라지는 고정 글자 (위임 m20-i1e ②). 네트워크 0 · 브라우저 0.

견본 값이 남은 칸 찾기는 `test_i1e_leftover.py`. 화면에서 재는 값(넘침 · 틈 mm)은 보고에 적는다.
"""

from __future__ import annotations

import re
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]

import compose as c  # noqa: E402
import fixtures as fx  # noqa: E402
import ink_charts as charts  # noqa: E402
import ink_compose as ic  # noqa: E402
import ink_december as dec  # noqa: E402
import ink_other as other  # noqa: E402
import ink_page as ip  # noqa: E402
from test_i1_ink import december, filled, ink, note, page, payload, stems  # noqa: E402

TWO = {'ink:memo2': 1}
STOP_KEYS = ('openerStops', 'pageStops', 'nightStops', 'closeStops', 'lastStops')


def at(soup, sid: str) -> str:
    e = soup.select_one(f'[data-sid="{sid}"]')
    return '' if e is None else e.get_text('\n').strip()


def month(sc: dict | None = None, values: dict | None = None):
    sc = sc or other.scenario()
    return ink(sc, other.ISSUE_ROW, other.COUPLE_ROW, other.NAMES, values)


class SecondMemo(unittest.TestCase):
    LIMITS = ((390, 450, 450, 320, 290, 290), (390, 480, 480, 1200, 290, 290))   # 정류장 여섯 = opener · stops 둘 · night · close 둘

    def volume(self, memos, photo: bool = True, values: dict | None = None):
        sc = dec.scenario()
        sc['materials'] = {**sc['materials'], 'memos': 18}
        arts = payload(sc, 'date_archive')['articles']
        for a in arts[1:]:
            for s in a['stops']:
                s['userNotes'] = []
        for k, s in enumerate(arts[0]['stops']):
            s['userNotes'] = [fx.memo(x, dec.NAMES[j % 2]) for j, x in enumerate(memos(k))]
            if not photo:
                s['photos'] = []
        return december(sc, values=values)

    def shown(self, comp) -> list:
        return [[x['text'] for x in v['userNotes']] for p in comp.pages if p.stem.startswith('da-') for key in STOP_KEYS for v in p.computed['da'].get(key, [])]

    def used(self, comp) -> int:
        return int(next(r['used'] for r in note(comp)['materials'] if r['label'] == '메모'))

    def test_counts_on_every_page_and_in_the_note(self):
        for photo in (True, False):
            for n in range(4):
                texts = lambda k, n=n: [f'{k}곳 {"첫둘셋"[j]}째 메모' for j in range(n)]  # noqa: E731
                first, both = self.volume(texts, photo), self.volume(texts, photo, TWO)
                self.assertEqual(self.shown(first), [texts(k)[:1] for k in range(6)])
                self.assertEqual(self.shown(both), [texts(k)[:2] for k in range(6)])
                self.assertEqual(self.used(both), 6 * min(n, 2))
                self.assertIn(f'메모 {18 - 6 * min(n, 2)}개', note(both)['notUsed'][0])
                self.assertEqual(stems(first), stems(both))   # 둘째가 있어도 없어도 면 나눔은 같다
                self.assertEqual(first.memo_pairs, 6 if n > 1 else 0)
                for stem in ('da-opener', 'da-stops', 'da-night', 'da-close'):
                    text = filled(both, stem).body.get_text(' ')
                    self.assertEqual(('둘째 메모' in text, '셋째 메모' in text), (n > 1, False), (stem, n))

    def test_limits(self):
        for photo, limits in ((True, self.LIMITS[0]), (False, self.LIMITS[1])):
            for cut in (lambda s: s // 2, lambda s: s // 4, lambda s: s - s // 4):
                pair = lambda k, more, cut=cut: ['가' * cut(limits[k]), '나' * (limits[k] - cut(limits[k]) + more)]  # noqa: E731, B023
                self.assertEqual([len(x) for x in self.shown(self.volume(lambda k: pair(k, 0), photo, TWO))], [2] * 6)  # noqa: B023
                over = self.volume(lambda k: pair(k, 1), photo, TWO)  # noqa: B023
                self.assertEqual([len(x) for x in self.shown(over)], [1] * 6)
                self.assertEqual(self.used(over), 6)

    def test_measured_drop_takes_the_second_only(self):
        two = lambda k: [f'{k}곳 앞 메모입니다', f'{k}곳 뒤 메모입니다']  # noqa: E731
        comp = self.volume(two, True, {**TWO, 'ink:memo2:1:2': 0})
        self.assertEqual([len(x) for x in self.shown(comp)], [2, 2, 1, 2, 2, 2])
        self.assertEqual(self.used(comp), 11)
        spec = page(self.volume(two, True, TWO), 'da-stops')
        self.assertEqual(ip.next_step(spec, 0, True, TWO, ['1곳 뒤 메모입니다']), {spec.computed['_memo2'][0][0]: 0})
        self.assertEqual(ip.next_step(spec, 0, True, TWO, ['어느 글인지 모름']), {spec.computed['_memo2'][-1][0]: 0})
        self.assertEqual(ip.next_step(page(self.volume(lambda k: ['하나'], True, TWO), 'da-stops'), 0, True, TWO, ['하나']), {})   # 첫 메모는 빼지 않는다
        self.assertTrue({'da-opener', 'da-stops', 'da-night', 'da-close', 'colophon-errata'} <= set(ip.SETTLE_STEMS))

    def test_same_person_line_breaks_and_emoji(self):
        for memos in ((('가\n나 🌿', dec.A), ('다\n라 🙂', dec.A)), (('가', dec.A), ('나', dec.B))):
            sc = dec.scenario()
            payload(sc, 'date_archive')['articles'][0]['stops'][0]['userNotes'] = [fx.memo(*m) for m in memos]
            soup = filled(december(sc, values=TWO), 'da-opener')
            for n, (text, who) in enumerate(memos):
                self.assertEqual(soup.find(attrs={'data-slot': f'.userNotes[{n}].text'}).get_text('\n'), text)
                self.assertEqual(soup.find(attrs={'data-slot': f'.userNotes[{n}].authorName'}).get_text(), f'— {who}의 메모')


class Errata(unittest.TestCase):
    def variant(self, rows: list, ordinal: int = 3, values: dict | None = None):
        sc = dec.scenario()
        payload(sc, 'appendix')['colophon']['errata'] = rows
        comp = ink(sc, {**dec.ISSUE_ROW, 'ordinal': ordinal}, dec.COUPLE_ROW, dec.NAMES, values)
        return page(comp, 'colophon-errata').computed['_variants'][0], filled(comp, 'colophon-errata')

    @staticmethod
    def rows(n: int, chars: int) -> list:
        sizes = [chars // n + (k < chars % n) for k in range(n)]
        return [{'where': '3쪽', 'text': '가' * (s - 2)} for s in sizes]

    def test_normal_and_long(self):
        for n, chars, want in ((1, 60, 'normal'), (5, 300, 'normal'), (5, 301, 'long'), (1, 301, 'long'), (6, 60, 'long'), (5, 1204, 'long'), (5, 1850, 'long')):
            got, soup = self.variant(self.rows(n, chars))
            self.assertEqual((n, chars, got), (n, chars, want))
            self.assertEqual(soup.body.get_text('').count('3쪽'), n)
        self.assertEqual(self.variant([])[0], 'normal')
        got, soup = self.variant([], ordinal=1)
        self.assertEqual(got, 'normal')
        self.assertIn('첫 호라', soup.body.get_text(''))
        self.assertEqual(self.variant(self.rows(5, 200), values={'ink:errataLong': 1})[0], 'long')   # 재 보니 한 단에 넘칠 때

    def test_too_long_stops_with_the_numbers(self):
        with self.assertRaisesRegex(c.ComposeError, '1851자 - 한도 1850자'):
            self.variant(self.rows(5, 1851))


class Hearts(unittest.TestCase):
    def test_empty_side_keeps_its_title(self):
        sc = dec.scenario()
        d = payload(sc, 'love_dna')
        d['bigFive'] = [{**x, 'a': 70, 'b': 70 - 20 * (k < 2)} for k, x in enumerate(d['bigFive'])]
        d['sternberg'] = {k: {'a': 50, 'b': 50, 'shared': 50} for k in d['sternberg']}
        soup = filled(december(sc), 'dna-hearts')
        sizes = {c: len(soup.select(f'.{c} > *')) for c in ('vside-a', 'vside-b', 'vmid')}
        self.assertEqual((sizes['vside-a'], sizes['vmid']), (3, 7))   # 제목 + 항목
        self.assertEqual(sizes['vside-b'], 1)
        self.assertIn(f'{dec.B}이 높은 값', soup.select_one('.vside-b').get_text())


class MatchMonth(unittest.TestCase):
    def report(self, over: dict | None = None):
        sc = other.scenario()
        payload(sc, 'league_monthly')['matchMonth'].update(over or {})
        return filled(month(sc), 'league-report')

    def test_seven_items_and_header(self):
        s = self.report()
        self.assertEqual(at(s, 'p31.003'), '6월 · 4주 · 두 사람의 대화')
        got = [at(s, f'p31.{n:03d}').replace('\n', '') for n in (10, 12, 16, 17, 19, 20, 23, 25, 29, 32, 34, 38, 39)]
        self.assertEqual(got, ['61%', '39%', '11', '17', '1분 안에 이어진 왕복이 가장 길었던 때 · 6월 19일', '16 왕복', '57%', '43%', '3번', '6%', '9%', '3', '5'])

    def test_nothing_to_count(self):
        s = self.report({'rally': {'roundTrips': 0, 'date': None}, 'switches': 0, 'shots': {'a': 0, 'b': 0}, 'assists': {'a': 0, 'b': 0}, 'lateNight': {'a': 5, 'b': None}, 'received': None})
        self.assertEqual((at(s, 'p31.019'), at(s, 'p31.020').replace('\n', ''), at(s, 'p31.029').replace('\n', '')), ('1분 안에 이어진 왕복이 가장 길었던 때', '0 왕복', '0번'))
        self.assertEqual([at(s, x) for x in ('p31.016', 'p31.017', 'p31.038', 'p31.039')], ['0'] * 4)
        text = s.body.get_text(' ')
        for gone in ('늦은 밤의 대화', '주고받기 균형'):   # 나눌 수가 0이라 견줄 두 값이 없는 줄은 통째로 빠진다
            self.assertNotIn(gone, text)
        self.assertIn('점유율', text)

    def test_old_issue_is_drawn_as_stored(self):
        sc = dec.scenario()
        p = payload(sc, 'league_monthly')
        p.pop('matchMonth')
        s = filled(december(sc), 'league-report')
        self.assertEqual(at(s, 'p31.003'), '12월 · 4주 · 두 사람의 대화')
        self.assertEqual([at(s, x).replace('\n', '') for x in ('p31.010', 'p31.023', 'p31.025')], ['47%', '49%', '51%'])

    def test_received_equals_page_25(self):
        comp = month()
        dna, rep = filled(comp, 'dna-match'), filled(comp, 'league-report')
        self.assertEqual([at(rep, x).replace('\n', '') for x in ('p31.023', 'p31.025')], [f"{at(dna, x)}%" for x in ('p25.039', 'p25.042')])


class Weeks(unittest.TestCase):
    def test_same_number_on_four_pages(self):
        comp = month()
        self.assertEqual(at(filled(comp, 'league-report'), 'p31.003'), '6월 · 4주 · 두 사람의 대화')
        self.assertIn('6월 대화 4주', at(filled(comp, 'league-cards'), 'p30.009'))
        self.assertIn('6월 대화 4주', at(filled(comp, 'dna-match'), 'p25.006'))
        row = next(r for r in note(comp)['volumes'] if r['label'] == '대화가 오간 주')
        self.assertEqual((row['collectedPre'], row['collected'], row['used']), ('5주 중', '4', '4'))

    def test_every_week_keeps_its_place_and_an_empty_one_has_no_dot(self):
        comp = month()
        for body, dots in ((page(comp, 'dna-match').computed['charts']['p25.001'], 8), (page(comp, 'league-cards').computed['charts']['p30.003'], 8)):
            self.assertEqual(re.findall(r'>(W\d)<', body), ['W1', 'W2', 'W3', 'W4', 'W5'])
            self.assertEqual(body.count('<circle'), dots)
        ticks = charts.weekly_ticks([50, 60])
        for n in (4, 5):
            body = charts.weekly_chart([50] * n, [60] * n, ['가', '나'], ticks, None)
            self.assertEqual(re.findall(r'>(W\d)<', body), [f'W{k}' for k in range(1, n + 1)])
        self.assertIsNone(charts.weekly_chart([50, None, None], [60, None, None], ['가', '나'], ticks, None))

    def test_the_last_compared_week_is_named(self):
        s = filled(month(), 'league-report')
        self.assertIn('첫째 주 → 다섯째 주', at(s, 'p31.042'))
        self.assertIn('첫째 주와 다섯째 주를 견준', at(s, 'p31.067'))
        self.assertNotIn('넷째 주', s.body.get_text(' '))


class Sentences(unittest.TestCase):
    def dna(self, **over):
        sc = dec.scenario()
        payload(sc, 'love_dna')['chat'].update(over)
        return at(filled(december(sc), 'dna-match'), 'p25.032')

    def test_turn_taking(self):
        self.assertEqual(self.dna(), '주고받기 점수는 두 사람이 번갈아 주고받은 비율로 셉니다. 이달은 96%였습니다.')
        self.assertEqual(self.dna(initiation={'a': 90, 'b': 10}, received={'a': 10, 'b': 90}), self.dna())   # 두 막대의 차이와 상관없다
        self.assertIn('이달은 0%였습니다.', self.dna(turnTakingPercent=0))
        self.assertEqual(self.dna(turnTakingPercent=None), '주고받기 점수는 두 사람이 번갈아 주고받은 비율로 셉니다.')

    def test_guest_line(self):
        def line(**nm):
            sc = dec.scenario()
            facts = payload(sc, 'appendix')['noteMaterials']
            facts.pop('guestTextUnapproved')
            facts.update(nm)
            return filled(december(sc), 'guest-q-b').body.get_text('\n')
        self.assertIn(ic.GUEST_ALL, line(guestTextUnapproved=False))
        self.assertIn(ic.GUEST_SOME, line(guestTextUnapproved=True))
        self.assertIn(ic.GUEST_SOME, line(guestTextUnapproved=False, guest={'textsLeft': 1, 'marksLeft': 0}))
        self.assertIn(ic.GUEST_ALL, line(guestTextUnapproved=False, guest={'textsLeft': 0, 'marksLeft': 2}))   # 칸만 고른 답은 글이 아니다
        old = line()
        self.assertFalse(ic.GUEST_ALL in old or ic.GUEST_SOME in old)
        self.assertIn('분이 답해 주셨습니다.', old)

    def test_next_month_guest(self):
        text = lambda comp: filled(comp, 'next').body.get_text('\n')  # noqa: E731
        self.assertRegex(text(december()), r'특별 게스트 링크는 열리지 않습니다\s*\n\s*\(기념일이 없는 달\)')
        self.assertNotIn('기념일이 없는 달', text(month()))

    def test_first_word_after_a_rest_reads_the_constant(self):
        """29쪽의 설명 = 계산의 상수. 상수가 바뀌면 이 시험의 낱말과 어긋나 떨어진다."""
        src = (HERE.parents[1] / 'src/engine/chatMetrics.ts').read_text(encoding='utf-8')
        self.assertEqual(int(re.search(r'sessionGapMs: (\d+) \* 60 \* 60 \* 1000', src).group(1)), ic.session_gap_hours())
        got = at(filled(december(), 'rough-guess-measured'), 'p29.044')
        self.assertEqual(got, f'{ic.count_ko(ic.session_gap_hours())} 시간 넘게 쉰 뒤 먼저 말을 건 쪽을 셌습니다.')
        self.assertEqual(got, '여섯 시간 넘게 쉰 뒤 먼저 말을 건 쪽을 셌습니다.')

    def test_under_a_minute(self):
        for a, b, want in ((45, 300, ('<1', '5')), (45, 20, ('<1', '<1')), (60, 300, ('1', '5'))):
            sc = dec.scenario()
            x = next(x for x in payload(sc, 'rough_guess')['items'] if x['no'] == 4)
            x['a']['value'], x['b']['value'] = a, b
            comp = december(sc)
            s = filled(comp, 'rough-guess-measured')
            self.assertEqual((at(s, 'p29.016'), at(s, 'p29.018')), want)
        self.assertIn('&lt;1</span>', ip.fill_page(page(self_under(), 'rough-guess-measured'), ip_templates()))


def self_under():
    sc = dec.scenario()
    next(x for x in payload(sc, 'rough_guess')['items'] if x['no'] == 4)['a']['value'] = 45
    return december(sc)


def ip_templates():
    import render_issue
    return render_issue.load_templates(ip.INK_PAGES_DIR)


class MonthWords(unittest.TestCase):
    """틀이 고정 글자로 적어 둔 것 가운데 그달 값에 따라 달라지는 말."""

    def over(self, **cells):
        sc = dec.scenario()
        o = payload(sc, 'over_shoulder')
        for x in o['cells']:
            if x['key'] in cells:
                x['valueText'] = cells[x['key']]
        return filled(december(sc), 'over-stats')

    def test_photo_ratio_in_words(self):
        for pct, word in ((82, '여덟'), (85, '아홉'), (84, '여덟'), (14, '한'), (15, '두'), (5, '한'), (94, '아홉')):
            self.assertIn(f'열 번 중 {word} 번은 사진이 남았습니다.', at(self.over(date_photo=f'{pct}%'), 'p33.024'), pct)
        for pct in (0, 4, 95, 100):
            self.assertNotIn('열 번 중', at(self.over(date_photo=f'{pct}%'), 'p33.024'), pct)

    def test_memo_is_rarer_only_when_it_is(self):
        self.assertIn('사진보다는 드물게', at(self.over(), 'p33.027'))
        for memo in ('82%', '90%'):
            self.assertNotIn('드물게', at(self.over(date_memo=memo), 'p33.027'))

    def test_hours(self):
        def bars(hours):
            sc = dec.scenario()
            payload(sc, 'over_shoulder')['photoHours'] = hours
            s = filled(december(sc), 'over-stats')
            out = []
            for n in range(45, 64, 3):
                e = s.select_one(f'[data-sid="p33.{n:03d}"]')
                fill = e.find_previous_sibling('div').find('div')
                out.append((e.get_text(), None if fill is None else re.search(r'background: (#\w+)', fill['style']).group(1)))
            return out, at(s, 'p33.064')
        got, line = bars([30, 14, 22, 9, 11, 9, 5])
        self.assertEqual(got[0], ('30', '#141414'))
        self.assertEqual({c for _t, c in got[1:]}, {'#BDBDBD'})
        self.assertEqual((got[6][0], line), ('5', ''))
        got, line = bars([None, 14, 22, 27, 21, 9, None])
        self.assertEqual((got[0], got[6], got[3][1]), (('—', None), ('—', None), '#141414'))
        self.assertEqual(line, '— 아침 · 새벽 칸은 20쌍에 못 미쳐 지웠습니다')

    def test_closing_title(self):
        for n, want in ((3, '세 물음'), (2, '두 물음'), (1, '한 물음')):
            sc = dec.scenario()
            a = payload(sc, 'date_archive')['articles'][0]
            a['closingQuestions'] = a['closingQuestions'][:n]
            self.assertIn(f'이날을 다시 이야기할 {want}', filled(december(sc), 'da-close').body.get_text(' '))

    def test_sponsors(self):
        def pages(n, line=None):
            sc = dec.scenario()
            p = payload(sc, 'sponsored')
            p['sponsors'] = [{**x, 'icon': None} for x in p['sponsors']][:n]
            p.pop('monthLine')
            if line:
                p['monthLine'] = line
            return december(sc)
        self.assertEqual(at(filled(pages(3), 'sponsored'), 'p34.009'), '두 사람의 하루에 어울리는 곳들을 모았습니다.')
        self.assertEqual(at(filled(pages(3, '꽃과 책을 파는 곳입니다.'), 'sponsored'), 'p34.009'), '두 사람의 하루에 어울리는 곳들을 모았습니다. 꽃과 책을 파는 곳입니다.')
        for n in (5, 10):
            comp = pages(n)
            for stem in {'sponsored', 'sponsored-more'} & set(stems(comp)):
                drawn = [e for svg in filled(comp, stem).find_all('svg') for e in svg.find_all(['circle', 'path', 'rect'])]
                self.assertEqual(drawn, [], (n, stem))   # 다섯째 칸까지 견본 그림이 남지 않는다
        self.assertIn('위 열 곳은', at(filled(pages(10), 'sponsored-more'), 'p35.047'))
        six = pages(6)
        if 'sponsored-more' in stems(six):
            self.assertIn('위 여섯 곳은', at(filled(six, 'sponsored-more'), 'p35.047'))

    def test_chat_left_out(self):
        s = filled(month(other.few()), 'dna-opener').body.get_text('\n')
        self.assertIn('이번 호에는 대화를 넣지 않았습니다.', s)
        self.assertNotIn('리듬을 더해', s)
        self.assertNotIn('두 가지뿐', s)
        s = filled(december(), 'dna-opener').body.get_text('\n')
        self.assertIn('이번 달 대화의 리듬을 더해', s)
        self.assertNotIn('넣지 않았습니다', s)

    def test_missing_items_leave_nothing(self):
        comp = month(other.few())
        a, b = filled(comp, 'rough-guess').body.get_text(' '), filled(comp, 'rough-guess-measured').body.get_text(' ')
        self.assertNotIn('한발 먼저', a)
        self.assertNotIn('답장', b)
        self.assertIn('05 먼저 말을 거는 쪽', b)
        self.assertNotIn('왜 움직였나', filled(comp, 'league-report').body.get_text(' '))

    def test_a_changed_template_stops(self):
        spec = page(december(), 'rough-guess-measured')
        spec.computed['swap'] = {'p29.044': [('없는 글', '새 글')]}
        with self.assertRaisesRegex(ip.InkError, '바꿀 글자가 없다'):
            ip.fill_page(spec, ip_templates())


if __name__ == '__main__':
    unittest.main()
