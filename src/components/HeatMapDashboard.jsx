import { Fragment, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapContainer,
  ImageOverlay,
  Marker,
  Rectangle,
  Popup,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import L from '../utils/leafletHeat.js';
import 'leaflet/dist/leaflet.css';
import { db } from '../firebaseConfig';
import { AuthContext } from '../context/AuthContext';
import useTelemetryData, {
  buildHeatPointsFromRecords,
} from '../hooks/useTelemetryData';
import useManualReports from '../hooks/useManualReports';
import useAccessPoints from '../hooks/useAccessPoints';
import HeatMapFilters from './HeatMapFilters';
import DeadZonePanel from './DeadZonePanel';
import { detectDeadZones } from '../utils/detectDeadZones';
import {
  FIFTH_FLOOR_ROOMS,
  FLOOR_PLAN_HEIGHT,
  FLOOR_PLAN_WIDTH,
  SIGNAL_CONDITIONS,
  SPEED_CONDITIONS,
  classifyManualQuality,
  computeRoomAnalytics,
  manualQualityToIntensity,
  recordMatchesRoom,
  roomToLeafletBounds,
  svgYToLeafletLat,
} from '../data/campusRooms';

// Helper to parse timestamps from either telemetry or manual_reports
function getRecordTimestampMs(record) {
  if (!record) return null;
  if (record.timestampIso) {
    const parsed = Date.parse(record.timestampIso);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (record.timestamp && typeof record.timestamp.seconds === 'number') {
    return record.timestamp.seconds * 1000;
  }
  if (typeof record.timestamp === 'number') {
    return record.timestamp;
  }
  return null;
}

const DEFAULT_FILTERS = {
  ssid: 'ALL',
  bssid: 'ALL',
  timeWindow: 'ALL', // 'ALL' | 'TODAY' | '7D'
  metricMode: 'rssi', // 'rssi' | 'speed'
  blendManualReports: false,
};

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

  const radius = options.radius ?? 45;
  const blur = options.blur ?? 25;
  const maxZoom = options.maxZoom ?? 2;
  const max = options.max ?? 1;
  const minOpacity = options.minOpacity ?? 0.3;
  const gradient = options.gradient ?? DEFAULT_HEAT_GRADIENT;

  useEffect(() => {
    pointsRef.current = points;
    if (heatLayerRef.current && Array.isArray(points)) {
      heatLayerRef.current.setLatLngs(points);
    }
  }, [points]);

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
 * Reusable Copy BSSID button with visual feedback for Admin AP registration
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
        backgroundColor: copied ? '#16a34a' : 'var(--bg-subtle)',
        color: copied ? '#ffffff' : 'var(--text-primary)',
        border: copied ? 'none' : '1px solid var(--border-strong)',
        borderRadius: '4px',
        cursor: 'pointer',
      }}
    >
      {copied ? '✓ Copied BSSID' : 'Copy BSSID'}
    </button>
  );
}

