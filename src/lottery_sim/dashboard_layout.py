"""Shared HTML for the local server, multi-user server and offline exports."""
import html
import re
from pathlib import Path

from lottery_sim import dashboard as d
from lottery_sim.dashboard_ticket import workspace_data


def asset(name):
    return (Path(__file__).with_name("web") / name).read_text(encoding="utf-8")


def layout_js():
    return asset("guide.js") + "\n" + asset("studio.js")


_ICONS = {
    "book": '<path d="M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14"/>',
    "tune": '<path d="M3 7h5m5 0h8M3 17h9m5 0h4"/><circle cx="10.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
    "gear": '<path d="m9 4 1-2h4l1 2 2 1 2.4-.4 2 3.5-1.6 1.8v4.2l1.6 1.8-2 3.5L17 19l-2 1-1 2h-4l-1-2-2-1-2.4.4-2-3.5 1.6-1.8V9.9L2.6 8.1l2-3.5L7 5Z"/><circle cx="12" cy="12" r="3.3"/>',
    "spark": '<path d="m10 3 2.4 6.6L19 12l-6.6 2.4L10 21l-2.4-6.6L1 12l6.6-2.4L10 3Zm9-2v6m-3-3h6m-3 13v4m-2-2h4"/>',
    "next": '<path d="m9 5 7 7-7 7"/>', "prev": '<path d="m15 5-7 7 7 7"/>',
    "down": '<path d="m6 9 6 6 6-6"/>', "arrow": '<path d="M3 12h17m-6-6 6 6-6 6"/>',
    "close": '<path d="m6 6 12 12M6 18 18 6"/>',
    "compass": '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.2 5.8L8 16l2.2-5.8Z"/>',
    "database": '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5m0 7c0 4-16 4-16 0"/>',
    "refresh": '<path d="M20 10a8.5 8.5 0 0 0-15-4L3 9m0-5v5h5m-4 5a8.5 8.5 0 0 0 15 4l2-3m0 5v-5h-5"/>',
    "logout": '<path d="M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5"/>',
}


def icon(name):
    return f'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">{_ICONS[name]}</svg>'


LOGO = """<svg class="brand-symbol" viewBox="0 0 40 40" aria-hidden="true">
<path fill="currentColor" d="M3 17 17 3q3-3 6 0l5 5L9 27l-6-6q-2-2 0-4Z"/>
<path fill="#f05c36" d="m12 29 18-18 6 6q3 3 0 6L22 37q-2 2-5 0l-5-5Z"/>
<path fill="#db951d" d="m32 1 1.8 4.2L38 7l-4.2 1.8L32 13l-1.8-4.2L26 7l4.2-1.8Z"/>
</svg>"""


def _nav(key, label, active=False):
    current = "page" if active else "false"
    return f'<button type="button" data-workspace-nav="{key}" aria-current="{current}">{label}</button>'


def _ticket_pattern():
    """Fine security-print lines, drawn once at the ticket's aspect ratio."""
    waves = "".join(
        f'<path d="M{-55 + i * 5} {250 - i * 2} C{120 + i * 7} {45 + i * 4} '
        f'{263 + i * 4} {341 - i * 4} {425 + i * 4} {107 - i * 4} S640 {15 + i * 3} 700 60"/>'
        for i in range(35)
    )
    arcs = "".join(
        f'<ellipse cx="519" cy="22" rx="{82 + i * 3}" ry="{29 + i * 3}" transform="rotate({-50 + i * 2} 519 22)"/>'
        for i in range(27)
    )
    return f"""<svg class="engraving" viewBox="0 0 580 280" preserveAspectRatio="none" aria-hidden="true">
    <defs><pattern id="gold-dots" width="8" height="8" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r=".7" fill="#ffdd91" opacity=".35"/></pattern></defs>
    <path d="M0 0H240L0 182Z" fill="url(#gold-dots)"/>
    <g stroke="#ffdf94" stroke-width=".75" fill="none" opacity=".16">{waves}</g>
    <g stroke="#ffe9b4" stroke-width=".8" fill="none" opacity=".21">{arcs}</g>
    </svg>"""


