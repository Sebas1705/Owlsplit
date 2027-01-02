import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const SHOTS = process.env.SHOTS;

// Every page of every test fails on an uncaught error or a Content Security Policy violation.
const problems = [];
function watch(page) {
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => {
    if (m.text().startsWith('DEBUGERR')) console.log(m.text());
    // Taking a screenshot makes Playwright's WebKit inject a style of its own, which the policy blocks.
    if (SHOTS && /apply a stylesheet/i.test(m.text())) return;
    if (/content security policy|refused to (load|connect|execute|frame|apply)/i.test(m.text())) problems.push(m.text());
  });
  page.on('dialog', (d) => d.accept());
}
test.beforeEach(async ({ page }, info) => {
  problems.length = 0;
  watch(page);
  // WebKit on Windows does not report a Mac, as Safari on one does.
  if (info.project.name === 'mac-safari') {
    await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }));
  }
});
test.afterEach(() => expect(problems).toEqual([]));

async function shot(page, info, name) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
}

async function open(page, path = '/app') {
  await page.goto(path);
  const skip = page.getByRole('button', { name: /Continue in the browser|Continuar en el navegador/ });
  await expect(skip.or(page.getByRole('heading', { level: 1 })).first()).toBeVisible();
  if (await skip.isVisible()) await skip.click();
}

async function startWithName(page, name) {
  await page.getByText('Start with just a name').click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Create group' })).toBeVisible();
}

