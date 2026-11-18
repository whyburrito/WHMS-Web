import { useMemo, useState } from 'react';
import useTelemetryData from '../hooks/useTelemetryData';
import useManualReports from '../hooks/useManualReports';
import {
  BUILT_IN_FLOORS,
  SIGNAL_CONDITIONS,
  classifyManualQuality,
  classifyRssi,
} from '../data/campusRooms';

/**
 * Extracts a comparable JavaScript timestamp (milliseconds) from a telemetry or manual report record.
 */
function getRecordTimeMs(record) {
  if (!record) return null;
  if (record.timestampIso) {
    const parsed = Date.parse(record.timestampIso);
    if (!isNaN(parsed)) return parsed;
  }
  if (record.timestamp && typeof record.timestamp.seconds === 'number') {
    return record.timestamp.seconds * 1000;
  }
  if (typeof record.timestamp === 'number' && !isNaN(record.timestamp)) {
    return record.timestamp;
  }
  return null;
}

/**
 * Formats milliseconds into a clean human-readable date/time string.
 */
function formatTimestamp(ms, rawIso) {
  if (ms !== null) {
    return new Date(ms).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }
  return rawIso || 'Pending Timestamp';
}

function getNumberField(rec, keys) {
  for (const key of keys) {
    if (typeof rec[key] === 'number' && !isNaN(rec[key])) {
      return rec[key];
    }
  }
  return null;
}

/**
 * Classifies combined Signal & Speed condition for filtering & badges.
 */
function evaluateEntryCondition(entry) {
  if (entry.recordType === 'manual') {
    return classifyManualQuality(entry.rawSignalQuality);
  }
  return classifyRssi(entry.rssi);
}

/**
 * Measurement History Table Component (PB13)
 * Displays chronological historical telemetry scans (dBm, Mbps, ms ping, linkSpeedMbps)
 * and manual community reports with real-time Firestore sync, multi-field search/filtering,
 * and configurable row limits + pagination.
 */
