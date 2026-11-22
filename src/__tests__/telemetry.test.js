import { describe, it, expect } from 'vitest';
import {
  normalizeRssiToIntensity,
  normalizeSpeedToIntensity,
  extractCoordinates,
} from '../hooks/useTelemetryData.js';
import {
  FIFTH_FLOOR_ROOMS,
  classifyRssi,
  classifySpeed,
  classifyManualQuality,
  manualQualityToIntensity,
  recordMatchesRoom,
  computeRoomAnalytics,
} from '../data/campusRooms.js';

describe('Telemetry Normalization Helpers (useTelemetryData)', () => {
  describe('normalizeRssiToIntensity', () => {
    it('maps -100 dBm (dead zone floor) to minimum 0.1 intensity', () => {
      expect(normalizeRssiToIntensity(-100)).toBe(0.1);
      expect(normalizeRssiToIntensity(-115)).toBe(0.1);
    });

    it('maps -30 dBm (max strong signal) to 1.0 intensity', () => {
      expect(normalizeRssiToIntensity(-30)).toBe(1.0);
      expect(normalizeRssiToIntensity(-20)).toBe(1.0);
    });

    it('maps midpoint -65 dBm accurately to 0.5', () => {
      expect(normalizeRssiToIntensity(-65)).toBe(0.5);
    });

    it('handles numeric strings and returns 0.1 fallback for invalid inputs', () => {
      expect(normalizeRssiToIntensity(null)).toBe(0.1);
      expect(normalizeRssiToIntensity(undefined)).toBe(0.1);
      expect(normalizeRssiToIntensity(NaN)).toBe(0.1);
      expect(normalizeRssiToIntensity('-60')).toBe(0.571);
      expect(normalizeRssiToIntensity('invalid')).toBe(0.1);
    });
  });

  describe('normalizeSpeedToIntensity', () => {
    it('maps 0 Mbps (dead zone / timeout) to minimum 0.1 intensity', () => {
      expect(normalizeSpeedToIntensity(0)).toBe(0.1);
      expect(normalizeSpeedToIntensity(-5)).toBe(0.1);
    });

    it('maps 50+ Mbps peak throughput to 1.0 intensity', () => {
      expect(normalizeSpeedToIntensity(50)).toBe(1.0);
      expect(normalizeSpeedToIntensity(120)).toBe(1.0);
    });

    it('maps 25 Mbps midpoint accurately to 0.5', () => {
      expect(normalizeSpeedToIntensity(25)).toBe(0.5);
    });

    it('returns 0.1 minimum fallback for invalid or missing speed inputs', () => {
      expect(normalizeSpeedToIntensity(null)).toBe(0.1);
      expect(normalizeSpeedToIntensity(undefined)).toBe(0.1);
      expect(normalizeSpeedToIntensity(NaN)).toBe(0.1);
    });
  });

  describe('extractCoordinates', () => {
    it('extracts coordinates from nested location, flat x/y, and arrays', () => {
      expect(extractCoordinates({ location: { x: 190, y: 150 } })).toEqual([150, 190]);
      expect(extractCoordinates({ x: 300, y: 400 })).toEqual([400, 300]);
      expect(extractCoordinates({ coordinates: [120, 450] })).toEqual([120, 450]);
      expect(extractCoordinates({})).toBeNull();
      expect(extractCoordinates(null)).toBeNull();
    });
  });
});

describe('Signal & Speed Classification Thresholds (campusRooms)', () => {
  describe('classifyRssi', () => {
    it('classifies RSSI dBm ranges per SRS §3.1.4 & §3.3.1', () => {
      expect(classifyRssi(-45).key).toBe('strong');
      expect(classifyRssi(-55).key).toBe('strong');
      expect(classifyRssi(-56).key).toBe('moderate');
      expect(classifyRssi(-70).key).toBe('moderate');
      expect(classifyRssi(-71).key).toBe('weak');
      expect(classifyRssi(-85).key).toBe('weak');
      expect(classifyRssi(-86).key).toBe('dead_zone');
      expect(classifyRssi(-95).key).toBe('dead_zone');
      expect(classifyRssi(null).key).toBe('no_data');
    });
  });

  describe('classifySpeed (Mbps)', () => {
    it('classifies download speed Mbps ranges accurately', () => {
      expect(classifySpeed(42.5).key).toBe('strong');
      expect(classifySpeed(25.0).key).toBe('strong');
      expect(classifySpeed(18.0).key).toBe('moderate');
      expect(classifySpeed(10.0).key).toBe('moderate');
      expect(classifySpeed(5.5).key).toBe('weak');
      expect(classifySpeed(2.0).key).toBe('weak');
      expect(classifySpeed(1.9).key).toBe('dead_zone');
      expect(classifySpeed(0).key).toBe('dead_zone');
      expect(classifySpeed(undefined).key).toBe('no_data');
    });
  });

  describe('Manual report quality helpers', () => {
    it('normalizes manual quality strings and maps heat intensities', () => {
      expect(classifyManualQuality('Dead Zone').key).toBe('dead_zone');
      expect(classifyManualQuality('STRONG').key).toBe('strong');
      expect(classifyManualQuality(null).key).toBe('no_data');
      expect(manualQualityToIntensity('strong')).toBe(0.95);
      expect(manualQualityToIntensity('dead_zone')).toBe(0.15);
    });
  });
});

