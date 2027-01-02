import { groupBalances, groupExplanation, myShare, decimalsOf } from '../../money.js';
import { convertMinor } from '../../payloads.js';
import { t, lang, money, sentence, category, createTitle, joinTitle, loading, today, warning, linkGoogle } from '../i18n.js';
import { h, svg, icon, logo, iconTile, groupTile, categoryIcons, accents, amountNode, list, gridList, stack, card, hint, wide,
  link, button, action, listRow, groupPath, memberName, dayLabel, people, sheet, radios, section } from './common.js';

/** Your balance in one group, or null while it loads or when you have not said who you are. */
function balanceOf(s, g) {
  const data = s.data.get(g.id);
  const me = data?.members.find(m => m.userUid === s.uid);
  if (!me) return null;
  return groupBalances(g.baseCurrency, data.members, data.expenses, data.transfers).balances[me.id] ?? 0;
}

function groupRow(s, g) {
  const data = s.data.get(g.id);
  const value = balanceOf(s, g);
  const end = !data ? h('span', { class: 'sub' }, loading())
    : value === null ? h('span', { class: 'sub' }, t('Choose your member', 'Elige quién eres'))
      : amountNode(value, g.baseCurrency, { plus: true, cls: 'flat' });
  const count = data?.members.filter(m => m.active).length;
  return listRow({ href: groupPath(g), leading: groupTile(g), main: g.name,
    sub: count ? people(count) : g.baseCurrency, end });
}

/** "Expense" and "Settle up" need a group: the only one, or the one picked in a sheet. */
function pickGroup(groups, heading, path) {
  return () => {
    if (groups.length === 1) location.hash = path(groups[0]);
    else if (!groups.length) location.hash = '#/new';
    else {
      const dialog = sheet(heading, list(null, groups.map(g => listRow({
        leading: groupTile(g), main: g.name, onclick: () => { dialog.close(); location.hash = path(g); },
      }))));
    }
  };
}

function quickAction(name, label, props) {
  const content = [h('span', { class: 'round' }, icon(name)), h('span', {}, label)];
  return props.href ? h('a', { class: 'quick', ...props }, content) : h('button', { type: 'button', class: 'quick', ...props }, content);
}

function hero(s, groups) {
  const code = s.profile.preferredCurrency;
  let total = 0;
  const others = new Map();
  for (const g of groups) {
    const value = balanceOf(s, g) ?? 0;
    if (g.baseCurrency === code) total += value;
    else if (value) others.set(g.baseCurrency, (others.get(g.baseCurrency) ?? 0) + value);
  }
  const rest = [...others].map(([c, value]) => (value > 0 ? '+' : '') + money(value, c)).join(' · ');
  return h('div', { class: 'hero-block' },
    h('p', { class: 'caption' }, t('Total balance', 'Balance total') + ' · ' + code),
    amountNode(total, code, { plus: true, cls: 'display' }),
    rest && h('p', { class: 'caption' }, t('and ', 'y ') + rest + t(' in groups in other currencies', ' en grupos en otras divisas')));
}

/** The groups beside an open one, where the screen has room for both. */
export function groupNav(s, open) {
  const rows = s.groups.filter(g => !g.archivedBy.includes(s.uid) || g.id === open.id).map(g => {
    const row = groupRow(s, g);
    if (g.id === open.id) row.setAttribute('aria-current', 'page');
    return row;
  });
  return h('nav', { class: 'group-nav', 'aria-label': t('Groups', 'Grupos') }, list(t('Groups', 'Grupos'), rows),
    link(t('Home', 'Inicio'), '#/', 'textbtn'), link(createTitle(), '#/new', 'textbtn'));
}

/** Across the current groups, what is left to pay that involves you and the latest expenses: views of
    what is already loaded, for the room a big screen has. */
