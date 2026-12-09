import { mountWorkspace } from './app.mjs';
import { createLocalStore } from './store.mjs';

// INTEGRATION: project-workspace — replace this adapter with the agreed backend service.
try {
  await mountWorkspace(window.PDLC_SERVICES || { store: createLocalStore(window.localStorage), mentor: null });
} catch (error) {
  const banner = document.querySelector('#global-error');
  banner.hidden = false;
  banner.textContent = `Не удалось открыть хранилище проекта: ${error.message}`;
}
