import { collection, doc, getDocs, serverTimestamp, writeBatch } from 'firebase/firestore';

export const BUILT_IN_FLOORS = [
  {
    id: 'campus-building-fl1',
    floorPlanId: 'campus-building-fl1',
    floorLabel: '1st Floor',
    floor: '1st Floor',
    name: 'CIIT Interweave - 1st Floor',
    label: 'CIIT Interweave - 1st Floor',
    building: 'Interweave',
    fileUrl: '/floor-plan-shell.svg',
    floorPlanUrl: '/floor-plan-shell.svg',
    imageUrl: '/floor-plan-shell.svg',
    width: 1000,
    height: 800,
    isBuiltIn: true,
  },
  {
    id: 'campus-building-fl2',
    floorPlanId: 'campus-building-fl2',
    floorLabel: '2nd Floor',
    floor: '2nd Floor',
    name: 'CIIT Interweave - 2nd Floor',
    label: 'CIIT Interweave - 2nd Floor',
    building: 'Interweave',
    fileUrl: '/floor-plan-shell.svg',
    floorPlanUrl: '/floor-plan-shell.svg',
    imageUrl: '/floor-plan-shell.svg',
    width: 1000,
    height: 800,
    isBuiltIn: true,
  },
  {
    id: 'campus-building-fl3',
    floorPlanId: 'campus-building-fl3',
    floorLabel: '3rd Floor',
    floor: '3rd Floor',
    name: 'CIIT Interweave - 3rd Floor',
    label: 'CIIT Interweave - 3rd Floor',
    building: 'Interweave',
    fileUrl: '/floor-plan-shell.svg',
    floorPlanUrl: '/floor-plan-shell.svg',
    imageUrl: '/floor-plan-shell.svg',
    width: 1000,
    height: 800,
    isBuiltIn: true,
  },
  {
    id: 'campus-building-fl4',
    floorPlanId: 'campus-building-fl4',
    floorLabel: '4th Floor',
    floor: '4th Floor',
    name: 'CIIT Interweave - 4th Floor',
    label: 'CIIT Interweave - 4th Floor',
    building: 'Interweave',
    fileUrl: '/floor-plan-shell.svg',
    floorPlanUrl: '/floor-plan-shell.svg',
    imageUrl: '/floor-plan-shell.svg',
    width: 1000,
    height: 800,
    isBuiltIn: true,
  },
  {
    id: 'campus-building-fl5',
    floorPlanId: 'campus-building-fl5',
    floorLabel: '5th Floor',
    floor: '5th Floor',
    name: 'CIIT Interweave - 5th Floor',
    label: 'CIIT Interweave - 5th Floor',
    building: 'Interweave',
    fileUrl: '/floor-plan-shell.svg',
    floorPlanUrl: '/floor-plan-shell.svg',
    imageUrl: '/floor-plan-shell.svg',
    width: 1000,
    height: 800,
    isBuiltIn: true,
  },
  {
    id: 'campus-building-fl6',
    floorPlanId: 'campus-building-fl6',
    floorLabel: '6th Floor',
    floor: '6th Floor',
    name: 'CIIT Interweave - 6th Floor',
    label: 'CIIT Interweave - 6th Floor',
    building: 'Interweave',
    fileUrl: '/floor-plan-shell.svg',
    floorPlanUrl: '/floor-plan-shell.svg',
    imageUrl: '/floor-plan-shell.svg',
    width: 1000,
    height: 800,
    isBuiltIn: true,
  },
  {
    id: 'campus-building-fl7',
    floorPlanId: 'campus-building-fl7',
    floorLabel: '7th Floor',
    floor: '7th Floor',
    name: 'CIIT Interweave - 7th Floor',
    label: 'CIIT Interweave - 7th Floor',
    building: 'Interweave',
    fileUrl: '/floor-plan-shell.svg',
    floorPlanUrl: '/floor-plan-shell.svg',
    imageUrl: '/floor-plan-shell.svg',
    width: 1000,
    height: 800,
    isBuiltIn: true,
  },
  {
    id: 'campus-building-fl8',
    floorPlanId: 'campus-building-fl8',
    floorLabel: '8th Floor/Bleachers',
    floor: '8th Floor/Bleachers',
    name: 'CIIT Interweave - 8th Floor/Bleachers',
    label: 'CIIT Interweave - 8th Floor/Bleachers',
    building: 'Interweave',
    fileUrl: '/floor-plan-shell.svg',
    floorPlanUrl: '/floor-plan-shell.svg',
    imageUrl: '/floor-plan-shell.svg',
    width: 1000,
    height: 800,
    isBuiltIn: true,
  },
];

