// CSS before the marker fix; both load with the first map, not with the app.
import 'leaflet/dist/leaflet.css';
import '@/lib/leaflet-fix';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import { useEffect } from 'react';
import { useOnline } from '@/hooks/useOnline';
import { MESSAGES } from '@/lib/messages';
import { numberedMarker, orangeMarker } from './orangeMarkerIcon';

// One finger scrolls the page on touch screens; two fingers still zoom and move the map.
const coarsePointer = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;

/**
 * Helper component: when center prop changes, fly the map there.
 * (MapContainer ignores `center` prop changes after first mount.)
 */
function CenterUpdater({ center, zoom }) {
  const map = useMap();
  const [lat, lng] = center;
  useEffect(() => {
    map.setView([lat, lng], zoom, { animate: true, duration: 0.7 });
  }, [map, lat, lng, zoom]);
  return null;
}

export default function TripMap({
  center, // [lat, lng]
  attractions,
  favoritedIds,
  numbered = false,
  onMarkerClick,
  renderPopupExtra,
  zoom = 13,
}) {
  // Tiles are never cached (OSM tile policy).
  const online = useOnline();
  if (!online) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl bg-white shadow-card">
        <p className="text-navy-500">{MESSAGES.M39}</p>
      </div>
    );
  }
  return (
    // relative z-0 isolates Leaflet's internal z-indices so they can't escape above the Navbar
    <div className="relative z-0 h-full w-full">
      <MapContainer
        center={center}
        zoom={zoom}
        scrollWheelZoom
        dragging={!coarsePointer()}
        className="h-full w-full rounded-2xl"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <CenterUpdater center={center} zoom={zoom} />

        {attractions?.map((a, i) => (
          <Marker
            key={a.xid}
            position={[a.latitude, a.longitude]}
            icon={numbered ? numberedMarker(i + 1) : orangeMarker(favoritedIds?.has(a.xid))}
            eventHandlers={{
              click: () => onMarkerClick?.(a),
            }}
          >
            <Popup>
              <div className="font-sans">
                <p className="font-semibold text-navy-900">{a.name}</p>
                <p className="mt-0.5 text-xs capitalize text-navy-500">{a.kind}</p>
                {renderPopupExtra?.(a)}
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
