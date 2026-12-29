"""Read-only data for the recommendation ticket and history reader."""
import json
from dataclasses import asdict

from lottery_sim import dashboard as d
from lottery_sim.draw_metadata import PAYOUT_BASIS_LABELS
from lottery_sim.issue_calendar import next_issue_from_latest_draw


def _hits(record):
    """Return selected and drawn positions, keeping zones and repeated digits distinct."""
    if record.status != "checked" or not record.draw_numbers:
        return [], []
    code = record.game_code
    picks = d._split_number_sections(code, record.numbers)
    draws = d._split_number_sections(code, record.draw_numbers)
    if code == "qlc":
        # A basic selection can also match the separately drawn special number.
        draws = (sum(draws, ()),)
    hits, drawn = [], []
    left = right = 0
    for pick, draw in zip(picks, draws):
        hits.extend(left + i for i in sorted(d._matched_indices(code, pick, draw)))
        drawn.extend(right + i for i in sorted(d._matched_indices(code, draw, pick)))
        left += len(pick)
        right += len(draw)
    return hits, drawn


def _history_row(record):
    detail = d._recommendation_hit_detail(record)
    hits, drawn = _hits(record)
    checked = record.status == "checked"
    return {
        "rank": record.rank, "number": record.numbers, "strategy": record.strategy_name,
        "draw": record.draw_numbers, "checked": checked, "hits": hits, "drawHits": drawn,
        "detail": detail, "prize": record.prize_level or ("未中奖" if checked else "待开奖"),
        "payout": d._format_dashboard_amount(record.payout),
        "basis": PAYOUT_BASIS_LABELS.get(record.payout_basis, "估算") if checked else "",
    }


def _batch_data(batch):
    return {
        "run": batch.run_id, "generated": batch.generated_at, "issue": batch.target_issue,
        "date": batch.target_draw_date, "pending": batch.pending_count, "winning": batch.winning_count,
        "payout": d._format_dashboard_amount(batch.payout),
        "rows": [_history_row(r) for r in batch.records],
    }


def _same_issue(first, second):
    return bool(first and second and d._issue_sort_value(first) == d._issue_sort_value(second))


def _ticket_data(game):
    analysis = game.analysis
    batches = d._recommendation_batches((game,))
    primary = d._primary_candidates(game)
    primary_set = set(primary)
    reference = [c for c in game.candidates if c not in primary_set and "随机" not in c.strategy]
    report = game.reports.get("机器学习候选") or game.reports.get("候选", "")
    cutoff = d._parse_metric(report, "最新期号")
    matched = None
    if primary:
        # An old report must not inherit a different run's target or saved status.
        picks = {(c.strategy, c.number) for c in primary}
        for batch in batches:
            if cutoff and not _same_issue(cutoff, batch.records[0].history_until_issue):
                continue
            if picks.issubset({(r.strategy_name, r.numbers) for r in batch.records}):
                matched = batch
                break
    elif batches:
        newest = [b for b in batches if _same_issue(b.target_issue, batches[0].target_issue)]
        matched = next((b for b in newest if any("机器学习" in r.strategy_name for r in b.records)), None)
        if not matched:
            matched = next((b for b in newest if any("随机" not in r.strategy_name for r in b.records)), batches[0])
        candidates = [d.DashboardCandidate(r.rank, r.strategy_name, r.numbers) for r in matched.records]
        primary = [c for c in candidates if "机器学习" in c.strategy] or candidates
        reference = [c for c in candidates if c not in primary and "随机" not in c.strategy]
    target = matched.target_issue if matched else ""
    if not target and analysis.latest_issue and (not primary or _same_issue(cutoff, analysis.latest_issue)):
        try:
            target = next_issue_from_latest_draw(
                game.code, analysis.latest_issue, analysis.latest_draw_date
            ).issue
        except (ValueError, OverflowError):
            pass
    if not primary:
        status = "待生成"
    elif matched and not matched.pending_count:
        status = "已核验"
    elif target and analysis.latest_issue and d._issue_sort_value(target) <= d._issue_sort_value(analysis.latest_issue):
        status = "待核验"
    elif cutoff and analysis.latest_issue and d._issue_sort_value(cutoff) < d._issue_sort_value(analysis.latest_issue):
        status = "历史报告"
    else:
        status = "待开奖" if target else "已有报告"
    return {
        "name": game.name, "target": target, "status": status, "saved": matched is not None,
        "primaryBatch": batches.index(matched) if matched is not None else None,
        "issue": analysis.latest_issue, "date": analysis.latest_draw_date, "draw": analysis.latest_draw_numbers,
        "primary": [asdict(c) for c in primary], "reference": [asdict(c) for c in reference],
        "batches": [_batch_data(b) for b in batches],
    }


def workspace_data(games):
    # A script element is raw text even when its MIME type is application/json.
    data = {game.code: _ticket_data(game) for game in games}
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
