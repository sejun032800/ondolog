"""사진 설명의 꼴과 재는 명령 시험(위임 m20-i2c ③ · 시험 6 · 9). 네트워크 0 · Chromium 하나 · 사진은 코드로 만든 그림이다.

실행 (저장소 루트에서): render/.venv/Scripts/python.exe -B -m unittest render.tests.test_i2c_caption
"""

import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]

import ink_page as ip  # noqa: E402
import ink_placement as placing  # noqa: E402
import photo_measure as pm  # noqa: E402
import test_i2b_month as base  # noqa: E402
from test_i2c_photo_copy import jpeg  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

CAPTION = 'payload.articles[i].photoAiCaption'
LONG = '화면을 고르는 손과 노트북과 하얀 컵들'   # 20자 안쪽에서 가장 긴 축


def labelled(label, place='', article=0, **over) -> dict:
    """그 기사의 사진마다 확인된 짧은 말(배치 임시 파일에서 온다)과 장소. None이면 그 칸을 뺀다."""
    p = base.month()
    p['_labels'] = {}
    for e in p['articles'][article]['evidence']:
        if e.get('type') != 'photo':
            continue
        if label is not None:
            p['_labels'][Path(e['photoPath']).stem] = label
        if place is None:
            e.pop('placeName', None)
        elif place:
            e['placeName'] = place
        e.update(over)
    return p


def compose(p, values=None):
    p = dict(p)
    with placing.active(placing.Book(labels=p.pop('_labels', {}))):
        return base.compose(base.scenario(p), values)


def caption(p, stem='tm-story', values=None, name=CAPTION):
    return base.slot(base.soup(compose(p, values), stem), name)


class Shape(unittest.TestCase):
    def test_every_combination(self):
        fact = '12.09 오후 6:57 · 다영 촬영'
        for name, p, want in (
            ('둘 다', labelled('화면을 고르는 손'), ['강가 계단, 화면을 고르는 손', fact]),
            ('장소만', labelled(None), [f'강가 계단 — {fact}']),
            ('짧은 말만', labelled('화면을 고르는 손', None), ['화면을 고르는 손', fact]),
            ('둘 다 없음', labelled(None, None), [fact]),
            ('짧은 말에 장소가 이미 있음', labelled('강가 계단 위 태블릿'), ['강가 계단 위 태블릿', fact]),
        ):
            with self.subTest(name):
                got = caption(p)
                self.assertEqual(got, [want])
                self.assertNotRegex(' '.join(got[0]), r'^[,·—]|[,·—]$|, ,|· ·')

    def test_unknown_time_and_person(self):
        p = labelled('화면을 고르는 손', at='2026-12-09')
        for e in p['articles'][0]['evidence']:
            e.pop('takenBy', None)
        self.assertEqual(caption(p), [['강가 계단, 화면을 고르는 손', '12.09']])

    def test_first_pair_photo_is_one_line(self):
        first = labelled('빨간 문과 화분', article=2)
        got = base.slot(base.soup(compose(first), 'tm-story-pair'), '@tm.pairPhotoCaption[0]')
        self.assertEqual(len(got[0]), 1)
        self.assertRegex(got[0][0], r', 빨간 문과 화분 — \d\d\.\d\d ')

    def test_stored_without_label_is_unchanged(self):
        self.assertEqual(caption(base.month()), [['강가 계단 — 12.09 오후 6:57 · 다영 촬영']])


class Overflow(base.Measured):
    """틀에 실제로 그려 잰다. 물려받은 시험은 `test_i2b_month`가 돌리므로 여기서는 아래 것만."""

    def draw(self, p, stem, values=None):
        p = dict(p)
        with placing.active(placing.Book(labels=p.pop('_labels', {}))):
            return super().draw(p, stem, values)

    def test_labels_of_the_longest_length_fit(self):
        for article, stem in ((0, 'tm-story'), (1, 'tm-story-dark'), (2, 'tm-story-pair'), (3, 'tm-story-pair')):
            with self.subTest(stem=stem, article=article):
                self.assertEqual(self.draw(labelled('창가에 놓인 타자기와 종이', article=article), stem), ([], []))

    def test_only_the_label_goes_when_it_overflows(self):
        place = '서대문형무소역사관 앞 넓은 마당과 정류장 옆 계단'
        p = labelled(LONG, place)
        over, _ = self.draw(p, 'tm-story')
        self.assertEqual(over, ['tm:cap:0'])
        spec = base.pages(compose(p), 'tm-story')[0]
        step = ip.next_step(spec, 0, True, {}, over)
        self.assertEqual(len(step), 1)
        self.assertRegex(next(iter(step)), r'^ink:noLabel:[0-9a-f]{12}$')   # 화면에 찍히는 열쇠에 경로 0
        self.assertEqual(self.draw(p, 'tm-story', step)[0], [])
        self.assertEqual(caption(p, values=step), [[f'{place} — 12.09 오후 6:57 · 다영 촬영']])   # 장소는 자르지 않는다
        self.assertEqual(ip.next_step(base.pages(compose(p, step), 'tm-story')[0], 0, True, step, ['tm:cap:0']), {})

    def test_label_never_changes_the_text_cells(self):
        p = labelled(LONG, '서대문형무소역사관 앞 넓은 마당과 정류장 옆 계단')
        self.assertFalse([x for x in self.draw(p, 'tm-story')[0] if not x.startswith('tm:cap:')])


for name in [n for n in dir(base.Measured) if n.startswith('test_') and n not in vars(Overflow)]:
    setattr(Overflow, name, None)


class Values(unittest.TestCase):
    """`photo_values.py` - 사본 여러 장 + 상자 -> 수."""

    def call(self, rows, tail=b''):
        head = json.dumps([{'bytes': len(d), 'box': box} for d, box in rows]).encode()
        return subprocess.run([sys.executable, '-B', str(HERE.parent / 'photo_values.py')], input=len(head).to_bytes(4, 'big') + head + b''.join(d for d, _ in rows) + tail, capture_output=True, timeout=60)

    def test_values_match_the_functions_in_order(self):
        dark, half = Image.new('RGB', (80, 60), (20, 20, 20)), Image.new('RGB', (80, 60), (20, 20, 20))
        ImageDraw.Draw(half).rectangle((40, 0, 79, 59), fill=(240, 240, 240))
        a, b = jpeg(dark), jpeg(half)
        r = self.call([(a, None), (b, [40, 0, 80, 60]), (b, [10, 10, 10.6, 30])])
        self.assertEqual((r.returncode, r.stderr), (0, b''))
        got = json.loads(r.stdout)
        self.assertEqual([x['subject'] is None for x in got], [True, False, True])   # 넓이 0인 상자는 재지 않는다
        self.assertAlmostEqual(got[1]['subject']['brightness'], pm.brightness(b, (40, 0, 80, 60)))
        self.assertAlmostEqual(got[1]['all']['unevenness'], pm.unevenness(b, None))
        self.assertGreater(got[1]['subject']['brightness'], got[0]['all']['brightness'])
        self.assertFalse(re.search(rb'[^\x00-\x7f]', r.stdout))

    def test_failure_says_one_word(self):
        for bad in ([(b'not a photo', None)],):
            r = self.call(bad)
            self.assertEqual((r.returncode, r.stdout, r.stderr), (4, b'', b'measure'))


if __name__ == '__main__':
    unittest.main()
