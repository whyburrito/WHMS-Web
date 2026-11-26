import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { AdminOnlyGate } from './AuthGuards';
import useAccessPoints from '../hooks/useAccessPoints';
import useTelemetryData from '../hooks/useTelemetryData';
import { db } from '../firebaseConfig';
import {
  ALL_CAMPUS_ROOMS,
  BUILT_IN_FLOORS,
  CAMPUS_ROOMS_BY_FLOOR,
  seedScoutedCampusDataToFirestore,
} from '../data/campusRooms';

const STATUS_OPTIONS = ['active', 'inactive', 'faulty'];
const DEFAULT_FLOORS = BUILT_IN_FLOORS.map((floor) => ({
  id: floor.floorPlanId,
  label: floor.floorLabel,
  rooms: CAMPUS_ROOMS_BY_FLOOR[floor.floorPlanId] || [],
}));
const DEFAULT_FLOOR_PLAN_ID =
  DEFAULT_FLOORS.find((floor) => floor.id === 'campus-building-fl6')?.id || DEFAULT_FLOORS[0].id;
const DISCOVERED_COLUMNS = ['BSSID', 'SSID', 'Strongest room', 'Strongest RSSI', 'Seen in', 'Registration', 'Actions'];
const REGISTERED_COLUMNS = ['Label', 'BSSID', 'SSID', 'Floor', 'Room', 'Status', 'Actions'];

const normalizeBssid = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const pillClass = (status) => `ap-pill ap-pill--${STATUS_OPTIONS.includes(status) ? status : 'inactive'}`;