async function createGroup(page, name) {
  await page.getByRole('link', { name: /^(New group|Create group)$/ }).click();
  await page.getByLabel('Group name').fill(name);
  await page.getByRole('button', { name: 'Create group' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

async function addMember(page, name) {
  await page.getByRole('button', { name: 'Add member' }).click();
  const add = page.locator('form[data-form="add"]');
  await add.getByLabel('Name').fill(name);
  await add.getByRole('button', { name: 'Add member' }).click();
  await expect(add).toHaveCount(0);
}

const splitBy = (page, mode) => page.getByRole('radiogroup', { name: 'Split' }).getByRole('radio', { name: mode }).check();

/** A wide screen shows the three tabs of a group at once, so there is nothing to switch. */
async function settleTab(page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (page.viewportSize().width < 1000) await page.getByRole('link', { name: 'Settle up', exact: true }).click();
}

async function accessible(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

// The Auth emulator replaces Google with its own page.
async function chooseGoogle(page, trigger, email) {
  const opened = page.waitForEvent('popup');
  await trigger.click();
  const popup = await opened;
  // The SDK hears the result through a hidden frame. A person takes far longer to pick an account than
  // that frame takes to start listening; without this wait the emulator's answer is sometimes lost.
  await expect.poll(() => page.frames().some((f) => f.url().includes('/emulator/auth/iframe'))).toBe(true);
  await page.waitForTimeout(1_500);
  const existing = popup.getByText(email);
  const add = popup.getByRole('button', { name: /add new account/i });
  await expect(add).toBeVisible();
  if (await existing.isVisible()) {
    await existing.click();
  } else {
    await add.click();
    await popup.getByLabel('Email').fill(email);
    await popup.getByLabel('Display name').fill('Grace');
    await popup.getByRole('button', { name: /sign in with google/i }).click();
  }
}

test('first screen offers installing on Apple devices and Google first', async ({ page }, info) => {
  await page.goto('/app');
  if (info.project.name !== 'chromium') {
    await expect(page.getByRole('heading', { level: 1, name: 'Add to Home Screen' })).toBeVisible();
    await accessible(page);
    await shot(page, info, 'install');
    await page.getByRole('button', { name: 'Continue in the browser' }).click();
  }
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await accessible(page);
  await shot(page, info, 'welcome');
});

test('a group from creation to settled up, with an invited second person', async ({ page, browser }, info) => {
  // Two people and every screen, each one scanned: longer than the default allows on a slow machine.
  test.setTimeout(150_000);
  await open(page);
  await startWithName(page, 'Ana');
  await createGroup(page, 'Lisbon');

  await page.getByRole('link', { name: 'Members' }).click();
  await addMember(page, 'Bea');
  await expect(page.getByRole('button', { name: /Bea/ })).toBeVisible();
  await page.getByRole('link', { name: /Back/ }).click();

  await page.getByRole('link', { name: 'Add expense' }).click();
  await page.getByLabel('Description').fill('Dinner');
  await page.getByLabel('Amount', { exact: true }).fill('30');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.hero')).toHaveText('+€15.00');
  await shot(page, info, 'group');

  await page.getByRole('link', { name: /Dinner/ }).click();
  await splitBy(page, 'Amounts');
  await page.getByLabel('Ana', { exact: true }).filter({ visible: true }).fill('10');
  await page.getByLabel('Bea', { exact: true }).filter({ visible: true }).fill('15');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Shares must add up' })).toBeVisible();
  await page.getByLabel('Bea', { exact: true }).filter({ visible: true }).fill('20');
  await accessible(page);
  await shot(page, info, 'expense');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.hero')).toHaveText('+€20.00');

  for (const [mode, first, second, balance] of [['%', '25', '75', '+€22.50'], ['Shares', '2', '1', '+€10.00']]) {
    await page.getByRole('link', { name: /Dinner/ }).click();
    await splitBy(page, mode);
    await page.getByLabel(mode === '%' ? 'Ana (%)' : 'Ana', { exact: true }).filter({ visible: true }).fill(first);
    await page.getByLabel(mode === '%' ? 'Bea (%)' : 'Bea', { exact: true }).filter({ visible: true }).fill(second);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.hero')).toHaveText(balance);
  }

  await page.getByRole('link', { name: 'Settings' }).or(page.getByRole('link', { name: 'Group settings' })).click();
  await page.getByRole('button', { name: 'Get invite link' }).click();
  const url = await page.getByLabel('Invite link', { exact: true }).inputValue();
  expect(url).toContain('/app#/join/');

  const other = await browser.newContext(info.project.use);
  const guest = await other.newPage();
  watch(guest);
  await open(guest);
  await startWithName(guest, 'Bea');
  await guest.goto(url);
  await guest.getByRole('button', { name: 'Preview' }).click();
  await guest.getByRole('button', { name: 'Join a group' }).click();
  await guest.getByRole('button', { name: 'Bea', exact: true }).click();
  await expect(guest.locator('.hero')).toHaveText('−€10.00');
  await settleTab(guest);
  await guest.getByRole('button', { name: /^Settle up:/ }).first().click();
  await expect(guest.getByRole('button', { name: 'Undo payment' })).toBeVisible();
  await accessible(guest);
  await other.close();

  await page.getByRole('link', { name: /Back/ }).click();
  await expect(page.locator('.hero')).toHaveText('€0.00');
  await settleTab(page);
  await page.getByRole('button', { name: 'Where does this come from?' }).click();
  await expect(page.getByRole('dialog')).toContainText('All settled up');
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: /Back/ }).click();
  for (const [tab, expected] of [['Activity', 'You added Dinner'], ['Stats', 'By category'], ['Home', 'Lisbon']]) {
    await page.getByRole('link', { name: tab, exact: true }).click();
    await expect(page.getByText(expected).first()).toBeVisible();
    await accessible(page);
    await shot(page, info, tab.toLowerCase());
  }
});

test('linking Google keeps the groups, and an existing Google account takes them over', async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const email = `grace-${info.project.name}-${Date.now()}@example.com`;
  await open(page);
  await startWithName(page, 'Grace');
  await createGroup(page, 'First');
  await page.getByRole('link', { name: /Back/ }).click();
  await page.getByRole('link', { name: 'Profile', exact: true }).click();
  await chooseGoogle(page, page.getByRole('button', { name: 'Link Google' }), email);
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

  const other = await browser.newContext(info.project.use);
  const second = await other.newPage();
  watch(second);
  await open(second);
  await startWithName(second, 'Grace');
  await createGroup(second, 'Second');
  await second.getByRole('link', { name: /Back/ }).click();
  await second.getByRole('link', { name: 'Profile', exact: true }).click();
  await chooseGoogle(second, second.getByRole('button', { name: 'Link Google' }), email);
  // Changing account restarts Firestore's connections, which retry with a growing delay.
  await expect(second.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 60_000 });
  await expect(second.getByRole('alert').filter({ hasText: /./ })).toHaveCount(0);
  await second.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(second.getByRole('link', { name: /First/ })).toBeVisible();
  await expect(second.getByRole('link', { name: /Second/ })).toBeVisible();

  await second.getByRole('link', { name: 'Profile', exact: true }).click();
  await second.getByRole('button', { name: 'Sign out' }).click();
  await expect(second.getByRole('button', { name: /Continue with Google|Continue in the browser/ })).toBeVisible();
  await open(second);
  await chooseGoogle(second, second.getByRole('button', { name: 'Continue with Google' }), email);
  await expect(second.getByRole('link', { name: /First/ })).toBeVisible();
  await other.close();
});