function createRoom({ id, name, subtitle, floor, floorPlanId, left, top, width, height }) {
  return {
    id,
    name,
    subtitle,
    floor,
    floorPlanId,
    left,
    top,
    width,
    height,
    centerX: Math.round(left + width / 2),
    centerY: Math.round(top + height / 2),
  };
}

export const CAMPUS_ROOMS_BY_FLOOR = {
  'campus-building-fl1': [
    createRoom({
      id: 'fl1-garage',
      name: 'Garage',
      subtitle: 'Ground Floor Parking & Exterior Entry',
      floor: '1st Floor',
      floorPlanId: 'campus-building-fl1',
      left: 180,
      top: 140,
      width: 290,
      height: 630,
    }),
    createRoom({
      id: 'fl1-lobby',
      name: '1st Floor - Lobby',
      subtitle: 'Main Entrance & Security Concourse',
      floor: '1st Floor',
      floorPlanId: 'campus-building-fl1',
      left: 470,
      top: 140,
      width: 350,
      height: 630,
    }),
  ],
  'campus-building-fl2': [
    createRoom({
      id: 'fl2-reception',
      name: '2nd Floor - Reception',
      subtitle: 'Front Desk & Waiting Lounge',
      floor: '2nd Floor',
      floorPlanId: 'campus-building-fl2',
      left: 470,
      top: 450,
      width: 350,
      height: 320,
    }),
    createRoom({
      id: 'fl2-lib-right',
      name: '2nd Floor - Library Right Wing',
      subtitle: 'Main Reading & Study Area',
      floor: '2nd Floor',
      floorPlanId: 'campus-building-fl2',
      left: 535,
      top: 140,
      width: 285,
      height: 310,
    }),
    createRoom({
      id: 'fl2-lib-cubicle',
      name: '2nd Floor - Library (Private Cubicle)',
      subtitle: 'Individual Focus Study Pods',
      floor: '2nd Floor',
      floorPlanId: 'campus-building-fl2',
      left: 180,
      top: 450,
      width: 290,
      height: 320,
    }),
    createRoom({
      id: 'fl2-lib-left',
      name: '2nd Floor - Library Left Wing',
      subtitle: 'Archive & Quiet Study Wing',
      floor: '2nd Floor',
      floorPlanId: 'campus-building-fl2',
      left: 180,
      top: 140,
      width: 290,
      height: 310,
    }),
  ],
  'campus-building-fl3': [
    createRoom({
      id: 'fl3-datacenter-hall',
      name: '3rd Floor - Data Center and Bathroom Hallway',
      subtitle: 'Server Core & North Restroom Corridor',
      floor: '3rd Floor',
      floorPlanId: 'campus-building-fl3',
      left: 180,
      top: 140,
      width: 290,
      height: 310,
    }),
    createRoom({
      id: 'fl3-gaming',
      name: '3rd Floor - Gaming Area',
      subtitle: 'Student Recreation & Esports Lounge',
      floor: '3rd Floor',
      floorPlanId: 'campus-building-fl3',
      left: 535,
      top: 140,
      width: 285,
      height: 310,
    }),
    createRoom({
      id: 'fl3-meeting-hall',
      name: '3rd Floor - Meeting Rooms Hallway',
      subtitle: 'Conference & Collaboration Corridor',
      floor: '3rd Floor',
      floorPlanId: 'campus-building-fl3',
      left: 180,
      top: 450,
      width: 640,
      height: 320,
    }),
  ],
  'campus-building-fl4': [
    createRoom({
      id: 'fl4-room-401',
      name: 'Room 401',
      subtitle: 'Lecture Classroom 401',
      floor: '4th Floor',
      floorPlanId: 'campus-building-fl4',
      left: 180,
      top: 140,
      width: 290,
      height: 630,
    }),
    createRoom({
      id: 'fl4-room-402-403-hall',
      name: 'Room 402, 403 - Hallway',
      subtitle: 'Classrooms 402 & 403 Main Corridor',
      floor: '4th Floor',
      floorPlanId: 'campus-building-fl4',
      left: 470,
      top: 140,
      width: 350,
      height: 630,
    }),
  ],
  'campus-building-fl5': [
    createRoom({
      id: 'fl5-room-501-502',
      name: 'Room 501, 502',
      subtitle: 'Bottom Labs 501 & 502 (shared AP)',
      floor: '5th Floor',
      floorPlanId: 'campus-building-fl5',
      left: 180,
      top: 610,
      width: 640,
      height: 160,
    }),
    createRoom({
      id: 'fl5-room-503',
      name: 'Room 503',
      subtitle: 'Computer Laboratory (Lower-Middle Left)',
      floor: '5th Floor',
      floorPlanId: 'campus-building-fl5',
      left: 180,
      top: 410,
      width: 290,
      height: 200,
    }),
    createRoom({
      id: 'fl5-room-504',
      name: 'Room 504',
      subtitle: 'Lecture Room (Upper-Middle Left)',
      floor: '5th Floor',
      floorPlanId: 'campus-building-fl5',
      left: 180,
      top: 275,
      width: 290,
      height: 135,
    }),
    createRoom({
      id: 'fl5-room-505-506-507',
      name: 'Room 505, 506, 507',
      subtitle: 'Upper Rooms 505-507 (shared AP)',
      floor: '5th Floor',
      floorPlanId: 'campus-building-fl5',
      left: 180,
      top: 140,
      width: 640,
      height: 270,
    }),
  ],
  'campus-building-fl6': [
    createRoom({
      id: 'fl6-601-602',
      name: 'Room 601, 602',
      subtitle: 'Bottom Labs 601 & 602 (shared AP)',
      floor: '6th Floor',
      floorPlanId: 'campus-building-fl6',
      left: 180,
      top: 610,
      width: 640,
      height: 160,
    }),
    createRoom({
      id: 'fl6-603',
      name: 'Room 603',
      subtitle: 'Computer Laboratory 603 & Lobby Corridor',
      floor: '6th Floor',
      floorPlanId: 'campus-building-fl6',
      left: 180,
      top: 450,
      width: 290,
      height: 160,
    }),
    createRoom({
      id: 'fl6-604-605-606-607',
      name: 'Room 604, 605, 606, 607',
      subtitle: 'Upper West & Upper-Right Labs 604–607',
      floor: '6th Floor',
      floorPlanId: 'campus-building-fl6',
      left: 180,
      top: 140,
      width: 640,
      height: 270,
    }),
  ],
  'campus-building-fl7': [
    createRoom({
      id: 'fl7-right-side',
      name: '7th Floor - Right Side',
      subtitle: 'Gymnasium East Court',
      floor: '7th Floor',
      floorPlanId: 'campus-building-fl7',
      left: 180,
      top: 30,
      width: 480,
      height: 444,
    }),
    createRoom({
      id: 'fl7-facilities',
      name: '7th Floor - Facilities Department (left side)',
      subtitle: 'Campus Operations & Facilities Office',
      floor: '7th Floor',
      floorPlanId: 'campus-building-fl7',
      left: 180,
      top: 474,
      width: 640,
      height: 296,
    }),
    createRoom({
      id: 'fl7-bathroom-side',
      name: '7th Floor - Bathroom Side',
      subtitle: 'East Shower & Restroom Wing',
      floor: '7th Floor',
      floorPlanId: 'campus-building-fl7',
      left: 660,
      top: 30,
      width: 160,
      height: 400,
    }),
  ],
  'campus-building-fl8': [
    createRoom({
      id: 'fl8-bleachers',
      name: 'Bleachers - Right Side',
      subtitle: '8th Floor East Spectator Seating Zone',
      floor: '8th Floor/Bleachers',
      floorPlanId: 'campus-building-fl8',
      left: 688,
      top: 112,
      width: 132,
      height: 332,
    }),
  ],
};

