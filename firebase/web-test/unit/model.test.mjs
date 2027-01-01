import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../hosting/js/app/model.js';
import { RATE_ONE } from '../../hosting/js/payloads.js';

const f = { serverTimestamp: () => 'server' };
const settings = { name: 'Holiday', icon: 'plane', accent: 'BLUE', baseCurrency: 'EUR' };
const members = [{ id: 'a', sortKey: 0, userUid: 'ana', active: true }, { id: 'b', sortKey: 1, userUid: 'ben', active: true }];
const form = {
  title: 'Dinner', category: 'FOOD', date: '2026-07-12', currency: 'EUR', amountMinor: 123,
  payers: { b: 23, a: 100 }, splitType: 'EQUAL', splitValues: { b: 1, a: 1 },
};
const meta = 'version updatedAt updatedBy deleted';
const author = 'createdBy createdAt byMember';
const keys = (doc, fields) => assert.deepEqual(Object.keys(doc).sort(), fields.split(' ').sort());

test('group, member and preview have the app keys and explicit defaults', () => {
  const group = m.groupDoc(f, 'ana', settings, 'a', 123);
  keys(group, 'name icon accent baseCurrency startDate endDate inviteCode memberUids archivedBy createdBy createdAt adminMemberId ' + meta);
  assert.equal(group.adminMemberId, 'a');
  assert.equal(group.startDate, null);
  assert.equal(group.updatedAt, 'server');
  assert.deepEqual(group.memberUids, ['ana']);
  const member = m.memberDoc(f, 'ana', { name: 'Ana', sortKey: 0, userUid: 'ana' });
  keys(member, 'name avatar defaultWeight userUid active sortKey payMethods pastUids linked deniedPermissions ' + meta);
  assert.equal(member.payMethods, null);
  assert.deepEqual(member.deniedPermissions, []);
  const invite = m.inviteDoc('ana', { ...group, id: 'g' }, [...members, { active: false }], 456);
  keys(invite, 'groupId groupName groupIcon memberCount createdBy createdAt');
  assert.equal(invite.memberCount, 2);
  assert.throws(() => m.memberDoc(f, 'ana', { name: 'A', defaultWeight: 101, sortKey: 0 }));
});

test('expenses replace maps, retaining the original author and app-only fields', () => {
  const expense = m.expenseDoc(f, 'ana', form, 'a', null, 123);
  const fields = 'title category note date currency amountMinor fxRateScaled payers splitType splitValues receiptUrl recurrenceId ';
  keys(expense, fields + author + ' ' + meta);
  assert.equal(expense.version, 1);
  assert.equal(expense.note, null);
  assert.equal(expense.fxRateScaled, RATE_ONE);
  const old = { ...expense, id: 'e', receiptUrl: 'url', recurrenceId: 'series' };
  const edit = m.expenseDoc(f, 'ben', { payers: { a: 123 }, splitValues: { b: 1 } }, 'b', old, 456);
  keys(edit, fields + author + ' ' + meta);
  assert.deepEqual(edit.payers, { a: 123 });
  assert.deepEqual(edit.splitValues, { b: 1 });
  assert.equal(edit.receiptUrl, 'url');
  assert.equal(edit.recurrenceId, 'series');
  assert.equal(edit.createdAt, 123);
  assert.equal(edit.createdBy, 'ana');
  assert.equal(edit.updatedBy, 'ben');
  assert.equal(edit.byMember, 'b');
  assert.equal(edit.version, 2);
});

test('transfer, history and profile keys', () => {
  const payment = m.transferDoc(f, 'ana', { ...form, fromMemberId: 'a', toMemberId: 'b' }, 'a');
  keys(payment, 'fromMemberId toMemberId amountMinor currency fxRateScaled date note ' + author + ' ' + meta);
  assert.equal(payment.note, null);
  const log = m.changelogEntry(f, 'ana', { entityType: 'GROUP', entityId: 'g', action: 'CREATED', now: 4 });
  keys(log, 'entityType entityId action authorUid diff createdAt updatedAt');
  assert.deepEqual(log.diff, []);
  keys(m.userDoc(f, { name: 'Ana', currency: 'EUR' }), 'displayName avatar preferredCurrency linkedProviders updatedAt payMethods');
});

test('history follows Diffs field order, sorted maps, enum order and nullable strings', () => {
  const group = { ...settings, adminMemberId: 'a' };
  assert.deepEqual(m.groupDiff(null, group).map((d) => d.field), ['name', 'icon', 'accent', 'baseCurrency']);
  assert.deepEqual(m.groupDiff(group, { ...group, startDate: '2026-01-01', adminMemberId: 'b' }), [
    { field: 'startDate', before: null, after: '2026-01-01' },
    { field: 'adminMemberId', before: 'a', after: 'b' },
  ]);
  assert.deepEqual(m.memberDiff(null, { name: 'Ana', defaultWeight: 1, active: true, userUid: 'ana' }), [
    { field: 'name', before: null, after: 'Ana' }, { field: 'defaultWeight', before: null, after: '1' },
    { field: 'active', before: null, after: 'true' }, { field: 'userUid', before: null, after: 'ana' },
  ]);
  assert.deepEqual(m.memberDiff({ userUid: 'ana' }, { deniedPermissions: ['RECORD_PAYMENTS', 'ADD_EXPENSES'] }), [
    { field: 'userUid', before: 'ana', after: null },
    { field: 'deniedPermissions', before: null, after: 'ADD_EXPENSES,RECORD_PAYMENTS' },
  ]);
  assert.deepEqual(m.expenseDiff(form, { ...form, payers: { a: 100, b: 23 } }), []);
  assert.deepEqual(m.expenseDiff(form, { ...form, amountMinor: 200, note: 'Lunch', payers: { b: 200 } }), [
    { field: 'amountMinor', before: '123', after: '200' }, { field: 'note', before: null, after: 'Lunch' },
    { field: 'payers', before: 'a=100,b=23', after: 'b=200' },
  ]);
});

