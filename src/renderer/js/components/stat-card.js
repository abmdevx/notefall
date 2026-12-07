import { h } from '../utils/dom.js';

/** One cell of the summary strip. Returns { el, update(value) }. tone: success | warning */
export function StatCard({ label, tone }) {
  const value = h('div', { class: 'stat__value' }, '0');
  const el = h('article', { class: 'stat', dataset: { tone } }, h('div', { class: 'stat__label' }, label), value);
  return { el, update: (next) => { value.textContent = String(next); } };
}
