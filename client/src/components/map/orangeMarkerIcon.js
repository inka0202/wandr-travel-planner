import L from 'leaflet';

/**
 * Brand-orange CSS-based marker. No image asset; uses divIcon + inline styles
 * to keep the design consistent without sourcing/coloring SVG marker images.
 */
const buildOrangeMarker = (isFavorited) =>
  L.divIcon({
    className: 'wandr-marker',
    html: `<div style="
      width: 18px; height: 18px; border-radius: 9999px;
      background: ${isFavorited ? '#C2671C' : '#E67E22'};
      border: 3px solid white;
      box-shadow: 0 2px 6px rgba(44,62,80,0.3);
      ${isFavorited ? 'transform: scale(1.2);' : ''}
    "></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9], // center the marker on the coord
    popupAnchor: [0, -10], // popup appears above the marker
  });

// Built once: a new icon per render made Leaflet re-create every marker.
const orangeIcons = { false: buildOrangeMarker(false), true: buildOrangeMarker(true) };
export const orangeMarker = (isFavorited = false) => orangeIcons[Boolean(isFavorited)];

const numberedIcons = new Map();
export const numberedMarker = (n) => {
  if (!numberedIcons.has(n)) {
    numberedIcons.set(
      n,
      L.divIcon({
        className: 'wandr-marker',
        html: `<div style="
          width: 26px; height: 26px; border-radius: 9999px;
          background: #E67E22; color: #1B2733; border: 2px solid white;
          box-shadow: 0 2px 6px rgba(44,62,80,0.3);
          font: 600 12px/22px Inter, sans-serif; text-align: center;
        ">${Number(n)}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
        popupAnchor: [0, -14],
      }),
    );
  }
  return numberedIcons.get(n);
};
