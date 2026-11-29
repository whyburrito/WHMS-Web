import { useMemo, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, writeBatch } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/useAuth';
import useAccessPoints from '../hooks/useAccessPoints';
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
 * Measurement History Table Component
 * Displays chronological historical telemetry scans (dBm, Mbps, ms ping, linkSpeedMbps)
 * and manual community reports with real-time Firestore sync, multi-field search/filtering,
 * and configurable row limits + pagination.
 */
export function MeasurementHistoryTable({
  telemetryRecords: externalTelemetryRecords = null,
  manualReports: externalManualReports = null,
}) {
  const { isAdmin } = useAuth();
  const { accessPoints } = useAccessPoints();
  const [searchQuery, setSearchQuery] = useState('');
  const [recordTypeFilter, setRecordTypeFilter] = useState('all'); // 'all' | 'telemetry' | 'manual'
  const [floorFilter, setFloorFilter] = useState('all');
  const [conditionFilter, setConditionFilter] = useState('all'); // 'all' | 'strong' | 'moderate' | 'weak' | 'dead_zone' | 'slow_speed'
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [isCleaning, setIsCleaning] = useState(false);
  const [deletingUid, setDeletingUid] = useState(null);
  const [cleanupFeedback, setCleanupFeedback] = useState(null);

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
        docId: rec.id || rec.recordId || null,
        recordType: 'telemetry',
        recordTypeLabel: 'Telemetry Scan',
        locationSource: rec.locationSource || rec.location_source || null,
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
        docId: rep.id || rep.recordId || null,
        recordType: 'manual',
        recordTypeLabel: 'Manual Report',
        locationSource: null,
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

  const registeredBssids = useMemo(() => {
    const set = new Set();
    (accessPoints || []).forEach((ap) => {
      const b = String(ap.bssid || ap.id || '').trim().toLowerCase();
      if (b) set.add(b);
    });
    return set;
  }, [accessPoints]);

  const unregisteredTelemetry = useMemo(() => {
    if (registeredBssids.size === 0) return [];
    return (activeTelemetry || []).filter((rec) => {
      const b = String(rec.bssid || '').trim().toLowerCase();
      return !registeredBssids.has(b);
    });
  }, [activeTelemetry, registeredBssids]);

  const canManageRecords = isAdmin && externalTelemetryRecords === null;

  const handleCleanUnregistered = async () => {
    if (!canManageRecords || unregisteredTelemetry.length === 0 || isCleaning) return;
    const confirmed = window.confirm(
      `Remove all telemetry scans whose BSSID is not in the registered Access Points list (${registeredBssids.size} registered APs)? Registered campus scans and manual reports will be preserved.`
    );
    if (!confirmed) return;

    setIsCleaning(true);
    setCleanupFeedback(null);
    try {
      const snap = await getDocs(collection(db, 'telemetry'));
      const docsToDelete = snap.docs.filter((docSnap) => {
        const bssid = String(docSnap.data()?.bssid || '').trim().toLowerCase();
        return !registeredBssids.has(bssid);
      });

      for (let i = 0; i < docsToDelete.length; i += 400) {
        const batch = writeBatch(db);
        docsToDelete.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }

      setCleanupFeedback({
        type: 'success',
        text: `Removed ${docsToDelete.length} unregistered telemetry scan(s). Only registered campus AP scans remain.`,
      });
    } catch (err) {
      setCleanupFeedback({
        type: 'error',
        text: err.message || 'Unable to clean unregistered telemetry scans.',
      });
    } finally {
      setIsCleaning(false);
    }
  };

  const handleDeleteRecord = async (item) => {
    if (!canManageRecords || !item?.docId || deletingUid) return;
    const confirmed = window.confirm(
      `Delete this ${item.recordType === 'manual' ? 'community report' : 'telemetry scan'} in "${item.room}"?`
    );
    if (!confirmed) return;

    const targetCollection = item.recordType === 'manual' ? 'manual_reports' : 'telemetry';
    setDeletingUid(item.uid);
    setCleanupFeedback(null);
    try {
      await deleteDoc(doc(db, targetCollection, item.docId));
      setCleanupFeedback({
        type: 'success',
        text: `Deleted record from ${item.room}.`,
      });
    } catch (err) {
      setCleanupFeedback({
        type: 'error',
        text: err.message || 'Unable to delete record.',
      });
    } finally {
      setDeletingUid(null);
    }
  };

  return (
    <section id="measurement-history" className="ap-card" style={{ marginTop: '28px' }}>
      
      {/* Header & Live Sync Indicator */}
      <div className="ap-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div className="ap-title-row">
            <h2 className="ap-card-title">
              Measurement History &amp; Audit Log
            </h2>
            <span
              className="ap-pill"
              style={{
                backgroundColor: externalTelemetryRecords !== null ? 'var(--badge-info-bg)' : 'var(--cond-strong-bg)',
                color: externalTelemetryRecords !== null ? 'var(--badge-info-text)' : 'var(--cond-strong-text)',
                borderColor: externalTelemetryRecords !== null ? 'var(--badge-info-border)' : 'var(--cond-strong-border)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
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
              {externalTelemetryRecords !== null ? 'CAMPUS SURVEY DATASET' : 'LIVE REAL-TIME SYNC'}
            </span>
          </div>
          <p className="ap-card-subtitle" style={{ fontSize: '13px' }}>
            Chronological log of mobile Wi-Fi scans (dBm, Mbps, ping, link speed) and community
            reports ordered newest first
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {canManageRecords && unregisteredTelemetry.length > 0 && (
            <button
              type="button"
              disabled={isCleaning}
              onClick={handleCleanUnregistered}
              className="ap-btn ap-btn--danger"
              style={{
                opacity: isCleaning ? 0.6 : 1,
                cursor: isCleaning ? 'not-allowed' : 'pointer',
              }}
            >
              {isCleaning
                ? 'Cleaning Unregistered Scans...'
                : `Clean Unregistered Scans (${unregisteredTelemetry.length})`}
            </button>
          )}
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)', fontWeight: '600' }}>
            Showing {filteredEntries.length} of {unifiedHistory.length} total records
          </div>
        </div>
      </div>

      <div className="ap-card-body">
        {cleanupFeedback && (
          <div
            role="status"
            style={{
              padding: '10px 14px',
              marginBottom: '14px',
              borderRadius: '6px',
              fontSize: '13px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px',
              backgroundColor: cleanupFeedback.type === 'error' ? '#fee2e2' : '#dcfce7',
              border: cleanupFeedback.type === 'error' ? '1px solid #fecaca' : '1px solid #16a34a',
              color: cleanupFeedback.type === 'error' ? '#b91c1c' : '#166534',
            }}
          >
            <span>{cleanupFeedback.text}</span>
            <button
              type="button"
              onClick={() => setCleanupFeedback(null)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'inherit',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>
        )}
        {/* Search & Multi-Criteria Filter Bar */}
        <div className="ap-toolbar" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', alignItems: 'end', marginBottom: '16px' }}>
          {/* Search by Room, BSSID, SSID */}
          <div className="ap-field" style={{ gridColumn: 'span 2' }}>
            <label htmlFor="history-search-input">Search Room, BSSID, or SSID</label>
            <input
              id="history-search-input"
              type="text"
              className="ap-input"
              placeholder='e.g. "Room 601", "de:d6:df", or "Student_CIIT"'
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          {/* Record Type Filter */}
          <div className="ap-field">
            <label htmlFor="history-type-filter">Record Source</label>
            <select
              id="history-type-filter"
              className="ap-input"
              value={recordTypeFilter}
              onChange={(e) => {
                setRecordTypeFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="all">All Sources (Scans + Reports)</option>
              <option value="telemetry">Telemetry Scans Only</option>
              <option value="manual">Manual Reports Only</option>
            </select>
          </div>

          {/* Floor Filter */}
          <div className="ap-field">
            <label htmlFor="history-floor-filter">Campus Floor</label>
            <select
              id="history-floor-filter"
              className="ap-input"
              value={floorFilter}
              onChange={(e) => {
                setFloorFilter(e.target.value);
                setCurrentPage(1);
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
          <div className="ap-field">
            <label htmlFor="history-condition-filter">Signal / Speed Condition</label>
            <select
              id="history-condition-filter"
              className="ap-input"
              value={conditionFilter}
              onChange={(e) => {
                setConditionFilter(e.target.value);
                setCurrentPage(1);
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
          <div className="ap-field">
            <label htmlFor="history-page-size">Rows Per Page</label>
            <select
              id="history-page-size"
              className="ap-input"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
              Quick Room Filter:
            </span>
            {['Garage', '1st Floor - Lobby', 'Library', 'Gaming Area', 'Room 401', 'Room 601', '7th Floor'].map((roomPreset) => (
              <button
                key={roomPreset}
                type="button"
                className="ap-btn"
                onClick={() => {
                  setSearchQuery(roomPreset);
                  setCurrentPage(1);
                }}
                style={{
                  borderRadius: '14px',
                  border: searchQuery.toLowerCase() === roomPreset.toLowerCase() ? '1px solid #0284c7' : '1px solid var(--border-strong)',
                  backgroundColor: searchQuery.toLowerCase() === roomPreset.toLowerCase() ? 'var(--accent-soft-bg)' : 'var(--bg-surface)',
                  color: searchQuery.toLowerCase() === roomPreset.toLowerCase() ? 'var(--accent-soft-text)' : 'var(--text-secondary)',
                }}
              >
                {roomPreset}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button type="button" className="ap-btn ap-btn--secondary" onClick={handleResetFilters}>
              Clear Filters
            </button>
          )}
        </div>

        {/* Chronological Measurement History Table */}
        <div className="ap-table-scroll">
          {isLoading ? (
            <div className="ap-loading" style={{ padding: '28px', textAlign: 'center' }}>
              Loading real-time telemetry scans and community reports...
            </div>
          ) : paginatedEntries.length === 0 ? (
            <div className="ap-empty-box" style={{ padding: '28px', textAlign: 'center', fontSize: '14px' }}>
              No measurement records match your current search or filter settings.
            </div>
          ) : (
            <table className="ap-table">
              <thead>
                <tr>
                  <th className="ap-th">Timestamp</th>
                  <th className="ap-th">Source</th>
                  <th className="ap-th">Room &amp; Floor</th>
                  <th className="ap-th">SSID / BSSID</th>
                  <th className="ap-th">Condition</th>
                  <th className="ap-th">Signal (dBm)</th>
                  <th className="ap-th">Download (Mbps)</th>
                  <th className="ap-th">Ping (ms)</th>
                  <th className="ap-th">Link Speed / Notes</th>
                  {canManageRecords && <th className="ap-th">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {paginatedEntries.map((item) => {
                  const cond = item.condition || SIGNAL_CONDITIONS.no_data;
                  return (
                    <tr key={item.uid}>
                      <td className="ap-td" style={{ whiteSpace: 'nowrap' }}>
                        {item.formattedTime}
                      </td>
                      <td className="ap-td" style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
                          <span
                            className="ap-pill"
                            style={{
                              backgroundColor:
                                item.recordType === 'telemetry'
                                  ? 'var(--badge-info-bg)'
                                  : 'var(--cond-moderate-bg)',
                              color:
                                item.recordType === 'telemetry'
                                  ? 'var(--badge-info-text)'
                                  : 'var(--cond-moderate-text)',
                              borderColor:
                                item.recordType === 'telemetry'
                                  ? 'var(--badge-info-border)'
                                  : 'var(--cond-moderate-border)',
                            }}
                          >
                            {item.recordTypeLabel}
                          </span>
                          {item.recordType === 'telemetry' && item.locationSource && (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: '700',
                                letterSpacing: '0.03em',
                                padding: '1px 6px',
                                borderRadius: '8px',
                                backgroundColor:
                                  item.locationSource === 'auto_ap'
                                    ? 'var(--cond-strong-bg)'
                                    : 'var(--bg-subtle)',
                                color:
                                  item.locationSource === 'auto_ap'
                                    ? 'var(--cond-strong-text)'
                                    : 'var(--text-muted)',
                                border:
                                  item.locationSource === 'auto_ap'
                                    ? '1px solid var(--cond-strong-border)'
                                    : '1px solid var(--border-color)',
                              }}
                            >
                              {item.locationSource === 'auto_ap' ? 'AUTO AP' : 'MANUAL'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="ap-td">
                        <div className="ap-td--strong">{item.room}</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>{item.floor}</div>
                      </td>
                      <td className="ap-td">
                        <div className="ap-td--strong" style={{ marginBottom: '4px' }}>{item.ssid}</div>
                        <code className="ap-bssid-badge">{item.bssid}</code>
                      </td>
                      <td className="ap-td" style={{ whiteSpace: 'nowrap' }}>
                        <span
                          className="ap-pill"
                          style={{
                            backgroundColor: cond.bgColor,
                            color: cond.textColor,
                            borderColor: cond.borderColor,
                          }}
                        >
                          {cond.label.toUpperCase()}
                        </span>
                      </td>
                      <td className="ap-td ap-td--strong">
                        {item.rssi !== null ? `${item.rssi} dBm` : '—'}
                      </td>
                      <td className="ap-td ap-td--strong">
                        {item.downloadMbps !== null ? `${item.downloadMbps.toFixed(1)} Mbps` : '—'}
                      </td>
                      <td className="ap-td">
                        {item.latencyMs !== null ? `${item.latencyMs} ms` : '—'}
                      </td>
                      <td className="ap-td" style={{ maxWidth: '240px' }}>
                        {item.recordType === 'manual' ? (
                          <span style={{ fontSize: '12px', fontStyle: 'italic' }}>{item.notes}</span>
                        ) : item.linkSpeedMbps !== null ? (
                          <span>{item.linkSpeedMbps} Mbps PHY</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      {canManageRecords && (
                        <td className="ap-td ap-td--actions">
                          {item.docId ? (
                            <button
                              type="button"
                              disabled={deletingUid === item.uid}
                              onClick={() => handleDeleteRecord(item)}
                              className="ap-btn ap-btn--danger"
                              style={{
                                opacity: deletingUid === item.uid ? 0.6 : 1,
                                cursor: deletingUid === item.uid ? 'not-allowed' : 'pointer',
                              }}
                            >
                              {deletingUid === item.uid ? 'Deleting...' : 'Delete'}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Controls */}
        {filteredEntries.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--border-color)', fontSize: '13px', color: 'var(--text-muted)' }}>
            <div>
              Page <strong>{safePage}</strong> of <strong>{totalPages}</strong> (
              {(safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filteredEntries.length)} of {filteredEntries.length})
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="ap-btn ap-btn--secondary"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                style={{ opacity: safePage <= 1 ? 0.5 : 1, cursor: safePage <= 1 ? 'not-allowed' : 'pointer' }}
              >
                Previous
              </button>
              <button
                type="button"
                className="ap-btn ap-btn--secondary"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                style={{ opacity: safePage >= totalPages ? 0.5 : 1, cursor: safePage >= totalPages ? 'not-allowed' : 'pointer' }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default MeasurementHistoryTable;