/** Warning badge shown at the centre of flagged rooms */
const deadZoneBadgeIcon = L.divIcon({
  className: 'whms-dead-zone-badge',
  html: '<span style="display:flex;align-items:center;justify-content:center;width:22px;height:22px;border:2px solid #fff;border-radius:50%;background:#dc2626;color:#fff;font-size:13px;font-weight:700;box-shadow:0 1px 5px rgba(15,23,42,.55)">!</span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

/** First corner crosshair marker displayed while drawing a room zone rectangle */
const drawCornerIcon = L.divIcon({
  className: 'whms-draw-corner-marker',
  html: '<span style="display:block;width:14px;height:14px;border:2px solid #1d4ed8;border-radius:3px;background:#60a5fa;box-shadow:0 1px 4px rgba(15,23,42,.4)"></span>',
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

function clampCoord(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function loadSavedFloorZones(floorPlanId) {
  if (!floorPlanId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`whms_floor_zones_${floorPlanId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    if (floorPlanId === 'campus-building-fl7') {
      return parsed.filter((z) => !/bleachers/i.test(String(z?.name || '')));
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Handles map clicks when drawing room zones or placing access point pins */
function MapEditorInteraction({ activeTool, onMapClick, floorWidth, floorHeight }) {
  useMapEvents({
    click(event) {
      if (!activeTool) return;
      const svgX = clampCoord(event.latlng.lng, 0, floorWidth);
      const svgY = clampCoord(floorHeight - event.latlng.lat, 0, floorHeight);
      onMapClick(svgX, svgY);
    },
  });
  return null;
}

/** Keyed Side Panel Zone Editor form so inputs track selected room edits cleanly */
function ZoneEditorCard({
  room,
  floorHeight,
  floorWidth,
  isRedrawingThis,
  onSaveRoom,
  onStartRedraw,
  onDeleteRoom,
}) {
  const [name, setName] = useState(room.name || '');
  const [subtitle, setSubtitle] = useState(room.subtitle || '');
  const [left, setLeft] = useState(String(room.left ?? 180));
  const [top, setTop] = useState(String(room.top ?? 140));
  const [width, setWidth] = useState(String(room.width ?? 200));
  const [height, setHeight] = useState(String(room.height ?? 140));

  const handleSubmit = (event) => {
    event.preventDefault();
    const safeLeft = clampCoord(left, 0, Math.max(0, floorWidth - 20));
    const safeTop = clampCoord(top, 0, Math.max(0, floorHeight - 20));
    const safeWidth = clampCoord(width, 20, floorWidth - safeLeft);
    const safeHeight = clampCoord(height, 20, floorHeight - safeTop);

    onSaveRoom({
      ...room,
      name: name.trim() || room.name || 'Unnamed Zone',
      subtitle: subtitle.trim(),
      left: safeLeft,
      top: safeTop,
      width: safeWidth,
      height: safeHeight,
      centerX: Math.round(safeLeft + safeWidth / 2),
      centerY: Math.round(safeTop + safeHeight / 2),
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        padding: '12px',
        backgroundColor: '#eff6ff',
        border: '1px solid #93c5fd',
        borderRadius: '6px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        fontSize: '12px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ color: '#1e40af', fontSize: '12px' }}>
          Edit Selected Room Zone
        </strong>
        <button
          type="button"
          onClick={onStartRedraw}
          style={{
            padding: '4px 8px',
            fontSize: '11px',
            fontWeight: 600,
            borderRadius: '4px',
            border: '1px solid #2563eb',
            backgroundColor: isRedrawingThis ? '#1d4ed8' : '#ffffff',
            color: isRedrawingThis ? '#ffffff' : '#1d4ed8',
            cursor: 'pointer',
          }}
        >
          {isRedrawingThis ? 'Click 2 Corners on Map...' : 'Redraw Box on Map'}
        </button>
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', color: '#334155' }}>
        <span style={{ fontWeight: 600 }}>Zone / Room Name</span>
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ padding: '5px 8px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '12px' }}
        />
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', color: '#334155' }}>
        <span style={{ fontWeight: 600 }}>Description / Wing Subtitle</span>
        <input
          type="text"
          value={subtitle}
          onChange={(e) => setSubtitle(e.target.value)}
          style={{ padding: '5px 8px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '12px' }}
        />
      </label>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '2px', color: '#475569' }}>
          <span>Left X (0–{floorWidth})</span>
          <input
            type="number"
            min={0}
            max={floorWidth - 20}
            value={left}
            onChange={(e) => setLeft(e.target.value)}
            style={{ padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '12px' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '2px', color: '#475569' }}>
          <span>Top Y (0–{floorHeight})</span>
          <input
            type="number"
            min={0}
            max={floorHeight - 20}
            value={top}
            onChange={(e) => setTop(e.target.value)}
            style={{ padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '12px' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '2px', color: '#475569' }}>
          <span>Width</span>
          <input
            type="number"
            min={20}
            max={floorWidth}
            value={width}
            onChange={(e) => setWidth(e.target.value)}
            style={{ padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '12px' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '2px', color: '#475569' }}>
          <span>Height</span>
          <input
            type="number"
            min={20}
            max={floorHeight}
            value={height}
            onChange={(e) => setHeight(e.target.value)}
            style={{ padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '12px' }}
          />
        </label>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', marginTop: '4px' }}>
        <button
          type="button"
          onClick={() => onDeleteRoom(room.id)}
          style={{
            padding: '5px 10px',
            fontSize: '11px',
            fontWeight: 600,
            borderRadius: '4px',
            border: '1px solid #fecaca',
            backgroundColor: '#ffffff',
            color: '#b91c1c',
            cursor: 'pointer',
          }}
        >
          Delete Zone
        </button>
        <button
          type="submit"
          style={{
            padding: '5px 12px',
            fontSize: '11px',
            fontWeight: 600,
            borderRadius: '4px',
            border: 'none',
            backgroundColor: '#1d4ed8',
            color: '#ffffff',
            cursor: 'pointer',
          }}
        >
          Save Zone Edits
        </button>
      </div>
    </form>
  );
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return `rgba(148, 163, 184, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(148, 163, 184, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Status-colored radial heat glow markers per measured room.
 * Prevents multi-point Leaflet.heat stacking from creating false green centers
 * and red outer rings inside Moderate or Weak rooms.
 */
function RoomHeatGlowMarkers({
  roomAnalyticsList = [],
  accessPoints = [],
  floorPlanId,
  floorHeight,
}) {
  const floorAps = accessPoints.filter(
    (ap) => !ap.floorPlanId || ap.floorPlanId === floorPlanId
  );

  return roomAnalyticsList.map((analytics) => {
    const { room, condition } = analytics;
    if (!room || !condition || condition.key === 'no_data') return null;

    const color = condition.color;
    const matchedAps = floorAps.filter((ap) =>
      recordMatchesRoom({ room: ap.room }, room)
    );

    const anchorPositions = [];
    const seenKeys = new Set();
    const addAnchor = (ax, ay) => {
      if (typeof ax !== 'number' || typeof ay !== 'number') return;
      const key = `${Math.round(ax / 20)}:${Math.round(ay / 20)}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      anchorPositions.push({ x: ax, y: ay });
    };

    const roomCenterX = room.centerX ?? Math.round(room.left + room.width / 2);
    const roomCenterY = room.centerY ?? Math.round(room.top + room.height / 2);

    if (matchedAps.length === 0) {
      addAnchor(roomCenterX, roomCenterY);
    } else {
      addAnchor(roomCenterX, roomCenterY);
      for (const ap of matchedAps) {
        const hasPinInsideRoom =
          typeof ap.x === 'number' &&
          typeof ap.y === 'number' &&
          ap.x >= room.left &&
          ap.x <= room.left + room.width &&
          ap.y >= room.top &&
          ap.y <= room.top + room.height;
        if (hasPinInsideRoom) {
          addAnchor(ap.x, ap.y);
        }
      }
    }

    const glowSize = 156;
    const icon = L.divIcon({
      className: 'whms-heat-glow-marker',
      html: `<span style="display:block;width:${glowSize}px;height:${glowSize}px;border-radius:50%;pointer-events:none;background:radial-gradient(circle, ${hexToRgba(color, 0.56)} 0%, ${hexToRgba(color, 0.34)} 40%, ${hexToRgba(color, 0.12)} 70%, ${hexToRgba(color, 0)} 100%)"></span>`,
      iconSize: [glowSize, glowSize],
      iconAnchor: [glowSize / 2, glowSize / 2],
    });

    return anchorPositions.map((pos, idx) => (
      <Marker
        key={`glow-${room.id}-${condition.key}-${idx}`}
        position={[svgYToLeafletLat(pos.y, floorHeight), pos.x]}
        icon={icon}
        interactive={false}
        keyboard={false}
        zIndexOffset={-200}
      />
    ));
  });
}

/** Registered access point pins (draggable when Admin Edit Mode is enabled) */
function AccessPointMarkers({
  accessPoints,
  rooms,
  floorPlanId,
  floorHeight,
  floorWidth,
  isEditMode = false,
  onMoveAccessPoint,
}) {
  return accessPoints
    .filter((accessPoint) => !accessPoint.floorPlanId || accessPoint.floorPlanId === floorPlanId)
    .map((accessPoint) => {
      const room = rooms.find((item) => recordMatchesRoom({ room: accessPoint.room }, item));
      const hasPinInsideRoom =
        room &&
        typeof accessPoint.x === 'number' &&
        typeof accessPoint.y === 'number' &&
        accessPoint.x >= room.left &&
        accessPoint.x <= room.left + room.width &&
        accessPoint.y >= room.top &&
        accessPoint.y <= room.top + room.height;
      const x = hasPinInsideRoom
        ? accessPoint.x
        : (room?.centerX ?? (typeof accessPoint.x === 'number' ? accessPoint.x : undefined));
      const y = hasPinInsideRoom
        ? accessPoint.y
        : (room?.centerY ?? (typeof accessPoint.y === 'number' ? accessPoint.y : undefined));
      if (typeof x !== 'number' || typeof y !== 'number') return null;
      const status = accessPoint.status || 'active';
      const color = status === 'active' ? '#16a34a' : status === 'faulty' ? '#dc2626' : '#64748b';
      const halo = isEditMode ? '0 0 0 4px rgba(37,99,235,0.45),' : '';
      const icon = L.divIcon({
        className: 'whms-access-point-marker',
        html: `<span style="display:block;width:${isEditMode ? 16 : 14}px;height:${isEditMode ? 16 : 14}px;border:3px solid #fff;border-radius:50%;background:${color};box-shadow:${halo}0 1px 5px rgba(15,23,42,.55);cursor:${isEditMode ? 'grab' : 'pointer'}"></span>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      return (
        <Marker
          key={`${accessPoint.id || accessPoint.bssid}-${isEditMode ? 'edit' : 'view'}`}
          position={[svgYToLeafletLat(y, floorHeight), x]}
          icon={icon}
          draggable={isEditMode}
          eventHandlers={
            isEditMode
              ? {
                  dragend: (event) => {
                    const latlng = event.target.getLatLng();
                    const nextX = clampCoord(latlng.lng, 0, floorWidth);
                    const nextY = clampCoord(floorHeight - latlng.lat, 0, floorHeight);
                    onMoveAccessPoint?.(accessPoint, nextX, nextY);
                  },
                }
              : undefined
          }
        >
          <Popup>
            <div style={{ fontSize: '12px', lineHeight: 1.5 }}>
              <strong>{accessPoint.label || 'Unnamed access point'}</strong>
              <div>
                <strong>BSSID:</strong> <code>{accessPoint.bssid}</code>
              </div>
              <div>
                <strong>Room:</strong> {accessPoint.room || 'Unassigned'}
              </div>
              <div>
                <strong>Pin Coords:</strong> ({Math.round(x)}, {Math.round(y)})
              </div>
              <div>
                <strong>Status:</strong>{' '}
                <span style={{ color, fontWeight: 700 }}>{status.toUpperCase()}</span>
              </div>
              {isEditMode && (
                <div style={{ marginTop: '4px', color: '#1d4ed8', fontWeight: 600 }}>
                  Drag pin to reposition
                </div>
              )}
            </div>
          </Popup>
        </Marker>
      );
    });
}

/**
 * Modular HeatMapDashboard Component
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
  accessPoints = [],
  rooms = FIFTH_FLOOR_ROOMS,
  isAdmin: externalIsAdmin,
  heatOptions = {},
  height = '620px',
  width = '100%',
}) {
  const authContext = useContext(AuthContext);
  const isAdmin = Boolean(externalIsAdmin ?? authContext?.isAdmin);

  const [showRoomOverlays, setShowRoomOverlays] = useState(true);
  const [isEditMode, setIsEditMode] = useState(false);
  const [activeTool, setActiveTool] = useState(null); // null | 'draw_new' | 'redraw_selected' | 'place_ap'
  const [drawCorner1, setDrawCorner1] = useState(null);
  const [selectedApToPlace, setSelectedApToPlace] = useState('');
  const [editorStatus, setEditorStatus] = useState('');
  const [localApOverrides, setLocalApOverrides] = useState({});
  const [customRooms, setCustomRooms] = useState(() => loadSavedFloorZones(floorPlanId));
  const [firestoreZones, setFirestoreZones] = useState(null);

  const mapWrapperRef = useRef(null);
  const [selectedRoomId, setSelectedRoomId] = useState(
    () => (loadSavedFloorZones(floorPlanId)?.[0]?.id ?? rooms[0]?.id ?? null)
  );
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [referenceNowMs] = useState(() => Date.now());

  // Subscribe to saved room zones on Firestore floorPlans/{floorPlanId} if present
  useEffect(() => {
    if (!floorPlanId) return undefined;
    const unsubscribe = onSnapshot(
      doc(db, 'floorPlans', floorPlanId),
      (snapshot) => {
        if (!snapshot.exists()) return;
        const data = snapshot.data();
        if (Array.isArray(data?.customZones)) {
          const cleanedZones =
            floorPlanId === 'campus-building-fl7'
              ? data.customZones.filter((z) => !/bleachers/i.test(String(z?.name || '')))
              : data.customZones;
          setFirestoreZones(cleanedZones);
          setCustomRooms(cleanedZones);
          if (typeof window !== 'undefined') {
            try {
              window.localStorage.setItem(
                `whms_floor_zones_${floorPlanId}`,
                JSON.stringify(cleanedZones)
              );
            } catch {
              // Ignore storage quota errors
            }
          }
          if (
            isAdmin &&
            floorPlanId === 'campus-building-fl7' &&
            cleanedZones.length !== data.customZones.length
          ) {
            setDoc(
              doc(db, 'floorPlans', floorPlanId),
              { customZones: cleanedZones, updatedAt: new Date().toISOString() },
              { merge: true }
            ).catch(() => {});
          }
        } else if (data?.customZones === null) {
          setFirestoreZones(null);
          setCustomRooms(null);
          if (typeof window !== 'undefined') {
            try {
              window.localStorage.removeItem(`whms_floor_zones_${floorPlanId}`);
            } catch {
              // Ignore storage errors
            }
          }
        }
      },
      () => {
        // Ignore read/offline fallback cleanly
      }
    );
    return () => unsubscribe();
  }, [floorPlanId, isAdmin]);

  const activeRooms = firestoreZones ?? customRooms ?? rooms;

  // Real-time Firestore telemetry hook
  const {
    telemetryRecords: firestoreTelemetryRecords,
    loading: telemetryLoading,
    error: telemetryError,
  } = useTelemetryData({
    floorPlanId,
    collectionName: 'telemetry',
  });

  // Real-time Firestore manual community reports hook
  const {
    manualReports: firestoreManualReports,
    loading: reportsLoading,
  } = useManualReports({
    floorPlanId,
    collectionName: 'manual_reports',
  });

  // Pins & filter dropdown use the accessPoints prop when given, else live registered APs
  const { accessPoints: registeredAccessPoints, updateAccessPoint } = useAccessPoints();
  const baseAccessPoints =
    accessPoints.length > 0 ? accessPoints : registeredAccessPoints;

  const mapAccessPoints = useMemo(() => {
    return baseAccessPoints.map((ap) => {
      const key = String(ap.bssid || ap.id || '').toLowerCase();
      const override = localApOverrides[key];
      return override ? { ...ap, ...override } : ap;
    });
  }, [baseAccessPoints, localApOverrides]);

  const activeTelemetryRecords = useMemo(() => {
    const raw =
      externalTelemetryRecords !== null
        ? externalTelemetryRecords
        : firestoreTelemetryRecords;
    // Filter out any legacy Bleachers record still tagged with 7th floor
    if (floorPlanId === 'campus-building-fl7') {
      return raw.filter((r) => !/bleachers/i.test(String(r?.room || '')));
    }
    return raw;
  }, [externalTelemetryRecords, firestoreTelemetryRecords, floorPlanId]);

  // Automatically migrate any 7th-floor Bleachers telemetry doc in Firestore to campus-building-fl8
  useEffect(() => {
    if (!isAdmin) return;
    if (floorPlanId === 'campus-building-fl7') {
      const legacyBleachers = firestoreTelemetryRecords.filter((r) =>
        /bleachers/i.test(String(r?.room || ''))
      );
      legacyBleachers.forEach((rec) => {
        if (rec.id) {
          setDoc(
            doc(db, 'telemetry', rec.id),
            {
              floor: '8th Floor/Bleachers',
              floorPlanId: 'campus-building-fl8',
              x: 754,
              y: 278,
            },
            { merge: true }
          ).catch(() => {});
        }
      });
    } else if (
      floorPlanId === 'campus-building-fl8' &&
      !telemetryLoading &&
      firestoreTelemetryRecords.length === 0
    ) {
      setDoc(
        doc(db, 'telemetry', 'scout-student-81'),
        {
          recordId: 'scout-student-81',
          bssid: 'b2:29:48:f9:9d:e1',
          ssid: 'Student_CIIT',
          rssi: -60,
          frequency: 5180,
          downloadMbps: null,
          latencyMs: null,
          linkSpeedMbps: null,
          campus: 'CIIT Interweave',
          floor: '8th Floor/Bleachers',
          room: 'Bleachers - Right Side',
          floorPlanId: 'campus-building-fl8',
          x: 754,
          y: 278,
          source: 'campus_site_survey',
          timestampIso: '2026-11-22T09:20:00.000Z',
        },
        { merge: true }
      ).catch(() => {});
    }
  }, [isAdmin, floorPlanId, telemetryLoading, firestoreTelemetryRecords]);
  const activeManualReports =
    externalManualReports !== null
      ? externalManualReports
      : firestoreManualReports;

  const floorHeight = floorPlanBounds?.[1]?.[0] || FLOOR_PLAN_HEIGHT;
  const floorWidth = floorPlanBounds?.[1]?.[1] || FLOOR_PLAN_WIDTH;

  const paddedMaxBounds = useMemo(() => {
    const south = floorPlanBounds?.[0]?.[0] ?? 0;
    const west = floorPlanBounds?.[0]?.[1] ?? 0;
    const north = floorPlanBounds?.[1]?.[0] ?? FLOOR_PLAN_HEIGHT;
    const east = floorPlanBounds?.[1]?.[1] ?? FLOOR_PLAN_WIDTH;
    const padX = Math.max(160, Math.round((east - west) * 0.18));
    const padBottom = Math.max(160, Math.round((north - south) * 0.2));
    const padTop = Math.max(360, Math.round((north - south) * 0.45));
    return [
      [south - padBottom, west - padX],
      [north + padTop, east + padX],
    ];
  }, [floorPlanBounds]);

  const persistFloorZones = async (nextZones, statusText) => {
    setCustomRooms(nextZones);
    setFirestoreZones(nextZones);

    if (typeof window !== 'undefined' && floorPlanId) {
      try {
        if (nextZones === null) {
          window.localStorage.removeItem(`whms_floor_zones_${floorPlanId}`);
        } else {
          window.localStorage.setItem(
            `whms_floor_zones_${floorPlanId}`,
            JSON.stringify(nextZones)
          );
        }
      } catch {
        // Ignore storage quota errors
      }
    }

    if (isAdmin && floorPlanId) {
      const floorLabel =
        (Array.isArray(nextZones) && nextZones[0]?.floor) ||
        rooms[0]?.floor ||
        undefined;
      try {
        await setDoc(
          doc(db, 'floorPlans', floorPlanId),
          {
            floorPlanId,
            building: 'Interweave',
            ...(floorLabel ? { floor: floorLabel } : {}),
            customZones: nextZones,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        setEditorStatus(statusText || 'Saved room zones.');
      } catch (err) {
        setEditorStatus(
          `${statusText || 'Updated room zones locally'} (Cloud sync skipped: ${err.message})`
        );
      }
    } else if (statusText) {
      setEditorStatus(statusText);
    }
  };

  const handleMoveAccessPoint = async (accessPoint, nextX, nextY) => {
    const key = String(accessPoint.bssid || accessPoint.id || '').toLowerCase();
    if (!key) return;
    setLocalApOverrides((prev) => ({
      ...prev,
      [key]: { floorPlanId, x: nextX, y: nextY },
    }));

    if (isAdmin && updateAccessPoint) {
      try {
        await updateAccessPoint({
          ...accessPoint,
          floorPlanId: accessPoint.floorPlanId || floorPlanId,
          x: nextX,
          y: nextY,
        });
        setEditorStatus(
          `Moved AP "${accessPoint.label || accessPoint.bssid}" to (${nextX}, ${nextY}).`
        );
      } catch (err) {
        setEditorStatus(
          `Moved AP pin preview to (${nextX}, ${nextY}) (Save failed: ${err.message})`
        );
      }
    }
  };

  // Compute time cutoff in ms
  const timeCutOffMs = useMemo(() => {
    if (filters.timeWindow === 'TODAY') return referenceNowMs - 24 * 60 * 60 * 1000;
    if (filters.timeWindow === '7D') return referenceNowMs - 7 * 24 * 60 * 60 * 1000;
    return null;
  }, [filters.timeWindow, referenceNowMs]);

  // 1. Filter Telemetry Records by SSID, BSSID, and Time Window (< 5ms in-memory)
  const filteredTelemetryRecords = useMemo(() => {
    return activeTelemetryRecords.filter((rec) => {
      if (filters.ssid !== 'ALL') {
        const recSsid = rec.ssid ? String(rec.ssid).trim() : '';
        if (recSsid !== filters.ssid) return false;
      }

      if (filters.bssid !== 'ALL') {
        const recBssid = rec.bssid ? String(rec.bssid).toLowerCase().trim() : '';
        if (recBssid !== filters.bssid) return false;
      }

      if (timeCutOffMs !== null) {
        const ts = getRecordTimestampMs(rec);
        if (ts !== null && ts < timeCutOffMs) return false;
      }

      return true;
    });
  }, [activeTelemetryRecords, filters.ssid, filters.bssid, timeCutOffMs]);

  // 2. Filter Manual Reports by Time Window
  const filteredManualReports = useMemo(() => {
    if (timeCutOffMs === null) return activeManualReports;
    return activeManualReports.filter((rep) => {
      const ts = getRecordTimestampMs(rep);
      return ts === null || ts >= timeCutOffMs;
    });
  }, [activeManualReports, timeCutOffMs]);

  // 3. Generate Heat Layer Points (Telemetry + Optional Blended Manual Reports)
  const activePoints = useMemo(() => {
    if (externalPoints !== null && activeTelemetryRecords.length === 0) {
      return externalPoints;
    }

    // Re-anchor room-matched telemetry points around their live edited room bounds
    // so moving or resizing a room zone moves its heat map blob along with it
    const roomOccurrences = new Map();
    const spreadOffsets = [
      [0, 0],
      [-36, -24],
      [38, -22],
      [-32, 28],
      [36, 26],
      [0, -42],
      [0, 42],
    ];
    const alignedRecords = filteredTelemetryRecords.map((rec) => {
      const matchedRoom = activeRooms.find((r) => recordMatchesRoom(rec, r));
      if (!matchedRoom) return rec;
      const occ = roomOccurrences.get(matchedRoom.id) || 0;
      roomOccurrences.set(matchedRoom.id, occ + 1);
      const [dx, dy] = spreadOffsets[occ % spreadOffsets.length];
      const cx = Math.round(matchedRoom.left + matchedRoom.width / 2);
      const cy = Math.round(matchedRoom.top + matchedRoom.height / 2);
      const nextX = Math.max(
        matchedRoom.left + 8,
        Math.min(matchedRoom.left + matchedRoom.width - 8, cx + dx)
      );
      const nextY = Math.max(
        matchedRoom.top + 8,
        Math.min(matchedRoom.top + matchedRoom.height - 8, cy + dy)
      );
      return { ...rec, x: nextX, y: nextY };
    });

    const basePoints = buildHeatPointsFromRecords(alignedRecords, {
      metricMode: filters.metricMode,
      floorHeight,
      floorWidth,
    });

    if (!filters.blendManualReports || filteredManualReports.length === 0) {
      return basePoints;
    }

    const blendedPoints = [...basePoints];

    for (const report of filteredManualReports) {
      let x = typeof report.x === 'number' ? report.x : null;
      let y = typeof report.y === 'number' ? report.y : null;

      // Fallback to room center coordinates if report only has room name
      if ((x === null || y === null) && report.room) {
        const matchedRoom = activeRooms.find(
          (r) => r.name.toLowerCase() === String(report.room).trim().toLowerCase()
        );
        if (matchedRoom) {
          x = matchedRoom.centerX;
          y = matchedRoom.centerY;
        }
      }

      if (x === null || y === null) continue;
      if (x < 0 || x > floorWidth || y < 0 || y > floorHeight) continue;

      const lat = svgYToLeafletLat(y, floorHeight);
      const intensity = manualQualityToIntensity(
        report.signalQuality || report.signal_quality
      );

      blendedPoints.push([lat, x, intensity]);
    }

    return blendedPoints;
  }, [
    externalPoints,
    activeTelemetryRecords.length,
    filteredTelemetryRecords,
    filteredManualReports,
    filters.metricMode,
    filters.blendManualReports,
    floorHeight,
    floorWidth,
    activeRooms,
  ]);

  // 4. Compute live network analytics per room using filtered records
  const roomAnalyticsList = useMemo(() => {
    return activeRooms.map((room) =>
      computeRoomAnalytics(room, filteredTelemetryRecords, filteredManualReports, {
        metricMode: filters.metricMode,
        blendManualReports: filters.blendManualReports,
      })
    );
  }, [
    activeRooms,
    filteredTelemetryRecords,
    filteredManualReports,
    filters.metricMode,
    filters.blendManualReports,
  ]);

  const flaggedDeadZones = useMemo(
    () => detectDeadZones(roomAnalyticsList, mapAccessPoints, activeRooms),
    [roomAnalyticsList, mapAccessPoints, activeRooms]
  );
  const flaggedRoomIds = useMemo(
    () => new Set(flaggedDeadZones.map((item) => item.room.id)),
    [flaggedDeadZones]
  );

  const selectedRoomAnalytics = useMemo(() => {
    return (
      roomAnalyticsList.find((item) => item.room.id === selectedRoomId) ||
      roomAnalyticsList[0] ||
      null
    );
  }, [roomAnalyticsList, selectedRoomId]);

  const handleMapEditorClick = (svgX, svgY) => {
    if (activeTool === 'place_ap') {
      const targetAp =
        mapAccessPoints.find(
          (ap) => String(ap.bssid || ap.id).toLowerCase() === selectedApToPlace.toLowerCase()
        ) || mapAccessPoints[0];
      if (targetAp) {
        handleMoveAccessPoint(targetAp, svgX, svgY);
      }
      setActiveTool(null);
      return;
    }

    if (activeTool === 'draw_new' || activeTool === 'redraw_selected') {
      if (!drawCorner1) {
        setDrawCorner1({ x: svgX, y: svgY });
        return;
      }

      const left = Math.min(drawCorner1.x, svgX);
      const top = Math.min(drawCorner1.y, svgY);
      const width = Math.max(24, Math.abs(svgX - drawCorner1.x));
      const height = Math.max(24, Math.abs(svgY - drawCorner1.y));
      const safeWidth = Math.min(width, floorWidth - left);
      const safeHeight = Math.min(height, floorHeight - top);
      const centerX = Math.round(left + safeWidth / 2);
      const centerY = Math.round(top + safeHeight / 2);

      if (activeTool === 'draw_new') {
        const newZone = {
          id: `custom-zone-${Date.now()}`,
          name: `Custom Zone ${activeRooms.length + 1}`,
          subtitle: 'Added via Map Editor',
          floor: activeRooms[0]?.floor || floorPlanId,
          floorPlanId,
          left,
          top,
          width: safeWidth,
          height: safeHeight,
          centerX,
          centerY,
        };
        const nextRooms = [...activeRooms, newZone];
        setSelectedRoomId(newZone.id);
        setShowRoomOverlays(true);
        setDrawCorner1(null);
        setActiveTool(null);
        persistFloorZones(nextRooms, `Added new room zone "${newZone.name}".`);
        return;
      }

      const targetRoomId = selectedRoomAnalytics?.room?.id || selectedRoomId;
      const nextRooms = activeRooms.map((item) =>
        item.id === targetRoomId
          ? { ...item, left, top, width: safeWidth, height: safeHeight, centerX, centerY }
          : item
      );
      setDrawCorner1(null);
      setActiveTool(null);
      persistFloorZones(
        nextRooms,
        `Resized "${selectedRoomAnalytics?.room?.name || 'selected zone'}".`
      );
    }
  };

  const handleSaveRoomEdits = (updatedRoom) => {
    const nextRooms = activeRooms.map((item) => {
      if (item.id !== updatedRoom.id) return item;
      const prevAliases = Array.isArray(item.aliases) ? item.aliases : [];
      const nextAliases =
        item.name && item.name !== updatedRoom.name && !prevAliases.includes(item.name)
          ? [...prevAliases, item.name]
          : prevAliases;
      return { ...updatedRoom, aliases: nextAliases };
    });
    persistFloorZones(nextRooms, `Saved edits for "${updatedRoom.name}".`);
  };

  const handleDeleteRoomZone = (roomId) => {
    const remaining = activeRooms.filter((item) => item.id !== roomId);
    setSelectedRoomId(remaining[0]?.id || null);
    persistFloorZones(remaining, 'Removed room zone from this floor.');
  };

  const handleResetZones = () => {
    setDrawCorner1(null);
    setActiveTool(null);
    setSelectedRoomId(rooms[0]?.id || null);
    persistFloorZones(null, 'Reset room zones back to default floor layout.');
  };

  const activeLegendConditions =
    filters.metricMode === 'speed' ? SPEED_CONDITIONS : SIGNAL_CONDITIONS;

  return (
    <div style={{ width, display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Heat Map Filter Controls */}
      <HeatMapFilters
        telemetryRecords={activeTelemetryRecords}
        accessPoints={mapAccessPoints}
        filters={filters}
        onChangeFilters={setFilters}
        onResetFilters={() => setFilters(DEFAULT_FILTERS)}
        filteredCount={filteredTelemetryRecords.length}
        totalCount={activeTelemetryRecords.length}
        blendedReportCount={filteredManualReports.length}
      />

      {/* Telemetry Status & Controls Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '10px 14px',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border-color)',
          borderRadius: '6px',
          fontSize: '13px',
          color: 'var(--text-secondary)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span>
            <strong>Floor Plan:</strong>{' '}
            {activeRooms[0]?.floor ? `${activeRooms[0].floor} (${floorPlanId})` : floorPlanId || 'campus-building-fl6'}
          </span>
          <span>|</span>
          <span>
            <strong>Heat Map Points:</strong>{' '}
            {telemetryLoading && externalPoints === null
              ? 'Loading...'
              : `${activePoints.length} Points`}
          </span>
          <span>|</span>
          <span>
            <strong>Manual Reports:</strong>{' '}
            {reportsLoading && externalManualReports === null
              ? 'Loading...'
              : `${filteredManualReports.length} Reports`}
          </span>
          <button
            type="button"
            onClick={() => setShowRoomOverlays((prev) => !prev)}
            style={{
              padding: '4px 10px',
              fontSize: '12px',
              fontWeight: '600',
              backgroundColor: showRoomOverlays ? 'var(--badge-dark-bg)' : 'var(--bg-subtle)',
              color: showRoomOverlays ? '#ffffff' : 'var(--text-secondary)',
              border: '1px solid var(--border-strong)',
              borderRadius: '4px',
              cursor: 'pointer',
            }}
          >
            {showRoomOverlays ? '✓ Interactive Room Overlays On' : 'Show Room Overlays'}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setIsEditMode((prev) => {
                  const next = !prev;
                  if (!next) {
                    setActiveTool(null);
                    setDrawCorner1(null);
                  }
                  return next;
                });
              }}
              style={{
                padding: '4px 10px',
                fontSize: '12px',
                fontWeight: '600',
                backgroundColor: isEditMode ? '#1d4ed8' : 'var(--accent-soft-bg)',
                color: isEditMode ? '#ffffff' : 'var(--accent-soft-text)',
                border: '1px solid var(--accent-soft-border)',
                borderRadius: '4px',
                cursor: 'pointer',
              }}
            >
              {isEditMode ? '✓ Done Editing Zones & AP Pins' : '✎ Edit Zones & AP Pins'}
            </button>
          )}
        </div>

        {/* Shared Signal / Speed Threshold Legend */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <strong>
            {filters.metricMode === 'speed' ? 'Speed Thresholds:' : 'Signal Thresholds:'}
          </strong>
          {[
            activeLegendConditions.strong,
            activeLegendConditions.moderate,
            activeLegendConditions.weak,
            activeLegendConditions.dead_zone,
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

      {isAdmin && isEditMode && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '10px 14px',
            backgroundColor: '#eff6ff',
            border: '1px solid #93c5fd',
            borderRadius: '6px',
            fontSize: '12px',
            color: '#1e3a8a',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => {
                setDrawCorner1(null);
                setActiveTool((prev) => (prev === 'draw_new' ? null : 'draw_new'));
              }}
              style={{
                padding: '6px 10px',
                fontSize: '12px',
                fontWeight: 600,
                borderRadius: '4px',
                border: '1px solid #1d4ed8',
                backgroundColor: activeTool === 'draw_new' ? '#1d4ed8' : '#ffffff',
                color: activeTool === 'draw_new' ? '#ffffff' : '#1d4ed8',
                cursor: 'pointer',
              }}
            >
              {activeTool === 'draw_new' ? 'Drawing New Zone (Click 2 Corners)' : '+ Draw New Room Zone'}
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <select
                aria-label="Select Access Point to place on map"
                value={
                  selectedApToPlace ||
                  (mapAccessPoints[0] ? String(mapAccessPoints[0].bssid || mapAccessPoints[0].id) : '')
                }
                onChange={(e) => setSelectedApToPlace(e.target.value)}
                style={{
                  padding: '5px 8px',
                  borderRadius: '4px',
                  border: '1px solid #93c5fd',
                  fontSize: '12px',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  maxWidth: '240px',
                }}
              >
                {mapAccessPoints.length === 0 ? (
                  <option value="">No registered APs found</option>
                ) : (
                  mapAccessPoints.map((ap) => {
                    const bssid = String(ap.bssid || ap.id);
                    return (
                      <option key={bssid} value={bssid}>
                        {ap.label ? `${ap.label} (${bssid})` : bssid}
                      </option>
                    );
                  })
                )}
              </select>
              <button
                type="button"
                disabled={mapAccessPoints.length === 0}
                onClick={() => {
                  setDrawCorner1(null);
                  setActiveTool((prev) => (prev === 'place_ap' ? null : 'place_ap'));
                }}
                style={{
                  padding: '6px 10px',
                  fontSize: '12px',
                  fontWeight: 600,
                  borderRadius: '4px',
                  border: '1px solid #0f766e',
                  backgroundColor: activeTool === 'place_ap' ? '#0f766e' : '#ffffff',
                  color: activeTool === 'place_ap' ? '#ffffff' : '#0f766e',
                  cursor: mapAccessPoints.length === 0 ? 'not-allowed' : 'pointer',
                  opacity: mapAccessPoints.length === 0 ? 0.6 : 1,
                }}
              >
                {activeTool === 'place_ap' ? 'Click Map to Place AP...' : 'Place AP Pin on Map'}
              </button>
            </div>

            {activeTool && (
              <button
                type="button"
                onClick={() => {
                  setActiveTool(null);
                  setDrawCorner1(null);
                }}
                style={{
                  padding: '6px 10px',
                  fontSize: '12px',
                  fontWeight: 600,
                  borderRadius: '4px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  cursor: 'pointer',
                }}
              >
                Cancel Tool
              </button>
            )}

            <button
              type="button"
              onClick={handleResetZones}
              style={{
                padding: '6px 10px',
                fontSize: '12px',
                fontWeight: 600,
                borderRadius: '4px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#475569',
                cursor: 'pointer',
              }}
            >
              Reset Default Zones
            </button>
          </div>

          <div style={{ fontSize: '12px', fontWeight: 500 }}>
            {activeTool === 'draw_new' || activeTool === 'redraw_selected'
              ? drawCorner1
                ? `First corner set at (${drawCorner1.x}, ${drawCorner1.y}) — click opposite corner to finish.`
                : 'Click the first corner of the room rectangle on the floor plan.'
              : activeTool === 'place_ap'
              ? 'Click anywhere on the floor plan to set the selected Access Point pin location.'
              : editorStatus || 'Drag any AP dot to reposition it, or select a room zone to edit in the panel.'}
          </div>
        </div>
      )}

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
          Telemetry Sync Warning: {telemetryError.message}.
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
          ref={mapWrapperRef}
          style={{
            height,
            width: '100%',
            minWidth: 0,
            position: 'relative',
            border: '1px solid var(--border-strong)',
            borderRadius: '6px',
            overflow: 'hidden',
          }}
        >
          <MapContainer
            crs={L.CRS.Simple}
            bounds={floorPlanBounds}
            maxBounds={paddedMaxBounds}
            maxBoundsViscosity={0.85}
            minZoom={-2}
            maxZoom={2}
            zoomSnap={0.25}
            zoomDelta={0.5}
            style={{
              height: '100%',
              width: '100%',
              backgroundColor: '#f8fafc',
              cursor: activeTool ? 'crosshair' : undefined,
            }}
            attributionControl={false}
          >
            {/* Floor Plan Image */}
            <ImageOverlay url={floorPlanUrl} bounds={floorPlanBounds} />

            {/* Admin Map Click Tool Handler */}
            <MapEditorInteraction
              activeTool={activeTool}
              onMapClick={handleMapEditorClick}
              floorWidth={floorWidth}
              floorHeight={floorHeight}
            />

            {/* Corner 1 Preview Pin While Drawing Zone Bounds */}
            {drawCorner1 && (
              <Marker
                position={[svgYToLeafletLat(drawCorner1.y, floorHeight), drawCorner1.x]}
                icon={drawCornerIcon}
                interactive={false}
              />
            )}

            {/* Status-colored radial heat glow markers per measured room */}
            <RoomHeatGlowMarkers
              roomAnalyticsList={roomAnalyticsList}
              accessPoints={mapAccessPoints}
              floorPlanId={floorPlanId}
              floorHeight={floorHeight}
            />

            {/* Raw Leaflet.heat Layer: only used when externalPoints are passed without telemetryRecords */}
            {externalPoints !== null &&
              activeTelemetryRecords.length === 0 &&
              Array.isArray(activePoints) &&
              activePoints.length > 0 && (
                <HeatLayer points={activePoints} options={heatOptions} />
              )}

            {/* Registered access point pins */}
            <AccessPointMarkers
              accessPoints={mapAccessPoints}
              rooms={activeRooms}
              floorPlanId={floorPlanId}
              floorHeight={floorHeight}
              floorWidth={floorWidth}
              isEditMode={isAdmin && isEditMode && !activeTool}
              onMoveAccessPoint={handleMoveAccessPoint}
            />

            {/* INTERACTIVE ROOM OVERLAYS */}
            {showRoomOverlays &&
              roomAnalyticsList.map((analytics) => {
                const {
                  room,
                  condition,
                  avgRssi,
                  avgDownloadMbps,
                  avgLatencyMs,
                  sampleCount,
                  strongestAp,
                  manualReports: roomReports,
                  isCongested,
                } = analytics;
                const bounds = roomToLeafletBounds(room, floorHeight);
                const isSelected = selectedRoomId === room.id;
                const isFlagged = flaggedRoomIds.has(room.id);

                return (
                  <Fragment key={room.id}>
                  <Rectangle
                    key={`${room.id}-${activeTool ? 'tool' : 'nav'}`}
                    bounds={bounds}
                    interactive={!activeTool}
                    pathOptions={{
                      color: isSelected ? '#0f172a' : isFlagged ? '#b91c1c' : condition.color,
                      weight: isSelected ? 4 : isFlagged ? 3 : 2,
                      fillColor: isFlagged ? '#dc2626' : condition.color,
                      fillOpacity: isFlagged ? 0.34 : condition.key === 'no_data' ? 0.06 : 0.30,
                      dashArray: isFlagged || condition.key === 'dead_zone' ? '6, 4' : undefined,
                    }}
                    eventHandlers={
                      activeTool
                        ? undefined
                        : {
                            click: () => setSelectedRoomId(room.id),
                          }
                    }
                  >
                    <Tooltip direction="center" permanent={false} sticky>
                      <div style={{ fontSize: '12px' }}>
                        <strong>{room.name}</strong> ({condition.label})
                        {isFlagged ? <><br /><strong style={{ color: '#dc2626' }}>Dead Zone / Congestion Alert</strong></> : null}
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

                    {!isEditMode && !activeTool && (
                      <Popup
                        minWidth={285}
                        maxWidth={340}
                        autoPanPaddingTopLeft={[16, 20]}
                        autoPanPaddingBottomRight={[16, 20]}
                      >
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
                            <strong>Average RSSI:</strong>{' '}
                            {avgRssi !== null ? `${avgRssi} dBm` : 'No readings'}
                          </div>
                          <div>
                            <strong>Average Speed:</strong>{' '}
                            {avgDownloadMbps !== null ? `${avgDownloadMbps} Mbps` : 'No readings'}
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
                            <div style={{ color: '#64748b' }}>
                              No BSSID captured in this room yet.
                            </div>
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
                    )}
                  </Rectangle>
                  {isFlagged && (
                    <Marker
                      position={[svgYToLeafletLat(room.centerY, floorHeight), room.centerX]}
                      icon={deadZoneBadgeIcon}
                      interactive={false}
                      keyboard={false}
                    />
                  )}
                  </Fragment>
                );
              })}

            {/* Auto-fit map viewport to floor plan dimensions */}
            <MapBoundsController bounds={floorPlanBounds} />
          </MapContainer>
        </div>

        {/* Interactive Room Inspector Panel (Side Card) */}
        <aside
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            borderRadius: '6px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: 'var(--text-muted)',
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
                  <h3 style={{ margin: 0, fontSize: '18px', color: 'var(--text-primary)' }}>
                    {selectedRoomAnalytics.room.name}
                  </h3>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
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
                      backgroundColor: selectedRoomAnalytics.rfCondition.bgColor,
                      color: selectedRoomAnalytics.rfCondition.textColor,
                      border: `1px solid ${selectedRoomAnalytics.rfCondition.borderColor}`,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    RF: {selectedRoomAnalytics.rfCondition.label.toUpperCase()}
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

              {/* RSSI, Speed & Sample Metrics */}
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
                    backgroundColor: 'var(--bg-inset)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Average Signal (RSSI)</div>
                  <div style={{ fontSize: '18px', fontWeight: '700', color: 'var(--text-primary)' }}>
                    {selectedRoomAnalytics.avgRssi !== null
                      ? `${selectedRoomAnalytics.avgRssi} dBm`
                      : 'N/A'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {selectedRoomAnalytics.sampleCount} RF Scans
                  </div>
                </div>
                <div
                  style={{
                    padding: '10px',
                    backgroundColor: 'var(--bg-inset)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Avg Download Speed</div>
                  <div style={{ fontSize: '18px', fontWeight: '700', color: '#38bdf8' }}>
                    {selectedRoomAnalytics.avgDownloadMbps !== null
                      ? `${selectedRoomAnalytics.avgDownloadMbps} Mbps`
                      : 'N/A'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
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

              {/* Strongest Access Point Card (For BSSID Discovery & AP Registration) */}
              <div
                style={{
                  padding: '12px',
                  backgroundColor: 'var(--accent-soft-bg)',
                  border: '1px solid var(--accent-soft-border)',
                  borderRadius: '6px',
                }}
              >
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: '700',
                    color: 'var(--accent-soft-text)',
                    marginBottom: '6px',
                  }}
                >
                  Strongest Detected Access Point (BSSID)
                </div>
                {selectedRoomAnalytics.strongestAp ? (
                  <div style={{ fontSize: '13px', color: 'var(--text-primary)', display: 'grid', gap: '4px' }}>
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
                        borderTop: '1px solid var(--border-color)',
                      }}
                    >
                      <code style={{ fontSize: '12px', fontWeight: '600' }}>
                        {selectedRoomAnalytics.strongestAp.bssid}
                      </code>
                      <CopyBssidButton bssid={selectedRoomAnalytics.strongestAp.bssid} />
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    No access point BSSID readings recorded in this room yet.
                  </div>
                )}
              </div>

              {/* Recent Manual Community Reports */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '6px',
                  }}
                >
                  <strong style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
                    Manual Community Reports
                  </strong>
                  <span
                    style={{
                      fontSize: '11px',
                      padding: '2px 7px',
                      backgroundColor: 'var(--bg-subtle)',
                      borderRadius: '10px',
                      color: 'var(--text-muted)',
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
                      backgroundColor: 'var(--bg-inset)',
                      border: '1px dashed var(--border-strong)',
                      borderRadius: '6px',
                      fontSize: '12px',
                      color: 'var(--text-muted)',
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
                            backgroundColor: 'var(--bg-inset)',
                            border: '1px solid var(--border-color)',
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
                            <strong style={{ color: repCond.color }}>{repCond.label}</strong>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              {formatReportTimestamp(report)}
                            </span>
                          </div>
                          <div style={{ color: 'var(--text-secondary)' }}>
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

          {isAdmin && isEditMode && selectedRoomAnalytics && (
            <ZoneEditorCard
              key={`${selectedRoomAnalytics.room.id}-${selectedRoomAnalytics.room.left}-${selectedRoomAnalytics.room.top}-${selectedRoomAnalytics.room.width}-${selectedRoomAnalytics.room.height}`}
              room={selectedRoomAnalytics.room}
              floorHeight={floorHeight}
              floorWidth={floorWidth}
              isRedrawingThis={activeTool === 'redraw_selected'}
              onSaveRoom={handleSaveRoomEdits}
              onStartRedraw={() => {
                setDrawCorner1(null);
                setActiveTool((prev) =>
                  prev === 'redraw_selected' ? null : 'redraw_selected'
                );
              }}
              onDeleteRoom={handleDeleteRoomZone}
            />
          )}

          {/* Quick Room Selector Strip */}
          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', marginBottom: '6px' }}>
              {(activeRooms[0]?.floor || 'CAMPUS FLOOR').toUpperCase()} ROOMS (CLICK TO INSPECT)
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
                      border: active ? '2px solid var(--text-primary)' : `1px solid ${condition.borderColor}`,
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

      <DeadZonePanel
        flaggedRooms={flaggedDeadZones}
        selectedRoomId={selectedRoomId}
        onSelectRoom={(roomId) => {
          setSelectedRoomId(roomId);
          mapWrapperRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }}
      />
    </div>
  );
}

export default HeatMapDashboard;