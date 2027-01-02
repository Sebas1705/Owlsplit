import { normalizeCode, validCode, displayCode, adminOf, successor } from '../model.js';
import { t, nameLabel, save, membersTitle, settingsTitle, joinTitle } from '../i18n.js';
import { h, icon, groupIcons, groupIcon, accents, avatar, groupTile, card, list, gridList, stack, title, section,
  action, field, required, currencies, form, button, hint, dateInput, weight, setting, dateSetting, radios, appbar,
  listRow, sheet, people, groupPath, toGroup, input, InputError } from './common.js';

const screen = (name, back, body, extra) => ({
  title: name, bar: appbar({ back, heading: h('h1', { tabindex: '-1' }, name) }), body, ...extra,
});

const colourNames = () => ({ BLUE: t('Blue', 'Azul'), ORANGE: t('Orange', 'Naranja'), VIOLET: t('Violet', 'Violeta'),
  GREEN: t('Green', 'Verde'), PINK: t('Pink', 'Rosa'), AMBER: t('Amber', 'Ámbar'), CYAN: t('Cyan', 'Cian'),
  GRAPHITE: t('Graphite', 'Grafito') });

function groupFields(s, old) {
  const name = required(old?.name, 60);
  // An icon or colour this version does not know is kept as it is.
  const icons = Object.entries(groupIcons).map(([key, [, en, es]]) => [key, groupIcon(key), { title: t(en, es), 'aria-label': t(en, es) }]);
  if (old && !Object.hasOwn(groupIcons, old.icon)) icons.push([old.icon, groupIcon(old.icon), { 'aria-label': old.icon }]);
  const colours = accents.map(key => [key, icon('check'), { class: 'accent-' + key, title: colourNames()[key], 'aria-label': colourNames()[key] }]);
  if (old && !accents.includes(old.accent)) colours.push([old.accent, icon('check'), { class: 'accent-BLUE', 'aria-label': old.accent }]);
  const picture = radios('icon', t('Icon', 'Icono'), icons, old?.icon || 'plane', 'icon-grid');
  const accent = radios('accent', t('Colour', 'Color'), colours, old?.accent || 'BLUE', 'dots');
  for (const [control, list_] of [[picture, icons], [accent, colours]]) {
    control.node.querySelectorAll('input').forEach((node, i) => node.setAttribute('aria-label', list_[i][2]['aria-label']));
  }
  const preview = h('div', { class: 'preview' });
  const paint = () => preview.replaceChildren(groupTile({ icon: picture.value, accent: accent.value }, 'huge'));
  picture.onchange(paint);
  accent.onchange(paint);
  paint();
  const money = currencies(old?.baseCurrency || s.profile.preferredCurrency);
  const start = dateInput(old?.startDate);
  const end = dateInput(old?.endDate);
  const me = required(s.profile.displayName, 40);
  async function submit(confirm) {
    if (start.value && end.value && end.value < start.value) {
      throw new InputError(t('Choose an end date on or after the start.', 'Elige una fecha de fin igual o posterior al inicio.'));
    }
    const data = { name: name.value.trim(), icon: picture.value, accent: accent.value,
      baseCurrency: money.value, startDate: start.value || null, endDate: end.value || null };
    if (old) {
      await confirm(s.store.updateGroup(old, data));
      toGroup(old.id);
    } else toGroup(await confirm(s.store.createGroup(data, me.value.trim())));
  }
  const label = text => h('p', { class: 'label' }, text);
  return { submit, items: [h('div', { class: 'panes fields' }, h('div', { class: 'stack' }, preview, field(t('Group name', 'Nombre del grupo'), name), !old && field(nameLabel(), me),
    h('div', {}, label(t('Icon', 'Icono')), picture.node), h('div', {}, label(t('Colour', 'Color')), accent.node)),
    h('div', { class: 'stack' }, card(setting(t('Group currency', 'Divisa del grupo'), money), h('p', { class: 'caption inset' },
      t('Balances are worked out in this currency.', 'Los saldos se calculan en esta divisa.'))),
    list(t('Trip dates (optional)', 'Fechas del viaje (opcional)'),
      dateSetting(t('Start date', 'Fecha de inicio'), start), dateSetting(t('End date', 'Fecha de fin'), end))))] };
}

