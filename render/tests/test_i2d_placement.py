"""ink 사진 배치 시험(위임 m20-i2d ① · 시험 1~13). 네트워크 0 · 사진은 코드로 만든 그림 · 읽은 값은 가짜다.

실행 (저장소 루트에서): render/.venv/Scripts/python.exe -B -m unittest render.tests.test_i2d_placement
13번(샘플이 규칙을 통과하는지)은 견본 사진 폴더(저장소 밖)를 환경 변수 `INK_SAMPLES`로 받는다. 없으면 그 시험만 건너뛴다.
"""

import copy
import datetime as dt
import functools
import io
import json
import os
import random
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]

import numpy as np  # noqa: E402
from bs4 import BeautifulSoup  # noqa: E402
from PIL import Image  # noqa: E402

import compose as c  # noqa: E402
import fixtures as fx  # noqa: E402
import ink_compose as ic  # noqa: E402
import ink_december as dec  # noqa: E402
import ink_page as ip  # noqa: E402
import ink_placement as pl  # noqa: E402
import local_volumes as lv  # noqa: E402
import render_issue as r  # noqa: E402

T = r.load_templates(ip.INK_PAGES_DIR)
DAY = dt.date(2026, 12, 6)
ISSUE = 'issue-1'


def flat(level: float, w: int = 30, h: int = 40):
    return np.full((h, w, 3), level)


def read(kind='view', people=0, subject=None, faces=(), writing=(), skip=None) -> dict:
    return {'kind': kind, 'people': people, 'skip': skip, 'subject': subject, 'faces': list(faces), 'writing': list(writing)}


def shot(name='p', w=1800, h=2400, r_=None, view=None, day=DAY, minute=600, place='', sharp=20.0):
    return pl.Photo(f'c/i/{name}.jpg', w, h, day, minute, place, r_, view, sharp)


def one(p, sid, group=pl.ONDOLOG, side=None, consent=True, box=None):
    rule = pl.RULES[sid]
    return pl.fit(p, rule, box or rule.box, side or rule.native, group, consent)


def seat(p, f, box, b):
    """사진 속 상자(0~1)가 잘린 화면의 어디에 오는가."""
    crop = pl.crop_of(p.w, p.h, box)
    axis = 0 if p.w / p.h > box[0] / box[1] else 1
    out, start = list(b), (f.x, f.y)[axis] / 100 * crop
    for k in (axis, axis + 2):
        out[k] = (b[k] - start) / (1 - crop)
    return out


def jpeg(w=1800, h=2400, level=110, turn=None) -> bytes:
    im, buf = Image.new('RGB', (w, h), (level, level, level)), io.BytesIO()
    exif = Image.Exif()
    if turn:
        exif[274] = turn
    im.save(buf, 'JPEG', quality=85, exif=exif)
    return buf.getvalue()


def issue(sc, book=None):
    with pl.active(book):
        return c.compose_issue({**fx.ISSUE_ROW, 'ordinal': 3, **dec.ISSUE_ROW}, {**fx.COUPLE_ROW, **dec.COUPLE_ROW, 'magazine_theme': 'ink'}, dec.NAMES, sc['corners'], sc.get('materials'))


def corner(sc, t):
    return next(x for x in sc['corners'] if x['corner_type'] == t)['content']['payload']


def slots(comp) -> dict:
    return {s['slot']: Path(s['photo']).stem for s in comp.placement}


def html(comp) -> list:
    return [ip.fill_page(p, T) for p in comp.pages]


def all_reads(sc, **over) -> dict:
    """권의 모든 사진을 읽은 것으로."""
    names = set(re.findall(r'/([\w-]+)\.png', json.dumps(sc)))
    return {n: {**read(), **over.get(n.replace('-', '_'), {})} for n in names}


pl.measure = functools.lru_cache(maxsize=64)(pl.measure)   # 순수 함수 - 같은 바이트의 시험 사진을 되풀이해 재지 않는다


def loader(levels=None, sizes=None, count=None, gone=()):
    cache = {}

    def load(path):
        stem = Path(path).stem
        if count is not None:
            count.append(stem)
        if stem in gone:
            return None
        key = ((sizes or {}).get(stem, (1800, 2400)), (levels or {}).get(stem, 118))
        if key not in cache:
            cache[key] = jpeg(*key[0], key[1])
        return cache[key]
    return load


class Tables(unittest.TestCase):
    """코드의 표가 틀과 같은가."""

    def test_shades_and_cover_numbers_are_the_template(self):
        found = re.findall(r'(top|bottom): 0; height: (\d+)mm; background: linear-gradient\(to (?:bottom|top), rgba\((\d+),(\d+),(\d+),([\d.]+)\), rgba\([\d,]+,0\)\)', T['tm-opener'])
        got = [((0.0, float(h), float(a), 0.0) if at == 'top' else (297 - float(h), 297.0, 0.0, float(a))) + ((int(x), int(y), int(z)),) for at, h, x, y, z, a in found]
        self.assertEqual(tuple(got), pl.SHADES['tm-opener'])
        self.assertNotIn('gradient', T['tm-story-dark'])
        for im in BeautifulSoup(T['cover-photo'], 'html.parser').select('image'):
            self.assertEqual(tuple(float(im[k]) for k in ('x', 'y', 'width', 'height')), (*pl.COVER_AT, *pl.COVER_BOX))
        self.assertEqual(pl.cover_rect(shot(), 50, 50), (48.0, -74.25, 334.125, 445.5))

    def test_trims_are_where_the_boxes_touch_the_paper(self):
        want = {'da-night': (0, 210), 'da-close': (80, 210), 'tm-opener': (0, 210), 'tm-story-dark': (0, 210)}
        for stem, (x0, x1) in want.items():
            m = re.search(r'class="ph" data-optional=""[^>]*--l: (\d+)(?:mm)?; top: (\d+)mm; width: (\d+)mm', T[stem])
            self.assertEqual((int(m.group(1)), int(m.group(1)) + int(m.group(3))), (x0, x1), stem)


