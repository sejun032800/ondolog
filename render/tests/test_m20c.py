"""2.0-C(위임 m20-c ② ③ ⑤ ⓪-b) 렌더 - 특별 게스트 · 어깨너머 · 협찬 지면 · 다음 달 사실 문장 · 정오. 합성 재료만(실제 사람 · 실제 협찬 0). 브라우저 0."""

from __future__ import annotations

import re
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

import fixtures as fx  # noqa: E402
import local_volumes as lv  # noqa: E402
import outside20  # noqa: E402
import render_issue as r  # noqa: E402
from compose import ComposeError, compose_issue  # noqa: E402
from promise_check import promise_violations  # noqa: E402

TEMPLATES = r.load_templates()
SRC = HERE.parent.parent / 'src'


def comp_of(sc):
    return compose_issue(fx.ISSUE_ROW, {**fx.COUPLE_ROW, 'magazine_theme': sc['theme']}, [fx.A, fx.B], sc['corners'], sc.get('materials', lv.MATERIALS))


def pages(comp, stem):
    return [p for p in comp.pages if p.stem == stem]


class Guest(unittest.TestCase):
    def test_only_given_responses_original_text_and_count(self):
        comp = comp_of(fx.m20c_scenario('basic', guest='four'))
        [g] = pages(comp, 'guest')
        html = r.fill_page(g, comp.theme, TEMPLATES)
        text = r.output_visible_text(html)
        for resp in fx.guest_content(4)['payload']['responses']:
            self.assertIn(resp['nickname'], text)
            for a in resp['answers']:
                if a['text']:
                    self.assertIn(a['text'], text)
        self.assertIn('500일에4명이글을남겼습니다', text.replace(' ', ''))   # n = 실린 글을 쓴 사람 수
        self.assertEqual(outside20.missing_required('guest', text, g.computed['_required']), [])
        self.assertNotIn('예시 동기', text)   # 틀 견본 글 0

    def test_over_two_pages_drops_last_responses_whole_and_notes_it(self):
        comp = comp_of(fx.m20c_scenario('ondol', guest='long'))
        gs = pages(comp, 'guest')
        self.assertEqual(len(gs), 2)
        shown = [x['nickname'] for p in gs for x in p.corner['payload']['responses']]
        self.assertEqual(shown, [f'시험 친구 {i}' for i in range(1, len(shown) + 1)])   # 앞에서부터 · 뒤 글째 뺌
        note = pages(comp, 'note')[0].computed['note']
        self.assertIn(f'특별 게스트 — 두 사람이 고른 글 10개 중 {len(shown)}개 실음', note['notUsed'])
        self.assertTrue(all(p.corner['payload']['responderCount'] == len(shown) for p in gs))

    def test_card_estimated_taller_than_a_column_is_left_to_chromium(self):
        # R174-2 - 어림만으로는 빼지 않는다(한 단에 혼자 놓고 실측에 맡긴다 · 자르기 0). 실측으로 빼는 길은 test_m20s_prestart.py
        sc = fx.m20c_scenario('basic', guest='four')
        row = next(x for x in sc['corners'] if x['corner_type'] == 'special_guest')
        row['content']['payload']['responses'][0]['answers'] = [{'text': '가' * 4000}]
        shown = [x['nickname'] for p in pages(comp_of(sc), 'guest') for x in p.corner['payload']['responses']]
        self.assertEqual(shown, [f'시험 친구 {i}' for i in range(1, 5)])

    def test_not_open_month_has_no_page_and_no_line(self):
        comp = comp_of(fx.m20c_scenario('basic', guest=None))
        self.assertEqual(pages(comp, 'guest'), [])
        self.assertFalse([x for x in pages(comp, 'note')[0].computed['note']['emptyCorners'] if x.startswith('특별 게스트')])


class OverShoulder(unittest.TestCase):
    def test_cells_from_content_only_and_redacted_line(self):
        comp = comp_of(fx.m20c_scenario('lovely', guest=None, over_shoulder='redacted'))
        [p] = pages(comp, 'over-shoulder')
        text = r.output_visible_text(r.fill_page(p, comp.theme, TEMPLATES))
        self.assertIn('1,240쌍', text)
        self.assertIn('이번달2칸은커플수가적어지웠습니다', text.replace(' ', ''))
        self.assertIn('212쌍에서 셈', text.replace(' ', '').replace('212쌍에서셈', '212쌍에서 셈'))   # 3칸째(요일)
        self.assertNotIn('175쌍', text)   # 3칸만(4칸째 시간대 · 틀 견본 0)
        self.assertNotIn('처음 가 본', text)   # R167-2 - 뺀 지표
        self.assertEqual(outside20.output_violations('over-shoulder', text, []), [])

    def test_no_redacted_line_when_nothing_dropped(self):
        comp = comp_of(fx.m20c_scenario('lovely', guest=None, over_shoulder='open'))
        text = r.output_visible_text(r.fill_page(pages(comp, 'over-shoulder')[0], comp.theme, TEMPLATES))
        self.assertNotIn('커플 수가 적어 지웠습니다', text)

    def test_banned_compare_words(self):
        self.assertTrue(outside20.output_violations('over-shoulder', '우리 커플은 평균보다 많이', []))


