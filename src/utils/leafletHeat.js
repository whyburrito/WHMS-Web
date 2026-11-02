import L from 'leaflet';

if (typeof window !== 'undefined') {
  window.L = L;
}

// In ESM environments, import leaflet.heat after window.L is guaranteed
import 'leaflet.heat';

export default L;
