"""사진 설명 · 엽서 · 노트의 사진 수 · 방향 시험(위임 m20-i2d ② · 8 · 9절). 네트워크 0 · 사진은 코드로 만든 그림이다.

실행 (저장소 루트에서): render/.venv/Scripts/python.exe -B -m unittest render.tests.test_i2d_captions
"""

import io
import json
import re
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]

import numpy as np  # noqa: E402
from bs4 import BeautifulSoup  # noqa: E402
from PIL import Image  # noqa: E402

import fixtures as fx  # noqa: E402
import ink_compose as ic  # noqa: E402
import ink_december as dec  # noqa: E402
import ink_page as ip  # noqa: E402
import ink_placement as pl  # noqa: E402
import photo_fit as pf  # noqa: E402
import test_i2b_month as base  # noqa: E402
from test_i2d_placement import ISSUE, T, corner, html, issue, loader, read, slots  # noqa: E402

LABEL = '화면을 고르는 손'


def page(comp, stem):
    return BeautifulSoup(ip.fill_page(next(p for p in comp.pages if p.stem == stem), T), 'html.parser')


def at(comp, stem, sid):
    e = page(comp, stem).select_one(f'[data-sid="{sid}"]')
    return e.get_text(' ', strip=True) if e else ''


def labelled(**kw):
    """실린 사진마다 짧은 말이 있는 호 -> (구성, {자리: 사진})."""
    sc = dec.scenario()
    first = slots(issue(sc, pl.Book(load=loader())))
    comp = issue(sc, pl.Book(load=loader(), labels={s: LABEL for s in set(first.values())}, **kw))
    return sc, comp, slots(comp)


class Captions(unittest.TestCase):
    def test_calendar_and_guess_say_place_and_label(self):
        _, comp, got = labelled()
        for stem, sid, slot in (('appendix-calendar', 'p36.010', 'calendar'), ('rough-guess-measured', 'p29.006', 'guess')):
            path = next(x['photo'] for x in comp.placement if x['slot'] == slot)
            self.assertIn(LABEL, at(comp, stem, sid), slot)
            self.assertEqual(next(x for x in comp.placement if x['slot'] == slot).get('label'), LABEL)
            self.assertEqual(Path(path).stem, got[slot])

    def test_same_photo_same_words(self):
        """어림짐작은 다른 지면의 사진을 다시 쓸 수 있다 - 그때 그곳과 짧은 말이 같다."""
        sc = dec.scenario()
        stored = {**dec.canvas_book().stored}
        same = {**stored['calendar'], 'label': LABEL}
        comp = issue(sc, pl.Book(load=loader(), stored={**stored, 'calendar': same, 'guess': same}))
        cal, guess = at(comp, 'appendix-calendar', 'p36.010'), at(comp, 'rough-guess-measured', 'p29.006')
        self.assertTrue(cal.endswith(LABEL))
        self.assertEqual(guess.split(' · ', 1)[1], cal)
        y, m, d = at(comp, 'appendix-calendar', 'p36.009').split(' ')[0].split('.')
        self.assertEqual(at(comp, 'rough-guess-measured', 'p29.007'), f'{y[-2:]}.{m}.{d}')

    def test_without_label_nothing_changes(self):
        sc = dec.scenario()
        comp = issue(sc, pl.Book(load=loader()))
        self.assertNotIn(LABEL, ''.join(html(comp)))
        self.assertFalse([p.stem for p in comp.pages if p.computed.get('_capLabel')])

    def test_printed_labels_replay_the_same_and_overflow_drops_everywhere(self):
        sc, comp, _ = labelled()
        text = pl.placement_text(ISSUE, comp.placement)
        again = issue(sc, pl.Book(load=loader(), stored=pl.read_stored(text, ISSUE)))
        self.assertEqual(html(again), html(comp))
        self.assertEqual(pl.placement_text(ISSUE, again.placement), text)
        self.assertTrue({x['slot'] for x in json.loads(text)['slots'] if 'label' in x} >= {'calendar', 'guess'})


class Overflow(base.Measured):
    def test_long_line_is_found_and_short_line_is_not(self):
        sc = dec.scenario()
        stored = dec.canvas_book().stored
        for label, want in ((LABEL, False), ('가나다라마바사 ' * 12, True)):
            row = {**stored['calendar'], 'label': label.strip()}
            comp = issue(sc, pl.Book(load=loader(), stored={**stored, 'calendar': row, 'guess': row}))
            for stem in ('appendix-calendar', 'rough-guess-measured'):
                spec = next(p for p in comp.pages if p.stem == stem)
                self.assertTrue(spec.computed['_capLabel'].startswith('ink:noLabel:'))
                self.assertEqual(self.measure(spec), want, (stem, label[:8]))

    def measure(self, spec):
        f = self.work / 'pages' / f'{spec.stem}.html'
        f.parent.mkdir(exist_ok=True)
        f.write_text(re.sub(r'(src|href)="(?!\.\./)[^"]*\.(?:jpg|png)"', r'\1="../images/none.jpg"', ip.fill_page(spec, T)), encoding='utf-8')
        self.page.goto(f.as_uri(), wait_until='load')
        self.page.evaluate('document.fonts.ready.then(() => true)')
        return self.page.evaluate(ip.CAP_JS)