function overview(s, groups) {
  const due = [];
  const recent = [];
  for (const g of groups) {
    const data = s.data.get(g.id);
    const me = data?.members.find(m => m.userUid === s.uid);
    if (!me) continue;
    const { suggestions, invalidEntryIds } = groupExplanation(g.baseCurrency, data.members, data.expenses, data.transfers);
    for (const p of suggestions) {
      if (p.fromMemberId === me.id || p.toMemberId === me.id) due.push({ g, p, data, me });
    }
    for (const e of data.expenses) if (!invalidEntryIds.includes(e.id)) recent.push({ g, e });
  }
  recent.sort((a, b) => String(b.e.date).localeCompare(String(a.e.date)) || b.e.createdAt - a.e.createdAt);
  // An entry the ledger accepts may still hold something that cannot be drawn (an unknown currency): it
  // is left out here rather than taking the whole screen with it.
  const latest = recent.map(({ g, e }) => {
    try {
      return listRow({ href: groupPath(g), leading: iconTile(categoryIcons[e.category] ?? 'dots'), main: e.title,
        sub: g.name + ' · ' + dayLabel(e.date), end: amountNode(e.amountMinor, e.currency, { cls: 'flat' }) });
    } catch { return null; }
  }).filter(Boolean).slice(0, 10);
  return [due.length > 0 && list(t('To settle up', 'Por saldar'), due.map(({ g, p, data, me }) => listRow({
    href: groupPath(g) + '/settle', leading: iconTile('arrowsLeftRight', 'accented'), cls: 'wrap',
    main: sentence({ group: g, members: data.members, me }, p), sub: g.name,
  }))), latest.length > 0 && list(t('Latest expenses', 'Últimos gastos'), latest)];
}

export function home(s) {
  const archived = g => g.archivedBy.includes(s.uid);
  const current = s.groups.filter(g => !archived(g));
  const past = s.groups.filter(archived);
  const newExpense = pickGroup(current, t('New expense in…', 'Nuevo gasto en…'), g => groupPath(g) + '/expense/new');
  const settle = pickGroup(current, t('Settle up in…', 'Saldar en…'), g => groupPath(g) + '/settle');
  const quick = h('div', { class: 'quick-row' },
    quickAction('plus', t('Expense', 'Gasto'), { onclick: newExpense }),
    quickAction('arrowsLeftRight', t('Settle up', 'Saldar'), { onclick: settle }),
    quickAction('userPlus', t('Group', 'Grupo'), { href: '#/new', 'aria-label': createTitle() }),
    quickAction('link', t('Join', 'Unirme'), { href: '#/join', 'aria-label': joinTitle() }));
  const protect = s.user.isAnonymous && !localStorage.getItem('owlsplit.protect.dismissed') && card(
    h('div', { class: 'callout' }, iconTile('shieldCheck', 'accented'),
      h('div', {}, h('h2', {}, t('Keep your groups safe', 'Protege tus grupos')), hint(warning()))),
    h('div', { class: 'callout-actions' },
      button(t('Not now', 'Ahora no'), () => { localStorage.setItem('owlsplit.protect.dismissed', '1'); s.refresh(); }, 'textbtn'),
      action(s, t('Link', 'Vincular'), s.google, 'primary compact', { 'aria-label': linkGoogle() })));
  if (!s.groups.length) {
    return h('div', { class: 'stack' }, h('div', { class: 'empty' }, logo(),
      h('h2', {}, t('Create your first group', 'Crea tu primer grupo')),
      hint(t('Add expenses and Owlsplit works out who owes whom.', 'Apunta gastos y Owlsplit calcula quién debe a quién.')),
      link(t('Create group', 'Crear grupo'), '#/new', 'primary'),
      link(t('I have an invite code', 'Tengo un código de invitación'), '#/join', 'textbtn')), s.installCard, protect);
  }
  const groups = current.length > 0 && gridList(t('Groups', 'Grupos'), current.map(g => groupRow(s, g)));
  return h('div', { class: 'panes home' },
    stack(hero(s, current), quick, s.installCard, protect),
    stack(groups, past.length > 0 && gridList(t('Archived', 'Archivados'), past.map(g => groupRow(s, g)))),
    wide.matches && stack(overview(s, current)));
}

const actions = {
  CREATED: ['You added', 'Añadiste', 'added', 'añadió', 'plus'],
  UPDATED: ['You changed', 'Cambiaste', 'changed', 'cambió', 'pencil'],
  DELETED: ['You deleted', 'Borraste', 'deleted', 'borró', 'trash'],
  RESTORED: ['You restored', 'Restauraste', 'restored', 'restauró', 'refresh'],
  JOINED: ['You joined the group', 'Te uniste al grupo', 'joined the group', 'se unió al grupo', 'userPlus'],
  LEFT: ['You left the group', 'Saliste del grupo', 'left the group', 'salió del grupo', 'userMinus'],
  REJOINED: ['You came back to the group', 'Volviste al grupo', 'came back to the group', 'volvió al grupo', 'userPlus'],
  GROUP: ['You created the group', 'Creaste el grupo', 'created the group', 'creó el grupo', 'users'],
  MEMBER: ['You added', 'Añadiste a', 'added', 'añadió a', 'userPlus'],
  TRANSFER: ['You recorded a payment', 'Registraste un pago', 'recorded a payment', 'registró un pago', 'arrowsLeftRight'],
};

