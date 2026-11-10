import { useState, useEffect } from 'react';
import {
  collection,
  query,
  where,
  limit,
  onSnapshot,
} from 'firebase/firestore';
import { db } from '../firebaseConfig.js';
import { FLOOR_PLAN_HEIGHT, svgYToLeafletLat } from '../data/campusRooms.js';

/**
 * Normalizes Wi-Fi RSSI (dBm) to an intensity ratio [0.1, 1.0] for Leaflet.heat
 * Typical Wi-Fi RSSI range: -100 dBm (dead zone) to -30 dBm (excellent signal)
 *
 * @param {number} rssi - Raw RSSI reading in dBm
 * @param {number} minRssi - Minimum expected dBm threshold (dead zone baseline)
 * @param {number} maxRssi - Maximum expected dBm threshold (max signal strength)
 * @returns {number} Normalized intensity between 0.1 and 1.0
 */
export function normalizeRssiToIntensity(rssi, minRssi = -100, maxRssi = -30) {
  if (typeof rssi !== 'number' || isNaN(rssi)) {
    return 0.5; // neutral fallback
  }
  const clamped = Math.max(minRssi, Math.min(maxRssi, rssi));
  const normalized = (clamped - minRssi) / (maxRssi - minRssi);
  // Ensure a minimal radius visibility for even weak dead-zone signals
  return Math.max(0.1, Math.min(1.0, Number(normalized.toFixed(3))));
}

/**
 * Resolves coordinate tuple [y, x] from various possible telemetry data schemas
 * Supports nested location objects, flat (x, y) or (lat, lng), and coordinate arrays.
 *
 * @param {Object} data - Document data from Firestore
 * @returns {[number, number] | null} [y, x] coordinate pair or null if invalid
 */
export function extractCoordinates(data) {
  if (!data) return null;

  // 1. Nested location object
  if (data.location && typeof data.location === 'object') {
    const loc = data.location;
    if (typeof loc.y === 'number' && typeof loc.x === 'number') {
      return [loc.y, loc.x];
    }
    if (typeof loc.lat === 'number' && typeof loc.lng === 'number') {
      return [loc.lat, loc.lng];
    }
    if (typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
      return [loc.latitude, loc.longitude];
    }
  }

  // 2. Flat coordinates
  if (typeof data.y === 'number' && typeof data.x === 'number') {
    return [data.y, data.x];
  }
  if (typeof data.lat === 'number' && typeof data.lng === 'number') {
    return [data.lat, data.lng];
  }
  if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
    return [data.latitude, data.longitude];
  }

  // 3. Coordinate array [y, x] or [lat, lng]
  if (Array.isArray(data.coordinates) && data.coordinates.length >= 2) {
    const [y, x] = data.coordinates;
    if (typeof y === 'number' && typeof x === 'number') {
      return [y, x];
    }
  }

  return null;
}

/**
 * Custom Firestore listener hook for real-time Wi-Fi telemetry ingestion
 * Retrieves telemetry data points and formats them into an array of Leaflet heat coordinates:
 * [[leafletLat, leafletLng, intensity], ...]
 *
 * Note: In sample-floor-plan.svg (1000 x 800), y is measured from the top (0..800),
 * whereas Leaflet L.CRS.Simple with bounds [[0, 0], [800, 1000]] places y=0 at the bottom
 * and y=800 at the top. Setting invertY=true (default) maps leafletLat = floorHeight - svgY
 * so Room 501 (top-left) and Conference 502 (bottom-right) align visually with the SVG labels.
 *
 * @param {Object} [options={}]
 * @param {string} [options.collectionName='telemetry'] - Target Firestore collection
 * @param {string} [options.floorPlanId] - Optional floor plan identifier filter
 * @param {number} [options.minRssi=-100] - Dead zone floor for normalization
 * @param {number} [options.maxRssi=-30] - Peak signal ceiling for normalization
 * @param {number} [options.maxPoints=1000] - Maximum points to pull into active layer
 * @param {boolean} [options.invertY=true] - Convert top-down SVG Y to Leaflet bottom-up Y
 * @param {number} [options.floorHeight=800] - Floor plan height in coordinate units
 * @returns {{
 *   points: Array<[number, number, number]>,
 *   telemetryRecords: Array<Object>,
 *   loading: boolean,
 *   error: Error | null,
 *   count: number
 * }}
 */
export function useTelemetryData(options = {}) {
  const {
    collectionName = 'telemetry',
    floorPlanId = null,
    minRssi = -100,
    maxRssi = -30,
    maxPoints = 1000,
    invertY = true,
    floorHeight = FLOOR_PLAN_HEIGHT,
  } = options;

  const [state, setState] = useState({
    points: [],
    telemetryRecords: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    let unsubscribe = () => {};

    try {
      const colRef = collection(db, collectionName);
      const queryConstraints = [];

      // Filter by floorPlanId if specified
      if (floorPlanId) {
        queryConstraints.push(where('floorPlanId', '==', floorPlanId));
      }

      if (maxPoints) {
        queryConstraints.push(limit(maxPoints));
      }

      const q =
        queryConstraints.length > 0
          ? query(colRef, ...queryConstraints)
          : query(colRef);

      // Attach real-time Firestore snapshot listener
      unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const formattedPoints = [];
          const rawRecords = [];

          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const id = docSnap.id;
            rawRecords.push({ id, ...data });

            const coords = extractCoordinates(data);
            if (!coords) {
              return; // Skip records without valid spatial positioning
            }

            const [rawY, x] = coords;
            const leafletLat = invertY ? svgYToLeafletLat(rawY, floorHeight) : rawY;

            // Determine intensity: use pre-calculated weight/intensity if available,
            // otherwise normalize from raw RSSI (dBm)
            let intensity;
            if (typeof data.intensity === 'number' && !isNaN(data.intensity)) {
              intensity = Math.max(0.1, Math.min(1.0, data.intensity));
            } else if (typeof data.weight === 'number' && !isNaN(data.weight)) {
              intensity = Math.max(0.1, Math.min(1.0, data.weight));
            } else {
              intensity = normalizeRssiToIntensity(data.rssi, minRssi, maxRssi);
            }

            // Format for Leaflet.heat: [lat, lng, intensity]
            formattedPoints.push([leafletLat, x, intensity]);
          });

          setState({
            points: formattedPoints,
            telemetryRecords: rawRecords,
            loading: false,
            error: null,
          });
        },
        (err) => {
          console.error('Firestore telemetry listener error:', err);
          setState((prev) => ({
            ...prev,
            loading: false,
            error: err,
          }));
        }
      );
    } catch (err) {
      console.error('Failed to initialize telemetry Firestore query:', err);
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err,
      }));
    }

    return () => {
      unsubscribe();
    };
  }, [collectionName, floorPlanId, minRssi, maxRssi, maxPoints, invertY, floorHeight]);

  return {
    points: state.points,
    telemetryRecords: state.telemetryRecords,
    loading: state.loading,
    error: state.error,
    count: state.points.length,
  };
}

export default useTelemetryData;