test('legacy admin, explicit admin, permissions, settlement and successor', () => {
  const group = { createdBy: 'ana' };
  const team = [...members, { id: 'c', userUid: 'cam', active: true, sortKey: 2, deniedPermissions: ['ADD_EXPENSES'] }];
  assert.equal(m.adminOf(group, team).id, 'a');
  assert.equal(m.isAdminless({ ...group, adminMemberId: 'gone' }, team), true);
  assert.equal(m.can('ADD_EXPENSES', group, team, 'cam'), false);
  assert.equal(m.can('ADD_EXPENSES', { ...group, adminMemberId: 'c' }, team, 'cam'), true);
  assert.equal(m.can('EDIT_EXPENSES', group, team, 'outsider'), false);
  assert.equal(m.canSettle(group, team, 'ana', 'b', 'c'), true);
  assert.equal(m.canSettle(group, team, 'ben', 'a', 'c'), false);
  assert.equal(m.canSettle(group, team, 'ben', 'b', 'c'), true);
  assert.equal(m.successor([...team].reverse(), 'ana').id, 'b');
  assert.equal(m.successor([members[0], { ...members[1], active: false }, { userUid: null, active: true }], 'ana'), null);
});

test('codes accept links, spacing and dashes, and exclude ambiguous characters', () => {
  assert.equal(m.normalizeCode(' https://example.org/j/abcd-23 45?more '), 'ABCD2345');
  assert.equal(m.displayCode('ABCD2345'), 'ABCD 2345');
  for (const bad of ['ABC', 'ABCDEFGHI', 'ABCD234I', 'OBCD2345', 'ABCD2341', 'ABCD2340']) assert.ok(!m.validCode(bad));
  for (let i = 0; i < 20; i++) assert.match(m.inviteCode(), /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
});

const check = (patch, base = 'EUR') => m.validateExpense({ ...form, ...patch }, members, base);

test('all four splits, integer sums and several payers', () => {
  assert.equal(check({}), null);
  assert.equal(check({ splitType: 'WEIGHTS', splitValues: { a: 3, b: 1 } }), null);
  assert.equal(check({ splitType: 'EXACT', splitValues: { a: 23, b: 100 } }), null);
  assert.equal(check({ splitType: 'PERCENT', splitValues: { a: 3333, b: 6667 } }), null);
  for (const patch of [
    { splitType: 'EXACT', splitValues: { a: 122 } }, { splitType: 'PERCENT', splitValues: { a: 9999 } },
    { splitType: 'PERCENT', splitValues: { a: 10001 } }, { splitType: 'BAD' }, { splitValues: { a: 0 } },
    { splitValues: { a: -1 } }, { splitValues: { missing: 1 } }, { splitValues: { a: 1.1 } },
    { payers: { a: 122 } }, { payers: { a: 124, b: -1 } }, { payers: { missing: 123 } },
    { payers: { a: '123' } }, { payers: {} }, { payers: { a: 122.5, b: 0.5 } },
  ]) assert.ok(check(patch), JSON.stringify(patch));
});

test('rules bounds, dates, rates and overflow', () => {
  const max = 1_000_000_000_000;
  assert.equal(check({ title: 'x'.repeat(80), note: 'x'.repeat(500), amountMinor: max, payers: { a: max } }), null);
  assert.equal(check({ currency: 'USD', fxRateScaled: 900_000_000_000_000 }), null);
  for (const patch of [
    { title: ' ' }, { title: 'x'.repeat(81) }, { note: 'x'.repeat(501) }, { date: '2026-02-29' },
    { category: 'WRONG' }, { currency: 'XYZ' }, { amountMinor: 0 }, { amountMinor: max + 1, payers: { a: max + 1 } },
    { fxRateScaled: 0 }, { currency: 'USD' }, { currency: 'USD', fxRateScaled: 900_000_000_000_001 },
    { splitValues: { a: max + 1 } }, { splitValues: { 'a,b': 1 } },
  ]) assert.ok(check(patch), JSON.stringify(patch));
  assert.ok(check({ amountMinor: max, payers: { a: max }, currency: 'JPY', fxRateScaled: 900_000_000_000_000 }, 'KWD'));
  const many = Array.from({ length: 51 }, (_, i) => ({ id: 'm' + i, sortKey: i }));
  const splitValues = Object.fromEntries(many.map((member) => [member.id, 1]));
  assert.ok(m.validateExpense({ ...form, payers: { m0: 123 }, splitValues }, many));
});
