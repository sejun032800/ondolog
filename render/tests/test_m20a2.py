"""2.0-A2 (위임 m20-a2 ⓪ ⑤ ⑦) - 판권 줄 상수 · 연애리그 별지 2면 · F4 되받기 · 금지 낱말 0. 합성 재료만(실제 사람 0).

리그 content는 `league_fixture.json`(엔진 · 검증 길이 만든 값 - jest `scripts/ops/m20a2RenderFixture.test.ts`가 엔진과 대조).
"""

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
import measured  # noqa: E402
import render_feedback as rf  # noqa: E402
import render_issue as r  # noqa: E402
import league20  # noqa: E402
from compose import compose_issue  # noqa: E402
from compose20 import ATTACHMENT_TYPE_NAMES, COLOPHON_PHOTOGRAPHERS, COLOPHON_PUBLISHER, COLOPHON_WRITERS  # noqa: E402
from promise_check import promise_violations  # noqa: E402

NAMES = [fx.A, fx.B]
ROOT = HERE.parent.parent


def comp_of(**kw):
    return compose_issue(fx.ISSUE_ROW, fx.COUPLE_ROW, NAMES, fx.m20_scenario(**kw)['corners'], None)


def page(comp, stem):
    return [p for p in comp.pages if p.stem == stem][0]


def text_of(comp, stem):
    return r.output_visible_text(r.fill_page(page(comp, stem), comp.theme, r.load_templates()))


class ColophonLines(unittest.TestCase):
    """⓪ 0-2(R160-4) - 판권 줄 상수 3줄 · 약속 문장 검사 통과."""

    def test_three_constant_lines(self):
        self.assertEqual((COLOPHON_WRITERS, COLOPHON_PHOTOGRAPHERS, COLOPHON_PUBLISHER), ('{names} · 정리 온도록', '두 사람의 기록', '온도록'))
        c = page(comp_of(), 'colophon').computed['colophon']
        self.assertEqual(c['writers'], f'{fx.A} · {fx.B} · 정리 온도록')
        self.assertEqual(c['photographers'], '두 사람의 기록')
        self.assertEqual(c['maker'], '온도록')
        text = text_of(comp_of(), 'colophon')
        for line in (c['writers'], '두 사람의 기록'):
            self.assertIn(line, text)
        self.assertEqual(promise_violations(text), [])
        self.assertEqual(r.output_promise_violations('colophon', r.fill_page(page(comp_of(), 'colophon'), 'basic', r.load_templates())), [])

    def test_no_photographer_per_person_and_missing_names_drop_the_line(self):
        sc = fx.m20_scenario()
        appx = [c for c in sc['corners'] if c['corner_type'] == 'appendix'][0]['content']['payload']
        appx['colophon']['names'] = ''
        comp = compose_issue(fx.ISSUE_ROW, fx.COUPLE_ROW, NAMES, sc['corners'], None)
        html = r.fill_page(page(comp, 'colophon'), 'basic', r.load_templates())
        self.assertNotIn('data-slot="@colophon.writers"', html)   # 재료가 없는 줄은 줄째 빠짐
        self.assertIn('두 사람의 기록', r.output_visible_text(html))


