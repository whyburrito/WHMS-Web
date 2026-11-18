import { useEffect, useState } from 'react';
import {
  collection,
  query,
  where,
  limit,
  onSnapshot,
} from 'firebase/firestore';

import { db } from '../firebaseConfig.js';
import {
  FLOOR_PLAN_HEIGHT,
  FLOOR_PLAN_WIDTH,
  svgYToLeafletLat,
} from '../data/campusRooms.js';

export function normalizeRssiToIntensity(rssi, minRssi = -100, maxRssi = -30) {
  const value = Number(rssi);
  if (
    rssi === null || rssi === undefined || rssi === '' ||
    !Number.isFinite(value) ||
    !Number.isFinite(minRssi) ||
    !Number.isFinite(maxRssi) ||
    maxRssi <= minRssi
  ) return 0.1;

  const clamped = Math.max(minRssi, Math.min(maxRssi, value));
  const normalized = (clamped - minRssi) / (maxRssi - minRssi);
  return Math.max(0.1, Math.min(1, Number(normalized.toFixed(3))));
}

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
  }
  return null;
}

function getCoordinateInfo(data) {
  if (!data || typeof data !== 'object') return null;

  const location = data.location && typeof data.location === 'object'
    ? data.location
    : null;

  if (location) {
    const x = toFiniteNumber(location.x);
    const y = toFiniteNumber(location.y);
    if (x !== null && y !== null) return { x, y, coordinateType: 'svg' };

    const lat = toFiniteNumber(location.lat ?? location.latitude);
    const lng = toFiniteNumber(location.lng ?? location.longitude);
    if (lat !== null && lng !== null) return { x: lng, y: lat, coordinateType: 'geographic' };
  }

  const x = toFiniteNumber(data.x);
  const y = toFiniteNumber(data.y);
  if (x !== null && y !== null) return { x, y, coordinateType: 'svg' };

  const lat = toFiniteNumber(data.lat ?? data.latitude);
  const lng = toFiniteNumber(data.lng ?? data.longitude);
  if (lat !== null && lng !== null) return { x: lng, y: lat, coordinateType: 'geographic' };

  if (Array.isArray(data.coordinates) && data.coordinates.length >= 2) {
    const first = toFiniteNumber(data.coordinates[0]);
    const second = toFiniteNumber(data.coordinates[1]);
    if (first !== null && second !== null) return { x: second, y: first, coordinateType: 'svg' };
  }

  return null;
}

export function extractCoordinates(data) {
  const info = getCoordinateInfo(data);
  return info?.coordinateType === 'svg' ? [info.y, info.x] : null;
}

export function useTelemetryData(options = {}) {
  const {
    collectionName = 'telemetry',
    floorPlanId = null,
    minRssi = -100,
    maxRssi = -30,
    maxPoints = 1000,
    invertY = true,
    floorHeight = FLOOR_PLAN_HEIGHT,
    floorWidth = FLOOR_PLAN_WIDTH,
  } = options;

  const [state, setState] = useState({
    points: [],
    telemetryRecords: [],
    loading: true,
    error: null,
    invalidCoordinateCount: 0,
    outOfBoundsCount: 0,
    geographicCoordinateCount: 0,
  });

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    setState(previous => ({ ...previous, loading: true, error: null }));

    try {
      const constraints = [];
      if (floorPlanId) constraints.push(where('floorPlanId', '==', floorPlanId));
      if (Number.isFinite(maxPoints) && maxPoints > 0) {
        constraints.push(limit(Math.floor(maxPoints)));
      }

      const telemetryQuery = query(collection(db, collectionName), ...constraints);

      unsubscribe = onSnapshot(
        telemetryQuery,
        snapshot => {
          if (!active) return;

          const points = [];
          const records = [];
          let invalidCoordinateCount = 0;
          let outOfBoundsCount = 0;
          let geographicCoordinateCount = 0;

          snapshot.forEach(docSnapshot => {
            const data = docSnapshot.data();
            const record = { ...data, id: docSnapshot.id };
            records.push(record);

            const coordinate = getCoordinateInfo(data);
            if (!coordinate) {
              invalidCoordinateCount += 1;
              return;
            }

            if (coordinate.coordinateType !== 'svg') {
              geographicCoordinateCount += 1;
              return;
            }

            const { x, y } = coordinate;
            if (x < 0 || x > floorWidth || y < 0 || y > floorHeight) {
              outOfBoundsCount += 1;
              return;
            }

            const lat = invertY ? svgYToLeafletLat(y, floorHeight) : y;
            const storedIntensity = toFiniteNumber(data.intensity);
            const storedWeight = toFiniteNumber(data.weight);
            const intensity = storedIntensity !== null
              ? Math.max(0.1, Math.min(1, storedIntensity))
              : storedWeight !== null
                ? Math.max(0.1, Math.min(1, storedWeight))
                : normalizeRssiToIntensity(data.rssi, minRssi, maxRssi);

            // Leaflet.heat expects [Leaflet Y/latitude, X/longitude, intensity].
            points.push([lat, x, intensity]);
          });

          setState({
            points,
            telemetryRecords: records,
            loading: false,
            error: null,
            invalidCoordinateCount,
            outOfBoundsCount,
            geographicCoordinateCount,
          });
        },
        error => {
          console.error('Firestore telemetry listener error:', error);
          if (active) setState(previous => ({ ...previous, loading: false, error }));
        }
      );
    } catch (error) {
      console.error('Failed to initialize telemetry Firestore query:', error);
      if (active) setState(previous => ({ ...previous, loading: false, error }));
    }

    return () => {
      active = false;
      unsubscribe();
    };
  }, [
    collectionName, floorPlanId, minRssi, maxRssi, maxPoints,
    invertY, floorHeight, floorWidth,
  ]);

  return {
    points: state.points,
    telemetryRecords: state.telemetryRecords,
    loading: state.loading,
    error: state.error,
    count: state.telemetryRecords.length,
    pointCount: state.points.length,
    invalidCoordinateCount: state.invalidCoordinateCount,
    outOfBoundsCount: state.outOfBoundsCount,
    geographicCoordinateCount: state.geographicCoordinateCount,
  };
}

export default useTelemetryData;