def _toolbar(games):
    default = next((g.code for g in games if g.candidates or g.recent_recommendations), "")
    if not default and games:
        default = games[d._default_game_index(games)].code
    options = "".join(
        f'<option value="{html.escape(g.code)}"{" selected" if g.code == default else ""}>{html.escape(g.name)}</option>'
        for g in games
    )
    toolbar_actions = "".join(
        f'<button type="button" class="primary" data-action="daily" data-game="{html.escape(g.code)}"'
        f' data-workspace-game="{html.escape(g.code)}">{icon("spark")}生成推荐</button>' for g in games
    )
    return f"""
<header class="masthead">
  <h1>{LOGO}<span>彩票模拟</span><sup>AI</sup></h1>
  <nav aria-label="主导航" class="main-nav">
    {_nav("generate", "推荐", True)}{_nav("history", "历史核验")}{_nav("analysis", "数据分析")}
  </nav>
  <div class="tools">
    <button id="start-guide" type="button" aria-haspopup="dialog" aria-controls="tutorial" aria-expanded="false">{icon("book")}新手教程</button>
    <button type="button" data-workspace-nav="settings" aria-label="设置" title="设置">{icon("gear")}</button>
    <!--account-->
  </div>
</header>
<div class="workspace-toolbar">
  <div class="game-title">
    <label class="game-select"><select id="workspace-game" aria-label="选择彩种">{options}</select>{icon("down")}</label>
    <span id="workspace-title"></span>
  </div>
  <div id="primary-actions">
    <button type="button" class="outline" id="open-settings" aria-haspopup="dialog">{icon("tune")}<span id="count-label">设置 · 10 组</span></button>
    {toolbar_actions}
  </div>
  <button type="button" class="outline" id="sync-history" hidden>{icon("refresh")}更新开奖</button>
  <button type="button" class="outline" id="back-home" hidden>{icon("prev")}返回推荐</button>
</div>
<section id="tutorial" class="guide" aria-label="新手教程" hidden>
  <div id="guide-spotlight" aria-hidden="true"></div>
  <div id="guide-card" role="dialog" aria-labelledby="guide-title" aria-describedby="guide-body" tabindex="-1">
    <header>
      <h2 id="guide-title"></h2>
      <span id="guide-step" role="status"></span>
      <button id="close-guide" type="button" aria-label="关闭教程">{icon("close")}</button>
    </header>
    <p id="guide-body" aria-live="polite"></p>
    <label class="guide-preference">
      <input type="checkbox" id="guide-auto" role="switch" checked>
      每个彩种首次使用时自动引导
    </label>
    <footer>
      <button id="skip-guide" type="button">跳过</button>
      <button id="guide-next" type="button">下一步</button>
    </footer>
  </div>
</section>"""


def _recommendation():
    return f"""
<div class="recommendation-grid">
  <div class="spotlight">
    <article class="ticket" aria-label="当前号码">
      {_ticket_pattern()}
      <header><h2 id="ticket-heading">本期推荐</h2><span id="ticket-status"></span></header>
      <div id="ticket-numbers" aria-live="polite"></div>
      <footer class="ticket-stub">
        <div class="stub-data"><span id="last-label">最新开奖</span><strong id="last-draw"></strong></div>
        <button type="button" id="review-draw">开奖核验{icon("arrow")}</button>
      </footer>
    </article>
    <aside class="panel welcome" id="welcome">
      <span class="welcome-icon">{icon("compass")}</span>
      <div><h3 id="welcome-title">第一次使用？</h3><p id="welcome-text">跟着做一遍，从生成号码到核对开奖。</p></div>
      <button class="link" id="welcome-action" type="button"><span>开始引导</span>{icon("arrow")}</button>
    </aside>
  </div>
  <section class="panel candidate-panel">
    <header class="split">
      <div class="candidate-title"><h2 id="candidate-heading">候选号码</h2><span id="candidate-total"></span></div>
      {_pager("candidate")}
    </header>
    <div id="candidate-list" aria-labelledby="candidate-heading"></div>
    <div class="candidate-bottom" id="candidate-bottom" hidden>
      <span id="selected-strategy"></span><button class="link" type="button" id="switch-group">参考候选</button>
    </div>
  </section>
</div>"""


