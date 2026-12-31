import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { changeLanguage, initialLocale } from './i18n';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element "#root" not found in index.html.');
}

await changeLanguage(initialLocale(), false).catch(() => changeLanguage('en', false));
createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>
);