export const ALL_CAMPUS_ROOMS = Object.values(CAMPUS_ROOMS_BY_FLOOR).flat();

const ROOM_BY_NAME = new Map(ALL_CAMPUS_ROOMS.map((room) => [room.name, room]));

export function getRoomsForFloorPlan(floorPlanId) {
  if (!floorPlanId || floorPlanId === 'all') {
    return ALL_CAMPUS_ROOMS;
  }
  return CAMPUS_ROOMS_BY_FLOOR[floorPlanId] || [];
}

// 18 unique Student_CIIT BSSIDs discovered across the 21 scouted rooms/zones
const RAW_ACCESS_POINTS = [
  {
    bssid: 'e6:62:79:54:0e:32',
    label: 'AP-GF-01 Garage & Exterior (2.4G)',
    floor: '1st Floor',
    floorPlanId: 'campus-building-fl1',
    room: 'Garage',
    frequency: 2437,
    peakRssi: -65,
  },
  {
    bssid: 'b2:29:48:df:a2:31',
    label: 'AP-1F-01 Main Lobby (5G)',
    floor: '1st Floor',
    floorPlanId: 'campus-building-fl1',
    room: '1st Floor - Lobby',
    frequency: 5180,
    peakRssi: -56,
  },
  {
    bssid: 'b2:29:48:f9:9f:41',
    label: 'AP-2F-01 Library Right Wing (5G)',
    floor: '2nd Floor',
    floorPlanId: 'campus-building-fl2',
    room: '2nd Floor - Library Right Wing',
    frequency: 5180,
    peakRssi: -56,
  },
  {
    bssid: 'e6:62:79:54:0e:33',
    label: 'AP-2F-02 Library Left Wing / Reception (5G)',
    floor: '2nd Floor',
    floorPlanId: 'campus-building-fl2',
    room: '2nd Floor - Reception',
    frequency: 5180,
    peakRssi: -66,
  },
  {
    bssid: 'de:d6:df:04:ab:a1',
    label: 'AP-3F-01 Data Center & Bathroom Hallway (5G)',
    floor: '3rd Floor',
    floorPlanId: 'campus-building-fl3',
    room: '3rd Floor - Data Center and Bathroom Hallway',
    frequency: 5180,
    peakRssi: -61,
  },
  {
    bssid: 'de:d6:df:0c:2b:e1',
    label: 'AP-3F-02 Meeting Rooms Hallway & Gaming Area (5G)',
    floor: '3rd Floor',
    floorPlanId: 'campus-building-fl3',
    room: '3rd Floor - Meeting Rooms Hallway',
    frequency: 5180,
    peakRssi: -51,
  },
  {
    bssid: 'de:d6:df:0c:2c:e1',
    label: 'AP-3F-04 Data Center / 5F Hallway (5G)',
    floor: '3rd Floor',
    floorPlanId: 'campus-building-fl3',
    room: '3rd Floor - Data Center and Bathroom Hallway',
    frequency: 5180,
    peakRssi: -62,
  },
  {
    bssid: '2a:36:26:dc:6b:f1',
    label: 'AP-3F-03 Data Center Aux (5G)',
    floor: '3rd Floor',
    floorPlanId: 'campus-building-fl3',
    room: '3rd Floor - Data Center and Bathroom Hallway',
    frequency: 5180,
    peakRssi: -78,
  },
  {
    bssid: 'de:d6:df:09:c1:21',
    label: 'AP-4F-01 Room 401 Lecture Wing (5G)',
    floor: '4th Floor',
    floorPlanId: 'campus-building-fl4',
    room: 'Room 401',
    frequency: 5180,
    peakRssi: -40,
  },
  {
    bssid: 'e2:d6:df:d0:a5:db',
    label: 'AP-4F-02 Room 402, 403 Hallway (5G)',
    floor: '4th Floor',
    floorPlanId: 'campus-building-fl4',
    room: 'Room 402, 403 - Hallway',
    frequency: 5180,
    peakRssi: -64,
  },
  {
    bssid: 'b2:29:48:f9:9f:21',
    label: 'AP-5F-01 Room 501, 502 (5G)',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    room: 'Room 501, 502',
    frequency: 5180,
    peakRssi: -48,
  },
  {
    bssid: 'de:d6:df:0c:2c:e0',
    label: 'AP-5F-02 Room 505, 506, 507 (2.4G)',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    room: 'Room 505, 506, 507',
    frequency: 2437,
    peakRssi: -64,
  },
  {
    bssid: 'b2:29:48:f9:9d:a1',
    label: 'AP-5F-03 Room 501, 502 Central (5G)',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    room: 'Room 501, 502',
    frequency: 5180,
    peakRssi: -67,
  },
  {
    bssid: 'de:d6:df:0c:2b:c1',
    label: 'AP-5F-04 Room 505, 506, 507 South Wing (5G)',
    floor: '5th Floor',
    floorPlanId: 'campus-building-fl5',
    room: 'Room 505, 506, 507',
    frequency: 5180,
    peakRssi: -71,
  },
  {
    bssid: 'de:d6:df:09:be:31',
    label: 'AP-6F-01 Room 601, 602 (5G)',
    floor: '6th Floor',
    floorPlanId: 'campus-building-fl6',
    room: 'Room 601, 602',
    frequency: 5180,
    peakRssi: -36,
  },
  {
    bssid: 'de:d6:df:09:be:41',
    label: 'AP-6F-02 Room 604, 605, 606, 607 Wing (5G)',
    floor: '6th Floor',
    floorPlanId: 'campus-building-fl6',
    room: 'Room 604, 605, 606, 607',
    frequency: 5180,
    peakRssi: -43,
  },
  {
    bssid: 'de:d6:df:04:ac:11',
    label: 'AP-6F-03 Room 604, 605, 606, 607 East (5G)',
    floor: '6th Floor',
    floorPlanId: 'campus-building-fl6',
    room: 'Room 604, 605, 606, 607',
    frequency: 5180,
    peakRssi: -58,
  },
  {
    bssid: 'b2:29:48:f9:9d:e1',
    label: 'AP-7F-01 7th Floor Gymnasium & Bleachers (5G)',
    floor: '7th Floor',
    floorPlanId: 'campus-building-fl7',
    room: '7th Floor - Right Side',
    frequency: 5180,
    peakRssi: -56,
  },
];