class Same(unittest.TestCase):
    """1 - 같은 결과."""

    def test_hundred_shuffles(self):
        rnd = random.Random(7)
        kinds = ('view', 'place', 'food', 'object', 'hands', 'people', 'animal')
        photos = {}
        for n in range(24):
            w, h = rnd.choice(((1800, 2400), (2400, 1800), (1500, 1500)))
            rd = None if n % 7 == 0 else read(rnd.choice(kinds), rnd.choice((0, 1, 2, 3, None)), (0.2, 0.2, 0.7, 0.8), [(0.4, 0.3, 0.5, 0.4)] if n % 5 == 0 else [])
            p = shot(f'p{n:02d}', w, h, rd, flat(rnd.choice((0.2, 0.4, 0.5))), DAY + dt.timedelta(days=n % 4), rnd.choice((None, 600)), f'곳{n % 5}')
            photos[p.path] = p
        keys = list(photos)
        wants = [pl.Want('da-hero', 'da-hero', pl.COUPLE, [keys[:3]], lead=True), pl.Want('da-stop-1', 'da-stop-1', pl.COUPLE, [keys[3:5], keys[5:7]], lead=True, second='da-stop-2'),
                 pl.Want('tm-story', 'tm-story', pl.ARTICLE, [keys[5:9], keys[9:11]]), pl.Want('tm-pair-1', 'tm-pair-1', pl.ARTICLE, [keys[7:9]])]
        wants += [pl.Want(s, s, pl.ONDOLOG, [keys]) for s in ('cover', 'tm-opener', 'guest-open-1', 'guest-q-2', 'calendar', 'postcard-1')]
        wants += [pl.Want('postcard-2', 'postcard-2', pl.ONDOLOG, [keys], after='postcard-1'), pl.Want('guess', 'guess', pl.ONDOLOG, [keys], reuse=True), pl.Want('dna', 'dna', pl.ONDOLOG, [keys])]
        seen = set()
        for _ in range(100):
            mixed = copy.deepcopy(wants)
            rnd.shuffle(mixed)
            for w in mixed:
                for t in w.tiers:
                    rnd.shuffle(t)
            order = keys[:]
            rnd.shuffle(order)
            b = pl.Board({k: photos[k] for k in order}, True, {}).run(mixed)
            seen.add(repr((sorted(b.picks.items()), sorted(b.empty.items()))))
        self.assertEqual(len(seen), 1)

    def test_html_twice_and_measured_once(self):
        count = []
        sc = dec.scenario()
        got = [html(issue(copy.deepcopy(sc), pl.Book(load=loader(count=count), reads=all_reads(sc)))) for _ in range(2)]
        self.assertEqual(got[0], got[1])
        self.assertEqual(max(count.count(x) for x in count), 2)   # 두 책이 한 번씩
        book = pl.Book(load=loader(count=(again := [])))
        issue(sc, book)
        first = len(again)
        issue(sc, book)
        self.assertEqual(len(again), first)   # 다시 짜도 다시 받지 않는다


class Faces(unittest.TestCase):
    """2 - 얼굴."""

    def test_no_face_is_cut_or_under_text(self):
        spots = {'왼위': (0.02, 0.02), '오른위': (0.86, 0.02), '왼아래': (0.02, 0.86), '오른아래': (0.86, 0.86), '가운데': (0.44, 0.44), '중간위': (0.44, 0.3)}
        used = rejected = 0
        for sid, rule in pl.RULES.items():
            if sid == 'contents':
                continue
            for w, h in ((3000, 4000), (4000, 3000), (3500, 3500)):
                for names in ([n] for n in spots):
                    faces = [(x, y, x + 0.12, y + 0.12) for x, y in (spots[n] for n in names)]
                    p = shot(w=w, h=h, r_=read('people', 1, faces[0], faces), view=flat(0.3 if sid == 'tm-story-dark' else 0.45))
                    for group in (pl.ONDOLOG, pl.COUPLE):
                        f = one(p, sid, group)
                        if isinstance(f, str):
                            rejected += 1
                            continue
                        used += 1
                        zone = pl.safe_zone(rule, rule.box, rule.native)
                        for b in (seat(p, f, rule.box, x) for x in faces):
                            self.assertTrue(b[0] >= zone[0] - 1e-3 and b[1] >= zone[1] - 1e-3 and b[2] <= zone[2] + 1e-3 and b[3] <= zone[3] + 1e-3, (sid, names, b))
                            for x0, y0, x1, y1 in rule.text:
                                self.assertFalse(b[0] < x1 and b[2] > x0 and b[1] < y1 and b[3] > y0, (sid, names))
        self.assertGreater(used, 100)
        self.assertGreater(rejected, 50)

    def test_many_faces_and_too_wide(self):
        near, wide = [(0.3, 0.4, 0.4, 0.5), (0.6, 0.4, 0.7, 0.5)], [(0.02, 0.4, 0.12, 0.5), (0.88, 0.4, 0.98, 0.5)]
        f = one(shot(w=2400, h=1800, r_=read('people', 2, None, near)), 'da-stop-1', pl.COUPLE)
        self.assertIsInstance(f, pl.Fit)
        self.assertEqual(one(shot(w=2400, h=1800, r_=read('people', 2, None, wide)), 'da-stop-1', pl.COUPLE), 'face')

    def test_five_percent(self):
        for size, want in ((0.049, 50.0), (0.05, 0.0)):   # 아주 작은 얼굴은 보지 않고, 5%부터는 화면 안으로 들인다
            p = shot(w=2000, h=2000, r_=read('view', 0, None, [(0.0, 0.0, size, 0.2)]))
            self.assertEqual(one(p, 'da-stop-1', pl.COUPLE).x, want, size)

    def test_big_face_moves_the_crop(self):
        p = shot(w=2000, h=2000, r_=read('people', 1, None, [(0.0, 0.3, 0.2, 0.5)]))
        f = one(p, 'da-stop-1', pl.COUPLE)
        self.assertEqual(f.x, 0.0)


class Mirror(unittest.TestCase):
    """3 - 거울."""

    def test_text_areas_flip_and_photo_does_not(self):
        for sid, rule in pl.RULES.items():
            other = 'L' if rule.native == 'R' else 'R'
            a, b = pl.text_areas(rule, rule.native), pl.text_areas(rule, other)
            self.assertEqual(b, [(1 - x1, y0, 1 - x0, y1) for x0, y0, x1, y1 in a] if rule.flips else a, sid)
        busy = flat(0.2, 210, 297)
        busy[80:240, 0:80] = np.random.default_rng(1).choice([0.0, 0.6], (160, 80, 1))   # 왼쪽이 어지럽다
        busy[214:244, 0:115] = np.random.default_rng(2).choice([0.0, 0.6], (30, 115, 1))
        p = shot(w=2100, h=2970, r_=read(), view=busy)
        self.assertIsInstance(one(p, 'tm-story-dark', side='R'), pl.Fit)
        self.assertEqual(one(p, 'tm-story-dark', side='L'), 'uneven')

    def test_trim_edge_follows_the_side(self):
        rule = pl.RULES['da-close-big']
        self.assertAlmostEqual(pl.safe_zone(rule, rule.box, 'R')[2], 1 - 5 / 130)
        self.assertEqual(pl.safe_zone(rule, rule.box, 'R')[0], 0)
        self.assertAlmostEqual(pl.safe_zone(rule, rule.box, 'L')[0], 5 / 130)

    def test_every_page_on_both_sides(self):
        comp = issue(dec.scenario(), pl.Book(load=loader(), reads=all_reads(dec.scenario())))
        for p in comp.pages:
            shown = []
            for side in 'LR':
                p.side = side
                soup = BeautifulSoup(ip.fill_page(p, T), 'html.parser')
                self.assertNotRegex(str([x.get('style') for x in soup.select('img[data-src]')]), r'scaleX\(-1\)')
                shown.append([(x.get('src'), re.search(r'object-position: [^;]+', x.get('style') or '')) and x.get('src') for x in soup.select('img[data-src]')])
            self.assertEqual(shown[0], shown[1])


