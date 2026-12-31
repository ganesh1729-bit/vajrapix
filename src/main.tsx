import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { changeLanguage, initialLocale } from './i18n';
import { registerSW } from 'virtual:pwa-register';
import { startUpdates } from './pwa';
import { handleExternalLinks, isNative, watchLaunches } from './lib/nativeBridge';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import { translate } from './i18n';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element "#root" not found in index.html.');
}

startUpdates(registerSW);
await changeLanguage(initialLocale(), false).catch(() => changeLanguage('en', false));
if (isNative()) {
  document.documentElement.classList.add('native');
  const store = useWorkspaceStore.getState;
  const failed = () => store().showToast(translate('native.error'), 'danger');
  handleExternalLinks(failed);
  void watchLaunches(async files => {
    if (files.length > 1) store().setBatch(files);
    else if (files[0]) await store().loadImageFile(files[0]);
  }, failed).catch(failed);
}
createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>
);
