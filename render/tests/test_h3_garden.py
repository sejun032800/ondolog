"""H3 + H2 시험 - garden 틀 반입 · 렌더러 일 1 ~ 7 · 필드 9 · 사진 보정 단계 · 판권 호 번호 빼기 (위임 m20-h3 · ROADMAP r182 R182-1 ~ 6).
네트워크 0. Chromium을 쓰는 시험은 `GardenFillInBrowser` 묶음뿐이다.

실행 (저장소 루트에서): render/.venv/Scripts/python.exe -B -m unittest discover -s render/tests
"""

import copy
import hashlib
import io
import json
import re
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

from PIL import Image, ImageCms  # noqa: E402

import compose as c  # noqa: E402
import fixtures as fx  # noqa: E402
import garden_fields as gf  # noqa: E402
import garden_page as gp  # noqa: E402
import heights  # noqa: E402
import local_volumes as lv  # noqa: E402
import measure_env  # noqa: E402
import page_audit  # noqa: E402
import photo_fit as pf  # noqa: E402
import render_issue as r  # noqa: E402

REPO = HERE.parent.parent
GARDEN = HERE.parent / 'issue' / 'garden'
GARDEN_TEMPLATES = r.load_templates(r.pages_dir_for('garden'))
BASIC_TEMPLATES = r.load_templates()


def tearDownModule():
    heights.activate('basic')   # 다른 시험 파일이 지금 판 높이표를 보게(compose_issue가 호마다 다시 고르지만 모듈 값은 남는다)


def compose(sc: dict, theme: str):
    return c.compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': theme}, lv.NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))


def assert_reductions_only_from_quote_pages(t, basic, garden) -> None:
    """펼침 때문에 줄인 지면 0. H3b - v3.1.0 인용 틀은 대화마다 한 면(`payload.main[0]`)이라 인용 면이 지금 판보다 많을 수 있다 -
    그때 더 줄인 것은 데이트 기사(`date_articles`)뿐이고 오프너는 single이어야 한다(펼침이 원인이 아님)."""
    bp, gp_ = basic.report.get('pagePlan') or {}, garden.report.get('pagePlan') or {}
    b_red, g_red = list(bp.get('reductions') or []), list(gp_.get('reductions') or [])
    if g_red == b_red:
        return
    extra_quotes = sum(p.stem == 'sw-quotes' for p in garden.pages) - sum(p.stem == 'sw-quotes' for p in basic.pages)
    t.assertGreater(extra_quotes, 0, (b_red, g_red))
    t.assertEqual(g_red, b_red + ['date_articles'])
    t.assertLessEqual(gp_.get('dateArticlesDropped', 0), extra_quotes)
    t.assertEqual([p.computed['daShape'] for p in garden.pages if p.stem == 'da-opener'], ['single'])


def body(comp) -> list:
    return [p for p in comp.pages if p.stem not in ('league-board', 'league-report')]


