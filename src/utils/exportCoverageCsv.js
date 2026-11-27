/**
 * Escapes a single cell value so commas, quotes, or newlines do not break CSV columns.
 */
function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Formats a timestamp string or Firestore Timestamp into readable ISO text.
 */
function formatRecordTimestamp(record) {
  if (!record) return '';
  if (record.timestampIso) return record.timestampIso;
  if (record.timestamp && typeof record.timestamp.seconds === 'number') {
    return new Date(record.timestamp.seconds * 1000).toISOString();
  }
  return '';
}

/**
 * Exports room-level Wi-Fi coverage summaries and raw telemetry logs to a downloadable .csv file.
 *
 * @param {Object} params
 * @param {Array<Object>} params.roomSummaries Per-room computed summary rows
 * @param {Array<Object>} params.rawRecords Filtered raw telemetry records
 * @param {Object} params.filters Active floor and date range filters
 * @returns {{ ok: boolean, message?: string }}
 */
export function exportCoverageCsv({ roomSummaries = [], rawRecords = [], filters = {} }) {
  const hasRoomData = roomSummaries.some((r) => r.sampleCount > 0 || r.manualReportCount > 0);
  if (!hasRoomData && rawRecords.length === 0) {
    return {
      ok: false,
      message: 'No coverage records match the selected floor or date range. Adjust filters before exporting.',
    };
  }

  const lines = [];

  // Report Metadata Header
  lines.push(['WHMS Wi-Fi Coverage Summary Report'].map(escapeCsvCell).join(','));
  lines.push(['Generated At', new Date().toISOString()].map(escapeCsvCell).join(','));
  lines.push(['Floor Filter', filters.floorLabel || 'All Floors'].map(escapeCsvCell).join(','));
  lines.push(
    ['Date Range', `${filters.startDate || 'Beginning'} to ${filters.endDate || 'Present'}`]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push('');

  // Section 1: Per-Room Coverage Summary Table
  lines.push(['SECTION 1: ROOM COVERAGE SUMMARY'].map(escapeCsvCell).join(','));
  const summaryHeaders = [
    'Floor',
    'Room Name',
    'Signal Status',
    'Scan Samples',
    'Avg RSSI (dBm)',
    'Avg Download (Mbps)',
    'Avg Ping (ms)',
    'Strongest SSID',
    'Strongest BSSID',
    'Peak RSSI (dBm)',
    'Community Reports',
  ];
  lines.push(summaryHeaders.map(escapeCsvCell).join(','));

  for (const row of roomSummaries) {
    lines.push(
      [
        row.floor,
        row.roomName,
        row.conditionLabel,
        row.sampleCount,
        row.avgRssi !== null ? row.avgRssi : 'N/A',
        row.avgDownloadMbps !== null ? row.avgDownloadMbps : 'N/A',
        row.avgLatencyMs !== null ? row.avgLatencyMs : 'N/A',
        row.strongestAp ? row.strongestAp.ssid : 'N/A',
        row.strongestAp ? row.strongestAp.bssid : 'N/A',
        row.strongestAp ? row.strongestAp.rssi : 'N/A',
        row.manualReportCount,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  lines.push('');

  // Section 2: Raw Telemetry Readings
  lines.push(['SECTION 2: RAW TELEMETRY READINGS'].map(escapeCsvCell).join(','));
  const rawHeaders = [
    'Record ID',
    'Timestamp',
    'Floor',
    'Room',
    'SSID',
    'BSSID',
    'RSSI (dBm)',
    'Download (Mbps)',
    'Ping (ms)',
    'Frequency (MHz)',
    'Coord X',
    'Coord Y',
  ];
  lines.push(rawHeaders.map(escapeCsvCell).join(','));

  for (const rec of rawRecords) {
    lines.push(
      [
        rec.recordId || rec.id || '',
        formatRecordTimestamp(rec),
        rec.floor || '',
        rec.room || '',
        rec.ssid || '',
        rec.bssid || '',
        typeof rec.rssi === 'number' ? rec.rssi : '',
        typeof rec.downloadMbps === 'number'
          ? rec.downloadMbps
          : typeof rec.download_mbps === 'number'
          ? rec.download_mbps
          : '',
        typeof rec.latencyMs === 'number'
          ? rec.latencyMs
          : typeof rec.pingMs === 'number'
          ? rec.pingMs
          : typeof rec.latency_ms === 'number'
          ? rec.latency_ms
          : '',
        rec.frequency || '',
        typeof rec.x === 'number' ? rec.x : '',
        typeof rec.y === 'number' ? rec.y : '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const csvContent = lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const safeFloor = (filters.floorPlanId || 'all-floors').replace(/[^a-z0-9-_]/gi, '_');
  const dateStamp = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `whms-coverage-report-${safeFloor}-${dateStamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return { ok: true };
}