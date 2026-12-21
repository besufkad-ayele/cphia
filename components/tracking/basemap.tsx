'use client';

import { useEffect, useState } from 'react';
import type { Map as LeafMap } from 'leaflet';
import { Map as MapIcon, Satellite } from 'lucide-react';

const esri = 'https://services.arcgisonline.com/ArcGIS/rest/services/';
const imagery = esri + 'World_Imagery/MapServer/tile/{z}/{y}/{x}';
const streets = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const preference = 'tracking.basemap.v1';

function readPreference() {
  try {
    const value = JSON.parse(localStorage.getItem(preference) || '{}');
    return { satellite: value.satellite === true, labels: value.labels === true };
  } catch {
    return { satellite: false, labels: false };
  }
}

export function useBasemap(map?: LeafMap) {
  // Leaflet views mount only in the browser. Save display options, never positions.
  const [options, setOptions] = useState(readPreference);
  const { satellite, labels } = options;
  const [notice, notify] = useState('');
  const [loading, setLoading] = useState(false);
  const [labelError, setLabelError] = useState(false);
  function choose(next: typeof options) {
    if (next.satellite === satellite && next.labels === labels) return;
    notify('');
    setLabelError(false);
    setOptions(next);
    try { localStorage.setItem(preference, JSON.stringify(next)); } catch { /* Private browsing */ }
  }

  useEffect(() => {
    if (!map) return;
    let disposed = false;
    let remove = () => {};
    import('leaflet').then(L => {
      if (disposed) return;
      const layer = L.tileLayer(satellite ? imagery : streets, {
        maxZoom: 19,
        attribution: satellite
          ? 'Powered by <a href="https://www.esri.com/">Esri</a> · <a href="https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9">Esri, Vantor, Earthstar Geographics &amp; contributors</a>'
          : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      });
      let timer: number | undefined;
      let failures = 0;
      let loaded = 0;
      let failed = false;
      function unavailable() {
        if (disposed || failed) return;
        failed = true;
        setLoading(false);
        if (satellite) {
          notify('Satellite unavailable. Showing Map. Select Satellite to retry.');
          // A temporary outage should not erase the user's saved preference.
          setOptions(current => ({ ...current, satellite: false }));
        } else {
          notify('Map tiles unavailable. Check connectivity.');
        }
      }
      layer.on('loading', () => {
        failures = loaded = 0;
        failed = false;
        setLoading(satellite);
        window.clearTimeout(timer);
        timer = window.setTimeout(unavailable, 12000);
      }).on('tileload', () => { loaded++; })
        .on('tileerror', () => { failures++; })
        .on('load', () => {
          window.clearTimeout(timer);
          setLoading(false);
          if (failures && failures >= loaded) unavailable();
          else if (loaded) notify(old => old.startsWith('Map tiles') ? '' : old);
        });
      layer.addTo(map);
      remove = () => {
        window.clearTimeout(timer);
        layer.remove();
        layer.off();
      };
    });
    return () => { disposed = true; remove(); };
  }, [map, satellite]);

  useEffect(() => {
    if (!map || !satellite || !labels) return;
    let disposed = false;
    let remove = () => {};
    import('leaflet').then(L => {
      if (disposed) return;
      const layers = ['World_Transportation', 'World_Boundaries_and_Places'].map(name =>
        L.tileLayer(esri + 'Reference/' + name + '/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 19, maxNativeZoom: 18, zIndex: 2, attribution: 'Reference layers © Esri',
        }).on('tileerror', () => setLabelError(true)).addTo(map));
      remove = () => layers.forEach(layer => { layer.remove(); layer.off(); });
    });
    return () => { disposed = true; remove(); };
  }, [map, satellite, labels]);

  const status = notice || (loading ? 'Loading satellite…' :
    satellite && labels && labelError ? 'Some road or place labels are unavailable.' : '');
  const controls = (
    <div className="tracking-base">
      <div role="group" aria-label="Map background" className="tracking-base-switch">
        <button type="button" aria-pressed={!satellite} onClick={() => choose({ ...options, satellite: false })}>
          <MapIcon size={16} /> Map
        </button>
        <button type="button" aria-pressed={satellite} onClick={() => choose({ ...options, satellite: true })}>
          <Satellite size={16} /> Satellite
        </button>
        {satellite && <label><input type="checkbox" checked={labels}
          onChange={event => choose({ ...options, labels: event.target.checked })} /> Labels</label>}
      </div>
      {status && <span role="status">{status}</span>}
    </div>
  );
  return { satellite, controls };
}
