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

    def test_board_v0_default_ovr_basis_line_and_labels(self):
        # R161-5 · R161-7 - OVR 옆 증감 표시 0 · 카드 "OVR은 성격 검사 기준입니다"(v2.1.0 틀 고정 문구 - 줄바꿈 표시 사이) · ATT "애정 확인" · DEF "마음의 탄력"
        lg = comp_of(league='four')
        text = text_of(lg, 'league-board')
        self.assertEqual(text.count('OVR은 성격 검사 기준입니다'), 2)
        # ▲▼(R170-4)는 지난 호 대비 - 이 견본 content의 statDeltas는 지난 호가 없는 null(첫 호) → 값 칸 0. 바닥 안내의 "▲▼는 지난 호와…"만 남는다
        self.assertEqual(r.fill_page(page(lg, 'league-board'), 'basic', r.load_templates()).count('class="dl"'), 0)
        for w in ('지난주보다', '지난달보다', '지난주와 같음', '▲0', '▼0'):
            self.assertNotIn(w, text)
        self.assertEqual(text.count('▲'), 1)   # 바닥 안내 "▲▼는 지난 호와 견준 값입니다(첫 호에는 없습니다)" 한 곳
        self.assertIn('ATT 애정 확인', text)
        self.assertIn('DEF 마음의 탄력', text)
        self.assertIn('OVR은 성격 검사 기준 6각 스탯을 합성 규준', text)
        self.assertIn('league_v0', text)
        self.assertIn('이번 달 대화로 고친 값', text)
        content = fx.league_content('four')['payload']
        for c in content['current']['cards']:
            self.assertIn(str(c['ovr']), text)

    def test_board_null_coeffs_shows_chat_not_applied_and_att_name(self):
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
        text = text_of(comp_of(league='four'), 'league-board')
        self.assertIn('이번 달 대화로 고친 값', text)
        self.assertNotIn('채팅 반영 전', text)
        self.assertIn('애정 확인', text)

    def test_report_page_match_report_breakdown_changes(self):
        lg = comp_of(league='v0preview')
        p = page(lg, 'league-report')
        items = p.corner['payload']['matchReport']['items']
        self.assertEqual([x['label'] for x in items], ['예상 대화 점유율', '드립 유효슈팅', '티키타카 성공률', '주고받기 균형', '밀당 타이밍 체인지', '늦은 밤의 대화', '리액션 어시스트'])
        self.assertTrue(all(x['label'] and x['valueText'] for x in items))   # R161-6 - 7줄 · 빈 줄 0
        html = r.fill_page(p, 'basic', r.load_templates())
        self.assertEqual(html.count('class="mi"'), 7)
        for gone in ('파울', '옐로카드', 'VAR', '오프사이드', '대화 태클', '삐짐'):
            self.assertNotIn(gone, r.output_visible_text(html))
        self.assertEqual([x['statKey'] for x in p.corner['payload']['statBreakdown']], ['PUS', 'EMP', 'ATT', 'DEF', 'TAC', 'REA'])
        self.assertEqual(len(p.corner['payload']['statChanges']), 3)
        text = text_of(lg, 'league-report')
        self.assertIn('감정의 진폭', text)
        self.assertIn('DEF', text)
        for c in fx.league_content('v0preview')['payload']['statChanges']:
            self.assertIn(c['explanation'], text)
            ex = c['evidence'][0]['excerpt']
            if ex:
                self.assertIn(ex, text)   # 원문 그대로(자르지 않음)

    def test_no_position_label(self):
        # 연애 포지션 라벨은 싣지 않는다(position_code null - 17-3 "네이밍 미확정") - 보기에 그 칸이 없고 지면 글에 "포지션" 0
        lg = comp_of(league='prior4')
        for c in page(lg, 'league-board').corner['payload']['current']['cards']:
            self.assertEqual(set(c), {'name', 'ovr', 'stats', 'statDeltas'})
        self.assertNotIn('포지션', text_of(lg, 'league-board'))

    def test_template_text_fix_missing_anchor_stops(self):
        spec = page(comp_of(league='prior4'), 'league-board')
        spec.computed['templateText'] = [['틀에 없는 문구', 'x']]
        with self.assertRaises(r.StopError):
            r.fill_page(spec, 'basic', r.load_templates())

    def test_templates_still_have_the_fixed_text(self):
        # "채팅 반영 전" 대체 자리 두 곳은 v2.1.0 틀에도 있다 - 틀이 바뀌면 이 시험이 먼저 알린다(그때 league20 표를 고친다)
        board = (ROOT / 'render' / 'issue' / 'pages' / 'league-board.html').read_text(encoding='utf-8')
        for old, _new in league20.BOARD_NOTE_PENDING:
            self.assertIn(old, board)
        # v2.1.0(R170-3) - ATT · DEF 이름 · OVR 안내는 틀이 스스로 가진다(대체표 3개 지움)
        for fixed in ('<b>ATT</b>애정 확인', '<b>DEF</b>마음의 탄력', 'OVR은 성격 검사 기준 6각 스탯을 합성 규준', 'OVR은<br>성격 검사 기준입니다'):
            self.assertIn(fixed, board)
        for gone in ('ATT_LABEL_FIX', 'DEF_LABEL_FIX', 'OVR_NOTE_FIX', 'OVR_BASIS_LINE'):
            self.assertFalse(hasattr(league20, gone), gone)
        self.assertNotIn('data-slot="payload.current.cards[0].ovrDeltaText"', board)


