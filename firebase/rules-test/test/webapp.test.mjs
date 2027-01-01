import { assertFails } from '@firebase/rules-unit-testing';
import * as fs from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { as, createEnv, seed } from './helpers.mjs';
import { createStore } from '../../hosting/js/app/store.js';

let env;
beforeAll(async () => { env = await createEnv(); });
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

function client(uid) {
  const db = as(env, uid);
  const auth = { currentUser: { uid } };
  return { db, ...createStore({ db, auth, fs, au: {}, storage: new Map() }) };
}

const settings = { name: 'Trip', icon: 'plane', accent: 'BLUE', baseCurrency: 'EUR' };
const read = async (client, path) => (await fs.getDoc(fs.doc(client.db, path))).data();
const history = async (client, gid) =>
  (await fs.getDocs(fs.collection(client.db, 'groups', gid, 'changelog'))).docs.map((d) => d.data());

async function setup() {
  const owner = client('ana');
  const guest = client('ben');
  const gid = await owner.createGroup(settings, 'Ana');
  const path = 'groups/' + gid;
  const group = await read(owner, path);
  const a = group.adminMemberId;
  const b = await owner.addMember(gid, { name: 'Ben', defaultWeight: 2 });
  const code = await owner.publishInvite(gid);
  const invite = await guest.previewInvite(code);
  expect(invite).toMatchObject({ groupId: gid, groupName: 'Trip', memberCount: 2 });
  await guest.join(invite);
  return { owner, guest, gid, path, a, b, code };
}

test('creation, claim, settings, member edits, personal archive and admin succession', async () => {
  const { owner, guest, gid, path, a, b } = await setup();
  const member = (key) => read(guest, path + '/members/' + key);
  expect(await member(a)).toMatchObject({ userUid: 'ana', version: 1, sortKey: 0 });
  expect(await guest.claimMember(gid, b)).toBe(b);
  expect(await member(b)).toMatchObject({ userUid: 'ben', version: 2, defaultWeight: 2 });
  await owner.updateGroup(gid, { name: 'Tour' });
  await guest.updateMember(gid, b, { name: 'Ben B' });
  await owner.updateMember(gid, b, { defaultWeight: 3 });
  await owner.setMemberActive(gid, b, false);
  await owner.setMemberActive(gid, b, true);
  expect(await member(b)).toMatchObject({ name: 'Ben B', active: true, defaultWeight: 3 });
  const logs = await history(owner, gid);
  expect(logs).toHaveLength(9);
  expect(logs).toContainEqual(expect.objectContaining({
    action: 'JOINED', entityId: b, authorUid: 'ben', diff: [{ field: 'userUid', before: null, after: 'ben' }],
  }));
  await guest.setArchived(gid, true);
  expect(await read(owner, path)).toMatchObject({ name: 'Tour', archivedBy: ['ben'], version: 4, lastJoinCode: expect.any(String) });
  await guest.setArchived(gid, false);
  await owner.leaveGroup(gid);
  expect(await read(guest, path)).toMatchObject({ memberUids: ['ben'], adminMemberId: b, archivedBy: [], version: 6 });
  expect(await member(a)).toMatchObject({ userUid: null, linked: false, payMethods: null, pastUids: ['ana'] });
  const after = await history(guest, gid);
  expect(after).toHaveLength(logs.length + 1);
  expect(after).toContainEqual(expect.objectContaining({
    action: 'UPDATED', entityId: a, diff: [{ field: 'userUid', before: 'ana', after: null }],
  }));
  await guest.updateGroup(gid, { name: 'New owner' });
  await assertFails(fs.getDoc(fs.doc(owner.db, path)));
});

test('full expense replacement, stale version rejection, soft delete and payment undo', async () => {
  const { owner, guest, gid, path, a, b } = await setup();
  const me = await guest.addMeAsMember(gid, 'Ben');
  const form = {
    title: 'Dinner', category: 'FOOD', currency: 'EUR', amountMinor: 300, date: '2026-07-12',
    payers: { [a]: 200, [me]: 100 }, splitType: 'EQUAL', splitValues: { [a]: 1, [me]: 1, [b]: 1 },
  };
  const eid = await guest.saveExpense(gid, form);
  const expense = () => read(owner, path + '/expenses/' + eid);
  const old = await expense();
  expect(old).toMatchObject({ version: 1, byMember: me, createdBy: 'ben' });
  const edit = { payers: { [a]: 300 }, splitValues: { [me]: 1 } };
  await owner.saveExpense(gid, edit, eid);
  const next = await expense();
  expect(next.payers).toEqual(edit.payers);
  expect(next.splitValues).toEqual(edit.splitValues);
  expect(next).toMatchObject({ version: 2, byMember: a, createdBy: 'ben', createdAt: old.createdAt });
  await assertFails(guest.saveExpense(gid, edit, { id: eid, ...old }));
  await guest.deleteExpense(gid, eid);
  expect(await expense()).toMatchObject({ deleted: true, version: 3, byMember: me });
  const tid = await guest.recordTransfer(gid, { fromMemberId: me, toMemberId: a, amountMinor: 50, date: form.date });
  await owner.deleteTransfer(gid, tid);
  expect(await read(owner, path + '/transfers/' + tid)).toMatchObject({ version: 2, deleted: true, byMember: a });
  const logs = await history(owner, gid);
  const expenses = logs.filter((l) => l.entityId === eid);
  expect(expenses).toHaveLength(3);
  expect(expenses.find((l) => l.action === 'UPDATED').diff.map((d) => d.field)).toEqual(['payers', 'splitValues']);
  expect(expenses.filter((l) => l.action !== 'UPDATED').every((l) => !l.diff.length)).toBe(true);
  expect(logs.filter((l) => l.entityId === tid).map((l) => l.action).sort()).toEqual(['CREATED', 'DELETED']);
});

