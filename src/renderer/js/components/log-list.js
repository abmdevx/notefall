import { h, replace } from '../utils/dom.js';
import { formatTime } from '../utils/format.js';

const TONE_FILTERS = { all: () => true, warn: (e) => e.tone === 'warn' || e.tone === 'error', error: (e) => e.tone === 'error' };

export function LogList() {
  const el = h('div', { class: 'log', role: 'log', 'aria-live': 'polite' });

  function update(entries, filter = 'all') {
    const visible = entries.filter(TONE_FILTERS[filter] || TONE_FILTERS.all);
    if (!visible.length) {
      replace(el, h('div', { class: 'log__empty' }, entries.length ? 'Nothing matches this filter.' : 'Activity will appear here as soon as you scan or fetch.'));
      return;
    }
    replace(el, visible.map((entry) =>
      h('div', { class: 'log__item', dataset: { tone: entry.tone } },
        h('span', { class: 'log__time' }, formatTime(entry.at)),
        h('span', { class: 'log__dot' }),
        h('span', { class: 'log__msg' }, entry.message),
      )));
  }
  return { el, update };
}
