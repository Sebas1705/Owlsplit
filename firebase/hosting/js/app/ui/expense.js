import { decimalsOf, shares } from '../../money.js';
import { defaultSplit, parseRate, RATE_ONE, rateFromFrankfurter } from '../../payloads.js';
import { validateExpense, can } from '../model.js';
import { t, lang, money, categories, category, amount, date, note, save, today, invalid, currency as currencyLabel } from '../i18n.js';
import { h, icon, avatar, card, stack, title, action, field, required, currencies, form, hint, input, select,
  dateInput, setting, dateSetting, switchSetting, radios, appbar, iconLink, categoryIcons, groupPath, minor, decimal,
  decimalInput, amountInput } from './common.js';

function exchange(currency, base, old) {
  const rate = decimalInput(old && decimal(old.fxRateScaled, 9));
  const status = hint('');
  const label = h('span', { class: 'label' });
  const box = stack(h('label', { class: 'field' }, label, rate), status);
  let request = 0;
  rate.oninput = () => { request++; status.textContent = ''; };
  async function change(fetchRate) {
    const key = ++request;
    const from = currency.value;
    box.hidden = from === base;
    label.textContent = t('Exchange rate', 'Tipo de cambio') + ' · 1 ' + from + ' → ' + base;
    if (!fetchRate) return;
    rate.value = '';
    status.textContent = '';
    if (box.hidden) return;
    status.textContent = t('Getting rate…', 'Buscando cambio…');
    let result;
    try {
      const response = await fetch('https://api.frankfurter.dev/v1/latest?base=' + from + '&symbols=' + base);
      if (response.ok) result = rateFromFrankfurter(await response.text(), base);
    } catch { /* The rate can also be entered manually. */ }
    if (key !== request) return;
    rate.value = result ? decimal(result.scaled, 9) : '';
    status.textContent = result ? t('ECB', 'BCE') + ' · ' + result.day
      : t('Enter the rate manually.', 'Escribe el tipo de cambio.');
  }
  currency.addEventListener('change', () => change(true));
  change(false);
  return { box, value: () => currency.value === base ? RATE_ONE : parseRate(rate.value) };
}

