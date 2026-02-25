(function () {
  'use strict';

  // Token bucket for QPS limiting
  class TokenBucket {
    constructor(qps) {
      this.qps = qps;
      this.tokens = qps;
      this.lastRefill = Date.now();
    }

    async acquire() {
      if (!this.qps || this.qps <= 0) return; // no limit
      while (true) {
        const now = Date.now();
        const elapsed = (now - this.lastRefill) / 1000;
        this.tokens = Math.min(this.qps, this.tokens + elapsed * this.qps);
        this.lastRefill = now;
        if (this.tokens >= 1) {
          this.tokens -= 1;
          return;
        }
        await new Promise(function (r) { setTimeout(r, 20); });
      }
    }
  }

  class TaskRunner {
    constructor({ config, taskOptions, scenario, metrics, onUpdate }) {
      this._config = config;
      this._taskOptions = taskOptions;
      this._scenario = scenario;
      this._metrics = metrics;
      this._onUpdate = onUpdate;
      this._running = false;
      this._abortController = null;
      this._nextIdx = 0;
      this._updateTimer = null;
    }

    async start() {
      this._running = true;
      this._abortController = new AbortController();
      this._metrics.reset();
      this._metrics.startTime = Date.now();
      this._nextIdx = 0;

      this._startUpdateLoop();

      const concurrency = Math.max(1, this._config.concurrency || 10);
      const workers = [];
      for (let i = 0; i < concurrency; i++) {
        workers.push(this._worker());
      }
      await Promise.allSettled(workers);

      this._running = false;
      clearInterval(this._updateTimer);
      this._onUpdate && this._onUpdate();
    }

    stop() {
      this._running = false;
      this._abortController && this._abortController.abort();
    }

    _startUpdateLoop() {
      clearInterval(this._updateTimer);
      this._updateTimer = setInterval(() => {
        this._onUpdate && this._onUpdate();
      }, 200);
    }

    _shouldContinue() {
      if (!this._running) return false;
      const { totalRequests, durationSec } = this._config;
      if (totalRequests > 0 && this._nextIdx >= totalRequests) return false;
      if (durationSec > 0 && Date.now() - this._metrics.startTime >= durationSec * 1000) return false;
      return true;
    }

    _claimNext() {
      if (!this._shouldContinue()) return -1;
      return this._nextIdx++;
    }

    async _worker() {
      const bucket = new TokenBucket(this._config.qpsLimit || 0);

      while (true) {
        const idx = this._claimNext();
        if (idx < 0) break;

        await bucket.acquire();

        if (!this._running || this._abortController.signal.aborted) break;

        this._metrics.recordStart();

        let result;
        try {
          result = await this._scenario.execute(this._config, {
            timeoutMs: this._taskOptions.timeoutMs,
            maxRetries: this._taskOptions.maxRetries,
            retryBackoffMs: this._taskOptions.retryBackoffMs,
            signal: this._abortController.signal,
            onChunk: this._taskOptions.onChunk,
          });
        } catch (e) {
          if (e.name === 'AbortError') {
            // Undo recordStart for cleanly aborted requests
            this._metrics.sent = Math.max(0, this._metrics.sent - 1);
            this._metrics.inFlight = Math.max(0, this._metrics.inFlight - 1);
            break;
          }
          result = { ok: false, status: 0, latencyMs: 0, error: 'UnknownError', preview: e.message };
        }

        if (!result) result = { ok: false, status: 0, error: 'EmptyResult' };

        // Cleanly aborted (scenario returned Aborted)
        if (result.error === 'Aborted') {
          this._metrics.sent = Math.max(0, this._metrics.sent - 1);
          this._metrics.inFlight = Math.max(0, this._metrics.inFlight - 1);
          break;
        }

        this._metrics.recordDone({
          latencyMs: result.latencyMs || 0,
          status: result.status || (result.ok ? 200 : 0),
          preview: result.preview || '',
          streaming: result.streaming || false,
          ttfb: result.ttfb || null,
          chunks: result.chunks || null,
          firstChunkLatency: result.firstChunkLatency || null,
          error: result.error || null,
        });
      }
    }
  }

  window.TaskRunner = TaskRunner;
})();
