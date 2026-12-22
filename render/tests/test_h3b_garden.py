"""H3b 시험 - garden v3.1.0 렌더러 일 ① ~ ⑨ (위임 m20-h3b · ROADMAP R184-5 · R185-3 ~ 5).
네트워크 0 · 브라우저 0(잰 값으로 감싸는 함수는 잰 값을 손으로 준다).

실행 (저장소 루트에서): render/.venv/Scripts/python.exe -B -m unittest render.tests.test_h3b_garden
"""

import copy
import json
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

from bs4 import BeautifulSoup  # noqa: E402

import compose as c  # noqa: E402
import fixtures as fx  # noqa: E402
import garden_compose as gc  # noqa: E402
import garden_fields as gf  # noqa: E402
import garden_format as gfm  # noqa: E402
import garden_page as gp  # noqa: E402
import heights  # noqa: E402
import local_volumes as lv  # noqa: E402
import render_issue as r  # noqa: E402

GARDEN = HERE.parent / 'issue' / 'garden'
GARDEN_TEMPLATES = r.load_templates(r.pages_dir_for('garden'))


def tearDownModule():
    heights.activate('basic')


def compose(sc: dict, theme: str):
    return c.compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': theme}, lv.NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))


def pages_of(comp, stem: str) -> list:
    return [p for p in comp.pages if p.stem == stem]


def note_text(comp) -> str:
    return json.dumps([p.computed for p in pages_of(comp, 'note')], ensure_ascii=False)


# ---------------------------------------------------------------------------
# ⑦ 다정한 말들 one → compact → 빼기 (R185-4)
# ---------------------------------------------------------------------------

class SweetWordsForms(unittest.TestCase):
    def setUp(self):
        heights.activate('garden')

    def tearDown(self):
        heights.activate('basic')

    def test_capacities_from_measure(self):
        self.assertEqual([heights.garden_quote_capacity('one', k) for k in (0, 1, 2)], [604, 464, 464])
        self.assertEqual([heights.garden_quote_capacity('compact', k) for k in (0, 1, 2)], [657, 517, 517])

    def test_vol3_long_conversation_goes_compact_not_stop(self):
        comp = compose(fx.long_original_scenario('basic'), 'garden')   # H3에서는 멈췄다(ComposeError)
        sw = pages_of(comp, 'sw-quotes')
        self.assertEqual(len(sw), 2)
        self.assertEqual([p.computed['swForm'] for p in sw], ['compact', 'compact'])
        self.assertEqual(comp.report['quoteDroppedLong'], 0)
        self.assertNotIn('한 면보다 긴 대화', note_text(comp))

    def test_vol3_conversation_needs_compact(self):
        texts = [t for _c, _d, _h, t in fx.LONG_CONVERSATION_TEXTS]
        for t in texts:
            self.assertGreater(heights.garden_conversation_height('one', list(t)), heights.garden_quote_capacity('one', 0))
            self.assertLessEqual(heights.garden_conversation_height('compact', list(t)), heights.garden_quote_capacity('compact', 0))

    def test_over_compact_conversation_dropped_with_note(self):
        comp = compose(fx.long_original_scenario('basic', with_overlong=True), 'garden')
        self.assertEqual(comp.report['quoteDroppedLong'], 1)
        self.assertEqual(len(pages_of(comp, 'sw-quotes')), 2)   # 나머지 둘은 그대로 실린다
        self.assertIn('한 면보다 긴 대화 1편은 싣지 않았습니다', note_text(comp))
        quoted = json.dumps([p.corner['payload']['main'] for p in pages_of(comp, 'sw-quotes')], ensure_ascii=False)
        self.assertNotIn(fx.OVERLONG_CONVERSATION_SENTENCES[0][0], quoted)   # 뺀 대화의 글은 지면 0(자르기 0)

    def test_all_dropped_drops_corner(self):
        sc = fx.long_original_scenario('basic', with_overlong=True)
        sw = next(x for x in sc['corners'] if x['corner_type'] == 'sweet_words')
        mains = sw['content']['payload']['main']
        sw['content']['payload']['main'] = [mains[-1]]   # 한 면보다 긴 대화 하나만
        comp = compose(sc, 'garden')
        self.assertEqual(pages_of(comp, 'sw-quotes') + pages_of(comp, 'sw-opener'), [])
        self.assertNotIn('sweet', comp.pages[1].computed['contents']['keys'])
        self.assertIn('다정한 말들 — 한 면보다 긴 대화 1편은 싣지 않았습니다', note_text(comp))

    def test_plan_is_pure_and_subs_capped(self):
        short = [['짧은 말', '응']] * 2
        a, b = gc.quote_plan(short, 3), gc.quote_plan(copy.deepcopy(short), 3)
        self.assertEqual(a, b)
        self.assertEqual([p['subs'] for p in a['pages']], [(0, 2), (2, 3)])
        self.assertEqual({p['form'] for p in a['pages']}, {'one'})
        with self.assertRaises(gc.GardenComposeError):
            gc.quote_plan(short, 5)   # 면마다 2줄 x 2면 = 4줄까지


