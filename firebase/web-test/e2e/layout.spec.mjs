// The layout at every size the web app is used at: nothing scrolls sideways, no control is cut off or
// covered, and everything that can be tapped is at least 44 px.
import { expect, test } from '@playwright/test';

const SHOTS = process.env.SHOTS;

const sizes = [
  [320, 568], [375, 667], [393, 852], [430, 932], // phones upright
  [852, 393], // a phone on its side
  [744, 1133], [1024, 768], // iPad
  [1440, 900], [1920, 1080], // Mac
];

/** One engine each is enough: the sizes are set here, not by the device. */
test.beforeEach(async ({ page }, info) => {
  test.skip(!['mac-safari', 'chromium'].includes(info.project.name), 'WebKit and Chromium once each');
  page.on('dialog', d => d.accept());
});

/** What is wrong with the layout of the screen on show, as short sentences. */
const problems = () => {
  const found = [];
  const { innerWidth: width, innerHeight: height } = window;
  const dialog = document.querySelector('dialog[open]');
  const root = dialog ?? document.body;
  const name = el => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '')
    + ' "' + (el.getAttribute('aria-label') || el.textContent || el.value || '').trim().slice(0, 30) + '"';
  const sideways = document.documentElement.scrollWidth - width;
  if (sideways > 0) {
    const widest = [...document.body.querySelectorAll('*')]
      .map(el => [el.getBoundingClientRect().right, el]).sort((a, b) => b[0] - a[0])[0];
    found.push(`scrolls sideways by ${sideways}, up to ${Math.round(widest[0] * 10) / 10}: ${name(widest[1])}`);
  }
  /** Inside a strip that scrolls by itself, being off screen is expected. */
  const strip = el => {
    for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (/(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth) return true;
    }
    return false;
  };
  const shown = el => {
    const style = getComputedStyle(el);
    const folded = el.closest('details:not([open]) > :not(summary)');
    return !folded && el.getClientRects().length > 0 && style.visibility !== 'hidden' && !el.closest('[hidden]');
  };
  for (const el of root.querySelectorAll('*')) {
    if (!shown(el) || el.closest('svg') || strip(el) || el.id === 'skip') continue;
    const box = el.getBoundingClientRect();
    if (box.width && (box.right > width + 1 || box.left < -1)) found.push('off the side: ' + name(el));
    const style = getComputedStyle(el);
    // A field scrolls what is typed in it.
    if (el.scrollWidth > el.clientWidth + 1 && /(hidden|clip)/.test(style.overflowX) && el.clientWidth
      && !el.matches('input, textarea, select')) {
      found.push('cut off: ' + name(el));
    }
  }
  const controls = [...root.querySelectorAll('a[href], button, input, select, textarea, summary')]
    .filter(el => shown(el) && el.id !== 'skip');
  for (const el of controls) {
    // A radio button or a switch is tapped on its label; a date covers its whole row.
    const target = el.matches('[type=radio], [type=checkbox]') ? el.closest('label') ?? el : el;
    const box = target.getBoundingClientRect();
    if (box.width < 43.5 || box.height < 43.5) {
      found.push(`target ${Math.round(box.width)}x${Math.round(box.height)}: ` + name(target));
    }
    if (el.matches('input, textarea, select') && !el.matches('[type=radio], [type=checkbox]')
      && parseFloat(getComputedStyle(el).fontSize) < 16) found.push('would zoom on focus: ' + name(el));
  }
  // At the normal text size a label and its value share a line, however long the chosen name is.
  if (parseFloat(getComputedStyle(document.documentElement).fontSize) < 24) {
    for (const row of root.querySelectorAll('.setting')) {
      const label = row.querySelector(':scope > .name');
      const value = row.querySelector(':scope > .value');
      if (label && value && shown(row) && value.getBoundingClientRect().top >= label.getBoundingClientRect().bottom - 1) {
        found.push('value under its label: ' + name(row));
      }
    }
  }
  // Covered: brought to the middle of the screen, something else is still on top of it.
  const top = window.scrollY;
  for (const el of controls) {
    const target = el.matches('[type=radio], [type=checkbox]') ? el.closest('label') ?? el : el;
    target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const box = target.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (!hit || !(target === hit || target.contains(hit) || hit.closest('label')?.contains(el))) {
      found.push('covered: ' + name(target) + ' by ' + (hit ? name(hit) : 'nothing'));
    }
  }
  // At the end of the page nothing may stay under the bars that are fixed to the bottom.
  window.scrollTo(0, document.documentElement.scrollHeight);
  const last = controls.filter(el => !el.closest('#tabs, .submit, .appbar')).at(-1);
  if (last && !dialog) {
    const target = last.matches('[type=radio], [type=checkbox]') ? last.closest('label') ?? last : last;
    const box = target.getBoundingClientRect();
    if (box.bottom > height + 1 || box.top < 0) { /* Scrolled past it: something else ends the page. */ }
    else {
      const hit = document.elementFromPoint(box.left + box.width / 2, box.bottom - 4);
      if (hit?.closest('#tabs, .submit')) found.push('stays under the bottom bar: ' + name(target));
    }
  }
  window.scrollTo(0, top);
  // Bars that never move must leave room for the screen, which matters on a phone on its side.
  const bars = [...document.querySelectorAll('.appbar, .submit, #tabs')].filter(shown).filter(el => {
    const box = el.getBoundingClientRect();
    return box.width > width / 2 && ['sticky', 'fixed'].includes(getComputedStyle(el).position);
  }).reduce((sum, el) => sum + el.getBoundingClientRect().height, 0);
  if (!dialog && bars > height * 0.34) found.push(`fixed bars take ${Math.round(bars)} of ${height}`);
  const tabs = document.querySelector('#tabs:not([hidden])');
  if (tabs && [...tabs.children].some(a => a.getBoundingClientRect().bottom > height + 1)) found.push('tabs do not fit');
  // A big screen is used from side to side, not as a narrow column in the middle.
  if (!dialog && width >= 1000 && height > 480 && document.querySelector('.panes, .card.grid')) {
    const boxes = [...document.querySelectorAll('.view .card, .view .field, .view .search, .view .segments')]
      .filter(shown).map(el => el.getBoundingClientRect());
    const rail = tabs ? tabs.getBoundingClientRect().width : 0;
    const used = (Math.max(...boxes.map(b => b.right)) - Math.min(...boxes.map(b => b.left))) / (width - rail);
    if (used < 0.85) found.push(`uses ${Math.round(used * 100)} % of the width`);
  }
  return [...new Set(found)];
};