function describe(s, g, log) {
  const { members = [], expenses = [], transfers = [] } = s.data.get(g.id) ?? {};
  const { authorUid, entityType, entityId, action: done, diff = [] } = log;
  const author = members.find(m => m.userUid === authorUid || m.pastUids?.includes(authorUid));
  const me = authorUid === s.uid;
  const kind = done === 'CREATED' && ['GROUP', 'MEMBER', 'TRANSFER'].includes(entityType) ? entityType : done;
  const [en, es, otherEn, otherEs, picture] = actions[kind] ?? actions.UPDATED;
  const who = author?.name ?? t('Someone', 'Alguien');
  const verb = me ? t(en, es) : who + ' ' + t(otherEn, otherEs);
  if (['GROUP', 'JOINED', 'LEFT', 'REJOINED'].includes(kind)) return [picture, verb];
  const item = [...members, ...expenses, ...transfers].find(x => x.id === entityId);
  let subject = item?.title || item?.name || diff.find(x => x.field === 'title' || x.field === 'name')?.after;
  if (entityType === 'GROUP') subject = g.name;
  if (entityType === 'TRANSFER') subject = item
    ? memberName(members, item.fromMemberId) + ' → ' + memberName(members, item.toMemberId) + ' · ' + money(item.amountMinor, item.currency)
    : t('a payment', 'un pago');
  return [picture, verb + ' ' + (subject || t('an item', 'un elemento'))];
}

export function activity(s) {
  const events = s.groups.flatMap(g => (s.logs.get(g.id) ?? []).map(log => ({ g, log })))
    .sort((a, b) => b.log.createdAt - a.log.createdAt);
  if (!events.length) {
    return s.logs.size < s.groups.length ? h('p', { class: 'loading' }, loading())
      : h('div', { class: 'empty' }, logo(), h('h2', {}, t('No activity yet', 'Sin actividad todavía')),
        hint(t('Expenses and changes in your groups will show up here.', 'Aquí verás los gastos y cambios de tus grupos.')));
  }
  const days = new Map();
  for (const event of events) {
    const at = new Date(event.log.createdAt);
    const day = new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    days.set(day, [...days.get(day) ?? [], event]);
  }
  return h('div', { class: 'panes activity' }, [...days].map(([day, entries]) => stack(section(dayLabel(day)), gridList(null, entries.map(({ g, log }) => {
    const [picture, text] = describe(s, g, log);
    return listRow({ href: groupPath(g), cls: 'entry', leading: iconTile(picture, 'accented'), main: text,
      sub: g.name + ' · ' + new Date(log.createdAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) });
  })))));
}

// ---- Stats ----

let period = 'all';

const since = () => period === 'month' ? today().slice(0, 7) : period === 'year' ? today().slice(0, 4) : '';

function spending(s) {
  const totals = new Map();
  for (const { group, members, expenses, transfers } of s.data.values()) {
    const me = members.find(m => m.userUid === s.uid);
    if (!group || !me) continue;
    const base = group.baseCurrency;
    const invalid = groupBalances(base, members, expenses, transfers).invalidEntryIds;
    for (const e of expenses) {
      if (e.date > today() || !e.date.startsWith(since()) || invalid.includes(e.id)) continue;
      const convert = value => e.currency === base ? value
        : convertMinor(value, decimalsOf(e.currency), decimalsOf(base), e.fxRateScaled);
      const part = myShare(e, members, me.id);
      const paid = e.payers[me.id] ?? 0;
      if (!part && !paid) continue;
      if (!totals.has(base)) totals.set(base, { sum: 0, paid: 0, count: 0, groups: new Map(), months: new Map(), categories: new Map() });
      const total = totals.get(base);
      total.paid += paid ? convert(paid) : 0;
      if (!part) continue;
      const mine = convert(part);
      total.sum += mine;
      total.count++;
      const add = (map, key) => map.set(key, (map.get(key) ?? 0) + mine);
      add(total.groups, group);
      add(total.months, e.date.slice(0, 7));
      add(total.categories, e.category);
    }
  }
  return totals;
}

const sorted = map => [...map].sort((a, b) => b[1] - a[1]);
const fill = i => 'fill accent-' + accents[i % accents.length];

