// Job monitoring is shared by the standard-library and FastAPI dashboards.
const jobs = (() => {
  const $ = id => document.getElementById(id);
  const buttons = document.querySelectorAll('[data-action], #sync-history, #open-settings');
  const log = $('action-log'), status = $('action-status'), actionSummary = $('action-summary');
  const progress = $('progress-panel'), retry = $('refresh-dashboard-data');
  let busy = false, pendingResult = null;

  function setActionState(label, className) {
    status.textContent = label;
    status.className = className;
  }
  function lock(value) {
    busy = value;
    buttons.forEach(button => button.disabled = value);
    $('clear-action-output').disabled = value;
  }
  function seconds(value) {
    if (value == null) return '计算中';
    const n = Math.max(0, Math.floor(Number(value) || 0));
    return (n >= 60 ? Math.floor(n / 60) + '分' : '') + n % 60 + '秒';
  }
  function showJob(job) {
    $('progress-stage').textContent = (job.stage_label || '执行中') + ' · ' + (job.stage_index || 0) + '/' + (job.stage_total || 1);
    $('action-progress').value = job.progress_percent || 0;
    $('progress-elapsed').textContent = '已用 ' + seconds(job.elapsed_seconds);
    $('progress-remaining').textContent = '预计剩余 ' + seconds(job.estimated_remaining_seconds);
    $('action-output').textContent = [job.command || '', job.output || '等待任务输出…'].filter(Boolean).join('\n');
  }
  async function json(response) {
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error('登录已过期，请重新登录。');
    if (!response.ok || data.error) throw new Error(data.error || data.output || '请求失败，请稍后重试。');
    return data;
  }
  const finished = job => job.status === 'completed' || job.status === 'failed';
  async function poll(endpoint) {
    while (true) {
      const job = await json(await fetch(endpoint, {cache: 'no-store'}));
      showJob(job);
      if (finished(job)) return job;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  function follow(id) {
    const endpoint = '/api/jobs/' + encodeURIComponent(id);
    if (!window.EventSource) return poll(endpoint);
    return new Promise((resolve, reject) => {
      const stream = new EventSource(endpoint + '/events');
      const fallback = () => {
        stream.close();
        poll(endpoint).then(resolve, reject);
      };
      stream.onerror = fallback;
      stream.onmessage = event => {
        let job;
        try { job = JSON.parse(event.data); } catch { fallback(); return; }
        showJob(job);
        if (finished(job)) { stream.close(); resolve(job); }
      };
    });
  }
  async function refreshDashboardPage() {
    if (!pendingResult) return;
    retry.hidden = true;
    actionSummary.textContent = '正在读取最新结果…';
    try {
      const response = await fetch(location.pathname, {cache: 'no-store'});
      if (!response.ok) throw new Error('读取失败');
      const fresh = new DOMParser().parseFromString(await response.text(), 'text/html');
      if (!fresh.getElementById('workspace-data') || fresh.querySelector('[data-account]')?.dataset.account !== document.querySelector('[data-account]')?.dataset.account) {
        throw new Error('登录状态已改变，请重新打开页面。');
      }
      studio.receive(fresh, pendingResult);
      actionSummary.textContent = pendingResult.action === 'update-data' ? '已更新开奖和历史核验结果。' : '已更新候选号码和推荐历史。';
      setActionState('完成', 'ok');
      pendingResult = null;
      document.body.classList.add('job-complete');
    } catch (error) {
      setActionState('已完成', 'notice');
      actionSummary.textContent = '任务已写入本地，未能读取结果。' + error.message;
      retry.hidden = false;
    }
  }
  async function run(button, resumeId) {
    if (busy) return;
    const action = button.dataset.action, game = button.dataset.game;
    if (!resumeId && !studio.commitSettings(game, action)) return;
    lock(true);
    log.hidden = false;
    progress.hidden = false;
    pendingResult = null;
    retry.hidden = true;
    document.body.classList.remove('job-complete');
    setActionState('执行中', 'running');
    actionSummary.textContent = studio.name(game) + ' · ' + button.textContent.trim();
    showJob({stage_label: resumeId ? '恢复进度' : '正在准备'});
    try {
      let job;
      if (!resumeId) {
        const params = studio.parameters(game, action);
        job = await json(await fetch('/api/jobs/' + action + '?' + params, {method: 'POST'}));
        if (!job.job_id) throw new Error('未获得任务编号，请检查服务。');
        studio.store('job', {id: job.job_id, game, action}, true);
      }
      if (!job || !finished(job)) job = await follow(resumeId || job.job_id);
      showJob(job);
      studio.store('job', null, true);
      setActionState(job.status === 'completed' ? '完成' : '失败', job.status === 'completed' ? 'ok' : 'error');
      actionSummary.textContent = job.status === 'completed' ? `${button.textContent}完成` : `${button.textContent}失败`;
      if (job.status === 'completed') {
        pendingResult = {game, action};
        await refreshDashboardPage();
      } else {
        actionSummary.textContent += '，请查看执行日志。';
      }
    } catch (error) {
      studio.store('job', null, true);
      setActionState('失败', 'error');
      actionSummary.textContent = '未能完成操作，请查看执行日志。';
      $('action-output').textContent = error.message;
    } finally {
      progress.hidden = true;
      lock(false);
    }
  }
  document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => run(button)));
  $('sync-history').addEventListener('click', () => {
    const game = $('workspace-game').value;
    document.querySelector('[data-game-pane="' + game + '"] [data-action="update-data"]').click();
  });
  retry.addEventListener('click', async () => {
    if (busy) return;
    lock(true);
    try { await refreshDashboardPage(); } finally { lock(false); }
  });
  $('show-log').addEventListener('click', () => $('action-details').showModal());
  $('clear-action-output').addEventListener('click', () => { log.hidden = true; });
  function resume() {
    const saved = studio.read('job', true);
    if (!saved || typeof saved.id !== 'string') return;
    const button = Array.from(buttons).find(b => b.dataset.game === saved.game && b.dataset.action === saved.action);
    if (button) run(button, saved.id);
  }

  const form = $('llm-config-form'), message = $('config-save-status');
  let llmBusy = false;
  async function llmRequest(action) {
    if (llmBusy) return;
    llmBusy = true;
    const controls = document.querySelectorAll('[data-llm-action], #llm-config-form button');
    controls.forEach(b => b.disabled = true);
    message.textContent = action === 'save' ? '正在保存…' : '正在请求，请稍候…';
    try {
      const url = action === 'save' ? '/api/config' : '/api/llm/' + action;
      const result = await json(await fetch(url, {method: 'POST', body: new URLSearchParams(new FormData(form))}));
      if (!result.ok) throw new Error(result.error || '请求失败');
      if (action === 'models') {
        const list = $('llm-model-list');
        list.replaceChildren(...result.models.map(id => new Option(id, id)));
        message.textContent = '已获取 ' + result.models.length + ' 个模型，请选择或手动填写。';
        form.elements.llm_model.focus();
      } else if (action === 'summary') {
        const report = result.report;
        $('ai-summary-content').textContent = [report.created_at + ' · ' + report.model, report.content].join('\n');
        message.textContent = '报告已生成并保存。';
      } else {
        message.textContent = action === 'save' ? '配置已保存。' : '连接成功，模型已响应。';
      }
    } catch (error) { message.textContent = error.message; }
    finally { llmBusy = false; controls.forEach(b => b.disabled = false); }
  }
  form.addEventListener('submit', event => { event.preventDefault(); llmRequest('save'); });
  document.querySelectorAll('[data-llm-action]').forEach(b => b.addEventListener('click', () => llmRequest(b.dataset.llmAction)));
  ['llm_base_url', 'llm_api_key'].forEach(name => form.elements[name].addEventListener('input', () => {
    $('llm-model-list').replaceChildren();
    message.textContent = '连接配置已修改，请重新获取模型或测试连接。';
  }));
  document.querySelectorAll('[data-export]').forEach(button => button.addEventListener('click', async () => {
    const output = $('export-status');
    button.disabled = true;
    try {
      const result = await json(await fetch('/api/export?format=' + button.dataset.export));
      output.textContent = result.ok ? '已导出至 ' + result.path : '导出失败。';
    } catch (error) { output.textContent = '导出失败，' + error.message; }
    finally { button.disabled = false; }
  }));
  return {resume};
})();
