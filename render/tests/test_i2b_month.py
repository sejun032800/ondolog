"""I2 나 2부 시험 - ink에 맞춘 이달의 우리의 지면(위임 m20-i2b 7 · 9절, 시험 7 · 8). 네트워크 0 · Chromium 하나.

재료는 생성 길의 시험(`scripts/ops/i2bThisMonth.test.ts`)이 만든 저장 값 그대로다(`i2b_month_content.json` - 그 시험이 같은지 본다).
길이의 최대값(`src/engine/corners/monthInk.ts`)이 틀의 자리에 들어가는지는 긴 낱말 견본으로 잰다.
실행 (저장소 루트에서): render/.venv/Scripts/python.exe -B -m unittest render.tests.test_i2b_month
"""

import copy
import itertools
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]

from bs4 import BeautifulSoup  # noqa: E402

import compose as c  # noqa: E402
import fixtures as fx  # noqa: E402
import ink_december as dec  # noqa: E402
import ink_page as ip  # noqa: E402
import measured  # noqa: E402
import render_issue as r  # noqa: E402

STORED = json.loads((HERE / 'i2b_month_content.json').read_text(encoding='utf-8'))
RULES = (HERE.parents[1] / 'src' / 'engine' / 'corners' / 'monthInk.ts').read_text(encoding='utf-8')
T = r.load_templates(ip.INK_PAGES_DIR)
# 긴 낱말 견본 - 띄어쓰기가 드물어 줄 끝이 많이 비는 글(장소 이름 · 날짜 · 시각이 이어진다)
LONG = '12월 23일 수요일에는 애니메이션전시장에서 서대문형무소역사관까지 걸어갔습니다. 저녁 10시 40분에는 빨간문북카페앞에서 하준 씨가 다영 씨에게 이야기했습니다. '


def limits() -> dict:
    """규칙 파일의 최대값 - 숫자를 옮겨 적지 않고 읽는다."""
    one = lambda name: int(re.search(rf'{name}: LengthLimit = .*?max: (\d+)', RULES).group(1))  # noqa: E731
    rows = {int(n): [int(x) for x in re.findall(r'max: (\d+)', body)] for n, body in re.findall(r'^  ([1-4]): \{ left: (.*)$', RULES, re.M)}
    titles = {int(n): (int(m), int(k)) for n, m, k in re.findall(r'^  ([1-4]): \{ max: (\d+), lines: (\d) \}', RULES, re.M)}
    quotes = {int(n): (int(p), int(k)) for n, p, k in re.findall(r'^  ([1-4]): \{ perLine: (\d+), lines: (\d) \}', RULES, re.M)}
    return {'lead': one('LEAD_LIMIT'), 'closing': one('CLOSING_LIMIT'), 'article': rows, 'title': titles, 'quote': quotes, 'headline': int(re.search(r'HEADLINE_LINE = \{ min: \d+, max: (\d+)', RULES).group(1))}


_SYL = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허고노도로모보소오조초코토포호구누두루무부수우주추쿠투푸후'
_TURN = itertools.count()