export const SCOUTED_STUDENT_ACCESS_POINTS = RAW_ACCESS_POINTS.map((ap) => {
  const roomModel = ROOM_BY_NAME.get(ap.room);
  return {
    id: ap.bssid,
    bssid: ap.bssid,
    ssid: 'Student_CIIT',
    label: ap.label,
    floor: ap.floor,
    floorPlanId: ap.floorPlanId,
    room: ap.room,
    status: 'active',
    frequency: ap.frequency,
    peakRssi: ap.peakRssi,
    x: roomModel?.centerX ?? 500,
    y: roomModel?.centerY ?? 400,
  };
});

// Deterministic subtle spread around room centers so co-located AP detections visualize cleanly
const POINT_OFFSETS = [
  [0, 0],
  [-36, -24],
  [38, -22],
  [-32, 28],
  [36, 26],
  [0, -42],
  [0, 42],
];

// [room, bssid, frequency, rssi, downloadMbps?, latencyMs?, linkSpeedMbps?]
const RAW_TELEMETRY_ROWS = [
  // 1st Floor & Grounds
  ['Garage', 'e6:62:79:54:0e:32', 2437, -66, 0.0, null, 325],
  ['Garage', 'b2:29:48:f9:9f:41', 5180, -71, 0.0, null, 325],
  ['Garage', 'e6:62:79:54:0e:33', 5180, -74, 0.0, null, 325],
  ['1st Floor - Lobby', 'b2:29:48:df:a2:31', 5180, -56, null, null, null],
  ['1st Floor - Lobby', 'b2:29:48:f9:9f:41', 5180, -70, null, null, null],
  ['1st Floor - Lobby', 'e6:62:79:54:0e:33', 5180, -77, null, null, null],

  // 2nd Floor
  ['2nd Floor - Reception', 'b2:29:48:f9:9f:41', 5180, -61, null, null, null],
  ['2nd Floor - Reception', 'de:d6:df:0c:2b:e1', 5180, -63, null, null, null],
  ['2nd Floor - Reception', 'e6:62:79:54:0e:32', 2437, -65, null, null, null],
  ['2nd Floor - Reception', 'e6:62:79:54:0e:33', 5180, -66, null, null, null],
  ['2nd Floor - Reception', 'e2:d6:df:d0:a5:db', 5180, -76, null, null, null],
  ['2nd Floor - Reception', 'de:d6:df:09:c1:21', 5180, -79, null, null, null],
  ['2nd Floor - Library Right Wing', 'b2:29:48:f9:9f:41', 5180, -56, null, null, null],
  ['2nd Floor - Library Right Wing', 'de:d6:df:0c:2b:e1', 5180, -72, null, null, null],
  ['2nd Floor - Library (Private Cubicle)', 'b2:29:48:f9:9f:41', 5180, -59, null, null, null],
  ['2nd Floor - Library (Private Cubicle)', 'de:d6:df:0c:2b:e1', 5180, -71, null, null, null],
  ['2nd Floor - Library (Private Cubicle)', 'b2:29:48:df:a2:31', 5180, -73, null, null, null],
  ['2nd Floor - Library (Private Cubicle)', 'e6:62:79:54:0e:33', 5180, -79, null, null, null],
  ['2nd Floor - Library Left Wing', 'e6:62:79:54:0e:33', 5180, -77, null, null, null],

  // 3rd Floor
  ['3rd Floor - Data Center and Bathroom Hallway', 'de:d6:df:04:ab:a1', 5180, -61, null, null, null],
  ['3rd Floor - Data Center and Bathroom Hallway', 'de:d6:df:0c:2c:e1', 5180, -62, null, null, null],
  ['3rd Floor - Data Center and Bathroom Hallway', 'de:d6:df:0c:2c:e0', 2437, -67, null, null, null],
  ['3rd Floor - Data Center and Bathroom Hallway', 'de:d6:df:0c:2b:e1', 5180, -67, null, null, null],
  ['3rd Floor - Data Center and Bathroom Hallway', 'e2:d6:df:d0:a5:db', 5180, -77, null, null, null],
  ['3rd Floor - Data Center and Bathroom Hallway', '2a:36:26:dc:6b:f1', 5180, -78, null, null, null],
  ['3rd Floor - Data Center and Bathroom Hallway', 'de:d6:df:09:c1:21', 5180, -84, null, null, null],
  ['3rd Floor - Gaming Area', 'de:d6:df:0c:2b:e1', 5180, -56, null, null, null],
  ['3rd Floor - Gaming Area', 'de:d6:df:09:c1:21', 5180, -60, null, null, null],
  ['3rd Floor - Gaming Area', 'de:d6:df:04:ab:a1', 5180, -65, null, null, null],
  ['3rd Floor - Gaming Area', 'e6:62:79:54:0e:33', 5180, -75, null, null, null],
  ['3rd Floor - Gaming Area', 'e2:d6:df:d0:a5:db', 5180, -76, null, null, null],
  ['3rd Floor - Meeting Rooms Hallway', 'de:d6:df:0c:2b:e1', 5180, -51, null, null, null],
  ['3rd Floor - Meeting Rooms Hallway', 'de:d6:df:09:c1:21', 5180, -66, null, null, null],
  ['3rd Floor - Meeting Rooms Hallway', 'de:d6:df:04:ab:a1', 5180, -70, null, null, null],
  ['3rd Floor - Meeting Rooms Hallway', 'e6:62:79:54:0e:32', 2437, -79, null, null, null],
  ['3rd Floor - Meeting Rooms Hallway', 'e6:62:79:54:0e:33', 5180, -79, null, null, null],

  // 4th Floor
  ['Room 401', 'de:d6:df:09:c1:21', 5180, -40, null, null, null],
  ['Room 401', 'e2:d6:df:d0:a5:db', 5180, -65, null, null, null],
  ['Room 401', 'e6:62:79:54:0e:32', 2437, -72, null, null, null],
  ['Room 401', 'de:d6:df:0c:2c:e0', 2437, -78, null, null, null],
  ['Room 401', 'e6:62:79:54:0e:33', 5180, -79, null, null, null],
  ['Room 401', 'b2:29:48:f9:9f:41', 5180, -82, null, null, null],
  ['Room 402, 403 - Hallway', 'de:d6:df:09:c1:21', 5180, -45, null, null, null],
  ['Room 402, 403 - Hallway', 'e2:d6:df:d0:a5:db', 5180, -64, null, null, null],
  ['Room 402, 403 - Hallway', 'e6:62:79:54:0e:32', 2437, -73, null, null, null],
  ['Room 402, 403 - Hallway', 'de:d6:df:0c:2c:e1', 5180, -75, null, null, null],
  ['Room 402, 403 - Hallway', 'b2:29:48:f9:9f:41', 5180, -82, null, null, null],

  // 5th Floor
  ['Room 501, 502', 'b2:29:48:f9:9f:21', 5180, -48, 1.7, 948, 390],
  ['Room 501, 502', 'b2:29:48:f9:9d:a1', 5180, -67, 1.7, 948, 390],
  ['Room 501, 502', 'de:d6:df:09:be:41', 5180, -77, 1.7, 948, 390],
  ['Room 501, 502', 'de:d6:df:0c:2b:c1', 5180, -81, 1.7, 948, 390],
  ['Room 505, 506, 507', 'b2:29:48:f9:9f:21', 5180, -60, null, null, null],
  ['Room 505, 506, 507', 'de:d6:df:0c:2c:e0', 2437, -64, null, null, null],
  ['Room 505, 506, 507', 'de:d6:df:09:be:41', 5180, -69, null, null, null],
  ['Room 505, 506, 507', 'b2:29:48:f9:9d:a1', 5180, -70, null, null, null],
  ['Room 505, 506, 507', 'de:d6:df:0c:2b:c1', 5180, -71, null, null, null],

  // 6th Floor
  ['Room 601, 602', 'de:d6:df:09:be:31', 5180, -36, null, null, null],
  ['Room 601, 602', 'de:d6:df:09:be:31', 5180, -51, null, null, null],
  ['Room 601, 602', 'b2:29:48:f9:9f:21', 5180, -67, null, null, null],
  ['Room 601, 602', 'de:d6:df:09:be:41', 5180, -70, null, null, null],
  ['Room 601, 602', 'b2:29:48:f9:9d:a1', 5180, -76, null, null, null],
  ['Room 601, 602', 'b2:29:48:f9:9d:e1', 5180, -83, null, null, null],
  ['Room 601, 602', 'de:d6:df:09:be:31', 5180, -48, null, null, null],
  ['Room 601, 602', 'b2:29:48:f9:9f:21', 5180, -59, null, null, null],
  ['Room 601, 602', 'de:d6:df:09:be:41', 5180, -78, null, null, null],
  ['Room 601, 602', 'de:d6:df:09:be:31', 5180, -56, null, null, null],
  ['Room 601, 602', 'b2:29:48:f9:9f:21', 5180, -69, null, null, null],
  ['Room 601, 602', 'de:d6:df:09:be:41', 5180, -81, null, null, null],
  ['Room 603', 'de:d6:df:09:be:31', 5180, -50, null, null, null],
  ['Room 603', 'de:d6:df:09:be:41', 5180, -62, null, null, null],
  ['Room 603', 'b2:29:48:f9:9f:21', 5180, -71, null, null, null],
  ['Room 603', 'b2:29:48:f9:9d:a1', 5180, -76, null, null, null],
  ['Room 604, 605, 606, 607', 'de:d6:df:09:be:41', 5180, -43, null, null, null],
  ['Room 604, 605, 606, 607', 'de:d6:df:04:ac:11', 5180, -58, null, null, null],
  ['Room 604, 605, 606, 607', 'de:d6:df:09:be:31', 5180, -61, null, null, null],
  ['Room 604, 605, 606, 607', 'b2:29:48:f9:9d:a1', 5180, -76, null, null, null],

  // 7th Floor
  ['7th Floor - Right Side', 'b2:29:48:f9:9d:e1', 5180, -56, 4.5, 519, 390],
  ['7th Floor - Right Side', 'de:d6:df:09:be:41', 5180, -82, 4.5, 519, 390],
  ['7th Floor - Facilities Department (left side)', 'b2:29:48:f9:9d:e1', 5180, -58, null, null, null],
  ['7th Floor - Bathroom Side', 'b2:29:48:f9:9d:e1', 5180, -64, 1.3, 1350, 292],

  // 8th Floor / Bleachers
  ['Bleachers - Right Side', 'b2:29:48:f9:9d:e1', 5180, -60, null, null, null],
];

