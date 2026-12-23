"""2.0-NF ②(위임 m20-nf) 렌더 - 새 저장 칸이 들어와도 v2.2.0은 글자까지 같고 ink도 멈추지 않는다 · 게스트 답을 다시 섞지 않는다. 합성 재료만. 브라우저 0."""

from __future__ import annotations

import copy
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

import fixtures as fx  # noqa: E402
import ink_december as dec  # noqa: E402
import local_volumes as lv  # noqa: E402
import render_issue as r  # noqa: E402
from compose import compose_issue  # noqa: E402

THEMES = ('basic', 'lovely', 'ondol', 'garden')
TEMPLATES = {t: r.load_templates(r.pages_dir_for(t)) for t in THEMES}
STATEMENTS = ('둘이 함께 있으면 시험 문장 가다.', '먼저 연락하는 쪽은 늘 시험 문장 나다.', '시험 문장 다다.')
MARKS = {'relation': '표식관계', 'cheer': '표식응원', 'side': '표식편이름', 'roman': 'Markroman', 'place': '표식장소', 'second': '표식둘째상점'}


def payload(sc, t):
    return next(x for x in sc['corners'] if x['corner_type'] == t)['content']['payload']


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


class NewCellsInInk(unittest.TestCase):
    @staticmethod
    def ink(sc):
        return compose_issue({**fx.ISSUE_ROW, 'ordinal': 3, **dec.ISSUE_ROW}, {**fx.COUPLE_ROW, 'magazine_theme': 'ink', **dec.COUPLE_ROW}, dec.NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))

    def test_new_cells_do_not_stop_the_volume(self):
        sc = fx.m20c_scenario('basic', guest='four', over_shoulder='open', sponsored=True, setlog='both')
        add_cells(sc)
        comp = compose_issue({**fx.ISSUE_ROW, 'ordinal': 3}, {**fx.COUPLE_ROW, 'magazine_theme': 'ink'}, lv.NAMES, sc['corners'], lv.MATERIALS)
        self.assertIn('dna-match', [p.stem for p in comp.pages])

    # `ink_compose.guest_pages`가 글을 칸(O—X) 순으로 다시 놓는다(`texts.sort`) - R208-2(보낸 차례)와 다르다. 렌더러는 ④에서 고친다. 고치면 이 표시를 뗀다(그대로 두면 시험이 실패한다)
    @unittest.expectedFailure
    def test_guest_texts_keep_the_stored_order(self):
        sc = dec.scenario()
        people = payload(sc, 'special_guest')['responses']
        for p in (p for p in self.ink(sc).pages if p.stem.startswith('guest-')):
            k = p.computed['_question']
            stored = [x['nickname'] for x in people if x['answers'][k].get('text')]
            self.assertEqual([x['nickname'] for x in p.computed['guest']['qResponses']], stored)


if __name__ == '__main__':
    unittest.main()
