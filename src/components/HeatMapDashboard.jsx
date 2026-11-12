import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MapContainer,
  ImageOverlay,
  Rectangle,
  Popup,
  Tooltip,
  useMap,
} from 'react-leaflet';
import L from '../utils/leafletSetup';
import 'leaflet.heat';
import 'leaflet/dist/leaflet.css';
import useTelemetryData from '../hooks/useTelemetryData';
import useManualReports from '../hooks/useManualReports';
import {
  FIFTH_FLOOR_ROOMS,
  FLOOR_PLAN_HEIGHT,
  SIGNAL_CONDITIONS,
  SPEED_CONDITIONS,
  classifyManualQuality,
  computeRoomAnalytics,
  roomToLeafletBounds,
} from '../data/campusRooms';

/**
 * Standard Wi-Fi gradient matching WHMS SRS Section 3.1.4:
 * Red for weak/dead zones, Yellow/Orange for moderate, Green for strong
 */
const DEFAULT_HEAT_GRADIENT = {
  0.2: '#ef4444', // Red: Dead Zone / No Throughput
  0.4: '#f97316', // Orange: Weak / Slow
  0.6: '#eab308', // Yellow: Moderate
  0.8: '#84cc16', // Light Green: Good
  1.0: '#22c55e', // Strong Green: Excellent Signal / Fast Speed
};

/**
 * Child component that imperatively manages the Leaflet.heat layer
 * inside the react-leaflet MapContainer lifecycle.
 */
function HeatLayer({ points, options = {} }) {
  const map = useMap();
  const heatLayerRef = useRef(null);

  const radius = options.radius ?? 45;
  const blur = options.blur ?? 30;
  const maxZoom = options.maxZoom ?? 2;
  const max = options.max ?? 1.0;
  const minOpacity = options.minOpacity ?? 0.35;
  const gradient = options.gradient ?? DEFAULT_HEAT_GRADIENT;

  useEffect(() => {
    if (!map) return;

    const createHeatLayer = L.heatLayer || (window.L && window.L.heatLayer);
    if (typeof createHeatLayer !== 'function') {
      console.error('Leaflet.heat plugin is not properly initialized on Leaflet instance.');
      return;
    }

    const heatLayer = createHeatLayer([], {
      radius,
      blur,
      maxZoom,
      max,
      minOpacity,
      gradient,
    });

    heatLayer.addTo(map);
    heatLayerRef.current = heatLayer;

    return () => {
      if (heatLayerRef.current && map) {
        map.removeLayer(heatLayerRef.current);
        heatLayerRef.current = null;
      }
    };
  }, [map, radius, blur, maxZoom, max, minOpacity, gradient]);

  useEffect(() => {
    if (heatLayerRef.current && Array.isArray(points)) {
      heatLayerRef.current.setLatLngs(points);
    }
  }, [points]);

  return null;
}

/**
 * Ensures the Leaflet map viewport fits and centers on the floor plan bounds
 */
function MapBoundsController({ bounds }) {
  const map = useMap();

  useEffect(() => {
    if (map && bounds) {
      map.fitBounds(bounds, { padding: [10, 10] });
    }
  }, [map, bounds]);

  return null;
}

/**
 * Formats a Firestore Timestamp or ISO date string for display
 */
function formatReportTimestamp(report) {
  if (!report) return 'Recent';
  if (report.timestampIso) {
    const parsed = new Date(report.timestampIso);
    if (!isNaN(parsed.getTime())) {
      return parsed.toLocaleString();
    }
  }
  if (report.timestamp && typeof report.timestamp.seconds === 'number') {
    return new Date(report.timestamp.seconds * 1000).toLocaleString();
  }
  return 'Recent';
}

/**
 * Reusable Copy BSSID button with visual feedback for Admin AP registration (PB07 -> PB09)
 */
