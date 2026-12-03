"""2.0-X2 실측 고침(ROADMAP r171) - 렌더러 쪽. 합성 재료만(실제 사람 0).

- ② R171-4: 36쪽을 넘을 때만 데이트 아카이브 기사(대표 밖)를 재료가 적은 것부터 기사째 뺀다(⑦) · 다 빼도 넘으면 실패(⑧) · 발행 노트 숫자.
- ④ R171-6: "이번 달 대화에서" 정수 표기("+23").
- ⑤ R171-7: 애착 조합 표제 = 엔진 짝 문장(틀 `.pair`) · AI 표제 칸 비움.
- ⑦ R171-9: 어림짐작 7번 한 줄이 있으면 실린다 · 메시지 수는 지면 0.
"""

from __future__ import annotations

import copy
import re
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

import fixtures as fx  # noqa: E402
import page_plan  # noqa: E402
import render_issue as r  # noqa: E402
from compose import DATE_DROP_TIE_LATER_FIRST, ComposeError, article_material, choose_date_drops, compose_issue  # noqa: E402
from compose20 import signed_delta_text  # noqa: E402
from facts import as_dict  # noqa: E402
from page_plan import BODY_PAGE_CAP, REDUCE_ORDER, plan_pages, reduce_to_cap  # noqa: E402

NAMES = [fx.A, fx.B]
TEMPLATES = r.load_templates()
MATERIALS = {'messages': 120, 'photos': 80, 'dates': 22, 'memos': 4}


def many_dates_scenario(n: int = 18) -> dict:
    """2.0 권 + 데이트 n개(대표 1 · 나머지 기사 하나씩). 9월 3일 · 4일 기사는 사진 1장(재료 적음) - 나머지 3장."""
    sc = fx.m20_scenario('basic')
    arts = []
    for i in range(n):
        day = f'2026-09-{i + 2:02d}'
        photos = 1 if i in (1, 2) else 3
        stops = [fx.stop(0, '13:00', f'장소 {i}', [fx.photo(f'x{i}-{k}') for k in range(photos)], [], '캡션')]
        arts.append(fx.article(day, f'기사 {i}', '연남동', stops, featured=(i == 0)))
    for c in sc['corners']:
        if c['corner_type'] == 'date_archive':
            c['content'] = fx.date_archive(arts)
    return sc


def comp_of(sc: dict):
    return compose_issue(fx.ISSUE_ROW, fx.COUPLE_ROW, NAMES, sc['corners'], MATERIALS)


def note_of(comp) -> dict:
    return as_dict(next(p for p in comp.pages if p.stem == 'note').computed.get('note'))


class DateReduceStep(unittest.TestCase):
    def test_order_has_date_articles_last(self):
        self.assertEqual([k for k, _ in REDUCE_ORDER][-1], 'date_articles')
        red = reduce_to_cap(30, {'photo_break': 0, 'colophon': 1, 'next_month': 1, 'postcards': 1, 'each_day': 0, 'between_us': 0, 'date_articles': 8}, 36)
        self.assertEqual(red.steps, ('next_month', 'postcards', 'date_articles', 'date_articles', 'date_articles'))
        self.assertEqual((red.total, red.over), (36, 0))

    def test_within_cap_no_change(self):
        p = plan_pages(30, 2, date_article_pages=5)
        self.assertEqual((p.date_article_pages, p.reductions), (5, ()))

    def test_39_to_36_drops_least_material_first(self):
        base = comp_of(fx.m20_scenario('basic'))
        self.assertNotIn('dateArticlesDropped', base.report['pagePlan'])   # 36쪽 이하 호는 그대로
        comp = comp_of(many_dates_scenario(22))   # 본지 38쪽 → ③ 다음 달 · ④ 엽서 → ⑦ 기사 1
        plan = comp.report['pagePlan']
        self.assertLessEqual(plan['total'], BODY_PAGE_CAP)
        self.assertIn('date_articles', plan['reductions'])
        self.assertEqual(plan['reductions'], ['next_month', 'postcards', 'date_articles'])
        k = plan['dateArticlesDropped']
        self.assertEqual(k, 1)
        kept = [a['dateId'] for a in as_list(comp)]
        # 재료가 적은 9/3 · 9/4 중(동점) 늦은 9/4가 먼저 빠진다 - DATE_DROP_TIE_LATER_FIRST
        self.assertTrue(DATE_DROP_TIE_LATER_FIRST)
        self.assertNotIn('d-2026-09-04', kept)
        self.assertIn('d-2026-09-03', kept)
        note = note_of(comp)
        self.assertIn(f'데이트 아카이브 — 싣지 않은 데이트 {k}', ' '.join(note['notUsed']))
        self.assertTrue(any(x.startswith('쪽 수에 맞추어 줄인 것 — ') and '데이트 기사' in x for x in note['notUsed']))

    def test_tie_breaker_later_first(self):
        arts = [fx.article(f'2026-09-{d:02d}', 't', None, [fx.stop(0, '13:00', 'p', [fx.photo(f'y{d}')], [], 'c')]) for d in (5, 9, 7)]
        self.assertEqual({article_material(a) for a in arts}, {2})
        self.assertEqual(choose_date_drops(arts, {0: 1, 1: 1, 2: 1}, 2), ['d-2026-09-09', 'd-2026-09-07'])

    def test_fails_when_nothing_left(self):
        with mock.patch.object(page_plan, 'BODY_PAGE_CAP', 12):
            with self.assertRaises(ComposeError):
                comp_of(many_dates_scenario(6))


def as_list(comp) -> list:
    da = next(c for c in [p.corner for p in comp.pages if p.stem == 'da-opener'] if c)
    return [a for a in as_dict(da.get('payload')).get('articles', [])]


class DnaIntegerAndPair(unittest.TestCase):
    def test_signed_delta_text_integer(self):
        self.assertEqual([signed_delta_text(v) for v in (23, -4, 0, 23.0, 6.4, -3.0)], ['+23', '−4', '0', '+23', '+6.4', '−3'])

    def test_pair_label_is_the_headline_and_ai_headline_is_empty(self):
        comp = comp_of(fx.m20_scenario('basic'))
        page = next(p for p in comp.pages if p.stem == 'dna-axes')
        combo = page.corner['payload']['attachmentCombo']
        self.assertEqual(combo['headline'], '')
        self.assertTrue(combo['pairLabel'])
        html = r.fill_page(page, comp.theme, TEMPLATES)
        self.assertIn(combo['pairLabel'], r.output_visible_text(html))


class BusiestDayLine(unittest.TestCase):
    def test_line_shown_and_count_not_on_page(self):
        comp = comp_of(fx.m20_scenario('basic'))
        page = next(p for p in comp.pages if p.stem == 'rough-guess')
        text = r.output_visible_text(r.fill_page(page, comp.theme, TEMPLATES))
        self.assertIn('그날은 이사 얘기가 오갔습니다', text)
        self.assertIsNone(re.search(r'40\s*(건|개|번|통)', text))   # 그날 메시지 수(40)는 지면 0(17-2 양 금지)


if __name__ == '__main__':
    unittest.main()
