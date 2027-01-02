import { initFirebase } from './firebase.js';
import { createStore } from './store.js';
import { account, safari, standalone, mobileApple } from './auth.js';
import { lang, language, t, tabs, installTitle, loading, goHome } from './i18n.js';
import { h, link, button, icon, logo, pill, appbar, wide } from './ui/common.js';
import { install, welcome, profile, hintCard } from './ui/account.js';
import { home, activity, stats, groupNav } from './ui/home.js';
import { groupForm, join, members, settings, identify } from './ui/groups.js';
import { detail } from './ui/ledger.js';
import { expense } from './ui/expense.js';
import { isAdmin } from './model.js';

const main = document.querySelector('main');
const nav = document.querySelector('nav');
const status = document.querySelector('#status');
const error = document.querySelector('#error');
const routes = ['#/', '#/activity', '#/stats', '#/account'];
const pictures = ['home', 'activity', 'chartBar', 'user'];
const state = {
  groups: null, data: new Map(), logs: new Map(), profile: {}, run, refresh: redraw,
  toggleLanguage() { language(lang === 'es' ? 'en' : 'es'); render(true); },
  dismissInstall() {
    localStorage.setItem('owlsplit.install.dismissed', '1');
    if (location.hash === '#/install') location.hash = '#/';
    else render(true);
  },
  async install() {
    const prompt = state.prompt;
    if (!prompt) return;
    state.prompt = null;
    await prompt.prompt();
    await prompt.userChoice;
    render();
  },
  async saveProfile(input) {
    await confirmed(state.store.saveProfile(input));
    state.profile = { displayName: input.name, preferredCurrency: input.currency };
    if (!state.user) await session();
    else render(true);
  },
  async google() {
    await confirmed(state.account.google());
    if (state.auth.currentUser && !state.auth.currentUser.isAnonymous) {
      await session();
    }
  },
};

let busy = false;
let waiting = false;
let pendingGroups = false;
let stopGroups;
const stops = new Map();
const historyStops = new Map();
const linking = new Set();
const dismissed = () => localStorage.getItem('owlsplit.install.dismissed') === '1';

let shownStatus;
function indicators() {
  const pending = waiting || pendingGroups || [...state.data.values()].some(d => d.hasPendingWrites);
  const pills = [
    !navigator.onLine && ['cloudOff', t('Offline · Showing saved data', 'Sin conexión · Mostrando datos guardados')],
    pending && ['cloudUpload', t('Changes pending', 'Cambios pendientes')],
    busy && !waiting && ['refresh', t('Working…', 'Procesando…')],
  ].filter(Boolean);
  // A live region is only rewritten when what it says changes, so it is not announced twice.
  const text = pills.map(p => p[1]).join(' · ');
  if (text !== shownStatus) {
    shownStatus = text;
    status.replaceChildren(...pills.map(([name, label]) => pill(name, label)));
  }
  for (const control of document.querySelectorAll('.write')) control.disabled = busy || !navigator.onLine;
}

function report(errorValue) {
  error.textContent = errorValue?.userMessage || t('Couldn’t complete that action. Check your connection and permissions and try again.',
    'No se pudo completar la acción. Revisa tu conexión y tus permisos e inténtalo de nuevo.');
  if (errorValue?.name === 'InputError') error.textContent = errorValue.message;
  // The page's error line is behind an open sheet, so the sheet says it too.
  const inSheet = document.querySelector('dialog[open] .form-error');
  if (inSheet) inSheet.textContent = error.textContent;
}

async function confirmed(promise) {
  const value = await promise;
  if (!value?.pending) return value;
  waiting = true;
  indicators();
  try { return await value.confirmation; }
  finally { waiting = false; indicators(); }
}

async function run(work) {
  if (!navigator.onLine || busy) return;
  busy = true;
  error.textContent = '';
  indicators();
  try { await confirmed(work(confirmed)); }
  catch (e) { if (e.code !== 'auth/popup-closed-by-user') report(e); }
  finally { busy = false; indicators(); }
}

// A listener of the previous account fails as soon as the account changes; that is not an error to show.
function listenerError(error) {
  if (state.auth.currentUser?.uid === state.uid) report(error);
}