function CopyBssidButton({ bssid }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e) => {
    e.stopPropagation();
    if (!bssid) return;
    try {
      await navigator.clipboard.writeText(bssid);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = bssid;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Copy strongest BSSID for Access Point registration"
      style={{
        padding: '3px 8px',
        fontSize: '11px',
        fontWeight: '600',
        backgroundColor: copied ? '#16a34a' : '#e2e8f0',
        color: copied ? '#ffffff' : '#1e293b',
        border: 'none',
        borderRadius: '4px',
        cursor: 'pointer',
      }}
    >
      {copied ? '✓ Copied BSSID' : 'Copy BSSID'}
    </button>
  );
}

/**
 * Modular HeatMapDashboard Component (PB07, PB05 & PB15)
 *
 * Requirements Met:
 * - Uses react-leaflet with L.CRS.Simple for indoor Cartesian plane projection.
 * - Loads a static custom floor plan image via ImageOverlay as base layer instead of web tile layers.
 * - Integrates Leaflet.heat layer dynamically bound to real-time telemetry coordinates.
 * - Supports Dual-Metric Toggle: Signal Strength (RSSI dBm) vs. Internet Speed (Download Mbps).
 * - Renders clickable room overlays shaded by live room signal or speed condition.
 * - Displays an interactive Popup & Room Inspector Card with Room Name, Floor, Signal & Speed badges,
 *   Average RSSI (dBm), Average Download Speed (Mbps), Ping Latency (ms), Strongest detected BSSID & SSID
 *   (with Copy BSSID button), and recent manual community reports submitted for that room.
 */
