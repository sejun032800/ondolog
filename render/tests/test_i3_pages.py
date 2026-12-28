"""I3 지면 고치기 시험(R224) - 컬러 이모지 글꼴 · 29쪽 04 · 05 · 06 · 25쪽 문장 · 한 지면에 같은 문장 두 번. 네트워크 0 · 글꼴 시험만 브라우저.

렌더된 PDF의 글꼴 이름과 줄 자리(mm)는 보고에 적는다.
"""

from __future__ import annotations

import hashlib
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]

from bs4 import BeautifulSoup  # noqa: E402

import ink_compose as ic  # noqa: E402
import ink_december as dec  # noqa: E402
import ink_page as ip  # noqa: E402
import ink_text as tx  # noqa: E402
import render_issue as r  # noqa: E402
from test_i1_ink import december, filled, page, payload  # noqa: E402
from test_i1e_part2 import at  # noqa: E402

TEMPLATES = r.load_templates(ip.INK_PAGES_DIR)
FONT = ip.INK_DIR / 'fonts' / 'NotoColorEmoji.woff2'


def rough(reply=None, emoji=None, tweak=None):
    sc = dec.scenario()
    p = payload(sc, 'rough_guess')
    items = {x['no']: x for x in p['items']}
    for n in (4, 6):
        items[n].pop('text', None)
    if reply:
        items[4]['a']['value'], items[4]['b']['value'] = reply
    if emoji:
        p['emojiMessages'] = {'a': emoji[0], 'b': emoji[1]}
    if tweak:
        tweak(p)
    return filled(december(sc), 'rough-guess-measured')


class EmojiFont(unittest.TestCase):
    def test_font_file_and_license(self):
        """다음 디자인 판을 통째로 바꿀 때 이 글꼴이 빠지면 떨어진다(ink/CHANGES.md)."""
        self.assertEqual((FONT.stat().st_size, hashlib.sha256(FONT.read_bytes()).hexdigest()), (1_999_420, '138d4015116a588597948a5e78764c70c5505261b63623f5e90231652e53595b'))
        self.assertIn('SIL Open Font License', (FONT.parent / 'LICENSES' / 'NotoColorEmoji_OFL.txt').read_text(encoding='utf-8'))
        css = (ip.INK_DIR / 'fonts-ink.css').read_text(encoding='utf-8')
        self.assertEqual(len(re.findall(r'font-family:"Noto Color Emoji";[^}]*url\(fonts/NotoColorEmoji\.woff2\)', css)), 1)
        self.assertIn('NotoColorEmoji.woff2', (ip.INK_DIR / 'CHANGES.md').read_text(encoding='utf-8'))
        self.assertIn('NotoColorEmoji.woff2', (ip.INK_DIR / 'ASSETS.md').read_text(encoding='utf-8'))

    def test_only_pages_with_emoji_change(self):
        for spec in december().pages:
            self.assertNotIn(tx.EMOJI_FONT, ip.fill_page(spec, TEMPLATES), spec.stem)
        html = '<body><p style="font-family: \'KoPub Batang\', serif">가 😋</p><svg><text font-family="Saira Semi Condensed, Pretendard">1</text></svg></body>'
        soup = BeautifulSoup(html, 'html.parser')
        self.assertTrue(tx.add_emoji_font(soup))
        self.assertEqual(soup.p['style'], "font-family: 'KoPub Batang', 'Noto Color Emoji', serif")   # 넓은 이름 바로 앞
        self.assertEqual(soup.find('text')['font-family'], 'Saira Semi Condensed, Pretendard, Noto Color Emoji')
        once = str(soup)
        tx.add_emoji_font(soup)
        self.assertEqual(str(soup), once)
        for plain in ('숫자 0123 # * ♡ → ▲▼ — ·', 'ㅋㅋ ㅠㅠ'):
            self.assertFalse(tx.add_emoji_font(BeautifulSoup(f'<body><p style="font-family: serif">{plain}</p></body>', 'html.parser')), plain)

    def draw(self, *texts):
        fams = ("'KoPub Batang', serif", 'Pretendard, sans-serif')
        rows = ''.join(f'<p style="font-family: {f}; font-size: 9pt; line-height: 1.7; margin: 0; font-weight: 500">{t}</p>' for f in fams for t in texts)
        soup = BeautifulSoup(f'<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="{(ip.INK_DIR / "fonts-ink.css").as_uri()}"></head><body>{rows}</body></html>', 'html.parser')
        tx.add_emoji_font(soup)
        from playwright.sync_api import sync_playwright
        from garden_page import leak_check
        with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
            f = Path(d) / 'a.html'
            f.write_text(str(soup), encoding='utf-8')
            b = p.chromium.launch()
            try:
                pg = b.new_page()
                pg.goto(f.as_uri())
                pg.evaluate('document.fonts.ready.then(() => true)')
                heights = pg.evaluate("() => [...document.querySelectorAll('p')].map(e => e.getBoundingClientRect().height)")
                fonts = leak_check(pg)
                return fonts, heights, tx.missing_glyphs(pg) if fonts['leaks'] else []
            finally:
                b.close()

    def test_every_kind_of_emoji_and_line_height(self):
        fonts, heights, _ = self.draw('이모지가 없는 줄', '웃는 😋', '꾸밈 ❤️ ❄️ ☀️', '이어 붙인 👨‍👩‍👧', '피부색 👍🏻', '국기 🇰🇷', '전화 ☎ 웃음 ☺')
        self.assertEqual(fonts['leaks'], [])
        self.assertIn(tx.EMOJI_FONT, fonts['used'])
        self.assertEqual(len({round(h, 2) for h in heights}), 1)   # 이모지가 있는 줄도 높이가 같다

    def test_missing_glyph_is_named(self):
        fonts, _h, chars = self.draw('글꼴에 없는 글자 ༼ 와 😋')
        self.assertTrue(fonts['leaks'])
        self.assertEqual(chars, ['༼ U+0F3C'])
        audit = {'originalClipped': [], 'originalOverset': [], 'blocked': [{'n': 5, 'stem': 'da-stops', 'k': 'leak', 'chars': chars}]}
        self.assertIn('5쪽 da-stops leak - 글꼴에 없는 글자 ༼ U+0F3C', r.gate_failure(audit, 'x'))

    def test_system_emoji_font_still_leaks(self):
        """글꼴 이름을 붙이지 않은 지면의 이모지는 지금처럼 걸린다."""
        from playwright.sync_api import sync_playwright
        from garden_page import leak_check
        with sync_playwright() as p:
            b = p.chromium.launch()
            try:
                pg = b.new_page()
                pg.set_content('<body style="font-family: serif">😋</body>')
                self.assertTrue(leak_check(pg)['leaks'])
            finally:
                b.close()


