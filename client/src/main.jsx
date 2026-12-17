import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// 1. Fonts first — so no flash of unstyled text
import '@fontsource-variable/inter';
import '@fontsource-variable/fraunces';

// 2. App CSS last — so Tailwind overrides take effect (Leaflet's CSS loads with the map)
import './index.css';

import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