def filler(n: int) -> str:
    """길이 n의 글. 문장마다 앞 두 글자를 바꾼다(글자 폭은 같다) - 같은 AI 문장은 한 지면에 한 번만 실리므로(R224-7) 되풀이하면 길이를 재지 못한다."""
    out = ''
    while len(out) < n:
        for s in LONG.split('. ')[:-1]:
            i = next(_TURN)
            out += _SYL[i % len(_SYL)] + _SYL[i // len(_SYL) % len(_SYL)] + s[2:] + '. '
    return out[:n - 1].rstrip() + '.'


def month(**over) -> dict:
    """저장된 값 - 사진 경로만 이 호의 것으로."""
    p = json.loads(re.sub(r'"[^"/]+/issue-1/(p\d+)\.jpg"', lambda m: json.dumps(fx.dest(f'dec-{m.group(1)}')), json.dumps(STORED, ensure_ascii=False)))
    p.update(over)
    return p


def scenario(p, edition: str = 'ink') -> dict:
    sc = copy.deepcopy(dec.scenario())
    for x in sc['corners']:
        if x['corner_type'] == 'this_month':
            if p is None:
                x.update(status='skipped', skip_reason='insufficient_input', content=None)
            else:
                x['content'] = {'header': x['content']['header'], 'edition': edition, 'payload': p}
    return sc


def compose(sc: dict, values=None, **couple):
    with measured.active(values or {}):
        return c.compose_issue({**fx.ISSUE_ROW, 'ordinal': 3, **dec.ISSUE_ROW}, {**fx.COUPLE_ROW, **dec.COUPLE_ROW, 'magazine_theme': 'ink', **couple}, dec.NAMES, sc['corners'], sc.get('materials'))


def pages(comp, stem: str) -> list:
    return [p for p in comp.pages if p.stem == stem]


def soup(comp, stem: str) -> BeautifulSoup:
    return BeautifulSoup(ip.fill_page(pages(comp, stem)[0], T), 'html.parser')


def lines(el) -> list:
    for br in el.select('br'):
        br.replace_with('\n')
    return [x.strip() for x in el.get_text().split('\n') if x.strip()]


def slot(s: BeautifulSoup, name: str) -> list:
    return [lines(e) for e in s.select(f'[data-slot="{name}"]')]


def quotes_used(comp) -> str:
    return next(v['used'] for v in pages(comp, 'note')[0].computed['note']['volumes'] if v['label'] == '대화')


class Stored(unittest.TestCase):
    def test_titles_kicker_quote_caption_evidence(self):
        comp = compose(scenario(month()))
        self.assertEqual(slot(soup(comp, 'tm-opener'), 'payload.theme.headline'), [['두 사람이 좋아한', '밤의 강']])
        s = soup(comp, 'tm-story')
        self.assertEqual(slot(s, 'payload.articles[i].title'), [['강가 계단의', '무서운 이야기']])
        self.assertEqual(slot(s, 'payload.articles[i].kicker'), [['12월, 강에 간 날 9번']])
        self.assertEqual(slot(s, 'payload.articles[i].quote.text'), [['“여기서 들으면 덜 무서워.”', '“아니, 더 무서운데.”']])
        self.assertEqual(slot(s, 'payload.articles[i].quote.attribution'), [['12.09 — 다영 · 하준']])
        self.assertEqual(slot(s, 'payload.articles[i].photoAiCaption'), [['강가 계단 — 12.09 오후 6:57 · 다영 촬영']])
        self.assertEqual(len(slot(s, 'payload.articles[i].evidence')), 1)
        dark = soup(comp, 'tm-story-dark')
        self.assertEqual(slot(dark, 'payload.articles[i].quote.attribution'), [['12.14 — 하준의 메모']])
        self.assertEqual(slot(dark, 'payload.articles[i].evidence'), [])

    def test_unknown_time_or_person_leaves_no_separator(self):
        p = month()
        for e in p['articles'][0]['evidence']:
            if e.get('type') == 'photo':
                e['at'] = e['at'][:10]
                e.pop('takenBy', None)
        self.assertEqual(slot(soup(compose(scenario(p)), 'tm-story'), 'payload.articles[i].photoAiCaption'), [['강가 계단 — 12.09']])

    def test_note_counts_each_quoted_message_once(self):
        base = int(quotes_used(compose(scenario(None))))   # 다정한 말들만
        self.assertEqual(int(quotes_used(compose(scenario(month())))), base + 4)   # m055 · m068 · m069 · m162 - 메모는 세지 않는다
        self.assertEqual(int(quotes_used(compose(scenario(month(quotedMessageIds=['m055', 'm055', 'm068', 'm069', 'm154']))))), base + 3)   # 겹침 하나 · 지면에 없는 원문은 0

    def test_old_text_keeps_the_old_shape(self):
        now = compose(copy.deepcopy(dec.scenario()))
        spec = pages(now, 'tm-story')[0]
        self.assertNotIn('_tmSlots', spec.computed)
        self.assertRegex(spec.corner['payload']['articles'][0]['photoAiCaption'], r'\d+:\d\d (?:아침|낮|저녁|밤)$|^\d\d\.\d\d$')

    def test_ink_text_is_not_drawn_with_another_theme(self):
        with self.assertRaises(c.ComposeError):
            compose(scenario(month()), magazine_theme='garden')


class Counts(unittest.TestCase):
    def test_two_three_four_and_none(self):
        for n, want in ((4, ['tm-opener', 'tm-story', 'tm-story-dark', 'tm-story-pair']), (3, ['tm-opener', 'tm-story', 'tm-story-dark', 'tm-story-pair']), (2, ['tm-opener', 'tm-story', 'tm-story-dark']), (0, [])):
            with self.subTest(n):
                p = month()
                comp = compose(scenario({**p, 'articles': p['articles'][:n]} if n else None))
                self.assertEqual([x.stem for x in comp.pages if x.stem.startswith('tm-')], want)
                self.assertEqual(comp.pages[-1].stem, 'back')

    def test_fourth_takes_the_first_cell_when_the_third_is_missing(self):
        p = month()
        fourth = {**p['articles'][3], 'seq': 2}
        s = soup(compose(scenario({**p, 'articles': [*p['articles'][:2], fourth]})), 'tm-story-pair')
        self.assertEqual(slot(s, '.storyLabel'), [['STORY 03']])
        self.assertEqual(slot(s, '.title'), [['비 온 날의 학교 앞']])

    def test_pair_quote_comes_from_whichever_has_it(self):
        p = month()
        p['articles'][3]['quote'] = p['articles'][2].pop('quote')
        self.assertEqual(slot(soup(compose(scenario(p)), 'tm-story-pair'), 'payload.articles[i].quote.attribution'), [['12.07 — 하준']])

    def test_code_title_is_not_counted_as_ai_text(self):
        kinds = lambda p: [s['kind'] for s in compose(scenario(p)).sentences if s['source'] == 'this_month.headline']  # noqa: E731
        p = month()
        self.assertEqual(kinds(p), ['headline'])
        p['theme'] = {**p['theme'], 'headline': '강', 'headlineLines': ['강'], 'headlineByCode': True}
        self.assertEqual(kinds(p), [])


class Measured(unittest.TestCase):
    """틀의 자리에 실제로 그려 잰다 - 브라우저 하나로 견본마다 한 면."""

    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        cls.tmp = tempfile.TemporaryDirectory()
        cls.work = Path(cls.tmp.name)
        r.prepare_work(cls.work, 'ink')
        cls.play = sync_playwright().start()
        cls.browser = cls.play.chromium.launch()
        cls.page = cls.browser.new_context(viewport=r.VIEWPORT).new_page()
        cls.js = ip._scripts()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.play.stop()
        cls.tmp.cleanup()

    def draw(self, p: dict, stem: str, values=None) -> tuple:
        """(넘친 칸, 그 밖의 검사)."""
        spec = pages(compose(scenario(p), values), stem)[0]
        html = re.sub(r'(src|href)="(?!\.\./)[^"]*\.jpg"', r'\1="../images/none.jpg"', ip.fill_page(spec, T))
        f = self.work / 'pages' / f'{stem}.html'
        f.parent.mkdir(exist_ok=True)
        f.write_text(html, encoding='utf-8')
        self.page.goto(f.as_uri(), wait_until='load')
        self.page.evaluate('document.fonts.ready.then(() => true)')
        over = [x['t'] for x in self.page.evaluate(ip.TM_JS)]
        rest = [x for x in ip.audit_ink(self.page, spec.side, *self.js) if x['k'] in ip.LAYOUT_KINDS]
        return over, [(x['k'], x.get('t')) for x in rest]

    def fits(self, p: dict, stem: str) -> None:
        self.assertEqual(self.draw(p, stem), ([], []))

    def full(self) -> dict:
        """모든 칸이 최대값인 호 - 큰 인용도 가장 긴 줄 수."""
        m, p = limits(), month()
        p['theme'] = {**p['theme'], 'headlineLines': [filler(m['headline'])[:m['headline']]] * 2, 'lead': filler(m['lead'])}
        p['closing'] = filler(m['closing'])
        for n, a in enumerate(p['articles'], 1):
            width, rows = m['title'][n]
            a['titleLines'] = ['가' * width] * rows
            per, count = m['quote'][n]
            a['left'] = filler(m['article'][n][0])
            if n <= 2:
                a['right'] = filler(m['article'][n][1])
            if a.get('quote'):
                body = ' '.join(['가' * (per - 1), *['가' * per] * (count - 2), '가' * (per - 1)])
                a['quote'] = {'messageId': 'x', 'text': body, 'attribution': a['quote']['attribution']}
        return p

    def test_december_fits_without_short_text(self):
        for stem in ('tm-opener', 'tm-story', 'tm-story-dark', 'tm-story-pair'):
            with self.subTest(stem):
                self.fits(month(), stem)

    def test_every_limit_fits_with_long_words(self):
        for stem in ('tm-opener', 'tm-story', 'tm-story-dark', 'tm-story-pair'):
            with self.subTest(stem):
                self.fits(self.full(), stem)

    def test_only_the_overflowing_cell_changes(self):
        p = month()
        p['articles'][0]['left'] = p['articles'][0]['left'] + ' ' + filler(400)
        over, _ = self.draw(p, 'tm-story')
        self.assertEqual(over, ['tm:left'])
        spec = pages(compose(scenario(p)), 'tm-story')[0]
        step = ip.next_step(spec, 0, True, {}, over)
        self.assertEqual(step, {'ink:tmShort:0:left': 1})
        after = pages(compose(scenario(p), step), 'tm-story')[0].computed['tm']
        self.assertEqual([after['bodyParasA'][0]['text'], after['bodyParasB'][0]['text']], [p['articles'][0]['leftShort'], p['articles'][0]['right']])
        self.assertEqual(self.draw(p, 'tm-story', step)[0], [])
        self.assertEqual(ip.next_step(pages(compose(scenario(p), step), 'tm-story')[0], 0, True, step, ['tm:left']), {})   # 짧은 판도 넘치면 더 정할 것이 없다 - 검사가 멈춘다

    def test_pair_page_shortens_one_at_a_time(self):
        p = month()
        for k in (2, 3):
            p['articles'][k]['left'] += ' ' + filler(260)
        values, steps = {}, []
        while True:
            over, _ = self.draw(p, 'tm-story-pair', values)
            step = ip.next_step(pages(compose(scenario(p), values), 'tm-story-pair')[0], 0, bool(over), values, over)
            if not step:
                break
            steps.append(list(step))
            values = {**values, **step}
        self.assertEqual((over, steps[0]), ([], ['ink:tmShort:2:left']))


if __name__ == '__main__':
    unittest.main()