export function HeatMapDashboard({
  floorPlanUrl = '/sample-floor-plan.svg',
  floorPlanBounds = [
    [0, 0],
    [800, 1000],
  ],
  floorPlanId = 'campus-building-fl5',
  points: externalPoints = null,
  speedPoints: externalSpeedPoints = null,
  telemetryRecords: externalTelemetryRecords = null,
  manualReports: externalManualReports = null,
  rooms = FIFTH_FLOOR_ROOMS,
  heatOptions = {},
  height = '620px',
  width = '100%',
}) {
  const [metricMode, setMetricMode] = useState('rssi'); // 'rssi' | 'speed'
  const [showRoomOverlays, setShowRoomOverlays] = useState(true);
  const [selectedRoomId, setSelectedRoomId] = useState(rooms[0]?.id || null);

  // Real-time Firestore telemetry hook (returns both RSSI points and Speed Mbps points)
  const {
    points: firestorePoints,
    speedPoints: firestoreSpeedPoints,
    telemetryRecords: firestoreTelemetryRecords,
    loading: telemetryLoading,
    error: telemetryError,
    count: firestorePointCount,
  } = useTelemetryData({
    floorPlanId,
    collectionName: 'telemetry',
  });

  // Real-time Firestore manual community reports hook (PB05)
  const {
    manualReports: firestoreManualReports,
    loading: reportsLoading,
  } = useManualReports({
    floorPlanId,
    collectionName: 'manual_reports',
  });

  const activeRssiPoints = externalPoints !== null ? externalPoints : firestorePoints;
  const activeSpeedPoints =
    externalSpeedPoints !== null ? externalSpeedPoints : firestoreSpeedPoints;

  const activeHeatPoints = metricMode === 'speed' ? activeSpeedPoints : activeRssiPoints;
  const activeCount = externalPoints !== null ? externalPoints.length : firestorePointCount;
  const activeTelemetryRecords =
    externalTelemetryRecords !== null ? externalTelemetryRecords : firestoreTelemetryRecords;
  const activeManualReports =
    externalManualReports !== null ? externalManualReports : firestoreManualReports;

  const floorHeight = floorPlanBounds?.[1]?.[0] || FLOOR_PLAN_HEIGHT;

  // Compute live network analytics (RSSI dBm + Speed Mbps + Ping ms) per room
  const roomAnalyticsList = useMemo(() => {
    return rooms.map((room) =>
      computeRoomAnalytics(room, activeTelemetryRecords, activeManualReports)
    );
  }, [rooms, activeTelemetryRecords, activeManualReports]);

  const selectedRoomAnalytics = useMemo(() => {
    return (
      roomAnalyticsList.find((item) => item.room.id === selectedRoomId) ||
      roomAnalyticsList[0] ||
      null
    );
  }, [roomAnalyticsList, selectedRoomId]);

  const legendItems =
    metricMode === 'speed'
      ? [
          SPEED_CONDITIONS.fast,
          SPEED_CONDITIONS.moderate,
          SPEED_CONDITIONS.slow,
          SPEED_CONDITIONS.dead_zone,
        ]
      : [
          SIGNAL_CONDITIONS.strong,
          SIGNAL_CONDITIONS.moderate,
          SIGNAL_CONDITIONS.weak,
          SIGNAL_CONDITIONS.dead_zone,
        ];

  return (
    <div style={{ width, display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Telemetry Status, Metric Mode Toggle & Threshold Legend Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '10px 14px',
          background: '#f1f5f9',
          border: '1px solid #e2e8f0',
          borderRadius: '6px',
          fontSize: '13px',
          color: '#334155',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span>
            <strong>Floor Plan:</strong> {floorPlanId || 'campus-building-fl5'}
          </span>
          <span>|</span>
          <span>
            <strong>Telemetry Scans:</strong>{' '}
            {telemetryLoading && externalPoints === null ? 'Loading...' : `${activeCount} Samples`}
          </span>
          <span>|</span>
          <span>
            <strong>Manual Reports:</strong>{' '}
            {reportsLoading && externalManualReports === null
              ? 'Loading...'
              : `${activeManualReports.length} Reports`}
          </span>

          {/* Dual-Metric Toggle (PB04 RSSI dBm vs. PB15 Speed Mbps) */}
          <div
            style={{
              display: 'inline-flex',
              borderRadius: '4px',
              border: '1px solid #cbd5e1',
              overflow: 'hidden',
              marginLeft: '4px',
            }}
          >
            <button
              type="button"
              onClick={() => setMetricMode('rssi')}
              style={{
                padding: '4px 10px',
                fontSize: '12px',
                fontWeight: '600',
                backgroundColor: metricMode === 'rssi' ? '#0f172a' : '#ffffff',
                color: metricMode === 'rssi' ? '#ffffff' : '#334155',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Signal Strength (dBm)
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('speed')}
              style={{
                padding: '4px 10px',
                fontSize: '12px',
                fontWeight: '600',
                backgroundColor: metricMode === 'speed' ? '#0284c7' : '#ffffff',
                color: metricMode === 'speed' ? '#ffffff' : '#334155',
                border: 'none',
                borderLeft: '1px solid #cbd5e1',
                cursor: 'pointer',
              }}
            >
              Internet Speed (Mbps)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowRoomOverlays((prev) => !prev)}
            style={{
              padding: '4px 10px',
              fontSize: '12px',
              fontWeight: '600',
              backgroundColor: showRoomOverlays ? '#1e293b' : '#ffffff',
              color: showRoomOverlays ? '#ffffff' : '#334155',
              border: '1px solid #cbd5e1',
              borderRadius: '4px',
              cursor: 'pointer',
            }}
          >
            {showRoomOverlays ? '✓ Room Overlays On' : 'Show Room Overlays'}
          </button>
        </div>

        {/* Dynamic Threshold Legend (RSSI dBm vs. Speed Mbps) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <strong>{metricMode === 'speed' ? 'Speed Thresholds:' : 'Signal Thresholds:'}</strong>
          {legendItems.map((cond) => (
            <span
              key={cond.key}
              style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px' }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  background: cond.color,
                  borderRadius: '50%',
                  display: 'inline-block',
                }}
              />
              <span>
                {cond.label} ({cond.rangeText})
              </span>
            </span>
          ))}
        </div>
      </div>

      {telemetryError && externalPoints === null && (
        <div
          style={{
            padding: '8px 12px',
            background: '#fee2e2',
            color: '#b91c1c',
            borderRadius: '4px',
            fontSize: '13px',
          }}
        >
          Telemetry Ingestion Warning: {telemetryError.message}. (Ensure Firestore rules allow reading
          &apos;telemetry&apos;).
        </div>
      )}

      {/* Main Layout: Map Container + Selected Room Inspector Card */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 370px',
          gap: '14px',
          alignItems: 'start',
        }}
      >
        {/* Leaflet Map Container configured with L.CRS.Simple for indoor floor plans */}
        <div
          style={{
            height,
            width: '100%',
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            overflow: 'hidden',
          }}
        >
          <MapContainer
            crs={L.CRS.Simple}
            bounds={floorPlanBounds}
            maxBounds={floorPlanBounds}
            maxBoundsViscosity={1.0}
            minZoom={-2}
            maxZoom={2}
            zoomSnap={0.25}
            zoomDelta={0.5}
            style={{ height: '100%', width: '100%', backgroundColor: '#f8fafc' }}
            attributionControl={false}
          >
            {/* STATIC FLOOR PLAN BASE LAYER (No standard web tiles) */}
            <ImageOverlay url={floorPlanUrl} bounds={floorPlanBounds} />

            {/* LEAFLET.HEAT OVERLAY LAYER (RSSI dBm or Speed Mbps) */}
            <HeatLayer points={activeHeatPoints} options={heatOptions} />

            {/* INTERACTIVE ROOM OVERLAYS (PB07, PB05 & PB15) */}
            {showRoomOverlays &&
              roomAnalyticsList.map((analytics) => {
                const {
                  room,
                  condition,
                  speedCondition,
                  avgRssi,
                  avgDownloadMbps,
                  avgLatencyMs,
                  sampleCount,
                  strongestAp,
                  manualReports: roomReports,
                  isCongested,
                } = analytics;

                const activeCond = metricMode === 'speed' ? speedCondition : condition;
                const bounds = roomToLeafletBounds(room, floorHeight);
                const isSelected = selectedRoomId === room.id;

                return (
                  <Rectangle
                    key={room.id}
                    bounds={bounds}
                    pathOptions={{
                      color: isSelected ? '#0f172a' : activeCond.borderColor,
                      weight: isSelected ? 3 : 1.5,
                      fillColor: activeCond.color,
                      fillOpacity: activeCond.key === 'no_data' ? 0.08 : 0.22,
                      dashArray: activeCond.key === 'dead_zone' ? '6, 4' : undefined,
                    }}
                    eventHandlers={{
                      click: () => setSelectedRoomId(room.id),
                    }}
                  >
                    <Tooltip direction="center" permanent={false} sticky>
                      <div style={{ fontSize: '12px' }}>
                        <strong>{room.name}</strong> ({activeCond.label})
                        <br />
                        Signal: {avgRssi !== null ? `${avgRssi} dBm` : 'N/A'} | Speed:{' '}
                        {avgDownloadMbps !== null ? `${avgDownloadMbps} Mbps` : 'N/A'}
                        {avgLatencyMs !== null ? ` (${avgLatencyMs} ms)` : ''}
                        {strongestAp ? (
                          <>
                            <br />
                            Strongest AP: {strongestAp.bssid} ({strongestAp.rssi} dBm)
                          </>
                        ) : null}
                      </div>
                    </Tooltip>

                    <Popup minWidth={285} maxWidth={340}>
                      <div style={{ fontSize: '12px', color: '#1e293b', lineHeight: 1.45 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px',
                            marginBottom: '6px',
                          }}
                        >
                          <div>
                            <strong style={{ fontSize: '14px' }}>{room.name}</strong>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>
                              {room.floor} • {room.subtitle}
                            </div>
                          </div>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '12px',
                              fontWeight: '700',
                              fontSize: '11px',
                              backgroundColor: activeCond.bgColor,
                              color: activeCond.textColor,
                              border: `1px solid ${activeCond.borderColor}`,
                            }}
                          >
                            {activeCond.label.toUpperCase()}
                          </span>
                        </div>

                        {isCongested && (
                          <div
                            style={{
                              padding: '5px 8px',
                              backgroundColor: '#fff7ed',
                              border: '1px solid #fdba74',
                              color: '#9a3412',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: '600',
                              marginBottom: '6px',
                            }}
                          >
                            ⚠️ Strong RF Signal ({avgRssi} dBm) but Slow Speed ({avgDownloadMbps}{' '}
                            Mbps) — Router Congestion / Bandwidth Bottleneck
                          </div>
                        )}

                        <div
                          style={{
                            padding: '6px 8px',
                            backgroundColor: '#f8fafc',
                            borderRadius: '4px',
                            border: '1px solid #e2e8f0',
                            marginBottom: '8px',
                          }}
                        >
                          <div>
                            <strong>Average Signal (RSSI):</strong>{' '}
                            {avgRssi !== null ? `${avgRssi} dBm (${condition.label})` : 'No readings'}
                          </div>
                          <div>
                            <strong>Download Speed:</strong>{' '}
                            {avgDownloadMbps !== null
                              ? `${avgDownloadMbps} Mbps (${speedCondition.label})`
                              : 'Untested'}
                          </div>
                          <div>
                            <strong>Ping Latency:</strong>{' '}
                            {avgLatencyMs !== null ? `${avgLatencyMs} ms` : 'N/A'} |{' '}
                            <strong>Scans:</strong> {sampleCount}
                          </div>
                        </div>

                        <div
                          style={{
                            padding: '6px 8px',
                            backgroundColor: '#f0f9ff',
                            borderRadius: '4px',
                            border: '1px solid #bae6fd',
                            marginBottom: '8px',
                          }}
                        >
                          <div style={{ fontWeight: '700', color: '#0369a1', marginBottom: '2px' }}>
                            Strongest Detected Access Point
                          </div>
                          {strongestAp ? (
                            <div>
                              <div>
                                <strong>SSID:</strong> {strongestAp.ssid} ({strongestAp.rssi} dBm)
                              </div>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '6px',
                                  marginTop: '4px',
                                }}
                              >
                                <code style={{ fontSize: '11px' }}>{strongestAp.bssid}</code>
                                <CopyBssidButton bssid={strongestAp.bssid} />
                              </div>
                            </div>
                          ) : (
                            <div style={{ color: '#64748b' }}>No BSSID captured in this room yet.</div>
                          )}
                        </div>

                        <div>
                          <strong>Manual Community Reports ({roomReports.length}):</strong>
                          {roomReports.length === 0 ? (
                            <div style={{ color: '#64748b', marginTop: '2px' }}>
                              No manual reports submitted for this room.
                            </div>
                          ) : (
                            <ul
                              style={{
                                margin: '4px 0 0 0',
                                paddingLeft: '16px',
                                maxHeight: '90px',
                                overflowY: 'auto',
                              }}
                            >
                              {roomReports.slice(0, 3).map((rep) => {
                                const repCond = classifyManualQuality(
                                  rep.signalQuality || rep.signal_quality
                                );
                                return (
                                  <li key={rep.id || rep.recordId} style={{ marginBottom: '4px' }}>
                                    <strong style={{ color: repCond.textColor }}>
                                      {repCond.label}:
                                    </strong>{' '}
                                    {rep.notes || 'No additional comment'}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      </div>
                    </Popup>
                  </Rectangle>
                );
              })}

            {/* Auto-fit map viewport to floor plan dimensions */}
            <MapBoundsController bounds={floorPlanBounds} />
          </MapContainer>
        </div>

        {/* Interactive Room Inspector Panel (Side Card) */}
        <aside
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: '#64748b',
              }}
            >
              IT Admin Room Telemetry &amp; Speed Inspector
            </span>
            {selectedRoomAnalytics ? (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '8px',
                  marginTop: '4px',
                }}
              >
                <div>
                  <h3 style={{ margin: 0, fontSize: '18px', color: '#0f172a' }}>
                    {selectedRoomAnalytics.room.name}
                  </h3>
                  <div style={{ fontSize: '12px', color: '#64748b' }}>
                    {selectedRoomAnalytics.room.floor} • {selectedRoomAnalytics.room.subtitle}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: '12px',
                      fontSize: '11px',
                      fontWeight: '700',
                      backgroundColor: selectedRoomAnalytics.condition.bgColor,
                      color: selectedRoomAnalytics.condition.textColor,
                      border: `1px solid ${selectedRoomAnalytics.condition.borderColor}`,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    RF: {selectedRoomAnalytics.condition.label.toUpperCase()}
                  </span>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: '12px',
                      fontSize: '11px',
                      fontWeight: '700',
                      backgroundColor: selectedRoomAnalytics.speedCondition.bgColor,
                      color: selectedRoomAnalytics.speedCondition.textColor,
                      border: `1px solid ${selectedRoomAnalytics.speedCondition.borderColor}`,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    SPEED: {selectedRoomAnalytics.speedCondition.label.toUpperCase()}
                  </span>
                </div>
              </div>
            ) : (
              <p style={{ margin: '6px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                Click any room on the floor plan to inspect its Wi-Fi health and speed.
              </p>
            )}
          </div>

          {selectedRoomAnalytics && (
            <>
              {/* Congestion Diagnostic Alert */}
              {selectedRoomAnalytics.isCongested && (
                <div
                  style={{
                    padding: '8px 10px',
                    backgroundColor: '#fff7ed',
                    border: '1px solid #fdba74',
                    borderLeft: '4px solid #f97316',
                    borderRadius: '4px',
                    fontSize: '12px',
                    color: '#9a3412',
                  }}
                >
                  <strong>⚠️ Congestion / Throttling Detected:</strong> Radio signal is good (
                  {selectedRoomAnalytics.avgRssi} dBm), but download throughput is only{' '}
                  <strong>{selectedRoomAnalytics.avgDownloadMbps} Mbps</strong>. Check AP client load
                  or switch bandwidth.
                </div>
              )}

              {/* RSSI, Speed & Latency Metrics Grid (PB04 + PB15) */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '8px',
                }}
              >
                <div
                  style={{
                    padding: '10px',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#64748b' }}>Avg Signal (RSSI)</div>
                  <div style={{ fontSize: '17px', fontWeight: '700', color: '#0f172a' }}>
                    {selectedRoomAnalytics.avgRssi !== null
                      ? `${selectedRoomAnalytics.avgRssi} dBm`
                      : 'N/A'}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                    {selectedRoomAnalytics.sampleCount} RF Scans
                  </div>
                </div>

                <div
                  style={{
                    padding: '10px',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#64748b' }}>Avg Download Speed</div>
                  <div style={{ fontSize: '17px', fontWeight: '700', color: '#0284c7' }}>
                    {selectedRoomAnalytics.avgDownloadMbps !== null
                      ? `${selectedRoomAnalytics.avgDownloadMbps} Mbps`
                      : 'N/A'}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                    Ping:{' '}
                    {selectedRoomAnalytics.avgLatencyMs !== null
                      ? `${selectedRoomAnalytics.avgLatencyMs} ms`
                      : 'N/A'}
                    {selectedRoomAnalytics.avgLinkSpeedMbps !== null
                      ? ` • Link: ${selectedRoomAnalytics.avgLinkSpeedMbps} Mbps`
                      : ''}
                  </div>
                </div>
              </div>

              {/* Strongest Access Point Card (For PB09 BSSID Discovery) */}
              <div
                style={{
                  padding: '12px',
                  backgroundColor: '#f0f9ff',
                  border: '1px solid #bae6fd',
                  borderRadius: '6px',
                }}
              >
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: '700',
                    color: '#0369a1',
                    marginBottom: '6px',
                  }}
                >
                  Strongest Detected Access Point (BSSID)
                </div>
                {selectedRoomAnalytics.strongestAp ? (
                  <div style={{ fontSize: '13px', color: '#0f172a', display: 'grid', gap: '4px' }}>
                    <div>
                      <strong>SSID:</strong> {selectedRoomAnalytics.strongestAp.ssid}
                    </div>
                    <div>
                      <strong>Peak Signal:</strong> {selectedRoomAnalytics.strongestAp.rssi} dBm
                      {selectedRoomAnalytics.strongestAp.frequency
                        ? ` (${selectedRoomAnalytics.strongestAp.frequency} MHz)`
                        : ''}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        marginTop: '4px',
                        paddingTop: '6px',
                        borderTop: '1px solid #e0f2fe',
                      }}
                    >
                      <code style={{ fontSize: '12px', fontWeight: '600' }}>
                        {selectedRoomAnalytics.strongestAp.bssid}
                      </code>
                      <CopyBssidButton bssid={selectedRoomAnalytics.strongestAp.bssid} />
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '12px', color: '#64748b' }}>
                    No access point BSSID readings recorded in this room yet.
                  </div>
                )}
              </div>

              {/* Recent Manual Community Reports (PB05) */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '6px',
                  }}
                >
                  <strong style={{ fontSize: '13px', color: '#0f172a' }}>
                    Manual Community Reports
                  </strong>
                  <span
                    style={{
                      fontSize: '11px',
                      padding: '2px 7px',
                      backgroundColor: '#f1f5f9',
                      borderRadius: '10px',
                      color: '#475569',
                      fontWeight: '600',
                    }}
                  >
                    {selectedRoomAnalytics.manualReports.length}
                  </span>
                </div>

                {selectedRoomAnalytics.manualReports.length === 0 ? (
                  <div
                    style={{
                      padding: '10px',
                      backgroundColor: '#f8fafc',
                      border: '1px dashed #cbd5e1',
                      borderRadius: '6px',
                      fontSize: '12px',
                      color: '#64748b',
                    }}
                  >
                    No manual community reports submitted for {selectedRoomAnalytics.room.name}.
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      maxHeight: '190px',
                      overflowY: 'auto',
                    }}
                  >
                    {selectedRoomAnalytics.manualReports.map((report, idx) => {
                      const repCond = classifyManualQuality(
                        report.signalQuality || report.signal_quality
                      );
                      return (
                        <div
                          key={report.id || report.recordId || idx}
                          style={{
                            padding: '8px 10px',
                            backgroundColor: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            borderLeft: `4px solid ${repCond.color}`,
                            borderRadius: '4px',
                            fontSize: '12px',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginBottom: '3px',
                            }}
                          >
                            <strong style={{ color: repCond.textColor }}>{repCond.label}</strong>
                            <span style={{ fontSize: '11px', color: '#64748b' }}>
                              {formatReportTimestamp(report)}
                            </span>
                          </div>
                          <div style={{ color: '#334155' }}>
                            {report.notes || 'Reported via WHMS Mobile app.'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Quick Room Selector Strip */}
          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', marginBottom: '6px' }}>
              5TH FLOOR ROOMS (CLICK TO INSPECT)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {roomAnalyticsList.map(({ room, condition, speedCondition }) => {
                const activeCond = metricMode === 'speed' ? speedCondition : condition;
                const active = selectedRoomId === room.id;
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setSelectedRoomId(room.id)}
                    style={{
                      padding: '4px 8px',
                      fontSize: '11px',
                      fontWeight: active ? '700' : '500',
                      borderRadius: '4px',
                      border: active ? '2px solid #0f172a' : `1px solid ${activeCond.borderColor}`,
                      backgroundColor: activeCond.bgColor,
                      color: activeCond.textColor,
                      cursor: 'pointer',
                    }}
                  >
                    {room.name}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default HeatMapDashboard;