async function check(page, info, screen, [width, height], report, extra = '') {
  await page.setViewportSize({ width, height });
  await page.waitForFunction(expected => window.innerWidth === expected, width);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  // A screen is measured where it comes to rest; the slide itself has its own test.
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-${width}x${height}-${screen}${extra}.png` });
  for (const problem of await page.evaluate(problems)) report.push(`${width}x${height}${extra} ${screen}: ${problem}`);
}

const LONG_GROUP = 'Viaje de fin de curso a Santiago de Compostela 2026';
const LONG_NAME = 'Maximiliano Fernández-Villaverde';

async function signIn(page) {
  await page.goto('/app');
  const skip = page.getByRole('button', { name: /Continue in the browser|Continuar en el navegador/ });
  await expect(skip.or(page.getByRole('heading', { level: 1 })).first()).toBeVisible();
  if (await skip.isVisible()) await skip.click();
  await page.getByText('Start with just a name').click();
  await page.getByLabel('Your name').fill('Ana');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Create group' })).toBeVisible();
}

async function go(page, hash) {
  await page.evaluate(value => { location.hash = value; }, hash);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

/** A group with long names and large amounts: the worst case for the layout. Returns its route. */
async function sample(page) {
  await page.getByRole('link', { name: 'Create group' }).click();
  await page.getByLabel('Group name').fill(LONG_GROUP);
  await page.getByRole('button', { name: 'Create group' }).click();
  await expect(page.getByRole('heading', { level: 1, name: LONG_GROUP })).toBeVisible();
  const group = await page.evaluate(() => location.hash);
  await go(page, group + '/members');
  for (const name of ['Luis', LONG_NAME]) {
    await page.getByRole('button', { name: 'Add member' }).click();
    const add = page.locator('form[data-form="add"]');
    await add.getByLabel('Name').fill(name);
    await add.getByRole('button', { name: 'Add member' }).click();
    await expect(add).toHaveCount(0);
  }
  for (const [title, amount] of [['Apartamento con vistas a la catedral', '1234567.89'], ['Taxi', '36']]) {
    await go(page, group + '/expense/new');
    await page.getByLabel('Amount', { exact: true }).fill(amount);
    await page.getByLabel('Description').fill(title);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(title).first()).toBeVisible();
  }
  // A second group, so that a large screen has a list to show beside the first.
  await go(page, '#/new');
  await page.getByLabel('Group name').fill('Cena');
  await page.getByRole('button', { name: 'Create group' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cena' })).toBeVisible();
  return group;
}

test('every screen fits every size', async ({ page }, info) => {
  test.setTimeout(600_000);
  const report = [];
  await page.setViewportSize({ width: 393, height: 852 });

  // Before signing in.
  await page.goto('/app');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const skip = page.getByRole('button', { name: 'Continue in the browser' });
  if (await skip.isVisible()) {
    for (const size of sizes) await check(page, info, 'install', size, report);
    await skip.click();
  }
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  for (const size of sizes) await check(page, info, 'welcome', size, report);
  await page.setViewportSize({ width: 393, height: 852 });
  await signIn(page);
  for (const size of sizes) await check(page, info, 'home-empty', size, report);
  await page.setViewportSize({ width: 393, height: 852 });
  const group = await sample(page);

  const screens = {
    home: '#/', group, balances: group + '/balances', settle: group + '/settle', expense: group + '/expense/new',
    members: group + '/members', settings: group + '/settings', 'new-group': '#/new', join: '#/join',
    activity: '#/activity', stats: '#/stats', profile: '#/account',
  };
  for (const [screen, hash] of Object.entries(screens)) {
    await page.setViewportSize({ width: 393, height: 852 });
    await go(page, hash);
    await page.waitForTimeout(500);
    for (const size of sizes) await check(page, info, screen, size, report);
  }
  await page.setViewportSize({ width: 393, height: 852 });
  await go(page, group);
  await page.getByRole('link', { name: /Taxi/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit expense' })).toBeVisible();
  for (const size of sizes) await check(page, info, 'edit', size, report);

  const sheets = {
    'member-sheet': [group + '/members', () => page.getByRole('button', { name: /Luis/ }).click()],
    'record-sheet': [group + '/settle', () => page.getByRole('button', { name: 'Record a payment' }).click()],
    'explanation-sheet': [group + '/settle', () => page.getByRole('button', { name: 'Where does this come from?' }).click()],
  };
  for (const [screen, [hash, open]] of Object.entries(sheets)) {
    await page.setViewportSize({ width: 393, height: 852 });
    await go(page, hash);
    await open();
    await expect(page.getByRole('dialog')).toBeVisible();
    for (const size of sizes) await check(page, info, screen, size, report);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }

  // Text at twice its size, as a browser set that way draws it.
  for (const [screen, hash] of Object.entries(screens)) {
    await page.setViewportSize({ width: 393, height: 852 });
    await go(page, hash);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    for (const size of [[320, 568], [393, 852], [852, 393], [1440, 900]]) {
      await check(page, info, screen, size, report, '-text200');
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  }
  // Spanish, whose words are longer.
  await page.evaluate(() => localStorage.setItem('owlsplit.lang', 'es'));
  await go(page, '#/');
  await page.reload();
  await expect(page.getByText(LONG_GROUP).first()).toBeVisible();
  await expect(page.getByText(/Cargando/)).toHaveCount(0);
  for (const [screen, hash] of Object.entries(screens)) {
    await page.setViewportSize({ width: 393, height: 852 });
    await go(page, hash);
    await page.waitForTimeout(500);
    for (const size of [[320, 568], [393, 852], [852, 393], [1440, 900]]) await check(page, info, screen, size, report, '-es');
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await check(page, info, screen, [320, 568], report, '-es-text200');
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  }
  expect(report).toEqual([]);
});

test('an entry that cannot be drawn does not blank the home screen', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.getByRole('link', { name: 'Create group' }).click();
  await page.getByLabel('Group name').fill('Porto');
  await page.getByRole('button', { name: 'Create group' }).click();
  await page.getByRole('link', { name: 'Add expense' }).click();
  await page.getByLabel('Amount', { exact: true }).fill('10');
  await page.getByLabel('Description').fill('Tram');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Tram').first()).toBeVisible();
  // Written past the rules, as data from an older or a hostile client would be.
  const gid = decodeURIComponent(await page.evaluate(() => location.hash.split('/')[2]));
  const base = `http://127.0.0.1:8080/v1/projects/demo-owlsplit/databases/(default)/documents/groups/${gid}/expenses`;
  const headers = { Authorization: 'Bearer owner' };
  // From the home screen, which is what is under test: the group's own screen is not.
  await go(page, '#/');
  const [good] = (await (await request.get(base, { headers })).json()).documents;
  const bad = {
    currency: { currency: { stringValue: '?' }, fxRateScaled: { integerValue: '1000000' } },
    date: { date: { integerValue: '5' } },
    amount: { amountMinor: { stringValue: 'ten' } },
  };
  for (const [id, fields] of Object.entries(bad)) {
    const written = await request.post(`${base}?documentId=bad-${id}`,
      { headers, data: { fields: { ...good.fields, title: { stringValue: 'Bad ' + id }, ...fields } } });
    expect(written.ok()).toBe(true);
  }
  // A good one written last: once it is on screen, the bad ones before it have arrived too.
  const marker = await request.post(`${base}?documentId=marker`,
    { headers, data: { fields: { ...good.fields, title: { stringValue: 'Marker' } } } });
  expect(marker.ok()).toBe(true);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Latest expenses' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Marker/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Tram/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a screen sliding in never widens the page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await signIn(page);
  await page.getByRole('link', { name: 'Create group' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New group' })).toBeVisible();
  expect(await page.evaluate(() => {
    // Held at its start, furthest from where it ends.
    const view = document.querySelector('.view');
    view.classList.remove('enter');
    void view.offsetWidth;
    view.classList.add('enter');
    const slides = view.getAnimations();
    slides.forEach(a => { a.pause(); a.currentTime = 0; });
    return [slides.length, document.documentElement.scrollWidth - window.innerWidth];
  })).toEqual([1, 0]);
});

test('turning the device keeps what was typed and the focus', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await signIn(page);
  await page.getByRole('link', { name: 'Create group' }).click();
  await page.getByLabel('Group name').fill('Porto');
  await page.getByRole('button', { name: 'Create group' }).click();
  await page.getByRole('link', { name: 'Add expense' }).click();
  await page.getByLabel('Amount', { exact: true }).fill('42.5');
  await page.getByRole('radio', { name: 'Transport' }).check();
  const description = page.getByLabel('Description');
  await description.fill('Train to the coast');
  // Sideways, a wide window, a narrow Split View, and upright with the keyboard up.
  for (const [width, height] of [[852, 393], [1440, 900], [320, 768], [393, 420], [393, 852]]) {
    await page.setViewportSize({ width, height });
    await expect(description).toHaveValue('Train to the coast');
    await expect(description).toBeFocused();
    await expect(description).toBeInViewport();
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('42.5');
    await expect(page.getByRole('radio', { name: 'Transport' })).toBeChecked();
  }
});
