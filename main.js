(function () {
  'use strict';

  // ===== State =====
  var runner = null;
  var metrics = null;
  var currentScenario = 'http';
  var streamContent = '';
  var streamChunkTotal = 0;
  var timerInterval = null;
  var timerStart = null;
  var lastSampleCount = 0;

  // ===== Config Tab Switching =====
  document.querySelectorAll('#config-tabs .tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var tab = btn.dataset.tab;
      document.querySelectorAll('#config-tabs .tab-btn').forEach(function (b) { b.classList.remove('active'); });
      document.querySelectorAll('#config-tabs + .tab-panel, .panel > .tab-panel').forEach(function (p) { p.classList.remove('active'); });
      btn.classList.add('active');
      document.getElementById('tab-' + tab).classList.add('active');
    });
  });

  // ===== Result Tab Switching =====
  document.querySelectorAll('#result-tabs .tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var tab = btn.dataset.resultTab;
      document.querySelectorAll('#result-tabs .tab-btn').forEach(function (b) { b.classList.remove('active'); });
      document.querySelectorAll('.result-panel').forEach(function (p) { p.classList.remove('active'); });
      btn.classList.add('active');
      document.getElementById('result-' + tab).classList.add('active');
    });
  });

  // ===== Scenario Switching =====
  document.querySelectorAll('#scenario-selector .scenario-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      currentScenario = btn.dataset.scenario;
      document.querySelectorAll('#scenario-selector .scenario-btn').forEach(function (b) { b.classList.remove('active'); });
      document.querySelectorAll('.scenario-params').forEach(function (p) { p.classList.remove('visible'); });
      btn.classList.add('active');
      document.getElementById('params-' + currentScenario).classList.add('visible');
    });
  });

  // ===== Clear Stream =====
  document.getElementById('btn-clear-stream').addEventListener('click', function () {
    streamContent = '';
    streamChunkTotal = 0;
    document.getElementById('stream-body').textContent = '';
    document.getElementById('stream-stats').textContent = '等待流式响应...';
  });

  // ===== Collect Config from Form =====
  function getConfig() {
    return {
      // Request
      url:             document.getElementById('url').value.trim(),
      method:          document.getElementById('method').value,
      token:           document.getElementById('token').value.trim(),
      headers:         document.getElementById('headers').value.trim(),
      body:            document.getElementById('body').value.trim(),
      // Load
      totalRequests:   parseInt(document.getElementById('totalRequests').value) || 0,
      durationSec:     parseInt(document.getElementById('durationSec').value) || 0,
      concurrency:     Math.max(1, parseInt(document.getElementById('concurrency').value) || 10),
      qpsLimit:        parseFloat(document.getElementById('qpsLimit').value) || 0,
      timeoutMs:       parseInt(document.getElementById('timeoutMs').value) || 30000,
      maxRetries:      parseInt(document.getElementById('maxRetries').value) || 0,
      retryBackoffMs:  parseInt(document.getElementById('retryBackoffMs').value) || 1000,
      sampleRate:      parseInt(document.getElementById('sampleRate').value) || 100,
      // Scenario
      scenarioType:    currentScenario,
      // Chat
      chatModel:       document.getElementById('chatModel').value,
      chatTemperature: document.getElementById('chatTemperature').value,
      chatMaxTokens:   document.getElementById('chatMaxTokens').value,
      chatStream:      document.getElementById('chatStream').checked,
      chatMessages:    document.getElementById('chatMessages').value,
      // Image
      imageModel:      document.getElementById('imageModel').value,
      imagePrompt:     document.getElementById('imagePrompt').value,
      imageSize:       document.getElementById('imageSize').value,
      imageQuality:    document.getElementById('imageQuality').value,
      imageN:          document.getElementById('imageN').value,
      // Stream
      streamModel:     document.getElementById('streamModel').value,
      streamMessages:  document.getElementById('streamMessages').value,
    };
  }

  function getScenario(type) {
    var map = {
      http:   window.Scenarios.http,
      chat:   window.Scenarios.chat,
      image:  window.Scenarios.image,
      stream: window.Scenarios.stream,
    };
    return map[type] || window.Scenarios.http;
  }

  // ===== Start =====
  document.getElementById('btn-start').addEventListener('click', async function () {
    var config = getConfig();

    if (!config.url) {
      alert('请先填写目标 URL');
      return;
    }
    if (config.totalRequests === 0 && config.durationSec === 0) {
      if (!confirm('总请求数和持续时长均为 0，任务将一直运行直到手动停止，确认继续？')) return;
    }

    // Reset state
    metrics = new window.MetricsStore();
    streamContent = '';
    streamChunkTotal = 0;
    lastSampleCount = 0;
    document.getElementById('stream-body').textContent = '';
    document.getElementById('stream-stats').textContent = '等待流式响应...';
    resetTable();
    resetMetrics();

    setStatus('running');
    startTimer();
    setControls(true);

    var scenario = getScenario(config.scenarioType);

    runner = new window.TaskRunner({
      config: config,
      taskOptions: {
        timeoutMs:      config.timeoutMs,
        maxRetries:     config.maxRetries,
        retryBackoffMs: config.retryBackoffMs,
        onChunk: function (chunk) {
          streamChunkTotal++;
          streamContent += chunk;
          // Keep stream output bounded
          if (streamContent.length > 10000) {
            streamContent = '…（已截断）\n' + streamContent.slice(-6000);
          }
          // Throttle DOM write via requestAnimationFrame
          requestAnimationFrame(function () {
            var el = document.getElementById('stream-body');
            el.textContent = streamContent;
            el.scrollTop = el.scrollHeight;
            document.getElementById('stream-stats').textContent =
              '已接收 ' + streamChunkTotal + ' 个 chunk';
          });
        },
      },
      scenario: scenario,
      metrics: metrics,
      onUpdate: updateUI,
    });

    await runner.start();

    setStatus('done');
    stopTimer();
    setControls(false);
    document.getElementById('btn-export-json').disabled = false;
    document.getElementById('btn-export-csv').disabled = false;
    updateUI(); // final flush
  });

  // ===== Stop =====
  document.getElementById('btn-stop').addEventListener('click', function () {
    if (runner) runner.stop();
    setStatus('stopped');
  });

  // ===== Reset =====
  document.getElementById('btn-reset').addEventListener('click', function () {
    if (runner) runner.stop();
    runner = null;
    metrics = null;
    streamContent = '';
    streamChunkTotal = 0;
    lastSampleCount = 0;
    document.getElementById('stream-body').textContent = '';
    document.getElementById('stream-stats').textContent = '等待流式响应...';
    resetTable();
    resetMetrics();
    setStatus('idle');
    stopTimer();
    document.getElementById('timer').textContent = '00:00';
    document.getElementById('btn-export-json').disabled = true;
    document.getElementById('btn-export-csv').disabled = true;
    setControls(false);
  });

  // ===== Export =====
  document.getElementById('btn-export-json').addEventListener('click', function () {
    if (metrics) window.ExportService.exportJSON(metrics);
  });
  document.getElementById('btn-export-csv').addEventListener('click', function () {
    if (metrics) window.ExportService.exportCSV(metrics);
  });

  // ===== Helpers: Status & Controls =====
  function setStatus(s) {
    var badge = document.getElementById('status-badge');
    var map = {
      idle:    { text: '空闲',   cls: 'status-idle' },
      running: { text: '运行中', cls: 'status-running' },
      done:    { text: '已完成', cls: 'status-done' },
      stopped: { text: '已停止', cls: 'status-stopped' },
    };
    var info = map[s] || map.idle;
    badge.textContent = info.text;
    badge.className = 'status-badge ' + info.cls;
  }

  function setControls(isRunning) {
    document.getElementById('btn-start').disabled = isRunning;
    document.getElementById('btn-stop').disabled = !isRunning;
  }

  function startTimer() {
    timerStart = Date.now();
    clearInterval(timerInterval);
    timerInterval = setInterval(function () {
      var elapsed = Math.floor((Date.now() - timerStart) / 1000);
      var m = String(Math.floor(elapsed / 60)).padStart(2, '0');
      var s = String(elapsed % 60).padStart(2, '0');
      document.getElementById('timer').textContent = m + ':' + s;
    }, 1000);
  }

  function stopTimer() {
    clearInterval(timerInterval);
  }

  // ===== UI Update (called ~200ms by TaskRunner + on done) =====
  function updateUI() {
    if (!metrics) return;
    var snap = metrics.snapshot();

    setText('m-sent',         snap.sent);
    setText('m-completed',    snap.completed);
    setText('m-inflight',     snap.inFlight);
    setText('m-failed',       snap.failed);
    setText('m-success-rate', snap.successRate);
    setText('m-rps',          snap.rps);
    setText('m-elapsed',      snap.elapsedSec);
    setText('m-avg',          snap.avgLatency);
    setText('m-p50',          snap.p50);
    setText('m-p95',          snap.p95);
    setText('m-p99',          snap.p99);
    setText('m-max',          snap.maxLatency);

    // Progress bar color
    var fill = document.getElementById('m-progress-fill');
    var pct = snap.successRateNum;
    fill.style.width = (isNaN(pct) ? 0 : pct) + '%';
    fill.className = 'progress-fill' + (pct >= 99 ? '' : pct >= 90 ? ' warn' : ' bad');

    // Error chips
    var errEl = document.getElementById('m-errors');
    var errTypes = snap.errorTypes;
    if (!Object.keys(errTypes).length) {
      errEl.innerHTML = '<span class="c-muted">暂无错误</span>';
    } else {
      errEl.innerHTML = Object.entries(errTypes).map(function (e) {
        return '<span class="error-chip">' + escHtml(e[0]) + ': ' + e[1] + '</span>';
      }).join('');
    }

    // Sample table (incremental render)
    if (metrics.samples.length !== lastSampleCount) {
      lastSampleCount = metrics.samples.length;
      renderTable(metrics.samples);
    }
  }

  function setText(id, val) {
    var el = document.getElementById(id);
    if (el) el.textContent = val;
  }

  // ===== Table Rendering =====
  function renderTable(samples) {
    var tbody = document.getElementById('details-tbody');
    if (!samples.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty-hint">运行任务后将显示采样结果</td></tr>';
      return;
    }

    // Show latest 100 rows (reversed)
    var visible = samples.slice().reverse().slice(0, 100);
    var html = visible.map(function (s, i) {
      var statusCls = '';
      if (!s.status || s.status >= 500) statusCls = 'c-error';
      else if (s.status >= 400)          statusCls = 'c-warning';
      else                               statusCls = 'c-success';

      return '<tr>' +
        '<td>' + (samples.length - i) + '</td>' +
        '<td class="col-time">' + (s.time ? s.time.slice(11, 23) : '—') + '</td>' +
        '<td class="' + statusCls + '">' + (s.status || 0) + '</td>' +
        '<td>' + (s.latencyMs != null ? s.latencyMs.toFixed(0) + 'ms' : '—') + '</td>' +
        '<td>' + (s.ttfb != null ? s.ttfb.toFixed(0) + 'ms' : '—') + '</td>' +
        '<td>' + (s.firstChunkLatency != null ? s.firstChunkLatency.toFixed(0) + 'ms' : '—') + '</td>' +
        '<td>' + (s.chunks != null ? s.chunks : '—') + '</td>' +
        '<td class="c-error">' + escHtml(s.error || '') + '</td>' +
        '<td class="col-preview">' + escHtml((s.preview || '').slice(0, 120)) + '</td>' +
        '</tr>';
    }).join('');

    tbody.innerHTML = html;
  }

  function resetTable() {
    document.getElementById('details-tbody').innerHTML =
      '<tr><td colspan="9" class="empty-hint">运行任务后将显示采样结果</td></tr>';
  }

  function resetMetrics() {
    ['m-sent','m-completed','m-inflight','m-failed'].forEach(function (id) { setText(id, '0'); });
    ['m-success-rate','m-rps','m-elapsed','m-avg','m-p50','m-p95','m-p99','m-max'].forEach(function (id) { setText(id, '—'); });
    var fill = document.getElementById('m-progress-fill');
    fill.style.width = '0%';
    fill.className = 'progress-fill';
    document.getElementById('m-errors').innerHTML = '<span class="c-muted">暂无错误</span>';
  }

  function escHtml(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

})();
