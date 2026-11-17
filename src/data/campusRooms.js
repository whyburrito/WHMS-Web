/**
 * Shared Campus Room Spatial Model, Signal Strength (dBm) & Internet Speed (Mbps) Thresholds
 * Matches whms_mobile (lib/models/campus_room.dart) and public/sample-floor-plan.svg (1000 x 800).
 */

export const FLOOR_PLAN_HEIGHT = 800;
export const FLOOR_PLAN_WIDTH = 1000;

export const BUILT_IN_FLOORS = [
  {
    floorLabel: '4th Floor',
    floorPlanId: 'campus-building-fl4',
    floorPlanUrl: '/sample-floor-plan.svg',
  },
  {
    floorLabel: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    floorPlanUrl: '/sample-floor-plan.svg',
  },
  {
    floorLabel: '6th Floor',
    floorPlanId: 'campus-building-fl6',
    floorPlanUrl: '/sample-floor-plan.svg',
  },
];

/**
 * 5th Floor Rooms matching public/sample-floor-plan.svg (1000 x 800 coordinate space).
 * Note: left/top/centerX/centerY use top-down SVG coordinates (0..1000 X, 0..800 Y).
 */
export const FIFTH_FLOOR_ROOMS = [
  {
    id: 'room-501',
    name: 'Room 501',
    subtitle: 'Lecture Hall (50 seats)',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    left: 40,
    top: 40,
    width: 300,
    height: 220,
    centerX: 190,
    centerY: 150,
  },
  {
    id: 'server-noc',
    name: 'Server & Network NOC',
    subtitle: 'Primary Distribution Frame',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    left: 40,
    top: 260,
    width: 300,
    height: 240,
    centerX: 190,
    centerY: 380,
  },
  {
    id: 'computer-lab-1',
    name: 'Computer Lab 1',
    subtitle: 'High Density Workstations',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    left: 40,
    top: 500,
    width: 300,
    height: 260,
    centerX: 190,
    centerY: 630,
  },
  {
    id: 'main-corridor',
    name: 'Main Corridor',
    subtitle: 'Central Walkway',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    left: 340,
    top: 40,
    width: 120,
    height: 720,
    centerX: 400,
    centerY: 400,
  },
  {
    id: 'computer-lab-2',
    name: 'Computer Lab 2 & Innovation Hub',
    subtitle: 'Testing & Robotics Studio',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    left: 460,
    top: 40,
    width: 500,
    height: 340,
    centerX: 710,
    centerY: 210,
  },
  {
    id: 'faculty-lounge',
    name: 'Faculty Lounge',
    subtitle: 'Staff Workstations',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    left: 460,
    top: 380,
    width: 250,
    height: 380,
    centerX: 585,
    centerY: 570,
  },
  {
    id: 'conference-502',
    name: 'Conference 502',
    subtitle: 'Executive Meeting Room',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    left: 710,
    top: 380,
    width: 250,
    height: 380,
    centerX: 835,
    centerY: 570,
  },
];

<<<<<<< Updated upstream
/**
 * Converts a top-down SVG Y coordinate (0 at top, floorHeight at bottom)
 * into Leaflet L.CRS.Simple latitude (0 at bottom, floorHeight at top).
 */
=======
>>>>>>> Stashed changes
export function svgYToLeafletLat(svgY, floorHeight = FLOOR_PLAN_HEIGHT) {
  return floorHeight - svgY;
}

/**
 * Converts an SVG room bounding box { left, top, width, height }
 * into Leaflet L.CRS.Simple bounds [[southLat, westLng], [northLat, eastLng]].
 */
export function roomToLeafletBounds(room, floorHeight = FLOOR_PLAN_HEIGHT) {
  const southLat = floorHeight - (room.top + room.height);
  const northLat = floorHeight - room.top;
  const westLng = room.left;
  const eastLng = room.left + room.width;
  return [
    [southLat, westLng],
    [northLat, eastLng],
  ];
}

/**
 * Shared RF Signal Strength Metadata (SRS §3.1.4 & §3.3.1)
 * - Strong (Green #22c55e): >= -55 dBm
 * - Moderate (Yellow #eab308): -70 dBm to -56 dBm
 * - Weak (Orange #f97316): -85 dBm to -71 dBm
 * - Dead Zone / Very Weak (Red #ef4444): < -85 dBm
 */
