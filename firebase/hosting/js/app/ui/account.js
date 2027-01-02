import { t, lang, nameLabel, save, warning, linkGoogle, google, installTitle } from '../i18n.js';
import { standalone, mobileApple } from '../auth.js';
import { h, icon, logo, avatar, iconTile, card, list, action, field, required, currencies, form, button, link, hint,
  setting, radios, initials } from './common.js';

export function languages(s) {
  const choice = radios('language', t('Language', 'Idioma'), [['es', 'Español', { lang: 'es' }], ['en', 'English', { lang: 'en' }]], lang, 'segments');
  choice.onchange(() => { if (choice.value !== lang) s.toggleLanguage(); });
  return choice.node;
}

const languageLink = s => button(lang === 'es' ? 'English' : 'Español', s.toggleLanguage, 'textbtn');

const steps = items => h('ol', { class: 'steps' }, items.map(([picture, text]) => h('li', {}, iconTile(picture, 'accented'), h('span', {}, text))));

export function install(s) {
  const apple = mobileApple
    ? t('In Safari, tap Share, then Add to Home Screen and Add.', 'En Safari, toca Compartir, Añadir a la pantalla de inicio y Añadir.')
    : t('In Safari on Mac, choose File → Add to Dock.', 'En Safari en el Mac, elige Archivo → Añadir al Dock.');
  const other = mobileApple
    ? t('On Mac, choose File → Add to Dock in Safari.', 'En el Mac, elige Archivo → Añadir al Dock en Safari.')
    : t('On iPhone or iPad, open Safari, tap Share, then Add to Home Screen.', 'En iPhone o iPad abre Safari, toca Compartir y luego Añadir a la pantalla de inicio.');
  const linkFirst = s.user?.isAnonymous;
  return h('div', { class: 'welcome' }, logo('big'), h('h1', { tabindex: '-1' }, installTitle()),
    h('p', { class: 'lead' }, linkFirst
      ? t('Link Google first. The installed app may have separate storage from Safari.',
        'Vincula Google primero. La app instalada puede tener un almacenamiento distinto al de Safari.')
      : t('Install Owlsplit and use it like any other app.', 'Instala Owlsplit y úsala como cualquier otra app.')),
    card(steps([[mobileApple ? 'share' : 'download', apple],
      ['user', t('Open the installed app and sign in there with Google.', 'Abre la app instalada e inicia sesión allí con Google.')]])),
    hint(other),
    linkFirst && action(s, linkGoogle(), s.google, 'primary'),
    s.prompt && button(t('Install app', 'Instalar app'), s.install, 'primary'),
    button(t('Continue in the browser', 'Continuar en el navegador'), s.dismissInstall, 'textbtn'), languageLink(s));
}

export function welcome(s) {
  const name = required('', 40);
  return h('div', { class: 'welcome' }, logo('big'),
    h('h1', { tabindex: '-1' }, t('Shared expenses, clear accounts', 'Gastos compartidos, cuentas claras')),
    h('p', { class: 'lead' }, t('Write down what each one pays and Owlsplit tells you who owes whom. Sign in to see your existing groups on this device.',
      'Apunta lo que paga cada uno y Owlsplit te dice quién debe a quién. Inicia sesión para ver tus grupos en este dispositivo.')),
    action(s, google(), s.google, 'primary'),
    h('details', {}, h('summary', {}, t('Start with just a name', 'Empezar solo con un nombre')),
      card(hint(warning()), form(s, 'start', t('Continue', 'Continuar'), async () => {
        await s.account.anonymous();
        await s.saveProfile({ name: name.value.trim(), currency: 'EUR' });
      }, field(nameLabel(), name)))),
    !standalone() && link(installTitle(), '#/install', 'textbtn'), languageLink(s));
}

const linkRow = (picture, text, href, cls = '') => h('a', { href, class: ('setting ' + cls).trim() }, icon(picture),
  h('span', { class: 'name' }, text), icon('chevronRight'));

export function profile(s) {
  const name = required(s.profile.displayName, 40);
  const currency = currencies(s.profile.preferredCurrency);
  const anonymous = s.user.isAnonymous;
  return h('div', { class: 'panes editor' },
    h('div', { class: 'stack' },
      h('div', { class: 'group-head' }, avatar({ id: s.uid, name: s.profile.displayName }, 'large'), h('div', {},
        h('h2', {}, s.profile.displayName || initials('')),
        h('p', { class: 'caption' }, anonymous ? t('Account not linked', 'Cuenta sin vincular') : s.user.email || 'Google'))),
      anonymous && card(h('div', { class: 'callout' }, iconTile('shieldCheck', 'accented'),
        h('div', {}, h('h2', {}, t('Keep your groups safe', 'Protege tus grupos')), hint(warning()))),
        action(s, linkGoogle(), s.google, 'primary')),
      card(h('h2', {}, t('Your profile', 'Tu perfil')), form(s, 'profile', save(), () => s.saveProfile({
        name: name.value.trim(), currency: currency.value,
      }), field(nameLabel(), name), setting(t('Currency for new groups', 'Divisa para grupos nuevos'), currency)))),
    h('div', { class: 'stack' },
      card(h('h2', {}, t('Language', 'Idioma')), languages(s)),
      list(t('Session', 'Sesión'),
        !standalone() && linkRow('deviceMobile', installTitle(), '#/install'),
        linkRow('shieldCheck', t('Privacy', 'Privacidad'), '/privacy'),
        !anonymous && action(s, [icon('logout'), h('span', { class: 'name' }, t('Sign out', 'Cerrar sesión'))], s.account.signOut, 'setting'),
        linkRow('trash', t('Delete account', 'Eliminar cuenta'), '/delete-account', 'danger'))));
}

export function hintCard(s) {
  return card(h('div', { class: 'callout' }, iconTile('deviceMobile', 'accented'), h('div', {},
    h('h2', {}, t('Use it like an app', 'Úsala como una app')),
    hint(s.user.isAnonymous
      ? t('Link Google first, then sign in inside the installed app.', 'Vincula Google primero e inicia sesión dentro de la app instalada.')
      : t('Then sign in inside the installed app with the same Google account.', 'Luego inicia sesión dentro de la app instalada con la misma cuenta de Google.')))),
  h('div', { class: 'callout-actions' }, button(t('Dismiss', 'Descartar'), s.dismissInstall, 'textbtn'),
    link(installTitle(), '#/install', 'primary compact')));
}
