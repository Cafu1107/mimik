import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Development-only handle for automated browser tests.
if (import.meta.env.DEV) {
  void Promise.all([import('./engine/controller'), import('./state/runtime'), import('./state/settings')]).then(
    ([c, r, s]) => {
      Object.assign(window, { __mimik: { controller: c.controller, runtime: r.useRuntime, settings: s.useSettings } });
    },
  );
}
