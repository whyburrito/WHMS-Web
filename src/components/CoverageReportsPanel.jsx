import { useMemo, useState } from 'react';
import useTelemetryData from '../hooks/useTelemetryData';
import useManualReports from '../hooks/useManualReports';
import {
  BUILT_IN_FLOORS,
  SIGNAL_CONDITIONS,
  classifyManualQuality,
  classifyRssi,
  getRoomsForFloorPlan,
  recordMatchesRoom,
} from '../data/campusRooms';
import { exportCoverageCsv } from '../utils/exportCoverageCsv';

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
  return null;
}

/**
 * Helper to read download speed (Mbps) across camelCase or snake_case schema fields.
 */
function getDownloadMbps(rec) {
  if (typeof rec.downloadMbps === 'number' && !isNaN(rec.downloadMbps)) return rec.downloadMbps;
  if (typeof rec.download_mbps === 'number' && !isNaN(rec.download_mbps)) return rec.download_mbps;
  return null;
}

/**
 * Helper to read latency/ping (ms) across camelCase or snake_case schema fields.
 */
function getLatencyMs(rec) {
  if (typeof rec.latencyMs === 'number' && !isNaN(rec.latencyMs)) return rec.latencyMs;
  if (typeof rec.pingMs === 'number' && !isNaN(rec.pingMs)) return rec.pingMs;
  if (typeof rec.latency_ms === 'number' && !isNaN(rec.latency_ms)) return rec.latency_ms;
  if (typeof rec.ping_ms === 'number' && !isNaN(rec.ping_ms)) return rec.ping_ms;
  return null;
}

/**
 * Wi-Fi Coverage Reports Panel
 * Displays per-floor and per-room Wi-Fi health analytics with date/floor filtering,
 * CSV export, and browser Print/PDF summary export.
 */