class TempCssA2(unittest.TestCase):
    """R161-2 → R170-3: A2 임시 CSS(`DEV_TEMP_CSS_A2_LEAGUE` 두 줄)는 v2.1.0 한 흐름 틀로 지웠다. 렌더 PC에서 남는 OVR 숫자/글자 겹침(2.3px)만
    V210 임시 한 줄(`DEV_TEMP_CSS_V210_LEAGUE_OVR` - 사람 확인 · 다음 디자인 기회에 틀에서 고치고 제거)."""

    def test_old_block_gone_and_one_rule_left(self):
        self.assertFalse(hasattr(r, 'DEV_TEMP_CSS_A2_LEAGUE'))
        css = r.DEV_TEMP_CSS_V210_LEAGUE_OVR
        self.assertIn('다음 디자인 기회에 틀에서 고치고 제거', css)
        rules = [ln for ln in css.splitlines() if '{' in ln]
        self.assertEqual(rules, ['body.lg.sheet .ol{margin-top:7px}'])
        bodies = {stem: re.search(r'<body class="([^"]*)"', html).group(1) for stem, html in r.load_templates().items() if re.search(r'<body class="', html)}
        self.assertEqual([s for s, cls in bodies.items() if {'lg', 'sheet'} <= set(cls.split())], ['league-board'])

    def test_prepare_work_appends_once_and_template_unchanged(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp) / 'work'
            r.prepare_work(work)
            src = (ROOT / 'render' / 'issue' / 'base.css').read_text(encoding='utf-8')
            self.assertEqual((work / 'base.css').read_text(encoding='utf-8'), src + r.DEV_TEMP_CSS_V210_LEAGUE_OVR)

    def test_without_the_rule_the_template_overlaps_on_this_pc(self):
        # 다음 디자인 정정이 들어오면 이 시험이 "겹침 0"으로 바뀌어 알린다 - 그때 임시 한 줄을 지운다
        import tempfile
        from unittest import mock
        comp = comp_of(league='four')
        idx = [i for i, p in enumerate(comp.pages) if p.stem == 'league-board']
        with mock.patch.object(r, 'DEV_TEMP_CSS_V210_LEAGUE_OVR', ''), tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp) / 'work'
            r.prepare_work(work)
            files = r.build_pages(comp, r.load_templates(), work, fx.ISSUE_ROW, lambda d: fx.png(1200, 1600))
            res = r.render_pages([files[i] for i in idx])
        self.assertEqual(sorted(f['k'] for f in res[0]['findings']), ['text-overlap', 'text-overlap'])

    def test_other_pages_render_bytes_unchanged(self):
        # 다른 지면(리그 2면 · 발행 노트 · 판권)은 임시 한 줄이 있든 없든 그린 결과(PNG)가 바이트 같다
        import tempfile
        from unittest import mock
        comp = comp_of(league='four')
        idx = [i for i, p in enumerate(comp.pages) if p.stem in ('league-report', 'note', 'colophon')]

        def draw(css: str) -> list:
            with mock.patch.object(r, 'DEV_TEMP_CSS_V210_LEAGUE_OVR', css), tempfile.TemporaryDirectory() as tmp:
                work = Path(tmp) / 'work'
                r.prepare_work(work)
                files = r.build_pages(comp, r.load_templates(), work, fx.ISSUE_ROW, lambda d: fx.png(1200, 1600))
                return [x['png'] for x in r.render_pages([files[i] for i in idx], with_png=True)]

        self.assertEqual(draw(r.DEV_TEMP_CSS_V210_LEAGUE_OVR), draw(''))

    def test_league_board_renders_clean(self):
        # 리그 1면(▲▼ 있음 · 첫 호 · 채팅 반영 전)이 지면 검사(넘침 · 겹침 · 판면 밖) 0 - A2 임시 CSS 없이 · V210 한 줄로
        import tempfile
        for key in ('four', 'deltas', 'prior4'):
            comp = comp_of(league=key)
            idx = [i for i, p in enumerate(comp.pages) if p.stem == 'league-board']
            with tempfile.TemporaryDirectory() as tmp:
                work = Path(tmp) / 'work'
                r.prepare_work(work)
                files = r.build_pages(comp, r.load_templates(), work, fx.ISSUE_ROW, lambda d: fx.png(1200, 1600))
                res = r.render_pages([files[i] for i in idx])
            self.assertEqual([x['findings'] for x in res], [[]], key)