def _pager(prefix):
    return f"""<div class="pager" id="{prefix}-pager">
    <button type="button" aria-label="上一页" id="{prefix}-prev">{icon("prev")}</button>
    <span id="{prefix}-page" role="status"></span>
    <button type="button" aria-label="下一页" id="{prefix}-next">{icon("next")}</button>
    </div>"""


def _history(games, summary_text):
    summaries = "".join(_game_section(game, _summary_markup(game, summary_text)) for game in games)
    return f"""
<nav class="subnav" aria-label="历史展示">
  <button type="button" data-history-view="records" aria-pressed="true">全部记录</button>
  <button type="button" data-history-view="summary" aria-pressed="false">长期汇总</button>
  <button type="button" data-history-view="batches" aria-pressed="false">生成批次</button>
</nav>
<div id="history-reader">
  <div id="batch-tools" class="panel" hidden>
    <label>选择生成批次<select data-batch-picker aria-label="选择生成批次"></select></label>
    <p id="batch-stats"></p>
  </div>
  <div id="draw-filter" class="split" hidden><span></span><button type="button" class="link">查看全部记录</button></div>
  <div class="history-grid">
    <section class="panel history-index">
      <header class="split"><h2>推荐记录</h2>{_pager("history")}</header>
      <div id="history-list"></div>
    </section>
    <section class="panel comparison" id="history-comparison" aria-live="polite"></section>
  </div>
</div>
<div id="history-summary" hidden>{summaries}</div>"""


def _game_section(game, markup):
    return f'<div data-workspace-game="{html.escape(game.code)}">{markup}</div>'


def _summary_markup(game, summary_text):
    scoped = d._filter_summary_for_game(summary_text, game)
    headers, rows, notes = [], [], []
    for line in scoped.splitlines():
        if '|' in line:
            cells = [cell.strip() for cell in line.split('|')]
            if all(re.fullmatch(r'[-: ]+', cell or '-') for cell in cells):
                continue
            if not headers:
                headers = cells
            else:
                rows.append(cells)
        elif line.startswith(('统计口径', '奖金口径')):
            notes.append(line)
    table = ''
    if rows:
        headings = ''.join('<th>'+html.escape(cell)+'</th>' for cell in headers)
        body = ''.join('<tr>'+''.join('<td>'+html.escape(cell)+'</td>' for cell in row)+'</tr>' for row in rows)
        table = '<table><thead><tr>'+headings+'</tr></thead><tbody>'+body+'</tbody></table>'
    elif scoped.strip() and not headers:
        table = '<div class="summary-text">'+''.join('<p>'+html.escape(line)+'</p>' for line in scoped.splitlines() if line.strip())+'</div>'
        notes = []
    else:
        table = '<p class="empty">暂无该彩种长期统计。</p>'
    notes_html = ''.join('<p class="panel-note">'+html.escape(note)+'</p>' for note in notes)
    return '<section class="panel"><h2>'+html.escape(game.name)+' 长期汇总</h2>'+table+notes_html+'</section>'


def _report_reader(game):
    tabs, panels = [], []
    for index, (title, text) in enumerate(game.reports.items()):
        if not text:
            continue
        key = str(index)
        tabs.append(f'<button type="button" class="action-button" data-report-tab="{key}">{html.escape(title)}</button>')
        panels.append(f'<section data-report-panel="{key}"><h2>{html.escape(game.name)} {html.escape(title)}</h2><pre>{html.escape(text)}</pre></section>')
    return '<section class="panel report-reader"><nav class="report-reader-tabs" aria-label="报告类型">'+''.join(tabs)+'</nav>'+''.join(panels)+'</section>' if tabs else '<section class="panel"><p class="empty">暂无该彩种报告。</p></section>'