export function CoverageReportsPanel({
  telemetryRecords: externalTelemetryRecords = null,
  manualReports: externalManualReports = null,
}) {
  const [selectedFloorId, setSelectedFloorId] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [exportFeedback, setExportFeedback] = useState(null);

  // Pull live Firestore telemetry & manual reports when demo data isn't overriding them
  const { telemetryRecords: firestoreTelemetry, loading: telemetryLoading } = useTelemetryData({
    collectionName: 'telemetry',
  });
  const { manualReports: firestoreReports, loading: reportsLoading } = useManualReports({
    collectionName: 'manual_reports',
  });

  const allTelemetry =
    externalTelemetryRecords !== null ? externalTelemetryRecords : firestoreTelemetry;
  const allReports =
    externalManualReports !== null ? externalManualReports : firestoreReports;

  const activeFloorMeta = useMemo(() => {
    if (selectedFloorId === 'all') {
      return { floorLabel: 'All Campus Floors', floorPlanId: 'all' };
    }
    return (
      BUILT_IN_FLOORS.find((f) => f.floorPlanId === selectedFloorId) || {
        floorLabel: selectedFloorId,
        floorPlanId: selectedFloorId,
      }
    );
  }, [selectedFloorId]);

  // Filter raw telemetry & community reports by selected floor and date range
  const { filteredTelemetry, filteredReports } = useMemo(() => {
    const startMs = startDate ? Date.parse(`${startDate}T00:00:00`) : null;
    const endMs = endDate ? Date.parse(`${endDate}T23:59:59.999`) : null;

    const matchesFilters = (rec) => {
      if (selectedFloorId !== 'all') {
        const recFloorId = rec.floorPlanId || '';
        const recFloorLabel = (rec.floor || '').toLowerCase();
        const targetLabel = activeFloorMeta.floorLabel.toLowerCase();
        if (recFloorId !== selectedFloorId && recFloorLabel !== targetLabel) {
          return false;
        }
      }

      if (startMs !== null || endMs !== null) {
        const t = getRecordTimeMs(rec);
        if (t === null) return false;
        if (startMs !== null && t < startMs) return false;
        if (endMs !== null && t > endMs) return false;
      }

      return true;
    };

    return {
      filteredTelemetry: allTelemetry.filter(matchesFilters),
      filteredReports: allReports.filter(matchesFilters),
    };
  }, [allTelemetry, allReports, selectedFloorId, activeFloorMeta, startDate, endDate]);

  // Build rooms list for the selected floor from spatial definitions plus any dynamically discovered zones
  const roomsForFloor = useMemo(() => {
    const baseRooms = getRoomsForFloorPlan(selectedFloorId);
    const knownRoomKeys = new Set(
      baseRooms.map((r) => `${r.floorPlanId || ''}::${r.name.toLowerCase()}`)
    );
    const dynamicRoomEntries = new Map();

    const collectDynamicRoom = (rec) => {
      if (!rec.room) return;
      const roomName = rec.room.trim();
      if (!roomName) return;
      const recFloorId = rec.floorPlanId || (selectedFloorId === 'all' ? '' : selectedFloorId);
      const dedupKey = `${recFloorId}::${roomName.toLowerCase()}`;
      if (knownRoomKeys.has(dedupKey) || dynamicRoomEntries.has(dedupKey)) {
        return;
      }
      dynamicRoomEntries.set(dedupKey, {
        name: roomName,
        floor: rec.floor || activeFloorMeta.floorLabel,
        floorPlanId: recFloorId,
      });
    };

    filteredTelemetry.forEach(collectDynamicRoom);
    filteredReports.forEach(collectDynamicRoom);

    const dynamicRooms = Array.from(dynamicRoomEntries.values()).map((entry, index) => ({
      id: `dynamic-room-${index}`,
      name: entry.name,
      subtitle: 'Discovered Zone',
      floor: entry.floor,
      floorPlanId: entry.floorPlanId,
    }));

    return [...baseRooms, ...dynamicRooms];
  }, [selectedFloorId, filteredTelemetry, filteredReports, activeFloorMeta]);

  // Compute per-room coverage summary rows (RSSI, Download Mbps, Ping ms, Strongest BSSID)
  const roomSummaries = useMemo(() => {
    const matchesRoom = (rec, room) => {
      if (room.floorPlanId && rec.floorPlanId && rec.floorPlanId !== room.floorPlanId) {
        return false;
      }
      const hasSpatialBounds = typeof room.left === 'number' && typeof room.top === 'number';
      if (hasSpatialBounds) {
        return recordMatchesRoom(rec, room);
      }
      return (rec.room || '').trim().toLowerCase() === room.name.toLowerCase();
    };

    return roomsForFloor.map((room) => {
      const roomTelemetry = filteredTelemetry.filter((rec) => matchesRoom(rec, room));
      const roomReports = filteredReports
        .filter((rep) => matchesRoom(rep, room))
        .sort((a, b) => (getRecordTimeMs(b) || 0) - (getRecordTimeMs(a) || 0));

      const validRssi = roomTelemetry.filter(
        (r) => typeof r.rssi === 'number' && !isNaN(r.rssi)
      );
      const validDownloads = roomTelemetry
        .map(getDownloadMbps)
        .filter((v) => v !== null);
      const validLatencies = roomTelemetry
        .map(getLatencyMs)
        .filter((v) => v !== null);

      const avgRssi =
        validRssi.length > 0
          ? Number(
              (validRssi.reduce((sum, r) => sum + r.rssi, 0) / validRssi.length).toFixed(1)
            )
          : null;

      const avgDownloadMbps =
        validDownloads.length > 0
          ? Number(
              (
                validDownloads.reduce((sum, v) => sum + v, 0) / validDownloads.length
              ).toFixed(1)
            )
          : null;

      const avgLatencyMs =
        validLatencies.length > 0
          ? Number(
              (
                validLatencies.reduce((sum, v) => sum + v, 0) / validLatencies.length
              ).toFixed(0)
            )
          : null;

      let strongestAp = null;
      for (const rec of validRssi) {
        if (!rec.bssid) continue;
        if (!strongestAp || rec.rssi > strongestAp.rssi) {
          strongestAp = {
            bssid: String(rec.bssid).toLowerCase(),
            ssid: rec.ssid || 'CIIT-WiFi',
            rssi: rec.rssi,
          };
        }
      }

      let condition = SIGNAL_CONDITIONS.no_data;
      if (avgRssi !== null) {
        condition = classifyRssi(avgRssi);
      } else if (roomReports.length > 0) {
        const latest = roomReports[0];
        condition = classifyManualQuality(latest.signalQuality || latest.signal_quality);
      }

      return {
        roomId: room.id,
        roomName: room.name,
        subtitle: room.subtitle || '',
        floor: room.floor || activeFloorMeta.floorLabel,
        sampleCount: validRssi.length,
        avgRssi,
        avgDownloadMbps,
        avgLatencyMs,
        strongestAp,
        manualReportCount: roomReports.length,
        condition,
        conditionLabel: condition.label,
      };
    });
  }, [roomsForFloor, filteredTelemetry, filteredReports, activeFloorMeta]);

  // Compute overall floor/selection KPI metrics
  const floorMetrics = useMemo(() => {
    const totalScans = filteredTelemetry.length;
    const uniqueBssids = new Set(
      filteredTelemetry
        .map((r) => (r.bssid ? String(r.bssid).toLowerCase().trim() : null))
        .filter(Boolean)
    ).size;

    const rssiValues = filteredTelemetry
      .map((r) => r.rssi)
      .filter((v) => typeof v === 'number' && !isNaN(v));
    const overallAvgRssi =
      rssiValues.length > 0
        ? Number((rssiValues.reduce((a, b) => a + b, 0) / rssiValues.length).toFixed(1))
        : null;

    const dlValues = filteredTelemetry.map(getDownloadMbps).filter((v) => v !== null);
    const overallAvgDownload =
      dlValues.length > 0
        ? Number((dlValues.reduce((a, b) => a + b, 0) / dlValues.length).toFixed(1))
        : null;

    const pingValues = filteredTelemetry.map(getLatencyMs).filter((v) => v !== null);
    const overallAvgPing =
      pingValues.length > 0
        ? Number((pingValues.reduce((a, b) => a + b, 0) / pingValues.length).toFixed(0))
        : null;

    const totalRooms = roomSummaries.length;
    const countByKey = { strong: 0, moderate: 0, weak: 0, dead_zone: 0, no_data: 0 };
    roomSummaries.forEach((r) => {
      const k = r.condition.key;
      countByKey[k] = (countByKey[k] || 0) + 1;
    });

    const pct = (count) => (totalRooms > 0 ? Math.round((count / totalRooms) * 100) : 0);

    return {
      totalScans,
      uniqueBssids,
      overallAvgRssi,
      overallAvgDownload,
      overallAvgPing,
      totalCommunityReports: filteredReports.length,
      totalRooms,
      percentages: {
        strong: pct(countByKey.strong),
        moderate: pct(countByKey.moderate),
        weak: pct(countByKey.weak),
        deadZone: pct(countByKey.dead_zone),
      },
    };
  }, [filteredTelemetry, filteredReports, roomSummaries]);

  const handleDownloadCsv = () => {
    const result = exportCoverageCsv({
      roomSummaries,
      rawRecords: filteredTelemetry,
      filters: {
        floorPlanId: selectedFloorId,
        floorLabel: activeFloorMeta.floorLabel,
        startDate,
        endDate,
      },
    });

    if (!result.ok) {
      setExportFeedback({ type: 'warning', text: result.message });
    } else {
      setExportFeedback({
        type: 'success',
        text: `Exported ${roomSummaries.length} room summaries and ${filteredTelemetry.length} raw telemetry records to CSV.`,
      });
    }
  };

  const handlePrintPdf = () => {
    const hasData =
      filteredTelemetry.length > 0 ||
      filteredReports.length > 0 ||
      roomSummaries.some((r) => r.sampleCount > 0);

    if (!hasData) {
      setExportFeedback({
        type: 'warning',
        text: 'No coverage records match the selected floor or date range. Adjust filters before printing a PDF summary.',
      });
      return;
    }

    setExportFeedback(null);
    window.print();
  };

  const handleResetFilters = () => {
    setSelectedFloorId('all');
    setStartDate('');
    setEndDate('');
    setExportFeedback(null);
  };

  const isLoading =
    externalTelemetryRecords === null &&
    externalManualReports === null &&
    (telemetryLoading || reportsLoading);

  return (
    <section
      id="wifi-coverage-reports"
      style={{
        marginTop: '28px',
        padding: '20px',
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border-strong)',
        borderRadius: '8px',
      }}
    >
      {/* Section Header & Export Actions */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '12px',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: '16px',
          marginBottom: '16px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '20px', color: 'var(--text-primary)' }}>
            Wi-Fi Coverage Reports &amp; Health Analytics
          </h2>
          <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
            Per-floor and per-room signal strength, throughput, latency, and community issue
            summaries
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleDownloadCsv}
            style={{
              padding: '8px 14px',
              backgroundColor: '#0f766e',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            Download CSV Report
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            style={{
              padding: '8px 14px',
              backgroundColor: '#1e293b',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            Print / Export PDF Summary
          </button>
        </div>
      </div>

      {/* Feedback Banner for Empty Filter Exports or Success */}
      {exportFeedback && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            marginBottom: '16px',
            borderRadius: '6px',
            fontSize: '13px',
            backgroundColor: exportFeedback.type === 'warning' ? '#fef3c7' : '#dcfce7',
            border:
              exportFeedback.type === 'warning' ? '1px solid #f59e0b' : '1px solid #16a34a',
            color: exportFeedback.type === 'warning' ? '#92400e' : '#166534',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <span>{exportFeedback.text}</span>
          <button
            type="button"
            onClick={() => setExportFeedback(null)}
            style={{
              background: 'transparent',
              border: 'none',
              fontWeight: '700',
              cursor: 'pointer',
              color: 'inherit',
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Filter Controls Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '14px',
          alignItems: 'flex-end',
          padding: '12px 14px',
          backgroundColor: 'var(--bg-inset)',
          border: '1px solid var(--border-color)',
          borderRadius: '6px',
          marginBottom: '18px',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="report-floor-filter"
            style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-secondary)' }}
          >
            Campus Floor
          </label>
          <select
            id="report-floor-filter"
            value={selectedFloorId}
            onChange={(e) => {
              setSelectedFloorId(e.target.value);
              setExportFeedback(null);
            }}
            style={{
              padding: '6px 10px',
              borderRadius: '4px',
              border: '1px solid var(--border-strong)',
              fontSize: '13px',
              backgroundColor: 'var(--input-bg)',
              color: 'var(--input-text)',
            }}
          >
            <option value="all">All Campus Floors</option>
            {BUILT_IN_FLOORS.map((floor) => (
              <option key={floor.floorPlanId} value={floor.floorPlanId}>
                {floor.floorLabel}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="report-start-date"
            style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-secondary)' }}
          >
            From Date
          </label>
          <input
            id="report-start-date"
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setExportFeedback(null);
            }}
            style={{
              padding: '5px 10px',
              borderRadius: '4px',
              border: '1px solid var(--border-strong)',
              fontSize: '13px',
              backgroundColor: 'var(--input-bg)',
              color: 'var(--input-text)',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="report-end-date"
            style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-secondary)' }}
          >
            To Date
          </label>
          <input
            id="report-end-date"
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setExportFeedback(null);
            }}
            style={{
              padding: '5px 10px',
              borderRadius: '4px',
              border: '1px solid var(--border-strong)',
              fontSize: '13px',
              backgroundColor: 'var(--input-bg)',
              color: 'var(--input-text)',
            }}
          />
        </div>

        {(startDate || endDate || selectedFloorId !== 'all') && (
          <button
            type="button"
            onClick={handleResetFilters}
            style={{
              padding: '6px 12px',
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-secondary)',
              border: '1px solid var(--border-strong)',
              borderRadius: '4px',
              fontSize: '12px',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Floor KPI Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '12px',
          marginBottom: '18px',
        }}
      >
        <div
          style={{
            padding: '12px',
            backgroundColor: 'var(--bg-inset)',
            border: '1px solid var(--border-color)',
            borderRadius: '6px',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
            TOTAL SCAN SAMPLES
          </div>
          <div style={{ fontSize: '20px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '4px' }}>
            {isLoading ? '...' : floorMetrics.totalScans}
          </div>
        </div>

        <div
          style={{
            padding: '12px',
            backgroundColor: 'var(--bg-inset)',
            border: '1px solid var(--border-color)',
            borderRadius: '6px',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
            UNIQUE BSSIDs DETECTED
          </div>
          <div style={{ fontSize: '20px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '4px' }}>
            {isLoading ? '...' : floorMetrics.uniqueBssids}
          </div>
        </div>

        <div
          style={{
            padding: '12px',
            backgroundColor: 'var(--bg-inset)',
            border: '1px solid var(--border-color)',
            borderRadius: '6px',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
            AVG SIGNAL (RSSI)
          </div>
          <div style={{ fontSize: '20px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '4px' }}>
            {floorMetrics.overallAvgRssi !== null ? `${floorMetrics.overallAvgRssi} dBm` : 'N/A'}
          </div>
        </div>

        <div
          style={{
            padding: '12px',
            backgroundColor: 'var(--bg-inset)',
            border: '1px solid var(--border-color)',
            borderRadius: '6px',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
            AVG DOWNLOAD / PING
          </div>
          <div style={{ fontSize: '18px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '4px' }}>
            {floorMetrics.overallAvgDownload !== null
              ? `${floorMetrics.overallAvgDownload} Mbps`
              : 'N/A'}{' '}
            <span style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-muted)' }}>
              / {floorMetrics.overallAvgPing !== null ? `${floorMetrics.overallAvgPing} ms` : 'N/A'}
            </span>
          </div>
        </div>

        <div
          style={{
            padding: '12px',
            backgroundColor: 'var(--bg-inset)',
            border: '1px solid var(--border-color)',
            borderRadius: '6px',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
            COMMUNITY REPORTS
          </div>
          <div style={{ fontSize: '20px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '4px' }}>
            {isLoading ? '...' : floorMetrics.totalCommunityReports}
          </div>
        </div>
      </div>

      {/* Room Health Distribution Strip */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px',
          alignItems: 'center',
          padding: '10px 14px',
          backgroundColor: 'var(--bg-subtle)',
          borderRadius: '6px',
          marginBottom: '18px',
          fontSize: '13px',
          color: 'var(--text-primary)',
        }}
      >
        <strong>Room Coverage Breakdown ({floorMetrics.totalRooms} Rooms):</strong>
        <span style={{ color: '#15803d', fontWeight: '600' }}>
          Strong: {floorMetrics.percentages.strong}%
        </span>
        <span>|</span>
        <span style={{ color: '#a16207', fontWeight: '600' }}>
          Moderate: {floorMetrics.percentages.moderate}%
        </span>
        <span>|</span>
        <span style={{ color: '#c2410c', fontWeight: '600' }}>
          Weak: {floorMetrics.percentages.weak}%
        </span>
        <span>|</span>
        <span style={{ color: '#b91c1c', fontWeight: '600' }}>
          Dead Zone: {floorMetrics.percentages.deadZone}%
        </span>
      </div>

      {/* Per-Room Coverage Summary Table */}
      <div className="ap-table-scroll">
        {roomSummaries.length === 0 ? (
          <div
            className="ap-empty-box"
            style={{ padding: '24px', textAlign: 'center', fontSize: '14px' }}
          >
            No rooms or telemetry records found for <strong>{activeFloorMeta.floorLabel}</strong>{' '}
            with the current date filter.
          </div>
        ) : (
          <table className="ap-table">
            <thead>
              <tr>
                <th className="ap-th">Room Name</th>
                <th className="ap-th">Coverage Status</th>
                <th className="ap-th">Samples</th>
                <th className="ap-th">Avg RSSI</th>
                <th className="ap-th">Avg Download</th>
                <th className="ap-th">Avg Ping</th>
                <th className="ap-th">Strongest AP (BSSID)</th>
                <th className="ap-th">Community Reports</th>
              </tr>
            </thead>
            <tbody>
              {roomSummaries.map((row) => (
                <tr key={row.roomId}>
                  <td className="ap-td">
                    <div className="ap-td--strong">{row.roomName}</div>
                    {row.subtitle && (
                      <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                        {row.subtitle}
                      </div>
                    )}
                  </td>
                  <td className="ap-td">
                    <span
                      className="ap-pill"
                      style={{
                        backgroundColor: row.condition.bgColor,
                        color: row.condition.textColor,
                        borderColor: row.condition.borderColor,
                      }}
                    >
                      {row.condition.label.toUpperCase()}
                    </span>
                  </td>
                  <td className="ap-td">{row.sampleCount}</td>
                  <td className="ap-td ap-td--strong">
                    {row.avgRssi !== null ? `${row.avgRssi} dBm` : 'N/A'}
                  </td>
                  <td className="ap-td">
                    {row.avgDownloadMbps !== null ? `${row.avgDownloadMbps} Mbps` : 'N/A'}
                  </td>
                  <td className="ap-td">
                    {row.avgLatencyMs !== null ? `${row.avgLatencyMs} ms` : 'N/A'}
                  </td>
                  <td className="ap-td">
                    {row.strongestAp ? (
                      <div>
                        <div className="ap-td--strong" style={{ marginBottom: '4px' }}>
                          {row.strongestAp.ssid}
                        </div>
                        <code className="ap-bssid-badge">
                          {row.strongestAp.bssid} ({row.strongestAp.rssi} dBm)
                        </code>
                      </div>
                    ) : (
                      <span style={{ color: '#94a3b8' }}>N/A</span>
                    )}
                  </td>
                  <td className="ap-td">
                    {row.manualReportCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

export default CoverageReportsPanel;