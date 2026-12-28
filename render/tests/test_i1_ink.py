"""I1 가 시험 - ink v4.2.7 반입 · 렌더러 연결 (위임 m20-i1 가-1 ~ 가-4). 네트워크 0 · 브라우저 0(재서 정하기는 판단 함수만).

실행 (저장소 루트에서): render/.venv/Scripts/python.exe -B -m unittest render.tests.test_i1_ink
"""

import copy
import datetime as dt
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

from bs4 import BeautifulSoup  # noqa: E402

import compose as c  # noqa: E402
import fixtures as fx  # noqa: E402
import ink_calendar as cal  # noqa: E402
import ink_compose as ic  # noqa: E402
import ink_december as dec  # noqa: E402
import ink_page as ip  # noqa: E402
import ink_placement as placing  # noqa: E402
import ink_slots  # noqa: E402
import local_volumes as lv  # noqa: E402
import measured  # noqa: E402
import page_plan  # noqa: E402
import render_issue as r  # noqa: E402
import slot_fill  # noqa: E402

T = r.load_templates(ip.INK_PAGES_DIR)
ROOT = HERE.parent.parent


def ink(sc: dict, issue: dict | None = None, couple: dict | None = None, names: list | None = None, values: dict | None = None):
    with measured.active(values or {}):
        return c.compose_issue({**fx.ISSUE_ROW, 'ordinal': 3, **(issue or {})}, {**fx.COUPLE_ROW, 'magazine_theme': 'ink', **(couple or {})}, names or lv.NAMES,
                               sc['corners'], sc.get('materials', lv.MATERIALS))


def december(sc: dict | None = None, couple: dict | None = None, values: dict | None = None):
    return ink(sc or dec.scenario(), dec.ISSUE_ROW, {**dec.COUPLE_ROW, **(couple or {})}, dec.NAMES, values)


def payload(sc: dict, t: str) -> dict:
    return next(x for x in sc['corners'] if x['corner_type'] == t)['content']['payload']


def page(comp, stem: str, k: int = 0):
    return [p for p in comp.pages if p.stem == stem][k]


def filled(comp, stem: str, k: int = 0) -> BeautifulSoup:
    return BeautifulSoup(ip.fill_page(page(comp, stem, k), T), 'html.parser')


def stems(comp) -> list:
    return [p.stem for p in comp.pages]


def note(comp) -> dict:
    return page(comp, 'note').computed['note']


DEC40 = ['cover-photo', 'contents', 'note', 'da-opener', 'da-stops', 'da-night', 'da-close', 'sweet-words', 'tm-opener', 'tm-story', 'tm-story-dark', 'tm-story-pair', 'break-love',
         'setlog-opener', 'setlog-side-a', 'setlog-table', 'setlog-side-b', 'interview', 'interview', 'guest-open', 'guest-q', 'guest-q-b', 'break-days', 'dna-opener', 'dna-match',
         'dna-traits', 'dna-hearts', 'rough-guess', 'rough-guess-measured', 'league-cards', 'league-report', 'over-opener', 'over-stats', 'sponsored', 'sponsored-more',
         'appendix-calendar', 'appendix-postcards', 'next', 'colophon-errata', 'back']


class Import(unittest.TestCase):
    def test_96_files_and_no_sample_photo(self):
        files = [f for f in ip.INK_DIR.rglob('*') if f.is_file()]
        self.assertEqual(len(files), 96)   # 디자인 v4.2.7의 94개 + 이모지 글꼴과 그 라이선스(R224-2)
        self.assertEqual([f.name for f in (ip.INK_DIR / 'images' / 'sample').iterdir()], ['README.txt'])
        self.assertEqual([f.name for f in files if f.suffix == '.pdf'], ['KoPub_LICENSE.pdf'])
        self.assertFalse((ip.INK_DIR / 'compare.json').exists())

    def test_audit_numbers_are_the_designers(self):
        src = (ip.INK_DIR / 'tools' / 'check.py').read_text(encoding='utf-8')
        self.assertIn('SAFE = {"L": (10, 10), "R": (10, 10)}', src)
        self.assertIn('TOP, BOT, FLOOR = 10.5, 10.5, 10', src)
        self.assertEqual(ip.AUDIT_ARGS, (10, 10, 10.5, 10.5, 10))
        for name in ('AUDIT', 'FITBOX', 'INK_SOLO'):
            self.assertIn('=>', ip.tool_js(name))
        self.assertIn("k: 'tight'", ip.tool_js('AUDIT'))   # v4.2.7 - 목록과 아래 글자 사이 2mm. 렌더의 감사도 같은 JS를 쓴다


class Gate(unittest.TestCase):
    def test_ink_is_never_the_default_and_never_uploaded(self):
        self.assertIn('ink', c.SELECTABLE_THEMES)
        self.assertNotIn('ink', c.THEMES)

        class Api:
            def select(self, table, query):
                return {'issues': [{**fx.ISSUE_ROW, 'published_at': None}], 'couples': [{**fx.COUPLE_ROW, 'magazine_theme': 'ink'}], 'corners': fx.photo_scenario()['corners'],
                        'app_config': [{'value': {'digital': {'dpi': 150}}}]}.get(table, [])
        old = r.couple_names, r.collect_materials
        r.couple_names, r.collect_materials = (lambda *a: lv.NAMES), (lambda *a: lv.MATERIALS)
        try:
            with tempfile.TemporaryDirectory() as tmp, self.assertRaisesRegex(r.StopError, 'local-only'):
                r.compose_and_draw(Api(), fx.ISSUE, Path(tmp), allow_published=False)
        finally:
            r.couple_names, r.collect_materials = old

    def test_work_folder_gets_only_four_things(self):
        with tempfile.TemporaryDirectory() as tmp:
            r.prepare_work(Path(tmp) / 'w', 'ink')
            self.assertEqual(sorted(x.name for x in (Path(tmp) / 'w').iterdir()), ['assets', 'fonts', 'fonts-ink.css', 'ink.css', 'pages', 'photos'])

    def test_product_code_never_reaches_the_december_values(self):
        for f in HERE.parent.glob('*.py'):
            self.assertNotIn('ink_december', f.read_text(encoding='utf-8'), f.name)


