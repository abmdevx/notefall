import { h, replace } from '../utils/dom.js';
import { icon } from '../utils/icons.js';

const ICONS = { success: 'check', error: 'alert', warn: 'alert', info: 'info' };

export function ToastHost({ onDismiss }) {
  const el = h('div', { class: 'toasts', 'aria-live': 'polite' });
  function update(toasts) {
    replace(el, toasts.map((t) =>
      h('div', { class: 'toast', dataset: { tone: t.tone }, role: 'status' },
        h('span', { class: 'toast__icon' }, icon(ICONS[t.tone] || 'info')),
        h('p', { class: 'toast__msg' }, t.message),
        h('button', { class: 'toast__close', type: 'button', 'aria-label': 'Dismiss', onClick: () => onDismiss(t.id) }, icon('x')),
      )));
  }
  return { el, update };
}