function syncListeners() {
  const ids = new Set(state.groups.map(g => g.id));
  for (const [gid, stop] of stops) {
    if (ids.has(gid)) continue;
    stop();
    stops.delete(gid);
    state.data.delete(gid);
  }
  for (const [gid, stop] of historyStops) {
    if (ids.has(gid) && location.hash === '#/activity') continue;
    stop();
    historyStops.delete(gid);
    state.logs.delete(gid);
  }
  for (const gid of ids) {
    if (!stops.has(gid)) stops.set(gid, state.store.watchGroup(gid, data => {
      if (!data.group) {
        state.data.delete(gid);
        redraw();
        return;
      }
      state.data.set(gid, data);
      const mine = data.members.find(m => m.userUid === state.uid);
      if (navigator.onLine && !state.user.isAnonymous && mine && !mine.linked && !linking.has(gid)) {
        linking.add(gid);
        confirmed(state.store.claimMember(gid, mine.id)).catch(report);
      }
      redraw();
    }, error => {
      // Leaving a group or changing account revokes access before the group list says so.
      if (error.code !== 'permission-denied') return listenerError(error);
      stops.delete(gid);
      state.data.delete(gid);
    }));
    if (location.hash === '#/activity' && !historyStops.has(gid)) {
      historyStops.set(gid, state.store.watchActivity(gid, log => {
        state.logs.set(gid, log);
        redraw();
      }, error => {
        if (error.code !== 'permission-denied') return listenerError(error);
        historyStops.delete(gid);
      }));
    }
  }
}

async function session() {
  const user = state.auth.currentUser;
  if (!user) return render(true);
  // A failed read must never overwrite an existing profile with provider defaults.
  const profileData = await state.store.loadProfile().catch(() => undefined);
  const name = profileData?.displayName || user.displayName || user.email?.split('@')[0];
  state.profile = { displayName: name?.slice(0, 40) ?? '', preferredCurrency: profileData?.preferredCurrency || 'EUR' };
  state.user = user;
  state.uid = user.uid;
  stopGroups?.();
  for (const map of [stops, historyStops]) {
    for (const stop of map.values()) stop();
    map.clear();
  }
  state.data.clear();
  linking.clear();
  state.logs.clear();
  state.groups = null;
  stopGroups = state.store.watchGroups((groups, metadata) => {
    pendingGroups = metadata.hasPendingWrites;
    state.groups = groups;
    syncListeners();
    redraw();
  }, listenerError);
  render(true);
  const newlyLinked = !user.isAnonymous && !profileData?.linkedProviders?.includes('google.com');
  if (profileData !== undefined && name && navigator.onLine && (!profileData || newlyLinked)) {
    await confirmed(state.store.saveProfile(state.profile));
  }
}

const heading = name => h('h1', { tabindex: '-1' }, name);
/** A screen with a title on top, and a way back when it is not one of the tabs. */
const plain = (name, body, back) => ({ title: name, bar: appbar({ back, heading: heading(name) }), body });
const spinner = () => h('p', { class: 'loading' }, loading());

function screen() {
  const s = state;
  const hash = location.hash || '#/';
  const [, route, id, tab, item] = hash.split('/');
  if (!standalone() && (route === 'install' || (!s.user && !dismissed() && (safari || s.prompt)))) {
    return { title: installTitle(), body: install(s), bare: true };
  }
  if (!s.user) return { title: 'Owlsplit', body: welcome(s), bare: true };
  if (route === 'account' || !s.profile.displayName) return plain(tabs()[3], profile(s));
  if (route === 'new') return groupForm(s);
  if (route === 'join') return join(s, id);
  if (!s.groups) return plain(loading(), spinner());
  if (route === 'activity') return plain(tabs()[1], activity(s));
  if (route === 'stats') return plain(t('My spending', 'Mis gastos'), stats(s));
  if (route !== 'g') {
    s.installCard = !standalone() && mobileApple && safari && !dismissed() && hintCard(s);
    return { title: tabs()[0], bar: h('div', { class: 'appbar brand' }, logo(), heading('owlsplit')), body: home(s) };
  }
  const group = s.groups.find(g => encodeURIComponent(g.id) === id);
  if (!group) return plain(t('Group unavailable', 'Grupo no disponible'), link(goHome(), '#/', 'textbtn'), '#/');
  const data = s.data.get(group.id);
  if (!data?.group) return plain(group.name, spinner(), '#/');
  const me = data.members.find(m => m.userUid === s.uid);
  const context = { ...s, ...data, me, admin: isAdmin(group, data.members, s.uid) };
  if (!me) return identify(context);
  if (tab === 'members') return members(context);
  if (tab === 'settings') return settings(context);
  if (tab === 'expense') return expense(context, item);
  return { ...detail(context, tab), aside: wide.matches && s.groups.length > 1 && groupNav(s, group) };
}

function tabBar() {
  return tabs().map((label, i) => h('a', { href: routes[i], 'aria-current': (location.hash || '#/') === routes[i] ? 'page' : null },
    icon(pictures[i]), h('span', {}, label)));
}

// Rebuilding the screen between the press and the release of a tap would swallow the tap, so new data
// waits until the finger or button is up.
let scheduled = false;
let pressed = false;
let held = false;
function redraw() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    if (pressed) held = true;
    else render();
  });
}

