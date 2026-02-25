(function () {
  'use strict';

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function fetchWithTimeout(url, init, timeoutMs, parentSignal) {
    const controller = new AbortController();

    // Propagate parent abort
    if (parentSignal) {
      if (parentSignal.aborted) { controller.abort(); }
      else { parentSignal.addEventListener('abort', function () { controller.abort(); }); }
    }

    const timeoutId = setTimeout(function () { controller.abort('timeout'); }, timeoutMs);

    try {
      const response = await fetch(url, Object.assign({}, init, { signal: controller.signal }));
      clearTimeout(timeoutId);
      return response;
    } catch (e) {
      clearTimeout(timeoutId);
      // If we timed out (aborted by us, not parent), throw timeout error
      if (controller.signal.aborted && !parentSignal?.aborted) {
        const err = new Error('RequestTimeout');
        err.name = 'RequestTimeout';
        throw err;
      }
      throw e;
    }
  }

  async function executeRequest({ url, init, timeoutMs, maxRetries, retryBackoffMs, signal }) {
    timeoutMs = timeoutMs || 30000;
    maxRetries = maxRetries || 0;
    retryBackoffMs = retryBackoffMs || 1000;

    let lastErr;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (signal && signal.aborted) {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        throw err;
      }
      try {
        return await fetchWithTimeout(url, init, timeoutMs, signal);
      } catch (e) {
        lastErr = e;
        if (e.name === 'AbortError') throw e;
        if (attempt < maxRetries) await sleep(retryBackoffMs);
      }
    }
    throw lastErr;
  }

  window.RequestClient = { executeRequest: executeRequest };
})();