export function groupForm(s) {
  const { submit, items } = groupFields(s);
  return screen(t('New group', 'Nuevo grupo'), '#/', h('div', { class: 'narrow' },
    form(s, 'group', t('Create group', 'Crear grupo'), submit, ...items)));
}

export function join(s, code) {
  const text = required(code || '', 500);
  text.setAttribute('autocapitalize', 'characters');
  text.setAttribute('autocomplete', 'off');
  const preview = h('div', {});
  async function check() {
    const value = normalizeCode(text.value.split('#/join/').pop());
    const invite = validCode(value) && await s.store.previewInvite(value);
    if (!invite) throw new InputError(t('Invalid invite. Ask for a new code.', 'Invitación no válida. Pide otro código.'));
    preview.replaceChildren(h('section', { class: 'card found' }, groupTile({ icon: invite.groupIcon, accent: 'BLUE' }, 'large'),
      title(invite.groupName), hint(people(invite.memberCount)),
      action(s, joinTitle(), async confirm => toGroup(await confirm(s.store.join(invite))), 'primary')));
    text.closest('form').dataset.dirty = 'true';
  }
  text.oninput = () => preview.replaceChildren();
  return screen(joinTitle(), '#/', h('div', { class: 'narrow stack' },
    hint(t('Paste the link you were sent or type the code.', 'Pega el enlace que te han enviado o escribe el código.')),
    form(s, 'join', t('Preview', 'Vista previa'), check, field(t('Invite link or code', 'Enlace o código de invitación'), text), preview)));
}

export function identify(s) {
  const name = required(s.profile.displayName, 40);
  return screen(s.group.name, '#/', h('div', { class: 'narrow stack' }, title(t('Who are you?', '¿Quién eres?')),
    hint(t('Choose your name to keep your expenses and balance.', 'Elige tu nombre para conservar tus gastos y tu saldo.')),
    h('section', { class: 'card list' }, s.members.filter(m => !m.userUid && m.active).map(m => action(s,
      [avatar(m), h('span', { class: 'text' }, h('span', { class: 'main' }, m.name))], () => {
        if (confirm(t('Are you ', '¿Eres ') + m.name + '?')) return s.store.claimMember(s.group.id, m.id);
      }, 'item'))),
    card(form(s, 'add-me', t('I’m new', 'Soy nuevo'), () => s.store.addMeAsMember(s.group.id, name.value.trim()),
      field(nameLabel(), name))),
    leave(s)));
}

const isAdminMember = (s, m) => m.id === adminOf(s.group, s.members)?.id;

const details = (s, m) => [m.userUid ? t('With account', 'Con cuenta') : t('No account', 'Sin cuenta'),
  t('Weight ', 'Peso ') + m.defaultWeight, isAdminMember(s, m) && t('Admin', 'Admin'),
  !m.active && t('Inactive', 'Inactivo')].filter(Boolean).join(' · ');

function memberSheet(s, m) {
  const name = required(m?.name, 40);
  const count = weight(m?.defaultWeight ?? 1);
  const label = m ? save() : t('Add member', 'Añadir miembro');
  const alert = h('p', { class: 'form-error', role: 'alert' });
  async function submit(confirm) {
    const changes = { name: name.value.trim() };
    if (s.admin) changes.defaultWeight = Number(count.value);
    if (m) await confirm(s.store.updateMember(s.group.id, m, changes));
    else await confirm(s.store.addMember(s.group.id, changes));
    dialog.close();
  }
  const dialog = sheet(m ? m.name : label,
    form(s, m?.id || 'add', label, submit, field(t('Name', 'Nombre'), name),
      s.admin && field(t('Default weight', 'Peso predeterminado'), count), alert),
    s.admin && m && m.id !== s.me.id && action(s, m.active ? t('Deactivate', 'Desactivar') : t('Reactivate', 'Reactivar'),
      async confirm => {
        await confirm(s.store.setMemberActive(s.group.id, m, !m.active));
        dialog.close();
      }, 'textbtn'));
}

