import { useEffect, useMemo, useRef, useState } from 'react';
import {MapContainer, ImageOverlay, Rectangle, Popup, Tooltip, useMap} from 'react-leaflet';
import L from '../utils/leafletHeat.js';
import 'leaflet/dist/leaflet.css';
import useTelemetryData from '../hooks/useTelemetryData';
import useManualReports from '../hooks/useManualReports';
import {FIFTH_FLOOR_ROOMS, FLOOR_PLAN_HEIGHT, SIGNAL_CONDITIONS, classifyManualQuality, computeRoomAnalytics, roomToLeafletBounds} from '../data/campusRooms';

// Temporary Firebase Token Retrieval for Debugging
/* import { auth } from "../firebaseConfig";

const getToken = async () => {
  try {
    const user = auth.currentUser;

    if (!user) {
      console.log("No user is currently logged in.");
      return;
    }

    const token = await user.getIdToken();

    console.log("Firebase ID Token:", token);
  } catch (error) {
    console.error("Error retrieving Firebase token:", error);
  }
}; */

/**
 * Standard Wi-Fi gradient matching WHMS SRS Section 3.1.4:
 * Red for weak/dead zones, Yellow/Orange for moderate, Green for strong
 */
const DEFAULT_HEAT_GRADIENT = {
  0.2: '#ef4444', // Red: Dead Zone / Very Weak (< -85 dBm)
  0.4: '#f97316', // Orange: Weak (-85 to -71 dBm)
  0.6: '#eab308', // Yellow: Moderate (-70 to -56 dBm)
  0.8: '#84cc16', // Light Green: Good
  1.0: '#22c55e', // Strong Green: Excellent (>= -55 dBm)
};

/**
 * Child component that imperatively manages the Leaflet.heat layer
 * inside the react-leaflet MapContainer lifecycle.
 */



function HeatLayer({ points = [], options = {} }) {
  const map = useMap();
  const heatLayerRef = useRef(null);
  const pointsRef = useRef(points);

  // Always keep the latest telemetry points available.
  pointsRef.current = points;

  const radius = options.radius ?? 45;
  const blur = options.blur ?? 25;
  const maxZoom = options.maxZoom ?? 2;
  const max = options.max ?? 1;
  const minOpacity = options.minOpacity ?? 0.3;
  const gradient = options.gradient ?? DEFAULT_HEAT_GRADIENT;

  useEffect(() => {
    let cancelled = false;
    let frameId = null;
    let observer = null;
    let heatLayer = null;
    let attempts = 0;

    const MAX_ATTEMPTS = 120;

    const initializeHeatLayer = () => {
      if (cancelled || heatLayer) return;

      const container = map.getContainer();
      const rect = container.getBoundingClientRect();

      // Wait until the map has real, non-zero dimensions.
      if (
        !container.isConnected ||
        container.clientWidth <= 1 ||
        container.clientHeight <= 1 ||
        rect.width <= 1 ||
        rect.height <= 1
      ) {
        retry();
        return;
      }

      // Let Leaflet refresh its cached map dimensions.
      map.invalidateSize({ animate: false, pan: false });

      const size = map.getSize();

      if (size.x <= 1 || size.y <= 1) {
        retry();
        return;
      }

      const heatFactory = L.heatLayer;

      if (typeof heatFactory !== 'function') {
        console.error(
          'Leaflet.heat is not initialized on the imported Leaflet instance.'
        );
        return;
      }

      try {
        // Create the heat layer only after the map has valid dimensions.
        heatLayer = heatFactory([], {
          radius,
          blur,
          maxZoom,
          max,
          minOpacity,
          gradient,
        });

        heatLayer.addTo(map);
        heatLayerRef.current = heatLayer;

        // Wait another browser frame before drawing telemetry.
        frameId = requestAnimationFrame(() => {
          if (cancelled || !heatLayer) return;

          const currentSize = map.getSize();

          if (currentSize.x <= 1 || currentSize.y <= 1) {
            map.removeLayer(heatLayer);
            heatLayer = null;
            heatLayerRef.current = null;
            retry();
            return;
          }

          heatLayer.setLatLngs(pointsRef.current || []);
        });
      } catch (error) {
        console.error('Could not initialize the Wi-Fi heatmap:', error);
      }
    };

    function retry() {
      if (cancelled || heatLayer || frameId !== null) return;

      attempts += 1;

      if (attempts > MAX_ATTEMPTS) {
        console.warn(
          'Heatmap initialization stopped because the map never obtained valid dimensions.'
        );
        return;
      }

      frameId = requestAnimationFrame(() => {
        frameId = null;
        initializeHeatLayer();
      });
    }

    map.whenReady(() => {
      retry();
    });

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (!cancelled && !heatLayer) {
          retry();
        } else if (!cancelled && heatLayer) {
          map.invalidateSize({ animate: false, pan: false });
        }
      });

      observer.observe(map.getContainer());
    }

    retry();

    return () => {
      cancelled = true;

      if (observer) {
        observer.disconnect();
      }

      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }

      if (heatLayer && map.hasLayer(heatLayer)) {
        map.removeLayer(heatLayer);
      }

      heatLayerRef.current = null;
    };
  }, [map, radius, blur, maxZoom, max, minOpacity, gradient]);

  // Update heatmap when new Firestore telemetry arrives.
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
      // Fallback for older browsers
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
 * Modular HeatMapDashboard Component (PB07 & PB05)
 *
 * Requirements Met:
 * - Uses react-leaflet with L.CRS.Simple for indoor Cartesian plane projection.
 * - Loads a static custom floor plan image via ImageOverlay as base layer instead of web tile layers.
 * - Integrates Leaflet.heat layer dynamically bound to real-time telemetry coordinates.
 * - Renders clickable room overlays shaded by live room signal condition.
 * - Displays an interactive Popup & Room Inspector Card with Room Name, Floor, Signal Condition badge,
 *   Average RSSI (dBm), sample count, Strongest detected BSSID & SSID (with Copy BSSID button),
 *   and recent manual community reports submitted for that room.
 */