test('a tap still counts when new data arrives while the finger is down', async ({ page, context }) => {
  await open(page);
  await startWithName(page, 'Tess');
  await createGroup(page, 'Porto');
  await page.getByRole('link', { name: 'Members' }).click();
  const other = await context.newPage();
  watch(other);
  await open(other, page.url());
  await other.getByRole('button', { name: 'Add member' }).click();
  const add = other.locator('form[data-form="add"]');
  await add.getByLabel('Name').fill('Cleo');

  await page.getByRole('link', { name: /Back/ }).hover();
  await page.mouse.down();
  await add.getByRole('button', { name: 'Add member' }).click();
  await expect(other.getByRole('button', { name: /Cleo/ })).toBeVisible();
  await page.waitForTimeout(1_000);
  await page.mouse.up();
  await expect(page.getByRole('heading', { level: 1, name: 'Porto' })).toBeVisible();
});

test('offline shows what was saved and blocks writing', async ({ page, context }, info) => {
  await open(page);
  await startWithName(page, 'Olga');
  await createGroup(page, 'Cabin');
  await page.getByRole('link', { name: /Back/ }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await expect(page.getByRole('status')).toContainText('Offline');
  await page.getByRole('link', { name: /Cabin/ }).click();
  await page.getByRole('link', { name: 'Add expense' }).click();
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
  await shot(page, info, 'offline');
  // Playwright's WebKit does not run service workers offline, so the cold start is checked in Chromium.
  if (info.project.name === 'chromium') {
    await page.goto('/app');
    await expect(page.getByRole('link', { name: /Cabin/ })).toBeVisible();
  }
  await context.setOffline(false);
});

test.describe('in Spanish and dark', () => {
  test.use({ locale: 'es-ES', colorScheme: 'dark' });
  test('main screens', async ({ page }, info) => {
    await page.goto('/app');
    if (info.project.name !== 'chromium') {
      await accessible(page);
      await shot(page, info, 'install-es-dark');
      await page.getByRole('button', { name: 'Continuar en el navegador' }).click();
    }
    await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible();
    await accessible(page);
    await page.getByText('Empezar solo con un nombre').click();
    await page.getByLabel('Tu nombre').fill('Lucía');
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await page.getByRole('link', { name: 'Crear grupo' }).click();
    await page.getByLabel('Nombre del grupo').fill('Viaje a Cádiz');
    await page.getByRole('button', { name: 'Crear grupo' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Viaje a Cádiz' })).toBeVisible();
    await accessible(page);
    await page.getByRole('link', { name: 'Añadir gasto' }).click();
    await accessible(page);
    await shot(page, info, 'expense-es-dark');
    await page.getByRole('link', { name: 'Cerrar' }).click();
    await page.getByRole('link', { name: 'Atrás' }).click();
    await page.getByRole('link', { name: 'Perfil', exact: true }).click();
    await accessible(page);
    await shot(page, info, 'profile-es-dark');
  });
});

test('the download and invite pages lead Apple devices to the web app', async ({ page }, info) => {
  const apple = info.project.name !== 'chromium';
  await page.goto('/');
  await expect(page.locator('#webapp')).toBeVisible({ visible: apple });
  // The invite page offers it to everyone.
  await page.goto('/j/ABCD2345');
  await expect(page.locator('#webapp')).toHaveAttribute('href', '/app#/join/ABCD2345');
});