const roomOccurrenceCounts = new Map();
const BASE_SURVEY_MS = Date.parse('2026-11-22T08:00:00.000Z');

export const SCOUTED_STUDENT_TELEMETRY = RAW_TELEMETRY_ROWS.map((row, index) => {
  const [roomName, bssid, frequency, rssi, downloadMbps, latencyMs, linkSpeedMbps] = row;
  const roomModel = ROOM_BY_NAME.get(roomName);
  const occurrence = roomOccurrenceCounts.get(roomName) || 0;
  roomOccurrenceCounts.set(roomName, occurrence + 1);

  const [dx, dy] = POINT_OFFSETS[occurrence % POINT_OFFSETS.length];
  const x = Math.max(
    roomModel.left + 8,
    Math.min(roomModel.left + roomModel.width - 8, roomModel.centerX + dx)
  );
  const y = Math.max(
    roomModel.top + 8,
    Math.min(roomModel.top + roomModel.height - 8, roomModel.centerY + dy)
  );
  const recordId = `scout-student-${String(index + 1).padStart(2, '0')}`;
  const timestampIso = new Date(BASE_SURVEY_MS + index * 60_000).toISOString();

  return {
    recordId,
    bssid,
    ssid: 'Student_CIIT',
    rssi,
    frequency,
    downloadMbps,
    latencyMs,
    linkSpeedMbps,
    campus: 'CIIT Interweave',
    floor: roomModel.floor,
    room: roomModel.name,
    floorPlanId: roomModel.floorPlanId,
    x,
    y,
    source: 'campus_site_survey',
    timestampIso,
  };
});

