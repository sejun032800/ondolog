"""2.0-P 정리 묶음(ROADMAP r172) - 렌더러 쪽. 합성 재료만(실제 사람 0). 측정 시험만 브라우저를 띄운다(작업 폴더는 임시 폴더).

- ② R172-3: 데이트 아카이브 첫 문장(`@da.lead`) - 지역이 `DA_LEAD_REGION_LIST_MAX`(4)곳을 넘으면 `수원 · 강릉 등 24곳` 꼴 결정론 요약
  (앞 지역 = 그달 데이트가 많은 순, 같으면 먼저 간 순) · 4곳 이하면 지금 문장 그대로 · "등 N곳"은 사실 대조 · Chromium 실측(넘침 0).
- ③ R172-4: 이달의 우리 소기사 변형 = 엔진과 같은 표(`tm_article_caps.json`) · 변형마다 상한 글자 수가 틀 본문 상자에 들어가는지 Chromium 실측.
  R173-1 - 상한 75 · 120 · 250(한 단 2 · 3 · 4편 모두) · 긴 낱말 견본을 더함.
- ④ R172-5: 발행 노트 고정 문구 "두 사람" · 로컬 권 27 지면 전체에 "두 분" 0.
"""

from __future__ import annotations

import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

import compose as c  # noqa: E402
import fixtures as fx  # noqa: E402
import local_volumes as lv  # noqa: E402
import render_issue as r  # noqa: E402
from compose import (DA_LEAD_REGION_LIST_MAX, DA_LEAD_REGION_NAME_BASIS, DA_LEAD_REGION_TIE_EARLIER_FIRST, DA_LEAD_SUMMARY_HEAD,  # noqa: E402
                     NOTE_AI_NOTICE, compose_issue, lead_region_order, lead_text, lead_where, this_month_layout, tm_grid_variant)
from facts import as_dict  # noqa: E402

TEMPLATES = r.load_templates()
NAMES = [fx.A, fx.B]
MATERIALS = {'messages': 120, 'photos': 80, 'dates': 22, 'memos': 4}
SHARED = json.loads((HERE / 'tm_article_caps.json').read_text(encoding='utf-8'))


def comp_of(sc: dict, theme: str = 'basic'):
    return compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': theme}, NAMES, sc['corners'], sc.get('materials', MATERIALS))


def opener(comp):
    return next(p for p in comp.pages if p.stem == 'da-opener')


def regions_scenario(region_of_day: list, materials_low: tuple = ()) -> dict:
    """2.0 권 + 데이트 하나씩(9월 2일부터 하루씩) - 지역은 `region_of_day` 순서. `materials_low` 순번은 사진 1장(재료 적음) · 나머지 3장."""
    sc = fx.m20_scenario('basic')
    arts = []
    for i, region in enumerate(region_of_day):
        photos = 1 if i in materials_low else 3
        stops = [fx.stop(0, '13:00', f'장소 {i}', [fx.photo(f'r{i}-{k}') for k in range(photos)], [], '캡션')]
        arts.append(fx.article(f'2026-09-{i + 2:02d}', f'기사 {i}', region, stops, featured=(i == 0)))
    first_visit = list(dict.fromkeys(region_of_day))
    for row in sc['corners']:
        if row['corner_type'] == 'date_archive':
            row['content'] = fx.date_archive(arts, regions=first_visit)
    return sc


# ---------------------------------------------------------------------------
# ② 데이트 아카이브 첫 문장 지역 요약
# ---------------------------------------------------------------------------