export const SIGNAL_CONDITIONS = {
  strong: {
    key: 'strong',
    label: 'Strong',
    color: '#22c55e',
    bgColor: '#dcfce7',
    textColor: '#15803d',
    borderColor: '#16a34a',
    rangeText: '>= -55 dBm',
  },
  moderate: {
    key: 'moderate',
    label: 'Moderate',
    color: '#eab308',
    bgColor: '#fef9c3',
    textColor: '#a16207',
    borderColor: '#ca8a04',
    rangeText: '-70 to -56 dBm',
  },
  weak: {
    key: 'weak',
    label: 'Weak',
    color: '#f97316',
    bgColor: '#ffedd5',
    textColor: '#c2410c',
    borderColor: '#ea580c',
    rangeText: '-85 to -71 dBm',
  },
  dead_zone: {
    key: 'dead_zone',
    label: 'Dead Zone',
    color: '#ef4444',
    bgColor: '#fee2e2',
    textColor: '#b91c1c',
    borderColor: '#dc2626',
    rangeText: '< -85 dBm',
  },
  no_data: {
    key: 'no_data',
    label: 'No Data',
    color: '#94a3b8',
    bgColor: '#f1f5f9',
    textColor: '#475569',
    borderColor: '#64748b',
    rangeText: 'Unscanned',
  },
};

<<<<<<< Updated upstream
/**
 * Shared Internet Speed Metadata (PB15 & PB07)
 * - Fast (Green #22c55e): >= 25.0 Mbps
 * - Moderate (Yellow #eab308): 10.0 to 24.9 Mbps
 * - Slow / Congested (Orange #f97316): 2.0 to 9.9 Mbps
 * - Dead / Unusable (Red #ef4444): < 2.0 Mbps (or 0.0 Mbps offline timeout)
 */
export const SPEED_CONDITIONS = {
  fast: {
    key: 'fast',
    label: 'Fast',
    color: '#22c55e',
    bgColor: '#dcfce7',
    textColor: '#15803d',
    borderColor: '#16a34a',
    rangeText: '>= 25 Mbps',
  },
  moderate: {
    key: 'moderate',
    label: 'Moderate',
    color: '#eab308',
    bgColor: '#fef9c3',
    textColor: '#a16207',
    borderColor: '#ca8a04',
    rangeText: '10–24.9 Mbps',
  },
  slow: {
    key: 'slow',
    label: 'Slow / Congested',
    color: '#f97316',
    bgColor: '#ffedd5',
    textColor: '#c2410c',
    borderColor: '#ea580c',
    rangeText: '2–9.9 Mbps',
  },
  dead_zone: {
    key: 'dead_zone',
    label: 'No Throughput',
    color: '#ef4444',
    bgColor: '#fee2e2',
    textColor: '#b91c1c',
    borderColor: '#dc2626',
    rangeText: '< 2 Mbps',
  },
  no_data: {
    key: 'no_data',
    label: 'No Speed Test',
    color: '#94a3b8',
    bgColor: '#f1f5f9',
    textColor: '#475569',
    borderColor: '#64748b',
    rangeText: 'Untested',
  },
};

/**
 * Classifies an RSSI value (dBm) into a shared signal condition object
=======
export const SPEED_CONDITIONS = {
  strong: {
    key: "strong",
    label: "Fast",
    color: "#22c55e",
    bgColor: "#dcfce7",
    textColor: "#15803d",
    borderColor: "#16a34a",
    rangeText: ">= 25.0 Mbps",
  },
  moderate: {
    key: "moderate",
    label: "Moderate",
    color: "#eab308",
    bgColor: "#fef9c3",
    textColor: "#a16207",
    borderColor: "#ca8a04",
    rangeText: "10.0 - 24.9 Mbps",
  },
  weak: {
    key: "weak",
    label: "Slow / Congested",
    color: "#f97316",
    bgColor: "#ffedd5",
    textColor: "#c2410c",
    borderColor: "#ea580c",
    rangeText: "2.0 - 9.9 Mbps",
  },
  dead_zone: {
    key: "dead_zone",
    label: "No Throughput",
    color: "#ef4444",
    bgColor: "#fee2e2",
    textColor: "#b91c1c",
    borderColor: "#dc2626",
    rangeText: "< 2.0 Mbps",
  },
  no_data: {
    key: "no_data",
    label: "No Data",
    color: "#94a3b8",
    bgColor: "#f1f5f9",
    textColor: "#475569",
    borderColor: "#64748b",
    rangeText: "Unscanned",
  },
};

export function classifySpeed(mbps) {
  if (typeof mbps !== "number" || isNaN(mbps)) {
    return SPEED_CONDITIONS.no_data;
  }
  if (mbps >= 25.0) return SPEED_CONDITIONS.strong;
  if (mbps >= 10.0) return SPEED_CONDITIONS.moderate;
  if (mbps >= 2.0) return SPEED_CONDITIONS.weak;
  return SPEED_CONDITIONS.dead_zone;
}

/**
 * Maps manual report quality strings to Leaflet.heat intensity (0.1 - 1.0)
 * matching DEFAULT_HEAT_GRADIENT in HeatMapDashboard.jsx
 */
