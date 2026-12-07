import { h } from '../utils/dom.js';

/** Accessible switch. Returns { el, update(checked, disabled) }. */
export function Toggle({ label, checked = false, onChange }) {
  const input = h('input', { type: 'checkbox', role: 'switch', checked, onChange: (e) => onChange(e.target.checked) });
  const el = h('label', { class: 'toggle' }, input, h('span', { class: 'toggle__track' }), label);
  return {
    el,
    update(nextChecked, disabled = false) {
      input.checked = nextChecked;
      input.disabled = disabled;
    },
  };
}
