import { useMemo, useState } from 'react';
import { AdminOnlyGate } from './AuthGuards';
import useAccessPoints from '../hooks/useAccessPoints';
import useTelemetryData from '../hooks/useTelemetryData';
import { FIFTH_FLOOR_ROOMS } from '../data/campusRooms';

const STATUS_OPTIONS = ['active', 'inactive', 'faulty'];

function strongestDiscoveryRecords(records) {
  const strongestByRoom = new Map();
  records.forEach((record) => {
    const bssid = typeof record.bssid === 'string' ? record.bssid.trim().toLowerCase() : '';
    const room = typeof record.room === 'string' ? record.room.trim() : '';
    if (!bssid || !room || typeof record.rssi !== 'number') return;
    const key = `${room.toLowerCase()}::${bssid}`;
    if (!strongestByRoom.has(key) || record.rssi > strongestByRoom.get(key).rssi) {
      strongestByRoom.set(key, { ...record, bssid, room });
    }
  });
  return [...strongestByRoom.values()].sort((a, b) => b.rssi - a.rssi);
}

export function AccessPointManager() {
  const { accessPoints, loading, error, addAccessPoint, updateAccessPoint, deleteAccessPoint } = useAccessPoints();
  const { telemetryRecords, loading: telemetryLoading } = useTelemetryData({
    collectionName: 'telemetry', floorPlanId: 'campus-building-fl5', maxPoints: null,
  });
  const [editing, setEditing] = useState(null);
  const [actionError, setActionError] = useState(null);
  const discoveries = useMemo(() => strongestDiscoveryRecords(telemetryRecords), [telemetryRecords]);
  const rows = useMemo(() => {
    const registered = new Map(accessPoints.map((point) => [point.bssid, point]));
    return discoveries.map((discovery) => ({ ...discovery, registered: registered.get(discovery.bssid) || null }));
  }, [accessPoints, discoveries]);

  const openEditor = (discovery, accessPoint = null) => {
    const room = accessPoint?.room || discovery?.room || '';
    const roomModel = FIFTH_FLOOR_ROOMS.find((item) => item.name === room);
    setEditing({
      ...(accessPoint || discovery), bssid: accessPoint?.bssid || discovery.bssid,
      label: accessPoint?.label || '', room, status: accessPoint?.status || 'active',
      x: accessPoint?.x ?? discovery.x ?? roomModel?.centerX ?? '',
      y: accessPoint?.y ?? discovery.y ?? roomModel?.centerY ?? '',
      ssid: accessPoint?.ssid || discovery.ssid || '', rssi: accessPoint?.rssi ?? discovery.rssi,
      floorPlanId: accessPoint?.floorPlanId || 'campus-building-fl5',
    });
    setActionError(null);
  };

  const save = async (event) => {
    event.preventDefault();
    try {
      setActionError(null);
      const roomModel = FIFTH_FLOOR_ROOMS.find((item) => item.name === editing.room);
      await (editing.id ? updateAccessPoint : addAccessPoint)({
        ...editing, x: Number(editing.x) || roomModel?.centerX, y: Number(editing.y) || roomModel?.centerY,
      });
      setEditing(null);
    } catch (saveError) {
      console.error('Failed to save access point:', saveError);
      setActionError(saveError.message);
    }
  };

  const remove = async (accessPoint) => {
    if (!window.confirm(`Delete ${accessPoint.label || accessPoint.bssid}?`)) return;
    try {
      setActionError(null);
      await deleteAccessPoint(accessPoint.bssid);
    } catch (deleteError) {
      console.error('Failed to delete access point:', deleteError);
      setActionError(deleteError.message);
    }
  };

  return (
    <AdminOnlyGate featureName="Access Point Management">
      <section style={{ marginTop: '24px', padding: '18px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px' }}>
        <h2 style={{ margin: '0 0 6px', color: '#1e293b' }}>Access Point Management</h2>
        <p style={{ margin: '0 0 14px', color: '#64748b', fontSize: '13px' }}>Discovered BSSIDs are grouped by room and sorted by strongest RSSI.</p>
        {(error || actionError) && <div style={{ color: '#b91c1c', marginBottom: '10px' }}>{error?.message || actionError}</div>}
        {editing && (
          <form onSubmit={save} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px', marginBottom: '16px', padding: '12px', background: '#f8fafc' }}>
            <label>Friendly name<input required value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} /></label>
            <label>BSSID<input readOnly value={editing.bssid} /></label>
            <label>Room<select required value={editing.room} onChange={(e) => setEditing({ ...editing, room: e.target.value })}><option value="">Select room</option>{FIFTH_FLOOR_ROOMS.map((room) => <option key={room.id}>{room.name}</option>)}</select></label>
            <label>Status<select value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>{STATUS_OPTIONS.map((status) => <option key={status}>{status}</option>)}</select></label>
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '8px' }}><button type="submit">Save access point</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></div>
          </form>
        )}
        {loading || telemetryLoading ? <p>Loading access points and discoveries...</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead><tr>{['BSSID', 'SSID', 'Room', 'Strongest RSSI', 'Registration', 'Actions'].map((heading) => <th key={heading} style={{ textAlign: 'left', padding: '8px', borderBottom: '2px solid #e2e8f0' }}>{heading}</th>)}</tr></thead>
              <tbody>{rows.map((row) => <tr key={`${row.room}-${row.bssid}`}><td style={{ padding: '8px' }}><code>{row.bssid}</code></td><td style={{ padding: '8px' }}>{row.ssid || '—'}</td><td style={{ padding: '8px' }}>{row.room}</td><td style={{ padding: '8px' }}>{row.rssi} dBm</td><td style={{ padding: '8px' }}>{row.registered ? `${row.registered.label || 'Unnamed'} (${row.registered.status || 'active'})` : 'Not registered'}</td><td style={{ padding: '8px' }}><button type="button" onClick={() => openEditor(row, row.registered)}>{row.registered ? 'Edit' : 'Assign'}</button>{row.registered && <button type="button" onClick={() => remove(row.registered)} style={{ marginLeft: '6px' }}>Delete</button>}</td></tr>)}</tbody>
            </table>
            {rows.length === 0 && <p style={{ color: '#64748b' }}>No BSSID discoveries are available for this floor yet.</p>}
          </div>
        )}
      </section>
    </AdminOnlyGate>
  );
}

export default AccessPointManager;