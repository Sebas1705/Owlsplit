// The web versions of the components in the Android app's core/ui module.
import { CURRENCIES, decimalsOf } from '../../money.js';
import { parseAmount } from '../../payloads.js';
import { t, lang, currency, invalid } from '../i18n.js';
import { paths } from './icons.js';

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

export function svg(tag, props = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(props)) if (value != null) node.setAttribute(key, value);
  node.append(...children.flat(Infinity).filter(Boolean));
  return node;
}

export const icon = (name, cls = '') => svg('svg', { viewBox: '0 0 24 24', class: ('icon ' + cls).trim(), 'aria-hidden': 'true' },
  svg('path', { d: paths[name] ?? paths.dots }));

/** The owl of brand/logo.svg; its colours come from the theme. */
export const logo = (cls = '') => svg('svg', { viewBox: '0 0 24 24', class: ('logo ' + cls).trim(), 'aria-hidden': 'true' },
  svg('rect', { width: 24, height: 24, rx: 7, class: 'owl-back' }),
  svg('circle', { cx: 8.5, cy: 11, r: 3.2, class: 'owl-eye' }),
  svg('circle', { cx: 15.5, cy: 11, r: 3.2, class: 'owl-eye' }),
  svg('path', { d: 'M10.8 15.6H13.2L12 18Z', class: 'owl-beak' }));

// ---- Group icons, colours and avatars ----

export const groupIcons = {
  plane: ['plane', 'Trip', 'Viaje'], home: ['home', 'Home', 'Casa'], users: ['users', 'Friends', 'Amigos'],
  gift: ['gift', 'Gift', 'Regalo'], sun: ['sun', 'Holidays', 'Vacaciones'], tent: ['tent', 'Camping', 'Acampada'],
  car: ['car', 'Car', 'Coche'], ticket: ['ticket', 'Events', 'Eventos'], music: ['music', 'Music', 'Música'],
  ball: ['ballFootball', 'Sport', 'Deporte'], briefcase: ['briefcase', 'Work', 'Trabajo'], heart: ['heart', 'Couple', 'Pareja'],
};
export const groupIcon = key => icon(Object.hasOwn(groupIcons, key) ? groupIcons[key][0] : 'plane');

export const accents = ['BLUE', 'ORANGE', 'VIOLET', 'GREEN', 'PINK', 'AMBER', 'CYAN', 'GRAPHITE'];
const accentClass = name => 'accent-' + (accents.includes(name) ? name : 'BLUE');

export const categoryIcons = {
  FOOD: 'toolsKitchen2', GROCERIES: 'shoppingCart', TRANSPORT: 'bus', ACCOMMODATION: 'bed', LEISURE: 'ticket',
  SHOPPING: 'shirt', HOME: 'home', UTILITIES: 'bolt', HEALTH: 'medicalCross', GIFTS: 'gift', OTHER: 'dots',
};

/** The same colour Android picks for a member (core/ui AvatarAccent.kt). */
export function memberAccent(member) {
  const picture = member?.avatar;
  if (picture) {
    const name = picture.replace(/^accent:/, '');
    return accents.includes(name) ? name : 'BLUE';
  }
  let hash = 0;
  for (const char of String(member?.id ?? '')) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
  return accents[(hash & 0x7fffffff) % accents.length];
}

export const initials = name => (name ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2)
  .map(word => word[0].toUpperCase()).join('') || '?';

export const avatar = (member, cls = '') => h('span',
  { class: ('avatar ' + accentClass(memberAccent(member)) + ' ' + cls).trim(), 'aria-hidden': 'true' }, initials(member?.name));

export const iconTile = (name, cls = '') => h('span', { class: ('tile ' + cls).trim(), 'aria-hidden': 'true' }, icon(name));
export const groupTile = (group, cls = '') => h('span',
  { class: ('tile ' + accentClass(group.accent) + ' ' + cls).trim(), 'aria-hidden': 'true' }, groupIcon(group.icon));

// ---- Amounts ----

/** An amount as Android draws it: smaller decimals, a real minus sign and, on balances, a plus. */
export function amountNode(minorUnits, code, { plus = false, cls = '' } = {}) {
  const parts = new Intl.NumberFormat(lang, { style: 'currency', currency: code, currencyDisplay: 'symbol',
    signDisplay: plus ? 'exceptZero' : 'auto' }).formatToParts(minorUnits / 10 ** decimalsOf(code));
  const cut = parts.findIndex(p => p.type === 'decimal');
  const text = chosen => chosen.map(p => p.type === 'minusSign' ? '−' : p.value).join('');
  return h('span', { class: ('amount ' + (plus && minorUnits > 0 ? 'positive ' : '') + cls).trim() },
    cut < 0 ? text(parts) : [text(parts.slice(0, cut)), h('span', { class: 'frac' }, text(parts.slice(cut)))]);
}

// ---- Layout ----

export const card = (...items) => h('section', { class: 'card' }, ...items);
/** A card whose rows run edge to edge, with an optional title. */
export const list = (heading, ...items) => h('section', { class: 'card list' }, heading && h('h2', {}, heading), ...items);
/** A list that takes two columns where there is room for them. */
export const gridList = (heading, ...items) => {
  const node = list(heading, ...items);
  node.classList.add('grid');
  return node;
};
/** Room for more than one thing side by side: an iPad on its side, a Mac. What only fits there is only
    built there, so a phone gets the same screens as before. */