class LeadSummaryRule(unittest.TestCase):
    def test_constants(self):
        self.assertEqual((DA_LEAD_REGION_LIST_MAX, DA_LEAD_REGION_NAME_BASIS, DA_LEAD_SUMMARY_HEAD, DA_LEAD_REGION_TIE_EARLIER_FIRST), (4, 6, 2, True))

    def test_up_to_n_regions_is_the_current_sentence(self):
        # 4곳 이하 - 지금과 같은 글자(84-h 꼴 그대로)
        self.assertEqual(lead_where(['연남동', '성수동'], 5), '연남동, 성수동, 5곳')
        self.assertEqual(lead_where(['가', '나', '다', '라'], 9, ['라', '다', '나', '가']), '가, 나, 다, 라, 9곳')
        self.assertEqual(lead_where(['연남동'], 0), '')   # 장소 0이면 지역도 뺀다(84-h)
        self.assertEqual(lead_text('9월', 3, ['연남동', '성수동'], 5, 9, 3),
                         '9월에 두 사람이 함께 보낸 날은 3번이었습니다. 연남동, 성수동, 5곳을 거치며 남긴 9장의 사진과 3개의 메모를 그대로 실었습니다.')

    def test_over_n_is_summarised(self):
        regions = [f'동네{i}' for i in range(24)]
        self.assertEqual(lead_where(regions, 43, ['수원', '강릉'] + regions[2:]), '수원 · 강릉 등 24곳')
        self.assertEqual(lead_text('9월', 24, regions, 43, 0, 0, ['수원', '강릉']),
                         '9월에 두 사람이 함께 보낸 날은 24번이었습니다. 수원 · 강릉 등 24곳을 거쳤습니다.')
        five = ['가', '나', '다', '라', '마']
        self.assertEqual(lead_where(five, 7), '가 · 나 등 5곳')   # 순서를 안 주면 요약 목록 순

    def test_order_most_dates_first_then_earliest(self):
        arts = [{'region': r_, 'dateOn': d} for r_, d in (('서촌', '2026-09-05'), ('망원', '2026-09-09'), ('북촌', '2026-09-03'),
                                                          ('망원', '2026-09-12'), ('을지로', '2026-09-01'), ('을지로', '2026-09-20'))]
        # 망원 2(첫 9/9) · 을지로 2(첫 9/1) → 을지로 먼저 · 1번씩인 북촌(9/3) · 서촌(9/5)
        self.assertEqual(lead_region_order(['서촌', '망원', '북촌', '을지로'], arts), ['을지로', '망원', '북촌', '서촌'])
        # 재소환 기사는 세지 않는다 · 지역 없는 기사도
        arts2 = arts + [{'region': '서촌', 'dateOn': '2025-09-01', 'recalled': True}, {'region': None, 'dateOn': '2026-09-02'}]
        self.assertEqual(lead_region_order(['서촌', '망원', '북촌', '을지로'], arts2), ['을지로', '망원', '북촌', '서촌'])

    def test_tie_rule_is_the_constant(self):
        arts = [{'region': '나', 'dateOn': '2026-09-08'}, {'region': '가', 'dateOn': '2026-09-02'}]
        self.assertEqual(lead_region_order(['나', '가'], arts), ['가', '나'])   # 같으면 먼저 간 순
        with mock.patch.object(c, 'DA_LEAD_REGION_TIE_EARLIER_FIRST', False):
            self.assertEqual(c.lead_region_order(['나', '가'], arts), ['나', '가'])

    def test_compose_summary_and_fact_check(self):
        days = ['망원', '을지로', '망원', '서촌', '북촌', '인천', '을지로', '망원']
        comp = comp_of(regions_scenario(days))
        lead = opener(comp).computed['da']['lead']
        self.assertIn('망원 · 을지로 등 5곳을 거치며', lead)
        self.assertEqual(comp.report['facts']['regionCount'], 5)
        # 사실 대조(local_volumes.facts_check) - 맞으면 어긋남 0, 숫자를 틀리게 바꾸면 걸린다
        htmls = [r.fill_page(p, comp.theme, TEMPLATES) for p in comp.pages]
        self.assertEqual([x for x in lv.facts_check(comp, htmls) if '지역 요약' in x], [])
        i = comp.pages.index(opener(comp))
        htmls[i] = htmls[i].replace('등 5곳', '등 6곳')
        self.assertTrue(any('첫 문장 지역 요약 6곳 != 지역 수 5' in x for x in lv.facts_check(comp, htmls)))

    def test_seed_months_unchanged(self):
        # 로컬 권 27 - 지역이 4곳 이하라 지금 문장 그대로(요약 꼴 0)
        for name, build in lv.VOLUMES:
            sc = build()
            comp = compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': sc['theme']}, NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))
            da = [p for p in comp.pages if p.stem == 'da-opener']
            if da:
                self.assertNotIn(' 등 ', da[0].computed['da']['lead'], name)

    def test_dropped_articles_still_count_for_order(self):
        # R171-4 ⑦로 9월 4일 기사(망원 - 재료 적음 · 늦은 날)가 빠져도, 그달 데이트 수는 뺀 기사까지 센다(망원 2 · 서촌 2 → 먼저 간 망원)
        days = ['연남'] + ['망원', '망원'] + [f'동네{i}' for i in range(17)] + ['서촌', '서촌']
        comp = comp_of(regions_scenario(days, materials_low=(1, 2)))
        self.assertEqual(comp.report['pagePlan'].get('dateArticlesDropped'), 1)
        self.assertNotIn('2026-09-04', [a['dateOn'] for a in opener(comp).corner['payload']['articles']])
        self.assertIn('망원 · 서촌 등 20곳', opener(comp).computed['da']['lead'])


