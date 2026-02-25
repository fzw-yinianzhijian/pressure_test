(function () {
  'use strict';

  class MetricsStore {
    constructor() {
      this.reset();
    }

    reset() {
      this.sent = 0;
      this.completed = 0;
      this.failed = 0;
      this.inFlight = 0;
      this._latencies = [];   // all latency values (ms)
      this.errorTypes = {};   // { errorKey: count }
      this.samples = [];      // ring buffer, max 200
      this.startTime = null;
      this._rpsWindow = [];   // timestamps of completed requests (last 5s)
    }

    recordStart() {
      this.sent++;
      this.inFlight++;
    }

    recordDone({ latencyMs, status, preview, streaming, ttfb, chunks, firstChunkLatency, error }) {
      this.inFlight = Math.max(0, this.inFlight - 1);
      this.completed++;

      const isError = !!(error) || !status || status >= 400;
      if (isError) {
        this.failed++;
        const key = error || (status ? 'HTTP_' + status : 'NetworkError');
        this.errorTypes[key] = (this.errorTypes[key] || 0) + 1;
      }

      if (latencyMs != null && latencyMs > 0) {
        this._latencies.push(latencyMs);
        if (this._latencies.length > 50000) this._latencies.shift();
        this._rpsWindow.push(Date.now());
      }

      this._addSample({ latencyMs, status, preview, streaming, ttfb, chunks, firstChunkLatency, error,
        time: new Date().toISOString() });
    }

    recordError(errorType, preview) {
      this.inFlight = Math.max(0, this.inFlight - 1);
      this.completed++;
      this.failed++;
      this.errorTypes[errorType] = (this.errorTypes[errorType] || 0) + 1;
      this._addSample({ status: 0, error: errorType, preview, time: new Date().toISOString() });
    }

    _addSample(sample) {
      if (this.samples.length >= 200) this.samples.shift();
      this.samples.push(sample);
    }

    get successRate() {
      if (this.completed === 0) return '-';
      const pct = ((this.completed - this.failed) / this.completed * 100).toFixed(1);
      return pct + '%';
    }

    get successRateNum() {
      if (this.completed === 0) return 0;
      return (this.completed - this.failed) / this.completed * 100;
    }

    get avgLatency() {
      if (!this._latencies.length) return '-';
      const avg = this._latencies.reduce((a, b) => a + b, 0) / this._latencies.length;
      return avg.toFixed(0) + 'ms';
    }

    percentile(p) {
      if (!this._latencies.length) return '-';
      const sorted = this._latencies.slice().sort((a, b) => a - b);
      const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * p / 100) - 1);
      return sorted[Math.max(0, idx)].toFixed(0) + 'ms';
    }

    get maxLatency() {
      if (!this._latencies.length) return '-';
      return Math.max(...this._latencies).toFixed(0) + 'ms';
    }

    get rps() {
      const now = Date.now();
      this._rpsWindow = this._rpsWindow.filter(t => now - t < 5000);
      return (this._rpsWindow.length / 5).toFixed(1);
    }

    get elapsedSec() {
      if (!this.startTime) return '0';
      return ((Date.now() - this.startTime) / 1000).toFixed(1);
    }

    snapshot() {
      return {
        sent: this.sent,
        completed: this.completed,
        failed: this.failed,
        inFlight: this.inFlight,
        successRate: this.successRate,
        successRateNum: this.successRateNum,
        avgLatency: this.avgLatency,
        p50: this.percentile(50),
        p95: this.percentile(95),
        p99: this.percentile(99),
        maxLatency: this.maxLatency,
        rps: this.rps,
        errorTypes: Object.assign({}, this.errorTypes),
        elapsedSec: this.elapsedSec,
      };
    }
  }

  window.MetricsStore = MetricsStore;
})();