function loadLocalFloorZones(floorPlanId) {
  if (!floorPlanId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`whms_floor_zones_${floorPlanId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function discoverBssids(records, allRooms = ALL_CAMPUS_ROOMS) {
  const byBssid = new Map();
  const findRoomInList = (roomName) =>
    allRooms.find((room) => room.name.toLowerCase() === String(roomName || '').trim().toLowerCase());

  records.forEach((record) => {
    const bssid = normalizeBssid(record.bssid || record.BSSID || record.macAddress);
    const rawRoom =
      record.room || record.roomName || record.room_name || record.location?.room || record.location?.roomName;
    const room = typeof rawRoom === 'string' ? rawRoom.trim() : '';
    const rssi = Number(record.rssi);

    if (!bssid || !room || !Number.isFinite(rssi)) return;

    const entry = byBssid.get(bssid) || {
      bssid,
      rssi: -Infinity,
      room: '',
      ssid: '',
      floorPlanId: '',
      rooms: new Set(),
    };
    entry.rooms.add(room);
    if (rssi > entry.rssi) {
      entry.rssi = rssi;
      entry.room = room;
      entry.ssid = record.ssid || record.SSID || entry.ssid;
      entry.floorPlanId = record.floorPlanId || findRoomInList(room)?.floorPlanId || entry.floorPlanId;
    }
    byBssid.set(bssid, entry);
  });

  return [...byBssid.values()]
    .map(({ rooms, ...entry }) => ({ ...entry, roomCount: rooms.size }))
    .sort((a, b) => a.room.localeCompare(b.room, undefined, { numeric: true }) || b.rssi - a.rssi);
}

function Field({ label, children }) {
  return (
    <label className="ap-field">
      {label}
      {children}
    </label>
  );
}

function TableCard({ title, subtitle, columns, isEmpty, emptyMessage, children }) {
  return (
    <div className="ap-card">
      <div className="ap-card-header">
        <h3 className="ap-card-title">{title}</h3>
        <p className="ap-card-subtitle">{subtitle}</p>
      </div>

      {isEmpty ? (
        <div className="ap-card-body">
          <div className="ap-empty-box">{emptyMessage}</div>
        </div>
      ) : (
        <div className="ap-table-scroll">
          <table className="ap-table">
            <thead>
              <tr>
                {columns.map((heading) => (
                  <th key={heading} className="ap-th">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{children}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AccessPointForm({ editing, setEditing, floors, findFloor, findRoom, onSave, onCancel }) {
  const update = (field) => (event) => setEditing({ ...editing, [field]: event.target.value });
  const floor = findFloor(editing.floorPlanId);
  const floorRooms = floor?.rooms || [];
  const hasCustomRoom = Boolean(
    editing.room && !floorRooms.some((room) => room.name === editing.room)
  );

  const changeFloor = (event) => setEditing({ ...editing, floorPlanId: event.target.value, room: '', x: '', y: '' });
  const changeRoom = (event) => {
    const room = findRoom(editing.floorPlanId, event.target.value);
    setEditing({
      ...editing,
      room: event.target.value,
      x: room?.centerX ?? '',
      y: room?.centerY ?? '',
    });
  };

  return (
    <form onSubmit={onSave} className="ap-card ap-card--form">
      <h3 className="ap-card-title">
        {editing.isRegistered ? 'Edit registered access point' : 'Register access point'}
      </h3>
      <p className="ap-card-subtitle">
        Choose a floor and room to place this access point on the map. Its position is set to the room center.
      </p>

      <div className="ap-form-grid">
        <Field label="Hardware label">
          <input
            className="ap-input"
            required
            placeholder="e.g. AP-6F-01 Room 601, 602 Hallway (5G)"
            value={editing.label}
            onChange={update('label')}
          />
        </Field>
        <Field label="BSSID">
          <input
            className={`ap-input ${editing.isManualCreate ? '' : 'ap-input--bssid'}`}
            readOnly={!editing.isManualCreate}
            required
            placeholder="e.g. de:d6:df:09:be:31"
            style={editing.isManualCreate ? { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' } : undefined}
            value={editing.bssid}
            onChange={editing.isManualCreate ? update('bssid') : undefined}
          />
        </Field>
        <Field label="SSID">
          <input
            className="ap-input"
            placeholder="e.g. Student_CIIT"
            value={editing.ssid}
            onChange={update('ssid')}
          />
        </Field>
        <Field label="Floor">
          <select className="ap-input" required value={editing.floorPlanId} onChange={changeFloor}>
            {floors.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Room">
          <select className="ap-input" required value={editing.room} onChange={changeRoom}>
            <option value="">Select room</option>
            {hasCustomRoom && <option value={editing.room}>{editing.room}</option>}
            {floorRooms.map((room) => (
              <option key={room.id} value={room.name}>
                {room.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select className="ap-input" value={editing.status} onChange={update('status')}>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="ap-form-actions">
        <button type="button" onClick={onCancel} className="ap-btn ap-btn--secondary">
          Cancel
        </button>
        <button type="submit" className="ap-btn ap-btn--primary">
          Save access point
        </button>
      </div>
    </form>
  );
}

export function AccessPointManager({ sampleTelemetryRecords = [] }) {
  const { accessPoints, loading, error, addAccessPoint, updateAccessPoint, deleteAccessPoint } =
    useAccessPoints();
  const { telemetryRecords, loading: telemetryLoading } = useTelemetryData({
    collectionName: 'telemetry',
    floorPlanId: null,
    maxPoints: null,
  });

  const [editing, setEditing] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const [showSampleData, setShowSampleData] = useState(sampleTelemetryRecords.length > 0);
  const [firestoreZonesByFloor, setFirestoreZonesByFloor] = useState({});

  // Sync live customZones from Firestore floorPlans collection so the Room dropdown
  // matches any room zone edits or renames made in the Heat Map Room Inspector
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'floorPlans'),
      (snapshot) => {
        const next = {};
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          const fpId = data?.floorPlanId || docSnap.id;
          if (Array.isArray(data?.customZones)) {
            next[fpId] = data.customZones;
          } else if (data?.customZones === null) {
            next[fpId] = null;
          }
        });
        setFirestoreZonesByFloor(next);
      },
      () => {
        // Ignore read/offline fallback cleanly
      }
    );
    return () => unsubscribe();
  }, []);

  const floors = useMemo(() => {
    return BUILT_IN_FLOORS.map((floor) => {
      const fpId = floor.floorPlanId;
      const firestoreZones = firestoreZonesByFloor[fpId];
      const localZones = firestoreZones === undefined ? loadLocalFloorZones(fpId) : null;
      const builtInRooms = CAMPUS_ROOMS_BY_FLOOR[fpId] || [];
      const rooms = Array.isArray(firestoreZones)
        ? firestoreZones
        : Array.isArray(localZones)
          ? localZones
          : builtInRooms;
      return {
        id: fpId,
        label: floor.floorLabel,
        rooms,
      };
    });
  }, [firestoreZonesByFloor]);

  const allActiveRooms = useMemo(() => floors.flatMap((f) => f.rooms), [floors]);
  const findFloor = (floorPlanId) => floors.find((floor) => floor.id === floorPlanId);
  const findRoom = (floorPlanId, roomName) =>
    findFloor(floorPlanId)?.rooms.find((room) => room.name === roomName);
  const findRoomAnywhere = (roomName) =>
    allActiveRooms.find(
      (room) => room.name.toLowerCase() === String(roomName || '').trim().toLowerCase()
    ) ||
    ALL_CAMPUS_ROOMS.find(
      (room) => room.name.toLowerCase() === String(roomName || '').trim().toLowerCase()
    );
  const floorLabel = (floorPlanId) => findFloor(floorPlanId)?.label || floorPlanId || '—';

  const discoveries = useMemo(
    () =>
      discoverBssids(
        showSampleData ? [...telemetryRecords, ...sampleTelemetryRecords] : telemetryRecords,
        allActiveRooms
      ),
    [showSampleData, telemetryRecords, sampleTelemetryRecords, allActiveRooms]
  );

  const registeredByBssid = useMemo(
    () => new Map(accessPoints.map((point) => [normalizeBssid(point.bssid || point.id), point])),
    [accessPoints]
  );

  const discoveredRows = useMemo(
    () => discoveries.map((discovery) => ({ ...discovery, registered: registeredByBssid.get(discovery.bssid) || null })),
    [discoveries, registeredByBssid]
  );

  const unassignedCount = discoveredRows.filter((row) => !row.registered).length;
  const displayedError = error?.message || actionError;

  const openEditor = (accessPoint, discovery = null) => {
    const source = accessPoint || discovery;
    const room = source?.room || '';
    const inferredFloorId =
      accessPoint?.floorPlanId ||
      discovery?.floorPlanId ||
      findRoomAnywhere(room)?.floorPlanId ||
      DEFAULT_FLOOR_PLAN_ID;
    const roomModel = findRoom(inferredFloorId, room);

    setEditing({
      isRegistered: Boolean(accessPoint),
      isManualCreate: false,
      bssid: normalizeBssid(source?.bssid || source?.id),
      label: accessPoint?.label || '',
      ssid: accessPoint?.ssid ?? discovery?.ssid ?? 'Student_CIIT',
      floorPlanId: inferredFloorId,
      room,
      status: accessPoint?.status || 'active',
      x: accessPoint?.x ?? roomModel?.centerX ?? '',
      y: accessPoint?.y ?? roomModel?.centerY ?? '',
    });
    setActionError(null);
    setActionSuccess(null);
  };

  const openManualCreator = () => {
    setEditing({
      isRegistered: false,
      isManualCreate: true,
      bssid: '',
      label: '',
      ssid: 'Student_CIIT',
      floorPlanId: DEFAULT_FLOOR_PLAN_ID,
      room: '',
      status: 'active',
      x: '',
      y: '',
    });
    setActionError(null);
    setActionSuccess(null);
  };

  const closeEditor = () => setEditing(null);

  const toPayload = (draft) => {
    const roomModel = findRoom(draft.floorPlanId, draft.room);
    const floorModel = findFloor(draft.floorPlanId);
    const x = Number(draft.x);
    const y = Number(draft.y);
    return {
      bssid: normalizeBssid(draft.bssid),
      label: draft.label,
      ssid: draft.ssid || '',
      floor: floorModel?.label || '',
      floorPlanId: draft.floorPlanId,
      room: draft.room,
      status: draft.status,
      x: draft.x !== '' && Number.isFinite(x) ? x : roomModel?.centerX,
      y: draft.y !== '' && Number.isFinite(y) ? y : roomModel?.centerY,
    };
  };

  const handleSave = async (event) => {
    event.preventDefault();
    try {
      setActionError(null);
      setActionSuccess(null);
      const payload = toPayload(editing);
      await (editing.isRegistered ? updateAccessPoint : addAccessPoint)(payload);
      setActionSuccess(`Saved access point ${payload.label || payload.bssid} (${payload.room}).`);
      closeEditor();
    } catch (saveError) {
      console.error('Failed to save access point:', saveError);
      setActionError(saveError.message);
    }
  };

  const handleDelete = async (accessPoint) => {
    if (!window.confirm(`Delete ${accessPoint.label || accessPoint.bssid}?`)) return;
    try {
      setActionError(null);
      setActionSuccess(null);
      await deleteAccessPoint(accessPoint.bssid);
      if (editing?.bssid === normalizeBssid(accessPoint.bssid)) closeEditor();
    } catch (deleteError) {
      console.error('Failed to delete access point:', deleteError);
      setActionError(deleteError.message);
    }
  };

  const handleSeedScoutedData = async () => {
    try {
      setSeeding(true);
      setActionError(null);
      setActionSuccess(null);
      const { accessPointsCount, telemetryCount } = await seedScoutedCampusDataToFirestore(db);
      setActionSuccess(
        `Successfully synced ${accessPointsCount} Student_CIIT Access Points and ${telemetryCount} scouted room telemetry measurements across 7 floors to Cloud Firestore.`
      );
    } catch (seedError) {
      console.error('Failed to sync scouted Student_CIIT dataset:', seedError);
      setActionError(seedError.message || 'Failed to sync campus survey data to Firestore.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <AdminOnlyGate featureName="Access Point Registry & Room Assignment">
      <section className="ap-page">
        <header className="ap-header">
          <div className="ap-header-text">
            <div className="ap-title-row">
              <h1 className="ap-title">Access Point Registry &amp; Room Assignment</h1>
              <span className="ap-badge">ADMIN &amp; IT ONLY</span>
            </div>
            <p className="ap-subtitle">
              Register routers manually or from field surveys, assign them to campus floors and rooms, and monitor operational status.
            </p>
          </div>
          <Link to="/dashboard" className="ap-btn ap-btn--lg ap-btn--secondary">
            ← Back to dashboard
          </Link>
        </header>

        <div className="ap-toolbar">
          <div className="ap-toolbar-group">
            <span>
              <strong>Discovered:</strong> {discoveries.length}
            </span>
            <span>|</span>
            <span>
              <strong>Registered:</strong> {accessPoints.length}
            </span>
            <span>|</span>
            <span>
              <strong>Unassigned:</strong> {unassignedCount}
            </span>
          </div>

          <div className="ap-toolbar-group">
            <button
              type="button"
              onClick={openManualCreator}
              className="ap-btn ap-btn--lg ap-btn--primary"
            >
              + Register Access Point Manually
            </button>

            <button
              type="button"
              onClick={handleSeedScoutedData}
              disabled={seeding}
              className="ap-btn ap-btn--lg ap-btn--secondary"
              style={{
                backgroundColor: '#0f766e',
                color: '#ffffff',
                borderColor: '#0f766e',
                cursor: seeding ? 'not-allowed' : 'pointer',
                opacity: seeding ? 0.7 : 1,
              }}
            >
              {seeding
                ? 'Syncing Student_CIIT Data...'
                : 'Sync Scouted Student_CIIT Data to Firestore'}
            </button>

            {sampleTelemetryRecords.length > 0 && (
              <button
                type="button"
                onClick={() => setShowSampleData((prev) => !prev)}
                className={`ap-btn ap-btn--lg ${showSampleData ? 'ap-btn--primary' : 'ap-btn--secondary'}`}
              >
                {showSampleData ? '✓ Campus Survey Data On' : 'Show Campus Survey Data'}
              </button>
            )}
          </div>
        </div>

        {displayedError && <div className="ap-error-box">{displayedError}</div>}

        {actionSuccess && (
          <div
            role="status"
            style={{
              padding: '10px 14px',
              backgroundColor: '#dcfce7',
              border: '1px solid #16a34a',
              color: '#166534',
              borderRadius: '4px',
              fontSize: '13px',
              fontWeight: 500,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <span>{actionSuccess}</span>
            <button
              type="button"
              onClick={() => setActionSuccess(null)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'inherit',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>
        )}

        {editing && (
          <AccessPointForm
            editing={editing}
            setEditing={setEditing}
            floors={floors}
            findFloor={findFloor}
            findRoom={findRoom}
            onSave={handleSave}
            onCancel={closeEditor}
          />
        )}

        {loading || telemetryLoading ? (
          <p className="ap-loading">Loading access points and discoveries...</p>
        ) : (
          <>
            {/* Discovered BSSIDs */}
            <TableCard
              title="Discovered BSSIDs"
              subtitle="Each BSSID is shown in the room where it recorded its strongest signal."
              columns={DISCOVERED_COLUMNS}
              isEmpty={discoveredRows.length === 0}
              emptyMessage="No BSSID discoveries are available yet. Scan rooms with the mobile app to populate this list."
            >
              {discoveredRows.map((row) => (
                <tr key={row.bssid}>
                  <td className="ap-td">
                    <code className="ap-bssid-badge">{row.bssid}</code>
                  </td>
                  <td className="ap-td">{row.ssid || '—'}</td>
                  <td className="ap-td">{row.room}</td>
                  <td className="ap-td ap-td--strong">{row.rssi} dBm</td>
                  <td className="ap-td">
                    {row.roomCount} {row.roomCount === 1 ? 'room' : 'rooms'}
                  </td>
                  <td className="ap-td">
                    {row.registered ? (
                      <strong className="ap-td--strong">{row.registered.label || 'Unnamed'}</strong>
                    ) : (
                      <span className="ap-pill ap-pill--unregistered">NOT REGISTERED</span>
                    )}
                  </td>
                  <td className="ap-td ap-td--actions">
                    <button
                      type="button"
                      onClick={() => openEditor(row.registered, row)}
                      className={`ap-btn ${row.registered ? 'ap-btn--secondary' : 'ap-btn--primary'}`}
                    >
                      {row.registered ? 'Edit AP' : 'Assign / Register AP'}
                    </button>
                  </td>
                </tr>
              ))}
            </TableCard>

            {/* Registered access points */}
            <TableCard
              title="Registered access points"
              subtitle="Update an access point's details or status. Active access points appear on the floor plan."
              columns={REGISTERED_COLUMNS}
              isEmpty={accessPoints.length === 0}
              emptyMessage="No access points are registered yet. Use “Assign / Register AP” above to add one."
            >
              {accessPoints.map((accessPoint) => {
                const status = accessPoint.status || 'active';
                return (
                  <tr key={accessPoint.id || accessPoint.bssid}>
                    <td className="ap-td ap-td--strong">{accessPoint.label || 'Unnamed'}</td>
                    <td className="ap-td">
                      <code className="ap-bssid-badge">{accessPoint.bssid}</code>
                    </td>
                    <td className="ap-td">{accessPoint.ssid || '—'}</td>
                    <td className="ap-td">{floorLabel(accessPoint.floorPlanId)}</td>
                    <td className="ap-td">{accessPoint.room || 'Unassigned'}</td>
                    <td className="ap-td">
                      <span className={pillClass(status)}>{status.toUpperCase()}</span>
                    </td>
                    <td className="ap-td ap-td--actions">
                      <div className="ap-action-group">
                        <button type="button" onClick={() => openEditor(accessPoint)} className="ap-btn ap-btn--primary">
                          Edit
                        </button>
                        <button type="button" onClick={() => handleDelete(accessPoint)} className="ap-btn ap-btn--danger">
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </TableCard>
          </>
        )}
      </section>
    </AdminOnlyGate>
  );
}

export default AccessPointManager;