export function manualQualityToIntensity(quality) {
  const normalized = String(quality || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "_");
  switch (normalized) {
    case "strong":
      return 0.95;
    case "moderate":
      return 0.6;
    case "weak":
      return 0.35;
    case "dead_zone":
      return 0.15;
    default:
      return 0.5;
  }
}

/* Classifies an RSSI value (dBm) into a shared signal condition object
>>>>>>> Stashed changes
 */
export function classifyRssi(rssi) {
  if (typeof rssi !== 'number' || isNaN(rssi)) {
    return SIGNAL_CONDITIONS.no_data;
  }
  if (rssi >= -55) return SIGNAL_CONDITIONS.strong;
  if (rssi >= -70) return SIGNAL_CONDITIONS.moderate;
  if (rssi >= -85) return SIGNAL_CONDITIONS.weak;
  return SIGNAL_CONDITIONS.dead_zone;
}

/**
 * Classifies a Download Speed value (Mbps) into a shared speed condition object (PB15)
 */
export function classifySpeedMbps(mbps) {
  if (typeof mbps !== 'number' || isNaN(mbps)) {
    return SPEED_CONDITIONS.no_data;
  }
  if (mbps >= 25) return SPEED_CONDITIONS.fast;
  if (mbps >= 10) return SPEED_CONDITIONS.moderate;
  if (mbps >= 2) return SPEED_CONDITIONS.slow;
  return SPEED_CONDITIONS.dead_zone;
}

/**
 * Normalizes a manual report signal quality string into a shared signal condition object
 */
export function classifyManualQuality(quality) {
  if (!quality || typeof quality !== 'string') {
    return SIGNAL_CONDITIONS.no_data;
  }
<<<<<<< Updated upstream
  const normalized = quality.toLowerCase().trim().replace(/\s+/g, '_');
  return SIGNAL_CONDITIONS[normalized] || SIGNAL_CONDITIONS.no_data;
}

/**
 * Checks if a record belongs to a given room by room name or SVG (x, y) bounding box
=======
  const normalized = quality.toLowerCase().trim().replace(/\s+/g, "_");
  return SIGNAL_CONDITIONS[normalized] || SIGNAL_CONDITIONS.no_data;
}

/* Checks if a record belongs to a given room by room name or SVG (x, y) bounding box
>>>>>>> Stashed changes
 */
export function recordMatchesRoom(record, room) {
  if (!record || !room) return false;
  if (typeof record.room === 'string' && record.room.trim().toLowerCase() === room.name.toLowerCase()) {
    return true;
  }
  const x = typeof record.x === 'number' ? record.x : record.longitude;
  const y = typeof record.y === 'number' ? record.y : record.latitude;
  if (typeof x === 'number' && typeof y === 'number') {
    return (
      x >= room.left &&
      x <= room.left + room.width &&
      y >= room.top &&
      y <= room.top + room.height
    );
  }
  return false;
}

/**
 * Computes comprehensive room telemetry (RSSI dBm + Speed Mbps + Ping ms) & manual report analytics
 */
