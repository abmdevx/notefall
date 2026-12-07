import { h } from '../utils/dom.js';

/** mode: 'idle' | 'indeterminate' | 'determinate' */
export function Progress() {
  const bar = h('div', { class: 'progress__bar' });
  const el = h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bar);

  function update({ mode, value = 0 }) {
    el.dataset.idle = String(mode === 'idle');
    el.dataset.indeterminate = String(mode === 'indeterminate');
    if (mode === 'determinate') {
      bar.style.width = `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`;
      el.setAttribute('aria-valuenow', String(Math.round(value * 100)));
    } else {
      bar.style.width = '';
      el.removeAttribute('aria-valuenow');
    }
  }
  update({ mode: 'idle' });
  return { el, update };
}