export function MeasurementHistoryTable({
  telemetryRecords: externalTelemetryRecords = null,
  manualReports: externalManualReports = null,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [recordTypeFilter, setRecordTypeFilter] = useState('all'); // 'all' | 'telemetry' | 'manual'
  const [floorFilter, setFloorFilter] = useState('all');
  const [conditionFilter, setConditionFilter] = useState('all'); // 'all' | 'strong' | 'moderate' | 'weak' | 'dead_zone' | 'slow_speed'
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  // Real-time Firestore snapshot listeners (auto-updates when mobile app syncs new records)
  const { telemetryRecords: firestoreTelemetry, loading: telemetryLoading } = useTelemetryData({
    collectionName: 'telemetry',
    maxPoints: 1000,
  });
  const { manualReports: firestoreReports, loading: reportsLoading } = useManualReports({
    collectionName: 'manual_reports',
  });

  const activeTelemetry =
    externalTelemetryRecords !== null ? externalTelemetryRecords : firestoreTelemetry;
  const activeReports =
    externalManualReports !== null ? externalManualReports : firestoreReports;

  // Normalize & merge telemetry scans + manual community reports into one chronological stream
  const unifiedHistory = useMemo(() => {
    const telemetryEntries = (activeTelemetry || []).map((rec, index) => {
      const timeMs = getRecordTimeMs(rec);
      const rssi = getNumberField(rec, ['rssi']);
      const downloadMbps = getNumberField(rec, ['downloadMbps', 'download_mbps']);
      const latencyMs = getNumberField(rec, ['latencyMs', 'pingMs', 'latency_ms', 'ping_ms']);
      const linkSpeedMbps = getNumberField(rec, ['linkSpeedMbps', 'link_speed_mbps']);

      const entry = {
        uid: `tel-${rec.id || rec.recordId || index}`,
        recordType: 'telemetry',
        recordTypeLabel: 'Telemetry Scan',
        timeMs,
        formattedTime: formatTimestamp(timeMs, rec.timestampIso),
        room: (rec.room || 'Unassigned Zone').trim(),
        floor: rec.floor || 'Unknown Floor',
        floorPlanId: rec.floorPlanId || '',
        ssid: rec.ssid || 'N/A',
        bssid: rec.bssid ? String(rec.bssid).toLowerCase() : 'N/A',
        rssi,
        downloadMbps,
        latencyMs,
        linkSpeedMbps,
        notes: null,
        rawSignalQuality: null,
      };

      entry.condition = evaluateEntryCondition(entry);
      return entry;
    });

    const manualEntries = (activeReports || []).map((rep, index) => {
      const timeMs = getRecordTimeMs(rep);
      const rawQuality = rep.signalQuality || rep.signal_quality || 'unknown';

      const entry = {
        uid: `rep-${rep.id || rep.recordId || index}`,
        recordType: 'manual',
        recordTypeLabel: 'Manual Report',
        timeMs,
        formattedTime: formatTimestamp(timeMs, rep.timestampIso),
        room: (rep.room || 'Unassigned Zone').trim(),
        floor: rep.floor || 'Unknown Floor',
        floorPlanId: rep.floorPlanId || '',
        ssid: rep.ssid || 'Community Report',
        bssid: rep.bssid ? String(rep.bssid).toLowerCase() : '—',
        rssi: getNumberField(rep, ['rssi']),
        downloadMbps: getNumberField(rep, ['downloadMbps', 'download_mbps']),
        latencyMs: getNumberField(rep, ['latencyMs', 'pingMs', 'latency_ms', 'ping_ms']),
        linkSpeedMbps: getNumberField(rep, ['linkSpeedMbps', 'link_speed_mbps']),
        notes: rep.notes || rep.description || 'User-submitted connectivity issue',
        rawSignalQuality: rawQuality,
      };

      entry.condition = evaluateEntryCondition(entry);
      return entry;
    });

    // Sort descending by timestamp (newest measurements first)
    return [...telemetryEntries, ...manualEntries].sort(
      (a, b) => (b.timeMs || 0) - (a.timeMs || 0)
    );
  }, [activeTelemetry, activeReports]);

  // Apply search (Room, BSSID, SSID, Notes) + Type + Floor + Signal/Speed Condition filters
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return unifiedHistory.filter((item) => {
      if (recordTypeFilter !== 'all' && item.recordType !== recordTypeFilter) {
        return false;
      }

      if (floorFilter !== 'all') {
        const floorMeta = BUILT_IN_FLOORS.find((f) => f.floorPlanId === floorFilter);
        const targetLabel = floorMeta ? floorMeta.floorLabel.toLowerCase() : '';
        if (
          item.floorPlanId !== floorFilter &&
          item.floor.toLowerCase() !== targetLabel
        ) {
          return false;
        }
      }

      if (conditionFilter !== 'all') {
        if (conditionFilter === 'slow_speed') {
          if (item.downloadMbps === null || item.downloadMbps >= 10) {
            return false;
          }
        } else if (item.condition.key !== conditionFilter) {
          return false;
        }
      }

      if (q) {
        const haystack = [
          item.room,
          item.bssid,
          item.ssid,
          item.floor,
          item.notes || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [
    unifiedHistory,
    searchQuery,
    recordTypeFilter,
    floorFilter,
    conditionFilter,
  ]);

  // Reset pagination cleanly whenever filter criteria change
  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedEntries = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return filteredEntries.slice(startIdx, startIdx + pageSize);
  }, [filteredEntries, safePage, pageSize]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setRecordTypeFilter('all');
    setFloorFilter('all');
    setConditionFilter('all');
    setCurrentPage(1);
  };

  const isLoading =
    externalTelemetryRecords === null &&
    externalManualReports === null &&
    (telemetryLoading || reportsLoading);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    recordTypeFilter !== 'all' ||
    floorFilter !== 'all' ||
    conditionFilter !== 'all';

  return (
    <section
      id="measurement-history"
      style={{
        marginTop: '28px',
        padding: '20px',
        backgroundColor: '#ffffff',
        border: '1px solid #cbd5e1',
        borderRadius: '8px',
      }}
    >
      {/* Header & Live Sync Indicator */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '12px',
          borderBottom: '1px solid #e2e8f0',
          paddingBottom: '16px',
          marginBottom: '16px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: '20px', color: '#0f172a' }}>
              Measurement History &amp; Audit Log
            </h2>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '3px 9px',
                borderRadius: '12px',
                fontSize: '11px',
                fontWeight: '700',
                backgroundColor: externalTelemetryRecords !== null ? '#e0f2fe' : '#dcfce7',
                color: externalTelemetryRecords !== null ? '#0369a1' : '#166534',
                border:
                  externalTelemetryRecords !== null
                    ? '1px solid #7dd3fc'
                    : '1px solid #86efac',
              }}
            >
              <span
                style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  backgroundColor: externalTelemetryRecords !== null ? '#0284c7' : '#16a34a',
                }}
              />
              {externalTelemetryRecords !== null ? 'SAMPLE DATASET' : 'REAL-TIME FIRESTORE SYNC'}
            </span>
          </div>
          <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
            Chronological log of mobile Wi-Fi scans (dBm, Mbps, ping, link speed) and community
            reports ordered newest first
          </p>
        </div>

        <div style={{ fontSize: '13px', color: '#334155', fontWeight: '600' }}>
          Showing {filteredEntries.length} of {unifiedHistory.length} total records
        </div>
      </div>

      {/* Search & Multi-Criteria Filter Bar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
          gap: '12px',
          alignItems: 'end',
          padding: '12px 14px',
          backgroundColor: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '6px',
          marginBottom: '16px',
        }}
      >
        {/* Search by Room, BSSID, SSID */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', gridColumn: 'span 2' }}>
          <label
            htmlFor="history-search-input"
            style={{ fontSize: '12px', fontWeight: '600', color: '#334155' }}
          >
            Search Room, BSSID, or SSID
          </label>
          <input
            id="history-search-input"
            type="text"
            placeholder='e.g. "Room 501", "a4:2b:8c", or "CIIT-Student-5G"'
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              padding: '7px 10px',
              borderRadius: '4px',
              border: '1px solid #cbd5e1',
              fontSize: '13px',
              backgroundColor: '#ffffff',
              color: '#0f172a',
            }}
          />
        </div>

        {/* Record Type Filter */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="history-type-filter"
            style={{ fontSize: '12px', fontWeight: '600', color: '#334155' }}
          >
            Record Source
          </label>
          <select
            id="history-type-filter"
            value={recordTypeFilter}
            onChange={(e) => {
              setRecordTypeFilter(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              padding: '7px 10px',
              borderRadius: '4px',
              border: '1px solid #cbd5e1',
              fontSize: '13px',
              backgroundColor: '#ffffff',
              color: '#0f172a',
            }}
          >
            <option value="all">All Sources (Scans + Reports)</option>
            <option value="telemetry">Telemetry Scans Only</option>
            <option value="manual">Manual Reports Only</option>
          </select>
        </div>

        {/* Floor Filter */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="history-floor-filter"
            style={{ fontSize: '12px', fontWeight: '600', color: '#334155' }}
          >
            Campus Floor
          </label>
          <select
            id="history-floor-filter"
            value={floorFilter}
            onChange={(e) => {
              setFloorFilter(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              padding: '7px 10px',
              borderRadius: '4px',
              border: '1px solid #cbd5e1',
              fontSize: '13px',
              backgroundColor: '#ffffff',
              color: '#0f172a',
            }}
          >
            <option value="all">All Floors</option>
            {BUILT_IN_FLOORS.map((floor) => (
              <option key={floor.floorPlanId} value={floor.floorPlanId}>
                {floor.floorLabel}
              </option>
            ))}
          </select>
        </div>

        {/* Signal / Speed Condition Filter */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="history-condition-filter"
            style={{ fontSize: '12px', fontWeight: '600', color: '#334155' }}
          >
            Signal / Speed Condition
          </label>
          <select
            id="history-condition-filter"
            value={conditionFilter}
            onChange={(e) => {
              setConditionFilter(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              padding: '7px 10px',
              borderRadius: '4px',
              border: '1px solid #cbd5e1',
              fontSize: '13px',
              backgroundColor: '#ffffff',
              color: '#0f172a',
            }}
          >
            <option value="all">All Conditions</option>
            <option value="strong">Strong Signal (&ge; -55 dBm)</option>
            <option value="moderate">Moderate Signal (-56 to -70 dBm)</option>
            <option value="weak">Weak Signal (-71 to -85 dBm)</option>
            <option value="dead_zone">Dead Zone (&lt; -85 dBm)</option>
            <option value="slow_speed">Slow Speed (&lt; 10 Mbps)</option>
          </select>
        </div>

        {/* Rows Per Page Limit */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="history-page-size"
            style={{ fontSize: '12px', fontWeight: '600', color: '#334155' }}
          >
            Rows Per Page
          </label>
          <select
            id="history-page-size"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
            style={{
              padding: '7px 10px',
              borderRadius: '4px',
              border: '1px solid #cbd5e1',
              fontSize: '13px',
              backgroundColor: '#ffffff',
              color: '#0f172a',
            }}
          >
            <option value={10}>10 rows</option>
            <option value={25}>25 rows</option>
            <option value={50}>50 rows</option>
            <option value={100}>100 rows</option>
          </select>
        </div>
      </div>

      {/* Quick Filter Chips & Reset */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '14px',
        }}
      >
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
            Quick Room Filter:
          </span>
          {['Room 501', 'Computer Lab 1', 'Faculty Lounge', 'Conference 502'].map((roomPreset) => (
            <button
              key={roomPreset}
              type="button"
              onClick={() => {
                setSearchQuery(roomPreset);
                setCurrentPage(1);
              }}
              style={{
                padding: '4px 10px',
                fontSize: '12px',
                borderRadius: '14px',
                border:
                  searchQuery.toLowerCase() === roomPreset.toLowerCase()
                    ? '1px solid #0284c7'
                    : '1px solid #cbd5e1',
                backgroundColor:
                  searchQuery.toLowerCase() === roomPreset.toLowerCase() ? '#e0f2fe' : '#ffffff',
                color:
                  searchQuery.toLowerCase() === roomPreset.toLowerCase() ? '#0369a1' : '#334155',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              {roomPreset}
            </button>
          ))}
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            style={{
              padding: '5px 12px',
              backgroundColor: '#e2e8f0',
              color: '#334155',
              border: 'none',
              borderRadius: '4px',
              fontSize: '12px',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Chronological Measurement History Table */}
      <div style={{ overflowX: 'auto' }}>
        {isLoading ? (
          <div
            style={{
              padding: '28px',
              textAlign: 'center',
              color: '#64748b',
              fontSize: '14px',
            }}
          >
            Listening for real-time telemetry and community reports from Firestore...
          </div>
        ) : paginatedEntries.length === 0 ? (
          <div
            style={{
              padding: '28px',
              textAlign: 'center',
              backgroundColor: '#f8fafc',
              border: '1px dashed #cbd5e1',
              borderRadius: '6px',
              color: '#64748b',
              fontSize: '14px',
            }}
          >
            No measurement records match your current search or filter settings.
          </div>
        ) : (
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '13px',
              textAlign: 'left',
            }}
          >
            <thead>
              <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '2px solid #cbd5e1' }}>
                <th style={{ padding: '10px 12px', color: '#334155' }}>Timestamp</th>
                <th style={{ padding: '10px 12px', color: '#334155' }}>Source</th>
                <th style={{ padding: '10px 12px', color: '#334155' }}>Room &amp; Floor</th>
                <th style={{ padding: '10px 12px', color: '#334155' }}>SSID / BSSID</th>
                <th style={{ padding: '10px 12px', color: '#334155' }}>Condition</th>
                <th style={{ padding: '10px 12px', color: '#334155' }}>Signal (dBm)</th>
                <th style={{ padding: '10px 12px', color: '#334155' }}>Download (Mbps)</th>
                <th style={{ padding: '10px 12px', color: '#334155' }}>Ping (ms)</th>
                <th style={{ padding: '10px 12px', color: '#334155' }}>Link Speed / Notes</th>
              </tr>
            </thead>
            <tbody>
              {paginatedEntries.map((item) => {
                const cond = item.condition || SIGNAL_CONDITIONS.no_data;
                return (
                  <tr key={item.uid} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '10px 12px', color: '#334155', whiteSpace: 'nowrap' }}>
                      {item.formattedTime}
                    </td>
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '11px',
                          fontWeight: '700',
                          backgroundColor: item.recordType === 'telemetry' ? '#eff6ff' : '#fefce8',
                          color: item.recordType === 'telemetry' ? '#1d4ed8' : '#854d0e',
                          border:
                            item.recordType === 'telemetry'
                              ? '1px solid #bfdbfe'
                              : '1px solid #fef08a',
                        }}
                      >
                        {item.recordTypeLabel}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ fontWeight: '600', color: '#0f172a' }}>{item.room}</div>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>{item.floor}</div>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ fontWeight: '600', color: '#0f172a' }}>{item.ssid}</div>
                      <code style={{ fontSize: '11px', color: '#475569' }}>{item.bssid}</code>
                    </td>
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '2px 8px',
                          borderRadius: '12px',
                          fontSize: '11px',
                          fontWeight: '700',
                          backgroundColor: cond.bgColor,
                          color: cond.textColor,
                          border: `1px solid ${cond.borderColor}`,
                        }}
                      >
                        {cond.label.toUpperCase()}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', fontWeight: '600', color: '#0f172a' }}>
                      {item.rssi !== null ? `${item.rssi} dBm` : '—'}
                    </td>
                    <td style={{ padding: '10px 12px', color: '#334155', fontWeight: '600' }}>
                      {item.downloadMbps !== null ? `${item.downloadMbps.toFixed(1)} Mbps` : '—'}
                    </td>
                    <td style={{ padding: '10px 12px', color: '#334155' }}>
                      {item.latencyMs !== null ? `${item.latencyMs} ms` : '—'}
                    </td>
                    <td style={{ padding: '10px 12px', color: '#475569', maxWidth: '240px' }}>
                      {item.recordType === 'manual' ? (
                        <span style={{ fontSize: '12px', fontStyle: 'italic' }}>{item.notes}</span>
                      ) : item.linkSpeedMbps !== null ? (
                        <span>{item.linkSpeedMbps} Mbps PHY</span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Controls */}
      {filteredEntries.length > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginTop: '16px',
            paddingTop: '12px',
            borderTop: '1px solid #e2e8f0',
            fontSize: '13px',
            color: '#475569',
          }}
        >
          <div>
            Page <strong>{safePage}</strong> of <strong>{totalPages}</strong> (
            {(safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filteredEntries.length)} of {filteredEntries.length})
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              style={{
                padding: '6px 12px',
                borderRadius: '4px',
                border: '1px solid #cbd5e1',
                backgroundColor: safePage <= 1 ? '#f1f5f9' : '#ffffff',
                color: safePage <= 1 ? '#94a3b8' : '#0f172a',
                fontWeight: '600',
                cursor: safePage <= 1 ? 'not-allowed' : 'pointer',
              }}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              style={{
                padding: '6px 12px',
                borderRadius: '4px',
                border: '1px solid #cbd5e1',
                backgroundColor: safePage >= totalPages ? '#f1f5f9' : '#ffffff',
                color: safePage >= totalPages ? '#94a3b8' : '#0f172a',
                fontWeight: '600',
                cursor: safePage >= totalPages ? 'not-allowed' : 'pointer',
              }}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export default MeasurementHistoryTable;