class LeagueSkip(unittest.TestCase):
    def test_skip_sentence_is_r161_8(self):
        self.assertEqual(league20.SKIP_LEAGUE_LITTLE_CHAT, '대화가 오간 주가 두 주보다 적어 싣지 않았습니다')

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
        note = page(comp_of(league='four'), 'note').computed['note']
        self.assertIn({'label': '대화가 오간 주', 'collected': '4주 중 4주', 'used': '관측 4주'}, note['materials'])


class LeagueFeedback(unittest.TestCase):
    """F4(R152-2) - 해설 면이 넘치면 변동 항목을 뒤에서부터(가장 작은 변동부터) 빼고 발행 노트에. 원문 인용은 자르지 않는다."""

    def test_longest_explanations_fit_the_v210_room(self):
        # v2.1.0 리그 2면 한 흐름 - room 519 → 571(렌더 PC 재측정 · 디자인 환경 549). 해설 120자 꽉 채움 3항목(176 × 3 = 528)이 모두 들어간다
        lg = comp_of(league='v0long')
        self.assertEqual(len(page(lg, 'league-report').corner['payload']['statChanges']), len(fx.league_content('v0long')['payload']['statChanges']))
        self.assertNotIn('statChangesDropped', [k for k, v in lg.report['leagueSheet'].items() if v])

    def test_long_explanations_drop_from_the_end_and_note_it(self):
        with measured.active({'lg:2': r.heights.LEAGUE_REPORT_ROOM if hasattr(r, 'heights') else rf.heights.LEAGUE_REPORT_ROOM}):
            lg = comp_of(league='v0long')
        shown = page(lg, 'league-report').corner['payload']['statChanges']
        content = fx.league_content('v0long')['payload']['statChanges']
        self.assertLess(len(shown), len(content))
        self.assertEqual([c['explanation'] for c in shown], [c['explanation'] for c in content[:len(shown)]])   # 앞(큰 변동)부터 남는다
        note = page(lg, 'note').computed['note']
        self.assertIn(f'연애리그 — 변동 해설 {len(content)}개 중 {len(shown)}개 실음', note['notUsed'])   # R165-1 코너마다 한 줄
        self.assertFalse([x for x in note['notUsed'] if x.startswith('연애리그 변동 해설')])
        self.assertEqual(lg.report['leagueSheet']['statChangesDropped'], len(content) - len(shown))

    def test_measured_heights_drop_more(self):
        before = len(page(comp_of(league='v0preview'), 'league-report').corner['payload']['statChanges'])
        with measured.active({'lg:1': float(rf.heights.LEAGUE_REPORT_ROOM)}):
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
    """⑤ · 0-4(가) · R161-7 - 모든 지면 출력에 "질투" · "집착" · "신경성" · "멘탈 회복력" 0(애착 이름 시험과 같은 꼴) · 리그 면에 애착 유형 이름 0."""

    def scenarios(self):
        for k in ('prior4', 'four', 'v0preview', 'v0long', 'oneWeek'):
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
                for w in ('질투', '집착', '신경성', '멘탈 회복력'):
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
        self.assertIn("export const LEAGUE_BANNED_DISPLAY_WORDS: readonly string[] = ['질투', '집착', '신경성', '멘탈 회복력']", engine)
        self.assertEqual(league20.LEAGUE_BANNED_OUTPUT_WORDS, ('질투', '집착', '신경성', '멘탈 회복력'))


if __name__ == '__main__':
    unittest.main()
