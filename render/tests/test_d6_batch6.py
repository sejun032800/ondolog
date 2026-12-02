"""2.0-D6 디자인 묶음 6(v2.1.0) 반입 - 판권과 정오 2면(R170-5) · 리그 1면 ▲▼ 글자(R170-4). 합성 재료만(실제 사람 0).

- 판권: 정오 있음 = 판권 `two` + 정오 `list`(고정 2면) · 정오 없음 = `one` 1면 · 쪽 수 맞춤의 판권 여백 = `two` + 정오 `none`.
  채움 순서 = 사진 한 장 → 판권 여백 · 줄이는 순서 ② 판권 2 → 1. 정오 최악(5줄 · 어디 40자 · 글 200자)은 지면 검사 0 · 그보다 길면 실패(자르기 0).
- ▲▼: 저장된 `current.cards[].statDeltas`(지난 호 대비 정수) → "▲n" · "▼n" · 0 / 값 없음 = 빈 값(칸째 빠짐).
"""

from __future__ import annotations

import copy
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

import fixtures as fx  # noqa: E402
import league20  # noqa: E402
import render_issue as r  # noqa: E402
from compose import compose_issue, choose_variant  # noqa: E402
from page_plan import plan_pages, reduce_to_cap  # noqa: E402

TEMPLATES = r.load_templates()
NAMES = [fx.A, fx.B]
NO_ERRATA = '이번 호에서 바로잡을 내용은 없습니다'


def comp_of(sc):
    return compose_issue(fx.ISSUE_ROW, fx.COUPLE_ROW, NAMES, sc['corners'], None)


def with_errata(sc, errata):
    sc = copy.deepcopy(sc)
    appx = next(c for c in sc['corners'] if c['corner_type'] == 'appendix')['content']['payload']
    appx['colophon']['errata'] = errata
    return sc


def stems(comp):
    return [p.stem for p in comp.pages]


def text(comp, stem):
    return r.output_visible_text(r.fill_page(next(p for p in comp.pages if p.stem == stem), comp.theme, TEMPLATES))


def render_findings(comp, wanted):
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp) / 'work'
        r.prepare_work(work)
        files = r.build_pages(comp, TEMPLATES, work, fx.ISSUE_ROW, lambda d: fx.png(1200, 1600))
        idx = [i for i, p in enumerate(comp.pages) if p.stem in wanted]
        return [x['findings'] for x in r.render_pages([files[i] for i in idx])]


ONE = [{'where': '8월호 14쪽 · 데이트 아카이브', 'text': '"연남동 카페 오월"은 "연남동 카페 오월길"이 맞습니다.'}]
WORST = [{'where': ('가' * 9 + ' ') * 4, 'text': ('정정 문장 ' * 40)[:200]} for _ in range(5)]