/** A single bar split in proportion, as the group summary draws it. */
export function stackedBar(values) {
  const total = values.reduce((sum, value) => sum + value, 0) || 1;
  let x = 0;
  return svg('svg', { viewBox: '0 0 1000 10', preserveAspectRatio: 'none', class: 'bar', 'aria-hidden': 'true' },
    values.map((value, i) => {
      const width = value / total * 1000;
      const rect = svg('rect', { x, y: 0, width: Math.max(0, width - (i < values.length - 1 ? 6 : 0)), height: 10, class: fill(i) });
      x += width;
      return rect;
    }));
}

function donut(values, total, code) {
  const sum = values.reduce((a, b) => a + b, 0) || 1;
  let offset = 0;
  const arcs = values.map((value, i) => {
    const length = value / sum * 100;
    const arc = svg('circle', { cx: 60, cy: 60, r: 50, pathLength: 100, class: 'arc accent-' + accents[i % accents.length],
      'stroke-dasharray': Math.max(0.2, length - (values.length > 1 ? 0.7 : 0)) + ' 100', 'stroke-dashoffset': -offset });
    offset += length;
    return arc;
  });
  return h('div', { class: 'donut' }, svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, arcs),
    h('div', {}, h('span', { class: 'caption' }, t('Total', 'Total')), amountNode(total, code, { cls: 'flat' })));
}

const share = (value, total, code) => h('span', { class: 'two' }, amountNode(value, code, { cls: 'flat' }),
  h('span', { class: 'sub' }, Math.round(value / (total || 1) * 100) + (lang === 'es' ? ' %' : '%')));

function currencyStats(code, total) {
  const groups = sorted(total.groups);
  const byCategory = sorted(total.categories);
  const months = [...total.months].sort().reverse();
  const most = Math.max(...total.months.values(), 1);
  return stack(
    h('div', { class: 'hero-block' },
      h('p', { class: 'caption' }, t('My share', 'Mi parte') + ' · ' + code),
      amountNode(total.sum, code, { cls: 'display' }),
      h('p', { class: 'hint' }, t('You paid ', 'Has pagado ') + money(total.paid, code) + ' · ' + total.count
        + (total.count === 1 ? t(' expense', ' gasto') : t(' expenses', ' gastos'))),
      h('p', { class: 'caption' }, t('Your share of each expense: what you used, not what you paid for others. Archived groups count too.',
        'Tu parte de cada gasto: lo que consumiste, no lo que pagaste por otros. Los grupos archivados también cuentan.'))),
    total.count > 0 && h('div', { class: 'panes stats' },
      list(t('By group', 'Por grupo'), h('div', { class: 'inset' }, stackedBar(groups.map(g => g[1]))),
        groups.map(([g, value]) => listRow({ href: groupPath(g), leading: groupTile(g), main: g.name, end: share(value, total.sum, code) }))),
      list(t('By category', 'Por categoría'), donut(byCategory.map(c => c[1]), total.sum, code),
        byCategory.map(([id, value], i) => listRow({ leading: iconTile(categoryIcons[id] ?? 'dots', 'accent-' + accents[i % accents.length]),
          main: category(id), end: share(value, total.sum, code) }))),
    list(t('By month', 'Por mes'), months.map(([month, value]) => h('div', { class: 'month' },
      h('span', {}, new Date(month + '-01T12:00:00').toLocaleDateString(lang, { year: 'numeric', month: 'long' })),
      amountNode(value, code, { cls: 'flat' }),
      svg('svg', { viewBox: '0 0 1000 8', preserveAspectRatio: 'none', class: 'bar thin', 'aria-hidden': 'true' },
        svg('rect', { x: 0, y: 0, width: value / most * 1000, height: 8, class: fill(0) })))))));
}

export function stats(s) {
  const periods = radios('period', t('Period', 'Periodo'), [['month', t('This month', 'Este mes')],
    ['year', t('This year', 'Este año')], ['all', t('All', 'Todo')]], period, 'segments');
  periods.node.setAttribute('data-live', '');
  periods.onchange(() => { period = periods.value; s.refresh(); });
  const totals = spending(s);
  return stack(periods.node, totals.size ? [...totals].map(([code, total]) => currencyStats(code, total))
    : h('p', { class: 'empty' }, s.data.size < s.groups.length ? loading() : t('No spending yet', 'Sin gastos todavía')));
}