class LeadBoxMeasured(unittest.TestCase):
    """`@da.lead` 상자(clamp2 · 43px)를 렌더 PC Chromium으로 잰다 - 테마 6종. 가장 긴 지역 이름 기준(6자) N곳 + 나머지 숫자 최대 자리가
    두 줄에 들어가고(넘침 0) N+1곳은 넘친다(N이 최대) · 요약 문장도 들어간다. 기준(6자)보다 긴 이름은 보장 밖(10자 이름 둘 요약은 넘침 - 잴 때 확인)."""

    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        name = '가' * DA_LEAD_REGION_NAME_BASIS
        cases = {
            'n': lead_text('12월', 31, [name] * DA_LEAD_REGION_LIST_MAX, 999, 999, 999),
            'n+1-unsummarised': lead_text('12월', 31, [name] * DA_LEAD_REGION_LIST_MAX + [name], 999, 999, 999).replace(
                lead_where([name] * 5, 999), ''.join(x + ', ' for x in [name] * 5) + '999곳'),
            'summary': lead_text('12월', 31, [name] * 99, 999, 999, 999),   # 요약 = 기준 길이 이름 둘 + 등 99곳
        }
        assert ' 등 99곳' in cases['summary'] and ' 등 ' not in cases['n+1-unsummarised']
        js = """() => { const e = document.querySelector('[data-slot="@da.lead"]'); return [e.clientHeight, e.scrollHeight]; }"""
        cls.got = {}
        with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
            work = Path(d)
            r.prepare_work(work)
            b = p.chromium.launch()
            try:
                page = b.new_context(viewport=r.VIEWPORT).new_page()
                for theme in c.THEMES:
                    comp = comp_of(fx.m20_scenario(theme), theme)
                    base = opener(comp)
                    for key, lead in cases.items():
                        spec = copy.deepcopy(base)
                        spec.computed['da']['lead'] = lead
                        f = work / 'pages' / '_lead.html'
                        f.write_text(r.fill_page(spec, comp.theme, TEMPLATES), encoding='utf-8', newline='\n')
                        page.goto(f.as_uri(), wait_until='networkidle')
                        page.evaluate('document.fonts.ready.then(() => true)')
                        cls.got[(theme, key)] = page.evaluate(js)
            finally:
                b.close()

    def test_box_is_two_lines(self):
        for theme in c.THEMES:
            self.assertEqual(self.got[(theme, 'n')][0], 43, theme)

    def test_n_regions_of_the_longest_name_fit(self):
        for theme in c.THEMES:
            client, scroll = self.got[(theme, 'n')]
            self.assertLessEqual(scroll, client, theme)

    def test_n_plus_one_would_overflow(self):
        for theme in c.THEMES:
            client, scroll = self.got[(theme, 'n+1-unsummarised')]
            self.assertGreater(scroll, client, theme)

    def test_summary_fits(self):
        for theme in c.THEMES:
            client, scroll = self.got[(theme, 'summary')]
            self.assertLessEqual(scroll, client, theme)


# ---------------------------------------------------------------------------
# ③ 이달의 우리 소기사 변형 · 상한
# ---------------------------------------------------------------------------

