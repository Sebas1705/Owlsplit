import { groupExplanation, myShare, decimalsOf } from '../../money.js';
import { can, canSettle } from '../model.js';
import { t, money, category, amount, today, date, note, membersTitle, settingsTitle, invalid } from '../i18n.js';
import { h, card, stack, row, panes, title, action, field, form, button, link, hint, back, input,
  select, dateInput, groupPath, minor, decimal, amountInput, amountText, piece, memberName, sheet, InputError } from './common.js';

function expenses(s) {
  const { group, members, me, uid } = s;
  const path = groupPath(group);
  const edit = can('EDIT_EXPENSES', group, members, uid);
  const list = [...s.expenses].sort((a,b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  return stack(can('ADD_EXPENSES', group, members, uid) && link(t('New expense', 'Nuevo gasto'), path + '/expense/new', 'primary'),
    !list.length && card(hint(t('No expenses yet', 'Sin gastos todavía'))),
    list.map(e => {
      const paid = Object.keys(e.payers).map(id => memberName(members, id)).join(', ');
      return h(edit ? 'a' : 'article', { class: 'card', href: edit ? path + '/expense/' + encodeURIComponent(e.id) : null },
        row(title(e.title), amountText(money(e.amountMinor, e.currency))),
        hint([e.date, category(e.category), t('Paid by ', 'Pagado por ') + paid].join(' · ')),
        row(t('Your share', 'Tu parte'), money(myShare(e, members, me.id), e.currency)), e.note && hint(e.note));
    }));
}

function explanation(s, result, label) {
  const code = s.group.baseCurrency;
  sheet(label, hint(t('Paid − share + sent − received = balance. A payment reduces what you owe or are owed.',
    'Pagado − parte + enviado − recibido = saldo. Cada pago reduce lo que debes o te deben.')),
  result.members.map(m => card(title(memberName(s.members, m.memberId)),
    row(t('Paid', 'Pagado'), money(m.paidMinor, code)),
    row(t('− Share', '− Parte'), money(m.shareMinor, code)),
    row(t('+ Sent', '+ Enviado'), money(m.sentMinor, code)),
    row(t('− Received', '− Recibido'), money(m.receivedMinor, code)),
    row(t('Balance', 'Saldo'), amountText(money(m.balanceMinor, code))),
    !m.addsUp && hint(t('Rounding after conversion can change the last digit.', 'El redondeo del cambio puede variar el último dígito.')))),
  result.settled ? title(t('All settled up', 'Todo saldado')) : [
    title(t('How to settle with the fewest payments', 'Cómo saldar con el mínimo de pagos')),
    hint(t('Whoever owes pays whoever is owed directly, with no go-betweens.', 'Quien debe paga directamente a quien le deben, sin intermediarios.')),
    result.simplifies && hint(t('Payments', 'Pagos') + ' · ' + result.suggestions.length + t(' instead of ', ' en vez de ') + result.pairwiseDebts),
    result.suggestions.map(p => paymentRow(s, p))],
  result.usesConversion && hint(t('Foreign amounts use their saved exchange rate.', 'Los importes en otras divisas usan el cambio guardado.')));
}

function paymentRow(s, p) {
  return row(memberName(s.members, p.fromMemberId) + ' → ' + memberName(s.members, p.toMemberId),
    amountText(money(p.amountMinor, p.currency ?? s.group.baseCurrency)));
}

function methods(s, p) {
  const method = s.members.find(m => m.id === p.toMemberId)?.payMethods;
  if (!method || p.toMemberId === s.me.id) return;
  const code = s.group.baseCurrency;
  const value = decimal(p.amountMinor, decimalsOf(code));
  const external = (name, url) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, name);
  return row(method.bizum && 'Bizum · ' + method.bizum,
    method.iban && ['IBAN · ' + method.iban, method.ibanHolder],
    method.paypal && external('PayPal', 'https://paypal.me/' + encodeURIComponent(method.paypal) + '/' + value + code),
    method.revolut && external('Revolut', 'https://revolut.me/' + encodeURIComponent(method.revolut)));
}

function payments(s, result) {
  const { members, me, group, uid, store } = s;
  const allowed = p => canSettle(group, members, uid, p.fromMemberId, p.toMemberId);
  const record = t('Record payment', 'Registrar pago');
  const settled = title(t('All settled up', 'Todo saldado'));
  const suggested = card(title(t('Suggested payments', 'Pagos sugeridos')), result.settled && settled,
    result.suggestions.map(p => stack(paymentRow(s, p), methods(s, p),
      allowed(p) && action(s, record, () => {
        if (confirm(record + ' · ' + money(p.amountMinor, group.baseCurrency) + '?')) {
          return store.recordTransfer(group.id, { ...p, date: today() });
        }
      }))));
  const choices = Object.fromEntries(members.map(m => [m.id, m.name]));
  const from = select(choices, me.id);
  const to = select(choices, members.find(m => m.id !== me.id)?.id);
  const value = amountInput(null, group.baseCurrency);
  value.required = true;
  const when = dateInput(today());
  when.required = true;
  const description = input('', { maxlength: 500 });
  function submit() {
    const payment = { fromMemberId: from.value, toMemberId: to.value, currency: group.baseCurrency,
      amountMinor: minor(value.value, decimalsOf(group.baseCurrency)), date: when.value, note: description.value.trim() || null };
    if (!payment.amountMinor || from.value === to.value) throw new InputError(invalid());
    if (!allowed(payment)) throw new InputError(t('Choose yourself as payer or recipient.', 'Elige tu nombre como pagador o destinatario.'));
    return store.recordTransfer(group.id, payment);
  }
  const typed = members.length > 1 && can('RECORD_PAYMENTS', group, members, uid) && card(title(record),
    form(s, 'transfer', record, async confirmWrite => {
      await confirmWrite(submit());
      value.value = description.value = '';
      value.closest('form')?.removeAttribute('data-dirty');
      s.refresh();
    }, field(t('From', 'De'), from), field(t('To', 'Para'), to), field(amount() + ' · ' + group.baseCurrency, value),
    field(date(), when), field(note(), description)));
  return stack(panes(suggested, typed), title(t('Payments', 'Pagos')),
    [...s.transfers].sort((a,b) => b.date.localeCompare(a.date)).map(p => card(paymentRow(s, p), hint(p.date), p.note,
      allowed(p) && action(s, t('Undo payment', 'Deshacer pago'), () => {
        if (confirm(t('Undo this payment?', '¿Deshacer este pago?'))) return store.deleteTransfer(group.id, p);
      }))));
}

export function detail(s, tab) {
  const { group, members, me, expenses: entries, transfers } = s;
  const path = groupPath(group);
  const code = group.baseCurrency;
  const result = groupExplanation(code, members, entries, transfers);
  const balance = result.members.find(r => r.memberId === me.id)?.balanceMinor ?? 0;
  const why = t('Where does this come from?', '¿De dónde sale esto?');
  const routes = ['', 'balances', 'settle'];
  const labels = [t('Expenses', 'Gastos'), t('Balances', 'Saldos'), t('Settle up', 'Saldar')];
  const current = Math.max(0, routes.indexOf(tab));
  return stack(row(back(), link(membersTitle(), path + '/members'), link(settingsTitle(), path + '/settings')),
    card(hint(t('Your balance', 'Tu saldo')), h('strong', { class: 'hero' }, money(balance, code)),
      button(why, () => explanation(s, result, why), 'quiet')),
    result.invalidEntryIds.length > 0 && hint(t('Some invalid entries were excluded.', 'Se han excluido movimientos no válidos.')),
    h('nav', { class: 'segments', 'aria-label': group.name },
      labels.map((label, i) => piece(i === current, label, i ? path + '/' + routes[i] : path))),
    current === 0 ? expenses(s) : current === 1 ? card(result.members.map(m =>
      row(memberName(members, m.memberId), amountText(money(m.balanceMinor, code))))) : payments(s, result));
}
