import { h } from '../utils/dom.js';

export function EmptyState({ title, text, action }) {
  return h('div', { class: 'empty' },
    h('img', { class: 'empty__art', src: './assets/logo.svg', alt: '' }),
    h('h3', { class: 'empty__title' }, title),
    h('p', { class: 'empty__text' }, text),
    action,
  );
}