class Whole(unittest.TestCase):
    """4 · 5 · 7 · 11 - 한 권의 배치."""

    def test_nothing_twice(self):
        comp = issue(dec.scenario(), pl.Book(load=loader(), reads=all_reads(dec.scenario())))
        rest = [p for s, p in slots(comp).items() if s != 'guess']
        self.assertEqual(len(rest), len(set(rest)))
        self.assertGreater(len(rest), 24)
        cover = [x.get('href') or x.get('src') for h in html(comp)[:2] for x in BeautifulSoup(h, 'html.parser').select('[data-src="@cover.photo"]')]
        self.assertEqual(len(set(cover)), 1)
        self.assertEqual(len(cover), 3)

    def test_cover_does_not_take_the_lead_date(self):
        sc = dec.scenario()
        good = read('view', 0, (0.25, 0.6, 0.45, 0.8))
        reads = {**all_reads(sc), 'dec-stop1': good}
        comp = issue(sc, pl.Book(load=loader(), reads=reads))
        self.assertEqual(slots(comp)['da-hero'], 'dec-stop1')
        self.assertFalse(slots(comp)['cover'].startswith(('dec-stop', 'dec-set')))
        lone = dec.scenario()   # 다른 데이트가 없는 달 - 5절
        corner(lone, 'date_archive')['articles'] = corner(lone, 'date_archive')['articles'][:1]
        corner(lone, 'offline_setlog')['columns'] = []
        lone['corners'] = [x for x in lone['corners'] if x['corner_type'] not in ('offline_setlog', 'this_month')]
        comp = issue(lone, pl.Book(load=loader(), reads=all_reads(lone)))
        got = slots(comp)
        self.assertIn(got['cover'], [v for k, v in got.items() if k.startswith('da-')])
        self.assertTrue(comp.report['ink']['placement']['coverReused'])
        row = next(v for v in next(p for p in comp.pages if p.stem == 'note').computed['note']['volumes'] if v['label'] == '사진')
        self.assertRegex(row['usedPre'], r'^다시 실은 사진 \d+장')
        self.assertEqual(int(row['used']), len(set(got.values())))

    def test_skip_stays_only_where_the_couple_put_it(self):
        sc = dec.scenario()
        reads = {k: {**v, 'skip': 'document'} for k, v in all_reads(sc).items()}
        got = slots(issue(sc, pl.Book(load=loader(), reads=reads)))
        self.assertTrue(got)
        self.assertTrue(all(k.startswith(('da-', 'setlog-')) for k in got), got)
        self.assertEqual(len([k for k in got if k.startswith('da-')]), 6)

    def test_consent_table(self):
        dark, tall, wide = flat(0.2), (1800, 2400), (2400, 1800)
        p = lambda size, rd=None: shot(w=size[0], h=size[1], r_=rd, view=dark)  # noqa: E731
        self.assertEqual(one(p(tall), 'tm-story-dark'), 'unread')               # 동의했는데 읽지 못함
        self.assertIsInstance(one(p(tall), 'tm-story-dark', consent=False), pl.Fit)
        self.assertEqual(one(p(wide), 'postcard-1', box=(100, 100)), 'unread')   # 잘림 25%
        self.assertIsInstance(one(p(wide), 'postcard-1', box=(100, 100), consent=False), pl.Fit)
        self.assertIsInstance(one(p(tall), 'guest-open-1'), pl.Fit)             # 잘림 4%
        rough = flat(0.2)
        rough[:, ::2] = 0.47   # 표준편차 0.135 - 두 문턱 사이
        self.assertIsInstance(one(shot(w=2100, h=2970, r_=read(), view=rough), 'tm-story-dark'), pl.Fit)
        self.assertEqual(one(shot(w=2100, h=2970, view=rough), 'tm-story-dark', consent=False), 'uneven')

    def test_no_consent_part_and_none(self):
        sc = dec.scenario()
        levels = {k: 60 for k in all_reads(sc) if k.startswith('dec-tm') or k == 'dec-river-3'}
        none = slots(issue(sc, pl.Book(load=loader(levels))))   # 동의 없음 - 표지와 여는 면이 활자 꼴이 되지 않는다
        self.assertIn('cover', none)
        self.assertIn('tm-opener', none)
        self.assertIn('tm-story-dark', none)
        self.assertNotIn('dna', none)
        blind = slots(issue(sc, pl.Book(load=loader(levels), reads={})))   # 동의했는데 모두 읽지 못함
        self.assertFalse({'cover', 'tm-opener', 'tm-story-dark', 'dna'} & set(blind))
        self.assertEqual({k for k in blind if k.startswith('da-')}, {k for k in none if k.startswith('da-')})
        reads = {k: {**v, 'kind': 'food'} if k.startswith(('dec-river', 'dec-night')) else v for k, v in all_reads(sc).items()}
        reads['dec-river-7'].update(kind='hands', people=2)
        part = {k: v for k, v in reads.items() if not k.startswith('dec-night')}
        got = slots(issue(sc, pl.Book(load=loader(levels, {'dec-river-7': (3000, 1500)}), reads=part)))
        self.assertEqual(got['dna'], 'dec-river-7')
        self.assertFalse(got['cover'].startswith('dec-night'))

    def test_fifteen_percent_first_without_consent(self):
        a, b = shot('a', 1500, 1500), shot('b', 1200, 1600, minute=900)
        w = pl.Want('postcard-1', 'postcard-1', pl.ONDOLOG, [[a.path, b.path]])
        wide = shot('c', 2400, 1700)
        w2 = pl.Want('postcard-1', 'postcard-1', pl.ONDOLOG, [[wide.path, b.path]])
        self.assertEqual(pl.Board({a.path: a, b.path: b}, False, {}).run([w]).picks['postcard-1'].path, a.path)
        self.assertEqual(pl.Board({wide.path: wide}, False, {}).run([w2]).picks['postcard-1'].path, wide.path)

    def test_other_months_never(self):
        sc = dec.scenario()
        arts = corner(sc, 'date_archive')['articles']
        old = copy.deepcopy(arts[1])
        old.update(dateId='nov', dateOn='2026-11-20')
        for n, p in enumerate(old['stops'][0]['photos']):
            p.update(path=fx.dest(f'nov-{n}'), capturedAt=f'2026-11-20T18:{10 + n}:00+09:00')
        arts.append(old)
        arts[2]['stops'][0]['photos'][1]['capturedAt'] = '2026-11-30T23:59:00+09:00'
        late = Path(arts[2]['stops'][0]['photos'][1]['path']).stem
        for e in corner(sc, 'this_month')['articles'][0]['evidence']:
            e.update(at='2026-11-20T18:10:00+09:00', photoPath=fx.dest('nov-0'))
        corner(sc, 'appendix')['postcards'][0].update(path=fx.dest('nov-1'), capturedAt='2026-11-20T18:11:00+09:00')
        for book in (pl.Book(load=loader()), pl.Book(load=loader(), reads=all_reads(sc))):
            got = slots(issue(sc, book))
            self.assertFalse([x for x in got.values() if x.startswith('nov-') or x == late], got)
            self.assertNotIn('tm-story', got)


