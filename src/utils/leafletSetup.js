import L from 'leaflet';

// Ensure L is globally accessible for Leaflet plugins (e.g., leaflet.heat)
if (typeof window !== 'undefined') {
  window.L = L;
}

export default L;