# ---------------------------------------------------------------------------
# ⑧ 시간대 함수 하나 (R185-5)
# ---------------------------------------------------------------------------

class TimeOfDay(unittest.TestCase):
    CASES = (('00:00', '밤'), ('02:59', '밤'), ('03:00', '새벽'), ('05:00', '새벽'), ('05:59', '새벽'), ('06:00', '아침'),
             ('10:59', '아침'), ('11:00', '낮'), ('16:59', '낮'), ('17:00', '저녁'), ('20:59', '저녁'), ('21:00', '밤'), ('23:59', '밤'))

    def test_boundaries(self):
        for hm, want in self.CASES:
            with self.subTest(hm):
                at = f'2026-09-12T{hm}:00+09:00'
                self.assertEqual(gf.word_at(at), want)
                self.assertEqual(fx.time_of_day(at), want)   # 시드도 같은 함수

    def test_utc_input_uses_kst(self):
        self.assertEqual(gf.word_at('2026-09-11T21:00:00Z'), '아침')   # KST 06:00
        self.assertEqual(gf.word_at('2026-09-11T20:59:00Z'), '새벽')

    def test_display_word_follows_time_not_stored_word(self):
        at = '2026-09-22T21:10:00+09:00'
        out = c.quote_display('2026.09.22 21:10, 저녁 대화 중', at, 2026)
        self.assertTrue(out.endswith(', 밤 대화 중'), out)
        self.assertTrue(c.quote_display('2026.09.22 21:10, 아침에 나눈 말', at, 2026).endswith(', 아침에 나눈 말'))   # 모양 밖 글자는 그대로


# ---------------------------------------------------------------------------
# ② ③ 서식 span · 표제 줄 (값 그대로)
# ---------------------------------------------------------------------------

def soup(html: str) -> BeautifulSoup:
    return BeautifulSoup(html, 'html.parser')


