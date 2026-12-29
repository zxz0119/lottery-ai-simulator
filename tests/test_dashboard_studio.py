"""Contract tests for the desktop dashboard and its offline HTML export."""
import json
import re
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path

from lottery_sim import dashboard as d
from lottery_sim.dashboard_layout import _summary_markup
from lottery_sim.fastapi_app import _inject_user_bar, _render_login_page, _render_register_page
from lottery_sim.recommendation_tracking import RecommendationRecord


def payload(page):
    match = re.search(r'<script type="application/json" id="workspace-data">(.*?)</script>', page, re.S)
    if not match:
        raise AssertionError("Missing dashboard data for the ticket and history readers")
    return json.loads(match[1])


def record(**changes):
    original = RecommendationRecord("pl5", "排列五", "2026263", "2026264", 1,
                                    "排列五直选机器学习", "08763", "示例理由",
                                    generated_at="2026-10-02 18:09:53", run_id="a")
    return replace(original, **changes)


class StudioTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.reports = self.root / "reports/latest"
        self.reports.mkdir(parents=True)
        self.normalized = self.root / "data/normalized"
        self.normalized.mkdir(parents=True)

    def model(self):
        return d.load_dashboard_model(self.reports)

    def test_recommendation_is_home_with_one_toolbar_and_restartable_tutorial(self):
        page = d.render_dashboard_html(self.model())
        self.assertIn('data-workspace-page="generate" class="workspace-page active"', page)
        self.assertEqual(page.count('id="workspace-game"'), 1)
        self.assertIn('id="ticket-numbers"', page)
        self.assertIn('id="candidate-list"', page)
        self.assertIn('id="start-guide"', page)
        self.assertIn('id="skip-guide"', page)
        self.assertIn('id="guide-next"', page)
        self.assertIn('id="generation-settings"', page)
        self.assertNotIn('class="workspace-sidebar"', page)
        self.assertNotIn(str(self.reports), page)
        self.assertNotIn('window.location.replace', page)
        self.assertNotIn('<script src=', page)
        self.assertEqual(set(payload(page)), set(d.GAME_NAMES))
        self.assertEqual(payload(page)["pl5"]["primary"], [])

    def test_guide_has_one_floating_card_and_an_accessible_auto_start_switch(self):
        page = d.render_dashboard_html(self.model())
        guide = re.search(r'<section id="tutorial".*?</section>', page, re.S)[0]
        self.assertIn('id="guide-spotlight"', guide)
        self.assertIn('role="dialog"', guide)
        self.assertIn('aria-labelledby="guide-title"', guide)
        self.assertIn('aria-describedby="guide-body"', guide)
        self.assertIn('id="guide-step"', guide)
        self.assertIn('id="close-guide"', guide)
        self.assertIn('aria-label="关闭教程"', guide)
        self.assertRegex(guide, r'<input [^>]*id="guide-auto"[^>]*role="switch"')
        self.assertIn('每个彩种首次使用时自动引导', guide)
        self.assertIn('aria-controls="tutorial"', page)
        self.assertNotIn('data-action=', guide)

    def test_ticket_retains_leading_zero_all_rows_real_draw_and_reference(self):
        (self.normalized / "pl5.csv").write_text(
            "issue,draw_date,number,source\n2025264,2025-10-03,99999,test\n26263,2026-09-30,01042,test\n",
            encoding="utf-8-sig")
        (self.reports / "recommend-ml-pl5.txt").write_text(
            "最新期号：26263\n" + "".join(
                f"{rank} | 排列五直选机器学习 | {rank:05d} | 示例\n" for rank in range(1, 12)),
            encoding="utf-8-sig")
        (self.reports / "recommend-pl5.txt").write_text(
            "1 | 热号 | 01234 | 示例\n2 | 随机基线 | 00000 | 示例\n", encoding="utf-8")
        model = self.model()
        game = next(x for x in model.games if x.code == "pl5")
        self.assertEqual(game.analysis.latest_issue, "26263")
        self.assertEqual(game.analysis.draw_count, 2)
        item = payload(d.render_dashboard_html(model))["pl5"]
        self.assertEqual(item["draw"], "01042")
        self.assertEqual(item["target"], "26264")
        self.assertEqual(len(item["primary"]), 11)
        self.assertEqual(item["primary"][0]["number"], "00001")
        self.assertEqual(item["primary"][-1]["number"], "00011")
        self.assertEqual([x["number"] for x in item["reference"]], ["01234"])

    def test_old_report_does_not_acquire_a_future_issue_from_new_draws(self):
        (self.normalized / "pl5.csv").write_text(
            "issue,draw_date,number\n2026265,2026-10-06,12345\n", encoding="utf-8")
        (self.reports / "recommend-ml-pl5.txt").write_text(
            "最新期号：2026263\n1 | 排列五直选机器学习 | 08763 | 示例\n", encoding="utf-8")
        item = payload(d.render_dashboard_html(self.model()))["pl5"]
        self.assertNotEqual(item["target"], "2026266")
        self.assertNotEqual(item["status"], "待开奖")

    def test_history_is_encoded_once_and_keeps_separate_runs_and_amount_basis(self):
        model = self.model()
        base = next(g for g in model.games if g.code == "pl5")
        records = (record(reason="</script><img src=x>", run_id="newer", generated_at="2026-10-02 18:00:00"),
                   record(run_id="earlier", numbers="12345", status="checked", draw_numbers="54321",
                          generated_at="2026-10-02 16:00:00"))
        game = replace(base, recent_recommendations=records)
        page = d.render_dashboard_html(replace(model, games=(game,)))
        self.assertNotIn("</script><img src=x>", page)
        batches = payload(page)["pl5"]["batches"]
        self.assertEqual([b["run"] for b in batches], ["newer", "earlier"])
        self.assertEqual(batches[0]["rows"][0]["number"], "08763")
        self.assertTrue(batches[1]["rows"][0]["basis"])
        self.assertEqual(batches[1]["rows"][0]["hits"], [2])
        self.assertEqual(payload(page)["pl5"]["primary"][0]["number"], "08763")
        self.assertEqual(page.count("2026-10-02 16:00:00"), 1)

    def test_history_opens_the_shown_ml_run_even_when_a_later_baseline_exists(self):
        model = self.model()
        game = next(g for g in model.games if g.code == "pl5")
        records = (record(), record(run_id="baseline", strategy_name="五位随机基线",
                                    numbers="59483", generated_at="2026-10-02 18:09:54"))
        candidate = d.DashboardCandidate(1, records[0].strategy_name, "08763")
        game = replace(game, recent_recommendations=records, candidates=(candidate,))
        item = payload(d.render_dashboard_html(replace(model, games=(game,))))["pl5"]
        self.assertEqual(item["batches"][item["primaryBatch"]]["run"], "a")
        self.assertEqual(item["batches"][0]["run"], "baseline")

    def test_auth_pages_share_the_brand_and_account_is_in_the_toolbar(self):
        page = _inject_user_bar(d.render_dashboard_html(self.model()), 'demo<&"')
        self.assertIn('data-account="demo&lt;&amp;&quot;"', page)
        self.assertLess(page.index('action="/logout"'), page.index('id="workspace-game"'))
        self.assertNotIn('position:sticky;top:0;z-index:20', page)
        for auth_page in (_render_login_page(), _render_register_page()):
            self.assertIn('class="brand-symbol"', auth_page)
            self.assertNotIn('admin / admin', auth_page)

    def test_show_draw_zones_correctly_for_compound_games(self):
        model = self.model()
        cases = {
            "ssq": ("01 02 03 04 05 06 + 08", "02 07 08 09 10 12 + 01", [1], [0]),
            "dlt": ("01 02 03 04 05 + 06 10", "01 06 12 25 33 + 03 10", [0, 6], [0, 6]),
            "qlc": ("01 02 03 04 05 06 07", "02 08 09 10 11 12 13 + 07", [1, 6], [0, 7]),
            "qxc": ("0 1 2 3 4 5 + 12", "1 0 2 9 8 5 + 12", [2, 5, 6], [2, 5, 6]),
            "kl8": ("01 02 03 04 05 06 07 08 09 10", "02 07 09 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27", [1, 6, 8], [0, 1, 2]),
        }
        for code, (picks, draw, hits, draw_hits) in cases.items():
            with self.subTest(code=code):
                game = next(g for g in model.games if g.code == code)
                row = record(game_code=code, numbers=picks, draw_numbers=draw, status="checked")
                game = replace(game, recent_recommendations=(row,))
                item = payload(d.render_dashboard_html(replace(model, games=(game,))))[code]
                detail = item["batches"][0]["rows"][0]
                self.assertEqual((detail["hits"], detail["drawHits"]), (hits, draw_hits))

    def test_position_games_compare_each_index_and_other_games_respect_zones(self):
        for code, numbers, draw, expected in [
            ("pl5", "12345", "54321", ("号码 1/5", "3", "1 2 4 5")),
            ("pl3", "000", "010", ("号码 2/3", "0 0", "0")),
            ("3d", "1 2 3", "3 2 1", ("号码 1/3", "2", "1 3")),
            ("qxc", "0 1 2 3 4 5 + 13", "5 4 2 1 0 3 + 13", ("前六位 1/6，特别号 1/1", "2 + 13", "0 1 3 4 5")),
            ("ssq", "01 02 03 04 05 06 + 08", "02 07 08 09 10 12 + 01",
             ("红球 1/6，蓝球 0/1", "02", "01 03 04 05 06 + 08")),
        ]:
            with self.subTest(game=code):
                self.assertEqual(d._recommendation_hit_detail(record(
                    game_code=code, status="checked", numbers=numbers, draw_numbers=draw)), expected)

    def test_empty_summary_does_not_show_a_different_games_payout(self):
        game = next(g for g in self.model().games if g.code == "pl5")
        text = "推荐长期表现汇总\n奖金口径：历史估算 99 注\n彩种 | 策略\n--- | ---\n双色球 | 热号"
        self.assertNotIn("99 注", _summary_markup(game, text))

    def test_analysis_can_switch_sections_without_scrolling_past_other_charts(self):
        (self.normalized / "pl5.csv").write_text(
            "issue,draw_date,number\n2026263,2026-09-30,17142\n", encoding="utf-8")
        page = d.render_dashboard_html(self.model())
        for key in ("frequency", "omission", "ranges", "scores"):
            self.assertIn(f'data-insight="{key}"', page)
            self.assertIn(f'data-insight-panel="{key}"', page)
        self.assertNotIn("号码频率遗漏排行", page)

    def test_normalized_dates_with_mixed_issue_widths_match_saved_history(self):
        item = record(history_until_issue="26263", target_issue="26264")
        dates = {"2026263": "2026-09-30", "2026264": "2026-10-05"}
        self.assertEqual(d._recommendation_target_draw_dates([item], dates, "pl5"), {"26264": "2026-10-05"})

    def test_dashboard_prefers_an_available_ml_run_when_reports_are_missing(self):
        model = self.model()
        game = next(g for g in model.games if g.code == "pl5")
        records = (record(), record(run_id="baseline", strategy_name="五位随机基线",
                                    numbers="59483", generated_at="2026-10-02 18:09:54"))
        game = replace(game, recent_recommendations=records)
        item = payload(d.render_dashboard_html(replace(model, games=(game,))))["pl5"]
        self.assertEqual(item["primary"][0]["number"], "08763")
        self.assertEqual(item["reference"], [])

    def test_frozen_build_includes_offline_ui_files(self):
        script = Path("scripts/build_exe.ps1").read_text(encoding="utf-8")
        self.assertIn("src/lottery_sim/web", script)
        exported = d.export_dashboard_snapshot(self.model(), self.root / "exports", "html")
        markup = exported.read_text(encoding="utf-8")
        self.assertIn("候选号码", markup)
        self.assertIn("新手教程", markup)
        self.assertIn("function refreshDashboardPage", markup)


if __name__ == "__main__":
    unittest.main()
