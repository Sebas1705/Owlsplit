import * as model from './model.js';
import { joinGroup, leaveGroup as leave } from '../payloads.js';
import { memberOrder, transferNet } from '../money.js';

const row = (doc) => ({ ...doc.data(), id: doc.id });
const rows = (snap) => snap.docs.map(row).filter((d) => !d.deleted);
const mine = (members, uid) => members.find((m) => m.userUid === uid);
const id = () => crypto.randomUUID();

// A timeout does not cancel a Firestore write. Keep its eventual result available to the caller.
function confirmed(promise) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ pending: true, confirmation: promise }), 15000);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function createStore({ db, auth, fs, au, storage }) {
  const uid = () => auth.currentUser.uid;
  const linked = () => auth.currentUser.providerData?.some((p) => p.providerId === 'google.com') ?? false;
  const group = (gid) => fs.doc(db, 'groups', gid);
  const sub = (gid, name) => fs.collection(group(gid), name);
  const ref = (gid, name, key) => fs.doc(sub(gid, name), key);
  const groups = () => fs.query(fs.collection(db, 'groups'), fs.where('memberUids', 'array-contains', uid()));
  const list = async (gid) => rows(await fs.getDocs(sub(gid, 'members'))).sort(memberOrder);
  const get = async (doc) => {
    const snap = await fs.getDoc(doc);
    if (!snap.exists()) throw new Error('Missing document');
    return row(snap);
  };
  const load = (gid, name, item) => typeof item === 'string' ? get(ref(gid, name, item)) : item;
  const loadGroup = (g) => typeof g === 'string' ? get(group(g)) : g;
  const metadata = { includeMetadataChanges: true };

  function watchGroups(next, error) {
    return fs.onSnapshot(groups(), metadata, (snap) => next(rows(snap), snap.metadata), error);
  }

  function watchGroup(gid, next, error) {
    const state = {};
    const pending = new Map();
    const sources = ['group', 'members', 'expenses', 'transfers'];
    const stops = sources.map((key) => {
      const target = key === 'group' ? group(gid) : sub(gid, key);
      return fs.onSnapshot(target, metadata, (snap) => {
        pending.set(key, snap.metadata.hasPendingWrites);
        state[key] = key === 'group' ? (snap.exists() ? row(snap) : null) : rows(snap);
        if (key === 'members') state.members.sort(memberOrder);
        if (pending.size === sources.length) next({ ...state, hasPendingWrites: [...pending.values()].some(Boolean) });
      }, error);
    });
    return () => stops.forEach((stop) => stop());
  }

  function log(batch, gid, entityType, entityId, action, diff = []) {
    batch.set(ref(gid, 'changelog', id()), model.changelogEntry(fs, uid(), {
      entityType, entityId, action, diff, now: Date.now(),
    }));
  }

  function writeMember(batch, gid, key, input, old, action) {
    const data = model.memberDoc(fs, uid(), input, old);
    batch.set(ref(gid, 'members', key), data);
    if (action) log(batch, gid, 'MEMBER', key, action, model.memberDiff(old, data));
  }

  async function createGroup(input, creatorName = input.creatorName) {
    const gid = id();
    const mid = id();
    const data = model.groupDoc(fs, uid(), input, mid);
    const creator = { name: creatorName, userUid: uid(), sortKey: 0, linked: linked() };
    const batch = fs.writeBatch(db);
    log(batch, gid, 'GROUP', gid, 'CREATED', model.groupDiff(null, data));
    writeMember(batch, gid, mid, creator, null, 'CREATED');
    // Rules use get(), so the group must already exist when this batch runs.
    await fs.setDoc(group(gid), data);
    await batch.commit();
    return gid;
  }

  async function updateGroup(g, input) {
    const old = await loadGroup(g);
    const patch = {};
    for (const key of ['name', 'icon', 'accent', 'baseCurrency', 'startDate', 'endDate']) {
      if (key in input && input[key] !== old[key]) patch[key] = input[key];
    }
    const batch = fs.writeBatch(db);
    batch.update(group(old.id), { ...patch, ...model.stamp(fs, uid(), old) });
    log(batch, old.id, 'GROUP', old.id, 'UPDATED', model.groupDiff(old, { ...old, ...patch }));
    await batch.commit();
  }

  async function setArchived(g, archived) {
    const old = await loadGroup(g);
    if (old.archivedBy.includes(uid()) === archived) return;
    await fs.updateDoc(group(old.id), {
      archivedBy: archived ? fs.arrayUnion(uid()) : fs.arrayRemove(uid()), ...model.stamp(fs, uid(), old),
    });
  }

  async function publishInvite(g) {
    const data = await loadGroup(g);
    const invite = model.inviteDoc(uid(), data, await list(data.id));
    await fs.setDoc(fs.doc(db, 'invites', data.inviteCode), invite);
    return data.inviteCode;
  }

  async function renewInvite(g) {
    const old = await loadGroup(g);
    const previous = fs.doc(db, 'invites', old.inviteCode);
    const published = await fs.getDoc(previous);
    const inviteCode = model.inviteCode();
    const batch = fs.writeBatch(db);
    if (published.exists()) batch.delete(previous);
    batch.update(group(old.id), { inviteCode, ...model.stamp(fs, uid(), old) });
    await batch.commit();
    return publishInvite({ ...old, inviteCode });
  }

  async function previewInvite(text) {
    const code = model.normalizeCode(text);
    if (!model.validCode(code)) return null;
    const snap = await fs.getDoc(fs.doc(db, 'invites', code));
    return snap.exists() ? { ...snap.data(), code } : null;
  }

  async function join(invite) {
    const preview = typeof invite === 'string' ? await previewInvite(invite) : invite;
    if (!preview) throw new Error('Unknown invite');
    const { groupId, code } = preview;
    // A non-member cannot read the group. A retry may already be a member.
    const existing = await fs.getDocs(groups());
    if (!existing.docs.some((d) => d.id === groupId)) {
      await fs.updateDoc(group(groupId), joinGroup(fs, uid(), code));
    }
    return groupId;
  }

  async function add(gid, input, self) {
    const members = await list(gid);
    const me = mine(members, uid());
    if (self && me) return me.id;
    const key = id();
    const { name, avatar = null, defaultWeight = 1 } = typeof input === 'string' ? { name: input } : input;
    const data = {
      name, avatar, defaultWeight, sortKey: (members.at(-1)?.sortKey ?? -1) + 1,
      userUid: self ? uid() : null, linked: self && linked(),
    };
    const batch = fs.writeBatch(db);
    writeMember(batch, gid, key, data, null, self ? 'JOINED' : 'CREATED');
    await batch.commit();
    return key;
  }

  async function claimMember(gid, member) {
    const members = await list(gid);
    const me = mine(members, uid());
    if (me) {
      if (linked() && !me.linked) {
        const batch = fs.writeBatch(db);
        writeMember(batch, gid, me.id, { linked: true }, me, null);
        await batch.commit();
      }
      return me.id;
    }
    const old = typeof member === 'string' ? members.find((m) => m.id === member) : member;
    if (!old || old.deleted || old.userUid != null) throw new Error('Unavailable member');
    const batch = fs.writeBatch(db);
    writeMember(batch, gid, old.id, { userUid: uid(), active: true, linked: linked() }, old, 'JOINED');
    await batch.commit();
    return old.id;
  }

  async function editMember(gid, member, changes) {
    const old = await load(gid, 'members', member);
    const batch = fs.writeBatch(db);
    writeMember(batch, gid, old.id, changes, old, 'UPDATED');
    await batch.commit();
  }

  function updateMember(gid, member, changes) {
    const patch = {};
    for (const key of ['name', 'avatar', 'defaultWeight']) if (key in changes) patch[key] = changes[key];
    return editMember(gid, member, patch);
  }

  async function movement(gid, type, input, old, action) {
    const members = await list(gid);
    const actor = mine(members, uid());
    if (!actor) throw new Error('No member for this account');
    const expense = type === 'EXPENSE';
    const collection = expense ? 'expenses' : 'transfers';
    const key = old?.id ?? id();
    const batch = fs.writeBatch(db);
    let changes = [];
    if (action === 'DELETED') {
      batch.update(ref(gid, collection, key), { ...model.stamp(fs, uid(), old), deleted: true, byMember: actor.id });
    } else {
      const { baseCurrency } = await get(group(gid));
      const data = expense ? model.expenseDoc(fs, uid(), input, actor.id, old)
        : model.transferDoc(fs, uid(), { currency: baseCurrency, ...input }, actor.id);
      if (expense) {
        const problem = model.validateExpense({ ...data, title: input.title ?? data.title }, members, baseCurrency);
        if (problem) throw new Error(problem);
        if (old) changes = model.expenseDiff(old, data);
      } else {
        transferNet(data, members, baseCurrency);
      }
      // Replace both maps, including when a payer or a beneficiary was removed.
      batch.set(ref(gid, collection, key), data);
    }
    log(batch, gid, type, key, action, changes);
    await batch.commit();
    return key;
  }

  async function saveExpense(gid, input, previous = input.id) {
    const old = previous ? await load(gid, 'expenses', previous) : null;
    return movement(gid, 'EXPENSE', input, old, old ? 'UPDATED' : 'CREATED');
  }

  async function remove(gid, type, item) {
    const old = await load(gid, type === 'EXPENSE' ? 'expenses' : 'transfers', item);
    return movement(gid, type, null, old, 'DELETED');
  }

  async function leaveGroup(gid) {
    const [g, members] = await Promise.all([get(group(gid)), list(gid)]);
    const user = uid();
    const batch = fs.writeBatch(db);
    for (const m of members.filter((m) => m.userUid === user)) {
      const pastUids = m.pastUids ?? [];
      writeMember(batch, gid, m.id, {
        userUid: null, payMethods: null, linked: false, pastUids: pastUids.includes(user) ? pastUids : [...pastUids, user],
      }, m, 'UPDATED');
    }
    const patch = leave(fs, user);
    const heir = model.successor(members.filter((m) => g.memberUids.includes(m.userUid)), user);
    if (model.isAdmin(g, members, user) && heir) patch.adminMemberId = heir.id;
    // get() sees the pre-batch admin and membership for both the release and the handover.
    batch.update(group(gid), patch);
    await batch.commit();
  }

  const profileRef = () => fs.doc(db, 'users', uid());
  const loadProfile = async () => (await settled(() => fs.getDoc(profileRef()))).data() ?? null;

  async function saveProfile(input) {
    const old = await loadProfile();
    const linkedProviders = auth.currentUser.providerData?.map((p) => p.providerId) ?? old?.linkedProviders ?? [];
    const profile = model.userDoc(fs, {
      ...old, displayName: input.displayName ?? input.name ?? old?.displayName,
      preferredCurrency: input.preferredCurrency ?? input.currency ?? old?.preferredCurrency ?? 'EUR',
      linkedProviders,
    });
    await fs.setDoc(profileRef(), profile, { merge: true });
  }

  // Right after an account change Firestore restarts its connection and answers reads with
  // "client is offline" until the new credential is in place.
  async function settled(read) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await read();
      } catch (error) {
        const offline = globalThis.navigator?.onLine === false;
        if (error.code !== 'unavailable' || offline || attempt === 5) throw error;
        await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
      }
    }
  }

  const carryKey = 'owlsplit.switch';
  // Save all codes before leaving anything. Never persist Google credentials.
  async function switchAccount(credential, profile) {
    storage ??= globalThis.localStorage;
    await auth.authStateReady?.();
    await fs.waitForPendingWrites(db);
    let carry = JSON.parse(storage.getItem(carryKey) ?? 'null');
    const save = () => storage.setItem(carryKey, JSON.stringify(carry));
    if (!carry) {
      if (!credential) return null;
      const carried = [];
      for (const g of rows(await fs.getDocsFromServer(groups()))) {
        const code = await publishInvite(g);
        const memberId = mine(await list(g.id), uid())?.id ?? null;
        carried.push({ groupId: g.id, code, memberId });
      }
      carry = { uid: uid(), groups: carried, profile: profile ?? await loadProfile() };
      save();
    }
    if (uid() === carry.uid && credential) {
      const current = rows(await fs.getDocsFromServer(groups()));
      for (const item of carry.groups) {
        if (current.some((g) => g.id === item.groupId)) await leaveGroup(item.groupId);
      }
      await fs.waitForPendingWrites(db);
      try {
        await au.signInWithCredential(auth, credential);
      } catch (error) {
        await rejoin(carry);
        throw error;
      }
    }
    if (uid() === carry.uid) {
      await rejoin(carry);
      return carry.profile;
    }
    const restored = await loadProfile();
    if (!restored && carry.profile) await saveProfile(carry.profile);
    await rejoin(carry);
    return restored ?? carry.profile;
  }

  async function rejoin(carry) {
    const failures = [];
    for (const item of [...carry.groups]) {
      try {
        const preview = await previewInvite(item.code);
        if (preview?.groupId !== item.groupId) throw new Error('Invite changed');
        await join(preview);
        if (item.memberId) await claimMember(item.groupId, item.memberId);
        carry.groups = carry.groups.filter((g) => g !== item);
        storage.setItem(carryKey, JSON.stringify(carry));
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError(failures, 'Some groups are still pending');
    storage.removeItem(carryKey);
  }

  const writes = {
    createGroup, updateGroup, setArchived, publishInvite, renewInvite, join, claimMember, updateMember,
    addMeAsMember: (gid, input) => add(gid, input, true),
    addMember: (gid, input) => add(gid, input, false),
    setMemberActive: (gid, member, active) => editMember(gid, member, { active }),
    saveExpense, deleteExpense: (gid, item) => remove(gid, 'EXPENSE', item),
    recordTransfer: (gid, input) => movement(gid, 'TRANSFER', input, null, 'CREATED'),
    deleteTransfer: (gid, item) => remove(gid, 'TRANSFER', item),
    leaveGroup, saveProfile, switchAccount,
  };
  function watchActivity(gid, next, error) {
    const recent = fs.query(sub(gid, 'changelog'), fs.orderBy('createdAt', 'desc'), fs.limit(30));
    return fs.onSnapshot(recent, (snap) => next(rows(snap)), error);
  }

  const store = { watchGroups, watchGroup, watchActivity, previewInvite, loadProfile };
  for (const [name, write] of Object.entries(writes)) store[name] = (...args) => confirmed(write(...args));
  return store;
}