export function members(s) {
  const rows = s.members.map(m => {
    const editable = s.admin || m.id === s.me.id;
    return listRow({ leading: avatar(m), main: m.name + (m.id === s.me.id ? t(' (you)', ' (tú)') : ''), sub: details(s, m),
      cls: m.active ? '' : 'inactive', onclick: editable ? () => memberSheet(s, m) : null });
  });
  return screen(membersTitle(), groupPath(s.group), h('div', { class: 'narrow' }, gridList(null, rows)),
    { footer: s.admin && h('div', { class: 'submit' }, button(t('Add member', 'Añadir miembro'), () => memberSheet(s), 'primary')) });
}

function inviteCard(s) {
  const output = h('div', { class: 'stack' });
  async function publish(confirm, renew = false) {
    output.closest('form').dataset.dirty = 'true';
    if (renew) output.replaceChildren();
    const code = await confirm(renew ? s.store.renewInvite(s.group.id) : s.store.publishInvite(s.group.id));
    const url = location.origin + '/app#/join/' + code;
    const value = input(url, { readonly: true });
    const copy = button(t('Copy link', 'Copiar enlace'), async () => {
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = t('Copied', 'Copiado');
      } catch { value.select(); }
    }, 'textbtn');
    output.replaceChildren(h('p', { class: 'code' }, displayCode(code)), field(t('Invite link', 'Enlace de invitación'), value),
      navigator.share && button(t('Share link', 'Compartir enlace'),
        () => navigator.share({ title: s.group.name, url }).catch(() => value.select()), 'primary'), copy);
  }
  return card(title(t('Invite people', 'Invitar al grupo')),
    hint(t('Share the link or say the code: whoever opens it can join and say who they are.',
      'Comparte el enlace o di el código: quien lo abra podrá unirse y elegir quién es.')),
    form(s, 'invite', t('Get invite link', 'Obtener enlace de invitación'), publish, output,
      s.admin && action(s, t('New code', 'Nuevo código'), confirmWrite => {
        if (confirm(t('Invalidate the old link and code?', '¿Invalidar el enlace y el código anteriores?'))) return publish(confirmWrite, true);
      }, 'textbtn')));
}

function leave(s) {
  const heir = s.admin && successor(s.members.filter(m => s.group.memberUids.includes(m.userUid)), s.uid);
  const label = t('Leave group', 'Salir del grupo');
  return action(s, [icon('logout'), h('span', { class: 'name' }, label)], async confirmWrite => {
    const message = heir ? t(heir.name + ' will become admin.', heir.name + ' pasará a administrar el grupo.') : '';
    if (!confirm(label + '? ' + message)) return;
    await confirmWrite(s.store.leaveGroup(s.group.id));
    location.hash = '#/';
  }, 'setting danger');
}

export function settings(s) {
  const archived = s.group.archivedBy.includes(s.uid);
  const edit = s.admin && groupFields(s, s.group);
  return screen(settingsTitle(), groupPath(s.group), h('div', { class: 'panes editor' },
    edit && h('div', {}, form(s, 'group', save(), edit.submit, ...edit.items)),
    stack(inviteCard(s), h('section', { class: 'card list' },
      action(s, [icon(archived ? 'refresh' : 'download'), h('span', { class: 'name' },
        archived ? t('Unarchive', 'Desarchivar') : t('Archive', 'Archivar'))],
      () => s.store.setArchived(s.group, !archived), 'setting'), leave(s)))));
}
