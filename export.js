(function () {
  'use strict';

  function exportJSON(metrics) {
    const data = {
      exportTime: new Date().toISOString(),
      summary: metrics.snapshot(),
      samples: metrics.samples,
    };
    const json = JSON.stringify(data, null, 2);
    _download(new Blob([json], { type: 'application/json' }), 'pressure-test-' + Date.now() + '.json');
  }

  function exportCSV(metrics) {
    const cols = ['seq', 'time', 'status', 'latency_ms', 'ttfb_ms', 'first_chunk_ms', 'chunks', 'streaming', 'error', 'preview'];
    const rows = metrics.samples.map(function (s, i) {
      return [
        i + 1,
        s.time || '',
        s.status || 0,
        s.latencyMs != null ? s.latencyMs.toFixed(0) : '',
        s.ttfb != null ? s.ttfb.toFixed(0) : '',
        s.firstChunkLatency != null ? s.firstChunkLatency.toFixed(0) : '',
        s.chunks != null ? s.chunks : '',
        s.streaming ? 'true' : '',
        s.error || '',
        (s.preview || '').replace(/[\r\n,"]/g, ' ').slice(0, 150),
      ].join(',');
    });
    const csv = [cols.join(',')].concat(rows).join('\n');
    _download(new Blob([csv], { type: 'text/csv' }), 'pressure-test-' + Date.now() + '.csv');
  }

  function _download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  window.ExportService = { exportJSON: exportJSON, exportCSV: exportCSV };
})();
