import { h } from '../utils/dom.js';

/** Segmented control. options: [{ value, label }]. Returns { el, update(value) }. */
export function Segmented({ options, value, onChange, label }) {
  const buttons = options.map((opt) =>
    h('button', { type: 'button', dataset: { value: opt.value }, onClick: () => onChange(opt.value) }, opt.label));
  const el = h('div', { class: 'segmented', role: 'group', 'aria-label': label }, buttons);

  function update(current) {
    for (const btn of buttons) btn.setAttribute('aria-pressed', String(btn.dataset.value === current));
  }
  update(value);
  return { el, update };
}