class Postcards(unittest.TestCase):
    def test_place_and_date(self):
        _, comp, got = labelled()
        cards = page(comp, 'appendix-postcards')
        rows = [x for x in comp.pages if x.stem == 'appendix-postcards'][0].computed['appendix']['postcards']
        self.assertEqual(len(rows), 2)
        for r in rows:
            self.assertTrue(r['dateText'])
            self.assertTrue(r['place'])
            self.assertIn(r['dateText'], cards.get_text(' '))
            self.assertIn(r['place'], cards.get_text(' '))
        self.assertNotIn(LABEL, cards.get_text(' '))
        self.assertIn('사진 두 장을', cards.get_text(' '))

    def test_no_place_drops_only_that_line_and_one_card(self):
        sc = dec.scenario()
        book = lambda: pl.Book(load=loader(), stored={k: v for k, v in dec.canvas_book().stored.items() if k != 'postcard-2'})  # noqa: E731
        comp = issue(sc, book())
        text = page(comp, 'appendix-postcards').get_text(' ')
        self.assertIn('사진 한 장을', text)
        row = next(p for p in comp.pages if p.stem == 'appendix-postcards').computed['appendix']['postcards'][0]
        path = row['path']
        for d in corner(sc, 'date_archive')['articles']:
            for s in d.get('stops', []):
                s['placeName'] = ''
        for x in corner(sc, 'this_month')['articles']:
            for e in x['evidence']:
                e.pop('placeName', None)
        for x in corner(sc, 'offline_setlog')['columns']:
            for e in x['entries']:
                e.pop('placeName', None)
        bare = issue(sc, book())
        now = next(p for p in bare.pages if p.stem == 'appendix-postcards').computed['appendix']['postcards'][0]
        self.assertEqual((now['path'], now['dateText'], now['place']), (path, row['dateText'], ''))
        soup = page(bare, 'appendix-postcards')
        self.assertIn(row['dateText'], soup.get_text(' '))
        self.assertFalse([e for e in soup.select('.place') if not e.get_text(strip=True)])


class Note(unittest.TestCase):
    def test_skip_is_only_in_the_operation_record(self):
        sc = dec.scenario()
        plain = issue(sc, pl.Book(load=loader()))
        one = slots(plain)['da-stop-1']
        reads = {s: read(skip='screen' if s == one else None) for s in set(slots(plain).values())}
        comp = issue(sc, pl.Book(load=loader(), reads=reads))
        self.assertGreaterEqual(comp.report['ink']['placement']['skipShown'], 1)
        text = page(comp, 'note').get_text(' ')
        self.assertNotIn('skip', text)
        shown = {x['photo'] for x in comp.placement}
        self.assertTrue(set(comp.shown_photos) >= shown)


class Upright(unittest.TestCase):
    def test_reading_placing_and_printing_see_the_same_way_up(self):
        """읽을 때의 사본 · 배치가 재는 화면 · 인쇄할 사진 - 촬영 정보의 회전을 똑같이 푼다(어긋나면 얼굴 상자가 딴 곳을 가리킨다)."""
        rng = np.random.default_rng(5)
        cells = (rng.random((3, 4, 3)) * 255).astype('uint8')
        im = Image.fromarray(np.kron(cells, np.ones((100, 100, 1), 'uint8')))   # 400 x 300
        for turn in range(1, 9):
            exif = Image.Exif()
            exif[0x0112] = turn
            buf = io.BytesIO()
            im.save(buf, 'JPEG', quality=95, exif=exif.tobytes())
            data = buf.getvalue()
            copy = Image.open(io.BytesIO(pf.stripped_copy(data, 1000, 90)))
            w, h, view, _ = pl.measure(data)
            out, size = pf.fit_photo(data, (w, h), 96, 90)
            printed = Image.open(io.BytesIO(out))
            self.assertEqual((copy.size, (w, h)), (((300, 400) if turn > 4 else (400, 300)),) * 2, turn)
            self.assertAlmostEqual(size[0] / size[1], w / h, 2)
            small = lambda x: np.asarray(x.convert('RGB').resize((32, 32)), float) / 255  # noqa: E731
            seen = small(Image.fromarray((np.asarray(view) * 255).astype('uint8')))
            for other in (copy, printed):
                self.assertLess(float(np.abs(small(other) - seen).mean()), 0.03, turn)


if __name__ == '__main__':
    unittest.main()