class LeagueSheet(unittest.TestCase):
    """⑦ 별지 2면 - 본지 쪽 수 밖 · 뒤표지 뒤 · 폴리오 "별지 N" · 목차 밖."""

    def test_two_pages_after_back_and_outside_body_count(self):
        base = comp_of()
        lg = comp_of(league='prior4')
        self.assertEqual([p.stem for p in lg.pages][-3:], ['back', 'league-board', 'league-report'])
        self.assertEqual(lg.report['pagePlan'], base.report['pagePlan'])   # 본지 쪽 수 규칙(4의 배수 · 36쪽)은 별지를 세지 않는다
        self.assertEqual(len(lg.pages), len(base.pages) + 2)
        self.assertEqual([page(lg, s).computed['page'] for s in ('league-board', 'league-report')], ['별지 1', '별지 2'])
        self.assertEqual(lg.report['toc'], base.report['toc'])
        self.assertEqual(lg.report['leagueSheet'], {'pages': 2, 'statChangesShown': 0, 'statChangesDropped': 0})

    def test_board_before_approval_shows_chat_not_applied_and_att_name(self):
        lg = comp_of(league='prior4')
        text = text_of(lg, 'league-board')
        self.assertIn('ATT 애정 확인', text)
        self.assertIn('채팅 반영 전', text)
        self.assertNotIn('이번 달 대화로 고친 값', text)
        self.assertNotIn('이번 달 대화로 고칩니다', text)
        self.assertIn('league_prior_only', text)
        self.assertIn('norm-synthetic-v3', text)
        content = fx.league_content('prior4')['payload']
        for c in content['current']['cards']:
            self.assertIn(str(c['ovr']), text)

    def test_board_after_approval_keeps_template_line(self):
        text = text_of(comp_of(league='v0preview'), 'league-board')
        self.assertIn('이번 달 대화로 고친 값', text)
        self.assertNotIn('채팅 반영 전', text)
        self.assertIn('애정 확인', text)

    def test_report_page_match_report_breakdown_changes(self):
        lg = comp_of(league='v0preview')
        p = page(lg, 'league-report')
        items = p.corner['payload']['matchReport']['items']
        self.assertEqual(len(items), 11)
        held = [x for x in items if x['label'] == '']
        self.assertEqual(len(held), 6)
        self.assertTrue(all(x['valueText'] == '' and x['measured'] is False for x in held))
        self.assertEqual([x['statKey'] for x in p.corner['payload']['statBreakdown']], ['PUS', 'EMP', 'ATT', 'DEF', 'TAC', 'REA'])
        self.assertEqual(len(p.corner['payload']['statChanges']), 3)
        text = text_of(lg, 'league-report')
        self.assertIn('감정의 진폭', text)
        for c in fx.league_content('v0preview')['payload']['statChanges']:
            self.assertIn(c['explanation'], text)
            ex = c['evidence'][0]['excerpt']
            if ex:
                self.assertIn(ex, text)   # 원문 그대로(자르지 않음)

    def test_no_position_label(self):
        # 연애 포지션 라벨은 싣지 않는다(position_code null - 17-3 "네이밍 미확정") - 보기에 그 칸이 없고 지면 글에 "포지션" 0
        lg = comp_of(league='prior4')
        for c in page(lg, 'league-board').corner['payload']['current']['cards']:
            self.assertEqual(set(c), {'name', 'ovr', 'ovrDeltaText', 'stats'})
        self.assertNotIn('포지션', text_of(lg, 'league-board'))

    def test_template_text_fix_missing_anchor_stops(self):
        spec = page(comp_of(league='prior4'), 'league-board')
        spec.computed['templateText'] = [['틀에 없는 문구', 'x']]
        with self.assertRaises(r.StopError):
            r.fill_page(spec, 'basic', r.load_templates())

    def test_templates_still_have_the_fixed_text(self):
        # 디자인 묶음 6에서 틀이 바뀌면 이 시험이 먼저 알린다 - 그때 league20 대체 표를 지운다
        board = (ROOT / 'render' / 'issue' / 'pages' / 'league-board.html').read_text(encoding='utf-8')
        self.assertIn(league20.ATT_LABEL_FIX[0], board)
        for old, _new in league20.BOARD_NOTE_PENDING:
            self.assertIn(old, board)


class LeagueSkip(unittest.TestCase):
    def test_one_chat_week_skips_with_note_line(self):
        lg = comp_of(league='oneWeek')
        self.assertNotIn('league-board', [p.stem for p in lg.pages])
        note = page(lg, 'note').computed['note']
        self.assertIn('연애리그 — 대화가 오간 주가 두 주보다 적어 싣지 않았습니다', note['emptyCorners'])
        self.assertIn({'label': '대화가 오간 주', 'collected': '4주 중 1주', 'used': '0주'}, note['materials'])
        self.assertNotIn('leagueSheet', lg.report)

    def test_no_personality_reason(self):
        sc = fx.m20_scenario(dna=False, rough=False, league='oneWeek')
        lg = compose_issue(fx.ISSUE_ROW, fx.COUPLE_ROW, NAMES, sc['corners'], None)
        self.assertIn('연애리그 — 성격 정보가 아직 없어 싣지 않았습니다', page(lg, 'note').computed['note']['emptyCorners'])

    def test_league_ready_note_row(self):
        note = page(comp_of(league='prior4'), 'note').computed['note']
        self.assertIn({'label': '대화가 오간 주', 'collected': '4주 중 4주', 'used': '관측 0주 · 채팅 반영 전'}, note['materials'])