class Filler(unittest.TestCase):
    def test_every_page_of_every_volume_fills_without_sample_text(self):
        for name, build in lv.VOLUMES:
            sc = build()
            comp, own = ink(sc), str(sc)   # 시험 자료에 원래 있는 낱말은 견본이 샌 것이 아니다
            for p in comp.pages:
                html = ip.fill_page(p, T)
                self.assertNotIn('images/sample', html, f'{name} {p.stem}')
                text = BeautifulSoup(html, 'html.parser').body.get_text(' ')
                for word in ('DEC.', 'DECEMBER', '12월호', '서영', '세준', '한강', '놀이공원', '과천', '지현', '하린'):
                    if word not in own:
                        self.assertNotIn(word, text, f'{name} {p.stem}')

    def test_side_only_and_native_untouched(self):
        comp = ink(fx.photo_scenario())
        for p in comp.pages:
            html, src = ip.fill_page(p, T), T[p.stem]
            native = re.search(r'data-native="[^"]*"', src)
            if native:
                self.assertIn(native.group(0), html)
            self.assertIn(f'data-side="{p.side}"', html)

    def test_optional_src_removes_the_group_only_without_photo(self):   # ⑪
        html = '<div><div class="g" data-optional="src"><img data-src="@p" src="s"><b data-slot="@t">x</b></div></div>'
        self.assertNotIn('class="g"', slot_fill.fill(html, None, {'p': '', 't': '설명'}))
        out = slot_fill.fill(html, None, {'p': 'a.jpg', 't': '설명'})
        self.assertIn('설명', out)
        self.assertIn('a.jpg', out)
        self.assertIn('class="g"', slot_fill.fill('<div><div class="g" data-optional="src"><img data-src="@p"><img data-src="@q"><b data-slot="@t">x</b></div></div>', None, {'p': '', 'q': 'b.jpg', 't': 'y'}))

    def test_optional_src_does_not_exist_in_other_templates(self):
        for folder in ('pages', 'garden/pages'):
            for f in (HERE.parent / 'issue' / folder).glob('*.html'):
                self.assertNotIn('data-optional="src"', f.read_text(encoding='utf-8'))

    def test_unknown_place_raises(self):
        with self.assertRaises(ink_slots.InkSlotError):
            ink_slots.fill_ink('<p data-sid="p01.001" data-slot="@x">a</p>', None, {'sid': {'p99.999': 'b'}})


class Plan(unittest.TestCase):
    def test_caps_are_per_theme(self):   # ④
        self.assertEqual([page_plan.cap_for(t) for t in ('ink', 'garden', 'basic', None)], [40, 36, 36, 36])
        self.assertEqual(page_plan.BODY_PAGE_CAP, 36)

    PARTS = {'break_love': 1, 'break_days': 1, 'colophon': 1, 'next_month': 1, 'postcards': 1, 'each_day': 4, 'between_us': 2, 'date_archive': 4}

    def test_reduce_order(self):
        for fixed, gone in ((25, []), (26, ['break_love']), (27, ['break_love', 'break_days']), (30, ['break_love', 'break_days', 'colophon', 'next_month', 'postcards']),
                            (32, ['break_love', 'break_days', 'colophon', 'next_month', 'postcards', 'each_day', 'each_day']),
                            (35, ['break_love', 'break_days', 'colophon', 'next_month', 'postcards', 'each_day', 'each_day', 'between_us', 'date_archive', 'date_archive'])):
            plan = page_plan.plan_ink(fixed, self.PARTS)
            self.assertEqual(list(plan.reductions), gone, fixed)
            self.assertEqual((plan.total, plan.over), (40, 0))
        self.assertEqual(page_plan.plan_ink(36, self.PARTS).over, 1)

    def test_multiple_of_four_and_real_errata_stay(self):
        plan = page_plan.plan_ink(10, {**self.PARTS, 'each_day': 0, 'between_us': 0, 'date_archive': 0}, keep_colophon=True)
        self.assertEqual((plan.total, plan.parts['colophon']), (12, 1))
        few = page_plan.plan_ink(13, {'break_love': 1, 'colophon': 1})
        self.assertEqual((few.total, few.short), (15, 1))   # 뺄 것이 모자라면 그대로 두고 적는다(빈 쪽을 만들지 않는다)

    def test_december_order_sides_and_toc(self):   # ③
        comp = december()
        self.assertEqual(stems(comp), DEC40)
        self.assertEqual([p.side for p in comp.pages], ['R', 'L'] * 20)
        toc = {t['title']: int(t['page']) for t in comp.report['toc']}
        self.assertEqual(toc, {'발행 노트': 3, '함께한 하루': 4, '다정한 말들': 8, '이달의 우리': 9, '각자의 하루': 14, '우리 사이': 18, '특별 게스트': 20, '두 사람의 결': 24, '어림짐작': 28,
                               '연애리그': 30, '어깨너머': 32, '협찬': 34, '부록': 36, '다음 달': 38, '정오': 39})

    def test_toc_follows_dropped_pages(self):
        sc = dec.scenario()
        sc['corners'] = [x for x in sc['corners'] if x['corner_type'] not in ('sponsored', 'over_shoulder')]
        comp = december(sc)
        self.assertEqual(len(comp.pages), 36)
        for t in comp.report['toc']:
            self.assertEqual(page(comp, comp.pages[int(t['page']) - 1].stem).computed['page'], t['page'])


class Days(unittest.TestCase):
    def test_variants_by_digits(self):   # ⑱
        last = dt.date(2026, 9, 30)
        for n, want in ((9, 'd3'), (87, 'd3'), (365, 'd3'), (1000, 'd4'), (2345, 'd4')):
            comp = ink(fx.m20b_scenario(), couple={'relationship_start_date': str(last - dt.timedelta(days=n - 1))})
            got = [p for p in comp.pages if p.stem == 'break-days']
            if got:   # 쪽 수를 맞추느라 빠질 수 있다 - 빠진 것은 줄인 차례에 남는다
                self.assertEqual(got[0].computed['_variants'], (want,))
            else:
                self.assertIn('break_days', comp.report['pagePlan']['reductions'])

    def test_five_digits_drop_without_note(self):
        comp = december(couple={'relationship_start_date': '1990-01-01'})
        self.assertNotIn('break-days', stems(comp))
        self.assertNotIn('break_days', comp.report['pagePlan']['reductions'])
        self.assertFalse([x for x in [*note(comp)['notUsed'], *note(comp)['emptyCorners']] if '날수' in x or '쉼' in x or '함께한 날' in x])

    def test_december_number_is_the_milestone(self):
        self.assertEqual(page(december(), 'break-days').computed['breakDays'], {'number': '500'})