const LEGACY_ZONE_NAMES = new Set([
  'Room 501',
  'Room 502',
  'Room 505',
  'Room 506',
  'Room 507',
  'Room 501, 502 - Hallway',
  'Room 505, 507 - Hallway',
  'Room 601 - Inside',
  'Room 601, 602 - Hallway',
  'Room 602 - Inside',
  'Room 603 - Hallway (just outside the room)',
  'Room 604, 605, 606',
  'Room 607',
]);

/**
 * Batch-writes the complete scouted Student_CIIT campus dataset (18 Access Points and
 * room-by-room telemetry measurements across 7 floors) into Cloud Firestore.
 * Preserves any user-edited customZones in Firestore unless a floor still holds legacy
 * unmerged 5th/6th floor zone names.
 */
export async function seedScoutedCampusDataToFirestore(db) {
  if (!db) {
    throw new Error('Firestore database instance is not initialized.');
  }

  // Read existing floorPlans so we never overwrite custom zone edits made by the admin
  const existingZonesByFloor = new Map();
  try {
    const snap = await getDocs(collection(db, 'floorPlans'));
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const fpId = data?.floorPlanId || docSnap.id;
      if (Array.isArray(data?.customZones) && data.customZones.length > 0) {
        existingZonesByFloor.set(fpId, data.customZones);
      }
    });
  } catch {
    // Offline fallback
  }

  const batch = writeBatch(db);
  const activeRoomByName = new Map(ROOM_BY_NAME);

  for (const floor of BUILT_IN_FLOORS) {
    const fpId = floor.floorPlanId;
    const defaultZones = CAMPUS_ROOMS_BY_FLOOR[fpId] || [];
    let savedZones = existingZonesByFloor.get(fpId);

    // Strip Bleachers from 7th Floor saved customZones while keeping the admin's other 3 edited 7th-floor zones
    if (fpId === 'campus-building-fl7' && Array.isArray(savedZones)) {
      const filtered7th = savedZones.filter(
        (z) => !/bleachers/i.test(String(z?.name || ''))
      );
      if (filtered7th.length !== savedZones.length) {
        savedZones = filtered7th.length > 0 ? filtered7th : null;
        if (savedZones) {
          batch.set(
            doc(db, 'floorPlans', fpId),
            { customZones: savedZones, updatedAt: new Date().toISOString() },
            { merge: true }
          );
          if (typeof window !== 'undefined') {
            try {
              window.localStorage.setItem(`whms_floor_zones_${fpId}`, JSON.stringify(savedZones));
            } catch {
              // Ignore storage errors
            }
          }
        }
      }
    }

    const hasLegacyZone =
      Array.isArray(savedZones) &&
      savedZones.some((z) => LEGACY_ZONE_NAMES.has(String(z?.name || '').trim()));

    if (!savedZones || hasLegacyZone) {
      const fpRef = doc(db, 'floorPlans', fpId);
      batch.set(
        fpRef,
        {
          floorPlanId: fpId,
          building: 'Interweave',
          floor: floor.floorLabel,
          customZones: defaultZones,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(`whms_floor_zones_${fpId}`, JSON.stringify(defaultZones));
        } catch {
          // Ignore storage errors
        }
      }
      defaultZones.forEach((r) => activeRoomByName.set(r.name, r));
    } else {
      // Preserve the admin's custom zone edits and use their live coordinates for seeding
      savedZones.forEach((r) => {
        if (r?.name) activeRoomByName.set(r.name, r);
      });
    }
  }

  for (const ap of SCOUTED_STUDENT_ACCESS_POINTS) {
    const liveRoom = activeRoomByName.get(ap.room);
    const apRef = doc(db, 'access_points', ap.bssid);
    batch.set(
      apRef,
      {
        ...ap,
        x: liveRoom?.centerX ?? ap.x,
        y: liveRoom?.centerY ?? ap.y,
        updatedAt: new Date().toISOString(),
        seededAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  const seededOccurrenceCounts = new Map();
  for (const rec of SCOUTED_STUDENT_TELEMETRY) {
    const liveRoom = activeRoomByName.get(rec.room);
    const occurrence = seededOccurrenceCounts.get(rec.room) || 0;
    seededOccurrenceCounts.set(rec.room, occurrence + 1);
    const [dx, dy] = POINT_OFFSETS[occurrence % POINT_OFFSETS.length];

    const x = liveRoom
      ? Math.max(
          liveRoom.left + 8,
          Math.min(liveRoom.left + liveRoom.width - 8, (liveRoom.centerX ?? rec.x) + dx)
        )
      : rec.x;
    const y = liveRoom
      ? Math.max(
          liveRoom.top + 8,
          Math.min(liveRoom.top + liveRoom.height - 8, (liveRoom.centerY ?? rec.y) + dy)
        )
      : rec.y;

    const telRef = doc(db, 'telemetry', rec.recordId);
    batch.set(
      telRef,
      {
        ...rec,
        x,
        y,
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  await batch.commit();

  return {
    accessPointsCount: SCOUTED_STUDENT_ACCESS_POINTS.length,
    telemetryCount: SCOUTED_STUDENT_TELEMETRY.length,
  };
}
