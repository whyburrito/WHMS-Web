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

<<<<<<< Updated upstream
/**
 * Normalizes Internet Download Speed (Mbps) to an intensity ratio [0.1, 1.0] for Leaflet.heat (PB15)
 * Typical campus speed range: 0 Mbps (dead zone / timeout) to 50+ Mbps (fast throughput)
 *
 * @param {number} mbps - Measured download speed in Mbps
 * @param {number} minMbps - Minimum throughput baseline (0 Mbps)
 * @param {number} maxMbps - Target peak throughput ceiling (default 50 Mbps)
 * @returns {number} Normalized intensity between 0.1 and 1.0
 */
export function normalizeSpeedToIntensity(mbps, minMbps = 0, maxMbps = 50) {
  if (typeof mbps !== 'number' || isNaN(mbps)) {
    return 0.1;
=======
export function normalizeSpeedToIntensity(mbps, minMbps = 0, maxMbps = 50) {
  const value = Number(mbps);
  if (
    mbps === null ||
    mbps === undefined ||
    mbps === '' ||
    !Number.isFinite(value)
  ) {
    return 0.1;
  }
  const clamped = Math.max(minMbps, Math.min(maxMbps, value));
  const normalized = (clamped - minMbps) / (maxMbps - minMbps);
  return Math.max(0.1, Math.min(1, Number(normalized.toFixed(3))));
}

/**
 * Converts filtered telemetry records into Leaflet.heat [lat, lng, intensity] tuples
 * for either 'rssi' (dBm) or 'speed' (Mbps).
 */
export function buildHeatPointsFromRecords(
  records = [],
  {
    metricMode = 'rssi',
    minRssi = -100,
    maxRssi = -30,
    invertY = true,
    floorHeight = FLOOR_PLAN_HEIGHT,
    floorWidth = FLOOR_PLAN_WIDTH,
  } = {}
) {
  const points = [];

  for (const data of records) {
    const coordinate = getCoordinateInfo(data);
    if (!coordinate || coordinate.coordinateType !== 'svg') continue;

    const { x, y } = coordinate;
    if (x < 0 || x > floorWidth || y < 0 || y > floorHeight) continue;

    const lat = invertY ? svgYToLeafletLat(y, floorHeight) : y;

    const intensity =
      metricMode === 'speed'
        ? normalizeSpeedToIntensity(data.downloadMbps)
        : normalizeRssiToIntensity(data.rssi, minRssi, maxRssi);

    points.push([lat, x, intensity]);
  }

  return points;
}

function toFiniteNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
>>>>>>> Stashed changes
  }
  const clamped = Math.max(minMbps, Math.min(maxMbps, mbps));
  const normalized = (clamped - minMbps) / (maxMbps - minMbps);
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
 * Custom Firestore listener hook for real-time Wi-Fi telemetry & speed ingestion (PB04, PB07, PB15)
 * Retrieves telemetry data points and formats them into Leaflet heat coordinates for both
 * Signal Strength (dBm) and Internet Speed (Mbps):
 * [[leafletLat, leafletLng, intensity], ...]
 */
export function useTelemetryData(options = {}) {
  const {
    collectionName = 'telemetry',
    floorPlanId = null,
    minRssi = -100,
    maxRssi = -30,
    minMbps = 0,
    maxMbps = 50,
    maxPoints = 1000,
    invertY = true,
    floorHeight = FLOOR_PLAN_HEIGHT,
  } = options;

  const [state, setState] = useState({
    points: [],
    speedPoints: [],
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
          const formattedSpeedPoints = [];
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

            // 1. Signal Strength (RSSI dBm) intensity
            let intensity;
            if (typeof data.intensity === 'number' && !isNaN(data.intensity)) {
              intensity = Math.max(0.1, Math.min(1.0, data.intensity));
            } else if (typeof data.weight === 'number' && !isNaN(data.weight)) {
              intensity = Math.max(0.1, Math.min(1.0, data.weight));
            } else {
              intensity = normalizeRssiToIntensity(data.rssi, minRssi, maxRssi);
            }
            formattedPoints.push([leafletLat, x, intensity]);

            // 2. Internet Download Speed (Mbps) intensity (PB15)
            if (typeof data.downloadMbps === 'number' && !isNaN(data.downloadMbps)) {
              const speedIntensity = normalizeSpeedToIntensity(
                data.downloadMbps,
                minMbps,
                maxMbps
              );
              formattedSpeedPoints.push([leafletLat, x, speedIntensity]);
            }
          });

          setState({
            points: formattedPoints,
            speedPoints: formattedSpeedPoints,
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
  }, [
    collectionName,
    floorPlanId,
    minRssi,
    maxRssi,
    minMbps,
    maxMbps,
    maxPoints,
    invertY,
    floorHeight,
  ]);

  return {
    points: state.points,
    speedPoints: state.speedPoints,
    telemetryRecords: state.telemetryRecords,
    loading: state.loading,
    error: state.error,
    count: state.points.length,
    speedCount: state.speedPoints.length,
  };
}

export default useTelemetryData;