class Dates(unittest.TestCase):
    def test_one_featured_date_and_note_line(self):   # ⑯
        comp = december()
        self.assertEqual(comp.report['ink']['datesPrinted'], 1)
        self.assertTrue(note(comp)['notUsed'][0].startswith('데이트 아카이브 — 싣지 않은 데이트 4 · '))
        self.assertEqual(note(comp)['materials'][0], {'label': '데이트', 'collected': '5', 'unit': '번', 'used': '1'})

    def test_thin_issue_takes_the_second_date(self):
        comp = ink(fx.photo_scenario())
        self.assertLess(comp.report['pagePlan']['total'], 28)
        self.assertEqual(stems(comp).count('da-opener'), 2)
        self.assertIn('2편', [t for t in comp.report['toc'] if t['title'] == '함께한 하루'][0]['desc'])
        self.assertEqual(note(comp)['materials'][0]['used'], '2')

    def one_date(self, times: list):
        stops = [fx.stop(i, t, f'곳{i}', [fx.photo(f's{i}')], [], '걸었습니다') for i, t in enumerate(times, 1)]
        return [p for p in ink({'corners': [fx.corner_row('date_archive', fx.date_archive([fx.article('2026-09-12', '하루', '서울', stops, featured=True)]))]}).pages if p.stem.startswith('da-')]

    def test_no_evening_no_night_page_and_stops_grow(self):
        self.assertNotIn('da-night', [p.stem for p in self.one_date(['10:00', '11:00', '12:00', '13:00'])])
        long = [p.stem for p in self.one_date([f'{h}:00' for h in range(9, 22)])]
        self.assertEqual(long, ['da-opener'] + ['da-stops'] * 5 + ['da-night', 'da-close'])

    def test_every_stop_is_printed_once_in_order(self):
        for n in range(1, 14):
            seqs = []
            for p in self.one_date([f'{8 + k}:30' for k in range(n)]):
                da = p.computed['da']
                seqs += [s['seq'] for key in ('openerStops', 'pageStops', 'nightStops', 'closeStops', 'lastStops') for s in da.get(key, [])]
            self.assertEqual(seqs, [f'{k:02d}' for k in range(1, n + 1)], n)

    def test_clock_words(self):   # ⑧
        self.assertEqual([ic.clock_word(x) for x in ('11:20', '14:10', '19:50', '21:30', '')], ['11:20 낮', '2:10 낮', '7:50 저녁', '9:30 밤', ''])


class Words(unittest.TestCase):
    def sweet(self, n: int, values: dict | None = None):
        subs = [fx.sub(dec.A, f'말 {k}', f'2026-09-{1 + k % 28:02d}T{k // 28:02d}:00:00+09:00') for k in range(n)]
        return ink({'corners': [fx.corner_row('sweet_words', fx.sweet_words([], subs))]}, values=values)

    def test_even_one_word_is_printed(self):   # ⑤
        for n, var in ((1, 'few'), (2, 'few'), (3, 'many'), (13, 'many')):
            comp = self.sweet(n)
            p = page(comp, 'sweet-words')
            self.assertEqual((p.computed['_variants'], len(p.computed['sw']['items'])), ((var,), n))

    def test_height_drops_whole_items_and_one_merged_line(self):   # ⑫
        comp = self.sweet(16, {'ink:sweet': 2})
        self.assertEqual(len(page(comp, 'sweet-words').computed['sw']['items']), 11)
        self.assertIn('다정한 말들 — 지면 상한을 넘은 말 3개 · 지면 높이를 넘은 말 2개', note(comp)['notUsed'])
        self.assertIn('다정한 말들 — 지면 높이를 넘은 말 2개', note(self.sweet(9, {'ink:sweet': 2}))['notUsed'])
        self.assertEqual([v['used'] for v in note(comp)['volumes'] if v['label'] == '대화'], ['11'])

    def test_limit_is_read_from_the_template(self):
        self.assertIn('data-fit-bottom', T['sweet-words'])
        self.assertNotIn('168', (HERE.parent / 'ink_page.py').read_text(encoding='utf-8'))

    def test_columns_split_at_nearest_paragraph(self):   # ⑭
        a, b = ic.split_paragraphs('가' * 10 + '\n' + '나' * 10 + '\n' + '다' * 40)
        self.assertEqual((len(a), len(b)), (2, 1))
        self.assertEqual(ic.split_paragraphs('한 문단'), ([{'text': '한 문단'}], []))

    def test_month_places(self):   # ⑰
        for n, want in ((1, ['tm-story']), (2, ['tm-story', 'tm-story-dark']), (3, ['tm-story', 'tm-story-dark', 'tm-story-pair']), (4, ['tm-story', 'tm-story-dark', 'tm-story-pair'])):
            sc = dec.scenario()
            payload(sc, 'this_month')['articles'] = payload(sc, 'this_month')['articles'][:n]
            comp = december(sc)
            self.assertEqual([s for s in stems(comp) if s.startswith('tm-story')], want)
            if n > 2:
                self.assertEqual(len(page(comp, 'tm-story-pair').computed['tm']['pairArticles']), n - 2)


class EachDay(unittest.TestCase):
    def setlog(self, a: int, b: int, gender: dict | None = None):
        sc = dec.scenario()
        p = payload(sc, 'offline_setlog')
        for col, n, tag in ((p['columns'][0], a, 'a'), (p['columns'][1], b, 'b')):
            col['entries'] = [{'time': f'{8 + 2 * k:02d}:{10 if tag == "a" else 20}', 'text': f'{tag}{k} 기록', 'photo': dec.photo(f'x{tag}{k}', '12-17T08:00')} for k in range(n)]
        p['overlap'], p['overlapLine'] = None, None
        payload(sc, 'appendix')['colophon']['people'] = [{'name': n, **({'gender': gender[n]} if n in (gender or {}) else {})} for n in dec.NAMES]
        return december(sc)

    def test_more_records_on_side_a(self):   # ⑲
        for (a, b), first, rows in (((6, 3), dec.A, 9), ((3, 6), dec.B, 9), ((6, 6), dec.B, 9), ((1, 0), dec.A, 1)):
            comp = self.setlog(a, b)
            soup = filled(comp, 'setlog-side-a')
            self.assertEqual(soup.select_one('[data-slot="payload.columns[i].name"]').get_text(), first, (a, b))
            self.assertEqual('setlog-side-b' in stems(comp), b > 0 and a > 0)
            table = filled(comp, 'setlog-table')
            self.assertEqual(len(table.select('[data-repeat="@setlog.timeline"] > *')), rows)
            heads = [x.get_text() for x in table.select('[data-slot^="payload.columns"]')]
            self.assertEqual(heads[0], dec.A)   # 열 차례는 바꾸지 않는다

    def test_overlap_is_two_rows_and_one_mark(self):
        rows = page(december(), 'setlog-table').computed['setlog']['timeline']
        self.assertEqual([(x['a'] or x['b'])['time'] for x in rows], ['08:10', '09:20', '12:40', '13:05', '15:30', '20:10', '22:10'])
        self.assertTrue(all(bool(x['a']) != bool(x['b']) for x in rows))
        self.assertEqual([k for k, x in enumerate(rows) if x['overlapMark']], [2])

    def test_numbers_match_between_pages(self):
        comp = self.setlog(6, 6)
        printed = {(e['time'], e['seq']) for s in ('setlog-side-a', 'setlog-side-b') for e in page(comp, s).computed['setlog']['col']['entries']}
        table = {(x[k]['time'], x[k]['seq']) for x in page(comp, 'setlog-table').computed['setlog']['timeline'] for k in 'ab' if x[k]}
        self.assertEqual(printed, table)
        self.assertIn('각자의 하루 — 기록 12건 중 9건 실음', note(comp)['notUsed'])

    def test_day_label_by_gender_or_blank(self):
        for g, want in (({dec.A: 'male', dec.B: 'female'}, ['HIS DAY', 'HER DAY']), ({dec.A: 'female', dec.B: 'male'}, ['HER DAY', 'HIS DAY']),
                        ({dec.A: 'male', dec.B: 'male'}, ['HIS DAY', 'HIS DAY']), ({dec.A: 'other', dec.B: 'other'}, ['', '']), ({}, ['', ''])):
            comp = self.setlog(4, 3, g)
            self.assertEqual([page(comp, s).computed['setlog']['col']['dayEn'] for s in ('setlog-side-a', 'setlog-side-b')], want)
            has = 'dayEn' in str(filled(comp, 'setlog-side-a').select('[data-slot="@setlog.col.dayEn"]'))
            self.assertEqual(has, bool(want[0]))

    def test_reduced_to_two_keeps_both_people(self):
        sc = dec.scenario()
        k = ic.InkIssue(c._Builder({**fx.ISSUE_ROW, **dec.ISSUE_ROW}, {**fx.COUPLE_ROW, **dec.COUPLE_ROW, 'magazine_theme': 'ink'}, dec.NAMES, sc['corners'], sc['materials']), c.PageSpec)
        k.pool = []
        self.assertEqual([p.stem for p in k.setlog_pages(2)], ['setlog-side-a', 'setlog-side-b'])


