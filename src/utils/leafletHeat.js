import L from './leafletSetup.js';

// leafletSetup assigns this exact Leaflet instance to window.L.
// Load the plugin only after that assignment has completed.
await import('leaflet.heat');

if (typeof L.heatLayer !== 'function') {
  console.error('Leaflet.heat failed to initialize.');
}

export default L;