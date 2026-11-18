import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AdminOnlyGate } from './AuthGuards';
import useAccessPoints from '../hooks/useAccessPoints';
import useTelemetryData from '../hooks/useTelemetryData';
import { FIFTH_FLOOR_ROOMS } from '../data/campusRooms';

const STATUS_OPTIONS = ['active', 'inactive', 'faulty'];
const FLOORS = [
  {
    id: 'campus-building-fl5',
    label: FIFTH_FLOOR_ROOMS[0]?.floor || '5th Floor',
    rooms: FIFTH_FLOOR_ROOMS,
  },
];
const DEFAULT_FLOOR_PLAN_ID = FLOORS[0].id;
const DISCOVERED_COLUMNS = ['BSSID', 'SSID', 'Strongest room', 'Strongest RSSI', 'Seen in', 'Registration', 'Actions'];
const REGISTERED_COLUMNS = ['Label', 'BSSID', 'SSID', 'Floor', 'Room', 'Status', 'Actions'];

const normalizeBssid = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const findFloor = (floorPlanId) => FLOORS.find((floor) => floor.id === floorPlanId);
const findRoom = (floorPlanId, roomName) => findFloor(floorPlanId)?.rooms.find((room) => room.name === roomName);
const floorLabel = (floorPlanId) => findFloor(floorPlanId)?.label || floorPlanId || '—';
const pillClass = (status) => `ap-pill ap-pill--${STATUS_OPTIONS.includes(status) ? status : 'inactive'}`;

function discoverBssids(records) {
  const byBssid = new Map();

  records.forEach((record) => {
    const bssid = normalizeBssid(record.bssid || record.BSSID || record.macAddress);
    const rawRoom =
      record.room || record.roomName || record.room_name || record.location?.room || record.location?.roomName;
    const room = typeof rawRoom === 'string' ? rawRoom.trim() : '';
    const rssi = Number(record.rssi);

    if (!bssid || !room || !Number.isFinite(rssi)) return;

    const entry = byBssid.get(bssid) || { bssid, rssi: -Infinity, room: '', ssid: '', rooms: new Set() };
    entry.rooms.add(room);
    if (rssi > entry.rssi) {
      entry.rssi = rssi;
      entry.room = room;
      entry.ssid = record.ssid || record.SSID || entry.ssid;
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

function AccessPointForm({ editing, setEditing, onSave, onCancel }) {
  const update = (field) => (event) => setEditing({ ...editing, [field]: event.target.value });
  const floor = findFloor(editing.floorPlanId);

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
      <h3 className="ap-card-title">{editing.isRegistered ? 'Edit registered access point' : 'Register access point'}</h3>
      <p className="ap-card-subtitle">
        Choose a floor and room to place this access point on the map. Its position is set to the room center.
      </p>

      <div className="ap-form-grid">
        <Field label="Hardware label">
          <input
            className="ap-input"
            required
            placeholder="e.g. AP-01 Room 501 Lecture Hall"
            value={editing.label}
            onChange={update('label')}
          />
        </Field>
        <Field label="BSSID">
          <input className="ap-input ap-input--bssid" readOnly value={editing.bssid} />
        </Field>
        <Field label="SSID">
          <input className="ap-input" value={editing.ssid} onChange={update('ssid')} />
        </Field>
        <Field label="Floor">
          <select className="ap-input" required value={editing.floorPlanId} onChange={changeFloor}>
            {FLOORS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Room">
          <select className="ap-input" required value={editing.room} onChange={changeRoom}>
            <option value="">Select room</option>
            {(floor?.rooms || []).map((room) => (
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
  const [showSampleData, setShowSampleData] = useState(sampleTelemetryRecords.length > 0);

  const discoveries = useMemo(
    () => discoverBssids(showSampleData ? [...telemetryRecords, ...sampleTelemetryRecords] : telemetryRecords),
    [showSampleData, telemetryRecords, sampleTelemetryRecords]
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
    const floorPlanId = accessPoint?.floorPlanId || DEFAULT_FLOOR_PLAN_ID;
    const room = source.room || '';
    const roomModel = findRoom(floorPlanId, room);

    setEditing({
      isRegistered: Boolean(accessPoint),
      bssid: normalizeBssid(source.bssid || source.id),
      label: accessPoint?.label || '',
      ssid: accessPoint?.ssid ?? discovery?.ssid ?? '',
      floorPlanId,
      room,
      status: accessPoint?.status || 'active',
      x: accessPoint?.x ?? roomModel?.centerX ?? '',
      y: accessPoint?.y ?? roomModel?.centerY ?? '',
    });
    setActionError(null);
  };

  const closeEditor = () => setEditing(null);

  const toPayload = (draft) => {
    const roomModel = findRoom(draft.floorPlanId, draft.room);
    const x = Number(draft.x);
    const y = Number(draft.y);
    return {
      bssid: draft.bssid,
      label: draft.label,
      ssid: draft.ssid || '',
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
      await (editing.isRegistered ? updateAccessPoint : addAccessPoint)(toPayload(editing));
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
      await deleteAccessPoint(accessPoint.bssid);
      if (editing?.bssid === normalizeBssid(accessPoint.bssid)) closeEditor();
    } catch (deleteError) {
      console.error('Failed to delete access point:', deleteError);
      setActionError(deleteError.message);
    }
  };

  return (
    <AdminOnlyGate featureName="Access Point Management">
      <section className="ap-page">
        <header className="ap-header">
          <div className="ap-header-text">
            <div className="ap-title-row">
              <h1 className="ap-title">Access Point Management</h1>
              <span className="ap-badge">ADMIN &amp; IT ONLY</span>
            </div>
            <p className="ap-subtitle">
              Review discovered routers, assign them to rooms, and monitor their operational status.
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

          {sampleTelemetryRecords.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSampleData((prev) => !prev)}
              className={`ap-btn ap-btn--lg ${showSampleData ? 'ap-btn--primary' : 'ap-btn--secondary'}`}
            >
              {showSampleData ? '✓ Sample 5th Floor Data On' : 'Show Sample 5th Floor Data'}
            </button>
          )}
        </div>

        {displayedError && <div className="ap-error-box">{displayedError}</div>}

        {editing && (
          <AccessPointForm editing={editing} setEditing={setEditing} onSave={handleSave} onCancel={closeEditor} />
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