class Sponsored(unittest.TestCase):
    def test_label_always_and_sample_stamp_removed_type_only(self):
        comp = comp_of(fx.m20c_scenario('basic', guest=None, sponsored=True))
        [p] = pages(comp, 'sponsored')
        html = r.fill_page(p, comp.theme, TEMPLATES)
        text = r.output_visible_text(html)
        self.assertIn('협찬', text)
        self.assertNotIn('견본', text)
        self.assertNotIn('images/sample', html)   # 이미지 없음 → type-only
        self.assertEqual(outside20.output_violations('sponsored', text, []), [])

    def test_label_cannot_be_changed(self):
        sc = fx.m20c_scenario('basic', guest=None, sponsored=True)
        next(x for x in sc['corners'] if x['corner_type'] == 'sponsored')['content']['payload']['label'] = '광고'
        with self.assertRaises(ComposeError):
            comp_of(sc)

    def test_no_sponsor_month_has_no_page_and_no_line(self):
        comp = comp_of(fx.m20c_scenario('basic', guest=None))
        self.assertEqual(pages(comp, 'sponsored'), [])
        note = pages(comp, 'note')[0].computed['note']
        self.assertFalse([x for x in note['emptyCorners'] + note['notUsed'] if '협찬' in x])

    def test_static_no_couple_data_and_no_fake_ad_strings(self):
        # 협찬 지면 짜기는 content 밖(커플 기록 · 사진 · 이름)을 읽지 않는다 - b의 칸을 쓰는 곳은 사진 등록(show) 하나
        src = (HERE.parent / 'outside20.py').read_text(encoding='utf-8')
        body = src[src.index('def sponsored_pages'):src.index('def output_violations')]
        self.assertEqual(sorted(set(re.findall(r'\bb\.(\w+)', body))), ['show'])
        for s in (HERE.parent / 'outside20.py', SRC.parent / 'scripts' / 'ops' / 'sponsorSlot.ts', SRC.parent / 'scripts' / 'ops' / 'generateIssue.ts'):
            t = s.read_text(encoding='utf-8')
            for fake in ('견본상점', '예시상점', '예시 광고'):
                self.assertNotIn(fake, t, f'{s.name}: {fake}')


class NextMonthAndErrata(unittest.TestCase):
    def test_opening_corner_sentence_is_a_fact_not_a_promise(self):
        src = (SRC / 'engine' / 'issueSupplements.ts').read_text(encoding='utf-8')
        sentence = re.search(r"OPENING_CORNER_GUEST = '([^']+)'", src).group(1)
        self.assertEqual(promise_violations(sentence), [])

    def test_errata_lines_render_only_when_given(self):
        comp = comp_of(fx.m20c_scenario('basic', guest=None))
        # v2.1.0 - 정오는 2면(colophon-errata). 정오가 없으면 그 면이 없거나(one) 판권 여백(none - 목록 0)
        for p in pages(comp, 'colophon-errata'):
            self.assertIn('이번 호에서 바로잡을 내용은 없습니다', r.output_visible_text(r.fill_page(p, comp.theme, TEMPLATES)))
        sc = fx.m20c_scenario('basic', guest=None)
        row = next(x for x in sc['corners'] if x['corner_type'] == 'colophon')
        row['content']['payload']['colophon']['errata'] = [{'where': '8월호 14쪽', 'text': '시험 정정 문장입니다.'}]
        comp = comp_of(sc)
        self.assertIn('정오와 정정 창구는 다음 쪽에 있습니다', r.output_visible_text(r.fill_page(pages(comp, 'colophon')[0], comp.theme, TEMPLATES)))
        text = r.output_visible_text(r.fill_page(pages(comp, 'colophon-errata')[0], comp.theme, TEMPLATES))
        self.assertIn('지난 호에 실린 것을 바로잡습니다', text)
        self.assertIn('시험 정정 문장입니다.', text)
        self.assertNotIn('이번 호에서 바로잡을 내용은 없습니다', text)


if __name__ == '__main__':
    unittest.main()
