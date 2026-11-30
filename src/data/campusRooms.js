/* Shared Campus Room Spatial Model & Signal Strength Thresholds
Matches whms_mobile (lib/models/campus_room.dart) and CIIT Interweave SVG floor plans (1000 x 800).
 */

import {
  BUILT_IN_FLOORS,
  CAMPUS_ROOMS_BY_FLOOR,
  ALL_CAMPUS_ROOMS,
  getRoomsForFloorPlan,
  SCOUTED_STUDENT_ACCESS_POINTS,
  SCOUTED_STUDENT_TELEMETRY,
  seedScoutedCampusDataToFirestore,
} from './scoutedCampusData.js';

export {
  BUILT_IN_FLOORS,
  CAMPUS_ROOMS_BY_FLOOR,
  ALL_CAMPUS_ROOMS,
  getRoomsForFloorPlan,
  SCOUTED_STUDENT_ACCESS_POINTS,
  SCOUTED_STUDENT_TELEMETRY,
  seedScoutedCampusDataToFirestore,
};

export const FLOOR_PLAN_HEIGHT = 800;
export const FLOOR_PLAN_WIDTH = 1000;

/* Legacy 5th Floor reference layout (1000 x 800 coordinate space) retained for utility compatibility. */
export const FIFTH_FLOOR_ROOMS = [
  {
    id: "room-501",
    name: "Room 501",
    subtitle: "Lecture Hall (50 seats)",
    floor: "5th Floor",
    floorPlanId: "campus-building-fl5",
    left: 40,
    top: 40,
    width: 300,
    height: 220,
    centerX: 190,
    centerY: 150,
  },
  {
    id: "server-noc",
    name: "Server & Network NOC",
    subtitle: "Primary Distribution Frame",
    floor: "5th Floor",
    floorPlanId: "campus-building-fl5",
    left: 40,
    top: 260,
    width: 300,
    height: 240,
    centerX: 190,
    centerY: 380,
  },
  {
    id: "computer-lab-1",
    name: "Computer Lab 1",
    subtitle: "High Density Workstations",
    floor: "5th Floor",
    floorPlanId: "campus-building-fl5",
    left: 40,
    top: 500,
    width: 300,
    height: 260,
    centerX: 190,
    centerY: 630,
  },
  {
    id: "main-corridor",
    name: "Main Corridor",
    subtitle: "Central Walkway",
    floor: "5th Floor",
    floorPlanId: "campus-building-fl5",
    left: 340,
    top: 40,
    width: 120,
    height: 720,
    centerX: 400,
    centerY: 400,
  },
  {
    id: "computer-lab-2",
    name: "Computer Lab 2 & Innovation Hub",
    subtitle: "Testing & Robotics Studio",
    floor: "5th Floor",
    floorPlanId: "campus-building-fl5",
    left: 460,
    top: 40,
    width: 500,
    height: 340,
    centerX: 710,
    centerY: 210,
  },
  {
    id: "faculty-lounge",
    name: "Faculty Lounge",
    subtitle: "Staff Workstations",
    floor: "5th Floor",
    floorPlanId: "campus-building-fl5",
    left: 460,
    top: 380,
    width: 250,
    height: 380,
    centerX: 585,
    centerY: 570,
  },
  {
    id: "conference-502",
    name: "Conference 502",
    subtitle: "Executive Meeting Room",
    floor: "5th Floor",
    floorPlanId: "campus-building-fl5",
    left: 710,
    top: 380,
    width: 250,
    height: 380,
    centerX: 835,
    centerY: 570,
  },
];

export function svgYToLeafletLat(svgY, floorHeight = FLOOR_PLAN_HEIGHT) {
  return floorHeight - svgY;
}

/* Converts an SVG room bounding box { left, top, width, height }
into Leaflet L.CRS.Simple bounds [[southLat, westLng], [northLat, eastLng]].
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

/* Shared Signal Strength Metadata (SRS §3.1.4 & §3.3.1)
 - Strong (Green #22c55e): >= -55 dBm
 - Moderate (Yellow #eab308): -70 dBm to -56 dBm
 - Weak (Orange #f97316): -85 dBm to -71 dBm
 - Dead Zone / Very Weak (Red #ef4444): < -85 dBm */

