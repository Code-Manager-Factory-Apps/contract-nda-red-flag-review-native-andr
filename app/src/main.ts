import './style.css';
import { createPlatformAdapter, isTauriRuntime } from './platform/runtime';

if ('serviceWorker' in navigator && !isTauriRuntime()) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => undefined);
  });
}

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Application root is missing.');

const shell = document.createElement('section');
shell.className = 'shell';
const eyebrow = document.createElement('p');
eyebrow.className = 'eyebrow';
eyebrow.textContent = 'Private agreement review';
const title = document.createElement('h1');
title.textContent = 'Read the terms with more confidence.';
const intro = document.createElement('p');
intro.className = 'intro';
intro.textContent = 'A practical first pass to help you spot terms worth asking about.';
const disclaimer = document.createElement('aside');
disclaimer.className = 'disclaimer';
disclaimer.setAttribute('role', 'note');
disclaimer.textContent = 'This first pass is not legal advice. It can miss important terms and flag harmless ones. Consult a qualified lawyer before signing.';
const status = document.createElement('p');
status.className = 'status';
status.textContent = 'Starting in private mode…';

shell.append(eyebrow, title, intro, disclaimer, status);
root.replaceChildren(shell);

void createPlatformAdapter().then((adapter) => {
  status.textContent = adapter.runtime === 'tauri'
    ? `Ready on this device · ${adapter.platform}`
    : 'Ready in this browser · your documents stay on this device';
}).catch(() => {
  status.textContent = 'The app could not start. Please reload and try again.';
});