class Spans(unittest.TestCase):
    def test_title_rule(self):
        self.assertEqual(gfm.title_line_list('연남동을 자주 걸은 달'), ['연남동을', '자주', '걸은 달'])
        self.assertEqual(gfm.title_line_list('비 오는 날의 연남동'), ['비 오는', '날의', '연남동'])
        self.assertEqual(gfm.title_line_list('다정한 말들'), ['다정한', '말들'])
        self.assertIsNone(gfm.title_line_list('하나 둘 셋 넷 다섯'))

    def test_title_lines_keep_text(self):
        s = soup('<body><h1 data-slot="@cover.headline">연남동을 자주 걸은 달</h1></body>')
        gfm.title_lines(s, 'cover-photo')
        h = s.h1
        self.assertEqual(h.select_one('.ac').get_text(), '걸은 달')
        self.assertEqual(h.get_text(' ').split(), '연남동을 자주 걸은 달'.split())

    def test_long_title_marked_then_wrapped_by_measure(self):
        s = soup('<body><h1 data-slot="@cover.headline">하나 둘 셋 넷 다섯</h1></body>')
        gfm.title_lines(s, 'cover-photo')
        self.assertTrue(s.h1.has_attr(gfm.AC_MEASURE))
        out = gp.wrap_measured_titles(str(s), [len('하나 둘 셋 ')])
        o = soup(out).h1
        self.assertEqual(o.select_one('.ac').get_text(), '넷 다섯')
        self.assertEqual(o.get_text(), '하나 둘 셋 넷 다섯')
        self.assertFalse(o.has_attr(gfm.AC_MEASURE))

    def test_number_list_weekday_year(self):
        s = soup('<body><span class="nu">인용 10개</span><span class="nu">74%</span><p class="li">데이트 아카이브 — 화보 2편</p>'
                 '<div class="nx"><span class="md">10.03 토</span></div><span class="big" data-slot="@da.articleDate">2025.09.20</span></body>')
        gfm.number_spans(s), gfm.list_spans(s), gfm.weekday_spans(s), gfm.year_spans(s)
        nu = s.select('.nu')
        self.assertEqual([(x.select_one('.n').get_text(), x.select_one('.u').get_text()) for x in nu], [('10', '개'), ('74', '%')])
        self.assertEqual(nu[0].get_text(), '인용 10개')
        li = s.select_one('.li')
        self.assertEqual((li.b.get_text(), li.span.get_text()), ('데이트 아카이브', '화보 2편'))
        self.assertEqual(s.select_one('.wd').get_text(), '토')
        self.assertEqual((s.select_one('.y').get_text(), s.select_one('.big .d').get_text()), ('2025', '09.20'))

    def test_contents_keys_circle_and_corner_line(self):
        html = ('<body><div class="strap"><span class="kick">The Couple Magazine</span></div><div class="list">'
                '<div class="row" data-key="x"><span class="th ph circle"><img/></span></div><div class="row" data-key="y"></div></div></body>')
        s = soup(html)
        gfm.contents_rows(s, ['date', 'dna'], '2 CORNERS')
        rows = s.select('.row')
        self.assertEqual([x['data-key'] for x in rows], ['date', 'dna'])
        self.assertIsNotNone(rows[1].select_one('.th.circle'))
        self.assertEqual(rows[1].get_text(), '')   # 원에는 글자 0
        self.assertEqual(s.select_one('.kick').get_text(), '2 CORNERS')

    def test_corner_line(self):
        self.assertEqual(gc.corners_line(8, True), '8 CORNERS + 1 SUPPLEMENT')
        self.assertEqual(gc.corners_line(1, False), '1 CORNER')

    def test_topic_split_and_scatter_keep_value(self):
        t = gc.topic_split('둘이 고른 답이 89%쯤', '89')
        self.assertEqual(t, {'text': '둘이 고른 답이', 'percent': '89%'})
        self.assertEqual(gc.topic_split('둘이 고른 답이 89%쯤', '70')['percent'], '')
        sc = gc.scatter('연남동에서 걸은 하루', '연남동')
        self.assertEqual(''.join(x['char'] for x in sc['chars']) + sc['rest'], '연남동에서 걸은 하루')
        self.assertIsNone(gc.scatter('성수동 하루', '연남동'))

    def test_num_variant(self):
        self.assertEqual(gc.num_variant([12, '7']), 'num2')
        self.assertEqual(gc.num_variant([12, 120]), 'num3')


# ---------------------------------------------------------------------------
# ④ 타임라인 lead / rows · ⑥ 필드 둘 · 채운 지면
# ---------------------------------------------------------------------------

class Composed(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.comp = compose(fx.m20_scenario('basic'), 'garden')

    def test_timeline_lead_then_rows_with_counters(self):
        tl = pages_of(self.comp, 'da-timeline')
        self.assertEqual(tl[0].computed['daForm'], gc.LEAD)
        self.assertTrue(all(p.computed['daForm'] == gc.ROWS for p in tl[1:]))
        self.assertEqual(tl[0].computed['bodyVars'], {'--st0': 0, '--ph0': 0})
        if len(tl) > 1:
            self.assertEqual(tl[1].computed['bodyVars']['--st0'], 1)

    def test_cover_by_line_carries_date_and_contents_line(self):
        cov = self.comp.pages[0].computed['cover']
        self.assertRegex(json.dumps(cov, ensure_ascii=False), r' · \d{2}\.\d{2}')
        ct = self.comp.pages[1].computed['contents']
        self.assertEqual(len(ct['keys']), len(self.comp.report['toc']))
        self.assertTrue(ct['cornersLine'].startswith(f"{len(self.comp.report['toc'])} CORNER"))

    def test_filled_pages_use_fonts_css_and_no_measure_marker_left_in_short_titles(self):
        for p in self.comp.pages:
            html = r.fill_page(p, 'garden', GARDEN_TEMPLATES)
            self.assertIn('href="../fonts.css"', html)
        cover = r.fill_page(self.comp.pages[0], 'garden', GARDEN_TEMPLATES)
        self.assertIn('class="ac"', cover)

    def test_basic_theme_never_formats(self):
        b = compose(fx.m20_scenario('basic'), 'basic')
        for p in b.pages[:4]:
            html = r.fill_page(p, 'basic', r.load_templates())
            self.assertNotIn('data-ac-measure', html)
            self.assertNotIn('<span class="u">', html)


if __name__ == '__main__':
    unittest.main()
