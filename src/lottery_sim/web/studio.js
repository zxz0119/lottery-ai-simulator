// Only display preferences and numeric options are remembered. Reports stay in the workspace.
const studio = (() => {
  const $ = id => document.getElementById(id);
  const all = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const on = (id, fn) => $(id).addEventListener('click', fn);
  const pad = n => String(n).padStart(2, '0');
  const picker = $('workspace-game'), settings = $('generation-settings');
  const owner = document.querySelector('[data-account]')?.dataset.account || '';
  const prefix = 'lottery-ui.v2.' + JSON.stringify(owner) + '.';
  function store(key, value, session = false) {
    try {
      const storage = session ? sessionStorage : localStorage;
      if (value == null) storage.removeItem(prefix + key);
      else storage.setItem(prefix + key, JSON.stringify(value));
    } catch { /* Private browsing and local HTML exports may have no storage. */ }
  }
  function read(key, session = false) {
    try { return JSON.parse((session ? sessionStorage : localStorage).getItem(prefix + key)); }
    catch { return null; }
  }
  let data = JSON.parse($('workspace-data').textContent);
  const code = () => picker.value;
  const current = () => data[code()];
  const state = Object.fromEntries(Object.keys(data).map(key => [key, {
    selected: 0, group: 'primary', history: 0, batch: 0, filter: ''
  }]));
  const choice = () => state[code()];
  const validGame = game => Object.hasOwn(data, game);
  const remembered = read('game');
  if (validGame(remembered)) picker.value = remembered;
  const views = all('[data-workspace-page]').map(n => n.dataset.workspacePage);
  const analysisPages = ['analysis', 'overview', 'reports'];
  let page = views.includes(read('page', true)) ? read('page', true) : 'generate';
  let historyMode = 'records', tutorial = 0, insight = 'frequency';
  let introduced = !!read('introduced');
  const positions = {
    pl5: ['万位', '千位', '百位', '十位', '个位'], pl3: ['百位', '十位', '个位'],
    '3d': ['百位', '十位', '个位'], qxc: ['第一位', '第二位', '第三位', '第四位', '第五位', '第六位', '特别号']
  };
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function makeButton(cls, label, listener) {
    const button = el('button', cls);
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.addEventListener('click', listener);
    return button;
  }
  function parts(number) {
    return String(number || '').split('+').flatMap((section, zone) => {
      const text = section.trim();
      if (!text) return [];
      const values = !zone && positions[code()] && /^\d+$/.test(text) ? Array.from(text) : text.split(/\s+/);
      return values.map(value => ({value, zone}));
    });
  }
  function numbers(number, type, marked = []) {
    const tokens = parts(number);
    const line = el('div', 'numbers ' + type);
    line.dataset.game = code();
    if (tokens.length > 5) line.classList.add('many');
    if (tokens.length >= 10) line.classList.add('long');
    line.setAttribute('aria-label', number);
    for (const [index, item] of tokens.entries()) {
      const cell = el('span', 'unit');
      if (item.zone) cell.classList.add('extra');
      if (index && item.zone !== tokens[index - 1].zone) cell.classList.add('zone-start');
      if (marked.includes(index)) cell.classList.add('matched');
      cell.append(el('b', '', item.value));
      if (type === 'balls' && positions[code()]?.[index]) cell.append(el('small', '', positions[code()][index]));
      line.append(cell);
    }
    return line;
  }
  function pager(prefixName, total, selected) {
    const p = Math.floor(selected / 5), pages = Math.ceil(total / 5);
    $(prefixName + '-pager').hidden = pages <= 1;
    $(prefixName + '-page').textContent = (p + 1) + ' / ' + pages;
    $(prefixName + '-prev').disabled = !p;
    $(prefixName + '-next').disabled = p + 1 >= pages;
    return p * 5;
  }
  function drawTicket() {
    const g = current(), c = choice();
    if (!g[c.group].length) c.group = 'primary';
    const candidates = g[c.group], reference = c.group === 'reference';
    if (c.selected >= candidates.length) c.selected = 0;
    const selected = candidates[c.selected];
    $('candidate-heading').textContent = reference ? '参考候选' : '候选号码';
    $('candidate-total').textContent = candidates.length ? candidates.length + ' 组' : '';
    $('ticket-heading').textContent = selected
      ? (reference ? '参考候选' : (['历史报告', '已核验', '待核验'].includes(g.status) ? '历史推荐' : '本期推荐')) + '   /   第 ' + pad(c.selected + 1) + ' 组'
      : '本期推荐';
    $('ticket-status').textContent = reference ? '策略对照' : g.status;
    $('ticket-numbers').replaceChildren();
    if (selected) {
      $('ticket-numbers').append(numbers(selected.number, 'balls'));
    } else {
      const empty = el('div', 'ticket-empty');
      empty.append(el('h2', '', '生成第一份' + g.name + '推荐'),
        el('p', '', '点击上方“生成推荐”，自动更新开奖并生成候选号码。'));
      $('ticket-numbers').append(empty);
    }
    $('last-label').textContent = g.draw ? '最新开奖' : '尚无本地开奖数据';
    $('last-draw').textContent = g.draw ? (parts(g.draw).length <= 5 ? parts(g.draw).map(x => x.value).join(' ') : '第 ' + g.issue + ' 期') : '';
    $('review-draw').hidden = !g.draw && !g.batches.length;
    const list = $('candidate-list');
    list.replaceChildren();
    const start = pager('candidate', candidates.length, c.selected);
    if (!candidates.length) {
      const empty = el('div', 'no-candidates');
      const mark = el('span', 'ticket-outline');
      mark.setAttribute('aria-hidden', 'true');
      empty.append(mark, el('h3', '', '还没有候选号码'), el('p', '', '生成后可在这里选组和翻页。'));
      list.append(empty);
    }
    candidates.slice(start, start + 5).forEach((item, offset) => {
      const i = start + offset;
      const row = makeButton('candidate-row', '第 ' + (i + 1) + ' 组，' + item.strategy + '，' + item.number, () => {
        c.selected = i;
        drawTicket();
        $('candidate-list').children[offset].focus({preventScroll: true});
      });
      row.setAttribute('aria-pressed', String(c.selected === i));
      row.append(el('span', 'rank', pad(i + 1)), numbers(item.number, 'digits'), el('span', 'selection-mark'));
      list.append(row);
    });
    $('candidate-bottom').hidden = !g.reference.length;
    $('selected-strategy').textContent = selected?.strategy || '';
    $('switch-group').textContent = reference ? '返回主推荐' : '参考候选';
    const beginner = !introduced;
    $('welcome-title').textContent = beginner ? '第一次使用？' : selected ? (reference ? '其他策略' : (g.saved ? '已保存到推荐历史' : '当前报告')) : '从默认设置开始';
    $('welcome-text').textContent = beginner ? '从生成号码到核对开奖，三步上手。' :
      selected ? selected.strategy + (reference ? ' · 用于对照' : ' · 共 ' + candidates.length + ' 组') : '可以直接生成，无需配置大模型。';
    $('welcome-action').querySelector('span').textContent = beginner ? '开始引导' : selected ? '查看历史' : '生成设置';
  }
  function changeCandidatePage(by) {
    const c = choice();
    c.selected = Math.max(0, (Math.floor(c.selected / 5) + by) * 5);
    drawTicket();
  }
  on('candidate-prev', () => changeCandidatePage(-1));
  on('candidate-next', () => changeCandidatePage(1));
  on('switch-group', () => {
    const c = choice();
    c.group = c.group === 'primary' ? 'reference' : 'primary';
    c.selected = 0;
    drawTicket();
  });

  function historyItems() {
    const c = choice();
    const batches = current().batches;
    const selected = historyMode === 'batches' ? batches.slice(c.batch, c.batch + 1)
      : c.filter ? batches.filter(b => sameIssue(b.issue, c.filter)) : batches;
    return selected.flatMap(batch => batch.rows.map(row => ({batch, row})));
  }
  function sameIssue(a, b) {
    const key = n => /^\d{5}$/.test(n) ? '20' + n : n;
    return key(a) === key(b);
  }
  function compare(entry) {
    const panel = $('history-comparison');
    panel.replaceChildren();
    const line = (title, value, marks) => {
      const group = el('div', 'compare-line');
      group.append(el('span', '', title), numbers(value, 'grid-numbers', marks));
      panel.append(group);
    };
    if (!entry) {
      if (current().draw) {
        panel.append(el('h2', '', '第 ' + current().issue + ' 期'));
        line('开奖', current().draw);
      }
      panel.append(el('p', 'empty', choice().filter ? '这一期没有保存过推荐，无法核对。' : '生成并保存推荐后，可在这里核对开奖。'));
      return;
    }
    const {batch, row} = entry;
    const heading = el('header', 'split');
    const style = row.checked ? (row.prize === '未中奖' ? 'no-prize' : 'checked') : 'pending';
    heading.append(el('h2', '', '第 ' + batch.issue + ' 期'), el('strong', style, row.prize));
    panel.append(heading, el('p', 'panel-note', row.strategy + '　·　第 ' + row.rank + ' 组'));
    line('推荐', row.number, row.hits);
    if (row.checked && row.draw) {
      line('开奖', row.draw, row.drawHits);
      if (row.detail) {
        const label = positions[code()] ? row.detail[0].replace(/^号码 /, '同位置命中 ') : row.detail[0];
        panel.append(el('strong', 'hit-summary', label),
          el('p', 'panel-note', '命中 ' + row.detail[1] + '　·　未中 ' + row.detail[2]));
      }
      panel.append(el('p', 'award', '模拟奖金 ' + row.payout + ' 元　·　' + row.basis));
    } else {
      panel.append(el('p', 'panel-note', (batch.date ? '预计 ' + batch.date + ' 开奖。' : '') + '开奖后点击“更新开奖”核验。'));
    }
    panel.append(el('p', 'run-meta', [batch.generated, batch.run ? '批次 ' + batch.run : '', row.checked && batch.date ? '开奖 ' + batch.date : ''].filter(Boolean).join('　·　')));
  }
  const batches = document.querySelector('[data-batch-picker]');
  function drawHistory() {
    const g = current(), c = choice();
    all('[data-history-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.historyView === historyMode)));
    $('history-reader').hidden = historyMode === 'summary';
    $('history-summary').hidden = historyMode !== 'summary';
    if (historyMode === 'summary') return;
    $('batch-tools').hidden = historyMode !== 'batches';
    $('draw-filter').hidden = !c.filter;
    $('draw-filter').firstElementChild.textContent = '仅看第 ' + c.filter + ' 期';
    if (historyMode === 'batches') {
      if (c.batch >= g.batches.length) c.batch = 0;
      batches.replaceChildren(...g.batches.map((b, i) => new Option([b.issue + ' 期', b.generated, b.rows.length + ' 组', b.run].filter(Boolean).join(' · '), String(i))));
      batches.disabled = !g.batches.length;
      batches.value = String(c.batch);
      const batch = g.batches[c.batch];
      $('batch-stats').textContent = batch ? ['共 ' + batch.rows.length + ' 组', '待开奖 ' + batch.pending, '中奖 ' + batch.winning, '模拟奖金（含估算）' + batch.payout + ' 元'].join('　·　') : '暂无生成批次。';
    }
    const entries = historyItems();
    if (c.history >= entries.length) c.history = 0;
    const start = pager('history', entries.length, c.history);
    const list = $('history-list');
    list.replaceChildren();
    entries.slice(start, start + 5).forEach(({row, batch}, offset) => {
      const i = start + offset;
      const button = makeButton('history-row', batch.issue + ' 期，第 ' + row.rank + ' 组，' + row.number, () => {
        c.history = i;
        drawHistory();
        list.children[offset].focus({preventScroll: true});
      });
      button.setAttribute('aria-pressed', String(c.history === i));
      const top = el('span', 'split');
      top.append(el('span', '', batch.issue + ' 期 · 第 ' + row.rank + ' 组'), el('small', '', row.checked ? '已开奖' : '待开奖'));
      button.append(top, el('strong', '', row.number));
      list.append(button);
    });
    if (!entries.length) list.append(el('p', 'empty', '暂无推荐记录'));
    compare(entries[c.history]);
  }
  function setHistory(mode, filter = '') {
    historyMode = mode;
    choice().history = 0;
    choice().filter = filter;
    drawHistory();
  }
  function openSelection() {
    const g = current(), c = choice(), selected = g[c.group][c.selected];
    historyMode = 'records';
    c.filter = '';
    const batch = c.group === 'primary' ? g.batches[g.primaryBatch] : null;
    const index = selected ? historyItems().findIndex(entry =>
      (!batch || entry.batch === batch) && (!g.target || sameIssue(entry.batch.issue, g.target)) &&
      entry.row.number === selected.number && entry.row.strategy === selected.strategy) : -1;
    c.history = Math.max(0, index);
    go('history');
  }
  all('[data-history-view]').forEach(b => b.addEventListener('click', () => setHistory(b.dataset.historyView)));
  $('draw-filter').querySelector('button').addEventListener('click', () => setHistory('records'));
  batches.addEventListener('change', () => { choice().batch = Number(batches.value); setHistory('batches'); });
  on('history-prev', () => { choice().history = Math.max(0, (Math.floor(choice().history / 5) - 1) * 5); drawHistory(); });
  on('history-next', () => { choice().history = (Math.floor(choice().history / 5) + 1) * 5; drawHistory(); });
  on('review-draw', () => { go('history'); setHistory('records', current().issue); });
  function tabs(scope, key, value) {
    all('[data-' + key + '-tab]', scope).forEach(item => {
      const selected = item.getAttribute('data-' + key + '-tab') === value;
      item.setAttribute('aria-pressed', String(selected));
    });
    all('[data-' + key + '-panel]', scope).forEach(panel => {
      panel.hidden = panel.getAttribute('data-' + key + '-panel') !== value;
    });
  }
  function initReportReaders(scope) {
    all('.report-reader', scope).forEach(reader => {
      const buttons = all('[data-report-tab]', reader);
      buttons.forEach(b => b.addEventListener('click', () => tabs(reader, 'report', b.dataset.reportTab)));
      if (buttons.length) tabs(reader, 'report', buttons[0].dataset.reportTab);
    });
  }
  all('[data-settings-tab]').forEach(b => b.addEventListener('click', () => {
    tabs(document, 'settings', b.dataset.settingsTab);
    $('config-save-status').hidden = !['model', 'summary'].includes(b.dataset.settingsTab);
  }));
  function paginateTables(scope) {
    all('table', scope).forEach(table => {
      if (table.closest('.table-scroll')) return;
      const scroll = el('div', 'table-scroll');
      table.before(scroll);
      scroll.append(table);
      const rows = all('tbody > tr', table);
      if (rows.length <= 5) return;
      let start = 0;
      const controls = el('div', 'table-pagination');
      const label = el('span');
      label.setAttribute('role', 'status');
      function update() {
        rows.forEach((r, i) => r.hidden = i < start || i >= start + 5);
        prev.disabled = !start;
        next.disabled = start + 5 >= rows.length;
        label.textContent = '第 ' + (start / 5 + 1) + ' / ' + Math.ceil(rows.length / 5) + ' 页，共 ' + rows.length + ' 条';
      }
      const prev = makeButton('outline', '上一页', () => { start -= 5; update(); });
      const next = makeButton('outline', '下一页', () => { start += 5; update(); });
      prev.textContent = '上一页';
      next.textContent = '下一页';
      controls.append(prev, label, next);
      scroll.after(controls);
      update();
    });
  }

  const paneFor = game => document.querySelector('[data-game-pane="' + game + '"]');
  const fields = pane => all('[data-action-param], [data-position-count], [data-position-enable], [data-combination-mode]', pane);
  const readFields = pane => fields(pane).map(n => n.type === 'checkbox' ? n.checked : n.value);
  function setFields(pane, values) {
    if (!Array.isArray(values) || values.length !== fields(pane).length) return;
    fields(pane).forEach((n, i) => {
      if (n.type === 'checkbox') n.checked = values[i] === true;
      else if (n.tagName === 'SELECT') n.value = values[i] === 'full' ? 'full' : 'top';
      else if (Number.isInteger(+values[i]) && +values[i] >= +n.min && +values[i] <= +n.max) n.value = String(+values[i]);
    });
  }
  function combination(pane) {
    const enabled = pane.querySelector('[data-position-enable]')?.checked;
    const mode = pane.querySelector('[data-combination-mode]');
    const positions = all('[data-position-count]', pane);
    const quantity = pane.querySelector('[name=count]');
    const count = +quantity.value;
    if (!mode) return {count, error: ''};
    positions.forEach(n => n.disabled = !enabled);
    mode.disabled = !enabled;
    const pool = positions.reduce((total, n) => total * Number(n.value), 1);
    const full = enabled && mode.value === 'full';
    const fit = pane.querySelector('[data-fit-count]');
    const preview = pane.querySelector('[data-combination-preview]');
    let error = '';
    if (enabled) {
      if (positions.some(n => !n.validity.valid)) error = '请填写各位置允许的整数。';
      else if (full && pool > 1000) error = '全部组合超过 1000 组，请减少每位数量。';
      else if (!full && count > pool) error = '候选数量超过组合数。';
    }
    const generated = full ? pool : count;
    fit.hidden = !enabled || full || !pool || count <= pool || positions.some(n => !n.validity.valid);
    fit.textContent = '改为 ' + pool + ' 组';
    preview.textContent = enabled ? '组合池共 ' + pool + ' 组。' + (error || '将生成 ' + generated + ' 组，模拟投入 ' + generated * 2 + ' 元。') : '开启后可分别设置每个位置选几个数字。';
    preview.classList.toggle('error', !!error);
    return {count: generated, error};
  }
  const saved = new Map();
  all('[data-game-pane]').forEach(pane => {
    const game = pane.dataset.gamePane;
    setFields(pane, read('fields.' + game));
    fields(pane).filter(n => n.type === 'number' && !n.disabled).forEach(n => n.value = String(Number(n.value)));
    saved.set(game, readFields(pane));
    all('[data-param-tab]', pane).forEach(b => b.addEventListener('click', () => tabs(pane, 'param', b.dataset.paramTab)));
    const update = () => combination(pane);
    pane.addEventListener('input', update);
    pane.addEventListener('change', update);
    pane.querySelector('[data-fit-count]')?.addEventListener('click', () => {
      const pool = all('[data-position-count]', pane).reduce((p, n) => p * +n.value, 1);
      pane.querySelector('[name=count]').value = pool;
      update();
    });
    update();
  });
  function reflectCount() {
    $('count-label').textContent = '设置 · ' + combination(paneFor(code())).count + ' 组';
  }
  function openSettings() {
    const pane = paneFor(code());
    $('settings-heading').textContent = current().name + ' · 生成设置';
    tabs(pane, 'param', 'basic');
    if (!settings.open) settings.showModal();
  }
  function commitSettings(game, action) {
    const pane = paneFor(game);
    const fromGuide = action === 'daily' && tutorial === 2;
    guideJob = null;
    if (fromGuide) endGuide(false);
    if (action === 'update-data') {
      if (settings.open) settings.close();
      return true;
    }
    const result = combination(pane);
    const invalid = fields(pane).find(n => !n.disabled && !n.validity.valid);
    if (invalid || result.error) {
      if (!settings.open) openSettings();
      tabs(pane, 'param', invalid?.closest('[data-param-panel]')?.dataset.paramPanel || 'positions');
      if (invalid) invalid.reportValidity();
      else pane.querySelector('[data-fit-count]:not([hidden]), [data-position-enable]')?.focus();
      return false;
    }
    saved.set(game, readFields(pane));
    store('fields.' + game, saved.get(game));
    reflectCount();
    if (settings.open) settings.close();
    if (fromGuide) guideJob = game;
    return true;
  }
  settings.addEventListener('close', () => {
    const pane = paneFor(code());
    setFields(pane, saved.get(code()));
    reflectCount();
  });
  function parameters(game, action) {
    const params = new URLSearchParams({game});
    if (action === 'update-data') return params;
    const pane = paneFor(game);
    all('[data-action-param]', pane).forEach(n => params.set(n.dataset.actionParam, String(Number(n.value))));
    if (pane.querySelector('[data-position-enable]')?.checked) {
      params.set('positionCounts', all('[data-position-count]', pane).map(n => n.value).join(','));
      params.set('combinationMode', pane.querySelector('[data-combination-mode]').value);
    }
    return params;
  }
  on('open-settings', openSettings);
  on('apply-settings', () => commitSettings(code(), 'apply'));
  all('[data-close-dialog]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
  all('dialog').forEach(dialog => dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  }));

  const guide = createSpotlight($('tutorial'), endGuide);
  const autoGuide = $('guide-auto');
  const offline = location.protocol === 'file:';
  const seenGames = new Set(Object.keys(data).filter(game => read('guide.seen.' + game)));
  let guideReturn = null, guideJob = null;
  function markSeen() {
    if (seenGames.has(code())) return;
    seenGames.add(code());
    store('guide.seen.' + code(), true);
  }
  // Preserve the previous tutorial's dismissal for users upgrading on their usual game.
  const savedAuto = read('guide.auto');
  if (savedAuto === null && introduced && current() && !offline) {
    markSeen();
    store('guide.auto', true);
  }
  autoGuide.checked = savedAuto !== false;
  autoGuide.parentElement.hidden = offline;
  autoGuide.addEventListener('change', () => store('guide.auto', autoGuide.checked));

  function renderGuide() {
    if (!tutorial) return;
    markSeen();
    const daily = $('primary-actions').querySelector('[data-action=daily]:not([hidden])');
    const history = document.querySelector('.main-nav [data-workspace-nav=history]');
    const steps = [
      [picker, '选择彩种', '点击彩种名称可以切换，也可以继续使用' + current().name + '。', '了解生成推荐'],
      [daily, '生成推荐', offline ? '离线快照只能查看已保存的号码。请在本地服务中生成新推荐。'
        : '点击“生成推荐”，更新开奖并生成 ' + combination(paneFor(code())).count + ' 组号码。在候选列表中点击任意一组即可查看。', '了解历史核验'],
      [history, '历史核验', offline ? '打开“历史核验”，查看快照中已保存的推荐和开奖对照。'
        : '开奖后，打开“历史核验”并点击“更新开奖”，就能按期号核对推荐与开奖号码。', '完成']
    ];
    const [control, title, body, next] = steps[tutorial - 1];
    $('guide-step').textContent = tutorial + ' / ' + steps.length;
    $('guide-title').textContent = title;
    $('guide-body').textContent = body;
    $('guide-next').textContent = next;
    $('skip-guide').hidden = tutorial === steps.length;
    $('start-guide').setAttribute('aria-expanded', 'true');
    guide.show(control);
  }
  function endGuide(restoreFocus = true) {
    introduced = true;
    tutorial = 0;
    store('introduced', true);
    guide.hide();
    $('start-guide').setAttribute('aria-expanded', 'false');
    drawTicket();
    if (restoreFocus) (guideReturn || picker).focus({preventScroll: true});
    guideReturn = null;
  }
  function startGuide(trigger) {
    guideReturn = trigger;
    guideJob = null;
    tutorial = 1;
    go('generate');
  }
  on('start-guide', () => startGuide($('start-guide')));
  on('welcome-action', () => {
    if (!introduced) startGuide($('welcome-action'));
    else if (current().primary.length) openSelection();
    else openSettings();
  });
  on('skip-guide', () => endGuide());
  on('close-guide', () => endGuide());
  on('guide-next', () => {
    if (tutorial === 3) { endGuide(); return; }
    tutorial++;
    renderGuide();
  });
  function go(next) {
    page = next;
    store('page', page, true);
    if (page !== 'generate') {
      if (tutorial) endGuide(false);
      guideJob = null;
    }
    all('[data-workspace-page]').forEach(p => p.classList.toggle('active', p.dataset.workspacePage === page));
    all('[data-workspace-nav]').forEach(b => {
      const key = b.dataset.workspaceNav;
      const active = key === page || (key === 'analysis' && b.closest('.main-nav') && analysisPages.includes(page));
      b.setAttribute('aria-current', active ? 'page' : 'false');
    });
    $('analysis-switch').hidden = !analysisPages.includes(page);
    all('[data-insight]').forEach(b => b.setAttribute('aria-pressed', String(page === 'analysis' && b.dataset.insight === insight)));
    all('[data-insight-panel]').forEach(p => p.hidden = p.dataset.insightPanel !== insight);
    $('primary-actions').hidden = page !== 'generate';
    $('sync-history').hidden = page !== 'history';
    $('back-home').hidden = page === 'generate' || page === 'history';
    $('workspace-title').textContent = page === 'generate'
      ? (current().target ? '第 ' + current().target + ' 期' : (current().primary.length ? '最近报告' : '首次使用'))
      : ({history: '历史核验', settings: '设置', analysis: '数据分析', overview: '数据分析', reports: '数据分析'})[page];
    if (page === 'generate') drawTicket();
    if (page === 'history') drawHistory();
    if (!tutorial && page === 'generate' && !offline && autoGuide.checked &&
        !seenGames.has(code()) && !read('job', true) && !$('open-settings').disabled) {
      tutorial = 1;
    }
    renderGuide();
  }
  function selectGame() {
    const g = current();
    all('[data-workspace-game]').forEach(n => n.hidden = n.dataset.workspaceGame !== code());
    $('data-through').textContent = g.issue ? '开奖数据截至第 ' + g.issue + ' 期' + (g.date ? '　·　' + g.date : '') : '尚无本地开奖数据';
    reflectCount();
    go(page);
  }
  all('[data-workspace-nav]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.workspaceNav === 'history') { openSelection(); return; }
    go(b.dataset.workspaceNav);
  }));
  all('[data-insight]').forEach(b => b.addEventListener('click', () => {
    insight = b.dataset.insight;
    go('analysis');
  }));
  on('back-home', () => go('generate'));
  picker.addEventListener('change', () => {
    store('game', code());
    guideJob = null;
    if (tutorial === 1) tutorial = 2;
    choice().filter = '';
    selectGame();
  });

  function receive(fresh, result) {
    const updated = JSON.parse(fresh.getElementById('workspace-data').textContent);
    if (!updated[result.game] || !updated[code()]) throw new Error('未找到当前彩种的数据。');
    data = updated;
    $('workspace-data').textContent = fresh.getElementById('workspace-data').textContent;
    // Replace data-dependent sections only. Never replace the active form, credentials or navigation.
    const readers = ['#history-summary', '[data-workspace-page=analysis]', '[data-workspace-page=overview]',
      '[data-workspace-page=reports]', '[data-settings-panel=training]'];
    for (const selector of readers) {
      const node = document.querySelector(selector), incoming = fresh.querySelector(selector);
      node.replaceChildren(...incoming.childNodes);
      initReportReaders(node); paginateTables(node);
    }
    const pane = paneFor(result.game);
    const newContext = fresh.querySelector('[data-game-pane="' + result.game + '"] .ml-context');
    pane.querySelector('.ml-context')?.remove();
    if (newContext) pane.querySelector('[data-param-panel=basic]').append(newContext);
    const s = state[result.game];
    s.selected = s.history = s.batch = 0;
    s.group = 'primary';
    if (result.action === 'update-data') {
      if (s.filter) s.filter = data[result.game].issue;
    } else {
      s.filter = '';
      introduced = true;
      store('introduced', true);
      if (guideJob === result.game && result.game === code() && page === 'generate') tutorial = 3;
      guideJob = null;
    }
    selectGame();
  }

  initReportReaders(document);
  paginateTables(document);
  if (current()) selectGame();
  if (offline) {
    all('[data-action], [data-llm-action], [data-export], #llm-config-form button, #sync-history').forEach(b => b.disabled = true);
    $('data-through').textContent += '　·　离线快照';
  }
  return {receive, read, store, parameters, commitSettings, name: game => data[game].name};
})();
jobs.resume();