def tm_articles(n: int, photo_at: list) -> list:
    return [{'evidence': ([{'type': 'date', 'dateId': 'd'}, {'type': 'photo', 'photoId': 'p', 'photoPath': f'x/p{i}.png'}]
                          if i in photo_at else [{'type': 'message', 'messageId': 'm'}])} for i in range(n)]


class TmVariantSameTable(unittest.TestCase):
    def test_cases_match_the_shared_table(self):
        for case in SHARED['cases']:
            self.assertEqual(this_month_layout(tm_articles(case['articles'], case['photoAt'])), case['variant'], case)

    def test_grid_is_what_choose_variant_picks(self):
        sc = fx.m20_scenario('basic')
        comp = comp_of(sc)
        page = next(p for p in comp.pages if p.stem == 'tm-articles')
        n = len(page.corner['payload']['articles'])
        self.assertEqual(c.choose_variant(page, frozenset({'grid-2', 'grid-3', 'grid-4'}), None), tm_grid_variant(n))
        # 저장된 content(근거가 아직 한 줄로 바뀌기 전)로 계산 - 이 견본은 사진 근거 소기사가 있어 격자
        stored = next(row for row in sc['corners'] if row['corner_type'] == 'this_month')['content']['payload']['articles']
        self.assertEqual(this_month_layout(stored), 'photo-' + tm_grid_variant(n))

    def test_caps_table(self):
        self.assertEqual(SHARED['caps'], {'photo-grid-2': 120, 'photo-grid-3': 75, 'photo-grid-4': 120, 'single': 250})


# 실측 견본 글 - 공백 있는 합니다체 문장. ① 짧은 낱말 ② 2.0-X 실측 원문 꼴(날짜 · 시각 · 장소 - 이 코너 실제 응답의 꼴) ③ 긴 낱말(R173-1).
# 재어 본 수용(테마 6종 같음 · 2026-12-03 렌더 PC): 사진 3편 격자 ① 85 ② 95 ③ 77 · 사진 2 · 4편 ① 131 ② 150 ③ 125 ·
# 한 단 2 · 3편 ① 267 ② 301 ③ 253 · 한 단 4편 ① 299 ② 335 ③ 282. 가장 좁은 ③ 기준으로 R173-1 표 75 · 120 · 250(2~3자 여유).
BODY_SOURCES = ('연남동 골목에서 오래 걸었습니다. 비가 그친 뒤라 길이 조용했습니다. ',
                '9월 13일 토요일에는 오전 11시 성수동 카페 모퉁이, 낮 1시 10분 서울숲, 저녁 5시 30분 뚝섬 저녁집을 들렀습니다. ',
                '성수동에서 전시회를 관람하고 근처 카페에서 이야기를 나누었습니다. ')


def body_of(source: str, n: int) -> str:
    return (source * 20)[:n - 1] + '.'


