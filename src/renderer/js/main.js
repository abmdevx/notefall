import { startApp } from './app.js';
import { getBridge } from './api/bridge.js';
import { h } from './utils/dom.js';

const root = document.getElementById('root');
const bridge = getBridge();

if (!bridge) {
  root.replaceChildren(h('div', { class: 'empty', style: 'margin:40px' },
    h('h3', { class: 'empty__title' }, 'Bridge unavailable'),
    h('p', { class: 'empty__text' }, 'The preload script did not load. Restart with npm start.')));
} else {
  startApp({ root, bridge });
}
