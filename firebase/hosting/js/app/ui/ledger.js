import { groupExplanation, myShare, decimalsOf } from '../../money.js';
import { convertMinor } from '../../payloads.js';
import { can, canSettle } from '../model.js';
import { t, money, category, categories, amount, today, date, note, membersTitle, settingsTitle, invalid } from '../i18n.js';
import { h, svg, icon, logo, iconTile, groupTile, avatar, amountNode, card, list, stack, section, action, button, link, hint,
  input, select, dateInput, field, setting, dateSetting, form, sheet, listRow, appbar, iconLink, groupPath, minor, decimal,
  amountInput, memberName, categoryIcons, dayLabel, InputError } from './common.js';
import { stackedBar } from './home.js';

/** What was typed and chosen above a group's expenses, kept while the screen is rebuilt. */
const filters = new Map();

const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function expenses(s) {
  const { group, members, me, uid } = s;
  const path = groupPath(group);
  const edit = can('EDIT_EXPENSES', group, members, uid);
  const all = [...s.expenses].sort((a,b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  if (!all.length) {
    return h('div', { class: 'empty' }, logo(), h('h2', {}, t('No expenses yet', 'Sin gastos todavía')),
      hint(t('Add the first one and Owlsplit does the maths.', 'Añade el primero y Owlsplit echa las cuentas.')));
  }
  const saved = filters.get(group.id) ?? { text: '', person: '', category: '' };
  filters.set(group.id, saved);
  const search = input(saved.text, { type: 'search', placeholder: t('Search by description', 'Buscar por concepto'),
    'aria-label': t('Search by description', 'Buscar por concepto') });
  const person = select({ '': t('Anyone', 'Cualquiera'), ...Object.fromEntries(members.map(m => [m.id, m.name])) }, saved.person);
  person.setAttribute('aria-label', t('Person', 'Persona'));
  const kind = select({ '': t('Any category', 'Cualquier categoría'),
    ...Object.fromEntries(Object.keys(categories).map(id => [id, category(id)])) }, saved.category);
  kind.setAttribute('aria-label', t('Category', 'Categoría'));
  const days = new Map();
  for (const e of all) days.set(e.date, [...days.get(e.date) ?? [], e]);
  const rows = [];
  const sections = [...days].map(([day, entries]) => h('div', { class: 'day' }, section(dayLabel(day)),
    list(null, entries.map(e => {
      const paid = Object.keys(e.payers).map(id => memberName(members, id)).join(', ');
      const row = listRow({
        href: edit ? path + '/expense/' + encodeURIComponent(e.id) : null,
        leading: iconTile(categoryIcons[e.category] ?? 'dots'), main: e.title,
        sub: t(paid + ' paid', 'Pagó ' + paid) + (e.note ? ' · ' + e.note : ''),
        end: h('span', { class: 'two' }, amountNode(e.amountMinor, e.currency, { cls: 'flat' }),
          h('span', { class: 'sub' }, t('Your share ', 'Tu parte ') + money(myShare(e, members, me.id), e.currency))),
      });
      rows.push([row, e]);
      return row;
    }))));
  const none = h('p', { class: 'empty' }, t('No expenses match', 'Ningún gasto coincide'));
  function apply() {
    Object.assign(saved, { text: search.value, person: person.value, category: kind.value });
    for (const [row, e] of rows) {
      row.hidden = !!(saved.text && !fold(e.title).includes(fold(saved.text.trim())))
        || !!(saved.category && e.category !== saved.category)
        || !!(saved.person && !(e.payers[saved.person] || e.splitValues[saved.person]));
    }
    for (const node of sections) node.hidden = [...node.querySelectorAll('.item')].every(row => row.hidden);
    none.hidden = sections.some(node => !node.hidden);
  }
  search.oninput = person.onchange = kind.onchange = apply;
  apply();
  return stack(h('div', { class: 'search' }, icon('search'), search),
    h('div', { class: 'filters' }, [person, kind].map(control => h('span', { class: 'chip-select' }, control, icon('chevronDown')))),
    sections, none);
}

function explanation(s, result, label) {
  const code = s.group.baseCurrency;
  const line = (name, value, cls = '') => h('div', { class: 'line ' + cls }, h('span', {}, name), value);
  sheet(label, hint(t('Paid − share + sent − received = balance. A payment reduces what you owe or are owed.',
    'Pagado − parte + enviado − recibido = saldo. Cada pago reduce lo que debes o te deben.')),
  section(t('Each balance, step by step', 'Cada saldo, paso a paso')),
  result.members.map(m => {
    const mine = m.memberId === s.me.id;
    return card(h('h3', {}, mine ? t('You', 'Tú') : memberName(s.members, m.memberId)),
    line(mine ? t('You paid', 'Pagaste') : t('Paid', 'Pagó'), amountNode(m.paidMinor, code, { cls: 'plain' })),
    line(mine ? t('Your share of expenses', 'Tu parte de los gastos') : t('Their share of expenses', 'Su parte de los gastos'),
      amountNode(-m.shareMinor, code, { cls: 'plain' })),
    m.sentMinor !== 0 && line(mine ? t('Payments you sent', 'Pagos que has enviado') : t('Payments sent', 'Pagos enviados'),
      amountNode(m.sentMinor, code, { plus: true, cls: 'plain' })),
    m.receivedMinor !== 0 && line(mine ? t('Payments you received', 'Pagos que has recibido') : t('Payments received', 'Pagos recibidos'),
      amountNode(-m.receivedMinor, code, { cls: 'plain' })),
    line(t('Balance', 'Saldo'), amountNode(m.balanceMinor, code, { plus: true }), 'total'),
    !m.addsUp && hint(t('Rounding after conversion can change the last digit.', 'El redondeo del cambio puede variar el último dígito.')));
  }),
  result.settled ? h('h2', { class: 'settled' }, t('All settled up', 'Todo saldado')) : [
    section(t('How to settle with the fewest payments', 'Cómo saldar con el mínimo de pagos')),
    card(hint(t('Whoever owes pays whoever is owed directly, with no go-betweens.', 'Quien debe paga directamente a quien le deben, sin intermediarios.')),
      result.simplifies && h('h3', {}, result.suggestions.length + (result.suggestions.length === 1 ? t(' payment', ' pago') : t(' payments', ' pagos'))
        + t(' instead of ', ' en vez de ') + result.pairwiseDebts),
      result.suggestions.map(p => h('p', { class: 'with-icon' }, icon('arrowsLeftRight'), sentence(s, p)))),
  ],
  result.usesConversion && hint(t('Foreign amounts use their saved exchange rate.', 'Los importes en otras divisas usan el cambio guardado.')));
}

function sentence(s, p) {
  const sum = money(p.amountMinor, p.currency ?? s.group.baseCurrency);
  const to = memberName(s.members, p.toMemberId);
  if (p.fromMemberId === s.me.id) return t(`You pay ${to} ${sum}`, `Pagas ${sum} a ${to}`);
  const from = memberName(s.members, p.fromMemberId);
  if (p.toMemberId === s.me.id) return t(`${from} pays you ${sum}`, `${from} te paga ${sum}`);
  return t(`${from} pays ${to} ${sum}`, `${from} paga ${sum} a ${to}`);
}

function methods(s, p) {
  const method = s.members.find(m => m.id === p.toMemberId)?.payMethods;
  if (!method || p.toMemberId === s.me.id) return;
  const code = s.group.baseCurrency;
  const value = decimal(p.amountMinor, decimalsOf(code));
  const external = (name, brand, url) => h('a', { class: 'chip', href: url, target: '_blank', rel: 'noopener noreferrer' }, icon(brand), name);
  const items = [method.bizum && h('span', { class: 'sub' }, 'Bizum · ' + method.bizum),
    method.iban && h('span', { class: 'sub' }, ['IBAN · ' + method.iban, method.ibanHolder].filter(Boolean).join(' · ')),
    method.paypal && external('PayPal', 'brandPaypal', 'https://paypal.me/' + encodeURIComponent(method.paypal) + '/' + value + code),
    method.revolut && external('Revolut', 'creditCard', 'https://revolut.me/' + encodeURIComponent(method.revolut))].filter(Boolean);
  if (items.length) return h('div', { class: 'methods' }, items);
}

function recordSheet(s) {
  const { members, me, group, uid, store } = s;
  const record = t('Record a payment', 'Registrar un pago');
  const choices = Object.fromEntries(members.map(m => [m.id, m.name]));
  const from = select(choices, me.id);
  const to = select(choices, members.find(m => m.id !== me.id)?.id);
  const value = amountInput(null, group.baseCurrency);
  value.required = true;
  const when = dateInput(today());
  when.required = true;
  const description = input('', { maxlength: 500 });
  const alert = h('p', { class: 'form-error', role: 'alert' });
  function submit() {
    const payment = { fromMemberId: from.value, toMemberId: to.value, currency: group.baseCurrency,
      amountMinor: minor(value.value, decimalsOf(group.baseCurrency)), date: when.value, note: description.value.trim() || null };
    if (!payment.amountMinor || from.value === to.value) throw new InputError(invalid());
    if (!canSettle(group, members, uid, payment.fromMemberId, payment.toMemberId)) {
      throw new InputError(t('Choose yourself as payer or recipient.', 'Elige tu nombre como pagador o destinatario.'));
    }
    return store.recordTransfer(group.id, payment);
  }
  const dialog = sheet(record, form(s, 'transfer', record, async confirmWrite => {
    alert.textContent = '';
    let write;
    // The page's error line is behind the sheet, so what is wrong with the fields is said here.
    try { write = submit(); } catch (e) {
      if (e.name !== 'InputError') throw e;
      alert.textContent = e.message;
      return;
    }
    await confirmWrite(write);
    dialog.close();
  }, card(setting(t('From', 'De'), from), setting(t('To', 'Para'), to)),
  field(amount() + ' · ' + group.baseCurrency, value), card(dateSetting(date(), when)), field(note(), description), alert));
}

const why = () => t('Where does this come from?', '¿De dónde sale esto?');

function payments(s, result) {
  const { members, group, uid, store, me } = s;
  const allowed = p => canSettle(group, members, uid, p.fromMemberId, p.toMemberId);
  const record = t('Record a payment', 'Registrar un pago');
  const count = result.suggestions.length;
  const suggested = result.settled
    ? h('div', { class: 'empty' }, logo(), h('h2', {}, t('All settled up', 'Todo saldado')))
    : list(null, result.suggestions.map((p, i) => h('div', {}, listRow({
      leading: iconTile('arrowsLeftRight', 'accented'), main: sentence(s, p), cls: 'wrap',
      sub: t(`Payment ${i + 1} of ${count} to settle up`, `Pago ${i + 1} de ${count} para saldar`),
      end: allowed(p) && action(s, t('Settle up', 'Saldar'), () => {
        if (confirm(record + ' · ' + money(p.amountMinor, group.baseCurrency) + '?')) {
          return store.recordTransfer(group.id, { ...p, date: today() });
        }
      }, 'primary compact', { 'aria-label': t('Settle up: ', 'Saldar: ') + sentence(s, p) }),
    }), methods(s, p))));
  const recorded = [...s.transfers].sort((a,b) => b.date.localeCompare(a.date));
  const name = id => id === me.id ? t('You', 'Tú') : memberName(members, id);
  return stack(suggested,
    h('div', { class: 'links' },
      button(why(), () => explanation(s, result, why()), 'textbtn'),
      members.length > 1 && can('RECORD_PAYMENTS', group, members, uid) && button(record, () => recordSheet(s), 'textbtn')),
    recorded.length > 0 && [section(t('Recorded payments', 'Pagos registrados')), list(null, recorded.map(p => listRow({
      leading: iconTile('arrowsLeftRight'), main: name(p.fromMemberId) + ' → ' + name(p.toMemberId),
      sub: [dayLabel(p.date), p.note].filter(Boolean).join(' · '),
      end: [amountNode(p.amountMinor, p.currency, { cls: 'flat' }), allowed(p) && action(s, icon('trash'), () => {
        if (confirm(t('Undo this payment?', '¿Deshacer este pago?'))) return store.deleteTransfer(group.id, p);
      }, 'iconbtn', { 'aria-label': t('Undo payment', 'Deshacer pago') })],
    })))]);
}

function balances(s, result) {
  const most = Math.max(1, ...result.members.map(m => Math.abs(m.balanceMinor)));
  return stack(list(null, result.members.map(m => {
    const member = s.members.find(x => x.id === m.memberId);
    return h('div', { class: 'item' }, avatar(member),
      h('span', { class: 'text' }, h('span', { class: 'main' }, memberName(s.members, m.memberId)),
        svg('svg', { viewBox: '0 0 1000 8', preserveAspectRatio: 'none', class: 'bar thin', 'aria-hidden': 'true' },
          svg('rect', { x: 0, y: 0, width: 1000, height: 8, class: 'track' }),
          svg('rect', { x: 0, y: 0, width: Math.abs(m.balanceMinor) / most * 1000, height: 8,
            class: m.balanceMinor >= 0 ? 'owed' : 'owes' }))),
      h('span', { class: 'end' }, amountNode(m.balanceMinor, s.group.baseCurrency, { plus: true, cls: 'flat' })));
  })), h('div', { class: 'links' }, button(why(), () => explanation(s, result, why()), 'textbtn')));
}

/** Total spent, as the group's summary card in the app: a view of the expenses already loaded. */
function summary(s, result) {
  const base = s.group.baseCurrency;
  const used = s.expenses.filter(e => !result.invalidEntryIds.includes(e.id) && e.date <= today());
  if (!used.length) return;
  const byCategory = new Map();
  let total = 0;
  for (const e of used) {
    const value = e.currency === base ? e.amountMinor
      : convertMinor(e.amountMinor, decimalsOf(e.currency), decimalsOf(base), e.fxRateScaled);
    total += value;
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + value);
  }
  const dates = used.map(e => e.date).sort();
  // Over the trip's dates when the group has them, as the app counts it.
  const span = Date.parse(s.group.endDate || dates.at(-1)) - Date.parse(s.group.startDate || dates[0]);
  const days = Math.max(1, Math.round(span / 86_400_000) + 1);
  return card(h('div', { class: 'callout' }, iconTile('chartBar'),
    h('div', {}, h('p', { class: 'caption' }, t('Total spent', 'Total gastado')), h('p', { class: 'strong' }, money(total, base)),
      h('p', { class: 'caption' }, used.length + (used.length === 1 ? t(' expense', ' gasto') : t(' expenses', ' gastos'))
        + ' · ' + money(Math.round(total / days), base) + t(' per day', ' al día')))),
  stackedBar([...byCategory.values()].sort((a, b) => b - a)));
}

export function detail(s, tab) {
  const { group, members, me, uid, expenses: entries, transfers } = s;
  const path = groupPath(group);
  const code = group.baseCurrency;
  const result = groupExplanation(code, members, entries, transfers);
  const balance = result.members.find(r => r.memberId === me.id)?.balanceMinor ?? 0;
  const routes = ['', 'balances', 'settle'];
  const labels = [t('Expenses', 'Gastos'), t('Balances', 'Saldos'), t('Settle up', 'Saldar')];
  const current = Math.max(0, routes.indexOf(tab));
  const heading = h('h1', { tabindex: '-1' }, group.name);
  const add = current === 0 && can('ADD_EXPENSES', group, members, uid)
    && h('div', { class: 'submit' }, link(t('Add expense', 'Añadir gasto'), path + '/expense/new', 'primary'));
  return {
    title: group.name,
    bar: appbar({ back: '#/', actions: [iconLink('users', membersTitle(), path + '/members'),
      iconLink('pencil', settingsTitle(), path + '/settings')] }),
    body: h('div', { class: 'panes group' },
      stack(h('div', { class: 'group-head' }, groupTile(group, 'large'), h('div', {}, heading,
        h('p', { class: 'balance' }, h('span', {}, t('Your balance', 'Tu saldo')), amountNode(balance, code, { plus: true, cls: 'hero' })))),
        result.invalidEntryIds.length > 0 && hint(t('Some invalid entries were excluded.', 'Se han excluido movimientos no válidos.')),
        summary(s, result)),
      stack(h('nav', { class: 'segments', 'aria-label': group.name },
        labels.map((label, i) => h('a', { href: i ? path + '/' + routes[i] : path, 'aria-current': i === current ? 'page' : null }, label))),
        current === 0 ? expenses(s) : current === 1 ? balances(s, result) : payments(s, result))),
    footer: add,
  };
}