def _generation_settings(games):
    panes = []
    for game in games:
        code = html.escape(game.code)
        panes.append(f"""
    <div data-game-pane="{code}" data-workspace-game="{code}">
      <div class="other-actions">
        <button type="button" data-action="generate" data-game="{code}">用本地数据生成</button>
        <button type="button" data-action="update-data" data-game="{code}">仅更新开奖</button>
      </div>
      {d._render_ml_controls(game)}
    </div>""")
    return f"""
<dialog id="generation-settings" aria-labelledby="settings-heading">
  <header class="split"><h2 id="settings-heading">生成设置</h2>
    <button type="button" aria-label="关闭设置" data-close-dialog>{icon("close")}</button>
  </header>
  <div class="dialog-body">{"".join(panes)}</div>
  <footer class="split"><button type="button" data-close-dialog>取消</button>
    <button class="primary compact" id="apply-settings" type="button">保存设置</button>
  </footer>
</dialog>"""


def _progress():
    return f"""
<section id="action-log" class="panel" hidden>
  <div class="split">
    <div class="job-message" role="status"><strong id="action-status">就绪</strong><span id="action-summary"></span></div>
    <div class="inline-actions">
      <button type="button" class="link" id="refresh-dashboard-data" hidden>重新读取结果</button>
      <button type="button" id="show-log">执行日志</button>
      <button type="button" aria-label="关闭任务提示" id="clear-action-output">{icon("close")}</button>
    </div>
  </div>
  <div id="progress-panel" hidden>
    <progress id="action-progress" max="100" value="0" aria-label="任务进度"></progress>
    <div class="split"><span id="progress-stage"></span><span id="progress-elapsed"></span><span id="progress-remaining"></span></div>
  </div>
</section>
<dialog id="action-details" aria-labelledby="log-heading">
  <header class="split"><h2 id="log-heading">执行日志</h2><button type="button" aria-label="关闭日志" data-close-dialog>{icon("close")}</button></header>
  <pre id="action-output"></pre>
</dialog>"""


def render_workspace(model):
    games = model.games
    analyses = "".join(_game_section(g, d._render_game_analysis(g)) for g in games)
    overviews = "".join(_game_section(g, d._render_game_overview(g)) for g in games)
    reports = "".join(_game_section(g, _report_reader(g)) for g in games)
    return f"""
{_toolbar(games)}
{_progress()}
<section data-workspace-page="generate" class="workspace-page active" aria-label="推荐">
  {_recommendation()}
</section>
<section data-workspace-page="history" class="workspace-page" aria-label="历史核验">
  {_history(games, model.recommendation_summary)}
</section>
<nav class="subnav" id="analysis-switch" aria-label="分析展示" hidden>
  <button type="button" data-insight="frequency" aria-pressed="true">号码频率</button>
  <button type="button" data-insight="omission" aria-pressed="false">遗漏排行</button>
  <button type="button" data-insight="ranges" aria-pressed="false">和值与分区</button>
  <button type="button" data-insight="scores" aria-pressed="false">候选评分</button>
  {_nav("overview", "总览")}{_nav("reports", "原始报告")}
</nav>
<section data-workspace-page="analysis" class="workspace-page" aria-label="号码分析">{analyses}</section>
<section data-workspace-page="overview" class="workspace-page" aria-label="总览">{overviews}</section>
<section data-workspace-page="reports" class="workspace-page" aria-label="原始报告">{reports}</section>
<section data-workspace-page="settings" class="workspace-page" aria-label="设置">{d._render_backend_panel(model)}</section>
<footer class="workspace-footer">
  <span>{icon("database")}<span id="data-through"></span></span>
  <span>仅供模拟研究，历史结果不代表未来表现</span>
</footer>
{_generation_settings(games)}
<script type="application/json" id="workspace-data">{workspace_data(games)}</script>"""
