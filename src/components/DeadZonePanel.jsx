import { SIGNAL_CONDITIONS, SPEED_CONDITIONS } from '../data/campusRooms';
import { CONGESTED_ZONE, RF_DEAD_ZONE } from '../utils/detectDeadZones';

const RF_STYLE = SIGNAL_CONDITIONS.dead_zone;
const CONGESTED_STYLE = SPEED_CONDITIONS.weak;

function formatMetric(value, suffix) {
  return typeof value === 'number' ? `${value.toFixed(1)} ${suffix}` : 'No data';
}

function Badge({ style, children }) {
  return (
    <span
      style={{
        padding: '2px 8px',
        borderRadius: '12px',
        fontWeight: 700,
        fontSize: '11px',
        backgroundColor: style.bgColor,
        color: style.textColor,
        border: `1px solid ${style.borderColor}`,
      }}
    >
      {children}
    </span>
  );
}

export default function DeadZonePanel({ flaggedRooms = [], selectedRoomId = null, onSelectRoom }) {
  return (
    <section
      aria-labelledby="dead-zone-panel-title"
      style={{
        padding: '14px',
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border-strong)',
        borderRadius: '8px',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          marginBottom: '10px',
          paddingBottom: '10px',
          borderBottom: '1px solid var(--border-color)',
        }}
      >
        <div>
          <h3 id="dead-zone-panel-title" style={{ margin: 0, fontSize: '16px', color: 'var(--text-primary)' }}>
            Dead Zones &amp; Congestion Alerts
          </h3>
          <p style={{ margin: '3px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
            Click a room to select it on the floor plan.
          </p>
        </div>
        <span
          style={{
            padding: '2px 9px',
            borderRadius: '10px',
            fontSize: '12px',
            fontWeight: 700,
            backgroundColor: flaggedRooms.length > 0 ? RF_STYLE.bgColor : 'var(--bg-subtle)',
            color: flaggedRooms.length > 0 ? RF_STYLE.textColor : 'var(--text-muted)',
          }}
        >
          {flaggedRooms.length} flagged
        </span>
      </div>

      {flaggedRooms.length === 0 ? (
        <div
          style={{
            padding: '10px',
            backgroundColor: 'var(--bg-inset)',
            border: '1px dashed var(--border-strong)',
            borderRadius: '6px',
            fontSize: '12px',
            color: 'var(--text-muted)',
          }}
        >
          No RF dead zones or low-throughput congestion zones detected with the current data.
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: '10px',
          }}
        >
          {flaggedRooms.map((item) => {
            const { room, categories = [], nearestAccessPoint: ap } = item;
            const isSelected = selectedRoomId === room.id;
            const isRf = categories.includes(RF_DEAD_ZONE);
            const isCongested = categories.includes(CONGESTED_ZONE);
            const accent = isRf ? RF_STYLE : CONGESTED_STYLE;
            const apName = ap ? ap.label || ap.ssid || ap.bssid : null;

            return (
              <button
                key={room.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectRoom?.(room.id)}
                style={{
                  textAlign: 'left',
                  padding: '10px',
                  cursor: 'pointer',
                  color: 'var(--text-primary)',
                  fontFamily: 'inherit',
                  backgroundColor: isSelected ? 'var(--bg-subtle)' : 'var(--bg-inset)',
                  border: isSelected ? '2px solid var(--text-primary)' : '1px solid var(--border-color)',
                  borderLeft: `4px solid ${accent.borderColor}`,
                  borderRadius: '6px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '8px',
                    marginBottom: '6px',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '13px', color: 'var(--text-primary)' }}>{room.name}</strong>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{room.subtitle}</div>
                  </div>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {item.deadZoneReportCount} complaint{item.deadZoneReportCount === 1 ? '' : 's'}
                  </span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '8px' }}>
                  {isRf && <Badge style={RF_STYLE}>RF DEAD ZONE</Badge>}
                  {isCongested && <Badge style={CONGESTED_STYLE}>CONGESTED / LOW THROUGHPUT</Badge>}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '4px 8px',
                    fontSize: '12px',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span><strong>Signal:</strong> {formatMetric(item.avgRssi, 'dBm')}</span>
                  <span><strong>Speed:</strong> {formatMetric(item.avgDownloadMbps, 'Mbps')}</span>
                  <span style={{ gridColumn: '1 / -1' }}>
                    <strong>Nearest AP:</strong>{' '}
                    {apName ? (
                      <>
                        {apName}
                        {item.nearestAccessPointDistance !== null && (
                          <span style={{ color: 'var(--text-muted)' }}> (~{item.nearestAccessPointDistance} units away)</span>
                        )}
                      </>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>No registered AP</span>
                    )}
                  </span>
                </div>

                <div
                  style={{
                    marginTop: '8px',
                    paddingTop: '6px',
                    borderTop: '1px solid var(--border-color)',
                    fontSize: '11px',
                    color: 'var(--text-muted)',
                  }}
                >
                  {isRf && <div>Action: move or add an access point.</div>}
                  {isCongested && <div>Action: review ISP bandwidth or router channel.</div>}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
