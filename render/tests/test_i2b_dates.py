"""I2 나 3부 시험 - ink에 맞춘 데이트 아카이브의 지면과 줄바꿈 묶기(위임 m20-i2b 10 · 11절). 네트워크 0 · Chromium 하나.

재료는 생성 길의 시험(`scripts/ops/i2bDateArchive.test.ts`)이 만든 저장 값 그대로다(`i2b_date_content.json` - 그 시험이 같은지 본다).
길이의 최대값(`src/engine/corners/dateInk.ts`)이 틀의 자리에 들어가는지는 긴 낱말 견본으로 잰다.
실행 (저장소 루트에서): render/.venv/Scripts/python.exe -B -m unittest render.tests.test_i2b_dates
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

import fixtures as fx  # noqa: E402
import ink_december as dec  # noqa: E402
import ink_page as ip  # noqa: E402
import render_issue as r  # noqa: E402
from test_i2b_month import T, compose, month, pages, scenario as month_scenario, slot, soup  # noqa: E402

STORED = json.loads((HERE / 'i2b_date_content.json').read_text(encoding='utf-8'))
ENGINE = HERE.parents[1] / 'src' / 'engine' / 'corners'
RULES = (ENGINE / 'dateInk.ts').read_text(encoding='utf-8')
LIMIT = {n: int(re.search(rf'{n}: LengthLimit = .*?max: (\d+)', RULES).group(1)) for n in ('OPENING_LIMIT', 'CAPTION_LIMIT', 'QUESTION_LIMIT')}
TITLE_MAX = int(re.search(r'DATE_TITLE_LINE = \{ min: \d+, max: (\d+)', (ENGINE / 'monthInk.ts').read_text(encoding='utf-8')).group(1))
LONG = '애니메이션전시장에서 서대문형무소역사관까지 걸어갔습니다. 저녁 10시 40분에는 빨간문북카페앞으로 옮겼습니다. '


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


def stored() -> dict:
    """저장된 값 - 사진 경로만 이 호의 것으로."""
    return json.loads(re.sub(r'"[^"/]+/(?:issue-1/)?(p\d+)\.jpg"', lambda m: json.dumps(fx.dest(f'dec-{m.group(1)}')), json.dumps(STORED, ensure_ascii=False)))


def scenario(p: dict, edition: str = 'ink') -> dict:
    sc = copy.deepcopy(dec.scenario())
    for x in sc['corners']:
        if x['corner_type'] == 'date_archive':
            x['content'] = {k: v for k, v in {**x['content'], 'edition': edition, 'payload': p}.items() if v is not None}
    return sc


def lead_of(p: dict) -> dict:
    return next(a for a in p['articles'] if a['featured'])


class Placed(unittest.TestCase):
    def test_title_opening_caption_questions(self):
        comp = compose(scenario(stored()))
        s = soup(comp, 'da-opener')
        self.assertEqual(slot(s, 'payload.articles[featured].title'), [['놀이공원의 오전에서', '작은 술집의 밤까지']])
        self.assertEqual(s.select_one('[data-slot="@da.lead"]').get_text(), 'AI놀이공원 광장에서 시작해 작은 술집까지, 두 사람은 여섯 곳을 들렀습니다.')
        text = soup(comp, 'da-stops').get_text()
        self.assertIn('AI놀이공원 광장에서 나와 낮 12시 40분에 단지 산책길로 갔습니다. 이곳에서 찍은 사진은 1장입니다.', text)
        close = str(soup(comp, 'da-close'))
        self.assertIn('다 마른 그림을 찾으러 갈 때는 어디에 들러 볼까요?', close)

    def test_captions_are_marked_and_people_text_is_not(self):
        comp = compose(scenario(stored()))
        for stem in ('da-opener', 'da-stops', 'da-night', 'da-close'):
            for p in pages(comp, stem):
                s = BeautifulSoup(ip.fill_page(p, T), 'html.parser')
                for el in s.select('[data-slot=".aiCaption"]'):
                    if el.get_text(strip=True):
                        self.assertEqual(el.find_previous_sibling().get_text(), 'AI')
                for el in s.select('[data-slot^=".userNotes"]'):
                    self.assertNotIn('AI', [x.get_text() for x in el.parent.select('.ai')])

    def test_question_mark_follows_the_writer(self):
        def ai_count(**over) -> int:
            p = stored()
            for q in lead_of(p)['closingQuestions']:
                if q['type'] == 'suggestion':
                    q.update(over)
            return len(re.findall('>AI<', str(soup(compose(scenario(p)), 'da-close'))))
        self.assertEqual(ai_count(source='ai') - ai_count(source='fallback'), 1)

    def test_old_questions_keep_the_old_mark(self):
        p = stored()
        for q in lead_of(p)['closingQuestions']:
            q.pop('source')
        self.assertEqual(str(soup(compose(scenario(p)), 'da-close')), str(soup(compose(scenario(stored())), 'da-close')))

    def test_code_opening_has_no_mark_and_is_not_counted(self):
        p = stored()
        lead_of(p).pop('opening')
        kinds = lambda sc: [x['kind'] for x in compose(sc).sentences if x['source'] == '@da.lead']  # noqa: E731
        s = soup(compose(scenario(p)), 'da-opener')
        self.assertEqual(s.select_one('[data-slot="@da.lead"]').get_text(), '놀이공원 광장에서 시작해 작은 술집까지, 두 사람은 여섯 곳을 거쳤습니다.')
        self.assertEqual((kinds(scenario(p)), kinds(scenario(stored())), kinds(scenario(p, None))), ([], ['dateLead'], ['dateLead']))

    def test_renderer_picks_the_second_date_that_was_written(self):
        p = stored()
        from compose import article_material
        rest = [a for a in p['articles'] if not a['featured'] and not a['recalled']]
        second = min(rest, key=lambda a: (-article_material(a), a['dateOn']))
        self.assertEqual([a['dateId'] for a in p['articles'] if a.get('opening') and not a['featured']], [second['dateId']])


class KeepWhole(unittest.TestCase):
    def test_numbers_and_roman_words_stay_on_one_line(self):
        s = BeautifulSoup('<p style="word-break: break-all">12월 14일 저녁 10시 40분, 사진 34장을 A24 Festival에서 9장째 봤습니다.</p><p style="word-break: keep-all">12월</p>', 'html.parser')
        before = s.get_text()
        ip.keep_whole(s)
        self.assertEqual(s.get_text(), before)
        self.assertEqual([x.get_text() for x in s.select('span')], ['12월', '14일', '10시', '40분', '34장', 'A24', 'Festival', '9장'])

    def test_only_the_four_cells_change(self):
        comp = compose(month_scenario(month()))
        for p in comp.pages:
            html = ip.fill_page(p, T)
            n = html.count('<span style="white-space: nowrap">')
            with self.subTest(p.stem):
                self.assertEqual(n > 0, p.stem in ('tm-story-dark', 'tm-story-pair'))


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

    def problems(self, spec) -> list:
        html = re.sub(r'(src|href)="(?!\.\./)[^"]*\.jpg"', r'\1="../images/none.jpg"', ip.fill_page(spec, T))
        f = self.work / 'pages' / f'{spec.stem}.html'
        f.parent.mkdir(exist_ok=True)
        f.write_text(html, encoding='utf-8')
        self.page.goto(f.as_uri(), wait_until='load')
        self.page.evaluate('document.fonts.ready.then(() => true)')
        return [(x['k'], x.get('t')) for x in ip.audit_ink(self.page, spec.side, *self.js) if x['k'] in ip.LAYOUT_KINDS]

    def full(self) -> dict:
        """메모가 하나도 없고 모든 칸이 최대값인 데이트."""
        p = stored()
        a = lead_of(p)
        a.update(title='가' * TITLE_MAX * 2, titleLines=['가' * TITLE_MAX] * 2, opening=filler(LIMIT['OPENING_LIMIT']))
        for s in a['stops']:
            s.update(userNotes=[], aiCaption=filler(LIMIT['CAPTION_LIMIT']))
        a['closingQuestions'][2]['text'] = (LONG.replace('.', '')[:LIMIT['QUESTION_LIMIT'] - 1]) + '?'
        return p

    def test_every_limit_fits_with_long_words(self):
        for name, p in (('저장된 글', stored()), ('모두 최대', self.full())):
            for spec in compose(scenario(p)).pages:
                if spec.stem.startswith('da-'):
                    with self.subTest(name, stem=spec.stem):
                        self.assertEqual(self.problems(spec), [])


if __name__ == '__main__':
    unittest.main()
