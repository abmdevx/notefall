import { h } from '../utils/dom.js';
import { icon } from '../utils/icons.js';

/** tone: neutral | success | warning | danger | info */
export function Badge({ text, tone = 'neutral', iconName, busy = false }) {
  const cls = ['badge', tone !== 'neutral' && `badge--${tone}`, busy && 'badge--busy'].filter(Boolean).join(' ');
  return h('span', { class: cls }, iconName && icon(iconName), text);
}
