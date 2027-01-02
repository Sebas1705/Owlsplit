import { groupBalances, myShare, decimalsOf } from '../../money.js';
import { convertMinor } from '../../payloads.js';
import { t, lang, money, category, createTitle, joinTitle, loading, today } from '../i18n.js';
import { h, groupIcons, stack, row, card, title, hint, link, groupPath, amountText, panes, memberName } from './common.js';

export function home(s) {
  function tile(g) {
    const data = s.data.get(g.id);
    let balance = loading();
    if (data) {
      const me = data.members.find(m => m.userUid === s.uid);
      const result = groupBalances(g.baseCurrency, data.members, data.expenses, data.transfers);
      const value = result.balances[me?.id] ?? 0;
      const label = value > 0 ? t('You’re owed', 'Te deben') : t('You owe', 'Debes');
      balance = !me ? t('Choose your member', 'Elige quién eres') : value === 0 ? t('Settled up', 'Todo saldado')
        : label + ' ' + money(Math.abs(value), g.baseCurrency);
    }
    return h('a', { href: groupPath(g), class: 'tile' },
      h('span', { class: 'badge', 'aria-hidden': 'true' }, Object.hasOwn(groupIcons, g.icon) ? groupIcons[g.icon] : g.icon.slice(0, 3)),
      stack(h('strong', {}, g.name), hint([g.startDate, g.endDate].filter(Boolean).join(' – ') || g.baseCurrency)),
      amountText(balance));
  }
  const archived = g => g.archivedBy.includes(s.uid);
  const current = s.groups.filter(g => !archived(g));
  const past = s.groups.filter(archived);
  return stack(row(link(createTitle(), '#/new', 'primary'), link(joinTitle(), '#/join', 'button')),
    !current.length && card(title(t('No groups yet', 'Sin grupos todavía')),
      hint(t('Create a group or enter an invite code to get started.', 'Crea un grupo o introduce un código de invitación para empezar.'))),
    panes(current.map(tile)), past.length > 0 && title(t('Archived', 'Archivados')), panes(past.map(tile)));
}

const actions = {
  CREATED: ['You added', 'Añadiste', 'added', 'añadió'],
  UPDATED: ['You changed', 'Cambiaste', 'changed', 'cambió'],
  DELETED: ['You deleted', 'Borraste', 'deleted', 'borró'],
  RESTORED: ['You restored', 'Restauraste', 'restored', 'restauró'],
  JOINED: ['You joined the group', 'Te uniste al grupo', 'joined the group', 'se unió al grupo'],
  LEFT: ['You left the group', 'Saliste del grupo', 'left the group', 'salió del grupo'],
  REJOINED: ['You came back to the group', 'Volviste al grupo', 'came back to the group', 'volvió al grupo'],
  GROUP: ['You created the group', 'Creaste el grupo', 'created the group', 'creó el grupo'],
  MEMBER: ['You added', 'Añadiste a', 'added', 'añadió a'],
  TRANSFER: ['You recorded a payment', 'Registraste un pago', 'recorded a payment', 'registró un pago'],
};

function describe(s, g, log) {
  const { members = [], expenses = [], transfers = [] } = s.data.get(g.id) ?? {};
  const { authorUid, entityType, entityId, action, diff = [] } = log;
  const author = members.find(m => m.userUid === authorUid || m.pastUids?.includes(authorUid));
  const me = authorUid === s.uid;
  const kind = action === 'CREATED' && ['GROUP', 'MEMBER', 'TRANSFER'].includes(entityType) ? entityType : action;
  const [en, es, otherEn, otherEs] = actions[kind] ?? actions.UPDATED;
  const who = author?.name ?? t('Someone', 'Alguien');
  const verb = me ? t(en, es) : who + ' ' + t(otherEn, otherEs);
  if (['GROUP', 'JOINED', 'LEFT', 'REJOINED'].includes(kind)) return verb;
  const item = [...members, ...expenses, ...transfers].find(x => x.id === entityId);
  let subject = item?.title || item?.name || diff.find(x => x.field === 'title' || x.field === 'name')?.after;
  if (entityType === 'GROUP') subject = g.name;
  if (entityType === 'TRANSFER') subject = item
    ? memberName(members, item.fromMemberId) + ' → ' + memberName(members, item.toMemberId) + ' · ' + money(item.amountMinor, item.currency)
    : t('a payment', 'un pago');
  return verb + ' ' + (subject || t('an item', 'un elemento'));
}

export function activity(s) {
  const events = s.groups.flatMap(g => (s.logs.get(g.id) ?? []).map(log => ({ g, log })))
    .sort((a, b) => b.log.createdAt - a.log.createdAt);
  if (!events.length) return s.logs.size < s.groups.length ? loading() : card(title(t('No activity yet', 'Sin actividad todavía')),
    hint(t('Expenses and changes in your groups will show up here.', 'Aquí verás los gastos y cambios de tus grupos.')));
  return card(events.map(({ g, log }) => h('a', { href: groupPath(g), class: 'entry' },
    h('strong', {}, describe(s, g, log)), hint(g.name + ' · ' + new Date(log.createdAt).toLocaleString(lang)))));
}

export function stats(s) {
  const totals = new Map();
  for (const { group, members, expenses, transfers } of s.data.values()) {
    const me = members.find(m => m.userUid === s.uid);
    if (!group || !me) continue;
    const base = group.baseCurrency;
    const invalid = groupBalances(base, members, expenses, transfers).invalidEntryIds;
    for (const e of expenses) {
      if (e.date > today() || invalid.includes(e.id)) continue;
      const part = myShare(e, members, me.id);
      if (!part) continue;
      const minor = e.currency === base ? part : convertMinor(part, decimalsOf(e.currency), decimalsOf(base), e.fxRateScaled);
      if (!totals.has(base)) totals.set(base, { sum: 0, months: new Map(), categories: new Map() });
      const total = totals.get(base);
      total.sum += minor;
      const month = e.date.slice(0, 7);
      total.months.set(month, (total.months.get(month) ?? 0) + minor);
      total.categories.set(e.category, (total.categories.get(e.category) ?? 0) + minor);
    }
  }
  if (!totals.size) return hint(s.data.size < s.groups.length ? loading() : t('No spending yet', 'Sin gastos todavía'));
  return stack([...totals].map(([code, total]) => {
    const line = (label, value) => row(label, amountText(money(value, code)));
    return card(h('h2', {}, code), h('strong', { class: 'hero' }, money(total.sum, code)),
      hint(t('Your share, including archived groups', 'Tu parte, incluidos los grupos archivados')),
      panes(stack(title(t('By category', 'Por categoría')),
        [...total.categories].sort((a,b) => b[1] - a[1]).map(([id, n]) => line(category(id), n))),
      stack(title(t('By month', 'Por mes')), [...total.months].sort().reverse().map(([month, n]) =>
        line(new Date(month + '-01T12:00:00').toLocaleDateString(lang, { year: 'numeric', month: 'long' }), n)))));
  }));
}
