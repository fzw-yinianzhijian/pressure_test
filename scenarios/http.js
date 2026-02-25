(function () {
  'use strict';

  async function execute(config, taskOptions) {
    const { signal } = taskOptions;
    const startTime = performance.now();

    let url = config.url;
    const method = (config.method || 'GET').toUpperCase();

    const headers = { 'Content-Type': 'application/json' };
    if (config.token) headers['Authorization'] = 'Bearer ' + config.token;
    try {
      if (config.headers) Object.assign(headers, JSON.parse(config.headers));
    } catch (_) {}

    if (config.query) {
      try {
        const params = new URLSearchParams(JSON.parse(config.query));
        url += (url.includes('?') ? '&' : '?') + params.toString();
      } catch (_) {}
    }

    let body = undefined;
    if (method !== 'GET' && method !== 'HEAD' && config.body && config.body.trim()) {
      body = config.body.trim();
    }

    let response;
    try {
      response = await window.RequestClient.executeRequest({
        url,
        init: { method, headers, body },
        timeoutMs: taskOptions.timeoutMs,
        maxRetries: taskOptions.maxRetries,
        retryBackoffMs: taskOptions.retryBackoffMs,
        signal,
      });
    } catch (e) {
      return {
        ok: false,
        status: 0,
        latencyMs: performance.now() - startTime,
        error: e.message === 'RequestTimeout' ? 'Timeout'
             : e.name === 'AbortError' ? 'Aborted' : 'NetworkError',
        preview: e.message,
      };
    }

    const latencyMs = performance.now() - startTime;
    let preview = '';
    try { preview = (await response.text()).slice(0, 300); } catch (_) {}

    return { ok: response.ok, status: response.status, latencyMs, preview };
  }

  window.Scenarios = window.Scenarios || {};
  window.Scenarios.http = { execute };
})();