class Stops(unittest.TestCase):
    """8 - 그 면의 정류장."""

    def date(self, photos, sizes=None, reads=None, times=None):
        """photos = 정류장마다의 사진 이름들."""
        sc = dec.scenario()
        a = corner(sc, 'date_archive')['articles'][0]
        base = a['stops']
        a['stops'] = [{**copy.deepcopy(base[min(i, 5)]), 'seq': i + 1, 'photos': [dec.photo(n, '12-06T10:00') for n in names]} for i, names in enumerate(photos)]
        for s, t in zip(a['stops'], times or []):
            s['time'] = t
        self.last = sc
        comp = issue(sc, pl.Book(load=loader(sizes=sizes), reads=reads))
        return comp, slots(comp)

    def test_december_sixth(self):
        sc = dec.scenario()
        stops = corner(sc, 'date_archive')['articles'][0]['stops']
        stops[3]['photos'][0]['capturedAt'] = '2026-12-06T16:52:00+09:00'
        stops[4]['photos'][0].pop('capturedAt')
        comp = issue(sc, pl.Book(load=loader()))
        self.assertEqual([p.stem for p in comp.pages[3:7]], ['da-opener', 'da-stops', 'da-night', 'da-close'])
        got = slots(comp)
        self.assertEqual([got[k] for k in ('da-hero', 'da-stop-1', 'da-stop-2', 'da-night', 'da-close-big', 'da-close-small')], [f'dec-stop{n}' for n in range(1, 7)])

    def test_loose_crop(self):
        four = [['s1'], ['s2', 's2b'], ['s3'], ['s4'], ['s5'], ['s6']]
        _, got = self.date(four, {'s2': (2400, 1800)})   # 55%
        self.assertAlmostEqual(pl.crop_of(2400, 1800, pl.STOP_TALL), 0.547, 2)
        self.assertIn(got['da-stop-1'], ('s2', 's2b'))
        alone = [['s1'], ['s2'], ['s3'], ['s4'], ['s5'], ['s6']]
        _, got = self.date(alone, {'s2': (2400, 1800)})
        self.assertEqual(got['da-stop-1'], 's2')
        wide = (2590, 1674)   # 61%
        self.assertGreater(pl.crop_of(*wide, pl.STOP_TALL), 0.60)
        _, got = self.date(four, {'s2': wide})
        self.assertEqual(got['da-stop-1'], 's2b')
        comp, got = self.date(alone, {'s2': wide})
        self.assertNotIn('s2', [v for k, v in got.items() if k.startswith('da-')])
        self.assertEqual(got['da-stop-1'], 's3')   # 한 장뿐인 면이 된다
        self.assertIn({'slot': 'da-stop-2', 'why': ['crop']}, comp.report['ink']['placement']['empty'])

    def test_subject_must_stay_when_loose(self):
        out = read('object', 1, (0.0, 0.4, 0.2, 0.6), [(0.8, 0.4, 0.95, 0.6)])   # 얼굴은 오른쪽 끝, 주인공은 왼쪽 끝
        self.assertEqual(one(shot(w=2400, h=1800, r_=out), 'da-stop-1', pl.COUPLE), 'subject')
        self.assertIsInstance(one(shot(w=2400, h=1800, r_=read('object', 0, (0.1, 0.4, 0.4, 0.6))), 'da-stop-1', pl.COUPLE), pl.Fit)

    def test_one_photo_box(self):
        for size, box in (((2400, 1800), pl.STOP_WIDE), ((1800, 2400), pl.STOP_TALL), ((2000, 2000), pl.STOP_WIDE), ((1700, 2100), pl.STOP_WIDE), ((1500, 2100), pl.STOP_TALL)):
            comp, got = self.date([['s1'], ['s2'], [], ['s4'], ['s5'], ['s6']], {'s2': size})
            self.assertEqual(got['da-stop-1'], 's2')
            page = next(p for p in comp.pages if p.stem == 'da-stops')
            cells = BeautifulSoup(ip.fill_page(page, T), 'html.parser').select('.pcol .ph')
            self.assertEqual([x['style'] for x in cells], [f'flex: 0 0 {box[1]:g}mm'], size)
            other = pl.STOP_TALL if box == pl.STOP_WIDE else pl.STOP_WIDE
            self.assertLessEqual(pl.crop_of(*size, box), pl.crop_of(*size, other))
            again = issue(self.last, pl.Book(load=loader(sizes={'s2': size}), stored=pl.read_stored(pl.placement_text(ISSUE, comp.placement), ISSUE)))
            self.assertEqual(html(again), html(comp))

    def test_two_stop_day(self):
        comp, got = self.date([['s1'], ['s2', 's2b']])
        self.assertEqual((got['da-hero'], {got['da-close-big'], got['da-close-small']}), ('s1', {'s2', 's2b'}))
        comp, got = self.date([['s1', 's1b'], ['s2']])
        self.assertEqual(got['da-close-big'], 's2')
        self.assertNotIn('da-close-small', got)   # 다른 정류장의 사진으로 채우지 않는다
        comp, got = self.date([['s1', 's1b'], [], ['s3']], times=['10:00', '12:00', '14:00'])
        self.assertNotIn('da-close-big', got)
        self.assertEqual(got['da-close-small'], 's3')


