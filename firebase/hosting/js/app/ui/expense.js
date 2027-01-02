import { decimalsOf } from '../../money.js';
import { defaultSplit, parseRate, RATE_ONE, rateFromFrankfurter } from '../../payloads.js';
import { validateExpense, can } from '../model.js';
import { t, categories, category, amount, date, note, save, today, invalid } from '../i18n.js';
import { h, card, stack, row, panes, title, action, field, required, currencies, form, hint, back, input,
  select, dateInput, currencyField, groupPath, minor, decimal, decimalInput, amountInput } from './common.js';

function exchange(currency, base, old) {
  const rate = decimalInput(old && decimal(old.fxRateScaled, 9));
  const status = hint('');
  const label = h('span');
  const box = stack(field(label, rate), status);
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
  currency.onchange = () => change(true);
  change(false);
  return { box, value: () => currency.value === base ? RATE_ONE : parseRate(rate.value) };
}

function allocation(s, old, total, currency) {
  const people = s.members.filter(m => m.active || m.id === s.me.id || old?.payers[m.id] || old?.splitValues[m.id]);
  const defaults = defaultSplit(people, people.filter(m => m.active).map(m => m.id));
  const split = select({ EQUAL: t('Equally', 'A partes iguales'), WEIGHTS: t('By weights', 'Por pesos'),
    EXACT: t('Exact amounts', 'Importes exactos'), PERCENT: t('Percentages', 'Porcentajes') }, old?.splitType ?? defaults.splitType);
  const payer = select({ ...Object.fromEntries(people.map(m => [m.id, m.name])), multiple: t('Several payers', 'Varios pagadores') },
    old ? (Object.keys(old.payers).length > 1 ? 'multiple' : Object.keys(old.payers)[0]) : s.me.id);
  const payments = people.map(m => amountInput(old?.payers[m.id], currency.value));
  const many = stack(people.map((m, i) => field(m.name, payments[i])));
  const displayPayers = () => { many.hidden = payer.value !== 'multiple'; };
  payer.onchange = displayPayers;
  displayPayers();
  const values = stack();
  const parts = new Map();
  function showSplit() {
    const mode = split.value;
    if (!parts.has(mode)) {
      const original = old?.splitType === mode;
      const controls = people.map(m => {
        const value = original ? old.splitValues[m.id] : undefined;
        if (mode === 'EQUAL') return input('1', { type: 'checkbox', checked: original ? value > 0 : m.active });
        if (mode === 'WEIGHTS') return input(original ? value || '' : m.defaultWeight,
          { type: 'number', min: 0, placeholder: '0' });
        return decimalInput(decimal(value, mode === 'PERCENT' ? 2 : decimalsOf(currency.value)));
      });
      parts.set(mode, controls);
    }
    const units = mode === 'PERCENT' ? ' (%)' : '';
    values.replaceChildren(...parts.get(mode).map((control, i) => field(people[i].name + units, control)));
  }
  split.onchange = showSplit;
  showSplit();

  function read() {
    const digits = decimalsOf(currency.value);
    const amountMinor = minor(total.value, digits);
    const payers = {};
    const splitValues = {};
    people.forEach((m, i) => {
      const paid = payer.value === 'multiple' ? minor(payments[i].value, digits) : payer.value === m.id && amountMinor;
      if (paid) payers[m.id] = paid;
      const control = parts.get(split.value)[i];
      const part = split.value === 'EQUAL' ? Number(control.checked)
        : split.value === 'WEIGHTS' ? Number(control.value) : minor(control.value, split.value === 'PERCENT' ? 2 : digits);
      if (part > 0) splitValues[m.id] = part;
    });
    return { amountMinor, payers, splitType: split.value, splitValues };
  }
  return { read, view: stack(field(t('Paid by', 'Pagado por'), payer), many, field(t('Split', 'Reparto'), split), values) };
}

export function expense(s, id) {
  const { group, members, expenses, uid, store } = s;
  const old = id && id !== 'new' ? expenses.find(e => encodeURIComponent(e.id) === id) : null;
  const path = groupPath(group);
  if ((id && id !== 'new' && !old) || !can(old ? 'EDIT_EXPENSES' : 'ADD_EXPENSES', group, members, uid)) {
    return [t('Expense unavailable', 'Gasto no disponible'), back(path)];
  }
  const heading = old ? t('Edit expense', 'Editar gasto') : t('New expense', 'Nuevo gasto');
  const name = required(old?.title, 80);
  const total = amountInput(old?.amountMinor, old?.currency ?? group.baseCurrency);
  total.required = true;
  const currency = currencies(old?.currency ?? group.baseCurrency);
  const rate = exchange(currency, group.baseCurrency, old);
  const when = dateInput(old?.date || today());
  when.required = true;
  const description = h('textarea', { maxlength: 500, rows: 3 }, old?.note ?? '');
  const kind = select(Object.fromEntries(Object.keys(categories).map(id => [id, category(id)])), old?.category || 'OTHER');
  const split = allocation(s, old, total, currency);
  const feedback = h('p', { role: 'alert' });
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
      return;
    }
    await confirmWrite(store.saveExpense(group.id, draft, old));
    location.hash = path;
  }
  const remove = old && action(s, t('Delete expense', 'Borrar gasto'), async confirmWrite => {
    if (!confirm(t('Delete this expense?', '¿Borrar este gasto?'))) return;
    await confirmWrite(store.deleteExpense(group.id, old));
    location.hash = path;
  }, 'danger');
  return [heading, stack(back(path), form(s, 'expense', save(), submit, panes(
    card(field(t('Description', 'Concepto'), name), row(field(amount(), total), currencyField(currency)), rate.box,
      field(t('Category', 'Categoría'), kind), field(date(), when), field(note(), description)),
    card(split.view)), feedback), remove)];
}