function allocation(s, old, total, currency) {
  const people = s.members.filter(m => m.active || m.id === s.me.id || old?.payers[m.id] || old?.splitValues[m.id]);
  const defaults = defaultSplit(people, people.filter(m => m.active).map(m => m.id));
  const split = radios('split', t('Split', 'Reparto'), [['EQUAL', t('Equally', 'Iguales')], ['WEIGHTS', t('Shares', 'Pesos')],
    ['EXACT', t('Amounts', 'Importes')], ['PERCENT', '%', { title: t('Percentages', 'Porcentajes') }]],
  old?.splitType ?? defaults.splitType, 'segments');
  const several = old ? Object.keys(old.payers).length > 1 : false;
  const payer = select(Object.fromEntries(people.map(m => [m.id, m.id === s.me.id ? m.name + t(' (you)', ' (tú)') : m.name])),
    old && !several ? Object.keys(old.payers)[0] : s.me.id);
  const many = input('1', { type: 'checkbox', checked: several });
  const payments = people.map(m => amountInput(old?.payers[m.id], currency.value));
  const payerRow = setting(t('Paid by', 'Pagó'), payer);
  const payerList = h('div', {}, people.map((m, i) => h('label', { class: 'person' }, avatar(m), h('span', { class: 'name' }, m.name), payments[i])));
  const displayPayers = () => { payerList.hidden = !many.checked; payerRow.hidden = many.checked; };
  many.addEventListener('change', displayPayers);
  displayPayers();
  const values = h('div', {});
  const parts = new Map();
  /** What each person's part comes to with what is typed now; empty while it does not add up. */
  function preview() {
    try {
      const draft = read();
      return shares(draft.amountMinor, draft.splitType, draft.splitValues, people);
    } catch {
      return new Map();
    }
  }
  function paint() {
    // A newly chosen way of splitting has no fields yet when its first event arrives.
    if (!parts.has(split.value)) return;
    const result = preview();
    values.querySelectorAll('output').forEach((node, i) => {
      const control = parts.get(split.value)[i];
      const part = result.get(people[i].id);
      node.textContent = part ? money(Number(part), currency.value)
        : split.value === 'EQUAL' && !control.checked ? t('Out', 'Fuera') : '—';
    });
  }
  function showSplit() {
    const mode = split.value;
    if (!parts.has(mode)) {
      const original = old?.splitType === mode;
      parts.set(mode, people.map(m => {
        const value = original ? old.splitValues[m.id] : undefined;
        if (mode === 'EQUAL') return input('1', { type: 'checkbox', checked: original ? value > 0 : m.active });
        if (mode === 'WEIGHTS') return input(original ? value || '' : m.defaultWeight,
          { type: 'number', min: 0, placeholder: '0', inputmode: 'numeric' });
        return decimalInput(decimal(value, mode === 'PERCENT' ? 2 : decimalsOf(currency.value)));
      }));
    }
    const controls = parts.get(mode);
    const units = mode === 'PERCENT' ? ' (%)' : '';
    if (mode === 'EQUAL') {
      values.className = 'toggles';
      values.replaceChildren(...controls.map((control, i) => {
        control.setAttribute('aria-label', people[i].name);
        return h('label', { class: 'toggle' }, control, avatar(people[i]), h('output', { 'aria-live': 'off' }));
      }));
    } else {
      values.className = 'card list';
      values.replaceChildren(...controls.map((control, i) => {
        control.setAttribute('aria-label', people[i].name + units);
        return h('div', { class: 'person' }, avatar(people[i]),
          h('span', { class: 'name' }, people[i].name + units, h('output', { class: 'sub' })), control);
      }));
    }
    paint();
  }
  split.onchange(showSplit);

  function read() {
    const digits = decimalsOf(currency.value);
    const amountMinor = minor(total.value, digits);
    const payers = {};
    const splitValues = {};
    people.forEach((m, i) => {
      const paid = many.checked ? minor(payments[i].value, digits) : payer.value === m.id && amountMinor;
      if (paid) payers[m.id] = paid;
      const control = parts.get(split.value)[i];
      const part = split.value === 'EQUAL' ? Number(control.checked)
        : split.value === 'WEIGHTS' ? Number(control.value) : minor(control.value, split.value === 'PERCENT' ? 2 : digits);
      if (part > 0) splitValues[m.id] = part;
    });
    return { amountMinor, payers, splitType: split.value, splitValues };
  }
  showSplit();
  const view = stack(
    h('section', { class: 'card list' }, payerRow, switchSetting(t('Several payers', 'Varios pagadores'), many), payerList),
    h('div', {}, h('p', { class: 'label' }, t('Split between', 'Entre')), split.node), values);
  view.addEventListener('input', paint);
  view.addEventListener('change', paint);
  total.addEventListener('input', paint);
  currency.addEventListener('change', paint);
  return { read, view };
}