class Page29(unittest.TestCase):
    def test_reply_result_is_two_lines(self):
        for reply, want in (((120, 360), '세준님 답장이 조금 더 빠릅니다\n중앙값 2분 · 6분'), ((360, 120), '서영님 답장이 조금 더 빠릅니다\n중앙값 6분 · 2분'),
                            ((170, 185), '두 사람 비슷합니다\n중앙값 3분'), ((149, 151), '세준님 답장이 조금 더 빠릅니다\n중앙값 2분 · 3분'),
                            ((45, 300), '세준님 답장이 조금 더 빠릅니다\n중앙값 1분 미만 · 5분'), ((45, 10), '두 사람 비슷합니다\n중앙값 1분 미만')):
            self.assertEqual(at(rough(reply), 'p29.041'), want, reply)

    def test_first_word_line(self):
        self.assertEqual(at(rough(), 'p29.044'), '여섯 시간 쉰 뒤 먼저 말을 건 쪽을 셌습니다.')

    def test_first_word_result(self):
        def first(a, b, similar):
            def f(p):
                x = next(x for x in p['items'] if x['no'] == 5)
                x.update(similar=similar, line='비슷합니다' if similar else f"먼저 말을 거는 쪽 — {'세준' if a >= b else '서영'}님")
                x['a']['value'], x['b']['value'] = a, b
            return f
        for a, b, similar, want in ((62, 38, False, '세준님 62 : 서영님 38'), (38, 62, False, '서영님 62 : 세준님 38'), (100, 0, False, '세준님 100 : 서영님 0'),
                                    (52, 48, True, '두 사람 비슷합니다 — 52 : 48'), (48, 52, True, '두 사람 비슷합니다 — 48 : 52')):
            s = rough(tweak=first(a, b, similar))
            self.assertEqual(at(s, 'p29.045'), want)
            self.assertEqual([at(s, x) for x in ('p29.019', 'p29.020', 'p29.021', 'p29.022')], ['05 먼저 말 건 쪽 · 세준', str(a), '05 먼저 말 건 쪽 · 서영', str(b)])

    def test_similar_emoji_follows_the_bars(self):
        s = rough(emoji=(10, 11))
        self.assertEqual([at(s, x) for x in ('p29.024', 'p29.026')], ['52', '48'])

    def test_emoji_share(self):
        self.assertEqual(ic.ROUGH_SIMILAR, int(re.search(r'similarPercentPoints: (\d+)', (HERE.parents[1] / 'src/engine/roughGuess.ts').read_text(encoding='utf-8')).group(1)))
        for emoji, want in (((5, 9), '서영님 64 : 세준님 36'), ((9, 5), '세준님 64 : 서영님 36'), ((5, 0), '세준님 100 : 서영님 0'), ((10, 11), '두 사람 비슷합니다 — 52 : 48'), ((11, 10), '두 사람 비슷합니다 — 52 : 48')):
            s = rough(emoji=emoji)
            self.assertEqual((at(s, 'p29.049'), at(s, 'p29.048')), (want, '이모지가 든 메시지를 나눠 셌습니다.'))
        s = rough(emoji=(5, 9))
        self.assertEqual([at(s, x) for x in ('p29.023', 'p29.024', 'p29.025', 'p29.026')], ['06 이모지 · 서영', '64', '06 이모지 · 세준', '36'])
        self.assertIn('04–07을 함께 실었습니다', at(s, 'p29.010'))

    def test_too_few_emoji_drop_the_item(self):
        for emoji in ((0, 0), (1, 3), (4, 0)):
            s = rough(emoji=emoji)
            text = s.body.get_text(' ')
            self.assertNotIn('이모지', text)
            self.assertNotIn('06', text)
            self.assertIn('04 · 05 · 07을 실었습니다', text)
            self.assertIn('실제 대화에서 센 04 · 05 · 07은 이쪽에', text)
        self.assertIn('06', rough(emoji=(5, 0)).body.get_text(' '))

    def test_old_issue_keeps_the_stored_ratio(self):
        def ratio(p):
            x = next(x for x in p['items'] if x['no'] == 6)
            x.update(similar=True)
            x['a']['value'], x['b']['value'] = 4, 7   # 막대는 큰 쪽부터라 결과도 큰 쪽부터
        s = rough(tweak=ratio)
        self.assertEqual((at(s, 'p29.048'), at(s, 'p29.049')), ('두 사람이 보낸 이모지를 나눠 셌습니다.', '두 사람 비슷합니다 — 7 : 4'))


