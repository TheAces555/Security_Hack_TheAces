// TEMPORARY scaffold (Team A) – Foundation owns the app shell and router (client/src/app/).
// This file only exists so `npm run dev` can render the /status route before Foundation merges.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { StatusPage } from './features/status';

if (window.location.pathname !== '/status') {
  window.history.replaceState(null, '', `/status${window.location.search}`);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StatusPage />
  </StrictMode>,
);