test('rules deny a bad invite, taking another account, reactivating on claim and admin edits', async () => {
  const { owner, guest, gid, path, a, b, code } = await setup();
  const stranger = client('eve');
  const wrong = (code[0] === 'A' ? 'B' : 'A') + code.slice(1);
  await assertFails(stranger.join({ groupId: gid, code: wrong }));
  await assertFails(stranger.addMeAsMember(gid, 'Eve'));
  await expect(guest.claimMember(gid, a)).rejects.toThrow('Unavailable member');
  await owner.setMemberActive(gid, b, false);
  await assertFails(guest.claimMember(gid, b));
  expect(await read(owner, path + '/members/' + b)).toMatchObject({ userUid: null, active: false });
  await owner.setMemberActive(gid, b, true);
  await guest.claimMember(gid, b);
  await assertFails(guest.updateGroup(gid, { name: 'Denied' }));
  await assertFails(guest.addMember(gid, 'Ghost'));
  await assertFails(guest.setMemberActive(gid, a, false));
  await assertFails(guest.updateMember(gid, a, { name: 'Denied' }));
  await assertFails(guest.updateMember(gid, b, { defaultWeight: 5 }));
  const c = await owner.addMember(gid, 'Cam');
  await assertFails(guest.recordTransfer(gid, { fromMemberId: a, toMemberId: c, amountMinor: 5, date: '2026-07-12' }));
  const member = await read(owner, path + '/members/' + b);
  await seed(env, { [path + '/members/' + b]: { ...member, deniedPermissions: ['ADD_EXPENSES', 'RECORD_PAYMENTS'] } });
  await assertFails(guest.saveExpense(gid, {
    title: 'Tea', amountMinor: 200, category: 'FOOD', currency: 'EUR', date: '2026-07-12',
    payers: { [b]: 200 }, splitType: 'EQUAL', splitValues: { [a]: 1 },
  }));
  await assertFails(guest.recordTransfer(gid, { fromMemberId: a, toMemberId: b, amountMinor: 5, date: '2026-07-12' }));
});

test('an anonymous account can resume a switch after leaving, keeping the same member', async () => {
  const { guest, gid, path, b } = await setup();
  await guest.claimMember(gid, b);
  const saved = new Map();
  const storage = {
    getItem: (key) => saved.get(key), setItem: (key, value) => saved.set(key, value), removeItem: (key) => saved.delete(key),
  };
  const auth = { currentUser: { uid: 'ben' } };
  const google = { currentUser: { uid: 'google', providerData: [{ providerId: 'google.com' }] } };
  const target = as(env, 'google');
  const after = createStore({ db: target, fs, auth: google, au: {}, storage });
  await after.saveProfile({ name: 'Cloud', currency: 'USD' });
  const au = { signInWithCredential: async () => { auth.currentUser = google.currentUser; } };
  const before = createStore({ db: guest.db, fs, auth, au, storage });
  // The old rules client keeps its uid. Simulate closing the tab just after authentication.
  const interrupted = { ...fs, getDoc: (ref) => {
    if (auth.currentUser.uid === 'google') throw new Error('Reload');
    return fs.getDoc(ref);
  } };
  const switching = createStore({ db: guest.db, fs: interrupted, auth, au, storage });
  await before.saveProfile({ name: 'Local', currency: 'EUR' });
  await expect(switching.switchAccount({})).rejects.toThrow('Reload');
  expect(saved.size).toBe(1);
  await after.switchAccount();
  expect(saved.size).toBe(0);
  expect(await after.loadProfile()).toMatchObject({ displayName: 'Cloud', preferredCurrency: 'USD' });
  expect((await fs.getDoc(fs.doc(target, path + '/members/' + b))).data()).toMatchObject({
    userUid: 'google', linked: true, pastUids: ['ben'],
  });
});
