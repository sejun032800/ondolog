"""I2 나 1부 시험 - 모르는 시각의 지면(R204-2) · ink로 쓴 호를 옛 틀로 찍지 않기(위임 m20-i2b 0-2 · 2절). 네트워크 0 · 브라우저 0.

실행 (저장소 루트에서): render/.venv/Scripts/python.exe -B -m unittest render.tests.test_i2b_part1
"""

import copy
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

from bs4 import BeautifulSoup  # noqa: E402

import compose as c  # noqa: E402
import compose20  # noqa: E402
import fixtures as fx  # noqa: E402
import garden_fields as gf  # noqa: E402
import ink_december as dec  # noqa: E402
import ink_page as ip  # noqa: E402
import local_volumes as lv  # noqa: E402
import measured  # noqa: E402
import render_issue as r  # noqa: E402

THEMES = ('basic', 'garden', 'ink')


def scenario(theme: str) -> dict:
    return copy.deepcopy(dec.scenario() if theme == 'ink' else fx.photo_scenario('basic'))


def content(sc: dict, kind: str) -> dict:
    return next(x for x in sc['corners'] if x['corner_type'] == kind)['content']


def compose(sc: dict, theme: str):
    extra, couple, names = ({**dec.ISSUE_ROW}, dec.COUPLE_ROW, dec.NAMES) if theme == 'ink' else ({}, {}, lv.NAMES)
    with measured.active({}):
        return c.compose_issue({**fx.ISSUE_ROW, 'ordinal': 3, **extra}, {**fx.COUPLE_ROW, **couple, 'magazine_theme': theme}, names, sc['corners'], sc.get('materials', lv.MATERIALS))


def pages(sc: dict, theme: str) -> list:
    comp = compose(sc, theme)
    if theme == 'ink':
        t = r.load_templates(ip.INK_PAGES_DIR)
        return [(p.stem, BeautifulSoup(ip.fill_page(p, t), 'html.parser')) for p in comp.pages if p.stem.startswith('da-')]
    t = r.load_templates(r.pages_dir_for(theme))
    return [(p.stem, BeautifulSoup(r.fill_page(p, comp.theme, t), 'html.parser')) for p in comp.pages if p.stem.startswith('da-')]


def times(got: list) -> list:
    return [el.get_text() for _, s in got for el in s.select('[data-slot=".time"]')]


def featured_stops(sc: dict) -> list:
    return max((a['stops'] for a in content(sc, 'date_archive')['payload']['articles']), key=len)


class UnknownTime(unittest.TestCase):
    def test_one_stop_without_time_leaves_no_empty_slot(self):
        for theme in THEMES:
            with self.subTest(theme):
                sc = scenario(theme)
                before = times(pages(sc, theme))
                stops = featured_stops(sc)
                del stops[1]['time']
                after = times(pages(sc, theme))
                self.assertEqual(len(after), len(before) - 1)   # 그 칸만 요소째 빠진다
                self.assertNotIn('', [x.strip() for x in after])

    def test_first_and_last_times_skip_unknown_stops(self):
        for theme in THEMES:
            with self.subTest(theme):
                sc = scenario(theme)
                stops = featured_stops(sc)
                for s in (stops[0], stops[-1]):
                    s.pop('time')
                    for p in s['photos']:
                        p.pop('capturedAt', None)
                openers = [s for stem, s in pages(sc, theme) if stem == 'da-opener']   # garden은 두 면으로 펼친다
                got = [next(el for s in openers for el in s.select(f'[data-slot="@da.{k}"]')).get_text() for k in ('startTime', 'endTime')]
                want = [stops[1]['time'], stops[-2]['time']]
                if theme == 'ink':
                    want = [f"{int(t[:2]) % 12 or 12}:{t[3:5]}" for t in want]
                self.assertEqual(got, want)

    def test_no_known_time_removes_label_and_dash(self):
        for theme in THEMES:
            with self.subTest(theme):
                sc = scenario(theme)
                for a in content(sc, 'date_archive')['payload']['articles']:
                    for s in a['stops']:
                        s.pop('time', None)
                        for p in s['photos']:
                            p.pop('capturedAt', None)
                got = pages(sc, theme)
                self.assertEqual(times(got), [])
                for stem, s in got:
                    self.assertEqual(s.select('[data-slot="@da.startTime"], [data-slot="@da.endTime"]'), [], stem)
                opener = [w for stem, s in got if stem == 'da-opener' for w in s.get_text(' ', strip=True).split()]
                self.assertNotIn('시작', opener)
                self.assertNotIn('종료', opener)
                for stem, s in got:
                    for el in s.select('.run span'):
                        self.assertNotEqual(el.get_text(strip=True), '–', stem)
                    self.assertNotIn('·  ·', s.get_text())
                last = [s.select_one('[data-slot="@da.lastPhotoCaption"]') for _, s in got]
                for el in filter(None, last):
                    self.assertRegex(el.get_text(), r'^\d\d · 이날의 마지막 사진$')

    def test_real_midnight_stays(self):
        sc = scenario('basic')
        featured_stops(sc)[1]['time'] = '00:00'
        self.assertIn('00:00', times(pages(sc, 'basic')))

    def test_date_only_photo_keeps_its_date(self):
        for f in (compose20._kst_mmdd, gf.kst_mmdd):
            self.assertEqual(f('2026-12-21'), '12.21')
            self.assertEqual(f('2026-12-20T15:00:00Z'), '12.21')
            self.assertEqual(f('2026-12-21T10:00:00'), '')   # 시간대를 모르는 시각은 지금처럼 비운다


class InkOnlyText(unittest.TestCase):
    def marked(self, theme: str, kind: str, status: str = 'ready') -> dict:
        sc = scenario(theme)
        content(sc, kind)['edition'] = 'ink'
        next(x for x in sc['corners'] if x['corner_type'] == kind)['status'] = status
        return sc

    def test_old_themes_stop_before_drawing(self):
        for theme in ('basic', 'night', 'garden'):
            for kind in ('this_month', 'date_archive'):
                with self.subTest(f'{theme} {kind}'), self.assertRaisesRegex(c.ComposeError, 'ink로 쓴 호다'):
                    compose(self.marked('basic', kind), theme)

    def test_ink_prints_both(self):
        self.assertTrue(compose(self.marked('ink', 'this_month'), 'ink').pages)
        self.assertTrue(compose(scenario('ink'), 'ink').pages)

    def test_render_command_stops_before_reading_materials(self):
        sc = self.marked('basic', 'this_month')
        tables = {'issues': [{**fx.ISSUE_ROW, 'published_at': None}], 'couples': [{**fx.COUPLE_ROW, 'nickname': 'test-x', 'magazine_theme': 'basic'}], 'corners': sc['corners']}
        asked = []

        class Api:
            def select(self, table, _query):
                asked.append(table)
                return tables[table]
        with self.assertRaisesRegex(r.StopError, 'ink로 쓴 호다'):
            r.compose_and_draw(Api(), fx.ISSUE_ROW['id'], Path('unused'), False)
        self.assertEqual(asked, ['issues', 'couples', 'corners'])


if __name__ == '__main__':
    unittest.main()
