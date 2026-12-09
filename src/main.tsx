import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ensurePersistentStorage } from './db';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Protect IndexedDB trial records against browser storage eviction
ensurePersistentStorage().catch(() => {});

// Register PWA Service Worker for offline resilience and warm active runtime bundles
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        const assetEls = document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>(
          'script[src], link[rel="stylesheet"][href]'
        );
        const urls: string[] = [];
        assetEls.forEach((el) => {
          const raw = el instanceof HTMLScriptElement ? el.src : el.href;
          if (raw && raw.startsWith(window.location.origin)) {
            urls.push(raw);
          }
        });
        const sendWarm = (worker: ServiceWorker | null | undefined) => {
          if (worker && urls.length > 0) {
            worker.postMessage({ type: 'WARM_RUNTIME_ASSETS', urls });
          }
        };
        sendWarm(reg.active || reg.installing || reg.waiting);
        navigator.serviceWorker.ready.then((readyReg) => sendWarm(readyReg.active)).catch(() => {});
      })
      .catch((err) => {
        console.warn('Empanel SW registration skipped:', err);
      });
  });
}
