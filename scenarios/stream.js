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

    let messages = [{ role: 'user', content: 'Write a detailed paragraph about technology.' }];
    try {
      const src = config.streamMessages || config.chatMessages;
      if (src) messages = JSON.parse(src);
    } catch (_) {}

    const bodyObj = {
      model: config.streamModel || config.chatModel || 'gpt-3.5-turbo',
      messages,
      stream: true,
    };

    let response;
    try {
      response = await window.RequestClient.executeRequest({
        url: config.url,
        init: { method: 'POST', headers, body: JSON.stringify(bodyObj) },
        timeoutMs: taskOptions.timeoutMs,
        maxRetries: 0,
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

    const ttfb = performance.now() - startTime;
    if (!response.ok) {
      return { ok: false, status: response.status, latencyMs: ttfb, ttfb };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let chunks = 0;
    let accumulated = '';
    let firstChunkTime = null;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (firstChunkTime === null) firstChunkTime = performance.now();
        chunks++;
        const text = decoder.decode(value, { stream: true });
        accumulated += text;

        const lines = text.split('\n');
        for (const line of lines) {
          if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
          try {
            const json = JSON.parse(line.slice(6));
            const delta = json?.choices?.[0]?.delta?.content || '';
            if (delta && taskOptions.onChunk) taskOptions.onChunk(delta);
          } catch (_) {}
        }
      }
    } catch (_) {}

    return {
      ok: true,
      status: response.status,
      latencyMs: performance.now() - startTime,
      ttfb,
      firstChunkLatency: firstChunkTime ? firstChunkTime - startTime : null,
      chunks,
      streaming: true,
      preview: accumulated.slice(0, 300),
    };
  }

  window.Scenarios = window.Scenarios || {};
  window.Scenarios.stream = { execute };
})();
