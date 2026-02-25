(function () {
  'use strict';

  async function execute(config, taskOptions) {
    const { signal } = taskOptions;
    const startTime = performance.now();

    const headers = { 'Content-Type': 'application/json' };
    if (config.token) headers['Authorization'] = 'Bearer ' + config.token;
    try {
      if (config.headers) Object.assign(headers, JSON.parse(config.headers));
    } catch (_) {}

    const bodyObj = {
      model: config.imageModel || 'dall-e-3',
      prompt: config.imagePrompt || 'A beautiful landscape',
      size: config.imageSize || '1024x1024',
      quality: config.imageQuality || 'standard',
      n: parseInt(config.imageN) || 1,
    };

    let response;
    try {
      response = await window.RequestClient.executeRequest({
        url: config.url,
        init: { method: 'POST', headers, body: JSON.stringify(bodyObj) },
        timeoutMs: taskOptions.timeoutMs,
        maxRetries: taskOptions.maxRetries,
        retryBackoffMs: taskOptions.retryBackoffMs,
        signal,
      });
    } catch (e) {
      return {
        ok: false, status: 0,
        latencyMs: performance.now() - startTime,
        error: e.message === 'RequestTimeout' ? 'Timeout'
             : e.name === 'AbortError' ? 'Aborted' : 'NetworkError',
        preview: e.message,
      };
    }

    const latencyMs = performance.now() - startTime;
    let data;
    try { data = await response.json(); } catch (_) { data = null; }

    let preview = '';
    if (data?.data?.[0]?.url)      preview = '[url] ' + data.data[0].url.slice(0, 120);
    else if (data?.data?.[0]?.b64_json) preview = '[base64 image, len=' + data.data[0].b64_json.length + ']';
    else if (data)                 preview = JSON.stringify(data).slice(0, 200);

    return { ok: response.ok, status: response.status, latencyMs, preview };
  }

  window.Scenarios = window.Scenarios || {};
  window.Scenarios.image = { execute };
})();