describe('Room Aggregation & Dead Zone Detection (computeRoomAnalytics)', () => {
  const room501 = FIFTH_FLOOR_ROOMS.find((r) => r.id === 'room-501');
  const facultyLounge = FIFTH_FLOOR_ROOMS.find((r) => r.id === 'faculty-lounge');

  it('matches telemetry records to rooms by exact room name or SVG bounding box', () => {
    expect(recordMatchesRoom({ room: 'Room 501' }, room501)).toBe(true);
    expect(recordMatchesRoom({ x: 190, y: 150 }, room501)).toBe(true);
    expect(recordMatchesRoom({ x: 800, y: 600 }, room501)).toBe(false);
  });

  it('aggregates room RSSI, download Mbps, latency, link speed, and strongest BSSID', () => {
    const telemetry = [
      {
        room: 'Room 501',
        rssi: -52,
        downloadMbps: 44.0,
        latencyMs: 14,
        linkSpeedMbps: 433,
        bssid: 'AA:BB:CC:11:22:33',
        ssid: 'CIIT-5G',
      },
      {
        x: 200,
        y: 160,
        rssi: -58,
        downloadMbps: 36.0,
        latencyMs: 22,
        linkSpeedMbps: 300,
        bssid: 'AA:BB:CC:11:22:44',
        ssid: 'CIIT-2.4G',
      },
    ];

    const summary = computeRoomAnalytics(room501, telemetry, []);

    expect(summary.sampleCount).toBe(2);
    expect(summary.avgRssi).toBe(-55.0);
    expect(summary.avgDownloadMbps).toBe(40.0);
    expect(summary.avgLatencyMs).toBe(18);
    expect(summary.avgLinkSpeedMbps).toBe(367);
    expect(summary.strongestAp).toEqual({
      bssid: 'aa:bb:cc:11:22:33',
      ssid: 'CIIT-5G',
      rssi: -52,
      frequency: null,
    });
    expect(summary.condition.key).toBe('strong');
    expect(summary.isCongested).toBe(false);
  });

  it('detects RF dead zones (< -85 dBm) and throughput dead zones (< 2.0 Mbps)', () => {
    const deadZoneTelemetry = [
      { room: 'Faculty Lounge', rssi: -88, downloadMbps: 0.8, latencyMs: 320 },
      { room: 'Faculty Lounge', rssi: -92, downloadMbps: 1.2, latencyMs: 410 },
    ];

    const rssiView = computeRoomAnalytics(facultyLounge, deadZoneTelemetry, [], {
      metricMode: 'rssi',
    });
    expect(rssiView.avgRssi).toBe(-90.0);
    expect(rssiView.condition.key).toBe('dead_zone');
    expect(rssiView.rfCondition.key).toBe('dead_zone');
    expect(rssiView.speedCondition.key).toBe('dead_zone');

    const speedView = computeRoomAnalytics(facultyLounge, deadZoneTelemetry, [], {
      metricMode: 'speed',
    });
    expect(speedView.condition.key).toBe('dead_zone');
  });

  it('flags "Strong RF Signal, Slow Internet" congestion anomalies (PB15)', () => {
    const congestedTelemetry = [
      { room: 'Room 501', rssi: -54, downloadMbps: 2.4, latencyMs: 185 },
    ];

    const summary = computeRoomAnalytics(room501, congestedTelemetry, []);
    expect(summary.rfCondition.key).toBe('strong');
    expect(summary.speedCondition.key).toBe('weak');
    expect(summary.isCongested).toBe(true);
  });

  it('escalates room status to dead_zone when blending newer community dead-zone reports', () => {
    const telemetry = [{ room: 'Room 501', rssi: -62, downloadMbps: 20.0 }];
    const reports = [
      {
        room: 'Room 501',
        signalQuality: 'dead_zone',
        timestampIso: '2026-11-22T14:00:00Z',
      },
    ];

    const blended = computeRoomAnalytics(room501, telemetry, reports, {
      metricMode: 'rssi',
      blendManualReports: true,
    });
    expect(blended.condition.key).toBe('dead_zone');
  });
});