class LeagueFeedback(unittest.TestCase):
    """F4(R152-2) - 해설 면이 넘치면 변동 항목을 뒤에서부터(가장 작은 변동부터) 빼고 발행 노트에. 원문 인용은 자르지 않는다."""

    def test_long_explanations_drop_from_the_end_and_note_it(self):
        lg = comp_of(league='v0long')
        shown = page(lg, 'league-report').corner['payload']['statChanges']
        content = fx.league_content('v0long')['payload']['statChanges']
        self.assertLess(len(shown), len(content))
        self.assertEqual([c['explanation'] for c in shown], [c['explanation'] for c in content[:len(shown)]])   # 앞(큰 변동)부터 남는다
        note = page(lg, 'note').computed['note']
        self.assertEqual(sum(1 for x in note['notUsed'] if x.startswith('연애리그 변동 해설')), len(content) - len(shown))
        self.assertEqual(lg.report['leagueSheet']['statChangesDropped'], len(content) - len(shown))

    def test_measured_heights_drop_more(self):
        before = len(page(comp_of(league='v0preview'), 'league-report').corner['payload']['statChanges'])
        with measured.active({'lg:1': 400.0}):
            after = page(comp_of(league='v0preview'), 'league-report').corner['payload']['statChanges']
        self.assertEqual(before, 3)
        self.assertEqual(len(after), 1)   # 2번째가 넘치면 2 · 3번째 모두 뺀다(뒤에서부터 - 가운데를 건너뛰지 않음)

    def test_feedback_registers_league_items(self):
        lg = comp_of(league='v0preview')
        spec = page(lg, 'league-report')
        self.assertTrue(rf.has_items(spec))
        self.assertEqual(rf._items(spec), [('leagueChange', 'height', ['lg:0', 'lg:1', 'lg:2'])])
        self.assertEqual(rf.capacity(spec, 'leagueChange'), r.heights.LEAGUE_REPORT_ROOM if hasattr(r, 'heights') else rf.heights.LEAGUE_REPORT_ROOM)
        self.assertFalse(rf.has_items(page(comp_of(league='prior4'), 'league-report')))   # 변동 0개 면은 옮길 항목 없음
        self.assertEqual(measured.kind_of('lg:0'), 'leagueChange')


class LeagueWords(unittest.TestCase):
    """⑤ · 0-4(가) - 모든 지면 출력에 "질투" · "집착" · "신경성" 0(애착 이름 시험과 같은 꼴) · 리그 면에 애착 유형 이름 0."""

    def scenarios(self):
        for k in ('prior4', 'v0preview', 'v0long', 'oneWeek'):
            yield k, fx.m20_scenario(league=k)
        yield 'm20', fx.m20_scenario()
        for name in ('photo_scenario', 'type_scenario', 'skipped_scenario', 'batch2_scenario', 'batch4_scenario', 'edge_scenario'):
            yield name, getattr(fx, name)()

    def test_no_banned_word_in_any_page_output(self):
        templates = r.load_templates()
        for name, sc in self.scenarios():
            comp = compose_issue(fx.ISSUE_ROW, fx.COUPLE_ROW, NAMES, sc['corners'], None)
            for p in comp.pages:
                html = r.fill_page(p, comp.theme, templates)
                text = r.output_visible_text(html)
                for w in ('질투', '집착', '신경성'):
                    self.assertNotIn(w, text, (name, p.stem, w))
                self.assertEqual(r.league_output_violations(p.stem, html), [], (name, p.stem))
                if p.stem.startswith('league-'):
                    self.assertEqual([n for n in ATTACHMENT_TYPE_NAMES if n in text], [])
                    self.assertEqual(r.output_promise_violations(p.stem, html), [])

    def test_banned_word_in_league_output_stops(self):
        self.assertEqual(r.league_output_violations('league-report', '<p>집착</p>'), ['집착'])
        self.assertEqual(r.league_output_violations('note', '<p>집착</p>'), [])


class LeagueTables(unittest.TestCase):
    def test_titles_and_labels_match_ts(self):
        titles = (ROOT / 'src' / 'types' / 'corners' / 'cornerTitles.ts').read_text(encoding='utf-8')
        name, title = league20.LEAGUE_LABELS
        self.assertRegex(titles, rf"league_monthly: \{{ cornerName: '{re.escape(name)}', pageTitle: '{re.escape(title)}' \}}")
        self.assertRegex(title, r'^[가-힣 ]{1,7}$')
        engine = (ROOT / 'src' / 'engine' / 'leagueSeason.ts').read_text(encoding='utf-8')
        for k, label in league20.STAT_LABELS.items():
            self.assertRegex(engine, rf"  {k}: '{re.escape(label)}',")
        self.assertIn("export const LEAGUE_BANNED_DISPLAY_WORDS: readonly string[] = ['질투', '집착', '신경성']", engine)
        self.assertEqual(league20.LEAGUE_BANNED_OUTPUT_WORDS, ('질투', '집착', '신경성'))


if __name__ == '__main__':
    unittest.main()