class Sizes(unittest.TestCase):
    """9 - 결과의 크기 · R220-4."""

    def test_edges(self):
        for sid, sizes in (('tm-opener', ((1239, 1753, 'size'), (1240, 1754, None))), ('cover', ((1599, 2132, 'size'), (1600, 2134, None)))):
            for w, h, want in sizes:
                got = one(shot(w=w, h=h, r_=read(), view=flat(0.45)), sid)
                self.assertEqual(got if isinstance(got, str) else None, want, (sid, w))
        self.assertEqual(one(shot(w=6000, h=1500, r_=read(), view=flat(0.45)), 'tm-opener'), 'crop')
        self.assertIsInstance(one(shot(w=2000, h=2000, r_=read(), view=flat(0.45)), 'tm-opener'), pl.Fit)

    def test_turned_photo(self):
        w, h, view, _sharp = pl.measure(jpeg(2400, 1800, turn=6))
        self.assertEqual((w, h, view.shape), (1800, 2400, (384, 288, 3)))

    def test_small_photos_stay_with_the_couple(self):
        for size in ((600, 800), (800, 600), (864, 648)):
            self.assertIsInstance(one(shot(w=size[0], h=size[1]), 'da-stop-1', pl.COUPLE), pl.Fit, size)
        self.assertTrue(one(shot(w=864, h=648), 'da-stop-1', pl.COUPLE).small)
        self.assertIsInstance(one(shot(w=450, h=600), 'setlog-a', pl.COUPLE), pl.Fit)
        # 같은 사진 - 온도록이 고르는 자리에서는 150DPI가 되어야 한다(틀이 작아 600px도 되는 자리가 있다)
        for sid in (k for k in pl.RULES if k.startswith('guest-')):
            rule = pl.RULES[sid]
            need = rule.box[0] / 25.4 * 150
            w = int(need) - 2
            low = shot(w=w, h=round(w * rule.box[1] / rule.box[0]), r_=read())
            self.assertEqual(one(low, sid), 'size', sid)
            self.assertTrue(one(low, sid, pl.COUPLE).small, sid)
            self.assertIsInstance(one(shot(w=w + 4, h=round((w + 4) * rule.box[1] / rule.box[0]), r_=read()), sid), pl.Fit, sid)
        self.assertEqual(one(shot(w=600, h=800, r_=read()), 'postcard-1'), 'size')

    def test_small_600_on_pages(self):
        sc = dec.scenario()
        sizes = {'dec-stop2': (600, 800), 'dec-set-a1': (600, 800), 'dec-set-a2': (600, 800), 'dec-set-a3': (600, 800), 'dec-set-a4': (600, 800)}
        comp = issue(sc, pl.Book(load=loader(sizes=sizes)))
        got = slots(comp)
        self.assertEqual(got['da-stop-1'], 'dec-stop2')
        self.assertTrue(got['setlog-a'].startswith('dec-set-a'))
        self.assertGreaterEqual(comp.report['ink']['placement']['under150'], 1)

    def test_bigger_one_of_the_same_stop_first(self):
        a, b = shot('a', 600, 800, minute=1), shot('b', 1800, 2400, minute=900)
        w = pl.Want('da-stop-1', 'da-stop-1', pl.COUPLE, [[a.path, b.path]])
        self.assertEqual(pl.Board({a.path: a, b.path: b}, True, {}).run([w]).picks['da-stop-1'].path, b.path)
        self.assertEqual(pl.Board({a.path: a}, True, {}).run([w]).picks['da-stop-1'].path, a.path)


class Black(unittest.TestCase):
    """R221-3 - 거의 검은 사진 · R221-2 - 큰 제목의 대비 · R221-4 - 손 사진."""

    @staticmethod
    def view(mean, std):
        v = flat(mean, 60, 80)
        v[:, ::2] += std
        v[:, 1::2] -= std
        return v

    def test_black_only_where_ondolog_picks(self):
        for mean, std in ((0.045, 0.041), (0.054, 0.038)):   # p16 · p28
            for sid, rule in pl.RULES.items():
                p = shot(w=round(rule.box[0] * 30), h=round(rule.box[1] * 30), r_=read(), view=self.view(mean, std))
                group = pl.COUPLE if sid.startswith(('da-', 'setlog-')) else pl.ARTICLE if sid.startswith('tm-') and sid != 'tm-opener' else pl.ONDOLOG
                got = one(p, sid, group)
                if group == pl.ONDOLOG or sid == 'tm-story-dark':
                    self.assertEqual(got, 'black', sid)
                else:
                    self.assertIsInstance(got, pl.Fit, sid)

    def test_candle_stays(self):
        for mean, std in ((0.076, 0.07), (0.076, 0.061), (0.081, 0.04)):   # 하나라도 높으면 남는다
            p = shot(w=1800, h=2400, r_=read(), view=self.view(mean, std))
            self.assertIsInstance(one(p, 'guest-open-1'), pl.Fit, (mean, std))
            self.assertNotEqual(one(p, 'tm-story-dark'), 'black')
        sides = flat(0.4, 72, 80)
        sides[:, 5:67] = 0.03   # 잘려서 찍힐 화면만 본다 - 양옆의 밝은 띠는 잘려 나간다
        self.assertGreater(float(sides.mean()), pl.BLACK_TONE_MAX)
        self.assertEqual(one(shot(w=1800, h=2000, r_=read(), view=sides), 'guest-open-1', box=(75, 100)), 'black')

    def test_title_contrast_is_only_the_first_area(self):
        s = BeautifulSoup(T['tm-opener'], 'html.parser')
        big = max(s.select('[style*="font-size"]'), key=lambda e: float(re.search(r'font-size: ([\d.]+)pt', e['style']).group(1)))
        self.assertEqual((big.get_text(strip=True), re.search(r'font-size: (\d+)', big['style']).group(1)), ('이달의 우리', '80'))
        areas, seen = pl.RULES['tm-opener'].text, {}
        for n, a in enumerate(areas):   # 그 영역만 밝힌 화면 - 대비가 2.7과 3.0 사이
            for level in np.arange(0.3, 0.95, 0.005):
                v = flat(0.2, 210, 297)
                x0, y0, x1, y1 = (round(k * m) for k, m in zip(a, (210, 297, 210, 297)))
                v[y0:y1, x0:x1] = level
                low = pl.white_contrast(pl._part(pl.shaded(v, 'tm-opener'), *a))
                if 2.75 < low < 2.95:
                    seen[n] = one(shot(w=2100, h=2970, r_=read(), view=v), 'tm-opener')
                    break
        self.assertIsInstance(seen[0], pl.Fit)
        self.assertEqual([seen[n] for n in range(1, len(areas)) if n in seen], ['contrast'] * (len(seen) - 1))
        self.assertGreater(len(seen), 1)

    def test_hands_go_to_dna_first(self):
        hands = [shot(f'h{n}', 2000, 1500, read('hands', 2), minute=n) for n in (1, 2)]
        ws = [pl.Want(s, s, pl.ONDOLOG, [[p.path for p in hands]]) for s in ('guest-qb-1', 'guest-qb-2', 'dna')]
        for n, want in ((1, {'dna': 'h1'}), (2, {'dna': 'h1', 'guest-qb-1': 'h2'})):
            got = pl.Board({p.path: p for p in hands[:n]}, True, {}).run(ws)
            self.assertEqual({k: Path(v.path).stem for k, v in got.picks.items()}, want)
        blind = pl.Board({p.path: shot(p.id, 2000, 1500, minute=1) for p in hands}, False, {}).run(ws)
        self.assertNotIn('dna', blind.picks)