export const SIGNAL_CONDITIONS = {
  strong: {
    key: "strong",
    label: "Strong",
    color: "#16a34a",
    bgColor: "var(--cond-strong-bg)",
    textColor: "var(--cond-strong-text)",
    borderColor: "var(--cond-strong-border)",
    rangeText: ">= -55 dBm",
  },
  moderate: {
    key: "moderate",
    label: "Moderate",
    color: "#f59e0b",
    bgColor: "var(--cond-moderate-bg)",
    textColor: "var(--cond-moderate-text)",
    borderColor: "var(--cond-moderate-border)",
    rangeText: "-70 to -56 dBm",
  },
  weak: {
    key: "weak",
    label: "Weak",
    color: "#ea580c",
    bgColor: "var(--cond-weak-bg)",
    textColor: "var(--cond-weak-text)",
    borderColor: "var(--cond-weak-border)",
    rangeText: "-85 to -71 dBm",
  },
  dead_zone: {
    key: "dead_zone",
    label: "Dead Zone",
    color: "#dc2626",
    bgColor: "var(--cond-dead-bg)",
    textColor: "var(--cond-dead-text)",
    borderColor: "var(--cond-dead-border)",
    rangeText: "< -85 dBm",
  },
  no_data: {
    key: "no_data",
    label: "No Data",
    color: "#94a3b8",
    bgColor: "var(--cond-nodata-bg)",
    textColor: "var(--cond-nodata-text)",
    borderColor: "var(--cond-nodata-border)",
    rangeText: "Unscanned",
  },
};