class Guests(unittest.TestCase):
    def tag(self, n: int, cell: int = 3) -> list:
        return ic.line_tags([{'position': cell, 'nickname': f'아주긴이름손님{k}', 'relation': f'고등학교 동아리 친구{k}'} for k in range(n)])

    def test_line_tags(self):   # ⑬ ⑳
        four = self.tag(4)
        self.assertEqual(len(four), 1)
        self.assertEqual((four[0]['nickname'].count(' · '), four[0]['relation'].count(' · ')), (3, 3))
        for n in (5, 10):
            tag = self.tag(n)[0]
            self.assertTrue(tag['nickname'].endswith(f'외 {n - 4}명'))
            self.assertEqual(tag['relation'], '')
        mixed = ic.line_tags([{'position': 6, 'nickname': '가', 'relation': 'x'}, {'position': 0, 'nickname': '나', 'relation': 'y'}, {'position': 6, 'nickname': '다', 'relation': 'z'}, {'position': None, 'nickname': '라'}])
        self.assertEqual([(t['positionPct'], t['nickname']) for t in mixed], [(0.0, '나'), (100.0, '가 · 다')])

    def guests(self, n: int, cheers: int = 9):
        sc = dec.scenario()
        p = payload(sc, 'special_guest')
        base = p['responses'][0]
        p['responses'] = [{**copy.deepcopy(base), 'nickname': f'손님{k}'} for k in range(n)]
        p['cheers'] = [{'message': f'응원 {k}', 'author': f"{base['relation']} 손님{k}"} for k in range(min(n, cheers))]
        return december(sc)

    def test_words_follow_the_number_of_people(self):
        for n in (1, 2, 3):
            line = page(self.guests(n), 'guest-open').computed['guest']['howLine2']
            self.assertEqual('지인이 답변을' in line, n <= 2)
        self.assertIn('모두 원문 그대로 실었습니다', page(self.guests(4), 'guest-q-b').computed['guest']['responderLine'])

    def test_dropped_text_changes_the_sentence(self):
        comp = self.guests(6)   # 글은 문장마다 넷 · 응원은 면마다 둘 - 여섯 + 둘이 빠진다
        self.assertIn('실은 글은 모두 원문 그대로입니다.', page(comp, 'guest-q-b').computed['guest']['responderLine'])
        self.assertIn('특별 게스트 — 글 24개 중 16개 실음', note(comp)['notUsed'])
        self.assertEqual([x['nickname'] for x in page(comp, 'guest-open').computed['guest']['qResponses']], [f'손님{k}' for k in range(4)])   # 늦게 답한 글부터

    def test_without_statement_the_corner_leaves_with_a_line(self):   # 가-3
        comp = ink(dict(lv.VOLUMES)['vol10a-m20c-guest']())
        self.assertNotIn('guest-open', stems(comp))
        self.assertEqual([m['corner'] for m in comp.report['ink']['missing']], ['special_guest'])
        self.assertTrue([x for x in note(comp)['emptyCorners'] if x.startswith('특별 게스트')])


