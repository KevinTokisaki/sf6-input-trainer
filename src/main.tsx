import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Register PWA offline Service Worker only on hosted HTTPS / localhost builds (skip dev & single-file HTML)
const isSingleFileBuild = typeof __SINGLE_FILE__ !== 'undefined' && __SINGLE_FILE__;
const isPwaEligibleHost =
  window.location.protocol === 'https:' ||
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1';

if (
  !import.meta.env.DEV &&
  !isSingleFileBuild &&
  isPwaEligibleHost &&
  'serviceWorker' in navigator
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // Ignore SW registration failure on unsupported/restricted environments
    });
  });
}