export const wide = matchMedia('(min-width: 1000px)');
export const stack = (...items) => h('div', { class: 'stack' }, ...items);
export const panes = (...items) => h('div', { class: 'panes' }, ...items);
export const title = text => h('h2', {}, text);
export const section = text => h('h2', { class: 'section' }, text);
export const hint = text => h('p', { class: 'hint' }, text);
export const link = (text, href, cls = '') => h('a', { href, class: cls }, text);
export const button = (text, onclick, cls = '') => h('button', { type: 'button', onclick, class: cls }, text);
export const action = (s, content, work, cls = '', attrs = {}) =>
  h('button', { type: 'button', class: ('write ' + cls).trim(), onclick: () => s.run(work), ...attrs }, content);

/** A row of a list: leading picture, two lines of text and what goes at the end. */
export function listRow({ href, onclick, leading, main, sub, end, cls = '', ...attrs }) {
  const tag = href ? 'a' : onclick ? 'button' : 'div';
  return h(tag, { class: ('item ' + cls).trim(), href, onclick, type: tag === 'button' ? 'button' : null, ...attrs },
    leading, h('span', { class: 'text' }, h('span', { class: 'main' }, main), sub && h('span', { class: 'sub' }, sub)),
    end && h('span', { class: 'end' }, end));
}

export const iconLink = (name, label, href, cls = '') => h('a', { href, class: ('iconbtn ' + cls).trim(), 'aria-label': label }, icon(name));

/** The bar on top of a screen: a way back, the title and the screen's actions. */
export function appbar({ back, close, heading, actions = [] }) {
  return h('div', { class: 'appbar' },
    back && iconLink('arrowLeft', t('Back', 'Atrás'), back, 'back'),
    close && iconLink('x', t('Close', 'Cerrar'), close, 'back'),
    heading, h('div', { class: 'actions' }, actions));
}

export const pill = (name, text, cls = '') => h('span', { class: ('pill ' + cls).trim() }, icon(name), text);

// ---- Forms ----

export const field = (label, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), control);
export const input = (value = '', attrs = {}) => h('input', { value: value ?? '', ...attrs });
export const required = (value, maxlength) => input(value, { required: true, maxlength, pattern: '.*\\S.*' });
export const dateInput = value => input(value, { type: 'date' });
export const weight = value => input(value, { type: 'number', min: 1, max: 100, required: true });
export function select(options, value) {
  return h('select', {}, Object.entries(options).map(([id, label]) =>
    h('option', { value: id, selected: id === value }, label)));
}
export const currencies = value => select(Object.fromEntries(CURRENCIES.map(c => [c,c])), value);

/** A setting on one line: what it is on the left, the chosen value on the right. */
export const setting = (label, control) => h('label', { class: 'setting' }, h('span', { class: 'name' }, label),
  h('span', { class: 'value' }, control, control.tagName === 'SELECT' && icon('chevronDown')));
export const currencySetting = (control, label = currency()) => setting(label, control);

/** A date shown as Android does ("Today", "6 Oct") over the system's own date picker. */
export function dateSetting(label, control) {
  const shown = h('span', { class: 'shown', 'aria-hidden': 'true' });
  const show = () => { shown.textContent = control.value ? dayLabel(control.value) : '—'; };
  control.addEventListener('change', show);
  control.addEventListener('input', show);
  control.addEventListener('click', () => { try { control.showPicker?.(); } catch { /* The native control opens itself. */ } });
  show();
  return h('label', { class: 'setting date' }, icon('calendar'), h('span', { class: 'name' }, label),
    h('span', { class: 'value' }, shown, control));
}

export function switchSetting(label, control) {
  control.setAttribute('role', 'switch');
  return h('label', { class: 'setting switch' }, h('span', { class: 'name' }, label), control);
}

/** Native radio buttons drawn as segments, chips, icons or colour dots. */
export function radios(name, label, options, value, cls) {
  const inputs = options.map(([id]) => h('input', { type: 'radio', name, value: id, checked: id === value }));
  const node = h('div', { class: cls, role: 'radiogroup', 'aria-label': label },
    options.map(([, content, attrs = {}], i) => h('label', attrs, inputs[i], h('span', {}, content))));
  return {
    node,
    get value() { return inputs.find(i => i.checked)?.value ?? ''; },
    onchange(work) { node.addEventListener('change', work); },
  };
}

export function form(s, key, label, work, ...items) {
  const node = h('form', { 'data-form': key, onsubmit(event) {
    event.preventDefault();
    s.run(work);
  } }, ...items, h('div', { class: 'submit' }, h('button', { type: 'submit', class: 'primary write' }, label)));
  node.oninput = node.onchange = () => { node.dataset.dirty = 'true'; };
  return node;
}

/** A bottom sheet (a dialog on wide screens). */
export function sheet(label, ...children) {
  const dialog = h('dialog', { 'aria-label': label },
    // The title takes the focus, so that opening a sheet does not ring its first button.
    h('div', { class: 'sheet-head' }, h('h2', { tabindex: '-1', autofocus: true }, label), button(t('Close', 'Cerrar'), () => dialog.close(), 'textbtn')), ...children);
  dialog.onclose = () => dialog.remove();
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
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

// ---- Dates, names and routes ----

export function dayLabel(value) {
  const day = new Date(value + 'T12:00:00');
  if (Number.isNaN(day.getTime())) return value;
  const now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12) - day) / 86_400_000);
  if (days === 0) return t('Today', 'Hoy');
  if (days === 1) return t('Yesterday', 'Ayer');
  return day.toLocaleDateString(lang, { day: 'numeric', month: 'short',
    year: day.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

export const memberName = (members, id) => members.find(m => m.id === id)?.name ?? t('Someone', 'Alguien');
export const groupPath = group => '#/g/' + encodeURIComponent(group.id);
export const toGroup = id => { location.hash = '#/g/' + encodeURIComponent(id); };
export const people = count => count + (count === 1 ? t(' person', ' persona') : t(' people', ' personas'));
