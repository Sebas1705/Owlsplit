import { CURRENCIES, decimalsOf } from '../../money.js';
import { parseAmount } from '../../payloads.js';
import { t, currency, invalid } from '../i18n.js';

export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter(x => x != null && x !== false));
  return node;
}

export const card = (...items) => h('section', { class: 'card' }, ...items);
export const stack = (...items) => h('div', { class: 'stack' }, ...items);
// Bare strings would merge into one flex item, so each gets its own.
export const row = (...items) => h('div', { class: 'row' }, items.map(x => typeof x === 'string' ? h('span', {}, x) : x));
export const panes = (...items) => h('div', { class: 'panes' }, ...items);
export const title = text => h('h2', {}, text);
export const hint = text => h('p', { class: 'hint' }, text);
export const amountText = text => h('strong', { class: 'amount' }, text);
export const link = (text, href, cls = '') => h('a', { href, class: cls }, text);
export const back = (href = '#/') => link('← ' + t('Back', 'Atrás'), href, 'back');
export const button = (text, onclick, cls = '') => h('button', { type: 'button', onclick, class: cls }, text);
export const action = (s, text, work, cls = '') => button(text, () => s.run(work), 'write ' + cls);
export const field = (label, input) => h('label', {}, label, input);
export const input = (value = '', attrs = {}) => h('input', { value: value ?? '', ...attrs });
export const required = (value, maxlength) => input(value, { required: true, maxlength, pattern: '.*\\S.*' });
export const dateInput = value => input(value, { type: 'date' });
export const weight = value => input(value, { type: 'number', min: 1, max: 100, required: true });
export function select(options, value) {
  return h('select', {}, Object.entries(options).map(([id, label]) =>
    h('option', { value: id, selected: id === value }, label)));
}
export const currencies = value => select(Object.fromEntries(CURRENCIES.map(c => [c,c])), value);
export const currencyField = control => field(currency(), control);

export function form(s, key, label, work, ...items) {
  const node = h('form', { 'data-form': key, onsubmit(event) {
    event.preventDefault();
    s.run(work);
  } }, ...items, h('button', { type: 'submit', class: 'primary write' }, label));
  node.oninput = node.onchange = () => { node.dataset.dirty = 'true'; };
  return node;
}

export function sheet(label, ...children) {
  const dialog = h('dialog', { 'aria-label': label },
    row(title(label), button(t('Close', 'Cerrar'), () => dialog.close())), ...children);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}

export function decimal(value, digits) {
  return value == null ? '' : (value / 10 ** digits).toFixed(digits);
}

export class InputError extends Error {
  name = 'InputError';
}

export function minor(value, digits) {
  if (!value.trim() || /^0+([.,]0*)?$/.test(value.trim())) return 0;
  if ((value.split(/[.,]/)[1]?.length ?? 0) > digits) throw new InputError(invalid());
  const parsed = parseAmount(value, digits);
  if (!parsed) throw new InputError(invalid());
  return parsed;
}

export const decimalInput = value => input(value, { inputmode: 'decimal', placeholder: '0' });
export const amountInput = (value, code) => decimalInput(decimal(value, decimalsOf(code)));
export const memberName = (members, id) => members.find(m => m.id === id)?.name ?? t('Someone', 'Alguien');
export const groupPath = group => '#/g/' + encodeURIComponent(group.id);
export const toGroup = id => { location.hash = '#/g/' + encodeURIComponent(id); };
export const piece = (current, text, href) => {
  const a = link(text, href);
  if (current) a.setAttribute('aria-current', 'page');
  return a;
};


export const groupIcons = {
  plane: '✈️', home: '🏠', users: '👥', gift: '🎁', sun: '☀️', tent: '⛺',
  car: '🚗', ticket: '🎟️', music: '🎵', ball: '⚽', briefcase: '💼', heart: '❤️',
};