class Computed(unittest.TestCase):
    def test_issue_ordinal(self):   # ⑦
        row = lambda m, pub=True, kind='monthly': {'issue_type': kind, 'period_start': f'2026-{m:02d}-01', 'period_end': f'2026-{m:02d}-28', 'published_at': 'x' if pub else None}  # noqa: E731
        self.assertEqual(ic.issue_ordinal(row(9, False), []), 1)
        self.assertEqual(ic.issue_ordinal(row(9, False), [row(7), row(8)]), 3)
        self.assertEqual(ic.issue_ordinal(row(9, False), [row(7), row(8), row(8)]), 3)       # 다시 만든 호는 한 번만
        self.assertEqual(ic.issue_ordinal(row(9, False), [row(7), row(8), row(9)]), 3)       # 이 호를 다시 만든다
        self.assertEqual(ic.issue_ordinal(row(7), [row(7), row(8), row(9)]), 1)              # 발행한 옛 호를 다시 그려도 제 번호
        self.assertEqual(ic.issue_ordinal(row(9, False), [row(8, False)]), 1)

    def test_barcode_and_english(self):   # ⑮
        v = page(december(), 'back').computed['issue']
        self.assertEqual(''.join(x['d'] for x in v['barcodeDigits']), '202612001')
        self.assertEqual((v['monthEn'], v['seasonEn'], v['ordinalEn'], v['footerBand']), ('DEC. 2026', 'WINTER', '1ST', 'ONDOLOG — DEC. 2026'))
        self.assertEqual([ic.ordinal_en(n) for n in (2, 3, 4, 11, 12, 21)], ['2ND', '3RD', '4TH', '11TH', '12TH', '21ST'])

    def test_first_issue_facts_only(self):   # ⑨
        comp = december()
        self.assertEqual(page(comp, 'dna-match').computed['dna']['previousLine'], '지난 호와의 차이 — 첫 호라 견줄 지난 호가 없습니다')
        self.assertTrue(page(comp, 'colophon-errata').computed['errata']['firstIssueLine'])
        later = ink(dict(lv.VOLUMES)['vol7-m20a1']())
        self.assertNotIn('첫 호', page(later, 'dna-match').computed['dna']['previousLine'])
        self.assertEqual(page(later, 'colophon-errata').computed['errata']['firstIssueLine'], '')
        for x in (comp, later):
            for p in x.pages:
                self.assertEqual(r.output_promise_violations(p.stem, ip.fill_page(p, T)), [], p.stem)

    def test_no_claim_without_a_calculation_behind_it(self):
        self.assertNotIn('새벽', page(december(), 'dna-match').computed['dna']['basisLine'])

    def test_same_photo_same_caption(self):
        comp = december()
        self.assertIn('12.09', page(comp, 'tm-story').corner['payload']['articles'][0]['photoAiCaption'])
        k = page(comp, 'da-close')
        self.assertTrue(k.computed['da']['closePhotos'][0])
        b = c._Builder({**fx.ISSUE_ROW, **dec.ISSUE_ROW}, {**fx.COUPLE_ROW, **dec.COUPLE_ROW, 'magazine_theme': 'ink'}, dec.NAMES, dec.scenario()['corners'], dec.MATERIALS)
        i = ic.InkIssue(b, c.PageSpec)
        self.assertEqual(i.caption(fx.dest('dec-stop4')), '그림 공방\n12.06 4:30 낮')

    def test_note_never_counts_more_than_collected(self):
        for name, build in lv.VOLUMES:
            for row in [*note(ink(build()))['materials'], *note(ink(build()))['volumes']]:
                self.assertLessEqual(int(row['used']), int(row['collected']), (name, row))

    def test_note_list_is_ten_lines_at_most(self):
        for name, build in lv.VOLUMES:
            n = note(ink(build()))
            self.assertLessEqual(len(n['notUsed']) + len(n['emptyCorners']), 10, name)

    def test_sponsor_pages(self):   # ⑤
        for n, want in ((0, 0), (1, 1), (4, 1), (5, 1), (6, 2), (10, 2)):
            sc = dec.scenario()
            payload(sc, 'sponsored')['sponsors'] = payload(sc, 'sponsored')['sponsors'][:n]
            self.assertEqual(sum(s.startswith('sponsored') for s in stems(december(sc))), want, n)

    def test_emotional_stability_axis_is_the_reverse_of_n(self):
        soup = filled(december(), 'dna-traits')
        self.assertEqual([soup.select_one(f'[data-sid="p26.0{n}"]').get_text() for n in (59, 61, 63)], ['63', '55', '8'])


class League(unittest.TestCase):
    def test_every_card_has_its_hexagon_and_charts_share_ticks(self):
        svg = page(december(), 'league-cards').computed['charts']
        self.assertEqual(set(svg), {'p30.001', 'p30.002', 'p30.003', 'p30.004'})
        self.assertTrue(all(svg.values()))
        ticks = [re.findall(r'>(\d+)</text>', svg[k])[:3] for k in ('p30.003', 'p30.004')]
        self.assertEqual(ticks[0], ticks[1])
        self.assertEqual(sorted(ticks[0]), ['65', '75', '85'])
        for name, build in lv.VOLUMES:
            for p in ink(build()).pages:
                if p.stem == 'league-cards':
                    self.assertTrue(p.computed['charts']['p30.001'] and p.computed['charts']['p30.002'], name)


class Settle(unittest.TestCase):
    """재서 정하기의 판단(⑤ ⑥ ⑫) - 잰 결과는 손으로 준다."""
    def step(self, stem: str, var: tuple, bad: bool = True, dropped: int = 0, corner: dict | None = None, now: dict | None = None, **computed):
        return ip.next_step(c.PageSpec(stem, corner, {'_variants': var, **computed}, {}, None, {}), dropped, bad, now or {})

    def test_steps(self):
        self.assertEqual(self.step('interview', ('r4', 'normal'), False, _round=2), {})
        self.assertEqual(self.step('interview', ('r4', 'normal'), _round=2), {'ink:ivLong:2': 1})
        self.assertEqual(self.step('interview', ('r4', 'long'), _round=2), {})
        self.assertEqual(self.step('sweet-words', ('many',), False, 2, now={'ink:sweet': 1}), {'ink:sweet': 3})
        self.assertEqual(self.step('da-stops', ('photos',), da={'pageStops': [1, 2]}, _group='ink:stops:1'), {'ink:stops:1': 1})
        self.assertEqual(self.step('da-stops', ('photos',), da={'pageStops': [1]}, _group='ink:stops:1'), {})
        self.assertEqual(self.step('guest-q', ('scatter',), _question=1, guest={'qResponses': [1, 2]}), {'ink:guestGrid:1': 1})
        self.assertEqual(self.step('guest-q', ('grid',), _question=1, guest={'qResponses': [1, 2, 3]}), {'ink:guestTexts:1': 2})
        self.assertEqual(self.step('guest-q', ('grid',), _question=1, guest={'qResponses': [1]}), {})
        corner = {'payload': {'statChanges': [1, 2]}}
        self.assertEqual(self.step('league-report', ('regular',), corner=corner), {'ink:leagueCompact': 1})
        self.assertEqual(self.step('league-report', ('compact',), corner=corner), {'ink:leagueChanges': 1})

    def test_long_interview_goes_to_the_next_page_whole(self):
        comp = december(values={'ink:ivLong:1': 1})
        iv = [p for p in comp.pages if p.stem == 'interview']
        self.assertEqual([len(p.corner['questions']) for p in iv], [2, 2])
        self.assertIn('우리 사이 — 4회차 중 1회차 실음', note(comp)['notUsed'])