class Repeats(unittest.TestCase):
    def league(self, *lines):
        sc = dec.scenario()
        p = payload(sc, 'league_monthly')
        base = p['statChanges'][0]
        p['statChanges'] = [{**base, 'explanation': x} for x in lines]
        return december(sc)

    def test_the_same_ai_sentence_is_printed_once(self):
        a, b = '답장 간격이 짧아졌습니다. 주고받기가 늘었습니다.', '먼저 말을 건 비율이 올랐습니다.'
        comp = self.league(a, a, b)
        self.assertEqual([c['explanation'] for c in page(comp, 'league-report').corner['payload']['statChanges']], [a, b])
        text = filled(self.league(a, b + ' 주고받기가 늘었습니다.'), 'league-report').body.get_text(' ')
        self.assertEqual((text.count('주고받기가 늘었습니다.'), text.count(b)), (1, 1))

    def run_on(self, *blocks, template='<p></p>', originals=(), payload_=None):
        soup = BeautifulSoup('<body>' + ''.join(f'<div>{x}</div>' for x in blocks) + '</body>', 'html.parser')
        return tx.drop_repeats(soup, template, list(originals), payload_ or {}), soup.get_text('|')

    def test_code_sentence_twice_is_caught(self):
        s = '한 달 중앙값은 세 분입니다.'
        self.assertEqual(self.run_on(s, s)[0], [s])
        self.assertEqual(self.run_on('한 달 중앙값은<br/>세 분입니다.', s)[0], [s])   # 줄바꿈이 달라도 같은 문장
        self.assertEqual(self.run_on(s, s, template=f'<p data-const="1">{s}</p>')[0], [])   # 틀의 고정 글자
        self.assertEqual(self.run_on(s, s, originals=[f'가 {s} 나'])[0], [])   # 두 사람이 똑같이 쓴 원문
        self.assertEqual(self.run_on('두 사람 비슷합니다', '두 사람 비슷합니다', '세준', '세준', '12', '12')[0], [])
        mark = '<span class="ai">AI</span>'   # AI 표시 바로 뒤의 문장도 저장된 문장으로 알아본다
        self.assertEqual(self.run_on(mark + s, mark + s, payload_={'x': s}), ([], f'AI|{s}|AI|'))
        left, text = self.run_on(s, f'첫 문장입니다. {s} 끝 문장입니다.', payload_={'x': s})
        self.assertEqual((left, text), ([], f'{s}|첫 문장입니다. 끝 문장입니다.'))
        with self.assertRaisesRegex(ip.InkError, '같은 문장이 두 번'):
            spec = page(december(), 'rough-guess-measured')
            spec.computed['sid']['p29.045'] = spec.computed['sid']['p29.049'] = '코드가 두 번 적은 문장입니다.'
            ip.fill_page(spec, TEMPLATES)


if __name__ == '__main__':
    unittest.main()
