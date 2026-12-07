import { h } from '../utils/dom.js';
import { icon } from '../utils/icons.js';

export function Button({ label, iconName, variant = 'default', size, onClick, disabled = false, loading = false, title, block = false, ariaLabel }) {
  const cls = [
    'btn',
    variant !== 'default' && `btn--${variant}`,
    size && `btn--${size}`,
    !label && 'btn--icon',
    block && 'btn--block',
    loading && 'is-loading',
  ].filter(Boolean).join(' ');

  return h(
    'button',
    { type: 'button', class: cls, onClick, disabled: disabled || loading, title, 'aria-label': ariaLabel || (!label ? title : undefined) },
    iconName && icon(loading ? 'loader' : iconName),
    label,
  );
}