class CanvasDiffs(unittest.TestCase):
    """m20-i1 가 뒤이은 고침 - 12월 권을 캔버스와 견줘 찾은 렌더러 잘못(1-3) · 확인 다섯(2)."""

    def test_contents_counts_corners_only(self):
        comp = december()
        self.assertEqual(filled(comp, 'contents').select_one('[data-sid="p02.010"]').get_text(), '12')
        self.assertEqual(len(comp.report['toc']), 15)   # 발행 노트 · 다음 달 · 정오는 줄은 있고 수에는 없다

    def test_cover_headline_is_one_line(self):
        self.assertNotIn('\n', page(december(), 'cover-photo').computed['cover']['headline'])

    def test_rounds_not_opened_are_marked(self):
        comp = december()
        iv = filled(comp, 'interview', 1)
        self.assertEqual([x.get_text() for x in iv.select('[data-slot=".pendingMark"]')], ['', '', '●', '●'])
        self.assertEqual([x.get_text() for x in iv.select('[data-slot=".currentMark"]')], ['', '●', '', ''])
        self.assertEqual(page(comp, 'interview', 1).computed['iv']['introLine'], '4회차 중 2회차를 실었습니다.')
        self.assertIn('우리 사이 — 4회차 중 2회차 실음', note(comp)['notUsed'])

    def test_unknown_weeks_are_not_guessed(self):
        sc = dec.scenario()
        payload(sc, 'appendix')['noteMaterials']['interview']['monthRounds'] = 3   # 이달은 네 주 - 어느 주가 빠졌는지 모른다
        comp = december(sc)
        self.assertEqual(len(filled(comp, 'interview').select('[data-slot=".pendingMark"]')), 2)
        self.assertEqual(page(comp, 'interview', 1).computed['iv']['introLine'], '3회차 중 2회차를 실었습니다.')

    def test_middle_round_missing_keeps_its_number(self):
        sc = dec.scenario()
        payload(sc, 'couple_interview')['rounds'][1]['periodStart'] = '2026-12-15'
        comp = december(sc)
        self.assertEqual([p.computed['_round'] for p in comp.pages if p.stem == 'interview'], [1, 3])
        self.assertEqual([x.get_text() for x in filled(comp, 'interview').select('[data-slot=".pendingMark"]')], ['', '●', '', '●'])

    def test_question_count_wording(self):
        self.assertTrue(page(december(), 'guest-q').computed['guest']['qIntroLine'].startswith('질문은 세 개. '))

    def test_ai_mark_follows_who_wrote_each_question(self):   # R212-6 - 자리가 아니라 저장된 `source`로 가른다
        def marks(sources):
            sc = dec.scenario()
            for q, who in zip(payload(sc, 'date_archive')['articles'][0]['closingQuestions'], sources):
                q.update({'source': who} if who else {})
            rows = filled(december(sc), 'da-close').select('[data-repeat="payload.articles[i].closingQuestions"] > *')
            self.assertEqual(len(rows), 3)
            self.assertTrue(all(e.get_text(strip=True) for r in rows for e in r.select('[data-slot=".aiMark"]')))   # 빈 표시 상자를 남기지 않는다
            return [[e.get_text(strip=True) for e in r.select('.ai')] for r in rows]
        self.assertEqual(marks((None, None, None)), [[], [], ['AI']])   # 옛 호
        self.assertEqual(marks(('fixed', 'fixed', 'ai')), [[], [], ['AI']])
        self.assertEqual(marks(('fixed', 'fixed', 'fallback')), [[], [], []])
        self.assertEqual(marks(('ai', 'ai', 'ai')), [['AI']] * 3)
        self.assertEqual(marks(('fixed', 'fixed', 'fixed')), [[], [], []])
        self.assertEqual(marks(('ai', 'fixed', 'fixed')), [['AI'], [], []])

    def test_samples_keep_slots_and_styles_of_later_items(self):
        comp = december()
        marks = [e for e in filled(comp, 'setlog-table').select('[data-slot=".overlapMark"]') if e.get_text()]
        self.assertEqual(len(marks), 1)
        self.assertIn('font-size: 6.5pt', marks[0]['style'])
        rows = filled(comp, 'note').select('[data-repeat="@note.materials"] > *')
        self.assertIn('달력', rows[-1].get_text())
        self.assertNotIn('border-bottom', rows[-1]['style'])
        self.assertTrue(all('border-bottom' in r['style'] for r in rows[:-1]))

    def test_every_repeat_difference_is_known(self):   # 첫 견본에 없는 칸 · 표식 · 글자 꼴 - 틀이 바뀌어 새것이 생기면 여기서 멈춘다
        found = set()
        for f in sorted(ip.INK_PAGES_DIR.glob('*.html')):
            for box in BeautifulSoup(f.read_text(encoding='utf-8'), 'html.parser').select('[data-repeat]'):
                kids = box.find_all(True, recursive=False)
                if len(kids) < 2:
                    continue
                first = ink_slots._slots(kids[0])
                for k in kids[1:]:
                    if len(k.select('[data-const]')) != len(kids[0].select('[data-const]')):
                        found.add((f.stem, 'const'))
                    for name, el in ink_slots._slots(k).items():
                        if name not in first:
                            found.add((f.stem, name))
                        elif el.get_text(strip=True) and el.get('style') != first[name].get('style'):
                            found.add((f.stem, f'style {name}'))
        self.assertEqual(found, {*(('note', x) for x in ('.used2Sep', '.used2Pre', '.used2', '.unit2'))})

    def test_other_persons_memo_is_counted_in_the_note(self):
        sc = dec.scenario()
        stop = payload(sc, 'date_archive')['articles'][0]['stops'][0]
        first = stop['userNotes'][0]
        stop['userNotes'] = [first, {**first, 'text': '둘째 메모', 'authorName': dec.A}]
        sc['materials'] = {**sc['materials'], 'memos': 0}   # 모은 수를 모르는 호에서도 말없이 빠지지 않는다
        line = [x for x in note(december(sc))['notUsed'] if x.startswith('데이트 아카이브')]
        self.assertEqual(len(line), 1)
        self.assertIn('메모 1개', line[0])

    def test_quote_keeps_the_original_and_adds_marks(self):
        sc = dec.scenario()
        arts = payload(sc, 'this_month')['articles']
        arts[0]['quote'] = {'messageId': 'm-1', 'text': '강에서 마시자.', 'attribution': '12.07 — 세준'}
        arts[1].pop('quote')
        comp = december(sc)
        self.assertEqual(filled(comp, 'tm-story').select_one('[data-slot="payload.articles[i].quote.text"]').get_text(), '“강에서 마시자.”')
        self.assertIn('강에서 마시자.', comp.originals)
        self.assertIsNone(filled(comp, 'tm-story-dark').select_one('[data-slot="payload.articles[i].quote.text"]'))   # 맞는 말이 없으면 인용 상자째 빠진다

    def test_chat_page_follows_the_stored_flag(self):   # 참이면 늘 chat · 거짓일 때만 chat-pending
        for applied, variant in ((True, 'chat'), (False, 'chat-pending')):
            sc = dec.scenario()
            p = payload(sc, 'love_dna')
            p['score']['chatApplied'] = applied
            if applied:
                p['chat'] = {}
            self.assertEqual(page(december(sc), 'dna-match').computed['_variants'], (variant,))


