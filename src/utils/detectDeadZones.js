/* PB08 Dead Zone Identification
 * Classifies rooms into two actionable IT categories:
 *  - RF Dead Zone: avg RSSI < -85 dBm, or repeated "dead_zone" community reports
 *    (remediation: move or add an Access Point)
 *  - Congested / No-Throughput Zone (PB15): RSSI >= -70 dBm but avg download < 2.0 Mbps
 *    (remediation: ISP/bandwidth or router channel review)
 */
export const RF_DEAD_ZONE = 'rf_dead_zone';
export const CONGESTED_ZONE = 'congested_no_throughput';

export const RF_DEAD_ZONE_RSSI_DBM = -85;
export const CONGESTED_MIN_RSSI_DBM = -70;
export const NO_THROUGHPUT_MBPS = 2.0;
export const REPEATED_REPORT_THRESHOLD = 2;

function isDeadZoneReport(report) {
  const quality = String(report?.signalQuality || report?.signal_quality || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '_');
  return quality === 'dead_zone';
}

/* Resolves an AP's SVG position: explicit x/y first, else the centre of its registered room. */
function resolveAccessPointPosition(accessPoint, roomsByName) {
  if (typeof accessPoint.x === 'number' && typeof accessPoint.y === 'number') {
    return { x: accessPoint.x, y: accessPoint.y };
  }
  const room = roomsByName.get(accessPoint.room);
  return room ? { x: room.centerX, y: room.centerY } : null;
}

/* Returns the closest registered AP (PB09) on the room's floor, or null. */
export function getNearestAccessPoint(room, accessPoints = [], rooms = []) {
  if (!room) return null;
  const roomsByName = new Map((rooms || []).map((item) => [item.name, item]));
  const roomX = Number(room.centerX);
  const roomY = Number(room.centerY);
  if (!Number.isFinite(roomX) || !Number.isFinite(roomY)) return null;

  let best = null;
  for (const accessPoint of accessPoints || []) {
    if (!accessPoint) continue;
    if (accessPoint.floorPlanId && room.floorPlanId && accessPoint.floorPlanId !== room.floorPlanId) {
      continue;
    }
    const position = resolveAccessPointPosition(accessPoint, roomsByName);
    if (!position) continue;
    const distance = Math.hypot(position.x - roomX, position.y - roomY);
    if (!best || distance < best.distance) best = { accessPoint, distance };
  }
  return best;
}

/* Evaluates per-room analytics (from computeRoomAnalytics) and returns only the flagged rooms,
 * most severe first. */
export function detectDeadZones(roomAnalyticsList = [], accessPoints = [], rooms = []) {
  return (roomAnalyticsList || [])
    .map((analytics) => {
      const { avgRssi, avgDownloadMbps } = analytics;
      const deadZoneReportCount = (analytics.manualReports || []).filter(isDeadZoneReport).length;

      const isRfDeadZone =
        (typeof avgRssi === 'number' && avgRssi < RF_DEAD_ZONE_RSSI_DBM) ||
        deadZoneReportCount >= REPEATED_REPORT_THRESHOLD;
      const isCongested =
        typeof avgRssi === 'number' &&
        avgRssi >= CONGESTED_MIN_RSSI_DBM &&
        typeof avgDownloadMbps === 'number' &&
        avgDownloadMbps < NO_THROUGHPUT_MBPS;

      if (!isRfDeadZone && !isCongested) return null;

      const categories = [];
      if (isRfDeadZone) categories.push(RF_DEAD_ZONE);
      if (isCongested) categories.push(CONGESTED_ZONE);

      const nearest = getNearestAccessPoint(analytics.room, accessPoints, rooms);
      return {
        ...analytics,
        deadZoneReportCount,
        categories,
        isRfDeadZone,
        isCongested,
        nearestAccessPoint: nearest?.accessPoint || null,
        nearestAccessPointDistance: nearest ? Math.round(nearest.distance) : null,
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      // RF dead zones first, then weakest signal first.
      if (a.isRfDeadZone !== b.isRfDeadZone) return a.isRfDeadZone ? -1 : 1;
      return (a.avgRssi ?? 0) - (b.avgRssi ?? 0);
    });
}