<<<<<<< Updated upstream
export function computeRoomAnalytics(room, telemetryRecords = [], manualReports = []) {
  const roomTelemetry = telemetryRecords.filter((rec) => recordMatchesRoom(rec, room));
  const roomReports = manualReports.filter((rep) => recordMatchesRoom(rep, room));
=======
export function computeRoomAnalytics(
  room,
  telemetryRecords = [],
  manualReports = [],
  options = {},
) {
  const { metricMode = "rssi", blendManualReports = false } = options;

  const roomTelemetry = telemetryRecords.filter((rec) =>
    recordMatchesRoom(rec, room),
  );
  const roomReports = manualReports.filter((rep) =>
    recordMatchesRoom(rep, room),
  );
>>>>>>> Stashed changes

  const validRssiRecords = roomTelemetry.filter(
    (rec) => typeof rec.rssi === 'number' && !isNaN(rec.rssi)
  );
  const validSpeedRecords = roomTelemetry.filter(
    (rec) => typeof rec.downloadMbps === "number" && !isNaN(rec.downloadMbps),
  );

  const sampleCount = validRssiRecords.length;
  const avgRssi =
    sampleCount > 0
      ? Number(
          (
            validRssiRecords.reduce((sum, rec) => sum + rec.rssi, 0) / sampleCount
          ).toFixed(1)
        )
      : null;

<<<<<<< Updated upstream
  // Compute Speed & Latency Metrics (PB15)
  const validSpeedRecords = roomTelemetry.filter(
    (rec) => typeof rec.downloadMbps === 'number' && !isNaN(rec.downloadMbps)
  );
  const speedSampleCount = validSpeedRecords.length;
  const avgDownloadMbps =
    speedSampleCount > 0
      ? Number(
          (
            validSpeedRecords.reduce((sum, rec) => sum + rec.downloadMbps, 0) /
            speedSampleCount
          ).toFixed(1)
        )
      : null;

  const validLatencyRecords = roomTelemetry.filter(
    (rec) =>
      (typeof rec.latencyMs === 'number' && !isNaN(rec.latencyMs)) ||
      (typeof rec.pingMs === 'number' && !isNaN(rec.pingMs))
  );
  const avgLatencyMs =
    validLatencyRecords.length > 0
      ? Math.round(
          validLatencyRecords.reduce(
            (sum, rec) => sum + (rec.latencyMs ?? rec.pingMs),
            0
          ) / validLatencyRecords.length
        )
      : null;

  const validLinkSpeedRecords = roomTelemetry.filter(
    (rec) => typeof rec.linkSpeedMbps === 'number' && !isNaN(rec.linkSpeedMbps)
  );
  const avgLinkSpeedMbps =
    validLinkSpeedRecords.length > 0
      ? Math.round(
          validLinkSpeedRecords.reduce((sum, rec) => sum + rec.linkSpeedMbps, 0) /
            validLinkSpeedRecords.length
=======
  const avgDownloadMbps =
    validSpeedRecords.length > 0
      ? Number(
          (
            validSpeedRecords.reduce((sum, rec) => sum + rec.downloadMbps, 0) /
            validSpeedRecords.length
          ).toFixed(1),
>>>>>>> Stashed changes
        )
      : null;

  // Identify strongest detected BSSID & SSID in the room
  let strongestAp = null;
  for (const rec of validRssiRecords) {
    if (!rec.bssid) continue;
    if (!strongestAp || rec.rssi > strongestAp.rssi) {
      strongestAp = {
        bssid: String(rec.bssid).toLowerCase(),
        ssid: rec.ssid || 'CIIT-WiFi',
        rssi: rec.rssi,
        frequency: rec.frequency || null,
      };
    }
  }

  // Sort manual reports newest first
  const sortedReports = [...roomReports].sort((a, b) => {
    const timeA = a.timestampIso ? Date.parse(a.timestampIso) : a.timestamp?.seconds * 1000 || 0;
    const timeB = b.timestampIso ? Date.parse(b.timestampIso) : b.timestamp?.seconds * 1000 || 0;
    return timeB - timeA;
  });

<<<<<<< Updated upstream
  // Determine overall RF signal condition
  let condition = SIGNAL_CONDITIONS.no_data;
  if (avgRssi !== null) {
=======
  // Determine overall condition based on active metricMode + manual report blending
  let condition =
    metricMode === "speed"
      ? SPEED_CONDITIONS.no_data
      : SIGNAL_CONDITIONS.no_data;

  if (metricMode === "speed" && avgDownloadMbps !== null) {
    condition = classifySpeed(avgDownloadMbps);
  } else if (metricMode === "rssi" && avgRssi !== null) {
>>>>>>> Stashed changes
    condition = classifyRssi(avgRssi);
  } else if (sortedReports.length > 0) {
    const latestQuality = sortedReports[0].signalQuality || sortedReports[0].signal_quality;
    condition = classifyManualQuality(latestQuality);
  }

<<<<<<< Updated upstream
  // Determine Internet Speed condition (PB15)
  const speedCondition = classifySpeedMbps(avgDownloadMbps);

  // Detect "Strong RF Signal, Slow Internet" congestion anomaly
  const isCongested =
    avgRssi !== null &&
    avgRssi >= -68 &&
    avgDownloadMbps !== null &&
    avgDownloadMbps < 5.0;
=======
  // When blending manual reports, surface community-reported dead/weak zones
  if (blendManualReports && sortedReports.length > 0) {
    const latestQuality =
      sortedReports[0].signalQuality || sortedReports[0].signal_quality;
    const reportCond = classifyManualQuality(latestQuality);
    const severityRank = {
      no_data: 0,
      strong: 1,
      moderate: 2,
      weak: 3,
      dead_zone: 4,
    };

    if (
      (severityRank[reportCond.key] || 0) > (severityRank[condition.key] || 0)
    ) {
      condition = reportCond;
    }
  }
>>>>>>> Stashed changes

  return {
    room,
    sampleCount,
    avgRssi,
<<<<<<< Updated upstream
    speedSampleCount,
    avgDownloadMbps,
    avgLatencyMs,
    avgLinkSpeedMbps,
=======
    avgDownloadMbps,
>>>>>>> Stashed changes
    strongestAp,
    manualReports: sortedReports,
    condition,
    speedCondition,
    isCongested,
  };
}