class PadAndCounts(unittest.TestCase):
    """m20-i1 라 - 한 쪽 모자란 호 · 메모 하나 · 첫 질문 줄 · 노트의 사진 수 · 표지의 점 · 엽서 여는 글."""

    @staticmethod
    def stops(n: int) -> list:
        return [fx.stop(i, f'{8 + i // 2:02d}:{30 * (i % 2):02d}', f'곳{i}', [dec.photo(f'pad{i}', '12-06T10:00')], [], '걸었습니다') for i in range(1, n + 1)]

    def thin(self, month: bool = True):
        """상한 때문에 각자의 하루를 줄였더니 한 사람뿐이라 계획보다 한 쪽 더 얇아진 호(39쪽)."""
        sc = dec.scenario()
        p = payload(sc, 'offline_setlog')
        p['columns'][1]['entries'], p['overlap'] = [], None
        payload(sc, 'date_archive')['articles'][0]['stops'] = self.stops(19 if month else 27)
        if not month:
            sc['corners'] = [x for x in sc['corners'] if x['corner_type'] != 'this_month']
        return december(sc)

    def test_rule(self):
        self.assertTrue(ic.pads_with_love(39, False, True))
        for total, love, month in ((39, True, True), (39, False, False), (38, False, True), (37, False, True), (40, False, True)):
            self.assertFalse(ic.pads_with_love(total, love, month))

    def test_one_page_short_takes_break_love_after_the_month(self):
        comp = self.thin()
        s = stems(comp)
        self.assertEqual((len(s), s.count('break-love'), s[s.index('break-love') - 1]), (40, 1, 'tm-story-pair'))
        self.assertEqual([p.side for p in comp.pages], ['R', 'L'] * 20)
        self.assertEqual([p.computed['page'] for p in comp.pages], [f'{n:02d}' for n in range(1, 41)])
        first = {}
        for n, p in enumerate(comp.pages, 1):
            first.setdefault(p.corner_type, n)
        toc = {t['title']: int(t['page']) for t in comp.report['toc']}
        self.assertEqual((toc['각자의 하루'], toc['우리 사이'], toc['두 사람의 결']), (first['offline_setlog'], first['couple_interview'], first['love_dna']))
        plan = comp.report['pagePlan']
        self.assertEqual((plan['total'], plan['short'], plan['multipleOf4']), (40, 0, True))
        self.assertNotIn('break_love', plan['reductions'])

    def test_without_the_month_it_stays_short(self):
        comp = self.thin(month=False)
        self.assertEqual((len(comp.pages), comp.report['pagePlan']['short']), (39, 1))
        self.assertNotIn('break-love', stems(comp))

    def test_volumes_that_already_use_it_stay_as_they_are(self):   # 15쪽인 세 권은 이미 한 면을 쓰고 있다 - 두 번 넣지 않는다
        for name in ('vol2-opener-fallback', 'vol2b-opener-typeonly', 'vol4-timeline-overflow'):
            comp = ink(dict(lv.VOLUMES)[name]())
            self.assertEqual((len(comp.pages), stems(comp).count('break-love'), comp.report['pagePlan']['short']), (15, 1, 1))

    def memos(self, notes: list):
        sc = dec.scenario()
        payload(sc, 'date_archive')['articles'][0]['stops'][0]['userNotes'] = notes
        return december(sc)

    def test_first_memo_alone_until_the_pages_are_settled(self):
        base = int([r for r in note(self.memos([]))['materials'] if r['label'] == '메모'][0]['used'])
        three = [fx.memo('첫 메모', dec.A), fx.memo('둘째 메모', dec.A), fx.memo('셋째 메모', dec.B)]
        comp = self.memos(three)
        text = filled(comp, 'da-opener').body.get_text(' ')
        self.assertIn('첫 메모', text)
        self.assertNotIn('둘째 메모', text)
        self.assertNotIn('셋째 메모', text)
        self.assertEqual([r['used'] for r in note(comp)['materials'] if r['label'] == '메모'], [str(base + 1)])
        self.assertIn(f'메모 {dec.MATERIALS["memos"] - base - 1}개', note(comp)['notUsed'][0])
        self.assertEqual([x['text'] for x in page(comp, 'da-opener').computed['da']['openerStops'][0]['userNotes']], ['첫 메모'])   # 둘째는 면을 다 나눈 뒤에 연다(`test_i1e_part2.SecondMemo`)

    def test_drawing_is_not_a_memo(self):
        drawing = {'type': 'drawing', 'path': 'c/i/d.png', 'authorId': 'u', 'authorName': dec.A}
        a, b = self.memos([drawing]), self.memos([])
        self.assertEqual(note(a)['materials'], note(b)['materials'])
        self.assertEqual(note(a)['notUsed'], note(b)['notUsed'])
        self.assertIn('뒤의 글', filled(self.memos([drawing, fx.memo('뒤의 글', dec.A)]), 'da-opener').body.get_text(' '))

    def test_month_mondays(self):
        for (y, m), want in (((2027, 1), (4, 4)), ((2026, 11), (2, 5)), ((2027, 2), (1, 4)), ((2027, 3), (1, 5)), ((2028, 2), (7, 4))):
            d, n = ic.month_mondays(y, m)
            self.assertEqual((d, n), (dt.date(y, m, want[0]), want[1]))

    def next_rows(self, month: str, start: str = dec.START) -> list:
        sc = dec.scenario()
        p = payload(sc, 'appendix')
        p['calendar']['month'] = month
        return page(december(sc, {'relationship_start_date': start}), 'next').computed['next']['dates']

    def test_first_question_line(self):
        self.assertEqual([(r['dateText'], r['label']) for r in self.next_rows('2027-01')],
                         [('01.01 금', '신정 · 520일째'), ('01.04 월', '우리 사이 첫 질문 · 월요일마다 4번'), ('01.31 일', '1월의 마지막 날 · 550일째')])
        self.assertIn(('03.01 월', '삼일절 · 579일째 · 우리 사이 첫 질문 · 월요일마다 5번'), [(r['dateText'], r['label']) for r in self.next_rows('2027-03')])   # 1일이 월요일이고 공휴일
        for m in range(1, 13):
            rows = self.next_rows(f'2027-{m:02d}')
            self.assertLessEqual(len(rows), 5)
            self.assertEqual(sum('첫 질문' in r['label'] for r in rows), 1)
            self.assertEqual([r['dateText'] for r in rows], sorted(r['dateText'] for r in rows))

    def test_photo_count_is_what_is_on_the_pages(self):
        for name, sc, comp in [('dec', None, december()), *((n, None, ink(b())) for n, b in lv.VOLUMES)]:
            on_page = set()
            for p in comp.pages:
                for el in BeautifulSoup(ip.fill_page(p, T), 'html.parser').select('img, image'):
                    src = el.get('src') or el.get('href') or ''
                    if '/assets/' not in src:
                        on_page.add(src)
            self.assertEqual(on_page, set(comp.shown_photos), name)
            row = [v for v in note(comp)['volumes'] if v['label'] == '사진'][0]
            old = 0 if name != 'vol6-batch4' else len(on_page) - int(row['used'])   # 다시 부른 옛 데이트의 사진은 이달 것이 아니다
            self.assertEqual(int(row['used']), len(on_page) - old, name)
            left = int(row['collected']) - int(row['used'])
            line = [x for x in note(comp)['notUsed'] if x.startswith('데이트 아카이브')]
            self.assertEqual([int(x) for t in line for x in re.findall(r'사진 (\d+)장', t)], [left] if left and line else [], name)

    def test_sample_photos_sit_where_the_canvas_has_them(self):
        with placing.active(dec.canvas_book()):
            comp = december()
        names = lambda html: [(e.get('src') or e.get('href')).rsplit('/', 1)[-1].rsplit('.', 1)[0] for e in BeautifulSoup(html, 'html.parser').select('img, image') if '/assets/' not in (e.get('src') or e.get('href') or '')]  # noqa: E731
        seen = set()
        for p in comp.pages:
            mine = names(ip.fill_page(p, T))
            seen |= set(mine)
            self.assertEqual([dec.SAMPLE_OF[x] for x in mine], names(T[p.stem]), p.stem)
        for stem in ('da-stops', 'appendix-postcards'):   # 자르는 위치도 자리대로(둘째 사진이 첫 사진의 위치를 물려받지 않는다)
            crop = lambda html: [e.get('style') for e in BeautifulSoup(html, 'html.parser').select('img[data-src]')]  # noqa: E731
            self.assertEqual(crop(ip.fill_page(page(comp, stem), T)), crop(T[stem]), stem)
        self.assertEqual((len(seen), len(dec.SAMPLE_OF)), (29, 29))
        self.assertEqual([v['used'] for v in note(comp)['volumes'] if v['label'] == '사진'], ['29'])

    def test_cover_title_has_its_own_period(self):
        for text, want in (('어느 달', '어느 달.'), ('어느 달.', '어느 달.'), ('갈까?', '갈까?'), ('좋았다!', '좋았다!'), ('그날…', '그날…'), ('‘우리’', '‘우리’'), ('', '')):
            self.assertEqual(ic.cover_title(text), want)
        comp = december()
        self.assertEqual(page(comp, 'cover-photo').computed['cover']['headline'], '한강을 좋아했던 어느 달.')
        self.assertFalse(filled(comp, 'tm-opener').select_one('[data-slot="payload.theme.headline"]').get_text(strip=True).endswith('.'))

    def test_postcard_lead(self):
        tail = ' 장을 엽서로 만들었습니다. 점선을 따라 오려, 뒷면에 한 줄 적어 서로에게 건네 보세요.'
        for n, word in ((2, '두'), (1, '한')):
            sc = dec.scenario()
            p = payload(sc, 'appendix')
            p['postcards'] = p['postcards'][:n]
            view = page(december(sc), 'appendix-postcards').computed['appendix']
            self.assertEqual(view['leadLine'], f'이달에 남긴 사진 {word}{tail}')
            self.assertTrue(all(x['dateText'].startswith('2026.12.') for x in view['postcards']))