class Order(unittest.TestCase):
    """3절 · 4절의 차례."""

    def test_cover_goes_by_the_ladder_not_by_dpi(self):
        self.assertEqual(self.pick('cover', shot('a', 3024, 4032, read('food'), flat(0.45)), shot('b', 1800, 2400, read('view'), flat(0.45))), 'b')

    def pick(self, sid, *photos, after=None, extra=()):
        ws = [*extra, pl.Want(sid, sid, pl.ONDOLOG if not sid.startswith('da-') else pl.COUPLE, [[p.path for p in photos]], after=after)]
        return Path(pl.Board({p.path: p for p in photos}, True, {}).run(ws).picks[sid].path).stem

    def test_ladder(self):
        base = dict(w=1800, h=2400)
        self.assertEqual(self.pick('guest-open-1', shot('a', r_=read('object', 3), **base), shot('b', r_=read('people', 1), **base)), 'b')
        self.assertEqual(self.pick('guest-open-1', shot('a', **base), shot('b', r_=read('people', None), **base)), 'b')
        self.assertEqual(self.pick('guest-open-1', shot('a', r_=read('view'), **base), shot('b', r_=read('food'), **base)), 'b')
        self.assertEqual(self.pick('guest-open-1', shot('a', 1500, 2400, read('food')), shot('b', r_=read('food'), **base)), 'b')
        self.assertEqual(self.pick('guest-open-1', shot('a', r_=read('food'), sharp=1.0, **base), shot('b', r_=read('food'), **base)), 'b')
        self.assertEqual(self.pick('guest-open-1', shot('b', r_=read('food'), minute=50, **base), shot('a', r_=read('food'), **base)), 'b')
        self.assertEqual(self.pick('guest-open-1', shot('b', r_=read('food'), **base), shot('a', r_=read('food'), **base)), 'a')
        much = read('view', writing=[(0.1, 0.1, 0.6, 0.6)])
        self.assertEqual(self.pick('calendar', shot('a', r_=much, **base), shot('b', r_=read('food'), **base)), 'b')
        self.assertEqual(self.pick('da-hero', shot('a', r_=read('food'), **base), shot('b', r_=read('object'), **base)), 'b')

    def test_less_seen_day(self):
        one_, two, three = shot('a', r_=read('food')), shot('b', r_=read('food'), minute=601), shot('c', r_=read('food'), day=DAY + dt.timedelta(days=3))
        ws = [pl.Want(s, s, pl.ONDOLOG, [[one_.path, two.path, three.path]]) for s in ('guest-open-1', 'guest-open-2')]
        got = pl.Board({p.path: p for p in (one_, two, three)}, True, {}).run(ws).picks
        self.assertEqual([Path(got[s].path).stem for s in ('guest-open-1', 'guest-open-2')], ['a', 'c'])

    def test_postcards_are_two_places(self):
        a, b, d = (shot(n, 2000, 1800, read(), place=p, minute=m) for n, p, m in (('a', '강', 1), ('b', '강', 2), ('d', '숲', 3)))
        ws = [pl.Want('postcard-1', 'postcard-1', pl.ONDOLOG, [[a.path, b.path, d.path]]), pl.Want('postcard-2', 'postcard-2', pl.ONDOLOG, [[a.path, b.path, d.path]], after='postcard-1')]
        got = pl.Board({p.path: p for p in (a, b, d)}, True, {}).run(ws)
        self.assertEqual([Path(got.picks[k].path).stem for k in ('postcard-1', 'postcard-2')], ['a', 'd'])
        got = pl.Board({p.path: p for p in (a, b)}, True, {}).run(ws)
        self.assertEqual(got.empty, {'postcard-2': ['gone', 'place', 'used']})

    def test_article_with_fewer_photos_first(self):
        a, b = shot('a', r_=read()), shot('b', r_=read())
        ws = [pl.Want('tm-story', 'tm-story', pl.ARTICLE, [[a.path, b.path]]), pl.Want('tm-pair-1', 'tm-pair-1', pl.ARTICLE, [[a.path]])]
        got = pl.Board({p.path: p for p in (a, b)}, True, {}).run(ws).picks
        self.assertEqual((got['tm-story'].path, got['tm-pair-1'].path), (b.path, a.path))

    def test_same_stop_same_day_when_no_evidence_photo(self):
        sc = dec.scenario()
        art = corner(sc, 'this_month')['articles'][0]
        art['evidence'] = [{'type': 'date', 'at': '2026-12-19', 'placeName': '한강 계단'}]
        self.assertTrue(slots(issue(sc, pl.Book(load=loader())))['tm-story'].startswith(('dec-river-', 'dec-card1')))

    def test_empty_opener_page_goes_and_sides_are_counted_again(self):
        sc = dec.scenario()
        for col in corner(sc, 'offline_setlog')['columns']:
            for e in col['entries']:
                e.pop('photo')
        comp = issue(sc, pl.Book(load=loader()))
        self.assertNotIn('setlog-opener', [p.stem for p in comp.pages])
        self.assertEqual([p.side for p in comp.pages], ['R', 'L'] * (len(comp.pages) // 2) + ['R'] * (len(comp.pages) % 2))
        toc = {t['title']: int(t['page']) for t in comp.report['toc']}
        self.assertEqual(comp.pages[toc['두 사람의 결'] - 1].stem, 'dna-opener')


class Kept(unittest.TestCase):
    """10 - `placement.json` · 임시 파일 · 00절 2."""

    def month(self):
        import test_i2b_month as base
        p = base.month()
        sc = base.scenario(p)
        art = next(x for x in sc['corners'] if x['corner_type'] == 'this_month')['content']['payload']['articles'][0]
        ev = next(e for e in art['evidence'] if e.get('type') == 'photo')
        own = [fx.dest('own-1'), fx.dest('own-2')]
        art['evidence'] = [e for e in art['evidence'] if e.get('type') != 'photo'] + [{**ev, 'photoPath': x} for x in own]
        return sc

    def test_second_evidence_photo_and_replay(self):
        sc = self.month()
        sizes = {'own-1': (2400, 1200)}   # 첫 사진은 50%가 잘려 떨어진다
        reads = {n: read() for n in ('own-1', 'own-2')}
        labels = {'own-1': '실리지 않은 말', 'own-2': '화면을 고르는 손', 'dec-stop1': '데이트 사진에는 찍히지 않는 말'}
        comp = issue(sc, pl.Book(load=loader(sizes=sizes), reads=reads, labels=labels))
        self.assertEqual(slots(comp)['tm-story'], 'own-2')
        first = html(comp)
        self.assertIn('화면을 고르는 손', first[[p.stem for p in comp.pages].index('tm-story')])
        text = pl.placement_text(ISSUE, comp.placement)
        for word in ('실리지 않은 말', '찍히지 않는', 'subject', 'faces', 'kind', 'people', 'see', 'skip', 'writing', 'why'):
            self.assertNotIn(word, text)
        rows = json.loads(text)['slots']
        self.assertTrue(all(set(x) <= {'slot', 'photo', 'x', 'y', 'label'} for x in rows))
        self.assertEqual([x['slot'] for x in rows if 'label' in x], ['tm-story'])
        again = issue(sc, pl.Book(load=loader(sizes=sizes), stored=pl.read_stored(text, ISSUE)))
        self.assertEqual(html(again), first)
        self.assertEqual(pl.placement_text(ISSUE, again.placement), text)

    def test_the_last_line_says_which_way(self):
        import render_issue as r
        from types import SimpleNamespace
        from unittest import mock
        for way, word in pl.WAYS.items():
            report = {'ink': {'placement': {'way': way, 'placed': 29, 'empty': [{'slot': 'dna', 'why': ['none']}]}}}
            drawn = {'composition': SimpleNamespace(report=report)}
            said: list = []
            with tempfile.TemporaryDirectory() as tmp, mock.patch.object(r, 'compose_and_draw', return_value=drawn), mock.patch.object(r, 'local_summary', return_value={}):
                r.render_local(r.ReadOnlyApi(None), ISSUE, Path(tmp) / 'out', say=said.append)
            self.assertEqual(said[-1], f'사진 배치 - {word} (실은 자리 29 · 빈 자리 1)')

    def test_deleted_photo_leaves_only_its_slot(self):
        sc = dec.scenario()
        comp = issue(sc, pl.Book(load=loader()))
        text = pl.placement_text(ISSUE, comp.placement)
        before = slots(comp)
        for sid in ('da-stop-1', 'da-stop-2', 'da-hero', 'guest-q-1', 'setlog-open-2', 'calendar', 'cover', 'postcard-1'):
            gone = [before[sid]]
            after = issue(sc, pl.Book(load=loader(gone=gone), stored=pl.read_stored(text, ISSUE)))
            left = slots(after)
            self.assertEqual({k: v for k, v in before.items() if v != before[sid]}, left, sid)
            self.assertIn(sid, [e['slot'] for e in after.report['ink']['placement']['empty']])
            for p, h in zip(after.pages, html(after)):
                self.assertFalse([1 for x in BeautifulSoup(h, 'html.parser').select('.ph') if x.name != 'img' and not x.select_one('img[src]')], (sid, p.stem))
        lone = issue(sc, pl.Book(load=loader(gone=[before['da-stop-1']]), stored=pl.read_stored(text, ISSUE)))
        cell = BeautifulSoup(ip.fill_page(next(p for p in lone.pages if p.stem == 'da-stops'), T), 'html.parser').select('.pcol .ph')
        self.assertEqual([x['style'] for x in cell], ['flex: 0 0 92.6mm; margin-top: 165.4mm'])   # 둘째 칸은 제자리에 남는다

    def test_first_render_needs_every_candidate(self):
        with tempfile.TemporaryDirectory() as tmp:
            row = {'id': fx.ISSUE, 'couple_id': fx.COUPLE}
            (Path(tmp) / 'photos').mkdir()
            get = lambda _d: None  # noqa: E731
            with self.assertRaises(ip.InkError):
                ip.fetch_photo(fx.dest('x'), Path(tmp), row, get, {}, False)
            self.assertIsNone(ip.fetch_photo(fx.dest('x'), Path(tmp), row, get, {}, True))

    def test_layout_file(self):
        body = {'version': 1, 'issueId': ISSUE, 'photos': [{'id': 'a', 'path': 'c/a.jpg', 'width': 750, 'height': 1000, 'kind': 'view', 'people': 0, 'skip': None,
                                                             'subject': [75, 100, 750, 1000], 'faces': [[0, 0, 75, 100]], 'writing': [], 'values': {}, 'label': '손'},
                                                            {'id': 'b', 'path': None, 'width': 10, 'height': 10, 'kind': 'food', 'people': None, 'skip': 'screen', 'subject': None, 'faces': [], 'writing': []}]}
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            self.assertFalse(pl.open_book(ISSUE, home=home).consent)   # 파일이 없으면 동의 없는 길
            f = pl.layout_file(ISSUE, home)
            f.parent.mkdir(parents=True)
            f.write_text(json.dumps(body), encoding='utf-8')
            book = pl.open_book(ISSUE, home=home)
            self.assertTrue(book.consent)
            self.assertEqual((book.reads['a']['subject'], book.reads['a']['faces'], book.labels), ((0.1, 0.1, 1.0, 1.0), [(0.0, 0.0, 0.1, 0.1)], {'a': '손'}))
            self.assertEqual(book.way, 'read')
            f.write_text(json.dumps({'version': 1, 'issueId': ISSUE, 'consent': False}), encoding='utf-8')
            none = pl.open_book(ISSUE, home=home)
            self.assertEqual((none.consent, none.way, none.labels), (False, 'no_consent', {}))
            self.assertEqual(pl.open_book('gone', home=home).way, 'no_file')
            kept = home / 'placement.json'
            kept.write_text(pl.placement_text(ISSUE, []), encoding='utf-8')
            self.assertEqual(pl.open_book(ISSUE, stored=kept).way, 'stored')
            self.assertEqual(set(pl.WAYS), {'read', 'no_consent', 'no_file', 'stored'})
            f.write_text(json.dumps({**body, 'issueId': 'other'}), encoding='utf-8')
            for bad in (lambda: pl.open_book(ISSUE, home=home), lambda: pl.open_book(ISSUE, stored=home / 'none.json'), lambda: pl.read_stored('{"version":1}', ISSUE),
                        lambda: pl.layout_file('../x'), lambda: pl.read_stored(json.dumps({'version': 1, 'issueId': ISSUE, 'slots': [{'slot': 'nope', 'photo': 'a', 'x': 1, 'y': 1}]}), ISSUE)):
                self.assertRaises(pl.PlacementError, bad)

    def test_percent_has_one_decimal(self):
        p = shot(w=2400, h=1800, r_=read('object', 0, (0.21, 0.3, 0.43, 0.6)))
        f = one(p, 'da-stop-1', pl.COUPLE)
        self.assertEqual(f.x, round(f.x, 1))
        a = seat(p, f, pl.STOP_TALL, (0.21, 0, 0.43, 1))
        self.assertAlmostEqual((a[0] + a[2]) / 2, 0.5, 2)   # 주인공의 가운데가 틀의 자리에


def few(n: int) -> dict:
    """사진이 n장뿐인 달."""
    sc = dec.scenario()
    keep = {fx.dest(x) for x in ('dec-stop1', 'dec-river-0', 'dec-tm1', 'dec-set-a1', 'dec-stop2', 'dec-stop3', 'dec-river-1', 'dec-set-b1')[:n]}
    for a in corner(sc, 'date_archive')['articles']:
        for s in a['stops']:
            s['photos'] = [p for p in s['photos'] if p['path'] in keep]
    for a in corner(sc, 'this_month')['articles']:
        a['evidence'] = [e for e in a['evidence'] if e.get('photoPath') in keep] or [{'type': 'date', 'at': '2026-12-19'}]
    for col in corner(sc, 'offline_setlog')['columns']:
        for e in col['entries']:
            if e['photo']['path'] not in keep:
                e.pop('photo')
    corner(sc, 'appendix')['postcards'] = []
    sc['materials'] = {**sc['materials'], 'photos': max(n, 1)}
    sc['corners'] = [x for x in sc['corners'] if x['corner_type'] not in ('sweet_words', 'couple_interview', 'league_monthly', 'over_shoulder', 'sponsored')]   # 사진 자리가 없는 코너 - 재서 정하는 시간만 든다
    return sc


class FewPhotos(unittest.TestCase):
    """6 - 적은 달. 실제로 그려 감사까지."""

    def draw(self, n: int) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            row = lv.render_ink_volume(f'few{n}', few(n), Path(tmp), lambda s: None, fetch=lambda d: dec.photo_bytes()(d), issue=dec.ISSUE_ROW, couple=dec.COUPLE_ROW, names=dec.NAMES)
            facts = [x for x in row['facts'] if '틀의 견본 글자' not in x]   # 이 권은 샘플과 같은 12월호라 견본과 같은 글자가 맞는 글자다
            self.assertEqual((facts, json.loads((Path(tmp) / f'few{n}' / 'audit.json').read_text(encoding='utf-8'))['totals']), ([], {}))
            on = json.loads((Path(tmp) / f'few{n}' / 'placement.json').read_text(encoding='utf-8'))['slots']
            self.assertLessEqual(len({s['photo'] for s in on}), n)
            self.assertEqual(bool(on), bool(n))
            for f in sorted((Path(tmp) / f'few{n}' / 'pages').glob('*.html')):
                s = BeautifulSoup(f.read_text(encoding='utf-8'), 'html.parser')
                self.assertFalse([x for x in s.select('.ph') if x.name != 'img' and not x.select_one('img[src]')], f.name)
                self.assertFalse([x for x in s.select('img, image') if not (x.get('src') or x.get('href'))], f.name)
                shown = len([x for x in s.select('img[data-src]')])
                words = [x for x in s.select('[data-slot$="photoAiCaption"], [data-slot^="@tm.pairPhotoCaption"], [data-slot="@da.lastPhotoCaption"]') if x.get_text(strip=True)]
                self.assertLessEqual(len(words), shown, f.name)

    def test_0(self):
        self.draw(0)

    def test_1(self):
        self.draw(1)

    def test_3(self):
        self.draw(3)

    def test_8(self):
        self.draw(8)


class Samples(unittest.TestCase):
    """13 - 샘플의 자리에 샘플 사진을 그대로. 떨어지면 사진이 아니라 규칙이 틀린 것이다 - 규칙은 고치지 않고 PM에게 보고한다."""
    @classmethod
    def setUpClass(cls):
        where = os.environ.get('INK_SAMPLES')
        if not where or not Path(where).is_dir():
            raise unittest.SkipTest('견본 사진 폴더(INK_SAMPLES)가 없어 건너뛴다')
        cls.photos = {}
        for f in sorted(Path(where).glob('*.jpg')):
            w, h, view, sharp = pl.measure(f.read_bytes())
            cls.photos[f.stem] = shot(f.stem, w, h, read(), view, sharp=sharp)

    def test_in_place(self):
        bad = {}
        for s in json.loads(pl.SLOTS_FILE.read_text(encoding='utf-8'))['slots']:
            if s['id'] == 'contents':
                continue
            group = pl.COUPLE if s['id'].startswith(('da-', 'setlog-')) else pl.ONDOLOG
            for consent in (True, False):
                got = one(self.photos[Path(s['dec2026']['photo']).stem], s['id'], group, consent=consent)
                if isinstance(got, str):
                    bad[s['id']] = got
        self.assertEqual(bad, {})

    def test_bright_day_photos_fail_the_dark_page(self):
        for name in ('da-park', 'da-apt'):
            self.assertEqual(one(self.photos[name], 'tm-story-dark'), 'tone')
        self.assertIsInstance(one(self.photos['tm-exhibit'], 'tm-story-dark', consent=False), pl.Fit)


if __name__ == '__main__':
    unittest.main()