class ColophonTwoPages(unittest.TestCase):
    def test_no_errata_no_margin_is_one_page(self):
        comp = comp_of(fx.m20_scenario(photo_breaks=2, next_month=False))   # 본지 20쪽 - 채울 면 0
        self.assertEqual((comp.report['pagePlan']['total'], comp.report['pagePlan']['colophonSplit']), (20, False))
        self.assertEqual(stems(comp).count('colophon'), 1)
        self.assertNotIn('colophon-errata', stems(comp))
        col = next(p for p in comp.pages if p.stem == 'colophon')
        self.assertEqual(choose_variant(col, frozenset({'one', 'two'}), None), 'one')
        self.assertIn('설정 › 문의', text(comp, 'colophon'))           # 창구는 판권 면
        self.assertNotIn('다음 쪽에 있습니다', text(comp, 'colophon'))

    def test_errata_is_always_two_pages_list(self):
        comp = comp_of(with_errata(fx.m20_scenario(), ONE))
        self.assertEqual(stems(comp)[stems(comp).index('colophon'):stems(comp).index('colophon') + 2], ['colophon', 'colophon-errata'])
        col, err = (next(p for p in comp.pages if p.stem == s) for s in ('colophon', 'colophon-errata'))
        self.assertEqual(choose_variant(col, frozenset({'one', 'two'}), None), 'two')
        self.assertEqual(choose_variant(err, frozenset({'list', 'none'}), None), 'list')
        self.assertIn('정오와 정정 창구는 다음 쪽에 있습니다', text(comp, 'colophon'))
        t = text(comp, 'colophon-errata')
        self.assertIn('"연남동 카페 오월"은 "연남동 카페 오월길"이 맞습니다.', t)
        self.assertNotIn(NO_ERRATA, t)
        self.assertIn('설정 › 문의', t)                                   # 창구는 정오 면
        self.assertFalse(comp.report['pagePlan']['colophonSplit'])          # 고정 2면 - 채움 면이 아니다
        self.assertEqual(r.output_promise_violations('colophon-errata', r.fill_page(err, comp.theme, TEMPLATES)), [])

    def test_margin_page_is_two_pages_none(self):
        # 사진 한 장 후보 0 → 4의 배수까지 모자란 면을 판권 여백이 채운다(채움 순서: 사진 한 장 → 판권 여백)
        for pb in (0, 1, 2):
            comp = comp_of(fx.m20_scenario(photo_breaks=pb))
            plan = comp.report['pagePlan']
            if not plan['colophonSplit']:
                continue
            self.assertEqual(plan['photoBreaks'], pb)                     # 사진을 먼저 다 쓴 뒤
            err = next(p for p in comp.pages if p.stem == 'colophon-errata')
            self.assertEqual(choose_variant(err, frozenset({'list', 'none'}), None), 'none')
            self.assertIn(NO_ERRATA, text(comp, 'colophon-errata'))
            self.assertEqual((plan['total'] + plan['short']) % 4, 0)
            return
        self.fail('판권 여백을 쓰는 견본이 없다')

    def test_plan_fill_and_reduce_order(self):
        p = plan_pages(22, 1)                        # 2면 모자람 - 사진 한 장 1 → 판권 여백 1
        self.assertEqual((p.photo_breaks, p.colophon_split, p.total, p.short), (1, True, 24, 0))
        p = plan_pages(22, 1, colophon_split_ok=False)   # 정오가 있는 호(이미 2면) - 채움 면 없음
        self.assertEqual((p.photo_breaks, p.colophon_split, p.total, p.short), (1, False, 23, 1))
        red = reduce_to_cap(30, {'photo_break': 2, 'colophon': 2, 'next_month': 1, 'postcards': 1}, 33)
        self.assertEqual(red.steps, ('photo_break', 'photo_break', 'colophon'))   # ① 사진 2 → 0 · ② 판권 2 → 1
        self.assertEqual(red.parts['colophon'], 1)

    def test_errata_worst_fits_and_longer_fails_without_cutting(self):
        comp = comp_of(with_errata(fx.m20_scenario(), WORST))
        self.assertEqual(render_findings(comp, ('colophon', 'colophon-errata')), [[], []])
        longer = WORST + WORST[:3]                    # 8줄 - 판면을 넘는다 → 지면 검사가 잡는다(자르지 않음)
        comp = comp_of(with_errata(fx.m20_scenario(), longer))
        self.assertEqual(len(next(p for p in comp.pages if p.stem == 'colophon-errata').corner['payload']['errata']), 8)
        self.assertTrue(any(render_findings(comp, ('colophon-errata',))[0]))


class LeagueDeltaText(unittest.TestCase):
    def test_delta_text(self):
        self.assertEqual([league20.delta_text(x) for x in (3, -2, 0, None, True, 1.5, '3')], ['▲3', '▼2', '', '', '', '', ''])

    def test_board_shows_only_nonzero_deltas(self):
        comp = comp_of(fx.m20_scenario(league='deltas'))
        board = next(p for p in comp.pages if p.stem == 'league-board')
        a, b = board.corner['payload']['current']['cards']
        self.assertEqual((a['statDeltas']['pus'], a['statDeltas']['emp']), ('▲3', '▼2'))
        self.assertEqual({v for k, v in a['statDeltas'].items() if k not in ('pus', 'emp')} | set(b['statDeltas'].values()), {''})
        html = r.fill_page(board, comp.theme, TEMPLATES)
        self.assertEqual(html.count('class="dl"'), 2)   # 0 · 빈 값은 칸째 빠짐
        t = r.output_visible_text(html)
        self.assertIn('▲3', t)
        self.assertIn('▼2', t)
        self.assertNotIn('▲0', t)

    def test_first_issue_has_no_delta_cell(self):
        comp = comp_of(fx.m20_scenario(league='four'))
        self.assertEqual(r.fill_page(next(p for p in comp.pages if p.stem == 'league-board'), comp.theme, TEMPLATES).count('class="dl"'), 0)


if __name__ == '__main__':
    unittest.main()