class Photos(unittest.TestCase):
    def test_assets_shrink_only_above_300dpi(self):   # ⑩
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp) / 'assets'
            d.mkdir()
            for name, size in (('big.jpg', (3000, 2000)), ('small.jpg', (200, 100)), ('unused.jpg', (50, 50))):
                Image.effect_noise(size, 60).convert('RGB').save(d / name, quality=95)
            ip.shrink_assets(Path(tmp), {'big.jpg': (96, 64, 'cover'), 'small.jpg': (96, 48, 'cover')})
            for name, size in (('big.jpg', (300, 200)), ('small.jpg', (200, 100))):
                with Image.open(d / name) as im:
                    self.assertEqual(im.size, size)
            self.assertFalse((d / 'unused.jpg').exists())

    def test_originals_are_checked(self):
        comp = december()
        with tempfile.TemporaryDirectory() as tmp:
            files = []
            for n, p in enumerate(comp.pages, 1):
                f = Path(tmp) / f'{n:02d}.html'
                f.write_text(ip.fill_page(p, T), encoding='utf-8')
                files.append(f)
            self.assertGreater(len(comp.originals), 40)
            self.assertEqual(ip.missing_originals(comp, files), 0)
            self.assertGreater(ip.missing_originals(comp, files[:7]), 0)


class Holidays(unittest.TestCase):
    def test_table_counts_match_the_government_numbers(self):   # 가-3 - 2027년 월력요항: 일요일을 뺀 공휴일 20일(일요일 52 + 20 = 72)
        days = [dt.date(2027, m, d) for m, d in cal.HOLIDAYS[2027]]
        self.assertEqual(sum(d.weekday() != 6 for d in days), 20)
        for y in cal.HOLIDAYS:
            for (m, d), name in cal.HOLIDAYS[y].items():
                if name == cal.ALT:
                    self.assertLess(dt.date(y, m, d).weekday(), 5)

    def test_lines(self):
        self.assertEqual(cal.holiday_line(2027, 1), '1월 1일 금요일 신정 · 1일부터 3일까지 사흘 연휴')
        self.assertEqual(cal.next_holiday_line(dt.date(2027, 1, 31)), '2월 6–9일 설 연휴')
        self.assertEqual(cal.holiday_line(2028, 1), '')
        self.assertEqual(cal.next_holiday_line(dt.date(2027, 12, 31)), '')

    def test_milestones(self):
        s = dt.date(2025, 7, 31)
        self.assertEqual(cal.milestones(s, dt.date(2026, 12, 1), dt.date(2026, 12, 31)), [(dt.date(2026, 12, 12), '500일')])
        self.assertEqual(cal.milestones(dt.date(2024, 2, 29), dt.date(2026, 2, 1), dt.date(2026, 2, 28)), [(dt.date(2026, 2, 28), '2주년')])

    def test_december_calendar_and_next_match_the_sample(self):
        s = page(december(), 'appendix-calendar').computed['calendar']
        t = dec.Sample('appendix-calendar')
        for key in ('leadLine', 'holidayLine', 'milestoneLine', 'nextLine'):
            self.assertEqual(s[key], t.slots(f'@calendar.{key}')[0])
        days = [d for w in s['weeks'] for d in w['days'] if d['day']]
        self.assertEqual((len(days), days[0]['dayCount'], days[-1]['dayCount']), (31, '520일', '550일'))


if __name__ == '__main__':
    unittest.main()
