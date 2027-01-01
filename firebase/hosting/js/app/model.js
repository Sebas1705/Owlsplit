import { CURRENCIES, MAX_EXPENSE_MINOR, expenseNet } from '../money.js';
import { RATE_ONE, expenseDiff as changedExpense, newMember, newExpense, newTransfer, profileDoc } from '../payloads.js';

export { changelogEntry } from '../payloads.js';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function inviteCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export function normalizeCode(text) {
  return text.trim().split('/j/').pop().toUpperCase().replace(/[^\p{L}\p{Nd}]/gu, '').slice(0, 8);
}

export const validCode = (code) => code.length === 8 && [...code].every((c) => alphabet.includes(c));
export const displayCode = (code) => code.match(/.{1,4}/g)?.join(' ') ?? '';

export function adminOf(group, members) {
  return members.find((m) => group.adminMemberId == null ? m.userUid === group.createdBy : m.id === group.adminMemberId) ?? null;
}

export const isAdmin = (group, members, uid) => uid != null && adminOf(group, members)?.userUid === uid;
export const isAdminless = (group, members) => adminOf(group, members) === null;

export function can(permission, group, members, uid) {
  const me = members.find((m) => m.userUid === uid);
  return isAdmin(group, members, uid) || (!!me && !me.deniedPermissions?.includes(permission));
}

export function canSettle(group, members, uid, from, to) {
  const me = members.find((m) => m.userUid === uid);
  return isAdmin(group, members, uid) || (!!me && !me.deniedPermissions?.includes('RECORD_PAYMENTS')
    && (me.id === from || me.id === to));
}

export function successor(members, uid) {
  return members.filter((m) => m.active && m.userUid != null && m.userUid !== uid)
    .sort((a, b) => a.sortKey - b.sortKey)[0] ?? null;
}

const permissions = ['ADD_EXPENSES', 'EDIT_EXPENSES', 'RECORD_PAYMENTS'];
const denied = (m) => permissions.filter((p) => m.deniedPermissions?.includes(p));

function diff(fields, old, next) {
  return fields.map((field) => ({
    field, before: old?.[field]?.toString() ?? null, after: next[field]?.toString() ?? null,
  })).filter((change) => change.before !== change.after);
}

export function expenseDiff(old, next) {
  return changedExpense(old ?? {}, next);
}

export function groupDiff(old, next) {
  const fields = ['name', 'icon', 'accent', 'baseCurrency', 'startDate', 'endDate'];
  if (old) fields.push('adminMemberId');
  return diff(fields, old, next);
}

export function memberDiff(old, next) {
  const changes = diff(['name', 'defaultWeight', 'active', 'userUid'], old, next);
  if (old) {
    const before = denied(old).join(',') || null;
    const after = denied(next).join(',') || null;
    if (before !== after) changes.push({ field: 'deniedPermissions', before, after });
  }
  return changes;
}

export function stamp(f, uid, old) {
  return { version: (old?.version ?? 0) + 1, updatedAt: f.serverTimestamp(), updatedBy: uid, deleted: old?.deleted ?? false };
}

export function groupDoc(f, uid, input, adminMemberId, now = Date.now()) {
  const { name, icon, accent, baseCurrency, startDate = null, endDate = null } = input;
  if (!name?.trim() || name.trim().length > 60 || !icon || icon.length > 40 || !accent || accent.length > 20
      || !CURRENCIES.includes(baseCurrency)) throw new Error('Invalid group');
  return {
    name: name.trim(), icon, accent, baseCurrency, startDate, endDate, inviteCode: inviteCode(),
    memberUids: [uid], archivedBy: [], createdBy: uid, createdAt: now, adminMemberId, ...stamp(f, uid),
  };
}