function release() {
  // A moment later, so that the click has already reached the element that was pressed.
  setTimeout(() => {
    pressed = false;
    if (!held) return;
    held = false;
    redraw();
  }, 100);
}
window.addEventListener('pointerdown', () => { pressed = true; }, true);
window.addEventListener('pointerup', release, true);
window.addEventListener('pointercancel', release, true);
window.addEventListener('blur', release);

let previous;
// Crossing into or out of a wide screen changes what is built, even with a field in use.
let relayout = false;
wide.addEventListener('change', () => { relayout = true; redraw(); });
function render(force = false) {
  const { title: name, bar, body, footer, bare, shown, aside } = screen();
  const key = [location.hash, state.uid, name, lang].join('|');
  const moved = force || key !== previous;
  previous = key;
  const focus = document.activeElement;
  // Leave native pickers, text selection and the software keyboard attached during input.
  if (!moved && !relayout && focus?.matches('input, textarea, select') && main.contains(focus) && !focus.closest('[data-live]')) {
    indicators();
    return;
  }
  const searching = relayout && focus?.type === 'search';
  relayout = false;
  const controls = 'a, button, input, select, textarea, summary, [tabindex]';
  const position = [...main.querySelectorAll(controls)].indexOf(focus);
  const view = h('div', { class: 'view' + (moved ? ' enter' : '') + (bare ? ' bare' : '') + (aside ? ' split' : '') }, aside, bar,
    h('div', { class: 'body' }, body), footer);
  if (!moved) {
    // Keep live controls and their original document versions during a concurrent edit.
    for (const old of main.querySelectorAll('form[data-dirty], form:focus-within')) {
      const replacement = [...view.querySelectorAll('form')].find(f => f.dataset.form === old.dataset.form);
      if (replacement) replacement.replaceWith(old);
    }
    for (const details of main.querySelectorAll('details[open]')) {
      [...view.querySelectorAll('details')].find(d => d.firstChild.textContent === details.firstChild.textContent)?.setAttribute('open', '');
    }
  }
  main.replaceChildren(view);
  document.title = name === 'Owlsplit' ? name : name + ' · Owlsplit';
  document.querySelector('#skip').textContent = t('Skip to content', 'Saltar al contenido');
  // As in the app, the tabs are only under the four screens they lead to.
  nav.hidden = !state.user || !state.profile.displayName || bare || !routes.includes(location.hash || '#/');
  if (!nav.hidden && (moved || !nav.childElementCount)) nav.replaceChildren(...tabBar());
  document.body.classList.toggle('tabbed', !nav.hidden);
  indicators();
  if (moved) {
    document.querySelector('dialog')?.close();
    window.scrollTo(0, 0);
    main.querySelector('h1')?.focus({ preventScroll: true });
    shown?.();
  } else if (searching) {
    main.querySelector('input[type=search]')?.focus({ preventScroll: true });
  } else if (position >= 0) {
    (focus.isConnected ? focus : main.querySelectorAll(controls)[position])?.focus({ preventScroll: true });
  }
}

function navigate() {
  error.textContent = '';
  if (state.groups) syncListeners();
  render(true);
}

// Turning the device, resizing the window or opening the keyboard only restyles the page; this keeps the
// field being written in on screen.
window.addEventListener('resize', () => requestAnimationFrame(() => {
  const focused = document.activeElement;
  if (focused?.matches('input:not([type=radio], [type=checkbox]), textarea')) focused.scrollIntoView({ block: 'nearest' });
}));
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  if (!standalone()) {
    state.prompt = event;
    if (state.account && !state.booting) render();
  }
});
window.addEventListener('appinstalled', state.dismissInstall);
window.addEventListener('offline', indicators);
window.addEventListener('online', () => {
  indicators();
  if (state.user && localStorage.getItem('owlsplit.switch')) {
    run(async () => {
      await confirmed(state.store.switchAccount());
      await session();
    });
  }
});
document.querySelector('#skip').onclick = event => { event.preventDefault(); main.focus(); };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/app-sw.js', { scope: '/app' }).catch(report);

async function start() {
  language(lang);
  state.booting = true;
  const { db, auth, fs, au } = await initFirebase();
  state.auth = auth;
  state.store = createStore({ db, auth, fs, au, storage: localStorage });
  state.account = account({ db, auth, fs, au }, state.store);
  try { await confirmed(state.account.restore()); } catch (e) { report(e); }
  state.booting = false;
  window.addEventListener('hashchange', navigate);
  await session();
}

start().catch(e => {
  report(e);
  main.replaceChildren(h('div', { class: 'empty' }, logo(), button(t('Try again', 'Reintentar'), () => location.reload(), 'primary')));
});