def phone_jpeg(width=1600, height=1200) -> bytes:
    """EXIF(GPS 포함) · ICC 프로필 · 주석을 단 JPEG(합성 - 실제 사진 0)."""
    im = Image.new('RGB', (width, height), (30, 120, 200))
    im.paste((230, 60, 40), (0, 0, width // 3, height // 3))
    exif = Image.Exif()
    gps = exif.get_ifd(0x8825)
    gps[1] = 'N'
    gps[2] = (37.0, 33.0, 0.0)
    icc = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
    out = io.BytesIO()
    im.save(out, 'JPEG', quality=92, exif=exif.tobytes(), icc_profile=icc, comment=b'phone')
    return out.getvalue()


# ---------------------------------------------------------------------------
# 반입 · 고를 수 있는 테마 · 높이표
# ---------------------------------------------------------------------------

class Import(unittest.TestCase):
    def test_default_theme_list_is_unchanged(self):
        self.assertEqual(c.THEMES, ('basic', 'hip', 'neon', 'lovely', 'night', 'ondol'))
        self.assertNotIn('garden', c.THEMES)
        self.assertEqual(c.SELECTABLE_THEMES, c.THEMES + ('garden', 'ink'))

    def test_garden_folder_has_no_reatic_font_no_zip_no_pdf(self):
        files = [p for p in GARDEN.rglob('*') if p.is_file()]
        self.assertEqual([p for p in files if 'REATIC' in p.name.upper() and p.suffix.lower() in ('.otf', '.ttf', '.woff', '.woff2')], [])
        # 견본 PDF 0 - 글꼴 사용 허락 문서(fonts/LICENSES/KoPub_LICENSE.pdf)는 견본이 아니라 허락서(README §13 목록)
        self.assertEqual([p.name for p in files if p.suffix.lower() in ('.zip', '.pdf') and p.parent.name != 'LICENSES'], [])
        for p in files:   # 규칙 F - 파일명 ASCII
            self.assertRegex(p.name, r'^[A-Za-z0-9._-]+$')

    def test_heights_switch_by_theme_and_back(self):
        heights.activate('basic')
        basic = (heights.TIMELINE_CAPACITY_PX, heights.quote_capacity(0), heights.MEASURE['version'])
        try:
            heights.activate('garden')
            self.assertEqual(heights.MEASURE['version'], 'garden v3.1.0')
            self.assertEqual(heights.ACTIVE_PATH, GARDEN / 'measure.json')
            self.assertNotEqual(heights.TIMELINE_CAPACITY_PX, basic[0])
        finally:
            heights.activate('basic')
        self.assertEqual((heights.TIMELINE_CAPACITY_PX, heights.quote_capacity(0), heights.MEASURE['version']), basic)
        self.assertEqual(basic[2], 'v2.2.0')

    def test_one_fontset_michroma_and_v300_files_gone(self):
        # H3b ① - v3.1.0은 서체 CSS 하나(fonts.css) · Michroma. v3.0.0 서체판 파일(OFL · REATIC CSS · Saira · REATIC 높이표)은 없다
        m = json.loads((GARDEN / 'measure.json').read_text(encoding='utf-8'))
        self.assertEqual(m['fontset'], 'michroma')
        self.assertIn('0px', m['conditions']['emulation'])   # 렌더 PC에서 흉내 끔(--grow 0)으로 다시 잼
        self.assertTrue((GARDEN / 'fonts.css').exists())
        for gone in ('measure.reatic.json', 'fonts-reatic.css', 'fonts-ofl.css', 'fonts/SairaGarden-Regular.ttf', 'textures/grain.png'):
            self.assertFalse((GARDEN / gone).exists(), gone)

    def test_garden_env_record_matches_this_pc(self):
        self.assertEqual(measure_env.env_warnings_for('garden'), [])
        env = json.loads((GARDEN / 'measure.env.json').read_text(encoding='utf-8'))
        self.assertTrue(any(n.endswith('.ttf') for n in env['fonts']))   # garden 글꼴은 OTF + TTF


# ---------------------------------------------------------------------------
# ② 필드 9 - 이미 실린 값에서 · 지어내는 값 0
# ---------------------------------------------------------------------------

class Fields(unittest.TestCase):
    def test_q1_month_en_from_issue_month(self):
        self.assertEqual(gf.month_en(2026, 9), 'SEPTEMBER 2026')
        self.assertEqual(gf.month_en(2026, 13), '')
        comp = compose(fx.m20_scenario('basic'), 'garden')
        iv = comp.pages[0].computed['issue']
        self.assertEqual(iv['month'], '9월호')
        self.assertEqual(iv['monthEn'], 'SEPTEMBER 2026')   # 호의 달(호 기간 끝) - 발행일 아님

    def test_q2_toc_thumb_is_first_printed_photo_of_that_corner(self):
        comp = compose(fx.m20_scenario('basic'), 'garden')
        toc = comp.pages[0].computed['toc']
        first_da = next(p for p in comp.pages if p.corner_type == 'date_archive')
        self.assertEqual(toc[0]['thumb'], first_da.computed['da']['openerPhoto'])
        for row in toc:
            self.assertIn('thumb', row)
            if row['thumb']:
                self.assertIn(row['thumb'], comp.shown_photos)   # 실린 사진만
        self.assertTrue(any(row['thumb'] == '' for row in toc))   # 사진 없는 코너 - 빈 값(자리째 빠짐)

    def test_q2_thumb_skips_dropped_pages(self):
        comp = compose(fx.m20b_over36_scenario('basic'), 'garden')
        shown_pages = {p for spec in comp.pages for p in gf._photos_of_page(spec)}
        for row in comp.pages[0].computed['toc']:
            if row['thumb']:
                self.assertIn(row['thumb'], shown_pages)

    def test_q3_next_month_numbers(self):
        self.assertEqual(gf.next_numbers(31, 4, 1), {'days': '31', 'sundays': '4', 'milestoneCount': '1'})
        comp = compose(fx.m20_scenario('basic'), 'garden')
        nx = next(p for p in comp.pages if p.stem == 'next').computed['next']
        self.assertEqual((nx['days'], nx['sundays'], nx['milestoneCount']), ('31', '4', '1'))   # 2026-10 · 일요일 4번 · 기념일 1(500일)
        self.assertIn(f"{nx['days']}일 · 일요일 {nx['sundays']}번", nx['monthLine'])

    def test_q4_topic_percent_equals_sentence_percent(self):
        self.assertEqual(gf.topic_percent({'percent': 89, 'line': '숙소를 먼저 정할 확률 89%쯤'}), '89')
        self.assertEqual(gf.topic_percent({'percent': 88, 'line': '숙소를 먼저 정할 확률 89%쯤'}), '')   # 다르면 싣지 않음
        self.assertEqual(gf.topic_percent({'percent': None, 'line': '비슷합니다', 'similar': True}), '')
        self.assertEqual(gf.topic_percent({'percent': 50, 'line': '50% 또는 60%'}), '')
        self.assertEqual(gf.topic_percent({'percent': True, 'line': '1%'}), '')
        comp = compose(fx.m20_scenario('basic'), 'garden')
        rg = next(p for p in comp.pages if p.stem == 'rough-guess')
        self.assertEqual(rg.corner['payload']['monthlyTopic']['percentText'], '89')

    def test_q5_photo_break_date_from_captured_at(self):
        self.assertEqual(gf.kst_mmdd('2026-09-12T14:22:11+09:00'), '09.12')
        self.assertEqual(gf.kst_mmdd('2026-09-11T20:00:00Z'), '09.12')   # KST로
        self.assertEqual(gf.kst_mmdd('2026-09-12T14:22:11'), '')         # 오프셋 없음 - 짐작하지 않음
        self.assertEqual(gf.kst_mmdd(None), '')
        comp = compose(fx.m20_scenario('basic'), 'garden')
        pbs = [p for p in comp.pages if p.stem == 'photo-break']
        self.assertTrue(pbs)
        for p in pbs:
            self.assertRegex(p.corner['payload']['date'], r'^\d\d\.\d\d$')

    def test_q6_cover_corners_are_first_four_of_final_toc(self):
        for sc in (fx.m20_scenario('basic'), fx.m20b_over36_scenario('basic')):
            comp = compose(sc, 'garden')
            toc = comp.pages[0].computed['toc']
            self.assertEqual(comp.pages[0].computed['cover']['corners'], [{'title': t['title'], 'page': t['page']} for t in toc[:4]])

    def test_q7_sides_follow_sheet_parity(self):
        comp = compose(fx.m20_scenario('basic', league='prior4'), 'garden')
        main = body(comp)
        self.assertEqual([p.side for p in main], ['R' if i % 2 else 'L' for i in range(1, len(main) + 1)])
        league = [p for p in comp.pages if p.stem in ('league-board', 'league-report')]
        self.assertEqual([p.side for p in league], ['R', 'L'])

    def test_q8_clock_twelve_hour_and_time_of_day_word(self):
        self.assertEqual(gf.clock12('2026-09-12T18:02:00+09:00'), {'time': '6:02', 'word': '저녁'})
        self.assertEqual(gf.clock12('2026-09-12T00:15:00+09:00'), {'time': '12:15', 'word': '밤'})   # R185-5 - 00 ~ 02시는 밤
        self.assertEqual(gf.clock12('2026-09-12T12:00:00+09:00'), {'time': '12:00', 'word': '낮'})
        self.assertEqual(gf.clock12('2026-09-12T09:30:00'), {})
        for h, w in ((0, '밤'), (2, '밤'), (3, '새벽'), (4, '새벽'), (5, '새벽'), (6, '아침'), (10, '아침'), (11, '낮'), (16, '낮'), (17, '저녁'), (20, '저녁'), (21, '밤'), (23, '밤')):
            self.assertEqual(gf.time_of_day_word(h), w)

    def test_q8_table_equals_ts_source(self):
        ts = (REPO / 'supabase' / 'functions' / '_shared' / 'timeOfDayLabel.ts').read_text(encoding='utf-8')
        rows = tuple((int(h), w) for h, w in re.findall(r"\{\s*startHour:\s*(\d+),\s*label:\s*'([^']+)'\s*\}", ts))
        self.assertEqual(rows, gf.TIME_OF_DAY_LABELS)

    def test_q8_sweet_words_quotes_carry_clock(self):
        comp = compose(fx.m20_scenario('basic'), 'garden')
        quotes = [m for p in comp.pages if p.stem == 'sw-quotes' for m in p.corner['payload']['main']]
        self.assertTrue(quotes)
        for m in quotes:
            self.assertRegex(m['clock']['time'], r'^(1[0-2]|[1-9]):[0-5]\d$')   # 24시간 표기 0
            self.assertIn(m['clock']['word'], dict(gf.TIME_OF_DAY_LABELS).values())

    def test_q9_folio_value_two_digits(self):
        comp = compose(fx.m20_scenario('basic'), 'garden')
        self.assertEqual(comp.pages[3].computed['page'], '03')
        css = (GARDEN / 'garden.css').read_text(encoding='utf-8')
        self.assertIn('.folio', css)

    def test_fields_are_pure(self):
        a = compose(fx.m20_scenario('basic'), 'garden')
        b = compose(fx.m20_scenario('basic'), 'garden')
        self.assertEqual([p.computed for p in a.pages], [p.computed for p in b.pages])


# ---------------------------------------------------------------------------
# ① 렌더러 일 - 쪽 짝 · 펼침 · 변형 · 판권 · AI 정리
# ---------------------------------------------------------------------------

class Renderer(unittest.TestCase):
    def test_spread_when_next_page_is_free(self):
        comp = compose(fx.m20_scenario('basic'), 'garden')
        ops = [p for p in comp.pages if p.stem == 'da-opener']
        self.assertEqual([p.computed['daShape'] for p in ops], ['spread-1', 'spread-2'])
        self.assertEqual([p.side for p in ops], ['L', 'R'])
        self.assertEqual(len(body(comp)) % 4, 0)

    def test_single_when_spread_would_force_reduction(self):
        sc = fx.m20b_over36_scenario('basic')
        basic, garden = compose(sc, 'basic'), compose(copy.deepcopy(sc), 'garden')
        ops = [p for p in garden.pages if p.stem == 'da-opener']
        self.assertEqual([p.computed['daShape'] for p in ops], ['single'])
        self.assertLessEqual(len(body(garden)), 36)
        assert_reductions_only_from_quote_pages(self, basic, garden)

    def test_spread_never_adds_reduction_or_short_on_any_volume(self):
        for name, build in lv.VOLUMES:
            with self.subTest(name):
                sc = build()
                b = compose(sc, 'basic')
                g = compose(build(), 'garden')
                self.assertLessEqual(len(body(g)), 36)
                bp, gp_ = b.report.get('pagePlan') or {}, g.report.get('pagePlan') or {}
                assert_reductions_only_from_quote_pages(self, b, g)   # 펼침 때문에 줄인 지면 0
                if 'pagePlan' in b.report:
                    self.assertLessEqual(gp_['short'], bp['short'])            # 4의 배수 모자람이 늘지 않는다
                    if bp['multipleOf4']:
                        self.assertTrue(gp_['multipleOf4'])
                shapes = [p.computed.get('daShape') for p in g.pages if p.stem == 'da-opener']
                self.assertIn(shapes, ([], ['single'], ['spread-1', 'spread-2']))

    def test_basic_theme_has_no_shape_no_spread(self):
        comp = compose(fx.m20_scenario('basic'), 'basic')
        self.assertEqual([p.computed.get('daShape') for p in comp.pages if p.stem == 'da-opener'], [None])

    def test_variant_recalled(self):
        comp = compose(fx.batch2_scenario('lovely'), 'garden')
        arts = [p for p in comp.pages if p.stem == 'da-article']
        names = frozenset({'hero-photo', 'hero-none', 'recalled'})
        picks = []
        for p in arts:
            a = p.corner['payload']['articles'][p.bind['i']]
            pick = c.choose_variant(p, names, None)
            picks.append(pick)
            if a.get('recalled') is True and c.has_photo(a):
                self.assertEqual(pick, 'recalled')
            elif not c.has_photo(a):
                self.assertEqual(pick, 'hero-none')
        self.assertIn('recalled', picks)

    def test_variant_league_chat_pending_without_text_table(self):
        comp = compose(fx.m20_scenario('basic', league='prior4'), 'garden')
        board = next(p for p in comp.pages if p.stem == 'league-board')
        self.assertIs(board.corner['payload']['chatApplied'], False)
        self.assertEqual(c.choose_variant(board, frozenset({'chat', 'chat-pending'}), None), 'chat-pending')
        html = r.fill_page(board, 'garden', GARDEN_TEMPLATES)
        self.assertIn('이번 달 대화는 아직 반영하지 않았', html)
        self.assertNotIn('data-variant="chat"', html)
        self.assertEqual(html.count('data-variant="chat-pending"'), len(re.findall(r'data-variant="chat-pending"', html)))

    def test_typeset_line_and_colophon_without_issue_number(self):
        for theme, want in (('garden', '틀 garden v3.1.0'), ('basic', '틀 v2.2.0')):
            comp = compose(fx.m20_scenario('basic'), theme)
            col = next(p for p in comp.pages if p.stem == 'colophon').computed['colophon']
            self.assertIn(want, json.dumps(col, ensure_ascii=False))
            self.assertEqual(col['issueLabel'], '2026년 9월호')
            self.assertNotIn('제 ', col['issueLabel'])
        heights.activate('basic')

    def test_records_ai_label(self):
        self.assertEqual(c.records_line(2, 1), '남긴 기록 · 메모 2 · AI 정리 1')
        self.assertEqual(c.records_line(0, 1), '남긴 기록 · AI 정리 1')
        self.assertNotIn('AI 캡션', c.records_line(3, 3))

    def test_fill_sets_side_and_one_fontset(self):
        comp = compose(fx.m20_scenario('basic'), 'garden')
        for p in comp.pages[:6]:
            html = r.fill_page(p, 'garden', GARDEN_TEMPLATES)
            self.assertIn(f'data-side="{p.side}"', html)
            self.assertIn('href="../fonts.css"', html)
            self.assertNotIn('fonts-reatic', html)
            self.assertNotIn('fonts-ofl', html)

    def test_fontset_link_must_be_fonts_css(self):
        good = '<html data-side="L"><head><link data-fontset="" href="../fonts.css" rel="stylesheet"/></head></html>'
        self.assertEqual(gp.check_fontset(good), good)   # 바이트 그대로
        with self.assertRaises(gp.GardenError):
            gp.check_fontset(good.replace('fonts.css', 'fonts-ofl.css'))
        with self.assertRaises(gp.GardenError):
            gp.set_side(good, 'X')

    def test_write_fit_inline_style(self):
        html = '<div class="mast" data-fit="">ONDOLOG</div><p>x</p><div data-fit="">CONTENTS</div>'
        out = gp.write_fit(html, [{'px': 69.33, 'ls': 29.41}, {'px': 93.33, 'ls': 0}])
        self.assertIn('data-fit="" style="white-space:nowrap;display:block;font-size:69.33px;letter-spacing:29.41px">ONDOLOG', out)
        with self.assertRaises(gp.GardenError):
            gp.write_fit(html, [{'px': 1, 'ls': 0}])

    def test_prepare_work_copies_only_garden_assets(self):
        with tempfile.TemporaryDirectory() as d:
            work = Path(d) / 'w'
            r.prepare_work(work, 'garden')
            self.assertEqual(sorted(p.name for p in work.iterdir()), sorted(['fonts', 'fonts.css', 'garden.css', 'pages', 'photos', 'textures']))
            self.assertFalse(any('REATIC' in p.name.upper() for p in (work / 'fonts').iterdir()))

    def test_theme_override_only_garden_and_local(self):
        with self.assertRaises(SystemExit):
            r.main(['--issue-id', 'x', '--theme', 'garden'])   # --local-only 없이는 거부(연결 전)


# ---------------------------------------------------------------------------
# ① 1 - garden 검사 값 · 처리 길
# ---------------------------------------------------------------------------

class Audit(unittest.TestCase):
    def test_audit_args_from_measure_equal_designer_constants(self):
        th = gp.theme_values()
        d = gp.designer_constants()
        for side in ('L', 'R'):
            a = gp.audit_args(side, th)
            want = [side, *d['safe'][side], d['top'], d['bot'], d['floor']]
            for x, y in zip(a[1:], want[1:]):
                self.assertAlmostEqual(x, y, delta=0.05)
        self.assertEqual(gp.FLOOR_MM, d['floor'])

    def test_grain_alpha_equals_designer_ga(self):
        self.assertAlmostEqual(gp.theme_values()['grainAlpha'], 26 / 255 * 0.9, places=3)   # v3.1.0 - make_grain.py ALPHA_MAX 26
        self.assertIn('const GA = 26 / 255 * 0.9;', gp.designer_audit_js())
        js = gp.audit_js_with_grain(gp.designer_audit_js(), 0.0918)
        self.assertIn('const GA = 0.0918;', js)

    def test_garden_kinds_always_fail(self):
        self.assertEqual(page_audit.route({'k': 'floor'}, True), 'fail')
        self.assertEqual(page_audit.route({'k': 'leak'}, True), 'fail')
        self.assertEqual(page_audit.route({'k': 'tiny', 'hard': True}, True), 'fail')
        self.assertIsNone(page_audit.route({'k': 'tiny'}, True))   # 지금 판 - 기록

    def test_garden_tiny_threshold_is_645pt(self):
        self.assertIn('fs < 8.6', gp.designer_audit_js())
        self.assertAlmostEqual(8.6 * 0.75, gp.TINY_PT, places=2)

    def test_basic_cover_probe_unchanged(self):
        self.assertEqual(r.cover_probe_js('basic'), r.COVER_PROBE_JS.replace('COVER_QUOTE_MAX_LINES', str(r.COVER_QUOTE_MAX_LINES)))
        self.assertIn('left: 68.0 - 0.5', r.cover_probe_js('garden', 'R'))


# ---------------------------------------------------------------------------
# ③ H2 사진 보정 단계
# ---------------------------------------------------------------------------

class Grade(unittest.TestCase):
    BOX = (300, 400)

    def test_values_are_designer_code_values(self):
        readme = (GARDEN / 'README.md').read_text(encoding='utf-8')
        self.assertIn('검정 22 · 흰 240', readme)
        self.assertEqual((pf.GRADE_BLACK, pf.GRADE_WHITE, pf.GRADE_SAT, pf.GRADE_WARM, pf.GRADE_CONTRAST, pf.GRADE_GRAIN, pf.DUO_GRAIN),
                         (22, 240, 0.80, (1.03, 1.0, 0.94), 1.06, 5, 6))
        self.assertEqual([p for p, _ in pf.GDN], [0, 0.42, 0.7, 0.9, 1])
        self.assertEqual([p for p, _ in pf.GDNN], [0, 0.5, 0.8, 0.93, 1])
        self.assertEqual(pf.GDN[0][1], '#1A1F14')

    def test_same_photo_same_bytes_twice_and_in_swapped_order(self):
        a, b = phone_jpeg(), fx.png(1400, 1000, hue=40)
        run1 = [pf.fit_photo(x, self.BOX, 150, 85, grade=g, photo_id=n)[0] for x, n, g in ((a, 'a.jpg', 'grade'), (b, 'b.png', 'gdn'))]
        run2 = [pf.fit_photo(x, self.BOX, 150, 85, grade=g, photo_id=n)[0] for x, n, g in ((b, 'b.png', 'gdn'), (a, 'a.jpg', 'grade'))][::-1]
        self.assertEqual(run1, run2)
        self.assertNotEqual(pf.fit_photo(a, self.BOX, 150, 85, grade='grade', photo_id='other.jpg')[0], run1[0])   # 시드 = 사진 id 포함

    def test_seed_is_sha256_of_id_grade_size(self):
        self.assertEqual(pf.grade_seed('x.jpg', 'gdn', (10, 20)),
                         int.from_bytes(hashlib.sha256('x.jpg\x1fgdn\x1f10x20'.encode()).digest()[:8], 'big'))
        self.assertNotEqual(pf.grade_seed('x.jpg', 'gdn', (10, 20)), pf.grade_seed('x.jpg', 'gdnn', (10, 20)))
        self.assertNotEqual(pf.grade_seed('x.jpg', 'gdn', (10, 20)), pf.grade_seed('x.jpg', 'gdn', (10, 21)))

    def test_no_metadata_original_unchanged_srgb_no_enlarge(self):
        src = phone_jpeg()
        before = hashlib.sha256(src).hexdigest()
        for g in pf.GRADES:
            data, size = pf.fit_photo(src, self.BOX, 150, 85, grade=g, photo_id='p.jpg')
            self.assertEqual(pf.metadata_found(data), [])
            with Image.open(io.BytesIO(data)) as im:
                self.assertEqual(im.mode, 'RGB')
                self.assertNotIn('icc_profile', im.info)
                self.assertNotIn('exif', im.info)
                self.assertLessEqual(im.size[0], 1600)
        self.assertEqual(hashlib.sha256(src).hexdigest(), before)
        small = fx.png(100, 80, hue=3)
        self.assertEqual(pf.fit_photo(small, (2000, 2000), 300, 85, grade='grade', photo_id='s.png')[1], (100, 80))   # 키우지 않음

    def test_print_profile_from_original_same_order(self):
        src = phone_jpeg(3000, 2000)
        d150, s150 = pf.fit_photo(src, self.BOX, 150, 85, grade='grade', photo_id='p.jpg')
        d300, s300 = pf.fit_photo(src, self.BOX, 300, 85, grade='grade', photo_id='p.jpg')
        self.assertGreater(s300[0], s150[0])
        self.assertEqual(pf.metadata_found(d300), [])
        self.assertEqual(pf.fit_photo(src, self.BOX, 300, 85, grade='grade', photo_id='p.jpg')[0], d300)

    def test_grade_none_and_no_grade(self):
        src = fx.png(800, 600, hue=9)
        plain = pf.fit_photo(src, self.BOX, 150, 85)[0]
        self.assertEqual(pf.fit_photo(src, self.BOX, 150, 85, grade='none', photo_id='n.png')[0], plain)   # 협찬 이미지 - 보정 안 함
        self.assertNotEqual(pf.fit_photo(src, self.BOX, 150, 85, grade='grade', photo_id='n.png')[0], plain)
        with self.assertRaises(pf.PhotoFitError):
            pf.fit_photo(src, self.BOX, 150, 85, grade='sepia', photo_id='n.png')
        with self.assertRaises(pf.PhotoFitError):
            pf.fit_photo(src, self.BOX, 150, 85, grade='grade')   # id 없으면 시드를 정할 수 없다

    def test_duotone_stays_on_ramp(self):
        im = Image.linear_gradient('L').resize((64, 64)).convert('RGB')
        out = pf.apply_grade(im, 'gdnn', 1)
        px = out.getpixel((32, 0))
        self.assertLess(max(abs(a - b) for a, b in zip(px, (0x1A, 0x1F, 0x14))), 40)

    def test_time_per_photo(self):
        src = phone_jpeg(4000, 3000)
        t0 = time.perf_counter()
        pf.fit_photo(src, (794, 1123), 150, 85, grade='grade', photo_id='big.jpg')
        self.assertLess(time.perf_counter() - t0, 10)


# ---------------------------------------------------------------------------
# Chromium - garden 지면 채움 · 검사 한 바퀴(합성 사진)
# ---------------------------------------------------------------------------

class GardenFillInBrowser(unittest.TestCase):
    def test_fit_and_audit_on_cover_and_contents(self):
        comp = compose(fx.m20_scenario('basic'), 'garden')
        with tempfile.TemporaryDirectory() as d:
            work = Path(d) / 'work'
            r.prepare_work(work, 'garden')
            files = r.build_pages(comp, GARDEN_TEMPLATES, work, fx.ISSUE_ROW, lambda dest: fx.png(1200, 1600, hue=sum(map(ord, dest)) % 80))
            two = files[:2]
            fits = gp.apply_fit(two, r.VIEWPORT)
            self.assertEqual([f['fits'][0]['text'] for f in fits], ['ONDOLOG', 'CONTENTS'])
            self.assertIn('font-size:', two[0].read_text(encoding='utf-8'))
            report = r.fit_photos(two, work, 150.0, graded=True)
            self.assertGreater(report['slots'], 0)
            self.assertTrue(all(p.name.endswith(('-grade.jpg', '-gdn.jpg', '-gdnn.jpg', '-none.jpg')) for p in (work / 'photos').iterdir()))
            res = r.render_pages(two, sides=[p.side for p in comp.pages[:2]])
            for x in res:
                self.assertEqual([f for f in x['findings'] if page_audit.route(f, False) == 'fail'], [])
                self.assertTrue(x['design']['same'])
                self.assertTrue(x['fontsUsed'])


# ---------------------------------------------------------------------------
# ⑦ H4 준비 명령 - 만들고 시험만(합성 그림만)
# ---------------------------------------------------------------------------

class H4Commands(unittest.TestCase):
    def test_out_must_be_outside_repo_and_delete_needs_mark(self):
        import h4_garden as h4
        with self.assertRaises(h4.H4Stop):
            h4.outside_repo(REPO / 'render' / 'out' / 'x')
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / 'keep.txt').write_text('x')
            with self.assertRaises(h4.H4Stop):
                h4.delete(Path(d), say=lambda s: None)
            self.assertTrue((Path(d) / 'keep.txt').exists())

    def test_rerender_saved_x_result_into_garden(self):
        import h4_garden as h4
        sc = fx.photo_scenario('basic')
        with tempfile.TemporaryDirectory() as d:
            src = Path(d) / 'm20x9' / 'run'
            src.mkdir(parents=True)
            (src / 'Z-2026-09.json').write_text(json.dumps({
                'key': 'Z-2026-09', 'periodStart': '2026-09-01', 'periodEndExclusive': '2026-10-01', 'names': lv.NAMES,
                'report': {'issueId': fx.ISSUE_ROW['id'], 'coupleId': fx.ISSUE_ROW['couple_id']}, 'corners': sc['corners'],
                'materials': lv.MATERIALS, 'theme': 'basic', 'covers': []}, ensure_ascii=False), encoding='utf-8')
            saved = (dict(fx.ISSUE_ROW), dict(fx.COUPLE_ROW), list(lv.NAMES))
            try:
                rows = h4.rerender(src.parent, 'run', Path(d) / 'out', say=lambda s: None)
            finally:
                fx.ISSUE_ROW, fx.COUPLE_ROW, lv.NAMES = saved[0], saved[1], saved[2]
            self.assertEqual(len(rows), 1)
            self.assertNotIn('stopped', rows[0])
            self.assertTrue((Path(d) / 'out' / 'Z-2026-09' / 'issue.pdf').exists())
            self.assertIn('garden', (Path(d) / 'out' / 'Z-2026-09' / 'report.txt').read_text(encoding='utf-8').splitlines()[0])   # == 이름 (테마 garden) ==
            h4.delete(Path(d) / 'out', say=lambda s: None)
            self.assertFalse((Path(d) / 'out').exists())

    def test_local_photo_render_with_synthetic_images(self):
        import h4_garden as h4
        with tempfile.TemporaryDirectory() as d:
            pics = Path(d) / 'pics'
            pics.mkdir()
            names = ['zz_secret_name_one.jpg', 'zz_secret_name_two.jpg']
            for i, n in enumerate(names):
                (pics / n).write_bytes(phone_jpeg(1600 + 200 * i, 1200))
            before = {n: hashlib.sha256((pics / n).read_bytes()).hexdigest() for n in names}
            lines: list = []
            row = h4.photos_render(Path(d) / 'out', pics, volume='vol2-opener-fallback', say=lines.append)
            out = Path(d) / 'out'
            self.assertTrue((out / 'vol2-opener-fallback' / 'issue.pdf').exists())
            self.assertGreater(row['slotsReplaced'], 0)
            graded = list((out / 'work' / 'photos').iterdir())
            self.assertTrue(graded)
            for g in graded:
                self.assertRegex(g.name, r'-fit-\d+x\d+-(grade|gdn|gdnn|none)\.jpg$')
                self.assertEqual(pf.metadata_found(g.read_bytes()), [])
            self.assertEqual({n: hashlib.sha256((pics / n).read_bytes()).hexdigest() for n in names}, before)   # 원본 그대로
            written = ' '.join(lines) + ''.join(p.read_text(encoding='utf-8', errors='ignore') for p in out.rglob('*') if p.suffix in ('.json', '.txt', '.html'))
            self.assertNotIn('zz_secret_name', written)   # 사진 이름 0
            self.assertNotIn(str(pics), written)          # 사진 경로 0
            h4.delete(out, say=lambda s: None)
            self.assertFalse(out.exists())
            self.assertTrue(all((pics / n).exists() for n in names))


if __name__ == '__main__':
    unittest.main()
