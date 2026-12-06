"""D7(위임 `phase-7/m20-d7i-dispatch-design-batch7-import.md` ⑤ · R177-1 · 디자인 v2.2.0 G5) - 데이트 아카이브 오프너 지역 줄(`@da.regionLine`) 요약.

  - 4곳 이하: 지금과 바이트 같음(`연남동, 성수동 · 2026년 9월` - `, `로 사실 순서 그대로)
  - 5곳 이상: `앞 4곳 외 N곳 · 달` - 앞 4곳 순서 = `@da.lead`와 같은 함수(`lead_region_order`) · 구분자 " · " · N = 나머지 지역 수(사실 대조)
  - 렌더 PC Chromium 실측(테마 6종 · 사진 · 활자 변형): 요약 없이 6자 × 8곳이면 활자 변형에서 지역 줄이 첫 문장과 겹친다(디자이너 재현) → 요약 뒤 지면 검사 0
"""
from __future__ import annotations

import copy
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))

import compose as c  # noqa: E402
import fixtures as fx  # noqa: E402
import render_issue as r  # noqa: E402
from compose import DA_REGION_LINE_MAX, lead_region_order, region_line_regions, region_line_text  # noqa: E402
from test_r172_cleanup import comp_of, opener, regions_scenario  # noqa: E402

TEMPLATES = r.load_templates()
NAME6 = '가나다라마바'


def old_line(regions: list, label) -> str:
    """D7 전 렌더러 식(4곳 이하 바이트 대조용)."""
    return f"{', '.join(regions)} · {label}" if regions else str(label or '')


class RegionLineRule(unittest.TestCase):
    def test_constant(self):
        self.assertEqual(DA_REGION_LINE_MAX, 4)

    def test_up_to_four_is_byte_identical(self):
        for regions in ([], ['연남동'], ['연남동', '성수동'], ['가', '나', '다'], ['연희', '망원', '수원', '강릉']):
            self.assertEqual(region_line_text(regions, '2026년 9월', list(reversed(regions))), old_line(regions, '2026년 9월'), regions)

    def test_five_and_twenty_four(self):
        five = ['연희', '망원', '수원', '강릉', '속초']
        self.assertEqual(region_line_regions(five), '연희 · 망원 · 수원 · 강릉 외 1곳')
        many = [f'지역{i}' for i in range(24)]
        self.assertEqual(region_line_text(many, '2026년 8월'), '지역0 · 지역1 · 지역2 · 지역3 외 20곳 · 2026년 8월')

    def test_order_is_the_lead_order(self):
        order = ['마', '나', '가', '다', '라']
        self.assertEqual(region_line_regions(['가', '나', '다', '라', '마'], order), '마 · 나 · 가 · 다 외 1곳')


class RegionLineCompose(unittest.TestCase):
    """호 조립을 지나 지면 칸에 든 값 - 순서 = `@da.lead` 순서 · N = 호의 지역 수 − 4."""

    def line_of(self, days: list) -> tuple:
        sc = regions_scenario(days)
        sc['materials'] = {'messages': 120, 'photos': 80, 'dates': max(22, len(days)), 'memos': 4}   # 모은 날 ≥ 실은 날(노트 정합)
        comp = comp_of(sc)
        da = opener(comp).computed['da']
        return da['regionLine'], da['lead']

    def test_two_regions_unchanged(self):
        line, _ = self.line_of(['연남동', '성수동', '연남동'])
        self.assertTrue(line.startswith('연남동, 성수동 · '), line)

    def test_five_regions_lead_order(self):
        # 데이트 수: 마 3 · 나 2 · 가 · 다 · 라 1(먼저 간 순) → 마 · 나 · 가 · 다 외 1곳
        days = ['가', '나', '나', '다', '라', '마', '마', '마']
        line, lead = self.line_of(days)
        self.assertTrue(line.startswith('마 · 나 · 가 · 다 외 1곳 · '), line)
        self.assertIn('마 · 나 등 5곳', lead)   # 같은 순서 함수(@da.lead 요약은 앞 2곳 · 전체 수)

    def test_twenty_four_regions(self):
        days = [f'지역{i:02d}' for i in range(24)]
        line, _ = self.line_of(days)
        self.assertTrue(line.startswith('지역00 · 지역01 · 지역02 · 지역03 외 20곳 · '), line)
        self.assertEqual(lead_region_order(days, [])[:4], days[:4])


class RegionLineMeasured(unittest.TestCase):
    """렌더 PC Chromium · 테마 6종 · 사진 / 활자 변형. 요약 없는 6자 × 8곳은 활자 변형에서 겹침(재현), 요약 뒤(6자 × 4곳 외 99곳)는 0."""

    @classmethod
    def setUpClass(cls):
        long8 = [NAME6] * 8
        cases = {
            'unsummarised-8x6': f"{' · '.join(long8)} · 2026년 12월",
            'summary-4x6+99': f"{region_line_regions([NAME6] * 103)} · 2026년 12월",
        }
        assert ' 외 99곳' in cases['summary-4x6+99']
        cls.keys = []
        files = []
        with tempfile.TemporaryDirectory() as d:
            work = Path(d) / 'work'
            r.prepare_work(work)
            for theme in c.THEMES:
                comp = comp_of(regions_scenario(['연남동', '성수동']), theme)
                r.build_pages(comp, TEMPLATES, work, fx.ISSUE_ROW, lambda d: fx.png(1200, 1600))   # 사진 파일을 작업 폴더에(사진 변형)
                base = opener(comp)
                for variant in ('with-photo', 'type-only'):
                    for key, line in cases.items():
                        spec = copy.deepcopy(base)
                        spec.computed['da']['regionLine'] = line
                        if variant == 'type-only':
                            spec.computed['da']['openerPhoto'] = ''
                        name = f'_{theme}_{variant}_{key}.html'
                        f = work / 'pages' / name
                        html = r.fill_page(spec, comp.theme, TEMPLATES)
                        for dest in comp.shown_photos:   # build_pages와 같은 상대 경로 잇기
                            html = html.replace(f'src="{dest}"', f'src="../photos/{r.ascii_name(dest.split("/")[2])}"')
                        assert f'data-variant="{variant}"' in html, (theme, variant)
                        f.write_text(html, encoding='utf-8', newline='\n')
                        files.append(f)
                        cls.keys.append((theme, variant, key))
            res = r.render_pages(files)
        cls.findings = {k: sorted({x['k'] for x in res[i]['findings']}) for i, k in enumerate(cls.keys)}

    def test_summary_renders_clean_in_six_themes_and_both_variants(self):
        for (theme, variant, key), kinds in self.findings.items():
            if key == 'summary-4x6+99':
                self.assertEqual(kinds, [], (theme, variant))

    def test_unsummarised_eight_overlaps_in_type_variant(self):
        # 디자이너가 찾은 잠재 결함 재현 - 요약이 없으면 활자 변형에서 지면 검사가 잡는다
        for theme in c.THEMES:
            self.assertNotEqual(self.findings[(theme, 'type-only', 'unsummarised-8x6')], [], theme)


if __name__ == '__main__':
    unittest.main()