export const SPEED_CONDITIONS = {
  strong: {
    key: "strong",
    label: "Fast",
    color: "#16a34a",
    bgColor: "var(--cond-strong-bg)",
    textColor: "var(--cond-strong-text)",
    borderColor: "var(--cond-strong-border)",
    rangeText: ">= 25.0 Mbps",
  },
  moderate: {
    key: "moderate",
    label: "Moderate",
    color: "#f59e0b",
    bgColor: "var(--cond-moderate-bg)",
    textColor: "var(--cond-moderate-text)",
    borderColor: "var(--cond-moderate-border)",
    rangeText: "10.0 - 24.9 Mbps",
  },
  weak: {
    key: "weak",
    label: "Slow / Congested",
    color: "#ea580c",
    bgColor: "var(--cond-weak-bg)",
    textColor: "var(--cond-weak-text)",
    borderColor: "var(--cond-weak-border)",
    rangeText: "2.0 - 9.9 Mbps",
  },
  dead_zone: {
    key: "dead_zone",
    label: "No Throughput",
    color: "#dc2626",
    bgColor: "var(--cond-dead-bg)",
    textColor: "var(--cond-dead-text)",
    borderColor: "var(--cond-dead-border)",
    rangeText: "< 2.0 Mbps",
  },
  no_data: {
    key: "no_data",
    label: "No Data",
    color: "#94a3b8",
    bgColor: "var(--cond-nodata-bg)",
    textColor: "var(--cond-nodata-text)",
    borderColor: "var(--cond-nodata-border)",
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
 */
export function classifyRssi(rssi) {
  if (typeof rssi !== "number" || isNaN(rssi)) {
    return SIGNAL_CONDITIONS.no_data;
  }
  if (rssi >= -55) return SIGNAL_CONDITIONS.strong;
  if (rssi >= -70) return SIGNAL_CONDITIONS.moderate;
  if (rssi >= -85) return SIGNAL_CONDITIONS.weak;
  return SIGNAL_CONDITIONS.dead_zone;
}

/* Normalizes a manual report signal quality string into a shared signal condition object
 */
export function classifyManualQuality(quality) {
  if (!quality || typeof quality !== "string") {
    return SIGNAL_CONDITIONS.no_data;
  }
  const normalized = quality.toLowerCase().trim().replace(/\s+/g, "_");
  return SIGNAL_CONDITIONS[normalized] || SIGNAL_CONDITIONS.no_data;
}

/* Checks if a record belongs to a given room by room name (or room aliases) or SVG (x, y) bounding box
 */
export function recordMatchesRoom(record, room) {
  if (!record || !room) return false;
  if (typeof record.room === "string" && record.room.trim() !== "") {
    const recRoom = record.room.trim().toLowerCase();
    if (recRoom === room.name.toLowerCase()) return true;
    if (
      Array.isArray(room.aliases) &&
      room.aliases.some((alias) => String(alias).trim().toLowerCase() === recRoom)
    ) {
      return true;
    }
    // Legacy alias compatibility for merged 5th and 6th floor zones
    if (
      room.name === "Room 604, 605, 606, 607" &&
      (recRoom === "room 604, 605, 606" || recRoom === "room 607")
    ) {
      return true;
    }
    if (
      room.name === "Room 501, 502" &&
      (recRoom === "room 501, 502 - hallway" || recRoom === "room 501" || recRoom === "room 502")
    ) {
      return true;
    }
    if (
      room.name === "Room 505, 506, 507" &&
      (recRoom === "room 505, 507 - hallway" || recRoom === "room 505, 506, 507 - hallway")
    ) {
      return true;
    }
    if (
      room.name === "Room 601, 602" &&
      (recRoom === "room 601, 602 - hallway" ||
        recRoom === "room 601 - inside" ||
        recRoom === "room 602 - inside")
    ) {
      return true;
    }
    if (
      room.name === "Room 603" &&
      recRoom === "room 603 - hallway (just outside the room)"
    ) {
      return true;
    }
    return false;
  }
  const x = typeof record.x === "number" ? record.x : record.longitude;
  const y = typeof record.y === "number" ? record.y : record.latitude;
  if (typeof x === "number" && typeof y === "number") {
    return (
      x >= room.left &&
      x <= room.left + room.width &&
      y >= room.top &&
      y <= room.top + room.height
    );
  }
  return false;
}

/* Computes comprehensive room telemetry & manual report analytics for a given room
 */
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

  const validRssiRecords = roomTelemetry.filter(
    (rec) => typeof rec.rssi === "number" && !isNaN(rec.rssi),
  );
  const validSpeedRecords = roomTelemetry.filter(
    (rec) => typeof rec.downloadMbps === "number" && !isNaN(rec.downloadMbps),
  );

  const sampleCount = validRssiRecords.length;
  const avgRssi =
    sampleCount > 0
      ? Number(
          (
            validRssiRecords.reduce((sum, rec) => sum + rec.rssi, 0) /
            sampleCount
          ).toFixed(1),
        )
      : null;

  const avgDownloadMbps =
    validSpeedRecords.length > 0
      ? Number(
          (
            validSpeedRecords.reduce((sum, rec) => sum + rec.downloadMbps, 0) /
            validSpeedRecords.length
          ).toFixed(1),
        )
      : null;

  const validLatencyRecords = roomTelemetry.filter(
    (rec) =>
      (typeof rec.latencyMs === "number" && !isNaN(rec.latencyMs)) ||
      (typeof rec.pingMs === "number" && !isNaN(rec.pingMs)),
  );
  const avgLatencyMs =
    validLatencyRecords.length > 0
      ? Math.round(
          validLatencyRecords.reduce(
            (sum, rec) => sum + (rec.latencyMs ?? rec.pingMs),
            0,
          ) / validLatencyRecords.length,
        )
      : null;

  const validLinkSpeedRecords = roomTelemetry.filter(
    (rec) => typeof rec.linkSpeedMbps === "number" && !isNaN(rec.linkSpeedMbps),
  );
  const avgLinkSpeedMbps =
    validLinkSpeedRecords.length > 0
      ? Math.round(
          validLinkSpeedRecords.reduce(
            (sum, rec) => sum + rec.linkSpeedMbps,
            0,
          ) / validLinkSpeedRecords.length,
        )
      : null;

  // Identify strongest detected BSSID & SSID in the room
  let strongestAp = null;
  for (const rec of validRssiRecords) {
    if (!rec.bssid) continue;
    if (!strongestAp || rec.rssi > strongestAp.rssi) {
      strongestAp = {
        bssid: String(rec.bssid).toLowerCase(),
        ssid: rec.ssid || "CIIT-WiFi",
        rssi: rec.rssi,
        frequency: rec.frequency || null,
      };
    }
  }

  // Sort manual reports newest first
  const sortedReports = [...roomReports].sort((a, b) => {
    const timeA = a.timestampIso
      ? Date.parse(a.timestampIso)
      : a.timestamp?.seconds * 1000 || 0;
    const timeB = b.timestampIso
      ? Date.parse(b.timestampIso)
      : b.timestamp?.seconds * 1000 || 0;
    return timeB - timeA;
  });

  // Individual RF signal and throughput speed conditions
  let rfCondition = SIGNAL_CONDITIONS.no_data;
  if (avgRssi !== null) {
    rfCondition = classifyRssi(avgRssi);
  } else if (sortedReports.length > 0) {
    const latestQuality =
      sortedReports[0].signalQuality || sortedReports[0].signal_quality;
    rfCondition = classifyManualQuality(latestQuality);
  }

  const speedCondition = classifySpeed(avgDownloadMbps);

  // Determine overall condition based on active metricMode + manual report blending
  let condition =
    metricMode === "speed"
      ? SPEED_CONDITIONS.no_data
      : SIGNAL_CONDITIONS.no_data;

  if (metricMode === "speed" && avgDownloadMbps !== null) {
    condition = speedCondition;
  } else if (metricMode === "rssi" && avgRssi !== null) {
    condition = rfCondition;
  } else if (sortedReports.length > 0) {
    const latestQuality =
      sortedReports[0].signalQuality || sortedReports[0].signal_quality;
    condition = classifyManualQuality(latestQuality);
  }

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

  // Detect "Strong RF Signal, Slow Internet" congestion anomaly
  const isCongested =
    avgRssi !== null &&
    avgRssi >= -68 &&
    avgDownloadMbps !== null &&
    avgDownloadMbps < 5.0;

  return {
    room,
    sampleCount,
    avgRssi,
    avgDownloadMbps,
    avgLatencyMs,
    avgLinkSpeedMbps,
    strongestAp,
    manualReports: sortedReports,
    condition,
    rfCondition,
    speedCondition,
    isCongested,
  };
}