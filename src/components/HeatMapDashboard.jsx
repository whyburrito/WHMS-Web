import { useEffect, useRef } from 'react';
import { MapContainer, ImageOverlay, useMap } from 'react-leaflet';
import L from '../utils/leafletSetup';
import 'leaflet.heat';
import 'leaflet/dist/leaflet.css';
import useTelemetryData from '../hooks/useTelemetryData';

/**
 * Standard Wi-Fi gradient matching WHMS SRS Section 3.1.4:
 * Red for weak/dead zones, Yellow/Orange for moderate, Green for strong
 */
const DEFAULT_HEAT_GRADIENT = {
  0.2: '#ef4444', // Red: Dead Zone / Very Weak (< -85 dBm)
  0.4: '#f97316', // Orange: Weak (-85 to -75 dBm)
  0.6: '#eab308', // Yellow: Moderate (-75 to -65 dBm)
  0.8: '#84cc16', // Light Green: Good (-65 to -55 dBm)
  1.0: '#22c55e', // Strong Green: Excellent (>= -55 dBm)
};

/**
 * Child component that imperatively manages the Leaflet.heat layer
 * inside the react-leaflet MapContainer lifecycle.
 */
function HeatLayer({ points, options = {} }) {
  const map = useMap();
  const heatLayerRef = useRef(null);

  const radius = options.radius ?? 40;
  const blur = options.blur ?? 25;
  const maxZoom = options.maxZoom ?? 2;
  const max = options.max ?? 1.0;
  const minOpacity = options.minOpacity ?? 0.35;
  const gradient = options.gradient ?? DEFAULT_HEAT_GRADIENT;

  useEffect(() => {
    if (!map) return;

    // Ensure L.heatLayer exists on Leaflet instance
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

  // Update points reactively without rebuilding the entire layer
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
 * Modular HeatMapDashboard Component
 *
 * Requirements Met:
 * - Uses react-leaflet with L.CRS.Simple for indoor Cartesian plane projection.
 * - Loads a static custom floor plan image via ImageOverlay as base layer instead of web tile layers.
 * - Integrates Leaflet.heat layer dynamically bound to real-time telemetry coordinates.
 *
 * @param {Object} props
 * @param {string} [props.floorPlanUrl='/sample-floor-plan.svg'] - URL to custom floor plan image
 * @param {Array<[number, number]>} [props.floorPlanBounds=[[0, 0], [800, 1000]]] - [[yMin, xMin], [yMax, xMax]]
 * @param {string} [props.floorPlanId] - Identifier for Firestore telemetry query
 * @param {Array<[number, number, number]>} [props.points] - Optional explicit points override
 * @param {Object} [props.heatOptions] - Configuration options passed to Leaflet.heat
 * @param {string} [props.height='650px'] - Map container CSS height
 * @param {string} [props.width='100%'] - Map container CSS width
 */
export function HeatMapDashboard({
  floorPlanUrl = '/sample-floor-plan.svg',
  floorPlanBounds = [
    [0, 0],
    [800, 1000],
  ],
  floorPlanId = null,
  points: externalPoints = null,
  heatOptions = {},
  height = '650px',
  width = '100%',
}) {
  // Query Firestore telemetry in real-time if external points are not provided
  const {
    points: firestorePoints,
    loading,
    error,
    count,
  } = useTelemetryData({
    floorPlanId,
    collectionName: 'telemetry',
  });

  const activePoints = externalPoints !== null ? externalPoints : firestorePoints;
  const activeCount = externalPoints !== null ? externalPoints.length : count;

  return (
    <div style={{ width, display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Telemetry Status Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '8px 12px',
          background: '#f1f5f9',
          borderRadius: '4px',
          fontSize: '13px',
          color: '#334155',
        }}
      >
        <div>
          <strong>Floor Plan:</strong> {floorPlanId ? `ID: ${floorPlanId}` : 'Default Campus Layout'} |{' '}
          <strong>Telemetry Nodes:</strong> {loading ? 'Loading...' : `${activeCount} Points`}
        </div>

        {/* Real-time Heat Legend */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span>Signal Strength:</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: 10, height: 10, background: '#ef4444', borderRadius: '50%' }} />
            Dead Zone (&lt; -85 dBm)
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: 10, height: 10, background: '#eab308', borderRadius: '50%' }} />
            Moderate (-70 dBm)
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: 10, height: 10, background: '#22c55e', borderRadius: '50%' }} />
            Strong (&gt; -55 dBm)
          </span>
        </div>
      </div>

      {error && (
        <div
          style={{
            padding: '8px 12px',
            background: '#fee2e2',
            color: '#b91c1c',
            borderRadius: '4px',
            fontSize: '13px',
          }}
        >
          Telemetry Ingestion Warning: {error.message}. (Ensure Firestore rules allow reading 'telemetry').
        </div>
      )}

      {/* Leaflet Map Container configured with L.CRS.Simple for indoor floor plans */}
      <div style={{ height, width: '100%', border: '1px solid #cbd5e1', borderRadius: '6px', overflow: 'hidden' }}>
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

          {/* LEAFLET.HEAT OVERLAY LAYER */}
          <HeatLayer points={activePoints} options={heatOptions} />

          {/* Auto-fit map viewport to floor plan dimensions */}
          <MapBoundsController bounds={floorPlanBounds} />
        </MapContainer>
      </div>
    </div>
  );
}

export default HeatMapDashboard;
