(function () {
  'use strict';

  async function execute(config, taskOptions) {
    const { signal } = taskOptions;
    const startTime = performance.now();
    const isStream = !!config.chatStream;

    const headers = { 'Content-Type': 'application/json' };
    if (config.token) headers['Authorization'] = 'Bearer ' + config.token;
    try {
      if (config.headers) Object.assign(headers, JSON.parse(config.headers));
    } catch (_) {}

    let messages = [{ role: 'user', content: 'Hello, how are you?' }];
    try { messages = JSON.parse(config.chatMessages); } catch (_) {}

    const bodyObj = {
      model: config.chatModel || 'gpt-3.5-turbo',
      messages,
      temperature: parseFloat(config.chatTemperature) || 0.7,
      max_tokens: parseInt(config.chatMaxTokens) || 512,
      stream: isStream,
    };

    let response;
    try {
      response = await window.RequestClient.executeRequest({
        url: config.url,
        init: { method: 'POST', headers, body: JSON.stringify(bodyObj) },
        timeoutMs: taskOptions.timeoutMs,
        maxRetries: isStream ? 0 : taskOptions.maxRetries,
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

    const ttfb = performance.now() - startTime;

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return { ok: false, status: response.status, latencyMs: ttfb, ttfb, preview: text.slice(0, 200) };
    }

    if (isStream) {
      return await readStream(response, startTime, ttfb, taskOptions);
    }

    let data;
    try { data = await response.json(); } catch (_) { data = null; }
    const latencyMs = performance.now() - startTime;
    let preview = '';
    if (data?.choices?.[0]?.message?.content) {
      preview = data.choices[0].message.content.slice(0, 300);
    } else if (data) {
      preview = JSON.stringify(data).slice(0, 300);
    }
    return { ok: true, status: response.status, latencyMs, ttfb, preview };
  }

  async function readStream(response, startTime, ttfb, taskOptions) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let chunks = 0;
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks++;
        const text = decoder.decode(value, { stream: true });
        buffer += text;
        // Parse SSE lines and call onChunk for deltas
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
    } catch (e) {
      if (e.name !== 'AbortError') { /* ignore */ }
    }

    return {
      ok: true,
      status: response.status,
      latencyMs: performance.now() - startTime,
      ttfb,
      chunks,
      streaming: true,
      preview: buffer.slice(0, 300),
    };
  }

  window.Scenarios = window.Scenarios || {};
  window.Scenarios.chat = { execute };
})();