export function HeatMapDashboard({
  floorPlanUrl = '/sample-floor-plan.svg',
  floorPlanBounds = [
    [0, 0],
    [800, 1000],
  ],
  floorPlanId = 'campus-building-fl5',
  points: externalPoints = null,
  telemetryRecords: externalTelemetryRecords = null,
  manualReports: externalManualReports = null,
  rooms = FIFTH_FLOOR_ROOMS,
  heatOptions = {},
  height = '620px',
  width = '100%',
}) {
  const [showRoomOverlays, setShowRoomOverlays] = useState(true);
  const [selectedRoomId, setSelectedRoomId] = useState(rooms[0]?.id || null);

  // Real-time Firestore telemetry hook
  const {
    points: firestorePoints,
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

  const activePoints = externalPoints !== null ? externalPoints : firestorePoints;
  const activeCount = externalPoints !== null ? externalPoints.length : firestorePointCount;
  const activeTelemetryRecords =
    externalTelemetryRecords !== null ? externalTelemetryRecords : firestoreTelemetryRecords;
  const activeManualReports =
    externalManualReports !== null ? externalManualReports : firestoreManualReports;

  const floorHeight = floorPlanBounds?.[1]?.[0] || FLOOR_PLAN_HEIGHT;

  // Compute live network analytics per room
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

  return (
    <div style={{ width, display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* TEMPORARY FIREBASE TOKEN BUTTON */}
      {/* <button
        type="button"
        onClick={getToken}
        style={{
          padding: '10px 16px',
          backgroundColor: '#2563eb',
          color: '#ffffff',
          border: 'none',
          borderRadius: '6px',
          cursor: 'pointer',
          fontWeight: '600',
          alignSelf: 'flex-start',
        }}
      >
        Get Firebase Token
      </button> */}
      {/* Telemetry Status & Controls Bar */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span>
            <strong>Floor Plan:</strong> {floorPlanId || 'campus-building-fl5'}
          </span>
          <span>|</span>
          <span>
            <strong>Telemetry Samples:</strong>{' '}
            {telemetryLoading && externalPoints === null ? 'Loading...' : `${activeCount} Points`}
          </span>
          <span>|</span>
          <span>
            <strong>Manual Reports:</strong>{' '}
            {reportsLoading && externalManualReports === null
              ? 'Loading...'
              : `${activeManualReports.length} Reports`}
          </span>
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
            {showRoomOverlays ? '✓ Interactive Room Overlays On' : 'Show Room Overlays'}
          </button>
        </div>

        {/* Shared Signal Strength Threshold Legend (SRS §3.1.4 & §3.3.1) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <strong>Signal Thresholds:</strong>
          {[
            SIGNAL_CONDITIONS.strong,
            SIGNAL_CONDITIONS.moderate,
            SIGNAL_CONDITIONS.weak,
            SIGNAL_CONDITIONS.dead_zone,
          ].map((cond) => (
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
          gridTemplateColumns: 'minmax(0, 1fr) 360px',
          gap: '14px',
          alignItems: 'start',
        }}
      >
        {/* Leaflet Map Container configured with L.CRS.Simple for indoor floor plans */}
        <div
          style={{
            height,
            width: '100%',
            minWidth: 0,
            position: 'relative',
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
            {/* Floor Plan Image */}
            <ImageOverlay url={floorPlanUrl} bounds={floorPlanBounds} />

            {/* Heat Map Layer: only mount when telemetry points exist} */}
            {Array.isArray(activePoints) && activePoints.length > 0 && (
              <HeatLayer
                points={activePoints}
                options={heatOptions}
              />
            )}

            {/* INTERACTIVE ROOM OVERLAYS (PB07 & PB05) */}
            {showRoomOverlays &&
              roomAnalyticsList.map((analytics) => {
                const { room, condition, avgRssi, sampleCount, strongestAp, manualReports: roomReports } =
                  analytics;
                const bounds = roomToLeafletBounds(room, floorHeight);
                const isSelected = selectedRoomId === room.id;

                return (
                  <Rectangle
                    key={room.id}
                    bounds={bounds}
                    pathOptions={{
                      color: isSelected ? '#0f172a' : condition.borderColor,
                      weight: isSelected ? 3 : 1.5,
                      fillColor: condition.color,
                      fillOpacity: condition.key === 'no_data' ? 0.08 : 0.22,
                      dashArray: condition.key === 'dead_zone' ? '6, 4' : undefined,
                    }}
                    eventHandlers={{
                      click: () => setSelectedRoomId(room.id),
                    }}
                  >
                    <Tooltip direction="center" permanent={false} sticky>
                      <div style={{ fontSize: '12px' }}>
                        <strong>{room.name}</strong> ({ condition.label })
                        <br />
                        {avgRssi !== null
                          ? `Avg RSSI: ${avgRssi} dBm (${sampleCount} scans)`
                          : 'No telemetry scans yet'}
                        {strongestAp ? (
                          <>
                            <br />
                            Strongest AP: {strongestAp.bssid} ({strongestAp.rssi} dBm)
                          </>
                        ) : null}
                      </div>
                    </Tooltip>

                    <Popup minWidth={270} maxWidth={330}>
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
                              backgroundColor: condition.bgColor,
                              color: condition.textColor,
                              border: `1px solid ${condition.borderColor}`,
                            }}
                          >
                            {condition.label.toUpperCase()}
                          </span>
                        </div>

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
                            <strong>Average RSSI:</strong>{' '}
                            {avgRssi !== null ? `${avgRssi} dBm` : 'No readings'}
                          </div>
                          <div>
                            <strong>Telemetry Samples:</strong> {sampleCount}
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
              Room Telemetry &amp; Community Inspector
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
                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: '12px',
                    fontSize: '12px',
                    fontWeight: '700',
                    backgroundColor: selectedRoomAnalytics.condition.bgColor,
                    color: selectedRoomAnalytics.condition.textColor,
                    border: `1px solid ${selectedRoomAnalytics.condition.borderColor}`,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {selectedRoomAnalytics.condition.label.toUpperCase()}
                </span>
              </div>
            ) : (
              <p style={{ margin: '6px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                Click any room on the floor plan to inspect its Wi-Fi health.
              </p>
            )}
          </div>

          {selectedRoomAnalytics && (
            <>
              {/* RSSI & Sample Metrics */}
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
                  <div style={{ fontSize: '11px', color: '#64748b' }}>Average Signal (RSSI)</div>
                  <div style={{ fontSize: '18px', fontWeight: '700', color: '#0f172a' }}>
                    {selectedRoomAnalytics.avgRssi !== null
                      ? `${selectedRoomAnalytics.avgRssi} dBm`
                      : 'N/A'}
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
                  <div style={{ fontSize: '11px', color: '#64748b' }}>Telemetry Scans</div>
                  <div style={{ fontSize: '18px', fontWeight: '700', color: '#0f172a' }}>
                    {selectedRoomAnalytics.sampleCount} Samples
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
                      maxHeight: '210px',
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
              {roomAnalyticsList.map(({ room, condition }) => {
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
                      border: active ? '2px solid #0f172a' : `1px solid ${condition.borderColor}`,
                      backgroundColor: condition.bgColor,
                      color: condition.textColor,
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