class TmArticleCapsMeasured(unittest.TestCase):
    """변형마다 상한 글자 수의 본문이 틀 `tm-articles` 본문 상자(`.art-body` clamp)에 들어가는지(넘침 0) - 테마 6종 · 렌더 PC Chromium.
    사진 3편 격자 75 · 2 · 4편 120 · 한 단 2 · 3 · 4편 250(R173-1) - 견본 셋(긴 낱말 포함) 모두 넘침 0."""

    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        layouts = {'photo-grid-3': (3, [0, 1, 2]), 'photo-grid-2': (2, [0, 1]), 'photo-grid-4': (4, [0, 1, 2, 3]),
                   'single-2': (2, []), 'single-3': (3, []), 'single-4': (4, [])}
        js = """() => [...document.querySelectorAll('.art-body')].map(e => [e.clientHeight, e.scrollHeight])"""
        cls.got = {}
        with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
            work = Path(d)
            r.prepare_work(work)
            b = p.chromium.launch()
            try:
                page = b.new_context(viewport=r.VIEWPORT).new_page()
                for theme in c.THEMES:
                    comp = comp_of(fx.m20_scenario(theme), theme)
                    base = next(x for x in comp.pages if x.stem == 'tm-articles')
                    photo = next(a['photo'] for a in base.corner['payload']['articles'] if a.get('photo'))
                    for key, (n, photo_at) in layouts.items():
                        variant = key.split('-')[0] if key.startswith('single') else key
                        cap = SHARED['caps']['single' if variant == 'single' else variant]
                        for k, src in enumerate(BODY_SOURCES):
                            spec = copy.deepcopy(base)
                            arts = spec.corner['payload']['articles']
                            template = copy.deepcopy(arts[0])
                            spec.corner['payload']['articles'] = []
                            for i in range(n):
                                a = copy.deepcopy(template)
                                a['seq'] = f'{i + 1:02d}'
                                a['title'] = f'소기사 제목 {i + 1}'
                                a['body'] = body_of(src, cap)
                                a['photo'] = photo if i in photo_at else ''
                                a['photoAiCaption'] = ''
                                spec.corner['payload']['articles'].append(a)
                            assert this_month_layout([{'evidence': [{'type': 'photo', 'photoPath': x['photo']}] if x['photo'] else []}
                                                      for x in spec.corner['payload']['articles']]) == ('single' if variant == 'single' else variant)
                            assert len(spec.corner['payload']['articles'][0]['body']) == cap
                            f = work / 'pages' / '_tm.html'
                            f.write_text(r.fill_page(spec, comp.theme, TEMPLATES), encoding='utf-8', newline='\n')
                            page.goto(f.as_uri(), wait_until='networkidle')
                            page.evaluate('document.fonts.ready.then(() => true)')
                            cls.got[(theme, key, k)] = page.evaluate(js)
            finally:
                b.close()

    def _fits(self, key: str):
        for (theme, k_, src), boxes in self.got.items():
            if k_ != key:
                continue
            self.assertTrue(boxes, (theme, key))
            for client, scroll in boxes:
                self.assertLessEqual(scroll, client, (theme, key, src, client, scroll))

    def test_all_sources_measured(self):
        # 견본 셋 × 변형 6 × 테마 6 - 긴 낱말(③)이 빠지지 않았는지
        self.assertEqual(len(BODY_SOURCES), 3)
        self.assertEqual(len(self.got), len(c.THEMES) * 6 * 3)

    def test_photo_grid_3_at_75(self):
        self.assertEqual(SHARED['caps']['photo-grid-3'], 75)
        self._fits('photo-grid-3')

    def test_photo_grid_2_and_4_at_120(self):
        self._fits('photo-grid-2')
        self._fits('photo-grid-4')

    def test_single_at_250(self):
        self.assertEqual(SHARED['caps']['single'], 250)
        self._fits('single-2')
        self._fits('single-3')
        self._fits('single-4')


# ---------------------------------------------------------------------------
# ④ "두 사람"
# ---------------------------------------------------------------------------

class TwoPeople(unittest.TestCase):
    def test_note_fixed_sentence(self):
        self.assertEqual(NOTE_AI_NOTICE, '온도록이 쓴 문장은 두 사람의 기록을 바탕으로 AI가 만들었습니다. 두 사람이 남긴 말과 사진은 고치지 않았습니다.')

    def test_no_du_bun_on_any_page(self):
        # 로컬 권 27(시드 + 2.0 견본) 채운 HTML 전체 - 틀 주석 · 견본 글이 아니라 지면에 남는 글자에서 본다
        from bs4 import BeautifulSoup
        for name, build in lv.VOLUMES:
            sc = build()
            comp = compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': sc['theme']}, NAMES, sc['corners'], sc.get('materials', lv.MATERIALS))
            for n, spec in enumerate(comp.pages, 1):
                text = BeautifulSoup(r.fill_page(spec, comp.theme, TEMPLATES), 'html.parser').get_text(' ', strip=True)
                self.assertNotIn('두 분', text, f'{name} {n}쪽 {spec.stem}')
            note = next(p for p in comp.pages if p.stem == 'note')
            self.assertEqual(as_dict(note.computed['note']).get('aiNotice'), NOTE_AI_NOTICE)


if __name__ == '__main__':
    unittest.main()