export function expense(s, id) {
  const { group, members, expenses, uid, store } = s;
  const old = id && id !== 'new' ? expenses.find(e => encodeURIComponent(e.id) === id) : null;
  const path = groupPath(group);
  if ((id && id !== 'new' && !old) || !can(old ? 'EDIT_EXPENSES' : 'ADD_EXPENSES', group, members, uid)) {
    const name = t('Expense unavailable', 'Gasto no disponible');
    return { title: name, bar: appbar({ close: path, heading: h('h1', { tabindex: '-1' }, name) }), body: null };
  }
  const heading = old ? t('Edit expense', 'Editar gasto') : t('New expense', 'Nuevo gasto');
  const name = required(old?.title, 80);
  const total = amountInput(old?.amountMinor, old?.currency ?? group.baseCurrency);
  total.required = true;
  total.setAttribute('aria-label', amount());
  total.setAttribute('autocomplete', 'off');
  total.setAttribute('placeholder', new Intl.NumberFormat(lang, { minimumFractionDigits: 2 }).format(0));
  const currency = currencies(old?.currency ?? group.baseCurrency);
  currency.setAttribute('aria-label', currencyLabel());
  // The symbol on the side of the number where the language puts it.
  const symbol = h('span', { class: 'symbol', 'aria-hidden': 'true' });
  const parts = code => new Intl.NumberFormat(lang, { style: 'currency', currency: code, currencyDisplay: 'symbol' }).formatToParts(0);
  const before = parts(group.baseCurrency)[0].type === 'currency';
  const showSymbol = () => { symbol.textContent = parts(currency.value).find(p => p.type === 'currency').value; };
  currency.addEventListener('change', showSymbol);
  showSymbol();
  // As wide as what it holds, so the symbol stays next to the number.
  const fit = () => {
    const text = total.value || total.placeholder;
    const digits = text.replace(/\D/g, '').length;
    total.style.width = (digits + (text.length - digits) * 0.45) + 'ch';
  };
  total.addEventListener('input', fit);
  fit();
  const rate = exchange(currency, group.baseCurrency, old);
  const when = dateInput(old?.date || today());
  when.required = true;
  const description = h('textarea', { maxlength: 500, rows: 2 }, old?.note ?? '');
  const kind = radios('category', t('Category', 'Categoría'),
    Object.keys(categories).map(key => [key, [icon(categoryIcons[key]), category(key)]]), old?.category || 'OTHER', 'chips');
  const split = allocation(s, old, total, currency);
  const feedback = h('p', { class: 'form-error', role: 'alert' });
  async function submit(confirmWrite) {
    const draft = { title: name.value.trim(), category: kind.value, currency: currency.value, date: when.value,
      note: description.value.trim() || null, fxRateScaled: rate.value(), ...split.read() };
    const issue = validateExpense(draft, members, group.baseCurrency);
    if (issue) {
      feedback.textContent = ({
        'payers sum': t('Payments must add up to the amount.', 'Los pagos deben sumar el importe.'),
        'percent sum': t('Percentages must total 100%.', 'Los porcentajes deben sumar el 100 %.'),
        'exact sum': t('Shares must add up to the amount.', 'Las partes deben sumar el importe.'),
        rate: t('Enter the exchange rate.', 'Escribe el tipo de cambio.'),
      })[issue] || invalid();
      feedback.scrollIntoView({ block: 'center' });
      return;
    }
    await confirmWrite(store.saveExpense(group.id, draft, old));
    location.hash = path;
  }
  const remove = old && action(s, icon('trash'), async confirmWrite => {
    if (!confirm(t('Delete this expense?', '¿Borrar este gasto?'))) return;
    await confirmWrite(store.deleteExpense(group.id, old));
    location.hash = path;
  }, 'iconbtn danger', { 'aria-label': t('Delete expense', 'Borrar gasto') });
  const chosen = h('div', { class: 'stack' },
    h('div', { class: 'amount-entry' }, h('label', { class: before ? 'big before' : 'big' }, symbol, total),
      h('p', { class: 'caption', 'aria-hidden': 'true' }, t('Tap to change the amount', 'Toca para cambiar el importe')),
      h('span', { class: 'chip-select' }, currency, icon('chevronDown'))),
    rate.box,
    field(t('Description', 'Concepto'), name),
    h('div', {}, h('p', { class: 'label' }, t('Category', 'Categoría')), kind.node));
  return {
    title: heading,
    bar: appbar({ close: path, heading: h('h1', { tabindex: '-1' }, heading), actions: remove ? [remove] : [] }),
    body: form(s, 'expense', save(), submit, h('div', { class: 'panes editor' }, chosen,
      stack(split.view), stack(card(dateSetting(date(), when)), field(note() + t(' (optional)', ' (opcional)'), description), feedback))),
    // The chip of the chosen category is brought into view once the row is on screen.
    shown: () => kind.node.querySelector(':checked')?.parentElement.scrollIntoView({ block: 'nearest', inline: 'center' }),
  };
}