export function memberDoc(f, uid, input, old = null) {
  const m = { ...old, ...input };
  const weight = m.defaultWeight ?? 1;
  if (!m.name?.trim() || m.name.trim().length > 40 || !optional(m.avatar, 300)
      || !Number.isInteger(weight) || weight < 1 || weight > 100) throw new Error('Invalid member');
  return {
    ...newMember(f, uid, m.name, m.sortKey), avatar: m.avatar ?? null, defaultWeight: weight,
    userUid: m.userUid ?? null, active: m.active ?? true, payMethods: m.payMethods ?? null,
    pastUids: m.pastUids ?? [], linked: m.linked ?? false, deniedPermissions: m.deniedPermissions ?? [], ...stamp(f, uid, old),
  };
}

function origin(uid, old, now) {
  return { createdBy: old?.createdBy ?? uid, createdAt: old?.createdAt ?? now };
}

export function expenseDoc(f, uid, input, byMember, old = null, now = Date.now()) {
  const e = { ...old, ...input };
  return {
    ...newExpense(f, uid, { ...e, now, byMember }), note: e.note ?? null, payers: e.payers,
    receiptUrl: old?.receiptUrl ?? null, recurrenceId: old?.recurrenceId ?? null,
    ...origin(uid, old, now), ...stamp(f, uid, old),
  };
}

export function transferDoc(f, uid, input, byMember, old = null, now = Date.now()) {
  return {
    ...newTransfer(f, uid, { ...input, now, byMember }), note: input.note ?? null,
    fxRateScaled: input.fxRateScaled ?? RATE_ONE, ...origin(uid, old, now), ...stamp(f, uid, old),
  };
}

export function inviteDoc(uid, group, members, now = Date.now()) {
  return {
    groupId: group.id, groupName: group.name, groupIcon: group.icon,
    memberCount: members.filter((m) => m.active && !m.deleted).length, createdBy: uid, createdAt: now,
  };
}

export function userDoc(f, profile) {
  const { displayName, preferredCurrency, avatar, linkedProviders, payMethods } = profile;
  const doc = profileDoc(f, { name: displayName ?? profile.name, currency: preferredCurrency ?? profile.currency });
  return { ...doc, avatar: avatar ?? doc.avatar, linkedProviders: linkedProviders ?? [], payMethods: payMethods ?? {} };
}

const categories = ['FOOD', 'GROCERIES', 'TRANSPORT', 'ACCOMMODATION', 'LEISURE', 'SHOPPING',
  'HOME', 'UTILITIES', 'HEALTH', 'GIFTS', 'OTHER'];
const optional = (s, max) => s == null || (typeof s === 'string' && s.length <= max);

function validMap(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return false;
  const entries = Object.entries(map);
  return entries.length > 0 && entries.length <= 50 && entries.every(([id, n]) =>
    /^[A-Za-z0-9_-]{1,100}$/.test(id) && Number.isSafeInteger(n) && n >= 0 && n <= MAX_EXPENSE_MINOR);
}

// Returns the invalid field or ledger problem, null when ready to save.
export function validateExpense(e, members, base = e.currency) {
  if (typeof e.title !== 'string' || !e.title.trim() || e.title.length > 80) return 'title';
  if (!categories.includes(e.category)) return 'category';
  if (!optional(e.note, 500)) return 'note';
  if (!optional(e.receiptUrl, 500) || !optional(e.recurrenceId, 100) || !optional(e.byMember, 100)) return 'metadata';
  if (typeof e.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)
      || !Number.isFinite(Date.parse(e.date)) || new Date(e.date).toISOString().slice(0, 10) !== e.date) return 'date';
  if (!CURRENCIES.includes(e.currency) || !CURRENCIES.includes(base)) return 'currency';
  const fxRateScaled = e.fxRateScaled ?? (base === e.currency ? RATE_ONE : null);
  if (!Number.isSafeInteger(fxRateScaled) || (base === e.currency && fxRateScaled !== RATE_ONE)) return 'rate';
  if (!Number.isSafeInteger(e.amountMinor)) return 'amount';
  if (!validMap(e.payers)) return 'payers';
  if (!validMap(e.splitValues)) return 'splitValues';
  try {
    expenseNet({ ...e, fxRateScaled }, members.filter((m) => !m.deleted), base);
    return null;
  } catch (error) {
    return error.message;
  }
}
