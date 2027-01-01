import { normalizeCode, validCode, displayCode, adminOf, successor } from '../model.js';
import { t, nameLabel, save, membersTitle, settingsTitle, joinTitle } from '../i18n.js';
import { h, groupIcons, card, stack, row, panes, title, action, field, required, currencies, form, button, hint, back,
  select, dateInput, weight, currencyField, groupPath, toGroup, input, InputError } from './common.js';

export function groupForm(s, old) {
  const name = required(old?.name, 60);
  const icons = { ...groupIcons };
  if (old && !Object.hasOwn(icons, old.icon)) icons[old.icon] = old.icon;
  const icon = select(icons, old?.icon || 'plane');
  const colours = { BLUE: t('Blue', 'Azul'), GREEN: t('Green', 'Verde'), ORANGE: t('Orange', 'Naranja'),
    VIOLET: t('Violet', 'Violeta'), PINK: t('Pink', 'Rosa'), CYAN: t('Cyan', 'Cian'),
    GRAPHITE: t('Graphite', 'Grafito'), AMBER: t('Amber', 'Ámbar') };
  if (old && !Object.hasOwn(colours, old.accent)) colours[old.accent] = old.accent;
  const accent = select(colours, old?.accent || 'BLUE');
  const currency = currencies(old?.baseCurrency || s.profile.preferredCurrency);
  const start = dateInput(old?.startDate);
  const end = dateInput(old?.endDate);
  const me = required(s.profile.displayName, 40);
  async function submit(confirm) {
    if (start.value && end.value && end.value < start.value) {
      throw new InputError(t('Choose an end date on or after the start.', 'Elige una fecha de fin igual o posterior al inicio.'));
    }
    const data = { name: name.value.trim(), icon: icon.value.trim(), accent: accent.value,
      baseCurrency: currency.value, startDate: start.value || null, endDate: end.value || null };
    if (old) {
      await confirm(s.store.updateGroup(old, data));
      toGroup(old.id);
    }
    else toGroup(await confirm(s.store.createGroup(data, me.value.trim())));
  }
  return stack(!old && back(), card(form(s, 'group', old ? save() : t('Create group', 'Crear grupo'), submit,
    field(t('Group name', 'Nombre del grupo'), name), !old && field(nameLabel(), me),
    row(field(t('Icon', 'Icono'), icon), field(t('Colour', 'Color'), accent)),
    currencyField(currency), row(field(t('Start date', 'Fecha de inicio'), start), field(t('End date', 'Fecha de fin'), end)))));
}

export function join(s, code) {
  const text = required(code || '', 500);
  const preview = h('div', {});
  async function check() {
    const value = normalizeCode(text.value.split('#/join/').pop());
    const invite = validCode(value) && await s.store.previewInvite(value);
    if (!invite) throw new InputError(t('Invalid invite. Ask for a new code.', 'Invitación no válida. Pide otro código.'));
    preview.replaceChildren(card(title(invite.groupName),
      hint(invite.memberCount + (invite.memberCount === 1 ? t(' member', ' miembro') : t(' members', ' miembros'))),
      action(s, joinTitle(), async confirm => toGroup(await confirm(s.store.join(invite))), 'primary')));
    text.closest('form').dataset.dirty = 'true';
  }
  text.oninput = () => preview.replaceChildren();
  return [joinTitle(), stack(back(), card(form(s, 'join', t('Preview', 'Vista previa'), check,
    field(t('Invite link or code', 'Enlace o código de invitación'), text), preview)))];
}

export function identify(s) {
  const name = required(s.profile.displayName, 40);
  return stack(back(), card(title(t('Who are you?', '¿Quién eres?')),
    hint(t('Choose your name to keep your expenses and balance.', 'Elige tu nombre para conservar tus gastos y tu saldo.')),
    s.members.filter(m => !m.userUid && m.active).map(m => action(s, m.name, () => {
      if (confirm(t('Are you ', '¿Eres ') + m.name + '?')) return s.store.claimMember(s.group.id, m.id);
    }))),
    card(form(s, 'add-me', t('I’m new', 'Soy nuevo'), () => s.store.addMeAsMember(s.group.id, name.value.trim()),
      field(nameLabel(), name))),
    leave(s));
}

function memberForm(s, m) {
  const name = required(m?.name, 40);
  const count = weight(m?.defaultWeight ?? 1);
  const editable = s.admin || m?.id === s.me.id;
  const label = m ? save() : t('Add member', 'Añadir miembro');
  async function submit(confirm) {
    const changes = { name: name.value.trim() };
    if (s.admin) changes.defaultWeight = Number(count.value);
    if (m) await confirm(s.store.updateMember(s.group.id, m, changes));
    else await confirm(s.store.addMember(s.group.id, changes));
    if (!m) {
      name.value = '';
      count.value = '1';
    }
    name.closest('form')?.removeAttribute('data-dirty');
    s.refresh();
  }
  return card(m && row(title(m.name), m.id === s.me.id && hint(t('You', 'Tú')),
    m.id === adminOf(s.group, s.members)?.id && hint(t('Admin', 'Administrador')),
    !m.active && hint(t('Inactive', 'Inactivo'))),
  editable ? form(s, m?.id || 'add', label, submit, field(t('Name', 'Nombre'), name),
    s.admin && field(t('Default weight', 'Peso predeterminado'), count)) : hint(t('Weight', 'Peso') + ' · ' + m.defaultWeight),
  s.admin && m && m.id !== s.me.id && action(s, m.active ? t('Deactivate', 'Desactivar') : t('Reactivate', 'Reactivar'),
    () => s.store.setMemberActive(s.group.id, m, !m.active)));
}

export function members(s) {
  return [membersTitle(), stack(back(groupPath(s.group)), panes(s.admin && memberForm(s), s.members.map(m => memberForm(s, m))))];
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
    });
    output.replaceChildren(title(displayCode(code)), field(t('Invite link', 'Enlace de invitación'), value), copy,
      navigator.share && button(t('Share', 'Compartir'), () => navigator.share({ title: s.group.name, url }).catch(() => value.select())));
  }
  return card(title(t('Invite people', 'Invitar')), form(s, 'invite', t('Get invite link', 'Obtener enlace de invitación'), publish, output, s.admin && action(s, t('New code', 'Nuevo código'), confirmWrite => {
      if (confirm(t('Invalidate the old link and code?', '¿Invalidar el enlace y el código anteriores?'))) return publish(confirmWrite, true);
    })));
}

function leave(s) {
  const heir = s.admin && successor(s.members.filter(m => s.group.memberUids.includes(m.userUid)), s.uid);
  const label = t('Leave group', 'Salir del grupo');
  return action(s, label, async confirmWrite => {
    const message = heir ? t(heir.name + ' will become admin.', heir.name + ' pasará a administrar el grupo.') : '';
    if (!confirm(label + '? ' + message)) return;
    await confirmWrite(s.store.leaveGroup(s.group.id));
    location.hash = '#/';
  }, 'danger');
}

export function settings(s) {
  const archived = s.group.archivedBy.includes(s.uid);
  return [settingsTitle(), stack(back(groupPath(s.group)), panes(s.admin && groupForm(s, s.group),
    stack(inviteCard(s), card(action(s, archived ? t('Unarchive', 'Desarchivar') : t('Archive', 'Archivar'),
      () => s.store.setArchived(s.group, !archived)), leave(s)))))];
}
